import { el, api } from './common.js';

/*
 Import prezentace jako snímků kvízu.
 PowerPoint / Impress převede server (LibreOffice) do PDF, PDF vykreslíme po stránkách pomocí pdf.js do obrázků
 a nahrajeme je jako média. Z .pptx bereme i nadpisy (pro seznam v editoru) a poznámky řečníka.
*/

const PDFJS = '/vendor/pdfjs/';
const EXT = ['.pptx', '.ppsx', '.ppt', '.pps', '.odp', '.pdf'];
export const PRESENTATION_ACCEPT = EXT.join(',');
const MAX_W = 1920;
const MAX_H = 1440;

/** Vrací { slides: [otázky typu 'slide'], faithful } – faithful = false, když server neměl LibreOffice (jen texty a obrázky). */
export async function importPresentation(file) {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!EXT.includes(ext)) throw new Error('Vyberte prezentaci PowerPoint (.pptx, .ppt), LibreOffice (.odp) nebo PDF.');
  const ui = progressDialog(file.name);
  try {
    let data;
    let meta = [];
    if (ext === '.pdf') {
      data = await file.arrayBuffer();
    } else {
      ui.set('Nahrávám a převádím prezentaci… (u velkých souborů i minutu)');
      const fd = new FormData();
      fd.append('file', file);
      const r = await api('/presentations', { body: fd });
      if (!r.pdf) return { slides: r.slides.map(textSlide), faithful: false };
      meta = r.slides;
      ui.set('Stahuji převedenou prezentaci…');
      const res = await fetch(r.pdf);
      if (!res.ok) throw new Error('Převedenou prezentaci se nepodařilo stáhnout.');
      data = await res.arrayBuffer();
    }
    return { slides: await renderPdf(data, meta, ui), faithful: true };
  } finally {
    ui.close();
  }
}

const slide = (extra) => ({ id: crypto.randomUUID(), type: 'slide', text: '', body: '', notes: '', full: false, media: null, points: 'none', time: 0, manualStart: false, ...extra });
const textSlide = (s) => slide({ text: s.title, body: s.body, notes: s.notes, media: s.image ? { kind: 'image', url: s.image } : null });

async function renderPdf(data, meta, ui) {
  ui.set('Načítám snímky…');
  const pdfjs = await import(`${PDFJS}pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`;
  // disableFontFace: písmo kreslíme jako křivky – nečeká se na načtení písem, takže import běží i v kartě na pozadí.
  const task = pdfjs.getDocument({
    data, disableFontFace: true, cMapUrl: `${PDFJS}cmaps/`, standardFontDataUrl: `${PDFJS}standard_fonts/`, wasmUrl: `${PDFJS}wasm/`, iccUrl: `${PDFJS}iccs/`,
  });
  try {
    const doc = await task.promise;
    // LibreOffice skryté snímky do PDF nedává; kdyby tam přece byly, přeskočíme je.
    const visible = meta.filter((m) => !m.hidden);
    const map = doc.numPages === visible.length ? visible : doc.numPages === meta.length ? meta : visible;
    const slides = [];
    const uploads = [];
    const limit = pool(3);
    for (let i = 1; i <= doc.numPages; i++) {
      if (ui.cancelled) throw new Error('Import byl zrušen.');
      const m = map[i - 1] || {};
      if (m.hidden) continue;
      ui.set(`Převádím snímek ${i} z ${doc.numPages}…`, (i - 1) / doc.numPages);
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(MAX_W / base.width, MAX_H / base.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: '#ffffff' }).promise;
      const title = m.title || await pageTitle(page);
      const blob = await canvasBlob(canvas);
      canvas.width = 0;
      page.cleanup();
      const q = slide({ text: title, notes: m.notes || '', full: true });
      slides.push(q);
      uploads.push(limit(async () => { q.media = { kind: 'image', url: await upload(blob, i) }; }));
    }
    ui.set('Ukládám snímky…', 1);
    await Promise.all(uploads);
    return slides;
  } finally {
    task.destroy();
  }
}

/** Nadpis stránky PDF = text psaný největším písmem (u PDF bez .pptx nemáme nic lepšího). */
async function pageTitle(page) {
  const items = (await page.getTextContent()).items.filter((x) => x.str?.trim());
  const size = (x) => Math.hypot(x.transform[2], x.transform[3]);
  const max = Math.max(0, ...items.map(size));
  return items.filter((x) => size(x) >= max * 0.9).map((x) => x.str.trim()).join(' ').replace(/\s+/g, ' ').slice(0, 200);
}

function canvasBlob(canvas) {
  const as = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  // WebP je pro snímky s textem nejmenší; Safari ho neumí uložit, tam použijeme JPEG.
  return as('image/webp', 0.85).then((b) => (b?.type === 'image/webp' ? b : as('image/jpeg', 0.9)));
}

async function upload(blob, i) {
  const fd = new FormData();
  fd.append('file', blob, `snimek-${i}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`);
  return (await api('/upload', { body: fd })).url;
}

/** Nejvýš n souběžných úloh. */
function pool(n) {
  let active = 0;
  const waiting = [];
  const next = () => { if (active < n && waiting.length) { active++; waiting.shift()(); } };
  return (task) => new Promise((resolve, reject) => {
    waiting.push(() => task().then(resolve, reject).finally(() => { active--; next(); }));
    next();
  });
}

function progressDialog(name) {
  const text = el('p', {}, 'Připravuji…');
  const bar = el('progress', { style: { width: '100%' } });
  const ui = {
    cancelled: false,
    set(msg, p) { text.textContent = msg; if (p == null) bar.removeAttribute('value'); else bar.value = p; },
    close() { dlg.close(); dlg.remove(); },
  };
  const dlg = el('dialog', { class: 'progress-dlg' },
    el('h2', {}, '📊 Import prezentace'), el('p', { class: 'muted', style: { overflowWrap: 'anywhere' } }, name), text, bar,
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } },
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { ui.cancelled = true; text.textContent = 'Ruším…'; } }, 'Zrušit')));
  dlg.addEventListener('cancel', (e) => e.preventDefault());
  document.body.append(dlg);
  dlg.showModal();
  return ui;
}
