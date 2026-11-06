// Avatary zvířátek ve stylu plastických hraček. Kreslí se jako SVG (žádné obrázky ke stažení),
// animace (pohupování, mrkání, uši) je v CSS – viz .av-anim v app.css.

export const ANIMALS = {
  kocka: { cs: 'Kočka', en: 'Cat' }, pes: { cs: 'Pes', en: 'Dog' }, liska: { cs: 'Liška', en: 'Fox' },
  medved: { cs: 'Medvěd', en: 'Bear' }, panda: { cs: 'Panda', en: 'Panda' }, zaba: { cs: 'Žába', en: 'Frog' },
  sova: { cs: 'Sova', en: 'Owl' }, kralik: { cs: 'Králík', en: 'Rabbit' },
};
export const COLORS = [['#ff8a3d', '#c95f17'], ['#7cc6fe', '#3b8fd0'], ['#f7d24a', '#c99c12'], ['#8fd16a', '#4e9a2c'],
  ['#f48fb1', '#c2577c'], ['#b9a3ff', '#7c62d6'], ['#d9d9d9', '#9c9c9c'], ['#8d6e63', '#5d4037']];
export const EYES = {
  normal: { cs: 'Normální', en: 'Normal' }, stastne: { cs: 'Šťastné', en: 'Happy' },
  bryle: { cs: 'Brýle', en: 'Glasses' }, mrk: { cs: 'Mrkající', en: 'Wink' },
  srdicka: { cs: 'Zamilované', en: 'Hearts' }, slunecni: { cs: 'Sluneční brýle', en: 'Sunglasses' },
};
export const ACCS = {
  nic: { cs: 'Nic', en: 'None' }, cepice: { cs: 'Kšiltovka', en: 'Cap' }, koruna: { cs: 'Korunka', en: 'Crown' },
  masle: { cs: 'Mašle', en: 'Bow' }, sluchatka: { cs: 'Sluchátka', en: 'Headphones' }, klobouk: { cs: 'Klobouk', en: 'Wizard hat' },
  kulich: { cs: 'Kulich', en: 'Bobble hat' }, parohy: { cs: 'Parohy', en: 'Antlers' }, kvetina: { cs: 'Kytička', en: 'Flower' },
  pirat: { cs: 'Pirátský šátek', en: 'Pirate bandana' }, svatozar: { cs: 'Svatozář', en: 'Halo' },
};
export const NECKS = {
  nic: { cs: 'Nic', en: 'None' }, sala: { cs: 'Šála', en: 'Scarf' }, motylek: { cs: 'Motýlek', en: 'Bow tie' },
  medaile: { cs: 'Medaile', en: 'Medal' }, kravata: { cs: 'Kravata', en: 'Tie' },
};

const pick = (obj) => { const k = Object.keys(obj); return k[Math.floor(Math.random() * k.length)]; };
export const randomAvatar = () => ({ animal: pick(ANIMALS), color: Math.floor(Math.random() * COLORS.length), eyes: pick(EYES), acc: pick(ACCS),
  neck: Math.random() < 0.5 ? 'nic' : pick(NECKS) });

/** Neznámé hodnoty nahradí výchozími – avatar se dá vždy vykreslit. */
export function normalizeAvatar(a) {
  a = a || {};
  return {
    animal: ANIMALS[a.animal] ? a.animal : 'liska',
    color: Number.isInteger(a.color) && a.color >= 0 && a.color < COLORS.length ? a.color : 0,
    eyes: EYES[a.eyes] ? a.eyes : 'normal',
    acc: ACCS[a.acc] ? a.acc : 'nic',
    neck: NECKS[a.neck] ? a.neck : 'nic',
  };
}

const DARK = '#2b2233';

/** SVG avatara jako text. anim = pohupování a mrkání (třídy z app.css). */
export function avatarSvg(av, { anim = false, delay = 0 } = {}) {
  const a = normalizeAvatar(av);
  const [c, d] = a.animal === 'panda' ? ['#f5f5f5', '#bdbdbd'] : COLORS[a.color];
  const cls = (n) => (anim ? ` class="${n}"` : '');
  const ear = (p) => `<g${cls('av-ear')}>${p}</g>`;
  let ears = '';
  if (a.animal === 'kocka') ears = ear(`<path d="M30 42 L36 14 L52 34Z" fill="${d}"/>`) + `<path d="M90 42 L84 14 L68 34Z" fill="${d}"/>`;
  if (a.animal === 'liska') ears = ear(`<path d="M28 44 L32 10 L54 32Z" fill="${d}"/><path d="M34 36 L35 20 L46 32Z" fill="${DARK}" opacity=".35"/>`) + `<path d="M92 44 L88 10 L66 32Z" fill="${d}"/>`;
  if (a.animal === 'medved') ears = `<circle cx="34" cy="30" r="12" fill="${d}"/><circle cx="86" cy="30" r="12" fill="${d}"/>`;
  if (a.animal === 'panda') ears = `<circle cx="34" cy="30" r="12" fill="${DARK}"/><circle cx="86" cy="30" r="12" fill="${DARK}"/>`;
  if (a.animal === 'pes') ears = ear(`<ellipse cx="28" cy="56" rx="10" ry="22" fill="${d}" transform="rotate(18 28 56)"/>`) + `<ellipse cx="92" cy="56" rx="10" ry="22" fill="${d}" transform="rotate(-18 92 56)"/>`;
  if (a.animal === 'kralik') ears = ear(`<ellipse cx="46" cy="18" rx="8" ry="22" fill="${d}"/><ellipse cx="46" cy="20" rx="4" ry="15" fill="#f8bbd0"/>`) + `<ellipse cx="74" cy="18" rx="8" ry="22" fill="${d}"/><ellipse cx="74" cy="20" rx="4" ry="15" fill="#f8bbd0"/>`;
  if (a.animal === 'sova') ears = `<path d="M32 38 L30 18 L48 32Z" fill="${d}"/><path d="M88 38 L90 18 L72 32Z" fill="${d}"/>`;

  const ey = a.animal === 'zaba' ? 54 : 62;
  const top = a.animal === 'zaba' ? `<circle cx="44" cy="40" r="13" fill="${c}"/><circle cx="76" cy="40" r="13" fill="${c}"/>` : '';
  const pair = (f) => f(46) + f(74);
  let eyes = '';
  if (a.eyes === 'normal') eyes = pair((x) => `<g${cls('av-blink')}><ellipse cx="${x}" cy="${ey}" rx="6" ry="7" fill="${DARK}"/><circle cx="${x + 2}" cy="${ey - 2}" r="2" fill="#fff"/></g>`);
  if (a.eyes === 'stastne') eyes = pair((x) => `<path d="M${x - 6} ${ey + 2} Q${x} ${ey - 7} ${x + 6} ${ey + 2}" stroke="${DARK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`);
  if (a.eyes === 'bryle') eyes = pair((x) => `<circle cx="${x}" cy="${ey}" r="10" fill="#fff" stroke="${DARK}" stroke-width="3"/><circle cx="${x}" cy="${ey}" r="4" fill="${DARK}"/>`) + `<path d="M56 ${ey} L64 ${ey}" stroke="${DARK}" stroke-width="3"/>`;
  if (a.eyes === 'srdicka') eyes = pair((x) => `<path d="M${x} ${ey + 6} L${x - 7} ${ey - 1} A3.6 3.6 0 0 1 ${x} ${ey - 4} A3.6 3.6 0 0 1 ${x + 7} ${ey - 1}Z" fill="#e5484d"/>`);
  if (a.eyes === 'slunecni') eyes = pair((x) => `<rect x="${x - 10}" y="${ey - 6}" width="20" height="12" rx="5" fill="${DARK}"/><path d="M${x - 6} ${ey - 3} l5 0" stroke="#fff" stroke-width="2" opacity=".6"/>`) + `<path d="M56 ${ey - 2} L64 ${ey - 2}" stroke="${DARK}" stroke-width="3"/>`;
  if (a.eyes === 'mrk') eyes = `<g${cls('av-blink')}><ellipse cx="46" cy="${ey}" rx="6" ry="7" fill="${DARK}"/></g><path d="M68 ${ey} L80 ${ey}" stroke="${DARK}" stroke-width="3.5" stroke-linecap="round"/>`;

  const patch = a.animal === 'panda' ? `<ellipse cx="46" cy="${ey}" rx="11" ry="13" fill="${DARK}" transform="rotate(-20 46 ${ey})"/><ellipse cx="74" cy="${ey}" rx="11" ry="13" fill="${DARK}" transform="rotate(20 74 ${ey})"/>` : '';
  const muzzle = a.animal === 'sova' ? '<path d="M56 72 L64 72 L60 82Z" fill="#f5a623"/>'
    : a.animal === 'liska' ? `<path d="M36 70 Q60 100 84 70 Q60 84 36 70Z" fill="#fff"/><circle cx="60" cy="76" r="4" fill="${DARK}"/>`
      : a.animal === 'zaba' ? `<path d="M44 78 Q60 90 76 78" stroke="${DARK}" stroke-width="3" fill="none" stroke-linecap="round"/>`
        : `<ellipse cx="60" cy="78" rx="12" ry="9" fill="#fff" opacity=".85"/><ellipse cx="60" cy="74" rx="4.5" ry="3.5" fill="${DARK}"/><path d="M60 78 Q56 84 52 82 M60 78 Q64 84 68 82" stroke="${DARK}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  const cheeks = '<ellipse cx="34" cy="76" rx="6" ry="4" fill="#ff6b8b" opacity=".45"/><ellipse cx="86" cy="76" rx="6" ry="4" fill="#ff6b8b" opacity=".45"/>';

  let acc = '';
  if (a.acc === 'cepice') acc = '<path d="M30 40 Q60 6 90 40Z" fill="#e5484d"/><path d="M84 38 Q104 36 108 44 L86 44Z" fill="#b8282c"/><circle cx="60" cy="18" r="4" fill="#fff"/>';
  if (a.acc === 'koruna') acc = '<path d="M40 30 L44 12 L52 24 L60 8 L68 24 L76 12 L80 30Z" fill="#ffd34d" stroke="#c99c12" stroke-width="2"/><circle cx="60" cy="20" r="3" fill="#e5484d"/>';
  if (a.acc === 'masle') acc = '<path d="M78 30 L96 20 L96 40Z" fill="#e5484d"/><path d="M78 30 L64 18 L64 40Z" fill="#e5484d"/><circle cx="78" cy="30" r="5" fill="#b8282c"/>';
  if (a.acc === 'sluchatka') acc = `<path d="M22 62 Q22 14 60 14 Q98 14 98 62" stroke="${DARK}" stroke-width="6" fill="none"/><rect x="14" y="54" width="14" height="22" rx="6" fill="#5b3df5"/><rect x="92" y="54" width="14" height="22" rx="6" fill="#5b3df5"/>`;
  if (a.acc === 'kulich') acc = '<path d="M28 42 Q60 0 92 42Z" fill="#1971c2"/><rect x="26" y="36" width="68" height="10" rx="5" fill="#fff"/><path d="M40 30 L80 30 M36 22 L84 22" stroke="#fff" stroke-width="3" opacity=".7"/><circle cx="60" cy="10" r="8" fill="#fff"/>';
  if (a.acc === 'parohy') acc = '<path d="M40 30 Q30 14 34 2 M36 16 Q26 14 22 6 M35 9 Q42 6 44 0" stroke="#8d6e63" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M80 30 Q90 14 86 2 M84 16 Q94 14 98 6 M85 9 Q78 6 76 0" stroke="#8d6e63" stroke-width="5" fill="none" stroke-linecap="round"/>';
  if (a.acc === 'kvetina') acc = '<g transform="translate(84 30)"><circle cx="0" cy="-8" r="6" fill="#ff8fab"/><circle cx="8" cy="0" r="6" fill="#ff8fab"/><circle cx="0" cy="8" r="6" fill="#ff8fab"/><circle cx="-8" cy="0" r="6" fill="#ff8fab"/><circle r="5" fill="#ffd34d"/></g>';
  if (a.acc === 'pirat') acc = '<path d="M24 46 Q60 4 96 46 Q60 34 24 46Z" fill="#e5484d"/><circle cx="44" cy="30" r="3" fill="#fff"/><circle cx="62" cy="24" r="3" fill="#fff"/><circle cx="78" cy="32" r="3" fill="#fff"/><path d="M94 44 L106 54 L100 40Z" fill="#b8282c"/>';
  if (a.acc === 'svatozar') acc = '<ellipse cx="60" cy="10" rx="26" ry="7" fill="none" stroke="#ffd34d" stroke-width="5"/>';
  if (a.acc === 'klobouk') acc = '<ellipse cx="60" cy="34" rx="40" ry="8" fill="#3c2a8f"/><path d="M40 34 Q50 -6 74 2 Q66 12 80 34Z" fill="#5b3df5"/><path d="M58 20 l3 -6 l3 6 l-6 -4 h7z" fill="#ffd34d"/>';

  let neck = '';
  if (a.neck === 'sala') neck = '<path d="M30 96 Q60 112 90 96 L90 104 Q60 120 30 104Z" fill="#e5484d"/><path d="M74 102 L80 118 L70 118 L66 104Z" fill="#b8282c"/><path d="M40 101 L44 107 M52 104 L55 110 M64 104 L66 110" stroke="#fff" stroke-width="2.5" opacity=".7"/>';
  if (a.neck === 'motylek') neck = '<path d="M60 102 L44 94 L44 110Z M60 102 L76 94 L76 110Z" fill="#5b3df5"/><circle cx="60" cy="102" r="4" fill="#3c2a8f"/>';
  if (a.neck === 'medaile') neck = '<path d="M46 92 L60 108 L74 92" stroke="#1971c2" stroke-width="4" fill="none"/><circle cx="60" cy="110" r="7" fill="#ffd34d" stroke="#c99c12" stroke-width="2"/>';
  if (a.neck === 'kravata') neck = '<path d="M56 98 L64 98 L62 104 L67 118 L60 122 L53 118 L58 104Z" fill="#1971c2"/>';

  const bob = anim ? ` class="av-bob" style="animation-delay:${delay}s"` : '';
  return `<svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true" focusable="false"><ellipse cx="60" cy="112" rx="34" ry="6" fill="#000" opacity=".2"/><g${bob}>${ears}${top}<ellipse cx="62" cy="68" rx="40" ry="38" fill="${d}"/><ellipse cx="60" cy="64" rx="40" ry="38" fill="${c}"/><ellipse cx="44" cy="44" rx="14" ry="8" fill="#fff" opacity=".35" transform="rotate(-25 44 44)"/>${patch}${cheeks}${eyes}${muzzle}${neck}${acc}</g></svg>`;
}

/** DOM prvek s avatarem dané velikosti. */
export function avatarEl(av, size = 48, opts = {}) {
  const d = document.createElement('span');
  d.className = 'avatar';
  d.style.width = d.style.height = typeof size === 'number' ? `${size}px` : size;
  d.innerHTML = avatarSvg(av, opts);
  return d;
}
