import { describe, expect, it } from "vitest";
import { parseHand } from "../mahjong";
import { parseScoringHand } from "../scoring";
import { STYLE_ENGINES, STYLES, engineFor } from "./index";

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
      const hand = style === "hk" ? "123m456m789t111z5b" : "123m456m789t111z222z5b";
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
    expect(hk?.total).toBe(3); // 平糊 + 門前清 + 無花
    expect(hk?.isWin).toBe(true);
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
    expect(engineFor("hk").payments?.({ winner: 0, value: 3, discarder: 1 }, engineFor("hk").defaultRules, 4)).toEqual([16, -8, -4, -4]);
    expect(engineFor("hktw").payments).toBeUndefined();
  });
});
