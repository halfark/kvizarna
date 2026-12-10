// Vygeneruje public/js/emoji.js podle obrázků v public/img/emoji (<kód>.webp = Fluent 3D, <kód>.a.webp = animace Noto).
// Spuštění: node scripts/emoji-js.mjs (po přidání nebo odebrání obrázku).
import fs from 'node:fs';
const dir = 'public/img/emoji';
const files = fs.readdirSync(dir);
const stat = files.filter((f) => /^[0-9a-f-]+\.webp$/.test(f)).map((f) => f.slice(0, -5)).sort();
const anim = files.filter((f) => /\.a\.webp$/.test(f)).map((f) => f.slice(0, -7)).sort();
const src = `// Hravé ikonky: emoji v textu se nahradí obrázky Fluent Emoji 3D (Microsoft, MIT), vybrané animacemi Noto Emoji
// (Google, CC BY 4.0). Na všech zařízeních pak vypadají stejně. Soubor generuje scripts/emoji-js.mjs – needitujte ručně.
const STATIC = new Set('${stat.join(' ')}'.split(' '));
const ANIM = new Set('${anim.join(' ')}'.split(' '));
const RE = /\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic}\\uFE0F?|[\\u{1F3FB}-\\u{1F3FF}])*|[\\u{1F1E6}-\\u{1F1FF}]{2}/gu;
const QUICK = /[\\u2190-\\u2BFF\\u3030\\u303D\\u3297\\u3299\\uD83C-\\uD83E]/;
// Kde obrázek být nemůže nebo nemá: formulářové prvky, skripty, SVG, 3D scéna, editovatelný text.
const SKIP = 'script,style,textarea,input,select,option,title,svg,canvas,code,pre,[contenteditable],.no-emoji';
const codeOf = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).filter((c) => c !== 'fe0f').join('-');

function img(e, code) {
  const i = document.createElement('img');
  i.className = 'emo';
  i.alt = e;
  i.draggable = false;
  i.decoding = 'async';
  i.src = \`/img/emoji/\${code}\${ANIM.has(code) ? '.a' : ''}.webp\`;
  i.onerror = () => i.replaceWith(e);       // obrázek chybí → zůstane obyčejné emoji
  return i;
}

function swapText(node) {
  const text = node.nodeValue;
  if (!text || !QUICK.test(text)) return;
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP)) return;
  let last = 0, frag = null;
  for (const m of text.matchAll(RE)) {
    const code = codeOf(m[0]);
    if (!STATIC.has(code)) continue;
    frag ??= document.createDocumentFragment();
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(img(m[0], code));
    last = m.index + m[0].length;
  }
  if (!frag) return;
  if (last < text.length) frag.append(text.slice(last));
  node.replaceWith(frag);
}

export function emojify(root = document.body) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) return swapText(root);
  if (root.nodeType !== Node.ELEMENT_NODE || root.closest?.(SKIP)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(swapText);
}

// Hlídá změny stránky (aplikace kreslí obsah průběžně) a nové emoji hned nahradí, ještě před vykreslením.
function start() {
  emojify(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') swapText(m.target);
      else for (const n of m.addedNodes) emojify(n);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
if (typeof document !== 'undefined' && !window.__emojiOff) {
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
}
`;
fs.writeFileSync('public/js/emoji.js', src);
console.log('emoji.js:', stat.length, 'obrázků,', anim.length, 'animací');
