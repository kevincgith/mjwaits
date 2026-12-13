import { describe, expect, it } from "vitest";
import { jpPointsNote } from "./jp";

// 30符2飜: 基本点 480.
const score = (selfDraw: boolean) => ({ total: 2, limit: false, isWin: true, lines: [], fu: 30, points: 480, selfDraw });

describe("JP points note", () => {
  it("a ron shows what a ron pays at the seat scored - a non-dealer, or the dealer (東)", () => {
    expect(jpPointsNote(score(false))).toBe("30 fu 2 han · 食胡 Ron: 2000");
    expect(jpPointsNote({ ...score(false), dealer: true })).toBe("30 fu 2 han · 莊 dealer 食胡 Ron: 2900");
  });
  it("a tsumo shows what a tsumo pays", () => {
    expect(jpPointsNote(score(true))).toBe("30 fu 2 han · 自摸 Tsumo: 500/1000");
    expect(jpPointsNote({ ...score(true), dealer: true })).toBe("30 fu 2 han · 莊 dealer 自摸 Tsumo: 1000 all");
  });
  it("no win, no note", () => {
    expect(jpPointsNote({ ...score(false), isWin: false })).toBeNull();
  });
});
