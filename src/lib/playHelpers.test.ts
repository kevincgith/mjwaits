import { describe, expect, it } from "vitest";
import type { GameState } from "@mjwaits/shared/engine/game";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { FLOWER_BONUSES, waitingHand } from "./playHelpers";

const t = (suit: Tile["suit"], rank: number, red?: boolean): Tile => ({ suit, rank, ...(red ? { red: true } : {}) }) as Tile;
const turn = (seat: number, drawn: Tile | null): GameState["phase"] => ({ kind: "turn", seat, drawn, replacement: null });

describe("waitingHand", () => {
  // 13-tile hand + a draw that isn't the last tile in the hand (sorted in).
  const held = [t("m", 1), t("m", 2), t("m", 3), t("t", 4), t("t", 5), t("t", 6), t("b", 7), t("b", 8), t("b", 9), t("z", 1), t("z", 1), t("z", 1), t("z", 5)];

  it("keeps a 3n+1 hand as held", () => {
    expect(waitingHand(held, turn(1, null), 0)).toBe(held);
  });

  it("takes out the tile drawn, not the hand's last", () => {
    const hand = [...held.slice(0, 3), t("m", 9), ...held.slice(3)];
    expect(waitingHand(hand, turn(0, t("m", 9)), 0)).toEqual(held);
  });

  it("takes out the red five drawn, not a plain one", () => {
    const hand = [t("m", 5), t("m", 5, true), ...held.slice(1)];
    expect(waitingHand(hand, turn(0, t("m", 5, true)), 0)).toEqual([t("m", 5), ...held.slice(1)]);
  });

  it("has no waiting hand straight after a call (nothing drawn)", () => {
    const hand = [...held, t("z", 7)];
    expect(waitingHand(hand, turn(0, null), 0)).toBeNull();
  });
});

describe("FLOWER_BONUSES", () => {
  it("is the flowers only - not 立直's stick, 追, 嗌錯 or 暗槓", () => {
    for (const n of ["花", "草", "花草", "八仙過海", "7搶1", "1搶7"]) expect(FLOWER_BONUSES.has(n)).toBe(true);
    for (const n of ["立直", "追", "嗌錯", "暗槓"]) expect(FLOWER_BONUSES.has(n)).toBe(false);
  });
});
