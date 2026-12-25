import express from 'express';
import session from 'express-session';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import compression from 'compression';
import { appAssets } from './assets.js';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import { config, msConfigured } from './config.js';
import { db, SqliteStore, now, insertQuiz, cleanMeta, cleanLang, lookJson, tagsJson, parseTags } from './db.js';
import { quizLook, cleanLook } from '../public/js/pastel.js';
import { authRouter, getUser, requireUser, requireTeacher, requireAdmin, devLoginAllowed } from './auth.js';
import { normalizeQuestions, SCORED, normText } from './questions.js';
import { isMath, mathAnswerText } from '../public/js/mathq.js';
import { isMore, moreAnswerText } from '../public/js/moreq.js';
import { availableProviders, generateQuestions, extractJson } from './ai.js';
import { mcpRouter, issueToken, revokeToken, hasToken, mcpUrl } from './mcp.js';
import { manualPrompt } from './format.js';
import { createGameServer, liveGames } from './game.js';
import { markSeen, onlineCounts, startUsageSampler, dayKey } from './online.js';
import { scheduleAnonymize } from './anonymize.js';
import { checkMedia } from './mediacheck.js';
import { listBackups, backupNow, scheduleBackups, backupDir, BACKUP_NAME } from './backup.js';
import { progressRouter } from './progress.js';
import { homeworkRouter } from './homework.js';
import { noticesRouter } from './notices.js';
import { searchCommons, importCommons } from './commons.js';
import { PRESENTATION_EXT, findSoffice, convertToPdf, parsePptx, keepPdf, takePdf, dropPdf, looksLikePresentation } from './slides.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(config.dataDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
app.set('trust proxy', 1); // za reverzní proxy (nginx/Traefik) s HTTPS
const server = http.createServer(app);

const sessionMiddleware = session({
  name: 'kvz.sid',
  secret: config.sessionSecret,
  store: new SqliteStore(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: 'auto', // přes HTTPS (proxy, Funnel) zabezpečená, na http://localhost obyčejná
    maxAge: 30 * 86400_000,
  },
});
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ---------- Veřejné soubory ----------
// Vyřizují se jako první: nepotřebují přihlášení, takže kvůli nim server nečte ani neprodlužuje relaci v databázi.
const publicDir = path.join(root, '..', 'public');
const nodeModules = path.join(root, '..', 'node_modules');
const production = process.env.NODE_ENV === 'production';
const assets = appAssets({ production });
app.use(assets.middleware);
// gzip/brotli pro HTML, JSON a SVG – na školní Wi-Fi s třiceti telefony je to znát.
app.use(compression());
// Obrázky, ikony a zvuky se mění výjimečně: den platí bez dotazu, pak se jen ověří ETag.
for (const dir of ['img', 'icons', 'audio']) app.use(`/${dir}`, express.static(path.join(publicDir, dir), { maxAge: '1d', index: false }));
// pdf.js vykresluje snímky importovaných prezentací v prohlížeči učitele. Nesmí se držet v cache naslepo:
// po aktualizaci by prohlížeč mísil staré a nové soubory modulů. S maxAge 0 se jen ověří ETag.
for (const [url, dir] of [['/vendor/pdfjs', 'legacy/build'], ...['standard_fonts', 'cmaps', 'wasm', 'iccs'].map((d) => [`/vendor/pdfjs/${d}`, d])]) {
  app.use(url, express.static(path.join(nodeModules, 'pdfjs-dist', dir), { maxAge: 0, index: false }));
}

app.use(sessionMiddleware);
app.use(express.json({ limit: '2mb' }));


// Aktivita přihlášených (počet připojených uživatelů pro učitele).
app.use('/api', (req, res, next) => { markSeen(req.session); next(); });

app.use('/auth', authRouter);

// ---------- API ----------
const api = express.Router();

api.get('/me', (req, res) => {
  const user = getUser(req.session);
  res.json({
    user,
    guideSeen: Boolean(user && db.prepare('SELECT guide_seen FROM users WHERE id = ?').get(user.id)?.guide_seen),
    demoOffered: Boolean(user && db.prepare('SELECT demo_offered FROM users WHERE id = ?').get(user.id)?.demo_offered),
    appName: config.appName,
    msLogin: msConfigured(),
    devLogin: devLoginAllowed(req),
    ai: availableProviders(),
    subjects: config.subjects,
    gradeMax: config.gradeMax,
  });
});

// Ukázkový kvíz se všemi typy otázek: nabídne se každému učiteli jednou; přijetím dostane vlastní kopii a hned ji spustí.
const demoQuiz = JSON.parse(fs.readFileSync(path.join(root, 'demo-quiz.json'), 'utf8'));
const markDemoOffered = (userId) => db.prepare('UPDATE users SET demo_offered = ? WHERE id = ? AND demo_offered IS NULL').run(now(), userId);
api.post('/me/demo-offer', requireTeacher, (req, res) => {
  markDemoOffered(req.user.id);
  res.json({ ok: true });
});
api.post('/demo', requireTeacher, (req, res) => {
  markDemoOffered(req.user.id);
  // Už ji má (a nesmazal ji)? Použijeme tu – opakované klikání nevyrobí hromadu kopií.
  const existing = db.prepare('SELECT id FROM quizzes WHERE owner_id = ? AND title = ? ORDER BY id DESC LIMIT 1').get(req.user.id, demoQuiz.title);
  if (existing) return res.json({ id: existing.id, existing: true });
  const d = demoQuiz;
  const id = insertQuiz({ ownerId: req.user.id, title: d.title, description: d.description, questions: normalizeQuestions(d.questions),
    shared: false, subject: d.subject, grade: d.grade, gradeTo: d.gradeTo, lang: d.lang, tags: d.tags });
  res.json({ id });
});

// Učitel průvodce prošel nebo zavřel – příště se už sám nenabídne (tlačítkem „❓ Průvodce“ jde otevřít kdykoli).
api.post('/me/guide', requireTeacher, (req, res) => {
  db.prepare('UPDATE users SET guide_seen = ? WHERE id = ?').run(now(), req.user.id);
  res.json({ ok: true });
});

const quizRow = (r) => ({
  id: r.id, title: r.title, description: r.description, shared: Boolean(r.shared),
  subject: r.subject || '', grade: r.grade ?? null, gradeTo: r.grade_to ?? r.grade ?? null, lang: r.lang || 'auto', look: quizLook(r), tags: parseTags(r.tags),
  ownerId: r.owner_id, ownerName: r.owner_name, createdAt: r.created_at, updatedAt: r.updated_at,
  questionCount: r.question_count ?? JSON.parse(r.questions).length,
  slideCount: r.slide_count ?? JSON.parse(r.questions).filter((q) => q.type === 'slide').length,
  rating: r.rating ?? null, ratingCount: r.rating_count ?? 0,
  runs: r.runs ?? 0, messages: r.messages ?? 0, pending: r.pending ?? 0,
  thanks: r.thanks ?? 0, thanksNew: r.thanks_new ?? 0,
});

// Seznam kvízů bez samotných otázek – počty spočítá SQLite, ať se nemusí parsovat JSON každého kvízu.
const LIST_COLS = `q.id, q.title, q.description, q.shared, q.subject, q.grade, q.grade_to, q.lang, q.look, q.tags, q.owner_id, q.created_at, q.updated_at, u.name owner_name,
  json_array_length(q.questions) question_count,
  (SELECT count(*) FROM json_each(q.questions) WHERE json_extract(value, '$.type') = 'slide') slide_count,
  (SELECT avg(rating) FROM feedback f WHERE f.quiz_id = q.id AND f.status != 'rejected') rating,
  (SELECT count(*) FROM feedback f WHERE f.quiz_id = q.id AND f.status != 'rejected') rating_count,
  (SELECT count(*) FROM feedback f WHERE f.quiz_id = q.id AND f.text != '' AND f.status = 'approved') messages,
  (SELECT count(*) FROM feedback f WHERE f.quiz_id = q.id AND f.status = 'pending') pending,
  (SELECT count(*) FROM games g WHERE g.quiz_id = q.id AND g.ended_at IS NOT NULL) runs,
  (SELECT count(*) FROM thanks t WHERE t.quiz_id = q.id) thanks,
  (SELECT count(*) FROM thanks t WHERE t.quiz_id = q.id AND t.seen = 0) thanks_new`;
api.get('/quizzes', requireTeacher, (req, res) => {
  const mine = db.prepare(`SELECT ${LIST_COLS} FROM quizzes q JOIN users u ON u.id = q.owner_id
    WHERE q.owner_id = ? ORDER BY q.updated_at DESC`).all(req.user.id).map(quizRow);
  const shared = db.prepare(`SELECT ${LIST_COLS} FROM quizzes q JOIN users u ON u.id = q.owner_id
    WHERE q.shared = 1 AND q.owner_id != ? ORDER BY q.updated_at DESC`).all(req.user.id).map(quizRow);
  // U cizích kvízů jen to, zda jsem už poděkoval(a); kdo a jak děkoval, vidí jen autor.
  const thanked = new Set(db.prepare('SELECT quiz_id FROM thanks WHERE user_id = ?').all(req.user.id).map((t) => t.quiz_id));
  for (const q of shared) { q.thanked = thanked.has(q.id); delete q.thanksNew; }
  res.json({ mine, shared });
});

function loadQuiz(req, res, { write = false } = {}) {
  const row = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(Number(req.params.id));
  const isOwner = row && (row.owner_id === req.user.id || req.user.role === 'admin');
  if (!row || (!isOwner && (write || !row.shared))) {
    res.status(404).json({ error: 'Kvíz nenalezen' });
    return null;
  }
  return row;
}

// Klíčová slova z vlastních a sdílených kvízů (nápověda při psaní), nejčastější první.
api.get('/tags', requireTeacher, (req, res) => {
  const count = new Map();
  for (const r of db.prepare('SELECT tags FROM quizzes WHERE owner_id = ? OR shared = 1').all(req.user.id)) {
    for (const t of parseTags(r.tags)) {
      const k = t.toLocaleLowerCase('cs');
      const c = count.get(k) || { tag: t, n: 0 };
      c.n++;
      count.set(k, c);
    }
  }
  res.json([...count.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag, 'cs')).slice(0, 200));
});

// Banka otázek: hledání v otázkách vlastních a sdílených kvízů (vloží se jako kopie do právě upravovaného kvízu).
api.get('/question-bank', requireTeacher, (req, res) => {
  const words = normText(req.query.q).split(' ').filter(Boolean).slice(0, 8);
  const subject = String(req.query.subject || '');
  const exclude = Number(req.query.exclude) || 0;
  const rows = db.prepare(`SELECT q.id, q.title, q.subject, q.grade, q.grade_to, q.questions, q.owner_id, u.name owner FROM quizzes q LEFT JOIN users u ON u.id = q.owner_id
    WHERE (q.owner_id = ? OR q.shared = 1) AND q.id != ? ${subject ? 'AND q.subject = ?' : ''} ORDER BY q.updated_at DESC`).all(req.user.id, exclude, ...(subject ? [subject] : []));
  const out = [];
  const seen = new Set();
  for (const r of rows) {
    let qs; try { qs = JSON.parse(r.questions); } catch { continue; }
    for (const q of qs) {
      if (q.type === 'slide' && !q.text) continue;
      const hay = normText([q.text, q.body, ...(q.options || []).map((o) => o.text), ...(q.items || []), ...(q.accepted || []),
        ...(q.pairs || []).flatMap((p) => [p.left?.text, p.right?.text]), r.title].join(' '));
      if (!words.every((w) => hay.includes(w))) continue;
      const key = normText(q.type + q.text + (q.options || []).map((o) => o.text).join());
      if (seen.has(key)) continue; // stejná otázka zkopírovaná do více kvízů
      seen.add(key);
      out.push({ quizId: r.id, quizTitle: r.title, owner: r.owner_id === req.user.id ? 'vy' : (r.owner || 'kolega'), subject: r.subject, grade: r.grade, gradeTo: r.grade_to, question: q });
      if (out.length >= 60) break;
    }
    if (out.length >= 60) break;
  }
  res.json(out);
});

api.get('/quizzes/:id', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res);
  if (!row) return;
  res.json({ ...quizRow(row), questions: JSON.parse(row.questions), canEdit: row.owner_id === req.user.id || req.user.role === 'admin' });
});

api.post('/quizzes', requireTeacher, (req, res) => {
  const b = req.body || {};
  const id = insertQuiz({ ownerId: req.user.id, title: b.title, description: b.description, questions: normalizeQuestions(b.questions),
    shared: b.shared, subject: b.subject, grade: b.grade, gradeTo: b.gradeTo, lang: b.lang, look: b.look, tags: b.tags });
  res.json({ id });
});

api.put('/quizzes/:id', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res, { write: true });
  if (!row) return;
  const b = req.body || {};
  const m = cleanMeta(b);
  db.prepare('UPDATE quizzes SET title = ?, description = ?, questions = ?, shared = ?, subject = ?, grade = ?, grade_to = ?, lang = ?, look = ?, tags = ?, updated_at = ? WHERE id = ?')
    .run(String(b.title || 'Bez názvu').slice(0, 200), String(b.description || '').slice(0, 1000),
      JSON.stringify(normalizeQuestions(b.questions)), b.shared ? 1 : 0, m.subject, m.grade, m.gradeTo, cleanLang(b.lang), b.look === undefined ? row.look : lookJson(b.look), 'tags' in b ? tagsJson(b.tags) : row.tags, now(), row.id);
  res.json({ ok: true });
});

// Rychlé přeřazení do jiné složky (předmět / ročník) bez otevření editoru.
api.patch('/quizzes/:id', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res, { write: true });
  if (!row) return;
  const b = req.body || {};
  const m = cleanMeta({
    subject: 'subject' in b ? b.subject : row.subject,
    grade: 'grade' in b ? b.grade : row.grade,
    gradeTo: 'grade' in b ? b.gradeTo : row.grade_to,
  });
  db.prepare('UPDATE quizzes SET subject = ?, grade = ?, grade_to = ?, tags = ?, updated_at = ? WHERE id = ?')
    .run(m.subject, m.grade, m.gradeTo, 'tags' in b ? tagsJson(b.tags) : row.tags, now(), row.id);
  res.json({ ok: true });
});

api.post('/quizzes/:id/copy', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res);
  if (!row) return;
  // Kopie zůstává soukromá, aby se ve sdílených kvízech neobjevovaly duplikáty.
  const id = insertQuiz({ ownerId: req.user.id, title: `${row.title} (kopie)`, description: row.description, questions: row.questions,
    shared: false, subject: row.subject, grade: row.grade, gradeTo: row.grade_to, lang: row.lang, look: quizLook(row), tags: parseTags(row.tags) });
  res.json({ id });
});

api.delete('/quizzes/:id', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res, { write: true });
  if (!row) return;
  db.prepare('DELETE FROM quizzes WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

// Import / export kvízu jako JSON (sdílení mezi školami, záloha).
api.get('/quizzes/:id/export', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res);
  if (!row) return;
  res.setHeader('Content-Disposition', `attachment; filename="kviz-${row.id}.json"`);
  res.json({ title: row.title, description: row.description, subject: row.subject, grade: row.grade, gradeTo: row.grade_to, lang: row.lang, look: cleanLook(row.look), tags: parseTags(row.tags), questions: JSON.parse(row.questions) });
});

api.post('/ai/generate', requireTeacher, async (req, res) => {
  try {
    res.json(await generateQuestions(req.body || {}));
  } catch (e) {
    console.error('AI:', e.message);
    res.status(400).json({ error: e.message });
  }
});

// Vlastní AI učitele: osobní MCP konektor (Claude, ChatGPT, Gemini CLI…) nebo ruční kopírování.
api.get('/ai/connector', requireTeacher, (req, res) => res.json({ enabled: hasToken(req.user.id) }));
api.post('/ai/connector', requireTeacher, (req, res) => res.json({ url: mcpUrl(issueToken(req.user.id)) }));
api.delete('/ai/connector', requireTeacher, (req, res) => { revokeToken(req.user.id); res.json({ ok: true }); });

api.post('/ai/prompt', requireTeacher, (req, res) => {
  const b = req.body || {};
  res.json({ prompt: manualPrompt(String(b.wish || '').slice(0, 2000), cleanMeta(b)) });
});

api.post('/ai/import', requireTeacher, (req, res) => {
  let data;
  try { data = extractJson(String(req.body?.text || '')); } catch {
    return res.status(400).json({ error: 'V textu jsem nenašel platný JSON kvízu. Zkopírujte celou odpověď AI včetně složených závorek.' });
  }
  const questions = normalizeQuestions(data.questions).filter((q) => q.text.trim() || q.type === 'slide');
  if (!questions.length) return res.status(400).json({ error: 'JSON neobsahuje žádné otázky.' });
  // Předmět a ročník zvolené v dialogu mají přednost před tím, co napsala AI.
  const chosen = cleanMeta(req.body);
  const id = insertQuiz({ ownerId: req.user.id, title: data.title || 'Kvíz z AI', description: data.description, questions,
    subject: chosen.subject || data.subject,
    ...(chosen.grade != null ? { grade: chosen.grade, gradeTo: chosen.gradeTo } : { grade: data.grade, gradeTo: data.gradeTo }),
    lang: data.lang, look: data.look, tags: req.body?.tags?.length ? req.body.tags : data.tags });
  res.json({ id, count: questions.length });
});

// ---------- Nahrávání médií ----------
const ALLOWED = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp',
  'video/mp4': '.mp4', 'video/webm': '.webm',
  'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/webm': '.weba',
};
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + ALLOWED[file.mimetype]),
  }),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED[file.mimetype])),
});

// Obrázky z Wikimedia Commons: hledání a stažení vybraného na náš server i s údaji o autorovi a licenci.
api.get('/images/commons', requireTeacher, async (req, res) => {
  try {
    res.json(await searchCommons(req.query.q, Math.max(0, Math.min(1000, Number(req.query.offset) || 0)), req.query.gif === '1'));
  } catch (e) {
    res.status(502).json({ error: `Hledání na Wikimedia Commons selhalo: ${e.message}` });
  }
});
api.post('/images/commons', requireTeacher, async (req, res) => {
  try {
    res.json(await importCommons(req.body?.title, uploadDir, config.maxUploadMb * 1024 * 1024));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

api.post('/upload', requireTeacher, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nepodporovaný typ souboru (obrázek, MP4/WebM, MP3/M4A/OGG/WAV).' });
  const kind = req.file.mimetype.split('/')[0];
  res.json({ url: `/uploads/${req.file.filename}`, kind });
});

// ---------- Historie her ----------
// QR kód pro připojení jako SVG – ostrý v jakékoli velikosti a stáhne se jen jednou (dřív putoval v každé zprávě projektoru).
api.get('/qr/:pin.svg', async (req, res) => {
  const pin = String(req.params.pin);
  if (!/^\d{6}$/.test(pin)) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=86400');
  res.type('image/svg+xml').send(await QRCode.toString(`${config.publicUrl}/play.html?pin=${pin}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
});

// ---------- Import prezentací (PowerPoint, Impress) ----------
const importUpload = multer({
  dest: path.join(config.dataDir, 'tmp'),
  limits: { fileSize: config.maxImportMb * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, PRESENTATION_EXT.includes(path.extname(file.originalname).toLowerCase())),
}).single('file');

api.get('/presentations', requireTeacher, (req, res) => res.json({ converter: Boolean(findSoffice()), maxMb: config.maxImportMb }));

api.post('/presentations', requireTeacher, (req, res) => importUpload(req, res, async (err) => {
  if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `Prezentace je příliš velká (max. ${config.maxImportMb} MB).` : err.message });
  if (!req.file) return res.status(400).json({ error: 'Podporované jsou prezentace PowerPoint (.pptx, .ppt), LibreOffice (.odp) a PDF.' });
  const ext = path.extname(req.file.originalname).toLowerCase();
  const input = req.file.path + ext;
  fs.renameSync(req.file.path, input);
  try {
    if (!looksLikePresentation(input, ext)) throw new Error('Soubor není platná prezentace (možná je poškozený).');
    let parsed = null;
    if (ext === '.pptx' || ext === '.ppsx') {
      try { parsed = parsePptx(fs.readFileSync(input)); } catch (e) { if (!findSoffice()) throw e; }
    }
    const meta = (list) => list.map((x) => ({ title: x.title, notes: x.notes, hidden: x.hidden }));
    if (findSoffice()) {
      // Věrný vzhled: PDF z LibreOffice vykreslí po snímcích prohlížeč učitele.
      const { file, dir } = await convertToPdf(input);
      return res.json({ pdf: `/api/presentations/pdf/${keepPdf(file, dir, req.user.id)}`, slides: meta(parsed?.slides || []) });
    }
    if (!parsed) return res.status(400).json({ error: 'Na serveru není LibreOffice, takže umím načíst jen soubory .pptx. Uložte prezentaci jako .pptx nebo jako PDF.' });
    // Bez LibreOffice: z každého snímku nadpis, text, poznámky a největší obrázek.
    const slides = parsed.slides.filter((x) => !x.hidden).map((x) => {
      let image = null;
      if (x.image) {
        const name = crypto.randomUUID() + x.image.ext;
        fs.writeFileSync(path.join(uploadDir, name), parsed.zip.get(x.image.path)());
        image = `/uploads/${name}`;
      }
      return { title: x.title, body: x.body, notes: x.notes, image };
    });
    res.json({ pdf: null, slides });
  } catch (e) {
    console.error('Import prezentace:', e.message);
    res.status(400).json({ error: e.message });
  } finally {
    fs.rm(input, { force: true }, () => {});
  }
}));

api.get('/presentations/pdf/:id', requireTeacher, (req, res) => {
  const file = takePdf(req.params.id, req.user.id);
  if (!file) return res.status(404).json({ error: 'Převedená prezentace už není k dispozici, nahrajte ji znovu.' });
  res.sendFile(file, () => dropPdf(req.params.id));
});

// Kolik lidí právě aplikaci používá (žáci ve hrách + přihlášení aktivní za posledních 5 minut).
api.get('/online', requireTeacher, (req, res) => res.json(onlineCounts(liveGames())));

api.get('/games', requireTeacher, (req, res) => {
  const rows = db.prepare(`SELECT id, quiz_title, mode, started_at, ended_at, json_array_length(results, '$.players') players,
    coalesce(json_array_length(results, '$.qa'), 0) qa,
    (SELECT avg(rating) FROM feedback f WHERE f.game_id = g.id AND f.status != 'rejected') rating,
    (SELECT count(*) FROM feedback f WHERE f.game_id = g.id AND f.status != 'rejected') rating_count,
    (SELECT count(*) FROM reflections r WHERE r.game_id = g.id) reflections, json_extract(results, '$.anonymized') anonymized
    FROM games g WHERE host_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 100`).all(req.user.id);
  res.json(rows.map((r) => ({
    id: r.id, title: r.quiz_title, mode: r.mode, startedAt: r.started_at, endedAt: r.ended_at,
    players: r.players ?? 0, rating: r.rating, ratingCount: r.rating_count, qa: r.qa, reflections: r.reflections, anonymized: r.anonymized || null,
  })));
});

// Zpětná vazba žáků je anonymní (bez přezdívky) a vzkazy schvaluje učitel. Kdo vedl hru nebo vlastní kvíz, vidí vše
// včetně čekajících a může schvalovat; kolegové u sdíleného kvízu vidí jen schválené vzkazy.
const FEEDBACK_COLS = "f.id, f.rating, f.text, f.status, f.created_at createdAt, g.started_at gameAt, g.quiz_title title";
const canModerate = (user, f) => user.role === 'admin'
  || db.prepare('SELECT 1 FROM games WHERE id = ? AND host_id = ?').get(f.game_id, user.id)
  || (f.quiz_id != null && db.prepare('SELECT 1 FROM quizzes WHERE id = ? AND owner_id = ?').get(f.quiz_id, user.id));
api.get('/games/:id/feedback', requireTeacher, (req, res) => {
  const g = db.prepare('SELECT host_id FROM games WHERE id = ?').get(Number(req.params.id));
  if (!g || (g.host_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'Hra nenalezena' });
  res.json({ canModerate: true, items: db.prepare(`SELECT ${FEEDBACK_COLS} FROM feedback f JOIN games g ON g.id = f.game_id
    WHERE f.game_id = ? AND f.status != 'rejected' ORDER BY f.status = 'pending' DESC, f.created_at`).all(Number(req.params.id)) });
});
api.get('/quizzes/:id/feedback', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res);
  if (!row) return;
  const mod = row.owner_id === req.user.id || req.user.role === 'admin';
  res.json({ canModerate: mod, items: db.prepare(`SELECT ${FEEDBACK_COLS} FROM feedback f JOIN games g ON g.id = f.game_id
    WHERE f.quiz_id = ? AND ${mod ? "f.status != 'rejected'" : "f.status = 'approved' AND f.text != ''"}
    ORDER BY f.status = 'pending' DESC, f.created_at DESC LIMIT 500`).all(row.id) });
});
// Poděkování autorovi sdíleného kvízu: kolega může poděkovat jednou (opakováním jen změní vzkaz) a může ho vzít zpět.
api.post('/quizzes/:id/thanks', requireTeacher, (req, res) => {
  const row = db.prepare('SELECT id, owner_id, shared FROM quizzes WHERE id = ?').get(Number(req.params.id));
  if (!row || !row.shared) return res.status(404).json({ error: 'Kvíz nenalezen' });
  if (row.owner_id === req.user.id) return res.status(400).json({ error: 'Sám sobě poděkovat nejde 🙂' });
  const text = String(req.body?.text || '').trim().slice(0, 300);
  db.prepare(`INSERT INTO thanks (quiz_id, user_id, text, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (quiz_id, user_id) DO UPDATE SET text = excluded.text, created_at = excluded.created_at, seen = 0`).run(row.id, req.user.id, text, now());
  res.json({ ok: true, thanks: db.prepare('SELECT count(*) n FROM thanks WHERE quiz_id = ?').get(row.id).n });
});
api.delete('/quizzes/:id/thanks', requireTeacher, (req, res) => {
  db.prepare('DELETE FROM thanks WHERE quiz_id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});
api.get('/quizzes/:id/thanks', requireTeacher, (req, res) => {
  const row = db.prepare('SELECT id, owner_id FROM quizzes WHERE id = ?').get(Number(req.params.id));
  const owner = row && row.owner_id === req.user.id;
  if (!row || (!owner && req.user.role !== 'admin')) {
    // Kolega vidí jen svůj vlastní vzkaz (aby ho mohl upravit).
    const mineT = row && db.prepare('SELECT text FROM thanks WHERE quiz_id = ? AND user_id = ?').get(row.id, req.user.id);
    return res.json({ items: [], mine: mineT ? mineT.text : null });
  }
  const items = db.prepare(`SELECT u.name, t.text, t.created_at createdAt, t.seen FROM thanks t JOIN users u ON u.id = t.user_id
    WHERE t.quiz_id = ? ORDER BY t.created_at DESC`).all(row.id).map((t) => ({ ...t, isNew: !t.seen, seen: undefined }));
  if (owner) db.prepare('UPDATE thanks SET seen = 1 WHERE quiz_id = ? AND seen = 0').run(row.id);
  res.json({ items, mine: null });
});

api.put('/feedback/:id', requireTeacher, (req, res) => {
  const f = db.prepare('SELECT id, game_id, quiz_id FROM feedback WHERE id = ?').get(Number(req.params.id));
  if (!f || !canModerate(req.user, f)) return res.status(404).json({ error: 'Zpětná vazba nenalezena' });
  const status = String(req.body?.status);
  if (!['approved', 'rejected', 'pending'].includes(status)) return res.status(400).json({ error: 'Neplatný stav' });
  db.prepare('UPDATE feedback SET status = ? WHERE id = ?').run(status, f.id);
  res.json({ ok: true });
});

// Rozbor hry: úspěšnost třídy u každé bodované otázky (od nejtěžší) – podklad pro opakování.
const hostedGame = (req) => {
  const r = db.prepare('SELECT * FROM games WHERE id = ?').get(Number(req.params.id));
  return r && r.results && (r.host_id === req.user.id || req.user.role === 'admin') ? r : null;
};
function gameAnalysis(r) {
  const res = JSON.parse(r.results);
  const players = res.players || [];
  const questions = (res.questions || []).filter((q) => SCORED.has(q.type)).map((q, i) => {
    const answers = players.map((p) => p.answers?.[q.id]).filter((a) => a && a.correct != null);
    const correct = answers.filter((a) => a.correct).length;
    return { id: q.id, n: i + 1, type: q.type, text: q.text, answered: answers.length, correct, pct: answers.length ? Math.round((correct / answers.length) * 100) : null };
  }).filter((q) => q.answered);
  return { title: r.quiz_title, quizIds: res.quizIds || (r.quiz_id ? [r.quiz_id] : []), players: players.length, questions };
}
api.get('/games/:id/analysis', requireTeacher, (req, res) => {
  const r = hostedGame(req);
  if (!r) return res.status(404).json({ error: 'Hra nenalezena' });
  const a = gameAnalysis(r);
  // Otázky jde zopakovat, jen pokud kvíz ještě existuje a otázka v něm je.
  const have = new Set(a.quizIds.flatMap((id) => JSON.parse(db.prepare('SELECT questions FROM quizzes WHERE id = ?').get(id)?.questions || '[]').map((q) => q.id)));
  a.questions.forEach((q) => { q.canRepeat = have.has(q.id); });
  res.json(a);
});
// Opakovací kvíz z vybraných otázek hry (kopie otázek z původního kvízu, uloží se učiteli).
api.post('/games/:id/repeat', requireTeacher, (req, res) => {
  const r = hostedGame(req);
  if (!r) return res.status(404).json({ error: 'Hra nenalezena' });
  const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String));
  const a = gameAnalysis(r);
  const src = a.quizIds.map((id) => db.prepare('SELECT * FROM quizzes WHERE id = ?').get(id)).filter(Boolean);
  const byId = new Map(src.flatMap((qz) => JSON.parse(qz.questions).map((q) => [String(q.id), q])));
  const picked = a.questions.filter((q) => ids.has(String(q.id)) && byId.has(String(q.id))).map((q) => byId.get(String(q.id)));
  if (!picked.length) return res.status(400).json({ error: 'Vyberte aspoň jednu otázku z kvízu, který ještě existuje.' });
  const base = src[0];
  const id = insertQuiz({ ownerId: req.user.id, title: `Opakování – ${a.title}`.slice(0, 200),
    description: `Otázky, které třídě dělaly potíže ve hře ${new Date(r.started_at).toLocaleDateString('cs-CZ')}.`,
    questions: normalizeQuestions(picked.map((q) => ({ ...q, id: undefined }))), shared: false,
    subject: base?.subject, grade: base?.grade, gradeTo: base?.grade_to, lang: base?.lang, look: base?.look ? JSON.parse(base.look) : undefined, tags: [...parseTags(base?.tags), 'opakování'] });
  res.json({ id, count: picked.length });
});

api.get('/games/:id/csv', requireTeacher, (req, res) => {
  const r = db.prepare('SELECT * FROM games WHERE id = ?').get(Number(req.params.id));
  if (!r || (r.host_id !== req.user.id && req.user.role !== 'admin') || !r.results) return res.status(404).end();
  const { questions, players } = JSON.parse(r.results);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  // Odpověď čitelně: text možnosti místo indexu, pořadí jako seznam, špendlík jako souřadnice v %.
  const fmt = (q, a) => {
    if (a?.answer == null) return '';
    const v = a.answer;
    if (isMath(q.type)) return mathAnswerText(q, v);
    if (isMore(q.type)) return moreAnswerText(q, v);
    if (q.type === 'order' && q.items) return v.map((i) => q.items[i]).join(' → ');
    if (q.type === 'match' && q.pairs) {
      const label = (s) => s?.text || (s?.img ? '[obrázek]' : '?');
      return v.map((j, i) => `${label(q.pairs[i]?.left)} – ${j >= 0 ? label(q.pairs[j]?.right) : '?'}`).join('; ');
    }
    if (q.type === 'pin') return `${Math.round(v.x)} %, ${Math.round(v.y)} %`;
    if (q.options?.length && typeof v !== 'string') return [].concat(v).map((i) => q.options[i]).join(', ');
    return Array.isArray(v) ? v.join(', ') : v;
  };
  // Zpětná vazba je anonymní – v tabulce výsledků u jednotlivých žáků není (souhrn je u kvízu a ve Výsledcích her).
  const TEAM_NAMES = ['Sněhuláci', 'Lišky', 'Sovy', 'Žáby'];
  const hasTeams = players.some((p) => p.team != null);
  const snow = r.mode === 'snow', fish = r.mode === 'fish', cafe = r.mode === 'cafe';
  const head = ['Pořadí', 'Přezdívka', 'Jméno', 'E-mail', 'Body', ...(hasTeams ? ['Tým'] : []),
    ...(snow ? ['Zásahy', 'Zmražení', 'Správné odpovědi', 'Špatné odpovědi'] : []),
    ...(fish ? ['Úlovky', 'Odpad', 'Největší úlovek (cm)', 'Správné odpovědi', 'Špatné odpovědi'] : []),
    ...(cafe ? ['Obsloužené objednávky', 'Tržby z objednávek', 'Správné odpovědi', 'Špatné odpovědi'] : []),
    ...questions.flatMap((q, i) => [`${i + 1}. ${q.text}`, `${i + 1}. správně`])];
  const lines = players.map((p) => [p.rank, p.nick, p.name, p.email, p.score, ...(hasTeams ? [TEAM_NAMES[p.team] ?? ''] : []),
    ...(snow ? [p.snow?.hits ?? 0, p.snow?.freezes ?? 0, p.snow?.correct ?? 0, p.snow?.wrong ?? 0] : []),
    ...(fish ? [p.mini?.catches ?? 0, p.mini?.trash ?? 0, p.mini?.best?.cm ?? '', p.mini?.correct ?? 0, p.mini?.wrong ?? 0] : []),
    ...(cafe ? [p.mini?.served ?? 0, p.mini?.earned ?? 0, p.mini?.correct ?? 0, p.mini?.wrong ?? 0] : []),
    ...questions.flatMap((q) => [fmt(q, p.answers[q.id]), p.answers[q.id]?.correct == null ? '' : p.answers[q.id].correct ? 'ano' : 'ne'])]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="vysledky-${r.id}.csv"`);
  // BOM + středník, aby se CSV správně otevřelo v českém Excelu.
  if (r.results.includes('"anonymized"')) lines.unshift([`Anonymizováno – školní rok ${JSON.parse(r.results).anonymized}, jména a napsané odpovědi byly smazány`]);
  res.send('﻿' + [head, ...lines].map((l) => l.map(esc).join(';')).join('\r\n'));
});

// ---------- Využití aplikace žáky a učiteli (jen správce) ----------
// ---------- Kontrola médií v kvízech (správce) ----------
let mediaRun = null;
api.get('/admin/media-check', requireAdmin, async (req, res) => {
  mediaRun ??= checkMedia().finally(() => { mediaRun = null; });
  try { res.json(await mediaRun); } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- Zálohy databáze (správce) ----------
api.get('/admin/backups', requireAdmin, (req, res) => res.json({ backups: listBackups() }));
api.post('/admin/backups', requireAdmin, (req, res) => {
  try { res.json(backupNow({ manual: true })); } catch (e) { res.status(500).json({ error: `Zálohu se nepodařilo vytvořit: ${e.message}` }); }
});
api.get('/admin/backups/:name', requireAdmin, (req, res) => {
  const name = String(req.params.name);
  if (!BACKUP_NAME.test(name) || !fs.existsSync(path.join(backupDir, name))) return res.status(404).json({ error: 'Záloha neexistuje.' });
  res.download(path.join(backupDir, name), name);
});

api.get('/admin/usage', requireAdmin, (req, res) => {
  const DAY = 86400_000, t = now();
  const ago = (d) => dayKey(t - d * DAY);
  // Aktivní = zaznamenaná aktivita v daném dni, přihlášení, vedená hra (učitel) nebo hra se školním účtem (žák).
  const dayStart = (key) => new Date(`${key}T00:00:00`).getTime();
  const activeSql = (role) => role === 'teacher'
    ? `SELECT user_id FROM user_days WHERE role = 'teacher' AND day >= ?1 AND day < ?2
       UNION SELECT host_id FROM games WHERE started_at >= ?3 AND started_at < ?4
       UNION SELECT id FROM users WHERE role IN ('teacher', 'admin') AND last_login >= ?3 AND last_login < ?4`
    : `SELECT user_id FROM user_days WHERE role = 'student' AND day >= ?1 AND day < ?2
       UNION SELECT user_id FROM student_games WHERE at >= ?3 AND at < ?4
       UNION SELECT id FROM users WHERE role = 'student' AND last_login >= ?3 AND last_login < ?4`;
  const activeBetween = (role, a, b) => db.prepare(`SELECT count(*) n FROM (${activeSql(role)})`).get(a, b, dayStart(a), dayStart(b)).n;
  const tomorrow = dayKey(t + DAY);
  const active = (role, days) => activeBetween(role, ago(days - 1), tomorrow);
  const startOfWeek = (x) => { const d = new Date(x); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const thisWeek = startOfWeek(t);
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const from = thisWeek - (11 - i) * 7 * DAY;
    const [a, b] = [dayKey(from), dayKey(from + 7 * DAY)];
    return { from, teachers: activeBetween('teacher', a, b), students: activeBetween('student', a, b), players: 0, loggedIn: 0, games: 0 };
  });
  // Účasti žáků ve hrách (i bez přihlášení) z výsledků her za 12 týdnů a za 7/30 dní.
  const games = db.prepare('SELECT host_id, started_at, results FROM games WHERE ended_at IS NOT NULL AND started_at >= ?').all(weeks[0].from);
  let p7 = 0, p30 = 0, logged30 = 0;
  const hosts30 = new Set();
  const weekday = [0, 0, 0, 0, 0, 0, 0], hours = Array(24).fill(0);
  for (const g of games) {
    let r = null;
    try { r = JSON.parse(g.results || 'null'); } catch {}
    const ps = r?.players || [];
    const logged = ps.filter((p) => p.email).length;
    const w = weeks.find((x) => g.started_at >= x.from && g.started_at < x.from + 7 * DAY);
    if (w) { w.players += ps.length; w.loggedIn += logged; w.games++; }
    if (g.started_at > t - 30 * DAY) {
      p30 += ps.length; logged30 += logged; hosts30.add(g.host_id);
      const d = new Date(g.started_at);
      weekday[(d.getDay() + 6) % 7]++;
      hours[d.getHours()]++;
    }
    if (g.started_at > t - 7 * DAY) p7 += ps.length;
  }
  const peaks = db.prepare('SELECT day, peak, peak_at peakAt, players, teachers, students FROM usage_daily WHERE day > ? ORDER BY day').all(ago(30));
  const best = peaks.reduce((m, x) => (!m || x.peak > m.peak ? x : m), null);
  const count = (sql) => db.prepare(sql).get().n;
  res.json({
    teachers: {
      total: count("SELECT count(*) n FROM users WHERE role IN ('teacher', 'admin')"),
      today: active('teacher', 1), week: active('teacher', 7), month: active('teacher', 30), hosting30: hosts30.size,
    },
    students: {
      accounts: count("SELECT count(*) n FROM users WHERE role = 'student'"),
      today: active('student', 1), week: active('student', 7), month: active('student', 30),
      participations7: p7, participations30: p30, loggedIn30: logged30,
    },
    peak: { today: peaks.find((x) => x.day === dayKey(t))?.peak ?? 0, best },
    peaks, weeks, weekday, hours,
    trackedSince: db.prepare('SELECT min(day) d FROM user_days').get().d,
  });
});

// ---------- Statistiky používání ----------
// scope=me: hry a kvízy přihlášeného učitele; scope=school (jen správce): celá škola včetně přehledu učitelů.
api.get('/stats', requireTeacher, (req, res) => {
  const school = req.query.scope === 'school' && req.user.role === 'admin';
  const where = school ? '1 = 1' : 'g.host_id = ?';
  const args = school ? [] : [req.user.id];
  const games = db.prepare(`SELECT g.id, g.quiz_id, g.quiz_title, g.mode, g.started_at, g.ended_at, g.host_id, u.name host, g.results
    FROM games g JOIN users u ON u.id = g.host_id WHERE ${where} AND g.ended_at IS NOT NULL ORDER BY g.started_at DESC LIMIT 2000`).all(...args);

  const weekMs = 7 * 86400_000;
  const startOfWeek = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const thisWeek = startOfWeek(now());
  const weeks = Array.from({ length: 12 }, (_, i) => ({ from: thisWeek - (11 - i) * weekMs, games: 0, players: 0 }));
  const modes = { quiz: 0, present: 0, snow: 0 };
  const byQuiz = new Map();
  const byTeacher = new Map();
  let players = 0, answers = 0, correct = 0, qa = 0, minutes = 0;
  for (const g of games) {
    let r = null;
    try { r = g.results ? JSON.parse(g.results) : null; } catch {}
    const n = r?.players?.length || 0;
    players += n;
    modes[g.mode] = (modes[g.mode] || 0) + 1;
    minutes += Math.max(0, (g.ended_at - g.started_at) / 60000);
    qa += r?.qa?.length || 0;
    for (const p of r?.players || []) for (const a of Object.values(p.answers || {})) {
      if (a.correct == null) continue;
      answers++;
      if (a.correct) correct++;
    }
    const w = weeks.find((x) => g.started_at >= x.from && g.started_at < x.from + weekMs);
    if (w) { w.games++; w.players += n; }
    const key = g.quiz_id ?? g.quiz_title;
    const q = byQuiz.get(key) || { title: g.quiz_title.replace(/^(❄️|🎣|☕) /, ''), games: 0, players: 0 };
    q.games++; q.players += n;
    byQuiz.set(key, q);
    const t = byTeacher.get(g.host_id) || { name: g.host, games: 0, players: 0, last: 0 };
    t.games++; t.players += n; t.last = Math.max(t.last, g.started_at);
    byTeacher.set(g.host_id, t);
  }
  const quizWhere = school ? '1 = 1' : 'owner_id = ?';
  const quizCount = db.prepare(`SELECT count(*) n FROM quizzes WHERE ${quizWhere}`).get(...args).n;
  const types = db.prepare(`SELECT json_extract(value, '$.type') type, count(*) n FROM quizzes, json_each(quizzes.questions) WHERE ${quizWhere} GROUP BY 1 ORDER BY 2 DESC`).all(...args);
  const fb = db.prepare(`SELECT avg(f.rating) avg, count(*) n FROM feedback f JOIN games g ON g.id = f.game_id WHERE ${where} AND f.status != 'rejected'`).get(...args);
  res.json({
    scope: school ? 'school' : 'me',
    totals: {
      games: games.length, players, avgPlayers: games.length ? players / games.length : 0, quizzes: quizCount,
      answers, correctRate: answers ? correct / answers : null, rating: fb.avg, ratings: fb.n, qa, hours: minutes / 60,
      teachers: school ? db.prepare("SELECT count(*) n FROM users WHERE role IN ('teacher', 'admin')").get().n : null,
    },
    weeks, modes, types,
    topQuizzes: [...byQuiz.values()].sort((a, b) => b.games - a.games || b.players - a.players).slice(0, 10),
    teachers: school ? [...byTeacher.values()].sort((a, b) => b.games - a.games) : null,
  });
});

// Sebehodnocení žáků z odehrané hry (vidí jen ten, kdo hru vedl, a správce).
api.get('/games/:id/reflections', requireTeacher, (req, res) => {
  const g = db.prepare('SELECT host_id FROM games WHERE id = ?').get(Number(req.params.id));
  if (!g || (g.host_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'Hra nenalezena' });
  const list = db.prepare('SELECT nick, pct, improve, unclear, question, created_at createdAt FROM reflections WHERE game_id = ? ORDER BY pct, nick').all(Number(req.params.id));
  if (g.host_id === req.user.id) db.prepare('UPDATE reflections SET read_at = ? WHERE game_id = ? AND read_at IS NULL').run(now(), Number(req.params.id));
  res.json(list);
});

// Nová sebehodnocení z her, které učitel vedl (upozornění v horní liště). Přečtením se označí jako viděná.
api.get('/reflections/new', requireTeacher, (req, res) => {
  const items = db.prepare(`SELECT r.id, r.game_id gameId, g.quiz_title title, r.nick, r.pct, r.improve, r.unclear, r.question, r.created_at createdAt
    FROM reflections r JOIN games g ON g.id = r.game_id WHERE g.host_id = ? AND r.read_at IS NULL ORDER BY r.created_at DESC LIMIT 100`).all(req.user.id);
  res.json({ count: items.length, questions: items.filter((x) => x.question).length, items });
});
api.post('/reflections/read', requireTeacher, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger).slice(0, 200) : [];
  const st = db.prepare('UPDATE reflections SET read_at = ? WHERE id = ? AND read_at IS NULL AND game_id IN (SELECT id FROM games WHERE host_id = ?)');
  for (const id of ids) st.run(now(), id, req.user.id);
  res.json({ ok: true });
});

// Dotazy žáků (Q&A) z odehrané hry.
api.get('/games/:id/qa', requireTeacher, (req, res) => {
  const g = db.prepare('SELECT host_id, results FROM games WHERE id = ?').get(Number(req.params.id));
  if (!g || (g.host_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'Hra nenalezena' });
  res.json(JSON.parse(g.results || '{}').qa || []);
});

// ---------- Správa uživatelů ----------
api.get('/admin/users', requireAdmin, (req, res) => {
  res.json(db.prepare(`SELECT u.id, u.email, u.name, u.role, u.last_login,
    (SELECT COUNT(*) FROM quizzes WHERE owner_id = u.id) quizzes, (SELECT COUNT(*) FROM games WHERE host_id = u.id) games
    FROM users u ORDER BY u.role DESC, u.name`).all());
});
api.put('/admin/users/:id', requireAdmin, (req, res) => {
  const role = String(req.body?.role);
  if (!['student', 'teacher', 'admin'].includes(role)) return res.status(400).json({ error: 'Neplatná role' });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, Number(req.params.id));
  res.json({ ok: true });
});

// Přenos účtu: kvízy, odehrané hry, poděkování a pokrok žáka přejdou na jiný účet (např. z místního na školní Microsoft).
// Původní účet zůstane prázdný; nový dostane vyšší z obou rolí.
const RANK = { student: 0, teacher: 1, admin: 2 };
api.post('/admin/users/:id/transfer', requireAdmin, (req, res) => {
  const from = db.prepare('SELECT id, role FROM users WHERE id = ?').get(Number(req.params.id));
  const to = db.prepare('SELECT id, role FROM users WHERE id = ?').get(Number(req.body?.to));
  if (!from || !to) return res.status(404).json({ error: 'Účet nenalezen' });
  if (from.id === to.id) return res.status(400).json({ error: 'Vyberte jiný účet' });
  const moved = {};
  db.exec('BEGIN');
  try {
    moved.quizzes = Number(db.prepare('UPDATE quizzes SET owner_id = ? WHERE owner_id = ?').run(to.id, from.id).changes);
    moved.games = Number(db.prepare('UPDATE games SET host_id = ? WHERE host_id = ?').run(to.id, from.id).changes);
    // Tabulky s jedinečností na uživatele: co by se zdvojilo, u nového účtu už je – zbytek smažeme.
    db.prepare('UPDATE OR IGNORE homework_attempts SET user_id = ? WHERE user_id = ?').run(to.id, from.id);
    for (const t of ['thanks', 'student_games', 'mistakes']) {
      db.prepare(`UPDATE OR IGNORE ${t} SET user_id = ? WHERE user_id = ?`).run(to.id, from.id);
      db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(from.id);
    }
    for (const t of ['student_games', 'mistakes']) db.prepare(`UPDATE ${t} SET host_id = ? WHERE host_id = ?`).run(to.id, from.id);
    if (RANK[from.role] > RANK[to.role]) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(from.role, to.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Přenos se nepodařil: ' + e.message });
  }
  res.json({ ok: true, ...moved });
});

app.use('/api', progressRouter);
app.use('/api', homeworkRouter);
app.use('/api', noticesRouter);
app.use('/api', api);
app.use('/mcp', mcpRouter);

// ---------- Statické soubory ----------
app.use('/uploads', express.static(uploadDir, { maxAge: '7d', immutable: true }));
app.get(['/teacher.html', '/editor.html', '/host.html', '/print.html', '/teacher', '/editor', '/host', '/print'], (req, res, next) => {
  const u = getUser(req.session);
  if (!u) return res.redirect(`/auth/login?return=${encodeURIComponent(req.originalUrl)}`);
  if (u.role === 'student') return res.status(403).send('Tato stránka je jen pro učitele. <a href="/auth/logout">Odhlásit</a>');
  next();
});
app.get('/dev-login.html', (req, res, next) => (devLoginAllowed(req) ? next() : res.status(404).end()));
// Manifest pro instalaci na plochu (Android, iOS) – název bere z APP_NAME.
app.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json').send(JSON.stringify({
    name: config.appName,
    short_name: config.appShortName,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#3a1fd1',
    theme_color: '#3a1fd1',
    lang: 'cs',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }));
});
app.get('/sw.js', (req, res) => {
  const sw = assets.serviceWorker(fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8'), ['/css/app.css', '/vendor/socket.io.min.js', '/js/play.js'], ['/', '/play.html', '/icons/icon-192.png']);
  res.set('Cache-Control', 'no-cache').type('text/javascript').send(sw);
});

// Verze aplikace z package.json – zobrazuje se na úvodní obrazovce.
const { version: appVersion, versionDate = '' } = JSON.parse(fs.readFileSync(path.join(root, '..', 'package.json'), 'utf8'));
const appVersionDate = versionDate.split('-').reverse().map(Number).join('. ');
const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const htmlCache = new Map();
// Krátký odkaz do hry: /123456 → připojení s vyplněným PINem (stačí poslat odkaz, nic se neopisuje).
app.get(/^\/(\d{6})\/?$/, (req, res) => res.redirect(302, `/play.html?pin=${req.params[0]}`));
// Domácí úkol: /ukol/KÓD → stránka úkolu (kód si přečte ze své adresy).
app.get(/^\/ukol\/([\w]{6,12})\/?$/, (req, res) => res.redirect(302, `/ukol.html?c=${req.params[0]}`));
// Vyhledávače: robots.txt a mapa webu. Indexovat se má jen úvodní stránka; stránky učitele, hry a přihlášení mají noindex.
app.get('/robots.txt', (req, res) => res.type('text/plain').send(
  ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /auth/', 'Disallow: /mcp/', 'Disallow: /socket.io/', '', `Sitemap: ${config.publicUrl}/sitemap.xml`, ''].join('\n')));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${config.publicUrl}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>\n  <url><loc>${config.publicUrl}/gdpr</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>\n</urlset>\n`));
const seoVerify = [config.googleVerify && `<meta name="google-site-verification" content="${escHtml(config.googleVerify)}">`,
  config.bingVerify && `<meta name="msvalidate.01" content="${escHtml(config.bingVerify)}">`].filter(Boolean).join('\n');
// HTML stránky obsahují {{APP_NAME}}, {{APP_VERSION}}, {{APP_DESCRIPTION}}, {{PUBLIC_URL}} a {{SEO_VERIFY}} – doplníme je z .env a package.json.
app.get(/^\/(?:[\w-]+(?:\.html)?)?$/, (req, res, next) => {
  const name = req.path === '/' ? 'index' : req.path.slice(1).replace(/\.html$/, '');
  const file = path.join(publicDir, `${name}.html`);
  let html = htmlCache.get(file);
  if (html === undefined) {
    try { html = fs.readFileSync(file, 'utf8').replaceAll('{{APP_NAME}}', escHtml(config.appName)).replaceAll('{{APP_VERSION}}', escHtml(appVersion)).replaceAll('{{APP_VERSION_DATE}}', escHtml(appVersionDate))
      .replaceAll('{{APP_DESCRIPTION}}', escHtml(config.appDescription)).replaceAll('{{PUBLIC_URL}}', escHtml(config.publicUrl)).replaceAll('{{SEO_VERIFY}}', seoVerify);
      html = assets.html(html); } catch { html = null; }
    if (production) htmlCache.set(file, html);
  }
  if (html == null) return next();
  res.set('Cache-Control', 'no-cache').type('html').send(html);
});
app.use(express.static(publicDir, { extensions: ['html'] }));
app.get('/healthz', (req, res) => res.send('ok'));

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: `Soubor je příliš velký (max. ${config.maxUploadMb} MB).` });
  // Chyby požadavku (poškozený JSON, příliš velké tělo) nejsou chybou serveru.
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.type === 'entity.too.large' ? 'Požadavek je příliš velký.' : 'Neplatný požadavek.' });
  console.error(err);
  res.status(500).json({ error: 'Chyba serveru' });
});

// ---------- Socket.IO ----------
const io = new Server(server, { maxHttpBufferSize: 64 * 1024, serveClient: false });
io.engine.use(sessionMiddleware);
const gameServer = createGameServer(io);
// Začátkem školního roku zůstanou z minulých let jen počty bez jmen (viz /gdpr).
scheduleAnonymize();
scheduleBackups();
startUsageSampler(liveGames);
if (production) assets.warm();

// Vypnutí nebo nasazení nové verze (docker stop, Coolify Redeploy): rozehrané hry se uloží a po startu pokračují.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    console.log('Server se vypíná, ukládají se rozehrané hry…');
    try { gameServer.stop(); db.close(); } catch (e) { console.error('Uložení při vypnutí selhalo:', e); }
    process.exit(0);
  });
}

server.listen(config.port, () => {
  console.log(`${config.appName} běží na ${config.publicUrl} (port ${config.port})`);
  if (!msConfigured()) console.warn('⚠ Microsoft přihlášení není nastaveno.' + (config.devLogin ? ' Je zapnuté DEV_LOGIN.' : ''));
  if (!availableProviders().providers.length) console.warn('⚠ Žádný AI poskytovatel není nastaven – generování otázek nebude dostupné.');
});
