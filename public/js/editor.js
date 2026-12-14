import { $, el, api, loadTeacher, toast, SHAPES, shapeIcon, TYPE_INFO, renderMedia, guessMediaKind, revealImage, metaPicker, tagsPicker, gradeLabel, shrinkImage } from './common.js';
import { importPresentation, PRESENTATION_ACCEPT } from './slides-import.js';
import { PASTEL_HUES, PATTERNS, quizLook, randomLook } from './pastel.js';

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
  wordcloud: () => ({ maxWords: 1, points: 'none', time: 60 }),
  open: () => ({ display: 'visible', maxAnswers: 3, allowVotes: true, showNames: false, points: 'none', time: 0 }),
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

  let pin = null, reveal = null;
  const imageOnly = q.type === 'pin' || q.type === 'reveal';
  const onMedia = q.type === 'pin' ? () => pin.redraw() : q.type === 'reveal' ? () => reveal.redraw() : undefined;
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
      parts.push(field('Kolik slov může každý poslat', numInput(q, 'maxWords', 1, 3)));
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
    case 'slide':
      if (q.media?.kind === 'image') {
        parts.push(el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: q.full, onchange: (e) => { q.full = e.target.checked; changed(); renderEdit(); } }),
          'Obrázek přes celý snímek – bez nadpisu a textu (např. snímek z PowerPointu)'));
      }
      if (!q.full) parts.push(field('Text snímku', textInput(q, 'body', { multiline: true, rows: 8, max: 3000, placeholder: 'Obsah snímku (odrážky…)' })));
      break;
  }

  if (q.type !== 'slide') {
    const scored = !['poll', 'wordcloud', 'open'].includes(q.type);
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
