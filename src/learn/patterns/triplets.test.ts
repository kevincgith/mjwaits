import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { tripletsLesson } from "./triplets";

describe("入門 triplets", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(tripletsLesson, bg));
  it("wins 對對和 and 三暗刻 by 自摸: 4 飜 40 符, a dealer's 滿貫 - 4000 from each", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(tripletsLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      // (Open, so no 門前清自摸; no dora, no red five.)
      expect(lines(g)).toEqual({ toitoi: 2, sanankou: 2 });
      if (g.phase.kind === "over") {
        expect(g.phase.result.styleScore?.fu).toBe(40);
        expect(g.phase.result.deltas).toEqual([12000, -4000, -4000, -4000]);
      }
    }
  });
  it("calls the 7筒 off 西 and keeps 999萬, 222索 and the 8索 triplet closed", () => {
    const { g } = playThrough(tripletsLesson, "hk");
    const me = g.players[HUMAN];
    expect(me.melds.filter((m) => !m.concealed)).toHaveLength(1);
    expect(me.riichi).toBeFalsy();
  });
});
