import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, deleteEvent, matchOverWhy, matchStandings, newGame, replay, withEvent, zhaHuDefaults, type ScoreGame } from "./ledger";
import { checkGame } from "../protocol/game";
import { DEFAULT_JP_RULES } from "./styles/jpRules";

const seats = ["A", "B", "C", "D"];
const win = (game: ScoreGame, seat: number, tai: number, from: number | null, bao?: number) =>
  withEvent(game, { t: "win", at: 1, winners: [{ seat, tai }], from, source: "quick", ...(bao !== undefined ? { bao } : {}) });

describe("ledger - HK games", () => {
  it("a 流局 passes the deal in HK (HKMA: 流局時莊家不會連莊), whatever the 設定 says", () => {
    const hk = replay(withEvent(newGame(seats, 0, { ...DEFAULT_SETTINGS, drawKeepsDealer: true }, "hk"), { t: "draw", at: 1 }));
    expect(hk.dealer).toBe(1);
    const hktw = replay(withEvent(newGame(seats, 0, { ...DEFAULT_SETTINGS, drawKeepsDealer: true }), { t: "draw", at: 1 }));
    expect(hktw.dealer).toBe(0);
  });

  it("連莊 in HK by its 設定: the dealer's win keeps the deal, or (不設連莊) passes it", () => {
    const on = replay(win(newGame(seats, 0, DEFAULT_SETTINGS, "hk"), 0, 3, null));
    expect([on.dealer, on.streak]).toEqual([0, 1]);
    const off = replay(win(newGame(seats, 0, DEFAULT_SETTINGS, "hk", { dealerStays: false }), 0, 3, null));
    expect([off.dealer, off.streak]).toEqual([1, 0]);
    // Its own label moves on with it.
    expect(off.label).not.toBe(on.label);
  });

  it("詐胡's default amounts: HK's from its engine, HKTW's from the 設定", () => {
    expect(zhaHuDefaults(replay(newGame(seats, 0, DEFAULT_SETTINGS, "hk")), 1)).toEqual([128, -384, 128, 128]);
    expect(zhaHuDefaults(replay(newGame(seats, 0, DEFAULT_SETTINGS)), 1)).toBeNull();
  });

  it("a game without a style is HKTW, as before", () => {
    const g = newGame(seats, 0, DEFAULT_SETTINGS);
    expect(g.style).toBeUndefined();
    expect(replay(g).style).toBe("hktw");
  });

  it("starts with the table's HK rules kept on the game", () => {
    const g = newGame(seats, 0, DEFAULT_SETTINGS, "hk", { minFan: 1, discardPays: "full" });
    expect(g.style).toBe("hk");
    expect(g.styleRules).toMatchObject({ minFan: 1, discardPays: "full", limitFan: 10 });
  });

  it("pays 全銃 off a discard: the discarder pays it all", () => {
    const g = win(newGame(seats, 0, DEFAULT_SETTINGS, "hk"), 1, 3, 2);
    expect(replay(g).totals).toEqual({ A: 0, B: 16, C: -16, D: 0 });
  });

  it("pays 半銃 when the game's rules say so: the discarder double, the others their share", () => {
    const g = win(newGame(seats, 0, DEFAULT_SETTINGS, "hk", { discardPays: "half" }), 1, 3, 2);
    // 3番 = 4 points: C pays 8, A and D pay 4 each.
    expect(replay(g).totals).toEqual({ A: -4, B: 16, C: -8, D: -4 });
  });

  it("pays 自摸 from all three, with no 莊 or 底 on top", () => {
    // A is dealer: under HKTW settings that would add 莊 - not in HK.
    const g = win(newGame(seats, 0, { ...DEFAULT_SETTINGS, base: 5 }, "hk"), 0, 5, null);
    expect(replay(g).totals).toEqual({ A: 72, B: -24, C: -24, D: -24 });
  });

  it("包自摸: the 包 seat pays everyone's share", () => {
    const g = win(newGame(seats, 0, DEFAULT_SETTINGS, "hk"), 1, 3, null, 3);
    expect(replay(g).totals).toEqual({ A: 0, B: 24, C: 0, D: -24 });
  });

  it("keeps no 拉 and feeds no Jackpot", () => {
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "hk");
    g = win(g, 1, 3, 2);
    g = withEvent(g, { t: "draw", at: 2 });
    const s = replay(g);
    expect(s.lahs).toEqual([]);
    expect(s.pot).toBe(0);
    expect(s.settings.jackpot).toBe(false);
  });

  it("the dealer keeps the deal on a win, and passes it on another's", () => {
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "hk");
    g = win(g, 0, 3, 1);
    expect(replay(g).dealer).toBe(0);
    g = win(g, 2, 3, 1);
    expect(replay(g).dealer).toBe(1);
  });

  it("a later change to the table's rules leaves the game's hands as they were", () => {
    const g = win(newGame(seats, 0, DEFAULT_SETTINGS, "hk"), 1, 3, 2);
    const before = replay(g).totals;
    expect(replay({ ...g }).totals).toEqual(before);
  });

  it("goes through the server's check with its style and rules", () => {
    const g = win(newGame(seats, 0, DEFAULT_SETTINGS, "hk", { minFan: 1 }), 1, 3, 2);
    const r = checkGame(JSON.parse(JSON.stringify({ ...g, styleRules: { ...(g.styleRules as object), junk: "x".repeat(10) } })));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.style).toBe("hk");
      expect(r.value.styleRules).not.toHaveProperty("junk");
      expect(r.value.styleRules).toMatchObject({ minFan: 1 });
    }
    expect(checkGame({ ...g, style: "mars" }).ok).toBe(false);
  });
});

describe("ledger - JP games keyed in", () => {
  const jp = () => newGame(seats, 0, DEFAULT_SETTINGS, "jp");

  it("a 流局: the ready split 3000 from the rest; the dealer stays when ready, a 本場 more", () => {
    const g = withEvent(jp(), { t: "draw", at: 1, tenpai: [0] });
    const r = replay(g);
    expect(r.totals).toEqual({ A: 3000, B: -1000, C: -1000, D: -1000 });
    expect([r.dealer, r.honba]).toEqual([0, 1]);
    // Nobody ready: nothing paid, and the deal passes - the 本場 still counts up.
    const none = replay(withEvent(jp(), { t: "draw", at: 1, tenpai: [] }));
    expect(none.totals).toEqual({ A: 0, B: 0, C: 0, D: 0 });
    expect([none.dealer, none.honba]).toEqual([1, 1]);
    // Called off: the dealer stays, nothing paid.
    const off = replay(withEvent(jp(), { t: "draw", at: 1, abortive: "途中流局" }));
    expect(off.totals).toEqual({ A: 0, B: 0, C: 0, D: 0 });
    expect(off.dealer).toBe(0);
  });

  it("a win keyed by 飜 and 符: its points, the 本場 on top, the リーチ sticks to the winner", () => {
    let g = withEvent(jp(), { t: "draw", at: 1, tenpai: [0, 1, 2, 3] });
    g = withEvent(g, { t: "jackpotIn", at: 2, shares: [{ player: "C", amount: 1000 }] });
    // C (not the dealer) wins 3飜30符 off B: 3900 (基本点 960) + 300 for 1本場, + the stick.
    g = withEvent(g, { t: "win", at: 3, winners: [{ seat: 2, tai: 3, points: 960 }], from: 1, source: "quick", jackpotTo: "C" });
    const r = replay(g);
    expect(r.totals).toEqual({ A: 0, B: -4200, C: 4200, D: 0 });
    expect(r.pot).toBe(0);
    // The deal passes (the dealer didn't win), the 本場 back to 0.
    expect([r.dealer, r.honba]).toEqual([1, 0]);
  });

  it("chombo: a non-dealer pays 8000 (the dealer 4000 of it), the dealer 4000 each", () => {
    const r = replay(jp());
    expect(zhaHuDefaults(r, 1)).toEqual([4000, -8000, 2000, 2000]);
    expect(zhaHuDefaults(r, 0)).toEqual([-12000, 4000, 4000, 4000]);
  });

  it("the standings: points from 25000, places, ウマ / オカ, the sticks to the top", () => {
    // A ready alone at a 流局 (+3000), then C puts a stick out.
    let g = withEvent(jp(), { t: "draw", at: 1, tenpai: [0] });
    g = withEvent(g, { t: "jackpotIn", at: 2, shares: [{ player: "C", amount: 1000 }] });
    const st = matchStandings(replay(g))!;
    const by = (seat: number) => st.find((x) => x.seat === seat)!;
    expect([0, 1, 2, 3].map((seat) => by(seat).points)).toEqual([28000, 24000, 23000, 24000]);
    // A 1st: (28000 + the 1000 stick - 30000) / 1000 + 30 ウマ + 20 オカ = 49.
    expect([by(0).place, by(0).score]).toEqual([1, 49]);
    // B and D level on 24000: B, nearer the first dealer, takes 2nd.
    expect([by(1).place, by(1).score]).toEqual([2, 4]);
    expect([by(3).place, by(3).score]).toEqual([3, -16]);
    expect([by(2).place, by(2).score]).toEqual([4, -37]);
    expect(st.reduce((n, x) => n + x.score, 0)).toBe(0);
    // Not a match style: none.
    expect(matchStandings(replay(newGame(seats, 0, DEFAULT_SETTINGS)))).toBeNull();
  });

  it("a ダブロン: the 本場 to the first winner in turn order after the discarder, whoever was tapped first", () => {
    let g = withEvent(jp(), { t: "draw", at: 1, tenpai: [0, 1, 2, 3] });
    // B deals in to D and C, D keyed first: C, right after B, takes the 300.
    g = withEvent(g, { t: "win", at: 2, winners: [{ seat: 3, tai: 3, points: 960 }, { seat: 2, tai: 3, points: 960 }], from: 1, source: "quick" });
    const r = replay(g);
    expect(r.totals).toEqual({ A: 0, B: -8100, C: 4200, D: 3900 });
  });

  it("a new match (Play's newMatch) starts the standings over from 25000", () => {
    let g = withEvent(jp(), { t: "draw", at: 1, tenpai: [0] });
    g = withEvent(g, { t: "dealer", at: 2, seat: 0, streak: 0, resetRound: true, newMatch: true });
    const st = matchStandings(replay(g))!;
    expect(st.map((x) => x.points)).toEqual([25000, 25000, 25000, 25000]);
    // Then the new match's own hands count.
    g = withEvent(g, { t: "draw", at: 3, tenpai: [1] });
    expect(matchStandings(replay(g))!.find((x) => x.seat === 1)!.points).toBe(28000);
    expect(checkGame(g).ok).toBe(true);
  });

  it("a keyed JP game passes the protocol's check, 流局 and all", () => {
    let g = withEvent(jp(), { t: "draw", at: 1, tenpai: [1, 2] });
    g = withEvent(g, { t: "draw", at: 2, abortive: "途中流局" });
    g = withEvent(g, { t: "win", at: 3, winners: [{ seat: 2, tai: 3, points: 960 }], from: 1, source: "quick" });
    expect(checkGame(g).ok).toBe(true);
  });
});

describe("ledger - a JP match finished and the next dealt", () => {
  it("keeps the finished match's nets, and counts the new one's hands", () => {
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "draw", at: 1, tenpai: [2] });
    g = withEvent(g, { t: "dealer", at: 2, seat: 0, streak: 0, resetRound: true, newMatch: true });
    const r = replay(g);
    expect(r.matchHands).toBe(0);
    expect(r.lastMatch).toEqual({ A: -1000, B: -1000, C: 3000, D: -1000 });
    expect(replay(withEvent(g, { t: "draw", at: 3, tenpai: [] })).matchHands).toBe(1);
  });
});

describe("ledger - a JP game settled, and set by hand", () => {
  const jpg = () => newGame(seats, 0, DEFAULT_SETTINGS, "jp");
  it("結帳 settles each match's final scores (uma / oka in), summed over matches", async () => {
    const { matchSettleScores } = await import("./ledger");
    let g = jpg();
    g = withEvent(g, { t: "draw", at: 1, tenpai: [2] });
    const one = replay(g);
    const now = matchSettleScores(one)!;
    expect(Object.values(now).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 5);
    expect(now.C).toBeGreaterThan(now.A);
    g = withEvent(g, { t: "dealer", at: 2, seat: 0, streak: 0, resetRound: true, newMatch: true });
    const between = replay(g);
    expect(between.matchScores).toEqual(now);
    expect(matchSettleScores(between)).toEqual(now);
    g = withEvent(g, { t: "draw", at: 3, tenpai: [2] });
    const two = matchSettleScores(replay(g))!;
    expect(two.C).toBeCloseTo(2 * now.C, 5);
  });
  it("a dealer event can set the 本場", () => {
    const g = withEvent(jpg(), { t: "dealer", at: 1, seat: 1, streak: 0, resetRound: false, honba: 2 });
    expect(replay(g).honba).toBe(2);
    expect(checkGame(g).ok).toBe(true);
  });
  it("a reset round's dealer event keeps the 本場 it carries (the 座位 sheet sends it)", () => {
    const g = withEvent(withEvent(jpg(), { t: "draw", at: 1, tenpai: [0] }), { t: "dealer", at: 2, seat: 2, streak: 0, resetRound: true, honba: 1 });
    expect(replay(g).honba).toBe(1);
    const zero = withEvent(withEvent(jpg(), { t: "draw", at: 1, tenpai: [0] }), { t: "dealer", at: 2, seat: 2, streak: 0, resetRound: true });
    expect(replay(zero).honba).toBe(0);
  });
  it("a keyed 流し滿貫 is paid as a 滿貫 自摸", () => {
    const r = replay(withEvent(jpg(), { t: "draw", at: 1, tenpai: [], nagashi: [2] }));
    expect(r.totals).toEqual({ A: -4000, B: -2000, C: 8000, D: -2000 });
  });
  it("a keyed 役滿 with 包: the liable player pays it all on a 自摸", () => {
    const r = replay(withEvent(jpg(), { t: "win", at: 1, winners: [{ seat: 1, tai: 13, points: 8000 }], from: null, source: "quick", bao: 2 }));
    expect(r.totals).toEqual({ A: 0, B: 32000, C: -32000, D: 0 });
  });
});

describe("ledger - a JP substitute takes over the seat", () => {
  it("the one who left keeps their own net, the newcomer the seat's points - and it still sums to 0", async () => {
    const { matchSettleScores } = await import("./ledger");
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "win", at: 1, winners: [{ seat: 0, tai: 4, points: 1920 }], from: 3, source: "quick" });
    g = withEvent(g, { t: "swap", at: 2, seats: ["A", "B", "C", "E"] });
    let r = replay(g);
    expect(matchStandings(r)?.find((st) => st.seat === 3)?.points).toBe(25000 - 11600);
    g = withEvent(g, { t: "win", at: 3, winners: [{ seat: 1, tai: 2, points: 480 }], from: 2, source: "quick" });
    r = replay(g);
    const scores = matchSettleScores(r)!;
    expect(scores.D).toBe(-11.6);
    expect(Math.round(Object.values(scores).reduce((a, b) => a + b, 0) * 10) / 10).toBe(0);
    // E sits 4th on 13400: (13400 - 30000) / 1000 - 30 uma, less D's -11.6 it came in with.
    expect(scores.E).toBe(-35);
  });
  it("a game with no hands has no scores to settle - nothing, not its raw points", async () => {
    const { matchSettleScores } = await import("./ledger");
    expect(matchSettleScores(replay(newGame(seats, 0, DEFAULT_SETTINGS, "jp")))).toEqual({});
  });
  it("a 詐胡 before the first hand is scored, not settled as raw points", async () => {
    const { matchSettleScores, settle } = await import("./ledger");
    const g = withEvent(newGame(seats, 0, DEFAULT_SETTINGS, "jp"), { t: "zhaHu", at: 1, seat: 1, pays: [], styled: true });
    const scores = matchSettleScores(replay(g))!;
    expect(scores.B).toBeLessThan(0);
    expect(Math.round(Object.values(scores).reduce((a, b) => a + b, 0) * 10) / 10).toBe(0);
    // Final scores (thousands, uma in): nowhere near the 8000 points the chombo cost.
    expect(Math.max(...settle(scores, 1).map((p) => p.amount))).toBeLessThan(100);
  });
  it("one who leaves after a 詐胡 but before the first hand keeps their own net", async () => {
    const { matchSettleScores } = await import("./ledger");
    let g = withEvent(newGame(seats, 0, DEFAULT_SETTINGS, "jp"), { t: "zhaHu", at: 1, seat: 1, pays: [], styled: true });
    g = withEvent(g, { t: "swap", at: 2, seats: ["A", "E", "C", "D"] });
    g = withEvent(g, { t: "draw", at: 3, tenpai: [] });
    const scores = matchSettleScores(replay(g))!;
    expect(scores.B).toBe(-8);
    expect(Math.round(Object.values(scores).reduce((a, b) => a + b, 0) * 10) / 10).toBe(0);
  });
  it("keeps each hand's net within its own match, for the Stats", () => {
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "draw", at: 1, tenpai: [2] });
    g = withEvent(g, { t: "dealer", at: 2, seat: 0, streak: 0, resetRound: true, newMatch: true });
    g = withEvent(g, { t: "draw", at: 3, tenpai: [0] });
    const hands = replay(g).hands;
    expect(hands[1].matchAfter).toEqual({ A: 3000, B: -1000, C: -1000, D: -1000 });
    expect(hands[1].totalsAfter.C).toBe(2000);
  });
});

describe("ledger - JP odds and ends", () => {
  it("dropping 牌型 details keeps a JP hand's points and 包 - the payments stay", async () => {
    const { withoutPatternNotes } = await import("./ledger");
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "win", at: 1, winners: [{ seat: 1, tai: 3, points: 2240, patterns: [{ id: "riichi", name: "立直", tai: 1 }] }], from: 2, source: "quick" });
    const bare = withoutPatternNotes(g, 9);
    expect(replay(bare).totals).toEqual(replay(g).totals);
    expect(replay(bare).totals.B).toBe(9000);
  });
  it("a substitute's Stats nets carry the seat's points", () => {
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "win", at: 1, winners: [{ seat: 3, tai: 3, points: 1920 }], from: 2, source: "quick" });
    g = withEvent(g, { t: "swap", at: 2, seats: ["A", "B", "C", "E"] });
    g = withEvent(g, { t: "win", at: 3, winners: [{ seat: 0, tai: 1, points: 240 }], from: 1, source: "quick" });
    expect(replay(g).hands[1].matchAfter?.E).toBe(7700);
  });

  it("a deleted hand that took the sticks: the next win takes them", () => {
    let g = newGame(["A", "B", "C", "D"], 0, DEFAULT_SETTINGS, "jp");
    g = withEvent(g, { t: "jackpotIn", at: 1, shares: [{ player: "A", amount: 1000 }] });
    g = withEvent(g, { t: "win", at: 2, winners: [{ seat: 1, tai: 1, points: 240 }], from: 2, source: "quick", jackpotTo: "B" });
    g = withEvent(g, { t: "win", at: 3, winners: [{ seat: 3, tai: 1, points: 240 }], from: 2, source: "quick" });
    const r = replay(deleteEvent(g, 1));
    expect(r.pot).toBe(0);
    expect(r.totals.D).toBe(2000);
  });
});

describe("ledger - a JP match keyed by hand: over, and the next one started", () => {
  const rules = (patch: Partial<typeof DEFAULT_JP_RULES>) => ({ ...DEFAULT_JP_RULES, ...patch });
  // Hands where nobody's ready: the deal passes each time, a 局 a hand.
  const draws = (g: ScoreGame, n: number) => {
    for (let i = 0; i < n; i++) g = withEvent(g, { t: "draw", at: 10 + i, tenpai: [] });
    return g;
  };

  it("an East-only match is over once 東四局 is played, not before", () => {
    const g = newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ rounds: "east" }));
    expect(matchOverWhy(replay(g))).toBeNull();
    expect(matchOverWhy(replay(draws(g, 3)))).toBeNull();
    const done = replay(draws(g, 4));
    expect(done.label).toBe("南一局");
    expect(matchOverWhy(done)).toBe("東四局 played");
  });

  it("East + South runs to 南四局; the dealer staying on 南四局 isn't over", () => {
    const g = newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ rounds: "south" }));
    expect(matchOverWhy(replay(draws(g, 4)))).toBeNull();
    const last = draws(g, 7);
    // 南四局's dealer (D) ready: they keep the deal - still 南四局.
    expect(matchOverWhy(replay(withEvent(last, { t: "draw", at: 50, tenpai: [3] })))).toBeNull();
    expect(matchOverWhy(replay(draws(g, 8)))).toBe("南四局 played");
  });

  it("with 西入, it plays on till someone's at the return points, or 西四局", () => {
    const g = newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ westRound: true }));
    // Everyone level on 25000 after 南四局: 西入.
    expect(matchOverWhy(replay(draws(g, 8)))).toBeNull();
    expect(matchOverWhy(replay(draws(g, 12)))).toBe("西四局 played");
    // In 西: B to 30000 or more ends it.
    let west = draws(g, 8);
    for (let i = 0; i < 2; i++) west = withEvent(west, { t: "draw", at: 60 + i, tenpai: [1] });
    expect(matchOverWhy(replay(west))).toBe("B at 30000+ after 南四局");
  });

  it("in 西, the dealer keeping the deal plays on with someone at the mark - unless the dealer's on top there (アガリ止め on)", () => {
    // B ahead after 南四局 (28000 to A's 24000), nobody at 30000: 西入, A deals.
    let g = withEvent(newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ westRound: true })), { t: "draw", at: 1, tenpai: [1] });
    g = draws(g, 7);
    expect(replay(g).label).toBe("西一局");
    expect(matchOverWhy(replay(g))).toBeNull();
    // A and B ready twice: A keeps the deal, B goes to 31000 - Play plays on.
    for (let i = 0; i < 2; i++) g = withEvent(g, { t: "draw", at: 60 + i, tenpai: [0, 1] });
    const kept = replay(g);
    expect([kept.streak, kept.totals.B]).toEqual([2, 6000]);
    expect(matchOverWhy(kept)).toBeNull();
    // The deal passing with B still there ends it.
    expect(matchOverWhy(replay(withEvent(g, { t: "draw", at: 70, tenpai: [1] })))).toBe("B at 30000+ after 南四局");
    // The dealer on top at the mark stops it - where アガリ止め is on.
    const level = (agariyame: boolean) => {
      let w = draws(newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ westRound: true, agariyame })), 8);
      for (let i = 0; i < 4; i++) w = withEvent(w, { t: "draw", at: 60 + i, tenpai: [0, 1] });
      return replay(w);
    };
    expect(level(true).totals.A).toBe(6000);
    expect(matchOverWhy(level(true))).toBe("A at 30000+ after 南四局");
    expect(matchOverWhy(level(false))).toBeNull();
  });

  it("飛: a seat below 0 ends it where bust is on, and not where it's off", () => {
    // C deals into B's yakuman: 25000 - 32000.
    const yakuman = (g: ScoreGame) => withEvent(g, { t: "win", at: 1, winners: [{ seat: 1, tai: 13, points: 8000 }], from: 2, source: "quick" });
    expect(matchOverWhy(replay(yakuman(newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ bust: true })))))).toBe("C below 0 (飛)");
    expect(matchOverWhy(replay(yakuman(newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ bust: false })))))).toBeNull();
    // Not a match style: never.
    expect(matchOverWhy(replay(newGame(seats, 0, DEFAULT_SETTINGS)))).toBeNull();
  });

  it("座位's New match: points from the start again, the finished match settled once, the notice gone", async () => {
    const { matchSettleScores } = await import("./ledger");
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ rounds: "east" }));
    g = withEvent(g, { t: "draw", at: 1, tenpai: [2] });
    g = draws(g, 4);
    const first = replay(g);
    expect(matchOverWhy(first)).not.toBeNull();
    const firstScores = matchSettleScores(first)!;
    // (As the 座位 sheet sends it: src/scores/keyedJp.test.ts.)
    g = withEvent(g, { t: "dealer", at: 99, seat: 0, streak: 0, resetRound: true, newMatch: true });
    const next = replay(g);
    expect(matchStandings(next)!.map((x) => x.points)).toEqual([25000, 25000, 25000, 25000]);
    expect([next.label, next.honba]).toEqual(["東一局", 0]);
    expect(matchOverWhy(next)).toBeNull();
    expect(next.matchScores).toEqual(firstScores);
    // The second match's own hands: its uma / oka added to the first's, not over a combined total.
    g = withEvent(g, { t: "draw", at: 200, tenpai: [2] });
    expect(matchSettleScores(replay(g))!.C).toBeCloseTo(2 * firstScores.C, 5);
    expect(checkGame(g).ok).toBe(true);
  });

  it("New match with a riichi stick still out: it goes to the top player once, not on to the next match's first win", async () => {
    const { matchSettleScores } = await import("./ledger");
    let g = newGame(seats, 0, DEFAULT_SETTINGS, "jp", rules({ rounds: "east" }));
    // C ready (28000), then A's stick in and a 流局 more each to 東四局's end.
    g = withEvent(g, { t: "draw", at: 1, tenpai: [2] });
    g = withEvent(g, { t: "jackpotIn", at: 2, shares: [{ player: "A", amount: 1000 }] });
    g = draws(g, 3);
    const first = replay(g);
    expect(first.pot).toBe(1000);
    const firstScores = matchSettleScores(first)!;
    g = withEvent(g, { t: "dealer", at: 99, seat: 0, streak: 0, resetRound: true, newMatch: true });
    const next = replay(g);
    // In C's points, and so the finished match's scores as they read before.
    expect([next.pot, next.totals.C]).toEqual([0, 4000]);
    expect(next.lastMatch?.C).toBe(4000);
    expect(next.matchScores).toEqual(firstScores);
    expect(matchStandings(next)!.map((x) => x.points)).toEqual([25000, 25000, 25000, 25000]);
    // The next match's first win takes no stick: its points still add up to 100000.
    g = withEvent(g, { t: "win", at: 100, winners: [{ seat: 1, tai: 1, points: 240 }], from: 2, source: "quick" });
    const after = replay(g);
    expect(after.hands.at(-1)!.jackpotWon).toBeNull();
    expect(matchStandings(after)!.reduce((a, x) => a + x.points, 0)).toBe(100000);
    expect(Object.values(after.totals).reduce((a, n) => a + n, 0)).toBe(0);
    expect(checkGame(g).ok).toBe(true);
  });
});
