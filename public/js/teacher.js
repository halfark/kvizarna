import { $, el, api, loadTeacher, toast, fmtDate, fmtDay, TYPE_INFO, gradeLabel, metaPicker, tagsPicker, quizHasGrade, quizGrades, plural, ratingText, FEEDBACK_FACES, THEMES, darkToggle } from './common.js';
import { importPresentation, PRESENTATION_ACCEPT } from './slides-import.js';
import { installButton } from './install.js';
import { quizLook, PATTERNS } from './pastel.js';
import { ARENA_CHOICES } from './snow-map.js';
import { openGuide } from './guide.js';

installButton($('#btnInstall'));
$('#darkSlot').replaceWith(darkToggle());

const content = $('#content');
let me = null;
let tab = 'mine';
let startQuiz = null;

// Pokračování skončené hry: učitel vybírá další kvíz pro žáky, kteří zůstali připojení pod stejným PINem.
const continuePin = (/^\d{6}$/.exec(new URLSearchParams(location.search).get('continue') || '') || [])[0] || null;

async function init() {
  me = await loadTeacher();
  if (continuePin) {
    $('#continueBar').classList.remove('hidden');
    $('#continueBar').replaceChildren(
      el('b', {}, `➡️ Pokračování hry s PINem ${continuePin.slice(0, 3)} ${continuePin.slice(3)}`),
      el('div', { class: 'muted', style: { margin: '.3em 0 .6em' } }, 'Žáci zůstávají připojení. Vyberte kvíz, dejte „Spustit“ a zvolte aktivitu (kvíz, prezentace, koulovaná…).'),
      el('a', { class: 'btn secondary small', href: `/host.html?pin=${continuePin}` }, '↩ Zpět na výsledky'));
    $('#btnStartGo').textContent = '▶ Pokračovat se stejnými žáky';
  }
  $('#who').textContent = `${me.user.name} (${{ teacher: 'učitel', admin: 'správce' }[me.user.role] || me.user.role})`;
  if (me.user.role === 'admin') { $('#tabUsers').classList.remove('hidden'); setupNotices(); }
  // Průvodce: při prvním přihlášení se nabídne sám, jinak tlačítkem „❓ Průvodce“.
  const guide = () => openGuide({
    // Až po doběhnutí kliknutí – jinak by nabídku hned zavřel obecný „klik jinam“.
    onCreate: () => setTimeout(() => { $('#createMenu').open = true; $('#createMenu').scrollIntoView({ block: 'nearest' }); }),
    onClose: () => {
      if (!me.guideSeen) { me.guideSeen = true; api('/me/guide', { body: {} }).catch(() => {}); }
      if (!me.demoOffered) offerDemo();
    },
  });
  $('#btnGuide').onclick = guide;
  showOnline();
  watchReflections();
  $('#btnDemo').onclick = () => { $('#createMenu').open = false; offerDemo(); };
  // Nový učitel dostane nejdřív průvodce (ukázka se nabídne po jeho zavření), ostatní rovnou nabídku ukázky – každý jen jednou.
  if (!continuePin) {
    if (!me.guideSeen) guide();
    else if (!me.demoOffered) offerDemo();
  }

  const providerSel = $('#aiProvider');
  for (const p of me.ai.providers) providerSel.append(el('option', { value: p.id, selected: p.id === me.ai.default }, p.label));
  if (me.ai.providers.length) $('#aiTabServer').classList.remove('hidden');
  $('#aiTypes').append(...['choice', 'truefalse', 'order', 'text', 'number', 'expr', 'cloze', 'sort', 'poll', 'wordcloud', 'open'].map((t) =>
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', value: t, checked: ['choice', 'truefalse'].includes(t) }), TYPE_INFO[t].label)));
  show(tab);
}

$('#tabs').onclick = (e) => {
  const b = e.target.closest('button[data-tab]');
  if (b) show(b.dataset.tab);
};

async function show(t) {
  tab = t;
  for (const b of $('#tabs').children) b.classList.toggle('active', b.dataset.tab === t);
  // Vytváření kvízů patří ke kvízům, ne k výsledkům a statistikám.
  $('#createMenu').classList.toggle('hidden', !['mine', 'shared'].includes(t));
  content.replaceChildren(el('p', { class: 'muted' }, 'Načítám…'));
  try {
    if (t === 'mine' || t === 'shared') return renderQuizzes((await api('/quizzes'))[t], t === 'mine');
    if (t === 'games') return renderGames(await api('/games'));
    if (t === 'users') return renderUsers(await api('/admin/users'));
    if (t === 'stats') return renderStats();
  } catch (e) { content.replaceChildren(el('p', {}, e.message)); }
}

/* ---------- Složky (předmět → ročník) a filtry ---------- */
// subject: null = vše, '' = bez předmětu; grade: null = vše, 0 = neurčen.
const NONE = '';
let filter = loadFilter();
let quizList = [];
let quizMine = true;

function loadFilter() {
  const base = { subject: null, grade: null, q: '', tag: null, sort: 'updated' };
  try { return { ...base, ...JSON.parse(localStorage.getItem('kvz:filter') || '{}') }; } catch { return base; }
}
function saveFilter() {
  try { localStorage.setItem('kvz:filter', JSON.stringify(filter)); } catch {}
}
const matchGrade = (q, g) => g == null || quizHasGrade(q, g);
const matchSubject = (q, s) => s == null || q.subject === s;
const tagKey = (t) => String(t || '').toLocaleLowerCase('cs');
const matchTag = (q, t) => t == null || (q.tags || []).some((x) => tagKey(x) === tagKey(t));

/** Řazení seznamu kvízů (volba „Řadit“ nad mřížkou). */
const SORTS = {
  updated: ['Naposledy upravené', (a, b) => b.updatedAt - a.updatedAt],
  created: ['Nejnovější', (a, b) => b.createdAt - a.createdAt],
  title: ['Název A–Z', (a, b) => a.title.localeCompare(b.title, 'cs')],
  tag: ['Klíčové slovo A–Z', (a, b) => (a.tags?.length ? 0 : 1) - (b.tags?.length ? 0 : 1)
    || [...(a.tags || [])].sort((x, y) => x.localeCompare(y, 'cs')).join(',').localeCompare([...(b.tags || [])].sort((x, y) => x.localeCompare(y, 'cs')).join(','), 'cs')
    || a.title.localeCompare(b.title, 'cs')],
  runs: ['Nejčastěji spouštěné', (a, b) => b.runs - a.runs || b.updatedAt - a.updatedAt],
  rating: ['Nejlépe hodnocené', (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.ratingCount - a.ratingCount],
};

function visibleQuizzes() {
  // Hledání i v klíčových slovech; „#slovo“ hledá jen mezi klíčovými slovy.
  const raw = filter.q.trim().toLocaleLowerCase('cs');
  const onlyTags = raw.startsWith('#');
  const needle = raw.replace(/^#+/, '');
  const hay = (q) => (onlyTags ? (q.tags || []).map((t) => `#${t}`).join(' ') : `${q.title} ${q.description} ${q.subject} ${q.ownerName || ''} ${(q.tags || []).map((t) => `#${t}`).join(' ')}`).toLocaleLowerCase('cs');
  return quizList.filter((q) => matchSubject(q, filter.subject) && matchGrade(q, filter.grade) && matchTag(q, filter.tag)
    && (!needle || hay(q).includes(onlyTags ? `#${needle}` : needle)))
    .sort((SORTS[filter.sort] || SORTS.updated)[1]);
}

function setFilter(patch) {
  Object.assign(filter, patch);
  saveFilter();
  drawQuizzes();
}

/** Přesun kvízu do jiné složky (přetažením nebo dialogem). */
async function moveQuiz(q, patch) {
  try {
    await api(`/quizzes/${q.id}`, { method: 'PATCH', body: patch });
    Object.assign(q, patch);
    drawQuizzes();
    toast(`Uloženo: ${q.subject || 'Bez předmětu'} / ${gradeLabel(q.grade, q.gradeTo)}${q.tags?.length ? ` · ${q.tags.map((t) => `#${t}`).join(' ')}` : ''}`);
  } catch (e) { toast(e.message, true); }
}

function folderTree() {
  const bySubject = new Map();
  for (const q of quizList) {
    const s = q.subject || NONE;
    if (!bySubject.has(s)) bySubject.set(s, new Map());
    const g = bySubject.get(s);
    // Kvíz pro rozmezí ročníků je ve složce každého ročníku z rozmezí.
    for (const gr of quizGrades(q)) g.set(gr, (g.get(gr) || 0) + 1);
  }
  const subjects = [...bySubject.keys()].sort((a, b) => (a === NONE) - (b === NONE) || a.localeCompare(b, 'cs'));
  const node = (label, count, active, onclick, drop, depth = 0) => {
    const n = el('div', { class: `folder${active ? ' active' : ''}`, style: { paddingLeft: `${0.6 + depth * 1.1}em` }, onclick },
      el('span', { class: 't' }, label), el('span', { class: 'n' }, count));
    if (drop && quizMine) {
      n.addEventListener('dragover', (e) => { e.preventDefault(); n.classList.add('drop'); });
      n.addEventListener('dragleave', () => n.classList.remove('drop'));
      n.addEventListener('drop', (e) => {
        e.preventDefault();
        n.classList.remove('drop');
        const q = quizList.find((x) => x.id === Number(e.dataTransfer.getData('text/quiz')));
        if (q) moveQuiz(q, drop);
      });
    }
    return n;
  };
  const out = [node('📚 Všechny kvízy', quizList.length, filter.subject == null && filter.grade == null, () => setFilter({ subject: null, grade: null }))];
  for (const s of subjects) {
    const grades = bySubject.get(s);
    const total = quizList.filter((q) => (q.subject || NONE) === s).length;
    const open = filter.subject === s;
    out.push(node(`${open ? '📂' : '📁'} ${s || 'Bez předmětu'}`, total, open && filter.grade == null,
      () => setFilter({ subject: s, grade: null }), { subject: s }));
    if (open) {
      for (const g of [...grades.keys()].sort((a, b) => (a || 99) - (b || 99))) {
        out.push(node(gradeLabel(g), grades.get(g), filter.grade === g, () => setFilter({ subject: s, grade: g }), { subject: s, grade: g || null, gradeTo: g || null }, 1));
      }
    }
  }
  return el('aside', { class: 'folders card' }, el('div', { class: 'muted', style: { fontSize: '.8em', margin: '0 0 .4em .4em' } },
    quizMine ? 'Složky · kvíz přesunete přetažením' : 'Složky'), out);
}

function gradeChips() {
  const used = [...new Set(quizList.filter((q) => matchSubject(q, filter.subject)).flatMap(quizGrades))].sort((a, b) => (a || 99) - (b || 99));
  const chip = (label, g) => el('button', { class: `chip${filter.grade === g ? ' active' : ''}`, onclick: () => setFilter({ grade: g }) }, label);
  return el('div', { class: 'row', style: { gap: '.3em' } }, el('span', { class: 'muted', style: { fontSize: '.9em' } }, 'Ročník:'),
    chip('vše', null), used.map((g) => chip(g ? (g <= 9 ? `${g}.` : `${g - 9}. SŠ`) : 'neurčen', g)));
}

/** Klíčová slova použitá v právě otevřené složce – klepnutím se seznam zúží (nejčastější první). */
function tagChips() {
  const count = new Map();
  for (const q of quizList.filter((x) => matchSubject(x, filter.subject) && matchGrade(x, filter.grade))) {
    for (const t of q.tags || []) { const k = tagKey(t); count.set(k, { tag: count.get(k)?.tag || t, n: (count.get(k)?.n || 0) + 1 }); }
  }
  if (!count.size && filter.tag == null) return null;
  const list = [...count.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag, 'cs')).slice(0, 30);
  const chip = (label, t) => el('button', { class: `chip${tagKey(filter.tag) === tagKey(t) && (t == null) === (filter.tag == null) ? ' active' : ''}`, onclick: () => setFilter({ tag: t }) }, label);
  return el('div', { class: 'row', style: { gap: '.3em', marginTop: '.4em' } }, el('span', { class: 'muted', style: { fontSize: '.9em' } }, 'Klíčová slova:'),
    chip('vše', null), list.map((x) => chip([`#${x.tag}`, x.n > 1 ? el('small', { class: 'chip-n' }, x.n) : null], x.tag)));
}

function itemCount(q) {
  const questions = q.questionCount - q.slideCount;
  const parts = [questions || !q.slideCount ? plural(questions, 'otázka', 'otázky', 'otázek') : null,
    q.slideCount ? plural(q.slideCount, 'snímek', 'snímky', 'snímků') : null];
  return parts.filter(Boolean).join(' + ');
}

function quizCard(q) {
  // Méně časté akce v nabídce „⋯“, ať karta není přeplněná tlačítky.
  const menu = el('details', { class: 'menu' }, el('summary', { class: 'btn small ghost', title: 'Další akce' }, '⋯'),
    el('div', { class: 'menu-items' },
      quizMine ? el('button', { class: 'btn small ghost', onclick: () => openMove(q) }, '🏷️ Složka a klíčová slova') : null,
      quizMine ? el('button', { class: 'btn small ghost', onclick: () => copy(q) }, '📄 Vytvořit kopii') : null,
      el('button', { class: 'btn small ghost', onclick: () => homeworkDialog(q) }, '🏠 Zadat jako domácí úkol'),
      el('a', { class: 'btn small ghost', href: `/print.html?id=${q.id}`, target: '_blank' }, '🖨️ Tisk jako písemka'),
      el('a', { class: 'btn small ghost', href: `/api/quizzes/${q.id}/export` }, '⬇ Export (JSON)'),
      quizMine ? el('button', { class: 'btn small ghost danger-text', onclick: () => remove(q) }, '🗑 Smazat') : null));
  // Počet odehraných her a zpětná vazba žáků přímo na kartě; čekající vzkazy autor schvaluje (kolegové vidí jen schválené).
  const mod = quizMine || me?.user.role === 'admin';
  const fbCount = mod ? q.ratingCount : q.messages;
  const stats = el('div', { class: 'quiz-stats' },
    el('span', { title: 'Kolikrát byl kvíz spuštěn a dohrán' }, `▶ ${q.runs ? `spuštěno ${q.runs}×` : 'zatím nespuštěno'}`),
    fbCount || (mod && q.pending) ? el('button', { class: 'quiz-fb', title: 'Anonymní zpětná vazba žáků po hře',
      onclick: () => openFeedback(`/quizzes/${q.id}/feedback`, q.title, () => show(tab)) },
    `💬 Zpětná vazba${fbCount ? ` (${fbCount})` : ''}`,
    mod && q.pending ? el('span', { class: 'fb-pending' }, `${q.pending} ke schválení`) : null) : null,
    thanksButton(q));
  const look = quizLook(q);
  const card = el('div', { class: 'card quiz-card pastel-tint', style: `--ph:${look.hue}`, 'data-pattern': PATTERNS[look.pattern].glyphs.join(' '), draggable: quizMine ? 'true' : null },
    el('div', { class: 'row', style: { gap: '.3em', marginBottom: '.4em' } },
      q.subject ? el('span', { class: 'badge' }, q.subject) : null, q.grade ? el('span', { class: 'badge grade' }, gradeLabel(q.grade, q.gradeTo)) : null,
      q.ratingCount ? el('span', { class: 'badge rating', title: 'Průměrné hodnocení žáků (počet hodnocení)' }, ratingText(q.rating, q.ratingCount)) : null),
    el('h3', {}, q.title),
    el('div', { class: 'muted quiz-meta', title: `Vytvořeno ${fmtDay(q.createdAt)}, upraveno ${fmtDate(q.updatedAt)}` },
      itemCount(q), quizMine ? (q.shared ? ' · 👥 sdíleno' : ' · 🔒 jen moje') : ` · ${q.ownerName}`, ` · upraveno ${fmtDay(q.updatedAt)}`),
    q.description ? el('p', { style: { fontSize: '.9em' } }, q.description) : null,
    q.tags?.length ? el('div', { class: 'quiz-tags' }, q.tags.map((t) => el('button', { type: 'button', class: `tag${tagKey(filter.tag) === tagKey(t) ? ' active' : ''}`,
      title: 'Zobrazit kvízy s tímto klíčovým slovem', onclick: () => setFilter({ tag: tagKey(filter.tag) === tagKey(t) ? null : t }) }, `#${t}`))) : null,
    stats,
    el('div', { class: 'row card-actions' },
      el('button', { class: 'btn small', onclick: () => openStart(q), disabled: !q.questionCount }, '▶ Spustit'),
      quizMine ? el('a', { class: 'btn small secondary', href: `/editor.html?id=${q.id}` }, 'Upravit')
        : el('button', { class: 'btn small secondary', onclick: () => copy(q) }, 'Kopie'),
      el('span', { style: { flex: 1 } }), menu));
  if (quizMine) card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/quiz', String(q.id)); e.dataTransfer.effectAllowed = 'move'; });
  return card;
}

/** Poděkování kolegovi: u cizího sdíleného kvízu tlačítko „Poděkovat“, u vlastního přehled, kdo poděkoval. */
function thanksButton(q) {
  if (quizMine) {
    if (!q.thanks) return null;
    return el('button', { class: 'quiz-fb', title: 'Kdo z kolegů vám za kvíz poděkoval', onclick: () => openThanks(q) },
      `💐 Poděkování (${q.thanks})`, q.thanksNew ? el('span', { class: 'fb-pending thanks-new' }, plural(q.thanksNew, 'nové', 'nová', 'nových')) : null);
  }
  return el('button', { class: `quiz-fb${q.thanked ? ' thanked' : ''}`, title: q.thanked ? 'Už jste poděkovali – můžete upravit vzkaz' : `Poděkovat za kvíz – ${q.ownerName}`,
    onclick: () => openThank(q) }, q.thanked ? '💐 Poděkováno' : '💐 Poděkovat', q.thanks ? ` · ${q.thanks}` : '');
}

async function openThank(q) {
  let mine = null;
  try { ({ mine } = await api(`/quizzes/${q.id}/thanks`)); } catch { /* nevadí, jen bez předvyplnění */ }
  const text = el('textarea', { rows: 3, maxlength: 300, placeholder: 'Např. Díky, žáci si to užili! (nepovinné)', style: { width: '100%' } });
  text.value = mine || '';
  const send = async () => {
    try {
      await api(`/quizzes/${q.id}/thanks`, { method: 'POST', body: { text: text.value } });
      dlg.close(); toast(`💐 Poděkování odesláno – ${q.ownerName} ho uvidí u svého kvízu`); show(tab);
    } catch (e) { toast(e.message, true); }
  };
  const undo = async () => {
    try { await api(`/quizzes/${q.id}/thanks`, { method: 'DELETE' }); dlg.close(); toast('Poděkování vzato zpět'); show(tab); } catch (e) { toast(e.message, true); }
  };
  const dlg = el('dialog', {},
    el('h2', {}, `💐 Poděkovat za „${q.title}“`),
    el('p', { class: 'muted', style: { marginTop: 0 } }, `${q.ownerName} uvidí vaše poděkování i vzkaz. Ostatní kolegové vidí jen počet poděkování.`),
    el('label', {}, 'Vzkaz (nepovinný)', text),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em', gap: '.5em' } },
      q.thanked ? el('button', { class: 'btn ghost danger-text', onclick: undo }, 'Vzít zpět') : null,
      el('span', { style: { flex: 1 } }),
      el('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Zrušit'),
      el('button', { class: 'btn', onclick: send }, q.thanked ? 'Uložit vzkaz' : '💐 Poděkovat')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  text.focus();
}

async function openThanks(q) {
  let items;
  try { ({ items } = await api(`/quizzes/${q.id}/thanks`)); } catch (e) { return toast(e.message, true); }
  const dlg = el('dialog', {},
    el('h2', {}, `💐 Poděkování – ${q.title}`),
    el('div', { class: 'fb-list' }, ...(items.length ? items.map((t) => el('div', { class: `fb-item${t.isNew ? ' thanks-item-new' : ''}` },
      el('div', { class: 'muted' }, el('b', {}, t.name || 'Kolega'), ` • ${fmtDate(t.createdAt)}`, t.isNew ? el('span', { class: 'fb-pending thanks-new' }, 'nové') : null),
      t.text || el('i', { class: 'muted' }, 'poděkování bez vzkazu'))) : [el('p', { class: 'muted' }, 'Zatím žádné poděkování.')])),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn', autofocus: true, onclick: () => dlg.close() }, 'Zavřít')));
  // Po otevření jsou poděkování přečtená – obnovit kartu, ať zmizí „nové“.
  dlg.addEventListener('close', () => { dlg.remove(); if (q.thanksNew) show(tab); });
  document.body.append(dlg);
  dlg.showModal();
}

let thanksToastShown = false;
function renderQuizzes(list, mine) {
  const fresh = mine ? list.reduce((n, q) => n + (q.thanksNew || 0), 0) : 0;
  if (fresh && !thanksToastShown) { thanksToastShown = true; toast(`💐 Kolegové vám poděkovali za kvíz (${fresh}×) – podívejte se na kartu kvízu`); }
  quizList = list;
  quizMine = mine;
  if (!list.length) {
    return content.replaceChildren(el('div', { class: 'card center' },
      el('h3', {}, mine ? 'Zatím nemáte žádný kvíz' : 'Kolegové zatím nic nesdílejí'),
      mine ? el('p', { class: 'muted' }, 'Vytvořte nový kvíz ručně, nebo nechte AI navrhnout otázky.') : null));
  }
  // Uložený filtr může ukazovat na složku, která už neexistuje.
  if (filter.subject != null && !list.some((q) => matchSubject(q, filter.subject))) Object.assign(filter, { subject: null, grade: null });
  if (filter.tag != null && !list.some((q) => matchTag(q, filter.tag))) filter.tag = null;
  drawQuizzes();
}

function drawQuizzes() {
  const search = el('input', { type: 'search', placeholder: '🔍 Hledat (název, popis, #klíčové slovo)…', value: filter.q,
    oninput: (e) => { filter.q = e.target.value; saveFilter(); drawGrid(); } });
  const grid = el('div', { class: 'grid' });
  const count = el('span', { class: 'muted lib-count' });
  const drawGrid = () => {
    const vis = visibleQuizzes();
    count.textContent = plural(vis.length, 'kvíz', 'kvízy', 'kvízů');
    grid.replaceChildren(...(vis.length ? vis.map(quizCard) : [el('p', { class: 'muted' }, filter.q.trim() || filter.tag != null || filter.grade != null ? 'Nic neodpovídá hledání a filtrům.' : 'V této složce nic není.')]));
  };
  drawGrid();
  const title = filter.subject == null ? 'Všechny kvízy' : `${filter.subject || 'Bez předmětu'}${filter.grade != null ? ` · ${gradeLabel(filter.grade)}` : ''}`;
  const sort = el('select', { class: 'sort-select', title: 'Řazení kvízů', onchange: (e) => setFilter({ sort: e.target.value }) },
    Object.entries(SORTS).map(([k, [label]]) => el('option', { value: k, selected: (filter.sort || 'updated') === k }, `↕ ${label}`)));
  const filtered = filter.tag != null || filter.grade != null || filter.q.trim();
  content.replaceChildren(el('div', { class: 'library' }, folderTree(),
    el('section', {},
      el('div', { class: 'lib-head' }, el('h2', {}, title, filter.tag != null ? el('span', { class: 'tag active', style: { marginLeft: '.5em', fontSize: '.55em', verticalAlign: 'middle' } }, `#${filter.tag}`) : ''), count,
        filtered ? el('button', { class: 'btn small ghost', title: 'Zrušit hledání, ročník a klíčové slovo', onclick: () => setFilter({ q: '', grade: null, tag: null }) }, '✕ Zrušit filtry') : null),
      el('div', { class: 'lib-tools' }, search, sort),
      el('div', { class: 'lib-filters' }, gradeChips(), tagChips()), grid)));
  search.focus({ preventScroll: true });
  if (!filter.q) search.blur();
}

function openMove(q) {
  const meta = { subject: q.subject, grade: q.grade, gradeTo: q.gradeTo, tags: [...(q.tags || [])] };
  const dlg = el('dialog', {},
    el('h2', {}, `Složka a klíčová slova – „${q.title}“`),
    metaPicker(me, meta, null, quizList.map((x) => x.subject)),
    tagsPicker(meta, null, allTags()),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1.2em' } },
      el('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Zrušit'),
      el('button', { class: 'btn', onclick: () => { dlg.close(); moveQuiz(q, { subject: (meta.subject || '').trim(), grade: meta.grade, gradeTo: meta.gradeTo, tags: meta.tags }); } }, 'Uložit')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** Předmět a ročník pro nově vytvářený kvíz – výchozí je právě otevřená složka. */
const newMeta = { subject: '', grade: null, gradeTo: null, tags: [] };

/** Klíčová slova ze seznamu kvízů (nápověda v dialozích), nejčastější první. */
function allTags() {
  const count = new Map();
  for (const q of quizList) for (const t of q.tags || []) { const k = tagKey(t); count.set(k, { tag: count.get(k)?.tag || t, n: (count.get(k)?.n || 0) + 1 }); }
  return [...count.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag, 'cs'));
}
function presetNewMeta() {
  newMeta.subject = filter.subject || '';
  newMeta.grade = filter.grade || null;
  newMeta.gradeTo = newMeta.grade;
  newMeta.tags = filter.tag != null ? [filter.tag] : [];
}

function renderGames(list) {
  if (!list.length) return content.replaceChildren(el('div', { class: 'card center' }, el('h3', {}, 'Zatím žádné odehrané hry')));
  content.replaceChildren(el('div', { class: 'card table-wrap' }, el('table', { class: 'table' },
    el('thead', {}, el('tr', {}, ['Kvíz', 'Režim', 'Datum', 'Hráčů', 'Hodnocení', ''].map((h) => el('th', {}, h)))),
    el('tbody', {}, list.map((g) => el('tr', {},
      el('td', {}, g.title, g.anonymized ? el('span', { class: 'tag anon', title: 'Začátkem školního roku zůstaly jen počty bez jmen' }, `🔒 anonymizováno ${g.anonymized}`) : null, g.qa ? el('button', { class: 'btn small ghost', title: 'Dotazy žáků', onclick: () => openQa(g) }, `❓ ${g.qa}`) : null,
        g.reflections ? el('button', { class: 'btn small ghost', title: 'Sebehodnocení žáků pod 90 %', onclick: () => openReflections(g) }, `🪞 ${g.reflections}`) : null),
      el('td', {}, { present: 'Prezentace', snow: 'Koulovaná', fish: 'Rybaření', cafe: 'Kavárna', homework: '🏠 Úkol' }[g.mode] || 'Kvíz',
        g.mode === 'homework' ? el('button', { class: 'btn small ghost', title: 'Odkaz, termín a kdo ještě neodevzdal', onclick: () => homeworkManage(g.id, g.title) }, '🔗') : null),
      el('td', {}, fmtDate(g.startedAt)),
      el('td', {}, g.players),
      el('td', {}, g.ratingCount ? el('button', { class: 'btn small ghost', title: 'Zobrazit zpětnou vazbu', onclick: () => openFeedback(`/games/${g.id}/feedback`, g.title, () => show(tab)) },
        ratingText(g.rating, g.ratingCount)) : el('span', { class: 'muted' }, '—')),
      el('td', { class: 'row', style: { gap: '.3em', flexWrap: 'nowrap' } },
        g.mode !== 'present' && g.players ? el('button', { class: 'btn small secondary', title: 'Které otázky dělaly třídě potíže', onclick: () => openAnalysis(g) }, '📉 Rozbor') : null,
        el('a', { class: 'btn small secondary', href: `/api/games/${g.id}/csv` }, 'Stáhnout CSV'))))))));
}

// ---------- Domácí úkol ----------
const dueInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000); return d.toISOString().slice(0, 16); };
function homeworkDialog(q) {
  const def = new Date(); def.setDate(def.getDate() + 7); def.setHours(20, 0, 0, 0);
  const due = el('input', { type: 'datetime-local', value: dueInput(def.getTime()) });
  const login = el('input', { type: 'checkbox', checked: true });
  const go = el('button', { class: 'btn', onclick: async () => {
    go.disabled = true;
    try {
      const r = await api('/homework', { body: { quizId: q.id, due: new Date(due.value).getTime(), requireLogin: login.checked } });
      dlg.close();
      homeworkManage(r.gameId, q.title, true);
    } catch (e) { toast(e.message, true); go.disabled = false; }
  } }, '🏠 Zadat úkol');
  const dlg = el('dialog', { style: { maxWidth: 'min(560px,94vw)' } },
    el('h2', {}, '🏠 Zadat jako domácí úkol'),
    el('p', {}, el('b', {}, q.title)),
    el('p', { class: 'muted' }, 'Žáci kvíz projdou sami přes odkaz, bez projektoru a bez časovače. Po každé odpovědi hned vidí, jestli byla správně. Ankety, myšlenkové mapy a otevřené otázky se vynechají.'),
    el('label', {}, 'Odevzdat do:', due),
    el('label', { class: 'inline' }, login, ' Jen se školním účtem (výsledek uvidíte u jména žáka a zapíše se do jeho pokroku)'),
    el('p', { class: 'muted', style: { fontSize: '.88em' } }, 'Bez školního účtu žák jen napíše jméno – nelze ověřit, kdo úkol vyplnil.'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '.5em', marginTop: '1em' } }, el('button', { class: 'btn secondary', onclick: () => dlg.close() }, 'Zrušit'), go));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
async function homeworkManage(gameId, title, fresh = false) {
  let h;
  try { h = await api(`/homework/${gameId}`); } catch (e) { return toast(e.message, true); }
  const due = el('input', { type: 'datetime-local', value: dueInput(h.due) });
  const copyBtn = el('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(h.url); toast('Odkaz zkopírován'); } catch { toast(h.url); } } }, '📋 Kopírovat');
  const dlg = el('dialog', { style: { maxWidth: 'min(620px,94vw)' } },
    el('h2', {}, fresh ? '✅ Úkol je zadaný' : '🏠 Domácí úkol'),
    el('p', {}, el('b', {}, title), el('span', { class: 'muted' }, h.open ? ` · otevřený do ${fmtDate(h.due)}` : ' · uzavřený')),
    el('p', { class: 'muted', style: { marginBottom: '.3em' } }, 'Pošlete žákům odkaz (Teams, e-mail, Bakaláři) nebo ukažte QR kód:'),
    el('div', { class: 'row', style: { gap: '.5em', alignItems: 'center', flexWrap: 'wrap' } }, el('code', { class: 'hw-link' }, h.url), copyBtn),
    el('img', { src: `/api/homework/${gameId}/qr.svg`, alt: 'QR kód úkolu', style: { width: '160px', height: '160px', margin: '.6em 0' } }),
    el('p', {}, `Odevzdalo: ${h.finished}`, h.started > h.finished ? ` · rozpracováno: ${h.started - h.finished}` : ''),
    h.unfinished.length ? el('p', { class: 'muted', style: { fontSize: '.9em' } }, `Rozpracované: ${h.unfinished.map((u) => u.nick).join(', ')}`) : null,
    el('div', { class: 'row', style: { gap: '.5em', alignItems: 'end', flexWrap: 'wrap' } },
      el('label', { style: { margin: 0 } }, 'Termín:', due),
      el('button', { class: 'btn small secondary', onclick: async () => {
        try { await api(`/homework/${gameId}`, { method: 'PUT', body: { due: new Date(due.value).getTime() } }); toast('Termín změněn'); dlg.close(); } catch (e) { toast(e.message, true); }
      } }, h.open ? 'Změnit termín' : 'Znovu otevřít do'),
      h.open ? el('button', { class: 'btn small secondary danger-text', onclick: async () => {
        if (!confirm('Uzavřít úkol? Žáci už nebudou moct odpovídat.')) return;
        try { await api(`/homework/${gameId}`, { method: 'PUT', body: { close: true } }); toast('Úkol uzavřen'); dlg.close(); } catch (e) { toast(e.message, true); }
      } }, 'Uzavřít teď') : null),
    el('p', { class: 'muted', style: { fontSize: '.88em', marginTop: '1em' } }, 'Výsledky najdete v záložce Výsledky her u tohoto úkolu (📉 Rozbor, CSV).'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '.6em' } }, el('button', { class: 'btn', onclick: () => dlg.close() }, 'Zavřít')));
  dlg.addEventListener('close', () => { dlg.remove(); if (tab === 'games') show(tab); });
  document.body.append(dlg);
  dlg.showModal();
}

/** Rozbor hry: úspěšnost třídy u každé otázky od nejtěžší; z vybraných jde jedním klikem udělat opakovací kvíz. */
async function openAnalysis(g) {
  let a;
  try { a = await api(`/games/${g.id}/analysis`); } catch (e) { return toast(e.message, true); }
  const sorted = [...a.questions].sort((x, y) => x.pct - y.pct || x.n - y.n);
  const picks = new Set(sorted.filter((q) => q.canRepeat && q.pct < 70).slice(0, 5).map((q) => q.id));
  const color = (p) => (p < 50 ? '#dc2626' : p < 75 ? '#d97706' : '#0e9f6e');
  const make = el('button', { class: 'btn', onclick: async () => {
    make.disabled = true;
    try {
      const r = await api(`/games/${g.id}/repeat`, { body: { ids: [...picks] } });
      toast(`Opakovací kvíz vytvořen (${plural(r.count, 'otázka', 'otázky', 'otázek')})`);
      location.href = `/editor.html?id=${r.id}`;
    } catch (e) { toast(e.message, true); make.disabled = false; }
  } });
  const sync = () => { make.textContent = `🔁 Opakovací kvíz z vybraných (${picks.size})`; make.disabled = !picks.size; };
  sync();
  const avg = a.questions.length ? Math.round(a.questions.reduce((s, q) => s + q.pct, 0) / a.questions.length) : null;
  const dlg = el('dialog', { style: { maxWidth: 'min(760px,94vw)' } },
    el('h2', {}, `📉 Rozbor – ${g.title}`),
    a.questions.length
      ? el('p', { class: 'muted' }, `${plural(a.players, 'žák', 'žáci', 'žáků')}, průměrná úspěšnost ${avg} %. Otázky jsou seřazené od nejtěžší. Zaškrtnuté (pod 70 %) můžete příště zopakovat.`)
      : el('p', { class: 'muted' }, 'V této hře nejsou žádné bodované odpovědi.'),
    el('div', { class: 'analysis-list' }, sorted.map((q) => {
      const box = el('input', { type: 'checkbox', checked: picks.has(q.id), disabled: !q.canRepeat, title: q.canRepeat ? 'Zařadit do opakovacího kvízu' : 'Otázka už v kvízu není',
        onchange: (e) => { e.target.checked ? picks.add(q.id) : picks.delete(q.id); sync(); } });
      return el('label', { class: 'analysis-row' }, box,
        el('span', { class: 'analysis-text' }, el('span', { class: 'muted' }, `${q.n}. ${TYPE_INFO[q.type]?.ico || ''} `), q.text || '(bez textu)'),
        el('span', { class: 'analysis-bar', title: `${q.correct} z ${q.answered} správně` },
          el('span', { style: { width: `${Math.max(q.pct, 2)}%`, background: color(q.pct) } })),
        el('b', { class: 'analysis-pct' }, `${q.pct} %`));
    })),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '.5em', marginTop: '1em', flexWrap: 'wrap' } },
      el('button', { class: 'btn secondary', onclick: () => dlg.close() }, 'Zavřít'), a.questions.some((q) => q.canRepeat) ? make : null));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/**
 * Zpětná vazba žáků ke hře nebo ke kvízu ze všech her. Je anonymní, proto vzkazy učitel nejdřív schválí
 * (samotné smajlíky se schválí rovnou). Kolegové u sdíleného kvízu vidí jen schválené vzkazy.
 * onChange = obnovit seznam po schválení (počty na kartě).
 */
async function openFeedback(path, title, onChange = null) {
  const { canModerate, items } = await api(path);
  let changed = false;
  const list = el('div', { class: 'fb-list' });
  const summary = el('p', { class: 'row' });
  const setStatus = async (x, status) => {
    try {
      await api(`/feedback/${x.id}`, { method: 'PUT', body: { status } });
      x.status = status;
      changed = true;
      draw();
    } catch (e) { toast(e.message, true); }
  };
  const item = (x) => el('div', { class: `fb-item${x.status === 'pending' ? ' fb-wait' : ''}` },
    el('div', { class: 'muted' }, `${FEEDBACK_FACES[x.rating - 1]} ${fmtDate(x.createdAt)}`,
      x.status === 'pending' ? el('span', { class: 'fb-pending' }, 'čeká na schválení') : null),
    x.text || el('i', { class: 'muted' }, 'jen hodnocení, bez vzkazu'),
    canModerate && x.text ? el('div', { class: 'row fb-actions' },
      x.status !== 'approved' ? el('button', { class: 'btn small', onclick: () => setStatus(x, 'approved') }, '✓ Schválit') : null,
      el('button', { class: 'btn small secondary', onclick: () => setStatus(x, 'rejected') }, x.status === 'approved' ? '✕ Skrýt' : '✕ Zamítnout')) : null);
  const draw = () => {
    const shown = items.filter((x) => x.status !== 'rejected');
    const dist = [5, 4, 3, 2, 1].map((r) => [r, shown.filter((x) => x.rating === r).length]).filter(([, n]) => n);
    const waiting = shown.filter((x) => x.status === 'pending').length;
    summary.replaceChildren(...dist.map(([r, n]) => el('span', { class: 'badge' }, `${FEEDBACK_FACES[r - 1]} ${n}×`)),
      waiting ? el('span', { class: 'fb-pending' }, `${waiting} ke schválení`) : '');
    list.replaceChildren(...(shown.length ? shown.map(item) : [el('p', { class: 'muted' }, 'Zatím žádná zpětná vazba.')]));
  };
  draw();
  const dlg = el('dialog', {},
    el('h2', {}, `💬 Zpětná vazba – ${title}`),
    el('p', { class: 'muted', style: { fontSize: '.9em', marginTop: 0 } }, canModerate
      ? 'Zpětná vazba je anonymní. Vzkazy uvidí kolegové u sdíleného kvízu až po vašem schválení; zamítnuté se skryjí a nepočítají se ani do hodnocení.'
      : 'Anonymní vzkazy žáků schválené autorem kvízu.'),
    summary, list,
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn', autofocus: true, onclick: () => dlg.close() }, 'Zavřít')));
  dlg.addEventListener('close', () => { dlg.remove(); if (changed) onChange?.(); });
  document.body.append(dlg);
  dlg.showModal();
}

// Nabídka „⋯“ u karty se zavře kliknutím jinam.
document.addEventListener('click', (e) => {
  for (const d of document.querySelectorAll('details.menu[open]')) if (!d.contains(e.target) || e.target.closest('.menu-items')) d.open = false;
});

function renderUsers(list) {
  content.replaceChildren(el('div', { class: 'card' },
    el('p', { class: 'muted' }, 'Učitele lze určit automaticky v konfiguraci (TEACHER_EMAILS, TEACHER_EMAIL_REGEX, TEACHER_GROUP_ID), nebo ručně zde.'),
    el('table', { style: { width: '100%', borderCollapse: 'collapse' } }, el('tbody', {}, list.map((u) => el('tr', { style: { borderTop: '1px solid var(--border)' } },
      el('td', { style: { padding: '.4em' } }, u.name), el('td', { class: 'muted' }, u.email),
      el('td', { class: 'muted', style: { whiteSpace: 'nowrap' } }, `📚 ${u.quizzes} · 🎮 ${u.games}`),
      el('td', {}, el('select', { onchange: async (e) => {
        try { await api(`/admin/users/${u.id}`, { method: 'PUT', body: { role: e.target.value } }); toast('Uloženo'); } catch (err) { toast(err.message, true); }
      } }, ['student', 'teacher', 'admin'].map((r) => el('option', { value: r, selected: u.role === r }, { student: 'Student', teacher: 'Učitel', admin: 'Správce' }[r])))),
      el('td', {}, el('button', { class: 'btn secondary small', title: 'Přenést kvízy a hry na jiný účet', onclick: () => transferDialog(u, list) }, '⇄ Přenést')))))),
  mediaCheckCard(), backupCard()));
}

// Kontrola médií: videa z YouTube a obrázky ve všech kvízech, které se už nenačtou.
function mediaCheckCard() {
  const box = el('div', {});
  const run = el('button', { class: 'btn secondary small', onclick: async () => {
    run.disabled = true;
    box.replaceChildren(el('p', { class: 'muted' }, 'Kontroluji… (může to trvat i minutu)'));
    try {
      const r = await api('/admin/media-check');
      const byQuiz = Map.groupBy ? Map.groupBy(r.broken, (b) => b.quizId) : r.broken.reduce((m, b) => m.set(b.quizId, [...(m.get(b.quizId) || []), b]), new Map());
      box.replaceChildren(
        el('p', {}, `Zkontrolováno ${plural(r.checked, 'médium', 'média', 'médií')} (z toho ${r.youtube} z YouTube). `,
          r.broken.length ? el('b', {}, `Nefunkční: ${r.broken.length}`) : el('b', {}, '✅ Vše funguje.')),
        ...[...byQuiz.values()].map((list) => el('div', { class: 'fb-item' },
          el('div', {}, el('a', { href: `/editor.html?id=${list[0].quizId}`, target: '_blank' }, el('b', {}, list[0].title)), el('span', { class: 'muted' }, ` • ${list[0].owner}`)),
          list.map((b) => el('div', { class: 'muted', style: { fontSize: '.9em', overflowWrap: 'anywhere' } },
            `Otázka ${b.q}: ${b.kind === 'youtube' ? '▶️' : '🖼️'} ${b.reason} – ${b.url}`)))));
    } catch (e) { box.replaceChildren(el('p', { class: 'muted' }, e.message)); }
    run.disabled = false;
  } }, '🔍 Zkontrolovat');
  return el('div', { class: 'card', style: { marginTop: '1em' } },
    el('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center', gap: '.5em', flexWrap: 'wrap' } },
      el('h3', { style: { margin: 0 } }, '🔗 Kontrola médií v kvízech'), run),
    el('p', { class: 'muted', style: { fontSize: '.9em' } }, 'Najde videa z YouTube, která byla smazána nebo je autor nedovolí vložit, a obrázky, které se už nenačtou. Odkaz otevře kvíz v editoru.'),
    box);
}

// Zálohy databáze: server je dělá sám jednou denně, správce si je může stáhnout nebo vytvořit hned.
function backupCard() {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Načítám…'));
  const size = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} kB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  const load = async () => {
    try {
      const { backups } = await api('/admin/backups');
      box.replaceChildren(backups.length
        ? el('table', { class: 'backup-table' }, el('tbody', {}, backups.map((b) => el('tr', {},
          el('td', {}, fmtDate(b.at)), el('td', { class: 'muted' }, size(b.size)),
          el('td', {}, el('a', { class: 'btn secondary small', href: `/api/admin/backups/${encodeURIComponent(b.name)}`, download: b.name }, '⬇ Stáhnout'))))))
        : el('p', { class: 'muted' }, 'Zatím žádná záloha. První vznikne do hodiny po spuštění serveru.'));
    } catch (e) { box.replaceChildren(el('p', { class: 'muted' }, e.message)); }
  };
  load();
  return el('div', { class: 'card', style: { marginTop: '1em' } },
    el('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center', gap: '.5em', flexWrap: 'wrap' } },
      el('h3', { style: { margin: 0 } }, '💾 Zálohy databáze'),
      el('button', { class: 'btn secondary small', onclick: async (e) => {
        e.target.disabled = true;
        try { await api('/admin/backups', { method: 'POST' }); toast('Záloha vytvořena'); await load(); } catch (err) { toast(err.message, true); }
        e.target.disabled = false;
      } }, '＋ Zálohovat teď')),
    el('p', { class: 'muted', style: { fontSize: '.9em' } },
      'Server ukládá kopii databáze jednou denně a drží posledních 14. Obsahuje kvízy, výsledky, pokrok žáků i účty – stažený soubor uložte jen na bezpečné místo (např. školní OneDrive). Nahrané obrázky a média ve zálohách nejsou, jsou ve složce /data/uploads.'),
    box);
}

// Přenos účtu (např. z místního účtu na školní Microsoft): vše z účtu „from“ přejde na vybraný účet.
function transferDialog(from, list) {
  const others = list.filter((u) => u.id !== from.id);
  const sel = el('select', { style: { width: '100%' } }, others.map((u) => el('option', { value: u.id }, `${u.name} – ${u.email}`)));
  const dlg = el('dialog', { class: 'card' },
    el('h3', {}, '⇄ Přenést účet'),
    el('p', {}, el('b', {}, from.name), ` (${from.email}) – ${from.quizzes} kvízů, ${from.games} odehraných her.`),
    el('label', {}, 'Přenést na účet:', sel),
    el('p', { class: 'muted' }, 'Kvízy, historie her, poděkování i pokrok žáka přejdou na vybraný účet. Původní účet zůstane prázdný. Nejde to vrátit.'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '.5em', marginTop: '1em' } },
      el('button', { class: 'btn secondary', onclick: () => dlg.close() }, 'Zrušit'),
      el('button', { class: 'btn', onclick: async () => {
        const to = others.find((u) => u.id === Number(sel.value));
        if (!to || !confirm(`Opravdu přenést vše z účtu ${from.email} na ${to.email}?`)) return;
        try {
          const r = await api(`/admin/users/${from.id}/transfer`, { body: { to: to.id } });
          toast(`Přeneseno: ${r.quizzes} kvízů, ${r.games} her`);
          dlg.close();
          renderUsers(await api('/admin/users'));
        } catch (err) { toast(err.message, true); }
      } }, 'Přenést')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

async function copy(q) {
  const { id } = await api(`/quizzes/${q.id}/copy`, { method: 'POST' });
  location.href = `/editor.html?id=${id}`;
}

async function remove(q) {
  if (!confirm(`Smazat kvíz „${q.title}“?`)) return;
  await api(`/quizzes/${q.id}`, { method: 'DELETE' });
  show(tab);
}

/* ---------- Spuštění hry: režim, týmy, motiv, další sady kvízů, dotazy ---------- */
const START_KEY = 'kvz:start';
const loadStartPrefs = () => { try { return JSON.parse(localStorage.getItem(START_KEY) || '{}'); } catch { return {}; } };
let extraIds = new Set();
let allQuizzes = null;

$('#optTheme').append(...Object.entries(THEMES).map(([k, v]) => el('option', { value: k }, `${v.ico} ${v.label}`)));
$('#optArena').append(...ARENA_CHOICES.map((a) => el('option', { value: a.id }, a.label)));

// Krátké volby (týmy, délka, řízení…) jako přepínací tlačítka místo rozbalovacích seznamů.
// Skrytý <select> zůstává zdrojem hodnoty – tlačítka ho jen nastavují a vyvolají jeho „change“.
const segDraws = [];
for (const select of document.querySelectorAll('#dlgStart select.seg-src')) {
  const box = el('div', { class: 'seg', role: 'radiogroup' });
  const hint = el('p', { class: 'seg-hint' });
  const draw = () => {
    box.replaceChildren(...[...select.options].map((o) => el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(o.value === select.value), disabled: select.disabled,
      onclick: () => { select.value = o.value; select.dispatchEvent(new Event('change')); draw(); },
    }, o.textContent)));
    hint.textContent = select.selectedOptions[0]?.dataset.hint || '';
    hint.hidden = !hint.textContent;
  };
  select.after(box, hint);
  segDraws.push(draw);
}
const refreshSegs = () => segDraws.forEach((d) => d());

function syncStartForm() {
  const mode = document.querySelector('input[name=mode]:checked').value;
  const practice = ['snow', 'fish', 'cafe'].includes(mode);
  $('#snowOpts').classList.toggle('hidden', mode !== 'snow');
  $('#cafeOpts').classList.toggle('hidden', mode !== 'cafe');
  $('#targetOpt').classList.toggle('hidden', $('#optLimit').value !== 'money');
  // Délka hry: koulovaná, rybaření a kavárna s časovým limitem.
  $('#minutesOpts').classList.toggle('hidden', !practice || (mode === 'cafe' && $('#optLimit').value === 'money'));
  // Všichni proti všem nemají základny ani vlajky.
  $('#optSnowRule').closest('.opt').classList.toggle('hidden', $('#optSnowTeams').value === '0');
  $('#teamOpts').classList.toggle('hidden', practice);
  $('#qaOpts').classList.toggle('hidden', practice);
  $('#changeOpt').classList.toggle('hidden', practice);
  $('#noTimerOpt').classList.toggle('hidden', mode !== 'quiz');
  // Při ručním řízení se samo nepokračuje – tempo by nic neměnilo.
  $('#tempoOpt').classList.toggle('hidden', mode !== 'quiz' || $('#optControl').value === 'manual');
  $('#teamPickOpt').classList.toggle('hidden', $('#optTeams').value === '0');
  $('#optQaApprove').closest('.switch-row').classList.toggle('hidden', !$('#optQa').checked);
  refreshSegs();
}
for (const r of document.querySelectorAll('input[name=mode]')) r.addEventListener('change', () => {
  // Koulovaná je zimní – motiv „Zima“ se nabídne sám; v prezentaci se hodí dotazy žáků.
  if (r.value === 'snow' && r.checked) $('#optTheme').value = 'zima';
  if (r.value === 'present' && r.checked) $('#optQa').checked = true;
  syncStartForm();
});
$('#optTeams').onchange = syncStartForm;
$('#optSnowTeams').onchange = syncStartForm;
$('#optControl').onchange = syncStartForm;
$('#optQa').onchange = syncStartForm;
$('#optLimit').onchange = syncStartForm;

async function drawExtraList() {
  if (!allQuizzes) {
    const { mine, shared } = await api('/quizzes');
    allQuizzes = [...mine, ...shared];
  }
  const needle = $('#extraSearch').value.trim().toLocaleLowerCase('cs');
  const list = allQuizzes.filter((q) => q.id !== startQuiz.id && q.questionCount > q.slideCount
    && (!needle || `${q.title} ${q.subject}`.toLocaleLowerCase('cs').includes(needle)));
  $('#extraList').replaceChildren(...(list.length ? list.map((q) => el('label', {},
    el('input', { type: 'checkbox', checked: extraIds.has(q.id), onchange: (e) => { e.target.checked ? extraIds.add(q.id) : extraIds.delete(q.id); drawExtraSummary(); } }),
    el('span', {}, q.title), el('span', { class: 'muted', style: { fontSize: '.85em' } }, `${q.subject || ''} · ${gradeLabel(q.grade, q.gradeTo)} · ${plural(q.questionCount - q.slideCount, 'otázka', 'otázky', 'otázek')}`)))
    : [el('p', { class: 'muted' }, 'Žádné další kvízy.')]));
}
function drawExtraSummary() {
  $('#extraSummary').textContent = extraIds.size ? `➕ Další sady kvízů: ${plural(extraIds.size, 'vybraná', 'vybrané', 'vybraných')}` : '➕ Přidat další sady kvízů';
}
$('#extraBox').addEventListener('toggle', () => { if ($('#extraBox').open) drawExtraList(); });
$('#extraSearch').oninput = () => drawExtraList();

function openStart(q) {
  startQuiz = q;
  extraIds = new Set();
  drawExtraSummary();
  $('#extraBox').open = false;
  $('#extraSearch').value = '';
  $('#startTitle').textContent = q.title;
  const prefs = loadStartPrefs();
  // Převážně snímky (např. z PowerPointu) = nejspíš prezentace; jinak naposledy zvolený režim (kvíz / koulovaná).
  const mode = q.slideCount * 2 > q.questionCount ? 'present' : ['quiz', 'snow', 'fish', 'cafe'].includes(prefs.mode) ? prefs.mode : 'quiz';
  document.querySelector(`input[name=mode][value=${mode}]`).checked = true;
  // Pastelový motiv (barvy kvízu) je výchozí; dřívější výchozí „Klasický“ ho jednou vystřídá.
  $('#optTheme').value = prefs.theme && THEMES[prefs.theme] && !(prefs.theme === 'klasik' && !prefs.pastel) ? prefs.theme : 'pastel';
  $('#optTeams').value = prefs.teams ?? '0';
  $('#optTeamPick').value = prefs.teamPick || 'auto';
  $('#optTempo').value = prefs.tempo === 'fast' ? 'fast' : 'normal';
  $('#optMinutes').value = prefs.minutes || '5';
  $('#optLimit').value = prefs.limit === 'money' ? 'money' : 'time';
  $('#optTarget').value = ['300', '500', '800'].includes(prefs.target) ? prefs.target : '500';
  $('#optSabotage').value = prefs.sabotage === '0' ? '0' : '1';
  $('#optSnowTeams').value = prefs.snowTeams || '2';
  $('#optSnowRule').value = prefs.snowRule === 'ctf' ? 'ctf' : 'hits';
  $('#optBalls').value = ['1', '2', '3', '4', '5', '6'].includes(prefs.balls) ? prefs.balls : '3';
  $('#optArena').value = ARENA_CHOICES.some((a) => a.id === prefs.arena) ? prefs.arena : '';
  $('#optQa').checked = mode === 'present';
  $('#optQaApprove').checked = Boolean(prefs.qaApprove);
  $('#optChange').checked = prefs.change !== false;
  syncStartForm();
  $('#dlgStart').showModal();
}

$('#btnStartGo').onclick = () => {
  const mode = document.querySelector('input[name=mode]:checked').value;
  const prefs = {
    theme: $('#optTheme').value, teams: $('#optTeams').value, teamPick: $('#optTeamPick').value,
    mode, tempo: $('#optTempo').value, limit: $('#optLimit').value, target: $('#optTarget').value, sabotage: $('#optSabotage').value, minutes: $('#optMinutes').value, snowTeams: $('#optSnowTeams').value, snowRule: $('#optSnowRule').value, balls: $('#optBalls').value, arena: $('#optArena').value, qaApprove: $('#optQaApprove').checked, change: $('#optChange').checked, pastel: true,
  };
  try { localStorage.setItem(START_KEY, JSON.stringify(prefs)); } catch {}
  const p = new URLSearchParams({ quiz: startQuiz.id, mode, login: $('#optLogin').checked ? '1' : '0', devices: $('#optDevices').checked ? '1' : '0',
    change: prefs.change ? '1' : '0', shuffle: $('#optShuffle').checked ? '1' : '0', timer: $('#optControl').value === 'auto' ? '1' : '0', manual: $('#optControl').value === 'manual' ? '1' : '0', tempo: prefs.tempo, feedback: $('#optFeedback').checked ? '1' : '0', theme: prefs.theme,
    teams: mode === 'snow' ? prefs.snowTeams : prefs.teams, teamPick: prefs.teamPick, minutes: prefs.minutes,
    ...(mode === 'snow' && prefs.snowTeams === '0' ? { ffa: '1' } : {}),
    qa: !['snow', 'fish', 'cafe'].includes(mode) && $('#optQa').checked ? '1' : '0', qaMode: prefs.qaApprove ? 'approve' : 'visible' });
  if (mode === 'snow' && prefs.arena) p.set('arena', prefs.arena);
  if (mode === 'snow') p.set('balls', prefs.balls);
  if (mode === 'cafe') { p.set('limit', prefs.limit); p.set('target', prefs.target); p.set('sabotage', prefs.sabotage); }
  // Ukořisti vlajku jen s týmy (všichni proti všem nemají základny).
  if (mode === 'snow' && prefs.snowRule === 'ctf' && prefs.snowTeams !== '0') p.set('ctf', '1');
  if (extraIds.size) p.set('extra', [...extraIds].join(','));
  $('#dlgStart').close();
  // Pokračování: stejný projektor, stejný PIN – jen nová aktivita.
  if (continuePin) { p.set('continue', continuePin); location.href = `/host.html?${p}`; return; }
  window.open(`/host.html?${p}`, '_blank');
};

/** Sebehodnocení žáků s výsledkem pod 90 %: co zlepšit, čemu nerozumí, otázky učiteli. */
async function openReflections(g) {
  const list = await api(`/games/${g.id}/reflections`);
  const row = (label, text) => (text ? el('div', { style: { marginTop: '.3em' } }, el('b', {}, label), ' ', text) : null);
  const dlg = el('dialog', { style: { maxWidth: 'min(720px,94vw)' } },
    el('h2', {}, `🪞 Sebehodnocení žáků – ${g.title}`),
    el('p', { class: 'muted' }, 'Žáci s výsledkem pod 90 % se na konci zamysleli, co mohou zlepšit a čemu nerozumí. Vidíte je jen vy.'),
    el('div', { class: 'fb-list' }, list.length ? list.map((x) => el('div', { class: 'fb-item' },
      el('div', { class: 'muted' }, `${x.nick} • úspěšnost ${x.pct} %`),
      row('Zlepšit:', x.improve), row('Nerozumí:', x.unclear), row('❓ Otázka:', x.question)))
      : el('p', { class: 'muted' }, 'Žádná sebehodnocení.')),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn', autofocus: true, onclick: () => dlg.close() }, 'Zavřít')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** Upozornění na nová sebehodnocení (hlavně dotazy žáků) z her, které učitel vedl. */
function watchReflections() {
  const btn = $('#btnRefl');
  const refresh = async () => {
    try {
      const r = await api('/reflections/new');
      btn.classList.toggle('hidden', !r.count);
      $('#reflCount').textContent = r.count > 99 ? '99+' : r.count;
      btn.title = r.questions
        ? `Nová sebehodnocení žáků: ${r.count}, z toho ${plural(r.questions, 'dotaz', 'dotazy', 'dotazů')} na vás`
        : `Nová sebehodnocení žáků: ${r.count}`;
      return r;
    } catch { return null; }
  };
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
  btn.onclick = async () => {
    const r = await refresh();
    if (!r?.count) return;
    const row = (label, text) => (text ? el('div', { style: { marginTop: '.3em' } }, el('b', {}, label), ' ', text) : null);
    const dlg = el('dialog', { style: { maxWidth: 'min(720px,94vw)' } },
      el('h2', {}, '🪞 Nová sebehodnocení žáků'),
      el('p', { class: 'muted' }, 'Žáci s výsledkem pod 90 % napsali, co mohou zlepšit, čemu nerozumí a na co se chtějí zeptat. Dotazy na vás jsou nahoře.'),
      el('div', { class: 'fb-list' }, [...r.items].sort((a, b) => Boolean(b.question) - Boolean(a.question)).map((x) => el('div', { class: 'fb-item' },
        el('div', { class: 'muted' }, `${x.nick} • ${x.title} • úspěšnost ${x.pct} % • ${fmtDate(x.createdAt)}`),
        row('❓ Otázka:', x.question), row('Nerozumí:', x.unclear), row('Zlepšit:', x.improve)))),
      el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn', autofocus: true, onclick: () => dlg.close() }, 'Přečteno')));
    dlg.addEventListener('close', async () => {
      dlg.remove();
      await api('/reflections/read', { body: { ids: r.items.map((x) => x.id) } }).catch(() => {});
      refresh();
    });
    document.body.append(dlg);
    dlg.showModal();
  };
}

/** Nabídka ukázkového kvízu se všemi typy otázek – učitel dostane vlastní kopii a hned ji spustí na projektoru. */
function offerDemo() {
  if ($('#demoDlg')) return;
  const mark = () => { if (!me.demoOffered) { me.demoOffered = true; api('/me/demo-offer', { body: {} }).catch(() => {}); } };
  const go = el('button', { class: 'btn', autofocus: true, onclick: async () => {
    go.disabled = true;
    go.textContent = 'Připravuji…';
    try {
      const { id } = await api('/demo', { body: {} });
      me.demoOffered = true;
      location.href = `/host.html?quiz=${id}&manual=1&feedback=0`;
    } catch (e) { go.disabled = false; go.textContent = '▶ Vyzkoušet ukázku'; toast(e.message); }
  } }, '▶ Vyzkoušet ukázku');
  const dlg = el('dialog', { id: 'demoDlg', class: 'demo-dlg' },
    el('h2', {}, '🎓 Chcete si vyzkoušet ukázkový kvíz?'),
    el('p', {}, 'Krátký kvíz o zimních sportech vám předvede ', el('b', {}, 'všech 11 typů otázek'),
      ' – anketu, výběr odpovědi, spojování, špendlík na mapě, myšlenkovou mapu, video a další.'),
    el('ul', { class: 'demo-list' },
      el('li', {}, '💻 ', el('b', {}, 'Stačí vám tento počítač'), ' – uvidíte, co se promítá na projektoru, a kvízem se proklikáte sami.'),
      el('li', {}, '📱 ', el('b', {}, 'Chcete vidět i pohled žáka?'), ' Připojte se mobilem – naskenujte QR kód z projektoru nebo zadejte PIN.'),
      el('li', {}, '📝 U každé otázky tlačítko ', el('b', {}, 'Poznámky'), ' vysvětlí, o jaký typ jde a k čemu se hodí.')),
    el('p', { class: 'muted' }, 'Kvíz se uloží do Moje kvízy – můžete ho upravit, použít se třídou nebo smazat. Později ho najdete i v nabídce ＋ Vytvořit kvíz.'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em', gap: '.6em' } },
      el('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Teď ne'), go));
  dlg.addEventListener('close', () => { mark(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
}

/** Dotazy žáků z odehrané hry. */
async function openQa(g) {
  const list = await api(`/games/${g.id}/qa`);
  const label = { visible: '', pending: 'neschváleno', hidden: 'skryto', answered: 'zodpovězeno' };
  const dlg = el('dialog', {},
    el('h2', {}, `❓ Dotazy žáků – ${g.title}`),
    el('div', { class: 'fb-list' }, list.length ? [...list].sort((a, b) => b.votes - a.votes).map((x) => el('div', { class: 'fb-item' },
      el('div', { class: 'muted' }, `👍 ${x.votes} • ${x.nick}${label[x.status] ? ` • ${label[x.status]}` : ''}`), x.text))
      : el('p', { class: 'muted' }, 'Žádné dotazy.')),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn', autofocus: true, onclick: () => dlg.close() }, 'Zavřít')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

$('#btnNew').onclick = async () => {
  presetNewMeta();
  const { id } = await api('/quizzes', { body: { title: 'Nový kvíz', questions: [], ...newMeta } });
  location.href = `/editor.html?id=${id}`;
};

$('#btnAi').onclick = () => {
  presetNewMeta();
  $('#aiMeta').replaceChildren(metaPicker(me, newMeta, null, quizList.map((q) => q.subject)), tagsPicker(newMeta, null, allTags()));
  $('#dlgAi').showModal();
  renderConnector();
};

$('#aiTabs').onclick = (e) => {
  const b = e.target.closest('button[data-pane]');
  if (!b) return;
  for (const t of $('#aiTabs').children) t.classList.toggle('active', t === b);
  for (const p of document.querySelectorAll('.ai-pane')) p.classList.toggle('hidden', p.dataset.pane !== b.dataset.pane);
};

$('#mCopy').onclick = async () => {
  const { prompt } = await api('/ai/prompt', { body: { wish: $('#mWish').value.trim(), ...newMeta } });
  try {
    await navigator.clipboard.writeText(prompt);
    toast('Zadání zkopírováno – vložte ho do chatu svého AI');
  } catch {
    // Schránka nemusí být dostupná (např. bez HTTPS) – ukážeme text k ručnímu zkopírování.
    $('#mPaste').value = prompt;
    $('#mPaste').select();
    toast('Zkopírujte označený text (Ctrl+C), pak pole vymažte a vložte odpověď AI', true);
  }
};

$('#mImport').onclick = async () => {
  const text = $('#mPaste').value.trim();
  if (!text) return toast('Nejdřív vložte odpověď AI', true);
  try {
    const { id, count } = await api('/ai/import', { body: { text, ...newMeta } });
    toast(`Vytvořeno ${count} otázek`);
    location.href = `/editor.html?id=${id}`;
  } catch (err) { toast(err.message, true); }
};

async function renderConnector(url) {
  const box = $('#cState');
  const { enabled } = url ? { enabled: true } : await api('/ai/connector');
  const generate = async () => {
    if (enabled && !confirm('Vygenerovat nový odkaz? Ten současný přestane fungovat a v AI ho bude potřeba vyměnit.')) return;
    renderConnector((await api('/ai/connector', { method: 'POST' })).url);
  };
  if (url) {
    const input = el('input', { value: url, readonly: true, onclick: (e) => e.target.select() });
    box.replaceChildren(el('label', {}, 'Váš osobní odkaz (zobrazí se jen teď – uložte ho rovnou do svého AI)'),
      el('div', { class: 'row' }, el('div', { style: { flex: 1 } }, input),
        el('button', { class: 'btn small', onclick: async () => { await navigator.clipboard.writeText(url).catch(() => input.select()); toast('Zkopírováno'); } }, '📋 Kopírovat')));
  } else if (enabled) {
    box.replaceChildren(el('div', { class: 'row' }, el('span', {}, '✅ Propojení je aktivní.'),
      el('button', { class: 'btn small secondary', onclick: generate }, 'Vygenerovat nový odkaz'),
      el('button', { class: 'btn small danger', onclick: async () => { await api('/ai/connector', { method: 'DELETE' }); renderConnector(); } }, 'Zrušit propojení')));
  } else {
    box.replaceChildren(el('button', { class: 'btn', onclick: generate }, '🔗 Vytvořit můj osobní odkaz'));
  }
}
$('#aiForm').onsubmit = async (e) => {
  e.preventDefault();
  const body = {
    topic: $('#aiTopic').value.trim(), sourceText: $('#aiText').value.trim(),
    count: Number($('#aiCount').value), grade: newMeta.grade ? gradeLabel(newMeta.grade, newMeta.gradeTo) : '', subject: newMeta.subject, difficulty: $('#aiDiff').value,
    language: $('#aiLang').value.trim(), provider: $('#aiProvider').value,
    types: [...document.querySelectorAll('#aiTypes input:checked')].map((i) => i.value),
  };
  if (!body.topic && !body.sourceText) return toast('Zadejte téma nebo podkladový text', true);
  const go = $('#aiGo');
  go.disabled = true;
  go.textContent = 'Generuji… (může trvat i minutu)';
  try {
    const gen = await api('/ai/generate', { body });
    const { id } = await api('/quizzes', { body: { title: gen.title, questions: gen.questions, ...newMeta } });
    location.href = `/editor.html?id=${id}`;
  } catch (err) {
    toast(err.message, true);
  } finally {
    go.disabled = false;
    go.textContent = 'Vygenerovat';
  }
};

$('#btnImport').onclick = () => $('#importFile').click();

$('#pptxFile').accept = PRESENTATION_ACCEPT;
$('#btnPptx').onclick = () => { presetNewMeta(); $('#pptxFile').click(); };
$('#pptxFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const { slides, faithful } = await importPresentation(f);
    if (!slides.length) return toast('V prezentaci nejsou žádné snímky', true);
    const title = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Prezentace';
    const { id } = await api('/quizzes', { body: { title, questions: slides, ...newMeta } });
    if (!faithful) sessionStorage.setItem('kvz:importNote', '1');
    location.href = `/editor.html?id=${id}`;
  } catch (err) { toast(err.message, true); }
};
$('#importFile').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const { id } = await api('/quizzes', { body: { title: data.title, description: data.description, subject: data.subject, grade: data.grade, gradeTo: data.gradeTo, lang: data.lang, questions: data.questions } });
    location.href = `/editor.html?id=${id}`;
  } catch (err) { toast(`Import selhal: ${err.message}`, true); }
};

/* ---------- Statistiky používání ---------- */
let statsScope = 'me';
const num = (n, d = 0) => (n == null ? '—' : Number(n).toLocaleString('cs-CZ', { maximumFractionDigits: d, minimumFractionDigits: d }));

/** Sloupcový graf počtu her po týdnech (jedna řada, popisek a hodnota při najetí myší). */
function weeksChart(weeks) {
  const W = 640, H = 200, padL = 28, padB = 26, padT = 10;
  const max = Math.max(1, ...weeks.map((w) => w.games));
  const step = (W - padL) / weeks.length;
  const bw = Math.max(6, step - 6);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Počet her po týdnech');
  const mk = (tag, attrs, text) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    svg.append(n);
    return n;
  };
  const y = (v) => H - padB - (v / max) * (H - padB - padT);
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  for (const tv of ticks) {
    mk('line', { x1: padL, x2: W, y1: y(tv), y2: y(tv), stroke: 'var(--border)', 'stroke-width': 1 });
    mk('text', { x: padL - 6, y: y(tv) + 4, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 11 }, tv);
  }
  weeks.forEach((w, i) => {
    const x = padL + i * step + (step - bw) / 2;
    const h = Math.max(w.games ? 2 : 0, H - padB - y(w.games));
    const d = new Date(w.from);
    const label = `${d.getDate()}. ${d.getMonth() + 1}.`;
    // Datový konec zaoblený 4 px, základna rovná
    const r = Math.min(4, bw / 2, h);
    const top = H - padB - h;
    const path = h ? `M${x},${H - padB} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - padB} Z` : '';
    if (path) mk('path', { d: path, fill: 'var(--brand)' });
    // Větší neviditelná plocha pro najetí myší
    const hit = mk('rect', { x: padL + i * step, y: padT, width: step, height: H - padB - padT, fill: 'transparent' });
    const tip = document.createElementNS(ns, 'title');
    tip.textContent = `Týden od ${label}: ${plural(w.games, 'hra', 'hry', 'her')}, ${plural(w.players, 'hráč', 'hráči', 'hráčů')}`;
    hit.append(tip);
    if (i % 2 === weeks.length % 2 || weeks.length < 8) mk('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, label);
  });
  return svg;
}

/** Sloupcový graf jedné řady: rows = [{ label, value, tip, showLabel }]. */
function columnChart(rows, aria, color = 'var(--brand)') {
  const W = 640, H = 190, padL = 28, padB = 26, padT = 10;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const step = (W - padL) / rows.length;
  const bw = Math.max(4, Math.min(40, step - 4));
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', aria);
  const mk = (tag, attrs, text) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    svg.append(n);
    return n;
  };
  const y = (v) => H - padB - (v / max) * (H - padB - padT);
  for (const tv of [...new Set([0, Math.round(max / 2), max])]) {
    mk('line', { x1: padL, x2: W, y1: y(tv), y2: y(tv), stroke: 'var(--border)', 'stroke-width': 1 });
    mk('text', { x: padL - 6, y: y(tv) + 4, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 11 }, tv);
  }
  rows.forEach((r, i) => {
    const x = padL + i * step + (step - bw) / 2;
    const h = Math.max(r.value ? 2 : 0, H - padB - y(r.value));
    const rr = Math.min(4, bw / 2, h), top = H - padB - h;
    if (h) mk('path', { d: `M${x},${H - padB} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${H - padB} Z`, fill: color });
    const hit = mk('rect', { x: padL + i * step, y: padT, width: step, height: H - padB - padT, fill: 'transparent' });
    const tip = document.createElementNS(ns, 'title');
    tip.textContent = r.tip;
    hit.append(tip);
    if (r.showLabel) mk('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, r.label);
  });
  return svg;
}

/** Správce: jak aplikaci využívají žáci a učitelé (aktivní účty, účasti ve hrách, špička online). */
function usageSection() {
  const box = el('section', { class: 'usage' }, el('h2', { class: 'stats-h' }, '📊 Využití aplikace'), el('p', { class: 'muted' }, 'Načítám…'));
  api('/admin/usage').then((u) => {
    const tile = (v, l, sub) => el('div', { class: 'stat-tile' }, el('div', { class: 'v' }, v), el('div', { class: 'l' }, l), sub ? el('div', { class: 'sub' }, sub) : null);
    const wk = (w) => { const d = new Date(w.from); return `${d.getDate()}. ${d.getMonth() + 1}.`; };
    const lbl = (i, n) => i % 2 === n % 2 || n < 8;
    const T = u.teachers, S = u.students, best = u.peak.best;
    const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
    const card = (title, chart, note) => el('div', { class: 'card' }, el('h3', {}, title), chart, note ? el('p', { class: 'muted chart-note' }, note) : null);
    box.replaceChildren(el('h2', { class: 'stats-h' }, '📊 Využití aplikace'),
      el('h3', { class: 'usage-h' }, '👩‍🏫 Učitelé'),
      el('div', { class: 'stat-tiles' },
        tile(num(T.today), 'aktivních dnes'), tile(num(T.week), 'aktivních za 7 dní'), tile(num(T.month), 'aktivních za 30 dní'),
        tile(num(T.hosting30), 'vedlo hru za 30 dní'), tile(num(T.total), 'učitelů celkem')),
      el('h3', { class: 'usage-h' }, '🎓 Žáci'),
      el('div', { class: 'stat-tiles' },
        tile(num(S.participations7), 'účastí ve hrách za 7 dní'), tile(num(S.participations30), 'účastí ve hrách za 30 dní'),
        tile(S.participations30 ? `${num((S.loggedIn30 / S.participations30) * 100)} %` : '—', 'účastí se školním účtem', '30 dní, ostatní jen s přezdívkou'),
        tile(num(S.month), 'žáků s účtem aktivních za 30 dní'), tile(num(S.accounts), 'žákovských účtů celkem')),
      el('h3', { class: 'usage-h' }, '🟢 Online najednou'),
      el('div', { class: 'stat-tiles' },
        tile(num(u.peak.today), 'nejvíc dnes'),
        tile(best ? num(best.peak) : '—', 'nejvíc za 30 dní', best ? `${fmtDay(new Date(best.peakAt || best.day).getTime())}` : null)),
      el('div', { class: 'stat-grid' },
        card('Aktivní učitelé po týdnech', columnChart(u.weeks.map((w, i) => ({ label: wk(w), value: w.teachers, showLabel: lbl(i, u.weeks.length),
          tip: `Týden od ${wk(w)}: ${plural(w.teachers, 'aktivní učitel', 'aktivní učitelé', 'aktivních učitelů')}, ${plural(w.games, 'hra', 'hry', 'her')}` })), 'Aktivní učitelé po týdnech'),
          'Učitel, který se v týdnu přihlásil, pracoval v aplikaci nebo vedl hru.'),
        card('Účasti žáků ve hrách po týdnech', columnChart(u.weeks.map((w, i) => ({ label: wk(w), value: w.players, showLabel: lbl(i, u.weeks.length),
          tip: `Týden od ${wk(w)}: ${plural(w.players, 'účast', 'účasti', 'účastí')}, z toho ${w.loggedIn} se školním účtem` })), 'Účasti žáků ve hrách po týdnech', '#0e9f6e'),
          'Každé připojení žáka do hry (i bez přihlášení).'),
        card('Nejvíc online najednou (30 dní)', u.peaks.length ? columnChart(u.peaks.map((p, i) => ({ label: p.day.slice(8).replace(/^0/, '') + '.', value: p.peak, showLabel: i % 3 === 0,
          tip: `${fmtDay(new Date(p.day).getTime())}: nejvíc ${p.peak} najednou (žáci ve hrách ${p.players}, učitelé ${p.teachers})` })), 'Nejvíc lidí online najednou po dnech', '#d97706')
          : el('p', { class: 'muted' }, 'Zatím žádná data – zaznamenávají se od této verze.')),
        card('Kdy se hraje (30 dní)', el('div', {},
          hbars(DAYS.map((d, i) => ({ label: d, value: u.weekday[i], title: `${d}: ${plural(u.weekday[i], 'hra', 'hry', 'her')}` }))),
          el('p', { class: 'muted chart-note' }, `Nejčastější hodina: ${u.hours.some(Boolean) ? `${u.hours.indexOf(Math.max(...u.hours))}:00–${u.hours.indexOf(Math.max(...u.hours)) + 1}:00` : '—'}`)))),
      el('p', { class: 'muted chart-note' }, 'Aktivní učitel: přihlásil se, pracoval v aplikaci nebo vedl hru. Aktivní žák s účtem: přihlásil se nebo hrál se školním účtem. Podrobná aktivita se zaznamenává od verze 1.21.0 a začátkem školního roku se anonymizuje – zůstanou jen počty.'));
  }).catch((e) => box.replaceChildren(el('h2', { class: 'stats-h' }, '📊 Využití aplikace'), el('p', { class: 'muted' }, e.message)));
  return box;
}

/** Vodorovné pruhy: popisek, pruh a hodnota (čte se jako tabulka). */
function hbars(rows, fmt = (v) => v) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return el('div', {}, rows.length ? rows.map((r) => el('div', { class: 'hbar', title: r.title || `${r.label}: ${fmt(r.value)}` },
    el('span', { class: 't' }, r.label), el('span', {}, el('div', { class: 'b', style: { width: `${(r.value / max) * 100}%` } })), el('span', { class: 'n' }, fmt(r.value))))
    : el('p', { class: 'muted' }, 'Zatím žádná data.'));
}

async function renderStats() {
  const st = await api(`/stats?scope=${statsScope}`);
  const T = st.totals;
  const tile = (v, l) => el('div', { class: 'stat-tile' }, el('div', { class: 'v' }, v), el('div', { class: 'l' }, l));
  const MODE = { quiz: '🏆 Kvíz', present: '📽 Prezentace', snow: '❄️ Koulovaná', fish: '🎣 Rybaření', cafe: '☕ Kavárna', homework: '🏠 Úkol' };
  const scopeTabs = me.user.role === 'admin' ? el('div', { class: 'tabs', style: { marginBottom: '.6em' } },
    ...[['me', 'Moje hry'], ['school', 'Celá škola']].map(([k, l]) => el('button', { class: statsScope === k ? 'active' : '', onclick: () => { statsScope = k; show('stats'); } }, l))) : null;
  content.replaceChildren(...[scopeTabs,
    st.scope === 'school' ? usageSection() : null,
    st.scope === 'school' ? el('h2', { class: 'stats-h' }, '🎮 Hry a kvízy') : null,
    el('div', { class: 'stat-tiles' },
      tile(num(T.games), 'odehraných her'),
      tile(num(T.players), 'účastí žáků'),
      tile(num(T.avgPlayers, 1), 'žáků na hru (průměr)'),
      tile(T.correctRate == null ? '—' : `${num(T.correctRate * 100)} %`, 'správných odpovědí'),
      tile(T.rating == null ? '—' : `${FEEDBACK_FACES[Math.min(4, Math.max(0, Math.round(T.rating) - 1))]} ${num(T.rating, 1)}`, `hodnocení žáků (${num(T.ratings)})`),
      tile(num(T.hours, 1), 'hodin her a prezentací'),
      tile(num(T.quizzes), st.scope === 'school' ? 'kvízů ve škole' : 'mých kvízů'),
      tile(num(T.qa), 'dotazů žáků (Q&A)'),
      T.teachers != null ? tile(num(T.teachers), 'učitelů') : null),
    el('div', { class: 'stat-grid' },
      el('div', { class: 'card' }, el('h3', {}, 'Hry za posledních 12 týdnů'), weeksChart(st.weeks),
        el('p', { class: 'muted', style: { fontSize: '.8em', margin: '.4em 0 0' } }, 'Najetím myší na sloupec zobrazíte počet her a hráčů v týdnu.')),
      el('div', { class: 'card' }, el('h3', {}, 'Nejhranější kvízy'), hbars(st.topQuizzes.map((q) => ({ label: q.title, value: q.games, title: `${q.title}: ${plural(q.games, 'hra', 'hry', 'her')}, ${plural(q.players, 'hráč', 'hráči', 'hráčů')}` })))),
      el('div', { class: 'card' }, el('h3', {}, 'Režimy her'), hbars(Object.entries(st.modes).map(([k, v]) => ({ label: MODE[k] || k, value: v })))),
      el('div', { class: 'card' }, el('h3', {}, 'Typy otázek v kvízech'), hbars(st.types.filter((x) => TYPE_INFO[x.type]).map((x) => ({ label: `${TYPE_INFO[x.type].ico} ${TYPE_INFO[x.type].label}`, value: x.n })))),
      st.teachers ? el('div', { class: 'card', style: { gridColumn: '1 / -1' } }, el('h3', {}, 'Učitelé'), el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, ['Učitel', 'Her', 'Účastí žáků', 'Naposledy'].map((h) => el('th', {}, h)))),
        el('tbody', {}, st.teachers.map((x) => el('tr', {}, el('td', {}, x.name), el('td', {}, num(x.games)), el('td', {}, num(x.players)), el('td', {}, fmtDate(x.last)))))))) : null),
    studentsCard()].filter(Boolean));
}

/** Žáci přihlášení školním účtem: úspěšnost, body a chyby k procvičení; klepnutím přehled žáka. */
function studentsCard() {
  const box = el('div', { class: 'card', style: { marginTop: '1em' } }, el('h3', {}, '🎓 Žáci se školním účtem'), el('p', { class: 'muted' }, 'Načítám…'));
  api(`/students?scope=${statsScope}`).then((list) => {
    const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)} %`);
    box.replaceChildren(el('h3', {}, '🎓 Žáci se školním účtem'),
      el('p', { class: 'muted', style: { fontSize: '.9em' } }, 'Výsledky se ukládají žákům, kteří hrají přihlášení školním účtem (při spuštění zaškrtněte „Vyžadovat přihlášení školním účtem Microsoft“). Žák vidí svůj pokrok a chyby na stránce Můj pokrok.'),
      list.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, ['Žák', 'Her', 'Bodů', 'Úspěšnost', 'Chyb k procvičení', 'Naposledy', ''].map((h) => el('th', {}, h)))),
        el('tbody', {}, list.map((x) => el('tr', {}, el('td', {}, x.name, el('div', { class: 'muted', style: { fontSize: '.8em' } }, x.email || '')),
          el('td', {}, num(x.games)), el('td', {}, num(x.points)), el('td', {}, pct(x.correctRate)), el('td', {}, num(x.open)), el('td', {}, fmtDate(x.last)),
          el('td', {}, el('a', { class: 'btn small secondary', href: `/pokrok?zak=${x.id}` }, 'Pokrok a chyby')))))))
        : el('p', { class: 'muted' }, 'Zatím žádný žák nehrál přihlášený školním účtem.'));
  }).catch((e) => box.replaceChildren(el('h3', {}, '🎓 Žáci se školním účtem'), el('p', { class: 'muted' }, e.message)));
  return box;
}

init().catch((e) => toast(e.message, true));

/* ---------- Oznámení pro správce: zpětná vazba žáků z her ---------- */
function setupNotices() {
  const btn = $('#btnNotices');
  btn.classList.remove('hidden');
  const badge = (n) => { $('#noticeCount').textContent = n > 99 ? '99+' : n; $('#noticeCount').classList.toggle('hidden', !n); };
  const refresh = () => api('/admin/notices/unread').then((r) => badge(r.unread)).catch(() => {});
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
  btn.onclick = async () => {
    const list = el('div', { class: 'notice-list' }, el('p', { class: 'muted' }, 'Načítám…'));
    const dlg = el('dialog', { class: 'notice-dlg' },
      el('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center' } },
        el('h2', { style: { margin: 0 } }, '🔔 Oznámení – zpětná vazba žáků'),
        el('button', { class: 'btn ghost small', onclick: () => dlg.close() }, '✕ Zavřít')),
      el('p', { class: 'muted', style: { margin: '.3em 0 .8em', fontSize: '.88em' } },
        'Po každé hře se sem zapíše, jak ji žáci ohodnotili a co vzkázali. Vzkazy jsou anonymní; „Schválit“ je ukáže i v hodnocení kvízu.'),
      list);
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    const { items } = await api('/admin/notices');
    const unreadIds = items.filter((x) => !x.read).map((x) => x.id);
    list.replaceChildren(...(items.length ? items.map(noticeItem) : [el('p', { class: 'muted' }, 'Zatím žádná zpětná vazba.')]));
    if (unreadIds.length) api('/admin/notices/read', { body: { ids: unreadIds } }).then((r) => badge(r.unread)).catch(() => {});
  };
}

function noticeItem(n) {
  const mode = { quiz: 'Kvíz', present: 'Prezentace', snow: 'Koulovaná', fish: 'Rybaření', cafe: 'Kavárna' }[n.mode] || n.mode;
  const msg = (m) => {
    const state = el('span', { class: `badge fb-${m.status}` }, { pending: 'čeká na schválení', approved: 'schváleno', rejected: 'skryto' }[m.status] || m.status);
    const set = (status) => api(`/feedback/${m.id}`, { method: 'PUT', body: { status } }).then(() => { m.status = status; row.replaceWith(msg(m)); })
      .catch((e) => toast(e.message, true));
    const row = el('div', { class: 'notice-msg' }, el('span', { class: 'notice-face' }, FEEDBACK_FACES[m.rating - 1]), el('span', { class: 'notice-text' }, `„${m.text}“`), state,
      m.status !== 'approved' ? el('button', { class: 'btn small secondary', onclick: () => set('approved') }, '✔ Schválit') : null,
      m.status !== 'rejected' ? el('button', { class: 'btn small ghost', onclick: () => set('rejected') }, 'Skrýt') : null);
    return row;
  };
  return el('div', { class: `notice ${n.read ? '' : 'unread'}` },
    el('div', { class: 'notice-head' }, n.read ? null : el('span', { class: 'notice-dot', title: 'Nové' }),
      el('b', {}, n.quizTitle), el('span', { class: 'muted' }, ` · ${mode} · ${n.teacher} · ${fmtDate(n.startedAt)}`)),
    el('div', { class: 'notice-sum' }, n.avg != null ? el('b', {}, ratingText(n.avg, n.count)) : null,
      el('span', { class: 'muted' }, n.dist.map((c, i) => (c ? `${FEEDBACK_FACES[i]}×${c}` : '')).filter(Boolean).join('  '))),
    n.messages.length ? el('div', { class: 'notice-msgs' }, n.messages.map(msg)) : el('div', { class: 'muted', style: { fontSize: '.85em' } }, 'Bez vzkazů, jen smajlíci.'));
}

/** Počet lidí, kteří právě používají aplikaci (obnovuje se každých 30 s, jen když je karta vidět). */
function showOnline() {
  const chip = $('#online');
  // Na dotykovém displeji se title neukáže – rozpis i po klepnutí.
  chip.onclick = () => toast(chip.title);
  const load = async () => {
    if (document.hidden) return;
    try {
      const o = await api('/online');
      const parts = [o.players && plural(o.players, 'žák ve hře', 'žáci ve hrách', 'žáků ve hrách'),
        o.students && plural(o.students, 'další žák', 'další žáci', 'dalších žáků'),
        plural(o.teachers, 'učitel', 'učitelé', 'učitelů'),
        plural(o.games, 'běžící hra', 'běžící hry', 'běžících her')].filter(Boolean);
      chip.textContent = `🟢 ${o.total} online`;
      chip.title = `Právě připojeno: ${parts.join(', ')} (aktivní za posledních 5 minut)`;
      chip.setAttribute('aria-label', chip.title);
      chip.classList.remove('hidden');
    } catch {}
  };
  load();
  setInterval(load, 30_000);
  document.addEventListener('visibilitychange', load);
}
