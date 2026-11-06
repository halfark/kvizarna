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

  const ey = a.animal === 'zaba' ? 50 : 58;
  const top = a.animal === 'zaba' ? `<circle cx="44" cy="40" r="15" fill="${c}"/><circle cx="76" cy="40" r="15" fill="${c}"/>` : '';
  const pair = (f) => f(44, -1) + f(76, 1);
  // Velké kreslené oči: bílé bělmo, tmavá duhovka posunutá k nosu a dva odlesky.
  const bigEye = (x, side) => `<g${cls('av-blink')}><ellipse cx="${x}" cy="${ey}" rx="10.5" ry="12" fill="#fff"/>`
    + `<ellipse cx="${x - side * 1.5}" cy="${ey + 1.5}" rx="7.5" ry="9" fill="${DARK}"/>`
    + `<circle cx="${x - side * 1.5 + 2.6}" cy="${ey - 2.4}" r="3.2" fill="#fff"/><circle cx="${x - side * 1.5 - 2.4}" cy="${ey + 4.6}" r="1.5" fill="#fff" opacity=".85"/></g>`;
  const happy = (x) => `<path d="M${x - 9} ${ey + 3} Q${x} ${ey - 9} ${x + 9} ${ey + 3}" stroke="${a.animal === 'panda' ? '#fff' : DARK}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
  let eyes = '';
  if (a.eyes === 'normal') eyes = pair(bigEye);
  if (a.eyes === 'stastne') eyes = pair(happy);
  if (a.eyes === 'bryle') eyes = pair((x, side) => `<circle cx="${x}" cy="${ey}" r="13.5" fill="#fff" stroke="${DARK}" stroke-width="3.5"/>`
    + `<circle cx="${x - side * 1.5}" cy="${ey + 1}" r="6.5" fill="${DARK}"/><circle cx="${x - side * 1.5 + 2.2}" cy="${ey - 1.6}" r="2.4" fill="#fff"/>`)
    + `<path d="M57.5 ${ey - 1} Q60 ${ey - 4} 62.5 ${ey - 1}" stroke="${DARK}" stroke-width="3.5" fill="none"/>`;
  if (a.eyes === 'srdicka') eyes = pair((x) => `<path d="M${x} ${ey + 9} L${x - 10.5} ${ey - 1} A5.4 5.4 0 0 1 ${x} ${ey - 6} A5.4 5.4 0 0 1 ${x + 10.5} ${ey - 1}Z" fill="#e5484d"/>`
    + `<circle cx="${x - 5}" cy="${ey - 2.5}" r="2" fill="#fff" opacity=".8"/>`);
  if (a.eyes === 'slunecni') eyes = pair((x) => `<path d="M${x - 13} ${ey - 7} H${x + 13} V${ey} Q${x + 13} ${ey + 9} ${x} ${ey + 9} Q${x - 13} ${ey + 9} ${x - 13} ${ey}Z" fill="${DARK}"/>`
    + `<path d="M${x - 8} ${ey - 3} l6 0" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".6"/>`) + `<path d="M57 ${ey - 5} L63 ${ey - 5}" stroke="${DARK}" stroke-width="3.5"/>`;
  if (a.eyes === 'mrk') eyes = bigEye(44, -1) + happy(76);

  const patch = a.animal === 'panda' ? `<ellipse cx="44" cy="${ey + 1}" rx="14" ry="16" fill="${DARK}" transform="rotate(-20 44 ${ey})"/><ellipse cx="76" cy="${ey + 1}" rx="14" ry="16" fill="${DARK}" transform="rotate(20 76 ${ey})"/>` : '';
  // Úsměv: otevřená pusa s jazýčkem (u lišky a žáby širší, u sovy pod zobáčkem).
  const smile = (cx, cy, w, h) => `<path d="M${cx - w} ${cy} Q${cx} ${cy + h * 2} ${cx + w} ${cy} Q${cx} ${cy + h * 0.45} ${cx - w} ${cy}Z" fill="${DARK}"/>`
    + `<path d="M${cx - w * 0.5} ${cy + h * 0.8} Q${cx} ${cy + h * 1.65} ${cx + w * 0.5} ${cy + h * 0.8} Q${cx} ${cy + h * 0.55} ${cx - w * 0.5} ${cy + h * 0.8}Z" fill="#ff7a93"/>`;
  const nose = (cy) => `<path d="M54.5 ${cy - 2.5} Q60 ${cy - 5} 65.5 ${cy - 2.5} Q65 ${cy + 2.5} 60 ${cy + 4} Q55 ${cy + 2.5} 54.5 ${cy - 2.5}Z" fill="${DARK}"/><ellipse cx="58" cy="${cy - 2}" rx="2" ry="1.1" fill="#fff" opacity=".6"/>`;
  const muzzle = a.animal === 'sova' ? `<path d="M55 72 Q60 70 65 72 L60 81Z" fill="#f5a623"/>${smile(60, 84, 7, 4)}`
    : a.animal === 'liska' ? `<path d="M34 70 Q60 102 86 70 Q60 84 34 70Z" fill="#fff"/>${nose(76)}${smile(60, 82, 8, 4.5)}`
      : a.animal === 'zaba' ? smile(60, 74, 17, 7)
        : `<ellipse cx="60" cy="80" rx="15" ry="11" fill="#fff" opacity=".85"/>${nose(75)}${smile(60, 81, 8.5, 4.5)}`;
  const cheeks = '<ellipse cx="30" cy="74" rx="7.5" ry="4.5" fill="#ff6b8b" opacity=".45"/><ellipse cx="90" cy="74" rx="7.5" ry="4.5" fill="#ff6b8b" opacity=".45"/>';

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
