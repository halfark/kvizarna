# Kvízy ZŠ Moravský Beroun – školní kvízy a interaktivní prezentace

Webová aplikace pro živé kvízy ve třídě. Učitel promítá otázky na projektor, studenti odpovídají z mobilu
po naskenování QR kódu (nebo zadání PINu). Běží celá na školním serveru, data zůstávají ve škole.

## Funkce

- **Připojení studentů** přes QR kód, PIN nebo krátký odkaz (`…/PIN`, s tlačítkem Kopírovat na projektoru) s přezdívkou, nebo povinně přes **školní Microsoft účet** (volí učitel u každé hry).
- **Můj pokrok pro žáky se školním účtem** (`/pokrok`): kdo hraje přihlášený účtem Microsoft, tomu se ukládají
  výsledky her (body, pořadí, správně/chybně) a **evidence chyb** – u každé chybné otázky jeho odpověď a správné řešení.
  Chyby si procvičí přímo na stránce; správná odpověď (i v další hře) je přesune mezi zvládnuté. Učitel vidí
  ve **Statistikách** žáky ze svých her s úspěšností a chybami (správce celou školu). Anonymní přezdívky se neukládají.
- **Pokračování se stejnými žáky**: po skončení hry ➡️ *Pokračovat dalším kvízem* – jiný kvíz a libovolná aktivita
  pod stejným PINem, žáci se nemusí znovu připojovat.
- **Učitelé** se přihlašují účtem Microsoft 365 (Entra ID) vaší školy.
- **Obrázky z Wikimedia Commons**: v editoru tlačítko 🔍 Wikimedia Commons – vyhledá volně použitelné fotografie a kresby,
  stáhne vybranou na server a pod obrázkem uvádí autora a licenci. Přepínač „Jen animované GIFy“ hledá GIFy (do 8 MB). Nepotřebuje klíč, jen přístup serveru do internetu.
- **Ukázkový kvíz**: každému učiteli se jednou nabídne (u nového po průvodci) ukázkový kvíz se všemi 11 typy otázek –
  dostane vlastní kopii a hned ji spustí na projektoru; stačí počítač, mobilem uvidí i pohled žáka. Později je v nabídce ＋ Vytvořit kvíz.
  Obsah je v `server/demo-quiz.json`, obrázky v `public/img/ukazka/`.
- **Zdroj informací**: u každé otázky a snímku lze v editoru vyplnit „Zdroj informací“ – na projektoru se ukáže malým písmem dole
- **Ochrana osobních údajů** (`/gdpr`): prohlášení pro žáky, rodiče a učitele, odkaz je na úvodní a přihlašovací stránce. Začátkem každého školního roku (1. září) server sám anonymizuje údaje z minulých let: ve výsledcích her zůstanou jen body a počty správných odpovědí beze jmen, sebehodnocení, dotazy, pokrok a chyby žáků se smažou (`server/anonymize.js`).
- **Právě online**: v horní liště učitele je počet lidí, kteří právě používají aplikaci (žáci připojení do her a přihlášení aktivní za posledních 5 minut); po najetí myší nebo klepnutí se ukáže rozpis.
- **🏠 Domácí úkol**: v nabídce ⋯ u kvízu *Zadat jako domácí úkol* – termín, volitelně jen se školním účtem. Žáci dostanou
  odkaz `/ukol/KÓD` (i QR kód), kvíz projdou sami bez projektoru a časovače a po každé odpovědi hned vidí, jestli byla správně
  (a jaká je správná odpověď). Ankety, myšlenkové mapy a otevřené otázky se vynechají. Úkol je ve *Výsledcích her* (🔗 odkaz,
  termín, kdo neodevzdal; 📉 Rozbor; CSV), přihlášeným žákům se zapíše do *Můj pokrok* a chyby k procvičení.
- **📉 Rozbor hry**: ve *Výsledcích her* úspěšnost třídy u každé otázky od nejtěžší; z vybraných (předvybrané pod 70 %)
  jedním klikem vznikne kvíz *Opakování – …*.
- **🖨️ Tisk jako písemka** (⋯ u kvízu): verze pro žáky s místem na jméno a odpovědi a verze s řešením; tisk nebo uložení do PDF.
- **📚 Banka otázek** (editor → + Přidat otázku): hledání v otázkách vlastních a sdílených kvízů, vložená otázka je kopie.
- **Čitelnost na zařízení žáka**: tlačítko **Aa** nahoře přepíná písmo 100 / 125 / 150 %; ve větším písmu je otázka
  i odpovědi přímo na zařízení (nejen na projektoru). Nová otázka se oznámí čtečce obrazovky.
- **🪞 Nová sebehodnocení**: v horní liště učitele upozornění, když žák ve hře, kterou vedl, napsal sebehodnocení nebo dotaz.
- **🔗 Kontrola médií** (správce, karta Uživatelé): najde smazaná nebo nevložitelná videa z YouTube a nenačítající se obrázky.
- **Ochrana a zálohy**: po 10 špatných PINech z jednoho zařízení (nebo 60 za 10 minut z jedné adresy) server další pokusy
  na chvíli odmítne – PIN hry nejde uhodnout zkoušením. Přihlášení heslem se po 8 chybách na 15 minut zablokuje. Databáze
  se každý den sama zálohuje (správce: Uživatelé → 💾 Zálohy databáze).
- **Využití aplikace** (správce, Statistiky → Celá škola): aktivní učitelé a žáci dnes / za 7 / za 30 dní, účasti žáků ve hrách (i podíl se školním účtem), týdenní grafy, nejvíc lidí online najednou po dnech a kdy se nejčastěji hraje.
  (např. „Wikipedie: Moravský Beroun; Kudy z nudy“). Umí ho vyplnit i AI přes konektor (pole `source`).
- **Typy otázek**: výběr odpovědi (i více správných), pravda/nepravda, seřazení, spojování dvojic (texty i obrázky,
  body poměrně za správné dvojice), špendlík na obrázku,
  odhalování obrázku (dlaždice mizí s časem), napsaná odpověď (tolerance diakritiky a překlepu), word cloud (žák posílá slova po jednom, až 5; projektor
  skládá velký mrak, stejná slova rostou), anketa, snímek.
- **Matematika a geometrie** (otázky za body, fungují i v domácím úkolu, procvičování chyb, tisku a procvičovacích hrách):
  - *Číselná odpověď* s tolerancí a jednotkou – žák smí psát desetinnou čárku i tečku, zlomek (3/4) a jednotku za číslem.
  - *Výraz / rovnice* – klávesy x, ^, √, zlomek a závorky, hezký náhled zápisu (zlomky pod sebou, mocniny);
    uzná se každý rovnocenný zápis (2(x+3) = 2x+6, u rovnic i prohozené strany), volitelně jen přesný tvar (zkrácený zlomek).
  - *Číselná osa* – žák táhne značku po dílcích; projektor ve výsledcích ukáže, kam ukázali všichni.
  - *Zlomek v obrázku* – vybarvení dílů kruhu, obdélníku nebo pruhu (uzná i 6/8 místo 3/4).
  - *Úhel* – rameno se táhne prstem, s úhloměrem nebo bez něj (odhad); ve výsledcích paprsky všech žáků.
  - *Čtverečková síť* – obrazec s daným obsahem/obvodem, vyznačení bodů (i v souřadnicích), osová souměrnost
    (částečné body za každý správný vrchol).
- **Doplňování, třídění, popisky, škála, kreslení**:
  - *Doplňování do textu* – `[slovo]` žák píše (varianty `[moře/moři]`), `[i|y]` vybírá z nabídky (první je správně);
    body poměrně za správné mezery, diakritika se posuzuje přesně; projektor ukáže úspěšnost každé mezery.
  - *Třídění do skupin* – 2–4 skupiny, žák ťukne na položku a pak na skupinu; body poměrně za správně zařazené.
  - *Popisky na obrázek* – učitel kliká do obrázku a pojmenuje značky (i chybné popisky navíc); výsledky přímo v obrázku.
  - *Škála* (bez bodů) – hvězdičky, čísla nebo posuvník 0–100; projektor ukáže graf a průměr.
  - *Kreslení* (bez bodů) – žák kreslí prstem (barvy, tloušťka, guma, zpět; volitelně čtverečky nebo obrázek otázky
    jako podklad); projektor průběžně skládá galerii, kliknutím se kresba zvětší, jména autorů lze zobrazit.
    Kresby se do výsledků neukládají (v CSV jen „[kresba]“).
- **Otevřená otázka** na delší odpovědi: odpovědi se zobrazují na projektoru v barevných boxech, učitel je může
  zobrazovat hned, nejdřív schvalovat, nebo sbírat skrytě a odkrýt později; jednotlivé odpovědi jde skrýt.
  Žáci i učitel dávají 👍 odpovědím ostatních, žák může poslat víc odpovědí (limit nastaví učitel), jména autorů lze skrýt.
- **Média místo textu**: obrázek, video (MP4/WebM), zvuk (MP3/M4A/OGG/WAV) nebo YouTube. U videa/zvuku lze
  odpovídání spustit ručně až po přehrání. YouTube jde nastavit „jen zvuk“ (poznej píseň: obraz i název videa skryté, video se ukáže
  s výsledky); u viditelného videa je při otázce zakrytý název a titulky, píseň hraje plynule i ve výsledcích.
- **Hudba na projektoru** z jedné skladby rozdělené na smyčky: lobby, běžné a těžké otázky, finále, průběžné pořadí
  a závěr na stupních vítězů; přechody v rytmu, při ukázce odpovědí ztlumená. Zvukové efekty (odpočet, odhalení, fanfára…). Vše jde vypnout (🔊, klávesa M). Viz [Zvuky](#zvuky).
- **Avatary zvířátek**, které si žák naklikne při připojení; zobrazují se v lobby, při odpovídání (kdo už odpověděl),
  v pořadí a na stupních vítězů.
- **Animace i na školních počítačích**: Windows s vypnutými „Animačními efekty“ hlásí prohlížeči (Edge, Chrome) „omezit pohyb“;
  projektor přesto animuje. V nastavení projektoru (🔊) jde zvolit „podle systému“ nebo animace vypnout.
- **Ovládání v angličtině** u anglických kvízů (automaticky u předmětu Anglický jazyk, nebo ručně v editoru).
- **Instalace na plochu** mobilního zařízení i počítače (Android, iOS). Ikony se generují příkazem `node scripts/make-icons.mjs`.
- **Režim prezentace**: bez časomíry, krokování šipkami ←/→, pruh průběhu, živé výsledky anket a word cloudu.
  Když prezentace obsahuje bodované otázky, žáci sbírají body a na konci jsou stupně vítězů; jinak poděkování s avatary všech.
- **Import prezentace z PowerPointu** (.pptx, .ppt, .odp) nebo PDF: každý snímek se převede na obrázek ve stejném vzhledu,
  nadpisy a poznámky řečníka se převezmou, skryté snímky se vynechají. Mezi snímky pak vložíte otázky.
  Poznámky vidí jen učitel – na projektoru je ukáže klávesa N. Převod PowerPointu dělá LibreOffice (v Docker obrazu je);
  bez něj se z .pptx převezmou jen texty a obrázky a pro přesný vzhled stačí prezentaci uložit jako PDF.
- **Zpětná vazba žáků** na konci kvízu i prezentace: smajlík 1–5 a nepovinný vzkaz učiteli. Je **anonymní**, proto vzkazy
  učitel nejdřív schválí (na kartě kvízu „💬 Zpětná vazba · N ke schválení“); projektor ukazuje jen průměr a počet vzkazů,
  kolegové u sdíleného kvízu vidí jen schválené vzkazy. Na kartě kvízu je i počet spuštění.
  Před hodnocením žáky upozorní, že vzkaz pomůže jen s konkrétní myšlenkou; příliš krátký vzkaz (1–2 slova) nechá jednou přepsat.
- **Sebehodnocení žáků**: kdo má v kvízu (i v koulované) úspěšnost pod 90 %, se před hodnocením zamyslí – co může udělat,
  aby se zlepšil, čemu ještě nerozumí a případně položí otázku učiteli. Není anonymní (učitel má komu pomoct); učitel ho
  najde ve **Výsledcích her** u hry pod tlačítkem 🪞. Žák ho může přeskočit.
- **🎮 Procvičovací hry** – v dialogu ▶ Spustit mají vlastní skupinu. Každý žák odpovídá svým tempem na svém zařízení
  (otázky ze stejného balíku jako koulovaná, po špatné odpovědi 3 s pauza a ukáže se správné řešení), projektor ukazuje pořadí.
  Výsledky se ukládají do Výsledků her (CSV i se statistikou hry).
- **🎣 Rybaření**: žák si vybere moře, řeku nebo rybník (jde kdykoli změnit) – na každém místě berou jiní živočichové
  (makrela, treska, krab, chobotnice, tuňák… / pstruh, lipan, rak, štika, úhoř, sumec… / kapr, karas, lín, okoun, amur…).
  Každá správná odpověď je krok k nahození (3 kroky), pak přijde záběr a je potřeba včas ťuknout na 🎣 Zasekni – moc brzy
  ryba uteče, moc pozdě taky (pak stačí jedna odpověď na nové nahození). Ryby mají náhodnou velikost, body podle druhu
  a velikosti; občas se vyloví odpad (bota, plechovka, PET lahev, pneumatika, rybářská síť…) – malé body za úklid.
  Na místech se střídají **dočasné podmínky** (bouřka, silný vítr, mlha, medúzy, velká voda, silný proud, sinice, vedro,
  led na hladině), které prodlouží nahazování, zkrátí čas na zaseknutí, zpomalí záběr nebo přidají odpad. Projektor ukazuje
  pořadí, všechna tři místa s podmínkami a počtem rybářů, rekord hry a poslední úlovky. Délka 3–15 min, ±1 min během hry.
- **☕ Kavárna**: za správnou odpověď 10 mincí; za ně žák nakupuje suroviny (do lednice se jich vejde 6), plní objednávky
  hostů (espresso, latte, horká čokoláda, čaj, limonáda, croissant, palačinky, dort, toast – host čeká 1,5–2,5 min)
  a vydělává víc, než suroviny stály. Vylepšení: lepší kávovar a trouba (+25 % za objednávku), větší lednice, další stůl
  (víc objednávek najednou), ochranka. **Triky na soupeře** (učitel je může vypnout): hygienická kontrola (20 s nemůže
  obsluhovat), špatná recenze (30 s poloviční tržby), prohozená sůl a cukr (přijde o 3 suroviny); ochranka útok zastaví,
  napadený je pak chvíli chráněný a jeden hráč smí škodit nejvýš jednou za 20 s. Konec hry: **časový limit** (3–15 min),
  nebo **cílová částka** (300 / 500 / 800 mincí – vyhraje, kdo ji vydělá první; pojistka 30 min).
- **Grafika her**: rybaření má živou scénu (vlny, plovoucí ryby, oblaka, prut se splávkem, kruhy na vodě, šplouchnutí, výskok
  úlovku, konfety u velkého kusu) a počasí podle podmínky (déšť a blesky, vítr, mlha, medúzy, kalná voda, proud, sinice, vedro, led).
  Kavárna má výlohu s markýzou, pultem, vybavením podle vylepšení, hosty s bublinou objednávky a cedulí ZAVŘENO při kontrole;
  mince a body „vyletí“ nahoru, trpělivost hostů ukazuje barevný pruh. Na projektoru se pořadí plynule přeskupuje a nové zprávy
  se vysouvají. Animace jsou jen přes transform/opacity, ozdoby motivu se ve hře vypnou a „Omezit animace“ zastaví vše.
- **Berounská koulovaná** (❄️, také mezi procvičovacími hrami): 3D týmová sněhová bitva na mobilních zařízeních. Žáci běhají po zasněžené aréně, koule získávají
  správnými odpověďmi a koulují soupeře; projektor ukazuje celou arénu a skóre týmů. **Arény**: Zasněžené náměstí,
  Lesní mýtina, Zamrzlý rybník, Školní dvůr, Sněhové bludiště, Sněhové závěje a pokaždé jiná náhodně vygenerovaná –
  učitel vybere při spuštění, nebo nechá 🎲 Překvapení. Do hry lze vybrat **víc sad kvízů**
  najednou (společný balík otázek). Hra potřebuje WebGL (všechna běžná mobilní zařízení a prohlížeče).
- **Týmy** (2–4) v kvízu, prezentaci i koulované – automaticky, nebo si žáci vyberou v lobby. V kvízu rozhoduje průměr bodů na hráče.
- **Dotazy žáků (Q&A)**: dotazy z mobilního zařízení s hlasováním 👍, schvalování, zvýraznění na projektoru (klávesa D).
- **Lobby**: emoji reakce, sněhové koule po spolužácích na projektoru a šatna avatara.
- **Pastelový vzhled kvízu**: každý kvíz má vlastní pastelovou barvu a vzor pozadí (kytičky, hvězdičky, srdíčka…) –
  na kartě v knihovně, na projektoru i mobilních zařízeních. Vzhled se přidělí sám a v editoru jde změnit (🎲 Náhodně).
- **Řízení otázek**: automaticky (časovač), bez časovače, nebo ✋ ručně – otázka neskončí sama ani když odpoví všichni
  (např. ať dohraje video). Přepíná se při spuštění i během hry. Kvíz jde kdykoli ukončit tlačítkem 🏆 Vyhlásit výsledky.
- **⏭️ Odpočet k další otázce** (jen kvíz, ne ruční řízení) ve dvou tempech: 🚶 **normální** – výsledky otázky 8 s, průběžné pořadí 5 s a pak
  velké 3 – 2 – 1; ⚡ **rychlé** – výsledky 5 s a během pořadí rovnou 3 – 2 – 1. U nebodované otázky běží 3 – 2 – 1 hned po výsledcích.
  Tempo se volí při spuštění i během hry (⚙️ Nastavení na projektoru). Odpočet vidí projektor i žáci, projektor k 3 – 2 – 1 pípá (ztlumí se s ostatními zvuky);
  učitel ho tlačítkem ⏸ Počkat zastaví (třeba když chce otázku vysvětlit). Prezentace ani koulovaná odpočet nemají.
- **⚙️ Nastavení na projektoru**: časovač, ruční řízení, tempo a přepnutí kvíz ⇄ prezentace jsou v jednom menu, aby se ovládání
  vešlo na jeden řádek i na menším projektoru. Videa (soubor i YouTube) se na projektoru zvětší na celou volnou plochu 16 : 9.
- **Méně posouvání**: otázky, spojování, stupně vítězů i čekárna se vejdou na obrazovku projektoru (1280 × 720) i telefonu
  bez posouvání; na telefonu nejde stránku omylem přiblížit dvojím ťuknutím ani gestem (ani v čekárně a šatně).
- **🔁 Přepnutí kvíz ⇄ prezentace** během hry tlačítkem na projektoru: žáci, body, odpovědi i místo v kvízu zůstávají. Prezentace
  je bez časovače, průběžného pořadí a odpočtu; po přepnutí na kvíz uprostřed otázky začne její časovač od začátku.
- **Motivy** projektoru a mobilních zařízení (🎨 Pastelový – výchozí, Klasický, 🎄 Vánoce – sníh na tlačítkách a sněžení na úvodní obrazovce, Zima, Les, Vesmír, Moře, Podzim) a **tmavý režim** stránek učitele.
- **Průvodce pro učitele** (❓ Průvodce v horní liště): obrázková prohlídka – jak vytvořit kvíz, typy otázek, média, spuštění se třídou a zařízení (školní PC s ikonkou na ploše, tablety, projektor, mobilní zařízení žáků). Při prvním přihlášení učitele se nabídne sám.
- **Úvodní obrazovka** s logem školy (`public/img/logo-skoly.jpg`) a číslem verze aplikace.
- **Statistiky používání** (záložka Statistiky): hry, účasti, úspěšnost, hodnocení, trendy po týdnech; správce za celou školu.
- **AI generování** přes vlastní AI každého učitele (ChatGPT, Claude, Gemini…) – kopírováním nebo přímým propojením (MCP).
- Body podle rychlosti, průběžné pořadí, stupně vítězů; **export výsledků do CSV** (otevře se v Excelu).
- **Předmět a ročník u každého kvízu** – kvízy se řadí do složek *předmět → ročník*, filtrují se podle ročníku
  a hledají podle názvu; do jiné složky je přesunete přetažením nebo tlačítkem „Přesunout“. Ročník dostává i AI,
  aby přizpůsobila obtížnost. Nabídku předmětů a nejvyšší ročník nastavíte v `.env` (`SUBJECTS`, `GRADE_MAX`).
- **Klíčová slova** (např. *zlomky, opakování, Vánoce*): zadáte je v editoru, při vytvoření kvízu nebo v nabídce
  ⋯ → *Složka a klíčová slova* (s návrhy z ostatních kvízů). Na kartě se zobrazí jako #štítky – klepnutím na štítek
  nebo na řádek *Klíčová slova* nad kvízy se seznam zúží, hledání prohledává i klíčová slova (`#slovo` jen je).
  Kvízy jde řadit podle data úpravy či vytvoření, názvu, klíčového slova, počtu spuštění a hodnocení.
- Sdílení kvízů mezi kolegy (se stejnými složkami a filtry), kopírování, import/export JSON.
- Obnovení stránky nebo výpadek Wi-Fi studenta nevadí – vrátí se do hry se svými body.

## Nasazení (Linux + Docker)

```bash
cp .env.example .env      # vyplňte hodnoty, viz níže
docker compose up -d --build
```

Databáze a nahrané obrázky jsou v pojmenovaném svazku `kvizarna-data` (přežije nové sestavení). Port 3000 zveřejní
`docker-compose.override.yml`, který `docker compose` načte automaticky. Aplikace poslouchá na portu 3000. Před ni dejte reverzní proxy s HTTPS (Microsoft přihlášení HTTPS vyžaduje
a mobily lépe fungují s platným certifikátem). Příklad pro **Caddy** (certifikát si vyřídí sám):

```
kviz.vase-skola.cz {
    reverse_proxy localhost:3000
}
```

**Coolify** (HTTPS a WebSockety zařídí jeho proxy): **+ New → Public Repository** `https://github.com/halfark/kvizarna`,
větev `main`, Build Pack **Docker Compose**. U služby `kvizarna` zadejte doménu ve tvaru `https://kviz.vase-skola.cz:3000`
(číslo za dvojtečkou je port v kontejneru, ven jde přes HTTPS). V **Environment Variables** se objeví všechny proměnné
z `docker-compose.yml` – vyplňte aspoň přihlášení (`MS_…` nebo `LOCAL_ACCOUNTS`) a `ADMIN_EMAILS`. `PUBLIC_URL` se vezme
z domény a `SESSION_SECRET` Coolify vygeneruje sám. Svazek s databází (`/data`) je v **Persistent Storage** a nové nasazení
ho nesmaže. Jde to i s Build Pack **Dockerfile** – pak ručně přidejte port 3000, svazek `/data` a proměnné. Healthcheck
je v obrazu (`/healthz`).

**Zálohy:** server sám jednou denně uloží kopii databáze do `/data/backups` a drží posledních 14 (`BACKUP_KEEP`,
0 = vypnuto). Správce je stáhne nebo vytvoří ručně na kartě **Uživatelé → 💾 Zálohy databáze**. Kopie neobsahuje
přihlášení (sessions). Obnova: zastavit aplikaci, nahradit `/data/kvizarna.db` zálohou a spustit. Nahraná média
(`/data/uploads`) se zálohují spolu se svazkem `/data` – doporučeno zapnout zálohy svazku i v Coolify / na serveru.

U **nginx** nezapomeňte na WebSockety:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 110m;
}
```

Data (databáze SQLite a nahraná média) jsou ve složce `./data` – tu zálohujte.

**Restart za provozu:** rozehrané hry se průběžně ukládají a po restartu nebo nasazení nové verze pokračují ve stejné otázce;
telefony i projektor se připojí samy a čas výpadku se nepočítá. Po výpadku delším než 30 minut se hra uzavře a výsledky se uloží.

Obraz obsahuje LibreOffice pro import prezentací z PowerPointu (obraz je kvůli tomu o několik set MB větší).
Bez něj sestavte s `--build-arg LIBREOFFICE=false` (v Coolify: *Build Variables*) – import PDF funguje i tak.
Prezentace se nahrávají do `MAX_IMPORT_MB` (výchozí 100 MB); u nginx zvyšte `client_max_body_size` na stejnou hodnotu.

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

- jeho e-mail je v `TEACHER_EMAILS` (adresy oddělené čárkou nebo každá na vlastním řádku), nebo
- odpovídá regulárnímu výrazu `TEACHER_EMAIL_REGEX` (např. `^[a-z]+\.[a-z]+@vase-skola\.cz$`, pokud mají
  studenti jiný tvar adresy), nebo
- je ve skupině `TEACHER_GROUP_ID`, nebo
- ho správce (`ADMIN_EMAILS`) povýší ručně na kartě **Uživatelé**.

Na kartě **Uživatelé** může správce také **⇄ Přenést** účet: kvízy, historii her, poděkování i pokrok žáka
přesune na jiný účet (např. z místního účtu na školní Microsoft). Nový účet dostane vyšší z obou rolí, původní zůstane prázdný.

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

## Vyhledávače (Google, Bing)

Úvodní stránka má popis, kanonickou adresu, náhled pro sdílení (Open Graph) a strukturovaná data, takže ji vyhledávače
najdou pod názvem aplikace. Server sám poskytuje `/robots.txt` (zakazuje jen `/api/`, `/auth/`, `/mcp/`, `/socket.io/`)
a `/sitemap.xml` s úvodní stránkou. Stránky hry, učitele, editoru, projektoru, pokroku a přihlášení mají `noindex`,
aby se ve výsledcích hledání neobjevovaly. Popis lze změnit proměnnou `APP_DESCRIPTION`.

Aby vyhledávače o webu věděly co nejdřív, správce ho jednou zaregistruje:

1. **Google Search Console** (search.google.com/search-console) → Přidat službu → **Předpona adresy URL**
   `https://kvizy.zsmorberoun.cz` → metoda ověření **Značka HTML**. Z nabídnuté značky zkopírujte jen hodnotu `content`
   a vložte ji v Coolify do proměnné `GOOGLE_SITE_VERIFICATION`, pak **Redeploy** a v Search Console **Ověřit**.
2. V Search Console v sekci **Soubory Sitemap** odešlete `sitemap.xml` a v **Kontrole URL** požádejte o indexování úvodní stránky.
3. **Bing Webmaster Tools** (bing.com/webmasters) → **Importovat z Google Search Console** (nejjednodušší),
   nebo ověření meta značkou – hodnotu `content` vložte do `BING_SITE_VERIFICATION`. Výsledky Bingu používá i DuckDuckGo.

Zařazení do výsledků trvá obvykle několik dní až týdnů; na přesný dotaz („Kvízy ZŠ Moravský Beroun“) se stránka objeví dřív
než na obecná hesla.

## Lokální vyzkoušení bez Microsoftu

```bash
npm install
echo DEV_LOGIN=true > .env.local
node --env-file=.env.local server/index.js
```

Otevřete <http://localhost:3000/teacher.html> – objeví se testovací přihlášení (jen jméno a role).
Na produkci `DEV_LOGIN` nikdy nezapínejte.

### Přihlášení e-mailem a heslem

Bez Microsoftu (třeba když běží aplikace na notebooku za tunelem `scripts	est-se-zaky.ps1`) se učitelé mohou
přihlašovat e-mailem a heslem. Záznam pro `.env` vytvoří `node scripts/heslo.mjs ucitel@skola.cz` (heslo se uloží
jen jako hash); víc účtů oddělte čárkou v `LOCAL_ACCOUNTS`. Po 8 špatných pokusech z jedné adresy je přihlašování
na 15 minut zablokované. Testovací přihlášení (`DEV_LOGIN`) funguje vždy jen přímo na počítači se serverem.

## Berounská koulovaná

Spustíte ji v dialogu ▶ Spustit volbou **❄️ Berounská koulovaná**; zvolíte délku (3–15 min), počet týmů (2–4) a případně
další sady kvízů. Použijí se otázky typu výběr odpovědi, pravda/nepravda, napsaná odpověď, seřazení, špendlík
a odhalování obrázku s možnostmi.

- Žák začíná se 3 koulemi, za správnou odpověď dostane 3 další (počet 1–6 volí učitel v dialogu i v čekárně;
  zásobník pojme nejméně 12 koulí), po špatné 3 s počká.
- **📖 Kdo odpovídá, je chráněný**: po otevření otázky nejde žáka zasáhnout (nejvýš 20 s na otázku); ochrana končí odpovědí,
  rozběhnutím, hodem nebo zavřením otázek. Nad hlavou má 📖 a nejde na něj zamířit. Nosič vlajky ochranu nemá.
- Ve hře o vlajky se u vlastní vlajky (do 8 m od základny nebo od vlajky ležící na zemi) odpovídat nedá –
  chráněný hráč nesmí vlajku hlídat. Po oživení na základně tedy žák nejdřív kousek odejde.
- Arény zdobí stavby Moravského Berouna: kostel Nanebevzetí Panny Marie, radnice s podloubím, Immaculata,
  Křížový vrch s kaplí, kamenný železniční most, hora Slunečná a tabule „Moravský Beroun“.
- Zásah = 1 bod pro tým, třetí zásah soupeře ho na 4 s zmrazí (+2 body) a pak se objeví na základně svého týmu.
- Mobilní zařízení ukazuje arénu z nadhledu kolem vlastní postavičky (sever je vždy nahoře). Palcem v levé polovině
  obrazovky se objeví joystick, klepnutí do hřiště hodí kouli přesně tam, tlačítko ❄️ hodí na soupeře v červeném
  kroužku (podržením opakovaně), 📚 otevře otázky. Na počítači WASD/šipky, kliknutí myší hází, mezerník hází na cíl, E otázky.
- Hraje se v týmech (2–4), nebo **všichni proti všem** – každý sám za sebe, objevuje se na volném místě daleko od ostatních.
- **🚩 Ukořisti vlajku** (jen s týmy; volba *Pravidla* v dialogu Spustit, nebo tlačítko 🚩 Vlajky v čekárně až do startu):
  vlajku soupeře sebere dotykem, kdo ji donese do kruhu své základny, získá týmu +10 bodů (sobě +5). Nosič nemůže
  uhýbat, po zmrazení nebo odpojení vlajku upustí; obránce ji vrátí dotykem, jinak se sama vrátí po 15 s.
- Tažením prstu po hřišti se míří s ukázkou dráhy koule. Za 3 správné odpovědi v řadě dostane žák speciální kouli
  (💣 velká, 🔱 trojitá, 🧊 ledová), tlačítkem 🌀 uhýbá, zásah z dálky nad 14 m dává bod navíc.
- Za hráči zůstávají ve sněhu stopy. Kdo přijde o všechny životy, spadne do sněhu a dělá andělíčka. Kdo stojí těsně
  za hradbou, bednou, kládou, kašnou, iglú, závějí, keřem či sněhulákem, toho soupeři na svém zařízení nevidí (🙈 Schovaný).
- Postavičky jsou malé, ale zásahová zóna je větší než postavička, takže se dá trefit i na malém displeji.
- Na slabším zařízení se samo sníží rozlišení scény; statické objekty jsou sloučené, aby se kreslilo co nejméně.
- Server hlídá rychlost pohybu, překážky i počet koulí, takže podvádění úpravou stránky nepomůže.
- Arény jsou popsané v `public/js/snow-map.js` (sdílí je server i prohlížeč) a nemusí být souměrné. Kolem všech
  základen je vždy volno a z každé základny se dá dojít ke všem ostatním – náhodnou arénu generátor kontroluje sám
  a ze stejného semínka ji postaví server i všechna mobilní zařízení stejně.

## Ovládání projektoru

| Klávesa | Akce |
|---|---|
| Mezerník / → | další krok (spustit, ukončit odpovídání, další otázka) |
| ← | předchozí snímek (režim prezentace) |
| F | celá obrazovka |
| Q | zvětšit QR kód pro připojení |
| M | hudba zap/vyp |
| N | poznámky ke snímku/otázce (vidí je i třída, pokud projektor zrcadlí obrazovku) |
| D | dotazy žáků (Q&A) |

Kliknutím na jméno v lobby hráče přejmenujete, přesunete do jiného týmu nebo odeberete (nevhodná přezdívka). Tlačítkem „Zamknout připojování“ zabráníte dalším vstupům.

## Zvuky

Na výběr jsou dvě skladby (v nastavení projektoru 🔊 → Skladba): *The Morning Lead* (`public/audio/hudba.mp3`, svěží
kytara) a *Final Answer* (`public/audio/final-answer.mp3`, energická). Každá je rozdělená na úseky; kde který začíná
a končí (v sekundách), popisuje `public/audio/zvuky.json` v poli `tracks`. Úseky skladby *The Morning Lead*:

| Úsek | Kdy hraje | Čas |
|---|---|---|
| `lobby` | čekání na hráče (smyčka) | 0:00–0:16 |
| `question_normal` | odpovídání (smyčka) | 0:16–0:48 |
| `leaderboard` | průběžné pořadí (smyčka) | 0:48–1:20 |
| `question_hard` | otázky za dvojnásobné body – gradace (smyčka) | 1:36–1:52 |
| `final_sprint` | posledních ~20 % otázek, u kvízu od 4 otázek (smyčka) | 1:52–2:24 |
| `podium_outro` | konec hry, stupně vítězů (jednou) | 2:24–2:42 |

Při ukázce správných odpovědí hraje dál hudba otázky, jen ztlumená. V režimu prezentace hraje jen lobby a závěr.
Hudba se přepíná na začátku taktu (podle `"bpm"` a `"beatsPerBar"` v `zvuky.json`, skladba má 120 BPM), smyčky se
na hranici prolnou (40 ms), takže necvakají, i když skladba v místě střihu „skáče“. Chybějící úsek se nahradí podobným (např. `final_sprint` → `question_hard` → `question_normal`).

Další skladbu přidáte zápisem do `tracks` (`id`, `label`, `file`, `bpm`, `sprites`) a nahráním souboru do `public/audio/`.

Efekty (tikání, konec času, odhalení, připojení hráče, načítání skóre, posun v pořadí, fanfára) jsou krátké zvuky
syntetizované přímo v prohlížeči (pár oscilátorů, nezatěžují počítač). Chcete-li vlastní, přidejte do souboru úseky
`tick`, `tickLast`, `timeUp`, `reveal`, `join`, `scoreTick`, `swoosh`, `fanfare` (`{ "start": 180, "end": 180.2 }`) – mají přednost. Jinou skladbu nasadíte výměnou
souboru a časů v `zvuky.json` (pole `file` je název souboru; MP3 i Ogg fungují v Chrome, Edge i Firefoxu).

## Struktura

```
server/index.js      Express, API, nahrávání médií, CSV export
server/assets.js     skripty a styly pro prohlížeč: zmenšení, komprese, otisk obsahu v adrese
server/livestore.js  průběžné ukládání rozehraných her a jejich obnova po restartu
server/game.js       průběh hry v reálném čase (Socket.IO), bodování
server/questions.js  formát a validace otázek
server/auth.js       přihlášení Microsoft (MSAL), role
server/ai.js         generování otázek přes API školy (Anthropic / OpenAI / Azure)
server/mcp.js        MCP konektor pro AI asistenty učitelů
server/format.js     popis formátu kvízu pro AI
server/slides.js     import prezentací: čtení .pptx, převod přes LibreOffice do PDF
server/snow.js       Berounská koulovaná: pohyb, let koulí, zásahy, otázky za koule
server/minigames.js  procvičovací hry rybaření a kavárna (pravidla, body, podmínky, objednávky, triky)
public/js/minigame-data.js  ryby, odpad, podmínky, suroviny, menu a vylepšení (česky i anglicky, sdílí server i klient)
public/js/minigame-ui.js    obrazovka rybaření / kavárny na zařízení žáka a přehled na projektoru
server/progress.js   pokrok žáků se školním účtem: výsledky her, evidence chyb, procvičování
server/grading.js    vyhodnocení odpovědí (kvíz i koulovaná)
public/js/mathq.js   matematické otázky: rozbor výrazů, rovnocennost, síť, úhly, zlomky (sdílí server i klient)
public/js/mathui.js  ovládání matematických otázek pro žáky a obrázky pro projektor, editor a tisk
public/js/moreq.js   doplňování, třídění, popisky, škála, kreslení: kontrola a hodnocení (sdílí server i klient)
public/js/moreui.js  ovládání těchto otázek pro žáky, projektor (i galerie kreseb)
public/              stránky: index (vstup PINem), play (student), teacher, editor, host (projektor)
public/js/slides-import.js  vykreslení PDF po snímcích (pdf.js) a nahrání jako obrázky
public/js/snow3d.js  3D scéna koulované (three.js), public/js/snow-map.js mapa sdílená se serverem
```

Testy (běžící server s `DEV_LOGIN=true` na localhost:3000): `npm test`.

Požadavky mimo Docker: Node.js 22.13+ (používá vestavěné `node:sqlite`, žádné nativní moduly).
Pro věrný import PowerPointu nainstalujte LibreOffice (najde se sám, jinak `SOFFICE_PATH`).

## Verze a licence

Aktuální verze je **1.33.0**, přehled změn je v [CHANGELOG.md](CHANGELOG.md).
Projekt je pod licencí [MIT](LICENSE).

Ikonky: [Fluent Emoji 3D](https://github.com/microsoft/fluentui-emoji) © Microsoft (MIT) a animované
[Noto Emoji](https://googlefonts.github.io/noto-emoji-animation/) © Google (CC BY 4.0), podrobnosti v
[public/img/emoji/LICENSE.md](public/img/emoji/LICENSE.md).
