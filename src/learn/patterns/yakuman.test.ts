import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { yakumanLesson } from "./yakuman";

describe("入門 yakuman", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(yakumanLesson, bg));
  it("wins 國士無雙 off 西's 白: a dealer's 役滿, 48000 all from 西", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(yakumanLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ kokushi: "limit" });
      expect(g.phase.kind).toBe("over");
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([48000, 0, -48000, 0]);
    }
  });
});
