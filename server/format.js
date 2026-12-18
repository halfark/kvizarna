// Popis formátu kvízu pro AI asistenty – sdílí ho MCP konektor i ruční „zkopíruj do ChatGPT/Claude/Gemini“.

export const FORMAT_GUIDE = `Kvíz je JSON objekt {"title": "...", "description": "...", "subject": "Matematika", "grade": 7, "questions": [...]}.
"subject" je předmět, "grade" ročník (1–9 ZŠ; 10–13 = 1.–4. ročník SŠ), u rozmezí ročníků navíc "gradeTo" (např. 6 až 8)
– obtížnost a slovní zásobu otázek přizpůsob ročníku.
"lang": "en" pro kvízy v angličtině (žáci pak mají ovládání v angličtině), jinak "cs".
Každá otázka má "type", "text" (max ~120 znaků) a volitelně "time" (sekundy na odpověď, 10–120, výchozí 20),
"points" ("standard" | "double" | "none") a "media" ({"kind": "image"|"video"|"audio"|"youtube", "url": "https://..."}).
U YouTube lze přidat "hidden": true – hraje jen zvuk bez obrazu a titulku (např. „poznej píseň“), video se ukáže s výsledky.
Začátek a konec úryvku: v odkazu "&t=30&end=60" (sekundy).

Typy otázek:
- "choice": výběr odpovědi. "options": [{"text": "...", "correct": true|false}] (2–6 možností, max 80 znaků).
  "multi": true, pokud je správných víc.
- "truefalse": tvrzení, "answer": true|false.
- "match": spojování dvojic. "pairs": [{"left": {"text": "..."}, "right": {"text": "..."}}] (2–6 dvojic, max 80 znaků;
  místo textu nebo k němu může být "img": "https://..." s obrázkem). Pravá strana se studentům zamíchá.
- "order": seřazení. "items": položky ve SPRÁVNÉM pořadí (2–8), studentům se zamíchají. V "text" uveď kritérium.
- "text": krátká napsaná odpověď. "accepted": všechny přijatelné varianty (velikost písmen a diakritika nevadí).
- "poll": anketa bez správné odpovědi. "options": [{"text": "..."}].
- "wordcloud": otevřená otázka, z odpovědí vznikne word cloud. "maxWords": 1–5 (žák je posílá postupně po jednom), volitelně "display": "visible" | "hidden" (sbírat skrytě).
- "open": otevřená otázka na delší odpověď (názor, vysvětlení, nápad). Žáci mohou poslat víc odpovědí a hlasovat pro odpovědi ostatních.
  Volitelně "maxAnswers": 1–5 (výchozí 3), "display": "visible" (ukázat hned) | "approve" (učitel schvaluje) | "hidden" (sbírat skrytě),
  "allowVotes": true|false, "showNames": true|false. "time" 0 = bez časového limitu.
- "slide": snímek prezentace bez odpovídání. "text" = nadpis, "body" = obsah (odrážky přes "\\n").
- "pin": označení místa na obrázku. Vyžaduje "media" s obrázkem a "pin": {"x": 0–100, "y": 0–100, "r": 3–20}
  (střed správné oblasti v procentech šířky/výšky obrázku a poloměr v procentech šířky).
- "number": číselná odpověď. "num": {"value": 12.5, "tol": 0 (povolená odchylka ±), "unit": "cm" (nepovinné)}.
  Žák smí psát desetinnou čárku i zlomek (3/4); hodnota může být i text se zlomkem ("3/4").
- "expr": matematický výraz nebo rovnice. "expr": {"answers": ["2x+6"], "strict": false}. Bez "strict" se uzná
  každý rovnocenný zápis (2(x+3), 6+2x), u rovnic i prohozené strany; "strict": true = jen přesně tento tvar
  (např. když má žák zlomek zkrátit). Zápis: * nebo implicitní násobení (2x), ^ mocnina, sqrt(…), zlomek /.
- "numline": umísti číslo na číselnou osu. "line": {"min": 0, "max": 2, "den": 4 (dílků na jednotku), "value": "3/4", "tol": 0}.
- "fraction": vybarvi část obrázku. "frac": {"shape": "circle"|"rect"|"bar", "parts": 8, "num": 3, "den": 4}
  – parts musí jít rozdělit podle zlomku (num/den × parts je celé číslo). V "text" napiš, co má žák vybarvit.
- "angle": nastav úhel. "angle": {"value": 135 (stupně 1–359), "tol": 5, "protractor": true (false = odhad bez úhloměru)}.
- "grid": geometrie na čtverečkové síti. "grid": {"cols": 10, "rows": 8, "mode": "polygon"|"points"|"mirror", "axes": false}.
  polygon: "area" a/nebo "perimeter" (v čtverečcích) – uzná se každý obrazec s těmito hodnotami;
  points: "points": [[x, y], …] správné body (se "axes": true jsou souřadnice od středu sítě, jinak od levého dolního rohu);
  mirror: "given": [[x, y], …] vrcholy obrazce a "axis": {"dir": "v"|"h", "at": x nebo y osy} – žák vyznačí obraz v osové souměrnosti.
- "cloze": doplňování do textu. "cloze": {"text": "Pes běžel rychl[e] přes [louku/pole]. Na stromě seděl[i|y] ptáci."}
  – [slovo] žák napíše (víc přijatelných variant odděl "/"), [správně|chyba|chyba] vybírá z nabídky (první je správně,
  žákům se zamíchá). Hodí se na i/y, koncovky, slovíčka. Diakritika se posuzuje přesně.
- "sort": třídění do skupin. "sort": {"groups": [{"name": "Savci", "items": ["pes", "velryba"]}, {"name": "Ptáci", "items": ["kos"]}]}
  (2–4 skupiny, celkem nejvýš ~12 položek, max 60 znaků).
- "label": popisky na obrázek. Vyžaduje "media" s obrázkem a "label": {"marks": [{"x": 0–100, "y": 0–100, "text": "srdce"}],
  "extra": ["chybný popisek"]} – x/y v procentech obrázku; žák ke každé očíslované značce vybere název.
- "scale": škála bez bodů (hodnocení, sebehodnocení). "scale": {"kind": "stars" | "number" | "slider", "min": 1, "max": 10,
  "left": "vůbec", "right": "úplně"}.
- "draw": žák nakreslí odpověď na svém zařízení, projektor ukáže galerii (bez bodů). Volitelně "draw": {"grid": true} = čtverečkovaný papír.
- "reveal": obrázek se postupně odkrývá. Vyžaduje "media" s obrázkem; buď "options" jako u choice,
  nebo "accepted" pro napsanou odpověď.

Typy "pin" a "reveal" použij jen tehdy, když máš veřejnou https adresu vhodného obrázku (např. z Wikimedia Commons);
jinak je vynech – učitel obrázek doplní v editoru.

Zásady: otázky věcně správné, jednoznačné, přiměřené věku; u "choice" věrohodné chybné možnosti;
střídej typy, pokud učitel neurčí jinak; prezentaci můžeš prokládat snímky "slide".`;

export const EXAMPLE = {
  title: 'Planety sluneční soustavy',
  description: 'Opakování pro 6. ročník',
  subject: 'Zeměpis',
  grade: 6,
  questions: [
    { type: 'slide', text: 'Sluneční soustava', body: '• 8 planet\n• Slunce je hvězda' },
    { type: 'choice', text: 'Která planeta je největší?', time: 20, options: [{ text: 'Jupiter', correct: true }, { text: 'Saturn', correct: false }, { text: 'Země', correct: false }, { text: 'Neptun', correct: false }] },
    { type: 'truefalse', text: 'Mars je nejblíže Slunci.', answer: false },
    { type: 'order', text: 'Seřaď planety od Slunce', items: ['Merkur', 'Venuše', 'Země', 'Mars'], time: 30 },
    { type: 'text', text: 'Jak se jmenuje přirozená družice Země?', accepted: ['Měsíc', 'Luna'] },
    { type: 'wordcloud', text: 'Co tě na vesmíru nejvíc zajímá?', maxWords: 2 },
  ],
};

/** Zadání, které učitel zkopíruje do svého ChatGPT / Claude / Gemini. */
export function manualPrompt(wish, { subject, grade, gradeTo } = {}) {
  const g = grade && (gradeTo && gradeTo !== grade ? `${grade}.–${gradeTo}.` : `${grade}.`);
  const meta = [subject && `Předmět: ${subject}`, g && `Ročník: ${g} (přizpůsob tomu obtížnost)`].filter(Boolean).join('\n');
  return `Jsi zkušený učitel a pomáháš mi připravit kvíz do školní aplikace.
${meta ? `\n${meta}\n` : ''}
${wish ? `Co chci: ${wish}\n\n` : 'Nejdřív se mě krátce zeptej, jaký kvíz chci (téma, ročník, počet otázek), pokud to ještě nevíš.\n\n'}Až budeš mít otázky hotové, vypiš je jako JSON v bloku kódu – přesně v tomto formátu:

${FORMAT_GUIDE}

Příklad:
\`\`\`json
${JSON.stringify(EXAMPLE, null, 2)}
\`\`\`

Když tě požádám o úpravy, vždy znovu vypiš celý JSON.`;
}
