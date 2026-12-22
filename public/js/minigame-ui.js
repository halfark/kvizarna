// Procvičovací hry 🎣 rybaření a ☕ kavárna: obrazovka žáka (telefon/tablet) a přehled na projektoru.
// Celé rozhraní je česky i anglicky podle jazyka kvízu.
import { el, clock, toast } from './common.js';
import { avatarEl } from './avatar.js';
import { lang } from './i18n.js';
import {
  nm, WATERS, FISH, TRASH, CONDITIONS, INGREDIENTS, MENU, UPGRADES, SABOTAGE, CAFE,
} from './minigame-data.js';

const TX = {
  cs: {
    fish: '🎣 Rybaření', cafe: '☕ Kavárna',
    pickWater: 'Kam pojedeš rybařit?', pickHint: 'Na každém místě berou jiné ryby. Místo můžeš kdykoli změnit.',
    change: 'Změnit místo', cast: 'Nahazování', castHint: 'Každá správná odpověď = krok k nahození prutu.',
    waitBite: 'Čekej na záběr… neťukej moc brzy!', strike: '🎣 ZASEKNI!',
    early: 'Moc brzy! Ryba se lekla.', miss: 'Pozdě – ryba utekla!', again: 'Ještě jedna správná odpověď a nahodíš znovu.',
    howTo: 'ℹ️ Jak se hraje',
    how: ['Vyber si místo: moře, řeku, nebo rybník. Na každém berou jiné ryby a místo můžeš kdykoli změnit.',
      'Odpovídej na otázky. Každá správná odpověď posune nahazování o krok, špatná nic nevezme.',
      'Po nahození čekej. Když splávek zmizí pod vodou a objeví se „!“, rychle ťukni na ZASEKNI. Moc brzy ryba uteče, moc pozdě taky.',
      'Velikost ryby je náhodná. Vzácnější ryby a větší kusy dávají víc bodů. Občas vytáhneš odpad – i úklid vody se počítá.',
      'Počasí a podmínky (bouřka, mlha, proud, led…) se mění a lov ztěžují: delší nahazování, méně času na zaseknutí nebo pomalejší záběr.'],
    rarities: 'Vzácnost: ',
    caught: 'Ulovil(a) jsi', newSp: '✨ NOVÝ DRUH!', tapOn: 'Ťukni pro pokračování', r0: 'Běžná', r1: 'Neobvyklá', r2: 'Vzácná', r3: 'Epická', r4: 'Legendární', bigOne: '🏆 Pořádný kus!', trashT: 'Vylovil(a) jsi odpad', trashHint: 'Úklid vody se taky počítá.',
    pts: '+{n} b.', cm: '{n} cm', best: 'Největší úlovek', catches: 'Úlovky: {n}', trashN: 'Odpad: {n}',
    correct: 'Správně!', wrong: 'Špatně', solution: 'Správně je: {t}', wait: 'Chvilku počkej…',
    rank: '{r}. z {n}', timeLeft: 'zbývá {t}', anglers: '🎣 {n}', record: '🏆 Rekord hry', noRecord: 'Zatím nikdo nic nechytil.',
    calm: 'klid', feedCatch: '{nick} chytil(a) {what} ({cm} cm)', feedTrash: '{nick} vylovil(a) {what}', feedCond: '{w}: {what}',
    condNow: 'Pozor: {what}',
    tabQ: '❓ Otázky', tabOrders: '🧾 Objednávky', tabShop: '🛒 Nákup', tabUp: '⬆️ Vylepšení', tabRivals: '😈 Soupeři',
    coins: '{n} 🪙', earn: 'Správná odpověď = +{n} 🪙', fridge: 'Lednice {n}/{c}', serve: 'Obsloužit', buyMissing: 'Dokoupit ({n} 🪙)',
    skip: 'Poslat pryč', closed: '🕵️ Kontrola – nemůžeš obsluhovat ({t} s)', review: '👎 Špatná recenze – poloviční tržby ({t} s)',
    immune: '🛡️ Chráněn(a) před útoky ({t} s)', guards: '🛡️ Ochranka: {n}', level: 'Úroveň {n}/{m}', maxed: 'Hotovo ✔',
    buy: 'Koupit', sabCool: 'Další trik za {t} s', noRivals: 'Zatím tu nejsou žádní soupeři.', immuneR: 'chráněn(a)', guardR: 'má ochranku',
    attacked: '{from} na tebe použil(a): {what}', blocked: 'Tvoje ochranka zastavila útok od {from}!',
    err_money: 'Nemáš dost mincí – odpovídej na otázky.', err_full: 'Lednice je plná. Kup větší, nebo nejdřív vař.', err_missing: 'Chybí suroviny.',
    err_closed: 'Kontrola ještě neodešla.', err_gone: 'Host už odešel.', err_cooldown: 'Chvilku počkej, než zkusíš další trik.', err_immune: 'Tenhle hráč je teď chráněný.', err_max: 'Už máš nejvyšší úroveň.', err_bad: 'To nejde.',
    goal: 'Cíl: {n} 🪙', shopOf: 'Kavárna {nick}', closedSign: 'ZAVŘENO', open: 'OTEVŘENO', served: '{nick} prodal(a) {what} (+{n} 🪙)', upFeed: '{nick} si pořídil(a) {what}', sabFeed: '{nick} → {target}: {what}', blockFeed: '🛡️ {nick} odrazil(a) útok od {by}', win: '🏁 {nick} vydělal(a) {n} 🪙!',
    hostFishHint: 'Žáci odpovídají na svých zařízeních a za správné odpovědi nahazují. Velikost ryb je náhodná.',
    hostCafeHint: 'Za správné odpovědi dostávají žáci mince, nakupují suroviny, plní objednávky a vylepšují kavárnu.',
    sabOff: 'Triky na soupeře jsou vypnuté.',
  },
  en: {
    fish: '🎣 Fishing', cafe: '☕ Café',
    pickWater: 'Where will you go fishing?', pickHint: 'Different fish bite in each place. You can change it at any time.',
    change: 'Change place', cast: 'Casting', castHint: 'Each correct answer is one step towards casting your rod.',
    waitBite: 'Wait for a bite… don’t tap too early!', strike: '🎣 STRIKE!',
    early: 'Too early! The fish got scared.', miss: 'Too late – the fish got away!', again: 'One more correct answer and you can cast again.',
    howTo: 'ℹ️ How to play',
    how: ['Pick a place: the sea, a river or a pond. Different fish bite in each place and you can switch at any time.',
      'Answer questions. Each correct answer is one step towards casting; a wrong one costs you nothing.',
      'After casting, wait. When the float goes under and “!” appears, tap STRIKE quickly. Too early or too late and the fish gets away.',
      'Fish sizes are random. Rarer fish and bigger ones score more points. Sometimes you pull out litter – cleaning the water counts too.',
      'Weather and conditions (storm, fog, current, ice…) change and make fishing harder: longer casting, less time to strike or slower bites.'],
    rarities: 'Rarity: ',
    caught: 'You caught', newSp: '✨ NEW SPECIES!', tapOn: 'Tap to continue', r0: 'Common', r1: 'Uncommon', r2: 'Rare', r3: 'Epic', r4: 'Legendary', bigOne: '🏆 What a whopper!', trashT: 'You fished out litter', trashHint: 'Cleaning the water counts too.',
    pts: '+{n} pts', cm: '{n} cm', best: 'Biggest catch', catches: 'Catches: {n}', trashN: 'Litter: {n}',
    correct: 'Correct!', wrong: 'Wrong', solution: 'The answer is: {t}', wait: 'Wait a moment…',
    rank: '{r} of {n}', timeLeft: '{t} left', anglers: '🎣 {n}', record: '🏆 Game record', noRecord: 'Nobody has caught anything yet.',
    calm: 'calm', feedCatch: '{nick} caught {what} ({cm} cm)', feedTrash: '{nick} fished out {what}', feedCond: '{w}: {what}',
    condNow: 'Watch out: {what}',
    tabQ: '❓ Questions', tabOrders: '🧾 Orders', tabShop: '🛒 Shop', tabUp: '⬆️ Upgrades', tabRivals: '😈 Rivals',
    coins: '{n} 🪙', earn: 'Correct answer = +{n} 🪙', fridge: 'Fridge {n}/{c}', serve: 'Serve', buyMissing: 'Buy missing ({n} 🪙)',
    skip: 'Send away', closed: '🕵️ Inspection – you cannot serve ({t} s)', review: '👎 Bad review – half earnings ({t} s)',
    immune: '🛡️ Protected from attacks ({t} s)', guards: '🛡️ Guards: {n}', level: 'Level {n}/{m}', maxed: 'Done ✔',
    buy: 'Buy', sabCool: 'Next trick in {t} s', noRivals: 'No rivals here yet.', immuneR: 'protected', guardR: 'has a guard',
    attacked: '{from} used on you: {what}', blocked: 'Your guard stopped an attack from {from}!',
    err_money: 'Not enough coins – answer more questions.', err_full: 'Your fridge is full. Buy a bigger one or cook first.', err_missing: 'Ingredients are missing.',
    err_closed: 'The inspector has not left yet.', err_gone: 'The guest has already left.', err_cooldown: 'Wait a bit before your next trick.', err_immune: 'This player is protected right now.', err_max: 'Already at the top level.', err_bad: 'Not possible.',
    goal: 'Goal: {n} 🪙', shopOf: '{nick}’s Café', closedSign: 'CLOSED', open: 'OPEN', served: '{nick} sold {what} (+{n} 🪙)', upFeed: '{nick} bought {what}', sabFeed: '{nick} → {target}: {what}', blockFeed: '🛡️ {nick} blocked an attack from {by}', win: '🏁 {nick} earned {n} 🪙!',
    hostFishHint: 'Students answer on their devices; correct answers cast the rod. Fish sizes are random.',
    hostCafeHint: 'Correct answers earn coins: students buy ingredients, fill orders and upgrade their café.',
    sabOff: 'Tricks on rivals are switched off.',
  },
};
const L = () => (lang() === 'en' ? 'en' : 'cs');
const tx = (k, v = {}) => (TX[L()][k] ?? TX.cs[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const N = (o) => nm(o, L());
const secs = (until) => Math.max(0, Math.ceil((until - clock.now()) / 1000));
const fmtClock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// replaceChildren by null/undefined vypsal jako text – prázdné části vynecháme.
const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean));
const species = (w, id) => FISH[w]?.find((x) => x.id === id);
const trashOf = (id) => TRASH.find((x) => x.id === id);

/* =====================================================================
 * Telefon žáka
 * ===================================================================== */
let ui = null;

/**
 * Zobrazí / aktualizuje hru na zařízení žáka.
 * deps: { screen, socket, answerUI, stopTicker, sfx }
 */
export function enterMini(s, deps) {
  const info = s.mini || {};
  if (!ui || ui.kind !== info.kind || !ui.root.isConnected) {
    exitMini();
    ui = { kind: info.kind, deps, info, panel: null, mode: null, tab: 'q', lastNotice: 0, conds: {} };
    ui.hud = el('div', { class: 'mg-hud' });
    ui.root = el('div', { class: `mg mg-${info.kind}` }, ui.hud);
    if (info.kind === 'fish') buildFish(); else buildCafe();
    deps.stopTicker();
    put(deps.screen, ui.root);
    ui.clock = setInterval(tickMini, 500);
  }
  ui.info = info;
  ui.score = s.score;
  ui.nick = s.nick;
  if (ui.kind === 'fish') updateFish(); else updateCafe();
  drawHud();
}

export function exitMini() {
  if (!ui) return;
  clearInterval(ui.clock);
  clearInterval(ui.fast);
  clearTimeout(ui.later);
  ui = null;
}

function drawHud() {
  const i = ui.info;
  const left = i.endsAt ? i.endsAt - clock.now() : 0;
  const parts = ui.kind === 'fish'
    // Body / mince ukazuje už horní lišta, tady jen místo, cíl, pořadí a čas.
    ? [i.water ? el('span', { class: 'mg-chip' }, `${WATERS[i.water].ico} ${N(WATERS[i.water].name)}`) : el('span', { class: 'mg-chip' }, tx('fish'))]
    : [i.limit === 'money' ? el('span', { class: 'mg-chip' }, tx('goal', { n: i.target })) : null];
  put(ui.hud, ...parts,
    i.rank ? el('span', { class: 'mg-chip' }, `🏆 ${tx('rank', { r: i.rank, n: i.players })}`) : null,
    i.limit !== 'money' && i.endsAt ? el('span', { class: 'mg-chip mg-clock', 'data-ends': i.endsAt }, `⏱ ${fmtClock(left)}`) : null);
}

function tickMini() {
  if (!ui || document.hidden) return;
  const c = ui.hud.querySelector('.mg-clock');
  if (c) c.textContent = `⏱ ${fmtClock(Number(c.dataset.ends) - clock.now())}`;
  for (const n of ui.root.querySelectorAll('[data-until]')) {
    const left = Number(n.dataset.until) - clock.now();
    if (n.dataset.fmt) n.textContent = tx(n.dataset.fmt, { t: Math.max(0, Math.ceil(left / 1000)) });
    if (n.dataset.bar) {
      const pct = Math.max(0, Math.min(100, left / Number(n.dataset.bar) * 100));
      n.style.transform = `scaleX(${pct / 100})`;
      // Host ztrácí trpělivost: zelená → oranžová → červená.
      n.style.background = pct < 20 ? '#e8452c' : pct < 45 ? '#f0a52c' : '#3fb466';
    }
  }
  if (ui.kind === 'fish') tickFish();
  if (ui.kind === 'cafe' && ui.cafeTimed && ui.cafeTimed < clock.now()) { ui.cafeTimed = 0; drawCafeTabs(); }
}

/* ---------- Společné: otázka ---------- */
function loadQuestion(box, onCorrect, onBlocked) {
  const { socket, answerUI, stopTicker } = ui.deps;
  const mine = ui;
  socket.emit('mg:question', null, (r) => {
    if (ui !== mine || !box.isConnected) return;
    if (r?.wait) { put(box, el('div', { class: 'mg-msg' }, `⏳ ${tx('wait')}`)); ui.later = setTimeout(() => loadQuestion(box, onCorrect, onBlocked), r.wait + 50); return; }
    if (r?.blocked) return onBlocked?.(r.blocked);
    if (!r?.question) { put(box, el('div', { class: 'mg-msg' }, `😕 ${r?.error || ''}`)); return; }
    const q = r.question;
    const fake = { showOnDevices: true, startedAt: clock.now(), endsAt: clock.now() + 15000 };
    const onSend = (answer) => {
      socket.emit('mg:answer', { id: q.id, answer }, (res) => {
        if (ui !== mine || !box.isConnected) return;
        if (res?.error) { toast(res.error, true); return loadQuestion(box, onCorrect, onBlocked); }
        navigator.vibrate?.(res.correct ? 30 : [60, 40, 60]);
        put(box, el('div', { class: `snow-feedback ${res.correct ? 'ok' : 'bad'}` },
          res.correct ? `🎉 ${tx('correct')}${res.coins ? ` +${res.coins} 🪙` : ''}` : `😬 ${tx('wrong')}`,
          !res.correct && res.solution ? el('small', {}, tx('solution', { t: res.solution })) : null));
        ui.later = setTimeout(() => (res.correct ? onCorrect(res) : loadQuestion(box, onCorrect, onBlocked)), res.correct ? 800 : res.wait + 50);
      });
    };
    stopTicker();
    put(box, el('div', { class: 'qtext' }, q.text), ...answerUI(fake, q, onSend).filter(Boolean));
    // Delší možnosti (nad 14 znaků) pod sebou – na úzkém telefonu by se lámala slova.
    if (q.options?.some((o) => String(o.text ?? o).length > 14)) box.querySelector('.answer-grid')?.classList.add('one-col');
  });
}

/* ---------- 🎣 Rybaření ---------- */
/** Vysvětlení pravidel pod hrou; jestli je rozbalené, si telefon pamatuje. */
function howToFish() {
  let open = true;
  try { open = localStorage.getItem('kvz-fish-help') !== '0'; } catch { /* soukromé okno */ }
  const d = el('details', { class: 'mg-help', open }, el('summary', {}, tx('howTo')),
    el('ol', {}, TX[L()].how.map((t) => el('li', {}, t))),
    el('div', { class: 'mg-help-rar' }, tx('rarities'), [0, 1, 2, 3, 4].map((r) => el('span', { class: `rar${r}` }, tx(`r${r}`)))));
  d.addEventListener('toggle', () => { try { localStorage.setItem('kvz-fish-help', d.open ? '1' : '0'); } catch { /* nevadí */ } });
  return d;
}

function buildFish() {
  ui.scene = el('div', { class: 'mg-water' });
  ui.panel = el('div', { class: 'mg-panel' });
  ui.root.append(ui.scene, ui.panel, howToFish());
}

/** Vrstvy scény (obloha, břeh, voda s vlnkami a rybami, počasí) – sdílí telefon i projektor. */
const SHORE = { sea: ['🏝️', '⛵'], river: ['🌲', '🪨', '🌲'], pond: ['🌾', '🪷', '🌾'] };
export function sceneLayers(w) {
  const fish = [...new Set((FISH[w] || FISH.pond).map((f) => f.ico))].slice(0, 3);
  return [
    el('div', { class: 'mg-sky' }, el('span', { class: 'mg-sun' }, '☀️'), el('span', { class: 'mg-cloud c1' }, '☁️'), el('span', { class: 'mg-cloud c2' }, '☁️')),
    el('div', { class: 'mg-shore' }, (SHORE[w] || []).map((x) => el('span', {}, x))),
    el('div', { class: 'mg-sea' }, el('div', { class: 'mg-wave w1' }), el('div', { class: 'mg-wave w2' }),
      fish.map((f, k) => el('span', { class: `mg-swim s${k}` }, f))),
    el('div', { class: 'mg-weather' }),
  ];
}

function rodSvg() {
  const rod = el('div', { class: 'mg-rod', 'aria-hidden': 'true' });
  rod.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="rod" d="M-2 104 L22 40"/><path class="line" d="M22 40 Q40 44 50 44"/></svg>';
  return rod;
}

function buildScene(w) {
  ui.sceneWater = w;
  put(ui.scene, ...sceneLayers(w),
    // Prut s vlascem a splávek
    rodSvg(),
    el('div', { class: 'mg-float' }, el('i', { class: 'mg-ripple' }), el('i', { class: 'mg-ripple r2' }), el('span', { class: 'mg-bob' }), el('b', { class: 'mg-alert' }, '!')),
    el('div', { class: 'mg-cond' }),
    el('div', { class: 'mg-cast' }));
}

/** Krátká animace ve scéně (nahození, šplouchnutí) – třída se po doběhnutí sama odebere. */
function flash(node, cls, ms) {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
  setTimeout(() => node.classList.remove(cls), ms);
}

/** „+5 b.“ / „+10 🪙“ vyletí nahoru a zmizí. */
function floatUp(text, bad = false) {
  const n = el('span', { class: `mg-floatup${bad ? ' bad' : ''}` }, text);
  ui.root.append(n);
  setTimeout(() => n.remove(), 1300);
}

function updateFish() {
  const i = ui.info;
  if (ui.sceneWater !== (i.water || 'pond')) buildScene(i.water || 'pond');
  ui.scene.dataset.water = i.water || '';
  // Nahození: splávek přiletí po oblouku a šplouchne.
  if (i.state === 'waiting' && !ui.scene.classList.contains('waiting')) flash(ui.scene, 'casting', 900);
  ui.scene.classList.toggle('waiting', i.state === 'waiting');
  if (ui.lastScore != null && ui.score > ui.lastScore) floatUp(tx('pts', { n: ui.score - ui.lastScore }));
  ui.lastScore = ui.score;
  // Podmínka na mém místě
  const cond = i.water ? i.conds?.[i.water] : null;
  const c = CONDITIONS[cond];
  ui.scene.dataset.cond = cond || '';
  put(ui.scene.querySelector('.mg-cond'), ...(c ? [el('b', {}, `${c.ico} ${N(c.name)}`), el('small', {}, N(c.desc))] : []));
  if (i.water && cond && ui.conds[i.water] !== cond) { toast(tx('condNow', { what: `${c.ico} ${N(c.name)}` })); navigator.vibrate?.(80); }
  ui.conds = { ...(i.conds || {}) };
  put(ui.scene.querySelector('.mg-cast'), 
    el('span', {}, `${tx('cast')}:`),
    ...Array.from({ length: i.need || 3 }, (_, k) => {
      const on = k < i.cast || i.state === 'waiting';
      // Nově rozsvícený krok krátce poskočí.
      return el('span', { class: `mg-dot${on ? ' on' : ''}${on && k >= (ui.lastCast ?? 0) && i.state !== 'waiting' ? ' pop' : ''}` });
    }));
  ui.lastCast = i.state === 'waiting' ? 0 : i.cast;

  if (!i.water) { if (ui.mode !== 'pick') showPicker(); return; }
  if (i.state === 'waiting') { if (ui.mode !== 'strike') showStrike(); return; }
  // Server ukončil čekání sám (ryba utekla) – ukážeme proč a pokračujeme otázkou.
  if (ui.mode === 'strike') { showResult(i.last); return; }
  if (ui.mode === 'pick' || !ui.mode) showQuestion();
}

function showPicker() {
  ui.mode = 'pick';
  const i = ui.info;
  put(ui.panel, el('h3', { class: 'center' }, tx('pickWater')), el('p', { class: 'muted center' }, tx('pickHint')),
    el('div', { class: 'mg-waters' }, Object.entries(WATERS).map(([w, x]) => {
      const c = CONDITIONS[i.conds?.[w]];
      return el('button', { class: `mg-water-btn w-${w}${i.water === w ? ' on' : ''}`, type: 'button', onclick: () => pickWater(w) },
        el('span', { class: 'ico' }, x.ico), el('b', {}, N(x.name)),
        el('span', { class: 'mg-species' }, [...new Set(FISH[w].map((f) => f.ico))].join(' ')),
        c ? el('small', {}, `${c.ico} ${N(c.name)}`) : null);
    })),
    i.water ? el('button', { class: 'btn secondary', type: 'button', onclick: showQuestion }, '↩') : null);
}

function pickWater(w) {
  ui.deps.socket.emit('mg:act', { a: 'water', w }, (r) => {
    if (r?.error) return toast(tx('err_bad'), true);
    ui.info.water = w; ui.info.cast = 0; ui.info.state = 'idle';
    showQuestion();
  });
}

function showQuestion() {
  ui.mode = 'question';
  const box = el('div', { class: 'mg-q' });
  put(ui.panel, 
    el('div', { class: 'mg-row' }, el('small', { class: 'muted' }, tx('castHint')),
      el('button', { class: 'btn small secondary', type: 'button', onclick: showPicker }, `🗺️ ${tx('change')}`)),
    box);
  loadQuestion(box, () => { if (ui.info.state !== 'waiting') showQuestion(); }, (why) => (why === 'pickWater' ? showPicker() : showStrike()));
}

function showStrike() {
  ui.mode = 'strike';
  ui.bitten = false;
  const btn = el('button', { class: 'btn big mg-strike', type: 'button', onpointerdown: strike, onclick: strike }, tx('waitBite'));
  ui.strikeBtn = btn;
  put(ui.panel, btn);
  // Záběr trvá jen 2 s – během čekání kontrolujeme často, ať se ukáže hned.
  clearInterval(ui.fast);
  ui.fast = setInterval(tickFish, 60);
  ui.deps.sfx?.('throw');
}

function tickFish() {
  if (!ui) return;
  const i = ui.info;
  if (ui.mode !== 'strike' || i.state !== 'waiting') { clearInterval(ui.fast); return; }
  const t = clock.now();
  const bite = t >= i.biteAt && t <= i.biteUntil;
  if (bite !== ui.bitten) {
    ui.bitten = bite;
    ui.scene.classList.toggle('bite', bite);
    ui.strikeBtn.classList.toggle('hot', bite);
    ui.strikeBtn.textContent = bite ? tx('strike') : tx('waitBite');
    if (bite) { navigator.vibrate?.([120, 60, 120]); ui.deps.sfx?.('far'); }
  }
}

function strike() {
  if (ui.striking || ui.mode !== 'strike') return;
  ui.striking = true;
  ui.deps.socket.emit('mg:act', { a: 'strike' }, (r) => {
    ui.striking = false;
    if (!ui || ui.kind !== 'fish') return;
    ui.scene.classList.remove('bite', 'waiting');
    if (r?.error) { ui.mode = null; return showQuestion(); }
    showResult(typeof r.result === 'string' ? { type: r.result } : r.result);
  });
}

function showResult(last) {
  ui.mode = 'card';
  ui.scene.classList.remove('bite', 'waiting');
  let card;
  if (last?.type === 'catch') {
    const sp = species(last.water, last.id);
    // Velký kus (horní čtvrtina velikosti druhu) – konfety a pochvala.
    const big = sp && (last.cm - sp.min) / (sp.max - sp.min) >= 0.75;
    card = el('div', { class: `mg-card ok${big ? ' big' : ''}` }, el('div', { class: 'mg-big mg-jump' }, sp?.ico || '🐟'), el('small', {}, tx('caught')),
      el('b', {}, N(sp?.name)), el('div', { class: 'mg-size' }, tx('cm', { n: last.cm })), el('div', { class: 'mg-pts' }, tx('pts', { n: last.pts })),
      big ? el('div', { class: 'mg-badge' }, tx('bigOne')) : null,
      big ? el('div', { class: 'mg-confetti', 'aria-hidden': 'true' }, [...Array(14)].map((_, k) => el('i', { style: { left: `${4 + k * 7}%`, animationDelay: `${(k % 5) * 0.08}s` } }, ['🎉', '✨', '⭐'][k % 3]))) : null);
    flash(ui.scene, 'splash', 900);
    ui.deps.sfx?.('power');
    reveal(sp, last, big);
  } else if (last?.type === 'trash') {
    const it = trashOf(last.id);
    flash(ui.scene, 'splash', 900);
    card = el('div', { class: 'mg-card trash' }, el('div', { class: 'mg-big mg-jump' }, it?.ico || '🗑️', el('span', { class: 'mg-recycle' }, '♻️')), el('small', {}, tx('trashT')),
      el('b', {}, N(it?.name)), el('small', {}, tx('trashHint')), el('div', { class: 'mg-pts' }, tx('pts', { n: last.pts })));
  } else {
    card = el('div', { class: 'mg-card bad' }, el('div', { class: 'mg-big mg-shake' }, last?.type === 'early' ? '💦' : '🐟💨'),
      el('b', {}, last?.type === 'early' ? tx('early') : tx('miss')), el('small', {}, tx('again')));
    ui.deps.sfx?.('hurt');
  }
  const i = ui.info;
  const best = i.best ? species(i.best.water, i.best.id) : null;
  put(ui.panel, card,
    el('div', { class: 'mg-row muted' }, el('span', {}, tx('catches', { n: i.catches ?? 0 })), el('span', {}, tx('trashN', { n: i.trash ?? 0 })),
      best ? el('span', {}, `${tx('best')}: ${best.ico} ${i.best.cm} cm`) : null));
  clearTimeout(ui.later);
  ui.later = setTimeout(() => ui?.mode === 'card' && showQuestion(), last?.type === 'catch' ? 4000 : 2600);
}

/** Vzácnost podle toho, jak často druh bere (w). */
const rarity = (sp) => (!sp ? 0 : sp.w >= 20 ? 0 : sp.w >= 10 ? 1 : sp.w >= 5 ? 2 : sp.w >= 3 ? 3 : 4);

/** Velké odhalení úlovku přes celou obrazovku: paprsky v barvě vzácnosti, název, velikost, body. */
function reveal(sp, last, big) {
  if (!sp) return;
  ui.seen ||= new Set();
  const fresh = !ui.seen.has(`${last.water}:${sp.id}`);
  ui.seen.add(`${last.water}:${sp.id}`);
  const r = rarity(sp);
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 300); };
  const ov = el('div', { class: `mg-reveal rar${r}`, role: 'dialog', onclick: close },
    el('div', { class: 'mg-rays', 'aria-hidden': 'true' }),
    el('div', { class: 'mg-reveal-card' },
      el('div', { class: 'mg-rar' }, tx(`r${r}`)),
      el('div', { class: 'mg-reveal-ico' }, sp.ico),
      el('small', {}, tx('caught')),
      el('div', { class: 'mg-reveal-name' }, N(sp.name)),
      el('div', { class: 'mg-reveal-size' }, `📏 ${tx('cm', { n: last.cm })}`),
      el('div', { class: 'mg-reveal-pts' }, tx('pts', { n: last.pts })),
      fresh ? el('div', { class: 'mg-badge' }, tx('newSp')) : null,
      big ? el('div', { class: 'mg-badge' }, tx('bigOne')) : null,
      el('small', { class: 'mg-tap' }, tx('tapOn'))));
  document.body.append(ov);
  if (r >= 3) navigator.vibrate?.([80, 40, 80, 40, 160]);
  setTimeout(() => ov.isConnected && close(), 3800);
}

/* ---------- ☕ Kavárna ---------- */
function buildCafe() {
  ui.tabs = el('div', { class: 'mg-tabs', role: 'tablist' });
  ui.status = el('div', { class: 'mg-status' });
  ui.qBox = el('div', { class: 'mg-q' });
  ui.qPane = el('div', { class: 'mg-pane' }, el('div', { class: 'muted center mg-earn' }, tx('earn', { n: CAFE.answerCoins })), ui.qBox);
  ui.otherPane = el('div', { class: 'mg-pane hidden' });
  ui.panel = el('div', { class: 'mg-panel' }, ui.qPane, ui.otherPane);
  ui.shop = el('div', { class: 'mg-shop' });
  ui.root.append(ui.shop, ui.status, ui.tabs, ui.panel);
  const next = () => loadQuestion(ui.qBox, next, () => {});
  next();
}

/** Výloha kavárny: markýza, pult s vybavením podle vylepšení, hosté u stolů a cedule při kontrole / špatné recenzi. */
function drawShop() {
  const i = ui.info, t = clock.now();
  const key = JSON.stringify([i.up, (i.orders || []).map((o) => o.item), Boolean(i.closedUntil), Boolean(i.reviewUntil), Boolean(i.immuneUntil)]);
  if (key === ui.shopKey) return;
  ui.shopKey = key;
  const up = i.up || {};
  const guests = ['🧑', '👩', '👴', '👧', '🧔', '👵'];
  put(ui.shop,
    el('div', { class: 'mg-awning' }),
    el('div', { class: 'mg-sign' }, `☕ ${tx('shopOf', { nick: ui.nick })}`,
      el('span', { class: `mg-openSign${i.closedUntil ? ' closed' : ''}` }, i.closedUntil ? `🚫 ${tx('closedSign')}` : tx('open'))),
    el('div', { class: 'mg-counter' },
      el('span', { class: 'mg-machine', title: N(UPGRADES.machine.name) }, '☕', el('i', { class: 'mg-steam' }, '〰️'), up.machine ? el('small', {}, '⭐'.repeat(up.machine)) : null),
      el('span', { class: 'mg-fridge', title: N(UPGRADES.fridge.name) }, up.fridge ? '🧊'.repeat(up.fridge + 1) : '🧊'),
      el('span', { class: 'mg-tables' }, (i.orders || []).map((o, k) => el('span', { class: 'mg-guest', style: { animationDelay: `${k * 0.15}s` } },
        el('span', {}, guests[o.id % guests.length]), el('small', { class: 'mg-bubble' }, MENU[o.item].ico)))),
      up.guard ? el('span', { class: 'mg-guard', title: N(UPGRADES.guard.name) }, '💂'.repeat(up.guard)) : null),
    i.reviewUntil ? el('div', { class: 'mg-review' }, '⭐☆☆☆☆') : null,
    i.closedUntil ? el('div', { class: 'mg-inspector' }, '🕵️') : null,
    i.immuneUntil && t < i.immuneUntil ? el('div', { class: 'mg-shield' }) : null);
}

function updateCafe() {
  const i = ui.info;
  // Mince: přírůstek vyletí nahoru, útrata krátce červeně.
  const coins = i.coins ?? ui.score;
  if (ui.lastCoins != null && coins !== ui.lastCoins) floatUp(`${coins > ui.lastCoins ? '+' : '−'}${Math.abs(coins - ui.lastCoins)} 🪙`, coins < ui.lastCoins);
  ui.lastCoins = coins;
  drawShop();
  // Útok soupeře – upozornit jen jednou.
  if (i.notice && i.notice.at !== ui.lastNotice) {
    if (ui.lastNotice) {
      const k = SABOTAGE[i.notice.k];
      toast(i.notice.k === 'blocked' ? tx('blocked', { from: i.notice.from }) : tx('attacked', { from: i.notice.from, what: `${k.ico} ${N(k.name)}` }), i.notice.k !== 'blocked');
      navigator.vibrate?.([100, 50, 100]);
      ui.deps.sfx?.(i.notice.k === 'blocked' ? 'hit' : 'hurt');
    }
    ui.lastNotice = i.notice.at;
  } else if (!ui.lastNotice) ui.lastNotice = -1;
  put(ui.status, 
    i.closedUntil ? el('span', { class: 'mg-chip warn', 'data-until': i.closedUntil, 'data-fmt': 'closed' }, tx('closed', { t: secs(i.closedUntil) })) : null,
    i.reviewUntil ? el('span', { class: 'mg-chip warn', 'data-until': i.reviewUntil, 'data-fmt': 'review' }, tx('review', { t: secs(i.reviewUntil) })) : null,
    i.immuneUntil ? el('span', { class: 'mg-chip', 'data-until': i.immuneUntil, 'data-fmt': 'immune' }, tx('immune', { t: secs(i.immuneUntil) })) : null);
  drawCafeTabs();
}

function setTab(tab) {
  ui.tab = tab;
  ui.qPane.classList.toggle('hidden', tab !== 'q');
  ui.otherPane.classList.toggle('hidden', tab === 'q');
  drawCafeTabs();
}

function act(data, done) {
  ui.deps.socket.emit('mg:act', data, (r) => {
    if (r?.error) { toast(tx(`err_${r.error}`), true); navigator.vibrate?.(60); }
    done?.(r);
  });
}

function drawCafeTabs() {
  const i = ui.info;
  // Překreslit jen při změně – jinak by se tlačítko mohlo vyměnit pod prstem a ťuknutí by propadlo.
  const t0 = clock.now();
  const key = JSON.stringify([ui.tab, i.coins, i.inv, i.cap, (i.orders || []).map((o) => o.id), i.up, Boolean(i.closedUntil), Boolean(i.reviewUntil),
    i.sabReadyAt > t0, ui.tab === 'rivals' ? (i.rivals || []).map((r) => [r.id, Math.round(r.coins / 10), r.immune, r.guard]) : 0]);
  if (key === ui.cafeKey) return;
  ui.cafeKey = key;
  const ready = (i.orders || []).filter((o) => MENU[o.item].needs.every((n) => i.inv?.[n] > 0)).length;
  const tabs = [['q', tx('tabQ')], ['orders', `${tx('tabOrders')}${ready ? ` ✅${ready}` : ''}`], ['shop', tx('tabShop')], ['up', tx('tabUp')],
    ...(i.sabotage ? [['rivals', tx('tabRivals')]] : [])];
  put(ui.tabs, ...tabs.map(([k, label]) => el('button', { class: `mg-tab${ui.tab === k ? ' on' : ''}`, type: 'button', role: 'tab', onclick: () => setTab(k) }, label)));
  if (ui.tab === 'q') return;
  const coins = i.coins ?? 0;
  const invRow = el('div', { class: 'mg-inv' }, el('small', { class: 'muted' }, tx('fridge', { n: Object.values(i.inv || {}).reduce((a, b) => a + b, 0), c: i.cap })),
    ...Object.entries(i.inv || {}).filter(([, n]) => n > 0).map(([k, n]) => el('span', { class: 'mg-ing' }, `${INGREDIENTS[k].ico}×${n}`)));
  let body = [];
  if (ui.tab === 'orders') {
    const mult = (1 + 0.25 * (i.up?.machine || 0)) * (i.reviewUntil ? 0.5 : 1);
    body = [invRow, ...(i.orders || []).map((o) => {
      const m = MENU[o.item];
      const missing = m.needs.filter((n) => !(i.inv?.[n] > 0));
      const cost = missing.reduce((s, n) => s + INGREDIENTS[n].price, 0);
      const ms = o.until - clock.now();
      const fresh = !ui.seenOrders?.has(o.id);
      (ui.seenOrders ||= new Set()).add(o.id);
      return el('div', { class: `mg-order${fresh ? ' new' : ''}${missing.length ? '' : ' ready'}` },
        el('div', { class: 'mg-order-head' }, el('span', { class: 'mg-big-s' }, m.ico), el('b', {}, N(m.name)), el('span', { class: 'mg-pay' }, `+${Math.round(o.pay * mult)} 🪙`)),
        el('div', { class: 'mg-needs' }, m.needs.map((n) => el('span', { class: `mg-ing${missing.includes(n) ? ' miss' : ''}` }, `${INGREDIENTS[n].ico} ${N(INGREDIENTS[n].name)}`))),
        el('div', { class: 'mg-timebar' }, el('i', { 'data-until': o.until, 'data-bar': CAFE.orderMs[1], style: { transform: `scaleX(${Math.min(1, ms / CAFE.orderMs[1])})` } })),
        el('div', { class: 'mg-row' },
          missing.length
            ? el('button', { class: 'btn', type: 'button', disabled: coins < cost, onclick: (e) => buyAll(missing, e.currentTarget) }, tx('buyMissing', { n: cost }))
            : el('button', { class: 'btn', type: 'button', disabled: Boolean(i.closedUntil), onclick: (e) => { e.currentTarget.disabled = true; const card = e.currentTarget.closest('.mg-order'); act({ a: 'serve', id: o.id }, (r) => { if (r?.ok) { ui.deps.sfx?.('power'); card?.classList.add('served'); navigator.vibrate?.(25); } }); } }, `🍽️ ${tx('serve')}`),
          el('button', { class: 'btn small secondary', type: 'button', onclick: () => act({ a: 'skip', id: o.id }) }, tx('skip'))));
    })];
  } else if (ui.tab === 'shop') {
    body = [invRow, el('div', { class: 'mg-grid' }, Object.entries(INGREDIENTS).map(([k, x]) =>
      el('button', { class: 'mg-item', type: 'button', disabled: coins < x.price, onclick: () => act({ a: 'buy', ing: k }) },
        el('span', { class: 'mg-big-s' }, x.ico), el('b', {}, N(x.name)), el('small', {}, `${x.price} 🪙 · ${i.inv?.[k] || 0}×`))))];
  } else if (ui.tab === 'up') {
    body = Object.entries(UPGRADES).map(([k, u]) => {
      const lvl = i.up?.[k] || 0;
      const cost = u.cost[u.stack ? 0 : lvl];
      return el('div', { class: 'mg-order' },
        el('div', { class: 'mg-order-head' }, el('span', { class: 'mg-big-s' }, u.ico), el('b', {}, N(u.name)), el('small', { class: 'muted' }, u.stack ? tx('guards', { n: lvl }) : tx('level', { n: lvl, m: u.max }))),
        el('small', {}, N(u.desc)),
        lvl >= u.max ? el('b', { class: 'muted' }, tx('maxed'))
          : el('button', { class: 'btn', type: 'button', disabled: coins < cost, onclick: () => act({ a: 'upgrade', u: k }) }, `${tx('buy')} – ${cost} 🪙`));
    });
  } else if (ui.tab === 'rivals') {
    const cool = i.sabReadyAt > clock.now();
    if (cool) ui.cafeTimed = i.sabReadyAt;
    body = [cool ? el('div', { class: 'mg-chip warn', 'data-until': i.sabReadyAt, 'data-fmt': 'sabCool' }, tx('sabCool', { t: secs(i.sabReadyAt) })) : null,
      ...(i.rivals?.length ? i.rivals.sort((a, b) => b.coins - a.coins).map((r) => el('div', { class: 'mg-order' },
        el('div', { class: 'mg-order-head' }, avatarEl(r.avatar, 30), el('b', {}, r.nick), el('span', { class: 'mg-pay' }, `${r.coins} 🪙`),
          r.immune ? el('small', {}, `🛡️ ${tx('immuneR')}`) : null, r.guard ? el('small', {}, `💂 ${tx('guardR')}`) : null),
        el('div', { class: 'mg-row wrap' }, Object.entries(SABOTAGE).map(([k, x]) =>
          el('button', { class: 'btn small secondary', type: 'button', title: N(x.desc), disabled: cool || r.immune || coins < x.cost, onclick: () => act({ a: 'sabotage', k, target: r.id }) },
            `${x.ico} ${N(x.name)} · ${x.cost} 🪙`)))))
        : [el('p', { class: 'muted center' }, tx('noRivals'))])];
  }
  put(ui.otherPane, ...body.filter(Boolean));
}

async function buyAll(list, btn) {
  btn.disabled = true;
  for (const ing of list) {
    const r = await new Promise((res) => act({ a: 'buy', ing }, res));
    if (!r?.ok) break;
  }
}

/* =====================================================================
 * Projektor
 * ===================================================================== */
/* Projektor: kostra se postaví jednou a pak se mění jen obsah – animace (vlny, ryby, počasí) neběží pořád od začátku. */
let hv = null;

export function renderMiniHost(main, s) {
  const m = s.mini || {};
  if (!hv || hv.kind !== m.kind || !hv.root.isConnected) {
    hv = { kind: m.kind, seenFeed: new Set((m.feed || []).map((f) => f.at + f.nick)) };
    hv.clock = el('span', { class: 'mg-host-clock' });
    hv.board = el('div', { class: 'mg-board card' });
    hv.feed = el('div', { class: 'mg-feed card' });
    hv.waters = {};
    let side;
    if (m.kind === 'fish') {
      hv.record = el('div', { class: 'card mg-record' });
      side = el('div', { class: 'mg-host-side' },
        el('div', { class: 'mg-host-waters' }, Object.entries(WATERS).map(([w, x]) => {
          const label = el('div', { class: 'mg-host-water-info' });
          const scene = el('div', { class: 'mg-water mg-host-water', 'data-water': w }, ...sceneLayers(w), label);
          hv.waters[w] = { scene, label, x };
          return scene;
        })),
        hv.record, hv.feed);
    } else {
      side = el('div', { class: 'mg-host-side' }, el('div', { class: 'card' }, el('b', {}, m.limit === 'money' ? tx('goal', { n: m.target }) : tx('cafe')),
        el('p', { class: 'muted', style: { margin: '.3em 0 0' } }, tx('hostCafeHint')), m.sabotage ? null : el('small', { class: 'muted' }, tx('sabOff'))), hv.feed);
    }
    hv.root = el('div', { class: `mg-host mg-host-${m.kind}` },
      el('div', { class: 'mg-host-head' }, el('h1', {}, m.kind === 'fish' ? tx('fish') : tx('cafe')), hv.clock),
      m.kind === 'fish' ? el('p', { class: 'muted', style: { margin: 0 } }, tx('hostFishHint')) : null,
      el('div', { class: 'mg-host-grid' }, hv.board, side));
    main.replaceChildren(hv.root);
  }
  // Čas / cíl
  if (m.kind === 'cafe' && m.limit === 'money') { hv.clock.textContent = `🏁 ${tx('goal', { n: m.target })}`; delete hv.clock.dataset.ends; }
  else hv.clock.dataset.ends = m.endsAt;
  tickMiniHost();
  drawBoard(m);
  // Nové zprávy se vysunou, starší zůstanou.
  put(hv.feed, ...(m.feed || []).slice(0, 8).map((f) => {
    const k = f.at + f.nick;
    const fresh = !hv.seenFeed.has(k);
    hv.seenFeed.add(k);
    return el('div', { class: `mg-feed-item${fresh ? ' new' : ''}${f.t === 'cond' ? ' cond' : ''}${f.t === 'sab' ? ' sab' : ''}` }, feedText(f));
  }));
  if (m.kind === 'fish') {
    for (const [w, v] of Object.entries(hv.waters)) {
      const st = m.waters?.[w] || {};
      const c = CONDITIONS[st.cond];
      v.scene.dataset.cond = st.cond || '';
      put(v.label, el('b', {}, `${v.x.ico} ${N(v.x.name)}`), el('span', {}, tx('anglers', { n: st.anglers ?? 0 })),
        el('small', {}, c ? `${c.ico} ${N(c.name)}` : `☀️ ${tx('calm')}`));
    }
    const rec = m.record;
    const sp = rec && species(rec.water, rec.id);
    const recKey = rec ? `${rec.nick}${rec.cm}${rec.id}` : '';
    if (recKey !== hv.recKey) {
      hv.recKey = recKey;
      put(hv.record, el('b', {}, tx('record')),
        sp ? el('div', { class: `mg-row${hv.recSeen ? ' mg-newrec' : ''}` }, el('span', { class: 'mg-big-s mg-jump' }, sp.ico), avatarEl(rec.avatar, 32), el('span', {}, `${rec.nick}: ${N(sp.name)}, ${rec.cm} cm`))
          : el('small', { class: 'muted' }, tx('noRecord')));
      hv.recSeen = true;
    }
  }
}

/** Pořadí: řádky se plynule přesunou na nové místo (FLIP), body se změní s krátkým zábleskem. */
function drawBoard(m) {
  const before = new Map([...hv.board.children].map((n) => [n.dataset.id, n.getBoundingClientRect().top]));
  const oldScore = new Map([...hv.board.children].map((n) => [n.dataset.id, n.dataset.score]));
  put(hv.board, ...(m.top || []).map((p, k) =>
    el('div', { class: `mg-board-row${oldScore.has(p.id) && oldScore.get(p.id) !== String(p.score) ? ' up' : ''}`, 'data-id': p.id, 'data-score': p.score },
      el('span', { class: 'mg-rank' }, ['🥇', '🥈', '🥉'][k] || `${k + 1}.`), avatarEl(p.avatar, 36), el('b', {}, p.nick),
      m.kind === 'cafe' && m.limit === 'money' ? el('span', { class: 'mg-progress' }, el('i', { style: { transform: `scaleX(${Math.min(1, p.score / m.target)})` } })) : el('span', { class: 'grow' }),
      el('span', { class: 'mg-score' }, m.kind === 'cafe' ? `${p.score} 🪙` : tx('pts', { n: p.score }).replace('+', '')))));
  if (document.documentElement.classList.contains('reduce-motion')) return;
  for (const n of hv.board.children) {
    const was = before.get(n.dataset.id);
    if (was == null) { n.animate([{ opacity: 0, transform: 'translateX(-20px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'ease-out' }); continue; }
    const dy = was - n.getBoundingClientRect().top;
    if (Math.abs(dy) > 2) n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 550, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

/** Projektor: jen čas, bez překreslení celé obrazovky. */
export function tickMiniHost() {
  const c = hv?.clock;
  if (c?.dataset.ends) {
    const left = Number(c.dataset.ends) - clock.now();
    c.textContent = `⏱ ${fmtClock(left)}`;
    c.classList.toggle('hurry', left < 30000);
  }
}

function feedText(f) {
  if (f.t === 'catch') { const sp = species(f.w, f.id); return `${sp?.ico || '🐟'} ${tx('feedCatch', { nick: f.nick, what: N(sp?.name), cm: f.cm })}`; }
  if (f.t === 'trash') { const it = trashOf(f.id); return `${it?.ico || '🗑️'} ${tx('feedTrash', { nick: f.nick, what: N(it?.name) })}`; }
  if (f.t === 'cond') { const c = CONDITIONS[f.id]; return `${c.ico} ${tx('feedCond', { w: N(WATERS[f.w].name), what: N(c.name) })}`; }
  if (f.t === 'serve') { const m = MENU[f.id]; return `${m.ico} ${tx('served', { nick: f.nick, what: N(m.name), n: f.pts })}`; }
  if (f.t === 'up') { const u = UPGRADES[f.id]; return `${u.ico} ${tx('upFeed', { nick: f.nick, what: N(u.name) })}`; }
  if (f.t === 'sab') { const k = SABOTAGE[f.id]; return `${k.ico} ${tx('sabFeed', { nick: f.nick, target: f.target, what: N(k.name) })}`; }
  if (f.t === 'block') return tx('blockFeed', { nick: f.nick, by: f.by });
  if (f.t === 'win') return tx('win', { nick: f.nick, n: f.pts });
  return '';
}
