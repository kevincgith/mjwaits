import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { ippatsuLesson } from "./ippatsu";

describe("入門 ippatsu", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(ippatsuLesson, bg));
  it("wins 立直 一發 門前清自摸 一盃口 + 裏寶牌 1 - a dealer 滿貫, 4000 from each", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(ippatsuLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ riichi: 1, ippatsu: 1, "menzen-tsumo": 1, iipeikou: 1, ura: 1 });
      // (4000 from each, and your 1000 stick back.)
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([13000, -4000, -4000, -4000]);
    }
  });
});
