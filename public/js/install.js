// Tlačítko „Přidat na plochu“: Android/Chrome nabídne instalaci, na iPhonu/iPadu ukážeme návod.
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferred = null;

export function installButton(btn) {
  if (standalone || !btn) return;
  const show = () => btn.classList.remove('hidden');
  if (ios) show();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    show();
  });
  window.addEventListener('appinstalled', () => btn.classList.add('hidden'));
  btn.addEventListener('click', async () => {
    if (deferred) {
      deferred.prompt();
      await deferred.userChoice.catch(() => {});
      deferred = null;
      return;
    }
    if (ios) iosHelp();
  });
}

function iosHelp() {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<h2>Přidat na plochu</h2>
    <ol style="line-height:1.8;padding-left:1.2em">
      <li>Otevřete stránku v <b>Safari</b>.</li>
      <li>Klepněte na <b>Sdílet</b> <span aria-hidden="true">(čtvereček se šipkou ↑)</span>.</li>
      <li>Zvolte <b>Přidat na plochu</b> a potvrďte <b>Přidat</b>.</li>
    </ol>
    <div style="text-align:right"><button class="btn">Rozumím</button></div>`;
  dlg.querySelector('button').onclick = () => dlg.close();
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
