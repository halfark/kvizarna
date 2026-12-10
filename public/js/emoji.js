// Hravé ikonky: emoji v textu se nahradí obrázky Fluent Emoji 3D (Microsoft, MIT), vybrané animacemi Noto Emoji
// (Google, CC BY 4.0). Na všech zařízeních pak vypadají stejně. Soubor generuje scripts/emoji-js.mjs – needitujte ručně.
const STATIC = new Set('1f300 1f30a 1f313 1f319 1f332 1f342 1f343 1f384 1f389 1f393 1f39e 1f3a8 1f3a9 1f3af 1f3b2 1f3b5 1f3c1 1f3c5 1f3c6 1f3f7 1f438 1f43e 1f440 1f441 1f44b 1f44d 1f44f 1f464 1f465 1f490 1f49c 1f4a3 1f4aa 1f4ac 1f4c1 1f4c2 1f4c4 1f4c8 1f4ca 1f4cb 1f4cc 1f4cd 1f4da 1f4dd 1f4f2 1f4f7 1f4fa 1f4fd 1f500 1f507 1f50a 1f50d 1f512 1f513 1f514 1f517 1f518 1f522 1f525 1f52d 1f531 1f5bc 1f5d1 1f5fa 1f602 1f60d 1f610 1f615 1f61e 1f62c 1f62e 1f641 1f642 1f648 1f64c 1f680 1f6a9 1f6aa 1f7e2 1f90d 1f947 1f948 1f949 1f976 1f989 1f98a 1f9ca 1f9e3 1f9e9 1f9f9 2194 2195 21a9 231b 2328 23ee 23f1 23f3 23f8 23f9 25b6 25c0 2600 2601 2665 2694 2696 26a0 26aa 26c4 2705 270b 270d 270f 2714 2728 2744 274c 2753 2764 2795 2796 27a1 2b06 2b07 2b50 3030'.split(' '));
const ANIM = new Set('1f389 1f3c6 1f44f 1f525 1f60d 1f610 1f61e 1f641 1f642 1f64c 1f947 1f948 1f949 1f976 2728 2b50'.split(' '));
const RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?|[\u{1F3FB}-\u{1F3FF}])*|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
const QUICK = /[\u2190-\u2BFF\u3030\u303D\u3297\u3299\uD83C-\uD83E]/;
// Kde obrázek být nemůže nebo nemá: formulářové prvky, skripty, SVG, 3D scéna, editovatelný text.
const SKIP = 'script,style,textarea,input,select,option,title,svg,canvas,code,pre,[contenteditable],.no-emoji';
const codeOf = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).filter((c) => c !== 'fe0f').join('-');

function img(e, code) {
  const i = document.createElement('img');
  i.className = 'emo';
  i.alt = e;
  i.draggable = false;
  i.decoding = 'async';
  i.src = `/img/emoji/${code}${ANIM.has(code) ? '.a' : ''}.webp`;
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
