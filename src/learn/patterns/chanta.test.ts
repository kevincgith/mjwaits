import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { chantaLesson } from "./chanta";

describe("入門 chanta", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(chantaLesson, bg));
  it("wins 立直 門前清自摸 純全帶么九 - a dealer 滿貫, 4000 from each", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(chantaLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ riichi: 1, "menzen-tsumo": 1, junchan: 3 });
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([13000, -4000, -4000, -4000]);
    }
  });
});
