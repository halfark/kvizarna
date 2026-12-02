// Texty ovládání pro žáky a projektor. Jazyk určuje kvíz (anglické kvízy mají ovládání v angličtině).

const DICT = {
  cs: {
    'join.title': 'Hra {pin}', 'join.nick': 'Tvoje přezdívka', 'join.go': 'Jdu na to!',
    'join.loginNeeded': 'Tato hra vyžaduje přihlášení školním účtem', 'join.loginBtn': 'Přihlásit se účtem Microsoft',
    'join.failed': 'Připojení selhalo', back: 'Zpět', kicked: 'Učitel tě z hry odebral.',
    disconnected: 'Spojení přerušeno, obnovuji…', pts: '{n} b.', sendFailed: 'Odpověď se nepodařilo odeslat',
    qOf: 'Otázka {i} / {n}', 'lobby.in': 'Jsi ve hře!', 'lobby.wait': 'Počkej, až učitel spustí kvíz. Svého avatara uvidíš na tabuli.',
    'lobby.changeAvatar': 'Změnit avatara', getReady: 'Připrav se…', watchScreen: 'Sleduj tabuli',
    sent: 'Odpověď odeslána', waitOthers: 'Čekáme na ostatní…', pickOne: 'Vyber alespoň jednu možnost', send: 'Odeslat',
    multi: 'Více správných odpovědí', revealPh: 'Co je na obrázku?', answerPh: 'Tvoje odpověď', wordPh: 'Slovo',
    'open.ph': 'Napiš svou odpověď…', 'open.sendFailed': 'Odpověď se nepodařilo odeslat (limit odpovědí nebo stejný text)',
    'open.left1': 'Můžeš poslat ještě 1 odpověď.', 'open.left2': 'Můžeš poslat ještě {n} odpovědi.', 'open.left5': 'Můžeš poslat ještě {n} odpovědí.',
    'open.hidden': 'Odpovědi ostatních učitel zatím skryl.', 'open.vote': 'Dej 👍 odpovědím, se kterými souhlasíš.',
    'open.you': 'Ty', 'open.pending': 'čeká na schválení', 'open.hiddenBy': 'skryto učitelem',
    'open.first': 'Buď první, kdo odpoví!', 'open.none': 'Žádné odpovědi.',
    'nick.title': 'Změň si prosím přezdívku', 'nick.why': 'Učitel požádal o jinou přezdívku než „{nick}“. Do hry se vrátíš hned po změně.',
    'nick.new': 'Nová přezdívka', 'nick.empty': 'Napiš novou přezdívku.', 'nick.save': 'Uložit přezdívku',
    'order.confirm': 'Potvrdit pořadí', 'pin.tap': 'Klepni na obrázek', 'pin.confirm': 'Potvrdit místo',
    'match.tap': 'Klepni na položku vlevo a pak na její dvojici vpravo', 'match.confirm': 'Potvrdit spojení', 'match.img': 'obrázek {n}', 'match.pair': 'dvojice {n}',
    'res.rank': 'Jsi na {rank}. místě z {n}', 'res.thanks': 'Díky za odpověď!', 'res.cloudHidden': 'Učitel odpovědi zatím skryl.',
    'res.missed': 'Nestihl(a) jsi odpovědět', 'res.correct': 'Správně!', 'res.partial': 'Částečně správně',
    'res.wrong': 'Tentokrát ne', 'res.solution': 'Správně: {t}',
    end: 'Konec', 'end.thanks': 'Díky za účast!', 'end.place': '{n}. místo', 'end.game': 'Konec hry', 'end.total': 'Celkem {n} bodů',
    'fb.title': 'Jak se ti to líbilo?', 'fb.private': 'Hodnocení je anonymní, vzkaz si přečte jen učitel.', 'fb.pick': 'Vyber smajlíka',
    'fb.1': 'Vůbec mě to nebavilo', 'fb.2': 'Moc ne', 'fb.3': 'Ušlo to', 'fb.4': 'Bavilo mě to', 'fb.5': 'Super, chci znovu!',
    'fb.placeholder': 'Chceš učiteli něco vzkázat? (nepovinné)', 'fb.send': 'Odeslat hodnocení', 'fb.thanks': 'Díky za zpětnou vazbu! 💜',
    true: 'Pravda', false: 'Nepravda',
    'av.title': 'Tvůj avatar', 'av.random': 'Náhodně', 'av.animal': 'Zvíře', 'av.color': 'Barva', 'av.eyes': 'Oči',
    'av.acc': 'Doplněk', 'av.done': 'Hotovo',
    'err.not_found': 'Hra s tímto PINem neexistuje.', 'err.kicked': 'Byli jste z této hry odebráni.',
    'err.locked': 'Hra je uzamčená, nové připojení není možné.', 'err.nick_taken': 'Tuto přezdívku už někdo má.',
    'err.nick_same': 'Zvol jinou přezdívku.',

    'h.startPresent': '▶ Začít prezentaci', 'h.startQuiz': '▶ Spustit kvíz', 'h.unlock': '🔒 Odemknout připojování',
    'h.lock': '🔓 Zamknout připojování', 'h.openAnswers': '▶ Spustit odpovídání', 'h.close': '⏹ Ukončit odpovídání',
    'h.finish': '🏁 Dokončit', 'h.next': 'Další ▶', 'h.prev': '◀ Zpět', 'h.joinAt': 'Připojte se: {host} • PIN {pin}',
    'h.end': 'Ukončit', 'h.endConfirm': 'Opravdu ukončit hru?', 'h.backToList': 'Zpět na přehled',
    'h.scan': 'Naskenuj QR kód nebo jdi na', 'h.enterPin': 'a zadej PIN', 'h.login': '🔒 Přihlášení školním účtem',
    'h.joined': 'Připojeno: {n}', 'h.waiting': 'Čekáme na hráče…', 'h.renaming': '({n} mění přezdívku)',
    'h.answers': 'odpovědí', 'h.multi': 'Může být více správných odpovědí',
    'h.doOrder': '🔢 Seřaďte položky na svém zařízení', 'h.doPin': '📍 Označte místo na svém zařízení',
    'h.doMatch': 'Spojte na telefonu dvojice', 'h.pairHits': 'Kolik žáků spojilo tuto dvojici správně',
    'h.doType': '⌨️ Napište odpověď na svém zařízení',
    'h.show': '👁 Zobrazit', 'h.hideAll': '🙈 Skrýt vše', 'h.hiddenWords': 'Skrytá slova ({n})',
    'h.clickHide': 'Kliknutím na slovo ho skryjete', 'h.cloudHidden': 'Odpovědi jsou skryté ({n} odpovědí)',
    'h.revealCloud': 'Odkrýt word cloud', 'h.restore': 'Obnovit',
    'h.showNow': '👁 Zobrazovat hned', 'h.approve': '✅ Schvalovat', 'h.hiddenN': 'Skryté ({n})', 'h.nAnswers': '{n} odpovědí',
    'h.vote': 'Hlasovat', 'h.hide': 'Skrýt', 'h.pending': 'Čeká na schválení ({n})', 'h.showOne': '✓ Zobrazit',
    'h.openHidden': 'Odpovědi jsou skryté ({n})', 'h.revealAnswers': 'Odkrýt odpovědi',
    'h.approveHint': 'Schvalte odpovědi, aby se zobrazily…', 'h.noAnswers': 'Zatím žádné odpovědi…', 'h.hiddenAnswers': 'Skryté odpovědi',
    'h.fully': 'Zcela správně: {a} z {b}', 'h.hits': 'Trefilo se: {a} z {b}', 'h.standings': 'Průběžné pořadí',
    'h.presentEnd': 'Konec prezentace', 'h.thanks': 'Díky za pozornost!', 'h.feedback': 'Hodnocení', 'h.fbWaiting': 'Žáci teď mohou na telefonu napsat zpětnou vazbu',
    'h.fbMessages': 'Vzkazů: {n} – učitel je uvidí po schválení', 'h.results': '🏆 Výsledky', 'h.present': 'Prezentace', 'h.quiz': 'Kvíz',
    'h.soundHint': '🔇 Klikněte pro zvuk', 'h.disconnected': 'Spojení se serverem přerušeno…',
    'h.zoomQr': '🔍 Zvětšit QR kód', 'h.closeQr': 'Zavřít', 'h.notes': 'Poznámky', 'h.notesKey': 'Poznámky pro učitele (klávesa N)', 'h.joinShort': 'Připoj se: {host} · PIN {pin}',
    'lobby.waitSnow': 'Za chvíli začne Berounská koulovaná! Koule získáš správnými odpověďmi.',
    'lobby.pickTeam': 'Vyber si tým', 'lobby.yourTeam': 'Tvůj tým:',
    'lobby.members1': '{n} hráč', 'lobby.members2': '{n} hráči', 'lobby.members5': '{n} hráčů',
    'lobby.tabFun': 'Koulovačka a reakce', 'lobby.tabWardrobe': 'Šatna',
    'lobby.throw': 'Klepni na spolužáka a hoď po něm kouli na tabuli:', 'lobby.alone': 'Zatím tu nikdo další není…',
    'lobby.hitBy': 'Trefil(a) tě {nick}!', 'av.neck': 'Na krk',
    'res.team': 'Tým {team}: {rank}. místo z {n}', 'end.team': 'Tým {team} – {rank}. místo',
    'snow.stats': '🎯 Zásahy: {h} · 🥶 Zmražení: {f} · ✔ Správně: {c}',
    'snow.start': 'Palcem vlevo se pohybuješ, klepnutím do hřiště hodíš kouli tam, ❄️ hodí na soupeře v červeném kroužku. Koule nabereš správnými odpověďmi 📚.',
    'snow.getBalls': 'Nabrat koule (+{n})', 'snow.noAmmo': 'Došly ti koule – odpověz na otázku!',
    'snow.hidden': '🙈 Schovaný – soupeři tě nevidí',
    'snow.frozen': 'Zmrzl(a) jsi! Za chvíli se rozmrazíš na základně.', 'snow.frozenBy': '🥶 Zmrazil(a) tě {nick}!',
    'snow.hitBy': '❄️ Zásah od {nick}!', 'snow.respawn': 'Jsi zpátky na základně!', 'snow.back': 'Do bitvy',
    'snow.wait': 'Chvilku počkej, další otázka hned bude…', 'snow.correct': 'Správně! +{n} koule',
    'qa.button': 'Dotaz', 'qa.title': 'Dotazy na učitele', 'qa.hint': 'Zeptej se na cokoli k výkladu. Učitel uvidí dotaz, ostatní ho můžou podpořit 👍.',
    'qa.ph': 'Na co se chceš zeptat?', 'qa.send': 'Poslat dotaz', 'qa.sent': 'Dotaz odeslán',
    'qa.err.limit': 'Máš už 5 nezodpovězených dotazů (nebo stejný dotaz).', 'qa.err.slow': 'Chvilku počkej, než pošleš další dotaz.', 'qa.err.empty': 'Napiš dotaz.',
    'qa.pending': 'čeká na schválení', 'qa.answered': 'zodpovězeno ✓', 'qa.list': 'Dotazy třídy', 'qa.none': 'Zatím žádné dotazy.',
    'qa.left1': 'Můžeš poslat ještě 1 dotaz.', 'qa.left2': 'Můžeš poslat ještě {n} dotazy.', 'qa.left5': 'Můžeš poslat ještě {n} dotazů.',
    'h.choosingTeam': 'Vybírají si tým ({n}):', 'h.startSnow': '▶ Začít koulovanou', 'h.arena': 'Aréna', 'h.snowTitle': 'Berounská koulovaná',
    'h.snowRules': 'Týmy se koulují v zasněžené aréně. Koule získáš správnou odpovědí na otázku (+3), zásah = 1 bod pro tým, kdo zmrazí soupeře (3 zásahy), získá +2. Hra trvá {m} min.',
    'h.lobbyFun': 'Na telefonu můžete házet koule po spolužácích a posílat reakce.',
    'h.qaFrom': 'Dotaz od žáka', 'h.snowTop': 'Nejlepší koulaři', 'h.snowNoHits': 'Zatím žádný zásah…', 'h.snowScholar': 'Nejvíc správných odpovědí',
    'h.snowLegend': 'Správných odpovědí: {n} · zásahů: {h}', 'h.teamHits': 'bodů', 'h.teamAvg': 'b. / hráč',
    'h.teamMembers': '{n} hráčů', 'h.teamHitsN': '{n} bodů', 'h.teamAvgN': '⌀ {n} b.', 'h.bestPlayers': 'Nejlepší hráči:',
  },
  en: {
    'join.title': 'Game {pin}', 'join.nick': 'Your nickname', 'join.go': "Let's go!",
    'join.loginNeeded': 'This game requires signing in with your school account', 'join.loginBtn': 'Sign in with Microsoft',
    'join.failed': 'Could not join', back: 'Back', kicked: 'The teacher removed you from the game.',
    disconnected: 'Connection lost, reconnecting…', pts: '{n} pts', sendFailed: 'Your answer could not be sent',
    qOf: 'Question {i} of {n}', 'lobby.in': "You're in!", 'lobby.wait': 'Wait for the teacher to start. Look for your avatar on the screen.',
    'lobby.changeAvatar': 'Change avatar', getReady: 'Get ready…', watchScreen: 'Look at the screen',
    sent: 'Answer sent', waitOthers: 'Waiting for the others…', pickOne: 'Pick at least one option', send: 'Send',
    multi: 'More than one answer is correct', revealPh: "What's in the picture?", answerPh: 'Your answer', wordPh: 'Word',
    'open.ph': 'Write your answer…', 'open.sendFailed': 'Could not send (answer limit reached or the same text)',
    'open.left1': 'You can send 1 more answer.', 'open.left2': 'You can send {n} more answers.', 'open.left5': 'You can send {n} more answers.',
    'open.hidden': 'The teacher has hidden the other answers for now.', 'open.vote': 'Give 👍 to the answers you agree with.',
    'open.you': 'You', 'open.pending': 'waiting for approval', 'open.hiddenBy': 'hidden by the teacher',
    'open.first': 'Be the first to answer!', 'open.none': 'No answers.',
    'nick.title': 'Please change your nickname', 'nick.why': 'Your teacher asked for a different nickname than "{nick}". You will be back in the game as soon as you change it.',
    'nick.new': 'New nickname', 'nick.empty': 'Type a new nickname.', 'nick.save': 'Save nickname',
    'order.confirm': 'Confirm order', 'pin.tap': 'Tap the picture', 'pin.confirm': 'Confirm spot',
    'match.tap': 'Tap an item on the left, then its pair on the right', 'match.confirm': 'Confirm pairs', 'match.img': 'picture {n}', 'match.pair': 'pair {n}',
    'res.rank': "You're {ord} of {n}", 'res.thanks': 'Thanks for answering!', 'res.cloudHidden': 'The teacher has hidden the answers for now.',
    'res.missed': "Time's up!", 'res.correct': 'Correct!', 'res.partial': 'Partly correct',
    'res.wrong': 'Not this time', 'res.solution': 'Correct answer: {t}',
    end: 'The end', 'end.thanks': 'Thanks for taking part!', 'end.place': '{ord} place', 'end.game': 'Game over', 'end.total': '{n} points in total',
    'fb.title': 'How did you like it?', 'fb.private': 'Your feedback is anonymous; only your teacher reads messages.', 'fb.pick': 'Pick a face',
    'fb.1': 'Not at all', 'fb.2': 'Not really', 'fb.3': 'It was OK', 'fb.4': 'I liked it', 'fb.5': 'Awesome, again!',
    'fb.placeholder': 'Anything to tell your teacher? (optional)', 'fb.send': 'Send feedback', 'fb.thanks': 'Thanks for your feedback! 💜',
    true: 'True', false: 'False',
    'av.title': 'Your avatar', 'av.random': 'Random', 'av.animal': 'Animal', 'av.color': 'Colour', 'av.eyes': 'Eyes',
    'av.acc': 'Accessory', 'av.done': 'Done',
    'err.not_found': 'There is no game with this PIN.', 'err.kicked': 'You were removed from this game.',
    'err.locked': 'The game is locked – no new players can join.', 'err.nick_taken': 'Someone already has this nickname.',
    'err.nick_same': 'Choose a different nickname.',

    'h.startPresent': '▶ Start presentation', 'h.startQuiz': '▶ Start quiz', 'h.unlock': '🔒 Unlock joining',
    'h.lock': '🔓 Lock joining', 'h.openAnswers': '▶ Start answering', 'h.close': '⏹ Stop answering',
    'h.finish': '🏁 Finish', 'h.next': 'Next ▶', 'h.prev': '◀ Back', 'h.joinAt': 'Join at {host} • PIN {pin}',
    'h.end': 'End', 'h.endConfirm': 'End the game?', 'h.backToList': 'Back to dashboard',
    'h.scan': 'Scan the QR code or go to', 'h.enterPin': 'and enter the PIN', 'h.login': '🔒 School account sign-in',
    'h.joined': 'Players: {n}', 'h.waiting': 'Waiting for players…', 'h.renaming': '({n} changing nickname)',
    'h.answers': 'answers', 'h.multi': 'There may be more than one correct answer',
    'h.doOrder': '🔢 Put the items in order on your device', 'h.doPin': '📍 Mark the spot on your device',
    'h.doMatch': 'Match the pairs on your phone', 'h.pairHits': 'How many students matched this pair correctly',
    'h.doType': '⌨️ Type your answer on your device',
    'h.show': '👁 Show', 'h.hideAll': '🙈 Hide all', 'h.hiddenWords': 'Hidden words ({n})',
    'h.clickHide': 'Click a word to hide it', 'h.cloudHidden': 'Answers are hidden ({n} answers)',
    'h.revealCloud': 'Reveal word cloud', 'h.restore': 'Restore',
    'h.showNow': '👁 Show instantly', 'h.approve': '✅ Approve first', 'h.hiddenN': 'Hidden ({n})', 'h.nAnswers': '{n} answers',
    'h.vote': 'Vote', 'h.hide': 'Hide', 'h.pending': 'Waiting for approval ({n})', 'h.showOne': '✓ Show',
    'h.openHidden': 'Answers are hidden ({n})', 'h.revealAnswers': 'Reveal answers',
    'h.approveHint': 'Approve answers to show them…', 'h.noAnswers': 'No answers yet…', 'h.hiddenAnswers': 'Hidden answers',
    'h.fully': 'Fully correct: {a} of {b}', 'h.hits': 'On target: {a} of {b}', 'h.standings': 'Leaderboard',
    'h.presentEnd': 'End of presentation', 'h.thanks': 'Thanks for your attention!', 'h.feedback': 'Rating', 'h.fbWaiting': 'Students can now leave feedback on their phones',
    'h.fbMessages': 'Messages: {n} – the teacher reviews them first', 'h.results': '🏆 Results', 'h.present': 'Presentation', 'h.quiz': 'Quiz',
    'h.soundHint': '🔇 Click for sound', 'h.disconnected': 'Connection to the server lost…',
    'h.zoomQr': '🔍 Enlarge QR code', 'h.closeQr': 'Close', 'h.notes': 'Notes', 'h.notesKey': 'Speaker notes (key N)', 'h.joinShort': 'Join: {host} · PIN {pin}',
    'lobby.waitSnow': 'The Snowball Fight starts soon! Earn snowballs with correct answers.',
    'lobby.pickTeam': 'Pick a team', 'lobby.yourTeam': 'Your team:',
    'lobby.members1': '{n} player', 'lobby.members2': '{n} players', 'lobby.members5': '{n} players',
    'lobby.tabFun': 'Snowballs & reactions', 'lobby.tabWardrobe': 'Wardrobe',
    'lobby.throw': 'Tap a classmate to throw a snowball on the screen:', 'lobby.alone': 'Nobody else is here yet…',
    'lobby.hitBy': '{nick} hit you!', 'av.neck': 'Neck',
    'res.team': 'Team {team}: {ord} of {n}', 'end.team': 'Team {team} – {ord} place',
    'snow.stats': '🎯 Hits: {h} · 🥶 Freezes: {f} · ✔ Correct: {c}',
    'snow.start': 'Move with your left thumb, tap the field to throw there, ❄️ throws at the opponent in the red ring. Get snowballs by answering questions 📚.',
    'snow.getBalls': 'Get snowballs (+{n})', 'snow.noAmmo': 'Out of snowballs – answer a question!',
    'snow.hidden': '🙈 Hidden – opponents can’t see you',
    'snow.frozen': 'You are frozen! You will thaw at your base in a moment.', 'snow.frozenBy': '🥶 {nick} froze you!',
    'snow.hitBy': '❄️ Hit by {nick}!', 'snow.respawn': 'Back at your base!', 'snow.back': 'Back to battle',
    'snow.wait': 'Wait a moment, the next question is coming…', 'snow.correct': 'Correct! +{n} snowballs',
    'qa.button': 'Ask', 'qa.title': 'Questions for the teacher', 'qa.hint': 'Ask anything about the lesson. Your teacher will see it and classmates can upvote it 👍.',
    'qa.ph': 'What would you like to ask?', 'qa.send': 'Send question', 'qa.sent': 'Question sent',
    'qa.err.limit': 'You already have 5 open questions (or the same question).', 'qa.err.slow': 'Wait a moment before sending another question.', 'qa.err.empty': 'Type a question.',
    'qa.pending': 'waiting for approval', 'qa.answered': 'answered ✓', 'qa.list': "Class questions", 'qa.none': 'No questions yet.',
    'qa.left1': 'You can send 1 more question.', 'qa.left2': 'You can send {n} more questions.', 'qa.left5': 'You can send {n} more questions.',
    'h.choosingTeam': 'Choosing a team ({n}):', 'h.startSnow': '▶ Start the snowball fight', 'h.arena': 'Arena', 'h.snowTitle': 'Snowball Fight',
    'h.snowRules': 'Teams fight with snowballs in a snowy arena. Answer a question correctly to get snowballs (+3); a hit = 1 point for your team, freezing an opponent (3 hits) = +2. The game lasts {m} min.',
    'h.lobbyFun': 'Throw snowballs at classmates and send reactions from your phone.',
    'h.qaFrom': 'Question from a student', 'h.snowTop': 'Top throwers', 'h.snowNoHits': 'No hits yet…', 'h.snowScholar': 'Most correct answers',
    'h.snowLegend': 'Correct answers: {n} · hits: {h}', 'h.teamHits': 'points', 'h.teamAvg': 'pts / player',
    'h.teamMembers': '{n} players', 'h.teamHitsN': '{n} points', 'h.teamAvgN': '⌀ {n} pts', 'h.bestPlayers': 'Top players:',
  },
};

let current = 'cs';
export const lang = () => current;

export function setLang(l) {
  current = DICT[l] ? l : 'cs';
  document.documentElement.lang = current;
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** t('qOf', { i: 1, n: 10 }) – {ord} se doplní anglickou řadovou číslovkou z {rank} nebo {n}. */
export function t(key, vars = {}) {
  const str = DICT[current][key] ?? DICT.cs[key] ?? key;
  const v = { ...vars };
  if (str.includes('{ord}')) v.ord = ordinal(Number(vars.rank ?? vars.n));
  return str.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? `{${k}}`));
}

/** Česká plurálová pravidla (1 / 2–4 / 5+); v angličtině 1 / ostatní. */
export function tn(base, n) {
  const form = n === 1 ? '1' : n >= 2 && n <= 4 ? '2' : '5';
  return t(`${base}${form}`, { n });
}

/** Popisek možnosti – u „pravda/nepravda“ podle jazyka kvízu. */
export const optionText = (q, i) => (q.type === 'truefalse' ? t(i === 0 ? 'true' : 'false') : q.options[i].text);
