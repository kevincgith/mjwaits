import { describe, expect, it } from "vitest";
import { applyTurnMove, botClaim, botTurnMove, newGame, nextHand, resolveClaims, surrender, SEATS, type GameState } from "./game";
import { botSurrenders, profileById, seededRng } from "./bots";
import { replay, type ScoreGame } from "./ledger";
import { carriedOver, newPlayLedger, playEvents, uniqueNames } from "./playLedger";
import { parseHand } from "./mahjong";
import { HK_ENGINE } from "./styles/hk";

// Bot hands at a table, the record kept step by step as the table would,
// next to what the table itself paid.
// With `jackpot`, each draw everyone puts that in the pot and a 自摸 takes it, as the Play tab pays it.
function play(hands: number, seed: number, multiWin: boolean, jackpot = 0) {
  const real = Math.random;
  Math.random = seededRng(seed);
  try {
    let s: GameState = { ...newGame(), multiWin };
    const names = ["You", "Casual", "Casual", "Hunter"];
    let ledger: ScoreGame = newPlayLedger(names, s.dealer, 0);
    const seats = ledger.seats;
    const totals = [0, 0, 0, 0];
    let fanXue = 0; // 反雪 paid
    // Bots that give up every 拉 they may.
    const quitter = { ...profileById("casual"), surrender: 1 };
    const step = (next: GameState) => {
      const pot = replay(ledger).pot;
      ledger = { ...ledger, events: [...ledger.events, ...playEvents(s, next, seats, 0, jackpot ? { perDraw: jackpot, pot } : undefined)] };
      if (next.phase.kind === "over" && s.phase.kind !== "over") {
        const r = next.phase.result;
        if (r.fanXue) fanXue++;
        if (r.winner === null) for (let i = 0; i < SEATS; i++) totals[i] -= jackpot;
        else if (r.from === null) totals[r.winner] += pot;
      }
      s = next;
    };
    // The first deal's own bonuses.
    ledger.events.push(...playEvents(null, s, seats, 0));
    // A new deal's dice and bonuses (`from` = null), or those since bonus `from`.
    const paid = (g: GameState, from: number | null = null) => {
      if (from === null && g.diceBonus) g.diceBonus.deltas.forEach((d, i) => (totals[i] += d));
      for (const b of (g.tableBonuses ?? []).slice(from ?? 0)) b.deltas.forEach((d, i) => (totals[i] += d));
    };
    paid(s);
    for (let hand = 0; hand < hands; hand++) {
      for (let i = 0; i < 1000 && s.phase.kind !== "over"; i++) {
        const had = s.tableBonuses?.length ?? 0;
        const next = s.phase.kind === "turn" ? applyTurnMove(s, botTurnMove(s)) : resolveClaims(s, Array.from({ length: SEATS }, (_, seat) => botClaim(s, seat)));
        step(next);
        paid(s, had);
      }
      if (s.phase.kind === "over") s.phase.result.deltas.forEach((d, i) => (totals[i] += d));
      // Bots give up a long 拉, as at the table.
      let given = s;
      for (let seat = 0; seat < SEATS; seat++) for (const holder of botSurrenders(given, seat, quitter)) {
        given = surrender(given, holder, seat);
      }
      step(given);
      // The ledger and the table agree, hand by hand.
      const r = replay(ledger);
      expect(seats.map((p) => r.totals[p])).toEqual(totals);
      expect(r.lahs.map((l) => `${l.holder}>${l.pulled}:${l.value}`).sort()).toEqual((s.lahs ?? []).map((l) => `${seats[+l.holder]}>${seats[+l.pulled]}:${l.value}`).sort());
      step(nextHand(s));
      paid(s);
      const after = replay(ledger);
      expect(after.dealer).toBe(s.dealer);
      expect(after.streak).toBe(s.dealerStreak);
    }
    return { ledger, s, fanXue };
  } finally {
    Math.random = real;
  }
}

describe("a Play game as a Scores game", () => {
  it("names each player once", () => {
    expect(uniqueNames(["You", "Casual", "Casual", "Casual"])).toEqual(["You", "Casual", "Casual 2", "Casual 3"]);
    // A player already called "Bob 2" doesn't get doubled up.
    expect(uniqueNames(["Bob", "Bob", "Bob 2", "Ann"])).toEqual(["Bob", "Bob 2", "Bob 2 2", "Ann"]);
  });

  it("records a 嗌錯 that takes back a bonus and adds its own at once", () => {
    const s = newGame();
    s.phase = { kind: "turn", seat: 1, drawn: null, replacement: null };
    const flower = { seat: 1, name: "花" as const, deltas: [-10, 30, -10, -10], paid: true };
    const wrong = { seat: 1, name: "嗌錯" as const, deltas: [5, -15, 5, 5], paid: false };
    const before = { ...s, tableBonuses: [flower] };
    const after = { ...s, tableBonuses: [wrong] };
    const evs = playEvents(before, after, ["A", "B", "C", "D"], 1);
    expect(evs.map((e) => (e.t === "bonus" ? `${e.name} ${e.kind} ${e.amount}` : e.t))).toEqual(["花 退 罰 10", "嗌錯 罰 5"]);
  });

  it("keeps the same totals, 拉 and dealer as the table, 截胡", () => {
    const { ledger } = play(10, 3, false);
    const r = replay(ledger);
    expect(r.hands.length).toBe(10);
  }, 120_000);

  it("and with 一炮多響", () => {
    play(10, 11, true);
  }, 120_000);

  it("and with the jackpot: in on every draw, all of it to a 自摸", () => {
    const { ledger } = play(24, 5, false, 5);
    const fed = ledger.events.filter((e) => e.t === "jackpotIn").length;
    const won = ledger.events.filter((e) => e.t === "win" && e.jackpotTo).length;
    expect(fed).toBe(ledger.events.filter((e) => e.t === "draw").length);
    expect(fed).toBeGreaterThan(0);
    expect(won).toBeGreaterThan(0);
  }, 240_000);

  it("catches 投降 made with the next deal in one step, as the Play tab does", () => {
    // A finished hand with a 拉 in play.
    let s = play(1, 2, false).s;
    for (let i = 0; i < 40 && !(s.phase.kind === "over" && s.lahs?.length); i++) {
      if (s.phase.kind === "over") s = nextHand(s);
      for (let k = 0; k < 1000 && s.phase.kind !== "over"; k++)
        s = s.phase.kind === "turn" ? applyTurnMove(s, botTurnMove(s)) : resolveClaims(s, Array.from({ length: SEATS }, (_, seat) => botClaim(s, seat)));
    }
    const lah = s.lahs![0];
    const seats = ["A", "B", "C", "D"];
    // Given up, then dealt, in one step.
    const dealt = nextHand({ ...s, lahs: s.lahs!.filter((l) => l !== lah) });
    expect(playEvents(s, dealt, seats, 0)).toContainEqual({ t: "surrender", at: 0, holder: seats[+lah.holder], pulled: seats[+lah.pulled] });
    // Dealt with every 拉 kept: no 投降.
    expect(playEvents(s, nextHand(s), seats, 0).some((e) => e.t === "surrender")).toBe(false);
  }, 120_000);

  it("carries over a game already under way", () => {
    const g = carriedOver(["You", "A", "B", "C"], 1, [-30, 50, -5, -15], 0);
    const r = replay(g);
    expect(["You", "A", "B", "C"].map((p) => r.totals[p])).toEqual([-30, 50, -5, -15]);
    expect(r.dealer).toBe(1);
  });

  it("and with 反雪: the 雙響's loser self-drawing it back", () => {
    // (Seed 9's 24 hands pay one: the record agrees with the table throughout.
    // A seed's game changes whenever the bots play differently - pick another
    // that pays one then.)
    expect(play(24, 9, true).fanXue).toBe(1);
  }, 300_000);
});

describe("包自摸 in the record", () => {
  // 東 (seat 0) throws 5z; 南 (seat 1) kongs it and self-draws 2t off the replacement.
  const konged = (lahs: GameState["lahs"]) => {
    const s0 = newGame();
    s0.players.forEach((p) => ((p.flowers = []), (p.melds = [])));
    s0.tableBonuses = [];
    s0.lahs = lahs;
    s0.players[1].hand = parseHand("555z123m456m789m111b2t");
    s0.players[0].discards = [{ suit: "z", rank: 5 }];
    s0.wall = [...s0.wall.filter((w) => !("bonus" in w)), { tile: { suit: "t", rank: 2 } }];
    s0.phase = { kind: "claims", from: 0, tile: { suit: "z", rank: 5 } };
    const s1 = resolveClaims(s0, [null, { kind: "kong" }, null, null]);
    return { s1, won: applyTurnMove(s1, { kind: "selfDraw" }) };
  };

  it("pays it as the table did: the kong's discarder alone", () => {
    const { s1, won } = konged([]);
    if (won.phase.kind !== "over") throw new Error("no win");
    expect(won.phase.result.bao).toBe(0);
    const seats = ["A", "B", "C", "D"];
    const ledger: ScoreGame = newPlayLedger(seats, 0, 0);
    ledger.events.push(...playEvents(s1, won, seats, 0));
    const r = replay(ledger);
    expect(seats.map((p) => r.totals[p] ?? 0)).toEqual(won.phase.result.deltas);
    expect(won.phase.result.deltas.filter((d) => d !== 0).length).toBe(2);
  });

  it("leaves the winner's 拉 on another player as it was - not paid, not grown", () => {
    const { won } = konged([{ holder: "1", pulled: "2", value: 30, count: 1 }]);
    if (won.phase.kind !== "over") throw new Error("no win");
    expect(won.phase.result.deltas[2]).toBe(0);
    expect((won.lahs ?? []).find((l) => l.holder === "1" && l.pulled === "2")).toMatchObject({ value: 30, count: 1 });
  });
});

describe("a winner whose hand couldn't be scored", () => {
  it("HK: the ledger records the least win, as the table paid it", () => {
    const s = newGame({ style: "hk" });
    const names = ["You", "A", "B", "C"];
    const ledger = newPlayLedger(names, s.dealer, 0, undefined, s);
    const minFan = HK_ENGINE.minWin(HK_ENGINE.rulesOf(undefined));
    const over: GameState = { ...s, phase: { kind: "over", result: { winner: 1, from: 2, tile: null, score: null, styleScore: null, scoreError: "boom", deltas: [0, 0, 0, 0], pairs: [] } } };
    const events = playEvents(s, over, names, 1);
    expect(events).toMatchObject([{ t: "win", winners: [{ seat: 1, tai: minFan }], from: 2 }]);
    // Paid as the table pays a win of that much.
    const paid = HK_ENGINE.payments!({ winner: 1, value: minFan, discarder: 2, bao: null }, HK_ENGINE.rulesOf(undefined), SEATS);
    const totals = replay({ ...ledger, events: [...ledger.events, ...events] }).totals;
    expect(names.map((n) => totals[n])).toEqual(paid);
  });

  it("HKTW: still 0 台", () => {
    const s = newGame();
    const over: GameState = { ...s, phase: { kind: "over", result: { winner: 1, from: 2, tile: null, score: null, scoreError: "boom", deltas: [0, 0, 0, 0] } } };
    expect(playEvents(s, over, ["You", "A", "B", "C"], 1)).toMatchObject([{ t: "win", winners: [{ seat: 1, tai: 0 }] }]);
  });
});

describe("a JP limit hand in the record", () => {
  // 14 counted 飜: a 三倍滿 with 數え役滿 off, a 數え役滿 with it on.
  const over = (limitName: string, lines: { id: string; zh: string; en: string; count: number; value: number | "limit" }[]) => {
    const s = newGame({ style: "jp" });
    const styleScore = { total: 14, limit: true, limitName, isWin: true, lines, fu: 30, points: limitName === "三倍滿" ? 6000 : 8000 };
    const won: GameState = { ...s, phase: { kind: "over", result: { winner: 1, from: 2, tile: null, score: null, styleScore, scoreError: null, deltas: [0, 0, 0, 0], pairs: [] } } };
    return playEvents(s, won, ["You", "A", "B", "C"], 1);
  };
  const counted = [{ id: "dora", zh: "寶牌", en: "Dora", count: 14, value: 1 }];
  it("a 三倍滿 of 13+ 飜 goes in as 12, which the Ledger pays the same", () => {
    expect(over("三倍滿", counted)).toMatchObject([{ t: "win", winners: [{ seat: 1, tai: 12, points: 6000 }] }]);
  });
  it("a 數え役滿 goes in as 13, one 役滿; a real 役滿 keeps its total", () => {
    expect(over("役滿", counted)).toMatchObject([{ t: "win", winners: [{ seat: 1, tai: 13 }] }]);
    expect(over("役滿", [{ id: "kokushi", zh: "國士無雙", en: "Thirteen orphans", count: 1, value: "limit" }])).toMatchObject([{ t: "win", winners: [{ seat: 1, tai: 14 }] }]);
  });
});
