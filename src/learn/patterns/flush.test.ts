import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { flushLesson } from "./flush";

describe("入門 flush", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(flushLesson, bg));
  it("an open 混一色 with 中 and double 東: a dealer 滿貫 off 南", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(flushLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ honitsu: 2, chun: 1, "seat-wind": 1, "round-wind": 1 });
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([12000, -12000, 0, 0]);
    }
  });
});
