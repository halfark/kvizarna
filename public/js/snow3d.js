// 3D scéna Berounské koulované (three.js). Telefon žáka i projektor ukazují náměstí z nadhledu:
// telefon sleduje vlastní postavičku (sever je vždy nahoře), projektor ukazuje celé náměstí.
// Vše je z jednoduchých tvarů – žádné modely ke stažení. Statické objekty se slučují do pár velkých
// sítí (málo vykreslovacích volání), na slabém telefonu se samo sníží rozlišení.
import * as THREE from '/vendor/three/three.module.js';
import { ARENA, BASES, GRAVITY, getArena, ballVelocity, aimPitch, BALL_SPEED } from './snow-map.js';
import { avatarSvg } from './avatar.js';
import { TEAMS } from './common.js';

const INTERP_DELAY = 110; // ms – ostatní hráče kreslíme trochu „v minulosti“, aby se hýbali plynule

/** Soupeř? Bez týmů (všichni proti všem) je soupeřem každý. */
const foe = (a, b) => a == null || b == null || a !== b;
/** Barvy bund ve hře všichni proti všem. */
const FFA_COLORS = ['#e5484d', '#1971c2', '#2f9e44', '#f08c00', '#8346c0', '#0c8599', '#d6336c', '#5c940d', '#495057', '#c2255c', '#3b5bdb', '#a0522d'];

/** Překážky, za kterými se dá schovat (stromy a kameny ne – jsou úzké nebo nízké). */
/** Kdo stojí na místě déle (ms), toho už úkryt neschová – proti „kempení“ za překážkou. */
const CAMP_MS = 8000;
const COVER = new Set(['wall', 'crate', 'log', 'fountain', 'bench', 'igloo', 'drift', 'bush', 'snowman']);

/** Protíná úsečka (ax, az)–(bx, bz) obdélník? (metoda slabů) */
function segmentHitsBox(ax, az, bx, bz, x0, z0, x1, z1) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let a = (lo - p) / d, b = (hi - p) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}
/** Vzdálenost bodu (px, pz) od úsečky (ax, az)–(bx, bz). */
function segmentDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

const matCache = new Map();
/** Sdílený materiál podle barvy (stejné barvy = jeden materiál = slučitelné sítě). */
const lambert = (color, extra = null) => {
  const key = extra ? `${color}|${JSON.stringify(extra)}` : color;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...(extra || {}) }));
  return matCache.get(key);
};

/** Text na plátně jako sprite (jména nad hlavou, ukazatel zásahu). */
function textSprite(text, color, { w = 256, h = 72, font = 30, scale = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.font = `bold ${font}px Segoe UI, system-ui, sans-serif`;
  const tw = Math.min(w - 6, ctx.measureText(text).width + 26);
  if (color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect((w - tw) / 2, (h - font * 1.5) / 2, tw, font * 1.5, font * 0.75);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.lineWidth = color ? 0 : 6;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!color) ctx.strokeText(text, w / 2, h / 2, w - 10);
  ctx.fillText(text, w / 2, h / 2, w - 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set((w / h) * 0.56 * scale, 0.56 * scale, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/** Avatar žáka (SVG) jako textura hlavy – je vidět z každé strany. */
const avatarTextures = new Map();
function avatarTexture(av) {
  const key = JSON.stringify(av);
  if (avatarTextures.has(key)) return avatarTextures.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, 128, 128); tex.needsUpdate = true; };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatarSvg(av).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}`;
  avatarTextures.set(key, tex);
  return tex;
}

/** Zasněžená dlažba: jemný šum a třpytky na plátně (opakovaná textura). */
function snowTexture(base, speck) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? speck : 'rgba(255,255,255,.9)';
    ctx.globalAlpha = 0.15 + Math.random() * 0.35;
    const s = Math.random() * 3 + 1;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Sloučí statické sítě podle materiálu do jedné sítě na materiál (místo stovek vykreslení jen pár). */
function mergeStatic(group) {
  const byMat = new Map();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g = new THREE.BufferGeometry().setAttribute('position', g.getAttribute('position')).setAttribute('normal', g.getAttribute('normal'))
      .setAttribute('uv', g.getAttribute('uv') || new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const total = geos.reduce((a, g) => a + g.getAttribute('position').count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    let k = 0;
    for (const g of geos) {
      pos.set(g.getAttribute('position').array, k * 3);
      nor.set(g.getAttribute('normal').array, k * 3);
      uv.set(g.getAttribute('uv').array, k * 2);
      k += g.getAttribute('position').count;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    merged.computeBoundingSphere();
    out.add(new THREE.Mesh(merged, mat));
  }
  return out;
}

const UP = new THREE.Vector3(0, 1, 0);
// Společná textura 📖 (hráč odpovídá na otázku).
let bookMat = null;
function bookMaterial() {
  if (bookMat) return bookMat;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.beginPath(); ctx.arc(48, 48, 44, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7c5cff'; ctx.lineWidth = 5; ctx.stroke();
  ctx.font = '52px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('📖', 48, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  bookMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  return bookMat;
}
const PRINT_FRESH = new THREE.Color('#8fa5bd'), PRINT_SNOW = new THREE.Color('#e4edf7');
const PRINT_HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

export class SnowScene {
  /**
   * @param {HTMLElement} container
   * @param {{ overview?: boolean, teams?: number, arena?: object, ctf?: boolean }} opts overview = projektor (celá aréna), arena = z getArena(), ctf = ukořisti vlajku
   */
  constructor(container, { overview = false, teams = 2, arena = null, ctf = false } = {}) {
    this.overview = overview;
    this.teams = teams;
    this.ctf = ctf;
    this.flagState = null; // ukořisti vlajku: [[x, z, nosič n | 0], …] ze serveru
    this.map = arena || getArena(null);
    this.container = container;
    this.players = new Map(); // n -> { group, info, buf: [[t, x, z, r]], hp, flags, … }
    this.balls = new Map();
    this.fx = [];
    this.me = null;
    this.local = null; // { x, z, r } – vlastní postavička se kreslí hned, bez čekání na server
    this.aim = null;
    const phone = !overview;
    this.baseRatio = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2);
    // Strop počtu vykreslených pixelů (telefon ~1,3 Mpx, projektor ~3,5 Mpx): tablet s velkým displejem nekreslí zbytečně ostře.
    this.pixelBudget = phone ? 1.3e6 : 3.5e6;
    this.maxRatio = this.baseRatio;
    this.ratio = this.maxRatio;
    this.renderer = new THREE.WebGLRenderer({ antialias: overview, powerPreference: phone ? 'default' : 'high-performance' });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.append(this.renderer.domElement);

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#d7e6f4', overview ? 80 : 40, overview ? 170 : 95);
    scene.add(new THREE.HemisphereLight('#f4f9ff', '#8ea6c2', 1.75));
    const sun = new THREE.DirectionalLight('#fff1d6', 1.35);
    sun.position.set(-20, 40, 18);
    scene.add(sun);

    // Blízká rovina co nejdál (kamera je vždy aspoň 19 m nad zemí) – přesnější hloubka = žádné problikávání ploch těsně nad sebou.
    this.camera = new THREE.PerspectiveCamera(overview ? 40 : 46, 1, overview ? 10 : 3, 260);
    this.camPos = new THREE.Vector3(0, 30, 30);
    this.raycaster = new THREE.Raycaster();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.buildWorld(phone);
    this.initTracks();
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    // Otočení iPadu/telefonu: Safari hlásí novou velikost někdy až po události resize – hlídá se i samotný kontejner.
    this.resizeObs = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.resize()) : null;
    this.resizeObs?.observe(container);
    this.resize();
    this.clock = performance.now();
    this.fps = { frames: 0, since: performance.now() };
    this.running = true;
    this.lowPower = false;
    let last = 0;
    const loop = (t) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      if (this.lowPower && t - last < 48) return;
      last = t;
      this.frame();
    };
    requestAnimationFrame(loop);
  }

  /** Úsporný režim (otevřená otázka): méně snímků za sekundu, šetří baterii a nechá telefonu výkon na otázku. */
  setLowPower(on) { this.lowPower = Boolean(on); }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const cap = Math.floor(Math.sqrt(this.pixelBudget / (w * h)) * 4) / 4;
    this.maxRatio = Math.min(this.baseRatio, Math.max(1, cap));
    if (this.ratio > this.maxRatio) { this.ratio = this.maxRatio; this.renderer.setPixelRatio(this.ratio); }
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Slabý telefon: když snímků za sekundu ubývá, sníží se rozlišení (a při rezervě zase zvýší). */
  adaptQuality(nowT) {
    this.fps.frames++;
    const span = nowT - this.fps.since;
    if (span < 2000) return;
    const fps = (this.fps.frames * 1000) / span;
    this.fps = { frames: 0, since: nowT };
    let r = this.ratio;
    if (fps < 38 && r > 0.75) r = Math.max(0.75, r - 0.25);
    else if (fps > 56 && r < this.maxRatio) r = Math.min(this.maxRatio, r + 0.25);
    if (r !== this.ratio) { this.ratio = r; this.renderer.setPixelRatio(r); this.resize(); }
  }

  /* ---------- Náměstí ---------- */
  buildWorld(phone) {
    const s = this.scene;
    const world = new THREE.Group();
    const add = (geo, mat, x, y, z, ry = 0, parent = world) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m; };
    const hw = ARENA.w / 2, hd = ARENA.d / 2;
    const white = lambert('#ffffff');
    // Telefon: méně dílků u kulatých tvarů (sníh na stromech a překážkách je nejvíc trojúhelníků scény).
    /** Sedlová střecha: trojúhelník šířky w a výšky h vytažený do délky len (hřeben podél z, ry = π/2 → podél x). */
    const gable = (w, h, len, mat, x, y, z, ry = 0) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
      g.translate(0, 0, -len / 2);
      return add(g, mat, x, y, z, ry);
    };
    const roofMat2 = lambert('#b5543c');
    const sph = (r, w, h, ...rest) => new THREE.SphereGeometry(r, phone ? Math.max(6, Math.round(w * 0.6)) : w, phone ? Math.max(3, Math.round(h * 0.6)) : h, ...rest);

    // Obloha: kopule s přechodem od modré nahoře k mléčně bílé u obzoru
    const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#5e9be0') }, bottom: { value: new THREE.Color('#e9f2fb') } },
      vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main() { gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.55, h)), 1.0); }',
    }));
    s.add(sky);

    // Sníh kolem a dlažba náměstí (textura s třpytkami)
    const outerTex = snowTexture('#f4f8fc', '#d5e3f1');
    outerTex.repeat.set(14, 14);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ map: outerTex }));
    outer.rotation.x = -Math.PI / 2;
    s.add(outer);
    const sqTex = snowTexture('#e4edf7', '#c3d3e6');
    sqTex.repeat.set(8, 5);
    const square = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.w, ARENA.d), new THREE.MeshLambertMaterial({ map: sqTex }));
    square.rotation.x = -Math.PI / 2;
    square.position.y = 0.01;
    s.add(square);
    const map = this.map;
    if (map.paths) {
      for (const [w, d] of [[ARENA.w, 2.6], [2.6, ARENA.d]]) {
        const path = add(new THREE.PlaneGeometry(w, d), lambert('#d3dfec'), 0, 0.02, 0);
        path.rotation.x = -Math.PI / 2;
      }
    }
    // Zamrzlé rybníky: modravý led se světlejším okrajem a odlesky (nejsou překážkou)
    const ice = new THREE.MeshLambertMaterial({ color: '#bfdcf3', emissive: '#16324d', emissiveIntensity: 0.12 });
    for (const pd of map.ponds) {
      const rim = new THREE.Mesh(new THREE.CircleGeometry(1, 40), lambert('#f2f7fc'));
      rim.rotation.x = -Math.PI / 2;
      rim.scale.set(pd.rx + 0.5, pd.rz + 0.5, 1);
      rim.position.set(pd.x, 0.025, pd.z);
      s.add(rim);
      const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40), ice);
      pond.rotation.x = -Math.PI / 2;
      pond.scale.set(pd.rx, pd.rz, 1);
      pond.position.set(pd.x, 0.03, pd.z);
      s.add(pond);
      for (const [ox, oz, l] of [[-0.35, -0.2, 0.5], [0.1, 0.25, 0.35]]) {
        const glint = new THREE.Mesh(new THREE.PlaneGeometry(pd.rx * l, 0.12), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }));
        glint.rotation.set(-Math.PI / 2, 0, 0.5);
        glint.position.set(pd.x + ox * pd.rx, 0.035, pd.z + oz * pd.rz);
        s.add(glint);
      }
    }

    // Hory Nízkého Jeseníku na obzoru
    const hill = lambert('#9fb4c9'), hillSnow = lambert('#f6f9fc');
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.2, r = 120 + (i % 3) * 14, h = 22 + ((i * 7) % 5) * 6;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      add(new THREE.ConeGeometry(h * 1.4, h, 6), hill, x, h / 2 - 1, z, i);
      add(new THREE.ConeGeometry(h * 0.55, h * 0.4, 6), hillSnow, x, h * 0.8 - 1, z, i);
    }

    // Okraj arény: nízký sněhový val
    for (const [x, z, w, d] of [[0, -hd - 0.5, ARENA.w + 2, 1], [0, hd + 0.5, ARENA.w + 2, 1], [-hw - 0.5, 0, 1, ARENA.d], [hw + 0.5, 0, 1, ARENA.d]]) {
      add(new THREE.BoxGeometry(w, 0.6, d), white, x, 0.3, z);
    }

    // Zaoblené smrčky: patra jako „zvonky“ (soustružený profil), každé s převislou sněhovou čepicí a chomáči sněhu
    const tierGeo = (r, h, from = 0) => {
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const t = from + (1 - from) * (k / 10);
        // Spodní okraj se zakulatí dovnitř, nahoru se patro zužuje do oblé špičky.
        const rim = t < 0.08 ? Math.sin((t / 0.08) * Math.PI / 2) : 1;
        pts.push(new THREE.Vector2(Math.max(0.02, r * Math.pow(1 - t, 0.85) * (0.82 + 0.18 * rim)), h * t));
      }
      if (from === 0) pts.unshift(new THREE.Vector2(0.02, 0.02));
      return new THREE.LatheGeometry(pts, phone ? 9 : 14);
    };
    const greens = [lambert('#2f6b46'), lambert('#3a7c51')];
    const bark = lambert('#6d4c41');
    const TREE_TIERS = [[1.15, 1.75, 1.9], [2.3, 1.35, 1.7], [3.35, 0.95, 1.5]];
    const snowyTree = (x, z, sc = 1, clumps = true) => {
      add(sph(1.25 * sc, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), white, x, 0, z).scale.set(1, 0.3, 1);
      add(new THREE.CylinderGeometry(0.22 * sc, 0.32 * sc, 1.4 * sc, 8), bark, x, 0.7 * sc, z);
      TREE_TIERS.forEach(([y, rr, h], t) => {
        const yb = (y - h * 0.15) * sc;
        add(tierGeo(rr * sc, h * sc), greens[t % 2], x, yb, z);
        add(tierGeo(rr * 1.08 * sc, h * sc, 0.3), white, x, yb + 0.04, z);
        if (!clumps) return;
        // Chomáče sněhu na okraji čepice (pootočené, ať každé patro vypadá trochu jinak)
        const nk = phone ? 4 : 6;
        for (let k = 0; k < nk; k++) {
          const a = (k / nk) * Math.PI * 2 + t * 0.6 + x;
          const cr = rr * 0.72 * sc;
          add(sph((0.24 + (k % 2) * 0.08) * sc, 8, 6), white, x + Math.cos(a) * cr, yb + h * 0.3 * sc, z + Math.sin(a) * cr).scale.set(1, 0.75, 1);
        }
      });
      add(sph(0.3 * sc, 10, 8), white, x, 4.55 * sc, z);
    };

    if (map.surround === 'forest') {
      // Les kolem arény: nepravidelné řady smrků (na projektoru bez jižní řady, aby nezakrývala hřiště)
      let n = 0;
      const sides = this.overview ? ['n', 'w', 'e'] : ['n', 's', 'w', 'e'];
      for (const side of sides) {
        const along = side === 'n' || side === 's' ? ARENA.w + 16 : ARENA.d + 4;
        for (let a = -along / 2; a <= along / 2; a += 3.1) {
          for (let row = 0; row < 3; row++) {
            n++;
            const jitter = Math.sin(n * 12.9898) * 1.1, sc = 1.1 + ((n * 37) % 7) / 10 + row * 0.15;
            const out = 3 + row * 3.4 + Math.abs(Math.cos(n * 4.1)) * 1.2;
            const [x, z] = side === 'n' ? [a + jitter, -hd - out] : side === 's' ? [a + jitter, hd + out] : side === 'w' ? [-hw - out, a + jitter] : [hw + out, a + jitter];
            snowyTree(x, z, sc, false);
          }
        }
      }
    } else {
      // Měšťanské domy kolem náměstí (na severu vždy, na jihu jen na telefonu – na projektoru by zakrývaly hřiště)
      const facades = ['#f0cf7a', '#e9a07a', '#9cc6dc', '#f4ecd6', '#c6d6a0', '#e6aeb0', '#a8cbbe', '#f6cf9a'];
      const roofMat = lambert('#b5543c');
      const winMat = lambert('#3d5a80');
      // Měšťanské domy: sokl, římsy, okna s rámy a zasněženými parapety, dveře, komíny a zasněžené sedlové střechy.
      // Některá okna svítí (zimní odpoledne), každý třetí dům má k náměstí štít. Tvary jsou společné, vše se pak sloučí.
      const frame = lambert('#fbf8ef'), plinth = lambert('#8f877b'), doorMat = lambert('#6b4a33'), chimneyMat = lambert('#9a5a45');
      const warm = lambert('#ffe3a3', { emissive: '#ff9f2e', emissiveIntensity: 0.55 });
      const HG = {
        frame: new THREE.BoxGeometry(1.08, 1.42, 0.08), glass: new THREE.BoxGeometry(0.84, 1.18, 0.1), cross: new THREE.BoxGeometry(0.07, 1.18, 0.12),
        sill: new THREE.BoxGeometry(1.24, 0.1, 0.3), sillSnow: new THREE.BoxGeometry(1.18, 0.09, 0.26),
        shop: new THREE.BoxGeometry(1.5, 1.5, 0.1), shopFrame: new THREE.BoxGeometry(1.72, 1.72, 0.08),
        door: new THREE.BoxGeometry(1.1, 1.9, 0.1), doorTop: new THREE.CylinderGeometry(0.55, 0.55, 0.1, 10, 1, false, -Math.PI / 2, Math.PI),
        portal: new THREE.BoxGeometry(1.4, 2.2, 0.07), chimney: new THREE.BoxGeometry(0.6, 1.6, 0.6), chimneyCap: new THREE.BoxGeometry(0.78, 0.22, 0.78),
      };
      const houseWindow = (x, y, fz, out, lit) => {
        add(HG.frame, frame, x, y, fz + out * 0.04);
        add(HG.glass, lit ? warm : winMat, x, y, fz + out * 0.06);
        add(HG.cross, frame, x, y, fz + out * 0.08);
        add(HG.sill, frame, x, y - 0.76, fz + out * 0.13);
        add(HG.sillSnow, white, x, y - 0.67, fz + out * 0.14);
      };
      let i = 0;
      for (const z of this.overview ? [-hd - 6] : [-hd - 6, hd + 6]) {
        const out = z < 0 ? 1 : -1, fz = z + out * 3.5; // průčelí k náměstí
        for (let x = -hw - 4; x <= hw + 4; x += 6.2) {
          if (z < 0 && (Math.abs(x - 1) < 13 || (x > -27 && x < -14))) { i++; continue; } // místo pro kostel, sochu a radnici
          const h = 6.6 + ((i * 37) % 3) * 0.9, wallMat = lambert(facades[i % facades.length]);
          const gableFront = i % 3 === 1;
          add(new THREE.BoxGeometry(5.8, h, 7), wallMat, x, h / 2, z);
          add(new THREE.BoxGeometry(5.9, 0.65, 7.1), plinth, x, 0.32, z);                   // sokl
          add(new THREE.BoxGeometry(5.9, 0.16, 7.1), frame, x, 2.85, z);                    // kordonová římsa nad přízemím
          add(new THREE.BoxGeometry(6.05, 0.3, 7.25), frame, x, h - 0.1, z);                // hlavní římsa
          // Přízemí: dveře s obloukem (střídavě vlevo/vpravo) a výloha.
          const dx = i % 2 ? -1.6 : 1.6;
          add(HG.portal, frame, x + dx, 1.1, fz + out * 0.035);
          add(HG.door, doorMat, x + dx, 0.95, fz + out * 0.06);
          add(HG.doorTop, doorMat, x + dx, 1.9, fz + out * 0.06).rotation.x = Math.PI / 2;
          add(new THREE.BoxGeometry(1.4, 0.12, 0.5), white, x + dx, 0.06, fz + out * 0.3);   // odhrnutý práh
          add(HG.shopFrame, frame, x - dx * 0.75, 1.55, fz + out * 0.04);
          add(HG.shop, (i * 7) % 3 ? warm : winMat, x - dx * 0.75, 1.55, fz + out * 0.06);
          add(HG.sillSnow, white, x - dx * 0.75, 0.66, fz + out * 0.12).scale.set(1.4, 1, 1);
          // Patra: tři okna v každém, některá svítí.
          const floors = 2, fh = (h - 3.2) / floors;
          for (let f = 0; f < floors; f++) for (const wx of [-1.8, 0, 1.8]) {
            houseWindow(x + wx, 3.1 + fh * (f + 0.5), fz, out, ((i * 5 + f * 3 + wx * 2) % 7) === 0);
          }
          if (gableFront) {
            // Štít do náměstí: hřeben kolmo k ulici, ve štítu kulaté okénko.
            // Střecha i sníh končí těsně za průčelím, štít (barva domu) je před nimi a střecha ho lemuje.
            gable(6.5, 3.4, 6.9, roofMat, x, h, z - out * 0.05);
            gable(4.1, 2.15, 6.8, white, x, h + 1.3, z - out * 0.1);
            gable(5.8, 3.0, 0.1, wallMat, x, h, fz + out * 0.05);
            add(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 14), frame, x, h + 1.15, fz + out * 0.01).rotation.x = Math.PI / 2;
            add(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 14), (i * 3) % 2 ? warm : winMat, x, h + 1.15, fz + out * 0.03).rotation.x = Math.PI / 2;
          } else {
            // Okapová střecha s přesahem; sníh pokrývá horní část svahů, dole je vidět taška.
            gable(8.2, 3.3, 6.5, roofMat, x, h, z, Math.PI / 2);
            gable(5.3, 2.15, 6.6, white, x, h + 1.2, z, Math.PI / 2);
            add(new THREE.BoxGeometry(6.5, 0.12, 0.35), white, x, h + 0.06, z + out * 4.0);    // sněhový okraj u okapu
            if (i % 2 === 0) {
              // Vikýř ve svahu k náměstí
              const vz = z + out * 1.6, vy = h + 1.7;
              add(new THREE.BoxGeometry(1.5, 1.3, 1.6), wallMat, x, vy, vz);
              add(HG.frame, frame, x, vy - 0.05, vz + out * 0.8).scale.set(0.75, 0.7, 1);
              add(HG.glass, winMat, x, vy - 0.05, vz + out * 0.82).scale.set(0.75, 0.7, 1);
              gable(1.9, 0.8, 1.8, roofMat, x, vy + 0.65, vz);
              gable(1.2, 0.5, 1.85, white, x, vy + 0.97, vz);
            }
          }
          // Komín se sněhovou čepicí
          const cx = x + (i % 2 ? 1.6 : -1.6), cz2 = z - out * 1.2;
          add(HG.chimney, chimneyMat, cx, h + 2.4, cz2);
          add(HG.chimneyCap, white, cx, h + 3.3, cz2);
          i++;
        }
      }
      // --- Moravský Beroun: kostel Nanebevzetí Panny Marie ---
      // Trojlodní halový kostel s prodlouženým kněžištěm; jediná hranolová věž s válcovým schodištěm stojí na boku
      // v koutě mezi lodí a kněžištěm, nahoře báně (podle Wikipedie, tvar zjednodušený).
      const cz = -hd - 9.5, wall = lambert('#efe6d2'), roofDark = lambert('#7a4a3a'), copper = lambert('#4f7d6a'), gold = lambert('#e0b84a', { emissive: '#5a4000', emissiveIntensity: 0.25 });
      add(new THREE.BoxGeometry(13, 10, 9), wall, -2, 5, cz);
      gable(9.6, 5, 13.4, roofDark, -2, 10, cz, Math.PI / 2);
      gable(4.4, 2.3, 13.5, white, -2, 12.75, cz, Math.PI / 2);
      add(new THREE.BoxGeometry(6, 8.5, 6.4), wall, 7.5, 4.25, cz);           // kněžiště
      add(new THREE.CylinderGeometry(3.2, 3.2, 8.5, 6, 1, false, 0, Math.PI), wall, 10.5, 4.25, cz, Math.PI / 2);
      gable(7, 3.6, 6.2, roofDark, 7.5, 8.5, cz, Math.PI / 2);
      gable(3.2, 1.65, 6.3, white, 7.5, 10.45, cz, Math.PI / 2);
      for (const wx of [-6.5, -3, 0.5, 3.6]) {                                   // vysoká okna lodi a opěráky
        add(new THREE.BoxGeometry(1.3, 4.2, 0.12), winMat, wx, 5.4, cz + 4.52);
        add(sph(0.65, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), winMat, wx, 7.5, cz + 4.52).scale.set(1, 1, 0.1);
      }
      for (const wx of [-8.5, 4.5]) {
        add(new THREE.BoxGeometry(0.8, 6, 1.2), wall, wx, 3, cz + 4.9);
        add(new THREE.BoxGeometry(0.85, 0.12, 1.25), white, wx, 6.06, cz + 4.9);         // sníh na opěráku
      }
      add(new THREE.BoxGeometry(13.2, 0.8, 9.2), plinth, -2, 0.4, cz);                    // kamenný sokl lodi
      add(new THREE.BoxGeometry(13.4, 0.35, 9.4), frame, -2, 9.95, cz);                  // korunní římsa
      add(new THREE.BoxGeometry(13.4, 0.12, 0.5), white, -2, 10.18, cz + 4.6);           // sníh na římse
      for (const wx of [-6.5, -3, 0.5, 3.6]) add(new THREE.BoxGeometry(1.5, 0.1, 0.35), white, wx, 3.25, cz + 4.65); // parapety
      // Portál v západním průčelí (k radnici)
      add(new THREE.BoxGeometry(0.14, 3.4, 2.4), frame, -8.56, 1.7, cz);
      add(new THREE.BoxGeometry(0.16, 2.6, 1.7), doorMat, -8.6, 1.3, cz);
      add(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 12, 1, false, 0, Math.PI), doorMat, -8.6, 2.6, cz).rotation.z = Math.PI / 2;
      const tx = 4.5, tz = cz - 6.3;                                              // věž v koutě mezi lodí a kněžištěm
      add(new THREE.BoxGeometry(4.2, 21, 4.2), wall, tx, 10.5, tz);
      add(new THREE.BoxGeometry(4.6, 0.5, 4.6), white, tx, 21.2, tz);
      add(new THREE.CylinderGeometry(1, 1, 15, 12), wall, tx - 2.9, 7.5, tz + 1.2);  // vnější válcové schodiště
      add(new THREE.ConeGeometry(1.3, 1.6, 12), roofDark, tx - 2.9, 15.8, tz + 1.2);
      add(sph(1.1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), white, tx - 2.9, 16.15, tz + 1.2).scale.set(1, 0.5, 1);
      add(sph(2.5, 16, 10), copper, tx, 23.3, tz).scale.set(1, 1.15, 1);        // báně
      add(sph(2.45, 16, 6, 0, Math.PI * 2, 0, Math.PI / 3.2), white, tx, 23.55, tz).scale.set(1, 1.15, 1);
      add(new THREE.CylinderGeometry(0.75, 0.85, 1.6, 10), copper, tx, 26.4, tz); // lucerna
      add(sph(0.8, 12, 8), copper, tx, 27.5, tz);
      add(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), gold, tx, 29, tz);
      add(new THREE.BoxGeometry(1.1, 0.12, 0.12), gold, tx, 29.5, tz);
      for (const [fx, fz, ry] of [[0, 2.12, 0], [-2.12, 0, -Math.PI / 2], [2.12, 0, Math.PI / 2]]) {  // hodiny
        add(new THREE.CylinderGeometry(1.05, 1.05, 0.1, 20), white, tx + fx, 17.2, tz + fz, ry).rotation.x = Math.PI / 2;
        add(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 20), lambert('#1d1b2e'), tx + fx * 1.01, 17.2, tz + fz * 1.01, ry).rotation.x = Math.PI / 2;
      }

      // --- Radnice na náměstí 9. května: empírová budova s arkádovým loubím ---
      const rx = -20.5, rz = -hd - 6.6, townHall = lambert('#f1d9a0'), pillar = lambert('#fbf6ea'), shade = lambert('#6b5644');
      add(new THREE.BoxGeometry(11.6, 9, 7.2), townHall, rx, 4.5, rz);
      add(new THREE.BoxGeometry(12, 0.45, 7.6), pillar, rx, 9.1, rz);         // římsa
      gable(8, 3.2, 12.2, roofMat, rx, 9.3, rz, Math.PI / 2);
      gable(3.6, 1.45, 12.3, white, rx, 11.05, rz, Math.PI / 2);
      const front = rz + 3.61;
      for (let k = 0; k < 5; k++) {                                           // podloubí: 5 oblouků
        const ax = rx - 4.6 + k * 2.3;
        add(new THREE.BoxGeometry(1.7, 2.4, 0.12), shade, ax, 1.2, front);
        add(new THREE.CircleGeometry(0.85, 12, 0, Math.PI), shade, ax, 2.4, front + 0.07);
        add(new THREE.BoxGeometry(1.1, 1.7, 0.12), k === 2 || k === 4 ? warm : winMat, ax, 5.6, front);   // okna patra (některá svítí)
        add(new THREE.BoxGeometry(1.5, 0.18, 0.3), pillar, ax, 6.6, front + 0.05);
        add(new THREE.BoxGeometry(1.4, 0.1, 0.3), white, ax, 4.72, front + 0.12);         // sníh na parapetu
      }
      for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.4, 3.3, 0.35), pillar, rx - 5.75 + k * 2.3, 1.65, front + 0.1);
      add(new THREE.BoxGeometry(11.6, 0.3, 0.3), pillar, rx, 3.45, front + 0.12);
      gable(4.6, 1.5, 0.3, pillar, rx, 7.6, front + 0.05);                    // trojúhelníkový štít nad středem
      add(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 16), white, rx, 8.1, front + 0.22).rotation.x = Math.PI / 2;

      // --- Socha Panny Marie Immaculaty na náměstí (sloup se sochou a svatozáří) ---
      const ix = -9, iz = -hd - 1.7, stone = lambert('#c9c2b4');
      add(new THREE.BoxGeometry(1.9, 1.3, 1.9), stone, ix, 0.65, iz);
      add(new THREE.BoxGeometry(2.1, 0.25, 2.1), white, ix, 1.38, iz);
      add(new THREE.CylinderGeometry(0.34, 0.42, 4.2, 12), stone, ix, 3.4, iz);
      add(new THREE.BoxGeometry(0.95, 0.35, 0.95), stone, ix, 5.65, iz);
      add(new THREE.ConeGeometry(0.42, 1.5, 10), lambert('#f4f1ea'), ix, 6.55, iz);   // šat
      add(new THREE.ConeGeometry(0.47, 1.05, 10, 1, true), lambert('#7fa6cf'), ix, 6.35, iz); // modrý plášť
      add(sph(0.2, 10, 8), lambert('#f4f1ea'), ix, 7.45, iz);
      add(new THREE.TorusGeometry(0.34, 0.035, 5, 18), gold, ix, 7.55, iz - 0.05);
    }

// --- Moravský Beroun i v okolí arény ---
    // Hora Slunečná (800 m) jako zasněžený kopec na obzoru.
    const mound = (x, z, r, h, mat) => add(sph(1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat, x, 0, z).scale.set(r, h, r * 0.8);
    mound(-70, -hd - 62, 44, 26, lambert('#e8f0f8'));
    mound(-38, -hd - 70, 30, 15, lambert('#dfe9f4'));
    for (let k = 0; k < (phone ? 10 : 22); k++) {                // řídký les na úbočí Slunečné
      const a = k * 2.399, rr = 14 + (k % 5) * 6;
      const x = -70 + Math.cos(a) * rr, z = -hd - 52 + Math.sin(a) * rr * 0.35;
      if (z > -hd - 30) continue;
      const y = Math.max(0, 26 * Math.sqrt(Math.max(0, 1 - ((x + 70) / 44) ** 2 - ((z + hd + 62) / 35) ** 2)));
      add(new THREE.ConeGeometry(1.6, 4.2, 6), greens[k % 2], x, y + 1.6, z);
      add(new THREE.ConeGeometry(1.05, 1.6, 6), white, x, y + 3.2, z);
    }
    if (map.surround === 'forest') {
      // Křížový vrch s kaplí (repliku kaple z roku 1752 postavili po roce 1989) a křížovou cestou.
      const kx = 16, kz = -hd - 34;
      mound(kx, kz, 24, 13, lambert('#eef4fa'));
      const chapel = lambert('#f6f1e4');
      add(new THREE.BoxGeometry(4, 4.4, 5.2), chapel, kx, 14.2, kz + 2);
      gable(4.8, 2.4, 5.6, roofMat2, kx, 16.4, kz + 2);
      gable(2.1, 1.05, 5.7, white, kx, 17.75, kz + 2);
      add(new THREE.BoxGeometry(1.5, 2.6, 1.5), chapel, kx, 19, kz + 4.2);
      add(sph(0.95, 12, 8), lambert('#4f7d6a'), kx, 20.75, kz + 4.2).scale.set(1, 1.2, 1);
      add(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5), lambert('#e0b84a'), kx, 22.2, kz + 4.2);
      add(new THREE.BoxGeometry(1.3, 2, 0.1), lambert('#6b5644'), kx, 13, kz + 4.62);
      for (const [cx, cz2] of [[kx - 5, kz + 5.5], [kx - 3, kz + 7], [kx + 5, kz + 5.6]]) {
        const y = 13 * Math.sqrt(Math.max(0, 1 - ((cx - kx) / 24) ** 2 - ((cz2 - kz) / 19.2) ** 2));
        add(new THREE.BoxGeometry(0.22, 2.2, 0.22), lambert('#5d4037'), cx, y + 1.1, cz2);
        add(new THREE.BoxGeometry(1.1, 0.2, 0.2), lambert('#5d4037'), cx, y + 1.6, cz2);
      }
      // Kamenný klenbový železniční most (Sedm Dvorů) se soupravou motoráku.
      const bz = -hd - 22, stoneB = lambert('#b8b0a3'), stoneD = lambert('#9d9486');
      const bx0 = -58, bx1 = -20, deck = 9;
      add(new THREE.BoxGeometry(bx1 - bx0, 1.3, 3.2), stoneB, (bx0 + bx1) / 2, deck, bz);
      add(new THREE.BoxGeometry(bx1 - bx0, 0.35, 3.5), white, (bx0 + bx1) / 2, deck + 0.8, bz);
      for (let x = bx0; x <= bx1 + 0.1; x += 7.6) add(new THREE.BoxGeometry(1.8, deck, 3.2), stoneD, x, deck / 2, bz);
      for (let x = bx0 + 3.8; x < bx1; x += 7.6) {
        // Klenba: půlválec pod mostovkou (vrchol oblouku = spodní hrana mostovky) a zdivo nad ní.
        const arch = add(new THREE.CylinderGeometry(2.9, 2.9, 3.2, 12, 1, true, Math.PI / 2, Math.PI), lambert('#b8b0a3', { side: THREE.DoubleSide }), x, deck - 3.55, bz);
        arch.rotation.x = Math.PI / 2;
        for (const sx of [-1, 1]) add(new THREE.BoxGeometry(1.2, 2.2, 3.2), stoneD, x + sx * 2.3, deck - 1.75, bz);
      }
      const train = lambert('#c8372d');
      for (const [x, len] of [[-44, 7], [-36.6, 7]]) {
        add(new THREE.BoxGeometry(len, 2.3, 2.4), train, x, deck + 2.15, bz);
        add(new THREE.BoxGeometry(len - 0.4, 0.7, 2.45), lambert('#2e3e52'), x, deck + 2.55, bz);
        add(new THREE.BoxGeometry(len, 0.3, 2.5), white, x, deck + 3.45, bz);
      }
    }
    // Tabule „Moravský Beroun“ u vjezdu do arény (bílá s černým rámem jako začátek obce).
    {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 160;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#111'; ctx.lineWidth = 14; ctx.strokeRect(14, 14, 484, 132);
      ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 54px Segoe UI, Arial, sans-serif';
      ctx.fillText('Moravský Beroun', 256, 82);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.MeshLambertMaterial({ map: tex }), edge = lambert('#dfe5ec');
      const sign = new THREE.Group();
      sign.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.31, 0.08), [edge, edge, edge, edge, face, face]));
      sign.children[0].position.y = 2.6;
      for (const sx of [-1.6, 1.6]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.3, 6), lambert('#8a939e')); pole.position.set(sx, 1.65, -0.06); sign.add(pole); }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.14, 0.3), white);
      cap.position.y = 3.3;
      sign.add(cap);
      // Na severní straně – na projektoru je jih u spodního okraje schovaný za tlačítky.
      sign.position.set(hw - 7, 0, -hd - 1.3);
      sign.rotation.y = -0.15;
      s.add(sign);
    }

    // Překážky – zaoblené tvary pokryté sněhem (z nadhledu jsou nejvíc vidět jejich zasněžené vršky)
    const snowMats = [white, lambert('#eef5fc'), lambert('#e2ecf7')];
    /** Hrbolatá sněhová čepice: zploštělá polokoule přes půdorys w × d. */
    const cushion = (x, y, z, w, d, h = 0.35) => add(sph(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), white, x, y, z).scale.set(w, h * 2, d);
    for (const b of map.boxes) {
      if (b.kind === 'fountain') {
        const stone = lambert('#aeb8c4'), stoneDark = lambert('#929eac'), ice = lambert('#cfe8fb', { emissive: '#1b3550', emissiveIntensity: 0.15 });
        add(new THREE.CylinderGeometry(2.75, 2.95, b.h, 16), stone, b.x, b.h / 2, b.z);
        // Led nad horní hranou nádrže – kdyby ležel ve stejné výšce jako vršek kamene, obě plochy by se přetahovaly a problikávaly.
        add(new THREE.CylinderGeometry(2.35, 2.35, 0.08, 16), ice, b.x, b.h + 0.04, b.z);
        add(new THREE.TorusGeometry(2.55, 0.28, 8, 24), white, b.x, b.h + 0.02, b.z).rotation.x = Math.PI / 2;
        // Sloup se dvěma mísami, rampouchy a zlatou koulí se sněhovou čepičkou
        add(new THREE.CylinderGeometry(0.42, 0.62, 2.4, 12), stoneDark, b.x, 1.2, b.z);
        add(new THREE.CylinderGeometry(1.45, 0.55, 0.5, 16), stone, b.x, 2.2, b.z);
        add(new THREE.TorusGeometry(1.35, 0.17, 6, 20), white, b.x, 2.47, b.z).rotation.x = Math.PI / 2;
        add(new THREE.CylinderGeometry(0.28, 0.4, 0.9, 10), stoneDark, b.x, 2.85, b.z);
        add(new THREE.CylinderGeometry(0.8, 0.3, 0.32, 14), stone, b.x, 3.35, b.z);
        add(new THREE.TorusGeometry(0.72, 0.12, 6, 16), white, b.x, 3.52, b.z).rotation.x = Math.PI / 2;
        add(sph(0.5, 16, 12), lambert('#d9b23a', { emissive: '#5a4000', emissiveIntensity: 0.25 }), b.x, 3.95, b.z);
        add(sph(0.42, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), white, b.x, 4.12, b.z);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const len = 0.25 + ((k * 7) % 4) * 0.08;
          add(new THREE.ConeGeometry(0.06, len, 5), ice, b.x + Math.cos(a) * 1.4, 1.95 - len / 2, b.z + Math.sin(a) * 1.4).rotation.x = Math.PI;
        }
      } else if (b.kind === 'crate') {
        // Hromada dřeva na saních: prkenná bedna s tmavším rámem a nadýchaným sněhem navrchu
        const wood = lambert('#a8743f'), woodDark = lambert('#7a5230');
        add(new THREE.BoxGeometry(b.w, b.h, b.d), wood, b.x, b.h / 2, b.z);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.16, b.h + 0.02, 0.16), woodDark, b.x + sx * (b.w / 2 - 0.06), b.h / 2, b.z + sz * (b.d / 2 - 0.06));
        for (let k = 1; k < 4; k++) add(new THREE.BoxGeometry(b.w + 0.04, 0.06, 0.08), woodDark, b.x, (b.h * k) / 4, b.z + b.d / 2);
        for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.12, 0.12, b.d + 0.8), woodDark, b.x + sx * (b.w / 2 - 0.15), 0.06, b.z);
        cushion(b.x, b.h, b.z, b.w * 1.04, b.d * 1.04, 0.3);
      } else if (b.kind === 'log') {
        // Padlá kláda: kmen s letokruhy na koncích a pruhem sněhu navrchu
        const along = b.w > b.d, len = Math.max(b.w, b.d), r = Math.min(b.w, b.d) / 2;
        const log = add(new THREE.CylinderGeometry(r, r * 1.05, len, 12), lambert('#7b5434'), b.x, r, b.z);
        log.rotation.set(along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0);
        for (const e of [-1, 1]) {
          const end = add(new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.04, 12), lambert('#d9b27c'), b.x + (along ? e * len / 2 : 0), r, b.z + (along ? 0 : e * len / 2));
          end.rotation.set(along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0);
        }
        const cap = add(new THREE.CapsuleGeometry(r * 0.55, len * 0.8, 4, 8), white, b.x, r * 1.75, b.z);
        cap.rotation.set(along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0);
        cap.scale.set(1, 1, 0.55);
      } else if (b.kind === 'bench') {
        // Lavička: prkna na dvou nožkách, na sedáku sníh
        const along = b.w > b.d, len = Math.max(b.w, b.d), wd = Math.min(b.w, b.d);
        const plank = lambert('#9c6b3f'), iron = lambert('#3b3f4a');
        for (const e of [-1, 1]) add(new THREE.BoxGeometry(along ? 0.15 : wd, b.h * 0.55, along ? wd : 0.15), iron, b.x + (along ? e * (len / 2 - 0.4) : 0), b.h * 0.27, b.z + (along ? 0 : e * (len / 2 - 0.4)));
        add(new THREE.BoxGeometry(along ? len : wd, 0.12, along ? wd : len), plank, b.x, b.h * 0.58, b.z);
        add(new THREE.BoxGeometry(along ? len : 0.12, b.h * 0.5, along ? 0.12 : len), plank, b.x + (along ? 0 : wd / 2), b.h * 0.85, b.z + (along ? -wd / 2 : 0));
        cushion(b.x, b.h * 0.64, b.z, (along ? len : wd) * 0.95, (along ? wd : len) * 0.95, 0.12);
      } else {
        // Sněhová hradba z kvádrů se zaobleným nadýchaným hřbetem
        const along = b.w > b.d, len = Math.max(b.w, b.d), thick = Math.min(b.w, b.d);
        const n = Math.max(2, Math.round(len / 1.25)), bl = len / n;
        for (let k = 0; k < n; k++) {
          const o = -len / 2 + bl * (k + 0.5);
          const g = new THREE.BoxGeometry(along ? bl * 0.95 : thick, b.h * 0.8, along ? thick : bl * 0.95);
          add(g, snowMats[1 + (k % 2)], b.x + (along ? o : 0), b.h * 0.4, b.z + (along ? 0 : o));
        }
        const top = add(new THREE.CapsuleGeometry(thick * 0.52, len - thick, 4, 10), white, b.x, b.h * 0.82, b.z);
        top.rotation.z = along ? Math.PI / 2 : 0;
        top.rotation.x = along ? 0 : Math.PI / 2;
        top.scale.set(1, 1, 0.75);
      }
    }
    const rockMat = [lambert('#8d97a3'), lambert('#a3adb8')];
    for (const [x, z, rad, kind] of map.rounds) {
      if (kind === 'rock') {
        // Kámen: dva zploštělé mnohostěny a sněhová čepice
        add(new THREE.DodecahedronGeometry(rad, 0), rockMat[0], x, rad * 0.45, z, x).scale.set(1, 0.62, 0.9);
        add(new THREE.DodecahedronGeometry(rad * 0.6, 0), rockMat[1], x + rad * 0.55, rad * 0.3, z - rad * 0.3, z).scale.set(1, 0.7, 1);
        add(sph(rad * 0.75, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), white, x - rad * 0.1, rad * 0.72, z).scale.set(1, 0.35, 0.85);
        continue;
      }
      if (kind === 'bush') {
        // Zasněžený keř: shluk zelených koulí se sněhem navrchu
        for (const [ox, oz, rr] of [[0, 0, 0.75], [0.45, 0.3, 0.55], [-0.4, 0.35, 0.5], [0.1, -0.45, 0.55]]) {
          add(sph(rad * rr, 10, 8), greens[1], x + ox * rad, rad * rr * 0.8, z + oz * rad);
          add(sph(rad * rr * 0.85, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2.6), white, x + ox * rad, rad * rr * 0.95, z + oz * rad);
        }
        continue;
      }
      if (kind === 'igloo') {
        // Iglú z ledových cihel: kopule s pruhy spár a vchodem natočeným ke středu
        add(sph(rad, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lambert('#f4f9fe'), x, 0, z).scale.set(1, 0.85, 1);
        for (let k = 1; k < 4; k++) {
          const yy = rad * 0.85 * Math.sin((k / 4) * Math.PI / 2), rr = rad * Math.cos((k / 4) * Math.PI / 2) * 1.005;
          add(new THREE.TorusGeometry(rr, 0.035, 4, 28), lambert('#c9dcee'), x, yy, z).rotation.x = Math.PI / 2;
        }
        const ang = Math.atan2(-x, -z);
        const door = add(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 14, 1, false, 0, Math.PI), lambert('#eef5fc'), x + Math.sin(ang) * rad * 0.9, 0, z + Math.cos(ang) * rad * 0.9, ang + Math.PI / 2);
        door.rotation.z = Math.PI / 2;
        add(new THREE.CircleGeometry(0.5, 14, 0, Math.PI), lambert('#3b4f66'), x + Math.sin(ang) * (rad * 0.9 + 0.62), 0.02, z + Math.cos(ang) * (rad * 0.9 + 0.62), ang);
        continue;
      }
      if (kind === 'drift') {
        // Závěj: několik splývajících zploštělých koulí sněhu
        for (const [ox, oz, rr, hh] of [[0, 0, 1, 0.5], [0.45, 0.25, 0.65, 0.42], [-0.5, -0.15, 0.6, 0.38], [0.1, -0.5, 0.55, 0.33]]) {
          add(sph(rad * rr, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), snowMats[(ox > 0) ? 0 : 1], x + ox * rad, 0, z + oz * rad).scale.set(1, hh * 1.4 / rr * 0.5 + 0.2, 1);
        }
        continue;
      }
      if (kind === 'tree') {
        snowyTree(x, z);
      } else {
        // Sněhulák: tři koule, šála, uhlíkové knoflíky, ruce z větviček a hrnec na hlavě
        add(sph(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), white, x, 0, z).scale.set(1, 0.25, 1);
        add(sph(0.75, 16, 12), white, x, 0.7, z);
        add(sph(0.55, 16, 12), white, x, 1.6, z);
        add(sph(0.4, 16, 12), white, x, 2.3, z);
        const coal = lambert('#1d1b2e');
        add(new THREE.TorusGeometry(0.4, 0.11, 8, 18), lambert('#e5484d'), x, 1.98, z).rotation.x = Math.PI / 2;
        add(new THREE.BoxGeometry(0.16, 0.42, 0.06), lambert('#c13a3e'), x + 0.22, 1.8, z + 0.36);
        for (const by of [1.45, 1.7, 0.95]) add(sph(0.06, 6, 4), coal, x, by, z + (by > 1.2 ? 0.53 : 0.73));
        add(new THREE.ConeGeometry(0.08, 0.42, 8), lambert('#ff8a3d'), x, 2.3, z + 0.5).rotation.x = Math.PI / 2;
        for (const ex of [-0.14, 0.14]) add(sph(0.055, 6, 4), coal, x + ex, 2.43, z + 0.34);
        for (const sx of [-1, 1]) {
          const arm = add(new THREE.CylinderGeometry(0.035, 0.05, 1, 5), bark, x + sx * 0.85, 1.85, z);
          arm.rotation.z = sx * -1.05;
        }
        add(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 14), coal, x, 2.62, z);
        add(new THREE.CylinderGeometry(0.27, 0.3, 0.42, 14), coal, x, 2.84, z);
        add(sph(0.27, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), white, x, 3.04, z).scale.set(1, 0.4, 1);
      }
    }
    // Stíny pod překážkami (tmavší sníh) – dodají hloubku bez drahých stínů
    const shade = new THREE.MeshBasicMaterial({ color: '#9fb3c8', transparent: true, opacity: 0.35, depthWrite: false });
    for (const b of map.boxes) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(b.w + 0.8, b.d + 0.8), shade);
      m.rotation.x = -Math.PI / 2;
      m.position.set(b.x + 0.35, 0.03, b.z + 0.35);
      s.add(m);
    }
    for (const [x, z, r] of map.rounds) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r * 1.5, 16), shade);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x + 0.3, 0.03, z + 0.3);
      s.add(m);
    }

    // Základny týmů: barevný kruh a vlajka
    this.flags = [];
    // Všichni proti všem (teams = 0) nemá základny.
    (this.teams ? BASES[this.teams] || BASES[2] : []).forEach(([x, z], t) => {
      const color = TEAMS[t]?.color || '#888';
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.04, z);
      s.add(ring);
      // Vlajka je skupina (žerď + látka), aby ji šlo v režimu „ukořisti vlajku“ nosit.
      const pole = new THREE.Group();
      pole.position.set(x, 0, z);
      pole.userData.home = [x, z];
      add(new THREE.CylinderGeometry(0.07, 0.07, 4, 6), lambert('#5d4037'), 0, 2, 0, 0, pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
      flag.position.set(0.8, 3.45, 0);
      flag.userData.wave = t;
      flag.userData.pole = pole;
      pole.add(flag);
      s.add(pole);
      this.flags.push(flag);
    });
    s.add(mergeStatic(world));

    // Padající sníh (na telefonu méně vloček)
    const n = phone ? 220 : 650;
    const pos = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      pos[k * 3] = (Math.random() - 0.5) * (ARENA.w + 30);
      pos[k * 3 + 1] = Math.random() * 25;
      pos[k * 3 + 2] = (Math.random() - 0.5) * (ARENA.d + 30);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const flakeMat = new THREE.PointsMaterial({ color: '#ffffff', size: phone ? 0.2 : 0.26, transparent: true, opacity: 0.9, depthWrite: false });
    // Pád vloček počítá grafická karta (výška = původní výška − čas, dokola v rozmezí 0–25 m) – procesor telefonu se nezatěžuje.
    this.flakeTime = { value: 0 };
    flakeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uFall = this.flakeTime;
      sh.vertexShader = 'uniform float uFall;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed.y = mod(transformed.y - uFall, 25.0);');
    };
    this.flakes = new THREE.Points(geo, flakeMat);
    this.flakes.frustumCulled = false;
    s.add(this.flakes);

    this.ballGeo = new THREE.SphereGeometry(0.26, 10, 8);
    this.ballMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#41536b', emissiveIntensity: 0.25 });
    this.puffGeo = new THREE.SphereGeometry(0.1, 6, 4);
    this.iceMat = new THREE.MeshLambertMaterial({ color: '#9fdcff', emissive: '#2f7fd0', emissiveIntensity: 0.45 });
    // Náhled dráhy při míření tažením: oblouk z teček a kroužek v místě dopadu.
    this.aimDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color: '#1d3f72', transparent: true, opacity: 0.75, depthTest: false }), 28);
    this.aimDots.frustumCulled = false;
    this.aimDots.renderOrder = 9;
    this.aimDots.visible = false;
    this.aimLand = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.65, 24), new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.95, depthWrite: false }));
    this.aimLand.rotation.x = -Math.PI / 2;
    this.aimLand.visible = false;
    this.scene.add(this.aimDots, this.aimLand);
    this.ballShadowGeo = new THREE.CircleGeometry(0.28, 12);
    this.ballShadowMat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false });

    // Zaměřovač: kroužek pod soupeřem, na kterého poletí koule z tlačítka ❄️
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 28), new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.9, depthWrite: false }));
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.visible = false;
    s.add(this.aimRing);
    // Kroužek pod vlastní postavičkou (ať se hráč najde i v davu)
    this.meRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false }));
    this.meRing.rotation.x = -Math.PI / 2;
    this.meRing.visible = false;
    s.add(this.meRing);
  }

  /* ---------- Postavičky (malé, ale se zřetelnou hlavou-avatarem) ---------- */
  setRoster(list) {
    const seen = new Set();
    for (const info of list) {
      seen.add(info.n);
      const old = this.players.get(info.n);
      if (old && JSON.stringify(old.info) === JSON.stringify(info)) continue;
      if (old) this.dropPlayer(old);
      this.players.set(info.n, this.makePlayer(info, old));
    }
    for (const [n, p] of this.players) if (!seen.has(n)) { this.dropPlayer(p); this.players.delete(n); }
  }

  /** Odebere postavičku a uvolní, co patří jen jí (bunda, jmenovka); sdílené tvary zůstávají. */
  dropPlayer(p) {
    this.scene.remove(p.group);
    p.body.material.dispose();
    p.label.material.map?.dispose();
    p.label.material.dispose();
    p.head.material.dispose();
  }

  makePlayer(info, old) {
    // Bez týmů má každý hráč vlastní barvu bundy (podle pořadového čísla).
    const color = TEAMS[info.team]?.color || FFA_COLORS[(info.n - 1) % FFA_COLORS.length];
    const g = new THREE.Group();
    // Tělo je v „pantu“ u nohou – při vyčerpání života se celé překlopí naznak do sněhu (andělíček).
    const pivot = new THREE.Group();
    g.add(pivot);
    // Tvary postaviček jsou pro všechny hráče společné (jen bunda je vlastní – při ochraně po oživení bliká).
    const G = SnowScene.playerGeo || (SnowScene.playerGeo = {
      body: new THREE.CapsuleGeometry(0.3, 0.38, 4, 10), scarf: new THREE.TorusGeometry(0.24, 0.07, 6, 14),
      limb: new THREE.CapsuleGeometry(0.075, 0.32, 3, 6), shadow: new THREE.CircleGeometry(0.45, 16),
      shadowMat: new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.2, depthWrite: false }),
    });
    const jacket = new THREE.MeshLambertMaterial({ color });
    const body = new THREE.Mesh(G.body, jacket);
    body.position.y = 0.55;
    pivot.add(body);
    const scarf = new THREE.Mesh(G.scarf, lambert('#ffffff'));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.9;
    pivot.add(scarf);
    // Ruce a nohy: ve stoje skoro schované, při andělíčkovi se rozmachují po sněhu.
    const limbs = [[-1, 0.82, 'arm'], [1, 0.82, 'arm'], [-1, 0.2, 'leg'], [1, 0.2, 'leg']].map(([side, y, kind]) => {
      const joint = new THREE.Group();
      joint.position.set(side * (kind === 'arm' ? 0.27 : 0.12), y, 0);
      const m = new THREE.Mesh(G.limb, kind === 'arm' ? jacket : lambert('#3b3f4a'));
      m.position.y = -0.2;
      joint.add(m);
      joint.userData = { side, kind };
      pivot.add(joint);
      return joint;
    });
    const hand = new THREE.Mesh(this.ballGeo, this.ballMat);
    hand.scale.setScalar(0.8);
    hand.position.set(0.28, 0.7, 0.3);
    pivot.add(hand);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: avatarTexture(info.avatar), transparent: true }));
    head.scale.set(1.05, 1.05, 1);
    head.position.y = 1.35;
    pivot.add(head);
    const label = textSprite(info.nick, color, { scale: this.overview ? 1.15 : 0.95 });
    label.position.y = 2.15;
    g.add(label);
    // 📖 nad hlavou: hráč odpovídá na otázku a je chráněný.
    const book = new THREE.Sprite(bookMaterial());
    book.scale.set(0.75, 0.75, 1);
    book.position.set(0, 2.75, 0);
    book.visible = false;
    g.add(book);
    const shadow = new THREE.Mesh(G.shadow, G.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    g.add(shadow);
    // Na projektoru trochu větší, aby byly vidět i ze zadní lavice.
    const scale = this.overview ? 1.8 : 1.25;
    g.scale.setScalar(scale);
    this.scene.add(g);
    return { group: g, info, buf: old?.buf || [], hp: old?.hp ?? 3, flags: 0, label, book, body, hand, head, pivot, limbs, scale, bump: 0, seen: old?.seen,
      down: 0, stepDist: 0, foot: 1, hiddenK: 0, lastMoveT: performance.now() };
  }

  /* ---------- Stopy ve sněhu a otisk andělíčka ---------- */
  initTracks() {
    const n = this.overview ? 700 : 360;
    const geo = new THREE.CircleGeometry(0.5, 10);
    geo.rotateX(-Math.PI / 2);
    this.prints = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', depthWrite: false }), n);
    this.prints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.printLife = new Float32Array(n);   // čas vzniku (ms), 0 = volné místo
    this.printNext = 0;
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < n; k++) { this.prints.setMatrixAt(k, hide); this.prints.setColorAt(k, new THREE.Color('#e4edf7')); }
    this.prints.renderOrder = 1;
    this.prints.frustumCulled = false; // stopy jsou po celé aréně, výchozí ořez podle prázdných instancí by je skryl
    this.scene.add(this.prints);
    this.angels = [];
    this.tmpM = new THREE.Matrix4();
    this.tmpQ = new THREE.Quaternion();
    this.tmpC = new THREE.Color();
    this.tmpP = new THREE.Vector3();
    this.tmpS = new THREE.Vector3();
  }

  /** Otisk boty: protáhlá šlápota natočená ve směru chůze, střídavě vlevo a vpravo. */
  addPrint(x, z, r, side, scale) {
    const k = this.printNext;
    this.printNext = (k + 1) % this.printLife.length;
    const off = 0.13 * scale * side;
    this.tmpQ.setFromAxisAngle(UP, r);
    this.tmpM.compose(this.tmpP.set(x + Math.cos(r) * off, 0.045 + (k % 7) * 0.001, z - Math.sin(r) * off), this.tmpQ,
      this.tmpS.set(0.17 * scale, 1, 0.3 * scale));
    this.prints.setMatrixAt(k, this.tmpM);
    this.printLife[k] = performance.now();
    this.prints.instanceMatrix.needsUpdate = true;
  }

  /** Stopy blednou (zapadávají sněhem) – barva se slévá s barvou dlažby. */
  fadePrints(nowT) {
    if (nowT - (this.lastFade || 0) < 120) return;
    this.lastFade = nowT;
    const fresh = PRINT_FRESH, snow = PRINT_SNOW, hide = PRINT_HIDE;
    let moved = false, live = false;
    for (let k = 0; k < this.printLife.length; k++) {
      const born = this.printLife[k];
      if (!born) continue;
      const age = (nowT - born) / 9000;
      if (age >= 1) { this.printLife[k] = 0; this.prints.setMatrixAt(k, hide); moved = true; continue; }
      this.prints.setColorAt(k, this.tmpC.copy(fresh).lerp(snow, age * age));
      live = true;
    }
    if (live) this.prints.instanceColor.needsUpdate = true;
    if (moved) this.prints.instanceMatrix.needsUpdate = true;
  }

  /** Otisk andělíčka ve sněhu (kreslený na plátno), pomalu zapadá. */
  addAngel(x, z, r, scale) {
    if (!this.angelTex) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(120,150,185,.55)';
      ctx.beginPath(); ctx.ellipse(64, 30, 15, 15, 0, 0, Math.PI * 2); ctx.fill();          // hlava
      ctx.beginPath(); ctx.moveTo(40, 52); ctx.quadraticCurveTo(64, 40, 88, 52); ctx.lineTo(104, 118); ctx.lineTo(24, 118); ctx.closePath(); ctx.fill(); // sukně z nohou
      for (const s of [-1, 1]) {                                                              // křídla z rukou
        ctx.beginPath(); ctx.moveTo(64 + s * 14, 54); ctx.quadraticCurveTo(64 + s * 60, 20, 64 + s * 56, 70); ctx.quadraticCurveTo(64 + s * 40, 66, 64 + s * 14, 70); ctx.fill();
      }
      this.angelTex = new THREE.CanvasTexture(c);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9 * scale, 1.9 * scale),
      new THREE.MeshBasicMaterial({ map: this.angelTex, transparent: true, opacity: 0.9, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, r);
    // Hlava andělíčka leží za nohama (postava padá naznak).
    m.position.set(x - Math.sin(r) * 0.7 * scale, 0.035, z - Math.cos(r) * 0.7 * scale);
    m.renderOrder = 1;
    this.scene.add(m);
    this.angels.push({ m, born: performance.now() });
  }

  /** Jsem schovaný před všemi soupeři do 25 m? (nápověda pro žáka na telefonu) */
  amHidden() {
    const me = this.local, mine = this.players.get(this.me);
    if (!me || !mine) return false;
    const near = [...this.players].filter(([n, p]) => n !== this.me && foe(p.info.team, mine.info.team) && !(p.flags & 1))
      .map(([n]) => this.posOf(n)).filter((q) => q && Math.hypot(q.x - me.x, q.z - me.z) < 25);
    if (performance.now() - (mine.lastMoveT || performance.now()) >= CAMP_MS) return false;
    return near.length > 0 && near.every((q) => this.hiddenBehind(q.x, q.z, me.x, me.z));
  }

  /* ---------- Úkryt za překážkou ---------- */
  /** Je hráč v (tx, tz) schovaný před pozorovatelem v (vx, vz)? Musí stát těsně za překážkou, která je mezi nimi. */
  hiddenBehind(vx, vz, tx, tz) {
    const NEAR = 2.2;
    for (const b of this.map.boxes) {
      if (!COVER.has(b.kind)) continue;
      const gx = Math.max(0, Math.abs(tx - b.x) - b.w / 2), gz = Math.max(0, Math.abs(tz - b.z) - b.d / 2);
      if (Math.hypot(gx, gz) > NEAR) continue;
      if (segmentHitsBox(vx, vz, tx, tz, b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2)) return true;
    }
    for (const [cx, cz, cr, kind] of this.map.rounds) {
      if (!COVER.has(kind)) continue;
      if (Math.hypot(tx - cx, tz - cz) - cr > NEAR) continue;
      if (segmentDist(cx, cz, vx, vz, tx, tz) < cr * 0.9) return true;
    }
    return false;
  }

  setMe(n) { this.me = n; }

  setLocalPose(x, z, r) { this.local = { x, z, r }; }

  /** Polohy ze serveru: [[n, x, z, r, hp, flags], …]. */
  applyWorld(list) {
    const t = performance.now();
    for (const [n, x, z, r, hp, flags] of list) {
      const p = this.players.get(n);
      if (!p) continue;
      p.buf.push([t, x, z, r]);
      if (p.buf.length > 12) p.buf.shift();
      p.hp = hp;
      p.flags = flags;
      p.seen = t;
    }
  }

  /** Ukořisti vlajku: polohy vlajek ze serveru. */
  setFlags(list) { this.flagState = list || null; }

  /** Poloha hráče teď: vlastní ze vstupu, ostatní z posledních dat. */
  posOf(n) {
    if (n === this.me && this.local) return this.local;
    const p = this.players.get(n);
    if (p?.group.visible && p.group.position) return { x: p.group.position.x, z: p.group.position.z, r: p.group.rotation.y };
    const last = p?.buf[p.buf.length - 1];
    return last ? { x: last[1], z: last[2], r: last[3] } : null;
  }

  /** Nejbližší soupeř ve výseči před hráčem (pro tlačítko ❄️ a zaměřovač). */
  findTarget(x, z, yaw, myTeam, { cone = 1.1, range = 24 } = {}) {
    let best = null;
    for (const [n, p] of this.players) {
      if (n === this.me || !foe(p.info.team, myTeam) || (p.flags & 1) || (p.flags & 8) || p.hidden || performance.now() - (p.seen || 0) > 1500) continue;
      const pos = this.posOf(n);
      if (!pos) continue;
      // Předsazení: kam soupeř doběhne, než k němu koule doletí (rychlost z posledních poloh ze serveru).
      const b = p.buf, last = b[b.length - 1], prev = b[b.length - 4] || b[0];
      let vx = 0, vz = 0;
      if (n !== this.me && last && prev && last[0] - prev[0] > 50) { vx = (last[1] - prev[1]) / ((last[0] - prev[0]) / 1000); vz = (last[2] - prev[2]) / ((last[0] - prev[0]) / 1000); }
      const flight = Math.hypot(pos.x - x, pos.z - z) / (BALL_SPEED * 0.95);
      const dx = pos.x + vx * flight - x, dz = pos.z + vz * flight - z;
      const dist = Math.hypot(dx, dz);
      if (dist > range || dist < 0.8) continue;
      const a = Math.atan2(dx, dz);
      const diff = Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)));
      if (diff > cone) continue;
      const score = diff * 6 + dist * 0.25;
      if (!best || score < best.score) best = { n, yaw: a, dist, score };
    }
    return best;
  }

  setAimTarget(n) { this.aim = n; }

  /** Bod na zemi pod místem klepnutí (pro hod klepnutím). */
  groundPoint(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.ground, hit) ? { x: hit.x, z: hit.z } : null;
  }

  /** Náhled dráhy koule z hráče (from) do bodu dopadu (to); null = skrýt. Stejná fyzika jako na serveru. */
  setAimPreview(from, to) {
    if (!from || !to) { this.aimDots.visible = false; this.aimLand.visible = false; return; }
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    const dist = Math.min(24, Math.hypot(to.x - from.x, to.z - from.z));
    const [vx, vy, vz] = ballVelocity(yaw, aimPitch(dist));
    const x0 = from.x + Math.sin(yaw) * 0.5, z0 = from.z + Math.cos(yaw) * 0.5;
    const m = new THREE.Matrix4();
    let k = 0, lx = x0, lz = z0;
    for (let t = 0.04; k < 28; t += 0.045) {
      const y = 1.0 + vy * t - 0.5 * GRAVITY * t * t;
      if (y < 0) break;
      lx = x0 + vx * t; lz = z0 + vz * t;
      this.aimDots.setMatrixAt(k++, m.makeTranslation(lx, y, lz));
    }
    for (let i = k; i < 28; i++) this.aimDots.setMatrixAt(i, m.makeScale(0, 0, 0));
    this.aimDots.instanceMatrix.needsUpdate = true;
    this.aimDots.visible = true;
    this.aimLand.position.set(lx, 0.07, lz);
    this.aimLand.visible = true;
  }

  /* ---------- Koule ---------- */
  spawnBall(b) {
    const mesh = new THREE.Mesh(this.ballGeo, b.kind === 'ice' ? this.iceMat : this.ballMat);
    if (b.kind === 'big') mesh.scale.setScalar(1.9);
    mesh.position.set(b.x, b.y, b.z);
    const shadow = new THREE.Mesh(this.ballShadowGeo, this.ballShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    this.scene.add(mesh, shadow);
    this.balls.set(b.id, { mesh, shadow, b, t0: performance.now() });
    const thrower = this.players.get(b.by);
    if (thrower) thrower.bump = 1;
  }

  removeBall(id) {
    const ball = this.balls.get(id);
    if (!ball) return;
    this.scene.remove(ball.mesh, ball.shadow);
    this.balls.delete(id);
  }

  endBall(x) {
    this.removeBall(x.id);
    // Sněhový „prášek“ v místě dopadu – při zásahu výrazně větší, s tlakovou vlnou a zatočením zasaženého
    const hit = x.hit != null;
    const n = (this.overview ? 10 : 7) * (hit ? 2.4 : 1) * (x.kind === 'big' ? 1.6 : 1);
    if (hit) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.55, 28), new THREE.MeshBasicMaterial({ color: x.kind === 'ice' ? '#7cc8ff' : '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x.x, 0.08, x.z);
      this.scene.add(ring);
      this.fx.push({ m: ring, ring: true, life: 0.55 });
      const hp = this.players.get(x.hit);
      if (hp) hp.spin = 1;
    }
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(this.puffGeo, x.kind === 'ice' ? this.iceMat : this.ballMat);
      m.position.set(x.x, Math.max(0.15, x.y), x.z);
      this.scene.add(m);
      this.fx.push({ m, vx: (Math.random() - 0.5) * 5, vy: Math.random() * 4 + 1, vz: (Math.random() - 0.5) * 5, life: 0.6 });
    }
    if (x.hit == null) return;
    const p = this.players.get(x.hit);
    if (p) p.hitFlash = 1;
    // Vlastní zásah: velké „🎯 +1“ nad soupeřem
    if (x.by != null && x.by === this.me && p) {
      const pts = (x.far ? 2 : 1) + (x.freeze ? 2 : 0);
      const s = textSprite(`${x.freeze ? '🥶' : x.far ? '🎯🔭' : '🎯'} +${pts}`, null, { w: 220, h: 80, font: 44, scale: 1.4 });
      s.position.set(p.group.position.x, 2.8, p.group.position.z);
      this.scene.add(s);
      this.fx.push({ m: s, vx: 0, vy: 2.2, vz: 0, life: 1, sprite: true });
    }
  }

  /* ---------- Vykreslení ---------- */
  frame() {
    const nowT = performance.now();
    const dt = Math.min(this.lowPower ? 0.12 : 0.05, (nowT - this.clock) / 1000);
    this.clock = nowT;
    const renderT = nowT - INTERP_DELAY;
    if (!this.overview) this.adaptQuality(nowT);

    for (const [n, p] of this.players) {
      let x, z, r;
      if (n === this.me && this.local) ({ x, z, r } = this.local);
      else {
        const b = p.buf;
        if (!b.length) { p.group.visible = false; continue; }
        let i = b.length - 1;
        while (i > 0 && b[i - 1][0] > renderT) i--;
        const a = b[Math.max(0, i - 1)], c = b[i];
        const k = c[0] === a[0] ? 1 : Math.min(1, Math.max(0, (renderT - a[0]) / (c[0] - a[0])));
        x = a[1] + (c[1] - a[1]) * k;
        z = a[2] + (c[2] - a[2]) * k;
        const dr = Math.atan2(Math.sin(c[3] - a[3]), Math.cos(c[3] - a[3]));
        r = a[3] + dr * k;
      }
      const step = Math.hypot(x - p.group.position.x, z - p.group.position.z);
      const moving = step > 0.002;
      const frozen = Boolean(p.flags & 1);
      // Přemístění (respawn na základně) není chůze – nedělá stopy.
      if (moving && step < 1.5 && !frozen) {
        p.stepDist += step;
        if (p.stepDist > 0.42 * p.scale) { p.stepDist = 0; p.foot = -p.foot; this.addPrint(x, z, r, p.foot, p.scale); }
      }
      p.group.position.set(x, 0, z);
      // Zásah: postavička se zapotácí (rychlá otočka, která dozní).
      if (p.spin > 0) p.spin = Math.max(0, p.spin - dt * 2.2);
      p.group.rotation.y = r + (p.spin ? Math.sin(p.spin * 9) * p.spin * 0.9 : 0);
      if (moving && step > 0.01) p.lastMoveT = nowT;
      p.walk = (p.walk || 0) + (moving ? dt * 14 : 0);
      p.body.position.y = 0.55 + (moving ? Math.abs(Math.sin(p.walk)) * 0.07 : 0);

      // Vyčerpaný život: pád naznak do sněhu (0,45 s) a pak andělíček rukama i nohama.
      if (frozen && !p.downT) p.downT = nowT;
      if (!frozen) p.downT = 0;
      const fall = p.downT ? Math.min(1, (nowT - p.downT) / 450) : 0;
      p.down += (fall - p.down) * Math.min(1, dt * (frozen ? 30 : 8));
      const ease = p.down * p.down * (3 - 2 * p.down);
      p.pivot.rotation.x = -ease * Math.PI / 2;
      p.pivot.position.y = ease * 0.3;
      if (fall >= 1 && !p.angelDone) { p.angelDone = true; this.addAngel(x, z, r, p.scale); }
      if (!frozen) p.angelDone = false;
      const flap = fall >= 1 ? (Math.sin((nowT - p.downT) / 170) + 1) / 2 : 0;
      for (const j of p.limbs) {
        const { side, kind } = j.userData;
        // Ve stoje ruce mírně od těla a při chůzi kmitají; v andělíčkovi se rozmachují po sněhu.
        const swing = moving && !frozen ? Math.sin(p.walk) * 0.5 * (kind === 'arm' ? 1 : -1) * side : 0;
        j.rotation.z = side * (kind === 'arm' ? 0.18 + flap * 2.2 : flap * 0.55);
        j.rotation.x = swing;
      }
      const slowed = Boolean(p.flags & 4);
      p.body.material.emissive.setRGB(0, frozen || slowed ? 0.12 : 0, frozen ? 0.25 : slowed ? 0.4 : 0);

      // Úkryt: na telefonu soupeř schovaný těsně za překážkou zmizí (a nejde na něj zamířit). Projektor vidí všechny.
      const meP = this.me != null && this.local;
      if (nowT - (p.hideT || 0) > 120) {
        p.hideT = nowT;
        p.hidden = Boolean(!this.overview && meP && n !== this.me && !frozen && foe(p.info.team, this.players.get(this.me)?.info.team)
          && nowT - (p.lastMoveT || nowT) < CAMP_MS
          && this.hiddenBehind(this.local.x, this.local.z, x, z));
      }
      p.hiddenK += ((p.hidden ? 1 : 0) - p.hiddenK) * Math.min(1, dt * 6);
      p.group.visible = (n === this.me || nowT - (p.seen || 0) < 3000) && p.hiddenK < 0.97;
      const fade = 1 - p.hiddenK;
      p.body.material.transparent = Boolean(p.flags & 2) || fade < 1;
      p.body.material.opacity = (p.flags & 2 ? 0.5 + 0.35 * Math.abs(Math.sin(nowT / 120)) : 1) * fade;
      p.head.material.opacity = fade;
      p.label.material.opacity = fade;
      p.hand.visible = !frozen;
      p.book.visible = Boolean(p.flags & 8) && !frozen;
      if (p.book.visible) p.book.position.y = 2.75 + Math.sin(nowT / 300) * 0.06;
      if (p.bump > 0) { p.bump = Math.max(0, p.bump - dt * 4); p.hand.position.z = 0.3 + p.bump * 0.35; }
      if (p.hitFlash > 0) {
        p.hitFlash = Math.max(0, p.hitFlash - dt * 3);
        p.body.material.emissive.setRGB(p.hitFlash, p.hitFlash, p.hitFlash);
      }
    }
    this.fadePrints(nowT);
    this.angels = this.angels.filter((a) => {
      const age = (nowT - a.born) / 14000;
      a.m.material.opacity = 0.9 * (1 - age);
      if (age < 1) return true;
      this.scene.remove(a.m);
      a.m.material.dispose();
      return false;
    });
    const me = this.me != null ? this.players.get(this.me) : null;
    this.meRing.visible = Boolean(me && !this.overview);
    if (this.meRing.visible) this.meRing.position.set(me.group.position.x, 0.05, me.group.position.z);
    const target = this.aim != null ? this.players.get(this.aim) : null;
    this.aimRing.visible = Boolean(target?.group.visible);
    if (this.aimRing.visible) {
      this.aimRing.position.set(target.group.position.x, 0.06, target.group.position.z);
      this.aimRing.scale.setScalar(1 + 0.12 * Math.sin(nowT / 140));
    }

    for (const ball of this.balls.values()) {
      const t = (nowT - ball.t0) / 1000;
      const { b } = ball;
      const x = b.x + b.vx * t, z = b.z + b.vz * t;
      ball.mesh.position.set(x, b.y + b.vy * t - 0.5 * GRAVITY * t * t, z);
      ball.shadow.position.set(x, 0.05, z);
      if (t > 3.5) this.removeBall(b.id);
    }
    this.fx = this.fx.filter((f) => {
      f.life -= dt;
      if (f.ring) {
        f.m.scale.setScalar(1 + (0.55 - f.life) * 7);
        f.m.material.opacity = Math.max(0, f.life * 1.6);
        if (f.life > 0) return true;
        this.scene.remove(f.m);
        f.m.material.dispose();
        return false;
      }
      f.m.position.y += f.vy * dt;
      if (f.sprite) {
        f.m.material.opacity = Math.min(1, f.life * 2);
      } else {
        f.vy -= 12 * dt;
        f.m.position.x += f.vx * dt; f.m.position.z += f.vz * dt;
        f.m.position.y = Math.max(0.05, f.m.position.y);
        f.m.scale.setScalar(Math.max(0.1, f.life / 0.6));
      }
      if (f.life > 0) return true;
      this.scene.remove(f.m);
      return false;
    });

    // Sníh padá
    this.flakeTime.value = (nowT / 1000) * 1.6;
    this.flakes.position.x = Math.sin(nowT / 2500) * 0.8;
    for (const [i, f] of this.flags.entries()) {
      f.rotation.y = Math.sin(nowT / 400 + f.userData.wave) * 0.25;
      const pole = f.userData.pole;
      const st = this.ctf && this.flagState?.[i];
      if (!pole || !st) continue;
      const carrier = st[2] ? this.players.get(st[2]) : null;
      if (carrier?.group.visible) {
        // Nosič má menší vlajku na zádech.
        const pos = st[2] === this.me && this.local ? this.local : { x: carrier.group.position.x, z: carrier.group.position.z, r: carrier.group.rotation.y };
        // Postavičky bývají zvětšené (projektor) – vlajka se zvětší s nimi, aby nezmizela v těle.
        const ps = carrier.scale || 1;
        pole.position.set(pos.x - Math.sin(pos.r) * 0.5 * ps, 0.35 * ps, pos.z - Math.cos(pos.r) * 0.5 * ps);
        pole.scale.setScalar(0.6 * ps);
      } else {
        pole.position.x += (st[0] - pole.position.x) * Math.min(1, dt * 12);
        pole.position.z += (st[1] - pole.position.z) * Math.min(1, dt * 12);
        pole.position.y = 0;
        pole.scale.setScalar(1);
      }
    }

    this.updateCamera(dt, nowT);
    this.renderer.render(this.scene, this.camera);
  }

  updateCamera(dt, nowT) {
    const cam = this.camera;
    if (this.overview || this.me == null) {
      // Projektor: celé náměstí, mírné pomalé kroužení
      const fit = Math.max(1, 1.78 / cam.aspect);
      const a = Math.sin(nowT / 9000) * 0.12;
      cam.position.set(Math.sin(a) * 52 * fit, 50 * fit, Math.cos(a) * 46 * fit);
      cam.lookAt(0, 0, 3);
      return;
    }
    // Telefon: nadhled nad vlastní postavičkou, sever nahoře (kamera se neotáčí – ovládání je jednoduché).
    const me = this.local || this.posOf(this.me) || { x: 0, z: 0 };
    const portrait = cam.aspect < 1;
    // Na výšku je vidět méně do stran, proto kamera výš (zhruba 22 × 30 m kolem hráče).
    const height = portrait ? 31 : 19, back = portrait ? 13 : 11;
    this.camWant ??= new THREE.Vector3();
    this.camPos.lerp(this.camWant.set(me.x, height, me.z + back), Math.min(1, dt * 8));
    cam.position.copy(this.camPos);
    cam.lookAt(this.camPos.x, 0, this.camPos.z - back - (portrait ? 1.5 : 0.5));
  }

  dispose() {
    this.running = false;
    window.removeEventListener('resize', this.resize);
    this.resizeObs?.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
