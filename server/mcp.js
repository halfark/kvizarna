import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { config } from './config.js';
import { db, now, insertQuiz, cleanMeta, tagsJson, parseTags } from './db.js';
import { normalizeQuestions, TYPES } from './questions.js';
import { FORMAT_GUIDE } from './format.js';

/*
 MCP konektor: každý učitel si v aplikaci vygeneruje osobní adresu /mcp/<token> a vloží ji do svého
 AI asistenta (Claude, ChatGPT, Gemini CLI…). Asistent pak umí kvízy vytvářet a upravovat přímo v jeho účtu.
 Token se ukládá jen jako hash; vygenerováním nového se starý zneplatní.
*/

const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!cols.includes('mcp_token_hash')) db.exec('ALTER TABLE users ADD COLUMN mcp_token_hash TEXT');

const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function issueToken(userId) {
  const token = crypto.randomBytes(24).toString('base64url');
  db.prepare('UPDATE users SET mcp_token_hash = ? WHERE id = ?').run(hash(token), userId);
  return token;
}

export function revokeToken(userId) {
  db.prepare('UPDATE users SET mcp_token_hash = NULL WHERE id = ?').run(userId);
}

export const hasToken = (userId) => Boolean(db.prepare('SELECT mcp_token_hash FROM users WHERE id = ?').get(userId)?.mcp_token_hash);

const mcpUrl = (token) => `${config.publicUrl}/mcp/${token}`;

const Question = z.object({
  type: z.enum(TYPES),
  text: z.string().describe('Text otázky, u snímku nadpis'),
  time: z.number().optional().describe('Sekundy na odpověď'),
  points: z.enum(['standard', 'double', 'none']).optional(),
  options: z.array(z.object({ text: z.string(), correct: z.boolean().optional() })).optional(),
  multi: z.boolean().optional(),
  answer: z.boolean().optional().describe('Jen truefalse'),
  items: z.array(z.string()).optional().describe('Jen order – ve správném pořadí'),
  pairs: z.array(z.object({
    left: z.object({ text: z.string().optional(), img: z.string().optional() }),
    right: z.object({ text: z.string().optional(), img: z.string().optional() }),
  })).optional().describe('Jen match – správné dvojice (2–6), pravá strana se žákům zamíchá; img = https adresa obrázku'),
  accepted: z.array(z.string()).optional().describe('Jen text/reveal – přijatelné odpovědi'),
  body: z.string().optional().describe('Jen slide – obsah snímku'),
  maxWords: z.number().optional(),
  media: z.object({ kind: z.enum(['image', 'video', 'audio', 'youtube']), url: z.string(), hidden: z.boolean().optional().describe('Jen youtube – bez obrazu, jen zvuk (např. poznej píseň); video se ukáže s výsledky') }).optional(),
  pin: z.object({ x: z.number(), y: z.number(), r: z.number() }).optional(),
  num: z.object({ value: z.union([z.number(), z.string()]), tol: z.number().optional(), unit: z.string().optional() }).optional().describe('Jen number'),
  expr: z.object({ answers: z.array(z.string()), strict: z.boolean().optional() }).optional().describe('Jen expr'),
  line: z.object({ min: z.number(), max: z.number(), den: z.number().optional(), value: z.union([z.number(), z.string()]), tol: z.number().optional() }).optional().describe('Jen numline'),
  frac: z.object({ shape: z.enum(['circle', 'rect', 'bar']).optional(), parts: z.number(), num: z.number(), den: z.number() }).optional().describe('Jen fraction'),
  angle: z.object({ value: z.number(), tol: z.number().optional(), protractor: z.boolean().optional() }).optional().describe('Jen angle'),
  grid: z.object({ cols: z.number().optional(), rows: z.number().optional(), mode: z.enum(['polygon', 'points', 'mirror']), axes: z.boolean().optional(),
    area: z.number().optional(), perimeter: z.number().optional(), points: z.array(z.array(z.number())).optional(), given: z.array(z.array(z.number())).optional(),
    axis: z.object({ dir: z.enum(['v', 'h']), at: z.number() }).optional() }).optional().describe('Jen grid'),
  cloze: z.object({ text: z.string() }).optional().describe('Jen cloze – text s mezerami [slovo] nebo [správně|chyba]'),
  sort: z.object({ groups: z.array(z.object({ name: z.string(), items: z.array(z.string()) })) }).optional().describe('Jen sort – 2–4 skupiny'),
  label: z.object({ marks: z.array(z.object({ x: z.number(), y: z.number(), text: z.string() })), extra: z.array(z.string()).optional() }).optional().describe('Jen label'),
  scale: z.object({ kind: z.enum(['stars', 'number', 'slider']), min: z.number().optional(), max: z.number().optional(), left: z.string().optional(), right: z.string().optional() }).optional().describe('Jen scale'),
  draw: z.object({ grid: z.boolean().optional() }).optional().describe('Jen draw'),
  manualStart: z.boolean().optional(),
  source: z.string().optional().describe('Zdroj informací v otázce/snímku (např. „Wikipedie: Moravský Beroun; morberoun.cz“) – na projektoru se ukáže malým písmem'),
});

const Subject = z.string().optional().describe(`Předmět, ideálně jeden z: ${config.subjects.join(', ')}`);
const Grade = z.number().int().min(1).max(13).optional().describe('Ročník (u rozmezí nejnižší): 1–9 ZŠ, 10–13 = 1.–4. ročník SŠ; podle něj zvol obtížnost');
const Tags = z.array(z.string()).optional().describe('Klíčová slova k označení a vyhledání kvízu (např. zlomky, opakování, Vánoce), nejvýš 12');
const GradeTo = z.number().int().min(1).max(13).optional().describe('Nejvyšší ročník, pokud je kvíz pro rozmezí ročníků (např. grade 6, gradeTo 8)');

const Lang = z.enum(['auto', 'cs', 'en']).optional().describe('Jazyk ovládání pro žáky: en u anglických kvízů, jinak cs (auto = podle předmětu)');

const text = (t) => ({ content: [{ type: 'text', text: t }] });
const fail = (t) => ({ content: [{ type: 'text', text: t }], isError: true });

function buildServer(user) {
  const server = new McpServer({ name: config.appName, version: '1.0.0' }, {
    instructions: `Nástroje pro tvorbu kvízů a interaktivních prezentací v aplikaci ${config.appName} učitele ${user.name}.
Když učitel popíše kvíz, navrhni otázky a ulož je přes create_quiz. Úpravy existujícího kvízu dělej přes get_quiz a update_quiz.
${FORMAT_GUIDE}`,
  });

  const ownQuiz = (id) => db.prepare('SELECT * FROM quizzes WHERE id = ? AND owner_id = ?').get(Number(id), user.id);
  const editorUrl = (id) => `${config.publicUrl}/editor.html?id=${id}`;

  server.registerTool('create_quiz', {
    title: 'Vytvořit kvíz',
    description: 'Uloží nový kvíz (nebo prezentaci) do účtu učitele. Vrací odkaz na editor, odkud ho učitel spustí.',
    inputSchema: { title: z.string(), description: z.string().optional(), subject: Subject, grade: Grade, gradeTo: GradeTo, lang: Lang, tags: Tags, questions: z.array(Question).min(1) },
  }, async ({ title, description, subject, grade, gradeTo, lang, tags, questions }) => {
    const qs = normalizeQuestions(questions);
    const id = insertQuiz({ ownerId: user.id, title, description, questions: qs, subject, grade, gradeTo, lang, tags });
    return text(`Kvíz „${title}“ uložen (id ${id}, ${qs.length} otázek). Učitel ho najde v přehledu „Moje kvízy“, upravit může zde: ${editorUrl(id)}`);
  });

  server.registerTool('list_quizzes', {
    title: 'Seznam kvízů',
    description: 'Vypíše kvízy učitele (id, název, počet otázek).',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => {
    const rows = db.prepare('SELECT id, title, subject, grade, grade_to, questions, updated_at FROM quizzes WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 100').all(user.id);
    if (!rows.length) return text('Učitel zatím nemá žádné kvízy.');
    return text(rows.map((r) => `${r.id}: ${r.title} – ${r.subject || 'bez předmětu'}, ${r.grade ? (r.grade_to && r.grade_to !== r.grade ? `${r.grade}.–${r.grade_to}. ročník` : `${r.grade}. ročník`) : 'ročník neurčen'} (${JSON.parse(r.questions).length} otázek)`).join('\n'));
  });

  server.registerTool('get_quiz', {
    title: 'Načíst kvíz',
    description: 'Vrátí celý kvíz včetně otázek jako JSON.',
    inputSchema: { id: z.number() },
    annotations: { readOnlyHint: true },
  }, async ({ id }) => {
    const q = ownQuiz(id);
    if (!q) return fail('Kvíz nenalezen.');
    return text(JSON.stringify({ id: q.id, title: q.title, description: q.description, subject: q.subject, grade: q.grade, gradeTo: q.grade_to, tags: parseTags(q.tags), questions: JSON.parse(q.questions) }, null, 1));
  });

  server.registerTool('update_quiz', {
    title: 'Upravit kvíz',
    description: 'Nahradí název, popis a/nebo celý seznam otázek existujícího kvízu. Pro úpravy nejdřív načti kvíz přes get_quiz a pošli kompletní nový seznam otázek.',
    inputSchema: { id: z.number(), title: z.string().optional(), description: z.string().optional(), subject: Subject, grade: Grade, gradeTo: GradeTo, tags: Tags, questions: z.array(Question).optional() },
  }, async ({ id, title, description, subject, grade, gradeTo, tags, questions }) => {
    const q = ownQuiz(id);
    if (!q) return fail('Kvíz nenalezen.');
    const qs = questions ? JSON.stringify(normalizeQuestions(questions)) : q.questions;
    const m = cleanMeta({ subject: subject ?? q.subject, grade: grade ?? q.grade, gradeTo: grade != null ? gradeTo : q.grade_to });
    db.prepare('UPDATE quizzes SET title = ?, description = ?, questions = ?, subject = ?, grade = ?, grade_to = ?, tags = ?, updated_at = ? WHERE id = ?')
      .run((title ?? q.title).slice(0, 200), (description ?? q.description).slice(0, 1000), qs, m.subject, m.grade, m.gradeTo, tags ? tagsJson(tags) : q.tags, now(), q.id);
    return text(`Kvíz ${q.id} upraven: ${editorUrl(q.id)}`);
  });

  return server;
}

export const mcpRouter = express.Router();

mcpRouter.post('/:token', express.json({ limit: '2mb' }), async (req, res) => {
  const user = db.prepare("SELECT id, name, role FROM users WHERE mcp_token_hash = ? AND role != 'student'").get(hash(req.params.token));
  if (!user) return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Neplatný nebo zrušený odkaz konektoru.' }, id: null });
  try {
    // Bezstavový režim: každý požadavek má vlastní server i transport.
    const server = buildServer(user);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('MCP:', e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Chyba serveru' }, id: null });
  }
});

// GET/DELETE nejsou v bezstavovém režimu potřeba.
mcpRouter.all('/:token', (req, res) => res.status(405).set('Allow', 'POST').end());

export { mcpUrl };
