// Hudba a zvukové efekty projektoru. Hudbu skládá Tone.js přímo v prohlížeči (žádné cizí nahrávky),
// učitel si může nahrát i vlastní skladbu. Nastavení se pamatuje v prohlížeči projektoru.

const T = window.Tone;
const STORE = 'kvz:audio';

/* ---------- Hudební styly ----------
 Každý styl se při odpovídání hraje jako ~minutová skladba (intro, sloka, refrén, návrat, zlom s gradací),
 takže se během jedné otázky neopakuje dokola. V lobby hraje klidnější verze.
 chords/bass: akordy a basa po taktech, bpm: [lobby, odpovídání], kick: kroky (z 16) bubnu,
 arp: pořadí tónů akordu (3 = kořen o oktávu výš). „Znělka“ má navíc vlastní napsanou melodii. */
const CH = {
  C: ['C4', 'E4', 'G4'], Am: ['A3', 'C4', 'E4'], F: ['F3', 'A3', 'C4'], G: ['G3', 'B3', 'D4'], Em: ['E3', 'G3', 'B3'],
  Dm: ['D4', 'F4', 'A4'], Bb: ['A#3', 'D4', 'F4'], D: ['D4', 'F#4', 'A4'],
};
const ROOT = { C: 'C2', Am: 'A1', F: 'F1', G: 'G1', Em: 'E1', Dm: 'D2', Bb: 'A#1', D: 'D2' };
const bars = (names, melody = []) => names.map((n, i) => ({ chord: CH[n], bass: ROOT[n], melody: melody[i] }));

// Původní kvízová znělka (C dur): melodie po osminách, „.“ = pauza, „-“ = prodloužení předchozího tónu.
const ZNELKA = [
  { drums: 'intro', lead: 'arp', bars: bars(['C', 'G']) },
  { drums: 'full', lead: 'melody', bars: bars(['C', 'Am', 'F', 'G', 'C', 'Am', 'G', 'C'], [
    'E5 . G5 . C6 . G5 .', 'A5 . G5 E5 - . C5 .', 'F5 . A5 . C6 . A5 .', 'G5 - - . D5 E5 F5 D5',
    'E5 . G5 . C6 . E6 .', 'D6 C6 A5 . E5 . G5 .', 'F5 . A5 . G5 . B5 .', 'C6 - - . . . . .']) },
  { drums: 'full', lead: 'melody', bars: bars(['F', 'G', 'Em', 'Am', 'F', 'G', 'Bb', 'G'], [
    'A5 . A5 C6 - A5 G5 .', 'B5 . B5 D6 - B5 G5 .', 'G5 . B5 . E6 - D6 B5', 'C6 - A5 - E5 - . .',
    'A5 C6 F6 C6 A5 C6 F6 C6', 'B5 D6 G6 D6 B5 D6 G6 D6', 'A#5 . D6 . F6 . D6 .', 'G5 . A5 . B5 . D6 .']) },
  { drums: 'drive', lead: 'melody2', bars: bars(['C', 'Am', 'F', 'G', 'C', 'Am', 'G', 'C'], [
    'E5 . G5 . C6 . G5 .', 'A5 . G5 E5 - . C5 .', 'F5 . A5 . C6 . A5 .', 'G5 - - . D5 E5 F5 D5',
    'E5 . G5 . C6 . E6 .', 'D6 C6 A5 . E5 . G5 .', 'F5 . A5 . G5 . B5 .', 'C6 - - . G5 A5 B5 D6']) },
  { drums: 'break', lead: 'melody', bars: bars(['Am', 'F', 'C', 'G', 'Am', 'F', 'D', 'G'], [
    'E5 - - - C5 - - -', 'F5 - - - A5 - - -', 'G5 - - - E5 - - -', 'D5 - - - . . . .',
    'A5 . A5 . A5 . A5 .', 'A5 . A5 . C6 . C6 .', 'D6 . D6 . F#6 . F#6 .', 'G6 - - - . . . .']) },
];

export const THEMES = {
  znelka: {
    label: 'Kvízová znělka (kapela)', band: { guitar: 'crunch', drums: 'rock', keys: 'ep' },
    bpm: [104, 132], lead: 'square', pad: 'triangle', bassWave: 'triangle',
    chords: [CH.C, CH.Am, CH.F, CH.G], bass: ['C2', 'A1', 'F1', 'G1'], kick: [0, 8, 10], arp: [0, 1, 2, 3, 2, 1, 0, 2],
    song: ZNELKA,
  },
  pohoda: {
    label: 'Pohodová (akustická kytara a piano)', band: { guitar: 'clean', drums: 'light', keys: 'piano' }, bpm: [92, 120], lead: 'triangle', pad: 'sine', bassWave: 'triangle',
    chords: [['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4']],
    bass: ['C2', 'A1', 'F1', 'G1'], kick: [0, 8, 10], arp: [0, 1, 2, 3, 2, 1, 0, 2],
  },
  napeti: {
    label: 'Napínavá (rock)', band: { guitar: 'heavy', drums: 'rock', keys: 'ep' }, bpm: [84, 132], lead: 'sawtooth', pad: 'triangle', bassWave: 'sawtooth',
    chords: [['A3', 'C4', 'E4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['E3', 'G#3', 'B3']],
    bass: ['A1', 'A1', 'F1', 'E1'], kick: [0, 3, 8, 11], arp: [0, 2, 1, 3, 0, 2, 1, 2],
  },
  retro: {
    label: 'Retro 8-bit (syntezátor)', bpm: [104, 144], lead: 'square', pad: 'square', bassWave: 'square',
    chords: [['C4', 'E4', 'G4'], ['G3', 'B3', 'D4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4']],
    bass: ['C2', 'G1', 'A1', 'F1'], kick: [0, 6, 8, 14], arp: [0, 1, 2, 3, 0, 1, 2, 3],
  },
  elektro: {
    label: 'Elektro (syntezátory)', bpm: [110, 126], lead: 'sawtooth', pad: 'sawtooth', bassWave: 'square',
    chords: [['D4', 'F4', 'A4'], ['A#3', 'D4', 'F4'], ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4']],
    bass: ['D2', 'A#1', 'F1', 'C2'], kick: [0, 4, 8, 12], arp: [3, 2, 1, 0, 1, 2, 3, 2],
  },
  klid: {
    label: 'Klidná (kytara prsty a piano)', band: { guitar: 'fingers', drums: 'brush', keys: 'piano' }, bpm: [76, 100], lead: 'sine', pad: 'sine', bassWave: 'sine',
    chords: [['F3', 'A3', 'C4', 'E4'], ['D3', 'F3', 'A3', 'C4'], ['A#2', 'D3', 'F3', 'A3'], ['C3', 'E3', 'G3', 'A#3']],
    bass: ['F1', 'D1', 'A#0', 'C1'], kick: [0, 10], arp: [0, 2, 1, 3, 2, 4, 3, 1],
  },
};

/** Minutová forma pro styly bez napsané melodie: intro, A, B (motiv), A s vyšší melodií, zlom s gradací. */
function arrange(th) {
  if (th.song) return th.song;
  const A = th.chords.map((chord, i) => ({ chord, bass: th.bass[i] }));
  const B = [...A.slice(2), ...A.slice(0, 2)];
  return [
    { drums: 'intro', lead: 'arp', bars: [A[0], A[0]] },
    { drums: 'full', lead: 'arp', bars: [...A, ...A] },
    { drums: 'full', lead: 'motif', bars: [...B, ...B] },
    { drums: 'drive', lead: 'arpHigh', bars: [...A, ...A] },
    { drums: 'break', lead: 'motif', bars: [...B, ...B.slice(0, 2), A[3], A[3]] },
  ];
}

/** Rozvine sekce na jednotlivé takty s informací o pozici (kvůli přechodům a gradaci). */
function flatten(sections, lobby) {
  // V lobby hrajeme jen klidné sekce (sloka + refrén) bez bicích přechodů.
  const use = lobby ? sections.filter((x) => x.drums === 'full').slice(0, 2) : sections;
  const out = [];
  for (const sec of use) {
    sec.bars.forEach((b, i) => out.push({ ...b, sec, first: i === 0, last: i === sec.bars.length - 1, pos: i, len: sec.bars.length }));
  }
  return out;
}

/** „E5 . G5 - …“ → [{ step, note, eighths }] (krok = šestnáctina). */
function parseMelody(str) {
  if (!str) return [];
  const tok = str.trim().split(/\s+/);
  const out = [];
  tok.forEach((x, i) => {
    if (x === '.' || x === '-') return;
    let len = 1;
    while (tok[i + len] === '-') len++;
    out.push({ step: i * 2, note: x, eighths: len });
  });
  return out;
}

const DEFAULTS = { music: true, sfx: true, volume: 0.7, theme: 'znelka', customUrl: '', customName: '' };
export const settings = { ...DEFAULTS, ...load() };

function load() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
}
export function saveSettings() {
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch {}
  applyVolume();
  restartMusic();
}

/* ---------- Výstup ---------- */
let musicBus = null;
let sfxBus = null;
let unlocked = false;
const listeners = new Set();
export const onUnlockChange = (fn) => listeners.add(fn);

const db = (v) => (v <= 0.001 ? -60 : 20 * Math.log10(v));
const musicLevel = () => db(settings.volume) - 6;

function buses() {
  if (!musicBus) {
    musicBus = new T.Volume(-60).toDestination();
    sfxBus = new T.Volume(db(settings.volume)).toDestination();
  }
}
function applyVolume() {
  if (!musicBus) return;
  sfxBus.volume.rampTo(settings.sfx ? db(settings.volume) : -60, 0.1);
  if (current) musicBus.volume.rampTo(musicLevel(), 0.2);
  if (customEl) customEl.volume = Math.min(1, settings.volume * 0.7);
}

/** Prohlížeč pustí zvuk až po kliknutí – volá se z libovolného kliknutí / klávesy. */
export async function unlock() {
  if (unlocked || !T) return;
  try {
    await T.start();
    unlocked = T.getContext().state === 'running';
  } catch { unlocked = false; }
  if (!unlocked) return;
  buses();
  applyVolume();
  listeners.forEach((fn) => fn(true));
  if (wanted) startMusic(wanted);
}
export const isUnlocked = () => unlocked;

/* ---------- Hudba ---------- */
let wanted = null;   // 'lobby' | 'game' | null
let current = null;  // { kind, stop }
let customEl = null;
let token = 0;

/** Požadovaný stav hudby; host ho nastavuje při každé změně fáze hry. */
export function setMusic(kind) {
  if (kind === wanted) return;
  wanted = kind;
  if (!unlocked) return;
  kind ? startMusic(kind) : stopMusic();
}

function restartMusic() {
  if (!unlocked) return;
  const k = wanted;
  stopMusic(0.15);
  if (k) setTimeout(() => wanted === k && startMusic(k), 250);
}

function stopMusic(fade = 0.6) {
  const old = current;
  current = null;
  token++;
  if (!old) return;
  if (musicBus) musicBus.volume.rampTo(-60, fade);
  setTimeout(() => old.stop(), fade * 1000 + 50);
}

function startMusic(kind) {
  if (!settings.music) return stopMusic();
  if (current?.kind === kind && current.theme === settings.theme) return;
  const had = Boolean(current);
  stopMusic(had ? 0.35 : 0);
  const my = token;
  setTimeout(() => {
    if (my !== token || wanted !== kind) return;
    current = settings.theme === 'custom' && settings.customUrl ? playCustom(kind) : playTheme(kind);
    musicBus.volume.rampTo(musicLevel(), 0.8);
  }, had ? 400 : 0);
}

function playCustom(kind) {
  if (!customEl) {
    customEl = new Audio();
    customEl.loop = true;
    T.connect(T.getContext().createMediaElementSource(customEl), musicBus);
  }
  customEl.src = settings.customUrl;
  customEl.volume = Math.min(1, settings.volume * 0.7);
  customEl.play().catch(() => {});
  return { kind, theme: 'custom', stop: () => customEl.pause() };
}

/* ---------- Kapela: kytara, baskytara, klávesy a bicí ----------
 Nástroje jsou syntetizované (žádné stahované nahrávky): kytara je model drnknuté struny (Karplus-Strong)
 se šesti strunami a úhozy dolů/nahoru, klávesy jsou FM elektrické piano, bicí jsou skládané z několika vrstev. */

/** Kytarový hmat ze tří tónů akordu: basový kořen, kvinta, oktáva, tercie… (power = jen kořen, kvinta, oktáva). */
function voicing(chord, power = false) {
  const midi = (n) => T.Frequency(n).toMidi();
  const r = midi(chord[0]);
  let base = r - 12;
  while (base < 40) base += 12;
  while (base > 52) base -= 12;
  const rel = (n) => (((midi(n) - r) % 12) + 12) % 12;
  const fifth = base + rel(chord[2]);
  const third = base + rel(chord[1]) + 12;
  const notes = power ? [base, base + 7, base + 12] : [base, fifth, base + 12, third, fifth + 12, base + 24];
  return notes.map((m) => T.Frequency(m, 'midi').toNote());
}

function makeKit(mk, out, style) {
  const brush = style === 'brush';
  const kick = mk(new T.MembraneSynth({ pitchDecay: 0.05, octaves: 7, envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.1 }, volume: brush ? -9 : -4 }).connect(out));
  const snareFilter = mk(new T.Filter(brush ? 2500 : 1500, 'highpass').connect(out));
  const snareNoise = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: brush ? 0.02 : 0.001, decay: brush ? 0.28 : 0.17, sustain: 0 }, volume: brush ? -18 : -10 }).connect(snareFilter));
  const snareBody = mk(new T.MembraneSynth({ pitchDecay: 0.01, octaves: 1.5, envelope: { attack: 0.001, decay: 0.12, sustain: 0 }, volume: brush ? -30 : -16 }).connect(out));
  const metal = (decay, vol, res = 4000) => mk(new T.MetalSynth({
    envelope: { attack: 0.001, decay, release: decay / 3 }, harmonicity: 5.1, modulationIndex: 32, resonance: res, octaves: 1.5, volume: vol,
  }).connect(out));
  const hat = metal(0.05, brush ? -38 : -32);
  const ohat = metal(0.35, -36);
  const crash = metal(1.6, -34, 3000);
  const tom = mk(new T.MembraneSynth({ pitchDecay: 0.03, octaves: 3, envelope: { attack: 0.001, decay: 0.3, sustain: 0 }, volume: -10 }).connect(out));
  return {
    kick: (t, v = 1) => kick.triggerAttackRelease('C1', '8n', t, v),
    snare: (t, v = 1) => { snareNoise.triggerAttackRelease('16n', t, v); snareBody.triggerAttackRelease('G3', '16n', t, v); },
    hat: (t, v = 1) => hat.triggerAttackRelease(420, '32n', t, v),
    ohat: (t, v = 1) => ohat.triggerAttackRelease(420, '8n', t, v),
    crash: (t, v = 1) => crash.triggerAttackRelease(300, '1n', t, v),
    tom: (note, t, v = 1) => tom.triggerAttackRelease(note, '8n', t, v),
  };
}

/** Kytara: clean (akustická), fingers (prstoklad), crunch (lehce zkreslená), heavy (rocková, tlumené osminy). */
function makeGuitar(mk, out, type) {
  const drive = { crunch: 0.4, heavy: 0.75 }[type] || 0;
  const filter = mk(new T.Filter({ clean: 5200, fingers: 4600, crunch: 3400, heavy: 2600 }[type] || 4000, 'lowpass').connect(out));
  let dest = filter;
  if (drive) dest = mk(new T.Distortion({ distortion: drive, wet: 1 }).connect(filter));
  const vol = mk(new T.Volume(drive ? -17 : -7).connect(dest));
  // Struny jen drnkneme a necháme doznít; délku tónu určuje rezonance (rocková kytara = krátké, tlumené údery).
  const strings = [...Array(6)].map(() => mk(new T.PluckSynth({
    attackNoise: drive ? 0.8 : 1.4, dampening: drive ? 3000 : 4300, resonance: type === 'heavy' ? 0.9 : 0.975,
  }).connect(vol)));
  return {
    /** Úder přes struny; nahoru jen horní čtyři struny v opačném pořadí. */
    strum(notes, t, { up = false, spread = 0.012 } = {}) {
      const idx = notes.map((_, i) => i);
      const order = up ? idx.slice(-4).reverse() : idx;
      order.forEach((i, k) => strings[i].triggerAttack(notes[i], t + k * spread));
    },
    pick(note, i, t) { strings[i % 6].triggerAttack(note, t); },
  };
}

/** Sólová kytara se zkreslením a ozvěnou (melodie v refrénech rockových stylů). */
function makeLead(mk, out) {
  const delay = mk(new T.FeedbackDelay({ delayTime: '8n', feedback: 0.22, wet: 0.18 }).connect(out));
  const filter = mk(new T.Filter(3800, 'lowpass').connect(delay));
  const dist = mk(new T.Distortion({ distortion: 0.8, wet: 1 }).connect(filter));
  const vol = mk(new T.Volume(-21).connect(dist));
  const s = mk(new T.PluckSynth({ attackNoise: 1, dampening: 4500, resonance: 0.985 }).connect(vol));
  return { play: (note, dur, t) => s.triggerAttack(note, t) };
}

/** Klávesy: 'ep' = elektrické piano, 'piano' = jasnější pianový zvuk. */
function makeKeys(mk, out, type) {
  const keys = mk(new T.PolySynth(T.FMSynth, type === 'piano' ? {
    harmonicity: 3, modulationIndex: 1.2, oscillator: { type: 'triangle' }, modulation: { type: 'sine' },
    envelope: { attack: 0.002, decay: 1.6, sustain: 0.05, release: 1.2 },
    modulationEnvelope: { attack: 0.002, decay: 0.6, sustain: 0, release: 0.5 }, volume: -13,
  } : {
    harmonicity: 1, modulationIndex: 3.5, oscillator: { type: 'sine' }, modulation: { type: 'sine' },
    envelope: { attack: 0.003, decay: 1.4, sustain: 0.2, release: 0.9 },
    modulationEnvelope: { attack: 0.002, decay: 0.35, sustain: 0.1, release: 0.4 }, volume: -11,
  }).connect(out));
  keys.maxPolyphony = 24;
  return keys;
}

function makeBass(mk, out) {
  return mk(new T.MonoSynth({
    oscillator: { type: 'square' }, filter: { Q: 1, type: 'lowpass', rolloff: -24 }, volume: -9,
    envelope: { attack: 0.004, decay: 0.3, sustain: 0.5, release: 0.15 },
    filterEnvelope: { attack: 0.003, decay: 0.12, sustain: 0.25, release: 0.2, baseFrequency: 110, octaves: 2.6 },
  }).connect(out));
}

/** Společné „studio“ (kompresor + dozvuk) – vytvoří se jednou pro hudbu a jednou pro efekty. */
const studios = new Map();
function studio(bus) {
  if (!studios.has(bus)) {
    const rev = new T.Reverb({ decay: 1.8, preDelay: 0.01, wet: 0.16 }).connect(bus);
    studios.set(bus, new T.Compressor({ threshold: -20, ratio: 3, attack: 0.01, release: 0.2 }).connect(rev));
  }
  return studios.get(bus);
}

function playBand(kind, th) {
  const game = kind === 'game';
  const st = th.band;
  const song = flatten(arrange(th), !game);
  const melodies = song.map((b) => parseMelody(b.melody));
  const voicings = song.map((b) => voicing(b.chord, st.guitar === 'heavy'));
  const nodes = [];
  const mk = (n) => { nodes.push(n); return n; };
  const out = studio(musicBus);
  const kit = makeKit(mk, out, st.drums);
  const gtr = makeGuitar(mk, out, st.guitar);
  const keys = makeKeys(mk, out, st.keys);
  const bass = makeBass(mk, out);
  const lead = st.guitar === 'crunch' || st.guitar === 'heavy' ? makeLead(mk, out) : null;

  const transport = T.getTransport();
  transport.stop();
  transport.cancel();
  const bpm = th.bpm[game ? 1 : 0];
  transport.bpm.value = bpm;
  const eighth = 30 / bpm;
  const up = (n, semis) => T.Frequency(n).transpose(semis).toNote();
  const STRUM = { 0: false, 4: false, 6: true, 10: true, 12: false, 14: true }; // false = dolů, true = nahoru
  const PICK = [0, 3, 2, 4, 1, 5, 3, 2];
  let step = 0;

  mk(new T.Loop((time) => {
    const s16 = step % 16;
    const barIdx = Math.floor(step / 16) % song.length;
    const b = song[barIdx];
    const { sec } = b;
    const v = voicings[barIdx];
    const drums = game ? sec.drums : 'lobby';
    const breakdown = drums === 'break' && b.pos < b.len - 2;
    const build = drums === 'break' && !breakdown;

    // Kytara
    if (st.guitar === 'fingers' || (!game && st.guitar !== 'heavy')) {
      if (s16 % 2 === 0) { const i = PICK[s16 / 2] % v.length; gtr.pick(v[i], i, time); }
    } else if (breakdown || (!game && st.guitar === 'heavy')) {
      if (s16 === 0) gtr.strum(v, time, { spread: 0.03 });
    } else if (drums === 'intro') {
      if (s16 === 0 || s16 === 8) gtr.strum(v, time);
    } else if (st.guitar === 'heavy') {
      if (s16 % 2 === 0) gtr.strum(v, time, { spread: 0.004 });
    } else if (s16 in STRUM) {
      gtr.strum(v, time, { up: STRUM[s16] });
    }

    // Melodie: klávesy, v refrénech rockových stylů sólová kytara (klávesy o oktávu níž)
    const melodyOn = sec.lead === 'melody' || sec.lead === 'melody2';
    const leadPlays = lead && game && (sec.lead === 'melody2' || sec.lead === 'arpHigh');
    if (melodyOn) {
      for (const n of melodies[barIdx]) {
        if (n.step !== s16) continue;
        const dur = n.eighths * eighth * 0.95;
        if (leadPlays) {
          lead.play(n.note, dur, time);
          keys.triggerAttackRelease(up(n.note, -12), dur, time, 0.35);
        } else {
          keys.triggerAttackRelease(n.note, dur, time, game ? 0.8 : 0.55);
        }
      }
    } else if (sec.lead === 'motif' || sec.lead === 'arpHigh') {
      const k = [0, 3, 6, 8, 12, 14].indexOf(s16);
      if (k >= 0) {
        const order = b.pos % 2 ? [3, 2, 1, 2, 0, 1] : [0, 1, 2, 3, 2, 1];
        const at = (i) => (i >= b.chord.length ? up(b.chord[0], 12) : b.chord[i]);
        const note = up(at(order[k]), sec.lead === 'arpHigh' ? 12 : 0);
        if (leadPlays) lead.play(up(note, 12), eighth * 0.9, time);
        else keys.triggerAttackRelease(up(note, 12), k === 2 ? '8n' : '16n', time, game ? 0.7 : 0.5);
      }
    }
    // Doprovod kláves: v lobby a ve zlomu dlouhé akordy, jinak synkopy, když klávesy nehrají melodii
    const keysBusy = (melodyOn && !leadPlays) || (sec.lead === 'motif' && !leadPlays);
    if ((!game || breakdown) && s16 === 0) keys.triggerAttackRelease(b.chord, '1m', time, 0.3);
    else if (game && !keysBusy && !breakdown && (s16 === 6 || s16 === 14)) keys.triggerAttackRelease(b.chord, '16n', time, 0.5);

    // Baskytara
    if (breakdown) {
      if (s16 === 0) bass.triggerAttackRelease(b.bass, '2n', time);
    } else if (!game) {
      if (s16 === 0 || s16 === 8) bass.triggerAttackRelease(b.bass, '4n', time, 0.7);
    } else if (drums === 'drive' || st.guitar === 'heavy' || build) {
      if (s16 % 2 === 0) bass.triggerAttackRelease(b.bass, '8n', time);
    } else if ([0, 6, 8, 11, 14].includes(s16)) {
      bass.triggerAttackRelease(s16 === 14 ? up(b.bass, 12) : b.bass, '8n', time);
    }

    // Bicí
    if (drums === 'lobby') {
      if (s16 === 0) kit.kick(time, 0.6);
      if (s16 === 8) kit.kick(time, 0.4);
      if (s16 % 4 === 2) kit.hat(time, 0.5);
      if (s16 === 12 && st.drums !== 'brush') kit.snare(time, 0.3);
    } else if (drums === 'intro') {
      if (s16 % 4 === 0) kit.kick(time, 0.9);
      if (s16 % 2 === 0) kit.hat(time, 0.7);
      if (b.last && s16 >= 8 && s16 % 2 === 0) kit.tom(['A2', 'F2', 'D2', 'A1'][(s16 - 8) / 2], time);
    } else if (breakdown) {
      if (s16 === 0) kit.kick(time, 0.8);
      if (s16 % 4 === 0) kit.hat(time, 0.4);
    } else if (build) {
      const dense = b.pos === b.len - 1;
      if (s16 % 4 === 0) kit.kick(time);
      if (dense || s16 % 2 === 0) kit.snare(time, 0.35 + (s16 / 16) * 0.6);
    } else {
      const fill = b.last && s16 >= 12;
      if (th.kick.includes(s16)) kit.kick(time);
      if (s16 === 4 || (s16 === 12 && !fill)) kit.snare(time, st.drums === 'brush' ? 0.5 : 1);
      if (fill) kit.tom(['A2', 'G2', 'E2', 'C2'][s16 - 12], time, 0.9);
      else if (drums === 'drive') kit.hat(time, s16 % 2 ? 0.45 : 0.9);
      else if (s16 === 14 && st.drums === 'rock') kit.ohat(time, 0.7);
      else if (s16 % 2 === 0) kit.hat(time, s16 % 4 ? 0.6 : 0.9);
    }
    if (game && b.first && s16 === 0 && drums !== 'intro' && !breakdown) kit.crash(time, 0.8);
    step++;
  }, '16n').start(0));
  transport.start('+0.05');
  return {
    kind, theme: settings.theme,
    stop() {
      transport.stop();
      transport.cancel();
      setTimeout(() => nodes.forEach((n) => n.dispose()), 2500);
    },
  };
}

function playTheme(kind) {
  const th = THEMES[settings.theme] || THEMES.znelka;
  if (th.band) return playBand(kind, th);
  const game = kind === 'game';
  const song = flatten(arrange(th), !game);
  const melodies = song.map((b) => parseMelody(b.melody));
  const nodes = [];
  const mk = (n) => { nodes.push(n); return n; };
  const soft = (w) => w === 'sine' || w === 'triangle';
  const tone = mk(new T.Filter(game ? 5000 : 1800, 'lowpass').connect(musicBus));
  const pad = mk(new T.PolySynth(T.Synth, {
    oscillator: { type: th.pad }, volume: soft(th.pad) ? -12 : -22,
    envelope: { attack: game ? 0.02 : 0.5, decay: 0.4, sustain: 0.5, release: 1.5 },
  }).connect(tone));
  const arp = mk(new T.Synth({
    oscillator: { type: th.song ? 'triangle' : th.lead }, volume: (soft(th.song ? 'triangle' : th.lead) ? -11 : -20) - (game ? 0 : 4),
    envelope: { attack: 0.005, decay: 0.18, sustain: 0.05, release: 0.25 },
  }).connect(tone));
  // Melodie: hlavní hlas + tišší zdvojení o oktávu výš (v návratu refrénu).
  const lead = mk(new T.Synth({
    oscillator: { type: th.lead }, volume: soft(th.lead) ? -7 : -15,
    envelope: { attack: 0.01, decay: 0.12, sustain: 0.55, release: 0.18 },
  }).connect(tone));
  const lead2 = mk(new T.Synth({
    oscillator: { type: 'triangle' }, volume: -16,
    envelope: { attack: 0.01, decay: 0.1, sustain: 0.4, release: 0.15 },
  }).connect(tone));
  const bass = mk(new T.MonoSynth({
    oscillator: { type: th.bassWave }, volume: soft(th.bassWave) ? -6 : -16,
    envelope: { attack: 0.01, decay: 0.25, sustain: 0.4, release: 0.3 },
    filterEnvelope: { attack: 0.01, decay: 0.15, sustain: 0.5, baseFrequency: 180, octaves: 2.5 },
  }).connect(musicBus));
  const kick = mk(new T.MembraneSynth({ volume: game ? -6 : -14, pitchDecay: 0.03, octaves: 6 }).connect(musicBus));
  const hatFilter = mk(new T.Filter(7000, 'highpass').connect(musicBus));
  const hat = mk(new T.NoiseSynth({ noise: { type: 'white' }, volume: -24, envelope: { attack: 0.001, decay: 0.04, sustain: 0 } }).connect(hatFilter));
  const crash = mk(new T.NoiseSynth({ noise: { type: 'white' }, volume: -26, envelope: { attack: 0.001, decay: 1.2, sustain: 0 } }).connect(hatFilter));
  const snare = mk(new T.NoiseSynth({ noise: { type: 'pink' }, volume: -16, envelope: { attack: 0.001, decay: 0.14, sustain: 0 } }).connect(musicBus));

  const transport = T.getTransport();
  transport.stop();
  transport.cancel();
  const bpm = th.bpm[game ? 1 : 0];
  transport.bpm.value = bpm;
  const eighth = 30 / bpm;
  const up = (n, semis) => T.Frequency(n).transpose(semis).toNote();
  let step = 0;

  mk(new T.Loop((time) => {
    const s16 = step % 16;
    const barIdx = Math.floor(step / 16) % song.length;
    const b = song[barIdx];
    const { sec } = b;
    const chord = b.chord;
    const at = (i) => (i >= chord.length ? up(chord[0], 12) : chord[i]);
    const drums = game ? sec.drums : 'lobby';
    const breakdown = drums === 'break' && b.pos < b.len - 2;
    const build = drums === 'break' && !breakdown;

    // Akordy
    if (s16 === 0) pad.triggerAttackRelease(chord, breakdown || !game ? '1m' : '4n', time, game ? 0.6 : 0.5);
    if (game && !breakdown && (s16 === 6 || s16 === 10)) pad.triggerAttackRelease(chord, '8n', time, 0.45);

    // Melodie / motiv / arpeggio
    if (sec.lead === 'melody' || sec.lead === 'melody2') {
      for (const n of melodies[barIdx]) {
        if (n.step !== s16) continue;
        lead.triggerAttackRelease(n.note, n.eighths * eighth * 0.92, time, 0.8);
        if (sec.lead === 'melody2' && game) lead2.triggerAttackRelease(up(n.note, 12), n.eighths * eighth * 0.85, time, 0.5);
      }
      if (s16 % 4 === 2 && game && !breakdown) arp.triggerAttackRelease(at(th.arp[(s16 / 2) % th.arp.length]), '16n', time, 0.35);
    } else if (sec.lead === 'motif') {
      // Motiv: tóny akordu v rytmu „ta – ta-ta – ta“, v lichých taktech obráceně.
      const rhythm = [0, 3, 6, 8, 12, 14];
      const k = rhythm.indexOf(s16);
      if (k >= 0) {
        const order = b.pos % 2 ? [3, 2, 1, 2, 0, 1] : [0, 1, 2, 3, 2, 1];
        lead.triggerAttackRelease(up(at(order[k]), 12), k === 2 ? '8n' : '16n', time, game ? 0.75 : 0.5);
      }
    } else if (game || s16 % 2 === 0) {
      const i = th.arp[(game ? s16 : s16 / 2) % th.arp.length];
      const octave = sec.lead === 'arpHigh' ? 24 : 12;
      arp.triggerAttackRelease(up(at(i), game ? octave : 0), '16n', time, game ? 0.7 : 0.45);
    }

    // Basa
    if (!breakdown && (game ? s16 % 2 === 0 : s16 % 8 === 0)) {
      bass.triggerAttackRelease(s16 % 4 === 2 && game ? up(b.bass, 12) : b.bass, '8n', time);
    } else if (breakdown && s16 === 0) {
      bass.triggerAttackRelease(b.bass, '2n', time);
    }

    // Bicí
    if (drums === 'lobby') {
      if (s16 === 0 && b.pos % 2 === 0) kick.triggerAttackRelease('C1', '8n', time, 0.6);
    } else if (drums === 'intro') {
      if (s16 % 4 === 0) kick.triggerAttackRelease('C1', '8n', time, 0.8);
      if (s16 % 2 === 0) hat.triggerAttackRelease('32n', time, 0.6);
    } else if (breakdown) {
      if (s16 === 0) kick.triggerAttackRelease('C1', '4n', time, 0.7);
    } else if (build) {
      // Gradace: virbl zhušťující se z osmin na šestnáctiny, kopák na každou dobu.
      const dense = b.pos === b.len - 1;
      if (s16 % 4 === 0) kick.triggerAttackRelease('C1', '8n', time);
      if (dense || s16 % 2 === 0) snare.triggerAttackRelease('32n', time, 0.4 + (s16 / 16) * 0.6);
    } else {
      if (th.kick.includes(s16)) kick.triggerAttackRelease('C1', '8n', time);
      if (drums === 'drive' ? s16 % 2 === 1 : s16 % 4 === 2) hat.triggerAttackRelease('32n', time);
      if (s16 === 4 || s16 === 12) snare.triggerAttackRelease('16n', time);
      // Přechod na konci sekce.
      if (b.last && s16 >= 13) snare.triggerAttackRelease('32n', time, 0.7);
    }
    if (game && b.first && s16 === 0 && drums !== 'intro' && !breakdown) crash.triggerAttackRelease('2n', time);
    step++;
  }, '16n').start(0));
  transport.start('+0.05');
  return {
    kind, theme: settings.theme,
    stop() {
      transport.stop();
      transport.cancel();
      setTimeout(() => nodes.forEach((n) => n.dispose()), 2000);
    },
  };
}

/* ---------- Zvukové efekty ---------- */
let fx = null;
function effects() {
  if (fx) return fx;
  fx = {
    blip: new T.Synth({ oscillator: { type: 'sine' }, envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.05 } }).connect(sfxBus),
    wood: new T.MembraneSynth({ pitchDecay: 0.008, octaves: 2, envelope: { attack: 0.001, decay: 0.12, sustain: 0 }, volume: -2 }).connect(sfxBus),
    poly: new T.PolySynth(T.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.3, sustain: 0.3, release: 0.8 }, volume: -8 }).connect(sfxBus),
    buzz: new T.Synth({ oscillator: { type: 'sawtooth' }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.6, release: 0.3 }, volume: -16 }).connect(sfxBus),
    sweepFilter: new T.Filter(600, 'bandpass', -24).connect(sfxBus),
  };
  fx.noise = new T.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.05, decay: 0.3, sustain: 0 }, volume: -8 }).connect(fx.sweepFilter);
  return fx;
}
const ok = () => unlocked && settings.sfx;
let sfxBandInst = null;
function sfxBand() {
  if (!sfxBandInst) {
    const out = studio(sfxBus);
    const keep = (n) => n;
    sfxBandInst = { kit: makeKit(keep, out, 'rock'), gtr: makeGuitar(keep, out, 'crunch'), keys: makeKeys(keep, out, 'ep'), bass: makeBass(keep, out) };
  }
  return sfxBandInst;
}
const now = () => T.now();

export const sfx = {
  /** Tikání posledních 5 sekund; poslední sekunda vyšším tónem. */
  tick(last) {
    if (!ok()) return;
    effects().wood.triggerAttackRelease(last ? 'G5' : 'C5', '32n', now());
  },
  timeUp() {
    if (!ok()) return;
    const b = effects().buzz;
    b.triggerAttack('A3', now());
    b.frequency.rampTo('D3', 0.45, now());
    b.triggerRelease(now() + 0.5);
  },
  /** Odhalení správné odpovědi. */
  reveal() {
    if (!ok()) return;
    // Úder kapely: virbl, činel, kytarový akord, basa a pianový běh vzhůru.
    const b = sfxBand();
    const t = now() + 0.03;
    b.kit.snare(t, 0.6);
    b.kit.kick(t + 0.12);
    b.kit.crash(t + 0.12, 0.7);
    b.gtr.strum(voicing(['C4', 'E4', 'G4']), t + 0.12);
    b.bass.triggerAttackRelease('C2', 0.6, t + 0.12);
    ['G4', 'C5', 'E5', 'G5', 'C6'].forEach((n, i) => b.keys.triggerAttackRelease(n, 0.5, t + 0.12 + i * 0.055, 0.7));
  },
  /** Nový hráč v lobby. */
  join() {
    if (!ok()) return;
    // Dvě drnknutí na kytaru místo pípnutí.
    const b = sfxBand();
    b.gtr.pick('G4', 4, now());
    b.gtr.pick('C5', 5, now() + 0.07);
  },
  /** Načítání skóre – výška tónu roste s průběhem (0–1). */
  scoreTick(p) {
    if (!ok()) return;
    effects().blip.triggerAttackRelease(380 + p * 900, '64n', now(), 0.35);
  },
  /** Hráč se posunul v pořadí nahoru. */
  swoosh() {
    if (!ok()) return;
    const f = effects();
    f.sweepFilter.frequency.cancelScheduledValues(now());
    f.sweepFilter.frequency.setValueAtTime(400, now());
    f.sweepFilter.frequency.exponentialRampToValueAtTime(4000, now() + 0.3);
    f.noise.triggerAttackRelease('8n', now());
    f.blip.triggerAttackRelease('E6', '32n', now() + 0.22, 0.6);
  },
  fanfare() {
    if (!ok()) return;
    // Slavnostní závěr kapely: tři údery, dlouhý akord, rozjezd a velké finále s činely.
    const b = sfxBand();
    const t = now() + 0.05;
    const C = voicing(['C4', 'E4', 'G4']), G = voicing(['G3', 'B3', 'D4']), F = voicing(['F3', 'A3', 'C4']);
    const hits = [[0, G, 'G1'], [0.16, G, 'G1'], [0.32, G, 'G1'], [0.48, C, 'C2'], [1.0, F, 'F1'], [1.16, G, 'G1']];
    for (const [at, chord, root] of hits) {
      b.gtr.strum(chord, t + at);
      b.kit.snare(t + at, 0.7);
      b.bass.triggerAttackRelease(root, 0.15, t + at);
    }
    b.kit.kick(t + 0.48);
    b.kit.crash(t + 0.48, 0.6);
    for (let i = 0; i < 4; i++) b.kit.tom(['A2', 'G2', 'E2', 'C2'][i], t + 1.32 + i * 0.07);
    const fin = t + 1.62;
    b.kit.kick(fin);
    b.kit.crash(fin, 1);
    b.gtr.strum(C, fin, { spread: 0.02 });
    b.bass.triggerAttackRelease('C2', 1.6, fin);
    b.keys.triggerAttackRelease(['C4', 'E4', 'G4', 'C5'], 1.8, fin, 0.6);
    ['C5', 'E5', 'G5', 'C6', 'E6', 'G6'].forEach((n, i) => b.keys.triggerAttackRelease(n, 0.4, fin + 0.15 + i * 0.07, 0.5));
  },
};

// Efekty se mohou překrývat (např. připojení hráče během fanfáry); kolize v plánování nesmí shodit stránku –
// v nejhorším případě se jeden efekt nezahraje.
for (const k of Object.keys(sfx)) {
  const f = sfx[k];
  sfx[k] = (...args) => { try { f(...args); } catch {} };
}
