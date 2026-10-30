# Změny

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
