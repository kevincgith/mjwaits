// The app's style (港台 HKTW / 港式 HK / …), picked on the Settings page: what
// Scoring, Waits and Drills use, and what a new game starts as - and each style's table rules as its 設定 sheet
// saved them. A game (Ledger, Play, an online table) keeps its own style.

import { engineFor, isStyle, styleOf, type MjStyle } from "@mjwaits/shared/engine/styles/index";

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

/** The app's style as picked: HKTW till one is. */
export function loadAppStyle(): MjStyle {
  return styleOf(read(STYLE_KEY));
}

export function saveAppStyle(style: MjStyle): void {
  write(STYLE_KEY, style);
  savePlayStyle(style);
}

/**
 * The style a new Play game (or online table) starts as: the one last picked,
 * in Play's setup or on the Settings page - else the saved game's.
 */
export function loadPlayStyle(savedStyle?: MjStyle | null): MjStyle {
  const picked = read(PLAY_STYLE_KEY);
  return isStyle(picked) ? picked : styleOf(savedStyle);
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
