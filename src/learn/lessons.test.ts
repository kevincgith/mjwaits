import { describe, expect, it } from "vitest";
import { applyTurnMove, canWin, claimOptions, HUMAN, kongOptions, liveTilesLeft, riichiForcedDiscard, resolveClaims, SEATS, tileCensus, type GameState } from "@mjwaits/shared/engine/game";
import { countsAsMiss, cueFor, gateClaim, gatePick, gateTurn, intendedPicks, missedWinWhy, revealFor, ringIds, holdsTable, intendedClaim, intendedTurn, lessonBotTurn, offeredClaims, say, stepReady, stepsFor, turnButtons, type Background, type PickTarget, type Step } from "./coach";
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
      });

  it("a pick tells a red 5 from a plain one, and a second tap on a picked tile isn't called wrong", () => {
    const red = LESSONS[0].steps.find((st) => st.act.kind === "pick" && st.act.tiles === "0b")!;
    const five = (r: boolean): Tile => ({ suit: "b", rank: 5, ...(r ? { red: true } : {}) }) as Tile;
    expect(gatePick(red, { on: "hand", index: 0, tile: five(false) }, [], "new").ok).toBe(false);
    expect(gatePick(red, { on: "hand", index: 0, tile: five(true) }, [], "new")).toEqual({ ok: true, done: true });
    const three = LESSONS[0].steps.find((st) => st.act.kind === "pick" && st.act.tiles === "678t")!;
    const t6 = { on: "hand" as const, index: 5, tile: { suit: "t", rank: 6 } as Tile };
    const again = gatePick(three, t6, [t6], "new");
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.why).toMatch(/Already picked/);
    // (Flagged, so it isn't counted as a miss - a wrong tile's refusal is.)
    expect(again).toEqual({ ok: false, why: expect.stringMatching(/Already picked/), again: true });
    expect(gatePick(three, { on: "hand", index: 0, tile: { suit: "m", rank: 2 } as Tile }, [], "new")).not.toHaveProperty("again");
  });

  it("only a wrong try at what the step asks counts toward showing the answer", () => {
    const steps = LESSONS.flatMap((l) => stepsFor(l, "new"));
    const of = (k: string) => steps.find((st) => st.act.kind === k)!;
    // (A wrong throw, call or tap counts; a re-tap of a picked tile doesn't.)
    expect(countsAsMiss(of("discard"), "move")).toBe(true);
    expect(countsAsMiss(of("claim"), "move")).toBe(true);
    expect(countsAsMiss(of("pick"), "pick")).toBe(true);
    expect(countsAsMiss(of("pick"), "again")).toBe(false);
    // (A tile tapped while a note, quiz or tap step holds the table isn't a try at it - a quiz counts its own wrong answers.)
    for (const k of ["quiz", "next", "finish", "pick"]) expect(countsAsMiss(of(k), "move"), k).toBe(false);
    expect(countsAsMiss(undefined, "move")).toBe(false);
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
    expect(g.players[1].discards.map((t) => t.suit + t.rank).slice(0, 2)).toEqual(["m4", "z6"]);
    const mine = g.players[HUMAN].discards.map((t) => t.suit + t.rank);
    expect(mine.slice(2).sort()).toEqual(["m4", "t9"]);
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

  // Show, then say: the line is short - the table points, the learner taps, the rest is behind "Why?".
  it("coach text stays short: the table shows, \"Why?\" keeps the rest", () => {
    for (const l of LESSONS)
      for (const bg of BACKGROUNDS) {
        let nexts = 0;
        for (const st of stepsFor(l, bg)) {
          const at = `${l.id}/${bg}: ${say(st.text, bg).slice(0, 40)}`;
          expect(say(st.text, bg).length, at).toBeLessThanOrEqual(110);
          if (st.title) expect(say(st.title, bg).length, at).toBeLessThanOrEqual(24);
          if (st.more) expect(say(st.more, bg).length, at).toBeLessThanOrEqual(330);
          if (st.act.kind === "quiz") for (const o of st.act.options) expect(say(o.why, bg).length, at).toBeLessThanOrEqual(90);
          if (st.act.kind === "pick") for (const w of [st.act.right, st.act.wrong]) if (w) expect(say(w, bg).length, at).toBeLessThanOrEqual(120);
          nexts = st.act.kind === "next" ? nexts + 1 : 0;
          expect(nexts, `${at}: three "Next" steps in a row`).toBeLessThanOrEqual(2);
        }
      }
  });

  it("every lesson but the free hand has you tap or do at least half its steps", () => {
    for (const l of LESSONS.filter((x) => !x.free)) {
      const steps = stepsFor(l, "new");
      expect(steps.filter((s) => s.act.kind !== "next" && s.act.kind !== "finish").length * 2, l.id).toBeGreaterThanOrEqual(steps.length - 1);
    }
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

  it("a greyed 胡 says why: 振聽, 無役 - and for an open hand, that 自摸 won't mend it", () => {
    const g: GameState = dealLesson(LESSONS.find((l) => l.id === "yaku")!.rig);
    expect(missedWinWhy(g)).toMatch(/^無役 - no 役 for a win off a discard/);
    const pung = { kind: "triplet" as const, tiles: tiles("555t"), concealed: false, from: 2 };
    const open: GameState = { ...g, players: g.players.map((p, s) => (s === HUMAN ? { ...p, melds: [pung] } : p)) };
    expect(missedWinWhy(open)).toMatch(/^無役 - no 役: open, 自摸 won't give one/);
    // (A closed kong opens nothing.)
    const kong = { kind: "kong" as const, tiles: tiles("1111z"), concealed: true, from: null };
    const closed: GameState = { ...g, players: g.players.map((p, s) => (s === HUMAN ? { ...p, melds: [kong] } : p)) };
    expect(missedWinWhy(closed)).toMatch(/^無役 - no 役 for a win off a discard/);
  });

  it("a rigged wall is a whole set: 136 tiles, three red fives", () => {
    for (const l of LESSONS) {
      const w = riggedWall(l.rig).map((x) => ("tile" in x ? x.tile : null)!);
      expect(w).toHaveLength(136);
      expect(w.filter((t) => t.red)).toHaveLength(3);
    }
  });
});
