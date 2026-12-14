import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { luckLesson } from "./luck";

describe("入門 luck", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(luckLesson, bg));
  it("wins on the kong's replacement: 嶺上開花 + 門前清自摸, 2飜 40符, 1300 all", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(luckLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(g.phase.kind).toBe("over");
      expect(lines(g)).toEqual({ "menzen-tsumo": 1, rinshan: 1 });
      // (The kong turned a second indicator, 2萬: still no dora.)
      expect(g.dora?.shown).toBe(2);
      if (g.phase.kind === "over") expect(g.phase.result.styleScore?.fu).toBe(40);
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([3900, -1300, -1300, -1300]);
    }
  });
});
