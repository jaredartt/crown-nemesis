# Crown Nemesis

A single-player card tactics game on a 4×5 battlefield, played in the browser. Cards are summoned onto a 3D board, then move and fight turn by turn. Bring down the enemy king or queen to win.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # rules engine tests
npm run build    # static site in dist/
```

## How it plays

- A deck is 1 king or queen plus 15 units, structures and items, with no repeats. You hold 4 cards.
- Each turn you gain 2 coins (unspent coins carry over) and your hand refills.
- Summon next to one of your own cards. A summoned card usually waits a turn.
- Every card can move, then attack or use its ability, once per turn.
- An attack deals full strength. The target strikes back with half, rounded up, if its reach allows.
- Defeated cards and used items return to the deck.
- Statuses: Poisoned, Burned, Broken, Protected, Stunned.

## Editing cards

**Workshop** (main menu) edits every card: name, type, stats, art, traits, and its ability or passive, built from *when / who / if / does* pills. Nothing about a card is hard-coded; `src/data/cards.ts` is plain data. The **Rules** tab holds the rule numbers and status effects.

Edits are saved in your browser only. Use **Export** and **Import** to move them between devices, or copy them into `src/data/cards.ts` to change the game for everyone.

## Project layout

| Path | What is there |
| --- | --- |
| `src/engine/` | Rules, draw odds and the computer opponent. No UI code. |
| `src/data/` | The card roster |
| `src/scene/` | three.js board, cards, camera and animations |
| `src/ui/` | React screens and HUD |
| `blender/` | Python scripts that build the scenery and render item art |
| `scripts/` | Image processing for card art |

## Art pipeline

The finished images and models are committed in `public/`, so none of this is needed to build the game.

```bash
blender --background --factory-startup --python blender/build_environment.py
blender --background --factory-startup --python blender/render_cards.py
node scripts/compose-renders.mjs
```

`scripts/process-art.mjs` reads the original drawings from `art/source/`, which is kept out of the repository.

## Publishing

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages on every push to `main`. In the repository, set **Settings → Pages → Source** to **GitHub Actions**.

## Credits

- Character art: the Crown Nemesis project. All rights reserved; not for reuse.
- Scenery models: [Nature Kit by Kenney](https://kenney.nl/assets/nature-kit), CC0 (`blender/kit/LICENSE-kenney-nature-kit.txt`)
- Icons: [Tabler Icons](https://tabler.io/icons), MIT
- Fonts: Cinzel and Lexend, SIL Open Font License
- Card draw weighting follows the behaviour documented for Stormbound by [Stormbound Kitty](https://stormbound-kitty.com/drawing-mechanics)
- Built with [three.js](https://threejs.org), [React](https://react.dev), [Vite](https://vite.dev) and [Blender](https://www.blender.org)
