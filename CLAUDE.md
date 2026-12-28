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
- There are two maps, the island (`island.ts`) and the all-white one (`white.ts`), chosen in Workshop → Board for everyone. A change to the board or the scenery has to work on both.
- Minimalist, professional, competitive look. Smooth ease-out motion. 2D cards standing in a 3D world.
- White and near-black with a blue accent, rhomboid shapes. Titles in Cinzel 500, text in Lexend 400, Tabler icons.
- Low-poly scenery, not smoothed high-poly.
- The camera never moves with the mouse.
- Cards on the board are a little smaller than their tile, with a soft shadow round the edges and no outline. The drawings keep their true colours: never light or shade the art itself (normal maps were tried in 0.19 and the owner hated it).
- Health bars on the board show no numbers.
- With a finger, a card opens only while it is pressed and held; a tap just selects it.
- Clicking a card on the board keeps its move and reach marked; pointing at another adds its tiles as diamonds on top.
- Announcements go in the middle of the screen. The rival sits along the top, the player along the bottom.
- The battle log never lists card swaps.
- No ability is hard-coded: everything about a card is data that the Workshop can edit.
- Music, sounds, skies and effects are downloaded open-source CC0 assets, credited in the README.
- Particle effects are only ever the Effekseer samples in `public/effects` (no home-made or other particles). The owner picks which plays when in Workshop → Effects, and per card ability, passive and status. Healing and each status look the same whoever causes them; a card's own move plays first. They are loaded ahead, during the versus screen. The picker's moving previews are `public/effects/strips` (30 frames each).
- Everything must work on an iPhone. Check layouts at 375×812 with touch in mind.

## Things to know

- `src/engine/` has no UI code; change rules there and cover them in `tests/`.
- Card edits made in the Workshop are saved in the player's browser. To change a card for everyone, edit `src/data/cards.ts`.
- `server/` is the online server (accounts, Ranked, Watch). A push to `main` deploys it before the game, but only if the repository has the `CLOUDFLARE_API_TOKEN` secret: after changing cards, rules or the server, check that the deploy run's `server` job really deployed (a warning there means it did not, and Ranked needs `npm run deploy` in `server/` from a signed-in machine). See README → Online play.
- A player is never interrupted mid-match, by an update or anything else.
- The Workshop button only shows to the player named `jaredartt`.
- `public/` holds the finished art and models. The original drawings are not in this repository.
- `blender/` rebuilds the scenery and needs Blender. It is not needed to build the game.
- When changing the shape of saved data, raise `DATA_VERSION` and migrate in `src/store/migrate.ts`.
- If graphify is installed (`~/.local/bin/graphify`), ask the code map before searching by hand: `graphify query "…"` or `graphify affected "name"`, and run `graphify update .` after changing code. The map lives in `graphify-out/`, which is not committed.
