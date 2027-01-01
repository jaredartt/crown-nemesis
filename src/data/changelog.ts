/**
 * What changed, newest first. The top entry is the version the game shows.
 * Every published change adds one: the next 0.x number. There is no 1.0 until the game is finished.
 */
export interface Release {
  version: string;
  date: string; // year-month-day
  notes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '0.101',
    date: '2027-01-01',
    notes: [
      'Tutorial: the card to play grows much less, and the gold square fades softly from clear to lit.',
      'On phones, the background during a fight now looks the same as on a computer.',
      'Fixed cards on the board sometimes turning into coloured slivers.',
    ],
  },
  {
    version: '0.100',
    date: '2026-12-31',
    notes: ['The tutorial is shorter: ten steps.'],
  },
  {
    version: '0.99',
    date: '2026-12-31',
    notes: ['The life bars under the cards in a fight are back.', 'The “Your turn” and “Rival’s turn” banners are bigger.'],
  },
  {
    version: '0.98',
    date: '2026-12-31',
    notes: [
      'Main menu: the coloured shapes are thinner and sit right against their buttons, and a button’s slide always finishes before it goes back.',
      'In a match the view no longer draws back on the rival’s turn, and the rival’s flags sit right under the top bar.',
      'The original sky is back, without the streaks at the bottom.',
    ],
  },
  {
    version: '0.97',
    date: '2026-12-31',
    notes: ['A new sea of clouds under the island, seen from above, so the island floats over it again instead of standing against a wall.'],
  },
  {
    version: '0.96',
    date: '2026-12-31',
    notes: ['Workbench → Tutorial: rewrite anything Wuzu says, in English and Spanish.'],
  },
  {
    version: '0.95',
    date: '2026-12-31',
    notes: ['The clouds under the island are sharp now.'],
  },
  {
    version: '0.94',
    date: '2026-12-31',
    notes: ['Profile pictures are now only kings and units: no more bombs, walls or barrels.'],
  },
  {
    version: '0.93',
    date: '2026-12-31',
    notes: ['The sky no longer stretches into streaks at the bottom of the screen: below the island there is now a flat sea of cloud.', 'In the tutorial, nothing pulses while Wuzu’s message is waiting for your tap.', 'The tutorial stays in daylight from start to finish.'],
  },
  {
    version: '0.92',
    date: '2026-12-31',
    notes: [
      'The attack and special move boxes in a match no longer have a grey line.',
      'In the tutorial, what you should tap now gently pulses.',
    ],
  },
  {
    version: '0.91',
    date: '2026-12-31',
    notes: [
      'The tutorial now leads you one press at a time: what to press glows, the rest is grayed out.',
      'Wuzu explains more, and uses the names the cards and moves have now.',
      'After Action, the attack and special move are drawn like the moves on a card.',
    ],
  },
  {
    version: '0.90',
    date: '2026-12-31',
    notes: [
      'In the tutorial, Wuzu no longer says “Not quite!” after a wrong move.',
      'The box with your fragments lights up while Wuzu talks about them.',
      'The fragment diamond in that box stays blue.',
      'In the tutorial on a phone, after you tap, Wuzu glides up to the top of the screen.',
      'The tutorial shows the board just as a match does, battle log included.',
      'The card of yours that Wuzu is talking about glows on the board.',
      'Fixed: Wuzu’s orders now name the real buttons, step by step, moving next to the witch and the queen before striking.',
      'Fixed: Wuzu no longer jumps back to the middle after you have tapped.',
    ],
  },
  {
    version: '0.89',
    date: '2026-12-31',
    notes: ['On a phone, the battle log is a little bigger, and the view sits higher so your blue banners show above your hand.'],
  },
  {
    version: '0.88',
    date: '2026-12-31',
    notes: ['On a phone, the battle log now sits lower, down the left of the board.'],
  },
  {
    version: '0.87',
    date: '2026-12-31',
    notes: [
      'On a phone, the battle log now stands down the left side, and tips are speech bubbles that point at what they mean. The board gets the room.',
      'Zooming all the way out now stops at the view a match opens with.',
      'In a fight, each card’s life stands right under it, and the card itself shows no second bar.',
      'Fights on phones should fly more smoothly.',
    ],
  },
  {
    version: '0.86',
    date: '2026-12-31',
    notes: [
      'On a phone, buttons no longer move under your finger: they turn a little lighter, and white ones a little darker.',
      'On an iPhone, holding a finger down should no longer bring up the magnifying glass.',
      'On the menu, the song card no longer covers the small buttons.',
      'On the big card, move and reach now sit just above the moves.',
      'Keidos is drawn a little closer.',
      'The number a card heals is marked with a heart, as damage is with a sword.',
    ],
  },
  {
    version: '0.85',
    date: '2026-12-31',
    notes: ['On an iPhone home screen, the clock and battery now have their own bar, so the game can reach the bottom. You need to add the icon to the home screen again to get it.'],
  },
  {
    version: '0.84',
    date: '2026-12-31',
    notes: [
      'New: the Leaderboard, with every player and their MMR. Press the trophy on the main menu, then anyone to see their profile.',
      'The music button left the main menu. Songs are still changed in Settings.',
    ],
  },
  {
    version: '0.83',
    date: '2026-12-31',
    notes: [
      'On an iPhone home screen, the top of the screen sits a little lower, so it is no longer cut off.',
      'The menu and every match now start in daylight, at the beginning of the day.',
      'On a phone, buttons move under your finger as they do under a mouse.',
      'Back on the main menu is half as wide.',
    ],
  },
  {
    version: '0.82',
    date: '2026-12-30',
    notes: ['The greeting on the main menu is gone.'],
  },
  {
    version: '0.81',
    date: '2026-12-30',
    notes: ['The main menu now greets you above its buttons.'],
  },
  {
    version: '0.80',
    date: '2026-12-30',
    notes: ['A new version never interrupts a match. As soon as the match is over, you update before playing again.'],
  },
  {
    version: '0.79',
    date: '2026-12-30',
    notes: ['Cards and rules changed in the Workbench now reach every player by themselves. Matches already being played keep the cards they started with.'],
  },
  {
    version: '0.78',
    date: '2026-12-30',
    notes: ['Eva now costs 8 fragments instead of 7.'],
  },
  {
    version: '0.77',
    date: '2026-12-30',
    notes: [
      'A protected card now takes a quarter less damage, instead of half.',
      'A stunned card can do everything as usual except counterattack.',
    ],
  },
  {
    version: '0.76',
    date: '2026-12-30',
    notes: ['With a controller, the D-pad now jumps between buttons, cards and board squares, with a frame round the chosen one. The stick still moves freely.'],
  },
  {
    version: '0.75',
    date: '2026-12-30',
    notes: [
      'Play with a controller (PS4 or any other): move the pointer with the stick, press with ✕ (once to pick up a card, again to put it down), go back with ○, change tab with L1 and R1.',
      'Settings → Controller lets you change what each button does.',
    ],
  },
  {
    version: '0.74',
    date: '2026-12-30',
    notes: [
      'The whole game in Spanish (Spain) too: menus, battle, tutorial, cards and these notes. Choose the language in Settings, each with its flag.',
      'In the Workbench, with the game in Spanish, you can write each card’s Spanish your own way.',
    ],
  },
  {
    version: '0.73',
    date: '2026-12-30',
    notes: [
      'The battle view stands a little further out: the banners and cards being played never go behind the top bar.',
      'On a computer the card you point at shows large on the right. With one clicked, the next one stands on the left to compare. Click anywhere else to put it away.',
      'The small card window is gone.',
      'After a few seconds your king tells you where to put it.',
      'You have 15 seconds to place your king, or the match is cancelled (1 MMR for whoever did not). Let two turns in a row run out without doing anything and you lose; you are warned on the second.',
      'The view draws back a little when a match ends.',
      'Training now plays Sauropod Spotting.',
      'The two sketched queens are a little darker, so their cards read better.',
    ],
  },
  {
    version: '0.72',
    date: '2026-12-30',
    notes: [
      'New menu colours: Kingdoms green, Shop purple, Social blue, Watch yellow, your profile blue and the small buttons purple.',
      'Buttons move a little slower and more gently when you point at them and away.',
      'The phrases fade in and out, and Back has one too.',
    ],
  },
  {
    version: '0.71',
    date: '2026-12-30',
    notes: ['The first soft blur is back: everything around the board, small islands too, goes softer the further it is.'],
  },
  {
    version: '0.70',
    date: '2026-12-30',
    notes: ['King’s Feast welcomes you on your first two visits; after that the menu opens on any of its songs.'],
  },
  {
    version: '0.69',
    date: '2026-12-30',
    notes: [
      'The soft blur is an oval from the banners outward, growing gently, and the sky stays sharp.',
      'Trying your profile on the main menu in white.',
      'Two new songs by Kevin MacLeod: Sauropod Spotting in battle and Morning in the shop.',
    ],
  },
  {
    version: '0.68',
    date: '2026-12-30',
    notes: [
      'The shop can have its own music: add it in Workbench → Music.',
      'The menu and shop songs pick up where you left them, fading from one to the other.',
      'The board sits firmly in the ground, with only a thin shade where they meet, and grass keeps off it.',
    ],
  },
  {
    version: '0.67',
    date: '2026-12-30',
    notes: ['White buttons draw a gray line round themselves under the pointer.'],
  },
  {
    version: '0.66',
    date: '2026-12-30',
    notes: [
      'The soft blur is back to how it was before 0.64.',
      'No more holes in the rock under the islands.',
      'The board casts a shade on the ground, and stones keep their distance from it.',
      'Buttons on the menu ease as they should, even while a screen is still sliding in.',
    ],
  },
  {
    version: '0.65',
    date: '2026-12-30',
    notes: ['Shorter descriptions on the main menu, each on one line.'],
  },
  {
    version: '0.64',
    date: '2026-12-30',
    notes: [
      'The island and the islets beside it have ragged coasts and torn rock underneath.',
      'New skies: northern lights at night, warm clouds at sunrise and sunset, and a sharper day.',
      'The soft blur starts nearer to the board and looks the same on every screen. The sky stays sharp.',
      'Songs swell in and fade away instead of stopping short.',
      'Buttons grow a little lighter under the pointer instead of rising. The small ones on the menu push up over white.',
      'A computer window that is not very tall keeps the large logo and the roomy layout.',
      'The song pop-up sits below your profile, and the crowns are filled in.',
    ],
  },
  {
    version: '0.63',
    date: '2026-12-30',
    notes: [
      'Your profile is now at the top right, with your Crowns in its corner, and the small buttons are at the bottom right.',
      'Pointing at a button on the main menu pushes it aside and grows a colour beside it.',
      'The experience bar has a glint at its tip.',
      'The Workbench has a Music page for adding songs.',
    ],
  },
  {
    version: '0.62',
    date: '2026-12-30',
    notes: [
      'The Workbench now gives each card’s value in fragments, with a suggested cost, in place of the score.',
      'Each status effect can be tested there after you change it.',
    ],
  },
  {
    version: '0.61',
    date: '2026-12-30',
    notes: [
      'A stunned card can now make its basic attack, but cannot walk, use its special move or Protect.',
      'A match now ends after 40 turns, and whoever has more cards alive wins. The last five are counted off.',
      'The draw after 20 turns without damage is gone.',
      'A tied Ranked match costs each player 1 MMR.',
    ],
  },
  {
    version: '0.60',
    date: '2026-12-30',
    notes: [
      'Poisoned now costs a card 5% of its life each turn instead of 10%.',
      'Burned now costs 20% of its life each time it attacks or uses a power, instead of 15%.',
    ],
  },
  {
    version: '0.59',
    date: '2026-12-29',
    notes: [
      'On phones, each of Wuzu’s lines pops up in the middle of the screen, then rests where it is not in your way.',
    ],
  },
  {
    version: '0.58',
    date: '2026-12-29',
    notes: [
      'Dragging a card is smoother, and it barely sways now.',
    ],
  },
  {
    version: '0.57',
    date: '2026-12-29',
    notes: [
      'Wuzu talks much less in the training battle, Swap only appears once it is taught, and End turn shines when it is time.',
      'Drag a card in battle and it shows big above your finger or pointer, so you can read it while you place it.',
    ],
  },
  {
    version: '0.56',
    date: '2026-12-29',
    notes: [
      'The pop-up’s button now says “Oh, okay!”.',
    ],
  },
  {
    version: '0.55',
    date: '2026-12-29',
    notes: [
      'Decks are now called kingdoms, everywhere in the game.',
    ],
  },
  {
    version: '0.54',
    date: '2026-12-29',
    notes: [
      'The pop-up on the kingdom page is down to one short line.',
    ],
  },
  {
    version: '0.53',
    date: '2026-12-29',
    notes: [
      'If a kingdom can’t be played, a pop-up on the kingdom page now says what to do about it.',
    ],
  },
  {
    version: '0.52',
    date: '2026-12-29',
    notes: [
      'Four new cards: Maluc, Leana, Aza and Siusto. Keidos has a new drawing.',
      'A turn now brings 3 fragments instead of 2.',
      'Cards now have a score from the computer playing thousands of matches against itself. The scores are a first pass and may still change.',
      'Eva, Fey and Sinie now cost 7. Staccata, Himanta and Dione & Grifo cost 5. Nara and Lium cost 4.',
      'Shu, Mako, Marin, Keidos, Solenne and Cheneus cost 3, and Wuzu costs 2.',
      'A few numbers moved a little: Mako, Marin and Wuzu have less life, Lium hits harder, King Dereo is stronger and Queen Aurelle weaker.',
      'A new look for the cards, after the printed design: poker shaped, the drawing to the edges, each card’s move and special moves, and the emblem of its kingdom.',
      'Cards in your hand show their name, numbers, move and reach. Point at one or hold it to bring the whole card out.',
      'In a match, Action now opens your card’s move and special move. Neither side can block more than four blows in one fight.',
      'Swap turns orange when you can use it, and the diamonds of cards you have not chosen on the kingdom page are dark.',
      'The squares where a card can be put down are now the same blue as the ones it can walk to.',
      'Shu’s cover now takes counterattacks too: the rock beside it is hit instead.',
      'Sound effects now start at 35, and the song A Knight’s Challenge is gone.',
      'A broken card now takes 25% more damage, instead of 10 more.',
      'The Workshop is now the Workbench. A card’s value moves as you change it, and it can be tested there.',
    ],
  },
  {
    version: '0.51',
    date: '2026-12-28',
    notes: [
      'Attacks now have to go round rocks and enemy cards: nothing is struck through them. Your own cards are never in your way.',
      'The same goes for counterattacks, so a card behind your front line can strike without being answered.',
      'There is a switch for this in the Workshop, under Rules.',
    ],
  },
  {
    version: '0.50',
    date: '2026-12-28',
    notes: ['The portraits of the cards in your kingdom now have a white border.'],
  },
  {
    version: '0.49',
    date: '2026-12-28',
    notes: [
      'In the kingdom builder, click or tap a portrait to add it to your kingdom or take it out.',
      'Point at a portrait with the mouse to see its card large; with a finger, press and hold.',
      'Cards in your kingdom now have a white fragment rhombus, and the others a blue one.',
    ],
  },
  {
    version: '0.48',
    date: '2026-12-28',
    notes: [
      'The portraits in the kingdom builder now snake down and up across the screen.',
      'The blue glow on your cards is stronger and reaches higher, and the other cards fade further back once your kingdom is complete.',
    ],
  },
  {
    version: '0.47',
    date: '2026-12-28',
    notes: [
      'In the kingdom builder the glow on your chosen cards is blue.',
      'Each portrait’s fragment rhombus is bigger and sits at its bottom: white, turning blue when the card is in your kingdom.',
    ],
  },
  {
    version: '0.46',
    date: '2026-12-28',
    notes: [
      'Bigger portraits in the kingdom builder, with no borders. The cards in your kingdom glow purple from below.',
      'Once your kingdom is complete, the other cards fade back.',
    ],
  },
  {
    version: '0.45',
    date: '2026-12-28',
    notes: [
      'The kingdom builder shows every card as a big rhombus portrait, like the profile pictures.',
      'A match with 20 turns in a row without any damage now ends in a draw, and says why.',
    ],
  },
  {
    version: '0.44',
    date: '2026-12-28',
    notes: [
      'Your card’s orders now have Move: it puts them away, so you can see the whole board while you pick a tile.',
      'Fixed: your fragments no longer pile up into more and more boxes each turn.',
      'On a phone held sideways the board is big now: your hand tucks behind the bottom bar.',
      'On an upright tablet, “Choose an enemy” no longer covers your rival’s row.',
      'The computer no longer sits on a pile of fragments without playing its cards.',
    ],
  },
  {
    version: '0.43',
    date: '2026-12-28',
    notes: ['On phones the dark shade on the main menu reaches further across, so everything is easier to see.'],
  },
  {
    version: '0.42',
    date: '2026-12-28',
    notes: [
      'Tap a coloured word on a card to see what it means. The boxes of explanations are gone.',
      'The picture on the big card is taller, so characters are no longer cut off.',
      'On phones the logo stands on the left, and your banner, the small buttons and Quit game are smaller.',
    ],
  },
  {
    version: '0.41',
    date: '2026-12-28',
    notes: ['The rocks and grass round the board are white again. Only the rocks in your way are dark.'],
  },
  {
    version: '0.40',
    date: '2026-12-28',
    notes: [
      'Every match has an ID. Copy it, paste it under Watch, or send an informal link: the first to open it plays, the rest watch, and afterwards it replays.',
      'Online, you see where your rival is pointing, and watchers see both players.',
      'White edges on the cards, with their words on dark blue. All the black in the game is that dark blue now.',
      'A sound for winning and losing, fragments that light up when they arrive, and buttons that darken under the pointer.',
      'The old trees are back, in white. Sunset is orange, night is dark and lit by the stars, and songs play one after another.',
      'A bigger logo, a Quit game button, a tidier result screen, and your first kingdom is now called My Kingdom.',
    ],
  },
  {
    version: '0.39',
    date: '2026-12-28',
    notes: [
      'A fallen card never comes back. The top bar counts the cards each side still has.',
      'Your turn is no longer ended for you: End turn lights up when nothing is left to do, and the last seconds count down under the top bar.',
      'Click your card and its orders come up at once; with a target chosen they are just Confirm and Cancel.',
      'Cards with a status beat softly in its colour.',
      'The sun crosses the sky again, and by night the floating rhombuses light the island.',
      'A tidier Ranked screen, account options in your profile, and King Stelaris leads the starter kingdom.',
    ],
  },
  {
    version: '0.38',
    date: '2026-12-28',
    notes: [
      'Battle music and sound effects start at 50.',
      'The Protect shield now shows when a protected card is struck in a close-up fight too.',
      'Bigger status marks on the board, and kings wear a crown mark in the corner.',
      'Status words, critical hits and parries stand on a plate of their own colour.',
    ],
  },
  {
    version: '0.37',
    date: '2026-12-28',
    notes: [
      'Wuzu now walks you through the tutorial, from beside the board, and it starts with only the rival queen in play.',
      'Cards have a new layout: cost in the corner, life on a ribbon under it, and the card’s power written on it.',
      'Crisper shadows from one steady light, shade where things touch the ground, less blur and darker rocks.',
      'The battle log has square corners, cards in hand have a heavier edge, and the tutorial’s glow follows the card’s shape.',
    ],
  },
  {
    version: '0.36',
    date: '2026-12-28',
    notes: ['A tidy-up: leftovers nothing used are gone, and the Shop button now says what the Shop really sells.'],
  },
  {
    version: '0.35',
    date: '2026-12-28',
    notes: ['On the main menu your profile and the small buttons have swapped places.'],
  },
  {
    version: '0.34',
    date: '2026-12-28',
    notes: ['The white island is now the only map. The green one is gone, so there is less to download.', 'The Easy, Normal and Hard buttons show their names inside again.'],
  },
  {
    version: '0.33',
    date: '2026-12-28',
    notes: ['Your profile on the main menu lines up with the top of the game’s name.'],
  },
  {
    version: '0.32',
    date: '2026-12-28',
    notes: ['The drawings on the main menu buttons are in colour again, and brighten when you point at them.'],
  },
  {
    version: '0.31',
    date: '2026-12-28',
    notes: [
      'A new main menu: white buttons with drawings that come to colour when you point at them, and your profile at the top right.',
      'Tap your profile to change your name, bio and picture. Tap anybody to see their wins and win streak.',
      'Much smarter bots. They plan their turn, weigh your best answer and think one turn further. There are three: easy, medium and hard.',
      'A rematch against a bot brings back the very same one, once.',
      'In the Workshop, the bots can practise against themselves and get better.',
      'Both kings’ health bars run across the top, and your fragments, End turn and Swap sit together.',
      'Battle effects face you, so circles are round. Volume sliders are bigger and quicker.',
    ],
  },
  {
    version: '0.30',
    date: '2026-12-28',
    notes: [
      'Cards have their life, strength, movement and reach from the first Crown Nemesis, and their powers are back.',
      'Mako drops bombs and Lumea raises a tornado that throws whoever walks into it. You choose where they land.',
      'Sinie joins the cards.',
      'Burned costs a card 15% of its life each time it attacks or uses a power, Poisoned 10% each turn.',
      'A parried blow is answered, and that answer can be parried too.',
    ],
  },
  {
    version: '0.29',
    date: '2026-12-28',
    notes: [
      'A new battle screen: both kings’ health along the top, and under your hand a bar with your fragments, End turn and Swap.',
      'A pause button between the two kings holds Settings, Offer draw and Forfeit.',
      'The music player moved into Settings.',
      'The battle log stays faint until you point at it or click it.',
    ],
  },
  {
    version: '0.28',
    date: '2026-12-28',
    notes: [
      'What you spend in a match is now called fragments, shown as a rhombus. Crowns are only for the shop.',
      'Your rival’s fragments and cards are no longer shown.',
      'Victory and Defeat sit in the middle of the screen with their buttons, over a dark blue or dark red wash.',
    ],
  },
  {
    version: '0.27',
    date: '2026-12-28',
    notes: [
      'The board is bigger: it sits right above your hand.',
      'On phones, a card you press and hold opens in the middle of the screen and stays there until you tap.',
      'The loading screen fills smoothly instead of in jumps.',
      'The crest is centred behind the name in the menu.',
      'White map: the grass casts shadows, and the light round the board no longer shows through the flags.',
      'A card you click no longer pulses.',
      'The small menu buttons are spaced like the big ones.',
    ],
  },
  {
    version: '0.26',
    date: '2026-12-28',
    notes: ['In the tutorial, the square you are asked to use shows in gold again, apart from the others.'],
  },
  {
    version: '0.25',
    date: '2026-12-28',
    notes: [
      'A new loading screen: lines of the crest climb the screen as the game arrives, and it stays on while updating.',
      'The crest stands in white behind the name on the menu.',
      'Five songs for the menu and five for battle, a different one each visit, with arrows to choose and the name of each.',
      'Board colours are softer, plain whole squares that appear and vanish at once, and pointing at a card shows the same as clicking it.',
      'The white board has a banner at each corner, grass in the wind and a few drifting leaves.',
    ],
  },
  {
    version: '0.24',
    date: '2026-12-28',
    notes: [
      'Drag your cards across the board to move them, or onto an enemy to line up an attack.',
      'Attack and Confirm now sit right beside your card.',
      'Lights and the edge of the board no longer show over cards in a fight, and animations are no longer cut in half.',
      'The soft blur starts farther from the board.',
      'Winning or losing keeps the board in view, with its own music, a Rematch button and Add friend.',
    ],
  },
  {
    version: '0.23',
    date: '2026-12-28',
    notes: [
      'Ranked and Informal now show the island behind them, filmed from low down in slow shots that dissolve into each other.',
      'Music starts by itself where the browser allows it, for example after coming back from signing in.',
    ],
  },
  {
    version: '0.22',
    date: '2026-12-28',
    notes: [
      'Every ability and passive has its own animation.',
      'Healing and each status, such as poison, burn, broken, protected and stunned, always look the same, whoever causes them.',
      'A card that is protected or broken shows it again when it is struck.',
      'The animation picker now shows every animation moving.',
      'Workshop → Effects holds all the choices in one place, and they apply to everyone.',
    ],
  },
  {
    version: '0.21',
    date: '2026-12-28',
    notes: [
      'All new battle effects: 284 animations from the Effekseer library for hits, explosions, arriving cards, healing, parries and more.',
      'Workshop has a new Effects page to choose which animation plays at each moment, with a live preview.',
      'Every ability, passive and status can have any of the animations.',
      'Effects load while the two sides are being introduced, so nothing waits mid-battle.',
      'Torch flames are new. The falling leaves and floating sparks are gone; butterflies or cherry blossom can be turned on instead.',
    ],
  },
  {
    version: '0.20',
    date: '2026-12-27',
    notes: [
      'The drawings on the board are back in their own colours, with no light, shading or shadows over them.',
      'The soft shadow round the edge of each card stays.',
    ],
  },
  {
    version: '0.19',
    date: '2026-12-27',
    notes: [
      'Light now plays on the cards: the sun, the torches and nightfall change them, and shadows fall across them.',
      'Each card has a surface relief made from its own picture, so the light has something to catch.',
      'Cards on the board are a little smaller again, with a gap between them and a soft shadow round their edges.',
    ],
  },
  {
    version: '0.18',
    date: '2026-12-27',
    notes: [
      'New: Social. Find players by name, add them as friends, block them, and challenge a friend who is online. Friend matches never change your MMR.',
      'New: replays. Your last 10 online matches are kept. Watch yours or anyone else\'s: pause, go back or forward a turn, jump to any turn, or watch at double speed.',
      'New: Informal. It finds you a match like Ranked, but your MMR stays as it is. XP and Crowns count as usual.',
      'Cards now fill their whole square and have no black edge.',
      'The camera zooms in when you pick a target and no longer shakes after a blow.',
      'The bottom bar is evenly shaped, and your hand floats over the board.',
      'On the white map the rocks are a shade darker, so they stand out.',
      'The real Crown Nemesis logo is now the website\'s icon.',
    ],
  },
  {
    version: '0.17',
    date: '2026-12-27',
    notes: [
      'The structure and item cards are gone. Every card you can put in a kingdom is now a king, a queen or one of the characters.',
      'Kingdoms that had them were filled up with characters, so you can still play right away.',
      'The training battle no longer uses items.',
    ],
  },
  {
    version: '0.16',
    date: '2026-12-27',
    notes: [
      'The blue and red squares now touch, with no gaps between them.',
      'They spread out from the card when you pick it.',
      'The camera looks down on the board a little more from above.',
    ],
  },
  {
    version: '0.15',
    date: '2026-12-27',
    notes: [
      'Cards on the board now play like Fire Emblem: blue tiles where they can walk, red tiles where they can strike.',
      'Clicking a card shows a small window with its health, attack, movement and reach.',
      'Before attacking you see a combat forecast: health before and after, damage, chance to hit and to crit, with Attack and Back.',
      'While you choose a target the menu moves out of the way.',
      'A new Ranked screen: your rank in the middle, your kingdom below it and one big Find match button.',
    ],
  },
  {
    version: '0.14',
    date: '2026-12-27',
    notes: [
      'The menu fits phones again: no more buttons running off the screen.',
      'The version number now shows next to the name on the menu. Tap it to see what changed.',
    ],
  },
  {
    version: '0.13',
    date: '2026-12-27',
    notes: [
      'A new opening: see who you face, then fly once round the table. Tap to skip it.',
      'No more coloured borders, anywhere. The colour of the life bar says whose a card is.',
    ],
  },
  {
    version: '0.12',
    date: '2026-12-27',
    notes: [
      'A lens blur around the board: the surroundings go soft as you pan and zoom.',
      'Cards with only slightly round corners, no white rims, and no shadow under the ones on the board.',
      'Waterfalls rise from stone pools and carved mouths.',
      'Your rival’s name and picture at the top, and a crown for coins.',
      'Solid windows, new sliders, and pinch to zoom without buttons on phones.',
    ],
  },
  {
    version: '0.11',
    date: '2026-12-27',
    notes: ['A second map: all white, with glowing crystals.', 'Version number and this list of updates in Settings.'],
  },
  {
    version: '0.10',
    date: '2026-12-27',
    notes: ['New players start in the tutorial and are asked to make an account after it.'],
  },
  {
    version: '0.9',
    date: '2026-12-27',
    notes: [
      'Ranked seasons with rewards, titles and a player market.',
      'At most two rocks on the board; their health shows only when you aim at them.',
      'A Discord button, and waterfalls you can see on a phone.',
    ],
  },
  {
    version: '0.8',
    date: '2026-12-27',
    notes: ['The floating island, with obstacles on the board.', 'Card backs, seasons and a new tutorial battle.'],
  },
  {
    version: '0.7',
    date: '2026-12-27',
    notes: ['MMR and ranks.', 'A bot steps in when no one is found.', 'Match chat, and cleaner cards.'],
  },
  {
    version: '0.6',
    date: '2026-12-27',
    notes: [
      'Stats in steps of five, and a small random roll on hits and heals.',
      'Profile pictures from any card.',
      'The kingdom builder groups cards by kind.',
    ],
  },
  {
    version: '0.5',
    date: '2026-12-27',
    notes: [
      'Online play: accounts, Ranked and Watch.',
      'Sign in with Google or Discord.',
      'Critical hits, parries and easier play on phones.',
    ],
  },
  {
    version: '0.4',
    date: '2026-12-27',
    notes: ['New main menu, tutorial, player names and kingdom builder.', 'Better lighting, torches, effects and Protect.'],
  },
  {
    version: '0.3',
    date: '2026-12-26',
    notes: ['Drag cards onto the board and zoom in on them.', 'Three difficulty levels and new battle effects.'],
  },
  {
    version: '0.2',
    date: '2026-12-26',
    notes: ['A sky with day and night, music and sounds.', 'Defend, a turn timer and the battle history.'],
  },
  {
    version: '0.1',
    date: '2026-12-26',
    notes: ['The first playable game.'],
  },
];

export const VERSION = CHANGELOG[0].version;
