// The app's style (港台 HKTW / 港式 HK / …) for the tools that aren't a game
// - Scoring, Waits, Drills - and each style's table rules as its 設定 sheet
// saved them. A game (Ledger, Play, an online table) keeps its own style.
//
// Styles other than HKTW are still being tried, so each hides behind a
// flag: the developer sheet's Style switches (three taps on the logo, then
// Tools), or the app opened once with ?styles=hk (a comma list; ?styles=off
// for none). A style shown is offered in Play, the Ledger and online tables,
// and the developer sheet picks the tools' style among those shown.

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

/** Shows a style past HKTW, or hides it again (HKTW is always shown). */
export function showStyle(style: MjStyle, on: boolean): MjStyle[] {
  const shown = new Set(enabledStyles(""));
  if (on) shown.add(style);
  else shown.delete(style);
  write(FLAG_KEY, STYLES.filter((s) => s !== DEFAULT_STYLE && shown.has(s)).join(","));
  return enabledStyles("");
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
