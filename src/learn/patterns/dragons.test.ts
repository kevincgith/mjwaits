import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { dragonsLesson } from "./dragons";

describe("入門 dragons", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(dragonsLesson, bg));

  it("小三元 with 中 and 發 open, off 北's 7筒: 4 飜 40 符, a dealer 滿貫", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(dragonsLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ shousangen: 2, chun: 1, hatsu: 1 });
      expect(g.phase.kind).toBe("over");
      if (g.phase.kind !== "over") continue;
      expect(g.phase.result.styleScore?.fu).toBe(40);
      expect(g.phase.result.deltas).toEqual([12000, 0, 0, -12000]);
    }
  });
});
