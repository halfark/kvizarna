// Skripty a styly pro prohlížeč: zmenšené (esbuild), předem zabalené (brotli/gzip) a s otiskem obsahu v adrese.
// Telefon si je tak stáhne jednou, příště se serveru ani neptá, a server je nebalí pro každého žáka znovu.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip);
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const YEAR = 'public, max-age=31536000, immutable';
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param {Record<string, string>} mounts  adresa (složka s lomítkem na konci, nebo jeden soubor) → cesta na disku
 * @param {{ production?: boolean, minify?: boolean, cacheDir?: string }} opts  mimo produkci se hlídá změna souborů a kód se nezmenšuje;
 *   cacheDir = složka s hotovými soubory z sestavení (scripts/assets-build.mjs), jméno je otisk obsahu
 */
export function createAssets(mounts, { production = false, minify = production, cacheDir = null } = {}) {
  const files = new Map();     // adresa → { url, file, mtime, hash, raw, deps, out }
  let esbuild;

  function locate(url) {
    for (const [prefix, target] of Object.entries(mounts)) {
      if (!prefix.endsWith('/')) { if (url === prefix) return target; continue; }
      const name = url.startsWith(prefix) ? url.slice(prefix.length) : '';
      if (/^[\w.-]+\.(js|css)$/.test(name)) return path.join(target, name);
    }
    return null;
  }

  function entry(url) {
    const known = files.get(url);
    if (known && production) return known;
    const file = locate(url);
    if (!file) return null;
    let mtime;
    try { mtime = fs.statSync(file).mtimeMs; } catch { return null; }
    if (known?.mtime === mtime) return known;
    const raw = fs.readFileSync(file);
    const e = { url, file, mtime, raw, hash: crypto.createHash('sha256').update(minify ? 'min:' : 'raw:').update(raw).digest('base64url').slice(0, 10), out: null };
    e.deps = url.endsWith('.js') ? staticImports(raw.toString('utf8'), url) : [];
    files.set(url, e);
    return e;
  }

  /** Adresy, které modul načítá hned (dynamické import() se nepočítá). */
  function staticImports(code, url) {
    const deps = [];
    for (const m of code.matchAll(/^(?:import|export)\s*(?:[^'";()]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)) {
      if (/^[./]/.test(m[1])) deps.push(new URL(m[1], `http://x${url}`).pathname);
    }
    return deps;
  }

  async function shrink(e) {
    if (!minify || /\.min\.js$/.test(e.url)) return e.raw;
    try {
      esbuild ??= await import('esbuild');
      const r = await esbuild.transform(e.raw.toString('utf8'), { loader: e.url.endsWith('.css') ? 'css' : 'js', minify: true, legalComments: 'inline', charset: 'utf8' });
      return Buffer.from(r.code);
    } catch (err) {
      console.warn(`⚠ ${e.url} se nepodařilo zmenšit, posílá se původní soubor: ${err.message}`);
      return e.raw;
    }
  }

  function cached(e) {
    if (!cacheDir || !minify) return null;
    try {
      const [plain, br, gz] = ['', '.br', '.gz'].map((x) => fs.readFileSync(path.join(cacheDir, e.hash + x)));
      return { plain, br, gz };
    } catch { return null; }
  }

  // Balí se jednou; kdo přijde mezitím, počká na stejný výsledek.
  const output = (e) => (e.out ??= (async () => {
    const ready = cached(e);
    if (ready) { e.raw = null; return ready; }
    const plain = await shrink(e);
    // Nejvyšší stupeň jen při sestavení obrazu (cacheDir se teprve plní); za běhu by zbytečně zatížil server.
    const quality = !production ? 5 : cacheDir ? 6 : 11;
    const [br, gz] = await Promise.all([
      brotli(plain, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: plain.length } }),
      gzip(plain, { level: production ? 9 : 6 }),
    ]);
    if (production) e.raw = null;
    return { plain, br, gz };
  })());

  const versioned = (url) => { const e = entry(url); return e ? `${url}?v=${e.hash}` : url; };

  function list() {
    const urls = [];
    for (const [prefix, target] of Object.entries(mounts)) {
      if (!prefix.endsWith('/')) urls.push(prefix);
      else for (const f of fs.readdirSync(target)) if (locate(prefix + f)) urls.push(prefix + f);
    }
    return urls.filter((u) => entry(u));
  }

  function graph(url, seen = new Set()) {
    const e = entry(url);
    if (!e || seen.has(url)) return seen;
    seen.add(url);
    e.deps.forEach((d) => graph(d, seen));
    return seen;
  }

  /** Doplní do stránky otisky souborů, mapu modulů a seznam modulů ke stažení naráz (jinak se odhalují postupně). */
  function html(source) {
    const entries = [...source.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
    for (const m of source.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) entries.push(...staticImports(m[1].replace(/^\s+/gm, ''), '/'));
    let out = source;
    if (entries.length) {
      const map = { imports: Object.fromEntries(list().filter((u) => u.endsWith('.js') && u !== '/vendor/socket.io.min.js').map((u) => [u, versioned(u)])) };
      const modules = [...new Set(entries.flatMap((u) => [...graph(u)]))];
      const head = `<script type="importmap">${JSON.stringify(map)}</script>\n${modules.map((u) => `<link rel="modulepreload" href="${versioned(u)}">`).join('\n')}\n`;
      out = out.replace(/<link rel="stylesheet"/, (m) => head + m);
    }
    return out.replace(/(<(?:link rel="stylesheet" href|script (?:type="module" )?src)=")([^"?]+)"/g, (_, a, url) => `${a}${versioned(url)}"`);
  }

  /** Service worker: seznam souborů pro práci bez připojení a jméno zálohy podle obsahu – při změně se obnoví samo. */
  function serviceWorker(source, entries, extra = []) {
    const shell = [...new Set(entries.flatMap((u) => [...graph(u)]))].map(versioned);
    const key = crypto.createHash('sha256').update(source).update(shell.join()).digest('base64url').slice(0, 10);
    return source.replace(new RegExp(escRe("'{{CACHE}}'")), JSON.stringify(`kvz-${key}`)).replace(new RegExp(escRe("['{{SHELL}}']")), JSON.stringify([...extra, ...shell]));
  }

  async function middleware(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const e = entry(req.path);
    if (!e) return next();
    try {
      const { plain, br, gz } = await output(e);
      const enc = req.acceptsEncodings('br', 'gzip', 'identity');
      const body = enc === 'br' ? br : enc === 'gzip' ? gz : plain;
      res.set({ 'Content-Type': TYPES[path.extname(e.url)], ETag: `"${e.hash}-${body === br ? 'b' : body === gz ? 'g' : 'p'}"`, Vary: 'Accept-Encoding',
        // Napevno se ukládá jen přesná verze. Starý otisk (stránka otevřená před aktualizací) se musí příště ověřit.
        'Cache-Control': req.query.v === e.hash ? YEAR : 'no-cache' });
      if (body !== plain) res.set('Content-Encoding', enc);
      if (req.fresh) return res.status(304).end();
      res.set('Content-Length', String(body.length));
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) { return next(err); }
  }

  /** Připraví všechno hned po startu, ať první třída nečeká. Po jednom, aby server mezitím odpovídal. */
  async function warm() {
    for (const url of list()) await output(entry(url)).catch(() => {});
    await esbuild?.stop?.();   // pomocný proces esbuildu už není potřeba
  }

  /** Uloží hotové soubory do složky (při sestavení obrazu Dockeru), server je pak po startu jen načte. */
  async function build(dir) {
    fs.mkdirSync(dir, { recursive: true });
    const all = list();
    for (const url of all) {
      const e = entry(url);
      const { plain, br, gz } = await output(e);
      for (const [x, data] of [['', plain], ['.br', br], ['.gz', gz]]) fs.writeFileSync(path.join(dir, e.hash + x), data);
    }
    await esbuild?.stop?.();
    return all.length;
  }

  return { middleware, html, serviceWorker, versioned, warm, build };
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ASSETS_DIR = path.join(root, 'assets-cache');
/** Soubory této aplikace. */
export const appAssets = ({ production, cacheDir = ASSETS_DIR }) => createAssets({
  '/js/': path.join(root, 'public', 'js'),
  '/css/': path.join(root, 'public', 'css'),
  // 3D Berounská koulovaná, stahuje se jen při této hře. Jen dva potřebné soubory, ne celá knihovna.
  '/vendor/three/three.module.js': path.join(root, 'node_modules', 'three', 'build', 'three.module.js'),
  '/vendor/three/three.core.js': path.join(root, 'node_modules', 'three', 'build', 'three.core.js'),
  '/vendor/socket.io.min.js': path.join(root, 'node_modules', 'socket.io', 'client-dist', 'socket.io.min.js'),
}, { production, cacheDir });
