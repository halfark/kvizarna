import { config } from './config.js';
import { normalizeQuestions } from './questions.js';

const ai = config.ai;

export const PROVIDERS = {
  anthropic: { label: 'Claude (Anthropic)', ready: () => Boolean(ai.anthropic.apiKey) },
  openai: { label: 'OpenAI / kompatibilní API', ready: () => Boolean(ai.openai.apiKey) },
  azure: { label: 'Azure OpenAI', ready: () => Boolean(ai.azure.apiKey && ai.azure.endpoint && ai.azure.deployment) },
};

export function availableProviders() {
  const list = Object.entries(PROVIDERS).filter(([, p]) => p.ready()).map(([id, p]) => ({ id, label: p.label }));
  const def = list.find((p) => p.id === ai.defaultProvider) ? ai.defaultProvider : list[0]?.id || null;
  return { providers: list, default: def };
}

const GENERATABLE = ['choice', 'truefalse', 'order', 'text', 'poll', 'wordcloud', 'open', 'number', 'expr', 'cloze', 'sort'];

function buildPrompt({ topic, sourceText, count, types, language, grade, subject, difficulty }) {
  const allowed = (types || []).filter((t) => GENERATABLE.includes(t));
  const useTypes = allowed.length ? allowed : ['choice'];
  return `Jsi zkušený učitel a tvůrce školních kvízů. Vytvoř ${count} otázek do kvízu.

Téma: ${topic || '(viz podkladový text)'}
${subject ? `Předmět: ${subject}\n` : ''}${grade ? `Cílová skupina: ${grade} – obtížnost a slovní zásobu přizpůsob věku\n` : ''}Obtížnost: ${difficulty || 'střední'}
Jazyk otázek: ${language || 'čeština'}
Povolené typy otázek: ${useTypes.join(', ')} (střídej je rozumně).
${sourceText ? `\nPodkladový text (otázky musí vycházet z něj):\n"""\n${sourceText.slice(0, 20000)}\n"""\n` : ''}
Pravidla:
- Otázky věcně správné, jednoznačné, přiměřené věku, krátké (max. ~120 znaků).
- "choice": 4 možnosti (max. 80 znaků), právě jedna správná, věrohodné distraktory.
- "truefalse": tvrzení, pole "answer" true/false.
- "order": 3–6 položek v SPRÁVNÉM pořadí v poli "items" (např. chronologicky, podle velikosti); v "text" uveď kritérium.
- "text": krátká odpověď (1–3 slova), v "accepted" všechny přijatelné varianty.
- "poll" a "wordcloud": názorové/otevřené otázky bez správné odpovědi (poll má 2–4 možnosti).
- "open": otevřená otázka na delší odpověď nebo diskusi (bez správné odpovědi, "time": 0 = bez limitu).
- "number": výpočet s číselným výsledkem; "num": {"value": číslo, "tol": povolená odchylka (0 = přesně), "unit": jednotka nebo ""}.
- "expr": výsledkem je výraz nebo rovnice (úprava výrazu, řešení rovnice x = …); "expr": {"answers": ["2x+6"], "strict": false}
  – uzná se každý rovnocenný zápis; "strict": true jen když záleží na tvaru (zkrácený zlomek, roznásobený výraz).
- "cloze": text (1–3 věty) s mezerami; "cloze": {"text": "... [slovo] ... [správně|chyba] ..."} – [slovo] žák napíše
  (varianty oddělené /), [a|b] vybírá z nabídky, první je správně. 2–5 mezer.
- "sort": třídění do 2–4 skupin; "sort": {"groups": [{"name": "...", "items": ["...", "..."]}]}, celkem 6–12 položek.
- "time": sekundy na odpověď (10–60 dle náročnosti).

Odpověz POUZE platným JSON objektem bez dalšího textu, ve tvaru:
{"title": "...", "questions": [
  {"type":"choice","text":"...","time":20,"options":[{"text":"...","correct":true},{"text":"...","correct":false}]},
  {"type":"truefalse","text":"...","time":15,"answer":true},
  {"type":"order","text":"...","time":30,"items":["první","druhý","třetí"]},
  {"type":"text","text":"...","time":25,"accepted":["...","..."]},
  {"type":"poll","text":"...","time":20,"options":[{"text":"..."}]},
  {"type":"wordcloud","text":"...","time":30},
  {"type":"number","text":"...","time":45,"num":{"value":12.5,"tol":0,"unit":"cm"}},
  {"type":"expr","text":"...","time":60,"expr":{"answers":["2x+6"],"strict":false}},
  {"type":"cloze","text":"Doplň","time":45,"cloze":{"text":"Pes štěkal[i|y] a ..."}},
  {"type":"sort","text":"Roztřiď","time":45,"sort":{"groups":[{"name":"...","items":["..."]},{"name":"...","items":["..."]}]}}
]}`;
}

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`AI služba vrátila chybu ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function callAnthropic(prompt) {
  const data = await post('https://api.anthropic.com/v1/messages',
    { 'x-api-key': ai.anthropic.apiKey, 'anthropic-version': '2023-06-01' },
    { model: ai.anthropic.model, max_tokens: 8000, messages: [{ role: 'user', content: prompt }] });
  return data.content?.filter((b) => b.type === 'text').map((b) => b.text).join('') || '';
}

async function callOpenAI(prompt) {
  const data = await post(`${ai.openai.baseUrl}/chat/completions`,
    { authorization: `Bearer ${ai.openai.apiKey}` },
    { model: ai.openai.model, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] });
  return data.choices?.[0]?.message?.content || '';
}

async function callAzure(prompt) {
  const a = ai.azure;
  const data = await post(`${a.endpoint}/openai/deployments/${encodeURIComponent(a.deployment)}/chat/completions?api-version=${a.apiVersion}`,
    { 'api-key': a.apiKey },
    { response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] });
  return data.choices?.[0]?.message?.content || '';
}

export function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('AI nevrátila JSON.');
  return JSON.parse(text.slice(start, end + 1));
}

export async function generateQuestions(params) {
  const { providers, default: def } = availableProviders();
  const provider = providers.find((p) => p.id === params.provider)?.id || def;
  if (!provider) throw new Error('Žádná AI služba není nakonfigurována (viz .env).');
  const count = Math.min(30, Math.max(1, Number(params.count) || 10));
  const prompt = buildPrompt({ ...params, count });
  const raw = provider === 'anthropic' ? await callAnthropic(prompt)
    : provider === 'azure' ? await callAzure(prompt) : await callOpenAI(prompt);
  const parsed = extractJson(raw);
  const questions = normalizeQuestions(parsed.questions).filter((q) => q.text.trim());
  if (!questions.length) throw new Error('AI nevytvořila žádné použitelné otázky, zkuste upřesnit zadání.');
  return { title: String(parsed.title || params.topic || 'Nový kvíz').slice(0, 200), questions };
}
