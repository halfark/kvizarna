// Automatické zálohy databáze: jednou denně kopie do DATA_DIR/backups, drží se posledních BACKUP_KEEP (výchozí 14).
// Kopie vzniká přes VACUUM INTO (konzistentní i za běhu) a smažou se z ní přihlášení (sessions).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db } from './db.js';
import { config } from './config.js';

export const backupDir = path.join(config.dataDir, 'backups');
const KEEP = Math.max(0, Number.parseInt(process.env.BACKUP_KEEP ?? '14', 10) || 0);
export const BACKUP_NAME = /^kvizarna-\d{4}-\d{2}-\d{2}(?:-\d{6})?\.db$/;

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export function listBackups() {
  if (!fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir).filter((n) => BACKUP_NAME.test(n)).map((name) => {
    const st = fs.statSync(path.join(backupDir, name));
    return { name, size: st.size, at: st.mtimeMs };
  }).sort((a, b) => b.at - a.at);
}

/** Vytvoří zálohu. manual = ruční (od správce), dostane v názvu i čas, aby nepřepsala denní. */
export function backupNow({ manual = false } = {}) {
  fs.mkdirSync(backupDir, { recursive: true });
  const d = new Date();
  const time = manual ? `-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}` : '';
  const name = `kvizarna-${stamp(d)}${time}.db`;
  const final = path.join(backupDir, name);
  const tmp = `${final}.tmp`;
  fs.rmSync(tmp, { force: true });
  db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
  const copy = new DatabaseSync(tmp);
  try {
    copy.exec('DELETE FROM sessions; DELETE FROM live_games;');
    copy.exec('VACUUM');
  } finally { copy.close(); }
  fs.renameSync(tmp, final);
  prune();
  return listBackups().find((b) => b.name === name);
}

function prune() {
  // Mažou se jen nejstarší denní zálohy nad limit; ruční se počítají do limitu taky.
  listBackups().slice(Math.max(KEEP, 1)).forEach((b) => fs.rmSync(path.join(backupDir, b.name), { force: true }));
}

/** Plánovač: každou hodinu zkontroluje, jestli už dnes záloha je; první kontrola minutu po startu. */
export function scheduleBackups() {
  if (!KEEP) return console.log('Zálohy databáze jsou vypnuté (BACKUP_KEEP=0).');
  const tick = () => {
    try {
      const today = stamp();
      if (!listBackups().some((b) => b.name.startsWith(`kvizarna-${today}`))) {
        const b = backupNow();
        console.log(`Záloha databáze: ${b.name} (${Math.round(b.size / 1024)} kB)`);
      }
    } catch (e) { console.error('Záloha databáze selhala:', e.message); }
  };
  setTimeout(tick, 60_000).unref();
  setInterval(tick, 3600_000).unref();
}
