import { describe, expect, it } from "vitest";
import { DEFAULT_JP_RULES } from "@mjwaits/shared/engine/styles/jpRules";
import { keyedJpFu, keyedJpPoints } from "./sheets";

describe("a JP win keyed by han and fu", () => {
  it("pays under the table's rules", () => {
    // 2 han 40 fu: 640; 4 han 30 fu: 1920, a mangan with 切り上げ on.
    expect(keyedJpPoints(2, 40, DEFAULT_JP_RULES)).toBe(640);
    expect(keyedJpPoints(4, 30, { ...DEFAULT_JP_RULES, kiriage: false })).toBe(1920);
    expect(keyedJpPoints(4, 30, { ...DEFAULT_JP_RULES, kiriage: true })).toBe(2000);
    // 13 a yakuman; 26 a double where the table allows it, else one.
    expect(keyedJpPoints(13, 30, DEFAULT_JP_RULES)).toBe(8000);
    expect(keyedJpPoints(26, 30, { ...DEFAULT_JP_RULES, doubleYakuman: true })).toBe(16000);
    expect(keyedJpPoints(26, 30, { ...DEFAULT_JP_RULES, doubleYakuman: false, multiYakuman: false })).toBe(8000);
  });

  it("gets its fu back when reopened", () => {
    expect(keyedJpFu(2, 640, DEFAULT_JP_RULES)).toBe(40);
    expect(keyedJpFu(3, 960, DEFAULT_JP_RULES)).toBe(30);
    // A mangan fits any fu: 30, the default.
    expect(keyedJpFu(5, 2000, DEFAULT_JP_RULES)).toBe(30);
    expect(keyedJpFu(2, undefined, DEFAULT_JP_RULES)).toBe(30);
  });
});
