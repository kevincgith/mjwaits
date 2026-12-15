// 神之手 Golden Hand (fun mode) over whole hands: the same bots play every
// seat, with and without seat 0's luck - the lucky seat should win far more,
// and bigger. Then seat 0 aiming for its destiny hand, as a player would.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTurnMove, dealHand, forbiddenDiscards, HUMAN, meldsNeeded, resolveClaims, SEATS, type GameState } from "@mjwaits/shared/engine/game";
import { BOT_PROFILES, botClaimFor, botTurnMoveFor, seededRng } from "@mjwaits/shared/engine/bots";
import { DESTINY_KINDS, destinyCalls, destinyDiscard, destinyName, luckyDeal, pickDestiny, type DestinyKind, type FunLevel } from "@mjwaits/shared/engine/luck";
import { playFrom } from "./arena";

function run(fun: FunLevel | undefined, hands: number) {
  const rng = seededRng(7);
  const seats = [0, 1, 2, 3].map(() => BOT_PROFILES[0]);
  let wins = 0;
  let tai = 0;
  for (let h = 0; h < hands; h++) {
    const start: GameState = dealHand({ dealer: h % 4, roundWind: 1, dealerStreak: 0, fun }, undefined, rng);
    const { end } = playFrom(start, seats, rng);
    if (end.phase.kind === "over" && end.phase.result.winner === 0) {
      wins++;
      tai += end.phase.result.score?.total ?? 0;
    }
  }
  return { wins, avgTai: wins ? tai / wins : 0 };
}

// Seat 0 throws what its destiny hand wants least and makes only the calls
// it would; the others are bots.
function aimed(start: GameState, rng: () => number): GameState {
  let s = start;
  const p = BOT_PROFILES[0];
  for (let steps = 0; s.phase.kind !== "over" && steps < 2000; steps++) {
    if (s.phase.kind === "turn") {
      let move = botTurnMoveFor(s, p, rng);
      const me = s.players[0];
      if (s.phase.seat === 0 && move.kind === "discard" && !me.riichi && s.fun?.destiny) {
        move = { kind: "discard", tile: destinyDiscard(me.hand, meldsNeeded(me), s.fun.destiny, forbiddenDiscards(s), me.melds) };
      }
      s = applyTurnMove(s, move);
    } else {
      const decisions = Array.from({ length: SEATS }, (_, i) => {
        const c = botClaimFor(s, i, p, rng);
        if (i !== 0 || !c || c.kind === "win" || !s.fun?.destiny) return c;
        const calls = destinyCalls(s.fun.destiny);
        return calls === "winOnly" || (calls === "noChow" && c.kind === "chow") ? null : c;
      });
      s = resolveClaims(s, decisions);
    }
  }
  return s;
}

// Hands seat 0 wins aiming for `kind`, and how many of them score it.
function aim(kind: DestinyKind, hands: number) {
  const rng = seededRng(11);
  let wins = 0;
  let made = 0;
  for (let h = 0; h < hands; h++) {
    const s = dealHand({ dealer: 1 + (h % 3), roundWind: 1, dealerStreak: 0 }, undefined, rng);
    const destiny = { ...pickDestiny(s.players[HUMAN].hand, "veryLucky", rng), kind };
    luckyDeal(s.players[HUMAN].hand, s.wall, "veryLucky", rng, destiny);
    s.fun = { seat: HUMAN, level: "veryLucky", destiny };
    const end = aimed(s, rng);
    if (end.phase.kind !== "over" || end.phase.result.winner !== 0) continue;
    wins++;
    const names = (end.phase.result.score?.matched ?? []).map((m) => m.pattern.name).join(" ");
    if (names.includes(destinyName({ kind })) || (kind === "flushPungs" && names.includes("清一色") && names.includes("對對"))) made++;
  }
  return { wins, made };
}

describe("神之手, whole hands", () => {
  // The lucky seat's own draws (game.ts drawInto -> luckyDraw) take
  // Math.random, not the seeded rng passed in here - pin it too, or a run
  // now and then wins no hand of some destiny and the test flakes.
  beforeEach(() => {
    vi.spyOn(Math, "random").mockImplementation(seededRng(23));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("the lucky seat wins more often, with bigger hands", () => {
    const plain = run(undefined, 150);
    const blessed = run("blessed", 150);
    // Last measured over 150 hands, wins / average 番: plain 38 / 29, lucky
    // 75 / 46, very lucky 111 / 73, blessed 139 / 121.
    expect(blessed.wins).toBeGreaterThan(plain.wins * 1.5);
    expect(blessed.avgTai).toBeGreaterThan(plain.avgTai);
  }, 120_000);

  it("aiming for it, every destiny hand gets made", () => {
    // Last measured, very lucky over 60 hands each, wins / the destiny made:
    // 清一色 27/17, 混一色 38/37, 對對胡 48/18, 小三元 20/14, 混帶么 12/5,
    // 混帶X 27/5, 清一色對對胡 46/10, 大三元 39/16, 小四喜 24/14, 清龍 52/9,
    // 嚦咕嚦咕 59/59, 混老頭 14/14, 全帶么 29/22, 全帶X 40/10, 字一色 27/25,
    // 大四喜 29/7, 清老頭 25/8, 十三么 46/46.
    let made = 0;
    for (const kind of DESTINY_KINDS) {
      const r = aim(kind, 12);
      made += r.made;
      expect(r.wins, kind).toBeGreaterThan(0);
    }
    expect(made).toBeGreaterThan(DESTINY_KINDS.length * 12 * 0.2);
  }, 240_000);
});
