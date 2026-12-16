// JP (日麻) at Play's table: the dead wall and dora, リーチ and its stick,
// フリテン, 役 needed, the 流局's tenpai payments, 本場 / 供託, the match's
// end and 包 (docs/jp-rules.md).

import { describe, expect, it } from "vitest";
import {
  applyTurnMove,
  barredClaims,
  canSelfDraw,
  claimOptions,
  furiten,
  kongOptions,
  liveTilesLeft,
  newGame,
  nextHand,
  resolveClaims,
  riichiDiscards,
  shortWin,
  tileCensus,
  type Claim,
  type GameState,
} from "./game";
import { parseHand, type Tile } from "./mahjong";
import { replay } from "./ledger";
import { newPlayLedger, playEvents } from "./playLedger";

const t = (k: string): Tile => parseHand(k)[0];
const jp = (styleRules?: unknown) => newGame({ style: "jp", ...(styleRules ? { styleRules } : {}) });
const none = (): (Claim | null)[] => [null, null, null, null];

// A table mid-hand: seat `seat` holding `hand`, nothing called anywhere, the
// ponds empty, past the first go-around.
function table(hands: Record<number, string>, opts: Partial<GameState> = {}): GameState {
  const base = jp();
  const s: GameState = {
    ...base,
    players: base.players.map((p, i) => ({ ...p, hand: hands[i] ? parseHand(hands[i]) : p.hand.slice(0, 13), melds: [], discards: [], played: true as const })),
    firstGoAround: false,
    discardsMade: 12,
    ...opts,
  };
  return s;
}
const onTurn = (s: GameState, seat: number, drawn: string): GameState => {
  const d = t(drawn);
  return { ...s, players: s.players.map((p, i) => (i === seat ? { ...p, hand: [...p.hand, d] } : p)), phase: { kind: "turn", seat, drawn: d, replacement: null } };
};
const onDiscard = (s: GameState, from: number, tile: string): GameState => {
  const d = t(tile);
  return { ...s, players: s.players.map((p, i) => (i === from ? { ...p, discards: [...p.discards, d] } : p)), phase: { kind: "claims", from, tile: d } };
};

describe("JP at Play's table", () => {
  it("deals 13 each from 136 tiles, with five dora indicators and their ura set aside, one shown", () => {
    const s = jp();
    s.players.forEach((p, seat) => expect(p.hand.length).toBe(seat === s.dealer ? 14 : 13));
    expect(s.dora?.indicators).toHaveLength(5);
    expect(s.dora?.ura).toHaveLength(5);
    expect(s.dora?.shown).toBe(1);
    // 136 - 14 in the dead wall - 53 dealt: 69 live draws left.
    expect(liveTilesLeft(s)).toBe(69);
    expect(tileCensus(s)).toMatchObject({ total: 136, expected: 136, off: [] });
    expect(s.match).toEqual({ points: [25000, 25000, 25000, 25000], honba: 0, sticks: 0 });
  });

  it("lets a concealed ready hand declare リーチ; its stick goes up once the tile passes", () => {
    const s = onTurn(table({ 1: "234567m234t5588b" }), 1, "7z");
    expect(riichiDiscards(s, 1).some((x) => x.suit === "z" && x.rank === 7)).toBe(true);
    const declared = applyTurnMove(s, { kind: "discard", tile: t("7z"), riichi: true });
    expect(declared.players[1].riichi?.state).toBe("riichi");
    expect(declared.match?.points[1]).toBe(25000);
    const passed = resolveClaims(declared, none());
    expect(passed.match?.points[1]).toBe(24000);
    expect(passed.match?.sticks).toBe(1);
    expect(passed.tableBonuses?.at(-1)).toMatchObject({ seat: 1, name: "立直", deltas: [0, -1000, 0, 0] });
  });

  it("no リーチ on an open hand, with too few tiles left, or without the points for the stick", () => {
    const open = onTurn(table({ 1: "234567m234t58b" }), 1, "7z");
    open.players[1].melds = [{ kind: "triplet", tiles: parseHand("888b"), concealed: false, from: 0 }];
    open.players[1].hand = parseHand("234567m234t58b7z");
    expect(riichiDiscards(open, 1)).toEqual([]);
    const poor = onTurn(table({ 1: "234567m234t5588b" }, { match: { points: [25000, 900, 25000, 49100], honba: 0, sticks: 0 } }), 1, "7z");
    expect(riichiDiscards(poor, 1)).toEqual([]);
    const late = onTurn(table({ 1: "234567m234t5588b" }), 1, "7z");
    late.wall = late.wall.slice(0, 4 + 3);
    expect(liveTilesLeft(late)).toBe(3);
    expect(riichiDiscards(late, 1)).toEqual([]);
  });

  it("needs a 役 to win off a discard: an open hand with none can't", () => {
    const s = onDiscard(table({ 2: "234m678t89m55z" }), 1, "7m");
    s.players[2].melds = [{ kind: "run", tiles: parseHand("456b"), concealed: false, from: 1 }];
    expect(claimOptions(s, 2).some((c) => c.kind === "win")).toBe(false);
    // With 喰いタン, a simples-only open hand wins.
    const tan = onDiscard(table({ 2: "234m678t34m55t" }), 1, "5m");
    tan.players[2].melds = [{ kind: "run", tiles: parseHand("456b"), concealed: false, from: 1 }];
    expect(claimOptions(tan, 2).some((c) => c.kind === "win")).toBe(true);
  });

  it("a no-役 win shows greyed (shortWin); the tile passing is フリテン, said as no win offered", () => {
    const s = onDiscard(table({ 2: "234m678t89m55z" }), 1, "7m");
    s.players[2].melds = [{ kind: "run", tiles: parseHand("456b"), concealed: false, from: 1 }];
    s.players[2].discards = [t("1z")];
    expect(barredClaims(s, 2)).toEqual([{ kind: "win" }]);
    expect(shortWin(s, 2)?.isWin).toBe(false);
    const after = resolveClaims(s, none());
    expect(after.players[2].overWater).toBe(true);
    expect(after.players[2].overWaterShort).toBe(true);
    expect(furiten(after.players[2], after)).toBe(true);
    // Its own discard lifts both.
    const own = applyTurnMove(onTurn(after, 2, "7z"), { kind: "discard", tile: t("7z") });
    expect(own.players[2].overWater).toBeUndefined();
    expect(own.players[2].overWaterShort).toBeUndefined();
    // A real win passed: the bar says you passed one.
    const plain = onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b");
    plain.players[2].discards = [t("1z")];
    expect(resolveClaims(plain, none()).players[2].overWaterShort).toBeUndefined();
    // Nor a 役 hand already フリテン (a wait in its pond): no win offered, but not for want of a 役.
    const pond = onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b");
    pond.players[2].discards = [t("6b")];
    expect(claimOptions(pond, 2).some((c) => c.kind === "win")).toBe(false);
    expect(shortWin(pond, 2)).toBeNull();
    const pondAfter = resolveClaims(pond, none());
    expect(pondAfter.players[2].overWater).toBe(true);
    expect(pondAfter.players[2].overWaterShort).toBeUndefined();
    // And a 自摸 with no 役 (open, nothing else) greys too.
    const drew = onTurn(table({ 2: "234m678t89m55z" }), 2, "7m");
    drew.players[2].melds = [{ kind: "run", tiles: parseHand("456b"), concealed: false, from: 1 }];
    expect(canSelfDraw(drew, 2)).toBe(false);
    expect(shortWin(drew, 2)?.isWin).toBe(false);
    // A win with a 役 isn't short.
    expect(shortWin(onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b"), 2)).toBeNull();
  });

  it("フリテン: no win off a discard with a wait in your own pond - a self-draw is fine", () => {
    const s = onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b");
    expect(claimOptions(s, 2).some((c) => c.kind === "win")).toBe(true);
    s.players[2].discards = [t("6b")];
    expect(furiten(s.players[2], s)).toBe(true);
    expect(claimOptions(s, 2).some((c) => c.kind === "win")).toBe(false);
    const draw = onTurn({ ...s, players: s.players.map((p) => ({ ...p })) }, 2, "6b");
    draw.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
    expect(canSelfDraw(draw, 2)).toBe(true);
  });

  it("フリテン: a passed win bars the next till your own discard; after リーチ, for good", () => {
    const s = onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b");
    s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
    s.players[2].discards = [t("1z")];
    const passed = resolveClaims(s, none());
    expect(passed.players[2].riichi?.passed).toBe(true);
    expect(furiten(passed.players[2], passed)).toBe(true);
    // Without リーチ: barred till its discard.
    const plain = onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b");
    plain.players[2].discards = [t("1z")];
    const after = resolveClaims(plain, none());
    expect(after.players[2].overWater).toBe(true);
    const own = applyTurnMove(onTurn(after, 2, "7z"), { kind: "discard", tile: t("7z") });
    expect(own.players[2].overWater).toBeUndefined();
  });

  it("pays a win with its 本場 and the sticks on the table, to the first winner", () => {
    const s = onDiscard(table({ 2: "234567m234t45b55t" }, { match: { points: [25000, 25000, 24000, 25000], honba: 2, sticks: 1 } }), 1, "3b");
    s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
    s.players[2].discards = [t("1z")];
    s.dora = { indicators: Array(5).fill(t("1z")), ura: Array(5).fill(t("1z")), shown: 1 };
    const won = resolveClaims(s, [null, null, { kind: "win" }, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    const r = won.phase.result;
    // リーチ 平和 断么九 - 3飜30符 ron, non-dealer: 3900; +600 本場, +1000 stick.
    expect(r.styleScore?.total).toBe(3);
    expect(r.deltas[2]).toBe(3900 + 600 + 1000);
    expect(r.deltas[1]).toBe(-4500);
    expect(won.match?.sticks).toBe(0);
    expect(won.match?.points[2]).toBe(24000 + 5500);
  });

  it("the dealer's win keeps the deal, a 本場 more; another's win passes it, the 本場 gone", () => {
    const s = table({ 0: "234567m234t45b55t" }, { match: { points: [25000, 25000, 25000, 25000], honba: 1, sticks: 0 } });
    s.players[0].hand = s.players[0].hand.concat();
    const won = resolveClaims(onDiscard(s, 1, "3b"), [{ kind: "win" }, null, null, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    expect(won.phase.result.winner).toBe(0);
    const next = nextHand(won);
    expect(next.dealer).toBe(0);
    expect(next.match?.honba).toBe(2);
    const other = resolveClaims(onDiscard(table({ 2: "234567m234t45b55t" }, { match: { points: [25000, 25000, 25000, 25000], honba: 1, sticks: 0 } }), 1, "3b"), [null, null, { kind: "win" }, null]);
    const after = nextHand(other);
    expect(after.dealer).toBe(1);
    expect(after.match?.honba).toBe(0);
  });

  it("at a 流局, the ready pay-in: one ready gets 3000; the dealer stays when ready, a 本場 more", () => {
    const s = table({ 0: "234567m234t45b55t", 1: "1357m1357t1357b1z", 2: "1357m1357t1357b2z", 3: "2468m2468t2468b3z" });
    s.wall = s.wall.slice(0, 4);
    const drew = resolveClaims(onDiscard(s, 3, "5m"), none());
    if (drew.phase.kind !== "over") throw new Error("not over");
    expect(drew.phase.result.winner).toBeNull();
    expect(drew.phase.result.tenpai?.[0]).toBe(true);
    expect(drew.phase.result.tenpai).toEqual([true, false, false, false]);
    expect(drew.phase.result.deltas).toEqual([3000, -1000, -1000, -1000]);
    const next = nextHand(drew);
    expect(next.dealer).toBe(0);
    expect(next.match?.honba).toBe(1);
  });

  it("at a 流局, a wait on a tile all four its own - one in hand, three punged - isn't tenpai", () => {
    // Seat 1 has punged 5萬 and holds the fourth as its 単騎: it can never come.
    const s = table({ 0: "234678m234t45b55t", 1: "234t678t234b5m", 2: "1357m1357t1357b2z", 3: "2468m2468t2468b3z" });
    s.players[1].melds = [{ kind: "triplet", tiles: parseHand("555m"), concealed: false, from: 0 }];
    s.wall = s.wall.slice(0, 4);
    const drew = resolveClaims(onDiscard(s, 3, "6m"), none());
    if (drew.phase.kind !== "over") throw new Error("not over");
    expect(drew.phase.result.tenpai).toEqual([true, false, false, false]);
    // Paid as noten: the dealer alone is ready.
    expect(drew.phase.result.deltas).toEqual([3000, -1000, -1000, -1000]);
    // Nor a wait to declare リーチ on: with 5萬 a concealed kong, keeping the
    // fourth as a 単騎 (throwing 7z) isn't offered; throwing it is.
    const kept = onTurn(table({ 1: "234t678t234b5m" }), 1, "7z");
    kept.players[1].melds = [{ kind: "kong", tiles: parseHand("5555m"), concealed: true, from: null }];
    const offered = riichiDiscards(kept, 1);
    expect(offered.some((x) => x.suit === "z" && x.rank === 7)).toBe(false);
    expect(offered.some((x) => x.suit === "m" && x.rank === 5)).toBe(true);
  });

  it("ends the match after the last hand of the South round, with standings; then starts over", () => {
    const s = table({ 2: "234567m234t45b55t" }, { roundWind: 2, dealer: 3, match: { points: [30000, 20000, 25000, 24000], honba: 0, sticks: 1 } });
    s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
    s.players[2].discards = [t("1z")];
    const won = resolveClaims(onDiscard(s, 1, "3b"), [null, null, { kind: "win" }, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    const end = won.phase.result.gameEnd;
    expect(end).toBeDefined();
    expect(end!.map((x) => x.place)).toEqual([1, 2, 3, 4]);
    expect(end!.reduce((a, x) => a + x.score, 0)).toBeCloseTo(0, 5);
    const fresh = nextHand(won);
    expect(fresh.match?.points).toEqual([25000, 25000, 25000, 25000]);
    expect(fresh.roundWind).toBe(1);
  });

  describe("西入 (westRound)", () => {
    // Seat 2 wins 3900 off seat 1 (立直 平和 断么九, no sticks): 25000 -> 28900.
    const winAt = (roundWind: 1 | 2 | 3, dealer: number, points: number[], westRound = true) => {
      const s = table({ 2: "234567m234t45b55t" }, { roundWind, dealer, styleRules: { westRound }, match: { points, honba: 0, sticks: 0 } });
      s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
      s.players[2].discards = [t("1z")];
      // (No dora: the deal's own would change what the win is worth.)
      s.dora = { indicators: Array(5).fill(t("1z")), ura: Array(5).fill(t("1z")), shown: 1 };
      const won = resolveClaims(onDiscard(s, 1, "3b"), [null, null, { kind: "win" }, null]);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.deltas[2]).toBe(won.dealer === 2 ? 5800 : 3900);
      return won;
    };
    const under = [26000, 20000, 25000, 29000];

    it("off (the default): South 4 ends the game though nobody has 30000", () => {
      const won = winAt(2, 3, under, false);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeDefined();
    });
    it("on: South 4 with nobody at 30000 plays on into West 1", () => {
      const won = winAt(2, 3, under);
      expect(won.match!.points.every((p) => p < 30000)).toBe(true);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeUndefined();
      const next = nextHand(won);
      expect(next.roundWind).toBe(3);
      expect(next.dealer).toBe(0);
      expect(next.match!.points).toEqual(won.match!.points);
    });
    it("on: South 4 ends as usual when someone has 30000", () => {
      const won = winAt(2, 3, [31000, 20000, 25000, 24000]);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeDefined();
    });
    it("in West: the first hand that leaves someone at 30000 ends it (sudden death)", () => {
      const won = winAt(3, 1, [26000, 20000, 27000, 27000]);
      expect(won.match!.points[2]).toBe(30900);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd?.[0].seat).toBe(2);
    });
    it("in West: nobody there yet, it goes on", () => {
      const won = winAt(3, 1, under);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeUndefined();
      expect(nextHand(won).roundWind).toBe(3);
    });
    it("in West: its last hand ends it whoever is short (no North)", () => {
      const won = winAt(3, 3, under);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeDefined();
    });
    it("East only: plays on into South instead", () => {
      const s = winAt(1, 3, under);
      const rules = { westRound: true, rounds: "east" };
      const won = (() => {
        const t2 = table({ 2: "234567m234t45b55t" }, { roundWind: 1, dealer: 3, styleRules: rules, match: { points: under, honba: 0, sticks: 0 } });
        t2.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
        t2.players[2].discards = [t("1z")];
        t2.dora = { indicators: Array(5).fill(t("1z")), ura: Array(5).fill(t("1z")), shown: 1 };
        return resolveClaims(onDiscard(t2, 1, "3b"), [null, null, { kind: "win" }, null]);
      })();
      if (won.phase.kind !== "over" || s.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeUndefined();
      expect(nextHand(won).roundWind).toBe(2);
    });
    it("in West: the dealer keeping the deal comes first - someone else at 30000 plays on", () => {
      // Seat 2 deals and wins 5800 off seat 1; seat 0 already has 31000.
      const won = winAt(3, 2, [31000, 26000, 20000, 23000]);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeUndefined();
      const next = nextHand(won);
      expect([next.roundWind, next.dealer, next.match?.honba]).toEqual([3, 2, 1]);
    });
    it("in West: the dealer on top at 30000 stops it", () => {
      const won = winAt(3, 2, [20000, 26000, 29000, 25000]);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd?.[0].seat).toBe(2);
    });
    it("in West: a dealer tied on top ends it when nearer the first dealer", () => {
      // West 1: seat 0 deals (the first dealer), wins 5800 off seat 1 to 31000 - level with seat 3.
      const s = table({ 0: "234567m234t45b55t" }, { roundWind: 3, dealer: 0, styleRules: { westRound: true }, match: { points: [25200, 20000, 22800, 31000], honba: 0, sticks: 0 } });
      s.players[0].riichi = { state: "riichi", discard: 0, ippatsu: false };
      s.players[0].discards = [t("1z")];
      s.dora = { indicators: Array(5).fill(t("1z")), ura: Array(5).fill(t("1z")), shown: 1 };
      const won = resolveClaims(onDiscard(s, 1, "3b"), [{ kind: "win" }, null, null, null]);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.match!.points[0]).toBe(31000);
      expect(won.phase.result.gameEnd?.[0].seat).toBe(0);
    });
    it("bust still ends it at once", () => {
      const won = winAt(3, 1, [26000, 1000, 27000, 46000]);
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.gameEnd).toBeDefined();
    });
  });

  it("ends the match when a player goes below zero (飛び)", () => {
    const s = table({ 2: "234567m234t45b55t" }, { match: { points: [25000, 1000, 24000, 50000], honba: 0, sticks: 0 } });
    s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
    s.players[2].discards = [t("1z")];
    const won = resolveClaims(onDiscard(s, 1, "3b"), [null, null, { kind: "win" }, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    expect(won.match!.points[1]).toBeLessThan(0);
    expect(won.phase.result.gameEnd).toBeDefined();
  });

  it("ends 一発 at any call", () => {
    const s = onDiscard(table({ 2: "234567m234t45b55t", 3: "11z123456m789t99b" }), 1, "1z");
    s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: true };
    const called = resolveClaims(s, [null, null, null, { kind: "pung" }]);
    expect(called.players[2].riichi?.ippatsu).toBe(false);
  });

  it("turns a new dora indicator with a concealed kong; an open one's at its maker's discard", () => {
    const s = onTurn(table({ 1: "1111m234t5588b99m" }), 1, "7z");
    const k = applyTurnMove(s, { kind: "concealedKong", tile: t("1m") });
    expect(k.dora?.shown).toBe(2);
  });

  it("lets a リーチ hand kong the tile it draws only when its waits stay the same", () => {
    const s = onTurn(table({ 1: "111m234t567b88b55t" }), 1, "1m");
    s.players[1].riichi = { state: "riichi", discard: 0, ippatsu: false };
    expect(kongOptions(s.players[1], s.phase, s).map((k) => k.kind)).toEqual(["concealedKong"]);
    // 1112m: the 1s are part of the wait - no kong.
    const w = onTurn(table({ 1: "1112m234t567b888b" }), 1, "1m");
    w.players[1].riichi = { state: "riichi", discard: 0, ippatsu: false };
    expect(kongOptions(w.players[1], w.phase, w)).toEqual([]);
  });

  it("calls off a hand three win off one discard (三家和)", () => {
    const s = onDiscard(table({ 0: "234567m234t45b55t", 2: "234567m234t45b66t", 3: "234567m234t45b77t" }), 1, "3b");
    for (const i of [0, 2, 3]) s.players[i].riichi = { state: "riichi", discard: 0, ippatsu: false };
    const r = resolveClaims(s, [{ kind: "win" }, null, { kind: "win" }, { kind: "win" }]);
    if (r.phase.kind !== "over") throw new Error("not over");
    expect(r.phase.result.abortive).toBe("三家和");
    expect(r.phase.result.deltas).toEqual([0, 0, 0, 0]);
  });

  it("包: a 大三元's third dragon pung's giver pays half of a win off another's discard", () => {
    const s = onDiscard(table({ 2: "234m5t" }), 1, "5t");
    s.players[2].melds = [
      { kind: "triplet", tiles: parseHand("555z"), concealed: false, from: 1 },
      { kind: "triplet", tiles: parseHand("666z"), concealed: false, from: 1 },
      { kind: "triplet", tiles: parseHand("777z"), concealed: false, from: 3 },
    ];
    const s2 = { ...s, phase: { kind: "claims" as const, from: 0, tile: t("5t") } };
    s2.players[0] = { ...s2.players[0], discards: [t("5t")] };
    const won = resolveClaims(s2, [null, null, { kind: "win" }, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    // 役満 ron, non-dealer: 32000 - half from the discarder, half from 包.
    expect(won.phase.result.deltas).toEqual([-16000, 0, 32000, -16000]);
  });

  it("包 with yakuman not added up: 大三元 + 字一色 shows the 大三元 that 包 is charged for", () => {
    const s = onTurn(table({ 2: "111z2z" }, { styleRules: { multiYakuman: false } }), 2, "2z");
    s.players[2].melds = [
      { kind: "triplet", tiles: parseHand("555z"), concealed: false, from: 1 },
      { kind: "triplet", tiles: parseHand("666z"), concealed: false, from: 1 },
      { kind: "triplet", tiles: parseHand("777z"), concealed: false, from: 3 },
    ];
    const won = applyTurnMove(s, { kind: "selfDraw" });
    if (won.phase.kind !== "over") throw new Error("not over");
    const r = won.phase.result;
    expect(r.styleScore?.lines.map((l) => l.id)).toEqual(["daisangen"]);
    expect(r.baoRule).toBe("大三元包");
    // 役満 ツモ, non-dealer: the 包 seat pays all 32000.
    expect(r.deltas).toEqual([0, 0, 32000, -32000]);
  });

  it("包 in a ダブロン: each winner's own - the Ledger's record pays as the table did", () => {
    // Seat 0 throws 5t. Seat 1 (first in turn) wins on it with リーチ alone, no 包;
    // seat 2 wins a 大三元 whose third dragon seat 3 gave.
    const s = table({ 1: "123m456m789m123b5t", 2: "234m5t" });
    s.players[1].riichi = { state: "riichi", discard: 0, ippatsu: false };
    s.players[1].discards = [t("1z")];
    s.players[2].melds = [
      { kind: "triplet", tiles: parseHand("555z"), concealed: false, from: 1 },
      { kind: "triplet", tiles: parseHand("666z"), concealed: false, from: 1 },
      { kind: "triplet", tiles: parseHand("777z"), concealed: false, from: 3 },
    ];
    s.players[0] = { ...s.players[0], discards: [t("5t")] };
    s.phase = { kind: "claims", from: 0, tile: t("5t") };
    const won = resolveClaims(s, [null, { kind: "win" }, { kind: "win" }, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    expect(won.phase.result.bao).toBeUndefined();
    expect(won.phase.result.alsoWon?.[0].bao).toBe(3);
    expect(won.phase.result.alsoWon?.[0].baoRule).toBeTruthy();
    const seats = ["A", "B", "C", "D"];
    const game = { ...newPlayLedger(seats, s.firstDealer ?? 0, 0, "t", { style: "jp" }), events: playEvents(s, won, seats, 1) };
    const totals = replay(game).totals;
    expect(seats.map((n) => totals[n] ?? 0)).toEqual(won.phase.result.deltas);
    // The 役満 split between the discarder and 包: seat 3 pays half of it.
    expect(won.phase.result.deltas[3]).toBe(-16000);
  });

  it("赤ドラ: a red five of each suit in the set (none off the rules)", () => {
    const reds = (g: GameState) => [...g.players.flatMap((p) => p.hand), ...g.wall.flatMap((w) => ("tile" in w ? [w.tile] : [])), ...(g.dora ? [...g.dora.indicators, ...g.dora.ura] : [])].filter((x) => x.red);
    const s = jp();
    expect(reds(s).map((x) => `${x.rank}${x.suit}`).sort()).toEqual(["5b", "5m", "5t"]);
    expect(reds(jp({ redFives: 0 }))).toEqual([]);
  });

  it("赤ドラ: a red five moves as itself - into a pung once, out as a plain 5 is thrown", () => {
    const red: Tile = { suit: "m", rank: 5, red: true };
    // A pung of a red five discarded: one red in the meld, not three.
    const s = onDiscard(table({ 2: "55m123t456b789b1z2z" }), 1, "5m");
    s.phase = { kind: "claims", from: 1, tile: red };
    const pung = resolveClaims(s, [null, null, { kind: "pung" }, null]);
    expect(pung.players[2].melds[0].tiles.filter((x) => x.red)).toHaveLength(1);
    // Throwing a 5 with a red one and a plain one held: the plain one goes.
    const both = onTurn(table({ 1: "5m123t456b789b1z2z3z" }), 1, "5m");
    both.players[1].hand[0] = red;
    const thrown = applyTurnMove(both, { kind: "discard", tile: t("5m") });
    expect(thrown.players[1].discards.at(-1)?.red).toBeUndefined();
    expect(thrown.players[1].hand.filter((x) => x.red)).toHaveLength(1);
    // Asked for by the red one, the red one goes.
    const redOut = applyTurnMove(both, { kind: "discard", tile: red });
    expect(redOut.players[1].discards.at(-1)?.red).toBe(true);
  });

  it("赤ドラ: a move can't make a red five of a plain one", () => {
    const red: Tile = { suit: "m", rank: 5, red: true };
    // No red held: a discard sent as red throws the plain 5.
    const plain = onTurn(table({ 1: "5m123t456b789b1z2z3z" }), 1, "5m");
    const thrown = applyTurnMove(plain, { kind: "discard", tile: red });
    expect(thrown.players[1].discards.at(-1)?.red).toBeUndefined();
    // A concealed kong of plain 5s sent as red: no red in the kong.
    const four = onTurn(table({ 1: "5555m123t456b1z2z3z" }), 1, "4z");
    const kong = applyTurnMove(four, { kind: "concealedKong", tile: red });
    expect(kong.players[1].melds.flatMap((m) => m.tiles).filter((x) => x.red)).toHaveLength(0);
  });

  it("赤ドラ: a red five in the winning hand scores a dora", () => {
    const s = onDiscard(table({ 2: "234567m234t45b55t" }), 1, "3b");
    s.players[2].riichi = { state: "riichi", discard: 0, ippatsu: false };
    s.players[2].discards = [t("1z")];
    s.players[2].hand[10] = { suit: "b", rank: 5, red: true };
    s.dora = { indicators: Array(5).fill(t("1z")), ura: Array(5).fill(t("1z")), shown: 1 };
    const won = resolveClaims(s, [null, null, { kind: "win" }, null]);
    if (won.phase.kind !== "over") throw new Error("not over");
    // リーチ 平和 断么九 + 赤 1: 4飜.
    expect(won.phase.result.styleScore?.total).toBe(4);
    expect(won.phase.result.styleScore?.lines.some((l) => l.id === "red")).toBe(true);
  });
});

describe("JP rules as Tenhou plays them (a review's findings)", () => {
  it("リーチ off a complete hand: decline the ツモ and declare on another wait", () => {
    // 234567m234t34b55b draws 2b: complete. Throwing 5b leaves a 5b 単騎.
    const s = onTurn(table({ 1: "234567m234t34b55b" }), 1, "2b");
    expect(canSelfDraw(s, 1)).toBe(true);
    expect(riichiDiscards(s, 1).some((x) => x.suit === "b" && x.rank === 5)).toBe(true);
  });

  it("リーチ on a wait all in sight in the ponds (空聴) - still tenpai, as the draw counts it", () => {
    // 68t waits on 7t alone; all four 7t are thrown.
    const s = onTurn(table({ 1: "234567m68t234b55b" }), 1, "1z");
    s.players[0].discards = [t("7t"), t("7t")];
    s.players[2].discards = [t("7t")];
    s.players[3].discards = [t("7t")];
    expect(riichiDiscards(s, 1).some((x) => x.suit === "z" && x.rank === 1)).toBe(true);
  });

  it("no fifth kong once four are made (one player's four)", () => {
    const s = onTurn(table({ 1: "1111m234567m55b" }), 1, "7z");
    s.players[0].melds = ["2z", "3z", "4z", "5z"].map((k) => ({ kind: "kong" as const, tiles: parseHand(k + k + k + k), concealed: true, from: null }));
    expect(kongOptions(s.players[1], s.phase, s)).toEqual([]);
    expect(() => applyTurnMove(s, { kind: "concealedKong", tile: t("1m") })).toThrow();
    const claim = onDiscard(table({ 1: "111m234567m55b6z" }), 0, "1m");
    claim.players[0].melds = s.players[0].melds;
    expect(claimOptions(claim, 1).some((c) => c.kind === "kong")).toBe(false);
  });
});

describe("JP as Tenhou plays it (checked against its rules page)", () => {
  const junk = "1357m1357t1357b7z";

  it("国士無双 can't rob a concealed kong", () => {
    const s = onTurn(table({ 0: junk, 1: "9m19t19b12345677z", 2: "1111m234t567b89b5z", 3: junk }), 2, "6z");
    const k = applyTurnMove(s, { kind: "concealedKong", tile: t("1m") });
    expect(k.phase.kind).toBe("turn");
  });

  it("喰い替え: no 吃 that would leave only barred tiles to throw", () => {
    const melds = ["2z", "3z", "4z"].map((x) => ({ kind: "triplet" as const, tiles: parseHand(x + x + x), concealed: false, from: 0 }));
    // 4456m: 吃 7m with 56 bars 7 and 4 - and leaves 44.
    const s = onDiscard(table({ 0: junk, 1: "4456m", 2: junk, 3: junk }), 0, "7m");
    s.players[1].melds = melds;
    expect(claimOptions(s, 1).some((c) => c.kind === "chow")).toBe(false);
    // 4556m: leaves 45 - the 5 may go.
    const ok = onDiscard(table({ 0: junk, 1: "4556m", 2: junk, 3: junk }), 0, "7m");
    ok.players[1].melds = melds;
    expect(claimOptions(ok, 1).some((c) => c.kind === "chow")).toBe(true);
  });

  it("an added kong's indicator turns before the next kong's replacement draw", () => {
    const s = onTurn(table({ 0: junk, 1: "1111m2z234t56b", 2: junk, 3: junk }), 1, "9b");
    s.players[1].melds = [{ kind: "triplet", tiles: parseHand("222z"), concealed: false, from: 0 }];
    const added = applyTurnMove(s, { kind: "addedKong", tile: t("2z") });
    expect([added.dora?.shown, added.dora?.pending]).toEqual([1, 1]);
    const both = applyTurnMove(added, { kind: "concealedKong", tile: t("1m") });
    expect([both.dora?.shown, both.dora?.pending]).toEqual([3, undefined]);
  });

  it("four kongs at most, with the abortive draws off too", () => {
    const s = onTurn(table({ 1: "1111m234567m55b" }, { styleRules: { abortiveDraws: false } }), 1, "7z");
    s.players[0].melds = ["2z", "3z", "4z", "5z"].map((k) => ({ kind: "kong" as const, tiles: parseHand(k + k + k + k), concealed: true, from: null }));
    expect(kongOptions(s.players[1], s.phase, s)).toEqual([]);
  });
});

describe("JP calls: nothing barred by a call passed or a tile just thrown", () => {
  const junk = "1357m1357t1357b7z";
  it("碰 the tile you threw yourself, and one you let go by", async () => {
    const { playFeatures } = await import("./game");
    const s = onDiscard(table({ 0: junk, 1: junk, 2: "55m123456t789b1z", 3: junk }), 1, "5m");
    s.players[2].threw = t("5m");
    expect(claimOptions(s, 2)).toContainEqual({ kind: "pung" });
    const passed = onDiscard(table({ 0: junk, 1: junk, 2: "55m123456t789b1z", 3: junk }), 1, "5m");
    passed.players[2].passedPung = t("5m");
    expect(claimOptions(passed, 2)).toContainEqual({ kind: "pung" });
    // And no 嗌錯 at a JP table.
    expect(playFeatures(s).takeBack).toBe(false);
  });
});

describe("JP table manners", () => {
  const junk = "1357m1357t1357b7z";
  it("no 再諗過: a pass is final", async () => {
    const { secondChance } = await import("./game");
    const s = onDiscard(table({ 0: junk, 1: "123m456m789m11z55z", 2: "55z1357m1357t135b", 3: junk }), 0, "5z");
    expect(claimOptions(s, 1).map((c) => c.kind)).toContain("win");
    expect(secondChance(s, [null, null, { kind: "pung" }, null])).toBeNull();
  });
  it("a concealed kong is shown to the others (declared face up)", async () => {
    const { viewFor } = await import("./view");
    const s = table({ 0: junk, 1: junk, 2: "234t567b88b5z", 3: junk });
    s.players[2].melds = [{ kind: "kong", tiles: parseHand("9999m"), concealed: true, from: null }];
    const seen = viewFor(s, 0).players[2].melds[0];
    expect("hidden" in seen && seen.hidden).toBeFalsy();
  });
  it("a locked リーチ hand throws the red five it drew, not a plain one held", () => {
    const red: Tile = { ...t("5b"), red: true as const };
    const s = table({ 1: "234567m234t5b88b1z" });
    const turn: GameState = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, hand: [...p.hand, red], riichi: { state: "riichi", discard: 0, ippatsu: false } } : p)), phase: { kind: "turn", seat: 1, drawn: red, replacement: null } };
    const after = applyTurnMove(turn, { kind: "discard", tile: t("5b") });
    expect(after.players[1].discards.at(-1)?.red).toBe(true);
    expect(after.players[1].hand.some((x) => x.red)).toBe(false);
  });
});

describe("JP: no 自摸 straight after a call", () => {
  it("a 碰 that makes the hand whole throws - it isn't a 自摸 (a furiten hand can't win that way)", () => {
    const s = table({ 0: "1357m1357t1357b7z", 1: "123m456m789m22t55b" });
    s.players[1].discards = [t("5b")];
    const out = onDiscard(s, 0, "5b");
    expect(claimOptions(out, 1).map((c) => c.kind)).not.toContain("win");
    const after = resolveClaims(out, [null, { kind: "pung" }, null, null]);
    expect(after.phase.kind === "turn" && after.phase.seat).toBe(1);
    expect(canSelfDraw(after, 1)).toBe(false);
    expect(() => applyTurnMove(after, { kind: "selfDraw" })).toThrow();
  });
});

describe("JP bots: ready with no 役 but リーチ", () => {
  it("declare - every profile, even a cautious one on a one-tile wait", async () => {
    const { botTurnMoveFor, profileById } = await import("./bots");
    // 123m 789m 456t 11b 24b + 1z drawn: throw 1z for a 嵌張 3b - no 役 undeclared.
    const base = table({ 1: "123m789m456t11b24b" });
    const drawn = t("1z");
    const s: GameState = { ...base, players: base.players.map((p, i) => (i === 1 ? { ...p, hand: [...p.hand, drawn] } : p)), phase: { kind: "turn", seat: 1, drawn, replacement: null } };
    let thrown = 0;
    for (const id of ["wall", "veteran", "casual"]) {
      for (let seed = 1; seed <= 20; seed++) {
        let x = seed;
        const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
        const m = botTurnMoveFor(s, profileById(id), rng);
        if (m.kind === "discard" && m.tile.suit === "z") {
          thrown++;
          expect(m.riichi, `${id} seed ${seed}`).toBe(true);
        }
      }
    }
    expect(thrown).toBeGreaterThan(30);
  });
});

describe("JP waits as the bar shows them", () => {
  it("never count the face-down 裏ドラ, flag a wait with no 役, and count face-up indicators as seen", async () => {
    const { waitValues } = await import("./game");
    const s = table({ 0: "123567m234t5588b" });
    s.dora = { indicators: [t("8b"), t("9m")], ura: [t("4b"), t("9m")], shown: 1 };
    const riichi: GameState = { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, riichi: { state: "riichi", discard: 0, ippatsu: false } } : p)) };
    const missUra: GameState = { ...riichi, dora: { ...riichi.dora!, ura: [t("9m"), t("9m")] } };
    const fan = (g: GameState) => waitValues(g, 0).map((w) => `${w.tile.rank}${w.tile.suit}:${w.fan}`);
    expect(fan(riichi)).toEqual(fan(missUra));
    // (8b: two in hand, one the indicator - one left.)
    expect(waitValues(riichi, 0).find((w) => w.tile.rank === 8)?.left).toBe(1);
    // Undeclared and no 役 (a 么九 run, a シャンポン wait): a dama wait that can't ロン.
    expect(waitValues(s, 0).every((w) => w.noWin)).toBe(true);
    expect(waitValues(riichi, 0).some((w) => w.noWin)).toBe(false);
  });
});
