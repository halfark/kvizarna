# Kvízy ZŠ Moravský Beroun – školní kvízy a interaktivní prezentace

Webová aplikace pro živé kvízy ve třídě. Učitel promítá otázky na projektor, studenti odpovídají z mobilu
po naskenování QR kódu (nebo zadání PINu). Běží celá na školním serveru, data zůstávají ve škole.

## Funkce

- **Připojení studentů** přes QR kód / PIN s přezdívkou, nebo povinně přes **školní Microsoft účet** (volí učitel u každé hry).
- **Učitelé** se přihlašují účtem Microsoft 365 (Entra ID) vaší školy.
- **Typy otázek**: výběr odpovědi (i více správných), pravda/nepravda, seřazení, špendlík na obrázku,
  odhalování obrázku (dlaždice mizí s časem), napsaná odpověď (tolerance diakritiky a překlepu), word cloud, anketa, snímek.
- **Otevřená otázka** na delší odpovědi: odpovědi se zobrazují na projektoru v barevných boxech, učitel je může
  zobrazovat hned, nejdřív schvalovat, nebo sbírat skrytě a odkrýt později; jednotlivé odpovědi jde skrýt.
  Žáci i učitel dávají 👍 odpovědím ostatních, žák může poslat víc odpovědí (limit nastaví učitel), jména autorů lze skrýt.
- **Média místo textu**: obrázek, video (MP4/WebM), zvuk (MP3/M4A/OGG/WAV) nebo YouTube. U videa/zvuku lze
  odpovídání spustit ručně až po přehrání.
- **Hudba a zvuky na projektoru** (Tone.js – hudba se skládá přímo v prohlížeči, bez cizích nahrávek): původní kvízová znělka a 5 dalších stylů,
  každý jako zhruba minutová skladba,
  nebo vlastní nahraná skladba; v lobby a v kvízu jen během odpovídání. Tikání posledních 5 sekund, zvuk konce času,
  odhalení odpovědi, připojení hráče, animované načítání skóre a posuny v pořadí, fanfára. Vše jde vypnout (🔊, klávesa M).
- **Avatary zvířátek**, které si žák naklikne při připojení; zobrazují se v lobby, v pořadí a na stupních vítězů.
- **Ovládání v angličtině** u anglických kvízů (automaticky u předmětu Anglický jazyk, nebo ručně v editoru).
- **Instalace na plochu** telefonu, tabletu i počítače (Android, iOS). Ikony se generují příkazem `node scripts/make-icons.mjs`.
- **Režim prezentace**: bez bodů a časomíry, krokování šipkami ←/→, živé výsledky anket a word cloudu.
- **AI generování** přes vlastní AI každého učitele (ChatGPT, Claude, Gemini…) – kopírováním nebo přímým propojením (MCP).
- Body podle rychlosti, průběžné pořadí, stupně vítězů; **export výsledků do CSV** (otevře se v Excelu).
- **Předmět a ročník u každého kvízu** – kvízy se řadí do složek *předmět → ročník*, filtrují se podle ročníku
  a hledají podle názvu; do jiné složky je přesunete přetažením nebo tlačítkem „Přesunout“. Ročník dostává i AI,
  aby přizpůsobila obtížnost. Nabídku předmětů a nejvyšší ročník nastavíte v `.env` (`SUBJECTS`, `GRADE_MAX`).
- Sdílení kvízů mezi kolegy (se stejnými složkami a filtry), kopírování, import/export JSON.
- Obnovení stránky nebo výpadek Wi-Fi studenta nevadí – vrátí se do hry se svými body.

## Nasazení (Linux + Docker)

```bash
cp .env.example .env      # vyplňte hodnoty, viz níže
mkdir -p data && sudo chown 1000:1000 data   # kontejner běží pod neprivilegovaným uživatelem
docker compose up -d --build
```

Aplikace poslouchá na portu 3000. Před ni dejte reverzní proxy s HTTPS (Microsoft přihlášení HTTPS vyžaduje
a mobily lépe fungují s platným certifikátem). Příklad pro **Caddy** (certifikát si vyřídí sám):

```
kviz.vase-skola.cz {
    reverse_proxy localhost:3000
}
```

U **nginx** nezapomeňte na WebSockety:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 60m;
}
```

Data (databáze SQLite a nahraná média) jsou ve složce `./data` – tu zálohujte.

## Registrace aplikace v Microsoft Entra ID

1. <https://entra.microsoft.com> → **Aplikace → Registrace aplikací → Nová registrace**.
2. Název např. „Kvízy ZŠ Moravský Beroun“, typ účtů **Jen účty v tomto organizačním adresáři** (jen vaše škola).
3. Identifikátor URI přesměrování: platforma **Web**, adresa `https://kviz.vase-skola.cz/auth/callback`.
4. Z přehledu zkopírujte **ID aplikace (klienta)** → `MS_CLIENT_ID` a **ID adresáře (tenanta)** → `MS_TENANT_ID`.
5. **Certifikáty a tajné kódy → Nový tajný kód klienta** → hodnotu vložte do `MS_CLIENT_SECRET`
   (platnost tajného kódu si poznamenejte, po vypršení je třeba vytvořit nový).
6. Volitelně, pokud chcete určovat učitele podle skupiny: **Konfigurace tokenu → Přidat deklaraci skupin**
   (Skupiny zabezpečení) a ID skupiny učitelů dejte do `TEACHER_GROUP_ID`.

## Kdo je učitel

Kdo se přihlásí poprvé, je student. Učitelem se stane, když:

- jeho e-mail je v `TEACHER_EMAILS`, nebo
- odpovídá regulárnímu výrazu `TEACHER_EMAIL_REGEX` (např. `^[a-z]+\.[a-z]+@vase-skola\.cz$`, pokud mají
  studenti jiný tvar adresy), nebo
- je ve skupině `TEACHER_GROUP_ID`, nebo
- ho správce (`ADMIN_EMAILS`) povýší ručně na kartě **Uživatelé**.

## AI generování – každý učitel se svým AI

Tlačítko **✨ Vytvořit s AI** nabízí tři cesty:

1. **Z mého AI chatu** (funguje vždy, s ChatGPT, Claude, Gemini, Copilotem…): aplikace zkopíruje zadání s popisem
   formátu, učitel ho vloží do svého chatu, otázky s AI doladí a odpověď vloží zpět – kvíz se vytvoří.
2. **Propojit moje AI** (MCP konektor): učitel si vygeneruje osobní odkaz `https://…/mcp/<token>` a přidá ho do
   Claude (Nastavení → Konektory → Přidat vlastní konektor), do ChatGPT (konektor v režimu pro vývojáře) nebo do Gemini CLI.
   Pak stačí v chatu napsat, jaký kvíz chce, a AI ho uloží přímo do jeho účtu; umí i kvízy vypsat a upravit.
   Cloudové AI se musí na server dostat z internetu – konektor tedy funguje jen na veřejné HTTPS adrese.
   Odkaz funguje jako heslo; uloženy jsou jen jeho otisky (hash) a nový odkaz ten starý zneplatní.
3. **AI na serveru** (volitelné): pokud škola vyplní v `.env` klíč k API, zobrazí se i formulář generování přímo
   v aplikaci. Pokud jich je víc, učitel vybírá a výchozí určuje `AI_PROVIDER`. `OPENAI_BASE_URL` umožňuje použít
   i vlastní OpenAI-kompatibilní server (např. Ollama), aby texty neopouštěly školu.

## Lokální vyzkoušení bez Microsoftu

```bash
npm install
echo DEV_LOGIN=true > .env.local
node --env-file=.env.local server/index.js
```

Otevřete <http://localhost:3000/teacher.html> – objeví se testovací přihlášení (jen jméno a role).
Na produkci `DEV_LOGIN` nikdy nezapínejte.

## Ovládání projektoru

| Klávesa | Akce |
|---|---|
| Mezerník / → | další krok (spustit, ukončit odpovídání, další otázka) |
| ← | předchozí snímek (režim prezentace) |
| F | celá obrazovka |
| Q | zvětšit QR kód pro připojení |
| M | hudba zap/vyp |

Kliknutím na jméno v lobby hráče odeberete (nevhodná přezdívka). Tlačítkem „Zamknout připojování“ zabráníte dalším vstupům.

## Struktura

```
server/index.js      Express, API, nahrávání médií, CSV export
server/game.js       průběh hry v reálném čase (Socket.IO), bodování
server/questions.js  formát a validace otázek
server/auth.js       přihlášení Microsoft (MSAL), role
server/ai.js         generování otázek přes API školy (Anthropic / OpenAI / Azure)
server/mcp.js        MCP konektor pro AI asistenty učitelů
server/format.js     popis formátu kvízu pro AI
public/              stránky: index (vstup PINem), play (student), teacher, editor, host (projektor)
```

Požadavky mimo Docker: Node.js 22.13+ (používá vestavěné `node:sqlite`, žádné nativní moduly).

## Verze a licence

Aktuální verze je **1.2.0**, přehled změn je v [CHANGELOG.md](CHANGELOG.md).
Projekt je pod licencí [MIT](LICENSE).
