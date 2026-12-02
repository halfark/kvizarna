// Berounská koulovaná – 3D sněhová bitva týmů. Koule se získávají správnými odpověďmi.
// Server hlídá pravidla: pohyb (rychlost, překážky), let koulí, zásahy, zmrznutí a skóre.
// Polohy hráčů posílá desetkrát za sekundu; let koule si klienti dopočítají sami ze startu.
import { publicQuestion } from './questions.js';
import { evaluate, sanitizeAnswer } from './grading.js';
import {
  HIT_R, PLAYER_H, SPEED, GRAVITY, BALL_R, MAX_HP, MAX_AMMO, AMMO_PER_ANSWER, FREEZE_MS, SPAWN_SHIELD_MS,
  collide, ballBlocked, ballVelocity, spawnPoint, spawnYaw, freeSpawn, chooseArena, getArena,
} from '../public/js/snow-map.js';

// Typy otázek, na které jde v rychlé hře odpovědět bez projektoru.
const SNOW_TYPES = new Set(['choice', 'truefalse', 'text', 'order', 'match', 'pin', 'reveal']);
const TICK_MS = 50;          // simulace koulí
const SEND_EVERY = 2;        // polohy hráčům každý 2. krok = 10× za sekundu
const THROW_COOLDOWN = 380;
const WRONG_WAIT = 3000;     // po špatné odpovědi chvíli počkat (hádání nahodilými odpověďmi se nevyplatí)
const START_AMMO = 3;

const now = () => Date.now();
const shuffled = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function createSnow(io, { roomHost, roomPlayers, broadcast, broadcastSoon, end }) {
  const toAll = (g, ev, data, volatile = false) => {
    const target = io.to(roomPlayers(g.pin)).to(roomHost(g.pin));
    (volatile ? target.volatile : target).emit(ev, data);
  };

  function roster(g) {
    return [...g.players.values()].filter((p) => !p.kicked && p.snow)
      .map((p) => ({ n: p.snow.n, id: p.id, nick: p.nick, avatar: p.avatar, team: p.team }));
  }
  const sendRoster = (g) => { g.snow.rosterDirty = false; toAll(g, 'snow:roster', roster(g)); };

  /** Připraví hru: balík otázek ze všech vybraných sad. Vrací text chyby, nebo null. */
  function snowSetup(g, { minutes, arena }) {
    const pool = g.quiz.questions.filter((q) => SNOW_TYPES.has(q.type) && (q.type !== 'reveal' || q.options?.length) && (q.type !== 'pin' || q.media?.url));
    if (!pool.length) return 'Vybrané kvízy neobsahují otázky, které jde použít v koulované (výběr odpovědi, pravda/nepravda, napsaná odpověď, seřazení, špendlík).';
    g.snow = {
      pool, minutes: Math.min(20, Math.max(2, Number(minutes) || 5)),
      // Aréna: zvolená učitelem, jinak náhodná; klienti si ji postaví podle { id, seed }.
      arena: chooseArena(arena),
      endsAt: null, teamScore: Array.from({ length: g.teams }, () => 0),
      balls: new Map(), nextBall: 1, nextN: 1, loop: null, tick: 0, rosterDirty: false, bodies: new Map(), totals: { hits: 0, correct: 0, throws: 0 },
    };
    g.scored = true;
    return null;
  }

  /** Kam hráče postavit: na základnu týmu, ve hře všichni proti všem na volné místo co nejdál od ostatních. */
  function place(g, p) {
    const map = getArena(g.snow.arena);
    if (g.teams) return [...spawnPoint(map, g.teams, p.team ?? 0), spawnYaw(g.teams, p.team ?? 0)];
    const others = [...g.snow.bodies.values()].filter((b) => b.p !== p);
    const [x, z] = freeSpawn(map, others);
    return [x, z, Math.atan2(-x, -z)];
  }

  function snowSpawn(g, p) {
    const s = g.snow;
    if (!p.snow) {
      p.snow = { n: s.nextN++, ammo: START_AMMO, hits: 0, freezes: 0, correct: 0, wrong: 0, throws: 0, queue: [], q: null, waitUntil: 0, lastThrow: 0 };
    }
    const [x, z, r] = place(g, p);
    s.bodies.set(p.id, { p, x, z, r, hp: MAX_HP, frozenUntil: 0, shieldUntil: now() + SPAWN_SHIELD_MS, lastMove: now() });
    s.rosterDirty = true;
  }

  function snowStart(g) {
    const s = g.snow;
    g.phase = 'play';
    s.endsAt = now() + s.minutes * 60_000;
    for (const p of g.players.values()) if (!p.kicked && !p.needsNick) snowSpawn(g, p);
    sendRoster(g);
    s.loop = setInterval(() => step(g), TICK_MS);
    g.timer = setTimeout(() => end(g), s.minutes * 60_000);
    broadcast(g);
  }

  function snowStop(g) {
    const s = g.snow;
    if (s.loop) clearInterval(s.loop);
    s.loop = null;
    s.balls.clear();
  }

  /** Jeden krok simulace: let koulí, zásahy, rozmrazování; každý druhý krok rozešle polohy. */
  function step(g) {
    const s = g.snow;
    const map = getArena(s.arena);
    const t = now();
    const dt = TICK_MS / 1000;
    let changed = false;
    for (const [id, b] of s.balls) {
      // Menší podkroky, aby rychlá koule „neprolétla“ hráčem ani tenkou hradbou.
      let done = null;
      for (let k = 0; k < 4 && !done; k++) {
        const h = dt / 4;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        b.vy -= GRAVITY * h;
        for (const body of s.bodies.values()) {
          const target = body.p;
          if (target === b.by || (g.teams && target.team === b.by.team) || body.frozenUntil > t || body.shieldUntil > t || target.kicked) continue;
          if (b.y > 0 && b.y < PLAYER_H + BALL_R && Math.hypot(b.x - body.x, b.z - body.z) < HIT_R + BALL_R) { done = { hit: body }; break; }
        }
        if (!done && ballBlocked(map, b.x, b.y, b.z)) done = { hit: null };
      }
      if (!done && t - b.at > 3000) done = { hit: null };
      if (!done) continue;
      s.balls.delete(id);
      const msg = { id, by: b.by.snow.n, x: +b.x.toFixed(2), y: +Math.max(0, b.y).toFixed(2), z: +b.z.toFixed(2) };
      if (done.hit) {
        const body = done.hit;
        const thrower = b.by;
        body.hp--;
        thrower.snow.hits++;
        thrower.score += 1;
        if (g.teams) s.teamScore[thrower.team] += 1;
        s.totals.hits++;
        msg.hit = body.p.snow.n;
        if (body.hp <= 0) {
          // Zmrzlý hráč chvíli leží ve sněhu, pak se objeví na základně svého týmu (bez týmů na volném místě).
          body.frozenUntil = t + FREEZE_MS;
          thrower.snow.freezes++;
          thrower.score += 2;
          if (g.teams) s.teamScore[thrower.team] += 2;
          msg.freeze = true;
          body.p.snow.frozenBy = thrower.nick;
        }
        changed = true;
        for (const sid of body.p.sockets) io.to(sid).emit('snow:hurt', { by: thrower.nick, hp: Math.max(0, body.hp), frozen: body.hp <= 0 });
      }
      toAll(g, 'snow:x', msg);
    }
    for (const body of s.bodies.values()) {
      if (body.frozenUntil && body.frozenUntil <= t) {
        const [x, z, r] = place(g, body.p);
        Object.assign(body, { x, z, r, hp: MAX_HP, frozenUntil: 0, shieldUntil: t + SPAWN_SHIELD_MS });
        for (const sid of body.p.sockets) io.to(sid).emit('snow:respawn', { x, z, r: body.r });
        changed = true;
      }
    }
    if (s.rosterDirty) sendRoster(g);
    if (++s.tick % SEND_EVERY === 0) {
      // Odpojení hráči po 15 s z mapy zmizí (aby po náměstí nestály „sochy“).
      const list = [];
      for (const body of s.bodies.values()) {
        if (!body.p.sockets.size && t - body.lastMove > 15000) continue;
        list.push([body.p.snow.n, +body.x.toFixed(2), +body.z.toFixed(2), +body.r.toFixed(2), body.hp,
          (body.frozenUntil > t ? 1 : 0) | (body.shieldUntil > t ? 2 : 0)]);
      }
      toAll(g, 'snow:w', { s: s.teamScore, p: list }, true);
    }
    if (changed) broadcastSoon(g);
  }

  const bodyOf = (g, p) => g.snow.bodies.get(p.id);

  /** Další otázka pro hráče – každý má vlastní zamíchaný balík, opakuje se až po vyčerpání. */
  function nextQuestion(g, p) {
    if (!p.snow.queue.length) p.snow.queue = shuffled(g.snow.pool.map((q) => q.id));
    const id = p.snow.queue.shift();
    const q = g.snow.pool.find((x) => x.id === id);
    p.snow.q = { id, at: now() };
    return publicQuestion(q);
  }

  const solutionText = (q) => {
    if (q.options?.length) return q.options.filter((o) => o.correct).map((o) => o.text).join(', ') || null;
    if (q.accepted?.length) return q.accepted[0];
    if (q.items) return q.items.join(' → ');
    return null;
  };

  const snowHandlers = {
    // Klient posílá polohu ~10× za sekundu; server ji jen ověří (rychlost, překážky).
    'snow:move': (g, p, data) => {
      const body = bodyOf(g, p);
      if (!body || g.phase !== 'play' || body.frozenUntil > now()) return;
      const x = Number(data?.x), z = Number(data?.z), r = Number(data?.r);
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      const t = now();
      const maxStep = SPEED * Math.min(1, (t - body.lastMove) / 1000) * 1.5 + 0.4;
      let dx = x - body.x, dz = z - body.z;
      const d = Math.hypot(dx, dz);
      if (d > maxStep) { dx *= maxStep / d; dz *= maxStep / d; }
      [body.x, body.z] = collide(getArena(g.snow.arena), body.x + dx, body.z + dz);
      if (Number.isFinite(r)) body.r = r;
      body.lastMove = t;
    },
    'snow:throw': (g, p, data, ack) => {
      const body = bodyOf(g, p);
      const t = now();
      if (!body || g.phase !== 'play' || body.frozenUntil > t) return ack?.({ ok: false });
      if (p.snow.ammo <= 0 || t - p.snow.lastThrow < THROW_COOLDOWN) return ack?.({ ok: false, ammo: p.snow.ammo });
      p.snow.ammo--;
      p.snow.lastThrow = t;
      p.snow.throws++;
      g.snow.totals.throws++;
      body.shieldUntil = 0; // kdo útočí, ztrácí ochranu po oživení
      const yaw = Number.isFinite(Number(data?.r)) ? Number(data.r) : body.r;
      const [vx, vy, vz] = ballVelocity(yaw, data?.p);
      const id = g.snow.nextBall++;
      const ball = { id, by: p, at: t, x: body.x + Math.sin(yaw) * 0.5, y: 1.0, z: body.z + Math.cos(yaw) * 0.5, vx, vy, vz };
      g.snow.balls.set(id, ball);
      toAll(g, 'snow:b', { id, by: p.snow.n, x: +ball.x.toFixed(2), y: ball.y, z: +ball.z.toFixed(2), vx: +vx.toFixed(3), vy: +vy.toFixed(3), vz: +vz.toFixed(3) });
      ack?.({ ok: true, ammo: p.snow.ammo });
      broadcastSoon(g);
    },
    'snow:question': (g, p, data, ack) => {
      if (g.phase !== 'play') return ack?.({ error: 'Hra neběží' });
      const wait = p.snow.waitUntil - now();
      if (wait > 0) return ack?.({ wait });
      ack?.({ question: nextQuestion(g, p) });
    },
    'snow:answer': (g, p, data, ack) => {
      const cur = p.snow.q;
      const q = cur && g.snow.pool.find((x) => x.id === cur.id);
      if (!q || g.phase !== 'play' || data?.id !== cur.id) return ack?.({ error: 'Otázka už neplatí' });
      const answer = sanitizeAnswer(q, data.answer);
      if (answer == null || (Array.isArray(answer) && !answer.length)) return ack?.({ error: 'Neplatná odpověď' });
      p.snow.q = null;
      const ev = evaluate(q, answer);
      const correct = Boolean(ev?.correct);
      if (!p.answers[q.id]) p.answers[q.id] = { answer, correct, points: 0, at: now() - cur.at };
      if (correct) {
        p.snow.correct++;
        g.snow.totals.correct++;
        p.snow.ammo = Math.min(MAX_AMMO, p.snow.ammo + AMMO_PER_ANSWER);
      } else {
        p.snow.wrong++;
        p.snow.waitUntil = now() + WRONG_WAIT;
      }
      ack?.({ correct, ammo: p.snow.ammo, wait: correct ? 0 : WRONG_WAIT, solution: correct ? null : solutionText(q) });
      broadcastSoon(g);
    },
    // Klient po načtení 3D scény požádá o seznam hráčů (jména, avatary, týmy).
    'snow:hello': (g, p, data, ack) => ack?.({ roster: roster(g) }),
    'host:snowHello': (g, p, data, ack) => ack?.({ roster: roster(g) }),
    'host:snowTime': (g, p, minutes) => {
      if (g.phase !== 'play') return;
      const add = Math.min(5, Math.max(-5, Number(minutes) || 1)) * 60_000;
      g.snow.endsAt = Math.max(now() + 10_000, g.snow.endsAt + add);
      clearTimeout(g.timer);
      g.timer = setTimeout(() => end(g), g.snow.endsAt - now());
      broadcast(g);
    },
  };

  function snowHostInfo(g) {
    const s = g.snow;
    const players = [...g.players.values()].filter((p) => !p.kicked && p.snow);
    const top = [...players].sort((a, b) => b.score - a.score || b.snow.correct - a.snow.correct).slice(0, 5)
      .map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, team: p.team, score: p.score, hits: p.snow.hits, freezes: p.snow.freezes, correct: p.snow.correct }));
    const scholar = [...players].sort((a, b) => b.snow.correct - a.snow.correct)[0];
    return {
      endsAt: s.endsAt, minutes: s.minutes, arena: s.arena, arenaLabel: getArena(s.arena).label, teamScore: s.teamScore, top, totals: s.totals, poolSize: s.pool.length,
      scholar: scholar?.snow.correct ? { nick: scholar.nick, avatar: scholar.avatar, correct: scholar.snow.correct } : null,
    };
  }

  function snowPlayerInfo(g, p) {
    const s = g.snow;
    const body = s.bodies.get(p.id);
    return {
      n: p.snow?.n ?? null, endsAt: s.endsAt, arena: s.arena, ammo: p.snow?.ammo ?? START_AMMO, maxAmmo: MAX_AMMO, perAnswer: AMMO_PER_ANSWER,
      hp: body?.hp ?? MAX_HP, maxHp: MAX_HP, hits: p.snow?.hits ?? 0, freezes: p.snow?.freezes ?? 0,
      correct: p.snow?.correct ?? 0, wrong: p.snow?.wrong ?? 0,
      // Všichni proti všem: vlastní pořadí mezi hráči (při shodě bodů sdílené místo).
      rank: g.teams ? null : 1 + [...g.players.values()].filter((o) => !o.kicked && o.snow && o.score > p.score).length,
      players: g.teams ? null : [...g.players.values()].filter((o) => !o.kicked && o.snow).length,
    };
  }

  return { snowSetup, snowStart, snowStop, snowSpawn, snowHostInfo, snowPlayerInfo, snowHandlers };
}
