import express from 'express';
import session from 'express-session';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { Server } from 'socket.io';
import { config, msConfigured } from './config.js';
import { db, SqliteStore, now, insertQuiz, cleanMeta, cleanLang } from './db.js';
import { authRouter, getUser, requireUser, requireTeacher, requireAdmin } from './auth.js';
import { normalizeQuestions } from './questions.js';
import { availableProviders, generateQuestions, extractJson } from './ai.js';
import { mcpRouter, issueToken, revokeToken, hasToken, mcpUrl } from './mcp.js';
import { manualPrompt } from './format.js';
import { createGameServer } from './game.js';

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
    secure: config.publicUrl.startsWith('https://'),
    maxAge: 30 * 86400_000,
  },
});
app.use(sessionMiddleware);
app.use(express.json({ limit: '2mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use('/auth', authRouter);

// ---------- API ----------
const api = express.Router();

api.get('/me', (req, res) => {
  res.json({
    user: getUser(req.session),
    appName: config.appName,
    msLogin: msConfigured(),
    devLogin: config.devLogin,
    ai: availableProviders(),
    subjects: config.subjects,
    gradeMax: config.gradeMax,
  });
});

const quizRow = (r) => ({
  id: r.id, title: r.title, description: r.description, shared: Boolean(r.shared),
  subject: r.subject || '', grade: r.grade ?? null, gradeTo: r.grade_to ?? r.grade ?? null, lang: r.lang || 'auto',
  ownerId: r.owner_id, ownerName: r.owner_name, updatedAt: r.updated_at,
  questionCount: JSON.parse(r.questions).length,
});

api.get('/quizzes', requireTeacher, (req, res) => {
  const mine = db.prepare(`SELECT q.*, u.name owner_name FROM quizzes q JOIN users u ON u.id = q.owner_id
    WHERE q.owner_id = ? ORDER BY q.updated_at DESC`).all(req.user.id).map(quizRow);
  const shared = db.prepare(`SELECT q.*, u.name owner_name FROM quizzes q JOIN users u ON u.id = q.owner_id
    WHERE q.shared = 1 AND q.owner_id != ? ORDER BY q.updated_at DESC`).all(req.user.id).map(quizRow);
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

api.get('/quizzes/:id', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res);
  if (!row) return;
  res.json({ ...quizRow(row), questions: JSON.parse(row.questions), canEdit: row.owner_id === req.user.id || req.user.role === 'admin' });
});

api.post('/quizzes', requireTeacher, (req, res) => {
  const b = req.body || {};
  const id = insertQuiz({ ownerId: req.user.id, title: b.title, description: b.description, questions: normalizeQuestions(b.questions),
    shared: b.shared, subject: b.subject, grade: b.grade, gradeTo: b.gradeTo, lang: b.lang });
  res.json({ id });
});

api.put('/quizzes/:id', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res, { write: true });
  if (!row) return;
  const b = req.body || {};
  const m = cleanMeta(b);
  db.prepare('UPDATE quizzes SET title = ?, description = ?, questions = ?, shared = ?, subject = ?, grade = ?, grade_to = ?, lang = ?, updated_at = ? WHERE id = ?')
    .run(String(b.title || 'Bez názvu').slice(0, 200), String(b.description || '').slice(0, 1000),
      JSON.stringify(normalizeQuestions(b.questions)), b.shared ? 1 : 0, m.subject, m.grade, m.gradeTo, cleanLang(b.lang), now(), row.id);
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
  db.prepare('UPDATE quizzes SET subject = ?, grade = ?, grade_to = ?, updated_at = ? WHERE id = ?').run(m.subject, m.grade, m.gradeTo, now(), row.id);
  res.json({ ok: true });
});

api.post('/quizzes/:id/copy', requireTeacher, (req, res) => {
  const row = loadQuiz(req, res);
  if (!row) return;
  // Kopie zůstává soukromá, aby se ve sdílených kvízech neobjevovaly duplikáty.
  const id = insertQuiz({ ownerId: req.user.id, title: `${row.title} (kopie)`, description: row.description, questions: row.questions,
    shared: false, subject: row.subject, grade: row.grade, gradeTo: row.grade_to, lang: row.lang });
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
  res.json({ title: row.title, description: row.description, subject: row.subject, grade: row.grade, gradeTo: row.grade_to, lang: row.lang, questions: JSON.parse(row.questions) });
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
    lang: data.lang });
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

api.post('/upload', requireTeacher, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nepodporovaný typ souboru (obrázek, MP4/WebM, MP3/M4A/OGG/WAV).' });
  const kind = req.file.mimetype.split('/')[0];
  res.json({ url: `/uploads/${req.file.filename}`, kind });
});

// ---------- Historie her ----------
api.get('/games', requireTeacher, (req, res) => {
  const rows = db.prepare(`SELECT id, quiz_title, mode, started_at, ended_at, results FROM games
    WHERE host_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 100`).all(req.user.id);
  res.json(rows.map((r) => ({
    id: r.id, title: r.quiz_title, mode: r.mode, startedAt: r.started_at, endedAt: r.ended_at,
    players: r.results ? JSON.parse(r.results).players.length : 0,
  })));
});

api.get('/games/:id/csv', requireTeacher, (req, res) => {
  const r = db.prepare('SELECT * FROM games WHERE id = ?').get(Number(req.params.id));
  if (!r || (r.host_id !== req.user.id && req.user.role !== 'admin') || !r.results) return res.status(404).end();
  const { questions, players } = JSON.parse(r.results);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  // Odpověď čitelně: text možnosti místo indexu, pořadí jako seznam, špendlík jako souřadnice v %.
  const fmt = (q, a) => {
    if (a == null) return '';
    const v = a.answer;
    if (q.type === 'order' && q.items) return v.map((i) => q.items[i]).join(' → ');
    if (q.type === 'pin') return `${Math.round(v.x)} %, ${Math.round(v.y)} %`;
    if (q.options?.length && typeof v !== 'string') return [].concat(v).map((i) => q.options[i]).join(', ');
    return Array.isArray(v) ? v.join(', ') : v;
  };
  const head = ['Pořadí', 'Přezdívka', 'Jméno', 'E-mail', 'Body', ...questions.flatMap((q, i) => [`${i + 1}. ${q.text}`, `${i + 1}. správně`])];
  const lines = players.map((p) => [p.rank, p.nick, p.name, p.email, p.score,
    ...questions.flatMap((q) => [fmt(q, p.answers[q.id]), p.answers[q.id]?.correct == null ? '' : p.answers[q.id].correct ? 'ano' : 'ne'])]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="vysledky-${r.id}.csv"`);
  // BOM + středník, aby se CSV správně otevřelo v českém Excelu.
  res.send('﻿' + [head, ...lines].map((l) => l.map(esc).join(';')).join('\r\n'));
});

// ---------- Správa uživatelů ----------
api.get('/admin/users', requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT id, email, name, role, last_login FROM users ORDER BY role DESC, name').all());
});
api.put('/admin/users/:id', requireAdmin, (req, res) => {
  const role = String(req.body?.role);
  if (!['student', 'teacher', 'admin'].includes(role)) return res.status(400).json({ error: 'Neplatná role' });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, Number(req.params.id));
  res.json({ ok: true });
});

app.use('/api', api);
app.use('/mcp', mcpRouter);

// ---------- Statické soubory ----------
app.use('/uploads', express.static(uploadDir, { maxAge: '7d', immutable: true }));
app.get(['/teacher.html', '/editor.html', '/host.html'], (req, res, next) => {
  const u = getUser(req.session);
  if (!u) return res.redirect(`/auth/login?return=${encodeURIComponent(req.originalUrl)}`);
  if (u.role === 'student') return res.status(403).send('Tato stránka je jen pro učitele. <a href="/auth/logout">Odhlásit</a>');
  next();
});
app.get('/dev-login.html', (req, res, next) => (config.devLogin ? next() : res.status(404).end()));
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
app.get('/sw.js', (req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });

// Tone.js (hudba a zvuky na projektoru) servírujeme z node_modules – bez závislosti na CDN.
app.get('/vendor/tone.js', (req, res) => res.sendFile(path.join(root, '..', 'node_modules', 'tone', 'build', 'Tone.js'), { maxAge: '7d' }));

const publicDir = path.join(root, '..', 'public');
const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const htmlCache = new Map();
// HTML stránky obsahují {{APP_NAME}} – nahradíme ho názvem z .env (APP_NAME).
app.get(/^\/(?:[\w-]+(?:\.html)?)?$/, (req, res, next) => {
  const name = req.path === '/' ? 'index' : req.path.slice(1).replace(/\.html$/, '');
  const file = path.join(publicDir, `${name}.html`);
  let html = htmlCache.get(file);
  if (html === undefined) {
    try { html = fs.readFileSync(file, 'utf8').replaceAll('{{APP_NAME}}', escHtml(config.appName)); } catch { html = null; }
    if (process.env.NODE_ENV === 'production') htmlCache.set(file, html);
  }
  if (html == null) return next();
  res.type('html').send(html);
});
app.use(express.static(publicDir, { extensions: ['html'] }));
app.get('/healthz', (req, res) => res.send('ok'));

app.use((err, req, res, next) => {
  console.error(err);
  if (err instanceof multer.MulterError) return res.status(400).json({ error: `Soubor je příliš velký (max. ${config.maxUploadMb} MB).` });
  res.status(500).json({ error: 'Chyba serveru' });
});

// ---------- Socket.IO ----------
const io = new Server(server, { maxHttpBufferSize: 64 * 1024 });
io.engine.use(sessionMiddleware);
createGameServer(io);

server.listen(config.port, () => {
  console.log(`${config.appName} běží na ${config.publicUrl} (port ${config.port})`);
  if (!msConfigured()) console.warn('⚠ Microsoft přihlášení není nastaveno.' + (config.devLogin ? ' Je zapnuté DEV_LOGIN.' : ''));
  if (!availableProviders().providers.length) console.warn('⚠ Žádný AI poskytovatel není nastaven – generování otázek nebude dostupné.');
});
