import { apply } from './engine/game';
import type { Stage } from './scene/stage';
import { useApp } from './store/app';
import * as battle from './store/battle';

/** Console helpers for trying situations out: `cn.scene([...])` then click as usual. */
function scene(units: [cardId: string, owner: 0 | 1, x: number, y: number][]) {
  const stage = (window as unknown as { cnStage: Stage }).cnStage;
  const { state, ctx } = battle.useBattle.getState();
  const next = structuredClone(state!.phase === 'placeKing' ? apply(ctx, state!, { type: 'placeKing', x: 1 }).state : state!);
  next.active = 0;
  next.players[0].coins = 10;
  next.units = units.map(([cardId, owner, x, y], i) => ({
    uid: 100 + i, cardId, owner, x, y, life: ctx.lib[cardId].life, statuses: [], buffs: [], moved: false, acted: false, readyTurn: 0,
  }));
  stage.reset();
  stage.sync(next);
  battle.useBattle.setState({ state: next, shown: next, busy: false, selection: null, pinned: null });
  battle.refresh();
}

Object.assign(window, { cn: { scene, battle, useApp } });
