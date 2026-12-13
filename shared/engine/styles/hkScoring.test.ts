import { describe, expect, it } from "vitest";
import { parseHand, type Tile } from "../mahjong";
import { parseScoringHand, type BonusTile } from "../scoring";
import { DEFAULT_HK_CONTEXT, DEFAULT_HK_RULES, hkRulesOf, scoreHkHand, type HkContext, type HkRules } from "./hkScoring";
import { hkBao, hkFalseWin, hkPayments, hkPoints } from "./hkMoney";
import type { BaoMeld } from "./types";
import { HK_ENGINE } from "./hk";

const tile = (s: string): Tile => parseHand(s)[0];

function score(hand: string, ctx: Partial<HkContext> = {}, rules: Partial<HkRules> = {}, bonus: BonusTile[] = []) {
  const parsed = { ...parseScoringHand(hand), bonusTiles: bonus };
  return scoreHkHand(parsed, { ...DEFAULT_HK_CONTEXT, ...ctx }, { ...DEFAULT_HK_RULES, ...rules });
}

// A breakdown as "id:fan" strings, in display order.
const parts = (r: ReturnType<typeof score>) => r?.matched.map((m) => `${m.id}:${m.fan}`);

const flower = (rank: 1 | 2 | 3 | 4): BonusTile => ({ kind: "flower", rank });

describe("HK scoring - everyday hands", () => {
  it("scores a plain concealed hand and flags it under 起糊", () => {
    const r = score("123m456m789t234b55z", { winningTile: tile("4b") }, {}, [flower(2)]);
    // All runs - 1番 - and a wrong flower adds nothing (門前清 isn't 番 with flowers in play).
    expect(parts(r)).toEqual(["all-runs:1"]);
    expect(r?.fan).toBe(1);
    expect(r?.belowMinimum).toBe(true);
  });

  it("counts 門前清 only without flowers - or where the table counts it with them", () => {
    const hand = "123m456m789t234b55z";
    expect(parts(score(hand, { winningTile: tile("4b") }))).toEqual(["all-runs:1", "no-flowers:1"]);
    expect(parts(score(hand, { winningTile: tile("4b") }, { concealedWithFlowers: true }))).toEqual(["all-runs:1", "concealed:1", "no-flowers:1"]);
    // Played without flowers: no 花 番, and 門前清 counts.
    expect(parts(score(hand, { winningTile: tile("4b") }, { flowers: false }, [flower(2)]))).toEqual(["all-runs:1", "concealed:1"]);
  });

  it("adds 自摸, 無花 and a seat flower", () => {
    const r = score("123m456m789t234b55z", { selfDraw: true, seatWind: 2 }, {}, [flower(2)]);
    expect(parts(r)).toEqual(["all-runs:1", "self-draw:1", "seat-flower:1"]);
    expect(r?.belowMinimum).toBe(false);
    expect(score("123m456m789t234b55z")?.matched.some((m) => m.id === "no-flowers")).toBe(true);
  });

  it("counts dragon and wind triplets", () => {
    // East round, South seat: 南 triplet is 門風 only; 中 is a 三元牌.
    const r = score("(222z)(555z)123m456m99t", { seatWind: 2, roundWind: 1 }, {}, [flower(1)]);
    expect(parts(r)).toEqual(["dragon:1", "seat-wind:1"]);
    // East seat in the East round: one 東 triplet is both.
    const east = score("(111z)123m456m789m99t", { seatWind: 1, roundWind: 1 }, {}, [flower(3)]);
    expect(parts(east)).toEqual(["seat-wind:1", "round-wind:1"]);
  });

  it("scores the flush family, the bigger replacing the smaller", () => {
    // 北 triplet, South seat in the East round: no wind 番.
    expect(parts(score("(123m)(456m)(789m)444z99m", { seatWind: 2 }, {}, [flower(3)]))).toEqual(["half-flush:3"]);
    expect(parts(score("(123m)(456m)(789m)(111m)99m", {}, {}, [flower(3)]))).toEqual(["full-flush:7"]);
  });

  it("scores 對對糊 and 混么九 together", () => {
    const r = score("(111m)(999t)(111b)(222z)55z", { seatWind: 1, roundWind: 1 }, {}, [flower(3)]);
    // 南 isn't the seat or round wind; a dragon pair scores nothing.
    expect(parts(r)).toEqual(["all-triplets:3", "mixed-terminals:1"]);
  });
});

describe("HK scoring - big hands", () => {
  it("小三元 and 大三元 replace their 三元牌", () => {
    // (Man + honors only: 混一色 too.)
    expect(parts(score("(555z)(666z)123m456t77z", {}, {}, [flower(3)]))).toEqual(["small-dragons:5"]);
    expect(parts(score("(555z)(666z)(777z)123m99m", {}, {}, [flower(3)]))).toEqual(["big-dragons:8", "half-flush:3"]);
  });

  it("小四喜 and 大四喜", () => {
    const small = score("(111z)(222z)(333z)123m44z", { seatWind: 1, roundWind: 1 }, {}, [flower(3)]);
    expect(small?.limit).toBe(true);
    expect(small?.fan).toBe(10);
    const big = score("(111z)(222z)(333z)(444z)99m");
    expect(big?.limit).toBe(true);
    expect(big?.fan).toBe(10);
  });

  it("槓上槓自摸: two kongs in a row, then the win - a limit hand in place of 槓上開花", () => {
    const one = score("[1111m]123t456b789b55z", { selfDraw: true, kongDraw: true });
    expect(parts(one)).toContain("kong-draw:1");
    const two = score("[1111m][2222t]456b789b55z", { selfDraw: true, kongDraw: true, kongOnKong: true });
    expect(two?.limit).toBe(true);
    expect(two?.matched.map((m) => m.id)).toContain("kong-on-kong");
    expect(two?.matched.map((m) => m.id)).not.toContain("kong-draw");
  });

  it("花糊: on the flowers alone, whatever the hand - 海底 / 槓上 may add, 自摸 doesn't", () => {
    const season = (rank: 1 | 2 | 3 | 4): BonusTile => ({ kind: "season", rank });
    const seven = [flower(1), flower(2), flower(3), flower(4), season(1), season(2), season(3)];
    // Not a complete hand at all.
    const small = score("1359m2468t1357b", { flowerWin: true, selfDraw: true, kongDraw: true }, {}, seven);
    expect(parts(small)).toEqual(["kong-draw:1", "small-flower-win:3"]);
    expect(small?.fan).toBe(4);
    expect(score("1359m2468t1357b", { flowerWin: true, selfDraw: true }, {}, [...seven, season(4)])?.limit).toBe(true);
    // Six, or a table without flowers: no 花糊.
    expect(score("1359m2468t1357b", { flowerWin: true, selfDraw: true }, {}, seven.slice(1))).toBeNull();
    expect(score("1359m2468t1357b", { flowerWin: true, selfDraw: true }, { flowers: false }, seven)).toBeNull();
  });

  it("a flower pattern set to 0番 gives way to the smaller one, as the others do", () => {
    const season = (rank: 1 | 2 | 3 | 4): BonusTile => ({ kind: "season", rank });
    const fullSet = [flower(1), flower(2), flower(3), flower(4)];
    const hand = "123m456m789t234b55z";
    // 一台花 off: the set's seat flower is still 正花.
    expect(parts(score(hand, { selfDraw: true, seatWind: 2 }, {}, fullSet))).toEqual(["all-runs:1", "self-draw:1", "flower-set:2"]);
    expect(parts(score(hand, { selfDraw: true, seatWind: 2 }, { fan: { ...DEFAULT_HK_RULES.fan, "flower-set": 0 } }, fullSet))).toEqual(["all-runs:1", "self-draw:1", "seat-flower:1"]);
    // 大花糊 off: all eight still make 小花糊.
    const eight = [...fullSet, season(1), season(2), season(3), season(4)];
    expect(parts(score("1359m2468t1357b", { flowerWin: true, selfDraw: true }, { fan: { ...DEFAULT_HK_RULES.fan, "big-flower-win": 0 } }, eight))).toEqual(["small-flower-win:3"]);
    expect(score("1359m2468t1357b", { flowerWin: true, selfDraw: true }, {}, eight)?.matched.map((m) => m.id)).toEqual(["big-flower-win"]);
  });

  it("stops at 爆棚", () => {
    // 清一色 7 + 對對糊 3 + 門前清 + 自摸 = 12 → 10.
    const r = score("111m333m555m777m99m", { selfDraw: true }, {}, [flower(3)]);
    expect(r?.fan).toBe(10);
    expect(r?.limit).toBe(true);
  });

  it("坎坎糊 needs the triplets concealed - a discard finishing one opens it", () => {
    expect(score("111m333t555b777z99m", { selfDraw: true })?.matched.some((m) => m.id === "four-concealed-triplets")).toBe(true);
    // Off a discard on 9m: the pair, so the triplets stay concealed.
    expect(score("111m333t555b777z99m", { winningTile: tile("9m") })?.limit).toBe(true);
    // Off a discard on 3t: that triplet was claimed.
    const claimed = score("111m333t555b777z99m", { winningTile: tile("3t") });
    expect(claimed?.limit).toBe(false);
    expect(claimed?.matched.some((m) => m.id === "all-triplets")).toBe(true);
    // HKMA: 不可有槓 - a concealed kong among them is no 坎坎糊.
    const kong = score("[1111m]333t555b777z99m", { selfDraw: true });
    expect(kong?.matched.some((m) => m.id === "four-concealed-triplets")).toBe(false);
    expect(kong?.matched.some((m) => m.id === "all-triplets")).toBe(true);
  });

  it("十三么 and 九子連環 are limit hands", () => {
    expect(score("19m19t19b1234567z1m")?.matched.map((m) => m.id)).toContain("thirteen-orphans");
    expect(score("19m19t19b1234567z1m")?.fan).toBe(10);
    expect(score("11123455678999m")?.matched.map((m) => m.id)).toContain("nine-gates");
  });

  it("九子連環 off a discard needs the nine-sided wait (HKMA); 自摸 just the shape", () => {
    const ids = (ctx: Partial<HkContext>) => score("11123455678999m", ctx)?.matched.map((m) => m.id);
    expect(ids({ winningTile: tile("5m") })).toContain("nine-gates");
    expect(ids({ winningTile: tile("1m") })).not.toContain("nine-gates");
    expect(ids({ winningTile: tile("1m") })).toContain("full-flush");
    expect(ids({ winningTile: tile("1m"), selfDraw: true })).toContain("nine-gates");
  });

  it("a called hand can't be 九子連環", () => {
    expect(score("(111m)2345678999m5m")?.matched.map((m) => m.id)).not.toContain("nine-gates");
  });
});

describe("HK rules are options", () => {
  const pairs = "1133m5577t99b1122z";

  it("七對子 is off by default, on as an option", () => {
    expect(score(pairs)).toBeNull();
    const r = score(pairs, {}, { sevenPairs: true }, [flower(3)]);
    expect(parts(r)).toEqual(["seven-pairs:4"]);
  });

  it("起糊 and 爆棚 come from the table", () => {
    expect(score("123m456m789t234b55z", {}, { minFan: 1 })?.belowMinimum).toBe(false);
    expect(score("19m19t19b1234567z1m", {}, { limitFan: 13 })?.fan).toBe(13);
  });

  it("a pattern's 番 can change, or be turned off", () => {
    const r = score("(555z)(666z)(777z)123m99m", {}, { fan: { "big-dragons": "limit" } });
    expect(r?.limit).toBe(true);
    const off = score("123m456m789t234b55z", {}, { fan: { "all-runs": 0 } });
    expect(off?.matched.map((m) => m.id)).not.toContain("all-runs");
  });

  it("reads saved rules safely over the defaults", () => {
    expect(hkRulesOf(undefined)).toEqual(DEFAULT_HK_RULES);
    const r = hkRulesOf({ minFan: 1, limitFan: 13, payScale: "full", discardPays: "full", sevenPairs: true, multiWin: "all", fan: { "big-dragons": "limit", bogus: 3, "all-runs": -1 } });
    expect(r).toEqual({ minFan: 1, limitFan: 13, payScale: "full", discardPays: "full", sevenPairs: true, flowers: true, concealedWithFlowers: false, multiWin: "all", dealerStays: true, fan: { "big-dragons": "limit" } });
    expect(hkRulesOf({ minFan: 20, limitFan: 10 }).minFan).toBe(10);
  });
});

describe("HK money", () => {
  it("半辣 and 全辣 scales", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => hkPoints(f, "half"))).toEqual([1, 2, 4, 8, 12, 16, 24, 32, 48, 64]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => hkPoints(f, "full"))).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256, 512]);
  });

  it("半銃: the discarder pays double, the others their share", () => {
    expect(hkPayments({ winner: 0, fan: 3, discarder: 2 }, { payScale: "half", discardPays: "half" })).toEqual([16, -4, -8, -4]);
  });

  it("全銃: the discarder pays it all", () => {
    expect(hkPayments({ winner: 0, fan: 3, discarder: 2 }, { payScale: "half", discardPays: "full" })).toEqual([16, 0, -16, 0]);
  });

  it("自摸: everyone pays double", () => {
    expect(hkPayments({ winner: 1, fan: 5, discarder: null }, { payScale: "half", discardPays: "half" })).toEqual([-24, 72, -24, -24]);
  });
});

describe("HK 包 (HKMA rules)", () => {
  const set = (tiles: string, from: number | null, kind: BaoMeld["kind"] = "triplet"): BaoMeld => ({ kind, tiles: parseHand(tiles), concealed: from === null, from });

  it("十二章包: whoever gave the fourth shown set", () => {
    expect(hkBao([set("222m", 2), set("123t", 0, "run"), set("999b", 3)])).toBeNull();
    expect(hkBao([set("222m", 2), set("123t", 0, "run"), set("999b", 3), set("5555m", 2, "kong")])).toEqual({ seat: 2, rule: "十二章包" });
  });

  it("no one when the fourth set is a concealed kong", () => {
    expect(hkBao([set("222m", 2), set("123t", 0, "run"), set("999b", 3), set("5555m", null, "kong")])).toBeNull();
  });

  it("大三元包: whoever gave the third dragon set", () => {
    // 中 發 白 are honours 5-7.
    expect(hkBao([set("555z", 1), set("666z", 2)])).toBeNull();
    expect(hkBao([set("555z", 1), set("666z", 2), set("777z", 3)])).toEqual({ seat: 3, rule: "大三元包" });
    expect(hkBao([set("555z", 1), set("666z", 2), set("7777z", null, "kong")])).toBeNull();
  });

  it("包後不包先: with both, the one made later", () => {
    // The third dragon set came after the fourth shown set: 大三元包.
    expect(hkBao([set("555z", 1), set("666z", 2), set("123t", 0, "run"), set("999b", 0), set("777z", 3)])).toEqual({ seat: 3, rule: "大三元包" });
    // The fourth shown set came after the dragons: 十二章包.
    expect(hkBao([set("555z", 1), set("666z", 2), set("777z", 3), set("999b", 0)])).toEqual({ seat: 0, rule: "十二章包" });
    // The later one a concealed kong: the earlier 包 stands.
    expect(hkBao([set("555z", 1), set("666z", 2), set("777z", 3), set("9999b", null, "kong")])).toEqual({ seat: 3, rule: "大三元包" });
  });
});

describe("HK 詐糊", () => {
  it("pays each of the other three a limit 自摸's share", () => {
    // 10番 at 半辣 = 64 points; a 自摸 share is 2×: 128 to each.
    expect(hkFalseWin(2, DEFAULT_HK_RULES)).toEqual([128, 128, -384, 128]);
    // 半銃 / 全銃 don't change it; the points scale and the limit do.
    const halfShot = { ...DEFAULT_HK_RULES, discardPays: "half" as const };
    expect(hkFalseWin(0, halfShot)).toEqual([-384, 128, 128, 128]);
    expect(hkFalseWin(0, { ...DEFAULT_HK_RULES, payScale: "full" })[1]).toBe(2 * 2 ** 9);
    expect(hkFalseWin(0, { ...DEFAULT_HK_RULES, limitFan: 8 })[1]).toBe(2 * hkPoints(8, "half"));
  });
});

describe("HK fixes from the third review", () => {
  it("海底撈月 scores only with 自摸: ticked on a discard win it adds nothing", () => {
    const hand = "123m456m789t234b55z";
    expect(parts(score(hand, { winningTile: tile("4b"), lastTile: true }))).not.toContain("last-tile:1");
    expect(parts(score(hand, { selfDraw: true, lastTile: true }))).toContain("last-tile:1");
  });

  it("a hand-entered total over 爆棚 pays the limit (the engine clamps)", () => {
    if (HK_ENGINE.builtIn) throw new Error("HK is not built in");
    const win = { winner: 0, value: 13, discarder: 1, bao: null };
    const rules = { ...DEFAULT_HK_RULES, discardPays: "full" as const };
    expect(HK_ENGINE.payments(win, rules, 4)).toEqual(HK_ENGINE.payments({ ...win, value: 10 }, rules, 4));
    expect(HK_ENGINE.payments(win, rules, 4)[1]).toBe(-256);
    expect(HK_ENGINE.maxWin(rules)).toBe(10);
  });
});

describe("HK against the HKMA rulebook (香港麻雀總例, 2025)", () => {
  it("分數換算表: 100/底半辣, 3番 to 10番 - off a discard and each player's 自摸 share, at half the app's unit", () => {
    // 番: [出銃, 自摸 each], as the rulebook's table has them.
    const table: Record<number, [number, number]> = { 3: [32, 16], 4: [64, 32], 5: [96, 48], 6: [128, 64], 7: [192, 96], 8: [256, 128], 9: [384, 192], 10: [512, 256] };
    const rules = { payScale: "half" as const, discardPays: "full" as const };
    for (const [fan, [discard, each]] of Object.entries(table)) {
      const off = hkPayments({ winner: 0, fan: Number(fan), discarder: 2 }, rules);
      const self = hkPayments({ winner: 0, fan: Number(fan), discarder: null }, rules);
      expect(-off[2] * 2, `${fan}番 出銃`).toBe(discard);
      expect(-self[1] * 2, `${fan}番 自摸`).toBe(each);
      expect(off[1] + off[3]).toBe(0); // 全銃: only the discarder pays
    }
  });

  it("平糊: four runs, no triplet - an honour pair or a single wait is still 平糊", () => {
    // Waiting on the 中 alone (單吊), with 中 the pair.
    expect(parts(score("123m456m789t234b55z", { winningTile: tile("5z") }, { flowers: false }))).toEqual(["all-runs:1", "concealed:1"]);
    // A triplet anywhere: no 平糊.
    expect(parts(score("123m456m789t222b55z", { winningTile: tile("5z") }, { flowers: false }))).toEqual(["concealed:1"]);
  });

  it("三番起糊, 10番 a limit hand (例牌)", () => {
    expect(DEFAULT_HK_RULES.minFan).toBe(3);
    expect(DEFAULT_HK_RULES.limitFan).toBe(10);
    expect(score("19m19t19b1234567z1m")?.fan).toBe(10);
  });

  it("大三元 is 5番 plus its 三元牌 (8), 小三元 3番 plus two (5): the app scores the same totals", () => {
    expect(score("(555z)(666z)(777z)123m99t", {}, { flowers: false })?.fan).toBe(8);
    expect(score("(555z)(666z)77z123m456t", {}, { flowers: false })?.fan).toBe(5);
  });
});
