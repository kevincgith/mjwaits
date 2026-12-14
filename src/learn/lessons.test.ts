import { describe, expect, it } from "vitest";
import { applyTurnMove, canWin, claimOptions, HUMAN, kongOptions, liveTilesLeft, riichiForcedDiscard, resolveClaims, SEATS, tileCensus, type GameState } from "@mjwaits/shared/engine/game";
import { gateClaim, gateTurn, missedWinWhy, holdsTable, intendedClaim, intendedTurn, lessonBotTurn, offeredClaims, say, stepReady, stepsFor, turnButtons, type Background } from "./coach";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { LESSONS } from "./lessons";
import { botClaimFor, botTurnFor, profileById, seededRng } from "@mjwaits/shared/engine/bots";
import { dealLesson, riggedWall, tiles } from "./rig";

const BACKGROUNDS: Background[] = ["new", "hk", "hktw", "both"];
// (No kana anywhere a learner reads.)
const KANA = /[぀-ヿ]/;

/** Plays a lesson as Play would - the bots throwing what they draw, calls the step doesn't want passed - with the learner doing as asked. */
function playThrough(lessonId: string, bg: Background, seed = 1) {
  const lesson = LESSONS.find((l) => l.id === lessonId)!;
  const steps = stepsFor(lesson, bg);
  let g: GameState = dealLesson(lesson.rig, seed);
  const rng = seededRng(seed);
  const vet = profileById("veteran");
  let ix = 0;
  const seen: string[] = [];
  const missed: string[] = [];
  for (let guard = 0; guard < 2000; guard++) {
    const step = steps[ix];
    if (!step) throw new Error(`ran out of steps without a Finish`);
    // A hand played out: everyone (you too) as Play's bots - every move offered to you allowed - till it ends.
    if (step.act.kind === "play" && stepReady(step, g)) {
      if (g.phase.kind === "over") {
        seen.push(say(step.text, bg));
        ix++;
        continue;
      }
      if (g.phase.kind === "turn") {
        const { move } = botTurnFor(g, vet, rng);
        if (g.phase.seat === HUMAN) expect(gateTurn(step, g, move, bg)).toBeNull();
        g = applyTurnMove(g, move);
      } else if (g.phase.kind === "claims") {
        const d = Array.from({ length: SEATS }, (_, seat) => botClaimFor(g, seat, vet, rng));
        const mine = d[HUMAN];
        if (mine) {
          expect(offeredClaims(step, g).claims.some((c) => c.kind === mine.kind)).toBe(true);
          expect(gateClaim(step, mine, bg)).toBeNull();
        }
        g = resolveClaims(g, d);
      } else throw new Error(`unexpected phase ${g.phase.kind}`);
      expect(tileCensus(g).off).toEqual([]);
      continue;
    }
    if (stepReady(step, g)) {
      seen.push(say(step.text, bg));
      if (step.act.kind === "finish") return { g, seen, steps, missed };
      if (holdsTable(step)) {
        // (A win you can't take is shown only while it's there.)
        if (step.at === "missedWin") {
          expect(claimOptions(g, HUMAN).some((c) => c.kind === "win")).toBe(false);
          missed.push(missedWinWhy(g));
        }
        // (Tile taps wait on the note.)
        if (g.phase.kind === "turn" && g.phase.seat === HUMAN) expect(gateTurn(step, g, { kind: "discard", tile: g.players[HUMAN].hand[0] }, bg)).not.toBeNull();
        if (step.act.kind === "quiz") expect(step.act.options.filter((o) => o.right)).toHaveLength(1);
        ix++;
        continue;
      }
      if (step.act.kind === "claim") {
        const c = intendedClaim(step, g);
        if (c === undefined) throw new Error(`step ${ix}: no ${step.act.claim} on offer`);
        const offered = offeredClaims(step, g);
        expect(offered.pass).toBe(true);
        // (A lesson never has you pass up a win: that's 振聽, and the table says so.)
        if (step.act.claim !== "win") expect(claimOptions(g, HUMAN).some((o) => o.kind === "win"), `step ${ix} passes a win`).toBe(false);
        if (c) expect(offered.claims.some((o) => o.kind === c.kind)).toBe(true);
        expect(gateClaim(step, c, bg)).toBeNull();
        // (The wrong answer is refused, with words.)
        expect(gateClaim(step, c ? null : { kind: "pung" }, bg)).toBeTruthy();
        const d: (typeof c)[] = Array(SEATS).fill(null);
        d[HUMAN] = c;
        g = resolveClaims(g, d);
        ix++;
        continue;
      }
      const m = intendedTurn(step, g);
      if (!m) throw new Error(`step ${ix}: no move for ${step.act.kind}`);
      expect(gateTurn(step, g, m, bg)).toBeNull();
      if (step.act.kind === "selfDraw") expect(turnButtons(step, g).selfDraw).toBe(true);
      if (step.act.kind === "concealedKong") expect(turnButtons(step, g).kong).toBe(true);
      if (step.act.kind === "riichi") {
        expect(turnButtons(step, g).riichi).toBe(true);
        // (A plain throw isn't a 立直.)
        expect(gateTurn(step, g, { kind: "discard", tile: (m as { tile: Tile }).tile }, bg)).toBeTruthy();
      } else expect(turnButtons(step, g).riichi).toBe(false);
      if (step.act.kind === "discard" && step.act.tiles) {
        const wrong = g.players[HUMAN].hand.find((t) => !tiles(step.act.kind === "discard" ? step.act.tiles! : "").some((k) => k.suit === t.suit && k.rank === t.rank));
        if (wrong) expect(gateTurn(step, g, { kind: "discard", tile: wrong }, bg)).toBeTruthy();
      }
      g = applyTurnMove(g, m);
      ix++;
      continue;
    }
    // Not its moment yet: the table plays on.
    if (g.phase.kind === "over") throw new Error(`step ${ix} ("${say(step.text, bg).slice(0, 40)}") never came: the hand ended`);
    if (g.phase.kind === "turn") {
      if (g.phase.seat === HUMAN) {
        // (A 立直 hand throws its draw by itself - as Play does.)
        const forced = riichiForcedDiscard(g);
        if (!forced) throw new Error(`step ${ix} waits, but it's your turn`);
        // (Play throws it only with no win or kong to choose - else the table would stall.)
        if (canWin(g.players[HUMAN], undefined, g) || (liveTilesLeft(g) > 0 && kongOptions(g.players[HUMAN], g.phase, g).length > 0))
          throw new Error(`step ${ix} waits, but your locked hand has a win or kong to choose - Play would stall`);
        g = applyTurnMove(g, { kind: "discard", tile: forced });
      } else g = applyTurnMove(g, lessonBotTurn(g, lesson.rig)!);
    } else if (g.phase.kind === "claims") {
      // (Play passes for you when the step offers nothing - never a win, though.)
      expect(offeredClaims(step, g).claims).toHaveLength(0);
      if (g.phase.from !== HUMAN) expect(claimOptions(g, HUMAN).some((o) => o.kind === "win"), `a win passed for you before step ${ix}`).toBe(false);
      g = resolveClaims(g, Array(SEATS).fill(null));
    } else throw new Error(`unexpected phase ${g.phase.kind}`);
    expect(tileCensus(g).off).toEqual([]);
  }
  throw new Error("lesson didn't finish");
}

describe("入門 lessons", () => {
  // A discard step lights only tiles it lets you throw: the light marks the throw, everything else is dimmed.
  it("lights only throwable tiles on discard steps", () => {
    for (const lesson of LESSONS)
      for (const step of lesson.steps)
        if (step.act.kind === "discard" && step.act.tiles && step.light) {
          const ok = new Set(tiles(step.act.tiles).map((t) => t.suit + t.rank));
          for (const t of tiles(step.light)) expect(ok.has(t.suit + t.rank), `${lesson.id}: lights ${step.light}, throws ${step.act.tiles}`).toBe(true);
        }
  });

  for (const lesson of LESSONS)
    for (const bg of BACKGROUNDS)
      it(`${lesson.id} plays through for "${bg}"`, () => {
        const { seen, steps } = playThrough(lesson.id, bg);
        expect(seen).toHaveLength(steps.length);
        for (const s of steps) {
          for (const w of [s.text, s.title, "why" in s.act ? s.act.why : undefined])
            if (w) expect(say(w, bg)).not.toMatch(KANA);
          if (s.act.kind === "quiz") for (const o of s.act.options) expect(o.label + say(o.why, bg)).not.toMatch(KANA);
        }
        expect(say(lesson.blurb, bg)).not.toMatch(KANA);
      });

  it("an experienced player skips the very basics", () => {
    const tiles = LESSONS[0];
    expect(stepsFor(tiles, "hk").length).toBeLessThan(stepsFor(tiles, "new").length);
  });

  it("lesson 1 ends in a 自摸 win scored with a 役", () => {
    const { g } = playThrough("tiles", "new");
    expect(g.phase.kind).toBe("over");
    if (g.phase.kind === "over") {
      expect(g.phase.result.winner).toBe(HUMAN);
      expect(g.phase.result.styleScore?.lines.map((l) => l.id)).toContain("menzen-tsumo");
    }
  });

  it("lesson 3 leaves a 碰, a 上 and a closed 槓 on the table", () => {
    const { g } = playThrough("calls", "new");
    expect(g.players[HUMAN].melds.map((m) => m.kind)).toEqual(["triplet", "run", "kong"]);
    expect(g.dora?.shown).toBe(2);
  });

  const lines = (g: GameState) => (g.phase.kind === "over" ? Object.fromEntries((g.phase.result.styleScore?.lines ?? []).map((l) => [l.id, l.value])) : {});
  const winner = (g: GameState) => (g.phase.kind === "over" ? g.phase.result.winner : undefined);

  it("lesson 4: no 役 bars the 食胡, then 門前清自摸 wins", () => {
    const { g, missed } = playThrough("yaku", "new");
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatch(/^無役/);
    expect(winner(g)).toBe(HUMAN);
    expect(lines(g)).toEqual({ "menzen-tsumo": 1 });
  });

  it("lesson 5: 立直, then a 食胡 with 一發", () => {
    const { g } = playThrough("riichi", "hktw");
    expect(winner(g)).toBe(HUMAN);
    expect(g.phase.kind === "over" && g.phase.result.from).not.toBe(null);
    expect(lines(g)).toEqual({ riichi: 1, ippatsu: 1 });
  });

  it("lesson 6: 振聽 greys the 食胡, 自摸 still wins", () => {
    const { g, missed } = playThrough("furiten", "hk");
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatch(/^振聽/);
    expect(winner(g)).toBe(HUMAN);
    // (斷么九 too: so only 振聽 stopped the win off 西's 3萬.)
    expect(lines(g)).toEqual({ "menzen-tsumo": 1, tanyao: 1 });
  });

  it("lesson 7: the card adds up as the lesson says", () => {
    const { g } = playThrough("dora", "new");
    expect(winner(g)).toBe(HUMAN);
    expect(lines(g)).toEqual({ riichi: 1, ippatsu: 1, "menzen-tsumo": 1, dora: 2, ura: 1, red: 1 });
  });

  it("lesson 8: 3 飜 30 符, 5800 from 南 - as the card step says", () => {
    const { g } = playThrough("scoring", "new");
    expect(winner(g)).toBe(HUMAN);
    expect(lines(g)).toEqual({ riichi: 1, pinfu: 1, tanyao: 1 });
    if (g.phase.kind !== "over") throw new Error("not over");
    expect(g.phase.result.from).toBe(1);
    expect(g.phase.result.styleScore?.fu).toBe(30);
    expect(g.phase.result.deltas[1]).toBe(-5800);
  });

  it("lesson 9: 南 declares 立直 on his 2nd throw; you throw only 現物 after", () => {
    const { g } = playThrough("defence", "hktw");
    expect(g.players[1].riichi).toBeTruthy();
    expect(g.players[1].discards.map((t) => t.suit + t.rank).slice(0, 2)).toEqual(["m9", "z6"]);
    const mine = g.players[HUMAN].discards.map((t) => t.suit + t.rank);
    expect(mine.slice(2).sort()).toEqual(["m9", "t9"]);
  });

  it("lesson 10: 役牌 中, 1500 from 北", () => {
    const { g } = playThrough("match", "both");
    expect(winner(g)).toBe(HUMAN);
    expect(lines(g)).toEqual({ chun: 1 });
    if (g.phase.kind !== "over") throw new Error("not over");
    expect(g.phase.result.deltas[3]).toBe(-1500);
  });

  it("lesson 11: a free hand plays out to its end, whatever the deal", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { g } = playThrough("free", BACKGROUNDS[seed % 4], seed * 7919);
      expect(g.phase.kind).toBe("over");
    }
  });

  it("coach text fits the panel: no step's words run past the longest checked on a phone", () => {
    for (const l of LESSONS) for (const bg of BACKGROUNDS) for (const st of stepsFor(l, bg)) expect(say(st.text, bg).length, `${l.id}: ${say(st.text, bg).slice(0, 40)}`).toBeLessThanOrEqual(330);
  });

  it("a locked 立直 hand's tap says why, not 'wait for your turn'", () => {
    const lesson = LESSONS.find((l) => l.id === "riichi")!;
    let g: GameState = dealLesson(lesson.rig);
    g = applyTurnMove(g, { kind: "discard", tile: g.players[HUMAN].hand.find((t) => t.suit === "z" && t.rank === 2)! });
    while (!(g.phase.kind === "turn" && g.phase.seat === HUMAN)) g = g.phase.kind === "turn" ? applyTurnMove(g, lessonBotTurn(g, lesson.rig)!) : resolveClaims(g, Array(SEATS).fill(null));
    g = applyTurnMove(g, { kind: "discard", tile: g.players[HUMAN].hand.find((t) => t.suit === "z" && t.rank === 6)!, riichi: true });
    while (!(g.phase.kind === "turn" && g.phase.seat === HUMAN)) g = g.phase.kind === "turn" ? applyTurnMove(g, lessonBotTurn(g, lesson.rig)!) : resolveClaims(g, Array(SEATS).fill(null));
    const ron = stepsFor(lesson, "new").find((st) => st.at === "myRon");
    expect(gateTurn(ron, g, { kind: "discard", tile: riichiForcedDiscard(g)! }, "new")).toMatch(/locked by 立直/);
  });

  it("a rigged wall is a whole set: 136 tiles, three red fives", () => {
    for (const l of LESSONS) {
      const w = riggedWall(l.rig).map((x) => ("tile" in x ? x.tile : null)!);
      expect(w).toHaveLength(136);
      expect(w.filter((t) => t.red)).toHaveLength(3);
    }
  });
});
