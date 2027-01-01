# Crown Nemesis

Single-player 3D card tactics game (Vite, TypeScript, React HUD, three.js). Live at https://crownnemesis.com.

The owner often asks for changes from an iPhone, through a cloud session. Keep replies short and in plain language.

## Commands

```bash
npm ci
npm test          # rules engine
npx tsc --noEmit -p .
npm run build
npm run dev       # http://localhost:5173
```

## Publishing

Every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes to crownnemesis.com.

A change the owner asks for is meant to end up live. If this session works on a branch, run the tests and the build, open a pull request, merge it when the owner says to publish, and check that the deploy run passed.

## What the owner wants

- Every published change gets a version: add the next 0.x entry at the top of `src/data/changelog.ts`, in plain words. Settings shows it under Updates. No 1.0 until the owner says the game is finished.
- There is one map, the all-white floating island (`island.ts`). Its rocks and grass are white; only the rocks that are obstacles on the board are darker (`stones.ts`). The old green one was deleted in 0.34 at the owner's wish. It has one banner at each corner (yours near, the rival's far; on a tall screen yours stand in under the board's corners so the sides don't cut them off); its grass and drifting leaves (`meadow.ts`) are scenery, not particle effects.
- Minimalist, professional, competitive look. Smooth ease-out motion. 2D cards standing in a 3D world.
- White and one dark blue (#1a1730, "Crown Nemesis black"; never a pure black) with a blue accent, rhomboid shapes. Titles in Cinzel 500, text in Lexend 400, Tabler icons. No underlined text.
- A button grows a little lighter under the pointer, smoothly, and never moves up; it never turns blue. A white one, which cannot get lighter, fades in a gray line round itself. Except on the main menu: there a pointed-at button is pushed aside (small ones up along their slant) and a rhomboid grows where it was, never darkening. Play red, Kingdoms green, Shop purple, Social blue, Watch yellow, Quit white, Back gray, Ranked red, Informal blue, Vs bots and its levels green, the small ones purple, your profile blue. The rhomboid is thin and touches its button, no gap, and a push once begun plays to the end before going back (`Push` in Menu.tsx, 0.98). These moves are slow and gentle (`--glide`); menu phrases fade, a new one from nothing.
- Keep testing short: type check, rules tests and build, plus one screenshot for a visual change. Publish within about 10 minutes and say what wasn't checked; never spend tens of minutes on browser tests (asked for in 0.89). The test browser has no graphics chip, so playing a match in it is very slow.
- Change only what was asked; ask before anything else. Use the filled icon wherever one exists.
- Depth of field (`scene/focus.ts`): the 0.12 blur, which the owner likes best: sharp on the board, softer the further out, small islands clearly soft; never the sky. Check it by zooming into a small island. Songs fade in and out.
- Your profile on the main menu is white (on trial since 0.69).
- Profile pictures are only kings' and units', and only once a card has its own drawing (`hasFace` in `Avatar.tsx`).
- On a computer your profile is top right (Crowns as a yellow icon in its corner) and the small buttons bottom right.
- Songs are added in Workbench → Music and kept on the server; the built-in ones are in `data/music.ts`.
- The main menu's long buttons are white with a drawing clipped in (full strength on phones); the small ones and Quit game are dark. On a computer Quit game is half as wide and as tall as the rest. On a phone it, the small buttons and your banner are smaller still, and the logo stands on the left, in line with the buttons. On a computer the logo and buttons keep together half way up.
- The logo is one piece (`.lockup` in `index.html`), identical on the loading screen and the menu, the version on the same line as "Nemesis".
- Low-poly scenery, not smoothed high-poly.
- Grounding, as good games do it: heavy things go into the ground (no rounded edge resting on top); the sun's shadow map gives the shadow, with as little bias as avoids acne (too much detaches it); contact shade is thin, faint and only where the two touch, never a wide dark halo. Check by looking close up from low down.
- The sky is the four photographs wrapped round, as it always was (`sky.ts`). Under a steep camera it is drawn as if the eye looked less far down (`uTilt`), so it never reaches the point underneath where it smears. Never replace it with a flat or painted cloud layer: tried in 0.93 to 0.97, and the owner hated each one.
- The camera never moves with the mouse, and never draws back for the rival's turn (owner: never ever).
- In a match, on every screen, the tops of the rival's red flags sit just under the top bar (`fit` in camera.ts).
- The menu and every match start at the beginning of day.
- In the iPhone home-screen app the status bar is solid (`default`, tinted by theme-color), so the game reaches the bottom; `black-translucent` left an empty strip there (0.85, on trial until the owner has seen it).
- With a finger, a button under it does not move: it turns a little lighter, a white one a little darker (`input/finger.ts`). Moving it like under a mouse was tried in 0.83 and removed in 0.86.
- On the main menu, Back is half as wide as the other buttons.
- The main menu has no music button (songs are changed in Settings). Its place is the Leaderboard's trophy: every player with their rank and MMR, the first three larger, your own line pinned below, those in placements last as Unranked.
- Cards on the board are a little smaller than their tile, with a soft shadow round the edges and no outline. The drawings keep their true colours: never light or shade the art itself (normal maps were tried in 0.19 and the owner hated it). The one exception, asked for in 0.73: uncoloured sketches (Miah, Aurelle) are darkened a little in their file so the card's white boxes stand out; do the same for any new sketch.
- Health bars on the board show no numbers.
- The card in the hand is the large card cut down to its top (name, fragments, life; no number or flavor) with move and reach in the bottom corners, boxes as tall as the fragment and life ones; pointing at it or holding it brings up the whole card, which comes out in 3D and drifts. The card in flight to the board is painted to match (`paintCard`). A king's rhombus on the deck page carries a crown; unchosen rhombuses there are dark, the chosen ones white. Corners are poker corners (4.76% / 3.4%). No shadows under the move boxes.
- The large card follows the owner's printed design and poker ratio (5:7): emblem and name on a white bar, number and flavor under it, blue fragments and red life top right, then at the foot move (left) and reach (right) in a row on top of the **Move** (the plain attack, its red number is strength) and each **Special move** (ability or passive) in white boxes with a white icon on the kingdom's colour. Moves cost nothing. Kingdoms: Namiria (crown), Koros (burst), Synthea (squares), Abyssum (evil face), Altea (arrow) — `data/faces.ts`. Classes are not printed; only flavor text hints at them.
- One rule for the card's shapes: every slant 13.75deg; white edges, gaps and grey lines all one `--g` wide; a number has the same room either side. Change `ui.css` by those, never by eye.
- On a card, no percentages and no word "damage" after a number: `low(20% life or less)` prints "low" and shows the rest in a speech bubble on that word. Text is never balanced or shrunk; the owner breaks lines in the Workbench.
- In battle a card's orders are Move, Action, Protect, Wait, Cancel; Action lists the move and the special move, never passives. Neither side blocks more than four blows in a fight.
- The tutorial is told by Wuzu in natural, warm American English that cheers the player on. Its bubble stands beside the board; on an upright phone a new line waits in the middle and a tap sends it gliding up under the top bar (0.90). The card of yours it is about glows gold on the board. It starts with only the rival's king in play. If the orders menu changes, change `coachPress` with it.
- The sun crosses the sky (sunrise, day, sunset, night) and shadows move with it, except in the tutorial, where it is always day (0.93). Sunrise and sunset light is orange; night is dark, lit only by the floating rhombuses, with no halos round them. Shadows stay crisp, with contact shade where things meet the ground (`scene/contact.ts`). Depth of field only far off, and light.
- The tutorial is ten steps at most (owner, 0.100): a new thing to teach takes another one's place.
- Wuzu's lines can be rewritten in Workbench → Tutorial (shared like cards, keyed by the built-in English line: rewording a line in the code drops the owner's version of it, so check `/cards` `lines` first).
- The tutorial leads one press at a time (`coachPress` in battle.ts): what to press glows gold and breathes slowly (1.3 s, the one tile mark allowed to move; owner, 0.92). The tile's gold goes from nothing (the bare tile) to a soft 60% and back, and the card in the hand grows only a hair (owner, 0.101), though nothing pulses while his line waits to be read (0.93), everything else is grayed and does nothing; the reader is never left to guess. Card and move names are never typed into its words: use the holes (`{mako}`, `{makoMove}`). After Action, the attack and special move look like the card's move boxes (0.91), without their grey lines (0.92).
- The tutorial is the real match with Wuzu on top (owner, 0.90): the same framing, zoom, battle log and everything else, never a layout of its own. ANY change made to a match must show in the tutorial too.
- On the big card a coloured word is tapped to have it explained, in a pop-up above its sentence; no explanations take up the card, and no underlines. Its picture is tall, so no character is cut off.
- With a finger, press and hold opens a card in the middle of the screen, where it stays until it is tapped or tapped away from; a tap just selects a card.
- Clicking a card on the board keeps its move and reach marked; pointing at another shows that card's tiles the same way, as whole squares. No diamonds on tiles, and the tile colours never animate: they appear and vanish at once.
- A match is paid for in fragments (a rhombus icon); crowns are only the shop's currency. The rival's fragments are never shown. The top bar counts each side's cards still alive, on the outer side of its picture.
- The result screen is centred over a dark wash (deep red for defeat, deep blue for victory), no shadow on the word. Its buttons stack one above another, all the same width and height: Menu (exit icon) set a little apart, Copy match ID last.
- A sound of winning or losing rings out first (`blender/build_stings.py`), then its music.
- When fragments arrive their button swells, shines and shows how many.
- Announcements go in the middle of the screen. The rival sits along the top, the player along the bottom.
- On a phone the battle log is a column down the left, beside the board and below the far banner, and tips are white speech bubbles pointing at what they mean, gone after 1.6 s or at the next touch (`Tip` in Battle.tsx).
- Zooming out stops at the opening view (`limits` in camera.ts).
- In a fight the cards carry no life bar; each one's name, number and bar stand right under it. The world behind a fight is drawn live on every screen, so a phone looks like a computer (a frame held on phones, 0.87, stayed blurry and looked wrong; removed in 0.101).
- The battle log never lists card swaps. It sits at half opacity until pointed at or clicked, and a click keeps it clear until a click elsewhere.
- The battle's top bar holds only the two players (picture, name, king's health; you on the left) with the pause button between them. Pause has Settings (music included), Offer draw and Forfeit (chat too, online). Under the hand is a bar the colour of the top one, in three equal parts: fragments, End turn, Swap.
- A fallen card never comes back.
- A match lasts 40 turns at most (20 each): more cards alive wins, a tie costs both 1 MMR in Ranked. The last five are counted off under Pause. Matches should not pass about 20 minutes.
- Status effects should each be worth about 2 fragments, stay until cured unless they last a single turn (no counting turns), and healing should not be cheap. A stunned card only loses its counterattack; Protected takes a quarter off damage (owner's choices, 0.77).
- Cards cost 1 to 8 fragments. A card's value is shown in fragments to two decimals (Workbench → Values), never as a score; the suggested cost is that rounded, a half up, and the owner may override it. Moves and special moves never cost fragments.
- Attacks and counterattacks go round rocks and enemy cards, never through them; your own cards are no bar (`reaches` in `query.ts`, switchable in the rules). Abilities ignore this. Flying changes movement only: no trait shoots over unless a card's own data says so.
- A card with a status beats twice in its colour, then rests (never a steady pulse). The last seconds of your turn count down in a strip hanging under the top bar.
- A turn is 60 s (the last 15 shown); placing your king is 15 s (last 5), and running out cancels the match, costing only the idle player 1 MMR in Ranked. Two turns in a row left to run out with nothing done lose the match, with a warning under Pause on the second.
- On a computer, a card pointed at shows large on the right; a clicked one stays there and the pointed one stands on the left; a click anywhere else puts it away. There is no small card window (removed in 0.73).
- The battle view keeps banners and cards in flight clear of the top bar, and draws back a little when the match ends.
- The game is in English and Spanish (Spain), chosen in Settings. All text goes through `src/lang/`: `tr()` with the English line as the key (`es.ts`), card words in `cards.es.ts`, what cards do in `describe.es.ts`, update notes in `changelog.es.ts`. Every new line, card or changelog entry gets its Spanish too. The owner refines the Spanish; keep their wording.
- A controller drives its own pointer (`src/input/gamepad.ts`): the stick moves it freely, the D-pad jumps between buttons and board squares (the orders menu holds it while up). Anything a mouse can do, a pad can. A new back button gets `data-pad-back`; rows of tabs use `nav.pills` or `role="tablist"` so L1/R1 find them.
- Training always plays Sauropod Spotting.
- The game never ends a turn for you (only the clock does); End turn lights up when nothing is left to do.
- Clicking your own card puts its orders up at once, Move first: it puts them away so the whole board shows while a tile is picked. With a target chosen they are only Confirm and Cancel.
- No ability is hard-coded: everything about a card is data that the Workshop can edit.
- Music, sounds, skies and effects are downloaded open-source CC0 assets, credited in the README.
- A song that ends is followed by the next of its list; only the menu announces it. The menu opens with King’s Feast on a player’s first two visits, then at random. The shop has its own list; menu and shop songs resume where they were left.
- The first deck is called My Kingdom.
- Players read "kingdom", never "deck" (the code still says deck). The starter is My Kingdom.
- Every match has a 16-character ID; `crownnemesis.com/game/<ID>` opens it. Only informal searches are posted to Discord, as that link: the first to open it plays, later ones watch, afterwards it replays. Informal searches get no bot.
- Online, what a player points at shows to others once a second: your own mark light gray, the rival's red; watchers see blue and red.
- The songs are listed in `src/data/music.ts` (menu and battle, in arrow order), with the title and author the player sees. A new one needs a `gain` so it is as loud as the rest.
- The loading screen is plain markup and CSS in `index.html` (so it shows before the game arrives, and again while updating): the crest tiled into a lattice that fills from the bottom. It is the only loading bar; only transforms and opacity move.
- Particle effects are only ever the Effekseer samples in `public/effects` (no home-made or other particles). The owner picks which plays when in Workshop → Effects, and per card ability, passive and status. Healing and each status look the same whoever causes them; a card's own move plays first. They are loaded ahead, during the versus screen. The picker's moving previews are `public/effects/strips` (30 frames each).
- Everything must work on an iPhone. Check layouts at 375×812 with touch in mind, and the battle also held sideways (812×375), where the hand sinks partly behind the bar.

## Things to know

- On a phone, `input/finger.ts` refuses every touch outside scrolling lists and form fields, to keep the iPhone's magnifying glass away, and sends the click itself: nothing may rely on `:active` or native mouse events from a finger.
- The player calls the card editor the **Workbench**; in code it is still `Workshop`.

- `src/engine/` has no UI code; change rules there and cover them in `tests/`.
- The rules tests use their own fixed cards (`tests/practice.ts`), so retuning a card breaks none of them; `tests/cards.test.ts` pins what the published cards' powers do.
- `src/data/worth.json` is what card scores are worked out from. It is measured, not typed: after changing rules or the computer player, measure again (`docs/card-values.md`).
- Cards and rules changed in the Workbench are shared with everyone through the server (`src/net/cards.ts`), except matches already being played. Only what differs from `src/data/cards.ts` is kept, and it wins over that file: before changing a card in the code, check the game server's `/cards` for an override of it.
- `server/` is the online server (accounts, Ranked, Watch). Every push to `main` makes Cloudflare build and publish it (Workers Builds: root `server`, `npm run deploy`, which waits for running matches and does nothing if the code is unchanged). After changing cards, rules or the server, check the `Workers Builds: crown-nemesis` check on the commit.
- A player is never interrupted mid-match, by an update or anything else. The moment no match is being played, a new version must be taken before playing on (`Update.tsx`, no "Later").
- The Workshop button only shows to the player named `jaredartt`.
- `public/` holds the finished art and models. The original drawings are not in this repository.
- `blender/` renders card drawings and needs Blender. It is not needed to build the game.
- When changing the shape of saved data, raise `DATA_VERSION` and migrate in `src/store/migrate.ts`.
- If graphify is installed (`~/.local/bin/graphify`), ask the code map before searching by hand: `graphify query "…"` or `graphify affected "name"`, and run `graphify update .` after changing code. The map lives in `graphify-out/`, which is not committed.
