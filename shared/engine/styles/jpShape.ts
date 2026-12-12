// Hand shapes for JP style (日麻, 13 tiles): 4 melds + a pair (14 tiles),
// 七対子 (seven different pairs) or 国士無双 - docs/jp-rules.md §1.
//
// These are HK's 13-tile shapes with 七対子 always played (HK's 十三么 is
// 国士無双, and HK's optional 七對子 is the same seven different pairs), so
// this module only fixes those rules; hkShape.ts does the work.

import type { Tile } from "../mahjong";
import { hkShanten, hkSpecialDistances, hkSpecialHand, hkWaits, isHkComplete, type HkShapeRules } from "./hkShape";

/** Melds a complete hand needs besides its pair (14 tiles). */
export const JP_MELDS = 4;

const JP_SHAPE_RULES: HkShapeRules = { sevenPairs: true };

export type JpSpecialHand = "kokushi" | "chiitoitsu";

/** Which special hand these (concealed, nothing called) tiles make, if any. */
export function jpSpecialHand(tiles: Tile[], meldsRequired: number = JP_MELDS): JpSpecialHand | null {
  const s = hkSpecialHand(tiles, meldsRequired, JP_SHAPE_RULES);
  return s === "thirteen-orphans" ? "kokushi" : s === "seven-pairs" ? "chiitoitsu" : null;
}

export const isJpComplete = (tiles: Tile[], meldsRequired: number = JP_MELDS) => isHkComplete(tiles, meldsRequired, JP_SHAPE_RULES);
export const jpWaits = (tiles: Tile[], meldsRequired: number = JP_MELDS) => hkWaits(tiles, meldsRequired, JP_SHAPE_RULES);
export const jpShanten = (tiles: Tile[], meldsRequired: number = JP_MELDS) => hkShanten(tiles, meldsRequired, JP_SHAPE_RULES);
/** Shanten to 国士無双 and 七対子 (a full concealed hand), for the bots' long shots. */
export const jpSpecialDistances = (tiles: Tile[]) => hkSpecialDistances(tiles, JP_SHAPE_RULES);
