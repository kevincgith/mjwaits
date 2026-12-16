// 入門: a lesson is steps; each says something, maybe lights tiles, and
// waits for one thing - a tap of Next, a quiz answered, or the move it
// teaches. A move that isn't it is refused with a reason, never played.
// Pure: Play asks it, and the lesson test plays every lesson through it.

import { canSelfDraw, claimOptions, furiten, gameStyle, HUMAN, isWinningHand, kongOptions, leastWin, playFeatures, riichiDiscards, type Claim, type GameState, type TurnMove } from "@mjwaits/shared/engine/game";
import { STYLE_LABEL, type StyleScore } from "@mjwaits/shared/engine/styles/index";
import { tileKey, type Tile } from "@mjwaits/shared/engine/mahjong";
import { tiles, type Rig } from "./rig";

/** What the learner already plays: lessons skip what carries over and say how 日麻 differs. */
export type Background = "new" | "hk" | "hktw" | "both";

/**
 * Words for every background, or one per background (a missing one falls back: both → hk → all).
 * hk words saying 港式 lacks something 港台 has (叮, 過水) need their own `both`.
 */
export type Words = string | { all: string; new?: string; hk?: string; hktw?: string; both?: string };

export function say(w: Words, bg: Background): string {
  if (typeof w === "string") return w;
  return w[bg] ?? (bg === "both" ? (w.hk ?? w.hktw) : undefined) ?? w.all;
}

export interface QuizOption {
  /** Words on the button - or with `tiles`, words after the pictures ("None" when neither). */
  label?: string;
  /** Tiles drawn on the button (a code, "345t") - show them, don't name them. */
  tiles?: string;
  right?: boolean;
  /** Why it's right or wrong - shown once picked. */
  why: Words;
}

export type Act =
  | { kind: "next" }
  | { kind: "quiz"; options: QuizOption[] }
  /** Throw one of `tiles` (a code, "1z5z7z"); any tile when absent. */
  | { kind: "discard"; tiles?: string; why?: Words }
  /** Call (or pass on) the discard. */
  | { kind: "claim"; claim: Claim["kind"] | "pass"; why?: Words }
  | { kind: "selfDraw"; why?: Words }
  | { kind: "concealedKong"; why?: Words }
  /** Declare 立直 (the button, then one of `tiles`). */
  | { kind: "riichi"; tiles?: string; why?: Words }
  /** Play the hand out as you like (any move, the hint on); the next step comes with the hand's end. */
  | { kind: "play" }
  /**
   * Answer by tapping the table: `count` (1) different tiles in your hand of
   * the kinds in `tiles`; a tile of those kinds in seat `seat`'s pond; or
   * `count` of the seat cards in `seats`. `right` (and the step's `more`)
   * show once it's done.
   */
  | { kind: "pick"; on: "hand" | "pond" | "seat"; tiles?: string; seat?: number; seats?: number[]; count?: number; right: Words; wrong?: Words }
  /** The lesson's done: a Finish button. */
  | { kind: "finish" };

/**
 * When a step comes up: at once; on your turn; on your turn with a 自摸 to
 * call (myWin); when you can call a discard (myClaim), a win off it
 * (myRon), or a discard would complete your hand but you may not take it -
 * 振聽 or no 役 (missedWin); or with the hand over.
 */
export type At = "now" | "myTurn" | "myWin" | "myClaim" | "myRon" | "missedWin" | "over";

export interface Step {
  at?: At;
  /** Only for these backgrounds (else everyone). */
  only?: Background[];
  title?: Words;
  text: Words;
  /** Tiles in your hand to light (a code); a discard step lights its tiles when this is absent. */
  light?: string;
  /** What the table shows for this step, so the words can be few. */
  show?: Show;
  /** The rest, behind a "Why?" - the step's own words stay short. */
  more?: Words;
  act: Act;
}

/**
 * A step's table cues: gold rings on pond tiles ("pond:<seat>:<code>" - the
 * first such tile; "pond:<seat>:last"; "riichi:<seat>" - the sideways tile),
 * seat cards and the dora bar ringed, everything but a 立直 seat's 現物
 * greyed (`safe`), your waits shown, and result-card lines lit (scoring ids,
 * or "fu").
 */
export interface Show {
  ring?: string[];
  seats?: number[];
  dora?: boolean;
  safe?: number;
  waits?: boolean;
  lines?: string[];
}

export interface Lesson {
  id: string;
  zh: string;
  en: string;
  /** One line on the lesson list. */
  blurb: Words;
  /** Starts a group on the lesson list, under this heading. */
  part?: string;
  rig: Rig;
  /** A hand dealt at random against Play's own bots (calls, 立直 and all), the hint and waits on - a "play" step's. */
  free?: boolean;
  steps: Step[];
}

/** A lesson at Play's table: which, for whom, and what Finish does. */
export interface LessonPlay {
  lesson: Lesson;
  bg: Background;
  /** The lesson after this one, for Finish's "Next" (none after the last). */
  next?: { zh: string };
  /** Done: on to the next lesson, this one again, or back to the menu. */
  onDone: (then?: "next" | "again") => void;
}

export const stepsFor = (lesson: Lesson, bg: Background): Step[] => lesson.steps.filter((s) => !s.only || s.only.includes(bg));

const kinds = (code: string) => new Set(tiles(code).map(tileKey));

/** Is the step's moment here? (Till it is, the table plays on: the bots' turns.) */
export function stepReady(step: Step, g: GameState): boolean {
  const at = step.at ?? "now";
  if (at === "now") return true;
  if (at === "over") return g.phase.kind === "over";
  if (at === "myTurn") return g.phase.kind === "turn" && g.phase.seat === HUMAN;
  if (at === "myWin") return canSelfDraw(g, HUMAN);
  if (g.phase.kind !== "claims" || g.phase.from === HUMAN) return false;
  const opts = claimOptions(g, HUMAN);
  if (at === "myRon") return opts.some((c) => c.kind === "win");
  if (at === "missedWin") return isWinningHand(g.players[HUMAN], g.phase.tile, g) && !opts.some((c) => c.kind === "win");
  return opts.length > 0;
}

/** Why a discard that completes your hand can't be taken: 振聽, else no 役. */
export function missedWinWhy(g: GameState): string {
  const me = g.players[HUMAN];
  if (furiten(me, g)) return "振聽 Furiten - a wait is in your own discards: no win off a discard (自摸 still wins)";
  return noYakuWhy(me.melds.some((m) => !m.concealed));
}

/** Why a complete hand with no 役 can't win (`open`: something called; `selfDraw`: drawn, not off a discard). */
export const noYakuWhy = (open: boolean, selfDraw = false): string =>
  // (Open, no 自摸 or 立直 can bring a 役 - the hand can't win at all as it stands.)
  open ? "無役 - no 役: open, 自摸 won't give one - the 役 must be in the hand" : selfDraw ? "無役 - no 役 in this hand" : "無役 - no 役 for a win off a discard";

/**
 * Why a win your hand is complete for isn't there to call (shortWin's
 * `score`): JP's no 役, else under the table's least win (HK's 起糊).
 * At Play's table too, outside the lessons.
 */
export function shortWinWhy(g: GameState, score: StyleScore, selfDraw: boolean): string {
  if (playFeatures(g).riichiRules) return noYakuWhy(g.players[HUMAN].melds.some((m) => !m.concealed), selfDraw);
  const unit = STYLE_LABEL[gameStyle(g)].unit;
  return `未夠 ${leastWin(g)}${unit}起糊 - this win is only ${score.total}${unit}`;
}

/** Does the step wait on the learner with the table stopped (reading, a quiz, a tap on the table, Finish)? */
export const holdsTable = (step: Step) => step.act.kind === "next" || step.act.kind === "quiz" || step.act.kind === "pick" || step.act.kind === "finish";

/** The step's table cues, once its moment is here. */
export function cueFor(step: Step | undefined, g: GameState): Show | null {
  return step?.show && stepReady(step, g) ? step.show : null;
}

const SIDE = ["bottom", "right", "top", "left"] as const;

/** The table's ids (`pond:<side>:<i>`) for a cue's rings; one that doesn't resolve is left out. */
export function ringIds(refs: string[] | undefined, g: GameState): string[] {
  const out: string[] = [];
  for (const ref of refs ?? []) {
    const [what, s, code] = ref.split(":");
    const seat = Number(s);
    const p = g.players[seat];
    if (!p) continue;
    let i = -1;
    if (what === "riichi") i = p.riichi ? p.riichi.discard : -1;
    else if (what === "pond" && code === "last") i = p.discards.length - 1;
    else if (what === "pond" && code) {
      const want = kinds(code);
      i = p.discards.findIndex((t) => want.has(tileKey(t)));
    }
    if (i >= 0 && i < p.discards.length) out.push(`pond:${SIDE[seat]}:${i}`);
  }
  return out;
}

/** A tap on the table, for a pick step. */
export type PickTarget = { on: "hand"; index: number; tile: Tile } | { on: "pond"; seat: number; index: number; tile: Tile } | { on: "seat"; seat: number };

// (A pick tells a red 5 from a plain one: "0b" is the red 5索 only.)
const pickKey = (t: Tile) => tileKey(t) + (t.red ? "r" : "");
const pickKinds = (code: string) => new Set(tiles(code).map(pickKey));

const samePick = (a: PickTarget, b: PickTarget) =>
  a.on === b.on && (a.on === "seat" ? a.seat === (b as { seat: number }).seat : a.index === (b as { index: number }).index && (a.on === "hand" || a.seat === (b as { seat: number }).seat));

/** A tap on a pick step: right (and is that all?), or why not. */
export function gatePick(step: Step | undefined, t: PickTarget, picked: PickTarget[], bg: Background): { ok: true; done: boolean } | { ok: false; why: string; again?: true } {
  const a = step?.act;
  if (!a || a.kind !== "pick") return { ok: false, why: "Not now." };
  const no = { ok: false as const, why: a.wrong ? say(a.wrong, bg) : "Not that one - look again." };
  if (picked.some((p) => samePick(p, t))) return { ok: false, why: "Already picked - tap another.", again: true };
  if (t.on !== a.on) return no;
  if (t.on === "seat") {
    if (!(a.seats ?? []).includes(t.seat)) return no;
  } else {
    if (a.tiles && !pickKinds(a.tiles).has(pickKey(t.tile))) return no;
    if (t.on === "pond" && a.seat !== undefined && t.seat !== a.seat) return no;
  }
  return { ok: true, done: picked.length + 1 >= (a.count ?? 1) };
}

/** The taps a pick step wants (the lesson test plays them). */
export function intendedPicks(step: Step, g: GameState): PickTarget[] {
  const a = step.act;
  if (a.kind !== "pick") return [];
  const n = a.count ?? 1;
  if (a.on === "seat") return (a.seats ?? []).slice(0, n).map((seat) => ({ on: "seat" as const, seat }));
  const want = a.tiles ? pickKinds(a.tiles) : null;
  if (a.on === "pond") {
    const seat = a.seat ?? HUMAN;
    const index = g.players[seat].discards.findIndex((t) => !want || want.has(pickKey(t)));
    return index < 0 ? [] : [{ on: "pond", seat, index, tile: g.players[seat].discards[index] }];
  }
  const out: PickTarget[] = [];
  g.players[HUMAN].hand.forEach((tile, index) => {
    if (out.length < n && (!want || want.has(pickKey(tile)))) out.push({ on: "hand", index, tile });
  });
  return out;
}

/** Wrong tries on a step before the table shows its answer. */
/**
 * The order a quiz's options show in: shuffled - the same way every time for
 * the same question - so the right one isn't always first. ("None" stays last.)
 * Indexes into `options`.
 */
export function quizOrder(options: QuizOption[], question: string): number[] {
  let h = 2166136261;
  for (const ch of question) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0;
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), h / 4294967296);
  const last = options.flatMap((o, i) => (o.label === "None" ? [i] : []));
  const rest = options.map((_, i) => i).filter((i) => !last.includes(i));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [...rest, ...last];
}

/** What a quiz's order is seeded by: the question and its options (same words for every background). */
export const quizKey = (step: Step): string => (step.act.kind === "quiz" ? say(step.text, "new") + "|" + step.act.options.map((o) => o.label ?? o.tiles).join("|") : "");

export const MISSES_TO_REVEAL = 2;

/**
 * The answer, shown on the table once a step has been missed enough: the hand
 * tiles, pond tiles or name cards still to tap, the quiz's right option, or
 * the button to press. Null when there's nothing to point at (reading steps,
 * a discard - its tiles are lit already).
 */
export interface Reveal {
  hand?: number[];
  /** Table ids, `pond:<side>:<i>`. */
  pond?: string[];
  seats?: number[];
  option?: number;
  button?: "pung" | "chow" | "kong" | "win" | "pass" | "selfDraw" | "concealedKong" | "riichi";
  /** Where to look, for the coach's line ("" for none). */
  say: string;
}

/**
 * Does a refusal count toward the reveal? A wrong tap, throw or call does; a
 * tap on the table while the step waits on a note, quiz or tap elsewhere
 * doesn't (the quiz counts its own wrong answers), nor a re-tap of a picked tile.
 */
export function countsAsMiss(step: Step | undefined, kind: "move" | "pick" | "again"): boolean {
  if (!step || kind === "again") return false;
  return kind === "pick" ? step.act.kind === "pick" : !holdsTable(step);
}

/**
 * `hand`: your tiles in the order the table shows them (picked hand indices
 * are in that order too); `riichiArmed`: 立直 tapped already - its tiles are
 * lit, so nothing more to show.
 */
export function revealFor(step: Step | undefined, g: GameState, picked: PickTarget[], opts: { hand?: Tile[]; riichiArmed?: boolean } = {}): Reveal | null {
  if (!step || !stepReady(step, g)) return null;
  const a = step.act;
  if (a.kind === "riichi" && opts.riichiArmed) return null;
  if (a.kind === "quiz") {
    const option = a.options.findIndex((o) => o.right);
    // (No line for a quiz: the marked option says it, and the picked one's why stays in view.)
    return option < 0 ? null : { option, say: "" };
  }
  if (a.kind === "claim") return { button: a.claim, say: "Tap the ringed button." };
  if (a.kind === "selfDraw" || a.kind === "concealedKong" || a.kind === "riichi") return { button: a.kind, say: "Tap the ringed button." };
  if (a.kind !== "pick") return null;
  const left = (a.count ?? 1) - picked.length;
  if (left <= 0) return null;
  if (a.on === "seat") {
    const seats = (a.seats ?? []).filter((seat) => !picked.some((p) => p.on === "seat" && p.seat === seat)).slice(0, left);
    return seats.length ? { seats, say: "Here - the ringed name card." } : null;
  }
  const want = a.tiles ? pickKinds(a.tiles) : null;
  if (a.on === "pond") {
    const seat = a.seat ?? HUMAN;
    const pond = g.players[seat].discards.flatMap((t, i) => ((!want || want.has(pickKey(t))) && !picked.some((p) => p.on === "pond" && p.seat === seat && p.index === i) ? [`pond:${SIDE[seat]}:${i}`] : [])).slice(0, left);
    return pond.length ? { pond, say: "Here - ringed in the pond." } : null;
  }
  const shown = opts.hand ?? g.players[HUMAN].hand;
  const hand = shown.flatMap((t, i) => (t.rank > 0 && (!want || want.has(pickKey(t))) && !picked.some((p) => p.on === "hand" && p.index === i) ? [i] : [])).slice(0, left);
  return hand.length ? { hand, say: "Here - lit in your hand." } : null;
}

const NOT_NOW = "Not yet - read the note above, then tap Next.";

/** A turn move: null if it's the one the step wants, else why not. */
export function gateTurn(step: Step | undefined, g: GameState, move: TurnMove, bg: Background): string | null {
  if (!step) return null;
  if (!stepReady(step, g)) {
    // (Your own turn, but your 立直 throws the draw by itself.)
    if (g.phase.kind === "turn" && g.phase.seat === HUMAN && g.players[HUMAN].riichi) return "Your hand's locked by 立直 - each draw goes out by itself.";
    return "Wait for your turn.";
  }
  const a = step.act;
  if (a.kind === "play") return null;
  if (holdsTable(step)) return a.kind === "quiz" ? "Answer the question first." : a.kind === "pick" ? "Tap what the note asks for." : NOT_NOW;
  if (a.kind === "discard") {
    if (move.kind !== "discard") return a.why ? say(a.why, bg) : "Throw a tile this time.";
    if (a.tiles && !kinds(a.tiles).has(tileKey(move.tile))) return a.why ? say(a.why, bg) : "Not that one - try a lit tile.";
    return null;
  }
  if (a.kind === "selfDraw") return move.kind === "selfDraw" ? null : (a.why ? say(a.why, bg) : "You've won - tap 自摸.");
  if (a.kind === "concealedKong") return move.kind === "concealedKong" ? null : (a.why ? say(a.why, bg) : "Tap 槓 to make the kong.");
  if (a.kind === "riichi") {
    if (move.kind !== "discard" || !move.riichi) return "Tap 立直 first, then the lit tile.";
    if (a.tiles && !kinds(a.tiles).has(tileKey(move.tile))) return a.why ? say(a.why, bg) : "Declare with a lit tile.";
    return null;
  }
  return a.kind === "claim" && a.why ? say(a.why, bg) : "Not now.";
}

/** A call (null: pass): null if it's the one the step wants, else why not. */
export function gateClaim(step: Step | undefined, claim: Claim | null, bg: Background): string | null {
  if (!step) return null;
  const a = step.act;
  if (a.kind === "play") return null;
  if (a.kind !== "claim") return holdsTable(step) ? NOT_NOW : "Not now.";
  const want = a.claim === "pass" ? null : a.claim;
  if ((claim?.kind ?? null) === want) return null;
  return a.why ? say(a.why, bg) : want === null ? "Pass this one - tap 過." : "Not that - try the lit button.";
}

/** The calls to offer you now: only the step's (the rest are passed for you). */
export function offeredClaims(step: Step | undefined, g: GameState): { claims: Claim[]; pass: boolean } {
  if (step?.act.kind === "play") return { claims: claimOptions(g, HUMAN), pass: true };
  if (!step || step.act.kind !== "claim" || !stepReady(step, g)) return { claims: [], pass: false };
  const want = step.act.claim;
  const all = claimOptions(g, HUMAN);
  // (A pass step still shows the call it passes on - that's the point.)
  return { claims: want === "pass" ? all.filter((c) => c.kind !== "win") : all.filter((c) => c.kind === want), pass: true };
}

/** The tiles to light in your hand. */
export function litKinds(step: Step | undefined, g: GameState): Set<string> {
  if (!step || !stepReady(step, g)) return new Set();
  const code = step.light ?? (step.act.kind === "discard" || step.act.kind === "riichi" ? step.act.tiles : undefined);
  return code ? kinds(code) : new Set();
}

/** Which turn buttons a step shows (the rest are hidden in a lesson). */
export function turnButtons(step: Step | undefined, g: GameState): { selfDraw: boolean; kong: boolean; riichi: boolean } {
  const ready = !!step && stepReady(step, g);
  if (ready && step!.act.kind === "play")
    return { riichi: riichiDiscards(g, HUMAN).length > 0, selfDraw: canSelfDraw(g, HUMAN), kong: g.phase.kind === "turn" && kongOptions(g.players[HUMAN], g.phase, g).length > 0 };
  return {
    riichi: ready && step!.act.kind === "riichi" && riichiDiscards(g, HUMAN).length > 0,
    selfDraw: ready && step!.act.kind === "selfDraw" && canSelfDraw(g, HUMAN),
    kong: ready && step!.act.kind === "concealedKong" && kongOptions(g.players[HUMAN], g.phase, g).length > 0,
  };
}

/** The move a step teaches (the lesson test plays it). */
export function intendedTurn(step: Step, g: GameState): TurnMove | null {
  const a = step.act;
  if (a.kind === "selfDraw") return { kind: "selfDraw" };
  if (a.kind === "concealedKong") {
    const k = kongOptions(g.players[HUMAN], g.phase, g).find((m) => m.kind === "concealedKong");
    return k ? { kind: "concealedKong", tile: k.tile } : null;
  }
  if (a.kind === "riichi") {
    const t = riichiDiscards(g, HUMAN).find((r) => !a.tiles || kinds(a.tiles).has(tileKey(r)));
    return t ? { kind: "discard", tile: t, riichi: true } : null;
  }
  if (a.kind !== "discard") return null;
  const hand = g.players[HUMAN].hand;
  const t: Tile | undefined = a.tiles ? hand.find((h) => kinds(a.tiles!).has(tileKey(h))) : hand[hand.length - 1];
  return t ? { kind: "discard", tile: t } : null;
}

export function intendedClaim(step: Step, g: GameState): Claim | null | undefined {
  if (step.act.kind !== "claim") return undefined;
  if (step.act.claim === "pass") return null;
  const want = step.act.claim;
  return claimOptions(g, HUMAN).find((c) => c.kind === want);
}

/** A lesson bot's turn: it throws what it drew - declaring 立直 with it on the throw its rig says. */
export function lessonBotTurn(g: GameState, rig?: Rig): TurnMove | null {
  if (g.phase.kind !== "turn" || g.phase.seat === HUMAN) return null;
  const seat = g.phase.seat;
  const p = g.players[seat];
  const t = g.phase.drawn ?? p.hand[p.hand.length - 1];
  if (!t) return null;
  const nth = p.discards.length + (p.claimedAway?.length ?? 0) + 1;
  if (!p.riichi && rig?.riichi?.[seat] === nth) {
    if (!riichiDiscards(g, seat).some((r) => tileKey(r) === tileKey(t))) throw new Error(`入門: seat ${seat} can't 立直 with ${tileKey(t)}`);
    return { kind: "discard", tile: t, riichi: true };
  }
  return { kind: "discard", tile: t };
}
