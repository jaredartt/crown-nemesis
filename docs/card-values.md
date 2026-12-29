# Card values

Every card has a **worth** (what it does), a **price** (what its cost should buy) and a **score** (how the two compare). The Workshop shows them as you edit.

## Reading a score

- `score = 9.25 × worth ÷ price`. 9.25 is exactly the price.
- **8.5 to 10** is fair. Below 8.5 the card is too weak for its cost. Above 10 it is a bargain that should cost more.
- **Worth** and **price** are in points. One point is what one more life is worth on an ordinary unit (70 life, 25 attack).
- **Value** is `worth − price`.
- A card that costs more has to do more, so two cards with very different worth can have the same score.
- Kings have no cost, so they are compared with an average king.

## How other games do it

| Game | Practice |
| --- | --- |
| Magic: The Gathering | A "cost curve": the players' yardstick is the vanilla test (stats against mana), abilities are paid for in mana, and the designers lean on heavy playtesting because no formula catches how strong a mechanic is. |
| Hearthstone | Players use a stat budget of about 2 × cost + 1 and cards give up stats for text. Arena is balanced from win rates. |
| Yu-Gi-Oh | A card's level caps the attack it normally has, and higher levels cost tributes. |
| Pokémon | No published costing formula was found. Values are set together and then playtested. |
| Marvel Snap | Cards are buffed and nerfed from win rate and play rate after release. |
| Chess | The value of each piece has been fitted by regression on computer self-play. |

So the usual recipe is: a price curve for plain stats, subtract it from a card to see what its text is worth, and correct with match results. This game can do the last part itself, because its computer player can play thousands of matches.

## Where the numbers come from

All matches are the computer at its hardest against itself (`src/engine/lab.ts`). Each one comes from a seed, so it can be replayed.

1. **Field matches** price the numbers. Both decks hold made-up units with random life, attack, move, reach, cost and traits. A logistic regression on who won (`src/engine/fit.ts`) finds what each is worth. Cost is drawn without regard to the numbers, so it measures the price alone. No stat may count against a card. Some things count together: attack more than in proportion, life less and less, Rush with attack and Double strike with life (found by testing every pair on the field matches). Move 2, 3 and 4 and reach 2, 3 and 4 are fitted one by one, so nothing assumes each extra tile is worth the same.
2. **The price of a fragment** comes from the same matches. A dearer card comes out later, so only part of what it does reaches the match: `1 / (1 + dear × (cost − 1))`. The one number `dear` is the one that best explains who won. So a price is a 1-fragment card's price plus the same step for each fragment more. It was checked head to head, with one strong card at two costs.

   An earlier version took a fixed amount off for each fragment, whatever the card. It called 4 and 6 fragments nearly the same, while head to head the cheaper card won 9 in 10: what a fragment costs depends on how good the card is.
3. **Mirror matches** price abilities and statuses. Both decks are the same except that one holds the card with its ability and the other without. The same is done with +20 life, which converts a win rate into points.

4. **Head to head** corrects each published card. It meets a plain card of its cost that the formula calls exactly fair, and whatever it wins above or below half is turned into points and added to it (**In play** in the Workshop). Without this the fit alone was badly wrong for some cards.

The score adds them: stats and traits from the fit, abilities from their mirror matches, and what the card showed head to head. Change a card and the last figure stays as an estimate (and is dropped if the ability changes) until it is checked again.

An ability that has not been measured as it is now shows a rough guess and says so. **Test it** plays it on your device and keeps the result. Changing an ability's numbers makes it a new ability, so it asks to be tested again. **Play more matches** (Values tab) adds field matches to what shipped with the game.

## What a score does not know

- It is the card's worth **in the computer's hands**. A trick the computer does not see is worth more to a good player.
- It judges cards one at a time. Two cards that are strong together each look ordinary.
- Every figure has a margin of error that shrinks with more matches. A card at 8.4 and one at 8.6 are close.
- The matches use the default board and rules.

## Redoing the measurements

Run each tool in several processes, each with its own output file. Both pick up where they left off.

```bash
npx esbuild tools/field.ts --bundle --platform=node --format=esm --outfile=out/field.mjs
npx esbuild tools/mirror.ts --bundle --platform=node --format=esm --outfile=out/mirror.mjs
npx esbuild tools/values.ts --bundle --platform=node --format=esm --outfile=out/values.mjs
node out/field.mjs <worker> <workers> <matches> out/field/<worker>.txt
node out/mirror.mjs <worker> <workers> <pairs> out/mirror/<worker>.txt
node out/values.mjs out/field out/mirror
```

`tools/measure.mjs` does all of this on every core, then the head to head:

```bash
node tools/measure.mjs field 16000
node tools/measure.mjs mirror 200
node tools/measure.mjs values
node tools/measure.mjs check 60     # then: apply. Empty .lab/check after changing a card
node tools/measure.mjs apply
```

The last one writes `src/data/worth.json` and prints the scores. Do this after changing the rules or the computer player.
