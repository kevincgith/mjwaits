// The UI side of the style registry (the engine side is
// shared/engine/styles). Record<MjStyle, …>: a new style doesn't compile
// until it has its UI here.

import type { MjStyle } from "@mjwaits/shared/engine/styles/index";
import type { AnyStyleUi } from "./types";
import { HK_UI } from "./hk";
import { JP_UI } from "./jp";

// HKTW's screens are the app's own (its engine is builtIn): nothing here.
const HKTW_UI: AnyStyleUi = {};

export const STYLE_UI: Record<MjStyle, AnyStyleUi> = {
  hktw: HKTW_UI,
  hk: HK_UI,
  jp: JP_UI,
};

export type { AnyStyleUi, StyleUi } from "./types";
