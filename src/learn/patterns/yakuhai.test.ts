import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { yakuhaiLesson } from "./yakuhai";

describe("入門 yakuhai", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(yakuhaiLesson, bg));

  it("double 東 open and 發 win off 西's 發: 3 飜 30 符, a dealer's 5800 from 西", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(yakuhaiLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ "seat-wind": 1, "round-wind": 1, hatsu: 1 });
      expect(g.players[HUMAN].melds.some((m) => !m.concealed)).toBe(true);
      expect(g.phase.kind).toBe("over");
      if (g.phase.kind !== "over") continue;
      expect(g.phase.result.styleScore?.fu).toBe(30);
      expect(g.phase.result.deltas).toEqual([5800, 0, -5800, 0]);
    }
  });
});
