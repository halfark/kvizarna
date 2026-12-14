// Omezení opakovaných chybných pokusů (hádání PINu her). Počítá se v paměti, po restartu serveru se vynuluje.

/** Klientská adresa ze Socket.IO spojení – stejně jako Express s „trust proxy 1“ (poslední adresa od proxy). */
export function socketIp(socket) {
  const h = socket.handshake.headers;
  if (h['cf-connecting-ip']) return String(h['cf-connecting-ip']);
  const fwd = String(h['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return fwd.at(-1) || socket.handshake.address || '?';
}

/** Počítadlo chyb na klíč (adresu) v klouzavém okně. */
export function createLimiter({ max, windowMs }) {
  const hits = new Map(); // klíč -> časy chyb
  const recent = (key) => {
    const cut = Date.now() - windowMs;
    const list = (hits.get(key) || []).filter((t) => t > cut);
    if (list.length) hits.set(key, list); else hits.delete(key);
    return list;
  };
  setInterval(() => { for (const key of hits.keys()) recent(key); }, windowMs).unref();
  return {
    blocked: (key) => recent(key).length >= max,
    fail: (key) => { const list = recent(key); list.push(Date.now()); hits.set(key, list); },
  };
}

// Celá škola může být za jednou adresou (NAT), proto je limit na adresu velkorysý:
// překlepy celé třídy se do něj vejdou, ale vyzkoušet statisíce PINů tím nejde.
export const pinByIp = createLimiter({ max: 60, windowMs: 10 * 60_000 });
export const PIN_PER_SOCKET = 10;
