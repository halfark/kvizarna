// Mapa Berounské koulované – zasněžené náměstí s kašnou. Sdílí ji server (kolize, zásahy)
// i prohlížeč (3D scéna, pohyb bez čekání na server), proto tu není nic, co závisí na DOM.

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

/** Základny týmů podle počtu týmů – tam se hráči objevují a po zmrznutí rozmrazí. */
export const BASES = {
  2: [[-28, 0], [28, 0]],
  3: [[-28, -13], [28, -13], [0, 17]],
  4: [[-28, -15], [28, -15], [-28, 15], [28, 15]],
};

/** Překážky jako kvádry { x, z, w (šířka v ose x), d (hloubka v ose z), h (výška), kind }. */
export const BOXES = [
  { x: 0, z: 0, w: 5, d: 5, h: 1.1, kind: 'fountain' },
  // Sněhové hradby před základnami
  { x: -22, z: -5.5, w: 1.2, d: 6, h: 1.3, kind: 'wall' }, { x: -22, z: 6, w: 1.2, d: 5, h: 1.3, kind: 'wall' },
  { x: 22, z: 5.5, w: 1.2, d: 6, h: 1.3, kind: 'wall' }, { x: 22, z: -6, w: 1.2, d: 5, h: 1.3, kind: 'wall' },
  // Hradby uprostřed náměstí
  { x: -10, z: -11, w: 6, d: 1.2, h: 1.3, kind: 'wall' }, { x: 10, z: 11, w: 6, d: 1.2, h: 1.3, kind: 'wall' },
  { x: -11, z: 12, w: 5, d: 1.2, h: 1.3, kind: 'wall' }, { x: 11, z: -12, w: 5, d: 1.2, h: 1.3, kind: 'wall' },
  // Dřevěné sáňky a bedny se dřevem
  { x: -14, z: 2, w: 1.4, d: 3, h: 1, kind: 'crate' }, { x: 14, z: -2, w: 1.4, d: 3, h: 1, kind: 'crate' },
];

/** Stromy a sněhuláci jako válce [x, z, poloměr, druh]. */
export const ROUNDS = [
  [-16, -17, 0.8, 'tree'], [16, 17, 0.8, 'tree'], [-3, -16, 0.8, 'tree'], [4, 16, 0.8, 'tree'],
  [-19, 16, 0.8, 'tree'], [19, -16, 0.8, 'tree'], [-30, -18, 0.8, 'tree'], [30, 18, 0.8, 'tree'],
  [-6, 5.5, 0.7, 'snowman'], [6, -5.5, 0.7, 'snowman'],
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Posune kruh (x, z, r) ven z překážek a dovnitř arény. Vrací [x, z]. */
export function collide(x, z, r = PLAYER_R) {
  x = clamp(x, -ARENA.w / 2 + r, ARENA.w / 2 - r);
  z = clamp(z, -ARENA.d / 2 + r, ARENA.d / 2 - r);
  for (const b of BOXES) {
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
  for (const [cx, cz, cr] of ROUNDS) {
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

/** Zasáhla koule na pozici (x, y, z) překážku? */
export function ballBlocked(x, y, z) {
  if (y <= 0) return true;
  if (Math.abs(x) > ARENA.w / 2 + 2 || Math.abs(z) > ARENA.d / 2 + 2) return true;
  for (const b of BOXES) {
    if (y < b.h && Math.abs(x - b.x) < b.w / 2 + BALL_R && Math.abs(z - b.z) < b.d / 2 + BALL_R) return true;
  }
  for (const [cx, cz, cr, kind] of ROUNDS) {
    if (y < (kind === 'tree' ? 5 : 1.9) && Math.hypot(x - cx, z - cz) < cr + BALL_R) return true;
  }
  return false;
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

export const spawnPoint = (teams, team) => {
  const [bx, bz] = (BASES[teams] || BASES[2])[team] || [0, 0];
  return collide(bx + (Math.random() - 0.5) * 5, bz + (Math.random() - 0.5) * 5);
};

/** Natočení k nepříteli: postavička na základně kouká do středu náměstí. */
export const spawnYaw = (teams, team) => {
  const [bx, bz] = (BASES[teams] || BASES[2])[team] || [0, 0];
  return Math.atan2(-bx, -bz);
};
