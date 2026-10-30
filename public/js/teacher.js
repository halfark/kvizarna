import { $, el, api, toast, fmtDate, TYPE_INFO, gradeLabel, metaPicker, quizHasGrade, quizGrades } from './common.js';
import { installButton } from './install.js';

installButton($('#btnInstall'));

const content = $('#content');
let me = null;
let tab = 'mine';
let startQuiz = null;

async function init() {
  me = await api('/me');
  $('#who').textContent = `${me.user.name} (${{ teacher: 'učitel', admin: 'správce' }[me.user.role] || me.user.role})`;
  if (me.user.role === 'admin') $('#tabUsers').classList.remove('hidden');

  const providerSel = $('#aiProvider');
  for (const p of me.ai.providers) providerSel.append(el('option', { value: p.id, selected: p.id === me.ai.default }, p.label));
  if (me.ai.providers.length) $('#aiTabServer').classList.remove('hidden');
  $('#aiTypes').append(...['choice', 'truefalse', 'order', 'text', 'poll', 'wordcloud', 'open'].map((t) =>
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
  content.replaceChildren(el('p', { class: 'muted' }, 'Načítám…'));
  try {
    if (t === 'mine' || t === 'shared') return renderQuizzes((await api('/quizzes'))[t], t === 'mine');
    if (t === 'games') return renderGames(await api('/games'));
    if (t === 'users') return renderUsers(await api('/admin/users'));
  } catch (e) { content.replaceChildren(el('p', {}, e.message)); }
}

/* ---------- Složky (předmět → ročník) a filtry ---------- */
// subject: null = vše, '' = bez předmětu; grade: null = vše, 0 = neurčen.
const NONE = '';
let filter = loadFilter();
let quizList = [];
let quizMine = true;

function loadFilter() {
  try { return { subject: null, grade: null, q: '', ...JSON.parse(localStorage.getItem('kvz:filter') || '{}') }; } catch { return { subject: null, grade: null, q: '' }; }
}
function saveFilter() {
  try { localStorage.setItem('kvz:filter', JSON.stringify(filter)); } catch {}
}
const matchGrade = (q, g) => g == null || quizHasGrade(q, g);
const matchSubject = (q, s) => s == null || q.subject === s;

function visibleQuizzes() {
  const needle = filter.q.trim().toLocaleLowerCase('cs');
  return quizList.filter((q) => matchSubject(q, filter.subject) && matchGrade(q, filter.grade)
    && (!needle || `${q.title} ${q.description} ${q.subject} ${q.ownerName || ''}`.toLocaleLowerCase('cs').includes(needle)));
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
    toast(`Přesunuto: ${q.subject || 'Bez předmětu'} / ${gradeLabel(q.grade, q.gradeTo)}`);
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

function quizCard(q) {
  const card = el('div', { class: 'card quiz-card', draggable: quizMine ? 'true' : null },
    el('div', { class: 'row', style: { gap: '.3em', marginBottom: '.4em' } },
      el('span', { class: 'badge' }, q.subject || 'Bez předmětu'), el('span', { class: 'badge grade' }, gradeLabel(q.grade, q.gradeTo))),
    el('h3', {}, q.title),
    el('div', { class: 'muted', style: { fontSize: '.9em' } },
      `${q.questionCount} otázek • ${fmtDate(q.updatedAt)}`, quizMine ? (q.shared ? ' • sdíleno' : '') : ` • ${q.ownerName}`),
    q.description ? el('p', { style: { fontSize: '.9em' } }, q.description) : null,
    el('div', { class: 'row', style: { marginTop: '.8em' } },
      el('button', { class: 'btn small', onclick: () => openStart(q), disabled: !q.questionCount }, '▶ Spustit'),
      quizMine ? el('a', { class: 'btn small secondary', href: `/editor.html?id=${q.id}` }, 'Upravit') : null,
      quizMine ? el('button', { class: 'btn small ghost', onclick: () => openMove(q) }, 'Přesunout') : null,
      el('button', { class: 'btn small secondary', onclick: () => copy(q) }, 'Kopie'),
      el('a', { class: 'btn small ghost', href: `/api/quizzes/${q.id}/export` }, 'Export'),
      quizMine ? el('button', { class: 'btn small danger', onclick: () => remove(q) }, 'Smazat') : null));
  if (quizMine) card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/quiz', String(q.id)); e.dataTransfer.effectAllowed = 'move'; });
  return card;
}

function renderQuizzes(list, mine) {
  quizList = list;
  quizMine = mine;
  if (!list.length) {
    return content.replaceChildren(el('div', { class: 'card center' },
      el('h3', {}, mine ? 'Zatím nemáte žádný kvíz' : 'Kolegové zatím nic nesdílejí'),
      mine ? el('p', { class: 'muted' }, 'Vytvořte nový kvíz ručně, nebo nechte AI navrhnout otázky.') : null));
  }
  // Uložený filtr může ukazovat na složku, která už neexistuje.
  if (filter.subject != null && !list.some((q) => matchSubject(q, filter.subject))) Object.assign(filter, { subject: null, grade: null });
  drawQuizzes();
}

function drawQuizzes() {
  const search = el('input', { type: 'search', placeholder: '🔍 Hledat podle názvu, popisu…', value: filter.q, style: { maxWidth: '22em' },
    oninput: (e) => { filter.q = e.target.value; saveFilter(); drawGrid(); } });
  const grid = el('div', { class: 'grid' });
  const drawGrid = () => {
    const vis = visibleQuizzes();
    grid.replaceChildren(...(vis.length ? vis.map(quizCard) : [el('p', { class: 'muted' }, 'V této složce nic není.')]));
  };
  drawGrid();
  const title = filter.subject == null ? 'Všechny kvízy' : `${filter.subject || 'Bez předmětu'}${filter.grade != null ? ` · ${gradeLabel(filter.grade)}` : ''}`;
  content.replaceChildren(el('div', { class: 'library' }, folderTree(),
    el('section', {}, el('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '.8em' } },
      el('h2', { style: { margin: 0 } }, title), search), el('div', { style: { marginBottom: '.8em' } }, gradeChips()), grid)));
  search.focus({ preventScroll: true });
  if (!filter.q) search.blur();
}

function openMove(q) {
  const meta = { subject: q.subject, grade: q.grade, gradeTo: q.gradeTo };
  const dlg = el('dialog', {},
    el('h2', {}, `Přesunout „${q.title}“`),
    metaPicker(me, meta, null, quizList.map((x) => x.subject)),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1.2em' } },
      el('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Zrušit'),
      el('button', { class: 'btn', onclick: () => { dlg.close(); moveQuiz(q, { subject: (meta.subject || '').trim(), grade: meta.grade, gradeTo: meta.gradeTo }); } }, 'Přesunout')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** Předmět a ročník pro nově vytvářený kvíz – výchozí je právě otevřená složka. */
const newMeta = { subject: '', grade: null, gradeTo: null };
function presetNewMeta() {
  newMeta.subject = filter.subject || '';
  newMeta.grade = filter.grade || null;
  newMeta.gradeTo = newMeta.grade;
}

function renderGames(list) {
  if (!list.length) return content.replaceChildren(el('div', { class: 'card center' }, el('h3', {}, 'Zatím žádné odehrané hry')));
  content.replaceChildren(el('div', { class: 'card' }, el('table', { style: { width: '100%', borderCollapse: 'collapse' } },
    el('thead', {}, el('tr', {}, ['Kvíz', 'Režim', 'Datum', 'Hráčů', ''].map((h) => el('th', { style: { textAlign: 'left', padding: '.4em' } }, h)))),
    el('tbody', {}, list.map((g) => el('tr', { style: { borderTop: '1px solid var(--border)' } },
      el('td', { style: { padding: '.4em' } }, g.title),
      el('td', {}, g.mode === 'present' ? 'Prezentace' : 'Kvíz'),
      el('td', {}, fmtDate(g.startedAt)),
      el('td', {}, g.players),
      el('td', {}, el('a', { class: 'btn small secondary', href: `/api/games/${g.id}/csv` }, 'Stáhnout CSV'))))))));
}

function renderUsers(list) {
  content.replaceChildren(el('div', { class: 'card' },
    el('p', { class: 'muted' }, 'Učitele lze určit automaticky v konfiguraci (TEACHER_EMAILS, TEACHER_EMAIL_REGEX, TEACHER_GROUP_ID), nebo ručně zde.'),
    el('table', { style: { width: '100%', borderCollapse: 'collapse' } }, el('tbody', {}, list.map((u) => el('tr', { style: { borderTop: '1px solid var(--border)' } },
      el('td', { style: { padding: '.4em' } }, u.name), el('td', { class: 'muted' }, u.email),
      el('td', {}, el('select', { onchange: async (e) => {
        try { await api(`/admin/users/${u.id}`, { method: 'PUT', body: { role: e.target.value } }); toast('Uloženo'); } catch (err) { toast(err.message, true); }
      } }, ['student', 'teacher', 'admin'].map((r) => el('option', { value: r, selected: u.role === r }, { student: 'Student', teacher: 'Učitel', admin: 'Správce' }[r]))))))))));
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

function openStart(q) {
  startQuiz = q;
  $('#startTitle').textContent = q.title;
  $('#dlgStart').showModal();
}

$('#btnStartGo').onclick = () => {
  const mode = document.querySelector('input[name=mode]:checked').value;
  const p = new URLSearchParams({ quiz: startQuiz.id, mode, login: $('#optLogin').checked ? '1' : '0', devices: $('#optDevices').checked ? '1' : '0', shuffle: $('#optShuffle').checked ? '1' : '0' });
  window.open(`/host.html?${p}`, '_blank');
  $('#dlgStart').close();
};

$('#btnNew').onclick = async () => {
  presetNewMeta();
  const { id } = await api('/quizzes', { body: { title: 'Nový kvíz', questions: [], ...newMeta } });
  location.href = `/editor.html?id=${id}`;
};

$('#btnAi').onclick = () => {
  presetNewMeta();
  $('#aiMeta').replaceChildren(metaPicker(me, newMeta, null, quizList.map((q) => q.subject)));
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
$('#importFile').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const { id } = await api('/quizzes', { body: { title: data.title, description: data.description, subject: data.subject, grade: data.grade, gradeTo: data.gradeTo, lang: data.lang, questions: data.questions } });
    location.href = `/editor.html?id=${id}`;
  } catch (err) { toast(`Import selhal: ${err.message}`, true); }
};

init().catch((e) => toast(e.message, true));
