// Pastelový vzhled kvízu: každý kvíz má vlastní odstín a vzor pozadí. Sdílí ho server (posílá vzhled do hry)
// i prohlížeč (karty v knihovně, editor, projektor, telefony), proto tu není nic, co závisí na DOM.

/** Odstíny palety (OKLCH hue) – v editoru jako kolečka na výběr. */
export const PASTEL_HUES = [0, 30, 60, 95, 130, 160, 190, 215, 245, 275, 305, 335];

/** Vzory pozadí: znaky, které se pomalu vznášejí po projektoru i telefonech. */
export const PATTERNS = {
  bubliny: { label: 'Bubliny', glyphs: ['●', '○'] },
  kvetiny: { label: 'Kytičky', glyphs: ['✿', '❀'] },
  hvezdy: { label: 'Hvězdičky', glyphs: ['✦', '★'] },
  srdicka: { label: 'Srdíčka', glyphs: ['♥', '♡'] },
  obrazce: { label: 'Obrazce', glyphs: ['▲', '■', '◆', '●'] },
  vlnky: { label: 'Vlnky', glyphs: ['〰', '∿'] },
};
const PATTERN_KEYS = Object.keys(PATTERNS);

/** Ověří vzhled z editoru nebo importu; neplatný = null (kvíz pak dostane vzhled podle svého čísla). */
export function cleanLook(v) {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== 'object') return null;
  const hue = Math.round(Number(v.hue));
  if (!Number.isFinite(hue)) return null;
  return { hue: ((hue % 360) + 360) % 360, pattern: PATTERNS[v.pattern] ? v.pattern : PATTERN_KEYS[0] };
}

/** Vzhled kvízu: uložený, jinak odvozený z čísla kvízu (zlatý úhel – sousední kvízy mají hodně odlišné barvy). */
export function quizLook(q) {
  const saved = cleanLook(q?.look);
  if (saved) return saved;
  const n = Math.abs(Number(q?.id) || 0);
  return { hue: Math.round((n * 137.508) % 360), pattern: PATTERN_KEYS[n % PATTERN_KEYS.length] };
}

export const randomLook = () => ({
  hue: Math.floor(Math.random() * 360),
  pattern: PATTERN_KEYS[Math.floor(Math.random() * PATTERN_KEYS.length)],
});
