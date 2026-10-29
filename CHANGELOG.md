# Změny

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
