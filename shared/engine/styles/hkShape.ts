// Hand shapes for HK style (港式, 13 tiles): a complete hand is 4 melds + a
// pair (14 tiles), or one of HK's special hands. See docs/hk-rules.md §2.
//
// The plain melds + pair search is mahjong.ts's own: its isCompleteHand,
// getWaits and standardShanten already take the number of melds still
// needed, and they only add HKTW's 16-tile special hands (十三么 with its
// extra meld, 嚦咕嚦咕, 十六不搭) when that number is 5 - which an HK hand
// never asks for. So this module calls them with HK's counts and adds HK's
// own special hands on top, leaving HKTW untouched:
//
// - 十三么: one of each of the 13 orphan kinds, one of them doubled (14).
// - 七對子: seven pairs of different kinds (14) - only when the table plays
//   it (`sevenPairs`, off by default: old HK rules don't have it).
//
// Special hands are fully concealed: they're only checked when the hand
// still needs all 4 melds (nothing called).

import { allTileKinds, getWaits, isCompleteHand, standardShanten, tileKey, type Tile } from "../mahjong";
import { STYLE_SHAPE } from "./style";

export const HK_MELDS = STYLE_SHAPE.hk.melds; // 4
export const HK_HAND_SIZE = STYLE_SHAPE.hk.handSize; // 13
export const HK_COMPLETE_SIZE = STYLE_SHAPE.hk.completeSize; // 14

export interface HkShapeRules {
  /** 七對子 counts as a winning hand. */
  sevenPairs: boolean;
}

export const DEFAULT_HK_SHAPE_RULES: HkShapeRules = { sevenPairs: false };

const ORPHAN_KEYS = new Set([
  "m1", "m9", "t1", "t9", "b1", "b9",
  "z1", "z2", "z3", "z4", "z5", "z6", "z7",
]);

const isOrphan = (t: Tile) => ORPHAN_KEYS.has(tileKey(t));

function countKinds(tiles: Tile[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of tiles) counts.set(tileKey(t), (counts.get(tileKey(t)) ?? 0) + 1);
  return counts;
}

// A joker (or anything outside the 34 kinds) never makes a special hand.
const allReal = (tiles: Tile[]) => tiles.every((t) => t.suit !== "j");

/** 十三么: all 13 orphan kinds, one held twice - 14 tiles, nothing else. */
export function isHkThirteenOrphans(tiles: Tile[]): boolean {
  if (tiles.length !== HK_COMPLETE_SIZE || !allReal(tiles) || !tiles.every(isOrphan)) return false;
  const counts = countKinds(tiles);
  return counts.size === 13 && [...counts.values()].every((c) => c <= 2);
}

/** 七對子: seven pairs of seven different kinds (four of a kind isn't two pairs). */
export function isHkSevenPairs(tiles: Tile[]): boolean {
  if (tiles.length !== HK_COMPLETE_SIZE || !allReal(tiles)) return false;
  const counts = countKinds(tiles);
  return counts.size === 7 && [...counts.values()].every((c) => c === 2);
}

export type HkSpecialHand = "thirteen-orphans" | "seven-pairs";

/** Which special hand these tiles make, if any (fully concealed only). */
export function hkSpecialHand(tiles: Tile[], meldsRequired: number = HK_MELDS, rules: HkShapeRules = DEFAULT_HK_SHAPE_RULES): HkSpecialHand | null {
  if (meldsRequired !== HK_MELDS) return null;
  if (isHkThirteenOrphans(tiles)) return "thirteen-orphans";
  if (rules.sevenPairs && isHkSevenPairs(tiles)) return "seven-pairs";
  return null;
}

const checkMelds = (meldsRequired: number) => {
  if (!Number.isInteger(meldsRequired) || meldsRequired < 0 || meldsRequired > HK_MELDS) {
    throw new RangeError(`An HK hand needs 0-${HK_MELDS} more melds, not ${meldsRequired}`);
  }
};

/**
 * Is this a winning shape? `tiles` are the concealed tiles (with the
 * winning one), `meldsRequired` the melds they still have to make: 4 less
 * one per called meld or kong.
 */
export function isHkComplete(tiles: Tile[], meldsRequired: number = HK_MELDS, rules: HkShapeRules = DEFAULT_HK_SHAPE_RULES): boolean {
  checkMelds(meldsRequired);
  if (tiles.length !== meldsRequired * 3 + 2) return false;
  return hkSpecialHand(tiles, meldsRequired, rules) !== null || isCompleteHand(tiles, meldsRequired);
}

/** Every tile kind that completes a hand one short (meldsRequired * 3 + 1 tiles). */
export function hkWaits(tiles: Tile[], meldsRequired: number = HK_MELDS, rules: HkShapeRules = DEFAULT_HK_SHAPE_RULES): Tile[] {
  checkMelds(meldsRequired);
  if (tiles.length !== meldsRequired * 3 + 1) return [];
  const plain = getWaits(tiles, meldsRequired);
  if (meldsRequired !== HK_MELDS) return plain;
  const have = new Set(plain.map(tileKey));
  const counts = countKinds(tiles);
  const extra = allTileKinds().filter(
    (t) => !have.has(tileKey(t)) && (counts.get(tileKey(t)) ?? 0) < 4 && hkSpecialHand([...tiles, t], meldsRequired, rules) !== null,
  );
  if (!extra.length) return plain;
  const order = new Map(allTileKinds().map((t, i) => [tileKey(t), i]));
  return [...plain, ...extra].sort((a, b) => order.get(tileKey(a))! - order.get(tileKey(b))!);
}

/** 十三么 shanten: 13 kinds to collect, less one when an orphan is already doubled. */
function orphansShanten(tiles: Tile[]): number {
  const counts = countKinds(tiles.filter(isOrphan));
  const doubled = [...counts.values()].some((c) => c >= 2);
  return 13 - counts.size - (doubled ? 1 : 0);
}

/** 七對子 shanten: six pairs to go, plus any kinds still missing to make seven different. */
function sevenPairsShanten(tiles: Tile[]): number {
  const counts = countKinds(tiles);
  let pairs = 0;
  for (const c of counts.values()) if (c >= 2) pairs++;
  return 6 - pairs + Math.max(0, 7 - counts.size);
}

/**
 * How far each special hand is (in shanten), Infinity for one the table
 * doesn't play or a hand that can't make it - the bots' long shots.
 */
export function hkSpecialDistances(tiles: Tile[], rules: HkShapeRules = DEFAULT_HK_SHAPE_RULES): { orphans: number; pairs: number } {
  if (!allReal(tiles) || tiles.length < HK_HAND_SIZE) return { orphans: Infinity, pairs: Infinity };
  return { orphans: orphansShanten(tiles), pairs: rules.sevenPairs ? sevenPairsShanten(tiles) : Infinity };
}

/**
 * Exchanges from ready (0) or complete (-1), the best of the plain shape and
 * the special hands the table plays. Works between turns (13) and with the
 * tile just drawn (14).
 */
export function hkShanten(tiles: Tile[], meldsRequired: number = HK_MELDS, rules: HkShapeRules = DEFAULT_HK_SHAPE_RULES): number {
  checkMelds(meldsRequired);
  let best = standardShanten(tiles, meldsRequired);
  if (meldsRequired === HK_MELDS && allReal(tiles) && tiles.length >= HK_HAND_SIZE) {
    best = Math.min(best, orphansShanten(tiles));
    if (rules.sevenPairs) best = Math.min(best, sevenPairsShanten(tiles));
  }
  return best;
}
