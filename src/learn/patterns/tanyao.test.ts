import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { tanyaoLesson } from "./tanyao";

describe("入門 tanyao", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(tanyaoLesson, bg));

  it("an open 斷么九 wins off 南's 8萬: 1 飜 30 符, 1500 from 南", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(tanyaoLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ tanyao: 1 });
      expect(g.players[HUMAN].melds.some((m) => !m.concealed)).toBe(true);
      expect(g.phase.kind).toBe("over");
      if (g.phase.kind !== "over") continue;
      expect(g.phase.result.styleScore?.fu).toBe(30);
      expect(g.phase.result.deltas).toEqual([1500, -1500, 0, 0]);
    }
  });
});
