// Vyhodnocení odpovědí – společné pro živý kvíz i Berounskou koulovanou.
import { normText } from './questions.js';
import { isMath, evaluateMath, sanitizeMath } from '../public/js/mathq.js';
import { isMore, evaluateMore, sanitizeMore } from '../public/js/moreq.js';

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

/** Volná textová odpověď: shoda po normalizaci, u delších slov tolerujeme 1 překlep. */
function textMatches(answer, accepted) {
  const a = normText(answer);
  if (!a) return false;
  return accepted.some((acc) => {
    const b = normText(acc);
    return a === b || (b.length >= 5 && levenshtein(a, b) <= 1);
  });
}

/** Vyhodnotí odpověď. Vrací { correct, fraction } nebo null u nehodnocených typů. */
export function evaluate(q, ans) {
  if (isMath(q.type)) return evaluateMath(q, ans);
  if (isMore(q.type)) return evaluateMore(q, ans);
  switch (q.type) {
    case 'choice': {
      const correct = q.options.map((o, i) => (o.correct ? i : -1)).filter((i) => i >= 0);
      if (q.multi) {
        const set = new Set(Array.isArray(ans) ? ans.map(Number) : []);
        const ok = set.size === correct.length && correct.every((i) => set.has(i));
        return { correct: ok, fraction: ok ? 1 : 0 };
      }
      const ok = correct.includes(Number(ans));
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'truefalse': {
      const ok = Boolean(q.options[Number(ans)]?.correct);
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'reveal': {
      const ok = q.options.length ? Boolean(q.options[Number(ans)]?.correct) : textMatches(ans, q.accepted);
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'text': {
      const ok = textMatches(ans, q.accepted);
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'order': {
      const arr = Array.isArray(ans) ? ans.map(Number) : [];
      if (arr.length !== q.items.length) return { correct: false, fraction: 0 };
      const hits = arr.filter((v, i) => v === i).length;
      return { correct: hits === arr.length, fraction: hits / arr.length };
    }
    case 'match': {
      // ans[i] = index pravé položky přiřazené k levé položce i; body poměrně podle správných dvojic.
      const arr = Array.isArray(ans) ? ans : [];
      const n = q.pairs.length;
      const hits = q.pairs.filter((_, i) => arr[i] === i).length;
      return { correct: n > 0 && hits === n, fraction: n ? hits / n : 0 };
    }
    case 'pin': {
      const x = Number(ans?.x), y = Number(ans?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return { correct: false, fraction: 0 };
      const aspect = q.pin.aspect || 1;
      const dist = Math.hypot(x - q.pin.x, (y - q.pin.y) / aspect);
      const ok = dist <= q.pin.r;
      return { correct: ok, fraction: ok ? 1 : 0, dist };
    }
    default:
      return null;
  }
}

export function sanitizeAnswer(q, ans) {
  if (isMath(q.type)) return sanitizeMath(q, ans);
  if (isMore(q.type)) return sanitizeMore(q, ans);
  switch (q.type) {
    case 'choice':
      if (q.multi) return [...new Set((Array.isArray(ans) ? ans : []).map(Number))].filter((i) => i >= 0 && i < q.options.length);
      return Number.isInteger(Number(ans)) && ans >= 0 && ans < q.options.length ? Number(ans) : null;
    case 'truefalse':
    case 'poll':
      return Number.isInteger(Number(ans)) && ans >= 0 && ans < q.options.length ? Number(ans) : null;
    case 'reveal':
      if (q.options.length) return Number.isInteger(Number(ans)) && ans >= 0 && ans < q.options.length ? Number(ans) : null;
      return String(ans ?? '').slice(0, 100).trim() || null;
    case 'text':
      return String(ans ?? '').slice(0, 100).trim() || null;
    case 'order':
      return Array.isArray(ans) ? ans.slice(0, q.items.length).map(Number) : null;
    case 'match': {
      if (!Array.isArray(ans)) return null;
      const n = q.pairs.length;
      return Array.from({ length: n }, (_, i) => { const v = Number(ans[i]); return Number.isInteger(v) && v >= 0 && v < n ? v : -1; });
    }
    case 'pin':
      return ans && Number.isFinite(Number(ans.x)) && Number.isFinite(Number(ans.y))
        ? { x: Math.min(100, Math.max(0, Number(ans.x))), y: Math.min(100, Math.max(0, Number(ans.y))) } : null;
    case 'wordcloud': {
      const words = (Array.isArray(ans) ? ans : [ans]).map((w) => String(w ?? '').trim().slice(0, 30)).filter(Boolean);
      return words.length ? words.slice(0, q.maxWords || 1) : null;
    }
    default:
      return null;
  }
}
