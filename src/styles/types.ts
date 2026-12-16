// What each style gives the app's UI, beside its engine
// (shared/engine/styles). The registry (index.ts) holds one per style.

import type { ComponentType } from "react";
import type { StyleScore } from "@mjwaits/shared/engine/styles/index";

export interface StyleSituationProps<S> {
  /** The style's extra situation, plus 自摸. */
  value: S;
  onChange: (s: S) => void;
  /** Nothing called yet (天糊-type wins need it). */
  concealed: boolean;
  /** Nothing called openly - a concealed kong keeps a hand closed (JP's リーチ). Default: `concealed`. */
  closed?: boolean;
  /** The kongs declared (JP's 嶺上開花 needs one). Unset: not known. */
  kongs?: number;
  /** The style's table rules (JP: how many red fives there are). */
  rules?: unknown;
  /** The seat's wind, 1 (東, the dealer) to 4: HK's 天糊 / JP's 天和 is the dealer's, 地糊 / 地和 another seat's. Unset: not known. */
  seatWind?: number;
}

export interface StyleRulesSheetProps<R> {
  rules: R;
  onChange: (r: R) => void;
  onClose: () => void;
  /** Opened from a Play or online table's setup: Play's own look. */
  inPlay?: boolean;
}

export interface StyleUi<R = unknown, S = unknown> {
  // (HKTW's own screens - its engine is builtIn - fill in none of these.)
  /** The situation chips under the wind pickers. */
  Situation?: ComponentType<StyleSituationProps<S>>;
  /** What's switched on, for the collapsed summary. */
  situationLabels?: (s: S) => string[];
  /** The 設定 sheet for the style's table rules. */
  RulesSheet?: ComponentType<StyleRulesSheetProps<R>>;
  /** The rules in a line ("3番起糊 · 10番爆棚 · 半辣 …"), for a picker's row. */
  rulesSummary?: (rules: R) => string;
  /** A line under the result: what the score is worth. */
  pointsNote?: (score: StyleScore, rules: R) => string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyStyleUi = StyleUi<any, any>;
