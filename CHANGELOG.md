# Změny

## 1.33.1 – 2026-12-26

- U čísla verze na úvodní stránce je datum vydání (`versionDate` v `package.json`, mění se spolu s verzí).

## 1.33.0 – 2026-12-25

- **Hra přežije restart serveru**: rozehrané hry se průběžně ukládají a po restartu, nasazení nové verze i pádu pokračují
  ve stejné otázce. Čas výpadku se nepočítá. Po výpadku delším než 30 minut se hra uzavře a výsledky se uloží.
- Odpověď odeslaná během výpadku se po obnovení spojení pošle sama.
- **Začít jako nový žák**: tlačítko po konci hry pro společné tablety. Zařízení zapomene přezdívku a avatara a odhlásí
  školní účet, výsledek zůstane učiteli.
- Žák, kterému vypadlo spojení až po konci hry, se může vrátit a pokračovat dalším kvízem.
- Skripty a styly se připraví už při sestavení obrazu Dockeru, server po startu nezatěžují.
- Test `test/restart.mjs`.

## 1.32.0 – 2026-12-25

- **Rychlejší načítání**: skripty a styly server jednou zmenší (esbuild) a zabalí, v adrese mají otisk obsahu
  a telefon si je pamatuje. Moduly se stahují naráz, 3D koulovaná má poloviční velikost.
- Service worker si seznam souborů a verzi zálohy bere ze serveru, ručně se nic nezvyšuje.
- Databáze: nové indexy, relace se neprodlužuje zápisem při každém požadavku.
- **Oprava fotobanky**: přetížené hledání Wikimedie se zopakuje a ohlásí, dřív se na den uložilo „nic nenalezeno“.
- Aktualizace knihoven (msal-node, MCP SDK, three.js), oprava zranitelnosti v knihovně hono.
- Test `test/soubory.mjs`.

## 1.31.0 – 2026-12-25

- **Nový vzhled** celé aplikace včetně her: krajiny na pozadí, plastická tlačítka, ilustrované rybaření a kavárna,
  jasnější koulovaná.
- **Po odpovědi**: žák vidí svou odpověď a správné řešení po položkách, i když nestihl odpovědět.
- **Změna odpovědi**, dokud otázka běží (učitel ji vypne při spuštění). Skóre se do konce otázky neprozradí.
- **Ovládání prstem**: přetahování u řazení a třídění, lupa u špendlíku, velká tlačítka u doplňování, větší osa, úhel a kreslení.
- Čas i v sekundách, tlačítko Odeslat dole a aktivní, až je co poslat; upozornění na pravopis.
- Opravy: zaseknutý prázdný zlomek, guma mazala podklad kresby, nečitelná jednotka u čísla, „null“ ve statistikách.
- Test `test/zmena-odpovedi.mjs`.

## 1.15.1 – 2026-12-11

- `TEACHER_EMAILS` a `ADMIN_EMAILS` přijmou adresy na více řádcích (i oddělené čárkou, středníkem nebo mezerou).

## 1.15.0 – 2026-12-10

- **Hravé ikonky**: všechny ikonky v aplikaci jsou 3D obrázky Fluent Emoji (Microsoft, MIT), na všech zařízeních stejné;
  pohár, medaile, oslava, oheň, hvězdy, tleskání, smajlíci hodnocení a zmrazení jsou animované (Noto Emoji, Google, CC BY 4.0).
  Obrázky jsou v `public/img/emoji`, seznam vytvoří `node scripts/emoji-js.mjs`.
- **Úspěšnost celé třídy** v % pod stupni vítězů na konci kvízu i koulované (nezodpovězená otázka = špatně).
- **Oznámení pro správce 🔔**: zpětná vazba žáků z každé hry (průměr, smajlíci, vzkazy) s možností vzkaz schválit nebo skrýt.
- **Zpětná vazba**: prosba, ať jsou žáci konkrétní, s příkladem vzkazu; upozornění, že vzkaz čte i vedení školy.
- **Přehlednější ovládání pro učitele**: jedno tlačítko „＋ Vytvořit kvíz“ s nabídkou (prázdný, AI, PowerPoint/PDF, import),
  počet kvízů a „Zrušit filtry“, hledání s řazením v jednom řádku, úspornější karty kvízů; dialog Spustit má režimy
  jako dlaždice a volby v oddílech Hra / Žáci / Během hry a na konci.
- Test pokroku jde spouštět opakovaně; nové testy `uspesnost-tridy` a `oznameni`.

## 1.14.0 – 2026-12-10

- **Můj pokrok** (`/pokrok`) pro žáky přihlášené školním účtem: výsledky každé hry (body, pořadí, správně/chybně),
  souhrn, graf úspěšnosti v posledních hrách a tabulka odehraných her. Odkaz na úvodní stránce a na konci hry.
- **Evidence chyb**: u každé chybné otázky žákova odpověď a správné řešení, počet opakování chyby, filtr podle kvízu.
- **Procvičování chyb**: otázky jedna po druhé (výběr, pravda/nepravda, napsaná odpověď, odhalování, seřazení);
  správná odpověď přesune chybu mezi zvládnuté, u spojování a špendlíku „Už to umím“. Správná odpověď v další hře
  chybu uzavře, nová chyba ji znovu otevře.
- **Statistiky učitele**: tabulka žáků se školním účtem z vlastních her (správce celá škola) s úspěšností a chybami,
  přehled žáka jen ke čtení. Anonymní přezdívky se neukládají.
- Test `test/pokrok.mjs`.

## 1.13.0 – 2026-12-10

- **Klíčová slova u kvízů** (vedle předmětu a ročníku): zadávají se v editoru, v nabídce ⋯ → *Složka a klíčová slova*
  i při vytvoření kvízu s AI, s klikacími návrhy z ostatních kvízů. Na kartě kvízu jako #štítky.
- **Filtrování a hledání**: řádek *Klíčová slova* nad kvízy (s počty) a klepnutí na štítek zúží seznam; hledání
  prohledává i klíčová slova, `#slovo` hledá jen v nich.
- **Řazení kvízů**: naposledy upravené, nejnovější, název, klíčové slovo, počet spuštění, hodnocení.
- Klíčová slova se přenáší do kopie, exportu/importu JSON a umí je zadat i AI přes MCP konektor.
- Test `test/klicova-slova.mjs`.

## 1.12.0 – 2026-12-10

- **Pokračování se stejnými žáky**: po skončení hry tlačítko ➡️ *Pokračovat dalším kvízem* – učitel vybere jiný kvíz
  a libovolnou aktivitu (kvíz, prezentace, koulovaná), žáci zůstanou připojení pod stejným PINem a sami naskočí
  do čekárny (body a týmy se vynulují, výsledky předchozí hry zůstávají uložené). Skončená hra čeká 2 hodiny.
- **Koule za správnou odpověď** v koulované volí učitel (1–6, výchozí 3) v dialogu Spustit i v čekárně.
- **Připojení odkazem**: adresa `…/PIN` (např. kvizy.zsmorberoun.cz/123456) otevře hru s vyplněným PINem;
  na projektoru je odkaz s tlačítkem 📋 Kopírovat odkaz (třeba pro Teams).
- **Moravský Beroun v arénách koulované**: kostel Nanebevzetí Panny Marie s bání, radnice s podloubím a sloup
  s Immaculatou (městské arény), Křížový vrch s kaplí a kamenný železniční most se soupravou (lesní arény),
  ve všech hora Slunečná na obzoru a tabule „Moravský Beroun“.
- **Výkon koulované**: na telefonech jednodušší tvary a nižší rozlišení (o ~40 % méně trojúhelníků, méně kreslení),
  sdílené tvary postaviček, uvolnění paměti po odpojených hráčích.
- **Oprava dvojníků při špatné Wi-Fi**: klíč žáka vzniká v telefonu před připojením, opakované pokusy už nevyrábějí
  „Ema 2, Ema 3…“; na projektoru se počítají jen připojení žáci a tlačítko 🧹 *Odebrat odpojené* v čekárně.
- Na počítači žáka je zakázané přibližování (Ctrl+kolečko, Ctrl +/−), Ctrl+0 zoom vrátí.
- Testy `test/dvojnici.mjs` a `test/pokracovani.mjs`.

## 1.11.0 – 2026-12-10

- **🚩 Ukořisti vlajku** v Berounské koulované (jen s týmy): vlajku soupeře sebereš dotykem a doneseš do kruhu své
  základny = +10 bodů týmu (+5 nosiči). Nosič nemůže uhýbat, po zmrazení nebo odpojení vlajku upustí, obránce ji vrátí
  dotykem (jinak sama po 15 s). Vlajka je vidět na zádech nosiče, hlášky na projektoru i telefonech.
- Volba *Pravidla* v dialogu Spustit a přepínač 🚩 Vlajky v čekárně projektoru (do startu hry).
- Test `test/koulovana-vlajka.mjs`.

## 1.10.1 – 2026-12-10

- Okno **Spustit** si pamatuje naposledy zvolený režim (kvíz / ❄️ koulovaná) – koulovaná se už omylem nespustí jako kvíz na týmy.
- Na telefonech žáků (připojení a hra) je zakázané **přibližování gestem** (dvěma prsty i dvojím ťuknutím), i v iOS Safari.

## 1.10.0 – 2026-12-10

- **Vánoční kvíz** „Christmas Songs Quiz“ (`data/kviz-vanocni-pisne.json`, k importu): 30 písní z YouTube – název, interpret
  a doplňování textu tradičních koled.
- **YouTube „jen zvuk“**: obraz i název videa jsou při otázce skryté (ekvalizér s ovládáním ⏮ ▶ ⏸), video se ukáže s výsledky.
  U viditelného videa je při otázce zakrytá lišta s názvem a vypnuté titulky. Píseň při přechodu na výsledky hraje plynule dál.
  Začátek a konec úryvku v odkazu (`&t=30&end=60`). Hudba kvízárny u otázek s videem/zvukem mlčí.
- Oprava: YouTube na projektoru nehrál (chyba 153 – kvůli Referrer-Policy serveru).
- **Řízení otázek**: automaticky / bez časovače / ✋ ručně (otázka neskončí ani když odpoví všichni). Volba při spuštění
  a přepínače ⏱ a ✋ během hry.
- **🏆 Vyhlásit výsledky** – předčasné ukončení kvízu rovnou na stupně vítězů.
- **Motiv 🎄 Vánoce**: tlačítka se sněhem na horní hraně, na úvodní obrazovce sněží a je závěj, během otázek jen jemně.
- Test `test/casovac-vysledky.mjs`.

## 1.9.0 – 2026-12-05

- **Poděkování kolegovi** za sdílený kvíz: tlačítko 💐 Poděkovat s nepovinným vzkazem (od jednoho učitele
  jedno poděkování, lze upravit i vzít zpět). Autor vidí, kdo poděkoval a s jakým vzkazem, a odznak „nové“;
  ostatní vidí jen počet. Nová tabulka `thanks`, test `test/podekovani.mjs`.

## 1.8.2 – 2026-12-04

- Fotografie z Wikimedia Commons ke kvízu Bloggers New 1 – Unit 0 & 1 v `public/img/kvizy/bloggers1/`
  (19 obrázků, autoři a licence v `ZDROJE.md` a u každé otázky).

## 1.8.1 – 2026-12-04

- Fotografie z Wikimedia Commons ke kvízu Bloggers New 2 – Unit 0 & 1 v `public/img/kvizy/bloggers2/`
  (33 obrázků, autoři a licence v `ZDROJE.md` a u každé otázky).

## 1.8.0 – 2026-12-04

- **Koulovaná – lepší koulování**:
  - **Míření**: tažením prstu po hřišti se ukáže oblouk dráhy koule a místo dopadu, puštěním se hodí. Automatické
    míření (❄️) počítá s tím, kam soupeř běží.
  - **Zásahy**: větší sněhový výbuch, tlaková vlna ve sněhu, zasažený se zapotácí; na telefonu zvuky hodu, zásahu
    a úhybu a vibrace.
  - **Speciální koule** za 3 správné odpovědi v řadě (chyba sérii nuluje): 💣 velká (2 životy, větší zásahová plocha),
    🔱 trojitý hod, 🧊 ledová (zpomalí soupeře na 3 s). Hází se tlačítkem s ikonou (na počítači Q).
  - **Taktika**: úhyb 🌀 (krátký rychlý skok, znovu za 3,5 s; na počítači Shift), zásah z dálky nad 14 m = bod navíc,
    kdo stojí na místě déle než 8 s, toho už úkryt neschová.

## 1.7.1 – 2026-12-03

- **Animované GIFy z Wikimedia Commons**: v okně 🔍 Wikimedia Commons přepínač „🎞️ Jen animované GIFy“. GIF se stáhne
  v původní podobě (zmenšenina z Wikimedie bývá nehybná), nejvýš 8 MB; u náhledů je vidět velikost souboru.

## 1.7.0 – 2026-12-03

- **Koulovaná – všichni proti všem**: v dialogu „Spustit“ u Týmy volba 👤 Všichni proti všem. Každý hraje sám za sebe,
  zasáhnout jde kohokoli, hráči se objevují na volném místě co nejdál od ostatních (žádné základny), každý má vlastní
  barvu bundy. Telefon ukazuje vlastní body a pořadí („2. z 25“), projektor vedoucího hráče a nejlepší házeče.
- **Obrázky z Wikimedia Commons** přímo v editoru (tlačítko 🔍 Wikimedia Commons u obrázku otázky či snímku): hledání
  fotografií i kreseb s náhledy, po kliknutí se obrázek stáhne na školní server (šířka do 1280 px) a uloží se k němu
  autor a licence. Ty se zobrazují pod obrázkem na projektoru, na telefonech i v editoru („📷 autor · CC BY-SA 4.0 ·
  Wikimedia Commons“), jak licence CC BY / BY-SA vyžadují. Bez API klíče; výsledky hledání si server 24 h pamatuje.

## 1.6.1 – 2026-12-03

- Aktualizované knihovny: opravy zranitelností `ws` (WebSockety pod Socket.IO, engine.io 6.6.13) a `cross-spawn`,
  msal-node 7.2.4 a další opravné verze. `npm audit` hlásí 0 zranitelností (testovací klient má `ws` přepsaný přes `overrides`).
  Docker obraz staví na Node.js 26 LTS (při sestavení se stáhne aktuální 26.x).
- Service worker: každý soubor si ověří u serveru (ani stará cache prohlížeče nevrátí starou verzi stránky), nová
  verze cache `kvz-v7` smaže zálohy předchozích verzí. Záloha slouží jen pro provoz bez připojení.

## 1.6.0 – 2026-12-02

- **Nový typ otázky Spojování** 🔗: 2–6 dvojic, každá strana může být text, obrázek nebo obojí. Žák na telefonu klepne
  vlevo a pak na dvojici vpravo (barevně označené páry), body dostane poměrně za správně spojené dvojice. Obě strany se
  vždy zamíchají (žádná dvojice nestojí vedle sebe) a projektor ukáže stejné pořadí jako telefony a po otázce správné dvojice s počtem žáků, kteří je spojili. Funguje i v koulované,
  v CSV a v zadání pro AI (MCP konektor).
- **Zpětná vazba žáků je anonymní a vzkazy schvaluje učitel**: přezdívky se neukládají ani nezobrazují, vzkazy čekají
  na schválení (smajlík bez vzkazu se schválí sám), zamítnuté se nepočítají do hodnocení. Projektor ukazuje jen souhrn.
- **Na kartě kvízu** počet spuštění, datum vytvoření a poslední úpravy a odkaz na zpětnou vazbu s počtem vzkazů ke schválení.
- **Koulovaná – stopy, andělíček a úkryty**: za hráči zůstávají ve sněhu stopy (pomalu zapadají), kdo přijde o všechny
  životy, spadne naznak do sněhu a dělá andělíčka (zůstane po něm otisk), a kdo stojí těsně za hradbou, bednou, kládou,
  kašnou, lavičkou, iglú, závějí, keřem nebo sněhulákem, toho soupeři na telefonu nevidí a nemohou na něj zamířit
  (žák vidí „🙈 Schovaný“; stopy ho ale mohou prozradit, projektor ukazuje všechny).
- Oprava: nabídka „⋯“ u karty kvízu byla oříznutá a nebyla vidět.
- Testy v `test/` (`npm test`).

## 1.5.5 – 2026-12-02

- Lépe viditelná tlačítka „Kopie“ a „⋯“ na barevných kartách kvízů (vlastní podklad a rámeček, ve světlém i tmavém režimu).
- Když se stránka nespojí se serverem, chyba říká, který dotaz selhal, místo holého „Failed to fetch“.

## 1.5.4 – 2026-12-02

- Otisk hesla z `scripts/heslo.mjs` má tvar `scrypt.sůl.otisk` (tečky místo `$`). Docker Compose a Coolify braly
  `$` v `LOCAL_ACCOUNTS` jako proměnnou („variable is not set“) a otisk poškodily, takže se nešlo přihlásit.
  Starší otisky se `$` aplikace přijímá dál.

## 1.5.3 – 2026-12-02

- `docker-compose.yml` připravený pro Coolify: všechny proměnné prostředí, doména přes `SERVICE_URL_KVIZARNA_3000`,
  automaticky vygenerovaný `SESSION_SECRET`, data v pojmenovaném svazku `kvizarna-data`. Soubor `.env` je nepovinný.
- Port 3000 pro vlastní server bez Coolify zveřejňuje `docker-compose.override.yml`.

## 1.5.2 – 2026-11-30

- Otázky mohou používat obrázky dodávané s aplikací (`/img/…`), takže kvíz importovaný na jiný server je má hned k dispozici.
- Ilustrace ke kvízu „Členy a / an / the“ (5.–6. ročník) v `public/img/kvizy/clenove/` – vlastní kresby SVG.

## 1.5.1 – 2026-11-19

- Docker obraz na Node.js 26 (aktuální LTS), nejnovější opravné verze knihoven (např. msal-node 7.2.3), `npm audit` bez zranitelností.
- Hudba projektoru (`public/audio/`) je součástí repozitáře, takže ji nasazení z gitu (např. Coolify) obsahuje.
- Návod na nasazení přes Coolify v README.

## 1.5.0 – 2026-11-12

- **Nové arény koulované** (nesouměrné): Lesní mýtina (les kolem, klády, kameny a zamrzlé jezírko), Zamrzlý rybník
  (iglú, lavička), Školní dvůr (lavičky, keře, sněhuláci, iglú), Sněhové bludiště a Sněhové závěje. Navíc
  **náhodně vygenerovaná aréna** – pokaždé jiná, vždy s volnými základnami a průchozí ze všech stran.
  Arénu učitel vybere při spuštění, výchozí je 🎲 Překvapení; projektor ukazuje její název v lobby.
- Nové překážky: klády, lavičky, kameny, keře, iglú a sněhové závěje; arény v lese mají místo domů smrkový les.

## 1.4.0 – 2026-11-06

- **Pastelový vzhled kvízů**: každý kvíz má vlastní pastelovou paletu a vzor pozadí (bubliny, kytičky, hvězdičky,
  srdíčka, obrazce, vlnky). Barva se přidělí sama podle kvízu, v editoru ji lze vybrat nebo zamíchat 🎲.
  Karty v knihovně jsou v barvách kvízu; nový výchozí motiv 🎨 Pastelový přenáší vzhled na projektor i telefony
  (světlé pozadí, tmavý text, pastelové odpovědi s kontrastem přes 7:1). Kopie a export kvízu vzhled zachovají.
- **Avatary**: větší kreslené oči s odlesky a otevřený úsměv s jazýčkem (i v koulované).
- **Koulovaná – hezčí náměstí**: zaoblené smrčky pokryté sněhem, sněhuláci se šálou, knoflíky a rukama z větviček,
  hradby ze sněhových kvádrů, sáně se dřevem, kašna se dvěma mísami, rampouchy a zamrzlou hladinou.
- Oprava: po aktualizaci serveru se koulovaná na některých zařízeních nespustila (prohlížeč míchal starou
  a novou verzi three.js z cache) – knihovny se teď vždy ověří u serveru.
- Oprava: v záhlaví telefonu se u přezdívky mohlo zobrazit „null“.

## 1.3.0 – 2026-11-06

- **Aktualizované serverové knihovny**: Express 5, multer 2 (nahrávání souborů), Microsoft přihlášení msal-node 7,
  pdf.js 6.5 a three.js 0.187 – `npm audit` bez zranitelností. Poškozený nebo příliš velký požadavek vrací srozumitelnou chybu 400 místo chyby serveru.
- **Výběr avatara** při připojení i v šatně: záložky Zvíře / Barva / Oči / Doplněk / Na krk a každá volba jako náhled avatara,
  celý formulář se vejde na displej telefonu; na projektoru avatar po převlečení poskočí.
- **Berounská koulovaná** – nový režim: 3D týmová sněhová bitva na zasněženém náměstí s kašnou (three.js). Každý žák
  běhá svou postavičkou s vlastním avatarem v pohledu z nadhledu (joystick pod palcem, klepnutím do hřiště hod na místo,
  ❄️ hod na soupeře v zaměřovači, na počítači WASD a myš), koule získává
  správnými odpověďmi (+3, po chybě krátká pauza), zásah = bod pro tým, tři zásahy soupeře zmrazí. Projektor ukazuje
  celé náměstí shora, skóre týmů, nejlepší koulaře a nejpilnějšího počtáře; délka hry 3–15 minut, učitel může přidat čas.
- **Víc sad kvízů v jedné hře**: při spuštění lze přidat další kvízy – v koulované tvoří společný balík otázek,
  v kvízu a prezentaci se připojí za sebe.
- **Týmový mód** (2–4 týmy) i pro běžný kvíz a prezentaci: rozdělení automaticky, nebo si žáci vyberou v lobby;
  učitel může hráče přesunout nebo týmy rozlosovat. Pořadí týmů podle průměru bodů na hráče, týmové stupně vítězů, tým v CSV.
- **Dotazy žáků (Q&A)**: žáci se kdykoli ptají z telefonu a hlasují 👍, učitel dotazy schvaluje, označuje jako zodpovězené
  a nejzajímavější ukáže velce na projektoru (klávesa D). Dotazy zůstanou u výsledků hry.
- **Živější lobby**: emoji reakce a sněhové koule po avatarech spolužáků na projektoru, šatna avatara přímo v lobby.
- **Vzhledy**: motivy projektoru a telefonů (Klasický, Zima, Les, Vesmír, Moře, Podzim) s jemnou animací pozadí,
  tmavý režim stránek učitele (🌓 v záhlaví, výchozí podle systému), nové doplňky avatarů (kulich, parohy, kytička,
  pirátský šátek, svatozář, zamilované oči, sluneční brýle a nově i šála, motýlek, medaile, kravata).
- **Statistiky používání**: záložka Statistiky – počet her a účastí, úspěšnost odpovědí, hodnocení, hry po týdnech,
  nejhranější kvízy, režimy a typy otázek; správce vidí celou školu a přehled učitelů.
- **Přihlášení učitele e-mailem a heslem** (LOCAL_ACCOUNTS, hash hesla, ochrana proti zkoušení hesel) – funguje i přes tunel.
- **Výběr hudby**: dvě skladby (The Morning Lead, Final Answer), volba v nastavení projektoru 🔊.
- **Nová hudba ze skladby rozdělené na úseky** (`public/audio/hudba.mp3`, úseky v `zvuky.json`): lobby, běžné a těžké otázky
  (dvojnásobné body), finále (posledních ~20 % otázek), výsledky a pořadí, závěr na stupních vítězů. Smyčky se na švu
  prolínají, takže necvakají; hudba se přepíná na začátku taktu a při ukázce správných odpovědí se ztlumí. Zvukové efekty
  jsou nově lehké (pár oscilátorů), zesílené nad hudbu, s omezovačem proti přebuzení; hlasitost hudby a efektů
  se nastavuje zvlášť (🔊). Syntetizovaná hudba (Tone.js) je pryč – na slabších počítačích u projektoru se sekala.
  Projektor je o 340 kB menší.
- **Import prezentace z PowerPointu** (.pptx, .ppt, .odp) a PDF: snímky ve stejném vzhledu jako obrázky přes celou plochu,
  nadpisy a poznámky řečníka, bez skrytých snímků. Tlačítko „📊 Z PowerPointu“ v přehledu a „📊 Vložit prezentaci“ v editoru.
  Převod dělá LibreOffice (v Docker obrazu), bez něj se z .pptx převezmou texty a obrázky.
- Poznámky pro učitele u každé otázky i snímku, na projektoru klávesa N.
- Prezentace: pruh průběhu, snímek i na telefonech žáků, body a stupně vítězů u bodovaných otázek, poděkování s avatary.
- Animace: projektor animuje i na Windows s vypnutými animačními efekty (Edge/Chrome hlásí „omezit pohyb“), volba v nastavení 🔊.
  Nově ubývající prstenec odpočtu, naskakující avatary žáků, kteří odpověděli, rostoucí sloupce výsledků, konfety u vítězů.
- Zpětná vazba žáků na konci hry (smajlík 1–5 a vzkaz): souhrn na projektoru, vzkazy u výsledků her, hodnocení na kartě kvízu, v CSV.
- Vzhled a kontrast: tmavé „sklo“ pro ovládání na projektoru (kontrast přes 7:1), čitelné vyhodnocené odpovědi, projektor
  se vejde na 1280×720 i s plnou lobby a celým pořadím, přehlednější karty kvízů (méně časté akce v nabídce ⋯), editor v jedné mřížce.
- Rychlost: komprese (gzip/brotli), menší klient Socket.IO, QR kód jako SVG místo obrázku v každé zprávě, žákům se neposílají
  nezměněné stavy, další snímek se načítá dopředu, velké fotky se před nahráním zmenšují, seznam kvízů bez čtení všech otázek.

## 1.2.0 – 2026-10-30

- Hudba hraje kapela: kytara (akordy, prstoklad, rockové tlumené údery, sólo), baskytara, bicí a elektrické piano;
  kapelou zní i odhalení odpovědi, fanfára a připojení hráče. Retro a Elektro zůstávají jako syntezátorové styly.
- Rozmezí ročníků u kvízu (např. 6.–8. ročník): kvíz je ve složce každého ročníku z rozmezí, zná ho filtr, AI i import/export.
- Zvětšení QR kódu na celou obrazovku (tlačítko v lobby, klávesa Q).
- Během spuštěného kvízu je v záhlaví projektoru adresa, PIN a malý QR kód pro dodatečné připojení.

## 1.1.0 – 2026-10-30

- Avatary zvířátek: žák si při připojení graficky vybere zvíře, barvu, oči a doplněk (lze změnit i v lobby);
  avatary tančí v lobby na projektoru, jsou v průběžném pořadí a na stupních vítězů, které se odhalují postupně.
- Jazyk ovládání podle kvízu: anglické kvízy mají ovládání žáků i projektoru v angličtině (automaticky podle předmětu,
  nebo ručně v editoru); vypnutý automatický překlad Google Translate.
- Instalace na plochu (Android i iOS): ikony, manifest, tlačítko „Přidat na plochu“ s návodem pro iPhone/iPad.
- Hudba při odpovídání je minutová skladba (intro, sloka, refrén, gradace) místo krátké smyčky; nová původní „Kvízová znělka“.
- Obrazovka projektoru a telefonu během hry nezhasíná.
- Hudba v lobby a během odpovídání (5 stylů z Tone.js nebo vlastní skladba), zvuky: tikání posledních 5 s,
  konec času, odhalení odpovědi, připojení hráče, fanfára; animované průběžné pořadí s načítáním skóre a posuny hráčů.
- Volba „Náhodně zamíchat pořadí odpovědí“ při spuštění kvízu.
- Učitel může žáka přejmenovat, nebo ho požádat o novou přezdívku (do té doby je mimo hru); seznam hráčů pod 👥.
- Vyšší kontrast barev odpovědí a textů, opravy zobrazení editoru a projektoru na telefonu a tabletu.

## 1.0.0 – 2026-10-29

První verze.

- Živé kvízy a interaktivní prezentace: projektor pro učitele, odpovídání z mobilu přes QR kód nebo PIN.
- Přihlášení učitelů školním účtem Microsoft (Entra ID), volitelně povinné i pro žáky; role učitel / správce.
- Typy otázek: výběr odpovědi, pravda/nepravda, seřazení, špendlík na obrázku, odhalování obrázku,
  napsaná odpověď, word cloud, otevřená otázka (nástěnka s hlasováním 👍 a moderací), anketa, snímek.
- Obrázky, video, zvuk a YouTube místo textu otázky; ruční spuštění odpovídání po přehrání.
- Režim prezentace bez bodů a časomíry, krokování šipkami.
- Moderace: skrytí / schvalování odpovědí u otevřené otázky, skrytí word cloudu nebo jednotlivých slov.
- Tvorba kvízů s AI vlastního učitele: kopírováním do ChatGPT / Claude / Gemini, osobním MCP konektorem,
  nebo přes AI na serveru (Anthropic, OpenAI / kompatibilní, Azure OpenAI).
- Předmět a ročník u kvízu, složky předmět → ročník, filtry a hledání; sdílení kvízů mezi učiteli (výchozí).
- Bodování podle rychlosti, průběžné pořadí, stupně vítězů, export výsledků do CSV.
- Název aplikace nastavitelný v `.env` (`APP_NAME`).
- Nasazení přes Docker, data v SQLite.
