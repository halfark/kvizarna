// Arény Berounské koulované – zasněžené náměstí, les, rybník, školní dvůr… i náhodně vygenerované.
// Sdílí je server (kolize, zásahy) i prohlížeč (3D scéna, pohyb bez čekání na server), proto tu není nic, co závisí na DOM.

export const ARENA = { w: 64, d: 40 }; // x ∈ ⟨-32, 32⟩, z ∈ ⟨-20, 20⟩
export const PLAYER_R = 0.42;           // poloměr postavičky pro pohyb (malá – snadno proklouzne mezi překážkami)
export const HIT_R = 0.62;              // zásahová zóna je větší než postavička, aby se dalo trefit i na telefonu
export const PLAYER_H = 1.7;            // výška zásahové zóny
export const SPEED = 7;                 // m/s
export const GRAVITY = 14;
export const BALL_SPEED = 21;
export const BALL_R = 0.22;
export const MAX_HP = 3;
export const MAX_AMMO = 12;
export const AMMO_PER_ANSWER = 3;
export const FREEZE_MS = 4000;
export const SPAWN_SHIELD_MS = 2000;
// Taktika a bonusy
export const DASH_MS = 280;            // úhyb: krátký rychlý skok
export const DASH_SPEED = 3.4;         // násobek rychlosti při úhybu
export const DASH_COOLDOWN = 3500;
export const SLOW_MS = 3000;           // ledová koule zpomalí zasaženého
export const SLOW_FACTOR = 0.5;
export const FAR_DIST = 14;            // zásah z dálky (m) = bod navíc
export const STREAK_POWER = 3;         // tolik správných odpovědí v řadě = speciální koule
export const BIG_HIT_EXTRA = 0.45;     // velká koule má větší zásahovou plochu
/** Speciální koule: velká (2 zásahy), trojitý hod, ledová (zpomalí). */
export const POWERS = { big: '💣', triple: '🔱', ice: '🧊' };

/** Základny týmů podle počtu týmů – tam se hráči objevují a po zmrznutí rozmrazí. */
export const BASES = {
  2: [[-28, 0], [28, 0]],
  3: [[-28, -13], [28, -13], [0, 17]],
  4: [[-28, -15], [28, -15], [-28, 15], [28, 15]],
};
const ALL_BASES = Object.values(BASES).flat();
export const BASE_CLEAR = 5.5; // kolem každé základny (pro 2, 3 i 4 týmy) je vždy volno

/*
 * Arény. Kvádry { x, z, w (šířka v ose x), d (hloubka v ose z), h (výška), kind }, válce [x, z, poloměr, druh],
 * zamrzlé rybníky bez kolize (ponds) a okolí (town = domy a kostel, forest = les). Arény nemusí být souměrné –
 * z každé základny se ale dá dojít ke všem ostatním (hlídá test i generátor náhodných arén).
 */
const wall = (x, z, w, d) => ({ x, z, w, d, h: 1.3, kind: 'wall' });
const tree = (x, z) => [x, z, 0.8, 'tree'];

export const MAPS = {
  namesti: {
    id: 'namesti', label: 'Zasněžené náměstí', surround: 'town', paths: true, ponds: [],
    boxes: [
      { x: 0, z: 0, w: 5, d: 5, h: 1.1, kind: 'fountain' },
      // Sněhové hradby před základnami
      wall(-22, -5.5, 1.2, 6), wall(-22, 6, 1.2, 5), wall(22, 5.5, 1.2, 6), wall(22, -6, 1.2, 5),
      // Hradby uprostřed náměstí
      wall(-10, -11, 6, 1.2), wall(10, 11, 6, 1.2), wall(-11, 12, 5, 1.2), wall(11, -12, 5, 1.2),
      // Dřevěné sáňky a bedny se dřevem
      { x: -14, z: 2, w: 1.4, d: 3, h: 1, kind: 'crate' }, { x: 14, z: -2, w: 1.4, d: 3, h: 1, kind: 'crate' },
    ],
    rounds: [
      tree(-16, -17), tree(16, 17), tree(-3, -16), tree(7, 16), tree(-19, 16), tree(19, -16), tree(-22, -19), tree(22, 19),
      [-6, 5.5, 0.7, 'snowman'], [6, -5.5, 0.7, 'snowman'],
    ],
  },
  les: {
    id: 'les', label: 'Lesní mýtina', surround: 'forest', paths: false,
    ponds: [{ x: 12, z: 2, rx: 4.2, rz: 2.8 }],
    boxes: [
      { x: -13, z: -1, w: 4, d: 0.9, h: 0.8, kind: 'log' }, { x: 9, z: -9, w: 0.9, d: 4.5, h: 0.8, kind: 'log' },
      { x: -6, z: -11, w: 5, d: 0.9, h: 0.8, kind: 'log' }, { x: 19, z: 12, w: 4, d: 0.9, h: 0.8, kind: 'log' },
      wall(-1, 8, 5, 1.2),
    ],
    rounds: [
      tree(-20, -8), tree(-17, 5), tree(-12, -16), tree(-9, 9), tree(-6, -3), tree(-6, 12), tree(2, -9), tree(5, 4),
      tree(8, -17), tree(9, 12), tree(13, -4), tree(18, 7), tree(19, -9), tree(21, 1), tree(-20, 17), tree(-15, 12),
      tree(1, -19), tree(14, 17), tree(-21, -19), tree(21, -19),
      [-1, 1.5, 1, 'rock'], [15, 14, 0.9, 'rock'], [-23, -5, 0.9, 'rock'], [6, -14, 1.1, 'rock'], [-10, 3, 0.7, 'bush'], [17, -15, 1, 'bush'],
    ],
  },
  rybnik: {
    id: 'rybnik', label: 'Zamrzlý rybník', surround: 'forest', paths: false,
    ponds: [{ x: -5, z: -2, rx: 9, rz: 6 }, { x: 15, z: 13, rx: 3.5, rz: 2.2 }],
    boxes: [
      wall(16, 7, 7, 1.2), wall(-18, -11, 1.2, 6), wall(6, -15, 5, 1.2), wall(-17, 10, 5, 1.2),
      { x: -8, z: 11, w: 3, d: 0.8, h: 0.9, kind: 'bench' }, { x: 20, z: -3, w: 1.6, d: 2.6, h: 1, kind: 'crate' },
    ],
    rounds: [
      [12, -6, 2, 'igloo'], [-15, 2, 1.1, 'rock'], [-2, -10, 1, 'rock'], [5, 6.5, 0.9, 'rock'], [-12, -7, 0.8, 'rock'],
      [20, -10, 0.7, 'snowman'], [-21, 3, 0.7, 'snowman'], [7, 1, 0.7, 'snowman'],
      tree(24, -6), tree(-10, 15), tree(8, 14), tree(18, -18), tree(-6, -17), tree(-21, -18), tree(6, 11),
      [-25, 8, 1, 'bush'], [3, -13, 0.9, 'bush'],
    ],
  },
  dvur: {
    id: 'dvur', label: 'Školní dvůr', surround: 'town', paths: false, ponds: [{ x: -16, z: -3, rx: 2.8, rz: 2 }],
    boxes: [
      { x: -10, z: -1, w: 1, d: 3.5, h: 0.9, kind: 'bench' }, { x: 0, z: -14, w: 4, d: 0.9, h: 0.9, kind: 'bench' },
      { x: 17, z: 6, w: 3.5, d: 0.9, h: 0.9, kind: 'bench' },
      { x: -17, z: -10, w: 2, d: 2, h: 1.2, kind: 'crate' }, { x: 12, z: 13, w: 2.5, d: 1.6, h: 1, kind: 'crate' },
      wall(-4, 9, 7, 1.2), wall(20, -4, 1.2, 6), wall(-20, 9, 1.2, 4), wall(9, -9, 5, 1.2),
    ],
    rounds: [
      [6, 3, 2.2, 'igloo'], [-5, -6, 0.7, 'snowman'], [-2.5, -8.5, 0.7, 'snowman'], [-13, 10, 0.7, 'snowman'], [15, -13, 0.7, 'snowman'],
      tree(-21, -18), tree(10, -18), tree(-17, 17), tree(24, 8),
      [-14, 4, 1, 'bush'], [2, -4, 1, 'bush'], [13, -2, 1, 'bush'], [-8, 16, 0.9, 'bush'],
    ],
  },
  bludiste: {
    id: 'bludiste', label: 'Sněhové bludiště', surround: 'town', paths: false, ponds: [],
    boxes: [
      wall(-20, -7, 1.2, 7), wall(-15, 6, 6, 1.2), wall(-12, -12, 1.2, 6), wall(-7, 1, 1.2, 9), wall(-3, -9, 7, 1.2),
      wall(-1, 10, 6, 1.2), wall(4, -2, 1.2, 7), wall(9, 6, 7, 1.2), wall(12, -12, 6, 1.2), wall(16, -3, 1.2, 8),
      wall(20, 11, 1.2, 6), wall(-16, 14, 6, 1.2), wall(9, 15, 1.2, 4), wall(-11, 18, 1.2, 3),
      { x: -8, z: 15.5, w: 2, d: 1.4, h: 1, kind: 'crate' }, { x: 21, z: -9, w: 1.4, d: 2.4, h: 1, kind: 'crate' },
    ],
    rounds: [[0, 3, 0.7, 'snowman'], [11, -6, 0.7, 'snowman'], [-14, -2, 0.7, 'snowman'], tree(14, 15), tree(-3, -17), tree(23, -19)],
  },
  zaveje: {
    id: 'zaveje', label: 'Sněhové závěje', surround: 'forest', paths: false, ponds: [{ x: 3, z: 12, rx: 5, rz: 2.5 }],
    boxes: [wall(-8, -6, 8, 1.2), wall(13, 4, 1.2, 9), { x: -3, z: 4, w: 2.4, d: 1.5, h: 1, kind: 'crate' }],
    rounds: [
      [-14, 6, 2.6, 'drift'], [6, -8, 3, 'drift'], [18, -10, 2, 'drift'], [-3, -15, 2.2, 'drift'], [-19, -9, 1.8, 'drift'],
      [21, 9, 0.7, 'snowman'], [-10, 13, 0.7, 'snowman'], [5, 3, 1.1, 'rock'], [-17, -1, 1, 'rock'],
      tree(-1, -3), tree(9, 16), tree(-21, 6), tree(15, -18), tree(20, 1), [11, -1, 0.9, 'bush'], [-7, 15, 0.9, 'bush'],
    ],
  },
};

/** Výška, do které válec zastaví kouli. */
const ROUND_H = { tree: 5, snowman: 1.9, rock: 1, bush: 1.2, igloo: 2.2, drift: 1.4 };

/** Výběr arény při spuštění hry: ručně navržené arény a náhodně vygenerovaná („nahodna“). */
export const ARENA_CHOICES = [...Object.values(MAPS).map((m) => ({ id: m.id, label: m.label })), { id: 'nahodna', label: 'Náhodně vygenerovaná' }];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Posune kruh (x, z, r) ven z překážek arény a dovnitř hřiště. Vrací [x, z]. */
export function collide(map, x, z, r = PLAYER_R) {
  x = clamp(x, -ARENA.w / 2 + r, ARENA.w / 2 - r);
  z = clamp(z, -ARENA.d / 2 + r, ARENA.d / 2 - r);
  for (const b of map.boxes) {
    const nx = clamp(x, b.x - b.w / 2, b.x + b.w / 2);
    const nz = clamp(z, b.z - b.d / 2, b.z + b.d / 2);
    const dx = x - nx, dz = z - nz;
    const dist = Math.hypot(dx, dz);
    if (dist >= r) continue;
    if (dist > 1e-6) {
      x = nx + (dx / dist) * r;
      z = nz + (dz / dist) * r;
    } else {
      // Střed uvnitř kvádru – vytlačíme ke nejbližší hraně.
      const out = [[b.x - b.w / 2 - r - x, 0], [b.x + b.w / 2 + r - x, 0], [0, b.z - b.d / 2 - r - z], [0, b.z + b.d / 2 + r - z]]
        .sort((a, c) => Math.hypot(...a) - Math.hypot(...c))[0];
      x += out[0];
      z += out[1];
    }
  }
  for (const [cx, cz, cr] of map.rounds) {
    const dx = x - cx, dz = z - cz;
    const dist = Math.hypot(dx, dz);
    const min = r + cr;
    if (dist < min && dist > 1e-6) {
      x = cx + (dx / dist) * min;
      z = cz + (dz / dist) * min;
    }
  }
  return [x, z];
}

/** Zasáhla koule na pozici (x, y, z) překážku arény? */
export function ballBlocked(map, x, y, z) {
  if (y <= 0) return true;
  if (Math.abs(x) > ARENA.w / 2 + 2 || Math.abs(z) > ARENA.d / 2 + 2) return true;
  for (const b of map.boxes) {
    if (y < b.h && Math.abs(x - b.x) < b.w / 2 + BALL_R && Math.abs(z - b.z) < b.d / 2 + BALL_R) return true;
  }
  for (const [cx, cz, cr, kind] of map.rounds) {
    if (y < (ROUND_H[kind] ?? 1.9) && Math.hypot(x - cx, z - cz) < cr + BALL_R) return true;
  }
  return false;
}

/** Vzdálenost bodu od překážky (kvádr nebo válec) – hlídá volné základny a průchody. */
export function obstacleGap(o, x, z) {
  if (Array.isArray(o)) return Math.hypot(x - o[0], z - o[1]) - o[2];
  return Math.hypot(Math.max(0, Math.abs(x - o.x) - o.w / 2), Math.max(0, Math.abs(z - o.z) - o.d / 2));
}

/** Je kolem všech základen volno a dá se z první základny dojít ke všem ostatním? (mřížka po půl metru) */
export function arenaPlayable(map) {
  if ([...map.boxes, ...map.rounds].some((o) => ALL_BASES.some(([bx, bz]) => obstacleGap(o, bx, bz) < BASE_CLEAR))) return false;
  const step = 0.5, nx = Math.floor(ARENA.w / step), nz = Math.floor(ARENA.d / step);
  const free = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const x = -ARENA.w / 2 + (i + 0.5) * step, z = -ARENA.d / 2 + (k + 0.5) * step;
    const [cx, cz] = collide(map, x, z);
    free[i * nz + k] = Math.hypot(cx - x, cz - z) < 1e-3 ? 1 : 0;
  }
  const cell = ([x, z]) => Math.floor((x + ARENA.w / 2) / step) * nz + Math.floor((z + ARENA.d / 2) / step);
  const seen = new Uint8Array(nx * nz);
  const queue = [cell(ALL_BASES[0])];
  seen[queue[0]] = 1;
  while (queue.length) {
    const c = queue.pop();
    const i = Math.floor(c / nz), k = c % nz;
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = k + dk;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const n = a * nz + b;
      if (!seen[n] && free[n]) { seen[n] = 1; queue.push(n); }
    }
  }
  return ALL_BASES.every((p) => seen[cell(p)]);
}

/* ---------- Náhodně vygenerovaná aréna (stejné semínko = stejná aréna na serveru i ve všech prohlížečích) ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const center = (o) => (Array.isArray(o) ? [o[0], o[1]] : [o.x, o.z]);
const extent = (o) => (Array.isArray(o) ? o[2] : Math.hypot(o.w, o.d) / 2);

/** Hradby, bedny, klády, stromy, sněhuláci, kameny, keře, iglú a závěje rozházené bez souměrnosti. */
function generateArena(seed) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const rand = rng(seed + attempt * 7919);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const boxes = [], rounds = [], ponds = [], placed = [];
    const fits = (o) => {
      const [x, z] = center(o), e = extent(o);
      if (Math.abs(x) + e > ARENA.w / 2 - 1 || Math.abs(z) + e > ARENA.d / 2 - 1) return false;
      if (ALL_BASES.some(([bx, bz]) => obstacleGap(o, bx, bz) < BASE_CLEAR)) return false;
      // Mezi překážkami nechat průchod aspoň pro dvě postavičky.
      return placed.every((p) => Math.hypot(x - center(p)[0], z - center(p)[1]) - e - extent(p) > 1.6);
    };
    const target = 16 + Math.floor(rand() * 8);
    for (let tries = 0; placed.length < target && tries < 600; tries++) {
      const x = (rand() - 0.5) * (ARENA.w - 6), z = (rand() - 0.5) * (ARENA.d - 4);
      const kind = pick(['wall', 'wall', 'wall', 'crate', 'log', 'tree', 'tree', 'tree', 'snowman', 'rock', 'bush', 'igloo', 'drift']);
      let o;
      if (kind === 'wall') { const len = 3 + rand() * 5; o = rand() < 0.5 ? wall(x, z, len, 1.2) : wall(x, z, 1.2, len); }
      else if (kind === 'crate') o = { x, z, w: 1.4 + rand(), d: 1.4 + rand() * 1.4, h: 1, kind };
      else if (kind === 'log') { const len = 3 + rand() * 2; o = rand() < 0.5 ? { x, z, w: len, d: 0.9, h: 0.8, kind } : { x, z, w: 0.9, d: len, h: 0.8, kind }; }
      else o = [x, z, { tree: 0.8, snowman: 0.7, rock: 0.8 + rand() * 0.4, bush: 0.9, igloo: 2, drift: 1.8 + rand() * 1.2 }[kind], kind];
      if (!fits(o)) continue;
      placed.push(o);
      (Array.isArray(o) ? rounds : boxes).push(o);
    }
    if (rand() < 0.7) {
      const p = { x: (rand() - 0.5) * 30, z: (rand() - 0.5) * 18, rx: 3 + rand() * 4, rz: 2 + rand() * 2.5 };
      if (!placed.some((o) => obstacleGap(o, p.x, p.z) < Math.max(p.rx, p.rz))) ponds.push(p);
    }
    const map = { id: 'nahodna', label: 'Náhodně vygenerovaná', surround: rand() < 0.5 ? 'town' : 'forest', paths: false, ponds, boxes, rounds, seed };
    if (arenaPlayable(map)) return map;
  }
  return { ...MAPS.namesti, id: 'nahodna', label: 'Náhodně vygenerovaná', seed };
}

const generated = new Map();
/** Aréna podle volby hry { id, seed }; neznámá = náměstí. */
export function getArena(choice) {
  if (choice?.id === 'nahodna') {
    const seed = Number(choice.seed) >>> 0;
    if (!generated.has(seed)) {
      if (generated.size > 20) generated.clear();
      generated.set(seed, generateArena(seed));
    }
    return generated.get(seed);
  }
  return MAPS[choice?.id] || MAPS.namesti;
}

/** Volba arény pro novou hru: zadaná, nebo náhodná ze všech (včetně vygenerované). */
export function chooseArena(id) {
  const ids = ARENA_CHOICES.map((a) => a.id);
  const pickId = ids.includes(id) ? id : ids[Math.floor(Math.random() * ids.length)];
  return pickId === 'nahodna' ? { id: pickId, seed: Math.floor(Math.random() * 2 ** 31) } : { id: pickId };
}

/** Počáteční rychlost koule ze směru (yaw) a náklonu (pitch) – stejně na serveru i v náhledu. */
export function ballVelocity(yaw, pitch) {
  const p = clamp(Number(pitch) || 0, -0.2, 0.7);
  const h = Math.cos(p) * BALL_SPEED;
  return [Math.sin(yaw) * h, Math.sin(p) * BALL_SPEED + 2.5, Math.cos(yaw) * h];
}

/**
 * Náklon pro zásah cíle ve vodorovné vzdálenosti dist (výška výhozu i cíle ~1,3 m).
 * Plochá dráha, která dopadne zhruba na cíl; mimo dostřel vrací největší rozumný náklon.
 */
export function aimPitch(dist) {
  for (let p = -0.2; p <= 0.7; p += 0.01) {
    const [vx, vy, vz] = ballVelocity(0, p);
    const vh = Math.hypot(vx, vz);
    const t = dist / vh;
    const y = vy * t - 0.5 * GRAVITY * t * t;
    if (y >= -0.2) return p;
  }
  return 0.7;
}

/**
 * Všichni proti všem: volné místo v aréně co nejdál od ostatních hráčů (z několika náhodných kandidátů),
 * mimo překážky a ne úplně u okraje. others = [{ x, z }].
 */
export function freeSpawn(map, others = []) {
  let best = null;
  for (let k = 0; k < 24; k++) {
    const x = (Math.random() - 0.5) * (ARENA.w - 8), z = (Math.random() - 0.5) * (ARENA.d - 6);
    const [cx, cz] = collide(map, x, z, PLAYER_R + 0.4);
    if (Math.hypot(cx - x, cz - z) > 0.01) continue; // kandidát v překážce
    const d = others.length ? Math.min(...others.map((o) => Math.hypot(o.x - x, o.z - z))) : 99;
    if (!best || d > best.d) best = { x, z, d };
  }
  return best ? [best.x, best.z] : collide(map, 0, 0);
}

export const spawnPoint = (map, teams, team) => {
  const [bx, bz] = (BASES[teams] || BASES[2])[team] || [0, 0];
  return collide(map, bx + (Math.random() - 0.5) * 5, bz + (Math.random() - 0.5) * 5);
};

/** Natočení k nepříteli: postavička na základně kouká do středu hřiště. */
export const spawnYaw = (teams, team) => {
  const [bx, bz] = (BASES[teams] || BASES[2])[team] || [0, 0];
  return Math.atan2(-bx, -bz);
};
