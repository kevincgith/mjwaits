import { describe, expect, it } from "vitest";
import { applyTurnMove, canSelfDraw, claimOptions, dealHand, fullWall, nextHand, playFeatures, resolveClaims, SEATS, type GameState } from "./game";
import { BOT_PROFILES, botClaimFor, botThoughts, botTurnFor, seededRng } from "./bots";

// The result card's "let a win go by" is a win the bot really turned down -
// not JP フリテン's marks, set for any tile a hand would complete (役 or not).
describe("bot thoughts: a passed win", () => {
  it("in JP, only for a bot that turned one down", () => {
    const style = "jp" as const;
    const wall = (rng: () => number) => {
      const f = playFeatures({ style });
      const w = fullWall(f.bonusTiles, f.redFives ?? 0);
      for (let i = w.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [w[i], w[j]] = [w[j], w[i]];
      }
      return w;
    };
    let furitenMarked = 0;
    for (let g = 0; g < 6; g++) {
      const rng = seededRng(500 + g);
      const profs = Array.from({ length: 4 }, (_, i) => BOT_PROFILES[(g + i * 3) % BOT_PROFILES.length]);
      let s: GameState = dealHand({ dealer: 0, roundWind: 1, dealerStreak: 0, style }, wall(rng), rng);
      for (let h = 0; h < 12; h++) {
        const declined = [false, false, false, false];
        while (s.phase.kind !== "over") {
          if (s.phase.kind === "turn") {
            const seat = s.phase.seat;
            const can = canSelfDraw(s, seat);
            const { move } = botTurnFor(s, profs[seat], rng);
            if (can && move.kind !== "selfDraw") declined[seat] = true;
            s = applyTurnMove(s, move);
          } else if (s.phase.kind === "claims") {
            const from = s.phase.from;
            const d = Array.from({ length: SEATS }, (_, i) => (i === from ? null : botClaimFor(s, i, profs[i], rng)));
            for (let i = 0; i < SEATS; i++) if (i !== from && claimOptions(s, i).some((o) => o.kind === "win") && d[i]?.kind !== "win") declined[i] = true;
            s = resolveClaims(s, d);
          } else throw new Error(`Unexpected phase ${s.phase.kind}`);
        }
        for (let seat = 0; seat < 4; seat++) {
          if (s.players[seat].overWater || s.players[seat].riichi?.passed) furitenMarked++;
          if (botThoughts(s, seat, profs[seat]).some((t) => t.kind === "passed")) expect(declined[seat]).toBe(true);
        }
        if (s.phase.kind === "over" && s.phase.result.gameEnd) break;
        s = nextHand(s, wall(rng), rng);
      }
    }
    // (The フリテン marks did come up - the case this guards.)
    expect(furitenMarked).toBeGreaterThan(0);
  }, 60_000);
});
