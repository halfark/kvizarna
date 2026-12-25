// Procvičovací hry bez projektoru: 🎣 rybaření a ☕ kavárna. Žáci odpovídají na otázky z balíku
// (stejně jako v koulované) a za správné odpovědi postupují ve hře. Server hlídá pravidla i body.
import { publicQuestion } from './questions.js';
import { evaluate, sanitizeAnswer } from './grading.js';
import { MATH_TYPES, isMath, mathSolutionText } from '../public/js/mathq.js';
import { MORE_SCORED, isMore, moreSolutionText, moreAnswerText } from '../public/js/moreq.js';
import {
  WATERS, FISH, TRASH, TRASH_PTS, TRASH_CHANCE, CONDITIONS, CAST_STEPS, STRIKE_WINDOW,
  INGREDIENTS, MENU, UPGRADES, SABOTAGE, CAFE, CAFE_TARGETS,
} from '../public/js/minigame-data.js';

const TYPES = new Set(['choice', 'truefalse', 'text', 'order', 'match', 'pin', 'reveal', ...MATH_TYPES, ...MORE_SCORED]);
export const MINI_KINDS = ['fish', 'cafe'];
const WRONG_WAIT = 3000;  // po špatné odpovědi chvíli počkat (hádání se nevyplatí)
const FEED = 12;
const now = () => Date.now();
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffled = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const weighted = (list) => {
  let r = Math.random() * list.reduce((s, x) => s + x.w, 0);
  for (const x of list) if ((r -= x.w) < 0) return x;
  return list[0];
};
const solutionText = (q) => {
  if (isMath(q.type)) return mathSolutionText(q) || null;
  if (isMore(q.type)) return moreSolutionText(q) || null;
  if (q.options?.length) return q.options.filter((o) => o.correct).map((o) => o.text).join(', ') || null;
  if (q.accepted?.length) return q.accepted[0];
  if (q.items) return q.items.join(' → ');
  return null;
};

/** Otázky, na které jde odpovědět jen na mobilním zařízení (bez projektoru). */
export const practicePool = (questions) => questions.filter((q) => TYPES.has(q.type)
  && (q.type !== 'reveal' || q.options?.length) && (!['pin', 'label'].includes(q.type) || q.media?.url));

export function createMinigames({ broadcast, broadcastSoon, end }) {
  const players = (g) => [...g.players.values()].filter((p) => !p.kicked && p.mini);
  const feed = (g, item) => { g.mini.feed.unshift({ ...item, at: now() }); g.mini.feed.length = Math.min(g.mini.feed.length, FEED); };

  /* ---------- 🎣 Rybaření ---------- */
  const fish = {
    setup: () => ({ waters: Object.fromEntries(Object.keys(WATERS).map((w) => [w, { cond: null, until: 0, next: now() + rnd(20000, 40000) }])), record: null }),
    init: () => ({ water: null, cast: 0, state: 'idle', biteAt: 0, biteUntil: 0, catches: 0, trash: 0, best: null, last: null }),
    cond: (g, p) => CONDITIONS[g.mini.waters[p.mini.water]?.cond] || {},
    need: (g, p) => CAST_STEPS + (fish.cond(g, p).cast || 0),
    canAsk(g, p) {
      if (!p.mini.water) return 'pickWater';
      if (p.mini.state === 'waiting') return 'waiting';
      return null;
    },
    onCorrect(g, p) {
      const m = p.mini;
      m.cast++;
      m.last = null;
      if (m.cast >= fish.need(g, p)) fish.castLine(g, p);
      return {};
    },
    castLine(g, p, extra = 0) {
      const m = p.mini, c = fish.cond(g, p);
      m.state = 'waiting';
      m.biteAt = now() + extra + rnd(1500, 4500) * (c.bite || 1);
      m.biteUntil = m.biteAt + STRIKE_WINDOW * (c.window || 1);
      clearTimeout(m.timer);
      const at = m.biteAt;
      // Nezasekl včas – ryba utekla.
      m.timer = setTimeout(() => { if (m.state === 'waiting' && m.biteAt === at) { fish.lost(g, p, 'miss'); broadcastSoon(g); } }, m.biteUntil - now() + 300);
    },
    // Ryba utekla / zasekl moc brzy: nahození se o krok vrátí (stačí jedna správná odpověď).
    lost(g, p, type) {
      const m = p.mini;
      clearTimeout(m.timer);
      m.state = 'idle';
      m.cast = Math.max(0, fish.need(g, p) - 1);
      m.last = { type };
    },
    act(g, p, data) {
      const m = p.mini;
      if (data?.a === 'water') {
        if (!WATERS[data.w]) return { error: 'bad' };
        clearTimeout(m.timer);
        Object.assign(m, { water: data.w, cast: 0, state: 'idle', last: null });
        return { ok: true };
      }
      if (data?.a !== 'strike' || m.state !== 'waiting') return { error: 'bad' };
      const t = now();
      if (t < m.biteAt) { fish.lost(g, p, 'early'); return { ok: true, result: 'early' }; }
      if (t > m.biteUntil) { fish.lost(g, p, 'miss'); return { ok: true, result: 'miss' }; }
      clearTimeout(m.timer);
      const c = fish.cond(g, p);
      let caught;
      if (Math.random() < TRASH_CHANCE + (c.trash || 0)) {
        const it = shuffled(TRASH.filter((x) => !x.water || x.water === m.water))[0];
        caught = { type: 'trash', id: it.id, pts: TRASH_PTS, water: m.water };
        m.trash++;
      } else {
        const sp = weighted(FISH[m.water]);
        const cm = Math.round(sp.min + (sp.max - sp.min) * Math.random() ** 1.7);
        const pts = Math.round(sp.pts * (0.6 + 0.8 * (cm - sp.min) / (sp.max - sp.min)));
        caught = { type: 'catch', id: sp.id, cm, pts, water: m.water };
        m.catches++;
        if (!m.best || pts > m.best.pts) m.best = { id: sp.id, cm, pts, water: m.water };
        if (!g.mini.record || pts > g.mini.record.pts) g.mini.record = { id: sp.id, cm, pts, water: m.water, nick: p.nick, avatar: p.avatar };
      }
      p.score += caught.pts;
      Object.assign(m, { state: 'idle', cast: 0, last: caught });
      feed(g, { t: caught.type, nick: p.nick, id: caught.id, cm: caught.cm, pts: caught.pts, w: m.water });
      return { ok: true, result: caught };
    },
    tick(g) {
      let changed = false;
      const t = now();
      for (const [w, st] of Object.entries(g.mini.waters)) {
        if (st.cond && t > st.until) { Object.assign(st, { cond: null, next: t + rnd(25000, 50000) }); changed = true; }
        else if (!st.cond && t > st.next) {
          const opts = Object.entries(CONDITIONS).filter(([, c]) => c.waters.includes(w));
          st.cond = opts[Math.floor(Math.random() * opts.length)][0];
          st.until = t + rnd(25000, 40000);
          feed(g, { t: 'cond', w, id: st.cond });
          changed = true;
        }
      }
      return changed;
    },
    stop(g) { for (const p of players(g)) clearTimeout(p.mini.timer); },
    resume(g) { for (const p of players(g)) if (p.mini.state === 'waiting') fish.castLine(g, p, 5000); },
    playerInfo(g, p) {
      const m = p.mini;
      return { water: m.water, cast: m.cast, need: m.water ? fish.need(g, p) : CAST_STEPS, state: m.state, biteAt: m.biteAt, biteUntil: m.biteUntil,
        catches: m.catches, trash: m.trash, best: m.best, last: m.last,
        conds: Object.fromEntries(Object.entries(g.mini.waters).map(([w, st]) => [w, st.cond])) };
    },
    hostInfo(g) {
      const anglers = (w) => players(g).filter((p) => p.mini.water === w).length;
      return { waters: Object.fromEntries(Object.entries(g.mini.waters).map(([w, st]) => [w, { cond: st.cond, until: st.cond ? st.until : null, anglers: anglers(w) }])), record: g.mini.record };
    },
    stats: (m) => ({ catches: m.catches, trash: m.trash, best: m.best }),
  };

  /* ---------- ☕ Kavárna ---------- */
  const menuIds = Object.keys(MENU);
  const cafe = {
    setup: (opts) => ({
      limit: opts.limit === 'money' ? 'money' : 'time',
      target: CAFE_TARGETS.includes(Number(opts.target)) ? Number(opts.target) : 500,
      sabotage: opts.sabotage !== false,
      nextOrder: 1,
    }),
    init(g, p) {
      p.score = CAFE.startCoins;
      const m = { inv: {}, up: { machine: 0, fridge: 0, counter: 0, guard: 0 }, orders: [], closedUntil: 0, reviewUntil: 0, immuneUntil: 0, sabAt: 0, served: 0, earned: 0, notice: null };
      cafe.fill(g, m);
      return m;
    },
    cap: (m) => CAFE.fridge + 4 * m.up.fridge,
    slots: (m) => CAFE.orders + m.up.counter,
    stock: (m) => Object.values(m.inv).reduce((a, b) => a + b, 0),
    fill(g, m) {
      const t = now();
      m.orders = m.orders.filter((o) => o.until > t);
      while (m.orders.length < cafe.slots(m)) {
        // Různé objednávky – stejná položka nejvýš jednou na pultu.
        const free = menuIds.filter((id) => !m.orders.some((o) => o.item === id));
        const item = free[Math.floor(Math.random() * free.length)];
        const cost = MENU[item].needs.reduce((s, i) => s + INGREDIENTS[i].price, 0);
        m.orders.push({ id: g.mini.nextOrder++, item, pay: Math.round(cost * CAFE.margin + rnd(1, 4)), until: t + rnd(...CAFE.orderMs) });
      }
    },
    canAsk: () => null,
    onCorrect(g, p) {
      p.score += CAFE.answerCoins;
      cafe.checkTarget(g, p);
      return { coins: CAFE.answerCoins };
    },
    checkTarget(g, p) {
      if (g.mini.limit === 'money' && p.score >= g.mini.target && g.phase === 'play') {
        feed(g, { t: 'win', nick: p.nick, pts: p.score });
        setTimeout(() => g.phase === 'play' && end(g), 600);
      }
    },
    act(g, p, data) {
      const m = p.mini, t = now();
      switch (data?.a) {
        case 'buy': {
          const ing = INGREDIENTS[data.ing];
          if (!ing) return { error: 'bad' };
          if (p.score < ing.price) return { error: 'money' };
          if (cafe.stock(m) >= cafe.cap(m)) return { error: 'full' };
          p.score -= ing.price;
          m.inv[data.ing] = (m.inv[data.ing] || 0) + 1;
          return { ok: true };
        }
        case 'serve': {
          const o = m.orders.find((x) => x.id === data.id);
          if (!o || o.until <= t) return { error: 'gone' };
          if (m.closedUntil > t) return { error: 'closed' };
          const needs = MENU[o.item].needs;
          if (needs.some((i) => !m.inv[i])) return { error: 'missing' };
          for (const i of needs) m.inv[i]--;
          const pay = Math.round(o.pay * (1 + 0.25 * m.up.machine) * (m.reviewUntil > t ? 0.5 : 1));
          p.score += pay;
          m.served++;
          m.earned += pay;
          m.orders = m.orders.filter((x) => x !== o);
          cafe.fill(g, m);
          feed(g, { t: 'serve', nick: p.nick, id: o.item, pts: pay });
          cafe.checkTarget(g, p);
          return { ok: true, pay };
        }
        case 'skip': {
          // Host odejde – místo něj přijde jiný (hodí se, když chybí surovina).
          m.orders = m.orders.filter((x) => x.id !== data.id);
          cafe.fill(g, m);
          return { ok: true };
        }
        case 'upgrade': {
          const u = UPGRADES[data.u];
          if (!u) return { error: 'bad' };
          const lvl = m.up[data.u];
          if (lvl >= u.max) return { error: 'max' };
          const cost = u.cost[u.stack ? 0 : lvl];
          if (p.score < cost) return { error: 'money' };
          p.score -= cost;
          m.up[data.u]++;
          if (data.u === 'counter') cafe.fill(g, m);
          if (!u.stack) feed(g, { t: 'up', nick: p.nick, id: data.u, lvl: m.up[data.u] });
          return { ok: true };
        }
        case 'sabotage': {
          const k = SABOTAGE[data.k];
          const target = g.players.get(data.target);
          if (!g.mini.sabotage || !k || !target?.mini || target === p || target.kicked) return { error: 'bad' };
          if (t - m.sabAt < CAFE.sabCooldown) return { error: 'cooldown', wait: CAFE.sabCooldown - (t - m.sabAt) };
          if (target.mini.immuneUntil > t) return { error: 'immune' };
          if (p.score < k.cost) return { error: 'money' };
          p.score -= k.cost;
          m.sabAt = t;
          const tm = target.mini;
          tm.immuneUntil = t + CAFE.sabImmune;
          if (tm.up.guard > 0) {
            tm.up.guard--;
            tm.notice = { k: 'blocked', from: p.nick, at: t };
            feed(g, { t: 'block', nick: target.nick, by: p.nick, id: data.k });
            return { ok: true, blocked: true };
          }
          if (data.k === 'inspection') tm.closedUntil = t + k.ms;
          if (data.k === 'review') tm.reviewUntil = t + k.ms;
          if (data.k === 'saltsugar') {
            for (let n = 0; n < 3; n++) {
              const have = Object.keys(tm.inv).filter((i) => tm.inv[i] > 0);
              if (!have.length) break;
              tm.inv[have[Math.floor(Math.random() * have.length)]]--;
            }
          }
          tm.notice = { k: data.k, from: p.nick, at: t };
          feed(g, { t: 'sab', nick: p.nick, target: target.nick, id: data.k });
          return { ok: true };
        }
        default: return { error: 'bad' };
      }
    },
    tick(g) {
      let changed = false;
      const t = now();
      for (const p of players(g)) {
        if (p.mini.orders.some((o) => o.until <= t)) { cafe.fill(g, p.mini); changed = true; }
      }
      return changed;
    },
    stop() {},
    playerInfo(g, p) {
      const m = p.mini, t = now();
      return {
        coins: p.score, inv: m.inv, cap: cafe.cap(m), orders: m.orders, up: m.up, served: m.served,
        closedUntil: m.closedUntil > t ? m.closedUntil : 0, reviewUntil: m.reviewUntil > t ? m.reviewUntil : 0, immuneUntil: m.immuneUntil > t ? m.immuneUntil : 0,
        sabReadyAt: m.sabAt + CAFE.sabCooldown, sabotage: g.mini.sabotage, notice: m.notice, limit: g.mini.limit, target: g.mini.target,
        rivals: g.mini.sabotage ? players(g).filter((o) => o !== p).map((o) => ({ id: o.id, nick: o.nick, avatar: o.avatar, coins: o.score, immune: o.mini.immuneUntil > t, guard: o.mini.up.guard > 0 })) : null,
      };
    },
    hostInfo: (g) => ({ limit: g.mini.limit, target: g.mini.target, sabotage: g.mini.sabotage }),
    stats: (m) => ({ served: m.served, earned: m.earned }),
  };

  const KINDS = { fish, cafe };
  const kindOf = (g) => KINDS[g.mini.kind];

  /** Připraví hru: balík otázek ze všech vybraných sad. Vrací text chyby, nebo null. */
  function miniSetup(g, opts = {}) {
    const pool = practicePool(g.quiz.questions);
    if (!pool.length) return 'Vybrané kvízy neobsahují otázky, které jde použít v procvičovací hře (výběr odpovědi, pravda/nepravda, napsaná odpověď, seřazení, spojování, špendlík).';
    const kind = KINDS[g.mode];
    const own = kind.setup(opts);
    // Peněžní limit: hra skončí, až někdo vydělá cílovou částku (pojistka: nejvýš 30 minut).
    const minutes = own.limit === 'money' ? 30 : Math.min(20, Math.max(2, Number(opts.minutes) || 5));
    g.mini = { kind: g.mode, pool, minutes, endsAt: null, feed: [], loop: null, totals: { correct: 0, wrong: 0 }, ...own };
    g.scored = true;
    return null;
  }

  function miniSpawn(g, p) {
    if (p.mini) return;
    p.mini = { correct: 0, wrong: 0, queue: [], q: null, waitUntil: 0, ...kindOf(g).init(g, p) };
  }

  function miniStart(g) {
    g.phase = 'play';
    g.mini.endsAt = now() + g.mini.minutes * 60_000;
    for (const p of g.players.values()) if (!p.kicked && !p.needsNick) miniSpawn(g, p);
    run(g);
    broadcast(g);
  }
  function run(g) {
    g.mini.loop = setInterval(() => { if (kindOf(g).tick(g)) broadcastSoon(g); }, 1000);
    clearTimeout(g.timer);
    g.timer = setTimeout(() => end(g), Math.max(0, g.mini.endsAt - now()));
  }
  /** Pokračování po restartu serveru: kdo měl nahozeno, tomu ryba zabere znovu (až se telefon stihne připojit). */
  function miniResume(g) {
    kindOf(g).resume?.(g);
    run(g);
  }

  function miniStop(g) {
    clearInterval(g.mini.loop);
    g.mini.loop = null;
    kindOf(g).stop(g);
  }

  function nextQuestion(g, p) {
    if (!p.mini.queue.length) p.mini.queue = shuffled(g.mini.pool.map((q) => q.id));
    const id = p.mini.queue.shift();
    p.mini.q = { id, at: now() };
    return publicQuestion(g.mini.pool.find((x) => x.id === id));
  }

  const miniHandlers = {
    'mg:question': (g, p, data, ack) => {
      if (g.phase !== 'play') return ack?.({ error: 'Hra neběží' });
      const wait = p.mini.waitUntil - now();
      if (wait > 0) return ack?.({ wait });
      const blocked = kindOf(g).canAsk(g, p);
      if (blocked) return ack?.({ blocked });
      ack?.({ question: nextQuestion(g, p) });
    },
    'mg:answer': (g, p, data, ack) => {
      const cur = p.mini.q;
      const q = cur && g.mini.pool.find((x) => x.id === cur.id);
      if (!q || g.phase !== 'play' || data?.id !== cur.id) return ack?.({ error: 'Otázka už neplatí' });
      const answer = sanitizeAnswer(q, data.answer);
      if (answer == null || (Array.isArray(answer) && !answer.length)) return ack?.({ error: 'Neplatná odpověď' });
      p.mini.q = null;
      const correct = Boolean(evaluate(q, answer)?.correct);
      if (!p.answers[q.id]) p.answers[q.id] = { answer, correct, points: 0, at: now() - cur.at };
      let extra = {};
      if (correct) { p.mini.correct++; g.mini.totals.correct++; extra = kindOf(g).onCorrect(g, p); }
      else { p.mini.wrong++; g.mini.totals.wrong++; p.mini.waitUntil = now() + WRONG_WAIT; }
      ack?.({ correct, wait: correct ? 0 : WRONG_WAIT, solution: correct ? null : solutionText(q), ...extra });
      broadcastSoon(g);
    },
    'mg:act': (g, p, data, ack) => {
      if (g.phase !== 'play') return ack?.({ error: 'Hra neběží' });
      const res = kindOf(g).act(g, p, data);
      ack?.(res);
      if (res?.ok) broadcastSoon(g);
    },
    'host:mgTime': (g, p, minutes) => {
      if (g.phase !== 'play') return;
      const add = Math.min(5, Math.max(-5, Number(minutes) || 1)) * 60_000;
      g.mini.endsAt = Math.max(now() + 10_000, g.mini.endsAt + add);
      clearTimeout(g.timer);
      g.timer = setTimeout(() => end(g), g.mini.endsAt - now());
      broadcast(g);
    },
  };

  function miniHostInfo(g) {
    const top = players(g).sort((a, b) => b.score - a.score || b.mini.correct - a.mini.correct).slice(0, 10)
      .map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, score: p.score, correct: p.mini.correct }));
    return { kind: g.mini.kind, endsAt: g.mini.endsAt, minutes: g.mini.minutes, feed: g.mini.feed, top, poolSize: g.mini.pool.length, totals: g.mini.totals, ...kindOf(g).hostInfo(g) };
  }

  function miniPlayerInfo(g, p) {
    const base = { kind: g.mini.kind, endsAt: g.mini.endsAt };
    if (!p.mini) return base;
    const all = players(g);
    return { ...base, correct: p.mini.correct, wrong: p.mini.wrong, waitUntil: p.mini.waitUntil,
      rank: 1 + all.filter((o) => o.score > p.score).length, players: all.length, ...kindOf(g).playerInfo(g, p) };
  }

  const miniStats = (g, p) => (p.mini ? { correct: p.mini.correct, wrong: p.mini.wrong, ...kindOf(g).stats(p.mini) } : undefined);

  return { miniSetup, miniStart, miniResume, miniStop, miniSpawn, miniHostInfo, miniPlayerInfo, miniHandlers, miniStats };
}
