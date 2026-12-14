// Hudba a zvuky projektoru: skladby popsané v /audio/zvuky.json, každá rozdělená na úseky (zvukový „sprite“).
// Hudba jsou úseky přehrávané ve smyčce (nebo jednou), efekty krátké úseky. Když soubory chybí, projektor běží potichu.
//
// zvuky.json: { "tracks": [ { "id": "morning", "label": "The Morning Lead", "file": "hudba.mp3", "bpm": 120,
//   "sprites": { "lobby": { "start": 0, "end": 16, "loop": true }, … } }, … ] }  (starší tvar bez "tracks" = jedna skladba)
// Hudba: lobby, question_normal, question_hard, final_sprint, leaderboard (smyčky), podium_outro (jednou).
// Efekty: tick, tickLast, timeUp, reveal, join, scoreTick, swoosh, fanfare – úsek v souboru má přednost,
// jinak se zahraje krátký syntetizovaný zvuk. Časy v sekundách; "bpm" a "beatsPerBar" = přechody na začátku taktu.

const STORE = 'kvz:audio';
const BASE = '/audio/';
const DEFAULTS = { music: true, sfx: true, musicVolume: 0.6, sfxVolume: 0.9, track: null };

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}');
    // Dřívější společná hlasitost → výchozí pro obě nové.
    if (s.volume != null && s.musicVolume == null) { s.musicVolume = s.volume * 0.75; s.sfxVolume = Math.min(1, s.volume * 1.1); }
    delete s.volume;
    return { ...DEFAULTS, ...s };
  } catch { return { ...DEFAULTS }; }
}
export const settings = load();

let ctx = null;
let master = null;
let musicGain = null;   // hlasitost hudby (nastavení)
let duckGain = null;    // ztlumení hudby při ukázce odpovědí
let sfxGain = null;     // hlasitost efektů (nastavení)
let buffer = null;
let sprites = {};
let barLen = 0;      // délka taktu v s (z bpm v zvuky.json) – přechody hudby padnou na začátek taktu
let loops = new Map(); // název smyčky -> buffer s prolnutým koncem do začátku (bez cvaknutí na švu)
let index = null;          // seznam skladeb ze zvuky.json
let indexLoading = null;
const decoded = new Map(); // id skladby -> { buffer, sprites, loops, barLen } (přepínání bez opětovného stahování)
let activeId = null;
let loadToken = 0;
let loadState = 'missing';
let unlocked = false;
let wanted = null;   // jaká hudba má hrát: název úseku, nebo seznam náhradních názvů
let current = null;  // { kind, src, gain }
const listeners = new Set();

export const onUnlockChange = (fn) => listeners.add(fn);
export const isUnlocked = () => unlocked;
/** 'ok' | 'loading' | 'missing' – pro nastavení na projektoru. */
export const status = () => loadState;
/** Je v souboru daný úsek (např. efekt „tick“)? */
export const has = (name) => Boolean(sprites[name]);

export function saveSettings() {
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch {}
  applyVolume();
  if (unlocked && index && trackId() !== activeId) return loadTrack(); // jiná skladba – načte se a začne hrát
  if (!settings.music) stopMusic();
  else if (wanted) startMusic(wanted);
}

/** Seznam skladeb pro výběr v nastavení: [{ id, label }]. */
export async function trackList() {
  await loadIndex();
  return (index || []).map((t) => ({ id: t.id, label: t.label || t.id }));
}
/** Vybraná skladba (když uložená volba v souboru není, první). */
const trackId = () => (index?.find((t) => t.id === settings.track) || index?.[0])?.id ?? null;

function loadIndex() {
  if (!indexLoading) {
    indexLoading = fetch(`${BASE}zvuky.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((map) => {
      if (map?.tracks) index = map.tracks;
      else if (map?.sprites) index = [{ id: 'hudba', label: map.label || 'Hudba', ...map }];
    }).catch(() => {});
  }
  return indexLoading;
}

function applyVolume() {
  if (!ctx) return;
  const t = ctx.currentTime;
  musicGain.gain.setTargetAtTime(settings.musicVolume, t, 0.05);
  sfxGain.gain.setTargetAtTime(settings.sfx ? settings.sfxVolume : 0, t, 0.05);
}

/** Načte (nebo z paměti vezme) vybranou skladbu a přepne na ni hudbu. */
async function loadTrack() {
  const my = ++loadToken;
  await loadIndex();
  const id = trackId();
  if (!id) { loadState = 'missing'; return; }
  if (!decoded.has(id)) {
    loadState = 'loading';
    try {
      const t = index.find((x) => x.id === id);
      const data = await fetch(BASE + (t.file || 'zvuky.ogg')).then((r) => (r.ok ? r.arrayBuffer() : null));
      if (!data) throw new Error(`soubor ${t.file} chybí`);
      const buf = await ctx.decodeAudioData(data);
      const sp = structuredClone(t.sprites || {});
      const lp = new Map();
      for (const [name, s] of Object.entries(sp)) {
        s.end = Math.min(s.end, buf.duration);
        if (s.loop) lp.set(name, seamlessLoop(buf, s));
      }
      decoded.set(id, { buffer: buf, sprites: sp, loops: lp, barLen: t.bpm ? (60 / t.bpm) * (t.beatsPerBar || 4) : 0 });
    } catch (e) {
      console.warn('Hudbu se nepodařilo načíst:', e);
      if (my === loadToken) loadState = buffer ? 'ok' : 'missing';
      return;
    }
  }
  if (my !== loadToken) return; // mezitím vybrána jiná skladba
  const t = decoded.get(id);
  stopMusic(0.4);
  ({ buffer, sprites, loops, barLen } = t);
  activeId = id;
  loadState = 'ok';
  if (wanted && settings.music) startMusic(wanted);
}

/** Prohlížeč pustí zvuk až po kliknutí – volá se z libovolného kliknutí / klávesy. */
export async function unlock() {
  if (unlocked) return;
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      // Omezovač na výstupu: hlasité efekty přes hudbu nepřebudí reproduktor projektoru.
      master = ctx.createDynamicsCompressor();
      master.threshold.value = -6;
      master.knee.value = 6;
      master.ratio.value = 12;
      master.attack.value = 0.003;
      master.release.value = 0.2;
      master.connect(ctx.destination);
      duckGain = ctx.createGain();
      duckGain.connect(master);
      musicGain = ctx.createGain();
      musicGain.connect(duckGain);
      // Efekty jsou syntetizované tišeji než nahraná hudba – zesílíme je, ať jsou nad hudbou slyšet.
      const sfxBoost = ctx.createGain();
      sfxBoost.gain.value = 2.5;
      sfxBoost.connect(master);
      sfxGain = ctx.createGain();
      sfxGain.connect(sfxBoost);
      applyVolume();
    }
    await ctx.resume();
    unlocked = ctx.state === 'running';
  } catch { unlocked = false; }
  if (!unlocked) return;
  listeners.forEach((fn) => fn(true));
  loadTrack();
}

/**
 * Smyčka bez cvaknutí: posledních 40 ms úseku se prolne do začátku a smyčka je o ně kratší.
 * Konec pak plynule navazuje na začátek, i když skladba na hranici úseku „skáče“.
 */
function seamlessLoop(buffer, sp) {
  const sr = buffer.sampleRate;
  const a = Math.round(sp.start * sr);
  const len = Math.round((sp.end - sp.start) * sr);
  const fade = Math.min(Math.round(0.04 * sr), Math.floor(len / 4));
  const out = ctx.createBuffer(buffer.numberOfChannels, len - fade, sr);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c).subarray(a, a + len);
    const dst = out.getChannelData(c);
    dst.set(src.subarray(0, len - fade));
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      dst[i] = src[i] * Math.sin(w * Math.PI / 2) + src[len - fade + i] * Math.cos(w * Math.PI / 2);
    }
  }
  return out;
}

/* ---------- Hudba: smyčky, přepínání na začátku taktu ---------- */
/** kind = název úseku nebo seznam náhradních (hraje první, který v souboru je), null = ticho. */
export function setMusic(kind) {
  wanted = kind;
  if (!kind || !settings.music) return stopMusic();
  startMusic(kind);
}
const pickSprite = (kind) => [].concat(kind).find((k) => sprites[k]);

/** Ztlumení hudby (např. při ukázce správných odpovědí). */
export function duck(on) {
  if (!ctx) return;
  duckGain.gain.setTargetAtTime(on ? 0.3 : 1, ctx.currentTime, on ? 0.15 : 0.4);
}

/** Kdy přepnout: na začátku příštího taktu právě hrající smyčky, aby změna seděla do rytmu (nejvýš o takt později). */
function nextBar() {
  const now = ctx.currentTime + 0.05;
  if (!current?.loopLen || !barLen) return now;
  if (now < current.t0) return current.t0; // předchozí přepnutí ještě nezačalo – nahradíme ho ve stejný okamžik
  const pos = (now - current.t0) % current.loopLen;
  const wait = (barLen - (pos % barLen)) % barLen;
  return wait < 0.08 ? now : now + wait;
}

function stopMusic(fade = 0.5, at = null) {
  const old = current;
  current = null;
  if (!old) return;
  const t = Math.max(at ?? ctx.currentTime, ctx.currentTime);
  old.gain.gain.cancelScheduledValues(ctx.currentTime);
  old.gain.gain.setValueAtTime(old.gain.gain.value, ctx.currentTime);
  old.gain.gain.setValueAtTime(old.gain.gain.value, t);
  old.gain.gain.linearRampToValueAtTime(0, t + fade);
  old.src.stop(t + fade + 0.05);
}

function startMusic(wish) {
  if (!unlocked || !buffer) return;
  const kind = pickSprite(wish);
  if (current?.kind === kind) return; // stejný úsek hraje dál (i dohraný závěr se znovu nespouští)
  const at = nextBar();
  // Starý úsek dohraje do konce taktu a krátce se prolne s novým.
  stopMusic(0.35, at - 0.05);
  if (!kind) return;
  const sp = sprites[kind];
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(gain).connect(musicGain);
  let loopLen = null;
  if (sp.loop) {
    src.buffer = loops.get(kind);
    src.loop = true;
    loopLen = src.buffer.duration;
    src.start(at);
  } else {
    src.buffer = buffer;
    src.start(at, sp.start, sp.end - sp.start);
  }
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.8, at + 0.3);
  current = { kind, src, gain, t0: at, loopLen };
}

/* ---------- Efekty ----------
 Úsek ze souboru, pokud v něm je (tick, reveal…); jinak krátký syntetizovaný zvuk přímo přes Web Audio
 (pár oscilátorů na zlomek sekundy – nezatěžuje počítač, na rozdíl od dřívější „kapely“). */
function play(name, { rate = 1, volume = 1 } = {}) {
  const sp = sprites[name];
  if (!sp) return false;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g).connect(sfxGain);
  src.start(ctx.currentTime + 0.01, sp.start, sp.end - sp.start);
  return true;
}

/** Tón s obálkou: typ vlny, frekvence (případně klouzání), hlasitost, náběh a doznění. */
function tone(freq, at, dur, { type = 'sine', vol = 0.3, to = null, attack = 0.005, out = sfxGain, filter = null } = {}) {
  const t = ctx.currentTime + 0.01 + at;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o.connect(g);
  if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node = node.connect(f); }
  node.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

let noiseBuf = null;
/** Šum přes filtr (činel, šustnutí); sweep = frekvence filtru se posune [od, do]. */
function noise(at, dur, { vol = 0.2, type = 'highpass', freq = 6000, sweep = null, q = 0.8 } = {}) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + 0.01 + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(sweep ? sweep[0] : freq, t);
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep[1], t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(sfxGain);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const N = { C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5, G6: 1568, G4: 392, C4: 261.63, E4: 329.63, A4: 440, F4: 349.23, B4: 493.88, D5: 587.33 };
const ready = () => unlocked && settings.sfx && ctx;

export const sfx = {
  /** Tikání posledních 5 sekund (dřevěný úder); poslední sekunda výš. */
  tick(last) {
    if (!ready() || play(last && sprites.tickLast ? 'tickLast' : 'tick', { rate: last && !sprites.tickLast ? 1.25 : 1 })) return;
    tone(last ? 1760 : 1180, 0, 0.11, { type: 'triangle', vol: 0.8, to: last ? 1400 : 900 });
    noise(0, 0.03, { vol: 0.25, freq: 3000 });
  },
  /** Konec času: dva sestupné tóny. */
  timeUp() {
    if (!ready() || play('timeUp')) return;
    tone(440, 0, 0.28, { type: 'square', vol: 0.32, to: 330, filter: 1800 });
    tone(330, 0.26, 0.45, { type: 'square', vol: 0.32, to: 196, filter: 1500 });
  },
  /** Odhalení správné odpovědi: úder a durový akord s během nahoru. */
  reveal() {
    if (!ready() || play('reveal')) return;
    noise(0, 0.25, { vol: 0.18, freq: 4500 });
    tone(110, 0, 0.25, { vol: 0.5, to: 50 });
    for (const f of [N.C5, N.E5, N.G5]) tone(f, 0.02, 0.9, { type: 'triangle', vol: 0.12 });
    [N.G5, N.C6, N.E6, N.G6].forEach((f, i) => tone(f, 0.08 + i * 0.06, 0.35, { type: 'sine', vol: 0.12 }));
  },
  /** Nový hráč v lobby: bublinkové „pop“ (rychle stoupající tón s cvaknutím). at = zpoždění v s, k = 0…1 výška
      (víc hráčů naráz → každý pop trochu jinak vysoko, ať to zní jako bublinky). */
  join(at = 0, k = 0.5) {
    if (!ready() || play('join')) return;
    const f = 380 + k * 260;
    tone(f, at, 0.09, { type: 'sine', vol: 0.75, to: f * 3.2, attack: 0.002 });
    tone(f * 2, at + 0.012, 0.05, { type: 'triangle', vol: 0.18, to: f * 5 });
    noise(at, 0.018, { vol: 0.18, type: 'bandpass', freq: 2500, q: 1.5 });
  },
  /** Odpočet 3 – 2 – 1 před otázkou: krátké pípnutí; na poslední číslo se rovnou naplánuje vyšší dlouhý tón na start (za goIn sekund). */
  countBeep(goIn = null) {
    if (!ready()) return;
    tone(660, 0, 0.16, { type: 'square', vol: 0.1, filter: 3200 });
    if (goIn != null) tone(990, Math.max(0, goIn), 0.6, { type: 'square', vol: 0.1, filter: 3200 });
  },
  /** Načítání skóre – výška tónu roste s průběhem (0–1). */
  scoreTick(p) {
    if (!ready() || play('scoreTick', { rate: 0.85 + p * 0.6, volume: 0.6 })) return;
    tone(500 + p * 900, 0, 0.06, { type: 'triangle', vol: 0.35 });
  },
  /** Posun hráče v pořadí nahoru: šustnutí a cinknutí. */
  swoosh() {
    if (!ready() || play('swoosh')) return;
    noise(0, 0.32, { vol: 0.45, type: 'bandpass', sweep: [500, 5000], q: 1.2 });
    tone(N.E6, 0.22, 0.2, { vol: 0.3 });
  },
  /** Fanfára na stupních vítězů: tři údery, akord a závěr s činelem. */
  fanfare() {
    if (!ready() || play('fanfare')) return;
    const brass = (f, at, dur, vol = 0.09) => tone(f, at, dur, { type: 'sawtooth', vol, filter: 2400, attack: 0.03 });
    for (const at of [0, 0.15, 0.3]) { brass(N.G4, at, 0.13); brass(N.D5, at, 0.13, 0.06); }
    for (const f of [N.C5, N.E5, N.G5]) brass(f, 0.45, 0.5);
    for (const f of [N.F4, N.A4, N.C5]) brass(f, 1.0, 0.25);
    for (const f of [N.G4, N.B4, N.D5]) brass(f, 1.25, 0.25);
    for (const f of [N.C5, N.E5, N.G5, N.C6]) brass(f, 1.5, 1.6, 0.08);
    noise(1.5, 1.6, { vol: 0.14, freq: 5000 });
    tone(80, 1.5, 0.4, { vol: 0.5, to: 45 });
  },
};

// Efekty se nesmí nikdy shodit stránku – v nejhorším se nezahrají.
for (const k of Object.keys(sfx)) {
  const f = sfx[k];
  sfx[k] = (...args) => { try { f(...args); } catch {} };
}
