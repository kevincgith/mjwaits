import { describe, expect, it } from "vitest";
import { parseHand, standardShanten, type Tile } from "../mahjong";
import type { MeldDeclaration, Wind } from "../scoring";
import { hkAimShanten } from "./hkAim";
import { DEFAULT_HK_RULES } from "./hkScoring";

const rules = { ...DEFAULT_HK_RULES, concealedWithFlowers: true };
const run = (tiles: string, concealed = false): MeldDeclaration => ({ kind: "run", tiles: parseHand(tiles), concealed });
const pung = (tiles: string, concealed = false): MeldDeclaration => ({ kind: "triplet", tiles: parseHand(tiles), concealed });

// Exchanges from ready on a hand worth `least` off a discard (no flowers: 無花).
const aim = (hand: string, opts: { melds?: MeldDeclaration[]; least?: number; seat?: Wind; round?: Wind; unseen?: (t: Tile) => number } = {}) =>
  hkAimShanten(
    { tiles: parseHand(hand), melds: opts.melds ?? [], bonus: [], seatWind: opts.seat ?? 2, roundWind: opts.round ?? 1, unseen: opts.unseen ?? (() => 2) },
    opts.least ?? 3,
    rules
  );

describe("HK bots' plan for 起糊 (hkAimShanten)", () => {
  it("is the plain shape when the hand's 番 are already there", () => {
    // 中 pung + 門前清 + 無花: 3番 whatever else comes.
    const hand = "777z123m456t78b5b";
    expect(aim(hand)).toBe(standardShanten(parseHand(hand), 4));
    // With no least win, always the plain shape.
    expect(aim("123m456t78b5b13z", { least: 0 })).toBe(standardShanten(parseHand("123m456t78b5b13z"), 4));
  });

  it("counts no 門前清 where the table doesn't (flowers in play, the default)", () => {
    // 中 pung + 無花 is 2番 here: short of 3番起糊, so not on a plan at the plain shape.
    const hand = "777z123m456t78b5b";
    const plain = standardShanten(parseHand(hand), 4);
    const at = hkAimShanten({ tiles: parseHand(hand), melds: [], bonus: [], seatWind: 2, roundWind: 1, unseen: () => 2 }, 3, DEFAULT_HK_RULES);
    expect(at).toBeGreaterThan(plain);
  });

  it("counts a value pair as a pung to make (one more tile), and only while one's left", () => {
    // 門前清 + 無花 + the 中 pair to pung.
    const hand = "77z123m456t78b5b9m";
    const plain = standardShanten(parseHand(hand), 4);
    expect(aim(hand)).toBeGreaterThanOrEqual(plain);
    expect(aim(hand)).toBeLessThanOrEqual(plain + 1);
    // Both other 中 gone: no plan through it, so further back.
    expect(aim(hand, { unseen: (t) => (t.suit === "z" && t.rank === 7 ? 0 : 2) })).toBeGreaterThan(aim(hand));
  });

  it("an open hand with nothing of value has to make its 番 - a flush, or 對對糊", () => {
    // 123m called (only 無花 left): ready at once on plain shape, but a 1番 hand.
    const open = [run("123m")];
    const hand = "456789m55z34t";
    expect(standardShanten(parseHand(hand), 3)).toBe(0);
    // 混一色 in 萬: the 34t to replace.
    expect(aim(hand, { melds: open })).toBeGreaterThan(0);
    // Already all 萬 and honours: 混一色 (3) + 無花 is there.
    expect(aim("456789m55z99m1z", { melds: open })).toBe(standardShanten(parseHand("456789m55z99m1z"), 3));
  });

  it("finds 對對糊 when the pungs are there", () => {
    // Two pungs called, two pairs and a pair held: four pungs and an eye is a step from 對對糊 (3) + 無花.
    const melds = [pung("222m"), pung("888t")];
    expect(aim("33b66b9m9m1t", { melds })).toBeLessThanOrEqual(2);
  });

  it("puts a hand with no plan in reach well back", () => {
    // Runs called in two suits, nothing of value: no flush, no 對對糊, no 番.
    const melds = [run("123m"), run("456t")];
    const hand = "789b23b5m";
    expect(aim(hand, { melds })).toBeGreaterThanOrEqual(standardShanten(parseHand(hand), 2) + 3);
  });
});
