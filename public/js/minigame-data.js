// Data procvičovacích her (rybaření, kavárna) – sdílí je server i telefony a projektor.
// Názvy jsou česky i anglicky; klient si vybere podle jazyka kvízu.

/** Název v daném jazyce ({ cs, en } → text). */
export const nm = (o, lang) => (o ? o[lang] || o.cs : '');

/* ---------- 🎣 Rybaření ---------- */
export const WATERS = {
  sea: { ico: '🌊', name: { cs: 'Moře', en: 'Sea' } },
  river: { ico: '🏞️', name: { cs: 'Řeka', en: 'River' } },
  pond: { ico: '🪷', name: { cs: 'Rybník', en: 'Pond' } },
};

// Živočichové podle místa: min/max délka v cm, w = jak často bere (vzácné mají malé w), pts = body za průměrný kus.
export const FISH = {
  sea: [
    { id: 'mackerel', ico: '🐟', name: { cs: 'Makrela obecná', en: 'Atlantic mackerel' }, min: 25, max: 45, w: 30, pts: 10 },
    { id: 'sardine', ico: '🐟', name: { cs: 'Sardinka obecná', en: 'Sardine' }, min: 12, max: 22, w: 28, pts: 6 },
    { id: 'cod', ico: '🐠', name: { cs: 'Treska obecná', en: 'Atlantic cod' }, min: 40, max: 110, w: 16, pts: 16 },
    { id: 'flounder', ico: '🐟', name: { cs: 'Platýs bradavičnatý', en: 'European flounder' }, min: 25, max: 50, w: 15, pts: 12 },
    { id: 'crab', ico: '🦀', name: { cs: 'Krab', en: 'Crab' }, min: 8, max: 20, w: 14, pts: 8 },
    { id: 'octopus', ico: '🐙', name: { cs: 'Chobotnice', en: 'Octopus' }, min: 40, max: 120, w: 5, pts: 25 },
    { id: 'dogfish', ico: '🦈', name: { cs: 'Ostroun obecný (malý žralok)', en: 'Spiny dogfish (small shark)' }, min: 60, max: 110, w: 3, pts: 35 },
    { id: 'tuna', ico: '🐟', name: { cs: 'Tuňák obecný', en: 'Atlantic bluefin tuna' }, min: 80, max: 250, w: 2, pts: 45 },
  ],
  river: [
    { id: 'trout', ico: '🐟', name: { cs: 'Pstruh obecný', en: 'Brown trout' }, min: 20, max: 60, w: 22, pts: 14 },
    { id: 'chub', ico: '🐟', name: { cs: 'Jelec tloušť', en: 'Chub' }, min: 25, max: 55, w: 22, pts: 9 },
    { id: 'grayling', ico: '🐟', name: { cs: 'Lipan podhorní', en: 'Grayling' }, min: 25, max: 45, w: 14, pts: 14 },
    { id: 'barbel', ico: '🐟', name: { cs: 'Parma obecná', en: 'Barbel' }, min: 30, max: 80, w: 14, pts: 12 },
    { id: 'crayfish', ico: '🦞', name: { cs: 'Rak říční', en: 'Noble crayfish' }, min: 8, max: 15, w: 10, pts: 8 },
    { id: 'pike', ico: '🐊', name: { cs: 'Štika obecná', en: 'Northern pike' }, min: 45, max: 120, w: 8, pts: 22 },
    { id: 'eel', ico: '🐍', name: { cs: 'Úhoř říční', en: 'European eel' }, min: 40, max: 100, w: 5, pts: 20 },
    { id: 'wels', ico: '🐋', name: { cs: 'Sumec velký', en: 'Wels catfish' }, min: 80, max: 250, w: 2, pts: 45 },
  ],
  pond: [
    { id: 'carp', ico: '🐟', name: { cs: 'Kapr obecný', en: 'Common carp' }, min: 35, max: 90, w: 30, pts: 12 },
    { id: 'crucian', ico: '🐟', name: { cs: 'Karas obecný', en: 'Crucian carp' }, min: 12, max: 30, w: 22, pts: 6 },
    { id: 'roach', ico: '🐟', name: { cs: 'Plotice obecná', en: 'Roach' }, min: 12, max: 30, w: 22, pts: 5 },
    { id: 'perch', ico: '🐠', name: { cs: 'Okoun říční', en: 'European perch' }, min: 15, max: 40, w: 16, pts: 8 },
    { id: 'tench', ico: '🐟', name: { cs: 'Lín obecný', en: 'Tench' }, min: 25, max: 55, w: 14, pts: 11 },
    { id: 'pike', ico: '🐊', name: { cs: 'Štika obecná', en: 'Northern pike' }, min: 45, max: 110, w: 6, pts: 22 },
    { id: 'grasscarp', ico: '🐟', name: { cs: 'Amur bílý', en: 'Grass carp' }, min: 60, max: 110, w: 4, pts: 28 },
  ],
};

// Odpad – žák ho vyloví a odnese (malá odměna za úklid vody).
export const TRASH = [
  { id: 'boot', ico: '🥾', name: { cs: 'Stará bota', en: 'Old boot' } },
  { id: 'can', ico: '🥫', name: { cs: 'Plechovka', en: 'Tin can' } },
  { id: 'bag', ico: '🛍️', name: { cs: 'Igelitová taška', en: 'Plastic bag' } },
  { id: 'bottle', ico: '🧴', name: { cs: 'PET lahev', en: 'Plastic bottle' } },
  { id: 'tyre', ico: '🛞', name: { cs: 'Stará pneumatika', en: 'Old tyre' } },
  { id: 'net', ico: '🕸️', name: { cs: 'Ztracená rybářská síť', en: 'Lost fishing net' }, water: 'sea' },
];
export const TRASH_PTS = 3;
export const TRASH_CHANCE = 0.12;

// Dočasné podmínky na místě: cast = kroků nahazování navíc, window = kratší čas na zaseknutí, bite = déle čeká na záběr, trash = víc odpadu.
export const CONDITIONS = {
  storm: { ico: '⛈️', waters: ['sea', 'pond'], name: { cs: 'Bouřka', en: 'Thunderstorm' }, desc: { cs: 'Vlny a vítr: nahazování trvá déle a na zaseknutí je méně času.', en: 'Waves and wind: casting takes longer and you have less time to strike.' }, cast: 1, window: 0.7 },
  wind: { ico: '💨', waters: ['sea', 'river', 'pond'], name: { cs: 'Silný vítr', en: 'Strong wind' }, desc: { cs: 'Vítr odnáší návnadu: nahazování trvá o krok déle.', en: 'The wind blows your bait away: casting takes one step longer.' }, cast: 1 },
  fog: { ico: '🌫️', waters: ['sea', 'river', 'pond'], name: { cs: 'Mlha', en: 'Fog' }, desc: { cs: 'Splávek je špatně vidět: na zaseknutí je méně času.', en: 'You can hardly see the float: less time to strike.' }, window: 0.7 },
  jellyfish: { ico: '🪼', waters: ['sea'], name: { cs: 'Medúzy', en: 'Jellyfish' }, desc: { cs: 'Medúzy plaší ryby: častěji vytáhneš něco jiného než rybu.', en: 'Jellyfish scare the fish: you hook something else more often.' }, trash: 0.2, bite: 1.4 },
  flood: { ico: '🌧️', waters: ['river'], name: { cs: 'Velká voda', en: 'High water' }, desc: { cs: 'Řeka nese naplaveniny: víc odpadu a delší nahazování.', en: 'The river carries debris: more litter and longer casting.' }, trash: 0.25, cast: 1 },
  current: { ico: '🌀', waters: ['river'], name: { cs: 'Silný proud', en: 'Strong current' }, desc: { cs: 'Proud strhává splávek: na zaseknutí je hodně málo času.', en: 'The current drags the float: very little time to strike.' }, window: 0.6 },
  algae: { ico: '🦠', waters: ['pond'], name: { cs: 'Sinice', en: 'Algal bloom' }, desc: { cs: 'Ve vodě je málo kyslíku: ryby berou pomaleji.', en: 'Little oxygen in the water: fish bite slowly.' }, bite: 2 },
  heat: { ico: '🥵', waters: ['river', 'pond'], name: { cs: 'Vedro', en: 'Heatwave' }, desc: { cs: 'Ryby se schovávají ve stínu: záběr přijde později.', en: 'Fish hide in the shade: bites come later.' }, bite: 1.7 },
  ice: { ico: '🧊', waters: ['pond'], name: { cs: 'Led na hladině', en: 'Ice on the surface' }, desc: { cs: 'Nejdřív musíš vysekat díru v ledu: nahazování trvá o dva kroky déle.', en: 'You have to cut a hole in the ice first: casting takes two steps longer.' }, cast: 2 },
};

export const CAST_STEPS = 3;        // správné odpovědi na nahození
export const STRIKE_WINDOW = 2000;  // ms na zaseknutí po záběru

/* ---------- ☕ Kavárna ---------- */
export const INGREDIENTS = {
  beans: { ico: '🫘', name: { cs: 'Kávová zrna', en: 'Coffee beans' }, price: 4 },
  milk: { ico: '🥛', name: { cs: 'Mléko', en: 'Milk' }, price: 3 },
  cocoa: { ico: '🍫', name: { cs: 'Kakao', en: 'Cocoa' }, price: 4 },
  tea: { ico: '🍃', name: { cs: 'Čaj', en: 'Tea leaves' }, price: 2 },
  flour: { ico: '🌾', name: { cs: 'Mouka', en: 'Flour' }, price: 2 },
  butter: { ico: '🧈', name: { cs: 'Máslo', en: 'Butter' }, price: 4 },
  eggs: { ico: '🥚', name: { cs: 'Vejce', en: 'Eggs' }, price: 3 },
  sugar: { ico: '🍬', name: { cs: 'Cukr', en: 'Sugar' }, price: 2 },
  lemon: { ico: '🍋', name: { cs: 'Citron', en: 'Lemon' }, price: 3 },
  bread: { ico: '🍞', name: { cs: 'Chléb', en: 'Bread' }, price: 3 },
  cheese: { ico: '🧀', name: { cs: 'Sýr', en: 'Cheese' }, price: 5 },
};

export const MENU = {
  espresso: { ico: '☕', name: { cs: 'Espresso', en: 'Espresso' }, needs: ['beans'] },
  latte: { ico: '🥛', name: { cs: 'Latte', en: 'Latte' }, needs: ['beans', 'milk'] },
  chocolate: { ico: '🍫', name: { cs: 'Horká čokoláda', en: 'Hot chocolate' }, needs: ['cocoa', 'milk', 'sugar'] },
  tea: { ico: '🍵', name: { cs: 'Čaj s citronem', en: 'Tea with lemon' }, needs: ['tea', 'lemon'] },
  lemonade: { ico: '🍋', name: { cs: 'Limonáda', en: 'Lemonade' }, needs: ['lemon', 'sugar'] },
  croissant: { ico: '🥐', name: { cs: 'Croissant', en: 'Croissant' }, needs: ['flour', 'butter'] },
  pancakes: { ico: '🥞', name: { cs: 'Palačinky', en: 'Pancakes' }, needs: ['flour', 'milk', 'eggs'] },
  cake: { ico: '🍰', name: { cs: 'Dort', en: 'Cake' }, needs: ['flour', 'eggs', 'sugar', 'butter'] },
  toast: { ico: '🥪', name: { cs: 'Sýrový toast', en: 'Cheese toast' }, needs: ['bread', 'cheese', 'butter'] },
};

// Vylepšení: cena roste s úrovní; max = nejvyšší úroveň.
export const UPGRADES = {
  machine: { ico: '⚙️', name: { cs: 'Lepší kávovar a trouba', en: 'Better coffee machine & oven' }, desc: { cs: 'Každá objednávka vydělá o 25 % víc.', en: 'Every order earns 25% more.' }, cost: [35, 60, 90], max: 3 },
  fridge: { ico: '🧊', name: { cs: 'Větší lednice', en: 'Bigger fridge' }, desc: { cs: 'Uskladníš o 4 suroviny víc.', en: 'Store 4 more ingredients.' }, cost: [25, 45], max: 2 },
  counter: { ico: '🪑', name: { cs: 'Další stůl pro hosty', en: 'Another table for guests' }, desc: { cs: 'Najednou čeká o jednu objednávku víc.', en: 'One more order waits at a time.' }, cost: [30, 55], max: 2 },
  guard: { ico: '🛡️', name: { cs: 'Ochranka', en: 'Security guard' }, desc: { cs: 'Zastaví jeden útok soupeře (nejvýš 2 v zásobě).', en: 'Blocks one attack from a rival (store up to 2).' }, cost: [20, 20], max: 2, stack: true },
};

// Škodění soupeřům (učitel ho může vypnout): ms = jak dlouho účinek trvá.
export const SABOTAGE = {
  inspection: { ico: '🕵️', name: { cs: 'Hygienická kontrola', en: 'Health inspection' }, desc: { cs: 'Soupeř 20 s nemůže obsluhovat.', en: 'Your rival cannot serve for 20 s.' }, cost: 25, ms: 20000 },
  review: { ico: '👎', name: { cs: 'Špatná recenze', en: 'Bad review' }, desc: { cs: 'Soupeř 30 s vydělává o polovinu méně.', en: 'Your rival earns half as much for 30 s.' }, cost: 20, ms: 30000 },
  saltsugar: { ico: '🧂', name: { cs: 'Prohozená sůl a cukr', en: 'Salt swapped for sugar' }, desc: { cs: 'Soupeř přijde o 3 suroviny.', en: 'Your rival loses 3 ingredients.' }, cost: 15 },
};

export const CAFE = {
  answerCoins: 10,     // mince za správnou odpověď
  startCoins: 20,
  fridge: 6,           // základní kapacita lednice
  orders: 2,           // základní počet objednávek najednou
  orderMs: [90000, 150000], // jak dlouho host počká
  margin: 2.5,         // objednávka = cena surovin × marže (+ spropitné)
  sabCooldown: 20000,  // jak často smí jeden hráč škodit
  sabImmune: 25000,    // po útoku je hráč chvíli chráněný
};
export const CAFE_TARGETS = [300, 500, 800];
