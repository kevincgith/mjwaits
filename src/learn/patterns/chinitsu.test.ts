import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { getWaits, tileKey } from "@mjwaits/shared/engine/mahjong";
import { tiles } from "../rig";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { chinitsuLesson } from "./chinitsu";

describe("入門 chinitsu", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(chinitsuLesson, bg));
  it("1 to 9 萬 plus 2223萬 waits on the quiz's six", () => {
    expect(getWaits(tiles("1234567892223m"), 4).map(tileKey)).toEqual(["m1", "m3", "m4", "m6", "m7", "m9"]);
  });
  it("清一色 一氣通貫 立直 自摸 平和: a dealer 三倍滿, 12000 from each", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(chinitsuLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ riichi: 1, "menzen-tsumo": 1, pinfu: 1, chinitsu: 6, ittsu: 2 });
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([37000, -12000, -12000, -12000]);
    }
  });
});
