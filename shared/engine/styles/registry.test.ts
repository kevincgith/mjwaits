import { describe, expect, it } from "vitest";
import { parseHand } from "../mahjong";
import { parseScoringHand } from "../scoring";
import { STYLE_ENGINES, STYLES, engineFor, isStyle } from "./index";
import { registerTestStyle } from "./testStyle";

registerTestStyle();

const base = { seatWind: 1 as const, roundWind: 1 as const, selfDraw: false, winningTile: null };

describe("style registry", () => {
  it("has an engine for every style, under its own id", () => {
    for (const style of STYLES) expect(engineFor(style).id).toBe(style);
    expect(Object.keys(STYLE_ENGINES).sort()).toEqual([...STYLES].sort());
  });

  it("each engine's shape agrees with its own win check", () => {
    for (const style of STYLES) {
      const e = engineFor(style);
      const rules = e.defaultRules;
      // The style's sets, then a lone 5b to wait on.
      const hand = ["123m", "456m", "789t", "111z", "222z", "333z"].slice(0, e.shape.melds).join("") + "5b";
      const tiles = parseHand(hand);
      expect(tiles.length).toBe(e.shape.handSize);
      expect(e.shanten(tiles, e.shape.melds, rules)).toBe(0);
      const waits = e.waits(tiles, e.shape.melds, rules);
      expect(waits.length).toBeGreaterThan(0);
      expect(e.isComplete([...tiles, waits[0]], e.shape.melds, rules)).toBe(true);
    }
  });

  it("each engine scores a complete hand in its own unit", () => {
    const hk = engineFor("hk").score(parseScoringHand("123m456m789t234b55z"), { ...base, ...engineFor("hk").defaultSituation }, engineFor("hk").defaultRules);
    expect(hk?.total).toBe(2); // 平糊 + 無花 (no 門前清 with flowers in play)
    expect(hk?.isWin).toBe(false);
    const tw = engineFor("hktw").score(parseScoringHand("123m456m789t111z222z55b"), { ...base, ...engineFor("hktw").defaultSituation }, engineFor("hktw").defaultRules);
    expect(tw?.total).toBeGreaterThan(0);
    expect(engineFor("hk").score(parseScoringHand("123m456m789t234b56z"), { ...base, ...engineFor("hk").defaultSituation }, engineFor("hk").defaultRules)).toBeNull();
  });

  it("reads saved rules through the engine", () => {
    const hk = engineFor("hk");
    expect(hk.rulesOf({ minFan: 1 }).minFan).toBe(1);
    expect(hk.rulesOf("garbage")).toEqual(hk.defaultRules);
  });

  it("HK pays from its engine; HKTW's money stays in the ledger", () => {
    expect(engineFor("hk").payments?.({ winner: 0, value: 3, discarder: 1 }, engineFor("hk").defaultRules, 4)).toEqual([16, -16, 0, 0]);
    expect(engineFor("hktw").payments).toBeUndefined();
  });

  it("builtIn is HKTW alone; every other style scores and pays at Play through its engine", () => {
    expect(STYLES.filter((s) => engineFor(s).builtIn)).toEqual(["hktw"]);
    for (const s of STYLES) {
      const e = engineFor(s);
      if (e.builtIn) continue;
      expect(typeof e.playSituation).toBe("function");
      expect(typeof e.payments).toBe("function");
    }
  });

  it("knows a style by the list, not by name", () => {
    for (const s of STYLES) expect(isStyle(s)).toBe(true);
    expect(isStyle("jp")).toBe(false);
    expect(isStyle(undefined)).toBe(false);
  });

  it("values bonus tiles in each style's own unit", () => {
    const hk = engineFor("hk");
    expect(hk.bonusValue([], 1, hk.defaultRules)).toBe(1); // 無花
    expect(hk.bonusValue([{ kind: "flower", rank: 1 }, { kind: "season", rank: 1 }], 1, hk.defaultRules)).toBe(2); // 正花 ×2
    expect(hk.bonusValue([{ kind: "flower", rank: 2 }], 1, hk.defaultRules)).toBe(0);
    const set = ([1, 2, 3, 4] as const).map((rank) => ({ kind: "flower" as const, rank }));
    expect(hk.bonusValue(set, 1, hk.defaultRules)).toBe(2); // 一台花
    const tw = engineFor("hktw");
    expect(tw.bonusValue([], 1, tw.defaultRules)).toBeGreaterThan(0);
    for (const s of STYLES) expect(engineFor(s).bigWin).toBeGreaterThan(engineFor(s).minWin(engineFor(s).defaultRules));
  });
});
