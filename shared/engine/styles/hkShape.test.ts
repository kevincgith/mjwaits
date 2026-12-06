import { describe, expect, it } from "vitest";
import { formatHand, getWaits, isCompleteHand, parseHand, shanten, type Tile } from "../mahjong";
import { HK_COMPLETE_SIZE, HK_HAND_SIZE, HK_MELDS, hkShanten, hkSpecialHand, hkWaits, isHkComplete, isHkSevenPairs, isHkThirteenOrphans } from "./hkShape";
import { STYLE_SHAPE, styleOf } from "./style";

const h = parseHand;
const waits = (tiles: Tile[], melds = HK_MELDS, sevenPairs = false) => formatHand(hkWaits(tiles, melds, { sevenPairs }));

describe("styles", () => {
  it("sizes each style's hand", () => {
    expect(STYLE_SHAPE.hktw).toEqual({ melds: 5, handSize: 16, completeSize: 17 });
    expect(STYLE_SHAPE.hk).toEqual({ melds: 4, handSize: 13, completeSize: 14 });
    expect([HK_MELDS, HK_HAND_SIZE, HK_COMPLETE_SIZE]).toEqual([4, 13, 14]);
  });

  it("reads a game saved before styles as HKTW", () => {
    expect(styleOf(undefined)).toBe("hktw");
    expect(styleOf("nonsense")).toBe("hktw");
    expect(styleOf("hk")).toBe("hk");
  });
});

describe("HK plain hands (4 melds + a pair)", () => {
  it("wins on 14 tiles", () => {
    expect(isHkComplete(h("123m456m789t111z55b"))).toBe(true);
    expect(isHkComplete(h("123m456m789t111z56b"))).toBe(false);
  });

  it("isn't fooled by a 17-tile HKTW hand", () => {
    expect(isHkComplete(h("123m456m789t111z222z55b"))).toBe(false);
  });

  it("counts called melds out", () => {
    // Two melds called: 8 tiles left, 2 melds + pair.
    expect(isHkComplete(h("123m456t77z"), 2)).toBe(true);
    expect(hkWaits(h("123m456t7z"), 2).map((t) => `${t.rank}${t.suit}`)).toEqual(["7z"]);
  });

  it("finds a 13-tile hand's waits", () => {
    expect(waits(h("123m456m789t111z5b"))).toBe("5b");
    expect(waits(h("123m456m789t11z55b"))).toBe("5b1z");
    // 九子連環's shape waits on every tile of its suit.
    expect(waits(h("1112345678999m"))).toBe("123456789m");
    // 14 tiles isn't a waiting size.
    expect(waits(h("1112345678999m5m"))).toBe("");
  });

  it("refuses meld counts an HK hand can't have", () => {
    expect(() => isHkComplete(h("123m456m789t111z222z55b"), 5)).toThrow(RangeError);
  });
});

describe("十三么 (13 orphans + one doubled)", () => {
  const thirteen = h("19m19t19b1234567z");

  it("wins with any orphan doubled", () => {
    expect(isHkThirteenOrphans(h("19m19t19b1234567z1m"))).toBe(true);
    expect(isHkThirteenOrphans(h("19m19t19b1234567z7z"))).toBe(true);
    expect(isHkComplete(h("19m19t19b1234567z9b"))).toBe(true);
    expect(hkSpecialHand(h("19m19t19b1234567z9b"))).toBe("thirteen-orphans");
  });

  it("needs every orphan, and nothing else", () => {
    // No 白 (7z), 1z and 9m doubled instead: 12 kinds.
    expect(isHkThirteenOrphans(h("19m19t19b123456z1z9m"))).toBe(false);
    // A middle tile in place of the doubled orphan.
    expect(isHkThirteenOrphans(h("19m19t19b1234567z5m"))).toBe(false);
  });

  it("is HK's 14-tile version, not HKTW's 17", () => {
    // HKTW's 十三么 carries an extra meld; HK's doesn't.
    expect(isCompleteHand(h("19m19t19b1234567z1m"), 4)).toBe(false);
    expect(isHkComplete(h("19m19t19b1234567z111m"))).toBe(false);
  });

  it("waits on all 13 when every orphan is single", () => {
    expect(waits(thirteen)).toBe("19m19t19b1234567z");
  });

  it("waits on the missing one when one is doubled", () => {
    expect(waits(h("19m19t19b123456z1z"))).toBe("7z");
  });

  it("only counts fully concealed", () => {
    expect(hkSpecialHand(h("19m19t19b1234567z1m"), 3)).toBe(null);
  });

  it("counts toward shanten", () => {
    expect(hkShanten(thirteen)).toBe(0);
    expect(hkShanten(h("19m19t19b1234567z1m"))).toBe(-1);
    expect(hkShanten(h("19m19t19b123456z5m"))).toBe(1);
  });
});

describe("七對子 (seven pairs), when the table plays it", () => {
  const pairs = h("1133m5577t99b1122z");

  it("is off by default", () => {
    expect(isHkSevenPairs(pairs)).toBe(true);
    expect(isHkComplete(pairs)).toBe(false);
    expect(isHkComplete(pairs, HK_MELDS, { sevenPairs: true })).toBe(true);
  });

  it("doesn't take four of a kind as two pairs", () => {
    expect(isHkSevenPairs(h("1111m5577t99b1122z"))).toBe(false);
  });

  it("waits on the single", () => {
    const ready = h("1133m5577t99b112z");
    expect(waits(ready)).toBe("");
    expect(waits(ready, HK_MELDS, true)).toBe("2z");
    expect(hkShanten(ready, HK_MELDS, { sevenPairs: true })).toBe(0);
    expect(hkShanten(ready)).toBeGreaterThan(0);
  });
});

describe("HKTW is untouched", () => {
  it("still plays its 16-tile shapes with the old defaults", () => {
    const sixteen = h("123m456m789t111z222z5b");
    expect(formatHand(getWaits(sixteen))).toBe("5b");
    expect(shanten(sixteen)).toBe(0);
  });
});
