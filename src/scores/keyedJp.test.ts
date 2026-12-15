import { describe, expect, it } from "vitest";
import { DEFAULT_JP_RULES } from "@mjwaits/shared/engine/styles/jpRules";
import { keyedJpFu, keyedJpKazoeNote, keyedJpPoints, keyedWinnersMax } from "./sheets";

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
