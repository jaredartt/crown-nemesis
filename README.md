# Crown Nemesis

**Play it at [crownnemesis.com](https://crownnemesis.com).**

A card tactics game on a floating-island battlefield (4×5 unless the board is changed), played in the browser, against the computer or (once the server is up) another player. Cards are summoned onto a 3D board, then move and fight turn by turn. Bring down the enemy king or queen to win.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # rules engine tests
npm run build    # static site in dist/
```

## How it plays

- A short tutorial, a practice battle against a scripted rival, opens for a new player. It is also in Settings.
- Who goes first is random. Drag cards from your hand onto the board, or click a card and then a tile. On a phone, press and hold a card to read it; tap anywhere to put it away.
- **Play → Vs bots** has Easy, Normal and Hard. All three plan the whole turn and look at your answer (`src/engine/ai.ts`, weights in `src/data/botWeights.ts`); easy picks a fair turn, normal a good one, hard the best. Ranked bots follow the MMR: easy up to 800, normal to 1100, then hard. **Play → Ranked**, **Play → Informal** (matchmaking that leaves MMR alone), **Social** and **Watch** need the server below.
- A deck is 1 king or queen plus 15 other cards, with no repeats. You hold 4 cards.
- Each turn you gain 3 fragments (unspent ones carry over) and your hand refills.
- Summon next to one of your own cards. A summoned card usually waits a turn.
- Every card can move, then attack, use its ability or protect an ally next to it, once per turn.
- You have one minute per turn, and may swap one card from your hand each turn (drag it onto Swap). Your turn is never ended for you before the clock runs out.
- An attack deals the attacker's strength. The target strikes back with half, rounded up, if its reach allows.
- Life and strength go in fives. Every hit and heal lands up to 2 above or below its number.
- Any blow has a 5% chance to be a critical hit (+50% strength), and any attack a 5% chance to be parried: it does nothing, and the target strikes back if its reach allows.
- A defeated card is gone for the rest of the match. The top bar counts how many each side still has.
- A board starts with two rocks at most, placed at random but evenly for both sides. They block the way (flyers pass over) and can be broken down: 50 life each.
- Zoom with the buttons, the wheel or a pinch, and drag to look around.
- Statuses: Poisoned, Burned, Broken, Protected, Stunned.

## Editing cards

**Workshop** (the hammer beside Settings, shown only to the player named `jaredartt`) edits every card: name, type, stats, art, traits, and its ability or passive, built from *when / who / if / does* pills. Nothing about a card is hard-coded, down to the effect it shows in battle; `src/data/cards.ts` is plain data. Each card shows a **score** from 0 to 10 and up, how much it does for what it costs, which moves as you change it; **Values** lists them all ([docs/card-values.md](docs/card-values.md)). The **Rules** tab holds the rule numbers and status effects, **Board** the battlefield's size and how many tiles are blocked, **Effects** which of the 284 animations plays for healing, each status, each card's ability and each moment of a match (cards and statuses also have the same choice on their own pages), and **Season** the level rewards. Board, Effects and Season apply to everyone when saved while signed in as `jaredartt`. **Bots** trains the computer: it plays itself on your own device (nothing goes to the server) and you can put what it learns to use for everyone.

Edits are saved in your browser only. Use **Export** and **Import** to move them between devices, or copy them into `src/data/cards.ts` to change the game for everyone.

## Online play

`server/` is a Cloudflare Worker with one Durable Object: accounts, MMR, matchmaking, friends, challenges, match recordings, match chat and spectating. It runs the same rules engine as the browser, so it checks every move. It runs at `https://crown-nemesis.crown-nemesis-server.workers.dev`, and `.env.production` points the live game there.

```bash
cd server
npm install
npm run dev                        # http://127.0.0.1:8787 (needs Node 22)
VITE_SERVER=http://127.0.0.1:8787 npm run dev   # in the project root, to point the game at it
npx vite-node server/e2e.ts        # from the root: two players and a watcher play a whole match
npx vite-node server/bot.ts        # from the root: an opponent to try the screens against
```

**MMR** (`src/net/mmr.ts`) follows the system Rocket League is understood to use: a TrueSkill-style skill and uncertainty per player, shown as `mu × 20 + 100`. Everyone starts at 600, the first 10 matches are placements, and settled equals win or lose 10. Psyonix has never published its formula, so this is a close copy, not the original. After 10 seconds without a player, a bot with a similar MMR steps in, and that match counts for half.

**Replays** (`src/net/social.ts`) record what happened, not how to work it out again: the starting board, then each action with its events and the board it left, plus the cards and rules of that day. The browser downloads it as one JSON file and only draws it, so a replay always shows the same match, even after cards change. A profile lists its last 10; every recording is kept, for whoever has its ID. Friend challenges and informal matches move no MMR; friend challenges also give no XP or Crowns.

**Match IDs** are 16 letters and numbers, and `crownnemesis.com/game/<ID>` opens one (`public/404.html` hands it to the game). An informal search has its ID from the start: the first to open the link plays, everyone after watches, and once it is over the link replays it. The same ID can be pasted under **Watch**. During a match each player's pointer is sent to the other and to watchers once a second, as the path it took (`src/store/looks.ts`).

**Seasons** (`src/net/season.ts`) last three months. A ranked win gives 100 XP and a loss 40, 200 XP is a level, and the top level is 50. Levels start again each season; Crowns are kept. A ranked win, bot included, also gives 1 Crown, up to 10 a day. Crowns buy card backs (`src/net/backs.ts`). Practice against the computer gives neither.

At a new season MMR moves a fifth of the way back to 600 and the 10 placement matches come round again (`src/net/ladder.ts`). Ten ranked wins in a season earn that season's card back and title, in the colour of the best league reached; they are never given again. Players sell them to each other for any number of Crowns in **Shop → Market**.

**The server has to be deployed again whenever cards or rules change**, or online matches will refuse to start. A push to `main` does that by itself: Cloudflare builds and publishes it (Workers Builds, root `server`). By hand: `npm run deploy` in `server/`, signed in to its Cloudflare account. Either way it does nothing if the server's code is unchanged, and it waits for running matches to end first (`-- --now` skips the wait). Players with the game open are asked to update once they are not in a match.

### Sign in with Google or Discord

The buttons appear once their public ids are set in both `.env.production` (`VITE_GOOGLE_CLIENT_ID`, `VITE_DISCORD_CLIENT_ID`) and `server/wrangler.jsonc`. No client secret is used.

- **Google:** in Google Cloud, create an OAuth client of type *Web application* with `https://crownnemesis.com` as an authorised JavaScript origin and `https://crownnemesis.com/` as a redirect URI.
- **Discord:** in the Developer Portal, create an application and add `https://crownnemesis.com/` under OAuth2 → Redirects. The implicit grant must be allowed.

### Your Discord server

- Set `VITE_DISCORD_INVITE` to an invite link to show a Discord button in the menu.
- To have informal links posted in a channel (and ranked results), create a webhook there and add it as a secret named `DISCORD_WEBHOOK` to the Worker (Cloudflare dashboard → the worker → Settings → Variables and Secrets). Keep the address out of this repository.

## Project layout

| Path | What is there |
| --- | --- |
| `src/engine/` | Rules, draw odds and the computer opponent. No UI code. |
| `src/net/` | The connection to the server, and the messages both sides speak |
| `server/` | The online server |
| `src/data/` | The card roster |
| `src/scene/` | three.js board, cards, camera, sky and animations |
| `src/audio/` | Music and sound effects |
| `src/ui/` | React screens and HUD |
| `blender/` | Python scripts that render art for summoned cards, build the trees and mix the win and lose sounds |
| `scripts/` | Image processing for card art |

## Art pipeline

The finished images are committed in `public/`, so none of this is needed to build the game.

```bash
blender --background --factory-startup --python blender/render_cards.py
node scripts/compose-renders.mjs
```

`scripts/process-art.mjs` reads the original drawings from `art/source/`, which is kept out of the repository.

## Publishing

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages on every push to `main`. In the repository, set **Settings → Pages → Source** to **GitHub Actions**.

## Credits

- Character art: the Crown Nemesis project. All rights reserved; not for reuse.
- Sky photographs and lighting: [Poly Haven](https://polyhaven.com), CC0 (Kloofendal 48d, Citrus Orchard Road for sunrise and sunset; lighting also from Belfast Sunset, Qwantani Night, Kloppenheim 06)
- Northern lights at night: [upsidedown astronomer](https://commons.wikimedia.org/wiki/File:Sunday_night%27s_aurora_action_-_Flickr_-_upsidedown_astronomer.jpg), CC0
- Menu music, all by RandomMind, CC0: [The Old Tower Inn](https://opengameart.org/content/medieval-the-old-tower-inn), [The Bard's Tale](https://opengameart.org/content/medieval-the-bards-tale), [Minstrel Dance](https://opengameart.org/content/medieval-minstrel-dance), [Market Day](https://opengameart.org/content/medieval-market-day), [King's Feast](https://opengameart.org/content/medieval-kings-feast)
- Battle music, all CC0: [Heartfelt Battle](https://opengameart.org/content/heartfelt-battle-loopable-fantasy-stringspianohorn) by request, [Medieval: Battle](https://opengameart.org/content/medieval-battle) by RandomMind, [Battle Theme A](https://opengameart.org/content/battle-theme-a) by cynicmusic, [Determined Pursuit](https://opengameart.org/content/determined-pursuit-epic-orchestra-loop) by Emma_MA
- "Sauropod Spotting" (battle) and "Morning" (shop) by Kevin MacLeod ([incompetech.com](https://incompetech.com)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Victory and defeat music: [Medieval: Victory Theme](https://opengameart.org/content/medieval-victory-theme) and [Medieval: Defeat Theme](https://opengameart.org/content/medieval-defeat-theme) by RandomMind, CC0
- Sound effects: [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) and [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney, CC0. The sounds of winning and losing are mixed from the former by `blender/build_stings.py`
- Trees: [Kenney's Nature Kit](https://kenney.nl/assets/nature-kit), CC0, painted white (`blender/build_trees.py`)
- Battle effects: the CC0 sample effects from the [Effekseer](https://effekseer.github.io/en/contribute.html) project, by the Effekseer team, tktk, MAGICALxSPIRAL, AndrewFM, NextSoft, Pierre, Suzuki and HATO, most of them via [effekseer-sample-effects](https://github.com/mrxz/effekseer-sample-effects) (`public/effects/`, listed in `src/data/effects.ts`)
- Effect player: [EffekseerForWebGL](https://github.com/effekseer/EffekseerForWebGL), MIT (`public/effekseer/LICENSE.txt`)
- Waterfalls are coloured after [Kenney's Nature Kit](https://kenney.nl/assets/nature-kit) and moved by a shader
- Surface textures: [Poly Haven](https://polyhaven.com), CC0 (`public/surface/`)
- Icons: [Tabler Icons](https://tabler.io/icons), MIT
- Fonts: Cinzel and Lexend, SIL Open Font License
- Card draw weighting follows the behaviour documented for Stormbound by [Stormbound Kitty](https://stormbound-kitty.com/drawing-mechanics)
- Built with [three.js](https://threejs.org), [React](https://react.dev), [Vite](https://vite.dev) and [Blender](https://www.blender.org)
