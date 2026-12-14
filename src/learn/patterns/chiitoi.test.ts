import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { chiitoiLesson } from "./chiitoi";

describe("入門 chiitoi", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(chiitoiLesson, bg));
  it("立直 七對子 off 北's 北: 3 飜 25 符, 4800 as dealer", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(chiitoiLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ riichi: 1, chiitoitsu: 2 });
      if (g.phase.kind === "over") {
        expect(g.phase.result.from).toBe(3);
        expect(g.phase.result.styleScore?.fu).toBe(25);
        expect(g.phase.result.deltas).toEqual([5800, 0, 0, -4800]); // (4800 from 北, and your 1000 stick back.)
      }
    }
  });
});
