import { describe, expect, it } from "vitest";
import { DEFAULT_JP_RULES } from "@mjwaits/shared/engine/styles/jpRules";
import { JP_UI, wrongHeavenly } from "./jp";
import { thrownAt } from "../PlayReview";
import { parseHand } from "@mjwaits/shared/engine/mahjong";

describe("a JP table's rules line (all a guest sees)", () => {
  it("names each house switch the host changed, and only those", () => {
    const plain = JP_UI.rulesSummary!(DEFAULT_JP_RULES);
    const changed = JP_UI.rulesSummary!({ ...DEFAULT_JP_RULES, kazoe: !DEFAULT_JP_RULES.kazoe, nagashi: !DEFAULT_JP_RULES.nagashi, bust: !DEFAULT_JP_RULES.bust });
    expect(changed.length).toBeGreaterThan(plain.length);
    expect(changed).toMatch(DEFAULT_JP_RULES.kazoe ? /No counted yakuman/ : /Counted yakuman/);
    expect(changed).toMatch(DEFAULT_JP_RULES.nagashi ? /No nagashi mangan/ : /Nagashi mangan/);
    expect(changed).toMatch(DEFAULT_JP_RULES.bust ? /No bust/ : /Bust ends it/);
    expect(plain).not.toMatch(/yakuman|nagashi|bust/i);
    // No kana.
    expect(changed).not.toMatch(/[぀-ヿ]/);
  });
});

describe("the review's thrown tile", () => {
  it("is the same copy - a red five apart from a plain one", () => {
    const hand = parseHand("55m123t");
    const red = { ...hand[1], red: true as const };
    const withRed = [hand[0], red, ...hand.slice(2)];
    expect(thrownAt(withRed, red)).toBe(1);
    expect(thrownAt(withRed, hand[0])).toBe(0);
    expect(thrownAt(hand, red)).toBe(0);
  });
});

describe("eachOrAll", () => {
  it("says each when the amounts match, else the total", async () => {
    const { eachOrAll } = await import("../scores/sheets");
    expect(eachOrAll([2000, 2000, 2000], String)).toBe("2000 each");
    expect(eachOrAll([4000, 2000, 2000], String)).toBe("8000 in all");
  });
});

describe("JP Scoring chips: 天和 / 地和 by seat", () => {
  it("天和 is only the dealer's (東) and 地和 only another seat's; an unknown seat leaves both", () => {
    expect(wrongHeavenly("heaven", 1)).toBe(false);
    expect(wrongHeavenly("heaven", 2)).toBe(true);
    expect(wrongHeavenly("earth", 1)).toBe(true);
    expect(wrongHeavenly("earth", 4)).toBe(false);
    expect(wrongHeavenly("none", 1)).toBe(false);
    expect(wrongHeavenly("heaven", undefined)).toBe(false);
    expect(wrongHeavenly("earth", undefined)).toBe(false);
  });
});
