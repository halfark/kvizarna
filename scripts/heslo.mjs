// Vytvoří záznam pro LOCAL_ACCOUNTS (přihlášení e-mailem a heslem): node scripts/heslo.mjs ucitel@skola.cz
// Heslo se zadá na výzvu (nezůstane v historii příkazů). Výstup vložte do .env:  LOCAL_ACCOUNTS=email:hash
import crypto from 'node:crypto';
import readline from 'node:readline';

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email.includes('@')) {
  console.error('Použití: node scripts/heslo.mjs ucitel@skola.cz');
  process.exit(1);
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Heslo: ', (password) => {
  rl.close();
  if (password.length < 8) { console.error('Heslo musí mít aspoň 8 znaků.'); process.exit(1); }
  const salt = crypto.randomBytes(16);
  // Tečky místo $ – Docker Compose a Coolify by $ v hodnotě proměnné braly jako další proměnnou.
  const hash = `scrypt.${salt.toString('base64')}.${crypto.scryptSync(password, salt, 32).toString('base64')}`;
  console.log(`\nLOCAL_ACCOUNTS=${email}:${hash}`);
  console.log('(víc účtů oddělte čárkou)');
});
