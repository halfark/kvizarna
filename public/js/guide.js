// Průvodce pro učitele: krátká obrázková prohlídka – jak vytvořit kvíz, typy otázek, média, spuštění a zařízení.
// Nabídne se sám při prvním přihlášení učitele; kdykoli jde znovu otevřít tlačítkem „❓ Průvodce“.
import { el, TYPE_INFO } from './common.js';

const SHAPE_COLORS = ['#e8505b', '#2f7fe0', '#e8a400', '#22a06b'];

/** Malé náhledy jednotlivých typů otázek (čisté HTML/CSS, žádné obrázky). */
const MOCK = {
  choice: () => el('div', { class: 'gm-grid2' }, SHAPE_COLORS.map((c, i) => el('span', { class: 'gm-tile gm-shape', style: `background:${c}` }, ['●', '▲', '■', '◆'][i]))),
  truefalse: () => el('div', { class: 'gm-grid2' }, el('span', { class: 'gm-tile', style: 'background:#22a06b' }, 'Pravda'), el('span', { class: 'gm-tile', style: 'background:#e8505b' }, 'Nepravda')),
  order: () => el('div', { class: 'gm-stack' }, ['1', '2', '3'].map((n, i) => el('span', { class: 'gm-bar', style: `width:${92 - i * 12}%` }, el('b', {}, n), ' ⋮⋮'))),
  match: () => el('div', { class: 'gm-match' }, el('div', {}, el('span', {}, '🐶'), el('span', {}, '🐱')), el('i', {}, '⟷'), el('div', {}, el('span', {}, 'cat'), el('span', {}, 'dog'))),
  pin: () => el('div', { class: 'gm-pic' }, el('span', { class: 'gm-pin' }, '📍')),
  reveal: () => el('div', { class: 'gm-reveal' }, Array.from({ length: 12 }, (_, i) => el('span', { class: [0, 3, 5, 6, 9, 11].includes(i) ? 'open' : '' }))),
  text: () => el('div', { class: 'gm-input' }, 'snowman', el('i', { class: 'gm-caret' })),
  poll: () => el('div', { class: 'gm-stack' }, [80, 45, 25].map((w, i) => el('span', { class: 'gm-poll', style: `width:${w}%;background:${SHAPE_COLORS[i + 1]}` }))),
  wordcloud: () => el('div', { class: 'gm-cloud' }, el('b', { style: 'font-size:1.5em;color:#5b3df5' }, 'Vánoce'), ' ', el('span', { style: 'color:#e8505b' }, 'sníh'), ' ', el('span', { style: 'font-size:1.15em;color:#22a06b' }, 'dárky'), ' ', el('span', { style: 'color:#e8a400' }, 'cukroví')),
  open: () => el('div', { class: 'gm-notes' }, el('span', { style: 'background:#fff3a8' }, 'Můj nápad… 👍3'), el('span', { style: 'background:#c9f2df' }, 'Já bych… 👍1')),
  number: () => el('div', { class: 'gm-input' }, '12,5 cm', el('i', { class: 'gm-caret' })),
  expr: () => el('div', { class: 'gm-input', style: 'font-family:Georgia,serif' }, el('i', {}, '2(x+3)'), ' = 2', el('i', {}, 'x'), '+6'),
  numline: () => el('div', { class: 'gm-line' }, el('span', {}), el('b', {}, '▼')),
  fraction: () => el('div', { class: 'gm-pie' }),
  angle: () => el('div', { class: 'gm-angle' }, el('span', {}), el('span', {})),
  grid: () => el('div', { class: 'gm-gridq' }, el('span', {})),
  cloze: () => el('div', { class: 'gm-input', style: 'font-size:.95em' }, 'ps', el('b', { style: 'color:#5b3df5;border-bottom:2px solid' }, ' i/y '), ' štěkali'),
  sort: () => el('div', { class: 'gm-grid2' }, el('span', { class: 'gm-tile', style: 'background:#4263eb' }, '🐶 🐱'), el('span', { class: 'gm-tile', style: 'background:#e8590c' }, '🐦 🦉')),
  label: () => el('div', { class: 'gm-pic' }, el('span', { class: 'gm-pin' }, '①'), ' ', el('span', { class: 'gm-pin' }, '②')),
  scale: () => el('div', { style: 'font-size:1.6em;color:#fcc419;text-align:center' }, '★★★★☆'),
  draw: () => el('div', { style: 'font-size:2.4em;text-align:center' }, '🎨✏️'),
  slide: () => el('div', { class: 'gm-slide' }, el('b', {}, 'Nadpis'), el('span', {}), el('span', { style: 'width:70%' }), el('i', {}, '🖼️')),
};

const card = (ico, title, text, extra) => el('div', { class: 'g-card' }, el('div', { class: 'g-ico' }, ico), el('b', {}, title), el('small', {}, text), extra);
const typeCard = (t) => el('div', { class: 'g-type' }, el('div', { class: 'g-mock' }, MOCK[t]()), el('b', {}, `${TYPE_INFO[t].ico} ${TYPE_INFO[t].label}`), el('small', {}, TYPE_INFO[t].desc));

const STEPS = [
  {
    title: '👋 Vítejte v Kvízech!',
    lead: 'Za minutu vám ukážeme, co všechno tu vytvoříte a jak to spustíte se třídou.',
    body: () => el('div', {},
      el('div', { class: 'g-cards g-3' },
        card('🏆', 'Kvíz', 'Soutěž s body, časomírou a stupni vítězů.'),
        card('📽️', 'Prezentace', 'Výklad se snímky a otázkami, žáci se ptají z mobilního zařízení.'),
        card('🎮', 'Procvičovací hry', 'Koulovaná ❄️, rybaření 🎣 a kavárna ☕ – za správné odpovědi žáci postupují ve hře.')),
      el('div', { class: 'g-welcome' }, el('img', { src: '/img/logo-skoly.jpg', alt: '' }),
        el('p', {}, 'Průvodce zabere asi minutu. Kdykoli ho znovu otevřete tlačítkem ', el('b', {}, '❓ Průvodce'), ' vpravo nahoře.'))),
  },
  {
    title: '＋ Jak vytvořit kvíz',
    lead: 'Vše najdete pod tlačítkem „＋ Vytvořit kvíz“ vpravo nahoře.',
    body: () => el('div', {},
      el('div', { class: 'g-cards g-4' },
        card('📝', 'Prázdný kvíz', 'Otázky napíšete sami v editoru.'),
        card('✨', 'S pomocí AI', 'Zadáte téma a ročník, AI navrhne otázky.'),
        card('📊', 'Z PowerPointu', 'Nahrajete prezentaci nebo PDF a mezi snímky vložíte otázky.'),
        card('⬆️', 'Import', 'Kvíz uložený jako soubor – záloha nebo od kolegy.')),
      el('p', { class: 'g-tip' }, '💡 V záložce ', el('b', {}, 'Sdílené ve škole'), ' najdete kvízy kolegů – jedním kliknutím si je zkopírujete a upravíte.')),
  },
  {
    title: '🎯 Otázky za body',
    lead: 'Sedm typů otázek, ve kterých žáci soutěží o body. Rychlejší správná odpověď = víc bodů.',
    body: () => el('div', { class: 'g-types' }, ['choice', 'truefalse', 'order', 'match', 'pin', 'reveal', 'text'].map(typeCard)),
  },
  {
    title: '💬 Aktivity bez bodů',
    lead: 'Pro zjištění názoru třídy, brainstorming nebo výklad.',
    body: () => el('div', { class: 'g-types' }, ['poll', 'wordcloud', 'open', 'slide'].map(typeCard)),
  },
  {
    title: '🧮 Matematika a geometrie',
    lead: 'Otázky za body, které ve výsledcích ukážou, jak třída počítala: odpovědi na ose, úhly všech žáků, nejčastější výsledky.',
    body: () => el('div', { class: 'g-types' }, ['number', 'expr', 'numline', 'fraction', 'angle', 'grid'].map(typeCard)),
  },
  {
    title: '✍️ Doplňování, třídění, popisky, škála a kreslení',
    lead: 'Doplňování do textu (i na i/y), třídění do skupin a popisky na obrázek jsou za body. Škála a kreslení jsou bez bodů – na hodnocení, názor a nápady.',
    body: () => el('div', { class: 'g-types' }, ['cloze', 'sort', 'label', 'scale', 'draw'].map(typeCard)),
  },
  {
    title: '🖼️ Obrázky, GIFy a videa',
    lead: 'Ke každé otázce můžete přidat obrázek nebo video – žáci je uvidí na projektoru i na svém mobilním zařízení.',
    body: () => el('div', { class: 'g-cards g-4' },
      card('🔎', 'Fotobanka', 'Hledání v Wikimedia Commons přímo v editoru, autor se doplní sám.'),
      card('🎞️', 'GIFy', 'Animované obrázky – stačí přepnout hledání na GIF.'),
      card('▶️', 'YouTube a video', 'Vložíte odkaz, video začne tam, kde chcete.'),
      card('🎧', 'Poslechová hádanka', 'Video skryjete a hraje jen zvuk – obraz se ukáže s výsledkem.')),
  },
  {
    title: '▶ Spuštění se třídou',
    lead: 'U kvízu klikněte na „▶ Spustit“, vyberte režim a nastavení. Na projektoru se objeví PIN a QR kód.',
    body: () => el('div', { class: 'g-flow' },
      el('div', { class: 'g-step' }, el('span', {}, '1'), el('b', {}, 'Spustíte'), el('small', {}, 'Na projektoru nebo interaktivní tabuli.')),
      el('i', {}, '➜'),
      el('div', { class: 'g-step' }, el('span', {}, '2'), el('b', {}, 'Žáci se připojí'), el('small', {}, 'Naskenují QR kód nebo zadají PIN.')),
      el('i', {}, '➜'),
      el('div', { class: 'g-step' }, el('span', {}, '3'), el('b', {}, 'Hrajete'), el('small', {}, 'Otázky posouváte vy, výsledky vidíte hned.')),
      el('i', {}, '➜'),
      el('div', { class: 'g-step' }, el('span', {}, '4'), el('b', {}, 'Výsledky'), el('small', {}, 'Stupně vítězů, úspěšnost třídy, chyby k procvičení.'))),
    tip: () => el('p', { class: 'g-tip' }, '💡 Během hry můžete vypnout časovač, ukončit odpovídání tlačítkem nebo si zobrazit své poznámky k otázce (klávesa N). Výsledky najdete později v záložce ', el('b', {}, 'Výsledky her'), '.'),
  },
  {
    title: '💻 Kde to funguje',
    lead: 'Kvízy i procvičovací hry běží v prohlížeči – nic se neinstaluje.',
    body: () => el('div', {},
      el('div', { class: 'g-cards g-4' },
        card('🖥️', 'Školní PC', 'Na ploše najdete ikonku Kvízů – jedním kliknutím jste tu.'),
        card('📱', 'Školní tablety', 'Žáci hrají kvízy i koulovanou na tabletech.'),
        card('📽️', 'Projektor a tabule', 'Učitelská obrazovka se zvětší na celou plochu (klávesa F).'),
        card('🤳', 'Mobilní zařízení žáků', 'Stačí prohlížeč – připojí se přes QR kód.')),
      el('p', { class: 'g-tip' }, '💡 Žáci přihlášení školním účtem mají v ', el('b', {}, '„Můj pokrok“'), ' své výsledky a chyby, které si můžou znovu procvičit.')),
  },
];

/** Otevře průvodce. onCreate = „Vytvořit první kvíz“ na konci; onClose se zavolá vždy při zavření. */
export function openGuide({ onCreate, onClose } = {}) {
  let i = 0;
  const dots = el('div', { class: 'g-dots' });
  const main = el('div', { class: 'g-main' });
  const back = el('button', { class: 'btn ghost', type: 'button', onclick: () => go(i - 1) }, '← Zpět');
  const next = el('button', { class: 'btn', type: 'button', onclick: () => (i < STEPS.length - 1 ? go(i + 1) : finish()) });
  const skip = el('button', { class: 'btn ghost small g-skip', type: 'button', onclick: () => dlg.close() }, 'Přeskočit průvodce ✕');
  const dlg = el('dialog', { class: 'guide-dlg', 'aria-label': 'Průvodce pro učitele' }, skip, main, el('div', { class: 'g-foot' }, back, dots, next));
  function go(n) {
    i = Math.max(0, Math.min(STEPS.length - 1, n));
    const s = STEPS[i];
    main.replaceChildren(el('div', { class: 'g-anim' }, el('h2', {}, s.title), el('p', { class: 'g-lead' }, s.lead), s.body(), s.tip?.()));
    dots.replaceChildren(...STEPS.map((_, k) => el('button', { type: 'button', class: k === i ? 'on' : '', 'aria-label': `Krok ${k + 1}`, onclick: () => go(k) })));
    back.style.visibility = i ? 'visible' : 'hidden';
    next.textContent = i === 0 ? 'Ukázat průvodce →' : i < STEPS.length - 1 ? 'Další →' : '＋ Vytvořit první kvíz';
    skip.textContent = i === 0 ? 'Teď ne' : 'Přeskočit průvodce ✕';
  }
  function finish() { dlg.close(); onCreate?.(); }
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' && i < STEPS.length - 1) go(i + 1);
    if (e.key === 'ArrowLeft') go(i - 1);
  });
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  document.body.append(dlg);
  go(0);
  dlg.showModal();
  next.focus();
}
