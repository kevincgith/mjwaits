import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, matchSettleScores, matchStandings, newGame, replay, withEvent } from "@mjwaits/shared/engine/ledger";
import { endedStandings } from "./endedStandings";

const seats = ["A", "B", "C", "D"];
const jp = () => newGame(seats, 0, DEFAULT_SETTINGS, "jp");

describe("online 終局 - a JP table's ranking", () => {
  it("one match: the match's own standings, as before", () => {
    const st = replay(withEvent(jp(), { t: "draw", at: 1, tenpai: [2] }));
    const want = matchStandings(st)!.map((x) => ({ seat: x.seat, points: x.points, score: x.score }));
    expect(endedStandings(st)).toEqual(want);
  });

  it("ended a hand into the next match: ranks on 結帳's totals over both, not that one hand", () => {
    let g = jp();
    // Match 1: B wins big off A.
    g = withEvent(g, { t: "win", at: 1, winners: [{ seat: 1, tai: 13, points: 8000 }], from: 0, source: "quick" });
    g = withEvent(g, { t: "dealer", at: 2, seat: 0, streak: 0, resetRound: true, newMatch: true });
    // Match 2's one hand: C tenpai alone.
    g = withEvent(g, { t: "draw", at: 3, tenpai: [2] });
    const st = replay(g);
    // The match in play alone would put C first.
    expect(matchStandings(st)![0].seat).toBe(2);
    const settled = matchSettleScores(st)!;
    const ended = endedStandings(st)!;
    expect(ended[0].seat).toBe(1);
    expect(ended.map((x) => x.score)).toEqual(ended.map((x) => settled[seats[x.seat]]));
    // Still the match in play's points alongside.
    expect(ended.find((x) => x.seat === 2)!.points).toBe(28000);
  });

  it("ended just as the next match was dealt: the finished match's totals", () => {
    let g = withEvent(jp(), { t: "draw", at: 1, tenpai: [2] });
    g = withEvent(g, { t: "dealer", at: 2, seat: 0, streak: 0, resetRound: true, newMatch: true });
    const ended = endedStandings(replay(g))!;
    expect(ended[0]).toMatchObject({ seat: 2, points: 28000 });
  });

  it("no hands yet: the start standings; not a match style: null", () => {
    expect(endedStandings(replay(jp()))!.map((x) => x.points)).toEqual([25000, 25000, 25000, 25000]);
    expect(endedStandings(replay(newGame(seats, 0, DEFAULT_SETTINGS)))).toBeNull();
  });
});
