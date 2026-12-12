// How far a JP hand is from a win it may call off a discard - one with a 役
// (docs/jp-rules.md §3). A concealed hand always has one in リーチ, so it's
// its plain shape. An open hand needs a 役 it can still make: a value honour
// set (役牌), 断么九 (喰いタン), a flush, 対々和 or 混老頭-ish 対々. Each plan
// keeps the tiles it can use and is as far as its own shape; the hand is as
// far as its nearest plan. Dora count for nothing - they're no 役.

import { standardShanten, tileKey, type Tile } from "../mahjong";
import type { AimView } from "./types";
import type { JpRules } from "./jpRules";
import { jpSpecialDistances, JP_MELDS } from "./jpShape";

type Suit = "m" | "t" | "b";
const SUITS: Suit[] = ["m", "t", "b"];

const isSimple = (t: Tile) => t.suit !== "z" && t.rank >= 2 && t.rank <= 8;

function countKinds(tiles: readonly Tile[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of tiles) out.set(tileKey(t), (out.get(tileKey(t)) ?? 0) + 1);
  return out;
}

const removeKind = (tiles: Tile[], key: string, n: number): Tile[] => {
  const out: Tile[] = [];
  let left = n;
  for (const t of tiles) {
    if (left > 0 && tileKey(t) === key) left--;
    else out.push(t);
  }
  return out;
};

// Exchanges from four sets of three and a pair, all triplets.
function pungShanten(counts: Map<string, number>, setsMade: number): number {
  let sets = setsMade;
  let pairs = 0;
  for (const c of counts.values()) {
    if (c >= 3) sets++;
    else if (c === 2) pairs++;
  }
  sets = Math.min(JP_MELDS, sets);
  pairs = Math.min(pairs, JP_MELDS + 1 - sets);
  return 2 * (JP_MELDS - sets) - pairs;
}

/**
 * Exchanges from ready on a hand with a 役 (`least` 飜 or more - JP plays
 * 1, one 役). A hand with no plan in reach is counted well back of its
 * plain shape.
 */
export function jpAimShanten(view: AimView, least: number, rules: JpRules): number {
  const melds = view.melds;
  const meldsLeft = JP_MELDS - melds.length;
  const open = melds.some((m) => !m.concealed);
  const plain = standardShanten(view.tiles, meldsLeft);
  const special = !melds.length && view.tiles.length >= 13 ? jpSpecialDistances(view.tiles) : null;
  const closedBest = special ? Math.min(plain, special.orphans, special.pairs) : plain;
  // Concealed: リーチ is its 役 (and 七対子, 国士 are concealed hands).
  if (least <= 0 || !open) return closedBest;

  const valueHonour = (rank: number) => rank >= 5 || rank === view.seatWind || rank === view.roundWind;
  const setOf = (m: AimView["melds"][number]) => m.kind !== "run";
  const hasValueSet = melds.some((m) => setOf(m) && m.tiles[0].suit === "z" && valueHonour(m.tiles[0].rank));
  if (hasValueSet) return plain;

  let best = Infinity;
  // 役牌: a value honour pair (still to come) set to be punged.
  const counts = countKinds(view.tiles);
  for (const [key, c] of counts) {
    if (!key.startsWith("z") || !valueHonour(Number(key.slice(1)))) continue;
    if (c >= 3) return plain;
    if (c === 2 && view.unseen({ suit: "z", rank: Number(key.slice(1)) }) > 0 && meldsLeft >= 1) {
      best = Math.min(best, standardShanten(removeKind(view.tiles, key, 2), meldsLeft - 1) + 1);
    }
  }
  // 断么九 (喰いタン): simples only, melds included.
  if (rules.openTanyao && melds.every((m) => m.tiles.every(isSimple))) {
    best = Math.min(best, standardShanten(view.tiles.filter(isSimple), meldsLeft));
  }
  // 混一色 / 清一色: one suit (and honours for the half flush).
  for (const suit of SUITS) {
    if (melds.some((m) => m.tiles[0].suit !== suit && m.tiles[0].suit !== "z")) continue;
    best = Math.min(best, standardShanten(view.tiles.filter((t) => t.suit === suit || t.suit === "z"), meldsLeft));
  }
  // 対々和: triplets only.
  if (!melds.some((m) => m.kind === "run")) best = Math.min(best, pungShanten(counts, melds.length));

  return Number.isFinite(best) ? Math.max(best, plain) : plain + 3;
}
