import { describe, expect, it } from "vitest";
import { DEFAULT_HK_RULES } from "@mjwaits/shared/engine/styles/hkScoring";
import { HK_UI } from "./hk";

describe("an HK table's rules line (all a guest sees)", () => {
  it("names 七對子, 門前清 with flowers and each 番 the host changed", () => {
    const line = HK_UI.rulesSummary!({ ...DEFAULT_HK_RULES, sevenPairs: true, concealedWithFlowers: true, fan: { "all-triplets": 4 } } as never);
    expect(line).toContain("七對子");
    expect(line).toContain("有花門前清");
    expect(line).toContain("對對糊4番");
    expect(HK_UI.rulesSummary!(DEFAULT_HK_RULES as never)).not.toContain("七對子");
    // Not the 番 of a pattern the table doesn't play.
    const off = HK_UI.rulesSummary!({ ...DEFAULT_HK_RULES, flowers: false, sevenPairs: false, fan: { "no-flowers": 2, "seven-pairs": 6 } } as never);
    expect(off).not.toContain("無花2番");
    expect(off).not.toContain("七對子6番");
  });
});
