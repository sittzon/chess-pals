// English and Swedish. t(key, vars) looks a string up in the current language; apply(root) fills every
// [data-i18n] (text), [data-i18n-aria] (aria-label) and [data-i18n-title] (title) under root.
const STRINGS = {
  en: {
    appName: 'Chess Pals',
    tagline: 'Chess for everyone — have fun and learn!',
    playComputer: 'Play the computer',
    playLocal: 'Two players',
    playLocalSub: 'Take turns on this device',
    playOnline: 'Play online',
    playOnlineSub: 'With a friend, anywhere',
    playComputerSub: 'Pick a buddy to play',
    continueGame: 'Continue your game',
    settings: 'Settings',
    install: 'Install the app',
    back: 'Back',
    home: 'Home',
    chooseOpponent: 'Who do you want to play?',
    chooseSide: 'Your pieces',
    sideWhite: 'White', sideBlack: 'Black', sideRandom: 'Surprise me',
    start: "Let's play!",
    'level.chick': 'Chick', 'level.chick.d': 'Just hatched — learning the moves',
    'level.bunny': 'Bunny', 'level.bunny.d': 'Hops around, sometimes slips up',
    'level.fox': 'Fox', 'level.fox.d': 'Sneaky and quick',
    'level.owl': 'Owl', 'level.owl.d': 'Wise and careful',
    'level.dragon': 'Dragon', 'level.dragon.d': 'The big boss!',
    'level.adaptive': 'Chameleon', 'level.adaptive.d': 'Grows with you — gets better as you do',
    difficulty: 'Difficulty', difficultyNow: 'The computer uses it from its next move.',
    adaptUp: 'Chameleon got a little stronger!', adaptDown: 'Chameleon will take it easier next time.',
    you: 'You', white: 'White', black: 'Black',
    yourName: 'Your player name',
    newName: 'New name',
    createGame: 'Create a game',
    createGameSub: 'Get a code to share',
    joinGame: 'Join with a code',
    joinGameSub: 'Type the code from your friend',
    quickMatch: 'Quick match',
    quickMatchSub: 'Play someone who is waiting',
    enterCode: 'Type the 4 letters',
    join: 'Join',
    shareCode: 'Tell your friend this code',
    shareLink: 'Share link',
    copied: 'Copied!',
    shareText: 'Play chess with me on Chess Pals! Code: {code}',
    waitingFriend: 'Waiting for your friend…',
    searching: 'Looking for a player…',
    cancel: 'Cancel',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    offline: 'You are offline — online play needs the internet',
    yourTurn: 'Your turn!',
    theirTurn: 'Their turn',
    whiteTurn: "White's turn", blackTurn: "Black's turn",
    thinking: 'Thinking',
    check: 'Check!',
    friendAway: 'Your friend lost connection…',
    friendLeft: 'Your friend left',
    undo: 'Undo', hint: 'Hint', flip: 'Flip', emote: 'Say hi', menu: 'Menu', resign: 'Give up', newGame: 'New game',
    sound: 'Sound',
    soundOn: 'Sound on', soundOff: 'Sound off',
    youWin: 'You win!', youLose: 'Good try!', draw: "It's a draw!",
    whiteWins: 'White wins!', blackWins: 'Black wins!',
    loseCheer: 'Every game makes you stronger. Want to try again?',
    winCheer: 'Brilliant playing — you are a chess star!',
    drawCheer: 'Nobody could win this one. Well played!',
    'reason.checkmate': 'Checkmate!',
    'reason.stalemate': 'Stalemate — no moves left, but no check',
    'reason.fifty': '50 moves without a capture or pawn move',
    'reason.repetition': 'The same position happened three times',
    'reason.material': 'Not enough pieces left to checkmate',
    'reason.resign': '{who} gave up',
    'reason.abandon': '{who} left the game',
    playAgain: 'Play again',
    rematch: 'Rematch',
    rematchWaiting: 'Waiting for your friend…',
    rematchAsked: 'Your friend wants a rematch!',
    confirmLeave: 'Leave this game?',
    confirmResign: 'Do you really want to give up?',
    yes: 'Yes', no: 'No',
    promoteTo: 'Choose a new piece',
    language: 'Language',
    boardTheme: 'Board',
    'theme.meadow': 'Meadow', 'theme.candy': 'Candy', 'theme.ocean': 'Ocean', 'theme.wood': 'Wood', 'theme.night': 'Night',
    faces: 'Happy faces on pieces',
    showMoves: 'Show where pieces can go',
    autoFlip: 'Turn the board for each player',
    'kick.notFound': "Can't find a game with that code",
    'kick.full': 'That game already has two players',
    'kick.gone': 'That game has ended',
    'kick.bad': 'Something went wrong — try again',
    'kick.replaced': 'This game was opened in another window',
    'kick.outdated': 'Updating to the newest version…',
    updateReady: 'A new version is ready — it loads next time',
    tipTitle: 'How pieces move',
    noHint: 'No hint right now',
    close: 'Close',
    moves: 'Moves',
    'piece.p': 'Pawn', 'piece.n': 'Knight', 'piece.b': 'Bishop', 'piece.r': 'Rook', 'piece.q': 'Queen', 'piece.k': 'King',
  },
  sv: {
    appName: 'Schackkompisar',
    tagline: 'Schack för alla — ha kul och lär dig!',
    playComputer: 'Spela mot datorn',
    playLocal: 'Två spelare',
    playLocalSub: 'Turas om på den här enheten',
    playOnline: 'Spela online',
    playOnlineSub: 'Med en kompis, var som helst',
    playComputerSub: 'Välj en kompis att spela mot',
    continueGame: 'Fortsätt ditt parti',
    settings: 'Inställningar',
    install: 'Installera appen',
    back: 'Tillbaka',
    home: 'Hem',
    chooseOpponent: 'Vem vill du spela mot?',
    chooseSide: 'Dina pjäser',
    sideWhite: 'Vit', sideBlack: 'Svart', sideRandom: 'Överraska mig',
    start: 'Nu kör vi!',
    'level.chick': 'Kyckling', 'level.chick.d': 'Nykläckt — lär sig dragen',
    'level.bunny': 'Kanin', 'level.bunny.d': 'Skuttar runt och slarvar ibland',
    'level.fox': 'Räv', 'level.fox.d': 'Listig och snabb',
    'level.owl': 'Uggla', 'level.owl.d': 'Klok och noggrann',
    'level.dragon': 'Drake', 'level.dragon.d': 'Den stora bossen!',
    'level.adaptive': 'Kameleont', 'level.adaptive.d': 'Växer med dig — blir bättre när du blir bättre',
    difficulty: 'Svårighet', difficultyNow: 'Datorn använder den från sitt nästa drag.',
    adaptUp: 'Kameleonten blev lite starkare!', adaptDown: 'Kameleonten tar det lugnare nästa gång.',
    you: 'Du', white: 'Vit', black: 'Svart',
    yourName: 'Ditt spelarnamn',
    newName: 'Nytt namn',
    createGame: 'Skapa ett parti',
    createGameSub: 'Få en kod att dela',
    joinGame: 'Gå med med kod',
    joinGameSub: 'Skriv koden från din kompis',
    quickMatch: 'Snabbmatch',
    quickMatchSub: 'Spela mot någon som väntar',
    enterCode: 'Skriv de 4 bokstäverna',
    join: 'Gå med',
    shareCode: 'Berätta koden för din kompis',
    shareLink: 'Dela länk',
    copied: 'Kopierat!',
    shareText: 'Spela schack med mig i Schackkompisar! Kod: {code}',
    waitingFriend: 'Väntar på din kompis…',
    searching: 'Letar efter en spelare…',
    cancel: 'Avbryt',
    connecting: 'Ansluter…',
    reconnecting: 'Ansluter igen…',
    offline: 'Du är offline — onlinespel behöver internet',
    yourTurn: 'Din tur!',
    theirTurn: 'Deras tur',
    whiteTurn: 'Vits tur', blackTurn: 'Svarts tur',
    thinking: 'Tänker',
    check: 'Schack!',
    friendAway: 'Din kompis tappade anslutningen…',
    friendLeft: 'Din kompis lämnade',
    undo: 'Ångra', hint: 'Tips', flip: 'Vänd', emote: 'Säg hej', menu: 'Meny', resign: 'Ge upp', newGame: 'Nytt parti',
    sound: 'Ljud',
    soundOn: 'Ljud på', soundOff: 'Ljud av',
    youWin: 'Du vann!', youLose: 'Bra kämpat!', draw: 'Oavgjort!',
    whiteWins: 'Vit vinner!', blackWins: 'Svart vinner!',
    loseCheer: 'Varje parti gör dig starkare. Vill du försöka igen?',
    winCheer: 'Snyggt spelat — du är en schackstjärna!',
    drawCheer: 'Ingen kunde vinna det här. Bra spelat!',
    'reason.checkmate': 'Schack matt!',
    'reason.stalemate': 'Patt — inga drag kvar, men ingen schack',
    'reason.fifty': '50 drag utan slag eller bondedrag',
    'reason.repetition': 'Samma ställning tre gånger',
    'reason.material': 'För få pjäser kvar för att göra matt',
    'reason.resign': '{who} gav upp',
    'reason.abandon': '{who} lämnade partiet',
    playAgain: 'Spela igen',
    rematch: 'Returmatch',
    rematchWaiting: 'Väntar på din kompis…',
    rematchAsked: 'Din kompis vill spela igen!',
    confirmLeave: 'Lämna partiet?',
    confirmResign: 'Vill du verkligen ge upp?',
    yes: 'Ja', no: 'Nej',
    promoteTo: 'Välj en ny pjäs',
    language: 'Språk',
    boardTheme: 'Bräde',
    'theme.meadow': 'Äng', 'theme.candy': 'Godis', 'theme.ocean': 'Hav', 'theme.wood': 'Trä', 'theme.night': 'Natt',
    faces: 'Glada ansikten på pjäserna',
    showMoves: 'Visa vart pjäserna kan gå',
    autoFlip: 'Vänd brädet för varje spelare',
    'kick.notFound': 'Hittar inget parti med den koden',
    'kick.full': 'Det partiet har redan två spelare',
    'kick.gone': 'Det partiet är slut',
    'kick.bad': 'Något gick fel — försök igen',
    'kick.replaced': 'Partiet öppnades i ett annat fönster',
    'kick.outdated': 'Uppdaterar till senaste versionen…',
    updateReady: 'En ny version är klar — den laddas nästa gång',
    tipTitle: 'Hur pjäserna går',
    noHint: 'Inget tips just nu',
    close: 'Stäng',
    moves: 'Drag',
    'piece.p': 'Bonde', 'piece.n': 'Springare', 'piece.b': 'Löpare', 'piece.r': 'Torn', 'piece.q': 'Dam', 'piece.k': 'Kung',
  },
};

// Player names: "<adjective> <animal>", indices on the wire. Every Swedish animal here is an en-word, so the
// adjective never needs another ending.
const ADJ = {
  en: ['Happy', 'Brave', 'Clever', 'Speedy', 'Sunny', 'Jolly', 'Strong', 'Sleepy', 'Lucky', 'Kind', 'Bouncy', 'Sparkly', 'Curious', 'Cosy', 'Fluffy', 'Cheeky', 'Calm', 'Proud', 'Funny', 'Wild', 'Tiny', 'Giant', 'Cool', 'Dreamy'],
  sv: ['Glad', 'Modig', 'Klok', 'Snabb', 'Solig', 'Lustig', 'Stark', 'Sömnig', 'Tursam', 'Snäll', 'Studsig', 'Glittrig', 'Nyfiken', 'Mysig', 'Fluffig', 'Busig', 'Lugn', 'Stolt', 'Rolig', 'Vild', 'Pytteliten', 'Jättestor', 'Cool', 'Drömmande'],
};
const ANIMALS = {
  en: ['Panda', 'Fox', 'Owl', 'Tiger', 'Bear', 'Bunny', 'Frog', 'Penguin', 'Koala', 'Dolphin', 'Hedgehog', 'Cat', 'Puppy', 'Elephant', 'Whale', 'Turtle', 'Monkey', 'Giraffe', 'Zebra', 'Squirrel', 'Butterfly', 'Octopus', 'Dragon', 'Unicorn'],
  sv: ['panda', 'räv', 'uggla', 'tiger', 'björn', 'kanin', 'groda', 'pingvin', 'koala', 'delfin', 'igelkott', 'katt', 'valp', 'elefant', 'val', 'sköldpadda', 'apa', 'giraff', 'zebra', 'ekorre', 'fjäril', 'bläckfisk', 'drake', 'enhörning'],
};
export const ANIMAL_EMOJI = ['🐼', '🦊', '🦉', '🐯', '🐻', '🐰', '🐸', '🐧', '🐨', '🐬', '🦔', '🐱', '🐶', '🐘', '🐳', '🐢', '🐵', '🦒', '🦓', '🐿️', '🦋', '🐙', '🐲', '🦄'];

let lang = 'en';
const listeners = new Set();

export function detectLanguage() {
  try { const saved = localStorage.getItem('chesspals.lang'); if (saved && STRINGS[saved]) return saved; } catch { /* none */ }
  const langs = navigator.languages || [navigator.language || 'en'];
  // Swedish when it comes before English in the browser's list
  const first = langs.find((l) => /^(sv|en)\b/i.test(l));
  return first && /^sv/i.test(first) ? 'sv' : 'en';
}
export function getLang() { return lang; }
export function setLang(l, save = true) {
  lang = STRINGS[l] ? l : 'en';
  document.documentElement.lang = lang;
  if (save) { try { localStorage.setItem('chesspals.lang', lang); } catch { /* none */ } }
  apply(document);
  document.title = t('appName');
  for (const fn of listeners) fn(lang);
}
export const onLang = (fn) => listeners.add(fn);

export function t(key, vars = null) {
  let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return s;
}
export function playerName(adj, animal) {
  const a = ADJ[lang][adj] ?? ADJ.en[0], b = ANIMALS[lang][animal] ?? ANIMALS.en[0];
  return `${a} ${b}`;
}
export function apply(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
}
