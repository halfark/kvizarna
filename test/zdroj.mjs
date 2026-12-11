// Zdroj informací u otázky a autor fotky z Wikimedia Commons (bez serveru).
import { normalizeQuestion } from '../server/questions.js';
import { author } from '../server/commons.js';

let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) bad++; };

const q = normalizeQuestion({ type: 'slide', text: 'Kde leží město', source: '  Wikipedie:  Moravský Beroun;\n kudyznudy.cz ' });
ok(q.source === 'Wikipedie: Moravský Beroun; kudyznudy.cz', 'zdroj se uloží a zbaví se nadbytečných mezer');
ok(!('source' in normalizeQuestion({ type: 'choice', text: 'x', options: [{ text: 'a', correct: true }, { text: 'b' }] })), 'prázdný zdroj se neukládá');
ok(normalizeQuestion({ type: 'slide', text: 'x', source: 'a'.repeat(900) }).source.length === 400, 'zdroj je omezený na 400 znaků');

ok(author('I would appreciate <a href="//commons.wikimedia.org/wiki/Special:EmailUser/Aktron">being notified</a> if you use my work outside Wikimedia. More of my work can be found in my <a href="//commons.wikimedia.org/wiki/Category:Geocoded_images_of_User:Aktron">personal gallery</a>.') === 'Aktron',
  'místo poznámky „I would appreciate…“ se vezme uživatelské jméno autora');
ok(author('Ola Matsson') === 'Ola Matsson', 'běžné jméno autora zůstane');
ok(author('') === 'neznámý autor', 'chybějící autor = neznámý autor');

console.log(bad ? `\n${bad} ✘` : '\nVše v pořádku.');
process.exit(bad ? 1 : 0);
