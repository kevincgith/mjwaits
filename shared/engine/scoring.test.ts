import { describe, expect, it } from "vitest";
import { scoreView } from "./view";
import { parseHand, tileKey } from "./mahjong";
import {
  checkTileCopies,
  decomposeHandAll,
  groupDeclaredTiles,
  isDealer,
  parseScoringHand,
  patternDisplayName,
  PATTERNS,
  scoreHand,
  scoreParsedHand,
  ScoringError,
  sortBonusTiles,
  type GameContext,
} from "./scoring";

const ctx = (overrides: Partial<GameContext> = {}): GameContext => ({
  seatWind: 1,
  roundWind: 1,
  selfDraw: false,
  winningTile: null,
  riichi: "none",
  instantWin: false,
  eatRiichi: false,
  earlyWin: "none",
  multiWin: "none",
  heavenlyWin: "none",
  lastTileWin: "none",
  flowerDraw: 0,
  kongDraw: 0,
  robKong: 0,
  dealerStreak: 0,
  manualVisibleTripleWin: false,
  manualVisibleExhaustedMultiWait: false,
  ...overrides,
});

describe("groupDeclaredTiles", () => {
  it("groups three consecutive triplets", () => {
    const result = groupDeclaredTiles(parseHand("111m333t222b"));
    expect(result.leftover).toEqual([]);
    expect(result.melds).toMatchObject([
      { kind: "triplet", concealed: false },
      { kind: "triplet", concealed: false },
      { kind: "triplet", concealed: false },
    ]);
  });

  it("groups a kong ahead of a triplet (checks 4-of-a-kind before 3)", () => {
    const result = groupDeclaredTiles(parseHand("1111m222t"));
    expect(result.leftover).toEqual([]);
    expect(result.melds).toMatchObject([
      { kind: "kong", concealed: false, tiles: [{ suit: "m", rank: 1 }, { suit: "m", rank: 1 }, { suit: "m", rank: 1 }, { suit: "m", rank: 1 }] },
      { kind: "triplet", concealed: false },
    ]);
  });

  it("groups an ascending run", () => {
    const result = groupDeclaredTiles(parseHand("123m"));
    expect(result.leftover).toEqual([]);
    expect(result.melds).toEqual([{ kind: "run", concealed: false, tiles: parseHand("123m") }]);
  });

  it("reads a run whose cluster wasn't detected in rank order (e.g. \"576t\" for a called 6t)", () => {
    const result = groupDeclaredTiles([{ suit: "t", rank: 5 }, { suit: "t", rank: 7 }, { suit: "t", rank: 6 }]);
    expect(result.leftover).toEqual([]);
    expect(result.melds).toEqual([{ kind: "run", concealed: false, tiles: parseHand("567t") }]);
  });

  it("does not read a cross-suit triple as a run", () => {
    const result = groupDeclaredTiles([{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "t", rank: 3 }]);
    expect(result.melds).toEqual([]);
    expect(result.leftover).toHaveLength(3);
  });

  it("bails out at the first tile that does not start a valid meld, leaving the rest as leftover", () => {
    const result = groupDeclaredTiles(parseHand("111m22t"));
    expect(result.melds).toMatchObject([{ kind: "triplet" }]);
    expect(result.leftover).toEqual(parseHand("22t"));
  });

  it("returns everything as leftover when nothing groups", () => {
    const result = groupDeclaredTiles(parseHand("19m"));
    expect(result.melds).toEqual([]);
    expect(result.leftover).toEqual(parseHand("19m"));
  });

  it("handles an empty input", () => {
    expect(groupDeclaredTiles([])).toEqual({ melds: [], leftover: [] });
  });

  it("falls back to an order-independent search when the positional read leaves leftover but the whole multiset still resolves", () => {
    // Detected left-to-right order: 1m 6m 7m 8m 4m 4m 4m 1m 1m 9m 9m 9m -
    // the positional read fails immediately (1m/6m/7m starts nothing), but
    // the tiles as a whole multiset resolve cleanly into 111m/444m/678m/999m.
    const scrambled = [1, 6, 7, 8, 4, 4, 4, 1, 1, 9, 9, 9].map((rank) => ({ suit: "m" as const, rank }));
    const result = groupDeclaredTiles(scrambled);
    expect(result.leftover).toEqual([]);
    expect(result.melds).toHaveLength(4);
    expect(result.melds.map((m) => m.kind).sort()).toEqual(["run", "triplet", "triplet", "triplet"]);
  });

  it("still reports leftover when no full decomposition exists, even out of order", () => {
    // 1m 2m 3t - genuinely irrecoverable regardless of order, not rescued
    // by the order-independent fallback.
    const result = groupDeclaredTiles([{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "t", rank: 3 }]);
    expect(result.melds).toEqual([]);
    expect(result.leftover).toHaveLength(3);
  });

  it("prefers a triplet+run reading over a kong when only the former lets everything resolve", () => {
    // Four 5m plus one 6m and one 7m, detected out of order: an all-kong
    // reading of the four 5m would strand the 6m/7m with no partner, so
    // the fallback must find the 555m triplet + 567m run reading instead.
    const scrambled = [
      { suit: "m" as const, rank: 5 },
      { suit: "m" as const, rank: 6 },
      { suit: "m" as const, rank: 7 },
      { suit: "m" as const, rank: 5 },
      { suit: "m" as const, rank: 5 },
      { suit: "m" as const, rank: 5 },
    ];
    const result = groupDeclaredTiles(scrambled);
    expect(result.leftover).toEqual([]);
    expect(result.melds.map((m) => m.kind).sort()).toEqual(["run", "triplet"]);
  });
});

describe("checkTileCopies", () => {
  // A scanned hand: 555m declared, and the concealed pair read as 55m too.
  const declared = parseScoringHand("(555m)").declaredMelds;

  it("rejects a 5th copy across declared melds and concealed tiles", () => {
    expect(() => checkTileCopies(declared, parseHand("55m123456789t11z"))).toThrow(/Too many copies of 5 Man/);
    expect(() => checkTileCopies([], Array.from({ length: 5 }, () => ({ suit: "z" as const, rank: 1 })))).toThrow(/Too many copies/);
  });

  it("allows all four copies", () => {
    expect(() => checkTileCopies(declared, parseHand("5m123456789t11z"))).not.toThrow();
  });
});

describe("parseScoringHand", () => {
  it("always returns an empty bonusTiles array (no notation syntax for them yet)", () => {
    expect(parseScoringHand("123456789m111z234t22b").bonusTiles).toEqual([]);
  });

  it("parses a fully concealed hand as all-free tiles, no declared melds", () => {
    const parsed = parseScoringHand("123456789m111z234t22b");
    expect(parsed.declaredMelds).toEqual([]);
    expect(parsed.freeTiles).toHaveLength(17);
  });

  it("parses an exposed triplet in parens", () => {
    const parsed = parseScoringHand("(111z)123456789m11t22b456m");
    expect(parsed.declaredMelds).toHaveLength(1);
    expect(parsed.declaredMelds[0]).toMatchObject({ kind: "triplet", concealed: false });
  });

  it("parses an exposed run in parens (sou)", () => {
    const parsed = parseScoringHand("(456b)111222333m11t22b");
    expect(parsed.declaredMelds).toHaveLength(1);
    expect(parsed.declaredMelds[0]).toMatchObject({ kind: "run", concealed: false });
    expect(parsed.declaredMelds[0].tiles.map((t) => t.rank)).toEqual([4, 5, 6]);
  });

  it("parses an exposed kong in parens", () => {
    const parsed = parseScoringHand("(1111z)123456789m11t22b");
    expect(parsed.declaredMelds).toHaveLength(1);
    expect(parsed.declaredMelds[0]).toMatchObject({ kind: "kong", concealed: false });
    expect(parsed.declaredMelds[0].tiles).toHaveLength(4);
  });

  it("leaves a bare 4-of-a-kind as plain free tiles - concealed-kong detection happens during decomposition, not parsing", () => {
    const parsed = parseScoringHand("1111z123456789m11t22b");
    expect(parsed.declaredMelds).toHaveLength(0);
    expect(parsed.freeTiles.filter((t) => t.suit === "z" && t.rank === 1)).toHaveLength(4);
  });

  it("parses a square-bracketed 4-of-a-kind as a declared concealed kong (暗槓)", () => {
    const parsed = parseScoringHand("[1111z]123456789m234t22b");
    expect(parsed.declaredMelds).toEqual([
      { kind: "kong", concealed: true, tiles: parseHand("1111z") },
    ]);
    expect(parsed.freeTiles).toEqual(parseHand("123456789m234t22b"));
  });

  it("rejects square brackets around anything but four of one tile", () => {
    expect(() => parseScoringHand("[111z]123456789m234t22b")).toThrow(/concealed kong/);
    expect(() => parseScoringHand("[1112z]123456789m234t22b")).toThrow(/concealed kong/);
    expect(() => parseScoringHand("[1234m]123456789m234t22b")).toThrow(/concealed kong/);
  });

  it("rejects round brackets around anything but three tiles in a meld, or four of one", () => {
    // One or two of a tile are no 碰, and five in a row no 上.
    expect(() => parseScoringHand("(1m)123456789m234t22b")).toThrow(/Invalid meld/);
    expect(() => parseScoringHand("(11m)123456789m234t22b")).toThrow(/Invalid meld/);
    expect(() => parseScoringHand("(12345m)123456789t22b")).toThrow(/Invalid meld/);
    expect(() => parseScoringHand("(11111m)123456789t22b")).toThrow(/Invalid meld/);
    expect(() => parseScoringHand("(111m)(123t)(4444b)")).not.toThrow();
  });

  it("leaves four loose copies loose - only square brackets declare a concealed kong", () => {
    const parsed = parseScoringHand("1111z123456789m234t22b");
    expect(parsed.declaredMelds).toEqual([]);
    expect(parsed.freeTiles).toHaveLength(18);
  });

  it("rejects a mismatched parenthesized meld", () => {
    expect(() => parseScoringHand("(1357z)11t22b")).toThrow();
    expect(() => parseScoringHand("(135m)11t22b")).toThrow(); // not consecutive
    expect(() => parseScoringHand("(123z)11t22b")).toThrow(); // honors have no runs
  });

  it("rejects jokers", () => {
    expect(() => parseScoringHand("jj123m")).toThrow(/[Jj]oker/);
  });

  it("rejects more than 4 copies of a kind across declared + free tiles", () => {
    expect(() => parseScoringHand("(111z)1111z11t22b")).toThrow();
  });

  it("rejects garbage input", () => {
    expect(() => parseScoringHand("123x")).toThrow();
  });
});

describe("decomposeHandAll", () => {
  it("finds the single decomposition of an unambiguous hand", () => {
    const parsed = parseScoringHand("123456789m111z234t22b");
    const results = decomposeHandAll(parsed.freeTiles, 5);
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.melds).toHaveLength(5);
      expect(r.pair).toHaveLength(2);
    }
  });

  it("finds multiple decompositions for a genuinely ambiguous hand", () => {
    // 111222333m can read as three triplets or three runs.
    const parsed = parseScoringHand("111222333m111z456b22t");
    const results = decomposeHandAll(parsed.freeTiles, 5);
    const kinds = results.map((r) => r.melds.filter((m) => m.tiles[0].suit === "m").map((m) => m.kind).sort().join(","));
    expect(new Set(kinds).size).toBeGreaterThan(1);
  });

  it("returns nothing for an incomplete/invalid shape", () => {
    // 17 tiles, but nothing anywhere forms a valid pair.
    const parsed = parseScoringHand("123456789m111z234t23b");
    const results = decomposeHandAll(parsed.freeTiles, 5);
    expect(results).toEqual([]);
  });

  it("reads a rank held all 4 copies as either a concealed kong or a triplet+run split", () => {
    // 222234t: 4 copies of 2, one 3, one 4 - valid either as a kong (222234
    // -> kong 2222 leaves 3,4 stranded, invalid) or as triplet 222 + run
    // 234 (valid) - only the latter should actually succeed here.
    const parsed = parseScoringHand("222234t123456789m22b");
    const results = decomposeHandAll(parsed.freeTiles, 5);
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      const tKinds = r.melds.filter((m) => m.tiles[0].suit === "t").map((m) => m.kind).sort();
      expect(tKinds).toEqual(["run", "triplet"]);
    }
  });

  it("reads a rank held all 4 copies as a genuine concealed kong when no run alternative exists", () => {
    // 1111z: honors have no runs, so this can only ever be a kong. 18 free
    // tiles total (the extra tile the kong itself contributes) -> 5 melds
    // (the kong + 3 m-runs + 1 t-run) + pair.
    const parsed = parseScoringHand("1111z123456789m234t22b");
    const results = decomposeHandAll(parsed.freeTiles, 5);
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.melds.some((m) => m.kind === "kong" && m.tiles[0].suit === "z")).toBe(true);
    }
  });
});

describe("scoreHand", () => {
  it("scores 無花 when the hand has no bonus tiles", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx());
    expect(result.matched.some((m) => m.pattern.id === "no-flowers")).toBe(true);
  });

  it("does not score 無花 once any bonus tile is present", () => {
    const parsed = parseScoringHand("(111z)123456789m234t22b");
    parsed.bonusTiles.push({ kind: "flower", rank: 1 });
    const result = scoreParsedHand(parsed, ctx());
    expect(result.matched.some((m) => m.pattern.id === "no-flowers")).toBe(false);
  });

  it("accounts for extra tiles from declared kongs in the completeness check", () => {
    // 2 concealed kongs (8 tiles) + 3 melds (9 tiles) + pair (2) = 19 tiles
    // total (17, plus 1 per kong).
    expect(() => scoreHand("[1111z][2222z]123456789m22b", ctx())).not.toThrow();
  });

  it("throws ScoringError on an incomplete hand", () => {
    expect(() => scoreHand("123m11t22b", ctx())).toThrow();
  });

  it("picks the max-tai decomposition when a hand is genuinely ambiguous", () => {
    // Every reading of this hand is concealed either way, so 門前清 applies
    // regardless of which decomposition wins - this just confirms scoring
    // doesn't crash or double-count across multiple candidate decompositions.
    const result = scoreHand("111222333m111z456b22t", ctx());
    expect(result.matched.filter((m) => m.pattern.id === "concealed-except-kongs")).toHaveLength(1);
  });

  it("carries bonus tiles through to the result", () => {
    const parsed = parseScoringHand("123456789m111z234t22b");
    parsed.bonusTiles.push({ kind: "flower", rank: 1 }, { kind: "season", rank: 4 });
    const result = scoreParsedHand(parsed, ctx());
    expect(result.hand.bonusTiles).toEqual([{ kind: "flower", rank: 1 }, { kind: "season", rank: 4 }]);
  });
});

function tai(result: ReturnType<typeof scoreHand>, id: string): number {
  return result.matched.find((m) => m.pattern.id === id)?.tai ?? 0;
}

describe("PATTERNS", () => {
  describe("底 (base tai)", () => {
    it("applies unconditionally to every completed hand", () => {
      expect(tai(scoreHand("123456789m111z234t22b", ctx()), "base-tai")).toBe(5);
      expect(tai(scoreHand("123m123m123t456b111z22z", ctx()), "base-tai")).toBe(5);
    });
  });

  describe("槓 (kong)", () => {
    it("scores 0 with no kong in the hand", () => {
      expect(tai(scoreHand("123456789m111z234t22b", ctx()), "kong")).toBe(0);
    });

    it("stacks 2 tai for a concealed kong", () => {
      expect(tai(scoreHand("[1111z]123456789m234t22b", ctx()), "kong")).toBe(2);
    });

    it("stacks 2 tai for an exposed kong too", () => {
      expect(tai(scoreHand("(1111z)123456789m234t22b", ctx()), "kong")).toBe(2);
    });

    it("stacks across multiple kongs regardless of concealed/exposed mix", () => {
      expect(tai(scoreHand("[1111z][2222z]123456789m22b", ctx()), "kong")).toBe(4);
    });
  });

  describe("正花 (correct-flower)", () => {
    it("stacks 2 tai per bonus tile matching the seat wind", () => {
      const parsed = parseScoringHand("123456789m111z234t22b");
      parsed.bonusTiles.push({ kind: "flower", rank: 1 }, { kind: "season", rank: 1 });
      const result = scoreParsedHand(parsed, ctx({ seatWind: 1 }));
      expect(tai(result, "correct-flower")).toBe(4);
    });

    it("doesn't count a bonus tile that doesn't match the seat wind", () => {
      const parsed = parseScoringHand("123456789m111z234t22b");
      parsed.bonusTiles.push({ kind: "flower", rank: 2 });
      const result = scoreParsedHand(parsed, ctx({ seatWind: 1 }));
      expect(tai(result, "correct-flower")).toBe(0);
    });
  });

  describe("爛花 (wrong-flower)", () => {
    it("stacks 2 tai per bonus tile that doesn't match the seat wind", () => {
      const parsed = parseScoringHand("123456789m111z234t22b");
      parsed.bonusTiles.push({ kind: "flower", rank: 2 }, { kind: "season", rank: 3 });
      const result = scoreParsedHand(parsed, ctx({ seatWind: 1 }));
      expect(tai(result, "wrong-flower")).toBe(4);
      expect(tai(result, "correct-flower")).toBe(0);
    });

    it("doesn't count a bonus tile that matches the seat wind", () => {
      const parsed = parseScoringHand("123456789m111z234t22b");
      parsed.bonusTiles.push({ kind: "flower", rank: 1 });
      const result = scoreParsedHand(parsed, ctx({ seatWind: 1 }));
      expect(tai(result, "wrong-flower")).toBe(0);
      expect(tai(result, "correct-flower")).toBe(2);
    });
  });

  describe("無字 (no-honors) / 無字花 (no-honors-no-flowers)", () => {
    const noHonorHand = "111222333m444555t22b"; // 3 melds in m, 2 in t, pair in b - no z tiles anywhere.

    it("scores only 無字花 (not 無字/無花) for an all-numbered hand with no bonus tiles", () => {
      const result = scoreHand(noHonorHand, ctx());
      expect(tai(result, "no-honors-no-flowers")).toBe(10);
      expect(tai(result, "no-honors")).toBe(0);
      expect(tai(result, "no-flowers")).toBe(0);
    });

    it("scores 無字 but not 無字花 once a bonus tile is present", () => {
      const parsed = parseScoringHand(noHonorHand);
      parsed.bonusTiles.push({ kind: "flower", rank: 1 });
      const result = scoreParsedHand(parsed, ctx());
      expect(tai(result, "no-honors")).toBe(2);
      expect(tai(result, "no-honors-no-flowers")).toBe(0);
    });

    it("scores neither once the hand has any honor tile", () => {
      const result = scoreHand("123456789m111z234t22b", ctx());
      expect(tai(result, "no-honors")).toBe(0);
      expect(tai(result, "no-honors-no-flowers")).toBe(0);
    });
  });

  describe("爛位風/正位風 (wind meld(s) vs. seat wind)", () => {
    const eastMeldHand = "(111z)123456789m234t22b"; // one wind meld: East.

    it("scores 正位風 when the wind meld matches, not 爛位風", () => {
      const result = scoreHand(eastMeldHand, ctx({ seatWind: 1 }));
      expect(tai(result, "correct-seat-wind")).toBe(2);
      expect(tai(result, "wrong-seat-wind")).toBe(0);
    });

    it("scores 爛位風 when the wind meld doesn't match, not 正位風", () => {
      const result = scoreHand(eastMeldHand, ctx({ seatWind: 2 }));
      expect(tai(result, "wrong-seat-wind")).toBe(2);
      expect(tai(result, "correct-seat-wind")).toBe(0);
    });

    it("爛位風 stacks: 2 wrong-wind melds score 4, one row each", () => {
      const c = ctx({ seatWind: 1 }); // East - neither South nor West matches.
      const result = scoreHand("(222z)(333z)123456789m44b", c);
      expect(tai(result, "wrong-seat-wind")).toBe(4);
      expect(tai(result, "correct-seat-wind")).toBe(0);
      expect(patternTiles(result, "wrong-seat-wind", c)).toEqual([
        [[{ suit: "z", rank: 2 }, { suit: "z", rank: 2 }, { suit: "z", rank: 2 }]],
        [[{ suit: "z", rank: 3 }, { suit: "z", rank: 3 }, { suit: "z", rank: 3 }]],
      ]);
    });

    it("scores neither with no wind meld at all", () => {
      const result = scoreHand("111222333m444555t22b", ctx()); // no honors anywhere
      expect(tai(result, "correct-seat-wind")).toBe(0);
      expect(tai(result, "wrong-seat-wind")).toBe(0);
    });

    it("正圈風 is always 0 tai (placeholder), regardless of round wind match", () => {
      expect(tai(scoreHand(eastMeldHand, ctx({ roundWind: 1 })), "correct-round-wind")).toBe(0);
      expect(tai(scoreHand(eastMeldHand, ctx({ roundWind: 3 })), "correct-round-wind")).toBe(0);
    });
  });

  describe("小三風/大三風 and exclusion of the single-wind patterns", () => {
    it("scores 小三風 for 2 wind melds + the spare wind as pair, excluding the singles", () => {
      const result = scoreHand("(111z)(222z)123456789m33z", ctx({ seatWind: 1, roundWind: 1 }));
      expect(tai(result, "small-three-winds")).toBe(30);
      expect(tai(result, "correct-seat-wind")).toBe(0);
      expect(tai(result, "wrong-seat-wind")).toBe(0);
    });

    it("does not score 小三風 when the pair isn't the spare wind", () => {
      const result = scoreHand("(111z)(222z)123456789m22b", ctx());
      expect(tai(result, "small-three-winds")).toBe(0);
    });

    it("scores 大三風 for 3 wind melds, excluding 小三風 and the singles", () => {
      const result = scoreHand("(111z)(222z)(333z)123456t22b", ctx({ seatWind: 1, roundWind: 1 }));
      expect(tai(result, "big-three-winds")).toBe(60);
      expect(tai(result, "small-three-winds")).toBe(0);
      expect(tai(result, "correct-seat-wind")).toBe(0);
      expect(tai(result, "wrong-seat-wind")).toBe(0);
    });

    it("breaks 大三風/小三風 down sorted 1z/2z/3z(/4z), not declared-first-then-concealed order", () => {
      // Declared 3z sits first in hand.melds, with 1z/2z concealed after -
      // the breakdown must still read East, South, West.
      const big = scoreHand("(333z)111z222z456m789t22b", ctx());
      const bigPattern = PATTERNS.find((p) => p.id === "big-three-winds")!;
      expect(bigPattern.tiles!(big.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
        "1z1z1z",
        "2z2z2z",
        "3z3z3z",
      ]);

      const small = scoreHand("(333z)111z44z456m789t123b", ctx());
      const smallPattern = PATTERNS.find((p) => p.id === "small-three-winds")!;
      expect(smallPattern.tiles!(small.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
        "1z1z1z",
        "3z3z3z",
        "4z4z",
      ]);
    });
  });

  describe("小四喜/大四喜 and exclusion of the smaller wind patterns", () => {
    it("scores 小四喜 for 3 wind melds + the 4th as pair, excluding everything smaller", () => {
      const result = scoreHand("(111z)(222z)(333z)123456t44z", ctx({ seatWind: 1, roundWind: 1 }));
      expect(tai(result, "small-four-winds")).toBe(120);
      expect(tai(result, "big-three-winds")).toBe(0);
      expect(tai(result, "small-three-winds")).toBe(0);
      expect(tai(result, "correct-seat-wind")).toBe(0);
    });

    it("scores 大四喜 for all 4 wind melds, excluding everything smaller", () => {
      const result = scoreHand("(111z)(222z)(333z)(444z)123b22t", ctx({ seatWind: 1, roundWind: 1 }));
      expect(tai(result, "big-four-winds")).toBe(160);
      expect(tai(result, "small-four-winds")).toBe(0);
      expect(tai(result, "big-three-winds")).toBe(0);
      expect(tai(result, "small-three-winds")).toBe(0);
      expect(tai(result, "correct-seat-wind")).toBe(0);
    });

    it("breaks 大四喜/小四喜 down sorted 1z/2z/3z/4z, not declared-first-then-concealed order", () => {
      const big = scoreHand("(333z)111z222z444z678m55m", ctx());
      const bigPattern = PATTERNS.find((p) => p.id === "big-four-winds")!;
      expect(bigPattern.tiles!(big.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
        "1z1z1z",
        "2z2z2z",
        "3z3z3z",
        "4z4z4z",
      ]);

      const small = scoreHand("(333z)111z222z44z456m789t", ctx());
      const smallPattern = PATTERNS.find((p) => p.id === "small-four-winds")!;
      expect(smallPattern.tiles!(small.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
        "1z1z1z",
        "2z2z2z",
        "3z3z3z",
        "4z4z",
      ]);
    });
  });

  describe("三元牌/小三元/大三元 and their exclusions", () => {
    it("stacks 三元牌 2 tai per dragon meld when the pair isn't the spare dragon", () => {
      const result = scoreHand("(555z)(666z)123456789m22b", ctx());
      expect(tai(result, "dragon-tile")).toBe(4);
      expect(tai(result, "small-three-dragons")).toBe(0);
    });

    it("scores 小三元 for 2 dragon melds + the spare dragon as pair, excluding 三元牌", () => {
      const result = scoreHand("(555z)(666z)123456789m77z", ctx());
      expect(tai(result, "small-three-dragons")).toBe(40);
      expect(tai(result, "dragon-tile")).toBe(0);
    });

    it("scores 大三元 for all 3 dragon melds, excluding 三元牌 and 小三元", () => {
      const result = scoreHand("(555z)(666z)(777z)123456t22b", ctx());
      expect(tai(result, "big-three-dragons")).toBe(80);
      expect(tai(result, "small-three-dragons")).toBe(0);
      expect(tai(result, "dragon-tile")).toBe(0);
    });

    it("breaks 大三元/小三元 down sorted 5z/6z/7z, not declared-first-then-concealed order", () => {
      const big = scoreHand("(777z)555z666z123456t22b", ctx());
      const bigPattern = PATTERNS.find((p) => p.id === "big-three-dragons")!;
      expect(bigPattern.tiles!(big.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
        "5z5z5z",
        "6z6z6z",
        "7z7z7z",
      ]);

      const small = scoreHand("(777z)555z66z123456t123b", ctx());
      const smallPattern = PATTERNS.find((p) => p.id === "small-three-dragons")!;
      expect(smallPattern.tiles!(small.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
        "5z5z5z",
        "6z6z",
        "7z7z7z",
      ]);
    });
  });

  describe("字一色 (all-honors)", () => {
    it("scores when every tile in the hand is an honor, excluding 混老頭 (which needs at least one terminal)", () => {
      const result = scoreHand("(111z)(222z)(333z)(444z)(555z)66z", ctx());
      expect(tai(result, "all-honors")).toBe(160);
      expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
    });

    it("doesn't score once any numbered-suit tile is present", () => {
      const result = scoreHand("123456789m111z234t22b", ctx());
      expect(tai(result, "all-honors")).toBe(0);
    });
  });

  describe("平胡 (all-runs) and 無字花大平胡", () => {
    // 5 runs, no triplet/kong anywhere: 123/456/789m, 123/456t, pair 22b.
    // Also happens to be no-honors-no-flowers, so it's used below for the
    // *compound* pattern - 平胡 alone needs a hand that's all-runs but
    // doesn't also qualify for that stronger pattern (see 11z pair below).
    const allRunsHand = "123456789m123456t22b";
    const allRunsHonorPairHand = "123456789m123456t11z";

    it("scores 平胡 for an all-runs hand", () => {
      expect(tai(scoreHand(allRunsHonorPairHand, ctx()), "all-runs")).toBe(5);
    });

    it("doesn't score 平胡 once any triplet/kong is present", () => {
      expect(tai(scoreHand("123456789m111z234t22b", ctx()), "all-runs")).toBe(0);
    });

    it("scores 無字花大平胡 for an all-runs, no-honors, no-flowers hand, excluding both components", () => {
      const result = scoreHand(allRunsHand, ctx());
      expect(tai(result, "all-runs-no-honors-no-flowers")).toBe(20);
      expect(tai(result, "all-runs")).toBe(0);
      expect(tai(result, "no-honors-no-flowers")).toBe(0);
    });

    it("doesn't score 無字花大平胡 when all-runs holds but the pair is an honor", () => {
      // All 5 melds are runs, but the pair itself (11z) is an honor tile -
      // fails the no-honors half without breaking all-runs.
      const result = scoreHand(allRunsHonorPairHand, ctx());
      expect(tai(result, "all-runs")).toBe(5);
      expect(tai(result, "all-runs-no-honors-no-flowers")).toBe(0);
    });

    it("doesn't score 無字花大平胡 when no-honors-no-flowers holds but a triplet is forced", () => {
      // 111m has no adjacent 2m/3m anywhere, so it can only ever decompose
      // as a triplet - no ambiguous run reading to exploit.
      const result = scoreHand("111m22m456t789t234b678b", ctx());
      expect(tai(result, "no-honors-no-flowers")).toBe(10);
      expect(tai(result, "all-runs-no-honors-no-flowers")).toBe(0);
    });
  });

  describe("缺一門 (missing-one-suit)", () => {
    it("scores when exactly 2 of the 3 numbered suits are used and there are no honors", () => {
      const result = scoreHand("123456789m234t678t55t", ctx());
      expect(tai(result, "missing-one-suit")).toBe(10);
    });

    it("doesn't score when all 3 numbered suits are used", () => {
      const result = scoreHand("123456789m234t678t22b", ctx());
      expect(tai(result, "missing-one-suit")).toBe(0);
    });

    it("doesn't score when the pair is honors, even with exactly 2 suits used", () => {
      const result = scoreHand("123123678678m777b11z", ctx());
      expect(tai(result, "missing-one-suit")).toBe(0);
    });

    it("doesn't score when an honor meld is present, even with a non-honor pair and exactly 2 suits used", () => {
      const result = scoreHand("222b444b777b66b444m111z", ctx());
      expect(tai(result, "missing-one-suit")).toBe(0);
    });
  });

  describe("缺五 (no-fives)", () => {
    it("scores when the hand has no honors and no rank-5 tile", () => {
      const result = scoreHand("123m678m123t789t678b44b", ctx());
      expect(tai(result, "no-fives")).toBe(10);
    });

    it("doesn't score once a rank-5 tile or an honor is present", () => {
      const result = scoreHand("123456789m111z234t22b", ctx());
      expect(tai(result, "no-fives")).toBe(0);
    });
  });

  describe("小五門齊/大五門齊", () => {
    it("scores 小五門齊 when all 5 categories are present but not all fully melded", () => {
      // dragon (55z) only shows up as the pair, never a dedicated meld.
      const result = scoreHand("123m456t789t678b111z55z", ctx());
      expect(tai(result, "small-five-suits")).toBe(10);
      expect(tai(result, "big-five-suits")).toBe(0);
    });

    it("scores 大五門齊 when all 5 categories each have a dedicated meld", () => {
      const result = scoreHand("123m456t678b111z555z99m", ctx());
      expect(tai(result, "big-five-suits")).toBe(15);
      expect(tai(result, "small-five-suits")).toBe(0);
    });

    it("scores neither when a category is missing entirely", () => {
      const result = scoreHand("123456789m111z234t22b", ctx()); // no dragon tile anywhere
      expect(tai(result, "small-five-suits")).toBe(0);
      expect(tai(result, "big-five-suits")).toBe(0);
    });
  });

  describe("小七門齊/大七門齊", () => {
    it("scores 小七門齊 over 小五門齊 once flower and season are both present", () => {
      const parsed = parseScoringHand("123m456t789t678b111z55z");
      parsed.bonusTiles.push({ kind: "flower", rank: 1 }, { kind: "season", rank: 1 });
      const result = scoreParsedHand(parsed, ctx());
      expect(tai(result, "small-seven-suits")).toBe(15);
      expect(tai(result, "small-five-suits")).toBe(0);
    });

    it("scores 大七門齊 over 大五門齊 once flower and season are both present", () => {
      const parsed = parseScoringHand("123m456t678b111z555z99m");
      parsed.bonusTiles.push({ kind: "flower", rank: 1 }, { kind: "season", rank: 1 });
      const result = scoreParsedHand(parsed, ctx());
      expect(tai(result, "big-seven-suits")).toBe(20);
      expect(tai(result, "big-five-suits")).toBe(0);
    });

    it("falls back to the five-suit pattern when only one of flower/season is present", () => {
      const parsed = parseScoringHand("123m456t789t678b111z55z");
      parsed.bonusTiles.push({ kind: "flower", rank: 1 });
      const result = scoreParsedHand(parsed, ctx());
      expect(tai(result, "small-seven-suits")).toBe(0);
      expect(tai(result, "small-five-suits")).toBe(10);
    });
  });

  describe("大於五/小於五", () => {
    it("scores 大於五 for an all-6-to-9 hand, excluding 缺五", () => {
      const result = scoreHand("678m789m678t789t678b99b", ctx());
      expect(tai(result, "greater-than-five")).toBe(40);
      expect(tai(result, "no-fives")).toBe(0);
    });

    it("scores 小於五 for an all-1-to-4 hand, excluding 缺五", () => {
      const result = scoreHand("123m234m123t234t123b44b", ctx());
      expect(tai(result, "less-than-five")).toBe(40);
      expect(tai(result, "no-fives")).toBe(0);
    });

    it("scores plain 缺五 for a no-honors no-fives hand outside both ranges", () => {
      const result = scoreHand("123m678m123t789t678b44b", ctx());
      expect(tai(result, "no-fives")).toBe(10);
      expect(tai(result, "greater-than-five")).toBe(0);
      expect(tai(result, "less-than-five")).toBe(0);
    });
  });
});

describe("PATTERNS: 明/暗 (open/concealed) via the winning tile", () => {
  // A single concealed pure straight in m, padded with an unrelated pair.
  const straightHand = "123456789m234t567t22b";

  it("is 暗清龍 with no winning tile recorded", () => {
    const result = scoreHand(straightHand, ctx());
    expect(tai(result, "pure-straight-hidden")).toBe(20);
    expect(tai(result, "pure-straight-open")).toBe(0);
  });

  it("becomes 明清龍 when the winning tile is part of the straight and wasn't self-drawn", () => {
    const result = scoreHand(straightHand, ctx({ winningTile: { suit: "m", rank: 8 }, selfDraw: false }));
    expect(tai(result, "pure-straight-open")).toBe(10);
    expect(tai(result, "pure-straight-hidden")).toBe(0);
  });

  it("stays 暗清龍 when the winning tile is part of the straight but WAS self-drawn", () => {
    const result = scoreHand(straightHand, ctx({ winningTile: { suit: "m", rank: 8 }, selfDraw: true }));
    expect(tai(result, "pure-straight-hidden")).toBe(20);
    expect(tai(result, "pure-straight-open")).toBe(0);
  });

  it("stays 暗清龍 when the winning tile doesn't belong to any meld in the straight", () => {
    const result = scoreHand(straightHand, ctx({ winningTile: { suit: "t", rank: 5 }, selfDraw: false }));
    expect(tai(result, "pure-straight-hidden")).toBe(20);
    expect(tai(result, "pure-straight-open")).toBe(0);
  });
});

describe("PATTERNS: 斷么 (all-simples)", () => {
  it("scores when every tile is ranked 2-8", () => {
    expect(tai(scoreHand("234m567m234t567t234b66b", ctx()), "all-simples")).toBe(10);
  });

  it("doesn't score once a terminal or honor is present", () => {
    expect(tai(scoreHand("123456789m111z234t22b", ctx()), "all-simples")).toBe(0);
  });
});

describe("PATTERNS: 對對胡/坎坎胡 and the 暗刻 chain", () => {
  // 5 concealed triplets (non-adjacent ranks, so no run reading is possible),
  // all in one suit for simplicity, pair in a different suit.
  const fiveHiddenTriplets = "111m333m555m777m999m22t";

  it("對對胡 scores for all-triplet/kong hands, not for hands with a run", () => {
    expect(tai(scoreHand("111m333m555m777t99t999b", ctx()), "all-triplets")).toBe(40);
    expect(tai(scoreHand("123456789m111z234t22b", ctx()), "all-triplets")).toBe(0);
  });

  it("坎坎胡 requires self-draw, excluding 對對胡 and the whole 暗刻 chain", () => {
    const result = scoreHand(fiveHiddenTriplets, ctx({ selfDraw: true }));
    expect(tai(result, "five-concealed-triplets")).toBe(160);
    expect(tai(result, "all-triplets")).toBe(0);
    expect(tai(result, "two-hidden-triplets")).toBe(0);
    expect(tai(result, "three-hidden-triplets")).toBe(0);
    expect(tai(result, "four-hidden-triplets")).toBe(0);
    expect(tai(result, "five-hidden-triplets")).toBe(0);
  });

  it("without self-draw, 坎坎胡 doesn't fire but 對對胡/五暗刻 still do", () => {
    const result = scoreHand(fiveHiddenTriplets, ctx({ selfDraw: false }));
    expect(tai(result, "five-concealed-triplets")).toBe(0);
    expect(tai(result, "all-triplets")).toBe(40);
    expect(tai(result, "five-hidden-triplets")).toBe(80);
  });

  it("a kong disqualifies 坎坎胡 even with self-draw, but still counts toward 五暗刻", () => {
    const result = scoreHand("[1111m]999m456t789t234b22b", ctx({ selfDraw: true }));
    expect(tai(result, "five-concealed-triplets")).toBe(0);
  });

  it("counts exactly 2/3/4 concealed triplets at the right tiers", () => {
    const two = scoreHand("111m333m456t789t234b22b", ctx());
    expect(tai(two, "two-hidden-triplets")).toBe(5);
    expect(tai(two, "three-hidden-triplets")).toBe(0);

    const three = scoreHand("111m333m555m456t789b22b", ctx());
    expect(tai(three, "three-hidden-triplets")).toBe(15);
    expect(tai(three, "two-hidden-triplets")).toBe(0);

    const four = scoreHand("111m333m555m777m456t22t", ctx());
    expect(tai(four, "four-hidden-triplets")).toBe(30);
    expect(tai(four, "three-hidden-triplets")).toBe(0);
  });

  it("a triplet completed by a claimed (non-self-draw) winning tile doesn't count as hidden", () => {
    // Same shape as the "two" case above, but the winning tile completes
    // one of the two triplets via a claim, not a self-draw.
    const result = scoreHand("111m333m456t789t234b22b", ctx({ winningTile: { suit: "m", rank: 3 }, selfDraw: false }));
    expect(tai(result, "two-hidden-triplets")).toBe(0);
  });
});

describe("PATTERNS: 五槓子", () => {
  it("scores 240 for 5 kongs, excluding 槓/四暗刻/五暗刻 but not 對對胡", () => {
    const result = scoreHand("[1111m][2222m][3333m][4444m][5555t]66t", ctx());
    expect(tai(result, "five-kongs")).toBe(240);
    expect(tai(result, "kong")).toBe(0);
    expect(tai(result, "four-hidden-triplets")).toBe(0);
    expect(tai(result, "five-hidden-triplets")).toBe(0);
    expect(tai(result, "all-triplets")).toBe(40);
  });
});

describe("PATTERNS: 明清龍/暗清龍 (pure straight, with duplicate instances)", () => {
  it("counts 2x 明清龍 when a whole 123-456-789-789 group is all declared", () => {
    const result = scoreHand("(123m)(456m)(789m)(789m)234t22b", ctx());
    expect(tai(result, "pure-straight-open")).toBe(20); // 2 instances x 10
    expect(tai(result, "pure-straight-hidden")).toBe(0);
  });

  it("splits into 1 暗清龍 + 1 明清龍 when only one duplicate segment is declared", () => {
    const result = scoreHand("(789m)123456789m234t22b", ctx());
    expect(tai(result, "pure-straight-hidden")).toBe(20); // 1 instance
    expect(tai(result, "pure-straight-open")).toBe(10); // 1 instance
  });

  it("counts all 4 combinations when both the low and high segments are duplicated (123m123m456m789m789m) - not just 2 paired by index", () => {
    // Every one of the 2 low copies can pair with every one of the 2 high
    // copies while still sharing the single 456m - 2x2 = 4 instances, not
    // the 2 a naive index-zip would find.
    const result = scoreHand("123m123m456m789m789m55z", ctx());
    expect(tai(result, "pure-straight-hidden")).toBe(80); // 4 instances x 20
  });

  it("only opens the ONE specific 789m copy the claimed tile actually completed, leaving the other 789m copy (and both 123m+456m+789m readings through it) genuinely hidden", () => {
    // Two identical 789m runs sharing the single 123m+456m: raw instances
    // are 123m+456m+789m(copy A) and 123m+456m+789m(copy B) - 2 in total.
    // A claimed 9m can only have completed ONE physical 789m, so exactly
    // one reading is open and the other stays fully concealed - not both,
    // as the pre-fix isMeldOpen (matching by tile kind, not identity)
    // would have marked.
    const result = scoreHand("123m456m789m789m234t22z", ctx({ winningTile: { suit: "m", rank: 9 } }));
    expect(tai(result, "pure-straight-open")).toBe(10); // 1 instance x 10
    expect(tai(result, "pure-straight-hidden")).toBe(20); // 1 instance x 20
  });
});

describe("PATTERNS: 明雜龍/暗雜龍 (mixed straight across suits)", () => {
  it("scores 暗雜龍 for a fully concealed 123m+456t+789b", () => {
    const result = scoreHand("123m234m456t567t789b99b", ctx());
    expect(tai(result, "mixed-straight-hidden")).toBe(15);
    expect(tai(result, "mixed-straight-open")).toBe(0);
  });

  it("scores 明雜龍 once one of the three segments is declared", () => {
    const result = scoreHand("(123m)234m456t567t789b99b", ctx());
    expect(tai(result, "mixed-straight-open")).toBe(8);
    expect(tai(result, "mixed-straight-hidden")).toBe(0);
  });
});

describe("PATTERNS: 老少上/老少碰", () => {
  it("counts 2x 老少上 for a duplicated 123 paired with a single 789, as 2 separate rows", () => {
    const c = ctx();
    const result = scoreHand("123m123m789m456t567t22b", c);
    expect(tai(result, "old-young-run")).toBe(6); // 2 instances x 3
    expect(patternTiles(result, "old-young-run", c)).toEqual([
      [[{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }], [{ suit: "m", rank: 7 }, { suit: "m", rank: 8 }, { suit: "m", rank: 9 }]],
      [[{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }], [{ suit: "m", rank: 7 }, { suit: "m", rank: 8 }, { suit: "m", rank: 9 }]],
    ]);
  });

  it("counts all 4 combinations when both 123 and 789 are duplicated (2x2), not just 2 paired by index", () => {
    const result = scoreHand("123m123m789m789m456t22b", ctx());
    expect(tai(result, "old-young-run")).toBe(12); // 4 instances x 3
  });

  it("doesn't score 老少上 for a suit that also has the 456 segment (that's 清龍 instead)", () => {
    const result = scoreHand("123456789m234t567t22b", ctx());
    expect(tai(result, "old-young-run")).toBe(0);
    expect(tai(result, "pure-straight-hidden")).toBe(20);
  });

  it("scores 老少碰 for a rank-1 + rank-9 triplet in one suit", () => {
    const result = scoreHand("111m999m456t789t234b22b", ctx());
    expect(tai(result, "old-young-triplet")).toBe(5);
  });

  it("a kong of rank 1 or 9 counts toward 老少碰 too", () => {
    const result = scoreHand("[1111m]999m456t789t234b22b", ctx());
    expect(tai(result, "old-young-triplet")).toBe(5);
  });
});

describe("PATTERNS: 混帶X (common rank across every non-honor meld)", () => {
  it("scores when every non-honor meld shares rank 3 (the pair is exempt)", () => {
    const result = scoreHand("123234345m333b123t11z", ctx());
    expect(tai(result, "mixed-common-rank")).toBe(30);
  });

  it("doesn't score when no single rank is common to every non-honor meld", () => {
    const result = scoreHand("123456789m111z234t22b", ctx());
    expect(tai(result, "mixed-common-rank")).toBe(0);
  });

  it("an honor meld is exempt from needing the common rank too", () => {
    const result = scoreHand("123234345m333b111z33t", ctx());
    expect(tai(result, "mixed-common-rank")).toBe(30);
  });

  it("the pair must also match the shared rank, unless the pair itself is honors", () => {
    // Same shape as above, but the pair (22t) doesn't match the shared rank
    // 3 and isn't honors either.
    expect(tai(scoreHand("123234345m333b111z22t", ctx()), "mixed-common-rank")).toBe(0);
    // An honor pair is exempt even though it doesn't numerically match.
    expect(tai(scoreHand("123234345m333b111z22z", ctx()), "mixed-common-rank")).toBe(30);
  });

  it("scores when every meld is honors and only the pair is numbered - the pair sets X", () => {
    const result = scoreHand("(111z)222333444555z33m", ctx());
    expect(tai(result, "mixed-common-rank")).toBe(30);
  });

  it("still doesn't score when nothing in the hand is numbered (字一色)", () => {
    expect(tai(scoreHand("(111z)(222z)(333z)(444z)(555z)66z", ctx()), "mixed-common-rank")).toBe(0);
  });
});

describe("PATTERNS: 混帶XY (common rank pair across every non-honor meld)", () => {
  it("scores when every non-honor meld shares ranks 2 and 3, excluding 混帶X", () => {
    const result = scoreHand("123234m123t123b11122z", ctx());
    expect(tai(result, "mixed-common-rank-pair")).toBe(50);
    expect(tai(result, "mixed-common-rank")).toBe(0);
  });

  it("doesn't score when only a single rank (not a pair) is common to every meld", () => {
    const result = scoreHand("123234345m333b123t11z", ctx());
    expect(tai(result, "mixed-common-rank-pair")).toBe(0);
    expect(tai(result, "mixed-common-rank")).toBe(30);
  });

  it("doesn't score when the pair is non-honor, even if its rank matches one of the two shared ranks", () => {
    // Same shape as the first test, but the pair (22m) is a plain non-honor
    // rank-2 pair - it numerically matches one of the shared ranks (2, 3),
    // but a pair can only ever hold one rank, never "both 2 and 3" the way
    // a meld does, so unlike 混帶X it can't be exempted this way - only an
    // honor pair is exempt here.
    const result = scoreHand("123m234m123t123b111z22m", ctx());
    expect(tai(result, "mixed-common-rank-pair")).toBe(0);
  });
});

describe("PATTERNS: 混帶XYZ (common rank triple across every non-honor meld)", () => {
  it("scores when every non-honor meld shares ranks 1, 2, and 3, excluding 混帶XY", () => {
    const result = scoreHand("123m123b123m11122233z", ctx());
    expect(tai(result, "mixed-common-rank-triple")).toBe(60);
    expect(tai(result, "mixed-common-rank-pair")).toBe(0);
    expect(tai(result, "mixed-common-rank")).toBe(0);
  });

  it("still counts with only a single non-honor meld - a run trivially shares its own 3 ranks", () => {
    const result = scoreHand("111z222z555z666z123m33z", ctx());
    expect(tai(result, "mixed-common-rank-triple")).toBe(60);
  });

  it("a lone triplet/kong never qualifies (only 1 distinct rank, never 3)", () => {
    const result = scoreHand("111z222z555z666z333t22b", ctx());
    expect(tai(result, "mixed-common-rank-triple")).toBe(0);
  });

  it("doesn't score when the pair is non-honor, even if its rank matches one of the three shared ranks", () => {
    // Every non-honor meld shares ranks 1, 2, 3, but the pair (11b) is a
    // plain non-honor rank-1 pair - can only ever hold one rank, never all
    // 3, so only an honor pair is exempt here (same reasoning as 混帶XY).
    const result = scoreHand("123m123b123m123t111z11b", ctx());
    expect(tai(result, "mixed-common-rank-triple")).toBe(0);
  });
});

describe("PATTERNS: 全帶X (common rank across every meld and the pair, no honors)", () => {
  it("scores when every meld and the pair all share rank 2 - 222234t splits as triplet+run, not a kong - excluding 混帶X", () => {
    const result = scoreHand("123234m222234t123b22b", ctx());
    expect(tai(result, "pure-common-rank")).toBe(120);
    expect(tai(result, "mixed-common-rank")).toBe(0);
  });

  it("doesn't score once any honor meld or honor pair is present", () => {
    expect(tai(scoreHand("123456789m111z234t22b", ctx()), "pure-common-rank")).toBe(0);
  });
});

describe("patternDisplayName: the 帶X family shows its resolved ranks", () => {
  const displayName = (notation: string, id: string) => {
    const result = scoreHand(notation, ctx());
    const match = result.matched.find((m) => m.pattern.id === id);
    if (!match) throw new Error(`${id} didn't score`);
    return patternDisplayName(match.pattern, result.hand);
  };

  it("混帶X shows its single rank", () => {
    expect(displayName("123234345m333b123t11z", "mixed-common-rank")).toBe("混帶X(3) (Common rank across every non-honor meld)");
  });

  it("混帶XY shows both ranks", () => {
    expect(displayName("123234m123t123b11122z", "mixed-common-rank-pair")).toBe(
      "混帶XY(2,3) (Shared rank pair in every suit meld)"
    );
  });

  it("混帶XYZ shows all three ranks", () => {
    expect(displayName("123m123b123m11122233z", "mixed-common-rank-triple")).toBe(
      "混帶XYZ(1,2,3) (Shared rank triple in every suit meld)"
    );
  });

  it("全帶X shows its single rank", () => {
    expect(displayName("123234m222234t123b22b", "pure-common-rank")).toBe("全帶X(2) (Common rank across every meld and the eyes)");
  });

  it("leaves every other pattern's name alone", () => {
    const result = scoreHand("123234m222234t123b22b", ctx());
    for (const { pattern } of result.matched) {
      if (!pattern.ranks) expect(patternDisplayName(pattern, result.hand)).toBe(pattern.name);
    }
  });
});

describe("PATTERNS: 混帶么 (honor presence + terminal in every non-honor meld, and the pair)", () => {
  it("scores with an honor meld, a terminal in every non-honor meld, and a terminal pair", () => {
    const result = scoreHand("123m789m123t111z789b11b", ctx());
    expect(tai(result, "mixed-terminal")).toBe(40);
  });

  it("scores just as well with an honor pair instead of a terminal one - honor presence can come from the pair alone, no honor meld needed", () => {
    const result = scoreHand("123m789m123t789b999t22z", ctx());
    expect(tai(result, "mixed-terminal")).toBe(40);
  });

  it("doesn't score once any non-honor meld lacks a terminal", () => {
    const result = scoreHand("123m456m123t111z789b11b", ctx());
    expect(tai(result, "mixed-terminal")).toBe(0);
  });

  it("doesn't score without any honor presence, even if every meld has a terminal", () => {
    const result = scoreHand("123m789m123t789t789b11b", ctx());
    expect(tai(result, "mixed-terminal")).toBe(0);
  });

  it("doesn't score when the pair itself is neither a terminal nor honors, even with an honor meld elsewhere", () => {
    // Same shape as the first test, but the pair (22b) is a plain middle
    // rank - an unrelated honor meld (111z) existing elsewhere doesn't
    // exempt the pair from needing its own terminal-or-honor.
    const result = scoreHand("123m789m123t111z789b22b", ctx());
    expect(tai(result, "mixed-terminal")).toBe(0);
  });
});

describe("PATTERNS: 全帶么 (no honors, terminal in every meld and the pair)", () => {
  it("scores when every meld and the pair contain a terminal, no honors anywhere", () => {
    const result = scoreHand("123m789m123t789t123b99b", ctx());
    expect(tai(result, "pure-terminal")).toBe(80);
  });

  it("doesn't score once the pair itself lacks a terminal", () => {
    const result = scoreHand("123m789m123t789t123b22b", ctx());
    expect(tai(result, "pure-terminal")).toBe(0);
  });

  it("doesn't score once any honor meld or honor pair is present", () => {
    expect(tai(scoreHand("123456789m111z234t22b", ctx()), "pure-terminal")).toBe(0);
  });

  it("excludes 缺五 - a terminal in every meld and the pair structurally guarantees no fives anywhere", () => {
    const result = scoreHand("123m789m123t789b999t11b", ctx());
    expect(tai(result, "pure-terminal")).toBe(80);
    expect(tai(result, "no-fives")).toBe(0);
  });
});

describe("PATTERNS: 混老頭/清老頭 (all triplets/kongs, terminals and/or honors)", () => {
  it("scores 混老頭 for all-triplet terminal+honor tiles, excluding the 帶么 patterns", () => {
    const result = scoreHand("111m999m111z555z999t11b", ctx());
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(100);
    expect(tai(result, "mixed-terminal")).toBe(0);
    expect(tai(result, "pure-terminal")).toBe(0);
  });

  it("scores 清老頭 for all-triplet terminal-only tiles (no honors), excluding the 帶么 patterns and 混老頭", () => {
    const result = scoreHand("111m999m111t999t999b11b", ctx());
    expect(tai(result, "pure-terminal-triplets")).toBe(200);
    expect(tai(result, "mixed-terminal")).toBe(0);
    expect(tai(result, "pure-terminal")).toBe(0);
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
  });

  it("stacks with 對對胡 (not excluded)", () => {
    const result = scoreHand("111m999m111z555z999t11b", ctx());
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(100);
    expect(tai(result, "all-triplets")).toBe(40);
  });

  it("doesn't score either once any run is present", () => {
    const result = scoreHand("123m789m123t789t123b99b", ctx());
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
    expect(tai(result, "pure-terminal-triplets")).toBe(0);
  });
});

describe("PATTERNS: 明/暗四歸一 (triplet + run using all 4 copies of a rank)", () => {
  it("scores 暗四歸一 for a fully concealed triplet+run split", () => {
    const result = scoreHand("123m222m777m999b777t11z", ctx());
    expect(tai(result, "four-returns-to-one-hidden")).toBe(15);
    expect(tai(result, "four-returns-to-one-open")).toBe(0);
  });

  it("scores 明四歸一 once the triplet half is declared", () => {
    const result = scoreHand("(222m)123m777m999b777t11z", ctx());
    expect(tai(result, "four-returns-to-one-open")).toBe(5);
    expect(tai(result, "four-returns-to-one-hidden")).toBe(0);
  });
});

describe("PATTERNS: 明/暗四歸二 (pair + 2 runs using all 4 copies of a rank)", () => {
  it("scores 暗四歸二 for a fully concealed pair+2-runs split", () => {
    const result = scoreHand("123m234m22m789t789b111z", ctx());
    expect(tai(result, "four-returns-to-two-hidden")).toBe(30);
    expect(tai(result, "four-returns-to-two-open")).toBe(0);
  });

  it("is 明 when a claimed discard of X won, even read as completing the pair", () => {
    const result = scoreHand("(234m)(678m)23456666778t", ctx({ winningTile: { suit: "t", rank: 6 } }));
    expect(tai(result, "four-returns-to-two-open")).toBe(15);
    expect(tai(result, "four-returns-to-two-hidden")).toBe(0);
  });

  it("stays 暗 when the same X was self-drawn", () => {
    const result = scoreHand("(234m)(678m)23456666778t", ctx({ winningTile: { suit: "t", rank: 6 }, selfDraw: true }));
    expect(tai(result, "four-returns-to-two-hidden")).toBe(30);
    expect(tai(result, "four-returns-to-two-open")).toBe(0);
  });

  it("stays 暗 when the claimed discard sits outside the pattern (2t in 234t)", () => {
    const result = scoreHand("(234m)(678m)23456666778t", ctx({ winningTile: { suit: "t", rank: 2 } }));
    expect(tai(result, "four-returns-to-two-hidden")).toBe(30);
  });
});

describe("PATTERNS: 明/暗四歸四 (4 runs using all 4 copies of a rank)", () => {
  it("scores 暗四歸四 for 4 concealed runs all containing the same rank", () => {
    const result = scoreHand("234m234m345m456m777t99b", ctx());
    expect(tai(result, "four-returns-to-four-hidden")).toBe(60);
    expect(tai(result, "four-returns-to-four-open")).toBe(0);
  });

  it("stacks 3 instances for 4 identical runs (123m x4) - one per rank (1m/2m/3m), not capped at 1", () => {
    const result = scoreHand("123m123m123m123m456t55z", ctx());
    expect(tai(result, "four-returns-to-four-hidden")).toBe(180);
    expect(tai(result, "four-returns-to-four-open")).toBe(0);
  });
});

describe("PATTERNS: 明/暗般高 (identical sequences)", () => {
  it("scores 暗般高 once for a single pair of identical concealed runs", () => {
    const result = scoreHand("123m123m456t789t111z22b", ctx());
    expect(tai(result, "identical-sequences-hidden")).toBe(8);
    expect(tai(result, "identical-sequences-open")).toBe(0);
  });

  it("scores 明般高 once one of the two identical runs is declared", () => {
    const result = scoreHand("(123m)123m456t789t111z22b", ctx());
    expect(tai(result, "identical-sequences-open")).toBe(5);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });
});

describe("PATTERNS: 明/暗小雙般高 (pair at one end of twin sequences)", () => {
  it("scores 暗小雙般高 for 22334455m, excluding 般高", () => {
    const result = scoreHand("22334455m111z789t789b", ctx());
    expect(tai(result, "small-twin-identical-sequences-hidden")).toBe(15);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });

  it("doesn't fire at all when one of the twin runs is a declared meld - no genuine dual reading exists", () => {
    // (345m) is fixed/declared, so the concealed remainder (22345m) only
    // ever reads one way - pair 22m + run 345m - there's no alternate
    // pair-55m/run-234m reading available anywhere, since the declared
    // meld's tiles were never part of the shared, ambiguous pool. Only
    // plain 明般高 (one declared + one concealed identical run) should
    // fire here, not either 小雙般高 variant.
    const result = scoreHand("(345m)22345m111z789t789b", ctx({ winningTile: { suit: "m", rank: 2 }, selfDraw: false }));
    expect(tai(result, "small-twin-identical-sequences-open")).toBe(0);
    expect(tai(result, "small-twin-identical-sequences-hidden")).toBe(0);
    expect(tai(result, "identical-sequences-open")).toBe(5);
  });

  it("counts as 明, not 暗, when the claimed winning tile completed the pair, not either run", () => {
    // Fully concealed 22334455m, won by claiming 2m off a discard. Read as
    // pair 22m + runs 345m/345m, the winning tile completed the *pair* -
    // isMeldOpen alone would call both runs concealed (it deliberately
    // never looks at the pair), but the pair is just as much a part of
    // this pattern's own 8-tile shape as the runs are, so a claim landing
    // there still means the whole shape depended on someone else's
    // discard. Must score as 明小雙般高, not 暗小雙般高.
    const result = scoreHand("22334455m111z789t789b", ctx({ winningTile: { suit: "m", rank: 2 }, selfDraw: false }));
    expect(tai(result, "small-twin-identical-sequences-open")).toBe(10);
    expect(tai(result, "small-twin-identical-sequences-hidden")).toBe(0);
  });

  it("still counts as 暗 when that same pair-completing tile was self-drawn", () => {
    const result = scoreHand("22334455m111z789t789b", ctx({ winningTile: { suit: "m", rank: 2 }, selfDraw: true }));
    expect(tai(result, "small-twin-identical-sequences-hidden")).toBe(15);
    expect(tai(result, "small-twin-identical-sequences-open")).toBe(0);
  });
});

describe("PATTERNS: 明/暗一色三同順 (3 identical sequences)", () => {
  it("scores 暗一色三同順 for 3 concealed identical runs, excluding 般高", () => {
    // No honor meld this time (just an honor pair) - keeps the competing
    // triplet-reading's score (三/四暗刻 + 大三連刻 + 二連刻) below what the
    // run-reading scores here, so max-tai correctly picks the run reading.
    const result = scoreHand("123m123m123m456t789b22z", ctx());
    expect(tai(result, "triple-identical-sequences-hidden")).toBe(60);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });
});

describe("PATTERNS: 明/暗一色四同順 (4 identical sequences)", () => {
  it("scores 暗一色四同順 for 4 concealed identical runs, excluding 般高 and 三同順", () => {
    const result = scoreHand("123m123m123m123m456b22z", ctx());
    expect(tai(result, "quadruple-identical-sequences-hidden")).toBe(160);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
    expect(tai(result, "triple-identical-sequences-hidden")).toBe(0);
  });
});

describe("PATTERNS: 明/暗真雙般高 (2 separate identical-sequence pairs)", () => {
  it("scores 暗真雙般高 for 123123m + 678678t, excluding 般高", () => {
    const result = scoreHand("123m123m678t678t456b22z", ctx());
    expect(tai(result, "two-separate-identical-sequences-hidden")).toBe(40);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });

  it("doesn't score 暗真雙般高 for 4 identical runs of the same shape (123m x4) - that's 一色四同順, not two separate shapes", () => {
    const result = scoreHand("123m123m123m123m456t55z", ctx());
    expect(tai(result, "quadruple-identical-sequences-hidden")).toBe(160);
    expect(tai(result, "two-separate-identical-sequences-hidden")).toBe(0);
  });
});

describe("PATTERNS: 明/暗單色步步高 (3 ascending sequences, gap 1)", () => {
  it("scores 暗單色步步高 once for 123m234m345m", () => {
    const result = scoreHand("123m234m345m789t111z22b", ctx());
    expect(tai(result, "same-suit-consecutive-hidden")).toBe(30);
  });

  it("counts twice for 123m234m345m345m (the duplicate 345m reuses 123m/234m)", () => {
    const result = scoreHand("123m234m345m345m111z22b", ctx());
    expect(tai(result, "same-suit-consecutive-hidden")).toBe(60);
  });
});

describe("PATTERNS: 明/暗單色二步高 (3 sequences, gap 2)", () => {
  it("scores 暗單色二步高 once for 123m345m567m", () => {
    const result = scoreHand("123m345m567m111z789t22b", ctx());
    expect(tai(result, "same-suit-two-step-hidden")).toBe(15);
  });

  it("counts twice for 123m345m567m567m (the duplicate 567m reuses 123m/345m)", () => {
    const result = scoreHand("123m345m567m567m111z22b", ctx());
    expect(tai(result, "same-suit-two-step-hidden")).toBe(30);
  });
});

describe("PATTERNS: 二連刻 (2 consecutive triplets/kongs)", () => {
  it("scores once for 222m333m", () => {
    expect(tai(scoreHand("222m333m789t456b789b11z", ctx()), "consecutive-triplet-pair")).toBe(5);
  });

  it("still counts with a kong involved (222m3333m)", () => {
    expect(tai(scoreHand("222m[3333m]456t789t789b22b", ctx()), "consecutive-triplet-pair")).toBe(5);
  });
});

describe("PATTERNS: 小三連刻/大三連刻", () => {
  it("scores 小三連刻 for 22m333m444m (pair at the low end), excluding 二連刻", () => {
    const result = scoreHand("333m444m789t456b789b22m", ctx());
    expect(tai(result, "small-three-consecutive-triplets")).toBe(15);
    expect(tai(result, "consecutive-triplet-pair")).toBe(0);
  });

  it("scores 大三連刻 for 333m444m555m (no pair involved), excluding 二連刻", () => {
    const result = scoreHand("333m444m555m789t111z22b", ctx());
    expect(tai(result, "big-three-consecutive-triplets")).toBe(30);
    expect(tai(result, "consecutive-triplet-pair")).toBe(0);
  });

  it("stacks 3 instances of 大三連刻 for 111m222m333m444m555m - overlapping windows [1,2,3]/[2,3,4]/[3,4,5]", () => {
    const result = scoreHand("111m222m333m444m555m22z", ctx());
    expect(tai(result, "big-three-consecutive-triplets")).toBe(90); // 3 instances x 30
  });

  it("stacks 3 instances of 小三連刻 when the pair sits in the middle of 4 flanking triplets (1m/2m/4m/5m around a 3m pair)", () => {
    const result = scoreHand("111m222m444m555m33m789t", ctx());
    expect(tai(result, "small-three-consecutive-triplets")).toBe(45); // 3 instances x 15
  });

  it("still counts a genuinely separate 二連刻 pair that 大三連刻 doesn't claim - 111m222m333m (big window) + 555t666t (unrelated pair, different suit)", () => {
    const result = scoreHand("111m222m333m555t666t22b", ctx());
    expect(tai(result, "big-three-consecutive-triplets")).toBe(30); // 1 instance x 30 - only the m-suit window
    expect(tai(result, "consecutive-triplet-pair")).toBe(5); // 1 instance x 5 - 555t+666t, unrelated to the m-suit window
  });

  it("breaks 小三連刻 down sorted by rank, not pair-always-first", () => {
    // Pair 4m sits between triplets at 3m and 5m - the breakdown should
    // read 3m, 4m, 5m in order, not 4m (the pair, built first) then 3m/5m.
    const result = scoreHand("333m555m789t456b789b44m", ctx());
    const pattern = PATTERNS.find((p) => p.id === "small-three-consecutive-triplets")!;
    expect(pattern.tiles!(result.hand, ctx())[0].map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
      "3m3m3m",
      "4m4m",
      "5m5m5m",
    ]);
  });
});

describe("PATTERNS: 混一色/清一色", () => {
  it("scores 混一色 for a hand using only one numbered suit plus honors", () => {
    const result = scoreHand("123456789m111z555z22m", ctx());
    expect(tai(result, "half-flush")).toBe(40);
  });

  it("scores 清一色 for a hand using only one numbered suit and no honors, excluding 混一色", () => {
    const result = scoreHand("123456789m123m456m22m", ctx());
    expect(tai(result, "full-flush")).toBe(120);
    expect(tai(result, "half-flush")).toBe(0);
  });
});

describe("PATTERNS: 相逢/明三相逢/暗三相逢/明四相逢/暗四相逢/明五相逢/暗五相逢 (same run across suits)", () => {
  it("scores 相逢 once for 234m+234t (2 suits, same run)", () => {
    const result = scoreHand("234m234t567b789b111z22z", ctx());
    expect(tai(result, "cross-suit-same-run")).toBe(3);
  });

  it("scores 相逢 twice for 123m123m123t - the single 123t is shared (not consumed) by both 123m copies, same non-exclusive-pairing principle as combineSegments", () => {
    const result = scoreHand("123m123m123t456b789b11z", ctx());
    expect(tai(result, "cross-suit-same-run")).toBe(6); // 2 instances x 3
  });

  it("still counts a genuinely separate 相逢 pair that 暗三相逢 doesn't claim - 123m123t123b (rank-1 triple) + 789m789t (unrelated pair, different rank)", () => {
    const result = scoreHand("123m789m123t789t123b55z", ctx());
    expect(tai(result, "three-suit-same-run-hidden")).toBe(20); // the rank-1 triple only
    expect(tai(result, "cross-suit-same-run")).toBe(3); // 1 instance x 3 - 789m+789t, unrelated to the rank-1 triple
  });

  it("scores 明三相逢 for 567m+567t+567b with one run exposed, excluding 相逢", () => {
    const result = scoreHand("(567m)567t567b111z222z33z", ctx());
    expect(tai(result, "three-suit-same-run-open")).toBe(10);
    expect(tai(result, "three-suit-same-run-hidden")).toBe(0);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
  });

  it("scores 暗三相逢 for 567m+567t+567b fully concealed, excluding 相逢", () => {
    const result = scoreHand("567m567t567b111z222z33z", ctx());
    expect(tai(result, "three-suit-same-run-hidden")).toBe(20);
    expect(tai(result, "three-suit-same-run-open")).toBe(0);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
  });

  it("scores 明四相逢 for 456m456m456t456b (one suit doubled) with a run exposed, excluding the lower tiers AND 般高 (the doubled m-suit pair is also an identical-run pair)", () => {
    const result = scoreHand("(456m)456m456t456b111z22z", ctx());
    expect(tai(result, "four-suit-same-run-open")).toBe(40);
    expect(tai(result, "three-suit-same-run-open")).toBe(0);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
    expect(tai(result, "identical-sequences-open")).toBe(0);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });

  it("scores 暗四相逢 for 456m456m456t456b fully concealed, excluding the lower tiers AND 般高", () => {
    const result = scoreHand("456m456m456t456b111z22z", ctx());
    expect(tai(result, "four-suit-same-run-hidden")).toBe(80);
    expect(tai(result, "three-suit-same-run-hidden")).toBe(0);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });

  it("scores 明五相逢 for 234234m234234t234b (5 runs, 2+2+1) with a run exposed, excluding every lower tier AND 般高 (both doubled suits)", () => {
    const result = scoreHand("(234m)234m234t234t234b22z", ctx());
    expect(tai(result, "five-suit-same-run-open")).toBe(80);
    expect(tai(result, "four-suit-same-run-open")).toBe(0);
    expect(tai(result, "three-suit-same-run-open")).toBe(0);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
    expect(tai(result, "identical-sequences-open")).toBe(0);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });

  it("scores 暗五相逢 for 234234234m234t234b (5 runs, 3+1+1) fully concealed, excluding every lower tier AND 般高", () => {
    const result = scoreHand("234m234m234m234t234b22z", ctx());
    expect(tai(result, "five-suit-same-run-hidden")).toBe(160);
    expect(tai(result, "four-suit-same-run-hidden")).toBe(0);
    expect(tai(result, "three-suit-same-run-hidden")).toBe(0);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
    expect(tai(result, "identical-sequences-hidden")).toBe(0);
  });
});

describe("PATTERNS: 雙姊妹 (2 distinct 相逢 instances)", () => {
  it("scores for 123m+123b and 678t+678b (2 distinct instances, no shared meld)", () => {
    const result = scoreHand("123m123b678t678b111z22z", ctx());
    expect(tai(result, "cross-suit-same-run")).toBe(6);
    expect(tai(result, "twin-cross-suit-runs")).toBe(5);
  });

  it("doesn't score for 123m+123m+123t - the single 123t is shared (not consumed) by both 123m copies, forming 2 相逢 instances that both include it, so no 2 DISTINCT instances exist", () => {
    // Same non-exclusive-pairing principle as combineSegments (清龍/雜龍/
    // 步步高): a meld held once by one suit still pairs with every copy
    // the other suit holds, rather than being "used up" by the first
    // pairing - see crossPairs' own comment.
    const result = scoreHand("123m123m123t456b111z22z", ctx());
    expect(tai(result, "cross-suit-same-run")).toBe(6); // 2 instances x 3 - both 123m copies pair with the one 123t
    expect(tai(result, "twin-cross-suit-runs")).toBe(0); // both instances share the same 123t, so not 2 DISTINCT instances
  });
});

describe("PATTERNS: 全姊妹 (every meld is part of a 相逢)", () => {
  it("scores for 123m123m123t678b678t77z - both 123m copies pair with the shared 123t (2 instances) plus 678t+678b (1 instance) = 3, excluding 雙姊妹", () => {
    const result = scoreHand("123m123m123t678b678t77z", ctx());
    expect(tai(result, "full-cross-suit-runs")).toBe(20);
    expect(tai(result, "cross-suit-same-run")).toBe(9); // 3 instances x 3
    expect(tai(result, "twin-cross-suit-runs")).toBe(0); // excluded by 全姊妹, not because its own check is false (it is true: 678t+678b is distinct from either 123m+123t pairing)
  });

  it("scores for 345t345t345b345b345m55z, even though 相逢 itself is excluded by 暗五相逢", () => {
    const result = scoreHand("345t345t345b345b345m55z", ctx());
    expect(tai(result, "full-cross-suit-runs")).toBe(20);
    expect(tai(result, "five-suit-same-run-hidden")).toBe(160);
    expect(tai(result, "cross-suit-same-run")).toBe(0);
  });

  it("doesn't score when at least one meld has no same-start-rank partner in another suit", () => {
    const result = scoreHand("123m123m123t456b111z22z", ctx());
    expect(tai(result, "full-cross-suit-runs")).toBe(0);
  });
});

describe("PATTERNS: 樓梯 (5 runs, consecutive starting ranks, any suit)", () => {
  it("scores for 123t+234b+345t+456m+567m (starts 1-5, suits unrestricted)", () => {
    const result = scoreHand("123t234b345t456m567m77z", ctx());
    expect(tai(result, "staircase")).toBe(20);
    expect(tai(result, "all-runs")).toBe(5);
  });

  it("doesn't score when the starting ranks aren't consecutive", () => {
    const result = scoreHand("123456789m123m456m22m", ctx());
    expect(tai(result, "staircase")).toBe(0);
  });

  it("doesn't score when a triplet/kong is involved", () => {
    const result = scoreHand("123m234m345m456m111z22z", ctx());
    expect(tai(result, "staircase")).toBe(0);
  });

  it("breaks down sorted by starting rank, not by declared-first-then-suit hand.melds order", () => {
    // Declared 456b sits first in hand.melds, and the concealed melds are
    // grouped by suit (m, then t, then b) - neither order matches the
    // climb's own 3/4/5/6/7 sequence, so the breakdown must re-sort rather
    // than reading hand.melds off directly.
    const result = scoreHand("(456b)567m345t678t789b99m", ctx({ winningTile: { suit: "t", rank: 5 } }));
    expect(tai(result, "staircase")).toBe(0); // subsumed by 五步高/全碟 below
    const pattern = PATTERNS.find((p) => p.id === "rotating-staircase")!;
    const rows = pattern.tiles!(result.hand, ctx({ winningTile: { suit: "t", rank: 5 } }));
    expect(rows[0].map((group) => group.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual([
      "3t4t5t",
      "4b5b6b",
      "5m6m7m",
      "6t7t8t",
      "7b8b9b",
    ]);
  });
});

describe("PATTERNS: 五步高/全碟 (stricter 樓梯: same suit or a fixed rotation)", () => {
  it("scores for 234t345m456b567t678m (rotation t,m,b,t,m - positions 4/5 repeat 1/2), excluding 樓梯", () => {
    const result = scoreHand("234t345m456b567t678m55z", ctx());
    expect(tai(result, "rotating-staircase")).toBe(40);
    expect(tai(result, "staircase")).toBe(0);
  });

  it("doesn't score for 234t345m456b567m678t - position 4 (m) doesn't repeat position 1 (t)", () => {
    const result = scoreHand("234t345m456b567m678t55z", ctx());
    expect(tai(result, "rotating-staircase")).toBe(0);
    expect(tai(result, "staircase")).toBe(20);
  });

  it("scores when all 5 runs are the same suit, excluding 樓梯", () => {
    const result = scoreHand("123m234m345m456m567m22z", ctx());
    expect(tai(result, "rotating-staircase")).toBe(40);
    expect(tai(result, "staircase")).toBe(0);
  });
});

describe("PATTERNS: 三寶 (range restriction + all-simples + suit purity/missing-one-suit)", () => {
  it("scores via 缺五 + 斷么 + 清一色, stacking additively with all 3 constituents", () => {
    const result = scoreHand("234t234t678t678t678t33t", ctx());
    expect(tai(result, "three-treasures")).toBe(40);
    expect(tai(result, "no-fives")).toBe(10);
    expect(tai(result, "all-simples")).toBe(10);
    expect(tai(result, "full-flush")).toBe(120);
  });

  it("scores via 缺五 + 斷么 + 缺一門, stacking additively with all 3 constituents", () => {
    const result = scoreHand("234t234t678b678b678b33t", ctx());
    expect(tai(result, "three-treasures")).toBe(40);
    expect(tai(result, "no-fives")).toBe(10);
    expect(tai(result, "all-simples")).toBe(10);
    expect(tai(result, "missing-one-suit")).toBe(10);
  });

  it("doesn't score when 斷么 fails (a terminal is present), even though 缺五 and 清一色 both hold", () => {
    const result = scoreHand("123m123m678m678m678m33m", ctx());
    expect(tai(result, "three-treasures")).toBe(0);
    expect(tai(result, "no-fives")).toBe(10);
    expect(tai(result, "full-flush")).toBe(120);
  });
});

describe("PATTERNS: 兩兄弟/小三兄弟/大三兄弟 (same-rank triplet/kong across suits)", () => {
  it("scores 兩兄弟 for 555t+555b (2 suits, same rank)", () => {
    const result = scoreHand("555t555b123m456m111z22z", ctx());
    expect(tai(result, "cross-suit-same-triplet")).toBe(5);
  });

  it("scores 小三兄弟 for 33t+333m+3333b (pair at one suit, triplet/kong at the other 2), excluding 兩兄弟", () => {
    const result = scoreHand("333m[3333b]456m789t111z33t", ctx());
    expect(tai(result, "small-three-brothers")).toBe(20);
    expect(tai(result, "cross-suit-same-triplet")).toBe(0);
    expect(tai(result, "big-three-brothers")).toBe(0);
  });

  it("scores 大三兄弟 for 555m+555t+555b (no pair involved), excluding 兩兄弟", () => {
    const result = scoreHand("555m555t555b111z123b22z", ctx());
    expect(tai(result, "big-three-brothers")).toBe(40);
    expect(tai(result, "cross-suit-same-triplet")).toBe(0);
  });

  it("still counts a genuinely separate 兩兄弟 pair that 大三兄弟 doesn't claim - 111m111t111b (rank-1 triple) + 777m777b (unrelated pair, different rank)", () => {
    const result = scoreHand("111m111t111b777m777b11z", ctx());
    expect(tai(result, "big-three-brothers")).toBe(40); // the rank-1 triple only
    expect(tai(result, "cross-suit-same-triplet")).toBe(5); // 1 instance x 5 - 777m+777b, unrelated to the rank-1 triple
  });
});

describe("PATTERNS: 小三色連刻/大三色連刻 (consecutive ranks across suits)", () => {
  it("scores 小三色連刻 for 33m+444t+555b (pair at one suit, triplets at the other 2, consecutive ranks)", () => {
    const result = scoreHand("444t555b678m111z222z33m", ctx());
    expect(tai(result, "small-three-color-consecutive-triplets")).toBe(10);
  });

  it("scores 大三色連刻 for 333t+4444m+555b (no pair involved, consecutive ranks)", () => {
    const result = scoreHand("333t[4444m]555b111z678t22z", ctx());
    expect(tai(result, "big-three-color-consecutive-triplets")).toBe(20);
  });

  it("stacks 3 小三色連刻 instances (sliding the pair-anchored window) and 1 大三色連刻 instance in the same hand", () => {
    // Pair at 44b anchors 3 overlapping small windows: [2,3,4] (222m+333t),
    // [3,4,5] (333t+555m), and [4,5,6] (555m+666t) - all 3 fire since the
    // hand holds triplets at 2,3,5,6 spanning wide enough around the pair.
    // Separately, 555m+666t+777b (ranks 5,6,7, one triplet per suit, no
    // pair involved) is its own single 大三色連刻 instance.
    const result = scoreHand("222m333t44b555m666t777b", ctx({ winningTile: { suit: "b", rank: 4 } }));
    expect(tai(result, "small-three-color-consecutive-triplets")).toBe(30); // 3 instances x 10
    expect(tai(result, "big-three-color-consecutive-triplets")).toBe(20); // 1 instance x 20
  });

  it("breaks 小三色連刻 down sorted by rank, not pair-always-first - declared 4444m/777m, concealed 333b/666b/111z/55t", () => {
    // Pair 5t anchors window [4,5,6]: kong 4444m (declared, suit m) +
    // triplet 666b (suit b). The breakdown should read 4m,5t,6b in order,
    // not 5t (the pair, built first) then 4m/6b.
    const result = scoreHand("(4444m)(777m)333b666b111z55t", ctx());
    const pattern = PATTERNS.find((p) => p.id === "small-three-color-consecutive-triplets")!;
    const rows = pattern.tiles!(result.hand, ctx());
    const window456 = rows.find((row) => row.some((g) => g[0].rank === 4) && row.some((g) => g[0].rank === 6));
    expect(window456!.map((g) => g.map((t) => `${t.rank}${t.suit}`).join(""))).toEqual(["4m4m4m4m", "5t5t", "6b6b6b"]);
  });
});

describe("PATTERNS: 明/暗三色步步高 (3 suits, runs increasing by 1)", () => {
  it("scores 明三色步步高 for 456t+567m+678b with one run exposed", () => {
    const result = scoreHand("(456t)567m678b111z333z22z", ctx());
    expect(tai(result, "three-color-step-up-open")).toBe(5);
  });

  it("scores 暗三色步步高 for 234m+345t+456b fully concealed", () => {
    const result = scoreHand("234m345t456b111z333z22z", ctx());
    expect(tai(result, "three-color-step-up-hidden")).toBe(10);
    expect(tai(result, "three-color-step-up-open")).toBe(0);
  });

  it("stacks 3 instances for 123456m234567t34599b - each shifted by 1 rank, sharing the lone 345b run", () => {
    // 123m+234t+345b, 234t+345b+456m, and 345b+456m+567t all qualify.
    const result = scoreHand("123456m234567t34599b", ctx());
    expect(tai(result, "three-color-step-up-hidden")).toBe(30); // 3 instances x 10
    expect(tai(result, "three-color-step-up-open")).toBe(0);
  });

  it("only opens the ONE specific 123m run the claimed tile actually completed, leaving an identical second 123m run (and the 234t+345b+456m instance) genuinely hidden", () => {
    // Two identical 123m runs: 123m+234t+345b qualifies twice (once per
    // 123m copy), and 234t+345b+456m qualifies once more. Before this was
    // fixed, isMeldOpen marked BOTH 123m copies as open just because the
    // claimed 1m matches their kind - a single physical tile can only
    // ever have completed ONE of them, so exactly one 123m+234t+345b
    // reading is genuinely open (the one using the claimed tile) and the
    // other two readings (the second 123m copy, and 234t+345b+456m) are
    // still fully concealed.
    const result = scoreHand("123m123m456m234t345b11z", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(tai(result, "three-color-step-up-open")).toBe(5); // 1 instance x 5
    expect(tai(result, "three-color-step-up-hidden")).toBe(20); // 2 instances x 10
  });
});

describe("PATTERNS: 對碰 (shanpon: dual-pair wait completed into a triplet)", () => {
  it("scores when the winning tile completes a triplet from what was a pair - e.g. tenpai on 44m+44t", () => {
    const result = scoreHand("444m123b456b789b111z44t", ctx({ winningTile: { suit: "m", rank: 4 } }));
    expect(tai(result, "shanpon-wait")).toBe(2);
  });

  it("doesn't score when the winning tile instead completes a run", () => {
    const result = scoreHand("444m123b456b789b111z44t", ctx({ winningTile: { suit: "b", rank: 1 } }));
    expect(tai(result, "shanpon-wait")).toBe(0);
  });

  it("doesn't score when no winning tile is recorded", () => {
    const result = scoreHand("444m123b456b789b111z44t", ctx());
    expect(tai(result, "shanpon-wait")).toBe(0);
  });

  it("doesn't score off a DECLARED triplet just because the winning tile also happens to match its rank", () => {
    // Declared 888t is already a complete, exposed group - it can't be
    // what a concealed-hand 食胡 tile "completed". Without this exclusion,
    // isShanponWait would find the declared triplet's 8t and wrongly fire.
    const result = scoreHand("(888t)123m456m789t111z22b", ctx({ winningTile: { suit: "t", rank: 8 } }));
    expect(tai(result, "shanpon-wait")).toBe(0);
  });
});

describe("PATTERNS: 將眼 (pair is 2, 5, or 8 - not honors)", () => {
  it("scores when the pair is 5", () => {
    const result = scoreHand("123456789m234t678t55b", ctx());
    expect(tai(result, "middle-tile-pair")).toBe(2);
  });

  it("doesn't score when the pair's rank isn't 2, 5, or 8", () => {
    const result = scoreHand("123456789m234t678t11b", ctx());
    expect(tai(result, "middle-tile-pair")).toBe(0);
  });

  it("doesn't score when the pair is an honor tile, even at rank 2", () => {
    const result = scoreHand("123456789m234t678t22z", ctx());
    expect(tai(result, "middle-tile-pair")).toBe(0);
  });
});

describe("PATTERNS: 獨獨/假獨 (genuine vs. fake single wait)", () => {
  it("scores 假獨 for 12334m completed by 2m - looks like 13m waiting on 2m only, even though the true wait was also open to 5m", () => {
    const result = scoreHand("123m234m678t111z789b22z", ctx({ winningTile: { suit: "m", rank: 2 } }));
    expect(tai(result, "fake-single-wait")).toBe(2);
    expect(tai(result, "genuine-single-wait")).toBe(0);
  });

  it("scores 獨獨 for a genuine kanchan wait (13m waiting on 2m only, no overlapping alternate reading), excluding 假獨", () => {
    const result = scoreHand("123m456m789t111z234b22b", ctx({ winningTile: { suit: "m", rank: 2 } }));
    expect(tai(result, "genuine-single-wait")).toBe(2);
    expect(tai(result, "fake-single-wait")).toBe(0);
  });

  it("neither scores when no winning tile is recorded", () => {
    const result = scoreHand("123m234m678t111z789b22z", ctx());
    expect(tai(result, "genuine-single-wait")).toBe(0);
    expect(tai(result, "fake-single-wait")).toBe(0);
  });

  it("scores 獨獨 (not 假獨/對碰) when the winning tile matches a rank in a DECLARED meld too - declared melds must be excluded from the wait computation entirely", () => {
    // Declared 777t/888t/555t, concealed 34566789t: pre-completion
    // concealed tiles are 3456679t (removing the concealed 8t only) -
    // 3/4/5, 6/6 (pair), 7/8/9 is the only decomposition, and no other
    // tile completes it, so this is a genuine single wait on 8t. 8t also
    // happens to be the declared 888t triplet's rank, which used to make
    // preWinWaitInput remove the WRONG (declared) 8t instead, corrupting
    // the wait computation entirely.
    const result = scoreHand("(777t)(888t)(555t)34566789t", ctx({ winningTile: { suit: "t", rank: 8 } }));
    expect(tai(result, "genuine-single-wait")).toBe(2);
    expect(tai(result, "fake-single-wait")).toBe(0);
    expect(tai(result, "shanpon-wait")).toBe(0);
  });

  it("scores 假獨 for a genuine 邊張 (penchan/edge) shape - a 1-2-3 run completed by 3, or a 7-8-9 run completed by 7", () => {
    // Checked against the raw pattern score (bypassing the 獨獨-excludes-假獨
    // cascade) since these particular hands' completions are also genuinely
    // single waits on their own - see the note above isFakeSingleWait: the
    // shape itself is what's being verified here, not the end-to-end
    // interplay with 獨獨 (already covered by the kanchan tests above and
    // the 十六飛 test below).
    const low = scoreHand("123m456m789t111z789b22b", ctx({ winningTile: { suit: "m", rank: 3 } }));
    expect(PATTERNS.find((p) => p.id === "fake-single-wait")!.score(low.hand, ctx({ winningTile: { suit: "m", rank: 3 } }))).toBe(1);

    const high = scoreHand("789m456m123t111z789b22b", ctx({ winningTile: { suit: "m", rank: 7 } }));
    expect(PATTERNS.find((p) => p.id === "fake-single-wait")!.score(high.hand, ctx({ winningTile: { suit: "m", rank: 7 } }))).toBe(1);
  });

  it("doesn't treat a 2-3 waiting on 1 (or an 7-8 waiting on 9) as 邊張 - those are genuine two-sided (兩面) waits, not edge waits", () => {
    const result = scoreHand("123m456m789t111z789b22b", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(PATTERNS.find((p) => p.id === "fake-single-wait")!.score(result.hand, ctx({ winningTile: { suit: "m", rank: 1 } }))).toBe(0);
  });

  it("scores 假獨 for 單騎 (tanki): the winning tile completes the pair, but the true wait was much wider - e.g. 1112345678999m111z (nine gates) waits on all of 1m-9m, and drawing 2m specifically makes it the pair", () => {
    const result = scoreHand("11122345678999m111z", ctx({ winningTile: { suit: "m", rank: 2 } }));
    expect(tai(result, "fake-single-wait")).toBe(2);
    expect(tai(result, "genuine-single-wait")).toBe(0);
    expect(result.hand.pair).toEqual([
      { suit: "m", rank: 2 },
      { suit: "m", rank: 2 },
    ]);
  });
});

describe("PATTERNS: winning tile whose rank sits in two distinct concealed melds (345b and 456b both holding a 4b)", () => {
  it("doesn't wrongly credit 假獨 off the OTHER meld's incidental kanchan shape, and picks the higher-scoring 暗三色步步高 reading over 明", () => {
    // 456m + 234t + 234t + 345b + 456b + 11z, won by claiming 4b. Naively
    // attributing the claim to 345b (a kanchan gap, 3_5) makes 假獨 fire
    // and forces 三色步步高 (234t/345b/456m) open - but 345b was already
    // fully complete before the win under the OTHER attribution (456b
    // received the claim, completing a genuine two-sided 56b wait on 4 or
    // 7), which is neither a fake single wait at all, AND lets 步步高
    // count concealed. That reading scores higher, so it should win.
    const result = scoreHand("456m234234t345b456b11z", ctx({ winningTile: { suit: "b", rank: 4 }, selfDraw: false }));
    expect(tai(result, "fake-single-wait")).toBe(0);
    expect(tai(result, "three-color-step-up-open")).toBe(0);
    expect(tai(result, "three-color-step-up-hidden")).toBe(20);
    expect(result.total).toBe(78);
  });
});

describe("PATTERNS: 明絕 (won on a tile already declared 3 times)", () => {
  it("scores when the 食胡 tile's kind sits 3 times in a single declared triplet, and stacks with 獨獨 (also a genuine single wait)", () => {
    const result = scoreHand("(777t)(888t)(555t)34566789t", ctx({ winningTile: { suit: "t", rank: 8 } }));
    expect(tai(result, "visible-triple-win")).toBe(5);
    expect(tai(result, "genuine-single-wait")).toBe(2);
  });

  it("scores when the 3 copies are spread across 3 separate declared runs instead of one triplet - a genuine kanchan single wait on the shared rank", () => {
    const result = scoreHand("(345m)(456m)(567m)456m789t22z", ctx({ winningTile: { suit: "m", rank: 5 } }));
    expect(tai(result, "visible-triple-win")).toBe(5);
    expect(tai(result, "genuine-single-wait")).toBe(2);
  });

  it("doesn't require the concealed wait to be single - fires standalone even when a second, un-exhausted wait candidate exists", () => {
    // Declared 333m only (not 666m) - concealed 45m genuinely waits on
    // both 3m/6m, but only 3m collides with a declared meld; 6m is
    // untouched. Not 絕絕's shape (that needs the WHOLE wait visibly
    // exhausted down to one remaining copy - here 6m alone still has all
    // 4), but 明絕 only cares about the one kind that actually completed
    // it, so it fires on its own.
    const result = scoreHand("(333m)(111z)(222z)345m789t44b", ctx({ winningTile: { suit: "m", rank: 3 } }));
    expect(tai(result, "visible-triple-win")).toBe(5);
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(0);
  });

  it("gets excluded by 絕絕 when the WHOLE multi-way wait is visibly exhausted (even though its own raw condition is still true)", () => {
    // Declared 333m/666m/567m, concealed 45m: this is 絕絕's own worked
    // example (both 3m and 6m visibly exhausted down to one remaining
    // copy total) - 明絕's raw score is still 5 here (3m alone has 3
    // declared copies), but 絕絕's `excludes` suppresses it from the
    // final result since 絕絕 is the stronger, more specific finding.
    const result = scoreHand("(333m)(666m)(567m)345m789t11z", ctx({ winningTile: { suit: "m", rank: 3 } }));
    expect(tai(result, "visible-triple-win")).toBe(0);
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(10);
    expect(PATTERNS.find((p) => p.id === "visible-triple-win")!.score(result.hand, ctx({ winningTile: { suit: "m", rank: 3 } }))).toBe(1);
  });

  it("doesn't score when the winning tile's kind doesn't match any declared meld", () => {
    const result = scoreHand("(777t)(888t)(555t)34566789t", ctx({ winningTile: { suit: "t", rank: 9 } }));
    expect(tai(result, "visible-triple-win")).toBe(0);
  });

  it("doesn't score when no winning tile is recorded", () => {
    const result = scoreHand("(777t)(888t)(555t)34566789t", ctx());
    expect(tai(result, "visible-triple-win")).toBe(0);
  });

  it("carries a caveat about only checking this hand's own declared melds", () => {
    const pattern = PATTERNS.find((p) => p.id === "visible-triple-win")!;
    expect(pattern.caveat).toMatch(/discard pile/);
    expect(pattern.caveat).toMatch(/other player/);
  });
});

describe("PATTERNS: 絕絕 (multi-way wait narrowed to one visible copy)", () => {
  it("scores when a two-sided wait's two kinds are visibly exhausted down to one remaining copy total (excludes 明絕 - see its own describe block)", () => {
    // Declared 333m/666m/567m, concealed 45m waiting on 3m/6m (plus a
    // separate complete 789t and pair 11z to round the hand out): 3m has
    // 3 declared copies (1 left anywhere), 6m has all 4 (666m's triplet
    // plus 567m's own 6m - none left) - only one tile, 3m, could ever
    // actually complete this nominally two-sided wait.
    const result = scoreHand("(333m)(666m)(567m)345m789t11z", ctx({ winningTile: { suit: "m", rank: 3 } }));
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(10);
    expect(tai(result, "visible-triple-win")).toBe(0);
  });

  it("doesn't score for an ordinary two-sided wait with no declared-meld collision at all", () => {
    const result = scoreHand("(111z)(222z)(333z)345m789t44b", ctx({ winningTile: { suit: "m", rank: 3 } }));
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(0);
  });

  it("doesn't score when only one of the wait's two kinds is exhausted and the other still has plenty left", () => {
    // 3m has 3 declared copies (1 left), but 6m is untouched (4 left) -
    // total remaining is 5, not 1, so the wait isn't meaningfully narrowed.
    const result = scoreHand("(333m)(111z)(222z)345m789t44b", ctx({ winningTile: { suit: "m", rank: 3 } }));
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(0);
  });

  it("doesn't score for a genuine single wait (獨獨's territory, not this pattern's)", () => {
    const result = scoreHand("(333m)(111z)(222z)123m789t44b", ctx({ winningTile: { suit: "m", rank: 2 } }));
    expect(tai(result, "genuine-single-wait")).toBe(2);
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(0);
  });

  it("carries a caveat about only checking this hand's own tiles", () => {
    const pattern = PATTERNS.find((p) => p.id === "visible-exhausted-multi-wait")!;
    expect(pattern.caveat).toMatch(/discard pile/);
    expect(pattern.caveat).toMatch(/other player/);
  });
});

describe("PATTERNS: 門前清 (concealed hand)", () => {
  it("scores when the only declared meld is a kong", () => {
    const result = scoreHand("(1111z)123456789m234t22b", ctx());
    expect(tai(result, "concealed-except-kongs")).toBe(5);
  });

  it("doesn't score when a declared triplet is present", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx());
    expect(tai(result, "concealed-except-kongs")).toBe(0);
  });
});

describe("PATTERNS: 自摸/門清自摸 (self-drawn win)", () => {
  it("scores plain 自摸 when a declared meld is present, not 門清自摸", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx({ selfDraw: true }));
    expect(tai(result, "self-draw")).toBe(1);
    expect(tai(result, "concealed-self-draw")).toBe(0);
  });

  it("scores 門清自摸 when 門前清 holds too, excluding plain 自摸", () => {
    const result = scoreHand("123456789m234t678t22b", ctx({ selfDraw: true }));
    expect(tai(result, "concealed-self-draw")).toBe(3);
    expect(tai(result, "self-draw")).toBe(0);
    expect(tai(result, "concealed-except-kongs")).toBe(5);
  });

  it("neither scores when the win wasn't self-drawn", () => {
    const result = scoreHand("123456789m234t678t22b", ctx());
    expect(tai(result, "self-draw")).toBe(0);
    expect(tai(result, "concealed-self-draw")).toBe(0);
  });
});

describe("PATTERNS: 叮/門清叮 (Riichi, plain and while 門前清)", () => {
  it("scores plain 叮 (5 tai) when a declared meld is present, not 門清叮", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx({ riichi: "riichi" }));
    expect(tai(result, "riichi")).toBe(5);
    expect(tai(result, "concealed-riichi")).toBe(0);
  });

  it("scores 門清叮 (10 tai) when 門前清 holds too, excluding plain 叮", () => {
    const result = scoreHand("123456789m234t678t22b", ctx({ riichi: "riichi" }));
    expect(tai(result, "concealed-riichi")).toBe(10);
    expect(tai(result, "riichi")).toBe(0);
    expect(tai(result, "concealed-except-kongs")).toBe(5);
  });

  it("doesn't score when not declared", () => {
    const result = scoreHand("123456789m234t678t22b", ctx());
    expect(tai(result, "riichi")).toBe(0);
    expect(tai(result, "concealed-riichi")).toBe(0);
  });

  it("stacks freely alongside self-draw - purely a declared flag, not derived from the hand's own shape", () => {
    const result = scoreHand("123456789m234t678t22b", ctx({ selfDraw: true, riichi: "riichi" }));
    expect(tai(result, "concealed-riichi")).toBe(10);
    expect(tai(result, "concealed-self-draw")).toBe(3);
  });
});

describe("PATTERNS: 天叮/地叮 (Riichi's two upgrades)", () => {
  it("scores 天叮 (60 tai), excluding 叮, 門清叮, and (unlike 門清叮) 門前清 itself", () => {
    const result = scoreHand("123456789m234t678t22b", ctx({ riichi: "heavenly-riichi" }));
    expect(tai(result, "heavenly-riichi")).toBe(60);
    expect(tai(result, "riichi")).toBe(0);
    expect(tai(result, "concealed-riichi")).toBe(0);
    expect(tai(result, "concealed-except-kongs")).toBe(0);
  });

  it("scores 地叮 (50 tai), excluding 叮, 門清叮, and (unlike 門清叮) 門前清 itself", () => {
    const result = scoreHand("123456789m234t678t22b", ctx({ riichi: "earthly-riichi" }));
    expect(tai(result, "earthly-riichi")).toBe(50);
    expect(tai(result, "riichi")).toBe(0);
    expect(tai(result, "concealed-riichi")).toBe(0);
    expect(tai(result, "concealed-except-kongs")).toBe(0);
  });

  it("天叮 and 地叮 are mutually exclusive by construction (riichi is a single state)", () => {
    const heavenly = scoreHand("123456789m234t678t22b", ctx({ riichi: "heavenly-riichi" }));
    expect(tai(heavenly, "earthly-riichi")).toBe(0);
    const earthly = scoreHand("123456789m234t678t22b", ctx({ riichi: "earthly-riichi" }));
    expect(tai(earthly, "heavenly-riichi")).toBe(0);
  });

  it("any declared meld blocks both outright - a call contradicts an untouched initial deal", () => {
    const withDeclaredTriplet = scoreHand("(111z)123456789m234t22b", ctx({ riichi: "heavenly-riichi" }));
    expect(tai(withDeclaredTriplet, "heavenly-riichi")).toBe(0);
    const withDeclaredRun = scoreHand("(123t)123456789m678t22b", ctx({ riichi: "earthly-riichi" }));
    expect(tai(withDeclaredRun, "earthly-riichi")).toBe(0);
    const withDeclaredKong = scoreHand("(1111z)123456789m234t22t", ctx({ riichi: "heavenly-riichi" }));
    expect(tai(withDeclaredKong, "heavenly-riichi")).toBe(0);
  });
});

describe("PATTERNS: 一發/食叮 (stack additively on top of any declared 叮 state)", () => {
  it("一發 adds 5 tai on top of plain 叮", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx({ riichi: "riichi", instantWin: true }));
    expect(tai(result, "riichi")).toBe(5);
    expect(tai(result, "riichi-instant-win")).toBe(5);
  });

  it("食叮 adds 5 tai on top of plain 叮", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx({ riichi: "riichi", eatRiichi: true }));
    expect(tai(result, "riichi")).toBe(5);
    expect(tai(result, "riichi-eat")).toBe(5);
  });

  it("both stack together on top of 天叮", () => {
    // Concealed (not a declared run/triplet) - 天叮 now requires that; see
    // its own describe block's dedicated test for the block itself.
    const result = scoreHand("123456789m234t678t22b", ctx({ riichi: "heavenly-riichi", instantWin: true, eatRiichi: true }));
    expect(tai(result, "heavenly-riichi")).toBe(60);
    expect(tai(result, "riichi-instant-win")).toBe(5);
    expect(tai(result, "riichi-eat")).toBe(5);
  });

  it("一發 doesn't score when 叮 isn't declared, but 食叮 does - it's independent of 叮 entirely", () => {
    const result = scoreHand("(111z)123456789m234t22b", ctx({ instantWin: true, eatRiichi: true }));
    expect(tai(result, "riichi-instant-win")).toBe(0);
    expect(tai(result, "riichi-eat")).toBe(5);
  });
});

describe("PATTERNS: 四子內/七子內/十子內 (won within N discards)", () => {
  const hand = "(111z)123456789m234t22b";

  it("scores 四子內 (60 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ earlyWin: "four" })), "early-win-four")).toBe(60);
  });

  it("scores 七子內 (30 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ earlyWin: "seven" })), "early-win-seven")).toBe(30);
  });

  it("scores 十子內 (15 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ earlyWin: "ten" })), "early-win-ten")).toBe(15);
  });

  it("none score when not declared", () => {
    const result = scoreHand(hand, ctx());
    expect(tai(result, "early-win-four")).toBe(0);
    expect(tai(result, "early-win-seven")).toBe(0);
    expect(tai(result, "early-win-ten")).toBe(0);
  });

  it("are mutually exclusive by construction (earlyWin is a single state)", () => {
    const result = scoreHand(hand, ctx({ earlyWin: "four" }));
    expect(tai(result, "early-win-seven")).toBe(0);
    expect(tai(result, "early-win-ten")).toBe(0);
  });
});

describe("PATTERNS: 雙響/三響", () => {
  const hand = "(111z)123456789m234t22b";

  it("scores 雙響 (5 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ multiWin: "double" })), "multi-win-double")).toBe(5);
  });

  it("scores 三響 (10 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ multiWin: "triple" })), "multi-win-triple")).toBe(10);
  });

  it("neither scores when not declared", () => {
    const result = scoreHand(hand, ctx());
    expect(tai(result, "multi-win-double")).toBe(0);
    expect(tai(result, "multi-win-triple")).toBe(0);
  });
});

describe("PATTERNS: 天胡/地胡/人胡", () => {
  // Fully concealed - a declared meld would now block all 3 (see the
  // dedicated test below), so these base scoring tests need a hand that
  // doesn't trip that guard.
  const hand = "123456789m234t678t22b";

  it("scores 天胡 (160 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ selfDraw: true, heavenlyWin: "heaven" })), "heavenly-win")).toBe(160);
  });

  it("scores 地胡 (120 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ heavenlyWin: "earth" })), "earthly-win")).toBe(120);
  });

  it("scores 人胡 (80 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ heavenlyWin: "man" })), "human-win")).toBe(80);
  });

  it("none score when not declared", () => {
    const result = scoreHand(hand, ctx());
    expect(tai(result, "heavenly-win")).toBe(0);
    expect(tai(result, "earthly-win")).toBe(0);
    expect(tai(result, "human-win")).toBe(0);
  });

  it("are ruled out by a concealed kong (暗槓) too - it's declared on a turn of your own", () => {
    const konged = "[1111z]123456789m234t22b";
    expect(tai(scoreHand(konged, ctx({ heavenlyWin: "heaven" })), "heavenly-win")).toBe(0);
    expect(tai(scoreHand(konged, ctx({ heavenlyWin: "earth" })), "earthly-win")).toBe(0);
    expect(tai(scoreHand(konged, ctx({ heavenlyWin: "man" })), "human-win")).toBe(0);
    expect(tai(scoreHand(konged, ctx({ riichi: "heavenly-riichi" })), "heavenly-riichi")).toBe(0);
    expect(tai(scoreHand(konged, ctx({ riichi: "earthly-riichi" })), "earthly-riichi")).toBe(0);
  });

  it("replaces 四/七/十子內, and stacks freely with 雙/三響", () => {
    const result = scoreHand(hand, ctx({ heavenlyWin: "heaven", earlyWin: "four", multiWin: "triple" }));
    expect(tai(result, "heavenly-win")).toBe(160);
    expect(tai(result, "early-win-four")).toBe(0);
    expect(tai(result, "multi-win-triple")).toBe(10);
    for (const heavenlyWin of ["earth", "man"] as const)
      for (const earlyWin of ["four", "seven", "ten"] as const) {
        const r = scoreHand(hand, ctx({ heavenlyWin, earlyWin }));
        expect(tai(r, `early-win-${earlyWin}`)).toBe(0);
        expect(r.matched.some((m) => m.pattern.id === (heavenlyWin === "earth" ? "earthly-win" : "human-win"))).toBe(true);
      }
  });

  it("each excludes 門前清 - its own tai shouldn't also pick up the plain concealed-hand bonus", () => {
    const concealedHand = "123456789m234t678t22b";
    expect(tai(scoreHand(concealedHand, ctx({ heavenlyWin: "heaven" })), "concealed-except-kongs")).toBe(0);
    expect(tai(scoreHand(concealedHand, ctx({ heavenlyWin: "earth" })), "concealed-except-kongs")).toBe(0);
    expect(tai(scoreHand(concealedHand, ctx({ heavenlyWin: "man" })), "concealed-except-kongs")).toBe(0);
  });

  it("each blocks the whole 叮 family - winning on the very first opportunity means riichi couldn't have been declared yet", () => {
    const result = scoreHand(hand, ctx({ heavenlyWin: "heaven", riichi: "riichi" }));
    expect(tai(result, "heavenly-win")).toBe(160);
    expect(tai(result, "riichi")).toBe(0);
    expect(tai(result, "concealed-riichi")).toBe(0);

    const earth = scoreHand(hand, ctx({ heavenlyWin: "earth", riichi: "heavenly-riichi" }));
    expect(tai(earth, "earthly-win")).toBe(120);
    expect(tai(earth, "heavenly-riichi")).toBe(0);

    const man = scoreHand(hand, ctx({ heavenlyWin: "man", riichi: "earthly-riichi" }));
    expect(tai(man, "human-win")).toBe(80);
    expect(tai(man, "earthly-riichi")).toBe(0);
  });

  it("any declared meld blocks all 3 outright - a call contradicts an untouched initial-turn win", () => {
    const declaredTriplet = "(111z)123456789m234t22b";
    expect(tai(scoreHand(declaredTriplet, ctx({ heavenlyWin: "heaven" })), "heavenly-win")).toBe(0);
    expect(tai(scoreHand(declaredTriplet, ctx({ heavenlyWin: "earth" })), "earthly-win")).toBe(0);
    expect(tai(scoreHand(declaredTriplet, ctx({ heavenlyWin: "man" })), "human-win")).toBe(0);

    const declaredRun = "(123t)123456789m678t22b";
    expect(tai(scoreHand(declaredRun, ctx({ heavenlyWin: "heaven" })), "heavenly-win")).toBe(0);

    const declaredKong = "(1111z)123456789m234t22t";
    expect(tai(scoreHand(declaredKong, ctx({ heavenlyWin: "heaven" })), "heavenly-win")).toBe(0);
  });
});

describe("PATTERNS: 河底撈魚/海底撈月/海底撈月(一筒)", () => {
  const hand = "(111z)123456789m234t22b";

  it("scores 河底撈魚 (5 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ lastTileWin: "river-bottom" })), "river-bottom-win")).toBe(5);
  });

  it("scores 海底撈月 (10 tai)", () => {
    expect(tai(scoreHand(hand, ctx({ lastTileWin: "sea-bottom" })), "sea-bottom-win")).toBe(10);
  });

  it("scores 海底撈月(一筒) (20 tai) as an automatic upgrade of 海底撈月 - self-drawn win on exactly 1 Tong, not a separate declared state", () => {
    const result = scoreHand(hand, ctx({ lastTileWin: "sea-bottom", selfDraw: true, winningTile: { suit: "t", rank: 1 } }));
    expect(tai(result, "sea-bottom-win-one-tong")).toBe(20);
    expect(tai(result, "sea-bottom-win")).toBe(0); // excluded by the upgrade, not stacked
  });

  it("doesn't upgrade to 海底撈月(一筒) without a self-draw", () => {
    const result = scoreHand(hand, ctx({ lastTileWin: "sea-bottom", selfDraw: false, winningTile: { suit: "t", rank: 1 } }));
    expect(tai(result, "sea-bottom-win-one-tong")).toBe(0);
    expect(tai(result, "sea-bottom-win")).toBe(10);
  });

  it("doesn't upgrade to 海底撈月(一筒) on any winning tile other than 1 Tong", () => {
    const result = scoreHand(hand, ctx({ lastTileWin: "sea-bottom", selfDraw: true, winningTile: { suit: "t", rank: 2 } }));
    expect(tai(result, "sea-bottom-win-one-tong")).toBe(0);
    expect(tai(result, "sea-bottom-win")).toBe(10);
  });

  it("none score when not declared, and each excludes the others by construction", () => {
    const result = scoreHand(hand, ctx());
    expect(tai(result, "river-bottom-win")).toBe(0);
    expect(tai(result, "sea-bottom-win")).toBe(0);
    expect(tai(result, "sea-bottom-win-one-tong")).toBe(0);
    const river = scoreHand(hand, ctx({ lastTileWin: "river-bottom" }));
    expect(tai(river, "sea-bottom-win")).toBe(0);
    expect(tai(river, "sea-bottom-win-one-tong")).toBe(0);
  });
});

describe("PATTERNS: 花摸/槓摸/搶槓 (declared counts)", () => {
  const hand = "(111z)123456789m234t22b";

  it("花摸 scores 2 tai per declared count, 0 through 8", () => {
    for (let n = 0; n <= 8; n++) {
      expect(tai(scoreHand(hand, ctx({ flowerDraw: n })), "flower-draw")).toBe(n * 2);
    }
  });

  it("槓摸 follows the [5, 25, 125, 250, 250] table for counts 1-5, 0 for count 0", () => {
    const table = [0, 5, 25, 125, 250, 250];
    for (let n = 0; n <= 5; n++) {
      expect(tai(scoreHand(hand, ctx({ kongDraw: n })), "kong-draw")).toBe(table[n]);
    }
  });

  it("搶槓 follows the same table as 槓摸, fully independently", () => {
    const result = scoreHand(hand, ctx({ kongDraw: 3, robKong: 5 }));
    expect(tai(result, "kong-draw")).toBe(125);
    expect(tai(result, "rob-kong")).toBe(250);
  });
});

describe("PATTERNS: 莊 (連莊, declared count, 2n-1 tai)", () => {
  const hand = "(111z)123456789m234t22b";

  it("scores 0 when not declared", () => {
    expect(tai(scoreHand(hand, ctx()), "dealer-streak")).toBe(0);
  });

  it("scores 1 tai for n=1 (just 莊, no streak yet)", () => {
    expect(tai(scoreHand(hand, ctx({ dealerStreak: 1 })), "dealer-streak")).toBe(1);
  });

  it("follows the 2n-1 formula for n=2 through 6 (莊連1 through 莊連5)", () => {
    for (let n = 2; n <= 6; n++) {
      expect(tai(scoreHand(hand, ctx({ dealerStreak: n })), "dealer-streak")).toBe(2 * n - 1);
    }
  });

  it("is uncapped and fully independent of 花摸/槓摸/搶槓", () => {
    const result = scoreHand(hand, ctx({ dealerStreak: 10, flowerDraw: 2, kongDraw: 1, robKong: 1 }));
    expect(tai(result, "dealer-streak")).toBe(19);
    expect(tai(result, "flower-draw")).toBe(4);
    expect(tai(result, "kong-draw")).toBe(5);
    expect(tai(result, "rob-kong")).toBe(5);
  });
});

describe("PATTERNS: 明絕/絕絕 manual override", () => {
  it("the manual flag alone scores the pattern when the hand's own melds can't prove it", () => {
    // Ordinary two-sided wait, no declared-meld collision - auto-detect
    // would be false on its own.
    const result = scoreHand("(111z)(222z)(333z)345m789t44b", ctx({ winningTile: { suit: "m", rank: 3 }, manualVisibleTripleWin: true }));
    expect(tai(result, "visible-triple-win")).toBe(5);
  });

  it("doesn't double-count when the manual flag is set AND the auto-check already proves it", () => {
    const result = scoreHand("(777t)(888t)(555t)34566789t", ctx({ winningTile: { suit: "t", rank: 8 }, manualVisibleTripleWin: true }));
    expect(tai(result, "visible-triple-win")).toBe(5);
  });

  it("same OR-with-auto-detect shape for 絕絕's manual flag", () => {
    const result = scoreHand("(111z)(222z)(333z)345m789t44b", ctx({ winningTile: { suit: "m", rank: 3 }, manualVisibleExhaustedMultiWait: true }));
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(10);
  });

  it("blocks 絕絕's manual flag when the hand's own concealed pre-completion wait was only ever a genuine single wait", () => {
    // Declared 111m222m333m456t, concealed 123t11z completed by 3t: before
    // 3t, the concealed hand is only 12t11z, a genuine single wait on 3t
    // alone (getWaits returns exactly 1 candidate) - nothing about that is
    // multi-way, regardless of what's separately declared. 絕絕 specifically
    // claims a multi-way wait got narrowed down to one visible copy, so
    // asserting it manually here is contradicted by the hand's own shape,
    // which this tool can already see directly - same reasoning as the
    // concealed-duplicate gate above, just checking a different fact.
    const result = scoreHand("(111m)(222m)(333m)(456t)123t11z", ctx({ winningTile: { suit: "t", rank: 3 }, manualVisibleExhaustedMultiWait: true }));
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(0);
  });

  it("still allows 明絕's manual flag on that same single-wait hand - 明絕 doesn't care about wait count", () => {
    const result = scoreHand("(111m)(222m)(333m)(456t)123t11z", ctx({ winningTile: { suit: "t", rank: 3 }, manualVisibleTripleWin: true }));
    expect(tai(result, "visible-triple-win")).toBe(5);
  });

  it("blocks the manual flag when the winning tile's kind is ALSO sitting elsewhere in this hand's own concealed tiles", () => {
    // The declared honor triplets have nothing to do with 8b, so auto-detect
    // is false here - only the manual flag is at play. But the winning tile
    // completes an 88b tanki pair: the player was already holding the
    // pair's other 8b concealed before winning, so this tool can directly
    // see the manual claim ("this was the last copy anywhere") doesn't hold
    // up, and blocks it - regardless of what the user says they saw
    // declared or discarded elsewhere.
    const result = scoreHand(
      "(111z)(222z)(333z)345m789m88b",
      ctx({ winningTile: { suit: "b", rank: 8 }, manualVisibleTripleWin: true, manualVisibleExhaustedMultiWait: true }),
    );
    expect(tai(result, "visible-triple-win")).toBe(0);
    expect(tai(result, "visible-exhausted-multi-wait")).toBe(0);
  });

  it("still allows the manual flag when the winning tile completes a meld instead, with no concealed duplicate", () => {
    // Same hand shape as above, but the winning tile is the 9m that
    // completes the 789m run instead of the 88b pair - no other copy of
    // 9m's kind sits concealed anywhere else in the hand, so the manual
    // flag isn't blocked.
    const result = scoreHand(
      "(111z)(222z)(333z)345m789m88b",
      ctx({ winningTile: { suit: "m", rank: 9 }, manualVisibleTripleWin: true }),
    );
    expect(tai(result, "visible-triple-win")).toBe(5);
  });
});

describe("PATTERNS: 全求人/半求人 (all melds declared)", () => {
  const allDeclaredHand = "(111z)(222z)(123m)(456m)(789m)55t";
  const oneConcealedHand = "(111z)(222z)(123m)(456m)789m55t";

  it("scores 全求人 when every meld is declared and the win is claimed", () => {
    const result = scoreHand(allDeclaredHand, ctx());
    expect(tai(result, "everyone-else-completes-it")).toBe(30);
    expect(tai(result, "half-everyone-else-completes-it")).toBe(0);
  });

  it("scores 半求人 when every meld is declared and the win is self-drawn", () => {
    const result = scoreHand(allDeclaredHand, ctx({ selfDraw: true }));
    expect(tai(result, "half-everyone-else-completes-it")).toBe(15);
    expect(tai(result, "everyone-else-completes-it")).toBe(0);
  });

  it("neither scores when one meld is still concealed", () => {
    expect(tai(scoreHand(oneConcealedHand, ctx()), "everyone-else-completes-it")).toBe(0);
    expect(tai(scoreHand(oneConcealedHand, ctx({ selfDraw: true })), "half-everyone-else-completes-it")).toBe(0);
  });
});

describe("PATTERNS: 大雞/大鴨 (nothing but the base + at most one bonus tile)", () => {
  const boringHand = "(123m)222b234t567t789b22z";

  it("scores 大雞 for a hand with no other pattern detected", () => {
    const result = scoreHand(boringHand, ctx());
    expect(tai(result, "big-chicken")).toBe(30);
    expect(tai(result, "big-duck")).toBe(0);
  });

  it("scores 大鴨 instead (stacking with 自摸, but not 大雞) when that same boring hand is self-drawn", () => {
    const result = scoreHand(boringHand, ctx({ selfDraw: true }));
    expect(tai(result, "big-chicken")).toBe(0);
    expect(tai(result, "big-duck")).toBe(15);
    expect(tai(result, "self-draw")).toBe(1);
  });

  it("doesn't score when another pattern is detected", () => {
    const result = scoreHand("123456789m111z234t22b", ctx());
    expect(tai(result, "big-chicken")).toBe(0);
    expect(tai(result, "big-duck")).toBe(0);
  });

  it("stacks with 莊, 叮, N子內, 雙響/三響, 天胡/地胡/人胡, 河底撈魚/海底撈月, and 搶槓 - all purely declared/context state, not a hand shape", () => {
    expect(tai(scoreHand(boringHand, ctx({ dealerStreak: 1 })), "big-chicken")).toBe(30);
    expect(tai(scoreHand(boringHand, ctx({ riichi: "riichi" })), "big-chicken")).toBe(30);
    expect(tai(scoreHand(boringHand, ctx({ earlyWin: "four" })), "big-chicken")).toBe(30);
    expect(tai(scoreHand(boringHand, ctx({ multiWin: "double" })), "big-chicken")).toBe(30);
    // 人胡 specifically (not 天胡/地胡) since it's the one of the three that
    // isn't inherently self-drawn - 天胡/地胡 would still block 大雞 via
    // 自摸 itself, which stays un-exempted (a claimed win is still required
    // - see the pattern's own comment).
    expect(tai(scoreHand(boringHand, ctx({ heavenlyWin: "man", selfDraw: false })), "big-chicken")).toBe(30);
    expect(tai(scoreHand(boringHand, ctx({ lastTileWin: "river-bottom" })), "big-chicken")).toBe(30);
    expect(tai(scoreHand(boringHand, ctx({ robKong: 1 })), "big-chicken")).toBe(30);
  });

  it("stacks with 明絕/絕絕 declared manually, with nothing in this hand's own shape to conflict", () => {
    // The manual override path (see visible-triple-win/visible-exhausted-
    // multi-wait's own comments) doesn't require any particular hand shape
    // - unlike the auto-detected path, which needs a declared triplet plus
    // a matching run and so always also trips 明/暗四歸一 (mathematically
    // unavoidable: 3 declared copies leave exactly 1 more, and a 4th copy
    // of an already-tripled rank can only complete a run, never the pair -
    // that would need 2 more copies, exceeding the 4 that exist). So this
    // specifically exercises the manual path, which the boring hand's own
    // shape doesn't structurally interfere with either way.
    const withMingjue = scoreHand(boringHand, ctx({ winningTile: { suit: "t", rank: 5 }, manualVisibleTripleWin: true }));
    expect(tai(withMingjue, "visible-triple-win")).toBe(5);
    expect(tai(withMingjue, "big-chicken")).toBe(30);

    const withJuejue = scoreHand(boringHand, ctx({ winningTile: { suit: "t", rank: 7 }, manualVisibleExhaustedMultiWait: true }));
    expect(tai(withJuejue, "visible-exhausted-multi-wait")).toBe(10);
    expect(tai(withJuejue, "big-chicken")).toBe(30);
  });

  it("大鴨 gets the identical relaxation, self-drawn - 天胡/地胡/海底撈月 now stack naturally since they're inherently self-drawn too", () => {
    const selfDrawCtx = (overrides: Partial<GameContext> = {}) => ctx({ selfDraw: true, ...overrides });
    expect(tai(scoreHand(boringHand, selfDrawCtx({ dealerStreak: 1 })), "big-duck")).toBe(15);
    expect(tai(scoreHand(boringHand, selfDrawCtx({ riichi: "riichi" })), "big-duck")).toBe(15);
    expect(tai(scoreHand(boringHand, selfDrawCtx({ earlyWin: "four" })), "big-duck")).toBe(15);
    expect(tai(scoreHand(boringHand, selfDrawCtx({ multiWin: "double" })), "big-duck")).toBe(15);
    // Unlike 大雞, 天胡/地胡 don't need to be avoided here - self-draw is
    // required either way, so their own inherent self-draw is no obstacle.
    expect(tai(scoreHand(boringHand, selfDrawCtx({ heavenlyWin: "heaven" })), "big-duck")).toBe(15);
    expect(tai(scoreHand(boringHand, selfDrawCtx({ lastTileWin: "sea-bottom" })), "big-duck")).toBe(15);
    expect(tai(scoreHand(boringHand, selfDrawCtx({ robKong: 1 })), "big-duck")).toBe(15);

    const withMingjue = scoreHand(boringHand, selfDrawCtx({ winningTile: { suit: "t", rank: 5 }, manualVisibleTripleWin: true }));
    expect(tai(withMingjue, "visible-triple-win")).toBe(5);
    expect(tai(withMingjue, "big-duck")).toBe(15);

    const withJuejue2 = scoreHand(boringHand, selfDrawCtx({ winningTile: { suit: "t", rank: 7 }, manualVisibleExhaustedMultiWait: true }));
    expect(tai(withJuejue2, "visible-exhausted-multi-wait")).toBe(10);
    expect(tai(withJuejue2, "big-duck")).toBe(15);
  });
});

describe("PATTERNS: 十三么 (Thirteen Orphans)", () => {
  it("scores 底 + 十三么 only, for all 13 orphan kinds + a doubled pair + one ordinary meld", () => {
    const result = scoreHand("112349m19t19b1234567z", ctx());
    expect(tai(result, "thirteen-orphans")).toBe(160);
    expect(tai(result, "base-tai")).toBe(5);
    expect(result.total).toBe(167);
    expect(result.matched).toHaveLength(3);
  });

  it("doesn't fire for an ordinary hand", () => {
    const result = scoreHand("123456789m111z234t22b", ctx());
    expect(tai(result, "thirteen-orphans")).toBe(0);
  });

  it("isn't recognized when any meld is declared, even if the free tiles alone would qualify", () => {
    expect(() => scoreHand("(123m)119m19t19b1234567z", ctx())).toThrow(ScoringError);
  });
});

describe("PATTERNS: 明/暗四歸 (Thirteen Orphans: one kind held all 4 copies)", () => {
  it("scores 暗四歸 when the quad kind (7z) is concealed - no winning tile recorded", () => {
    const result = scoreHand("19m19t19b1234567z777z1m", ctx());
    expect(tai(result, "orphans-four-return-hidden")).toBe(15);
    expect(tai(result, "orphans-four-return-open")).toBe(0);
    // A quad on an orphan kind is always also a triplet-of-orphan meld, so
    // 混老頭 (see the next describe block) fires alongside it here too.
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(100);
    expect(tai(result, "dragon-tile")).toBe(2); // the 777z triplet, as an honor meld
    expect(result.total).toBe(284);
  });

  it("still scores 暗四歸 when the win is self-drawn, even if the winning tile matches the quad", () => {
    const result = scoreHand("19m19t19b1234567z777z1m", ctx({ selfDraw: true, winningTile: { suit: "z", rank: 7 } }));
    expect(tai(result, "orphans-four-return-hidden")).toBe(15);
    expect(tai(result, "orphans-four-return-open")).toBe(0);
  });

  it("scores 明四歸 when the winning tile completed the quad and wasn't self-drawn", () => {
    const result = scoreHand("19m19t19b1234567z777z1m", ctx({ winningTile: { suit: "z", rank: 7 } }));
    expect(tai(result, "orphans-four-return-open")).toBe(5);
    expect(tai(result, "orphans-four-return-hidden")).toBe(0);
    // Marking the winning tile also makes 獨獨 (genuine single wait, +2)
    // computable and it turns out to hold for this exact hand - see the
    // dedicated 自摸/獨獨-in-special-hands describe block below.
    expect(tai(result, "genuine-single-wait")).toBe(2);
    expect(tai(result, "dragon-tile")).toBe(2); // the 777z triplet, as an honor meld
    expect(result.total).toBe(276);
  });

  it("scores 明四歸 for the quad on a numbered tile (9b) too, not just honors", () => {
    const result = scoreHand("19m19t19b1234567z999b7z", ctx({ winningTile: { suit: "b", rank: 9 } }));
    expect(tai(result, "orphans-four-return-open")).toBe(5);
    expect(result.total).toBe(274);
  });

  it("doesn't score when no orphan kind reaches 4 copies", () => {
    const result = scoreHand("112349m19t19b1234567z", ctx());
    expect(tai(result, "orphans-four-return-open")).toBe(0);
    expect(tai(result, "orphans-four-return-hidden")).toBe(0);
  });
});

describe("PATTERNS: 混帶么/混老頭 (Thirteen Orphans: the ordinary meld's own shape)", () => {
  it("scores 混帶么 when the ordinary meld is a run containing a terminal (123m)", () => {
    const result = scoreHand("111239m19t19b1234567z", ctx());
    expect(tai(result, "mixed-terminal")).toBe(40);
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
    expect(result.total).toBe(207);
  });

  it("doesn't score either when the ordinary meld has no terminal and isn't honors (234m)", () => {
    const result = scoreHand("112349m19t19b1234567z", ctx());
    expect(tai(result, "mixed-terminal")).toBe(0);
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
    expect(result.total).toBe(167);
  });

  it("scores 混老頭 (excluding 混帶么) when the ordinary meld is a terminal triplet (111m) - also a quad, so 暗四歸 stacks too", () => {
    const result = scoreHand("11119m19t19b12345677z", ctx());
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(100);
    expect(tai(result, "mixed-terminal")).toBe(0);
    expect(tai(result, "orphans-four-return-hidden")).toBe(15);
    expect(result.total).toBe(282);
  });

  it("doesn't score when the ordinary meld is an unrelated middle-rank triplet (555b)", () => {
    const result = scoreHand("119m19t19b555b1234567z", ctx());
    expect(tai(result, "mixed-terminal")).toBe(0);
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
    expect(result.total).toBe(167);
  });
});

describe("PATTERNS: 十六不搭 (Sixteen Unrelated Tiles)", () => {
  it("scores 底 + 十六不搭 only, for all 7 honors + 3 mutually-unrelated ranks per suit + a doubled pair", () => {
    // m and t happen to share ranks here (1,4,7 each) but b doesn't join
    // in, so this avoids both 不搭三相逢 (needs all 3 suits to match) and
    // 不搭雜龍 (needs the ranks to jointly span 1-9) - see their own
    // describe blocks below for those.
    const result = scoreHand("147m147t258b11234567z", ctx());
    expect(tai(result, "sixteen-unrelated")).toBe(50);
    expect(tai(result, "base-tai")).toBe(5);
    expect(result.total).toBe(57);
    expect(result.matched).toHaveLength(3);
  });

  it("doesn't fire for an ordinary hand", () => {
    const result = scoreHand("123456789m111z234t22b", ctx());
    expect(tai(result, "sixteen-unrelated")).toBe(0);
  });

  it("isn't recognized when two ranks in the same suit are too close together (gap < 3)", () => {
    // t's ranks are 2,4,8 here - only a gap of 2 between 2 and 4, so this
    // isn't a valid 十六不搭 shape, and the tiles don't form an ordinary
    // hand either (that's rather the point of "unrelated" tiles).
    expect(() => scoreHand("147m248t369b11234567z", ctx())).toThrow(ScoringError);
  });

  it("isn't recognized when any meld is declared", () => {
    expect(() => scoreHand("(123m)7m258t369b1234567z", ctx())).toThrow(ScoringError);
  });

  it("also scores 將眼 when the hand's own pair lands on 2, 5, or 8", () => {
    // Same shape as the main worked example above, but the doubled tile
    // (the pair) is 2b instead of 1z - a numbered, non-honor rank of 2.
    const result = scoreHand("147m147t2258b1234567z", ctx());
    expect(tai(result, "sixteen-unrelated")).toBe(50);
    expect(tai(result, "middle-tile-pair")).toBe(2);
  });

  it("doesn't score 將眼 when the pair is an honor, even at a matching-looking rank", () => {
    const result = scoreHand("147m147t258b11234567z", ctx()); // pair is 1z - an honor
    expect(tai(result, "middle-tile-pair")).toBe(0);
  });
});

describe("PATTERNS: 十六不搭(十六飛) (16-way wait - the 食胡 tile completed the pair)", () => {
  const hand = "147m147t258b11234567z"; // pair is 1z; avoids 不搭三相逢/不搭雜龍, see above

  it("scores 60 tai instead of 50 when the winning tile completed the pair, plus 假獨 (a 16-way tanki completion is the textbook fake-single-wait case)", () => {
    const result = scoreHand(hand, ctx({ winningTile: { suit: "z", rank: 1 } }));
    expect(tai(result, "sixteen-unrelated-flying")).toBe(60);
    expect(tai(result, "sixteen-unrelated")).toBe(0);
    expect(tai(result, "fake-single-wait")).toBe(2);
    expect(result.total).toBe(69);
  });

  it("scores the base 50 tai when the winning tile completed one of the 15 singles instead", () => {
    const result = scoreHand(hand, ctx({ winningTile: { suit: "m", rank: 4 } }));
    expect(tai(result, "sixteen-unrelated")).toBe(50);
    expect(tai(result, "sixteen-unrelated-flying")).toBe(0);
    // This particular hand's 4m happens to also be a genuine single wait
    // (+2) - see the dedicated 自摸/獨獨-in-special-hands describe block.
    expect(tai(result, "genuine-single-wait")).toBe(2);
    expect(result.total).toBe(59);
  });

  it("scores the base 50 tai when no winning tile is recorded", () => {
    const result = scoreHand(hand, ctx());
    expect(tai(result, "sixteen-unrelated")).toBe(50);
    expect(tai(result, "sixteen-unrelated-flying")).toBe(0);
  });
});

describe("PATTERNS: 不搭三相逢 (十六不搭: same 3 ranks across all 3 suits)", () => {
  it("scores an extra 20 tai when all 3 suits use the same 3 ranks", () => {
    const result = scoreHand("159m159t159b12345677z", ctx());
    expect(tai(result, "sixteen-unrelated-same-ranks")).toBe(20);
    expect(tai(result, "sixteen-unrelated")).toBe(50);
    expect(result.total).toBe(77);
  });

  it("doesn't score when the suits' ranks don't all match", () => {
    const result = scoreHand("147m147t258b11234567z", ctx());
    expect(tai(result, "sixteen-unrelated-same-ranks")).toBe(0);
  });

  it("doesn't score when the pair isn't an honor, even if all 3 suits' ranks still match", () => {
    // Same 1/5/9-across-all-3-suits shape as the worked example above, but
    // the doubled tile (the pair) is 5b instead of an honor - the ranks
    // used per suit are still {1,5,9} either way (a Set, so doubling an
    // existing rank doesn't add a 4th), so this would have wrongly scored
    // under the old (pair-blind) condition.
    const result = scoreHand("159m159t1559b1234567z", ctx());
    expect(tai(result, "sixteen-unrelated-same-ranks")).toBe(0);
    expect(tai(result, "sixteen-unrelated")).toBe(50);
  });
});

describe("PATTERNS: 不搭雜龍 (十六不搭: ranks span 1-9 across all 3 suits)", () => {
  it("scores an extra 20 tai when the 3 suits' ranks jointly cover 1-9 with no overlap", () => {
    const result = scoreHand("147m258b369t12344567z", ctx());
    expect(tai(result, "sixteen-unrelated-straight")).toBe(20);
    expect(tai(result, "sixteen-unrelated")).toBe(50);
    expect(result.total).toBe(77);
  });

  it("doesn't score when the suits' ranks overlap instead of jointly spanning 1-9", () => {
    const result = scoreHand("147m147t258b11234567z", ctx());
    expect(tai(result, "sixteen-unrelated-straight")).toBe(0);
  });

  it("doesn't score when the pair isn't an honor, even if the suits' ranks still jointly span 1-9", () => {
    // Same 147m/258b/369t shape as the worked example above, but the
    // doubled tile (the pair) is 4m instead of an honor.
    const result = scoreHand("1447m258b369t1234567z", ctx());
    expect(tai(result, "sixteen-unrelated-straight")).toBe(0);
    expect(tai(result, "sixteen-unrelated")).toBe(50);
  });
});

describe("PATTERNS: 自摸/獨獨 apply to the special hands too", () => {
  it("scores plain 自摸 (not 門清自摸) for a self-drawn 十三么 - these special hands deliberately never get the 門清 upgrade, since they're always concealed by construction anyway (see 門前清's own \"trivially true, not meaningful\" exclusion)", () => {
    const result = scoreHand("112349m19t19b1234567z", ctx({ selfDraw: true }));
    expect(tai(result, "self-draw")).toBe(1);
    expect(tai(result, "concealed-self-draw")).toBe(0);
    expect(result.total).toBe(168);
  });

  it("scores plain 自摸 (not 門清自摸) for a self-drawn 十六不搭", () => {
    const result = scoreHand("147m147t258b11234567z", ctx({ selfDraw: true }));
    expect(tai(result, "self-draw")).toBe(1);
    expect(tai(result, "concealed-self-draw")).toBe(0);
    expect(result.total).toBe(58);
  });

  it("scores 獨獨 for a 十三么 hand where the 食胡 tile was a genuine single wait", () => {
    const result = scoreHand("19m19t19b1234567z777z1m", ctx({ winningTile: { suit: "z", rank: 7 } }));
    expect(tai(result, "genuine-single-wait")).toBe(2);
  });

  it("doesn't score 獨獨 for a 十六不搭 hand with a genuine multi-way wait", () => {
    // Pre-completion "158m14t369b..." waits on 7t/8t/9t (t's third rank
    // just needs to sit >=3 away from both 1 and 4) - a true 3-way wait,
    // not a single one, even though the completed hand is still a valid
    // 十六不搭 either way.
    const result = scoreHand("158m147t369b11234567z", ctx({ winningTile: { suit: "t", rank: 7 } }));
    expect(tai(result, "genuine-single-wait")).toBe(0);
    expect(tai(result, "sixteen-unrelated")).toBe(50);
  });

  it("scores 假獨 for a 十三么 hand where the winning tile doubles as both the ordinary meld's edge and its own single", () => {
    // Pre-completion "19m1t789t19b12345677z" waits on 6t/9t - either
    // extends the already-complete 7t8t9t run at one edge or the other.
    // Winning on 9t specifically also duplicates 9t's own single-kind
    // requirement, the same "an alternate reading pins down the winning
    // tile" ambiguity 假獨 captures elsewhere via a duplicated rank.
    const result = scoreHand("19m1t7899t19b12345677z", ctx({ winningTile: { suit: "t", rank: 9 } }));
    expect(tai(result, "fake-single-wait")).toBe(2);
    expect(tai(result, "genuine-single-wait")).toBe(0);
    expect(tai(result, "thirteen-orphans")).toBe(160);
  });

  it("doesn't score 假獨 for the same 十三么 shape when won on the other edge (6t)", () => {
    const result = scoreHand("19m1t6789t19b12345677z", ctx({ winningTile: { suit: "t", rank: 6 } }));
    expect(tai(result, "fake-single-wait")).toBe(0);
    expect(tai(result, "genuine-single-wait")).toBe(0);
    expect(tai(result, "thirteen-orphans")).toBe(160);
  });
});

describe("PATTERNS: every purely-declared button pattern applies to the special hands too", () => {
  it("scores plain 叮 (not 門清叮) for a 十三么 hand - these special hands deliberately never get the 門清 upgrade, same reasoning as 自摸/門清自摸 above; 天叮/地叮 have no concealed-only upgrade of their own, so those apply as-is", () => {
    const plain = scoreHand("112349m19t19b1234567z", ctx({ riichi: "riichi" }));
    expect(tai(plain, "riichi")).toBe(5);
    expect(tai(plain, "concealed-riichi")).toBe(0);
    const heavenly = scoreHand("112349m19t19b1234567z", ctx({ riichi: "heavenly-riichi" }));
    expect(tai(heavenly, "heavenly-riichi")).toBe(60);
    const earthly = scoreHand("112349m19t19b1234567z", ctx({ riichi: "earthly-riichi" }));
    expect(tai(earthly, "earthly-riichi")).toBe(50);
  });

  it("scores plain 叮 (not 門清叮) for a 十六不搭 hand too", () => {
    const result = scoreHand("147m147t258b11234567z", ctx({ riichi: "riichi" }));
    expect(tai(result, "riichi")).toBe(5);
    expect(tai(result, "concealed-riichi")).toBe(0);
  });

  it("scores 一發/食叮 stacking on top of plain 叮 for a 十三么 hand", () => {
    const result = scoreHand("112349m19t19b1234567z", ctx({ riichi: "riichi", instantWin: true, eatRiichi: true }));
    expect(tai(result, "riichi")).toBe(5);
    expect(tai(result, "riichi-instant-win")).toBe(5);
    expect(tai(result, "riichi-eat")).toBe(5);
  });

  it("scores 四子內/雙響/天胡 for a 十六不搭 hand", () => {
    const result = scoreHand("147m147t258b11234567z", ctx({ earlyWin: "four", multiWin: "double" }));
    expect(tai(result, "early-win-four")).toBe(60);
    expect(tai(result, "multi-win-double")).toBe(5);
    expect(tai(scoreHand("147m147t258b11234567z", ctx({ selfDraw: true, heavenlyWin: "heaven" })), "heavenly-win")).toBe(160);
  });

  it("scores 七子內/三響/地胡 for a 嚦咕嚦咕 hand", () => {
    const result = scoreHand("1111m223344m5566777t", ctx({ earlyWin: "seven", multiWin: "triple" }));
    expect(tai(result, "early-win-seven")).toBe(30);
    expect(tai(result, "multi-win-triple")).toBe(10);
    expect(tai(scoreHand("1111m223344m5566777t", ctx({ heavenlyWin: "earth" })), "earthly-win")).toBe(120);
  });

  it("scores 莊 for all 3 special hands", () => {
    expect(tai(scoreHand("112349m19t19b1234567z", ctx({ dealerStreak: 2 })), "dealer-streak")).toBe(3);
    expect(tai(scoreHand("147m147t258b11234567z", ctx({ dealerStreak: 3 })), "dealer-streak")).toBe(5);
    expect(tai(scoreHand("1111m223344m5566777t", ctx({ dealerStreak: 1 })), "dealer-streak")).toBe(1);
  });

  it("scores 明絕 for 十三么/十六不搭 via the manual override - auto-detect is structurally always false here since these hands always have zero declared melds", () => {
    // The chosen winning tile isn't the hand's own duplicated (pair) kind
    // in either case, so the concealed-duplicate gate (see the 明絕/絕絕
    // manual override describe block above) doesn't block it here.
    const thirteenOrphans = scoreHand("112349m19t19b1234567z", ctx({ winningTile: { suit: "m", rank: 3 }, manualVisibleTripleWin: true }));
    expect(tai(thirteenOrphans, "visible-triple-win")).toBe(5);

    const sixteenUnrelated = scoreHand("147m147t258b11234567z", ctx({ winningTile: { suit: "m", rank: 1 }, manualVisibleTripleWin: true }));
    expect(tai(sixteenUnrelated, "visible-triple-win")).toBe(5);
  });

  it("blocks 絕絕's manual override for all 3 special hands, for two different reasons", () => {
    // 十三么/十六不搭: both always reduce to a genuine SINGLE wait right
    // before completion (whichever one orphan/unrelated kind's slot the
    // winning tile fills, or the one meld 十三么 tacks on, is the only
    // thing left open - the other 11-15 kinds are already locked in as
    // singles) - so isGenuineMultiWait is always false here, blocking 絕絕
    // specifically while leaving 明絕 (which doesn't care about wait count)
    // still reachable, per the test above.
    const thirteenOrphans = scoreHand(
      "112349m19t19b1234567z",
      ctx({ winningTile: { suit: "m", rank: 3 }, manualVisibleExhaustedMultiWait: true }),
    );
    expect(tai(thirteenOrphans, "visible-exhausted-multi-wait")).toBe(0);

    const sixteenUnrelated = scoreHand(
      "147m147t258b11234567z",
      ctx({ winningTile: { suit: "m", rank: 1 }, manualVisibleExhaustedMultiWait: true }),
    );
    expect(tai(sixteenUnrelated, "visible-exhausted-multi-wait")).toBe(0);

    // 嚦咕嚦咕 (eight pairs): blocked for the OTHER reason instead (or as
    // well) - every tile kind in a valid pairs hand is held at least twice
    // concealed by construction, so any winning tile choice always
    // collides with the concealed-duplicate gate regardless of wait count.
    const eightPairs = scoreHand(
      "1111m223344m5566777t",
      ctx({ winningTile: { suit: "m", rank: 1 }, manualVisibleTripleWin: true, manualVisibleExhaustedMultiWait: true }),
    );
    expect(tai(eightPairs, "visible-triple-win")).toBe(0);
    expect(tai(eightPairs, "visible-exhausted-multi-wait")).toBe(0);
  });
});

describe("PATTERNS: 無花/正花/爛花 apply to 十三么/十六不搭 too", () => {
  it("scores 無花 for a 十三么 hand with no bonus tiles", () => {
    const result = scoreHand("112349m19t19b1234567z", ctx());
    expect(tai(result, "no-flowers")).toBe(2);
  });

  it("scores 正花 for a 十三么 hand with a seat-wind-matching flower", () => {
    const parsed = parseScoringHand("112349m19t19b1234567z");
    parsed.bonusTiles.push({ kind: "flower", rank: 1 });
    const result = scoreParsedHand(parsed, ctx({ seatWind: 1 }));
    expect(tai(result, "correct-flower")).toBe(2);
    expect(tai(result, "no-flowers")).toBe(0);
  });

  it("scores 爛花 for a 十六不搭 hand with a non-matching flower", () => {
    const parsed = parseScoringHand("147m147t258b11234567z");
    parsed.bonusTiles.push({ kind: "flower", rank: 3 });
    const result = scoreParsedHand(parsed, ctx({ seatWind: 1 }));
    expect(tai(result, "wrong-flower")).toBe(2);
    expect(tai(result, "no-flowers")).toBe(0);
  });
});

describe("PATTERNS: 嚦咕嚦咕/嚦咕嚦咕八飛 (Eight Pairs)", () => {
  it("scores 底 + 嚦咕嚦咕 (50) when the pre-completion wait count is 2 or fewer", () => {
    // Pre-completion: 111m 223344m 5566777t - already has two kinds at
    // count 3 (1m and 7t). Whichever one stays "the triple," the other
    // must be bumped to 4 (2 pairs) to complete - exactly 2 valid
    // completions (1m or 7t), matching the user's own worked example.
    // This hand's own quad (1m) also picks up 明四歸 (5), and its 2m/5t
    // pairs pick up 將眼 (4), and using only 2 suits with no honors picks
    // up 缺一門 (10) - all separately-tested elsewhere; only 嚦咕嚦咕
    // itself is asserted here.
    const result = scoreHand("1111m223344m5566777t", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(tai(result, "eight-pairs")).toBe(50);
    expect(tai(result, "eight-pairs-flying")).toBe(0);
  });

  it("scores 底 + 嚦咕嚦咕 (50) for a genuine single wait too", () => {
    // Pre-completion: 11223344t 77889m 777z - everything already paired
    // except 9m (a lone single) and 7z (already the triple) - only 9m
    // completes it.
    const result = scoreHand("11223344t778899m777z", ctx({ winningTile: { suit: "m", rank: 9 } }));
    expect(tai(result, "eight-pairs")).toBe(50);
    expect(tai(result, "eight-pairs-flying")).toBe(0);
  });

  it("scores 底 + 嚦咕嚦咕八飛 (60) when the pre-completion hand is all-even (a clean 8-pairs shape)", () => {
    // Pre-completion: 5555t 7777t 9999m 11z 7z - every kind is at an even
    // count (4,4,4,2) already, so this counts as an 8-way wait even though
    // 5t/7t/9m are already at their 4-copy cap and can't literally be
    // drawn again - only 1z/7z remain drawable, but the shape itself is
    // what counts per the user's clarified rule.
    // This hand's 5t quad also picks up 將眼 (4, rank 5) and 暗四歸 (15,
    // the found quad kind not matching the claimed 1z) - separately
    // tested elsewhere; only 嚦咕嚦咕八飛 itself is asserted here.
    const result = scoreHand("5555t7777t9999m111z77z", ctx({ winningTile: { suit: "z", rank: 1 } }));
    expect(tai(result, "eight-pairs-flying")).toBe(60);
    expect(tai(result, "eight-pairs")).toBe(0);
  });

  it("falls back to the base 50 tai when no winning tile is recorded", () => {
    const result = scoreHand("1111m223344m5566777t", ctx());
    expect(tai(result, "eight-pairs")).toBe(50);
    expect(tai(result, "eight-pairs-flying")).toBe(0);
  });

  it("doesn't fire for an ordinary hand", () => {
    const result = scoreHand("123456789m111z234t22b", ctx());
    expect(tai(result, "eight-pairs")).toBe(0);
    expect(tai(result, "eight-pairs-flying")).toBe(0);
  });

  it("isn't recognized when any meld is declared", () => {
    expect(() => scoreHand("(123m)9999m1122334455t", ctx())).toThrow(ScoringError);
  });

  it("doesn't pollute a normal decomposition's score just because the same tiles also happen to satisfy 嚦咕嚦咕's per-kind-count check", () => {
    // 4 identical runs - also passes 嚦咕嚦咕's structural check (1m/2m/3m
    // at 4 copies each) - but 一色四同順 (160) far outscores 嚦咕嚦咕 (50),
    // so the normal reading should win outright, with no stray
    // eight-pairs/eight-pairs-flying entries anywhere in the result.
    const result = scoreHand("123m123m123m123m456b22z", ctx());
    expect(tai(result, "quadruple-identical-sequences-hidden")).toBe(160);
    expect(tai(result, "eight-pairs")).toBe(0);
    expect(tai(result, "eight-pairs-flying")).toBe(0);
    expect(result.second).toBeUndefined();
  });
});

describe("PATTERNS: 明/暗四歸 applies within 嚦咕嚦咕 too", () => {
  it("scores 明四歸 when the winning tile completed a 4-copy kind, claimed", () => {
    const result = scoreHand("11112233445566m777z", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(tai(result, "orphans-four-return-open")).toBe(5);
    expect(tai(result, "orphans-four-return-hidden")).toBe(0);
  });

  it("scores 暗四歸 for the same shape when concealed", () => {
    const result = scoreHand("11112233445566m777z", ctx());
    expect(tai(result, "orphans-four-return-hidden")).toBe(15);
    expect(tai(result, "orphans-four-return-open")).toBe(0);
  });

  it("stacks both 明四歸 and 暗四歸 at once when the hand holds two separate quads", () => {
    // 1m and 5t are each held all 4 copies (2 distinct quads, using 4 of
    // the 8 pairs between them) - the winning tile completes the 1m quad
    // (claimed, not self-drawn) so only that one is 明; the 5t quad, never
    // touched by the winning tile, is 暗.
    const result = scoreHand("1111m223344m5555t777z", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(tai(result, "orphans-four-return-open")).toBe(5);
    expect(tai(result, "orphans-four-return-hidden")).toBe(15);
  });

  it("stacks 暗四歸 across three simultaneous quads", () => {
    const result = scoreHand("1111m5555t9999b22z777z", ctx());
    expect(tai(result, "orphans-four-return-hidden")).toBe(45);
    expect(tai(result, "orphans-four-return-open")).toBe(0);
  });

  // A 嚦咕嚦咕 quad is a single 4-tile meld (see eightPairsQuadKinds) -
  // shown split into its 2 constituent pairs as 2 groups within one row,
  // same treatment as middle-tile-pair's own quad row (not one row of all
  // 4 tiles bundled together).
  it("shows each quad's row split into its 2 pairs - 11122223333445555m has 3 quads (2m, 3m, 5m)", () => {
    const c = ctx();
    const result = scoreHand("11122223333445555m", c);
    expect(tai(result, "orphans-four-return-hidden")).toBe(45); // 3 quads x 15
    const rows = patternTiles(result, "orphans-four-return-hidden", c);
    expect(rows).toHaveLength(3);
    for (const row of rows ?? []) {
      expect(row).toHaveLength(2);
      expect(row[0]).toHaveLength(2);
      expect(row[1]).toHaveLength(2);
    }
  });
});

describe("PATTERNS: other patterns reused within 嚦咕嚦咕 (per the user's own list)", () => {
  it("scores 小五門齊 when all 5 categories are touched, without needing a dedicated meld per category", () => {
    const result = scoreHand("1199m1199t1199b11z555z", ctx());
    expect(tai(result, "small-five-suits")).toBe(10);
    expect(tai(result, "big-five-suits")).toBe(0);
  });

  it("scores 斷么 when every tile is ranked 2-8 with no honors", () => {
    const result = scoreHand("223344556677m22t888t", ctx());
    expect(tai(result, "all-simples")).toBe(10);
  });

  it("scores 缺一門 when only 2 numbered suits are used and no honors are present", () => {
    const result = scoreHand("11223344m556677t888t", ctx());
    expect(tai(result, "missing-one-suit")).toBe(10);
  });

  it("scores 缺五 when no tile is ranked 5 and no honors are present", () => {
    const result = scoreHand("1144m2266999t338877b", ctx());
    expect(tai(result, "no-fives")).toBe(10);
  });

  it("scores 大於五 (excluding 缺五) when every tile is ranked 6-9", () => {
    const result = scoreHand("66778899m667788999t", ctx());
    expect(tai(result, "greater-than-five")).toBe(40);
    expect(tai(result, "no-fives")).toBe(0);
  });

  it("scores 小於五 (excluding 缺五) when every tile is ranked 1-4", () => {
    const result = scoreHand("11223344m112233444t", ctx());
    expect(tai(result, "less-than-five")).toBe(40);
    expect(tai(result, "no-fives")).toBe(0);
  });

  it("scores 三寶 (stacking with its constituents) when 缺五 + 斷么 + 清一色 all hold at once", () => {
    const result = scoreHand("22223333446677888m", ctx());
    expect(tai(result, "three-treasures")).toBe(40);
    expect(tai(result, "no-fives")).toBe(10);
    expect(tai(result, "all-simples")).toBe(10);
    expect(tai(result, "full-flush")).toBe(120);
  });

  it("scores 混帶X when every non-honor pair/quad group shares a rank with the pair - reuses commonRankAcrossNonHonorMelds as-is", () => {
    // 2222m/2222t/2222b (3 quads, all rank 2) + 111z/22z (the tripled kind
    // + the pair). Every non-honor group here is single-rank by
    // construction, so "every non-honor meld contains rank 2" is trivially
    // checkable the same way it is for an ordinary hand's triplets - this
    // was previously missing entirely from scoreEightPairs' own reused-
    // pattern list, so it never fired for any 嚦咕嚦咕 hand at all.
    const result = scoreHand("2222m2222t2222b11122z", ctx());
    expect(tai(result, "mixed-common-rank")).toBe(30);
    expect(tai(result, "eight-pairs")).toBe(50);
  });

  it("doesn't score 混帶X for a 嚦咕嚦咕 hand with no shared rank across its non-honor groups", () => {
    const result = scoreHand("1122m3344t5566b11122z", ctx());
    expect(tai(result, "mixed-common-rank")).toBe(0);
  });

  it("scores 三元嚦咕 when all 3 dragon kinds are merely present - no triplet or pair-role required", () => {
    // The user's own example: 5z/6z/7z all sit as plain pairs, nothing
    // upgraded to a triplet, nothing acting as "the pair" in the 小三元
    // sense - still qualifies.
    const result = scoreHand("112233m22333t556677z", ctx());
    expect(tai(result, "eight-pairs-three-dragons")).toBe(20);
  });

  it("scores 三風嚦咕 when at least 3 wind kinds are present", () => {
    const result = scoreHand("11223344555m112233z", ctx());
    expect(tai(result, "eight-pairs-three-winds")).toBe(15);
    expect(tai(result, "eight-pairs-four-winds")).toBe(0);
  });

  it("scores 四喜嚦咕 (excluding 三風嚦咕) when all 4 wind kinds are present", () => {
    const result = scoreHand("112233444m11223344z", ctx());
    expect(tai(result, "eight-pairs-four-winds")).toBe(60);
    expect(tai(result, "eight-pairs-three-winds")).toBe(0);
  });

  it("scores 清老頭 (excluding 混老頭) for an all-terminals hand", () => {
    const result = scoreHand("11119999m1199t11999b", ctx());
    expect(tai(result, "pure-terminal-triplets")).toBe(200);
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
  });

  it("scores 混老頭 for a mixed terminals-and-honors hand", () => {
    const result = scoreHand("11119999m1199t11b111z", ctx());
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(100);
  });

  it("scores 混一色 (excluding nothing extra) for one numbered suit plus honors", () => {
    const result = scoreHand("1122334455m1122333z", ctx());
    expect(tai(result, "half-flush")).toBe(40);
  });

  it("scores 清一色 for a single pure numbered suit", () => {
    const result = scoreHand("11223344556677888m", ctx());
    expect(tai(result, "full-flush")).toBe(120);
  });

  it("scores 字一色 for an all-honors hand, excluding 混老頭 (which needs at least one terminal)", () => {
    const result = scoreHand("11112233445566777z", ctx());
    expect(tai(result, "all-honors")).toBe(160);
    expect(tai(result, "mixed-terminal-honor-triplets")).toBe(0);
  });

  it("never scores 門前清 for a 嚦咕嚦咕 hand", () => {
    const result = scoreHand("1111m223344m5566777t", ctx());
    expect(tai(result, "concealed-except-kongs")).toBe(0);
  });
});

describe("PATTERNS: 將眼 stacks per qualifying pair in 嚦咕嚦咕 (not just one)", () => {
  it("fires once per pair/quad at rank 2, 5, or 8 - 3 times here for 6 tai total", () => {
    const result = scoreHand("2255m88t11224447766z", ctx());
    expect(tai(result, "middle-tile-pair")).toBe(6);
  });

  it("doesn't count a quad's extra pair-unit if its rank isn't 2/5/8", () => {
    const result = scoreHand("1111m3344667799t111z", ctx());
    expect(tai(result, "middle-tile-pair")).toBe(0);
  });

  // A quad (4 copies of one kind) stays a single 4-tile meld in the data
  // model (see scoreEightPairs) and counts as *two* of the 8 pairs - one
  // row of all 4 tiles (it's one kind, not two independent instances),
  // split into its 2 constituent pairs as 2 groups within that row.
  it("shows each qualifying quad as one row of 4 tiles, split into its 2 pairs - 555t22225555m2222t99t has 3 quads at rank 2/5/8", () => {
    const c = ctx();
    const result = scoreHand("555t22225555m2222t99t", c);
    expect(tai(result, "middle-tile-pair")).toBe(12); // 6 pair-units x 2
    const rows = patternTiles(result, "middle-tile-pair", c);
    expect(rows).toHaveLength(3); // one row per qualifying kind (2m, 5m, 2t), not per pair-unit
    for (const row of rows ?? []) {
      expect(row).toHaveLength(2); // each quad's row is 2 groups...
      expect(row[0]).toHaveLength(2); // ...of 2 tiles each (never the full 4-tile block as one group)
      expect(row[1]).toHaveLength(2);
    }
  });
});

describe("PATTERNS: 無花/正花/爛花/無字/無字花 apply to 嚦咕嚦咕 too", () => {
  it("scores 無字花 (not just 無花) for an honor-free 嚦咕嚦咕 hand with no bonus tiles", () => {
    const result = scoreHand("11223344556677m888m", ctx());
    expect(tai(result, "no-honors-no-flowers")).toBe(10);
    expect(tai(result, "no-honors")).toBe(0); // excluded by 無字花
    expect(tai(result, "no-flowers")).toBe(0); // excluded by 無字花
  });

  it("scores plain 無花 (not 無字花) when honors are present, even with no bonus tiles", () => {
    const result = scoreHand("112233445566m11z777z", ctx());
    expect(tai(result, "no-flowers")).toBe(2);
    expect(tai(result, "no-honors-no-flowers")).toBe(0);
  });
});

describe("PATTERNS: 自摸/獨獨 apply to 嚦咕嚦咕 too", () => {
  it("scores plain 自摸 (not 門清自摸) for a self-drawn 嚦咕嚦咕 - deliberately never gets the 門清 upgrade, same reasoning as 十三么/十六不搭", () => {
    const result = scoreHand("1111m223344m5566777t", ctx({ selfDraw: true }));
    expect(tai(result, "self-draw")).toBe(1);
    expect(tai(result, "concealed-self-draw")).toBe(0);
  });

  it("scores 獨獨 when the pre-completion 嚦咕嚦咕 wait was genuinely single", () => {
    const result = scoreHand("112233445566z777z99m", ctx({ winningTile: { suit: "m", rank: 9 } }));
    expect(tai(result, "genuine-single-wait")).toBe(2);
  });

  it("scores 假獨 for a 嚦咕嚦咕 hand with two already-tripled kinds - drawing the 4th of either quads it while the other stays a plain triple", () => {
    // Pre-completion "225577t8844222b111m" already sits at 3 copies of
    // both 2b and 1m - waits on either's 4th copy (2b or 1m). Whichever
    // wins becomes a quad while the other stays the fixed "triple" slot.
    const resultB = scoreHand("225577t8844222b2b111m", ctx({ winningTile: { suit: "b", rank: 2 } }));
    expect(tai(resultB, "fake-single-wait")).toBe(2);
    expect(tai(resultB, "genuine-single-wait")).toBe(0);
    expect(tai(resultB, "eight-pairs")).toBe(50);

    const resultM = scoreHand("225577t8844222b111m1m", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(tai(resultM, "fake-single-wait")).toBe(2);
    expect(tai(resultM, "genuine-single-wait")).toBe(0);
    expect(tai(resultM, "eight-pairs")).toBe(50);
  });

  it("doesn't score 假獨 for the same dual-already-tripled shape without a 食胡 tile set", () => {
    const result = scoreHand("225577t8844222b2b111m", ctx());
    expect(tai(result, "fake-single-wait")).toBe(0);
  });

  it("doesn't score 假獨 for a clean 嚦咕嚦咕 completion (8 pairs, one cleanly upgraded to a triple)", () => {
    const result = scoreHand("1122334455667788m1m", ctx({ winningTile: { suit: "m", rank: 1 } }));
    expect(tai(result, "fake-single-wait")).toBe(0);
  });
});

describe("PATTERNS: 嚦咕雙食 (same tiles valid as both 嚦咕嚦咕 and an ordinary hand)", () => {
  it("sums both readings' totals and exposes both as `matched`/`second`", () => {
    // 112233m + 667788t + 777z + 55z: reads either as 3 pairs of runs in
    // m/t (123m+123m, 678t+678t) + 777z + 55z (ordinary hand), or as 7
    // pairs (1m,2m,3m,6t,7t,8t,5z) + 1 triple (7z) (嚦咕嚦咕).
    const result = scoreHand("112233m667788t777z55z", ctx());
    expect(result.second).toBeDefined();
    expect(tai(result, "eight-pairs")).toBe(50);
    const secondTai = (id: string) => result.second!.matched.find((m) => m.pattern.id === id)?.tai ?? 0;
    expect(secondTai("two-separate-identical-sequences-hidden")).toBe(40);
    expect(result.total).toBe(result.matched.reduce((s, m) => s + m.tai, 0) + result.second!.matched.reduce((s, m) => s + m.tai, 0));
  });

  it("doesn't set `second` when only one reading is valid", () => {
    const result = scoreHand("1111m223344m5566777t", ctx());
    expect(result.second).toBeUndefined();
  });

  it("keeps the readings apart as it travels to the table (scoreView's `second`)", () => {
    const result = scoreHand("112233m667788t777z55z", ctx());
    const view = scoreView(result);
    expect(view.second).toBe(result.matched.length);
    expect(view.patterns.slice(0, view.second).some((p) => p.id === "eight-pairs")).toBe(true);
    expect(view.patterns.slice(view.second).some((p) => p.id === "eight-pairs")).toBe(false);
    expect(scoreView(scoreHand("1111m223344m5566777t", ctx())).second).toBeUndefined();
  });
});

describe("isDealer", () => {
  it("is true only when seat wind is East", () => {
    expect(isDealer(ctx({ seatWind: 1 }))).toBe(true);
    expect(isDealer(ctx({ seatWind: 2 }))).toBe(false);
  });
});

// Representative sample across TaiPattern.tiles' implementation
// categories, per the feature's own scoping (not exhaustive over all
// ~110 patterns that implement it - see docs/scoring-rules.md and the
// PatternRow UI in App.tsx for the full picture).
function patternTiles(result: ReturnType<typeof scoreHand>, id: string, gameCtx: GameContext) {
  return result.matched.find((m) => m.pattern.id === id)?.pattern.tiles?.(result.hand, gameCtx);
}

describe("PATTERNS: TaiPattern.tiles (tap-to-expand tile breakdowns)", () => {
  it("將眼: points at just the pair, e.g. 55t out of 123456789m111222z55t - a single row", () => {
    const c = ctx();
    const result = scoreHand("123456789m111222z55t", c);
    expect(tai(result, "middle-tile-pair")).toBe(2);
    expect(patternTiles(result, "middle-tile-pair", c)).toEqual([
      [
        [
          { suit: "t", rank: 5 },
          { suit: "t", rank: 5 },
        ],
      ],
    ]);
  });

  it("三元牌: each dragon meld is its own row, stacking", () => {
    const c = ctx();
    const result = scoreHand("555z666z123m456m789m22b", c);
    expect(tai(result, "dragon-tile")).toBe(4); // 2 dragon melds x 2
    expect(patternTiles(result, "dragon-tile", c)).toEqual([
      [[{ suit: "z", rank: 5 }, { suit: "z", rank: 5 }, { suit: "z", rank: 5 }]],
      [[{ suit: "z", rank: 6 }, { suit: "z", rank: 6 }, { suit: "z", rank: 6 }]],
    ]);
  });

  it("明清龍/暗清龍: a ResolvedMeld[][]-backed stacking pattern - only the specific 789m copy the claimed tile completed shows under -open, the other under -hidden, each its own single row", () => {
    // Same duplicate-789m-segment hand used to verify the isMeldOpen fix
    // (see the 明清龍/暗清龍 describe block above).
    const c = ctx({ winningTile: { suit: "m", rank: 9 } });
    const result = scoreHand("123m456m789m789m234t22z", c);
    expect(tai(result, "pure-straight-open")).toBe(10);
    expect(tai(result, "pure-straight-hidden")).toBe(20);
    const expectedRow = [
      [{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }],
      [{ suit: "m", rank: 4 }, { suit: "m", rank: 5 }, { suit: "m", rank: 6 }],
      [{ suit: "m", rank: 7 }, { suit: "m", rank: 8 }, { suit: "m", rank: 9 }],
    ];
    expect(patternTiles(result, "pure-straight-open", c)).toEqual([expectedRow]);
    expect(patternTiles(result, "pure-straight-hidden", c)).toEqual([expectedRow]);
  });

  it("單色步步高: 3 overlapping ascending-sequence instances render as 3 separate rows - 123234345456567m11z", () => {
    // The user's own worked example: 5 runs shifted by 1 rank each
    // (123/234/345/456/567m) form 3 overlapping combineSegments-style
    // instances - [123,234,345], [234,345,456], [345,456,567] - each of
    // which should be its own row, not all flattened together.
    const c = ctx();
    const result = scoreHand("123m234m345m456m567m11z", c);
    expect(tai(result, "same-suit-consecutive-hidden")).toBe(90); // 3 instances x 30
    expect(patternTiles(result, "same-suit-consecutive-hidden", c)).toEqual([
      [[{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }], [{ suit: "m", rank: 2 }, { suit: "m", rank: 3 }, { suit: "m", rank: 4 }], [{ suit: "m", rank: 3 }, { suit: "m", rank: 4 }, { suit: "m", rank: 5 }]],
      [[{ suit: "m", rank: 2 }, { suit: "m", rank: 3 }, { suit: "m", rank: 4 }], [{ suit: "m", rank: 3 }, { suit: "m", rank: 4 }, { suit: "m", rank: 5 }], [{ suit: "m", rank: 4 }, { suit: "m", rank: 5 }, { suit: "m", rank: 6 }]],
      [[{ suit: "m", rank: 3 }, { suit: "m", rank: 4 }, { suit: "m", rank: 5 }], [{ suit: "m", rank: 4 }, { suit: "m", rank: 5 }, { suit: "m", rank: 6 }], [{ suit: "m", rank: 5 }, { suit: "m", rank: 6 }, { suit: "m", rank: 7 }]],
    ]);
  });

  it("老少上: a count-only stacking pattern (no ResolvedMeld[][] helper) - recomputes the contributing 123m/789m melds directly, as a single row", () => {
    const c = ctx();
    const result = scoreHand("123m789m456t567t345b22z", c);
    expect(tai(result, "old-young-run")).toBe(3); // 1 instance x 3
    expect(patternTiles(result, "old-young-run", c)).toEqual([
      [
        [{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }],
        [{ suit: "m", rank: 7 }, { suit: "m", rank: 8 }, { suit: "m", rank: 9 }],
      ],
    ]);
  });

  it("老少上: 2 duplicated 123m instances plus a 123t/789t one span 2 suits - 3 separate rows, not 2 rows lumped by suit", () => {
    const c = ctx();
    const result = scoreHand("123m123m789m123t789t11z", c);
    expect(tai(result, "old-young-run")).toBe(9); // 3 instances x 3
    expect(patternTiles(result, "old-young-run", c)).toEqual([
      [[{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }], [{ suit: "m", rank: 7 }, { suit: "m", rank: 8 }, { suit: "m", rank: 9 }]],
      [[{ suit: "m", rank: 1 }, { suit: "m", rank: 2 }, { suit: "m", rank: 3 }], [{ suit: "m", rank: 7 }, { suit: "m", rank: 8 }, { suit: "m", rank: 9 }]],
      [[{ suit: "t", rank: 1 }, { suit: "t", rank: 2 }, { suit: "t", rank: 3 }], [{ suit: "t", rank: 7 }, { suit: "t", rank: 8 }, { suit: "t", rank: 9 }]],
    ]);
  });

  it("混一色: a whole-hand structural pattern has no tiles function - showing the whole hand back isn't a breakdown", () => {
    const c = ctx();
    const result = scoreHand("123m456m789m123m111z22z", c);
    expect(tai(result, "half-flush")).toBe(40);
    expect(patternTiles(result, "half-flush", c)).toBeUndefined();
  });

  it("context-only patterns (自摸, riichi, dealer streak, ...) have no tiles function at all", () => {
    // A declared meld keeps this from also being 門前清 - concealed-self-
    // draw's own excludes: ["self-draw"] would otherwise suppress the very
    // pattern this test wants to check.
    const c = ctx({ selfDraw: true });
    const result = scoreHand("(123m)456m789m111z234t22b", c);
    expect(tai(result, "self-draw")).toBe(1);
    expect(patternTiles(result, "self-draw", c)).toBeUndefined();
  });
});

// A broad corpus of hand notations already exercised precisely elsewhere in
// this file - reused here as-is (not hand-picked for this purpose) for one
// broad, unopinionated sweep: for every pattern that matches on any of
// these hands, its tiles() (if it has one) must not throw and must only
// ever point at tiles that are genuinely part of that hand. This is a
// smoke test, not a precision one - it won't catch one *specific* tile
// being wrong (the tests above already do that for a representative
// sample), just a crash or a tile that doesn't belong to the hand at all
// (e.g. a stray suit/rank typo in one of TaiPattern.tiles' ~110
// implementations, most of which were mechanically edited together - see
// the "Show each stacking instance's tiles on its own row" change).
const SMOKE_TEST_HANDS = [
  "(1111z)123456789m234t22b",
  "(111m)(222m)(333m)(456t)123t11z",
  "(111z)(222z)(333z)(444z)(555z)66z",
  "(111z)(222z)(333z)(444z)123b22t",
  "(111z)(222z)(333z)123456t22b",
  "(111z)(222z)(333z)123456t44z",
  "(111z)(222z)(333z)345m789m88b",
  "(111z)(222z)(333z)345m789t44b",
  "(111z)(222z)123456789m22b",
  "(111z)(222z)123456789m33z",
  "(111z)123456789m234t22b",
  "(123m)(456m)(789m)(789m)234t22b",
  "(123m)119m19t19b1234567z",
  "(123m)123m456t789t111z22b",
  "(123m)234m456t567t789b99b",
  "(123m)456m789m111z234t22b",
  "(123m)7m258t369b1234567z",
  "(123m)9999m1122334455t",
  "(222m)123m777m999b777t11z",
  "(234m)234m234t234t234b22z",
  "(333m)(111z)(222z)123m789t44b",
  "(333m)(111z)(222z)345m789t44b",
  "(333m)(666m)(567m)345m789t11z",
  "(345m)(456m)(567m)456m789t22z",
  "(456m)456m456t456b111z22z",
  "(456t)567m678b111z333z22z",
  "(555z)(666z)(777z)123456t22b",
  "(555z)(666z)123456789m22b",
  "(555z)(666z)123456789m77z",
  "(567m)567t567b111z222z33z",
  "(777t)(888t)(555t)34566789t",
  "(789m)123456789m234t22b",
  "(888t)123m456m789t111z22b",
  "11112233445566777z",
  "11112233445566m777z",
  "11119999m1199t11999b",
  "11119999m1199t11b111z",
  "11119m19t19b12345677z",
  "[1111m][2222m][3333m][4444m][5555t]66t",
  "1111m223344m5555t777z",
  "1111m223344m5566777t",
  "1111m3344667799t111z",
  "1111m5555t9999b22z777z",
  "[1111m]999m456t789t234b22b",
  "[1111z]123456789m234t22b",
  "[1111z][2222z]123456789m22b",
  "111222333m111z456b22t",
  "111222333m444555t22b",
  "11122345678999m111z",
  "111239m19t19b1234567z",
  "111m111t111b777m777b11z",
  "111m222m333m444m555m22z",
  "111m222m333m555t666t22b",
  "111m222m444m555m33m789t",
  "111m22m456t789t234b678b",
  "111m333m456t789t234b22b",
  "111m333m555m456t789b22b",
  "111m333m555m777m456t22t",
  "111m333m555m777t99t999b",
  "111m999m111t999t999b11b",
  "111m999m111z555z999t11b",
  "111m999m456t789t234b22b",
  "111z222z555z666z123m33z",
  "111z222z555z666z333t22b",
  "112233444m11223344z",
  "11223344555m112233z",
  "11223344556677888m",
  "1122334455667788m1m",
  "11223344556677m888m",
  "112233445566m11z777z",
  "112233445566z777z99m",
  "1122334455m1122333z",
  "11223344m112233444t",
  "11223344m556677t888t",
  "11223344t778899m777z",
  "112233m22333t556677z",
  "112233m667788t777z55z",
  "112349m19t19b1234567z",
  "1144m2266999t338877b",
  "1199m1199t1199b11z555z",
  "119m19t19b555b1234567z",
  "123123678678m777b11z",
  "123234345m333b111z22t",
  "123234345m333b111z22z",
  "123234345m333b111z33t",
  "123234345m333b123t11z",
  "123234m123t123b11122z",
  "123234m222234t123b22b",
  "123456789m111222z55t",
  "123456789m111z234t22b",
  "123456789m111z555z22m",
  "123456789m123m456m22m",
  "123456789m234t567t22b",
  "123456789m234t678t11b",
  "123456789m234t678t22b",
  "123456789m234t678t22z",
  "123456789m234t678t55b",
  "123456789m234t678t55t",
  "123456m234567t34599b",
  "123m11t22b",
  "123m123b123m11122233z",
  "123m123b123m123t111z11b",
  "123m123b678t678b111z22z",
  "123m123m123m123m456b22z",
  "123m123m123m123m456t55z",
  "123m123m123m456t789b22z",
  "123m123m123t456b111z22z",
  "123m123m123t456b789b11z",
  "123m123m123t678b678t77z",
  "123m123m456m234t345b11z",
  "123m123m456m789m789m55z",
  "123m123m456t789t111z22b",
  "123m123m678m678m678m33m",
  "123m123m678t678t456b22z",
  "123m123m789m456t567t22b",
  "123m123m789m789m456t22b",
  "123m222m777m999b777t11z",
  "123m234m123t123b111z22m",
  "123m234m123t234t123b44b",
  "123m234m22m789t789b111z",
  "123m234m345m345m111z22b",
  "123m234m345m456m111z22z",
  "123m234m345m456m567m11z",
  "123m234m345m456m567m22z",
  "123m234m345m789t111z22b",
  "123m234m456t567t789b99b",
  "123m234m678t111z789b22z",
  "123m345m567m111z789t22b",
  "123m345m567m567m111z22b",
  "123m456m123t111z789b11b",
  "123m456m789m123m111z22z",
  "123m456m789m789m234t22z",
  "123m456m789t111z234b22b",
  "123m456m789t111z789b22b",
  "123m456t678b111z555z99m",
  "123m456t789t678b111z55z",
  "123m678m123t789t678b44b",
  "123m789m123t111z789b11b",
  "123m789m123t111z789b22b",
  "123m789m123t789b999t11b",
  "123m789m123t789b999t22z",
  "123m789m123t789t123b22b",
  "123m789m123t789t123b55z",
  "123m789m123t789t123b99b",
  "123m789m123t789t789b11b",
  "123m789m456t567t345b22z",
  "123t234b345t456m567m77z",
  "1447m258b369t1234567z",
  "147m147t2258b1234567z",
  "147m147t258b11234567z",
  "147m248t369b11234567z",
  "147m258b369t12344567z",
  "158m147t369b11234567z",
  "159m159t1559b1234567z",
  "159m159t159b12345677z",
  "19m19t19b1234567z777z1m",
  "19m19t19b1234567z999b7z",
  "19m1t6789t19b12345677z",
  "19m1t7899t19b12345677z",
  "22223333446677888m",
  "222b444b777b66b444m111z",
  "222m[3333m]456t789t789b22b",
  "222m333m789t456b789b11z",
  "222m333t44b555m666t777b",
  "223344556677m22t888t",
  "22334455m111z789t789b",
  "225577t8844222b111m1m",
  "225577t8844222b2b111m",
  "2255m88t11224447766z",
  "234m234m234m234t234b22z",
  "234m234m345m456m777t99b",
  "234m234t567b789b111z22z",
  "234m345t456b111z333z22z",
  "234m567m234t567t234b66b",
  "234t234t678b678b678b33t",
  "234t234t678t678t678t33t",
  "234t345m456b567m678t55z",
  "234t345m456b567t678m55z",
  "333m[3333b]456m789t111z33t",
  "333m444m555m789t111z22b",
  "333m444m789t456b789b22m",
  "333t[4444m]555b111z678t22z",
  "345t345t345b345b345m55z",
  "444m123b456b789b111z44t",
  "444t555b678m111z222z33m",
  "456m456m456t456b111z22z",
  "5555t7777t9999m111z77z",
  "555m555t555b111z123b22z",
  "555t555b123m456m111z22z",
  "555z666z123m456m789m22b",
  "567m567t567b111z222z33z",
  "66778899m667788999t",
  "678m789m678t789t678b99b",
  "789m456m123t111z789b22b",];

describe("PATTERNS: TaiPattern.tiles - smoke test across every pattern", () => {
  it("never throws, and only ever points at tiles genuinely part of the hand", () => {
    let checkedPatterns = 0;
    const seenPatternIds = new Set<string>();
    for (const notation of SMOKE_TEST_HANDS) {
      // A handful of patterns only ever fire under a non-default ctx (a
      // 食胡 tile set, or a self-drawn win) - try a small spread of ctx
      // variants per hand, deriving a plausible winningTile from the
      // hand's own pair, so this sweep's coverage isn't limited to
      // whatever happens to fire under ctx()'s all-defaults alone.
      let pairTile = null;
      try {
        pairTile = scoreHand(notation, ctx()).hand.pair[0] ?? null;
      } catch {
        continue; // unparseable under default ctx - not this test's concern
      }
      const ctxVariants = [ctx(), ctx({ selfDraw: true })];
      if (pairTile) {
        ctxVariants.push(ctx({ winningTile: pairTile }), ctx({ winningTile: pairTile, selfDraw: true }));
      }
      for (const c of ctxVariants) {
        let result: ReturnType<typeof scoreHand>;
        try {
          result = scoreHand(notation, c);
        } catch {
          continue;
        }
        const readings = [result, result.second].filter((r): r is NonNullable<typeof r> => !!r);
        for (const reading of readings) {
          const handTileKeys = new Set([...reading.hand.melds.flatMap((m) => m.tiles), ...reading.hand.pair].map(tileKey));
          for (const { pattern } of reading.matched) {
            const tilesFn = pattern.tiles;
            if (!tilesFn) continue;
            checkedPatterns++;
            seenPatternIds.add(pattern.id);
            let rows: ReturnType<NonNullable<typeof tilesFn>> = [];
            expect(() => {
              rows = tilesFn(reading.hand, c);
            }, `${pattern.id} threw for ${notation}`).not.toThrow();
            for (const row of rows) {
              expect(row.length, `${pattern.id} returned an empty row for ${notation}`).toBeGreaterThan(0);
              for (const group of row) {
                expect(group.length, `${pattern.id} returned an empty group for ${notation}`).toBeGreaterThan(0);
                for (const tile of group) {
                  expect(handTileKeys.has(tileKey(tile)), `${pattern.id} pointed at a tile not in the hand for ${notation}`).toBe(true);
                }
              }
            }
          }
        }
      }
    }
    // Sanity on the smoke test itself - if either of these drops far
    // below what this corpus is known to reach, the corpus or matching
    // broke silently rather than the coverage being genuine. (Whole-hand-
    // structural patterns dropped their tiles function entirely - see
    // "Drop the whole-hand tiles breakdown" - shrinking the reachable
    // pattern count from ~99 to ~71.)
    expect(checkedPatterns).toBeGreaterThan(900);
    expect(seenPatternIds.size).toBeGreaterThan(65);
  });
});

describe("PATTERNS: 十三么/嚦咕嚦咕's 3-tile group, when honors, earns 2 tai like any honor meld", () => {
  it("十三么: a dragon triplet picks up 三元牌, the seat wind 正位風, another wind 爛位風", () => {
    expect(tai(scoreHand("119m19t19b1234567z777z", ctx()), "dragon-tile")).toBe(2);
    expect(tai(scoreHand("119m19t19b1234567z111z", ctx({ seatWind: 1 })), "correct-seat-wind")).toBe(2);
    expect(tai(scoreHand("119m19t19b1234567z222z", ctx({ seatWind: 1 })), "wrong-seat-wind")).toBe(2);
  });

  it("十三么: the 12 single-tile placeholders never count as honor melds of their own, and a non-honor meld earns nothing", () => {
    const result = scoreHand("119m19t19b1234567z123m", ctx());
    expect(tai(result, "dragon-tile")).toBe(0);
    expect(tai(result, "correct-seat-wind")).toBe(0);
    expect(tai(result, "wrong-seat-wind")).toBe(0);
  });

  it("嚦咕嚦咕: the tripled kind earns it too when it's honors, but not the plain pairs/quads", () => {
    expect(tai(scoreHand("2222m2222t2222b55566z", ctx()), "dragon-tile")).toBe(2);
    expect(tai(scoreHand("2222m2222t2222b11122z", ctx({ seatWind: 1 })), "correct-seat-wind")).toBe(2);
    expect(tai(scoreHand("2222m2222t2222b33322z", ctx({ seatWind: 1 })), "wrong-seat-wind")).toBe(2);
    expect(tai(scoreHand("112233m22333t556677z", ctx()), "dragon-tile")).toBe(0);
  });
});

describe("PATTERNS: honor-meld breakdowns in 十三么/嚦咕嚦咕 show only the group that scored", () => {
  const rows = (result: ReturnType<typeof scoreHand>, id: string) =>
    PATTERNS.find((p) => p.id === id)!
      .tiles!(result.hand, ctx())
      .map((row) => row.map((g) => g.map((t) => `${t.rank}${t.suit}`).join("")));

  it("十三么: 三元牌 lists just the 777z triplet, not the 5z/6z/7z single-tile placeholders", () => {
    const result = scoreHand("119m19t19b1234567z777z", ctx());
    expect(tai(result, "dragon-tile")).toBe(2);
    expect(rows(result, "dragon-tile")).toEqual([["7z7z7z"]]);
  });

  it("嚦咕嚦咕: 正位風 lists just the tripled 1z, not the honor quads", () => {
    const result = scoreHand("2222z3333z4444z111z22m", ctx({ seatWind: 1 }));
    expect(tai(result, "correct-seat-wind")).toBe(2);
    expect(rows(result, "correct-seat-wind")).toEqual([["1z1z1z"]]);
  });

  it("嚦咕嚦咕: 三元牌 lists just the tripled dragon, not a dragon quad or pair", () => {
    const result = scoreHand("6666z2222m3333t555z77b", ctx());
    expect(tai(result, "dragon-tile")).toBe(2);
    expect(rows(result, "dragon-tile")).toEqual([["5z5z5z"]]);
  });
});

describe("PATTERNS: winning tile that could complete either a triplet or a run (888m + 789m, claimed 8m)", () => {
  const hand = "(111z)789m888m345t777t66m";
  const w = { suit: "m" as const, rank: 8 };

  it("scores the better reading: the run was completed (kanchan), so 888m stays 暗 and 兩暗刻 fires - 21, not the 16 the triplet reading gives", () => {
    const result = scoreHand(hand, ctx({ winningTile: w }));
    expect(result.total).toBe(21);
    expect(tai(result, "two-hidden-triplets")).toBe(5);
    expect(tai(result, "four-returns-to-one-open")).toBe(5);
    expect(tai(result, "fake-single-wait")).toBe(2);
    expect(tai(result, "shanpon-wait")).toBe(0);
  });

  it("doesn't credit 對碰 off a triplet the winning tile didn't actually complete", () => {
    const result = scoreHand(hand, ctx({ winningTile: w }));
    expect(result.hand.completedMeld?.kind).toBe("run");
    expect(tai(result, "shanpon-wait")).toBe(0);
  });

  it("self-drawn totals the same 32 either way (the 對碰 reading and the 假獨 reading tie at +2)", () => {
    expect(scoreHand(hand, ctx({ winningTile: w, selfDraw: true })).total).toBe(32);
  });
});

describe("sortBonusTiles", () => {
  it("sets the seasons out 1-4, then the flowers 1-4, however they were drawn", () => {
    const drawn = [
      { kind: "flower" as const, rank: 3 as const },
      { kind: "season" as const, rank: 4 as const },
      { kind: "flower" as const, rank: 1 as const },
      { kind: "season" as const, rank: 2 as const },
    ];
    expect(sortBonusTiles(drawn).map((b) => `${b.rank}${b.kind[0]}`).join("")).toBe("2s4s1f3f");
    expect(drawn[0]).toEqual({ kind: "flower", rank: 3 });
  });
});
