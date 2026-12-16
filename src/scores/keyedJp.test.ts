import { describe, expect, it } from "vitest";
import { DEFAULT_JP_RULES } from "@mjwaits/shared/engine/styles/jpRules";
import { keyedJpFu, keyedJpFuBar, keyedJpFuFix, keyedJpKazoeNote, keyedJpPoints, keyedWinnersMax, seatsDealerEvent } from "./sheets";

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

describe("a JP game's Stats profile", () => {
  it("calls the pot riichi sticks and has no 拉踢 group", async () => {
    const { statGroups } = await import("./stats");
    const jp = statGroups("飜", { match: true, noLah: true });
    expect(jp.flatMap((g) => g.rows).find((r) => r.key === "jackpot")?.en).toBe("Riichi sticks won");
    expect(jp.some((g) => g.zh === "拉踢")).toBe(false);
    const hktw = statGroups("番");
    expect(hktw.flatMap((g) => g.rows).find((r) => r.key === "jackpot")?.en).toBe("Jackpot won");
    expect(hktw.some((g) => g.zh === "拉踢")).toBe(true);
    // HK: no pot and no 拉踢.
    const hk = statGroups("番", { noLah: true });
    expect(hk.flatMap((g) => g.rows).some((r) => r.key === "jackpot")).toBe(false);
  });
});

describe("a Play JP 三倍滿 reopened in the Ledger", () => {
  it("keeps paying 6000, not a yakuman, with 數え役滿 off", async () => {
    const { newGame } = await import("@mjwaits/shared/engine/game");
    const { playEvents } = await import("@mjwaits/shared/engine/playLedger");
    const rules = { ...DEFAULT_JP_RULES, kazoe: false };
    const s = newGame({ style: "jp", styleRules: rules });
    const styleScore = { total: 14, limit: true, limitName: "三倍滿", isWin: true, lines: [{ id: "dora", zh: "寶牌", en: "Dora", count: 14, value: 1 }], fu: 30, points: 6000 };
    const won = { ...s, phase: { kind: "over" as const, result: { winner: 1, from: 2, tile: null, score: null, styleScore, scoreError: null, deltas: [0, 0, 0, 0], pairs: [] } } };
    const [ev] = playEvents(s, won, ["You", "A", "B", "C"], 1);
    if (ev.t !== "win") throw new Error("no win");
    const w = ev.winners[0];
    // As the keyed sheet opens it (board.tsx) and saves it again.
    expect(keyedJpPoints(w.tai, keyedJpFu(w.tai, w.points, rules), rules)).toBe(6000);
  });
});

describe("the 食胡 sheet's JP table rules", () => {
  it("says 13 is 役滿 when 數え役滿 is off and 13+ is keyed", () => {
    expect(keyedJpKazoeNote([13], { ...DEFAULT_JP_RULES, kazoe: false })).toMatch(/key 12/);
    expect(keyedJpKazoeNote([12], { ...DEFAULT_JP_RULES, kazoe: false })).toBeNull();
    expect(keyedJpKazoeNote([13], { ...DEFAULT_JP_RULES, kazoe: true })).toBeNull();
  });
  it("keys one winner at first in turn, two where 三家和 is a draw, HK as before", () => {
    expect(keyedWinnersMax({ style: "jp", styleRules: { ...DEFAULT_JP_RULES, multiWin: "first" } })).toBe(1);
    expect(keyedWinnersMax({ style: "jp", styleRules: { ...DEFAULT_JP_RULES, multiWin: "all", abortiveDraws: true } })).toBe(2);
    expect(keyedWinnersMax({ style: "jp", styleRules: { ...DEFAULT_JP_RULES, multiWin: "all", abortiveDraws: false } })).toBe(3);
    expect(keyedWinnersMax({ style: "hk", styleRules: { multiWin: "first" } })).toBe(1);
    expect(keyedWinnersMax({ style: "hk", styleRules: { multiWin: "all" } })).toBe(3);
    expect(keyedWinnersMax({ style: "hktw", styleRules: undefined })).toBe(3);
  });
});

describe("the 食胡 sheet's 符 steps", () => {
  it("takes 20符 only on a 自摸 of 2飜 or more, and 25符 only at 2飜 or more", () => {
    // 平和 off a discard is 30符: 20 is barred on a 食胡 at any 飜.
    expect(keyedJpFuBar(20, 1, false)).toMatch(/30符/);
    expect(keyedJpFuBar(20, 3, false)).not.toBeNull();
    // 平和自摸 has 門前自摸 too: 2飜 at least.
    expect(keyedJpFuBar(20, 1, true)).not.toBeNull();
    expect(keyedJpFuBar(20, 2, true)).toBeNull();
    // 七對子 is 2飜 itself, 食胡 or 自摸.
    expect(keyedJpFuBar(25, 1, false)).toMatch(/七對子/);
    expect(keyedJpFuBar(25, 1, true)).not.toBeNull();
    expect(keyedJpFuBar(25, 2, false)).toBeNull();
    // 30 and up go with anything.
    expect(keyedJpFuBar(30, 1, false)).toBeNull();
    // Nothing keyed / nobody picked yet: that check waits.
    expect(keyedJpFuBar(20, null, undefined)).toBeNull();
    expect(keyedJpFuBar(20, null, false)).not.toBeNull();
    expect(keyedJpFuBar(25, null, false)).toBeNull();
    expect(keyedJpFuBar(20, 1, undefined)).not.toBeNull();
    // No kana in the reasons.
    expect(`${keyedJpFuBar(20, 1, false)}${keyedJpFuBar(25, 1, true)}`).not.toMatch(/[぀-ヿ]/);
  });

  it("moves a pick the 飜 / win type now bars to 30, and leaves the rest", () => {
    // 20符 picked on a 2飜 自摸, then turned into a 食胡: 30.
    expect(keyedJpFuFix(20, 2, true)).toBe(20);
    expect(keyedJpFuFix(20, 2, false)).toBe(30);
    // 25符 on 2飜, then the 飜 keyed down to 1: 30.
    expect(keyedJpFuFix(25, 1, true)).toBe(30);
    expect(keyedJpFuFix(40, 1, false)).toBe(40);
    expect(keyedJpFuFix(undefined, 1, false)).toBeUndefined();
    // A 1飜 食胡 keyed as 20符 would charge 700; moved to 30: 960, the 1000 it is once rounded up.
    expect(keyedJpPoints(1, keyedJpFuFix(20, 1, false)!, DEFAULT_JP_RULES) * 4).toBe(960);
  });
});

describe("the 座位 sheet's dealer event", () => {
  const base = { at: 1, seat: 2, streak: 1, custom: { wind: 1, hand: 3 }, here: { wind: 0, hand: 2 }, honba: 2, sendHonba: true, newMatch: false };

  it("New match: back to 東一局 from the drafted dealer, 連0, no 本場, newMatch set - whatever else was drafted", () => {
    for (const round of ["keep", "reset", "set"] as const)
      expect(seatsDealerEvent({ ...base, round, newMatch: true })).toEqual({ t: "dealer", at: 1, seat: 2, streak: 0, resetRound: true, newMatch: true });
  });

  it("otherwise the 風局 as chosen, with the 本場 when it's sent, and no newMatch", async () => {
    expect(seatsDealerEvent({ ...base, round: "keep" })).toEqual({ t: "dealer", at: 1, seat: 2, streak: 1, resetRound: false, honba: 2, round: { wind: 0, hand: 2 } });
    expect(seatsDealerEvent({ ...base, round: "set", sendHonba: false })).toEqual({ t: "dealer", at: 1, seat: 2, streak: 1, resetRound: false, round: { wind: 1, hand: 3 } });
    expect(seatsDealerEvent({ ...base, round: "reset" })).toEqual({ t: "dealer", at: 1, seat: 2, streak: 1, resetRound: true, honba: 2 });
    // A keyed match's New match in the ledger: its points start over (see ledgerStyle.test.ts).
    const { newGame, replay, withEvent, matchStandings, DEFAULT_SETTINGS } = await import("@mjwaits/shared/engine/ledger");
    let g = newGame(["A", "B", "C", "D"], 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "draw", at: 1, tenpai: [2] });
    g = withEvent(g, seatsDealerEvent({ ...base, round: "keep", newMatch: true }));
    expect(matchStandings(replay(g))!.map((x) => x.points)).toEqual([25000, 25000, 25000, 25000]);
  });
});
