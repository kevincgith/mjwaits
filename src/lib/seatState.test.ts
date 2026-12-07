import { describe, expect, it } from "vitest";
import { applyTurnMove, botClaim, botTurnMove, canFlowerWin, claimOptions, dealHand, kongOptions, newGame, resolveClaims, riichiDiscards, seatWind, SEATS, swapGive, swapTake, unseenCounts, type GameState } from "@mjwaits/shared/engine/game";
import { profileById, rateDiscardsFor, seededRng } from "@mjwaits/shared/engine/bots";
import { parseHand, tileKey } from "@mjwaits/shared/engine/mahjong";
import { DEFAULT_HK_RULES } from "@mjwaits/shared/engine/styles/hkScoring";
import { viewFor } from "@mjwaits/shared/engine/view";
import { BLANK, seatState, takenFaces } from "./seatState";

// A few moves into a hand, with bots at every seat.
function midHand(steps: number): GameState {
  const real = Math.random;
  Math.random = seededRng(42);
  try {
    let s = newGame();
    for (let i = 0; i < steps && s.phase.kind !== "over"; i++) {
      if (s.phase.kind === "turn") s = applyTurnMove(s, botTurnMove(s));
      else s = resolveClaims(s, Array.from({ length: SEATS }, (_, seat) => botClaim(s, seat)));
    }
    return s;
  } finally {
    Math.random = real;
  }
}

const withoutBlanks = (m: Map<string, number>) => new Map([...m].filter(([k]) => k !== tileKey(BLANK)));

describe("seatState", () => {
  it("turns a 叮's pond counts with the seats, for every seat watching", () => {
    const real = midHand(20);
    real.players[1].riichi = { state: "riichi", discard: 3, ippatsu: false, ponds: [10, 11, 12, 13] };
    for (const seat of [0, 1, 2, 3]) {
      const { game, toLocal, toTable } = seatState(viewFor(real, seat));
      const ponds = game.players[toLocal(1)].riichi!.ponds!;
      for (let i = 0; i < SEATS; i++) expect(ponds[i]).toBe(10 + toTable(i));
    }
  });

  for (const seat of [0, 1, 2, 3]) {
    it(`shows seat ${seat} at the bottom, with only what it may see`, () => {
      for (const steps of [0, 7, 20, 41]) {
        const real = midHand(steps);
        const { game, toLocal, toTable } = seatState(viewFor(real, seat));
        expect(toTable(0)).toBe(seat);
        expect(toLocal(seat)).toBe(0);
        // Your hand is yours; the others are blanks of the right number.
        expect(game.players[0].hand).toEqual(real.players[seat].hand);
        for (let i = 1; i < SEATS; i++) {
          expect(game.players[i].hand.length).toBe(real.players[toTable(i)].hand.length);
          expect(game.players[i].hand.every((t) => t === BLANK)).toBe(true);
          expect(game.players[i].discards).toEqual(real.players[toTable(i)].discards);
        }
        expect(game.wall.length).toBe(real.wall.length);
        // Winds follow the seats round.
        for (let i = 0; i < SEATS; i++) expect(seatWind(i, game.dealer)).toBe(seatWind(toTable(i), real.dealer));
        // Everything the table works out for you comes out the same.
        expect(withoutBlanks(unseenCounts(game, 0))).toEqual(withoutBlanks(unseenCounts(real, seat)));
        expect(kongOptions(game.players[0])).toEqual(kongOptions(real.players[seat]));
        if (real.phase.kind === "turn" && real.phase.seat === seat) {
          expect(game.phase).toMatchObject({ kind: "turn", seat: 0 });
          expect(riichiDiscards(game, 0)).toEqual(riichiDiscards(real, seat));
          // The hints: the Veteran's read of your discards, from your seat's view alone.
          const hint = profileById("veteran");
          expect(rateDiscardsFor(game, 0, hint)).toEqual(rateDiscardsFor(real, seat, hint));
        }
        if (real.phase.kind === "claims") expect(claimOptions(game, 0)).toEqual(claimOptions(real, seat));
      }
    });
  }

  it("turns a finished hand's result round too, scores included", () => {
    const s = midHand(400);
    expect(s.phase.kind).toBe("over");
    const seat = 2;
    const { game, result, toLocal } = seatState(viewFor(s, seat));
    if (s.phase.kind !== "over") return;
    const r = s.phase.result;
    expect(result!.winner).toBe(r.winner === null ? null : toLocal(r.winner));
    expect(result!.deltas[0]).toBe(r.deltas[seat]);
    if (r.score) expect(result!.score!.total).toBe(r.score.total);
    expect(game.phase.kind).toBe("over");
    // Everyone's tiles are open once it's over.
    for (let i = 0; i < SEATS; i++) expect(game.players[i].hand.some((t) => t === BLANK)).toBe(false);
  });

  it("keeps a losing hand hidden at the end when the table says so - concealed kongs too", () => {
    const s = midHand(400);
    if (s.phase.kind !== "over") return;
    const you = 2;
    const shownSeat = (you + 1) % SEATS;
    const view = viewFor(s, you, (seat) => seat === shownSeat);
    for (let seat = 0; seat < SEATS; seat++) {
      const pv = view.players[seat];
      if (seat === you || seat === shownSeat) expect(pv.hand).not.toBeNull();
      else {
        expect(pv.hand).toBeNull();
        expect(pv.melds.every((m) => !(m.kind === "kong" && m.concealed) || "hidden" in m)).toBe(true);
      }
    }
    // Drawn as blanks on this phone - standing, face down.
    const { game, toLocal } = seatState(view);
    for (let seat = 0; seat < SEATS; seat++) {
      const blank = game.players[toLocal(seat)].hand.every((t) => t === BLANK);
      expect(blank).toBe(seat !== you && seat !== shownSeat);
    }
  });

  it("puts someone watching at seat 0's place, seeing no hand", () => {
    const real = midHand(5);
    const { game } = seatState(viewFor(real, -1));
    expect(game.players.every((p) => p.hand.every((t) => t === BLANK))).toBe(true);
  });
});

describe("takenFaces", () => {
  // Four tiles each; the dealer takes first.
  const rules = { winds: [1, 2, 3, 4], rounds: [1, 1, 1, 1, 1, 1], tiles: [4, 4, 4, 4, 4, 4] };
  for (const seat of [0, 1, 2, 3]) {
    it(`puts each tile a blind take brought in on the place it came from - at seat ${seat}`, () => {
      let s = dealHand({ dealer: seat, roundWind: 1, dealerStreak: 0, swapRules: rules as never }, undefined, seededRng(7 + seat));
      for (let g = 0; g < SEATS; g++) s = swapGive(s, g, s.players[g].hand.slice(0, 4));
      const before = seatState(viewFor(s, seat));
      // Out of place order, as tapped: two from across, last place first.
      const local = [[], [1], [3, 0], [2]];
      const after = swapTake(s, seat, [0, 1, 2, 3].map((t) => local[before.toLocal(t)]));
      const now = seatState(viewFor(after, seat));
      const taken = local.flatMap((places, g) => places.map((i) => ({ g, i })));
      const faces = takenFaces(taken, before.game.players[0].hand, now.game.players[0].hand, before.toTable, local);
      if (s.phase.kind !== "swap") throw new Error("no swap");
      const piles = s.phase.piles;
      for (const { g, i } of taken) expect(faces.get(`${g}:${i}`)).toEqual(piles[before.toTable(g)]![i]);
      expect(faces.size).toBe(4);
    });
  }
});

describe("how the game's going, online", () => {
  it("comes with the view, turned to your seat", () => {
    const feel = { form: [0.1, 0.2, 0.3, 0.4], sore: [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((b) => (a === b ? 0 : a + b / 10))) };
    const s: GameState = { ...midHand(6), feel };
    // You're table seat 1: your seat 0 is the table's 1, your 3 the table's 0.
    const mine = seatState(viewFor(s, 1)).game.feel!;
    expect(mine.form).toEqual([0.2, 0.3, 0.4, 0.1]);
    expect(mine.sore[0][3]).toBe(feel.sore[1][0]);
    expect(mine.sore[3][0]).toBe(feel.sore[0][1]);
  });
});

describe("包自摸, online", () => {
  it("names the payer by your seat, not the table's", () => {
    const s = midHand(6);
    const over: GameState = { ...s, phase: { kind: "over", result: { winner: 2, from: null, tile: null, score: null, scoreError: null, deltas: [0, -30, 30, 0], bao: 1 } } };
    // You're table seat 1 - the one paying: your seat 0.
    expect(seatState(viewFor(over, 1)).result?.bao).toBe(0);
    expect(seatState(viewFor(over, 3)).result?.bao).toBe(2);
  });
});

describe("seatState at an HK table", () => {
  const hk = () => {
    const g = newGame({ style: "hk", styleRules: DEFAULT_HK_RULES });
    g.players.forEach((p) => ((p.melds = []), (p.flowers = [])));
    g.firstGoAround = false;
    g.discardsMade = 4;
    return g;
  };

  it("the phone sees its 花糊 chance as the table does", () => {
    const g = hk();
    g.players[1].flowers = [1, 2, 3, 4].map((rank) => ({ kind: "flower" as const, rank: rank as 1 })).concat([{ kind: "season", rank: 1 }, { kind: "season", rank: 2 }, { kind: "season", rank: 3 }] as never);
    g.phase = { kind: "turn", seat: 1, drawn: g.players[1].hand[0], replacement: "flower", flowerWin: true };
    const { game, toLocal } = seatState(viewFor(g, 1));
    expect(canFlowerWin(game, toLocal(1))).toBe(true);
    // Another seat sees it's open, but it isn't theirs.
    const other = seatState(viewFor(g, 2));
    expect(canFlowerWin(other.game, other.toLocal(2))).toBe(false);
  });

  it("the phone is offered 搶槓 of a concealed kong only with 十三么", () => {
    const g = hk();
    g.players[0].hand = parseHand("1111m234567t2345b");
    g.players[1].hand = parseHand("9m19t19b12345677z");
    g.phase = { kind: "turn", seat: 0, drawn: { suit: "m", rank: 1 }, replacement: null };
    const shown = applyTurnMove(g, { kind: "concealedKong", tile: { suit: "m", rank: 1 } });
    const { game, toLocal } = seatState(viewFor(shown, 1));
    expect(claimOptions(game, toLocal(1))).toEqual([{ kind: "win" }]);
    const other = seatState(viewFor(shown, 2));
    expect(claimOptions(other.game, other.toLocal(2))).toEqual([]);
  });
});
