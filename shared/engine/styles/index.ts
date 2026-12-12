// The style registry: every style the app plays, by id. Callers take a
// style's engine from here and never branch on the style themselves.
//
// To add a style (JP, …): add its id to MjStyle (style.ts) with its shape
// and label, write its engine (like hk.ts), and add it below - the Record
// type won't compile until every style has one. Then its UI in src/styles.

import type { AnyStyleEngine, StyleEngine } from "./types";
import type { MjStyle } from "./style";
import { HKTW_ENGINE } from "./hktw";
import { HK_ENGINE } from "./hk";
import { JP_ENGINE } from "./jp";

export const STYLE_ENGINES: Record<MjStyle, AnyStyleEngine> = {
  hktw: HKTW_ENGINE,
  hk: HK_ENGINE,
  jp: JP_ENGINE,
};

/** A style's engine. */
export const engineFor = (style: MjStyle): AnyStyleEngine => STYLE_ENGINES[style];

// Reading a style's rules can be slow (HKTW's normalizes its whole 台 rule
// set), and the hot paths - bots, waits, a ledger's replay - ask over and over.
const readRules = new WeakMap<object, Map<MjStyle, unknown>>();
const defaultRules = new Map<MjStyle, unknown>();

/**
 * A style's rules as its engine reads them from what was saved - read once
 * per saved object, the result shared by every caller: never change it.
 */
export function rulesFor(style: MjStyle, saved: unknown): unknown {
  if (saved && typeof saved === "object") {
    let byStyle = readRules.get(saved);
    if (!byStyle) readRules.set(saved, (byStyle = new Map()));
    if (!byStyle.has(style)) byStyle.set(style, engineFor(style).rulesOf(saved));
    return byStyle.get(style);
  }
  if (saved !== undefined && saved !== null) return engineFor(style).rulesOf(saved);
  if (!defaultRules.has(style)) defaultRules.set(style, engineFor(style).rulesOf(undefined));
  return defaultRules.get(style);
}

export type { AnyStyleEngine, StyleEngine };
export * from "./style";
export type { BaseSituation, MatchRules, MatchStanding, PlayFeatures, PlayWinFacts, RiichiRules, StyleScore, StyleScoreLine, StyleWin } from "./types";
