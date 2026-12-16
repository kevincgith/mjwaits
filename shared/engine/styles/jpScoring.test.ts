import { describe, expect, it } from "vitest";
import { parseHand, type Tile } from "../mahjong";
import { parseScoringHand } from "../scoring";
import { DEFAULT_JP_CONTEXT, doraOf, jpBasicPoints, scoreJpHand, type JpContext } from "./jpScoring";
import { DEFAULT_JP_RULES, jpRulesOf, type JpRules } from "./jpRules";
import { jpChombo, jpDrawPayments, jpFinalStandings, jpPao, jpWinPayments } from "./jpMoney";
import { isJpComplete, jpShanten, jpWaits } from "./jpShape";
import type { BaoMeld } from "./types";

// Suits as the app writes them: m 萬, t 筒 (pin), b 索 (sou), z honours (1-4 winds, 5 中 6 發 7 白).
const tile = (s: string): Tile => parseHand(s)[0];

function score(hand: string, ctx: Partial<JpContext> = {}, rules: Partial<JpRules> = {}) {
  return scoreJpHand({ ...parseScoringHand(hand), bonusTiles: [] }, { ...DEFAULT_JP_CONTEXT, ...ctx }, { ...DEFAULT_JP_RULES, ...rules });
}

const lines = (r: ReturnType<typeof score>) => r?.lines.map((l) => `${l.id}:${l.han}`);

// What a non-dealer's ロン pays (seat 1 wins off seat 2, seat 0 deals).
const ron = (basic: number, dealer = 0, winner = 1) => jpWinPayments({ winner, discarder: 2, dealer, basic, honba: 0, sticks: 0 })[winner];
const tsumo = (basic: number, dealer = 0, winner = 1) => jpWinPayments({ winner, discarder: null, dealer, basic, honba: 0, sticks: 0 })[winner];

describe("JP scoring - everyday hands", () => {
  it("riichi, pinfu, tanyao off a discard: 3飜30符, 3900", () => {
    const r = score("234567m22345t678b", { winningTile: tile("8b"), riichi: "riichi" });
    expect(lines(r)).toEqual(["riichi:1", "pinfu:1", "tanyao:1"]);
    expect([r?.han, r?.fu]).toEqual([3, 30]);
    expect(ron(r!.basic)).toBe(3900);
  });

  it("the same hand self-drawn: pinfu ツモ is 20符, 4飜 - 1300/2600", () => {
    const r = score("234567m22345t678b", { winningTile: tile("8b"), riichi: "riichi", selfDraw: true });
    expect(lines(r)).toEqual(["riichi:1", "menzen-tsumo:1", "pinfu:1", "tanyao:1"]);
    expect([r?.han, r?.fu]).toEqual([4, 20]);
    const pay = jpWinPayments({ winner: 1, discarder: null, dealer: 0, basic: r!.basic, honba: 0, sticks: 0 });
    expect(pay).toEqual([-2600, 5200, -1300, -1300]);
  });

  it("a closed wait isn't pinfu: kanchan 3m is 40符", () => {
    const r = score("234567m22345t678b", { winningTile: tile("3m"), riichi: "riichi" });
    expect(lines(r)).toEqual(["riichi:1", "tanyao:1"]);
    expect([r?.han, r?.fu]).toEqual([2, 40]);
    expect(ron(r!.basic)).toBe(2600);
  });

  it("picks the reading that pays most: 334455m on a 5m is 一盃口 with a two-sided wait", () => {
    // The 5m finishes 345 (34-5, two-sided) or reads 33 + 44 + 55… every reading is scored.
    const r = score("334455m234t678b99m", { winningTile: tile("5m"), riichi: "riichi" });
    expect(r?.lines.some((l) => l.id === "iipeikou")).toBe(true);
    expect(r?.lines.some((l) => l.id === "pinfu")).toBe(true);
  });

  it("七対子 is 25符: tsumo 3飜 - 800/1600", () => {
    const r = score("1122m3344t5566b77z", { winningTile: tile("7z"), selfDraw: true });
    expect(lines(r)).toEqual(["menzen-tsumo:1", "chiitoitsu:2"]);
    expect([r?.han, r?.fu]).toEqual([3, 25]);
    expect(tsumo(r!.basic)).toBe(3200);
  });

  it("an open hand with no 役 isn't a win; dora don't make one", () => {
    const r = score("(123m)456789t22b345b", { winningTile: tile("5b"), doraIndicators: [tile("1b")] });
    expect(r?.isWin).toBe(false);
    expect(r?.basic).toBe(0);
    // The 1b indicator makes 2b dora: the 22b pair is two.
    expect(lines(r)).toEqual(["dora:2"]);
  });

  it("喰いタン: an open all-simples hand wins, unless the table turns it off", () => {
    const hand = "(234m)456678t22b345b";
    expect(score(hand, { winningTile: tile("5b") })?.isWin).toBe(true);
    expect(score(hand, { winningTile: tile("5b") }, { openTanyao: false })?.isWin).toBe(false);
  });

  it("an open hand of runs comes to 30符, not 20 (喰い平和)", () => {
    const r = score("(234m)456678t22b345b", { winningTile: tile("5b") });
    expect([r?.han, r?.fu]).toEqual([1, 30]);
    expect(ron(r!.basic)).toBe(1000);
  });

  it("役牌, 対々和 and the 符 of sets: a triplet finished off a discard counts as open", () => {
    // 555m called; 888t, 222b concealed; 777b finished off the discard; 99m pair.
    const r = score("(555m)888t222b99m777b", { winningTile: tile("7b") });
    expect(lines(r)).toEqual(["toitoi:2"]);
    // 20 + 2 (555m) + 4 + 4 + 2 (777b, as if called) = 32 → 40.
    expect([r?.han, r?.fu]).toEqual([2, 40]);
    // Self-drawn, all three are concealed: 三暗刻 too, and 4飜40符 is 満貫.
    const t = score("(555m)888t222b99m777b", { winningTile: tile("7b"), selfDraw: true });
    expect(lines(t)).toEqual(["toitoi:2", "sanankou:2"]);
    expect(t?.limit).toBe("mangan");
  });

  it("counts the seat and round wind and a double-wind pair's 符", () => {
    // East seat, East round: a 東 triplet is 自風 and 場風.
    const r = score("(111z)234m567t345b99m", { winningTile: tile("9m"), seatWind: 1, roundWind: 1 });
    expect(lines(r)).toEqual(["seat-wind:1", "round-wind:1"]);
    // 20 + 8 (open 東) + 2 (単騎) = 30.
    expect(r?.fu).toBe(30);
    // A 東東 pair in that seat: +4 for the pair, +2 for the wait.
    const p = score("234567m234t345b11z", { winningTile: tile("1z"), riichi: "riichi" });
    expect(p?.fu).toBe(40);
  });

  it("flushes, 一気通貫, 三色, 混全帯", () => {
    expect(lines(score("123456789m11z555z", { winningTile: tile("9m") }))).toEqual(["chun:1", "ittsu:2", "honitsu:3"]);
    expect(lines(score("(123m)123t123b789m11z", { winningTile: tile("1z"), seatWind: 3 }))).toEqual(["sanshoku:1", "chanta:1"]);
    expect(lines(score("(123m)123t123b789m99t", { winningTile: tile("9t") }))).toEqual(["sanshoku:1", "junchan:2"]);
    expect(lines(score("11123455678999m", { winningTile: tile("5m") }))?.some((l) => l === "chinitsu:6")).toBe(false); // 九蓮宝燈 wins out
  });

  it("dora, 裏ドラ (riichi only) and red fives", () => {
    const hand = "234567m22345t678b";
    const r = score(hand, { winningTile: tile("8b"), riichi: "riichi", doraIndicators: [tile("1t")], uraIndicators: [tile("1m")], red: 1 });
    // dora 2t ×2, ura 2m ×1, one red five.
    expect(lines(r)).toEqual(["riichi:1", "pinfu:1", "tanyao:1", "dora:2", "ura:1", "red:1"]);
    expect(r?.han).toBe(7);
    expect(r?.limit).toBe("haneman");
    expect(score(hand, { winningTile: tile("8b"), uraIndicators: [tile("1m")] })?.lines.some((l) => l.id === "ura")).toBe(false);
  });

  it("dora indicators wrap: 9→1, 北→東, 白→發→中→白", () => {
    expect(doraOf(tile("9m"))).toEqual(tile("1m"));
    expect(doraOf(tile("4z"))).toEqual(tile("1z"));
    expect(doraOf(tile("7z"))).toEqual(tile("6z"));
    expect(doraOf(tile("6z"))).toEqual(tile("5z"));
    expect(doraOf(tile("5z"))).toEqual(tile("7z"));
  });

  it("situational 役: 嶺上, 搶槓, 海底, 河底, 一発, ダブル立直", () => {
    const hand = "234567m22345t678b";
    const has = (ctx: Partial<JpContext>, id: string) => !!score(hand, { winningTile: tile("8b"), ...ctx })?.lines.some((l) => l.id === id);
    // (嶺上 needs a kong: the chip on a hand without one adds nothing.)
    expect(has({ selfDraw: true, kongDraw: true }, "rinshan")).toBe(false);
    expect(!!score("[9999m]567m22345t678b", { winningTile: tile("8b"), selfDraw: true, kongDraw: true })?.lines.some((l) => l.id === "rinshan")).toBe(true);
    expect(!!score("11m33m55m77m99m11t33t", { winningTile: tile("3t"), selfDraw: true, kongDraw: true })?.lines.some((l) => l.id === "rinshan")).toBe(false);
    expect(has({ robKong: true }, "chankan")).toBe(true);
    expect(has({ selfDraw: true, lastTile: true }, "haitei")).toBe(true);
    expect(has({ lastTile: true }, "houtei")).toBe(true);
    expect(has({ riichi: "riichi", ippatsu: true }, "ippatsu")).toBe(true);
    expect(has({ riichi: "double" }, "double-riichi")).toBe(true);
    expect(has({ riichi: "double" }, "riichi")).toBe(false);
  });
});

describe("JP scoring - yakuman", () => {
  it("国士無双 off a discard is 32000; 13-sided doubles only where the table says", () => {
    const r = score("19m19t19b12345677z", { winningTile: tile("7z") });
    expect(lines(r)).toEqual(["kokushi:13"]);
    expect(ron(r!.basic)).toBe(32000);
    expect(score("19m19t19b12345677z", { winningTile: tile("7z") }, { doubleYakuman: true })?.yakuman).toBe(2);
    expect(score("19m19t19b12345677z", { winningTile: tile("1m") }, { doubleYakuman: true })?.yakuman).toBe(1);
  });

  it("四暗刻 self-drawn; off a discard on a triplet it's 三暗刻 + 対々和", () => {
    expect(lines(score("111m333t555b777b99m", { winningTile: tile("7b"), selfDraw: true }))).toEqual(["suuankou:13"]);
    expect(lines(score("111m333t555b777b99m", { winningTile: tile("7b") }))).toEqual(["toitoi:2", "sanankou:2"]);
    expect(lines(score("111m333t555b777b99m", { winningTile: tile("9m") }))).toEqual(["suuankou:13"]);
  });

  it("大三元, 字一色, 緑一色, 九蓮宝燈; two yakuman pay double", () => {
    expect(lines(score("(555z)666z777z123m99t", { winningTile: tile("9t") }))).toEqual(["daisangen:13"]);
    expect(lines(score("22334466888b666z", { winningTile: tile("6z") }))).toEqual(["ryuuiisou:13"]);
    expect(lines(score("11123455678999m", { winningTile: tile("5m") }))).toEqual(["chuuren:13"]);
    const both = score("(555z)666z777z111z22z", { winningTile: tile("2z") });
    expect(lines(both)).toEqual(["daisangen:13", "tsuuiisou:13"]);
    expect(both?.basic).toBe(16000);
    expect(score("(555z)666z777z111z22z", { winningTile: tile("2z") }, { multiYakuman: false })?.basic).toBe(8000);
  });

  it("one yakuman only: on a tie the 包 one (大三元 / 大四喜) is the line kept", () => {
    expect(lines(score("(555z)666z777z111z22z", { winningTile: tile("2z") }, { multiYakuman: false }))).toEqual(["daisangen:13"]);
    expect(lines(score("(111z)222z333z444z55z", { winningTile: tile("5z") }, { multiYakuman: false, doubleYakuman: false }))).toEqual(["daisuushii:13"]);
  });

  it("数え役満 at 13飜, or 三倍満 where the table doesn't count it", () => {
    expect(jpBasicPoints(13, 30, 0).limit).toBe("yakuman");
    expect(jpBasicPoints(13, 30, 0, { ...DEFAULT_JP_RULES, kazoe: false }).limit).toBe("sanbaiman");
  });
});

describe("JP points", () => {
  it("the 基本点 ladder and 切り上げ満貫", () => {
    expect(jpBasicPoints(1, 30, 0).basic).toBe(240);
    expect(jpBasicPoints(4, 30, 0).basic).toBe(1920);
    expect(jpBasicPoints(4, 30, 0, { ...DEFAULT_JP_RULES, kiriage: true }).basic).toBe(2000);
    expect(jpBasicPoints(3, 70, 0).basic).toBe(2000);
    expect(jpBasicPoints(6, 30, 0).basic).toBe(3000);
    expect(jpBasicPoints(8, 30, 0).basic).toBe(4000);
    expect(jpBasicPoints(11, 30, 0).basic).toBe(6000);
  });

  it("pays a known table: 30符 hands from both sides", () => {
    // 1飜30符: 1000 ロン, 300/500 ツモ; dealer 1500, 500 all.
    expect(ron(240)).toBe(1000);
    expect(jpWinPayments({ winner: 1, discarder: null, dealer: 0, basic: 240, honba: 0, sticks: 0 })).toEqual([-500, 1100, -300, -300]);
    expect(ron(240, 1)).toBe(1500);
    expect(jpWinPayments({ winner: 1, discarder: null, dealer: 1, basic: 240, honba: 0, sticks: 0 })).toEqual([-500, 1500, -500, -500]);
    // 満貫: 8000 / 12000.
    expect(ron(2000)).toBe(8000);
    expect(ron(2000, 1)).toBe(12000);
  });

  it("本場 and riichi sticks go to the winner", () => {
    expect(jpWinPayments({ winner: 1, discarder: 2, dealer: 0, basic: 2000, honba: 2, sticks: 3 })).toEqual([0, 8000 + 600 + 3000, -8600, 0]);
    expect(jpWinPayments({ winner: 1, discarder: null, dealer: 0, basic: 2000, honba: 1, sticks: 0 })).toEqual([-4100, 8300, -2100, -2100]);
  });

  it("包: the responsible seat pays a ツモ yakuman, and half of another's ロン", () => {
    expect(jpWinPayments({ winner: 1, discarder: null, dealer: 0, basic: 8000, honba: 1, sticks: 0, pao: { seat: 3, basic: 8000 } })).toEqual([0, 32300, 0, -32300]);
    expect(jpWinPayments({ winner: 1, discarder: 2, dealer: 0, basic: 8000, honba: 0, sticks: 0, pao: { seat: 3, basic: 8000 } })).toEqual([0, 32000, -16000, -16000]);
    const melds: BaoMeld[] = [
      { kind: "triplet", tiles: parseHand("555z"), concealed: false, from: 2 },
      { kind: "triplet", tiles: parseHand("666z"), concealed: false, from: 0 },
      { kind: "triplet", tiles: parseHand("777z"), concealed: false, from: 3 },
    ];
    expect(jpPao(melds)).toEqual({ seat: 3, rule: "大三元包" });
    expect(jpPao(melds.slice(0, 2))).toBeNull();
    // Only for a yakuman the hand was scored with.
    const line = (id: string) => ({ id, zh: "", en: "", count: 1, value: "limit" as const, limitValue: 13 });
    expect(jpPao(melds, { total: 13, limit: true, isWin: true, lines: [line("daisangen")] })).toEqual({ seat: 3, rule: "大三元包" });
    expect(jpPao(melds, { total: 13, limit: true, isWin: true, lines: [line("tsuuiisou")] })).toBeNull();
  });

  it("tenpai payments at a 流局, chombo", () => {
    expect(jpDrawPayments([true, false, false, false])).toEqual([3000, -1000, -1000, -1000]);
    expect(jpDrawPayments([true, true, false, false])).toEqual([1500, 1500, -1500, -1500]);
    expect(jpDrawPayments([true, true, true, false])).toEqual([1000, 1000, 1000, -3000]);
    expect(jpDrawPayments([true, true, true, true])).toEqual([0, 0, 0, 0]);
    expect(jpChombo(1, 0)).toEqual([4000, -8000, 2000, 2000]);
    expect(jpChombo(0, 0)).toEqual([-12000, 4000, 4000, 4000]);
  });

  it("final standings: ウマ, オカ, ties by seat, leftover sticks to the top", () => {
    const st = jpFinalStandings([42000, 25000, 25000, 7000], 0, DEFAULT_JP_RULES, 1);
    expect(st.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
    // Top: 43000 → +13 + 30 + 20 オカ.
    expect(st[0].score).toBe(63);
    expect(st.reduce((n, s) => n + s.score, 0)).toBeCloseTo(0);
    // The tie between 1 and 2 goes to the seat nearer the first dealer (2 here).
    expect(jpFinalStandings([42000, 25000, 25000, 8000], 2).map((s) => s.seat)).toEqual([0, 2, 1, 3]);
  });
});

describe("JP shape and rules", () => {
  it("七対子 and 国士無双 are complete; waits and shanten know them", () => {
    expect(isJpComplete(parseHand("1122m3344t5566b77z"))).toBe(true);
    expect(isJpComplete(parseHand("1122m3344t5566b77z").concat([]), 4)).toBe(true);
    expect(jpWaits(parseHand("1122m3344t5566b7z")).map((t) => `${t.rank}${t.suit}`)).toEqual(["7z"]);
    expect(jpWaits(parseHand("19m19t19b1234567z"))).toHaveLength(13);
    expect(jpShanten(parseHand("19m19t19b1234566z"))).toBe(0);
  });

  it("reads saved rules over the defaults, rejecting nonsense", () => {
    expect(jpRulesOf(undefined)).toEqual(DEFAULT_JP_RULES);
    expect(jpRulesOf({ rounds: "east", redFives: 0, uma: [20, 10, -10, -20], multiWin: "first" })).toMatchObject({ rounds: "east", redFives: 0, uma: [20, 10, -10, -20], multiWin: "first" });
    expect(jpRulesOf({ uma: [30, 10, -10, 0], startPoints: 123, returnPoints: 20000 })).toMatchObject({ uma: DEFAULT_JP_RULES.uma, startPoints: 25000, returnPoints: 25000 });
  });
});

describe("JP money invariants", () => {
  it("every win, draw and chombo sums to 0 (sticks aside)", () => {
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
    for (let i = 0; i < 2000; i++) {
      const winner = rnd(4);
      const discarder = rnd(3) === 0 ? null : (winner + 1 + rnd(3)) % 4;
      const basic = [240, 320, 960, 1280, 2000, 3000, 8000, 16000][rnd(8)];
      const sticks = rnd(3);
      const pao = rnd(5) === 0 ? { seat: rnd(4), basic: Math.min(8000, basic) } : null;
      const pay = jpWinPayments({ winner, discarder, dealer: rnd(4), basic, honba: rnd(4), sticks, pao });
      expect(pay.reduce((a, b) => a + b, 0)).toBe(1000 * sticks);
      expect(pay.every((d) => d % 100 === 0)).toBe(true);
    }
    expect(jpChombo(2, 3).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe("JP scoring - no winning tile given (Scoring, before one's marked)", () => {
  it("reads the hand on its best wait - pinfu here - and says the wait mattered", () => {
    const r = score("234567m234t45688b");
    expect(lines(r)).toEqual(["pinfu:1", "tanyao:1"]);
    expect([r?.han, r?.fu]).toEqual([2, 30]);
    expect(r?.bestWait).toBe(true);
  });

  it("is the same as marking that best tile", () => {
    const marked = score("234567m234t45688b", { winningTile: tile("4b") });
    const unmarked = score("234567m234t45688b");
    expect([unmarked?.han, unmarked?.fu, unmarked?.basic]).toEqual([marked?.han, marked?.fu, marked?.basic]);
    expect(marked?.bestWait).toBeUndefined();
  });

  it("no flag when every tile reads the same (七対子: always 25符, 単騎)", () => {
    const r = score("1199m3355t2288b66z");
    expect(lines(r)?.[0]).toBe("chiitoitsu:2");
    expect(r?.fu).toBe(25);
    expect(r?.bestWait).toBeUndefined();
  });

  it("an incomplete hand is still no hand", () => {
    expect(score("234567m234t45689b")).toBeNull();
  });
});

describe("包 as Tenhou pays it", () => {
  it("answers for the whole hand, any other yakuman with it (複合役満を含む)", async () => {
    const { JP_ENGINE } = await import("./jp");
    const rules = { ...DEFAULT_JP_RULES };
    // 大三元 + 字一色, a non-dealer's ron off seat 2, seat 3 responsible: 64000, half each.
    const win = { winner: 1, value: 26, discarder: 2, dealer: 0, points: 16000, honba: 0, sticks: 0, bao: 3 };
    expect(JP_ENGINE.payments!(win, rules, 4)).toEqual([0, 64000, -32000, -32000]);
    // ツモ: all of it from the responsible seat.
    expect(JP_ENGINE.payments!({ ...win, discarder: null }, rules, 4)).toEqual([0, 64000, 0, -64000]);
  });

  it("the 本場 too, ロン or ツモ (積み棒は包)", () => {
    // 2本場, 大三元 ron off seat 2 with seat 3 responsible.
    expect(jpWinPayments({ winner: 1, discarder: 2, dealer: 0, basic: 8000, honba: 2, sticks: 0, pao: { seat: 3, basic: 8000 } })).toEqual([0, 32600, -16000, -16600]);
  });
});

describe("JP situation combos that can't happen at a table", () => {
  const hand = "234567m22345t678b";
  it("一發 ends with a kong: no 一發 on a 嶺上 win", () => {
    const r = score("[9999m]567m22345t678b", { winningTile: tile("8b"), riichi: "riichi", ippatsu: true, selfDraw: true, kongDraw: true });
    expect(lines(r)).toContain("rinshan:1");
    expect(lines(r)).not.toContain("ippatsu:1");
  });
  it("a win on the deal is 天和 at the dealer's seat, 地和 at any other", () => {
    const yk = (seatWind: 1 | 2, heavenly: "heaven" | "earth") => score(hand, { winningTile: tile("8b"), selfDraw: true, heavenly, seatWind })?.lines.map((l) => l.id);
    expect(yk(1, "earth")).toContain("tenhou");
    expect(yk(2, "heaven")).toContain("chiihou");
    expect(yk(2, "heaven")).not.toContain("tenhou");
    // (A kong first - its draw a 嶺上 tile, not the deal's: no 天和 / 地和.)
    const kong = (seatWind: 1 | 2) => score("[9999m]567m22345t678b", { winningTile: tile("8b"), selfDraw: true, kongDraw: true, heavenly: "heaven", seatWind })?.lines.map((l) => l.id);
    expect(kong(1)).not.toContain("tenhou");
    expect(kong(2)).not.toContain("chiihou");
  });
  it("赤ドラ count up to the table's red fives - none with them off", () => {
    expect(lines(score(hand, { winningTile: tile("8b"), riichi: "riichi", red: 4 }))).toContain("red:3");
    expect(lines(score(hand, { winningTile: tile("8b"), riichi: "riichi", red: 2 }, { redFives: 0 }))?.some((l) => l.startsWith("red"))).toBe(false);
  });
});

describe("JP double yakuman, as the screens show it", () => {
  it("each yakuman line keeps its own 13, and the hand is named by how many", async () => {
    const { JP_ENGINE } = await import("./jp");
    const { styleScoreView } = await import("../view");
    const hand = parseScoringHand("555z666z777z111z22z");
    const r = JP_ENGINE.score({ ...hand, bonusTiles: [] }, { ...JP_ENGINE.defaultSituation, seatWind: 2, roundWind: 1, selfDraw: true, winningTile: tile("2z") } as never, DEFAULT_JP_RULES)!;
    // (大三元, 字一色 and - all concealed, self-drawn - 四暗刻.)
    expect(r.total).toBe(39);
    expect(r.limitName).toBe("三倍役滿");
    expect(styleScoreView(r).patterns.map((p) => p.tai)).toEqual([13, 13, 13]);
  });
});

describe("a counted 役滿's total", () => {
  it("adds up its lines (not a flat 13), still paid as a 役滿; a real yakuman stays 13", async () => {
    const { JP_ENGINE } = await import("./jp");
    const t = (s: string) => parseHand(s)[0];
    const hand = { ...parseScoringHand("11223345678999m"), bonusTiles: [] };
    const ctx = { ...DEFAULT_JP_CONTEXT, winningTile: t("9m"), riichi: "riichi", ippatsu: true, selfDraw: true, doraIndicators: [t("9m"), t("9m")] } as JpContext;
    const s = JP_ENGINE.score(hand as never, ctx as never, DEFAULT_JP_RULES)!;
    expect(s.total).toBe(s.lines.reduce((n, l) => n + (typeof l.value === "number" ? l.value * 1 : 0), 0));
    expect(s.total).toBeGreaterThan(13);
    expect([s.limitName, s.points]).toEqual(["役滿", 8000]);
    const big = JP_ENGINE.score({ ...parseScoringHand("111222333m444z55z"), bonusTiles: [] } as never, { ...DEFAULT_JP_CONTEXT, winningTile: t("5z"), selfDraw: true } as never, DEFAULT_JP_RULES)!;
    expect(big.total % 13).toBe(0);
  });
});
