import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, newGame, replay, type ScoreEvent, type ScoreGame } from "@mjwaits/shared/engine/ledger";
import { DEFAULT_HK_RULES } from "@mjwaits/shared/engine/styles/hkScoring";
import { careerPlayerStats, careerStats, careerTrend, smoothed, periodKey, periodLabel, periodsOf, headToHead, marks, patternCounts, handsByPlayer, playerStats, rankedBy, trend, trendSummary } from "./scoreStats";

const PLAIN = { ...DEFAULT_SETTINGS, dealerTai: 0, streakTai: 0, jackpot: false };
const game = (events: ScoreEvent[], seats = ["A", "B", "C", "D"]): ScoreGame => ({ ...newGame(seats, 0, PLAIN), events });
const win = (seat: number, tai: number, from: number | null): ScoreEvent => ({ t: "win", at: 0, winners: [{ seat, tai }], from, source: "quick" });

// A wins off B twice (a 拉 of 2), B 踢s back, C self-draws, a draw, then a
// 雙響 off D (A 8, B 5) and D's 反雪 自摸.
const EVENTS: ScoreEvent[] = [
  win(0, 10, 1), // A +10, B -10
  win(0, 4, 1), // 拉: 4 + 5 = 9
  win(1, 6, 0), // 踢: 6 + ceil(19/2) = 16
  win(2, 3, null), // C 自摸 3 each
  { t: "draw", at: 0 },
  { t: "win", at: 0, winners: [{ seat: 0, tai: 8, patterns: [{ id: "x", name: "清一色", tai: 8 }] }, { seat: 1, tai: 5 }], from: 3, source: "scoring" },
  win(3, 2, null),
  { t: "bonus", at: 0, seat: 2, amount: 1, kind: "獎" },
];

describe("playerStats", () => {
  const g = game(EVENTS);
  const state = replay(g);
  const stats = Object.fromEntries(playerStats(state, g).map((s) => [s.player, s]));

  it("counts wins, 自摸, 出銃 and multi-wins", () => {
    expect(stats.A).toMatchObject({ wins: 3, selfDraws: 0, dealIns: 1, multiWins: 1, hands: 7 });
    expect(stats.C).toMatchObject({ wins: 0, selfDraws: 1, assists: 1 });
    expect(stats.D).toMatchObject({ dealIns: 1, selfDraws: 1, fanXue: 1 });
  });

  it("tracks 拉 and 踢, and the longest chain", () => {
    // Kicked twice: by B in 局3, and by D's 反雪 自摸 in 局7 (A won off D in the 雙響).
    expect(stats.A).toMatchObject({ pulls: 1, kicked: 2, maxPull: { count: 2, times: 1 } });
    expect(stats.B).toMatchObject({ pulled: 1, kicks: 1, maxPulled: { count: 2, times: 1 } });
  });

  it("finds the biggest hand, best and worst results, and the 獎罰 net", () => {
    expect(stats.A.maxTai).toEqual({ value: 10, hand: 1 });
    expect(stats.B.worstHand).toEqual({ value: -10, hand: 1 });
    expect(stats.C.bonus).toBe(3);
    expect(stats.A.bonus).toBe(-1);
  });

  it("works out rates over the hands a player sat in", () => {
    expect(stats.A.winStreak).toBe(2);
    expect(stats.C.assistRate).toBeCloseTo(1 / 7);
    expect(stats.A.positiveRate).toBeGreaterThan(0);
  });

  it("做莊: hands dealt, their net, and the longest run of the deal", () => {
    // A deals 局1-3 (連0, 連1, 連2): +10, +9, -16.
    expect(stats.A).toMatchObject({ dealerHands: 3, dealerNet: 3, longestDealerRun: 3 });
    // C deals 局4 and keeps it through the 流局.
    expect(stats.C).toMatchObject({ dealerHands: 2, longestDealerRun: 2 });
  });

  it("averages per win and per deal-in, and the share of wins by 自摸", () => {
    expect(stats.B.avgDealInLoss).toBe(-9.5);
    expect(stats.D.avgWinGain).toBe(23);
    expect(stats.C.selfDrawShare).toBe(1);
    expect(stats.A.selfDrawShare).toBe(0);
    expect(stats.C.avgDealInLoss).toBeNull();
  });

  it("座位: each seat wind and each relative seat add up", () => {
    for (const p of Object.values(stats)) {
      // Every hand once per wind; hands' nets add up to the net, less 獎罰.
      expect(p.seatWinds.reduce((t, l) => t + l.hands, 0)).toBe(p.hands);
      expect(p.seatWinds.reduce((t, l) => t + l.net, 0)).toBe(p.net - p.bonus);
      expect(p.seatWinds.reduce((t, l) => t + l.wins, 0)).toBe(p.wins + p.selfDraws);
      expect(p.seatWinds.reduce((t, l) => t + l.dealIns, 0)).toBe(p.dealIns);
      expect(p.positions.every((l) => l.hands === p.hands)).toBe(true);
    }
  });

  it("座位: 門風 from the dealer, and 下家 / 對家 / 上家 in turn order", () => {
    const g1 = game([win(1, 10, 0), win(0, 4, null)]);
    const s1 = Object.fromEntries(playerStats(replay(g1), g1).map((s) => [s.player, s]));
    // 局1: A deals (東) and deals in to B, A's 下家 - the deal passes. 局2: B
    // deals, so A is 北, and self-draws (3 × 4, and 踢s B for 5 more).
    expect(s1.A.seatWinds[0]).toEqual({ hands: 1, wins: 0, selfDraws: 0, dealIns: 1, net: -10 });
    expect(s1.A.seatWinds[3]).toEqual({ hands: 1, wins: 1, selfDraws: 1, dealIns: 0, net: 17 });
    expect(s1.B.seatWinds[1]).toEqual({ hands: 1, wins: 1, selfDraws: 0, dealIns: 0, net: 10 });
    expect(s1.A.positions[0]).toEqual({ hands: 2, net: -1, wonOff: 0, dealtInTo: 1 });
    expect(s1.B.positions[2]).toEqual({ hands: 2, net: 1, wonOff: 1, dealtInTo: 0 });
    expect(s1.C.positions[1]).toEqual({ hands: 2, net: -4, wonOff: 0, dealtInTo: 0 });
  });

  it("拉踢淨額: what 拉 and 踢 add-ons made, less what they paid", () => {
    // A: +5 拉 in 局2, then 踢 by B (-10) and by D's 自摸 (-4).
    expect(stats.A.lahNet).toBe(-9);
    expect(stats.D.lahNet).toBe(7);
  });

  it("對手: net against each other player, best first, adding up to the net", () => {
    expect(stats.A.opponents).toEqual([
      { player: "B", net: 3 },
      { player: "D", net: -3 },
      { player: "C", net: -4 },
    ]);
    for (const s of Object.values(stats)) expect(s.opponents.reduce((t, o) => t + o.net, 0)).toBe(s.net);
  });

  it("ranks the table on any stat, best first, ties sharing a place", () => {
    const all = playerStats(state, g);
    // 出銃: fewer is better - C never dealt in.
    expect(rankedBy(all, "dealIns")[0]).toEqual({ player: "C", rank: 1 });
    // C and D each self-drew once: joint first, the rest third.
    const sd = rankedBy(all, "selfDraws");
    expect(sd.slice(0, 2).map((x) => x.rank)).toEqual([1, 1]);
    expect(sd[2].rank).toBe(3);
    // A record ({ value }) ranks by its value; a missing rate comes last, unranked.
    expect(rankedBy(all, "maxTai")[0].player).toBe("A");
    expect(rankedBy(all, "avgDealInTai").at(-1)).toEqual({ player: "C", rank: null });
  });

  it("走勢: high and low, the deepest fall and biggest climb, form and swing", () => {
    // A runs 0, 10, 19, 3, 0, 0, 8, -4 (局7: D's 自摸, its 踢 and 反雪 - and C's 獎 after it, 1 from each).
    expect(stats.A.peak).toEqual({ value: 19, hand: 2 });
    expect(stats.A.trough).toEqual({ value: -4, hand: 7 });
    expect(stats.A.maxDrawdown).toEqual({ value: -23, from: 2, to: 7 });
    expect(stats.A.maxRunUp).toEqual({ value: 19, from: 0, to: 2 });
    expect(stats.A.recovery).toBe(0);
    expect(stats.A.longestLosingRun).toBe(2);
    expect(stats.A.recent).toEqual({ hands: 7, net: -4 });
    expect(stats.A.avgSwing).toBeCloseTo(58 / 7);
  });

  it("marks the best and worst at the table", () => {
    const all = playerStats(state, g);
    const m = marks(all, "dealIns");
    expect(m.get("C")).toBe("best");
    expect([...m.values()]).toContain("worst");
    expect(marks(all, "hands").size).toBe(0);
  });

  it("marks records by the number inside them, as they're ranked", () => {
    const all = playerStats(state, g);
    // 最高番數: A's 10 is the biggest hand.
    expect(marks(all, "maxTai").get("A")).toBe("best");
    // 最高位 and 近況 are records too ({ value }, { net }).
    const peak = marks(all, "peak");
    expect(peak.get(rankedBy(all, "peak")[0].player)).toBe("best");
    expect([...peak.values()]).toContain("worst");
    expect(marks(all, "recent").get(rankedBy(all, "recent")[0].player)).toBe("best");
    expect(marks(all, "worstHand").size).toBeGreaterThan(0);
  });

  it("被自摸 counts only who paid: a 包自摸 is the 包 seat's alone", () => {
    const bao = game([{ t: "win", at: 0, winners: [{ seat: 0, tai: 3 }], from: null, source: "quick", bao: 2 }]);
    const s = Object.fromEntries(playerStats(replay(bao), bao).map((x) => [x.player, x]));
    expect(s.C).toMatchObject({ assists: 1 });
    expect(s.B).toMatchObject({ assists: 0, selfDrawLoss: 0 });
    expect(s.D).toMatchObject({ assists: 0 });
  });
});

describe("trend, patterns, career and head-to-head", () => {
  const g1 = game(EVENTS);
  const g2 = game([win(1, 20, 0)]);

  it("charts running totals from 0", () => {
    const t = trend(replay(g1));
    expect(t.hands).toBe(7);
    expect(t.series.find((s) => s.player === "A")!.values.slice(0, 3)).toEqual([0, 10, 19]);
  });

  it("ends each line on the player's total, with what was recorded after the last hand", () => {
    // (EVENTS ends on a 獎 for C, after the last hand.)
    const state = replay(g1);
    for (const s of trend(state).series) expect(s.values.at(-1)).toBe(state.totals[s.player]);
    const career = careerTrend([g1], () => "day");
    for (const s of career.series) expect(s.values.at(-1)).toBe(state.totals[s.player]);
    const card = careerPlayerStats([g1], () => "day");
    for (const [p, line] of card.series) expect(line.at(-1)).toBe(state.totals[p]);
    const c = playerStats(state, g1).find((x) => x.player === "C")!;
    expect(c.recent.net).toBe(c.net);
  });

  it("counts patterns from Scoring hands", () => {
    expect(patternCounts(replay(g1))).toEqual([{ name: "清一色", count: 1, byPlayer: { A: 1 } }]);
  });

  it("adds up careers across games", () => {
    const c = Object.fromEntries(careerStats([g1, g2]).map((s) => [s.player, s]));
    expect(c.B.games).toBe(2);
    expect(c.B.net).toBe(replay(g1).totals.B + 20);
  });

  it("sums up a game's 走勢: lead changes, who led most, the biggest comeback", () => {
    // A leads; B's 30 off A (a 踢: +5) puts B ahead, A down 25; A takes
    // the lead back with 51 off C.
    const st = replay(game([win(0, 10, 1), win(1, 30, 0), win(0, 51, 2)]));
    expect(trendSummary(st)).toEqual({ leadChanges: 2, mostLed: { player: "A", hands: 2 }, comeback: { player: "A", from: -25, to: 26 } });
    // One hand: nobody came back from anything.
    expect(trendSummary(replay(g2)).comeback).toBeNull();
  });

  it("a one-game career reads exactly like that game", () => {
    const one = Object.fromEntries(playerStats(replay(g1), g1).map((x) => [x.player, x]));
    const career = careerPlayerStats([g1], () => "d").stats;
    for (const c of career) {
      const { maxTai, bestHand, worstHand, peak, trough, maxDrawdown, maxRunUp, ...rest } = c;
      const { maxTai: m1, bestHand: b1, worstHand: w1, peak: p1, trough: t1, maxDrawdown: d1, maxRunUp: r1, ...rest1 } = one[c.player];
      expect(rest).toEqual(rest1);
      expect(maxTai?.value).toBe(m1?.value);
      expect(bestHand?.value).toBe(b1?.value);
      expect(worstHand?.value).toBe(w1?.value);
      expect([peak?.value, trough?.value, maxDrawdown?.value, maxRunUp?.value]).toEqual([p1?.value, t1?.value, d1?.value, r1?.value]);
    }
  });

  it("adds a career up across games, 走勢 running through them in order", () => {
    const later = { ...g2, startedAt: g1.startedAt + 1 };
    const { stats: list, series } = careerPlayerStats([later, g1], (at) => (at === g1.startedAt ? "g1" : "g2"));
    const c = Object.fromEntries(list.map((x) => [x.player, x]));
    expect(c.A).toMatchObject({ hands: 8, net: -24, dealerHands: 4, dealerNet: -17, longestDealerRun: 3 });
    // A's curve: g1's 0 … -3 (its 獎罰 after the last hand makes it -4),
    // then g2 from -4: -24.
    expect(series.get("A")!.at(-1)).toBe(-24);
    expect(c.A.trough).toEqual({ value: -24, hand: 1, when: "g2" });
    expect(c.A.maxDrawdown).toEqual({ value: -43, from: 2, to: 1, fromWhen: "g1", toWhen: "g2" });
    // Records carry the game they came from; opponents add up to the net.
    expect(c.A.maxTai).toEqual({ value: 10, hand: 1, when: "g1" });
    for (const x of list) expect(x.opponents.reduce((t, o) => t + o.net, 0)).toBe(x.net);
  });

  it("head-to-head counts every payment, matching each player's 對手", () => {
    const h = headToHead([g1]);
    for (const x of playerStats(replay(g1), g1)) for (const o of x.opponents) expect(h[x.player][o.player]).toBe(o.net);
  });

  it("nets head-to-head both ways", () => {
    const h = headToHead([g1, g2]);
    expect(h.A.B).toBe(-h.B.A);
  });
});

describe("careerTrend", () => {
  it("everyone's career total hand by hand, flat through hands and games they missed", () => {
    const g1 = { ...game([win(0, 10, 1), win(0, 2, 2)]), id: "g1", startedAt: 1 };
    const g2 = { ...game([win(2, 4, 3)], ["A", "B", "C", "E"]), id: "g2", startedAt: 2 };
    const empty = { ...game([]), id: "g0", startedAt: 0 };
    const t = careerTrend([g2, empty, g1], (at) => `day${at}`);
    expect(t.hands).toBe(3);
    expect(t.labels).toEqual(["Start", "day1 · 第1局", "day1 · 第2局", "day2 · 第1局"]);
    expect(t.starts).toEqual([0, 2]);
    const by = Object.fromEntries(t.series.map((s) => [s.player, s.values]));
    // 局2 is off C: A +2, C -2.
    expect(by.A).toEqual([0, 10, 12, 12]);
    expect(by.C).toEqual([0, 0, -2, 2]);
    expect(by.E).toEqual([0, 0, 0, -4]);
  });
});

describe("smoothed", () => {
  it("averages over a centred window, fewer points at the ends", () => {
    expect(smoothed([0, 3, 6, 9], 1)).toEqual([0, 3, 6, 9]);
    expect(smoothed([0, 3, 6, 9], 3)).toEqual([1.5, 3, 6, 7.5]);
    expect(smoothed([0, null, 6], 3)).toEqual([0, null, 6]);
  });
});

describe("periods", () => {
  const at = (y: number, m: number, d = 1) => new Date(y, m - 1, d, 20).getTime();
  it("keys a game by month, quarter or year, in time order", () => {
    expect(periodKey(at(2026, 10, 28), "month")).toBe("2026-10");
    expect(periodKey(at(2026, 10, 28), "quarter")).toBe("2026-Q4");
    expect(periodKey(at(2026, 3, 31), "quarter")).toBe("2026-Q1");
    expect(periodKey(at(2026, 10, 28), "year")).toBe("2026");
    expect(periodLabel("2026-Q4", "quarter")).toBe("2026 Q4");
  });
  it("lists the periods that have games played, oldest first", () => {
    const played = [at(2026, 10, 2), at(2025, 12, 30), at(2026, 10, 20), at(2026, 1, 5)].map((t, i) => ({ ...game([win(0, 2, 1)]), id: `g${i}`, startedAt: t }));
    // A game started in December with no hand yet doesn't open December.
    const gs = [...played, { ...game([]), id: "new", startedAt: at(2026, 12, 1) }];
    expect(periodsOf(gs, "month")).toEqual(["2025-12", "2026-01", "2026-10"]);
    expect(periodsOf(gs, "quarter")).toEqual(["2025-Q4", "2026-Q1", "2026-Q4"]);
    expect(periodsOf(gs, "year")).toEqual(["2025", "2026"]);
  });
});

describe("a Play game's 獎池", () => {
  // As the Play tab records it: a draw, then everyone's 5 into the pot as an
  // entry of its own at the same moment; a 自摸 takes the pot.
  const payIn = (at: number): ScoreEvent => ({ t: "jackpotIn", at, shares: ["A", "B", "C", "D"].map((player) => ({ player, amount: 5 })) });
  const played = game([
    { t: "draw", at: 1 },
    payIn(1),
    { t: "draw", at: 2 },
    payIn(2),
    { t: "win", at: 3, winners: [{ seat: 0, tai: 3 }], from: null, source: "scoring", jackpotTo: "A" },
  ]);

  it("counts a draw's pay-in with that hand", () => {
    const state = replay(played);
    expect(state.hands.map((h) => [h.kind, h.deltas.B ?? 0, h.jackpotFed])).toEqual([
      ["draw", -5, 20],
      ["draw", -5, 20],
      ["win", -3, 0],
    ]);
    expect(state.hands[1].totalsAfter).toEqual({ A: -10, B: -10, C: -10, D: -10 });
    // Hand by hand it adds up to the totals.
    for (const p of ["A", "B", "C", "D"]) expect(state.hands.reduce((s, h) => s + (h.deltas[p] ?? 0), 0)).toBe(state.totals[p]);
    const b = playerStats(state, played).find((s) => s.player === "B")!;
    expect(b.net).toBe(-13);
    expect(b.worstHand).toMatchObject({ value: -5, hand: 1 });
  });

  it("leaves a pay-in made by hand at another time as an entry of its own", () => {
    const state = replay(game([{ t: "draw", at: 1 }, payIn(9)]));
    expect(state.hands[0]).toMatchObject({ jackpotFed: 0, deltas: {} });
    expect(state.totals).toEqual({ A: -5, B: -5, C: -5, D: -5 });
  });
});

describe("handsByPlayer", () => {
  it("lists each player's wins biggest first, players by their biggest hand", () => {
    const list = handsByPlayer(replay(game(EVENTS)));
    expect(list.map((x) => x.player)).toEqual(["A", "B", "C", "D"]);
    expect(list[0].hands.map((h) => [h.hand, h.tai])).toEqual([
      [1, 10],
      [6, 8],
      [2, 4],
    ]);
    expect(list[0].hands[1].patterns).toEqual([{ id: "x", name: "清一色", tai: 8 }]);
    expect(list[2].hands[0]).toMatchObject({ tai: 3, selfDraw: true, from: null });
  });
});

describe("handsByPlayer's tai", () => {
  it("counts the 莊 tai the ledger adds", () => {
    // A deals (莊 1 tai) and wins 10 off B: paid on 11.
    const g = { ...newGame(["A", "B", "C", "D"], 0, { ...PLAIN, dealerTai: 1 }), events: [win(0, 10, 1)] };
    expect(handsByPlayer(replay(g))[0].hands[0].tai).toBe(11);
  });
});

describe("JP career firsts", () => {
  it("go by the summed final scores, as 結帳 settles - not raw points over matches", async () => {
    const { newGame, withEvent, DEFAULT_SETTINGS } = await import("@mjwaits/shared/engine/ledger");
    let g = newGame(["A", "B", "C", "D"], 0, DEFAULT_SETTINGS, "jp");
    // Match 1: A's yakuman off B. Matches 2 and 3: C wins each, small.
    g = withEvent(g, { t: "win", at: 1, winners: [{ seat: 0, tai: 13, points: 8000 }], from: 1, source: "quick" });
    for (const at of [2, 4]) {
      g = withEvent(g, { t: "dealer", at, seat: 0, streak: 0, resetRound: true, newMatch: true });
      g = withEvent(g, { t: "win", at: at + 1, winners: [{ seat: 2, tai: 1, points: 240 }], from: 0, source: "quick" });
    }
    const c = careerStats([g]);
    expect(c.find((x) => x.player === "C")?.firsts).toBe(1);
    expect(c.find((x) => x.player === "A")?.firsts).toBe(0);
  });
});

describe("JP 牌型 counts", () => {
  it("name a counted line without one hand's count", async () => {
    const { newGame, withEvent, DEFAULT_SETTINGS, replay } = await import("@mjwaits/shared/engine/ledger");
    let g = newGame(["A", "B", "C", "D"], 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "win", at: 1, winners: [{ seat: 0, tai: 3, points: 960, patterns: [{ id: "dora", name: "寶牌 ×2", tai: 2 }] }], from: 1, source: "quick" });
    g = withEvent(g, { t: "win", at: 2, winners: [{ seat: 1, tai: 2, points: 480, patterns: [{ id: "dora", name: "寶牌", tai: 1 }] }], from: 2, source: "quick" });
    expect(patternCounts(replay(g)).find((p) => p.count === 2)?.name).toBe("寶牌");
  });
});

describe("HK 半銃 in Stats", () => {
  it("counts what the other two pay on a discard as 陪銃, apart from the discarder's 出銃", () => {
    const g: ScoreGame = { ...newGame(["A", "B", "C", "D"], 0, PLAIN, "hk", { ...DEFAULT_HK_RULES, discardPays: "half" }), events: [win(0, 3, 2)] };
    const state = replay(g);
    const s = Object.fromEntries(playerStats(state, g).map((x) => [x.player, x]));
    // 3番 半辣: the discarder 2× (8), the others 1× (4) each.
    expect(s.C.discardLoss).toBe(state.totals.C);
    expect(s.B.sideLoss).toBe(state.totals.B);
    expect(s.B.sideLoss).toBeLessThan(0);
    expect(s.C.sideLoss).toBe(0);
    expect(s.B.discardLoss + s.B.selfDrawLoss).toBe(0);
  });

  it("counts only what a double win's winners pay each other, not their own wins", () => {
    const rules = { ...DEFAULT_HK_RULES, discardPays: "half" as const, multiWin: "all" as const };
    const g: ScoreGame = { ...newGame(["A", "B", "C", "D"], 0, PLAIN, "hk", rules), events: [{ t: "win", at: 1, winners: [{ seat: 0, tai: 3 }, { seat: 1, tai: 5 }], from: 2, source: "quick" }] };
    const state = replay(g);
    const s = Object.fromEntries(playerStats(state, g).map((x) => [x.player, x]));
    const paid = (p: string) => state.hands[0].pairs.filter((x) => x.payer === p).reduce((n, x) => n - x.worth, 0);
    expect(s.A.sideLoss).toBe(paid("A"));
    expect(s.B.sideLoss).toBe(paid("B"));
    expect(s.A.sideLoss).toBeLessThan(0);
    expect(s.D.sideLoss).toBe(state.totals.D);
  });
});
