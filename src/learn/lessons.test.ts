import { describe, expect, it } from "vitest";
import { applyTurnMove, HUMAN, newGame, resolveClaims, riichiForcedDiscard, SEATS, type GameState } from "@mjwaits/shared/engine/game";
import { countsAsMiss, gatePick, gateTurn, lessonBotTurn, missedWinWhy, quizKey, quizOrder, say, shortWinWhy, stepsFor } from "./coach";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { LESSONS } from "./lessons";
import { dealLesson, riggedWall, tiles } from "./rig";
import { BACKGROUNDS, checkLesson, lines, playThrough, winner } from "./walk.testkit";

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
      it(`${lesson.id} plays through for "${bg}"`, () => checkLesson(lesson, bg));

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

  it("a quiz shows its options shuffled - each once, None last, the right one not always first", () => {
    const firsts: boolean[] = [];
    for (const l of LESSONS)
      for (const st of l.steps)
        if (st.act.kind === "quiz") {
          const opts = st.act.options;
          const order = quizOrder(opts, quizKey(st));
          expect([...order].sort()).toEqual(opts.map((_, i) => i));
          expect(quizOrder(opts, quizKey(st))).toEqual(order);
          const none = opts.findIndex((o) => o.label === "None");
          if (none >= 0) expect(order[order.length - 1]).toBe(none);
          firsts.push(opts[order[0]].right === true);
        }
    expect(firsts.filter(Boolean).length * 2).toBeLessThan(firsts.length);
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

  it("防守: 南 declares 立直 on his 2nd throw; you throw only 現物 after", () => {
    const { g } = playThrough("defence", "hktw");
    expect(g.players[1].riichi).toBeTruthy();
    expect(g.players[1].discards.map((t) => t.suit + t.rank).slice(0, 2)).toEqual(["m4", "z6"]);
    const mine = g.players[HUMAN].discards.map((t) => t.suit + t.rank);
    expect(mine.slice(2).sort()).toEqual(["m4", "t9"]);
  });

  it("役牌: 役牌 中, 1500 from 北", () => {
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

  it("at the table, a win too short to call says why: 無役 in JP, 未夠 N番起糊 in HK", () => {
    const g: GameState = dealLesson(LESSONS.find((l) => l.id === "yaku")!.rig);
    const short = { total: 0, limit: false, isWin: false, lines: [] };
    expect(shortWinWhy(g, short, false)).toMatch(/^無役 - no 役 for a win off a discard/);
    const pung = { kind: "triplet" as const, tiles: tiles("555t"), concealed: false, from: 2 };
    const open: GameState = { ...g, players: g.players.map((p, s) => (s === HUMAN ? { ...p, melds: [pung] } : p)) };
    expect(shortWinWhy(open, short, true)).toMatch(/^無役 - no 役: open, 自摸 won't give one/);
    const hk = newGame({ style: "hk", styleRules: { minFan: 4 } });
    expect(shortWinWhy(hk, { ...short, total: 3 }, false)).toBe("未夠 4番起糊 - this win is only 3番");
  });

  it("a rigged wall is a whole set: 136 tiles, three red fives", () => {
    for (const l of LESSONS) {
      const w = riggedWall(l.rig).map((x) => ("tile" in x ? x.tile : null)!);
      expect(w).toHaveLength(136);
      expect(w.filter((t) => t.red)).toHaveLength(3);
    }
  });
});
