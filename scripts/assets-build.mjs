// Připraví zmenšené a zabalené skripty a styly do assets-cache/ (spouští se při sestavení obrazu Dockeru).
// Bez něj server funguje taky, jen si soubory po startu připraví sám.
import { appAssets, ASSETS_DIR } from '../server/assets.js';

const t = Date.now();
const n = await appAssets({ production: true, cacheDir: null }).build(ASSETS_DIR);
console.log(`Připraveno ${n} souborů za ${((Date.now() - t) / 1000).toFixed(1)} s`);
