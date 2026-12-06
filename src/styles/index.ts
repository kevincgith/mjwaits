// The UI side of the style registry (the engine side is
// shared/engine/styles). Record<MjStyle, …>: a new style doesn't compile
// until it has its UI here.

import type { MjStyle } from "@mjwaits/shared/engine/styles/index";
import type { AnyStyleUi } from "./types";
import { HK_UI } from "./hk";

const HKTW_UI: AnyStyleUi = { builtIn: true };

export const STYLE_UI: Record<MjStyle, AnyStyleUi> = {
  hktw: HKTW_UI,
  hk: HK_UI,
};

export type { AnyStyleUi, StyleUi } from "./types";
