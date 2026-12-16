// Play's table in a style other than HKTW (HK, 港式): the deal, what the
// style turns off, 起糊 on every win, and the style's own scoring and money.

import { describe, expect, it } from "vitest";
import {
  gameStyle,
  applyTurnMove,
  barredClaims,
  botClaim,
  botTurnMove,
  canFlowerWin,
  canSelfDraw,
  kongOptions,
  claimOptions,
  meldsNeeded,
  newGame,
  nextHand,
  playFeatures,
  resolveClaims,
  riichiDiscards,
  shortWin,
  styleScoreWin,
  tileCensus,
  waitValues,
  type Chain,
  type Claim,
  type GameState,
} from "./game";
import { allTileKinds, analyzeDiscardChoices, parseHand, tileKey, type HandShape, type Tile } from "./mahjong";
import { botClaimFor, botThoughts, botTurnFor, inMood, profileById, rateDiscardsFor, shortOfLeastWin, specialRoutes } from "./bots";
import { DEFAULT_HK_RULES } from "./styles/hkScoring";
import { HK_ENGINE } from "./styles/hk";

// These hands reach 起糊 with 門前清, so the table here counts it with flowers in play.
const COUNTS_CONCEALED = { ...DEFAULT_HK_RULES, concealedWithFlowers: true };
const hk = (styleRules: unknown = COUNTS_CONCEALED) => newGame({ style: "hk", styleRules, swapRules: { on: true } as never, multiWin: true, fun: 3 as never });

// A seeded random, so a run of bot hands is the same every time.
function seeded(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 2 ** 32;
  };
}

// `seat` holds `hand`, with no melds or flowers, on a discard of `tile` from `from`.
function onDiscard(base: GameState, seat: number, hand: string, from: number, tile: Tile): GameState {
  const s: GameState = { ...base, players: base.players.map((p) => ({ ...p, melds: [], flowers: [] })) };
  s.players[seat] = { ...s.players[seat], hand: parseHand(hand) };
  s.players[from] = { ...s.players[from], discards: [...s.players[from].discards, tile] };
  s.phase = { kind: "claims", from, tile };
  s.firstGoAround = false;
  s.discardsMade = 8;
  return s;
}

describe("HK at Play's table", () => {
  it("plays without flowers where the table says so: 136 tiles, none set aside", () => {
    const s = newGame({ style: "hk", styleRules: { ...DEFAULT_HK_RULES, flowers: false } });
    expect(playFeatures(s).bonusTiles).toBe(false);
    expect(s.players.every((p) => p.flowers.length === 0)).toBe(true);
    expect(s.wall.every((w) => !("bonus" in w))).toBe(true);
    expect(tileCensus(s)).toEqual({ total: 136, expected: 136, off: [] });
    expect(tileCensus(hk())).toMatchObject({ total: 144, expected: 144, off: [] });
  });

  it("deals 13 each, the dealer's first draw making 14", () => {
    const s = hk();
    expect(s.style).toBe("hk");
    expect(s.phase.kind).toBe("turn");
    s.players.forEach((p, seat) => expect(p.hand.length).toBe(seat === s.dealer ? 14 : 13));
    expect(meldsNeeded(s.players[1], s)).toBe(4);
    // (And HKTW, beside it, still 16.)
    expect(newGame().players[1].hand.length).toBe(16);
  });

  it("turns off what HK doesn't play: 換牌, 叮, 神之手, the house bonuses; 截糊 by its rules", () => {
    const s = hk();
    expect(s.swapRules).toBeUndefined();
    expect(s.fun).toBeUndefined();
    expect(s.diceBonus).toBeUndefined();
    expect(s.tableBonuses ?? []).toEqual([]);
    expect(s.multiWin).toBeUndefined();
    expect(riichiDiscards(s, s.dealer)).toEqual([]);
    expect(playFeatures(s)).toMatchObject({ riichi: false, swap: false, passedWinBar: "same-tile", tableBonuses: false, luck: false, multiWin: false });
    // 一炮多響 when its rules say so.
    expect(hk({ ...COUNTS_CONCEALED, multiWin: "all" }).multiWin).toBe(true);
  });

  it("offers a win off a discard only at 起糊 or more", () => {
    const base = hk();
    // 平糊 + 門前清 + 無花 = 3番: a win at 3番起糊.
    const three = onDiscard(base, 1, "123456m789t234b5b", 3, { suit: "b", rank: 5 });
    expect(claimOptions(three, 1).map((c) => c.kind)).toContain("win");
    // At 4番起糊 the same hand isn't enough.
    const four = { ...three, styleRules: { ...COUNTS_CONCEALED, minFan: 4 } };
    expect(claimOptions(four, 1).map((c) => c.kind)).not.toContain("win");
  });

  it("shows a win under 起糊 greyed, with its 番 (shortWin) - off a discard and a 自摸", () => {
    const three = onDiscard(hk(), 1, "123456m789t234b5b", 3, { suit: "b", rank: 5 });
    expect(barredClaims(three, 1)).toEqual([]);
    expect(shortWin(three, 1)).toBeNull();
    const four = { ...three, styleRules: { ...COUNTS_CONCEALED, minFan: 4 } };
    expect(barredClaims(four, 1)).toEqual([{ kind: "win" }]);
    expect(shortWin(four, 1)?.total).toBe(3);
    // Not the discarder's own tile, nor anyone else's turn.
    expect(shortWin(four, 3)).toBeNull();
    // A 自摸 (+1番) short of 5番起糊.
    const drew: GameState = { ...four, styleRules: { ...COUNTS_CONCEALED, minFan: 5 }, phase: { kind: "turn", seat: 1, drawn: { suit: "b", rank: 5 }, replacement: null } };
    drew.players[1] = { ...drew.players[1], hand: parseHand("123456m789t234b55b") };
    expect(canSelfDraw(drew, 1)).toBe(false);
    expect(shortWin(drew, 1)?.total).toBe(4);
    // HKTW: every win's worth it - nothing short.
    const tw = onDiscard(newGame(), 1, "123456m789t234b5b1z1z1z2z", 3, { suit: "b", rank: 5 });
    expect(shortWin(tw, 1)).toBeNull();
  });

  it("scores and pays a win off a discard by HK's rules (全銃)", () => {
    const s = onDiscard(hk(), 1, "123456m789t234b5b", 3, { suit: "b", rank: 5 });
    const decisions: (Claim | null)[] = [null, { kind: "win" }, null, null];
    const after = resolveClaims(s, decisions);
    expect(after.phase.kind).toBe("over");
    if (after.phase.kind !== "over") return;
    const r = after.phase.result;
    expect(r.score).toBeNull();
    expect(r.styleScore?.total).toBe(3);
    expect(r.pairs).toEqual([]);
    // 3番 = 4 points: 全銃, the discarder pays all 16.
    expect(r.deltas).toEqual([0, 16, 0, -16]);
    expect(after.lahs ?? []).toEqual([]);
  });

  it("values waits in 番", () => {
    const s = hk();
    const base: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })) };
    base.players[1] = { ...base.players[1], hand: parseHand("123456m789t234b5b") };
    const waits = waitValues(base, 1);
    expect(waits.map((w) => `${w.tile.rank}${w.tile.suit}`)).toEqual(["2b", "5b"]);
    expect(waits.map((w) => w.fan)).toEqual([3, 3]);
  });

  it("plays whole hands with the bots: every win at 起糊 or more, the money summing to 0", () => {
    for (const bots of ["simple", "profiles"] as const) {
      let s = newGame({ style: "hk" });
      const random = seeded(bots === "simple" ? 7 : 11);
      let wins = 0;
      for (let hand = 0; hand < 16; hand++) {
        for (let step = 0; step < 600 && s.phase.kind !== "over"; step++) {
          if (s.phase.kind === "turn") {
            const move = bots === "simple" ? botTurnMove(s) : botTurnFor(s, profileById("veteran")!, random).move;
            if (move.kind === "selfDraw") expect(canSelfDraw(s, s.phase.seat)).toBe(true);
            s = applyTurnMove(s, move);
          } else if (s.phase.kind === "claims") {
            const st = s;
            const decisions = [0, 1, 2, 3].map((seat) => (bots === "simple" ? botClaim(st, seat) : botClaimFor(st, seat, profileById("veteran")!, random)));
            s = resolveClaims(s, decisions);
          } else throw new Error(`unexpected phase ${s.phase.kind}`);
        }
        expect(s.phase.kind).toBe("over");
        if (s.phase.kind !== "over") return;
        const r = s.phase.result;
        expect(r.deltas.reduce((a, b) => a + b, 0)).toBe(0);
        if (r.winner !== null) {
          wins++;
          expect(r.scoreError).toBeNull();
          expect(r.styleScore?.isWin).toBe(true);
          expect(r.styleScore!.total).toBeGreaterThanOrEqual(DEFAULT_HK_RULES.minFan);
        }
        s = nextHand(s, undefined, random);
        expect(s.style).toBe("hk");
        s.players.forEach((p, seat) => expect(p.hand.length).toBe(seat === s.dealer ? 14 : 13));
      }
      // Bots that never reach 起糊 would draw every hand.
      expect(wins).toBeGreaterThan(3);
    }
  }, 60_000);

  it("scores a 自摸 with HK's situation (no HKTW context)", () => {
    const s = hk();
    const dealer = s.dealer;
    const t: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })) };
    t.players[dealer] = { ...t.players[dealer], hand: parseHand("123456m789t234b55b") };
    t.phase = { kind: "turn", seat: dealer, drawn: { suit: "b", rank: 5 }, replacement: null };
    // The dealer's opening hand: 天糊, a limit hand.
    const score = styleScoreWin(t, dealer, null, { suit: "b", rank: 5 }, null);
    expect(score?.limit).toBe(true);
    expect(canSelfDraw(t, dealer)).toBe(true);
  });

  it("十二章包: a 自摸 with four shown sets is paid by whoever gave the fourth - but not a 槓上自摸 (槓後自摸不用包)", () => {
    const s = hk();
    const winner = (s.dealer + 1) % 4;
    const meld = (tiles: string, from: number | null) => ({ kind: "triplet" as const, tiles: parseHand(tiles), concealed: from === null, from });
    const t: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })), firstGoAround: false, discardsMade: 8 };
    const feeder = (winner + 2) % 4;
    t.players[winner] = { ...t.players[winner], hand: parseHand("11m"), melds: [meld("222m", (winner + 1) % 4), meld("555m", (winner + 3) % 4), meld("777m", (winner + 1) % 4), meld("999m", feeder)] };
    const win = (phase: GameState["phase"]) => {
      const after = applyTurnMove({ ...t, phase }, { kind: "selfDraw" });
      if (after.phase.kind !== "over") throw new Error("not over");
      return after.phase.result;
    };
    // A plain draw: the feeder pays the lot.
    const plain = win({ kind: "turn", seat: winner, drawn: { suit: "m", rank: 1 }, replacement: null });
    expect(plain.bao).toBe(feeder);
    expect(plain.baoRule).toBe("十二章包");
    expect(plain.deltas[feeder]).toBe(-plain.deltas[winner]);
    expect(plain.deltas.filter((d) => d === 0)).toHaveLength(2);
    // Off a kong's replacement: no 包 of any kind - everyone pays their own share.
    const kong = win({ kind: "turn", seat: winner, drawn: { suit: "m", rank: 1 }, replacement: "kong", chain: { kongs: 1, flowers: 0, bao: (winner + 3) % 4 } });
    expect(kong.bao ?? null).toBe(null);
    expect(kong.deltas.filter((d) => d < 0)).toHaveLength(3);
    // A bonus tile drawn since the kong: no longer 槓上, so 包 again.
    const reset = win({ kind: "turn", seat: winner, drawn: { suit: "m", rank: 1 }, replacement: "flower", chain: { kongs: 1, flowers: 1, kongRun: 0 } });
    expect(reset.bao).toBe(feeder);
  });

  it("reads two kongs in a row before a 自摸 as 槓上槓自摸", () => {
    const s = hk();
    const seat = s.dealer;
    const t: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })), firstGoAround: false, discardsMade: 8 };
    const kong = (tiles: string) => ({ kind: "kong" as const, tiles: parseHand(tiles), concealed: true, from: null });
    t.players[seat] = { ...t.players[seat], hand: parseHand("456b789b55z"), melds: [kong("1111m"), kong("2222t")] };
    const tile = { suit: "z" as const, rank: 5 };
    expect(styleScoreWin(t, seat, null, tile, { kongs: 1, flowers: 0 })?.lines.some((l) => l.id === "kong-draw")).toBe(true);
    expect(styleScoreWin(t, seat, null, tile, { kongs: 2, flowers: 0 })?.limit).toBe(true);
  });

  it("a flower drawn after a kong resets 槓上 (HKMA)", () => {
    const s = hk();
    const seat = s.dealer;
    const t: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })), firstGoAround: false, discardsMade: 8 };
    const kong = (tiles: string) => ({ kind: "kong" as const, tiles: parseHand(tiles), concealed: true, from: null });
    t.players[seat] = { ...t.players[seat], hand: parseHand("456b789b55z"), melds: [kong("1111m"), kong("2222t")] };
    const tile = { suit: "z" as const, rank: 5 };
    const ids = (c: Chain) => styleScoreWin(t, seat, null, tile, c)?.lines.map((l) => l.id) ?? [];
    // kong, then a flower off its replacement, then the win: a plain 自摸.
    expect(ids({ kongs: 1, flowers: 1, kongRun: 0 })).not.toContain("kong-draw");
    // kong, flower, kong, then the win: 槓上開花 (the second kong only).
    expect(ids({ kongs: 2, flowers: 1, kongRun: 1 })).toContain("kong-draw");
    expect(ids({ kongs: 2, flowers: 1, kongRun: 1 })).not.toContain("kong-on-kong");
    // An older chain without kongRun reads as every kong in a row.
    expect(ids({ kongs: 2, flowers: 0 })).toContain("kong-on-kong");
  });

  it("天糊 / 地糊 by the HKMA rulebook: none after the dealer's concealed kong, none for a first-draw 自摸", () => {
    const s = hk();
    const dealer = s.dealer;
    const base: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })) };
    const kong = { kind: "kong" as const, tiles: parseHand("1111m"), concealed: true, from: null };
    const ids = (t: GameState, seat: number, from: number | null, tile: Tile) => styleScoreWin(t, seat, from, tile, null)?.lines.map((l) => l.id) ?? [];
    // 天糊: the dealer's deal - not after a concealed kong.
    const heaven: GameState = { ...base, players: base.players.slice() };
    heaven.players[dealer] = { ...heaven.players[dealer], hand: parseHand("123456m789t234b55b") };
    expect(ids(heaven, dealer, null, { suit: "b", rank: 5 })).toContain("heavenly-win");
    heaven.players[dealer] = { ...heaven.players[dealer], hand: parseHand("456m789t234b55b"), melds: [kong] };
    expect(ids(heaven, dealer, null, { suit: "b", rank: 5 })).not.toContain("heavenly-win");
    // 地糊: off the dealer's first discard - not after the dealer's concealed kong.
    const other = (dealer + 1) % 4;
    const earth: GameState = { ...base, players: base.players.slice(), discardsMade: 1 };
    earth.players[other] = { ...earth.players[other], hand: parseHand("123456m789t234b55b") };
    expect(ids(earth, other, dealer, { suit: "b", rank: 5 })).toContain("earthly-win");
    earth.players[dealer] = { ...earth.players[dealer], melds: [kong] };
    expect(ids(earth, other, dealer, { suit: "b", rank: 5 })).not.toContain("earthly-win");
    // A non-dealer's 自摸 on their first draw: a plain 自摸.
    const first: GameState = { ...base, players: base.players.slice(), discardsMade: 1 };
    first.players[other] = { ...first.players[other], hand: parseHand("123456m789t234b55b") };
    const drawn = ids(first, other, null, { suit: "b", rank: 5 });
    expect(drawn).toContain("self-draw");
    expect(drawn).not.toContain("earthly-win");
  });

  describe("花糊", () => {
    const F = (kind: "flower" | "season", rank: 1 | 2 | 3 | 4) => ({ kind, rank });
    const SIX = [F("flower", 1), F("flower", 2), F("flower", 3), F("flower", 4), F("season", 1), F("season", 2)];
    // `seat` holding `flowers`, to draw next: the wall's front a bonus tile, a plain tile behind it.
    // `played`: past its first turn (false: a hand dealt `flowers`).
    function drawingFlower(flowers: { kind: "flower" | "season"; rank: 1 | 2 | 3 | 4 }[], next: { kind: "flower" | "season"; rank: 1 | 2 | 3 | 4 }, styleRules: unknown = DEFAULT_HK_RULES, played = true) {
      const s = hk(styleRules);
      const from = s.dealer;
      const seat = (from + 1) % 4;
      const t = onDiscard(s, seat, "123456m789t2b", from, { suit: "z", rank: 1 });
      t.players[seat] = { ...t.players[seat], flowers: flowers.map((f) => ({ ...f })), ...(played ? { played: true } : {}) };
      t.wall = [{ bonus: next }, { tile: { suit: "z", rank: 7 } }, ...t.wall.filter((w) => "tile" in w)];
      return { s: resolveClaims(t, [null, null, null, null]), seat };
    }

    const turnOf = (s: GameState) => (s.phase.kind === "turn" ? s.phase : null);

    it("小花糊: the bonus tile that makes 7 stops the draw - 花糊 before its replacement, 3番, no 自摸 番, paid as a 自摸", () => {
      const { s, seat } = drawingFlower(SIX, F("season", 3));
      // (Marked as having played, so it isn't a hand dealt seven.)
      expect(turnOf(s)).toMatchObject({ seat, drawn: null, flowerWin: true, owed: "back" });
      // (Nothing added to the hand: the replacement isn't drawn.)
      expect(s.players[seat].hand).toHaveLength(10);
      expect(canFlowerWin(s, seat)).toBe(true);
      // Nothing else till it's chosen: no throw, no 自摸.
      expect(canSelfDraw(s, seat)).toBe(false);
      expect(() => applyTurnMove(s, { kind: "discard", tile: s.players[seat].hand[0] })).toThrow(/花糊 or 補花/);
      expect(botTurnMove(s)).toEqual({ kind: "flowerWin" });
      expect(botTurnFor(s, profileById("veteran")).move).toEqual({ kind: "flowerWin" });
      const after = applyTurnMove(s, { kind: "flowerWin" });
      if (after.phase.kind !== "over") throw new Error("not over");
      const r = after.phase.result;
      expect(r.bonusWin).toBe(true);
      expect(r.styleScore?.lines.map((l) => l.id)).toEqual(["small-flower-win"]);
      expect(r.styleScore?.total).toBe(3);
      // 3番 = 4 points; a 自摸: each of the other three pays 8.
      expect(r.deltas[seat]).toBe(24);
      expect(r.deltas.reduce((a, b) => a + b, 0)).toBe(0);
    });

    it("大花糊: all eight, a limit hand", () => {
      const { s } = drawingFlower([...SIX, F("season", 3)], F("season", 4), DEFAULT_HK_RULES, true);
      expect(turnOf(s)?.owed).toBe("back");
      const after = applyTurnMove(s, { kind: "flowerWin" });
      if (after.phase.kind !== "over") throw new Error("not over");
      expect(after.phase.result.styleScore?.lines.map((l) => l.id)).toEqual(["big-flower-win"]);
      expect(after.phase.result.styleScore?.limit).toBe(true);
    });

    it("補花 passes it up and draws the replacement - the turn goes on as a draw", () => {
      const { s, seat } = drawingFlower(SIX, F("season", 3));
      const back = s.wall[s.wall.length - 1];
      const drew = applyTurnMove(s, { kind: "draw" });
      const t = turnOf(drew)!;
      expect(t).toMatchObject({ seat, replacement: "flower" });
      expect(t.owed).toBeUndefined();
      expect(t.flowerWin).toBeUndefined();
      expect(t.chain?.flowers).toBe(1);
      expect(canFlowerWin(drew, seat)).toBe(false);
      expect(drew.players[seat].hand).toHaveLength(s.players[seat].hand.length + 1);
      if ("tile" in back) expect(t.drawn).toEqual(back.tile);
      // 補花 only while 花糊 waits.
      expect(() => applyTurnMove(drew, { kind: "draw" })).toThrow(/補花/);
      // A replacement that's the 8th: 大花糊 open again, on that one.
      const { s: s2 } = drawingFlower(SIX, F("season", 3));
      s2.wall = [...s2.wall, { bonus: F("season", 4) }];
      const eighth = applyTurnMove(s2, { kind: "draw" });
      expect(turnOf(eighth)).toMatchObject({ drawn: null, owed: "back", flowerWin: true });
      expect(eighth.players[seat].flowers).toHaveLength(8);
    });

    it("a hand dealt seven: 花糊 instead of its first draw; drawing passes it up", () => {
      const { s, seat } = drawingFlower([...SIX, F("season", 3)], F("season", 4), DEFAULT_HK_RULES, false);
      expect(turnOf(s)).toMatchObject({ seat, drawn: null, owed: "front", flowerWin: true });
      // Nothing drawn yet: the 8th is still on the wall.
      expect(s.players[seat].flowers).toHaveLength(7);
      const won = applyTurnMove(s, { kind: "flowerWin" });
      expect(won.phase.kind === "over" && won.phase.result.styleScore?.lines.map((l) => l.id)).toEqual(["small-flower-win"]);
      // 補花 / draw: the front tile, the 8th - 大花糊 open on it.
      const drew = applyTurnMove(s, { kind: "draw" });
      expect(turnOf(drew)).toMatchObject({ owed: "back", flowerWin: true });
    });

    it("the 7th as a kong's replacement: 花糊 counts 槓上自摸", () => {
      const s = hk();
      const seat = (s.dealer + 1) % 4;
      s.players = s.players.map((p) => ({ ...p, melds: [], flowers: [] }));
      s.players[seat] = { ...s.players[seat], hand: parseHand("1111m23456m789t2b"), flowers: SIX.map((f) => ({ ...f })), played: true };
      s.wall = [...s.wall.filter((w) => "tile" in w), { bonus: F("season", 3) }];
      s.phase = { kind: "turn", seat, drawn: null, replacement: null };
      s.firstGoAround = false;
      s.discardsMade = 8;
      const konged = applyTurnMove(s, { kind: "concealedKong", tile: { suit: "m", rank: 1 } });
      expect(turnOf(konged)).toMatchObject({ owed: "back", flowerWin: true, replacement: "flower" });
      const won = applyTurnMove(konged, { kind: "flowerWin" });
      if (won.phase.kind !== "over") throw new Error("not over");
      expect(won.phase.result.styleScore?.lines.map((l) => l.id)).toEqual(expect.arrayContaining(["small-flower-win", "kong-draw"]));
    });

    it("the 7th as a kong's replacement is offered where only its 槓上 makes 起糊", () => {
      // 4番起糊: 小花糊 3 alone is short, with 槓上開花 it's 4.
      const s = hk({ ...COUNTS_CONCEALED, minFan: 4 });
      const seat = (s.dealer + 1) % 4;
      s.players = s.players.map((p) => ({ ...p, melds: [], flowers: [] }));
      s.players[seat] = { ...s.players[seat], hand: parseHand("1111m23456m789t2b"), flowers: SIX.map((f) => ({ ...f })), played: true };
      s.wall = [...s.wall.filter((w) => "tile" in w), { bonus: F("season", 3) }];
      s.phase = { kind: "turn", seat, drawn: null, replacement: null };
      s.firstGoAround = false;
      s.discardsMade = 8;
      const konged = applyTurnMove(s, { kind: "concealedKong", tile: { suit: "m", rank: 1 } });
      expect(turnOf(konged)).toMatchObject({ owed: "back", flowerWin: true });
    });

    it("not open on a draw that brings no flower, nor without flowers in play", () => {
      const noFlowers = drawingFlower(SIX, F("season", 3), { ...DEFAULT_HK_RULES, flowers: false });
      expect(canFlowerWin(noFlowers.s, noFlowers.seat)).toBe(false);
      // Already at seven before this draw, and a plain tile drawn: nothing new.
      const plain = hk();
      const p2 = onDiscard(plain, (plain.dealer + 1) % 4, "123456m789t2b", plain.dealer, { suit: "z", rank: 1 });
      p2.players[(plain.dealer + 1) % 4] = { ...p2.players[(plain.dealer + 1) % 4], flowers: [...SIX, F("season", 3)], played: true };
      p2.wall = [{ tile: { suit: "z", rank: 7 } }, ...p2.wall.filter((w) => "tile" in w)];
      expect(canFlowerWin(resolveClaims(p2, [null, null, null, null]), (plain.dealer + 1) % 4)).toBe(false);
    });
  });

  it("過水 (蘇州過後無艇搭): a passed-up win bars that tile till the seat's next draw - not other tiles", () => {
    // Seat 1 waits on 5b / 8b (a 3番 hand with 門前清 counted) and lets 5b off seat 3 go.
    const s = onDiscard(hk(), 1, "123456m789t55b67b", 3, { suit: "b", rank: 8 });
    expect(claimOptions(s, 1).map((c) => c.kind)).toContain("win");
    const passed = resolveClaims(s, [null, null, null, null]);
    expect(passed.players[1].passedWin).toEqual({ suit: "b", rank: 8 });
    expect(passed.players[1].overWater).toBeUndefined();
    // The same tile from seat 0 (next in turn): no win.
    const again: GameState = { ...passed, players: passed.players.map((p) => ({ ...p })), phase: { kind: "claims", from: 0, tile: { suit: "b", rank: 8 } } };
    expect(claimOptions(again, 1).map((c) => c.kind)).not.toContain("win");
    // The other wait still wins.
    const other: GameState = { ...again, phase: { kind: "claims", from: 0, tile: { suit: "b", rank: 5 } } };
    expect(claimOptions(other, 1).map((c) => c.kind)).toContain("win");
    // Another win passed before the next draw: both tiles stay barred, not only the last.
    const both = resolveClaims(other, [null, null, null, null]);
    const first: GameState = { ...both, players: both.players.map((p) => ({ ...p })), phase: { kind: "claims", from: 2, tile: { suit: "b", rank: 8 } } };
    expect(claimOptions(first, 1).map((c) => c.kind)).not.toContain("win");
    // Passing up a 自摸 (throwing instead) bars nothing: HKTW's 過水 isn't HK's.
    const turn: GameState = { ...passed, players: passed.players.map((p) => ({ ...p, passedWin: undefined })), phase: { kind: "turn", seat: 1, drawn: { suit: "b", rank: 8 }, replacement: null } };
    turn.players[1].hand = parseHand("123456m789t55b678b");
    const threw = applyTurnMove(turn, { kind: "discard", tile: { suit: "m", rank: 1 } });
    expect(threw.players[1].overWater).toBeUndefined();
  });

  it("a 流局 passes the deal in HK; a dealer win keeps it", () => {
    const s = hk();
    const drawn: GameState = { ...s, phase: { kind: "over", result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } } };
    expect(nextHand(drawn).dealer).toBe((s.dealer + 1) % 4);
    const won: GameState = { ...s, phase: { kind: "over", result: { winner: s.dealer, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } } };
    expect(nextHand(won).dealer).toBe(s.dealer);
    expect(nextHand(won).dealerStreak).toBe(s.dealerStreak + 1);
  });

  it("不設連莊 (HK 設定, HKMA's heats): the dealer's own win passes the deal too", () => {
    const s = hk({ ...COUNTS_CONCEALED, dealerStays: false });
    const won: GameState = { ...s, phase: { kind: "over", result: { winner: s.dealer, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } } };
    const next = nextHand(won);
    expect(next.dealer).toBe((s.dealer + 1) % 4);
    expect(next.dealerStreak).toBe(0);
    // (HKTW keeps 連莊 - it has no such 設定.)
    const tw = newGame();
    expect(nextHand({ ...tw, phase: { kind: "over", result: { winner: tw.dealer, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } } }).dealer).toBe(tw.dealer);
  });

  it("搶槓 of an added kong at an HK table: shown to the table, robbed, scored with 搶槓", () => {
    const s = hk();
    const t: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })), firstGoAround: false, discardsMade: 8 };
    t.players[0] = { ...t.players[0], hand: parseHand("1m234567t2345b"), melds: [{ kind: "triplet", tiles: parseHand("111m"), concealed: false, from: 2 }] };
    t.players[1] = { ...t.players[1], hand: parseHand("23m456789t234b55b") };
    t.phase = { kind: "turn", seat: 0, drawn: { suit: "m", rank: 1 }, replacement: null };
    const shown = applyTurnMove(t, { kind: "addedKong", tile: { suit: "m", rank: 1 } });
    expect(shown.phase.kind === "claims" && shown.phase.robKong).toBe(true);
    expect(claimOptions(shown, 1)).toEqual([{ kind: "win" }]);
    const robbed = resolveClaims(shown, [null, { kind: "win" }, null, null]);
    if (robbed.phase.kind !== "over") throw new Error("not over");
    expect(robbed.phase.result.styleScore?.lines.map((l) => l.id)).toContain("rob-kong");
  });

  it("搶槓 of a concealed kong: 十三么 only (HKMA: 暗槓不可以搶槓, 十三么除外)", () => {
    const s = hk();
    const base: GameState = { ...s, players: s.players.map((p) => ({ ...p, melds: [], flowers: [] })), firstGoAround: false, discardsMade: 8 };
    const kongTurn = (robber: string) => {
      const t: GameState = { ...base, players: base.players.map((p) => ({ ...p })) };
      t.players[0] = { ...t.players[0], hand: parseHand("1111m234567t2345b") };
      t.players[1] = { ...t.players[1], hand: parseHand(robber) };
      t.phase = { kind: "turn", seat: 0, drawn: { suit: "m", rank: 1 }, replacement: null };
      return applyTurnMove(t, { kind: "concealedKong", tile: { suit: "m", rank: 1 } });
    };
    // 十三么 waiting on 1m: shown to the table, and robbed.
    const shown = kongTurn("9m19t19b12345677z");
    expect(shown.phase.kind === "claims" && shown.phase.concealedKong).toBe(true);
    expect(claimOptions(shown, 1).map((c) => c.kind)).toEqual(["win"]);
    const robbed = resolveClaims(shown, [null, { kind: "win" }, null, null]);
    if (robbed.phase.kind !== "over") throw new Error("not over");
    expect(robbed.phase.result.winner).toBe(1);
    expect(robbed.phase.result.from).toBe(0);
    expect(robbed.phase.result.styleScore?.limit).toBe(true);
    // Passed up: the kong is made, replacement drawn.
    const made = resolveClaims(shown, [null, null, null, null]);
    expect(made.players[0].melds).toEqual([{ kind: "kong", tiles: parseHand("1111m"), concealed: true, from: null }]);
    expect(made.phase.kind === "turn" && made.phase.seat).toBe(0);
    // Any other hand waiting on 1m: no robbing a concealed kong.
    const plain = kongTurn("23m456789t234b55z");
    expect(plain.phase.kind).toBe("turn");
    expect(plain.players[0].melds).toHaveLength(1);
  });

  it("the bots know a ready hand that can't reach 起糊 is no hand", () => {
    const s = hk();
    // (Past the first go-around: no 天糊 / 地糊.)
    const base: GameState = { ...s, firstGoAround: false, discardsMade: 8, players: s.players.map((p) => ({ ...p, melds: [], flowers: [], played: true as const })) };
    const p = base.players[1];
    // 平糊 + 門前清 + 無花: 3番 off a discard - worth a win at 3番起糊.
    expect(shortOfLeastWin(base, 1, parseHand("123456m789t234b5b"), p, 0)).toBe(0);
    // At 4番起糊: only on a 自摸 - no wait to sit on, more than a step back.
    const four = { ...base, styleRules: { ...COUNTS_CONCEALED, minFan: 4 } };
    const selfOnly = shortOfLeastWin(four, 1, parseHand("123456m789t234b5b"), p, 0);
    expect(selfOnly).toBeGreaterThan(1);
    // At 6番起糊: not even a 自摸 gets there - further back still.
    const six = { ...base, styleRules: { ...COUNTS_CONCEALED, minFan: 6 } };
    expect(shortOfLeastWin(six, 1, parseHand("123456m789t234b5b"), p, 0)).toBeGreaterThan(selfOnly);
    // HKTW: any win counts.
    expect(shortOfLeastWin({ ...base, style: undefined, styleRules: undefined }, 1, parseHand("123456m789t234b5b555z"), p, 0)).toBe(0);
  });

  // Seat 1 to throw `hand`, holding `melds`, no flowers.
  const toThrow = (hand: string, melds: GameState["players"][number]["melds"] = []): GameState => {
    const s = hk();
    const base: GameState = { ...s, firstGoAround: false, discardsMade: 8, players: s.players.map((p) => ({ ...p, melds: [], flowers: [], discards: [], played: true as const })) };
    base.players[1] = { ...base.players[1], hand: parseHand(hand), melds };
    base.phase = { kind: "turn", seat: 1, drawn: base.players[1].hand[base.players[1].hand.length - 1], replacement: null };
    return base;
  };

  it("the bots build for 3番 off a discard, not a quick ready hand a 自摸 alone might pay", () => {
    // 123m called: 無花 is all it has. Throwing 9m is ready at once - on a
    // 1番 hand no one could pay. A 3t or 4t keeps 混一色 (萬 and honours).
    const s = toThrow("456789m55z34t9m", [{ kind: "run", tiles: parseHand("123m"), concealed: false, from: 0 }]);
    const best = rateDiscardsFor(s, 1, { ...profileById("veteran"), caution: 0 })[0];
    expect(["t3", "t4"]).toContain(tileKey(best.tile));
  });

  it("HK's bots play the open, pushing game: less caution and slower to fold than at HKTW", () => {
    const wall = profileById("wall");
    const atHk = inMood(wall, hk(), 1);
    expect(atHk.caution).toBeCloseTo(wall.caution * 0.45);
    expect(atHk.foldAt).toBeCloseTo(Math.min(1, wall.foldAt * 1.4));
    // HKTW: as the profile says.
    expect(inMood(wall, newGame(), 1)).toBe(wall);
  });

  it("the bots pung a value pair toward 3番, and leave a pung that only spends 門前清", () => {
    // Concealed, the hands have 無花 and 門前清 (2番); a call gives up 門前清.
    const claimOn = (hand: string, tile: string): GameState => {
      const s = toThrow(hand);
      s.players[1] = { ...s.players[1], hand: parseHand(hand) };
      s.phase = { kind: "claims", tile: parseHand(tile)[0], from: 0 };
      return s;
    };
    // A 萬 hand with a 中 pair: 碰 中 is on the way to 混一色 + 中 (4番).
    const flush = botClaimFor(claimOn("12345m789m77z5z1t", "7z"), 1, { ...profileById("veteran"), slip: 0 }, () => 0.99);
    expect(flush?.kind).toBe("pung");
    // A plain hand with a 9b pair: 碰 9b spends 門前清 for nothing.
    const plain = botClaimFor(claimOn("123m456t78b99b234m", "9b"), 1, { ...profileById("veteran"), slip: 0 }, () => 0.99);
    expect(plain).toBeNull();
  });
});

describe("HK bots: 十三么 (and 七對子) as long shots", () => {
  const long = (over: Record<string, number> = {}) => ({ ...profileById("veteran"), longShot: 1, longShotFade: 1, longShotReach: 6, ...over });
  const allLeft = () => new Map(allTileKinds().map((k) => [tileKey(k), 4]));
  // Seat 1 to throw, holding `hand` (14 tiles), nothing called.
  const onTurn = (styleRules: unknown, hand: string, mood = 0): GameState => {
    const base = hk(styleRules);
    const s: GameState = { ...base, moods: [mood, mood, mood, mood], players: base.players.map((p) => ({ ...p, melds: [], flowers: [], discards: [] })) };
    s.players[1] = { ...s.players[1], hand: parseHand(hand) };
    s.phase = { kind: "turn", seat: 1, drawn: s.players[1].hand[13], replacement: null };
    return s;
  };
  // Eleven orphan kinds, 1m doubled, and two tiles that don't belong: one from 十三么.
  const orphansOneAway = "119m19t19b12345z58m";

  it("counts HK's own 13-tile 十三么, not HKTW's 16-tile one", () => {
    const s = onTurn(COUNTS_CONCEALED, orphansOneAway);
    const routes = specialRoutes(s, 1, long(), allLeft());
    expect(routes).toMatchObject({ sixteen: false, orphans: true, pairs: false });
    // 七對子 only where the table plays it.
    expect(specialRoutes(onTurn({ ...COUNTS_CONCEALED, sevenPairs: true }, "1122m3344t5566b7z8m"), 1, long(), allLeft()).pairs).toBe(true);
  });

  it("throws toward it when it's going for it", () => {
    const best = (p: ReturnType<typeof long>) => rateDiscardsFor(onTurn(COUNTS_CONCEALED, orphansOneAway), 1, p)[0];
    const chasing = best(long());
    expect(chasing.shanten).toBe(1);
    expect(["m5", "m8"]).toContain(tileKey(chasing.tile));
    // Not going for it: the plain shape, much further off.
    expect(best(long({ longShotReach: 0 })).shanten).toBeGreaterThan(1);
  });

  it("never breaks up a ready 十三么, whatever its mood", () => {
    const ready = rateDiscardsFor(onTurn(COUNTS_CONCEALED, "119m19t19b123456z5m", 0.99), 1, long({ longShotReach: 0 }))[0];
    expect(ready.shanten).toBe(0);
    expect(tileKey(ready.tile)).toBe("m5");
  });

  it("says after the hand it was building 十三么", () => {
    const s = onTurn(COUNTS_CONCEALED, orphansOneAway);
    s.players[1] = { ...s.players[1], hand: parseHand("119m19t19b12345z5m") };
    s.phase = { kind: "over", result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } };
    const away = botThoughts(s, 1, null).find((t) => t.kind === "away");
    expect(away).toMatchObject({ away: 1, aim: "十三么" });
  });
});

describe("HK rules from the second review", () => {
  it("海底撈月 only on a 自摸 off the wall's last tile, not a discard after it", () => {
    const facts = { selfDraw: false, kongDraw: 0, kongRun: 0, flowerDraw: 0, lastTile: true, robKong: false, heavenly: "none" as const, dealerOpeningKong: false, bonusWin: false };
    expect(HK_ENGINE.builtIn).toBe(false);
    if (HK_ENGINE.builtIn) return;
    expect(HK_ENGINE.playSituation(facts).lastTile).toBe(false);
    expect(HK_ENGINE.playSituation({ ...facts, selfDraw: true }).lastTile).toBe(true);
  });

  it("a concealed kong of tiles not all held is refused - before any 十三么 is asked to rob it", () => {
    const s = hk();
    const seat = s.dealer;
    const robber = (seat + 1) % 4;
    s.players = s.players.map((p) => ({ ...p, melds: [], flowers: [] }));
    s.players[seat] = { ...s.players[seat], hand: parseHand("123456m789t2349b"), played: true };
    s.players[robber] = { ...s.players[robber], hand: parseHand("119m19t1b1234567z") };
    s.phase = { kind: "turn", seat, drawn: null, replacement: null };
    expect(() => applyTurnMove(s, { kind: "concealedKong", tile: { suit: "b", rank: 9 } })).toThrow(/暗槓/);
  });

  it("no kong straight after a 碰 in HK (HKMA rule 7); HKTW still adds the fourth at once", () => {
    const base = (g: GameState) => {
      const seat = (g.dealer + 1) % 4;
      const t = onDiscard(g, seat, g.style === "hk" ? "555z123m456t789b1m" : "555z123m456t789b1m234t", g.dealer, { suit: "z", rank: 5 });
      t.players[seat].hand.push({ suit: "z", rank: 5 });
      return { s: resolveClaims(t, t.players.map((_, i) => (i === seat ? { kind: "pung" as const } : null))), seat };
    };
    const hkDone = base(hk());
    expect(hkDone.s.phase.kind === "turn" && hkDone.s.phase.seat === hkDone.seat).toBe(true);
    expect(kongOptions(hkDone.s.players[hkDone.seat], hkDone.s.phase, hkDone.s)).toEqual([]);
    expect(() => applyTurnMove(hkDone.s, { kind: "addedKong", tile: { suit: "z", rank: 5 } })).toThrow(/上 or 碰/);
    const tw = base(newGame());
    expect(kongOptions(tw.s.players[tw.seat], tw.s.phase, tw.s)).toEqual([{ kind: "addedKong", tile: { suit: "z", rank: 5 } }]);
  });

  it("起糊 0: a 0番 win is worth recording", () => {
    expect(HK_ENGINE.minWin({ ...DEFAULT_HK_RULES, minFan: 0 })).toBe(0);
    expect(HK_ENGINE.minWin(DEFAULT_HK_RULES)).toBe(3);
  });

  it("the discard analysis takes the style's shape: HK's 十三么 at 14 tiles", () => {
    const shape: HandShape = {
      id: "hk",
      isComplete: (t, m) => HK_ENGINE.isComplete(t, m, DEFAULT_HK_RULES),
      shanten: (t, m) => HK_ENGINE.shanten(t, m, DEFAULT_HK_RULES),
      waits: (t, m) => HK_ENGINE.waits(t, m, DEFAULT_HK_RULES),
    };
    const orphans = parseHand("119m19t19b1234567z");
    expect(analyzeDiscardChoices(orphans, 4).alreadyComplete).toBe(false);
    expect(analyzeDiscardChoices(orphans, 4, [], undefined, shape).alreadyComplete).toBe(true);
    // One short of it, with a stray: throwing the stray leaves the 13-way wait.
    const near = parseHand("19m19t19b1234567z5m");
    const best = analyzeDiscardChoices(near, 4, [], undefined, shape).choices[0];
    expect(tileKey(best.discard)).toBe("m5");
    expect(best.resultingShanten).toBe(0);
    expect(best.waits).toHaveLength(13);
  });
});

describe("HK fixes from the third review", () => {
  it("a save with a style this build doesn't know plays as HKTW, not a crash", () => {
    expect(gameStyle({ style: "cn" as never })).toBe("hktw");
  });
});

describe("calling back a passed or thrown tile (HKMA: 碰 / 上 the 跟張 is legal, unless 包)", () => {
  const ON: Claim[] = [{ kind: "pung" }];
  const kinds = (cs: Claim[]) => cs.map((c) => c.kind).filter((k) => k !== "win");

  it("HK: a tile just thrown, or a pung passed up, may be called again; HKTW keeps its bar", () => {
    for (const g of [hk(), newGame()]) {
      const seat = (g.dealer + 1) % 4;
      const hand = g.style === "hk" ? "55m123t456t789b1z2z" : "55m123t456t789b1z2z3z4z5z";
      const threw = onDiscard(g, seat, hand, g.dealer, { suit: "m", rank: 5 });
      threw.players[seat] = { ...threw.players[seat], threw: { suit: "m", rank: 5 } };
      const passed = onDiscard(g, seat, hand, g.dealer, { suit: "m", rank: 5 });
      passed.players[seat] = { ...passed.players[seat], passedPung: { suit: "m", rank: 5 } };
      for (const t of [threw, passed]) {
        if (g.style === "hk") {
          expect(kinds(claimOptions(t, seat))).toEqual(["pung"]);
          expect(barredClaims(t, seat)).toEqual([]);
        } else {
          expect(kinds(claimOptions(t, seat))).toEqual([]);
          expect(barredClaims(t, seat)).toEqual(ON);
        }
      }
    }
  });

  it("HK: a run with the thrown tile's partners is fine too", () => {
    const g = hk();
    const seat = (g.dealer + 1) % 4;
    // Threw 1m from 123m: 234m off a 4m was barred in HKTW.
    const t = onDiscard(g, seat, "23m567t456t789b1z2z", g.dealer, { suit: "m", rank: 4 });
    t.players[seat] = { ...t.players[seat], threw: { suit: "m", rank: 1 } };
    expect(claimOptions(t, seat)).toContainEqual({ kind: "chow", tiles: [{ suit: "m", rank: 2 }, { suit: "m", rank: 3 }] });
  });

  it("HK: still barred where the call would make its thrower answer for 包 (十二章包, 大三元包)", () => {
    const g = hk();
    const seat = (g.dealer + 1) % 4;
    const from = g.dealer;
    const shown = (from_: number) => [
      { kind: "triplet" as const, tiles: parseHand("111t"), concealed: false, from: from_ },
      { kind: "run" as const, tiles: parseHand("123b"), concealed: false, from: from_ },
      { kind: "run" as const, tiles: parseHand("456b"), concealed: false, from: from_ },
    ];
    // Three sets shown: a 4th off `from` would be its 十二章包.
    const t = onDiscard(g, seat, "55m1z2z3z", from, { suit: "m", rank: 5 });
    t.players[seat] = { ...t.players[seat], melds: shown((from + 2) % 4), passedPung: { suit: "m", rank: 5 } };
    expect(kinds(claimOptions(t, seat))).toEqual([]);
    expect(barredClaims(t, seat)).toEqual(ON);
    // Not passed up: a plain pung, 包 or not.
    const fresh = onDiscard(g, seat, "55m1z2z3z", from, { suit: "m", rank: 5 });
    fresh.players[seat] = { ...fresh.players[seat], melds: shown((from + 2) % 4) };
    expect(kinds(claimOptions(fresh, seat))).toEqual(["pung"]);
    // Two dragon sets shown: the third off `from` would be its 大三元包.
    const d = onDiscard(g, seat, "77z123m45t", from, { suit: "z", rank: 7 });
    d.players[seat] = {
      ...d.players[seat],
      melds: [
        { kind: "triplet", tiles: parseHand("555z"), concealed: false, from: (from + 2) % 4 },
        { kind: "triplet", tiles: parseHand("666z"), concealed: false, from: (from + 3) % 4 },
      ],
      threw: { suit: "z", rank: 7 },
    };
    expect(kinds(claimOptions(d, seat))).toEqual([]);
    expect(barredClaims(d, seat)).toEqual(ON);
  });
});
