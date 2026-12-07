// The app's style (港台 HKTW / 港式 HK / …) for the tools that aren't a game
// - Scoring, Waits, Drills - and each style's table rules as its 設定 sheet
// saved them. A game (Ledger, Play, an online table) keeps its own style.
//
// Styles other than HKTW are still being built, so each hides behind a
// flag until it's tested end to end: open the app once with ?styles=hk (a
// comma list; ?styles=off for none), and the header shows the style chip
// from then on.

import { DEFAULT_STYLE, STYLES, engineFor, isStyle, styleOf, type MjStyle } from "@mjwaits/shared/engine/styles/index";

const FLAG_KEY = "mjwaits.styles";
const STYLE_KEY = "mjwaits.style";
const PLAY_STYLE_KEY = "mjwaits.playStyle";
const rulesKey = (style: MjStyle) => `mjwaits.rules.${style}`;

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode / full: the choice just doesn't stick.
  }
};

/** The styles shown: HKTW always, others once ?styles= turned them on. */
export function enabledStyles(search: string = typeof window === "undefined" ? "" : window.location.search): MjStyle[] {
  const asked = new URLSearchParams(search).get("styles");
  if (asked !== null) write(FLAG_KEY, asked === "off" ? "" : asked);
  const on = new Set((read(FLAG_KEY) ?? "").split(",").filter(isStyle));
  return STYLES.filter((s) => s === DEFAULT_STYLE || on.has(s));
}

/** The tools' style, if it's still shown. */
export function loadAppStyle(enabled: readonly MjStyle[]): MjStyle {
  const s = styleOf(read(STYLE_KEY));
  return enabled.includes(s) ? s : DEFAULT_STYLE;
}

export function saveAppStyle(style: MjStyle): void {
  write(STYLE_KEY, style);
}

/**
 * The style last picked for a new Play game, if it's still shown - what
 * Play's home and setup show before any game of it is saved.
 */
export function loadPlayStyle(enabled: readonly MjStyle[] = enabledStyles()): MjStyle {
  const s = styleOf(read(PLAY_STYLE_KEY));
  return enabled.includes(s) ? s : DEFAULT_STYLE;
}

export function savePlayStyle(style: MjStyle): void {
  write(PLAY_STYLE_KEY, style);
}

/** A style's table rules as saved (HKTW's live in taiRuleSets instead). */
export function loadStyleRules(style: MjStyle): unknown {
  const raw = read(rulesKey(style));
  try {
    return engineFor(style).rulesOf(raw ? JSON.parse(raw) : undefined);
  } catch {
    return engineFor(style).defaultRules;
  }
}

export function saveStyleRules(style: MjStyle, rules: unknown): void {
  write(rulesKey(style), JSON.stringify(rules));
}
