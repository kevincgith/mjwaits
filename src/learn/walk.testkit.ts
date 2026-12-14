// 入門's lesson walker, shared by the lesson tests: plays a lesson through as
// Play would, checking every step on the way. (Not a test file itself.)
import { expect } from "vitest";
import { applyTurnMove, canWin, claimOptions, HUMAN, kongOptions, liveTilesLeft, riichiForcedDiscard, resolveClaims, SEATS, tileCensus, type GameState } from "@mjwaits/shared/engine/game";
import { cueFor, gateClaim, gatePick, gateTurn, intendedPicks, missedWinWhy, revealFor, ringIds, holdsTable, intendedClaim, intendedTurn, lessonBotTurn, offeredClaims, say, stepReady, stepsFor, turnButtons, type Background, type PickTarget, type Step } from "./coach";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { LESSONS } from "./lessons";
import type { Lesson } from "./coach";
import { botClaimFor, botTurnFor, profileById, seededRng } from "@mjwaits/shared/engine/bots";
import { dealLesson, riggedWall, tiles } from "./rig";

export const BACKGROUNDS: Background[] = ["new", "hk", "hktw", "both"];
// (No kana anywhere a learner reads.)
export const KANA = /[぀-ヿ]/;

/** Plays a lesson as Play would - the bots throwing what they draw, calls the step doesn't want passed - with the learner doing as asked. */
export function playThrough(which: string | Lesson, bg: Background, seed = 1) {
  const lesson = typeof which === "string" ? LESSONS.find((l) => l.id === which)! : which;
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
      // (What the step points at is on the table when it says so.)
      const cue = cueFor(step, g);
      if (cue) {
        expect(ringIds(cue.ring, g), `step ${ix}: a ring points at nothing`).toHaveLength(cue.ring?.length ?? 0);
        if (cue.safe !== undefined) expect(g.players[cue.safe].riichi, `step ${ix}: 現物 of a seat not in 立直`).toBeTruthy();
        if (cue.lines?.length) {
          expect(g.phase.kind, `step ${ix}: lit lines before the card`).toBe("over");
          const ids = new Set(g.phase.kind === "over" ? (g.phase.result.styleScore?.lines ?? []).map((l) => l.id) : []);
          for (const id of cue.lines) if (id !== "fu") expect(ids.has(id), `step ${ix}: lights "${id}", not on the card`).toBe(true);
        }
      }
      checkReveal(step, g, bg, ix);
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
        // (A pick: the taps it wants are there, each one right, the last one done; a wrong one is refused.)
        if (step.act.kind === "pick") {
          const want = intendedPicks(step, g);
          expect(want, `step ${ix}: what it asks you to tap isn't there`).toHaveLength(step.act.count ?? 1);
          want.forEach((t, k) => expect(gatePick(step, t, want.slice(0, k), bg)).toEqual({ ok: true, done: k === want.length - 1 }));
          if (step.act.on === "hand") {
            // (Every tile it doesn't ask for is refused - not just the first: the words must match the whole hand.)
            const ok = tiles(step.act.tiles ?? "");
            const hand = g.players[HUMAN].hand;
            const off = hand.map((t, index) => ({ t, index })).filter(({ t }) => !ok.some((k) => k.suit === t.suit && k.rank === t.rank && !!k.red === !!t.red));
            expect(off.length, `step ${ix}: every tile is an answer`).toBeGreaterThan(0);
            for (const { t, index } of off) expect(gatePick(step, { on: "hand", index, tile: t }, [], bg).ok, `step ${ix}: ${t.suit}${t.rank}`).toBe(false);
          }
          if (step.act.on === "seat") {
            const off = [1, 2, 3].find((x) => !(step.act as { seats?: number[] }).seats?.includes(x))!;
            expect(gatePick(step, { on: "seat", seat: off }, [], bg).ok).toBe(false);
          }
          if (step.act.on === "pond" && g.players[HUMAN].discards.length > 1) {
            const index = want[0].on === "pond" && want[0].index === 0 ? 1 : 0;
            expect(gatePick(step, { on: "pond", seat: HUMAN, index, tile: g.players[HUMAN].discards[index] }, [], bg).ok).toBe(false);
          }
        }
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


// Missed twice, the table shows the answer: one the step takes, all it still wants, and only what's on offer.
const SIDE_NAMES = ["bottom", "right", "top", "left"];
function shownPicks(r: ReturnType<typeof revealFor>, g: GameState, hand: Tile[]): PickTarget[] {
  return (
    r?.hand?.map((index) => ({ on: "hand" as const, index, tile: hand[index] })) ??
    r?.seats?.map((seat) => ({ on: "seat" as const, seat })) ??
    (r?.pond ?? []).map((id) => {
      const [, side, i] = id.split(":");
      const seat = SIDE_NAMES.indexOf(side);
      return { on: "pond" as const, seat, index: Number(i), tile: g.players[seat].discards[Number(i)] };
    })
  );
}
function checkReveal(step: Step, g: GameState, bg: Background, ix: number) {
  const r = revealFor(step, g, []);
  const a = step.act;
  if (a.kind === "quiz") expect(r?.option !== undefined && a.options[r.option].right).toBe(true);
  else if (a.kind === "claim") {
    expect(r?.button).toBe(a.claim);
    const offer = offeredClaims(step, g);
    expect(a.claim === "pass" ? offer.pass : offer.claims.some((c) => c.kind === a.claim), `step ${ix}: the ringed call isn't on offer`).toBe(true);
  } else if (a.kind === "selfDraw" || a.kind === "concealedKong" || a.kind === "riichi") {
    expect(r?.button).toBe(a.kind);
    expect(turnButtons(step, g)[a.kind === "concealedKong" ? "kong" : a.kind], `step ${ix}: the ringed button isn't shown`).toBe(true);
    // (立直 tapped already: its tiles are lit - nothing more to show.)
    if (a.kind === "riichi") expect(revealFor(step, g, [], { riichiArmed: true })).toBeNull();
  } else if (a.kind === "pick") {
    const n = a.count ?? 1;
    // (In the table's order too - sorted another way, the draw apart - the lit tiles are the wanted ones.)
    for (const hand of [g.players[HUMAN].hand, [...g.players[HUMAN].hand].reverse()]) {
      const shown = shownPicks(revealFor(step, g, [], { hand }), g, hand);
      expect(shown, `step ${ix}: the reveal shows what's wanted`).toHaveLength(n);
      shown.forEach((t, k) => expect(gatePick(step, t, shown.slice(0, k), bg)).toEqual({ ok: true, done: k === n - 1 }));
      // (Part picked, it shows just the rest - none of the picked, each still taken; all picked, nothing.)
      for (let k = 1; k <= n; k++) {
        const done = shown.slice(0, k);
        const rest = shownPicks(revealFor(step, g, done, { hand }), g, hand);
        if (k === n) expect(revealFor(step, g, done, { hand })).toBeNull();
        else {
          expect(rest).toHaveLength(n - k);
          rest.forEach((t, j) => expect(gatePick(step, t, [...done, ...rest.slice(0, j)], bg)).toEqual({ ok: true, done: j === rest.length - 1 }));
        }
      }
    }
  } else expect(r, `step ${ix}: nothing to reveal for a ${a.kind}`).toBeNull();
}

/** The result card's lines, id → value, once the hand's over. */
export const lines = (g: GameState) => (g.phase.kind === "over" ? Object.fromEntries((g.phase.result.styleScore?.lines ?? []).map((l) => [l.id, l.value])) : {});
export const winner = (g: GameState) => (g.phase.kind === "over" ? g.phase.result.winner : undefined);

/** Every check a lesson gets: plays through for each background, the words kana-free, quiz buttons whole, the wall a whole set. */
export function checkLesson(lesson: Lesson, bg: Background) {
  const { g, seen, steps } = playThrough(lesson, bg);
  expect(seen).toHaveLength(steps.length);
  // (A lesson is one hand: it never ends the match in standings - the card's words come first.)
  if (g.phase.kind === "over") expect(g.phase.result.gameEnd, `${lesson.id}: the hand ends the match`).toBeUndefined();
  for (const s of steps) {
    for (const w of [s.text, s.title, s.more, "why" in s.act ? s.act.why : undefined, s.act.kind === "pick" ? s.act.right : undefined, s.act.kind === "pick" ? s.act.wrong : undefined])
      if (w) expect(say(w, bg)).not.toMatch(KANA);
    if (s.act.kind === "quiz")
      for (const o of s.act.options) {
        expect((o.label ?? "") + say(o.why, bg)).not.toMatch(KANA);
        // (A button shows pictures or words - never nothing; a tile code reads whole.)
        expect(o.label || o.tiles).toBeTruthy();
        if (o.tiles) expect(tiles(o.tiles).length).toBeGreaterThan(0);
      }
  }
  expect(say(lesson.blurb, bg)).not.toMatch(KANA);
  // (Short words - the table shows, "Why?" keeps the rest; no three Nexts in a row.)
  let nexts = 0;
  for (const st of steps) {
    const at = `${lesson.id}/${bg}: ${say(st.text, bg).slice(0, 40)}`;
    expect(say(st.text, bg).length, at).toBeLessThanOrEqual(110);
    if (st.title) expect(say(st.title, bg).length, at).toBeLessThanOrEqual(24);
    if (st.more) expect(say(st.more, bg).length, at).toBeLessThanOrEqual(330);
    if (st.act.kind === "quiz") for (const o of st.act.options) expect(say(o.why, bg).length, at).toBeLessThanOrEqual(90);
    if (st.act.kind === "pick") for (const w of [st.act.right, st.act.wrong]) if (w) expect(say(w, bg).length, at).toBeLessThanOrEqual(120);
    nexts = st.act.kind === "next" ? nexts + 1 : 0;
    expect(nexts, `${at}: three "Next" steps in a row`).toBeLessThanOrEqual(2);
  }
  // (You tap or do at least half the steps.)
  if (!lesson.free) expect(steps.filter((s) => s.act.kind !== "next" && s.act.kind !== "finish").length * 2, lesson.id).toBeGreaterThanOrEqual(steps.length - 1);
  // (The rigged wall is a whole set.)
  const w = riggedWall(lesson.rig).map((x) => ("tile" in x ? x.tile : null)!);
  expect(w).toHaveLength(136);
  expect(w.filter((t) => t.red)).toHaveLength(3);
}
