import { describe, expect, it } from "vitest";
import { HUMAN } from "@mjwaits/shared/engine/game";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "../walk.testkit";
import { dealLesson } from "../rig";
import { runsLesson } from "./runs";

describe("入門 runs", () => {
  for (const bg of BACKGROUNDS) it(`plays through for ${bg}`, () => checkLesson(runsLesson, bg));
  it("deals you the 4索 for step 1's 34索", () => {
    const g = dealLesson(runsLesson.rig, 1);
    const hand = g.players[HUMAN].hand.map((t) => `${t.rank}${t.suit}`);
    expect(hand).toHaveLength(14);
    expect(hand.filter((k) => k === "4b")).toHaveLength(1);
  });
  it("wins 立直 門前清自摸 平和 三色同順 - a dealer 滿貫, 4000 from each", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playThrough(runsLesson, "new", seed);
      expect(winner(g)).toBe(HUMAN);
      expect(lines(g)).toEqual({ riichi: 1, "menzen-tsumo": 1, pinfu: 1, sanshoku: 2 });
      if (g.phase.kind === "over") expect(g.phase.result.deltas).toEqual([13000, -4000, -4000, -4000]);
    }
  });
});
