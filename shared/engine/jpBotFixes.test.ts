// JP bots and marks: a call into a ready hand is weighed with its meld, and
// "let a win go by" is only a 自摸 the hand could really have called.

import { describe, expect, it } from "vitest";
import { applyTurnMove, canSelfDraw, claimOptions, newGame, type GameState, type GameMeld } from "./game";
import { parseHand, type Tile } from "./mahjong";
import { BOT_PROFILES, botClaimFor, shortOfLeastWin } from "./bots";

const t = (k: string): Tile => parseHand(k)[0];

// A JP table mid-hand: seats holding `hands` (and `melds`), ponds empty, past the first go-around.
function table(hands: Record<number, string>, melds: Record<number, GameMeld[]> = {}): GameState {
  const base = newGame({ style: "jp" });
  return {
    ...base,
    players: base.players.map((p, i) => ({ ...p, hand: hands[i] ? parseHand(hands[i]) : p.hand.slice(0, 13), melds: melds[i] ?? [], discards: [], played: true as const })),
    firstGoAround: false,
    discardsMade: 12,
  };
}

describe("JP bots: a call that leaves the hand ready on an open 斷么九", () => {
  // Seat 1: 234567m 348t 4666b. Seat 0 throws 5t: 上 345t, throw 8t -> 234567m 4666b,
  // ready on 4b / 5b - all simples, 斷么九 off a discard.
  const s0 = table({ 1: "234567m348t4666b" });
  const thrown = t("5t");
  const s: GameState = { ...s0, players: s0.players.map((p, i) => (i === 0 ? { ...p, discards: [thrown] } : p)), phase: { kind: "claims", from: 0, tile: thrown } };

  it("is no way short of the least win - scored with the called meld", () => {
    const p = s.players[1];
    const p2 = { ...p, melds: [{ kind: "run" as const, tiles: parseHand("34t").concat(thrown), concealed: false, from: 0 }] };
    expect(shortOfLeastWin(s, 1, parseHand("234567m4666b"), p2, 0)).toBe(0);
  });

  it("is taken", () => {
    expect(claimOptions(s, 1).some((o) => o.kind === "chow")).toBe(true);
    let took = 0;
    for (const prof of BOT_PROFILES) {
      for (let seed = 1; seed <= 5; seed++) {
        let x = seed;
        const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
        if (botClaimFor(s, 1, prof, rng)?.kind === "chow") took++;
      }
    }
    // (Every profile: ready on 斷么九 is a hand worth calling into.)
    expect(took).toBe(BOT_PROFILES.length * 5);
  });
});

describe("JP: a self-draw thrown is a passed win only if it could be called", () => {
  // Seat 1, one meld open, draws 3b to complete 456m 789t 22b 345b + the meld.
  const drawAndThrow = (meld: string) => {
    const base = table({ 1: "456m678t22b45b" }, { 1: [{ kind: "run", tiles: parseHand(meld), concealed: false, from: 0 }] });
    const d = t("3b");
    const s: GameState = { ...base, players: base.players.map((p, i) => (i === 1 ? { ...p, hand: [...p.hand, d] } : p)), phase: { kind: "turn", seat: 1, drawn: d, replacement: null } };
    return { can: canSelfDraw(s, 1), after: applyTurnMove(s, { kind: "discard", tile: d }) };
  };

  it("open with no 役 (a 么九 run): フリテン, but no win let go", () => {
    const { can, after } = drawAndThrow("123m");
    expect(can).toBe(false);
    expect(after.players[1].declinedWin).toBeUndefined();
  });

  it("open 斷么九: a real win let go", () => {
    const { can, after } = drawAndThrow("234m");
    expect(can).toBe(true);
    expect(after.players[1].declinedWin).toBe(true);
  });
});
