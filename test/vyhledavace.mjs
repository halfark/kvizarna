// Test: úvodní stránka je připravená pro vyhledávače (Google, Bing), ostatní stránky se neindexují.
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };

const robots = await fetch(L + '/robots.txt');
const rt = await robots.text();
ok(robots.ok && /text\/plain/.test(robots.headers.get('content-type')), 'robots.txt existuje');
ok(/User-agent: \*/.test(rt) && /Allow: \/\n/.test(rt) && /Disallow: \/api\//.test(rt), 'robots.txt povoluje web a zakazuje API');
const sm = /Sitemap: (\S+)/.exec(rt)?.[1] || '';
ok(sm.endsWith('/sitemap.xml'), 'robots.txt odkazuje na mapu webu');

const site = await fetch(L + '/sitemap.xml');
const st = await site.text();
ok(site.ok && /xml/.test(site.headers.get('content-type')) && /<urlset[\s\S]*<loc>[^<]+\/<\/loc>/.test(st), 'sitemap.xml obsahuje úvodní stránku');

const home = await (await fetch(L + '/')).text();
ok(/<meta name="description" content="[^"]{40,}">/.test(home), 'úvodní stránka má popis');
ok(/<link rel="canonical" href="[^"]+\/">/.test(home), 'úvodní stránka má kanonickou adresu');
ok(/property="og:title"/.test(home) && /application\/ld\+json/.test(home), 'náhled pro sdílení a strukturovaná data');
ok(!/name="robots"/.test(home), 'úvodní stránka se smí indexovat');
ok(!/\{\{[A-Z_]+\}\}/.test(home), 'žádná nevyplněná šablona');
ok(!/google-site-verification" content=""/.test(home), 'bez nastavení se prázdná ověřovací značka nevkládá');

for (const p of ['/play.html', '/login.html', '/pokrok.html']) {
  const t = await (await fetch(L + p)).text();
  ok(/<meta name="robots" content="noindex">/.test(t), `${p} má noindex`);
}
