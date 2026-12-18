import { $, el, api, loadTeacher, toast, SHAPES, shapeIcon, TYPE_INFO, renderMedia, guessMediaKind, revealImage, metaPicker, tagsPicker, gradeLabel, shrinkImage } from './common.js';
import { importPresentation, PRESENTATION_ACCEPT } from './slides-import.js';
import { PASTEL_HUES, PATTERNS, quizLook, randomLook } from './pastel.js';
import { isMath, parseNumber, fmtNum, fmtFrac, expectedPoints } from './mathq.js';
import { numberLine, angleView, fractionView, gridView, prettyExpr } from './mathui.js';
import { isMore, parseCloze } from './moreq.js';

const id = new URLSearchParams(location.search).get('id');
let quiz = null;
let sel = 0;
let dirty = false;
let saveTimer = null;

const DEFAULTS = {
  choice: () => ({ options: [{ text: '', correct: true }, { text: '', correct: false }, { text: '', correct: false }, { text: '', correct: false }], multi: false }),
  truefalse: () => ({ options: [{ text: 'Pravda', correct: true }, { text: 'Nepravda', correct: false }] }),
  order: () => ({ items: ['', '', '', ''], time: 30 }),
  match: () => ({ pairs: [1, 2, 3].map(() => ({ left: { text: '', img: '' }, right: { text: '', img: '' } })), time: 40 }),
  pin: () => ({ pin: { x: 50, y: 50, r: 8, aspect: 1 }, time: 30 }),
  reveal: () => ({ options: [{ text: '', correct: true }, { text: '', correct: false }, { text: '', correct: false }, { text: '', correct: false }], reveal: { cols: 6, rows: 4 }, accepted: [], time: 30 }),
  text: () => ({ accepted: [''], time: 30 }),
  wordcloud: () => ({ maxWords: 3, points: 'none', time: 60 }),
  open: () => ({ display: 'visible', maxAnswers: 3, allowVotes: true, showNames: false, points: 'none', time: 0 }),
  number: () => ({ num: { value: '', tol: 0, unit: '' }, time: 45 }),
  numline: () => ({ line: { min: 0, max: 2, den: 4, valueText: '3/4', tol: 0 }, time: 30 }),
  expr: () => ({ expr: { answers: [''], strict: false }, time: 60 }),
  grid: () => ({ grid: { cols: 10, rows: 8, axes: false, mode: 'polygon', area: 6, perimeter: null, points: [], given: [] }, time: 60 }),
  angle: () => ({ angle: { value: 60, tol: 5, protractor: true }, time: 30 }),
  fraction: () => ({ frac: { shape: 'circle', parts: 8, num: 3, den: 4 }, time: 30 }),
  cloze: () => ({ cloze: { text: '' }, time: 60 }),
  sort: () => ({ sort: { groups: [{ name: '', items: [] }, { name: '', items: [] }] }, time: 60 }),
  label: () => ({ label: { marks: [], extra: [] }, time: 60 }),
  scale: () => ({ scale: { kind: 'stars', left: '', right: '' }, points: 'none', time: 0 }),
  draw: () => ({ draw: { grid: false }, points: 'none', time: 120 }),
  poll: () => ({ options: [{ text: '' }, { text: '' }], points: 'none' }),
  slide: () => ({ body: '', points: 'none', time: 0 }),
};

function newQuestion(type) {
  return { id: crypto.randomUUID(), type, text: '', time: 20, points: 'standard', manualStart: false, media: null, ...DEFAULTS[type]() };
}

async function init() {
  const me = await loadTeacher();
  for (const p of me.ai.providers) $('#aiProvider').append(el('option', { value: p.id, selected: p.id === me.ai.default }, p.label));
  if (!me.ai.providers.length) $('#btnAiAdd').classList.add('hidden');

  quiz = await api(`/quizzes/${id}`);
  if (!quiz.canEdit) { toast('Tento kvíz nemůžete upravovat', true); return; }
  $('#title').value = quiz.title;
  $('#shared').checked = quiz.shared;
  // Předmět, ročník a popis – podle nich se kvíz řadí do složek a AI volí obtížnost.
  $('#quizMeta').append(el('div', { class: 'meta-grid' },
    metaPicker(me, quiz, changed),
    el('div', {}, el('label', {}, 'Jazyk ovládání pro žáky'),
      el('select', { onchange: (e) => { quiz.lang = e.target.value; changed(); } },
        [['auto', 'Automaticky (AJ u angličtiny)'], ['cs', 'Čeština'], ['en', 'English']]
          .map(([v, l]) => el('option', { value: v, selected: (quiz.lang || 'auto') === v }, l)))),
    el('div', { class: 'meta-wide' }, el('label', {}, 'Popis (nepovinné)'),
      el('input', { value: quiz.description || '', maxlength: 1000, placeholder: 'např. opakování před písemkou, kapitola 4',
        oninput: (e) => { quiz.description = e.target.value; changed(); } })),
    // Klíčová slova – štítky pro hledání a třídění v přehledu kvízů.
    tagsPicker(quiz, changed, api('/tags'))),
    lookPicker());
  $('#typePicker').append(...Object.entries(TYPE_INFO).map(([t, info]) => el('button', { onclick: () => addQuestion(t) },
    el('span', { class: 'ico' }, info.ico), el('b', {}, info.label), el('div', { class: 'muted', style: { fontSize: '.8em' } }, info.desc))));
  renderList();
  renderEdit();
  if (sessionStorage.getItem('kvz:importNote')) {
    sessionStorage.removeItem('kvz:importNote');
    toast('Na serveru chybí LibreOffice, snímky jsou převedené jen jako text a obrázky. Pro přesný vzhled nahrajte prezentaci jako PDF.', true);
  }
}

/** Vlastní pastelový vzhled kvízu: odstín, vzor a náhled (projektor v pastelovém motivu, karta v knihovně). */
function lookPicker() {
  const box = el('div', { class: 'look-picker' });
  const set = (patch) => { quiz.look = { ...quizLook(quiz), ...patch }; changed(); draw(); };
  const draw = () => {
    const look = quizLook(quiz);
    box.replaceChildren(
      el('label', {}, 'Pastelový vzhled kvízu'),
      el('div', { class: 'look-row' },
        el('div', { class: 'look-preview pastel-tint', style: `--ph:${look.hue}`, 'aria-hidden': 'true' },
          el('b', {}, quiz.title || $('#title').value || 'Kvíz'),
          el('span', {}, PATTERNS[look.pattern].glyphs.join(' '))),
        el('div', {},
          el('div', { class: 'look-hues', role: 'radiogroup', 'aria-label': 'Barva' }, PASTEL_HUES.map((h) => el('button', {
            type: 'button', class: `look-hue${Math.abs(look.hue - h) < 1 ? ' on' : ''}`, role: 'radio', 'aria-checked': String(Math.abs(look.hue - h) < 1),
            title: 'Barva', style: `--ph:${h}`, onclick: () => set({ hue: h }) }))),
          el('div', { class: 'look-patterns' },
            Object.entries(PATTERNS).map(([k, v]) => el('button', { type: 'button', class: `chip${look.pattern === k ? ' active' : ''}`, onclick: () => set({ pattern: k }) },
              `${v.glyphs[0]} ${v.label}`)),
            el('button', { type: 'button', class: 'chip', title: 'Náhodný vzhled', onclick: () => set(randomLook()) }, '🎲 Náhodně')))),
      el('div', { class: 'muted', style: { fontSize: '.85em', marginTop: '.3em' } }, 'Projeví se na projektoru i mobilních zařízeních žáků v motivu 🎨 Pastelový a na kartě kvízu v knihovně.'));
  };
  draw();
  return box;
}

function changed() {
  dirty = true;
  $('#saveState').textContent = 'Neuloženo';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 1500);
}

async function save() {
  clearTimeout(saveTimer);
  if (!quiz) return;
  try {
    $('#saveState').textContent = 'Ukládám…';
    await api(`/quizzes/${id}`, { method: 'PUT', body: { title: $('#title').value, description: quiz.description, subject: quiz.subject, grade: quiz.grade, gradeTo: quiz.gradeTo, lang: quiz.lang, look: quiz.look, tags: quiz.tags, shared: $('#shared').checked, questions: quiz.questions } });
    dirty = false;
    $('#saveState').textContent = 'Uloženo ✓';
  } catch (e) {
    $('#saveState').textContent = 'Chyba ukládání';
    toast(e.message, true);
  }
}

$('#btnSave').onclick = save;
$('#title').oninput = changed;
$('#shared').onchange = changed;
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } });

function addQuestion(type) {
  quiz.questions.splice(sel + 1, 0, newQuestion(type));
  sel = quiz.questions.length === 1 ? 0 : sel + 1;
  $('#dlgType').close();
  changed();
  renderList();
  renderEdit();
}
$('#btnAdd').onclick = () => $('#dlgType').showModal();

// Banka otázek: hledání v otázkách vlastních a sdílených kvízů, vybrané se vloží jako kopie za vybranou otázku.
$('#btnBank').onclick = () => {
  $('#dlgType').close();
  const input = el('input', { type: 'search', placeholder: 'Hledat např. „fotosyntéza“, „Present Simple“, „zlomky“…', style: { flex: 1 } });
  const onlySubject = el('input', { type: 'checkbox', checked: Boolean(quiz.subject) });
  const list = el('div', { class: 'bank-list' });
  let added = 0, timer;
  const search = async () => {
    const qs = new URLSearchParams({ q: input.value, exclude: quiz.id || 0, ...(onlySubject.checked && quiz.subject ? { subject: quiz.subject } : {}) });
    list.replaceChildren(el('p', { class: 'muted' }, 'Hledám…'));
    try {
      const items = await api(`/question-bank?${qs}`);
      list.replaceChildren(...(items.length ? items.map((it) => {
        const q = it.question;
        const detail = q.options?.length ? q.options.map((o) => (o.correct ? `✔ ${o.text}` : o.text)).join(' · ')
          : q.items?.length ? q.items.join(' → ') : q.pairs?.length ? q.pairs.map((p) => `${p.left.text || '🖼️'} – ${p.right.text || '🖼️'}`).join(' · ')
            : q.accepted?.length ? `✔ ${q.accepted.join(' / ')}` : '';
        const btn = el('button', { class: 'btn small', onclick: () => {
          const c = structuredClone(q); c.id = crypto.randomUUID();
          quiz.questions.splice(sel + 1, 0, c); sel = quiz.questions.length === 1 ? 0 : sel + 1;
          added++; changed(); renderList(); renderEdit();
          btn.textContent = '✔ Vloženo'; btn.disabled = true;
        } }, '+ Vložit');
        return el('div', { class: 'bank-item' },
          el('div', { class: 'bank-main' },
            el('div', {}, el('span', { title: TYPE_INFO[q.type]?.label }, `${TYPE_INFO[q.type]?.ico || ''} `), el('b', {}, q.text || '(bez textu)')),
            detail ? el('div', { class: 'muted bank-detail' }, detail) : null,
            el('div', { class: 'muted bank-src' }, `z kvízu „${it.quizTitle}“ (${it.owner}${it.grade ? `, ${gradeLabel(it.grade, it.gradeTo)}` : ''})`)),
          q.media?.kind === 'image' ? el('img', { class: 'bank-thumb', src: q.media.url, alt: '' }) : null,
          btn);
      }) : [el('p', { class: 'muted' }, input.value ? 'Nic nenalezeno. Zkuste jiné slovo nebo vypněte filtr předmětu.' : 'Žádné otázky k nabídnutí.')]));
    } catch (e) { list.replaceChildren(el('p', { class: 'muted' }, e.message)); }
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 300); };
  onlySubject.onchange = search;
  const dlg = el('dialog', { class: 'bank-dlg' },
    el('h2', {}, '📚 Banka otázek'),
    el('p', { class: 'muted', style: { marginTop: 0 } }, 'Otázky z vašich kvízů a z kvízů, které kolegové sdílejí. Vložená otázka je kopie – můžete ji upravit, originál se nezmění.'),
    el('div', { class: 'row', style: { gap: '.6em', alignItems: 'center', flexWrap: 'wrap' } }, input,
      quiz.subject ? el('label', { class: 'inline', style: { margin: 0 } }, onlySubject, ` jen ${quiz.subject}`) : null),
    list,
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn', onclick: () => dlg.close() }, 'Hotovo')));
  dlg.addEventListener('close', () => { dlg.remove(); if (added) toast(`Vloženo: ${added}`); });
  document.body.append(dlg);
  dlg.showModal();
  input.focus();
  search();
};

function renderList() {
  const qs = quiz.questions;
  $('#qList').replaceChildren(...qs.map((q, i) => el('div', {
    class: `q-item${i === sel ? ' active' : ''}`,
    onclick: () => { sel = i; renderList(); renderEdit(); },
  }, el('b', {}, i + 1),
  q.type === 'slide' && q.media?.kind === 'image' ? el('img', { class: 'q-thumb', src: q.media.url, alt: '', loading: 'lazy' }) : el('span', {}, TYPE_INFO[q.type].ico),
  el('span', { class: 't' }, q.text || el('i', { class: 'muted' }, TYPE_INFO[q.type].label)))));
}

function move(delta) {
  const j = sel + delta;
  if (j < 0 || j >= quiz.questions.length) return;
  const qs = quiz.questions;
  [qs[sel], qs[j]] = [qs[j], qs[sel]];
  sel = j;
  changed(); renderList(); renderEdit();
}

/* ---------- Pomocné prvky formuláře ---------- */
const field = (label, input) => el('div', {}, el('label', {}, label), input);
function textInput(obj, key, opts = {}) {
  const tag = opts.multiline ? 'textarea' : 'input';
  return el(tag, { value: obj[key] ?? '', placeholder: opts.placeholder || '', maxlength: opts.max || 500, rows: opts.rows || 3,
    oninput: (e) => { obj[key] = e.target.value; changed(); if (opts.list) renderList(); } });
}
function numInput(obj, key, min, max, after) {
  return el('input', { type: 'number', min, max, value: obj[key], style: { maxWidth: '8em' },
    oninput: (e) => { obj[key] = Number(e.target.value); changed(); after?.(); } });
}

function mediaEditor(q, { required = false, imageOnly = false, onChange } = {}) {
  const box = el('div');
  const preview = el('div', { class: 'media-preview' });
  const urlIn = el('input', { placeholder: imageOnly ? 'URL obrázku' : 'URL obrázku, videa, zvuku nebo odkaz na YouTube', value: q.media?.url?.startsWith('/uploads/') ? '' : q.media?.url || '' });
  const file = el('input', { type: 'file', accept: imageOnly ? 'image/*' : 'image/*,video/mp4,video/webm,audio/*', class: 'hidden' });

  const draw = () => {
    preview.replaceChildren();
    if (q.media) {
      if (!onChange) preview.append(renderMedia(q.media));
      if (q.media.kind === 'youtube' && !imageOnly) {
        preview.append(el('label', { class: 'inline', style: { display: 'block', marginTop: '.4em' } },
          el('input', { type: 'checkbox', checked: Boolean(q.media.hidden), onchange: (e) => { if (e.target.checked) q.media.hidden = true; else delete q.media.hidden; changed(); } }),
          ' Jen zvuk – na projektoru skrýt obraz i název videa (video se ukáže s výsledky)'));
      }
      preview.append(el('button', { class: 'btn small danger', style: { marginTop: '.4em' }, onclick: () => { q.media = null; urlIn.value = ''; changed(); draw(); onChange?.(); } }, 'Odebrat médium'));
    }
  };
  urlIn.onchange = () => {
    const url = urlIn.value.trim();
    q.media = url ? { kind: imageOnly ? 'image' : guessMediaKind(url), url } : null;
    changed(); draw(); onChange?.();
  };
  file.onchange = async () => {
    if (!file.files[0]) return;
    const fd = new FormData();
    try {
      toast('Nahrávám…');
      fd.append('file', await shrinkImage(file.files[0]));
      const r = await api('/upload', { body: fd });
      q.media = { kind: r.kind, url: r.url };
      urlIn.value = '';
      changed(); draw(); onChange?.();
      toast('Nahráno');
    } catch (e) { toast(e.message, true); }
  };
  const fromCommons = async () => {
    const r = await pickCommons();
    if (!r) return;
    q.media = { kind: 'image', url: r.url, credit: r.credit };
    urlIn.value = '';
    changed(); draw(); onChange?.();
  };
  box.append(el('label', {}, imageOnly ? 'Obrázek' : 'Obrázek, video nebo zvuk', required ? ' *' : ''),
    el('div', { class: 'row' }, el('button', { class: 'btn secondary small', onclick: () => file.click() }, '📁 Nahrát soubor'),
      el('button', { class: 'btn secondary small', title: 'Volně použitelné fotografie a kresby s uvedením autora', onclick: fromCommons }, '🔍 Wikimedia Commons'),
      el('span', { class: 'muted' }, 'nebo'), el('div', { style: { flex: 1 } }, urlIn)), file, preview);
  draw();
  return box;
}

/**
 * Hledání obrázku na Wikimedia Commons. Vrátí { url, credit } staženého obrázku, nebo null (zavřeno).
 * Obrázky mají volné licence (CC BY, CC BY-SA, volné dílo) – autor a licence se ukládají a zobrazují u obrázku.
 */
function pickCommons(initial = '') {
  return new Promise((resolve) => {
    let offset = 0, query = '', done = false;
    const grid = el('div', { class: 'commons-grid' });
    const more = el('button', { class: 'btn secondary hidden', onclick: () => run(false) }, 'Načíst další');
    const status = el('p', { class: 'muted' }, 'Tip: anglicky najdete víc (např. „owl“ místo „sova“). Kresby najdete se slovem „clipart“ nebo „drawing“.');
    const input = el('input', { type: 'search', value: String(initial).replace(/_+/g, ' ').slice(0, 60), placeholder: 'Co hledáte? (např. owl, apple, Eiffel tower)' });
    const gif = el('input', { type: 'checkbox', onchange: () => run(true) });
    const finish = (v) => { if (done) return; done = true; dlg.close(); resolve(v); };
    const pick = async (it, btn) => {
      btn.disabled = true;
      status.textContent = 'Stahuji obrázek…';
      try { finish(await api('/images/commons', { body: { title: it.title } })); } catch (err) { status.textContent = err.message; btn.disabled = false; }
    };
    const run = async (fresh) => {
      query = input.value.trim();
      if (!query) return;
      if (fresh) { offset = 0; grid.replaceChildren(); }
      status.textContent = 'Hledám…';
      more.classList.add('hidden');
      try {
        const r = await api(`/images/commons?q=${encodeURIComponent(query)}&offset=${offset}${gif.checked ? '&gif=1' : ''}`);
        grid.append(...r.items.map((it) => {
          const b = el('button', { class: 'commons-item', title: `${it.name}
${it.credit.author} · ${it.credit.license}`, onclick: () => pick(it, b) },
            el('img', { src: it.thumb, alt: it.name, loading: 'lazy' }),
            el('span', {}, `${it.gif ? `🎞️ ${(it.size / 1048576).toFixed(1)} MB · ` : ''}${it.credit.author} · ${it.credit.license}`));
          return b;
        }));
        offset = r.next ?? offset;
        more.classList.toggle('hidden', r.next == null);
        status.textContent = grid.children.length ? 'Klikněte na obrázek – stáhne se do kvízu i s údaji o autorovi.' : 'Nic nenalezeno, zkuste jiné (třeba anglické) slovo.';
      } catch (err) { status.textContent = err.message; }
    };
    const dlg = el('dialog', { class: 'commons-dlg' },
      el('h2', {}, '🔍 Obrázky z Wikimedia Commons'),
      el('form', { class: 'row', style: { flexWrap: 'nowrap' }, onsubmit: (ev) => { ev.preventDefault(); run(true); } },
        el('div', { style: { flex: 1 } }, input), el('button', { class: 'btn' }, 'Hledat')),
      el('label', { class: 'inline' }, gif, '🎞️ Jen animované GIFy (stáhnou se v původní velikosti, nejvýš 8 MB)'),
      status, grid, el('div', { class: 'center' }, more),
      el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '.8em' } }, el('button', { class: 'btn secondary', onclick: () => finish(null) }, 'Zavřít')));
    dlg.addEventListener('close', () => { dlg.remove(); finish(null); });
    document.body.append(dlg);
    dlg.showModal();
    input.focus();
    if (input.value) run(true);
  });
}

function optionsEditor(q, { correctToggle = true, max = 6, fixed = false } = {}) {
  const box = el('div');
  const draw = () => {
    box.replaceChildren(el('label', {}, correctToggle ? 'Možnosti (zaškrtněte správné)' : 'Možnosti'),
      ...q.options.map((o, i) => el('div', { class: `opt-row opt-${i}` },
        el('span', { class: 'swatch' }),
        shapeIcon(i),
        el('input', { type: 'text', value: o.text, maxlength: 200, disabled: fixed, placeholder: `Možnost ${i + 1}`, oninput: (e) => { o.text = e.target.value; changed(); } }),
        correctToggle ? el('input', { type: 'checkbox', checked: o.correct, title: 'Správná odpověď', onchange: (e) => {
          if (!q.multi && e.target.checked) q.options.forEach((x) => (x.correct = false));
          o.correct = e.target.checked;
          changed(); draw();
        } }) : null,
        !fixed && q.options.length > 2 ? el('button', { class: 'btn ghost small', title: 'Odebrat', onclick: () => { q.options.splice(i, 1); changed(); draw(); } }, '✕') : null)),
      !fixed && q.options.length < max ? el('button', { class: 'btn ghost small', onclick: () => { q.options.push({ text: '', correct: false }); changed(); draw(); } }, '+ Přidat možnost') : null);
  };
  draw();
  return box;
}

function listEditor(arr, label, placeholder, { min = 1, max = 8, numbered = false } = {}) {
  const box = el('div');
  const draw = () => box.replaceChildren(el('label', {}, label),
    ...arr.map((v, i) => el('div', { class: 'opt-row' },
      numbered ? el('b', { style: { width: '1.5em' } }, `${i + 1}.`) : null,
      el('input', { type: 'text', value: v, placeholder, maxlength: 150, oninput: (e) => { arr[i] = e.target.value; changed(); } }),
      arr.length > min ? el('button', { class: 'btn ghost small', onclick: () => { arr.splice(i, 1); changed(); draw(); } }, '✕') : null)),
    arr.length < max ? el('button', { class: 'btn ghost small', onclick: () => { arr.push(''); changed(); draw(); } }, '+ Přidat') : null);
  draw();
  return box;
}

/** Spojování: dvojice levá ↔ pravá strana, každá s textem a/nebo obrázkem (2–6 dvojic). */
function pairsEditor(q) {
  const box = el('div');
  const side = (s, ph) => {
    const file = el('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    file.onchange = async () => {
      if (!file.files[0]) return;
      try {
        toast('Nahrávám…');
        const fd = new FormData();
        fd.append('file', await shrinkImage(file.files[0]));
        s.img = (await api('/upload', { body: fd })).url;
        changed(); draw();
      } catch (err) { toast(err.message, true); }
    };
    return el('div', { class: 'pair-side' },
      s.img ? el('div', { class: 'pair-img' }, el('img', { src: s.img, alt: '' }),
        el('button', { class: 'btn ghost small', title: 'Odebrat obrázek', onclick: () => { s.img = ''; changed(); draw(); } }, '✕')) : null,
      el('div', { class: 'row', style: { gap: '.3em', flexWrap: 'nowrap' } },
        el('input', { type: 'text', value: s.text, maxlength: 80, placeholder: s.img ? 'popisek (nepovinné)' : ph, oninput: (ev) => { s.text = ev.target.value; changed(); } }),
        el('button', { class: 'btn secondary small', title: 'Nahrát obrázek', onclick: () => file.click() }, s.img ? 'Změnit' : '+ Obrázek')),
      file);
  };
  const draw = () => box.replaceChildren(
    el('label', {}, 'Správné dvojice (pravá strana se žákům zamíchá) – text, obrázek, nebo obojí'),
    ...q.pairs.map((p, i) => el('div', { class: 'pair-row' },
      el('b', { class: 'pair-n' }, `${i + 1}.`), side(p.left, 'Levá strana'), el('span', { class: 'pair-link' }, '↔'), side(p.right, 'Pravá strana'),
      q.pairs.length > 2 ? el('button', { class: 'btn ghost small', title: 'Odebrat dvojici', onclick: () => { q.pairs.splice(i, 1); changed(); draw(); } }, '✕') : null)),
    q.pairs.length < 6 ? el('button', { class: 'btn ghost small', onclick: () => { q.pairs.push({ left: { text: '', img: '' }, right: { text: '', img: '' } }); changed(); draw(); } }, '+ Přidat dvojici') : null);
  draw();
  return box;
}

function pinEditor(q) {
  const box = el('div');
  const draw = () => {
    box.replaceChildren();
    if (!q.media?.url) return box.append(el('p', { class: 'muted' }, 'Nejdřív vložte obrázek, pak na něj klikněte pro označení správného místa.'));
    const img = el('img', { src: q.media.url, alt: '', style: { maxHeight: '420px' } });
    const zone = el('div', { class: 'pin-zone' });
    const place = () => {
      const a = q.pin.aspect || 1;
      Object.assign(zone.style, { left: `${q.pin.x - q.pin.r}%`, top: `${q.pin.y - q.pin.r * a}%`, width: `${2 * q.pin.r}%`, height: `${2 * q.pin.r * a}%` });
    };
    img.onload = () => { q.pin.aspect = img.naturalWidth / img.naturalHeight; place(); };
    const wrap = el('div', { class: 'pin-wrap', style: { cursor: 'crosshair' }, onclick: (e) => {
      const r = img.getBoundingClientRect();
      q.pin.x = Math.round(((e.clientX - r.left) / r.width) * 1000) / 10;
      q.pin.y = Math.round(((e.clientY - r.top) / r.height) * 1000) / 10;
      place(); changed();
    } }, img, zone);
    const radius = el('input', { type: 'range', min: 2, max: 30, value: q.pin.r, oninput: (e) => { q.pin.r = Number(e.target.value); place(); changed(); } });
    place();
    box.append(el('label', {}, 'Klikněte na správné místo'), wrap, field('Tolerance (velikost oblasti)', radius));
  };
  draw();
  return { node: box, redraw: draw };
}

function revealEditor(q) {
  const box = el('div');
  const draw = () => {
    box.replaceChildren();
    if (q.media?.url) {
      const r = revealImage(q.media.url, q.reveal.cols, q.reveal.rows, q.id);
      r.update(0.35);
      r.node.querySelector('img').style.maxHeight = '300px';
      box.append(el('label', {}, 'Náhled (cca třetina odkryta)'), r.node);
    }
    box.append(el('div', { class: 'row' },
      field('Sloupců', numInput(q.reveal, 'cols', 2, 12, draw)), field('Řádků', numInput(q.reveal, 'rows', 2, 12, draw))));
  };
  draw();
  const mode = el('select', { onchange: (e) => {
    if (e.target.value === 'text') { q.options = []; if (!q.accepted.length) q.accepted.push(''); }
    else if (!q.options.length) q.options = DEFAULTS.reveal().options;
    changed(); renderEdit();
  } }, el('option', { value: 'options', selected: q.options.length > 0 }, 'Výběr z možností'),
  el('option', { value: 'text', selected: !q.options.length }, 'Napsat odpověď'));
  return { node: box, redraw: draw, mode };
}

function renderEdit() {
  const ed = $('#qEdit');
  const q = quiz.questions[sel];
  if (!q) {
    return ed.replaceChildren(el('div', { class: 'center' }, el('h3', {}, 'Kvíz je zatím prázdný'),
      el('button', { class: 'btn', onclick: () => $('#dlgType').showModal() }, '+ Přidat první otázku')));
  }
  const info = TYPE_INFO[q.type];
  const parts = [
    el('div', { class: 'row', style: { justifyContent: 'space-between' } },
      el('h3', { style: { margin: 0 } }, `${info.ico} ${info.label}`),
      el('div', { class: 'row' },
        el('button', { class: 'btn ghost small', onclick: () => move(-1) }, '▲'),
        el('button', { class: 'btn ghost small', onclick: () => move(1) }, '▼'),
        el('button', { class: 'btn ghost small', onclick: () => { const c = structuredClone(q); c.id = crypto.randomUUID(); quiz.questions.splice(sel + 1, 0, c); sel++; changed(); renderList(); renderEdit(); } }, 'Duplikovat'),
        el('button', { class: 'btn danger small', onclick: () => { if (!confirm('Smazat?')) return; quiz.questions.splice(sel, 1); sel = Math.max(0, sel - 1); changed(); renderList(); renderEdit(); } }, 'Smazat'))),
    field(q.type !== 'slide' ? 'Text otázky' : q.full ? 'Název snímku (jen pro seznam v editoru)' : 'Nadpis snímku',
      textInput(q, 'text', { list: true, placeholder: q.type === 'slide' ? 'Nadpis' : 'Na co se ptáte?' })),
  ];

  let pin = null, reveal = null, label = null;
  const imageOnly = q.type === 'pin' || q.type === 'reveal' || q.type === 'label';
  const onMedia = q.type === 'pin' ? () => pin.redraw() : q.type === 'reveal' ? () => reveal.redraw() : q.type === 'label' ? () => label.redraw() : undefined;
  parts.push(mediaEditor(q, { required: imageOnly, imageOnly, onChange: onMedia }));

  switch (q.type) {
    case 'choice':
      parts.push(el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: q.multi, onchange: (e) => { q.multi = e.target.checked; changed(); } }), 'Více správných odpovědí'));
      parts.push(optionsEditor(q));
      break;
    case 'truefalse':
      parts.push(optionsEditor(q, { fixed: true }));
      break;
    case 'poll':
      parts.push(optionsEditor(q, { correctToggle: false }));
      break;
    case 'match':
      parts.push(pairsEditor(q));
      break;
    case 'order':
      parts.push(listEditor(q.items, 'Položky ve SPRÁVNÉM pořadí (studentům se zamíchají)', 'Položka', { min: 2, numbered: true }));
      break;
    case 'text':
      parts.push(listEditor(q.accepted, 'Přijímané odpovědi (nezáleží na velikosti písmen a diakritice, toleruje 1 překlep)', 'Správná odpověď', { max: 20 }));
      break;
    case 'wordcloud':
      parts.push(field('Kolik slov může každý poslat (posílají se postupně po jednom)', numInput(q, 'maxWords', 1, 5)));
      parts.push(field('Zobrazení na projektoru (lze přepnout i během hry)', el('select', { onchange: (e) => { q.display = e.target.value; changed(); } },
        [['visible', 'Zobrazovat hned'], ['hidden', 'Skryté, odkryji sám']].map(([v, l]) => el('option', { value: v, selected: (q.display || 'visible') === v }, l)))));
      break;
    case 'open': {
      const check = (key, label) => el('label', { class: 'inline' },
        el('input', { type: 'checkbox', checked: q[key], onchange: (e) => { q[key] = e.target.checked; changed(); } }), label);
      parts.push(field('Zobrazení odpovědí na projektoru (lze přepnout i během hry)', el('select', { onchange: (e) => { q.display = e.target.value; changed(); } },
        [['visible', 'Zobrazovat hned'], ['approve', 'Nejdřív schvaluji'], ['hidden', 'Skryté, odkryji sám']]
          .map(([v, l]) => el('option', { value: v, selected: q.display === v }, l)))));
      parts.push(field('Kolik odpovědí může každý žák poslat', numInput(q, 'maxAnswers', 1, 5)));
      parts.push(el('div', {}, check('allowVotes', 'Hlasování 👍 pro odpovědi'), check('showNames', 'Zobrazovat jména autorů')));
      break;
    }
    case 'pin':
      pin = pinEditor(q);
      parts.push(pin.node);
      break;
    case 'reveal':
      reveal = revealEditor(q);
      parts.push(reveal.node, field('Způsob odpovědi', reveal.mode));
      parts.push(q.options.length ? optionsEditor(q) : listEditor(q.accepted, 'Přijímané odpovědi', 'Odpověď', { max: 20 }));
      break;
    case 'label':
      label = labelEditor(q);
      parts.push(label.node);
      break;
    default:
      if (isMath(q.type)) parts.push(mathEditor(q));
      else if (isMore(q.type)) parts.push(moreEditor(q));
      break;
    case 'slide':
      if (q.media?.kind === 'image') {
        parts.push(el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: q.full, onchange: (e) => { q.full = e.target.checked; changed(); renderEdit(); } }),
          'Obrázek přes celý snímek – bez nadpisu a textu (např. snímek z PowerPointu)'));
      }
      if (!q.full) parts.push(field('Text snímku', textInput(q, 'body', { multiline: true, rows: 8, max: 3000, placeholder: 'Obsah snímku (odrážky…)' })));
      break;
  }

  if (q.type !== 'slide') {
    const scored = !['poll', 'wordcloud', 'open', 'scale', 'draw'].includes(q.type);
    parts.push(el('div', { class: 'row', style: { marginTop: '.8em', alignItems: 'flex-end' } },
      field('Čas (s)', el('select', { onchange: (e) => { q.time = Number(e.target.value); changed(); } },
        [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 600].map((t) => el('option', { value: t, selected: q.time === t }, t ? `${t} s` : 'bez limitu')))),
      scored ? field('Body', el('select', { onchange: (e) => { q.points = e.target.value; changed(); } },
        [['standard', 'Standardní'], ['double', 'Dvojnásobné'], ['none', 'Bez bodů']].map(([v, l]) => el('option', { value: v, selected: q.points === v }, l)))) : null,
      el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: q.manualStart, onchange: (e) => { q.manualStart = e.target.checked; changed(); } }),
        'Odpovídání spustím ručně (např. po přehrání videa)')));
  }
  parts.push(field('Zdroj informací (na projektoru se ukáže malým písmem dole)',
    textInput(q, 'source', { max: 400, placeholder: 'Např. Wikipedie: Moravský Beroun; www.morberoun.cz' })));
  parts.push(field('Poznámky pro učitele (žáci je neuvidí, na projektoru je ukáže klávesa N)',
    textInput(q, 'notes', { multiline: true, rows: 2, max: 3000, placeholder: 'Co říct, na co se zeptat…' })));
  ed.replaceChildren(...parts);
}

/* ---------- Doplňování, třídění, škála, kreslení ---------- */
function moreEditor(q) {
  const box = el('div', { class: 'mq-editor' });
  switch (q.type) {
    case 'cloze': {
      if (typeof q.cloze !== 'object' || !q.cloze) q.cloze = { text: '' };
      const prev = el('div', { class: 'mo-edit-preview' });
      const draw = () => {
        const { parts, gaps } = parseCloze(q.cloze.text || '');
        prev.replaceChildren(gaps.length ? el('div', {}, el('b', {}, `Náhled (${gaps.length} ${gaps.length === 1 ? 'mezera' : gaps.length < 5 ? 'mezery' : 'mezer'}): `),
          parts.map((x) => (typeof x === 'string' ? x : el('span', { class: `mo-blank ${gaps[x.g].options ? 'sel' : 'ok'}`, title: gaps[x.g].options ? 'výběr z nabídky' : 'žák píše' },
            gaps[x.g].options ? `${gaps[x.g].options[0]} ▾` : gaps[x.g].answers.join(' / ')))))
          : el('span', { class: 'muted' }, 'Zatím žádná mezera – slovo, které má žák doplnit, dejte do hranatých závorek.'));
      };
      const ta = el('textarea', { rows: 5, maxlength: 2000, value: q.cloze.text || '', placeholder: 'Např.: Ps[i|y] štěkal[i|y] na kočku. Hlavní město Francie je [Paříž].',
        oninput: (e) => { q.cloze = { text: e.target.value }; changed(); draw(); } });
      box.append(field('Text s mezerami', ta),
        el('div', { class: 'muted', style: { fontSize: '.9em' } }, '[slovo] = žák slovo napíše (víc správných variant oddělte lomítkem: [moře/moři]). ',
          '[správně|chyba|chyba] = žák vybírá z nabídky, první možnost je správná (žákům se zamíchá). Diakritika se posuzuje přesně (ý ≠ í).'),
        el('div', { class: 'row', style: { marginTop: '.3em' } }, ['[i|y]', '[ý|í]', '[s|z]', '[ě|je]'].map((k) => el('button', { class: 'btn ghost small', type: 'button', onclick: () => {
          const a = ta.selectionStart ?? ta.value.length;
          ta.setRangeText(k, a, ta.selectionEnd ?? a, 'end'); ta.focus(); ta.dispatchEvent(new Event('input'));
        } }, `+ ${k}`))), prev);
      draw();
      break;
    }
    case 'sort': {
      const g = q.sort.groups;
      const list = el('div', { class: 'mo-edit-groups' });
      const draw = () => {
        list.replaceChildren(...g.map((grp, gi) => el('div', { class: `mo-group g${gi}` },
          el('div', { class: 'row', style: { gap: '.3em' } }, el('input', { value: grp.name, placeholder: `Skupina ${gi + 1} (např. Savci)`, maxlength: 60, style: { flex: 1 }, oninput: (e) => { grp.name = e.target.value; changed(); } }),
            g.length > 2 ? el('button', { class: 'btn ghost small', type: 'button', onclick: () => { g.splice(gi, 1); changed(); draw(); } }, '✕') : null),
          el('textarea', { rows: 4, placeholder: 'Položky – každou na nový řádek', value: grp.items.join('\n'),
            oninput: (e) => { grp.items = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 10); changed(); } }))),
        g.length < 4 ? el('button', { class: 'btn ghost small', type: 'button', onclick: () => { g.push({ name: '', items: [] }); changed(); draw(); } }, '+ Další skupina') : null);
      };
      draw();
      box.append(el('label', {}, 'Skupiny a jejich položky (žákům se položky zamíchají)'), list,
        el('div', { class: 'muted', style: { fontSize: '.9em' } }, 'Body poměrně za správně zařazené položky. Doporučeno nejvýš 12 položek celkem.'));
      break;
    }
    case 'scale': {
      const sc = q.scale;
      const opts = el('div', { class: 'row' });
      const draw = () => {
        opts.replaceChildren(
          field('Druh', sel_(sc.kind, [['stars', '⭐ Hvězdičky 1–5'], ['number', '🔢 Čísla'], ['slider', '🎚️ Posuvník 0–100']], (v) => { sc.kind = v; if (v === 'number') { sc.min ??= 1; sc.max ??= 10; } changed(); draw(); })),
          sc.kind === 'number' ? field('Od', numInput(sc, 'min', 0, 10)) : null,
          sc.kind === 'number' ? field('Do', numInput(sc, 'max', 1, 20)) : null,
          field('Popisek vlevo (nejméně)', txt_(sc, 'left', 'vůbec', null, '12em')),
          field('Popisek vpravo (nejvíc)', txt_(sc, 'right', 'úplně', null, '12em')));
      };
      draw();
      box.append(opts, el('div', { class: 'muted', style: { fontSize: '.9em' } }, 'Bez bodů. Na projektoru se ukáže graf odpovědí a průměr. Hodí se na sebehodnocení, názor, odhad.'));
      break;
    }
    case 'draw':
      box.append(check_(q.draw, 'grid', 'Čtverečkovaný papír'),
        el('div', { class: 'muted', style: { fontSize: '.9em' } }, 'Bez bodů. Když k otázce nahrajete obrázek, žáci kreslí přímo do něj (např. „zakresli řeku do mapy“). Kresby se na projektoru ukazují průběžně v galerii, kliknutím se zvětší.'));
      break;
  }
  return box;
}

/** Popisky na obrázek: kliknutím do obrázku přidáte značku a napíšete její název. */
function labelEditor(q) {
  const box = el('div');
  const L = q.label;
  const draw = () => {
    box.replaceChildren();
    if (!q.media?.url) { box.append(el('p', { class: 'muted' }, 'Nejdřív nahrajte obrázek, pak do něj klikáním přidejte značky.')); return; }
    const pic = el('div', { class: 'mo-label-pic edit' }, el('img', { src: q.media.url, alt: '' }));
    pic.addEventListener('click', (e) => {
      if (e.target.closest('.mo-mark') || L.marks.length >= 12) return;
      const r = pic.getBoundingClientRect();
      L.marks.push({ x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 10, text: '' });
      changed(); draw();
      box.querySelectorAll('.mo-mark-input')[L.marks.length - 1]?.focus();
    });
    L.marks.forEach((m, i) => pic.append(el('div', { class: 'mo-mark done', style: { left: `${m.x}%`, top: `${m.y}%` } }, String(i + 1))));
    box.append(el('label', {}, 'Kliknutím do obrázku přidáte značku (nejvýš 12):'), pic,
      ...L.marks.map((m, i) => el('div', { class: 'opt-row' }, el('b', { style: { width: '1.6em' } }, `${i + 1}.`),
        el('input', { class: 'mo-mark-input', value: m.text, placeholder: 'Název tohoto místa', maxlength: 60, oninput: (e) => { m.text = e.target.value; changed(); } }),
        el('button', { class: 'btn ghost small', type: 'button', onclick: () => { L.marks.splice(i, 1); changed(); draw(); } }, '✕'))),
      field('Navíc chybné popisky (nepovinné, oddělte čárkou)', el('input', { value: L.extra.join(', '), maxlength: 300,
        oninput: (e) => { L.extra = e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6); changed(); } })));
  };
  draw();
  return { node: box, redraw: draw };
}

/* ---------- Matematické otázky ---------- */
const sel_ = (value, list, onchange) => el('select', { onchange: (e) => onchange(e.target.value) }, list.map(([v, l]) => el('option', { value: v, selected: String(value) === String(v) }, l)));
const check_ = (obj, key, label, after) => el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: obj[key], onchange: (e) => { obj[key] = e.target.checked; changed(); after?.(); } }), label);
const txt_ = (obj, key, placeholder, after, width = '10em') => el('input', { value: obj[key] ?? '', placeholder, maxlength: 40, style: { maxWidth: width },
  oninput: (e) => { obj[key] = e.target.value; changed(); after?.(); } });
/** Číselné pole, které přijme i prázdnou hodnotu (null). */
const optNum_ = (obj, key, placeholder, after) => el('input', { type: 'number', min: 0, step: 'any', value: obj[key] ?? '', placeholder, style: { maxWidth: '8em' },
  oninput: (e) => { obj[key] = e.target.value === '' ? null : Number(e.target.value); changed(); after?.(); } });
const note_ = () => el('div', { class: 'muted', style: { fontSize: '.9em', marginTop: '.3em' } });
const preview_ = () => el('div', { class: 'mq-edit-preview' });


function mathEditor(q) {
  const box = el('div', { class: 'mq-editor' });
  const prev = preview_();
  const info = note_();
  switch (q.type) {
    case 'number': {
      const n = q.num;
      const draw = () => {
        const v = typeof n.value === 'string' ? parseNumber(n.value) : Number(n.value);
        info.textContent = String(n.value ?? '').trim() === '' ? 'Zadejte správnou hodnotu.' : Number.isFinite(v)
          ? `Uzná se ${n.tol ? `${fmtNum(v - n.tol)} až ${fmtNum(v + n.tol)}` : fmtNum(v)}${n.unit ? ` ${n.unit}` : ''}. Žák může psát desetinnou čárku i tečku, zlomek (3/4) a jednotku za číslem.`
          : '⚠️ Tohle není číslo.';
      };
      box.append(el('div', { class: 'row' }, field('Správná hodnota (např. 12,5 nebo 3/4)', txt_(n, 'value', '12,5', draw)),
        field('Tolerance ±', el('input', { type: 'number', min: 0, step: 'any', value: n.tol, style: { maxWidth: '7em' }, oninput: (e) => { n.tol = Number(e.target.value) || 0; changed(); draw(); } })),
        field('Jednotka (nepovinné)', txt_(n, 'unit', 'cm²', draw, '7em'))), info);
      draw();
      break;
    }
    case 'numline': {
      const l = q.line;
      const draw = () => {
        const v = parseNumber(l.valueText);
        const ok = Number.isFinite(v) && v >= l.min && v <= l.max;
        const onTick = ok && Math.abs(v * l.den - Math.round(v * l.den)) < 1e-6;
        info.textContent = !ok ? '⚠️ Správné číslo musí ležet na ose.' : onTick || l.tol ? `Žák posouvá značku po dílcích 1/${l.den}.`
          : `⚠️ Číslo neleží na dílku osy – zvyšte počet dílků na jednotku, nebo nastavte toleranci.`;
        prev.replaceChildren(l.max > l.min ? numberLine({ min: Number(l.min), max: Number(l.max), den: Math.max(1, Number(l.den) || 1) }, { solution: ok ? v : null, solutionText: l.valueText }).node : '');
      };
      box.append(el('div', { class: 'row' }, field('Osa od', numInput(l, 'min', -1000, 1000, draw)), field('do', numInput(l, 'max', -1000, 1000, draw)),
        field('Dílků na jednotku', numInput(l, 'den', 1, 20, draw)), field('Správné číslo (např. 3/4, −1,5)', txt_(l, 'valueText', '3/4', draw)),
        field('Tolerance ±', el('input', { type: 'number', min: 0, step: 'any', value: l.tol, style: { maxWidth: '7em' }, oninput: (e) => { l.tol = Number(e.target.value) || 0; changed(); draw(); } }))), info, prev);
      draw();
      break;
    }
    case 'expr': {
      const e = q.expr;
      const list = el('div');
      const draw = () => {
        list.replaceChildren(el('label', {}, 'Správné výrazy nebo rovnice (stačí jeden zápis, uzná se i každý rovnocenný)'),
          ...e.answers.map((v, i) => el('div', { class: 'opt-row' },
            el('input', { value: v, placeholder: 'např. 2x + 6, (a+b)^2, x = 3, 3/4', maxlength: 100 }),
            el('span', { class: 'mq-pv' }, v ? prettyExpr(v) : ''),
            e.answers.length > 1 ? el('button', { class: 'btn ghost small', onclick: () => { e.answers.splice(i, 1); changed(); draw(); } }, '✕') : null)),
          e.answers.length < 10 ? el('button', { class: 'btn ghost small', onclick: () => { e.answers.push(''); changed(); draw(); } }, '+ Další zápis') : null);
        // náhled vedle pole se mění při psaní
        list.querySelectorAll('.opt-row').forEach((row, i) => {
          const pv = row.querySelector('.mq-pv');
          row.querySelector('input').oninput = (ev) => { e.answers[i] = ev.target.value; changed(); pv.replaceChildren(prettyExpr(ev.target.value)); };
        });
      };
      draw();
      box.append(list, check_(e, 'strict', 'Uznat jen přesně tento tvar (např. když má žák zlomek zkrátit nebo výraz roznásobit)'),
        el('div', { class: 'muted', style: { fontSize: '.9em' } }, 'Žák píše s klávesami x, ^, √, zlomkem a závorkami a vidí hezký náhled. Bez zaškrtnutí se uzná např. 2(x+3) i 2x+6, u rovnic i prohozené strany.'));
      break;
    }
    case 'angle': {
      const a = q.angle;
      const draw = () => prev.replaceChildren(angleView({ protractor: a.protractor, solution: Math.max(1, Math.min(359, Number(a.value) || 0)) }).node);
      box.append(el('div', { class: 'row' }, field('Velikost úhlu (°)', numInput(a, 'value', 1, 359, draw)), field('Tolerance ± (°)', numInput(a, 'tol', 0, 45)),
        el('div', {}, check_(a, 'protractor', 'Ukázat úhloměr (bez něj žák úhel odhaduje)', draw))), prev);
      draw();
      break;
    }
    case 'fraction': {
      const f = q.frac;
      const draw = () => {
        const parts = Math.max(2, Math.min(24, Number(f.parts) || 2)), num = Number(f.num) || 0, den = Math.max(1, Number(f.den) || 1);
        const k = (num * parts) / den;
        info.textContent = Number.isInteger(k) && num <= den ? `Žák má vybarvit ${k} z ${parts} dílů (${fmtFrac(num, den)}).` : `⚠️ Zlomek ${num}/${den} nejde vybarvit z ${parts} dílů – změňte počet dílů.`;
        prev.replaceChildren(fractionView({ shape: f.shape, parts }, { filled: Number.isInteger(k) ? Math.min(parts, k) : 0 }).node);
      };
      box.append(el('div', { class: 'row' },
        field('Tvar', sel_(f.shape, [['circle', '🍕 Kruh'], ['rect', '🍫 Obdélník'], ['bar', '▭ Pruh']], (v) => { f.shape = v; changed(); draw(); })),
        field('Počet dílů', numInput(f, 'parts', 2, 24, draw)), field('Čitatel', numInput(f, 'num', 0, 100, draw)), field('Jmenovatel', numInput(f, 'den', 1, 100, draw))), info, prev);
      draw();
      break;
    }
    case 'grid': {
      const g = q.grid;
      g.points ||= []; g.given ||= [];
      const opts = el('div');
      const draw = () => {
        const cols = Math.max(4, Math.min(20, Number(g.cols) || 10)), rows = Math.max(4, Math.min(16, Number(g.rows) || 8));
        const view = { ...g, cols, rows, ox: g.axes ? Math.floor(cols / 2) : 0, oy: g.axes ? Math.floor(rows / 2) : 0 };
        g.ox = view.ox; g.oy = view.oy;
        if (g.mode === 'mirror') g.axis ||= { dir: 'v', at: Math.round(cols / 2) - view.ox };
        view.axis = g.mode === 'mirror' ? g.axis : null;
        opts.replaceChildren();
        if (g.mode === 'polygon') {
          opts.append(el('div', { class: 'row' }, field('Obsah (čtverečků)', optNum_(g, 'area', 'libovolný')), field('Obvod (délek čtverečku)', optNum_(g, 'perimeter', 'libovolný'))),
            el('div', { class: 'muted', style: { fontSize: '.9em' } }, 'Žák ťukáním vyznačí vrcholy obrazce. Uzná se každý obrazec se zadaným obsahem a/nebo obvodem (např. „Nakresli obdélník s obsahem 12“).'));
          return;
        }
        const target = g.mode === 'points' ? g.points : g.given;
        const ed = gridView({ ...view, mode: 'points', given: g.mode === 'mirror' ? g.given : [] }, { interactive: true, points: target,
          solution: g.mode === 'mirror' && g.given.length ? expectedPoints({ ...g, axis: g.axis }) : null });
        ed.onchange = () => { target.splice(0, target.length, ...ed.value); changed(); if (g.mode === 'mirror') draw(); };
        if (g.mode === 'mirror') {
          opts.append(el('div', { class: 'row' },
            field('Osa', sel_(g.axis.dir, [['v', 'svislá'], ['h', 'vodorovná']], (v) => { g.axis.dir = v; changed(); draw(); })),
            field(g.axis.dir === 'v' ? 'Poloha osy (x)' : 'Poloha osy (y)', el('input', { type: 'number', step: 0.5, value: g.axis.at, style: { maxWidth: '7em' }, onchange: (e) => { g.axis.at = Number(e.target.value); changed(); draw(); } }))));
        }
        opts.append(el('label', {}, g.mode === 'points' ? 'Ťukáním vyznačte správné body:' : 'Ťukáním vyznačte vrcholy zadaného obrazce (zeleně se ukáže správný obraz):'),
          el('div', { class: 'mq-edit-grid' }, ed.node),
          el('div', { class: 'row', style: { marginTop: '.4em' } }, el('button', { class: 'btn ghost small', onclick: () => { target.length = 0; changed(); draw(); } }, 'Smazat body')));
      };
      box.append(el('div', { class: 'row' },
        field('Úloha', sel_(g.mode, [['polygon', 'Nakresli obrazec (obsah / obvod)'], ['points', 'Vyznač body'], ['mirror', 'Osová souměrnost']], (v) => { g.mode = v; changed(); draw(); })),
        field('Sloupců', numInput(g, 'cols', 4, 20, draw)), field('Řádků', numInput(g, 'rows', 4, 16, draw)),
        el('div', {}, check_(g, 'axes', 'Souřadnicové osy', () => { g.points = []; g.given = []; delete g.axis; draw(); }))), opts);
      draw();
      break;
    }
  }
  return box;
}

/* ---------- Import prezentace (PowerPoint, Impress, PDF) ---------- */
$('#pptxFile').accept = PRESENTATION_ACCEPT;
$('#btnPptx').onclick = () => $('#pptxFile').click();
$('#pptxFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const { slides, faithful } = await importPresentation(f);
    if (!slides.length) return toast('V prezentaci nejsou žádné snímky', true);
    const at = quiz.questions.length ? sel + 1 : 0;
    quiz.questions.splice(at, 0, ...slides);
    sel = at;
    changed(); renderList(); renderEdit();
    await save();
    toast(faithful ? `Vloženo ${slides.length} snímků` : `Vloženo ${slides.length} snímků jen jako text a obrázky – na serveru chybí LibreOffice. Pro přesný vzhled nahrajte prezentaci jako PDF.`, !faithful);
  } catch (err) { toast(err.message, true); }
};

/* ---------- AI doplnění ---------- */
$('#btnAiAdd').onclick = () => $('#dlgAi').showModal();
$('#aiForm').onsubmit = async (e) => {
  e.preventDefault();
  const go = $('#aiGo');
  go.disabled = true;
  go.textContent = 'Generuji…';
  try {
    const gen = await api('/ai/generate', { body: {
      topic: $('#aiTopic').value, sourceText: $('#aiText').value, count: Number($('#aiCount').value),
      provider: $('#aiProvider').value, types: ['choice', 'truefalse', 'order', 'match', 'text'],
      grade: quiz.grade ? gradeLabel(quiz.grade, quiz.gradeTo) : '', subject: quiz.subject,
    } });
    quiz.questions.push(...gen.questions);
    sel = quiz.questions.length - gen.questions.length;
    $('#dlgAi').close();
    changed(); renderList(); renderEdit();
    toast(`Přidáno ${gen.questions.length} otázek`);
  } catch (err) { toast(err.message, true); }
  finally { go.disabled = false; go.textContent = 'Vygenerovat a přidat'; }
};

init().catch((e) => toast(e.message, true));
