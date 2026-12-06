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

export const STYLE_ENGINES: Record<MjStyle, AnyStyleEngine> = {
  hktw: HKTW_ENGINE,
  hk: HK_ENGINE,
};

/** A style's engine. */
export const engineFor = (style: MjStyle): AnyStyleEngine => STYLE_ENGINES[style];

export type { AnyStyleEngine, StyleEngine };
export * from "./style";
export type { BaseSituation, PlayFeatures, PlayWinFacts, StyleScore, StyleScoreLine, StyleWin } from "./types";
