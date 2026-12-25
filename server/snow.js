// Berounská koulovaná – 3D sněhová bitva týmů. Koule se získávají správnými odpověďmi.
// Server hlídá pravidla: pohyb (rychlost, překážky), let koulí, zásahy, zmrznutí a skóre.
// Polohy hráčů posílá desetkrát za sekundu; let koule si klienti dopočítají sami ze startu.
import { publicQuestion } from './questions.js';
import { evaluate, sanitizeAnswer } from './grading.js';
import { MATH_TYPES, isMath, mathSolutionText } from '../public/js/mathq.js';
import { MORE_SCORED, isMore, moreSolutionText, moreAnswerText } from '../public/js/moreq.js';
import {
  HIT_R, PLAYER_H, SPEED, GRAVITY, BALL_R, MAX_HP, MAX_AMMO, AMMO_PER_ANSWER, FREEZE_MS, SPAWN_SHIELD_MS,
  DASH_MS, DASH_SPEED, DASH_COOLDOWN, SLOW_MS, SLOW_FACTOR, FAR_DIST, STREAK_POWER, BIG_HIT_EXTRA, POWERS,
  collide, ballBlocked, ballVelocity, spawnPoint, spawnYaw, freeSpawn, chooseArena, getArena, BASES,
} from '../public/js/snow-map.js';

// Typy otázek, na které jde v rychlé hře odpovědět bez projektoru.
const SNOW_TYPES = new Set(['choice', 'truefalse', 'text', 'order', 'match', 'pin', 'reveal', ...MATH_TYPES, ...MORE_SCORED]);
const TICK_MS = 50;          // simulace koulí
const SEND_EVERY = 2;        // polohy hráčům každý 2. krok = 10× za sekundu
const THROW_COOLDOWN = 380;
const WRONG_WAIT = 3000;     // po špatné odpovědi chvíli počkat (hádání nahodilými odpověďmi se nevyplatí)
const START_AMMO = 3;
// Kdo stojí a odpovídá na otázku, je chvíli chráněný (za učení se nemá trestat). Ochrana končí odpovědí, pohybem nebo hodem.
const READ_SHIELD_MS = 20000;
// Hra o vlajky: u vlastní vlajky se odpovídat nedá (nezranitelný hlídač by vlajku „zamkl“).
const FLAG_GUARD_R = 8;
// Ukořisti vlajku: vlajku soupeře sebereš dotykem, doneseš ji na svou základnu (+10 bodů týmu).
const FLAG_R = 1.8;          // jak blízko k vlajce musí hráč doběhnout
const CAPTURE_R = 3;         // základna = barevný kruh
const CAPTURE_TEAM = 10;     // body pro tým za donesenou vlajku
const CAPTURE_PLAYER = 5;    // body pro nosiče
const FLAG_RETURN_MS = 15000; // upuštěná vlajka se sama vrátí domů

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
  function snowSetup(g, { minutes, arena, ctf, balls }) {
    const pool = g.quiz.questions.filter((q) => SNOW_TYPES.has(q.type) && (q.type !== 'reveal' || q.options?.length) && (!['pin', 'label'].includes(q.type) || q.media?.url));
    if (!pool.length) return 'Vybrané kvízy neobsahují otázky, které jde použít v koulované (výběr odpovědi, pravda/nepravda, napsaná odpověď, seřazení, špendlík).';
    g.snow = {
      pool, minutes: Math.min(20, Math.max(2, Number(minutes) || 5)),
      // Aréna: zvolená učitelem, jinak náhodná; klienti si ji postaví podle { id, seed }.
      arena: chooseArena(arena),
      endsAt: null, teamScore: Array.from({ length: g.teams }, () => 0),
      balls: new Map(), nextBall: 1, nextN: 1, loop: null, tick: 0, rosterDirty: false, bodies: new Map(), totals: { hits: 0, correct: 0, throws: 0, caps: 0 },
      // Ukořisti vlajku jen s týmy: každý tým má vlajku na své základně.
      ctf: Boolean(ctf) && g.teams >= 2,
    };
    setBalls(g, balls);
    setCtf(g, g.snow.ctf);
    g.scored = true;
    return null;
  }

  /** Kolik koulí žák dostane za správnou odpověď (volí učitel, 1–6); zásobník pojme aspoň 4 odpovědi. */
  function setBalls(g, balls) {
    const n = Math.round(Number(balls));
    g.snow.perAnswer = n >= 1 && n <= 6 ? n : AMMO_PER_ANSWER;
    g.snow.maxAmmo = Math.max(MAX_AMMO, g.snow.perAnswer * 4);
  }

  /** Zapne/vypne „ukořisti vlajku“ (jen s týmy); vlajky stojí na základnách. */
  function setCtf(g, on) {
    const s = g.snow;
    s.ctf = Boolean(on) && g.teams >= 2;
    s.flags = s.ctf ? (BASES[g.teams] || BASES[2]).map(([x, z]) => ({ hx: x, hz: z, x, z, carrier: null, droppedAt: 0 })) : null;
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
    run(g);
    broadcast(g);
  }
  function run(g) {
    g.snow.loop = setInterval(() => step(g), TICK_MS);
    clearTimeout(g.timer);
    g.timer = setTimeout(() => end(g), Math.max(0, g.snow.endsAt - now()));
  }
  /** Pokračování po restartu serveru: letící koule zmizely, vracející se hráče chvíli chrání štít. */
  function snowResume(g) {
    for (const b of g.snow.bodies.values()) { b.shieldUntil = now() + 5000 + SPAWN_SHIELD_MS; b.lastMove = now(); b.lastMsg = 0; }
    g.snow.rosterDirty = true;
    run(g);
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
          if (target === b.by || (g.teams && target.team === b.by.team) || body.frozenUntil > t || body.shieldUntil > t || body.readingUntil > t || target.kicked) continue;
          const reach = HIT_R + BALL_R + (b.kind === 'big' ? BIG_HIT_EXTRA : 0);
          if (b.y > 0 && b.y < PLAYER_H + BALL_R && Math.hypot(b.x - body.x, b.z - body.z) < reach) { done = { hit: body }; break; }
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
        // Velká koule bere 2 životy; zásah z dálky (nad FAR_DIST m od místa hodu) dá bod navíc.
        body.hp -= b.kind === 'big' ? 2 : 1;
        const far = Math.hypot(body.x - b.x0, body.z - b.z0) > FAR_DIST;
        const pts = far ? 2 : 1;
        thrower.snow.hits++;
        thrower.score += pts;
        if (g.teams) s.teamScore[thrower.team] += pts;
        s.totals.hits++;
        msg.hit = body.p.snow.n;
        if (far) msg.far = true;
        if (b.kind) msg.kind = b.kind;
        if (b.kind === 'ice') body.slowUntil = t + SLOW_MS;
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
        for (const sid of body.p.sockets) io.to(sid).emit('snow:hurt', { by: thrower.nick, hp: Math.max(0, body.hp), frozen: body.hp <= 0, slow: b.kind === 'ice' && body.hp > 0 ? SLOW_MS : 0, kind: b.kind || null });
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
    if (s.ctf && flagStep(g, t)) changed = true;
    if (s.rosterDirty) sendRoster(g);
    if (++s.tick % SEND_EVERY === 0) {
      // Odpojení hráči po 15 s z mapy zmizí (aby po náměstí nestály „sochy“).
      const list = [];
      for (const body of s.bodies.values()) {
        if (!body.p.sockets.size && t - body.lastMove > 15000) continue;
        list.push([body.p.snow.n, +body.x.toFixed(2), +body.z.toFixed(2), +body.r.toFixed(2), body.hp,
          (body.frozenUntil > t ? 1 : 0) | (body.shieldUntil > t ? 2 : 0) | (body.slowUntil > t ? 4 : 0) | (body.readingUntil > t ? 8 : 0)]);
      }
      const w = { s: s.teamScore, p: list };
      if (s.ctf) w.f = s.flags.map((f) => [+f.x.toFixed(2), +f.z.toFixed(2), f.carrier ? s.bodies.get(f.carrier)?.p.snow.n ?? 0 : 0]);
      // Když se nic nezměnilo (všichni stojí, třeba odpovídají), stejný stav se neposílá – jen jednou za sekundu pro jistotu.
      // Po každé změně se stav ještě 3× zopakuje (~0,3 s): zprávy o poloze se při vytížené síti smí zahodit a nesmí pak chybět.
      const key = JSON.stringify(w);
      let send = true;
      if (key !== s.lastW) { s.lastW = key; s.repeats = 3; }
      else if (s.repeats > 0) s.repeats--;
      else send = t - (s.lastWAt || 0) >= 1000;
      if (send) { s.lastWAt = t; toAll(g, 'snow:w', w, true); }
    }
    if (changed) broadcastSoon(g);
  }

  const bodyOf = (g, p) => g.snow.bodies.get(p.id);

  /** Ukořisti vlajku: sebrání, upuštění (zmrznutí, odpojení), vrácení a donesení na základnu. Vrací true, když se něco změnilo. */
  function flagStep(g, t) {
    const s = g.snow;
    let changed = false;
    const event = (ev, team, p) => { changed = true; toAll(g, 'snow:flag', { ev, team, n: p?.snow.n ?? null, nick: p?.nick ?? null, by: p?.team ?? null }); };
    const goHome = (f) => Object.assign(f, { x: f.hx, z: f.hz, carrier: null, droppedAt: 0 });
    s.flags.forEach((f, team) => {
      if (f.carrier) {
        const body = s.bodies.get(f.carrier);
        if (!body || body.frozenUntil > t || body.p.kicked || !body.p.sockets.size) {
          // Nosič zmrzl nebo odešel – vlajka zůstane ležet, kde byl.
          if (body) { f.x = body.x; f.z = body.z; }
          f.carrier = null;
          f.droppedAt = t;
          event('drop', team, body?.p);
          return;
        }
        f.x = body.x; f.z = body.z;
        const [bx, bz] = (BASES[g.teams] || BASES[2])[body.p.team] || [0, 0];
        if (Math.hypot(body.x - bx, body.z - bz) < CAPTURE_R) {
          goHome(f);
          s.teamScore[body.p.team] += CAPTURE_TEAM;
          body.p.score += CAPTURE_PLAYER;
          body.p.snow.caps = (body.p.snow.caps || 0) + 1;
          s.totals.caps++;
          event('cap', team, body.p);
        }
        return;
      }
      const home = f.x === f.hx && f.z === f.hz;
      if (!home && t - f.droppedAt > FLAG_RETURN_MS) { goHome(f); event('ret', team, null); return; }
      for (const body of s.bodies.values()) {
        const p = body.p;
        if (body.frozenUntil > t || p.kicked || !p.sockets.size || Math.hypot(body.x - f.x, body.z - f.z) > FLAG_R) continue;
        if (p.team !== team) {
          if (s.flags.some((o) => o.carrier === p.id)) continue; // nese už jinou vlajku
          f.carrier = p.id;
          f.droppedAt = 0;
          event('take', team, p);
          break;
        }
        if (!home) { goHome(f); p.score += 1; event('ret', team, p); break; }
      }
    });
    return changed;
  }

  /** Další otázka pro hráče – každý má vlastní zamíchaný balík, opakuje se až po vyčerpání. */
  function nextQuestion(g, p) {
    if (!p.snow.queue.length) p.snow.queue = shuffled(g.snow.pool.map((q) => q.id));
    const id = p.snow.queue.shift();
    const q = g.snow.pool.find((x) => x.id === id);
    p.snow.q = { id, at: now() };
    return publicQuestion(q);
  }

  const solutionText = (q) => {
    if (isMath(q.type)) return mathSolutionText(q) || null;
    if (isMore(q.type)) return moreSolutionText(q) || null;
    if (q.options?.length) return q.options.filter((o) => o.correct).map((o) => o.text).join(', ') || null;
    if (q.accepted?.length) return q.accepted[0];
    if (q.items) return q.items.join(' → ');
    return null;
  };

  /** Stojí hráč u vlastní vlajky (u základny, nebo tam, kde vlajka leží na zemi)? */
  function nearOwnFlag(g, p, body) {
    const f = g.snow.ctf && g.teams ? g.snow.flags[p.team] : null;
    if (!f) return false;
    const near = (x, z) => Math.hypot(body.x - x, body.z - z) < FLAG_GUARD_R;
    return near(f.hx, f.hz) || (!f.carrier && near(f.x, f.z));
  }

  const snowHandlers = {
    // Klient posílá polohu ~10× za sekundu; server ji jen ověří (rychlost, překážky).
    'snow:move': (g, p, data) => {
      const body = bodyOf(g, p);
      const t = now();
      if (!body || g.phase !== 'play' || body.frozenUntil > t) return;
      // Víc než ~25 zpráv za sekundu od jednoho hráče je zbytečných (nebo zlomyslných) – přebytečné se zahodí.
      if (t - (body.lastMsg || 0) < 40) return;
      body.lastMsg = t;
      const x = Number(data?.x), z = Number(data?.z), r = Number(data?.r);
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      // Úhyb dovolí krátce rychlejší pohyb, ledová koule zpomalí.
      const factor = body.dashUntil > t - 150 ? DASH_SPEED : body.slowUntil > t ? SLOW_FACTOR : 1;
      const maxStep = SPEED * factor * Math.min(1, (t - body.lastMove) / 1000) * 1.5 + 0.4;
      let dx = x - body.x, dz = z - body.z;
      const d = Math.hypot(dx, dz);
      if (d > maxStep) { dx *= maxStep / d; dz *= maxStep / d; }
      if (d > 0.3) body.readingUntil = 0; // kdo se rozběhne, už neodpovídá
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
      body.readingUntil = 0;
      const yaw = Number.isFinite(Number(data?.r)) ? Number(data.r) : body.r;
      // Speciální koule (za sérii správných odpovědí) – použije se jen ta, kterou hráč opravdu má.
      const kind = data?.power && p.snow.power ? p.snow.power : null;
      if (kind) p.snow.power = null;
      for (const off of kind === 'triple' ? [-0.17, 0, 0.17] : [0]) {
        const [vx, vy, vz] = ballVelocity(yaw + off, data?.p);
        const id = g.snow.nextBall++;
        const x0 = body.x + Math.sin(yaw + off) * 0.5, z0 = body.z + Math.cos(yaw + off) * 0.5;
        const ball = { id, by: p, at: t, x: x0, y: 1.0, z: z0, x0: body.x, z0: body.z, vx, vy, vz, kind: kind === 'triple' ? null : kind };
        g.snow.balls.set(id, ball);
        toAll(g, 'snow:b', { id, by: p.snow.n, x: +x0.toFixed(2), y: ball.y, z: +z0.toFixed(2), vx: +vx.toFixed(3), vy: +vy.toFixed(3), vz: +vz.toFixed(3), kind: ball.kind });
      }
      ack?.({ ok: true, ammo: p.snow.ammo, power: p.snow.power });
      broadcastSoon(g);
    },
    // Úhyb: krátký rychlý skok, pak chvíli nejde znovu.
    'snow:dash': (g, p, data, ack) => {
      const body = bodyOf(g, p);
      const t = now();
      if (!body || g.phase !== 'play' || body.frozenUntil > t || t - (p.snow.lastDash || 0) < DASH_COOLDOWN) return ack?.({ ok: false });
      // Nosič vlajky nemůže uhýbat – musí ho chránit tým.
      if (g.snow.ctf && g.snow.flags.some((f) => f.carrier === p.id)) return ack?.({ ok: false, flag: true });
      p.snow.lastDash = t;
      body.dashUntil = t + DASH_MS;
      ack?.({ ok: true, ms: DASH_MS, cooldown: DASH_COOLDOWN });
    },
    'snow:question': (g, p, data, ack) => {
      if (g.phase !== 'play') return ack?.({ error: 'Hra neběží' });
      const wait = p.snow.waitUntil - now();
      if (wait > 0) return ack?.({ wait });
      const body = bodyOf(g, p);
      if (body && nearOwnFlag(g, p, body)) return ack?.({ nearFlag: true, r: FLAG_GUARD_R });
      // Ochrana při odpovídání – ne pro nosiče vlajky (jinak by se s ní dalo „schovat“ do otázky).
      if (body && body.frozenUntil <= now() && !(g.snow.ctf && g.snow.flags.some((f) => f.carrier === p.id))) body.readingUntil = now() + READ_SHIELD_MS;
      ack?.({ question: nextQuestion(g, p) });
    },
    'snow:answer': (g, p, data, ack) => {
      const cur = p.snow.q;
      const q = cur && g.snow.pool.find((x) => x.id === cur.id);
      if (!q || g.phase !== 'play' || data?.id !== cur.id) return ack?.({ error: 'Otázka už neplatí' });
      const answer = sanitizeAnswer(q, data.answer);
      if (answer == null || (Array.isArray(answer) && !answer.length)) return ack?.({ error: 'Neplatná odpověď' });
      p.snow.q = null;
      const rb = bodyOf(g, p);
      if (rb) rb.readingUntil = 0;
      const ev = evaluate(q, answer);
      const correct = Boolean(ev?.correct);
      if (!p.answers[q.id]) p.answers[q.id] = { answer, correct, points: 0, at: now() - cur.at };
      if (correct) {
        p.snow.correct++;
        g.snow.totals.correct++;
        p.snow.ammo = Math.min(g.snow.maxAmmo, p.snow.ammo + g.snow.perAnswer);
        // Série správných odpovědí = speciální koule (jedna v zásobě).
        p.snow.streak = (p.snow.streak || 0) + 1;
        if (p.snow.streak % STREAK_POWER === 0 && !p.snow.power) {
          const kinds = Object.keys(POWERS);
          p.snow.power = kinds[Math.floor(Math.random() * kinds.length)];
          p.snow.newPower = true;
        }
      } else {
        p.snow.streak = 0;
        p.snow.wrong++;
        p.snow.waitUntil = now() + WRONG_WAIT;
      }
      const gained = p.snow.newPower ? p.snow.power : null;
      p.snow.newPower = false;
      ack?.({ correct, ammo: p.snow.ammo, wait: correct ? 0 : WRONG_WAIT, solution: correct ? null : solutionText(q), power: p.snow.power, gained, streak: p.snow.streak });
      broadcastSoon(g);
    },
    // Hráč zavřel otázky (zpět do hry) – ochrana končí hned.
    'snow:read': (g, p) => { const body = bodyOf(g, p); if (body) body.readingUntil = 0; },
    // Klient po načtení 3D scény požádá o seznam hráčů (jména, avatary, týmy).
    'snow:hello': (g, p, data, ack) => ack?.({ roster: roster(g) }),
    'host:snowHello': (g, p, data, ack) => ack?.({ roster: roster(g) }),
    // Učitel může vlajky zapnout/vypnout ještě v čekárně (před startem hry).
    'host:snowCtf': (g, p, on, ack) => {
      if (g.phase !== 'lobby' || !g.teams) return ack?.({ ok: false });
      setCtf(g, on);
      ack?.({ ok: true, ctf: g.snow.ctf });
      broadcast(g);
    },
    'host:snowBalls': (g, p, balls, ack) => {
      if (g.phase !== 'lobby') return ack?.({ ok: false });
      setBalls(g, balls);
      ack?.({ ok: true, perAnswer: g.snow.perAnswer });
      broadcast(g);
    },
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
      endsAt: s.endsAt, minutes: s.minutes, arena: s.arena, arenaLabel: getArena(s.arena).label, teamScore: s.teamScore, top, totals: s.totals, poolSize: s.pool.length, ctf: s.ctf, perAnswer: s.perAnswer,
      scholar: scholar?.snow.correct ? { nick: scholar.nick, avatar: scholar.avatar, correct: scholar.snow.correct } : null,
    };
  }

  function snowPlayerInfo(g, p) {
    const s = g.snow;
    const body = s.bodies.get(p.id);
    return {
      n: p.snow?.n ?? null, endsAt: s.endsAt, arena: s.arena, ctf: s.ctf, caps: p.snow?.caps ?? 0, ammo: p.snow?.ammo ?? START_AMMO, maxAmmo: s.maxAmmo, perAnswer: s.perAnswer,
      hp: body?.hp ?? MAX_HP, maxHp: MAX_HP, hits: p.snow?.hits ?? 0, freezes: p.snow?.freezes ?? 0,
      correct: p.snow?.correct ?? 0, wrong: p.snow?.wrong ?? 0, power: p.snow?.power ?? null, streak: p.snow?.streak ?? 0, streakNeed: STREAK_POWER,
      // Všichni proti všem: vlastní pořadí mezi hráči (při shodě bodů sdílené místo).
      rank: g.teams ? null : 1 + [...g.players.values()].filter((o) => !o.kicked && o.snow && o.score > p.score).length,
      players: g.teams ? null : [...g.players.values()].filter((o) => !o.kicked && o.snow).length,
    };
  }

  return { snowSetup, snowStart, snowResume, snowStop, snowSpawn, snowHostInfo, snowPlayerInfo, snowHandlers };
}
