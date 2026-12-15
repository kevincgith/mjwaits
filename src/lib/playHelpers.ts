// Small pure helpers for PlayPanel, kept out of the component's module so
// Vite's Fast Refresh can still hot-swap it.
import type { GameState, TableBonus } from "@mjwaits/shared/engine/game";
import { sameTile } from "@mjwaits/shared/engine/game";
import type { Tile } from "@mjwaits/shared/engine/mahjong";

// The hand a seat's waits (and 振聽) are read on: as held between turns
// (3n+1), or on its turn without the tile it drew - by game.phase.drawn,
// since the hand's last tile needn't be the one drawn. Straight after a
// 碰 / 上 nothing was drawn and which tile goes isn't known till the discard:
// null, no waits to read yet.
export function waitingHand(hand: Tile[], phase: GameState["phase"], seat: number): Tile[] | null {
  if (hand.length % 3 === 1) return hand;
  if (phase.kind !== "turn" || phase.seat !== seat || !phase.drawn) return null;
  const drawn = phase.drawn;
  // (The very tile if it's there - a red five kept apart from a plain one.)
  let i = hand.findIndex((t) => sameTile(t, drawn) && !t.red === !drawn.red);
  if (i < 0) i = hand.findIndex((t) => sameTile(t, drawn));
  return i < 0 ? null : [...hand.slice(0, i), ...hand.slice(i + 1)];
}

// The table bonuses paid for flowers (花 and the like) - the rest (追, 嗌錯,
// 暗槓, 立直) aren't flowers and have lines of their own or none.
export const FLOWER_BONUSES: ReadonlySet<string> = new Set<TableBonus["name"]>(["花", "草", "花草", "八仙過海", "7搶1", "1搶7"]);
