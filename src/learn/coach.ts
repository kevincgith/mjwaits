// 入門: a lesson is steps; each says something, maybe lights tiles, and
// waits for one thing - a tap of Next, a quiz answered, or the move it
// teaches. A move that isn't it is refused with a reason, never played.
// Pure: Play asks it, and the lesson test plays every lesson through it.

import { canSelfDraw, claimOptions, furiten, HUMAN, isWinningHand, kongOptions, riichiDiscards, type Claim, type GameState, type TurnMove } from "@mjwaits/shared/engine/game";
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
  label: string;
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
  act: Act;
}

export interface Lesson {
  id: string;
  zh: string;
  en: string;
  /** One line on the lesson list. */
  blurb: Words;
  rig: Rig;
  /** A hand dealt at random against Play's own bots (calls, 立直 and all), the hint and waits on - a "play" step's. */
  free?: boolean;
  steps: Step[];
}

/** A lesson at Play's table: which, for whom, and what Finish does. */
export interface LessonPlay {
  lesson: Lesson;
  bg: Background;
  onDone: () => void;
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
  return furiten(g.players[HUMAN], g) ? "振聽 Furiten - a wait is in your own discards: no win off a discard (自摸 still wins)" : "無役 - no 役 for a win off a discard";
}

/** Does the step wait on the learner with the table stopped (reading, a quiz, Finish)? */
export const holdsTable = (step: Step) => step.act.kind === "next" || step.act.kind === "quiz" || step.act.kind === "finish";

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
  if (holdsTable(step)) return a.kind === "quiz" ? "Answer the question first." : NOT_NOW;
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
