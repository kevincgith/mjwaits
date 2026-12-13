// Core engine for a Taiwanese (16-tile) Mahjong waits calculator.
//
// A complete Taiwanese hand is 5 melds (triplet or run) + 1 pair = 17 tiles.
// A tenpai hand is 16 tiles, one tile short of complete. This module figures
// out, for a given 16-tile hand, which tiles complete it.

export type Suit = "m" | "t" | "b" | "z" | "j";

export interface Tile {
  suit: Suit;
  rank: number; // 1-9 for m/t/s, 1-7 for z (honors), always 1 for j (joker)
  // 赤ドラ (JP): one of a suit's four 5s, red. A 5 like any other everywhere
  // (tileKey, sameTile ignore it); JP's scorer counts it as a dora.
  red?: true;
}

export const MELDS_REQUIRED = 5;
export const TENPAI_SIZE = MELDS_REQUIRED * 3 + 1; // 16
export const COMPLETE_SIZE = MELDS_REQUIRED * 3 + 2; // 17

// Total tiles in the set this engine models: 34 kinds x 4 copies. No flowers.
export const TOTAL_TILES = 136;

// How many future draws the discard-analysis probabilities look ahead over
// (see shapeProbability / analyzeDiscardEfficiency / analyzeDiscardChoices).
// Roughly the next third of a hand; rankings are insensitive to the exact
// value across a wide band, so this is a plain tunable constant rather than
// something derived from a turn counter the calculator doesn't track.
export const EFFICIENCY_HORIZON = 8;

// A hand can only be checked for waits at sizes of the form 3n + 1 (one tile
// short of some number of complete melds plus a pair): 1, 4, 7, 10, 13, 16.
export function isCheckpointSize(size: number): boolean {
  return size >= 1 && size <= TENPAI_SIZE && size % 3 === 1;
}

export function meldsForSize(size: number): number {
  return (size - 1) / 3;
}

// A hand can be checked for "already complete, or which tile to discard" at
// sizes of the form 3n + 2 - one tile past a checkpoint, i.e. what you hold
// right after drawing, before discarding: 2, 5, 8, 11, 14, 17.
export function isCompleteCheckpointSize(size: number): boolean {
  return size >= 2 && size <= COMPLETE_SIZE && size % 3 === 2;
}

export function meldsForCompleteSize(size: number): number {
  return (size - 2) / 3;
}

// Honor order/labels: 1 East, 2 South, 3 West, 4 North, 5 Red, 6 Green, 7 White.
const HONOR_NAMES = ["", "East", "South", "West", "North", "Red", "Green", "White"];

export function tileKey(t: Tile): string {
  return `${t.suit}${t.rank}`;
}

export function allTileKinds(): Tile[] {
  const tiles: Tile[] = [];
  for (const suit of ["m", "t", "b"] as const) {
    for (let rank = 1; rank <= 9; rank++) tiles.push({ suit, rank });
  }
  for (let rank = 1; rank <= 7; rank++) tiles.push({ suit: "z", rank });
  return tiles;
}

export function tileLabel(t: Tile): string {
  if (t.suit === "j") return "Joker";
  if (t.suit === "z") return HONOR_NAMES[t.rank];
  const suitName = t.suit === "m" ? "Man" : t.suit === "t" ? "Pin" : "Sou";
  return `${t.rank} ${suitName}`;
}

// Unicode Mahjong Tiles block glyphs (U+1F000-U+1F02B).
// Honor order: East South West North (1F000-1F003), Red Green White (1F004,1F005,1F006).
const HONOR_CODEPOINTS: Record<number, number> = {
  1: 0x1f000,
  2: 0x1f001,
  3: 0x1f002,
  4: 0x1f003,
  5: 0x1f004,
  6: 0x1f005,
  7: 0x1f006,
};

// U+FE0E forces text (not emoji/color) presentation, since some of these
// codepoints (notably Red Dragon, U+1F004) default to emoji presentation
// while the rest of the block doesn't, which otherwise looks inconsistent.
const TEXT_PRESENTATION = String.fromCodePoint(0xfe0e);

export function tileGlyph(t: Tile): string {
  if (t.suit === "m") return String.fromCodePoint(0x1f007 + (t.rank - 1)) + TEXT_PRESENTATION;
  if (t.suit === "b") return String.fromCodePoint(0x1f010 + (t.rank - 1)) + TEXT_PRESENTATION;
  if (t.suit === "t") return String.fromCodePoint(0x1f019 + (t.rank - 1)) + TEXT_PRESENTATION;
  if (t.suit === "j") return String.fromCodePoint(0x1f02a) + TEXT_PRESENTATION;
  return String.fromCodePoint(HONOR_CODEPOINTS[t.rank]) + TEXT_PRESENTATION;
}

export class ParseError extends Error {}

// Parses algebraic notation like "123456789m11t22b" or "111z" into tiles.
// Jokers are written as one or more bare "j" characters (no digits, since a
// joker has no rank), e.g. "jj" for two jokers.
export function parseHand(input: string): Tile[] {
  const trimmed = input.trim();
  if (trimmed === "") return [];
  const groupPattern = /(\d+)([mtbz])|(j+)/g;
  const tiles: Tile[] = [];
  let matched = "";
  let match: RegExpExecArray | null;
  while ((match = groupPattern.exec(trimmed)) !== null) {
    matched += match[0];
    const [, digits, suitChar, jokers] = match;
    if (jokers !== undefined) {
      for (const _ of jokers) tiles.push({ suit: "j", rank: 1 });
      continue;
    }
    const suit = suitChar as Suit;
    for (const d of digits) {
      const rank = Number(d);
      if (suit === "z") {
        if (rank < 1 || rank > 7) {
          throw new ParseError(`Invalid honor tile "${d}z" (must be 1-7)`);
        }
      } else if (rank < 1 || rank > 9) {
        throw new ParseError(`Invalid tile "${d}${suit}" (must be 1-9)`);
      }
      tiles.push({ suit, rank });
    }
  }
  if (matched.replace(/\s/g, "") !== trimmed.replace(/\s/g, "")) {
    throw new ParseError(`Could not parse: "${trimmed}"`);
  }
  if (tiles.length > COMPLETE_SIZE) {
    throw new ParseError(`Too many tiles (max ${COMPLETE_SIZE})`);
  }

  const counts = new Map<string, number>();
  for (const t of tiles) {
    if (t.suit === "j") continue; // jokers aren't capped at 4 copies
    const key = tileKey(t);
    const count = (counts.get(key) ?? 0) + 1;
    if (count > 4) {
      throw new ParseError(`Too many copies of ${tileLabel(t)} (max 4)`);
    }
    counts.set(key, count);
  }

  return tiles;
}

export function tileCount(tiles: Tile[], tile: Tile): number {
  return tiles.filter((t) => t.suit === tile.suit && t.rank === tile.rank).length;
}

// Groups tiles by suit (required by the notation format) but otherwise
// preserves the given order of ranks within each suit - callers that want
// ranks sorted should sort `tiles` first (see sortTiles). Jokers (no rank)
// are written as a run of bare "j" characters.
export function formatHand(tiles: Tile[]): string {
  const bySuit: Record<Suit, number[]> = { m: [], t: [], b: [], z: [], j: [] };
  for (const t of tiles) bySuit[t.suit].push(t.rank);
  const order: Suit[] = ["m", "t", "b", "z", "j"];
  return order
    .filter((suit) => bySuit[suit].length > 0)
    .map((suit) => (suit === "j" ? "j".repeat(bySuit.j.length) : bySuit[suit].join("") + suit))
    .join("");
}

const SUIT_ORDER: Record<Suit, number> = { m: 0, t: 1, b: 2, z: 3, j: 4 };

export function compareTiles(a: Tile, b: Tile): number {
  return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || a.rank - b.rank;
}

export function sortTiles(tiles: Tile[]): Tile[] {
  return [...tiles].sort(compareTiles);
}

// The suits' usual order (萬 筒 索 字), and any other a player prefers.
export const DEFAULT_SUIT_ORDER = "mtbz";
export const isSuitOrder = (order: unknown): order is string =>
  typeof order === "string" && order.length === 4 && [...DEFAULT_SUIT_ORDER].every((s) => order.includes(s));

// Sorted with the suits in `order` (as "mtbz", each once; jokers last).
export function sortTilesBy(tiles: Tile[], order: string): Tile[] {
  if (order === DEFAULT_SUIT_ORDER || !isSuitOrder(order)) return sortTiles(tiles);
  const at = (s: Suit) => (s === "j" ? 4 : order.indexOf(s));
  return [...tiles].sort((a, b) => at(a.suit) - at(b.suit) || a.rank - b.rank);
}

function countsForSuit(tiles: Tile[], suit: Suit, size: number): number[] {
  const counts = new Array(size + 1).fill(0);
  for (const t of tiles) if (t.suit === suit) counts[t.rank]++;
  return counts;
}

// countsForSuit for m, t, b and z at once, in one pass.
function suitCounts(tiles: Tile[]): number[][] {
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const t = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const b = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const z = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const x of tiles) {
    if (x.suit === "m") m[x.rank]++;
    else if (x.suit === "t") t[x.rank]++;
    else if (x.suit === "b") b[x.rank]++;
    else if (x.suit === "z") z[x.rank]++;
  }
  return [m, t, b, z];
}

// Can `counts` (1-indexed, index 0 unused) be fully decomposed into triplets
// (and runs, if `allowRuns`) with nothing left over?
function canDecompose(counts: number[], allowRuns: boolean): boolean {
  const size = counts.length - 1;
  let i = 1;
  while (i <= size && counts[i] === 0) i++;
  if (i > size) return true; // nothing left, fully decomposed

  if (counts[i] >= 3) {
    counts[i] -= 3;
    if (canDecompose(counts, allowRuns)) {
      counts[i] += 3;
      return true;
    }
    counts[i] += 3;
  }

  if (allowRuns && i <= size - 2 && counts[i + 1] > 0 && counts[i + 2] > 0) {
    counts[i]--;
    counts[i + 1]--;
    counts[i + 2]--;
    if (canDecompose(counts, allowRuns)) {
      counts[i]++;
      counts[i + 1]++;
      counts[i + 2]++;
      return true;
    }
    counts[i]++;
    counts[i + 1]++;
    counts[i + 2]++;
  }

  return false;
}

// Same search as canDecompose, but records the actual meld tiles formed
// (pushed onto `groups` on the successful path, popped on backtrack).
function decomposeSuitGroups(counts: number[], allowRuns: boolean, suit: Suit, groups: Tile[][]): boolean {
  const size = counts.length - 1;
  let i = 1;
  while (i <= size && counts[i] === 0) i++;
  if (i > size) return true;

  if (counts[i] >= 3) {
    counts[i] -= 3;
    groups.push([
      { suit, rank: i },
      { suit, rank: i },
      { suit, rank: i },
    ]);
    if (decomposeSuitGroups(counts, allowRuns, suit, groups)) {
      counts[i] += 3;
      return true;
    }
    groups.pop();
    counts[i] += 3;
  }

  if (allowRuns && i <= size - 2 && counts[i + 1] > 0 && counts[i + 2] > 0) {
    counts[i]--;
    counts[i + 1]--;
    counts[i + 2]--;
    groups.push([
      { suit, rank: i },
      { suit, rank: i + 1 },
      { suit, rank: i + 2 },
    ]);
    if (decomposeSuitGroups(counts, allowRuns, suit, groups)) {
      counts[i]++;
      counts[i + 1]++;
      counts[i + 2]++;
      return true;
    }
    groups.pop();
    counts[i]++;
    counts[i + 1]++;
    counts[i + 2]++;
  }

  return false;
}

// The 13 "orphan" kinds: the terminal (1/9) of each numbered suit, plus all
// 7 honors.
const ORPHAN_TILES: Tile[] = [
  { suit: "m", rank: 1 },
  { suit: "m", rank: 9 },
  { suit: "t", rank: 1 },
  { suit: "t", rank: 9 },
  { suit: "b", rank: 1 },
  { suit: "b", rank: 9 },
  { suit: "z", rank: 1 },
  { suit: "z", rank: 2 },
  { suit: "z", rank: 3 },
  { suit: "z", rank: 4 },
  { suit: "z", rank: 5 },
  { suit: "z", rank: 6 },
  { suit: "z", rank: 7 },
];
const ORPHAN_KEYS = new Set(ORPHAN_TILES.map(tileKey));

// The 34 kinds as indexes 0-33 (m1-9, t1-9, b1-9, z1-7), for the hot
// special-hand checks.
const KINDS = 34;
const SUIT_BASE: Record<string, number> = { m: 0, t: 9, b: 18, z: 27 };
const kindIndex = (t: Tile) => SUIT_BASE[t.suit] + t.rank - 1;
const ORPHAN_INDEXES = ORPHAN_TILES.map(kindIndex);
const IS_ORPHAN = new Uint8Array(KINDS);
for (const k of ORPHAN_INDEXES) IS_ORPHAN[k] = 1;

// Counts per kind, or null if any tile isn't one of the 34 (a joker), where
// callers keep the string-keyed path.
function kindCounts(tiles: Tile[]): Uint8Array | null {
  const kc = new Uint8Array(KINDS);
  for (const t of tiles) {
    const base = SUIT_BASE[t.suit];
    if (base === undefined || !Number.isInteger(t.rank) || t.rank < 1 || t.rank > (t.suit === "z" ? 7 : 9)) return null;
    kc[base + t.rank - 1]++;
  }
  return kc;
}

function countAll(tiles: Tile[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of tiles) {
    const key = tileKey(t);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// After removing one candidate meld, do the remaining 14 tiles consist of
// exactly the 13 orphan kinds, each once, except one kind twice (the pair)?
function isOrphanRemainder(counts: Map<string, number>): boolean {
  let total = 0;
  let pairs = 0;
  for (const key of ORPHAN_KEYS) {
    const c = counts.get(key) ?? 0;
    if (c < 1 || c > 2) return false;
    if (c === 2) pairs++;
    total += c;
  }
  if (pairs !== 1 || total !== 14) return false;
  for (const [key, c] of counts) {
    if (!ORPHAN_KEYS.has(key) && c > 0) return false;
  }
  return true;
}

function candidateMelds(tiles: Tile[]): Tile[][] {
  const counts = countAll(tiles);
  const melds: Tile[][] = [];
  for (const [key, c] of counts) {
    if (c >= 3) {
      const suit = key[0] as Suit;
      const rank = Number(key.slice(1));
      melds.push([{ suit, rank }, { suit, rank }, { suit, rank }]);
    }
  }
  for (const suit of ["m", "t", "b"] as const) {
    for (let rank = 1; rank <= 7; rank++) {
      const a = `${suit}${rank}`;
      const b = `${suit}${rank + 1}`;
      const c = `${suit}${rank + 2}`;
      if ((counts.get(a) ?? 0) >= 1 && (counts.get(b) ?? 0) >= 1 && (counts.get(c) ?? 0) >= 1) {
        melds.push([{ suit, rank }, { suit, rank: rank + 1 }, { suit, rank: rank + 2 }]);
      }
    }
  }
  return melds;
}

// The Taiwanese 16-tile Thirteen Orphans special hand: all 13 orphan kinds
// (one of each), one of them doubled to form the pair, plus one ordinary
// meld (pong or chow) - 13 + 1 + 3 = 17 tiles. Structurally unrelated to the
// standard "N melds + pair" shape, so it's checked separately.
export function isThirteenOrphansComplete(tiles: Tile[]): boolean {
  if (tiles.length !== COMPLETE_SIZE) return false;
  const kc = kindCounts(tiles);
  return kc ? orphansFromCounts(kc) : orphansByKeys(tiles);
}

// The same check on the 34 kind counts: every orphan held, at least 14 of
// them, then each meld taken out in place.
function orphansFromCounts(kc: Uint8Array): boolean {
  let orphanTiles = 0;
  for (const k of ORPHAN_INDEXES) {
    if (kc[k] === 0) return false;
    orphanTiles += kc[k];
  }
  if (orphanTiles < 14) return false;
  for (let k = 0; k < KINDS; k++) {
    if (kc[k] < 3) continue;
    kc[k] -= 3;
    const ok = orphanRemainderCounts(kc);
    kc[k] += 3;
    if (ok) return true;
  }
  for (let s = 0; s < 27; s += 9) {
    for (let k = s; k < s + 7; k++) {
      if (!kc[k] || !kc[k + 1] || !kc[k + 2]) continue;
      kc[k]--, kc[k + 1]--, kc[k + 2]--;
      const ok = orphanRemainderCounts(kc);
      kc[k]++, kc[k + 1]++, kc[k + 2]++;
      if (ok) return true;
    }
  }
  return false;
}

function orphanRemainderCounts(kc: Uint8Array): boolean {
  let total = 0;
  let pairs = 0;
  for (let k = 0; k < KINDS; k++) {
    const c = kc[k];
    if (!IS_ORPHAN[k]) {
      if (c > 0) return false;
      continue;
    }
    if (c < 1 || c > 2) return false;
    if (c === 2) pairs++;
    total += c;
  }
  return pairs === 1 && total === 14;
}

// The original search, kept for hands with tiles outside the 34 kinds
// (jokers).
function orphansByKeys(tiles: Tile[]): boolean {
  for (const meld of candidateMelds(tiles)) {
    const counts = countAll(tiles);
    for (const t of meld) {
      const key = tileKey(t);
      counts.set(key, (counts.get(key) ?? 0) - 1);
    }
    if (isOrphanRemainder(counts)) return true;
  }
  return false;
}

export interface ThirteenOrphansBreakdown {
  // The one orphan kind held twice - the pair ("eyes"), 2 tiles.
  pair: Tile[];
  // The other 12 orphan kinds, held once each.
  singles: Tile[];
  // The one ordinary meld (pong or chow) that isn't part of the orphan set.
  meld: Tile[];
}

// Same shape of search as isThirteenOrphansComplete, but returns the actual
// grouping (which orphan kind is the pair, and which meld is the "extra"
// one) instead of just a yes/no - for display in the breakdown view, which
// decomposeHand can't help with since this hand shape isn't melds+pair.
export function decomposeThirteenOrphans(tiles: Tile[]): ThirteenOrphansBreakdown | null {
  if (tiles.length !== COMPLETE_SIZE) return null;
  for (const meld of candidateMelds(tiles)) {
    const counts = countAll(tiles);
    for (const t of meld) {
      const key = tileKey(t);
      counts.set(key, (counts.get(key) ?? 0) - 1);
    }
    if (isOrphanRemainder(counts)) {
      const pair: Tile[] = [];
      const singles: Tile[] = [];
      for (const t of ORPHAN_TILES) {
        const c = counts.get(tileKey(t)) ?? 0;
        // Two DISTINCT objects, not the same `t` pushed twice - callers
        // (e.g. App.tsx's findWinningTileInstance) pick out one specific
        // physical tile via reference equality for highlighting purposes,
        // same as decomposeEightPairs' own group-building already does
        // below; sharing one object for both eyes would make that
        // highlight check match both positions at once instead of just
        // the one actually chosen.
        if (c === 2) pair.push({ ...t }, { ...t });
        else if (c === 1) singles.push(t);
      }
      return { pair, singles, meld };
    }
  }
  return null;
}

// The Taiwanese 16-tile Eight Pairs special hand ("Liguligu"): 8 pairs of
// tile kinds (16 tiles), plus one more tile matching one of those pairs,
// upgrading it to a triplet - 7*2 + 1*3 = 17 tiles. A kind can also appear
// as all 4 copies at once, counting as two of the 8 pairs.
export function isEightPairsComplete(tiles: Tile[]): boolean {
  if (tiles.length !== COMPLETE_SIZE) return false;
  const kc = kindCounts(tiles);
  if (kc) return eightPairsFromCounts(kc);
  const counts = countAll(tiles);
  let tripleKinds = 0;
  for (const c of counts.values()) {
    if (c === 3) tripleKinds++;
    else if (c !== 2 && c !== 4) return false; // a lone single or 5+ copies breaks the pattern
  }
  return tripleKinds === 1;
}

function eightPairsFromCounts(kc: Uint8Array): boolean {
  let tripleKinds = 0;
  for (let k = 0; k < KINDS; k++) {
    const c = kc[k];
    if (c === 0) continue;
    if (c === 3) tripleKinds++;
    else if (c !== 2 && c !== 4) return false;
  }
  return tripleKinds === 1;
}

export interface EightPairsBreakdown {
  // The one kind held three times - the "upgraded" pair, closest analog to
  // a standard hand's pair, so it's the group shown first.
  triple: Tile[];
  // The other 7 pair kinds, one group per kind - 2 tiles each, or 4 for a
  // kind held as all four copies (counts as two of the 8 pairs at once).
  pairs: Tile[][];
}

export function decomposeEightPairs(tiles: Tile[]): EightPairsBreakdown | null {
  if (!isEightPairsComplete(tiles)) return null;
  const counts = countAll(tiles);
  let triple: Tile[] = [];
  const pairs: Tile[][] = [];
  for (const [key, c] of counts) {
    const suit = key[0] as Suit;
    const rank = Number(key.slice(1));
    const group: Tile[] = Array.from({ length: c }, () => ({ suit, rank }));
    if (c === 3) triple = group;
    else pairs.push(group);
  }
  pairs.sort((a, b) => compareTiles(a[0], b[0]));
  return { triple, pairs };
}

// For Sixteen Unrelated Tiles, two same-suit ranks are "unrelated" (could
// never share a chow, even with a helpful third tile) once they're at least
// 3 apart - e.g. 1/4/7 all work together, but 1/2 or 1/3 don't, since a
// drawn 3 or 2 would let them share a run. The tightest such gap fits at
// most 3 ranks into 1-9 (e.g. 1/4/7), so each numbered suit contributes
// exactly 3 kinds; combined with all 7 honors (which - having no runs at
// all - are always mutually unrelated) that's the full 16.
function unrelatedRanksOk(ranks: number[]): boolean {
  if (ranks.length !== 3) return false;
  const sorted = [...ranks].sort((a, b) => a - b);
  return sorted[1] - sorted[0] >= 3 && sorted[2] - sorted[1] >= 3;
}

// The Taiwanese 16-tile Sixteen Unrelated Tiles special hand: all 7 honors,
// plus 3 mutually-unrelated ranks (see unrelatedRanksOk) from each of m/t/s
// - 7 + 3*3 = 16 distinct kinds - plus one more tile matching one of those
// 16 to form the pair (15*1 + 1*2 = 17 tiles total).
export function isSixteenUnrelatedComplete(tiles: Tile[]): boolean {
  if (tiles.length !== COMPLETE_SIZE) return false;
  const kc = kindCounts(tiles);
  if (kc) return sixteenUnrelatedFromCounts(kc);
  const counts = countAll(tiles);
  let pairKinds = 0;
  for (const c of counts.values()) {
    if (c > 2) return false;
    if (c === 2) pairKinds++;
  }
  if (pairKinds !== 1) return false;

  for (let rank = 1; rank <= 7; rank++) {
    if ((counts.get(`z${rank}`) ?? 0) < 1) return false;
  }
  const bySuit: Record<"m" | "t" | "b", number[]> = { m: [], t: [], b: [] };
  for (const key of counts.keys()) {
    const suit = key[0] as Suit;
    if (suit === "m" || suit === "t" || suit === "b") bySuit[suit].push(Number(key.slice(1)));
  }
  return (["m", "t", "b"] as const).every((suit) => unrelatedRanksOk(bySuit[suit]));
}

function sixteenUnrelatedFromCounts(kc: Uint8Array): boolean {
  let pairKinds = 0;
  for (let k = 0; k < KINDS; k++) {
    if (kc[k] > 2) return false;
    if (kc[k] === 2) pairKinds++;
  }
  if (pairKinds !== 1) return false;
  for (let k = 27; k < KINDS; k++) if (kc[k] < 1) return false;
  // Each numbered suit: exactly 3 ranks, each 3+ apart.
  for (let s = 0; s < 27; s += 9) {
    let n = 0;
    let last = -9;
    for (let r = 0; r < 9; r++) {
      if (!kc[s + r]) continue;
      if (r - last < 3) return false;
      last = r;
      n++;
    }
    if (n !== 3) return false;
  }
  return true;
}

export interface SixteenUnrelatedBreakdown {
  // The one kind held twice - the pair.
  pair: Tile[];
  // The other 15 kinds, held once each.
  singles: Tile[];
}

export function decomposeSixteenUnrelated(tiles: Tile[]): SixteenUnrelatedBreakdown | null {
  if (!isSixteenUnrelatedComplete(tiles)) return null;
  const counts = countAll(tiles);
  const pair: Tile[] = [];
  const singles: Tile[] = [];
  for (const [key, c] of counts) {
    const suit = key[0] as Suit;
    const rank = Number(key.slice(1));
    if (c === 2) pair.push({ suit, rank }, { suit, rank });
    else singles.push({ suit, rank });
  }
  singles.sort(compareTiles);
  return { pair, singles };
}

// Checks whether `tiles` decomposes into `meldsRequired` melds (triplet/run)
// plus exactly one pair, i.e. tiles.length must be meldsRequired * 3 + 2.
export function isCompleteHand(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED): boolean {
  if (tiles.length !== meldsRequired * 3 + 2) return false;
  if (meldsRequired === MELDS_REQUIRED) {
    const kc = kindCounts(tiles);
    if (kc ? specialFromCounts(kc) : isThirteenOrphansComplete(tiles) || isEightPairsComplete(tiles) || isSixteenUnrelatedComplete(tiles)) {
      return true;
    }
  }
  const [m, t, b, z] = suitCounts(tiles);
  return standardComplete([
    { counts: m, allowRuns: true },
    { counts: t, allowRuns: true },
    { counts: b, allowRuns: true },
    { counts: z, allowRuns: false },
  ]);
}

// A 17-tile hand of the 34 kinds: one of the three special hands?
function specialFromCounts(kc: Uint8Array): boolean {
  return orphansFromCounts(kc) || eightPairsFromCounts(kc) || sixteenUnrelatedFromCounts(kc);
}

// Melds plus one pair, counts restored on return. A suit only splits into
// melds when its tiles number a multiple of 3, so the pair can only be in
// the one suit two over.
function standardComplete(suitsData: { counts: number[]; allowRuns: boolean }[]): boolean {
  let pairSuit = -1;
  for (let i = 0; i < suitsData.length; i++) {
    const { counts } = suitsData[i];
    let n = 0;
    for (let rank = 1; rank < counts.length; rank++) n += counts[rank];
    if (n % 3 === 0) continue;
    if (n % 3 !== 2 || pairSuit >= 0) return false;
    pairSuit = i;
  }
  if (pairSuit < 0) return false;
  const { counts } = suitsData[pairSuit];
  for (let rank = 1; rank < counts.length; rank++) {
    if (counts[rank] >= 2) {
      counts[rank] -= 2;
      const ok = suitsData.every((sd) => canDecompose(sd.counts, sd.allowRuns));
      counts[rank] += 2;
      if (ok) return true;
    }
  }
  return false;
}

export interface HandBreakdown {
  pair: Tile[];
  melds: Tile[][];
}

// Returns one valid meld+pair decomposition of a complete standard-shape
// hand (special hands like Thirteen Orphans/Eight Pairs don't decompose
// this way and return null here). For a hand with jokers already resolved
// to concrete tiles (see getWaitsWithJokers's `jokers` field), this finds
// SOME valid grouping - not necessarily the exact one the joker search
// used internally, but an equally valid one, which is all display needs.
export function decomposeHand(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED): HandBreakdown | null {
  if (tiles.length !== meldsRequired * 3 + 2) return null;

  const suitsData: { suit: Suit; counts: number[]; allowRuns: boolean }[] = [
    { suit: "m", counts: countsForSuit(tiles, "m", 9), allowRuns: true },
    { suit: "t", counts: countsForSuit(tiles, "t", 9), allowRuns: true },
    { suit: "b", counts: countsForSuit(tiles, "b", 9), allowRuns: true },
    { suit: "z", counts: countsForSuit(tiles, "z", 7), allowRuns: false },
  ];

  for (const sd of suitsData) {
    for (let rank = 1; rank < sd.counts.length; rank++) {
      if (sd.counts[rank] < 2) continue;
      sd.counts[rank] -= 2;
      const melds: Tile[][] = [];
      const ok = suitsData.every((s2) => decomposeSuitGroups(s2.counts, s2.allowRuns, s2.suit, melds));
      sd.counts[rank] += 2;
      if (ok) {
        return {
          pair: [
            { suit: sd.suit, rank },
            { suit: sd.suit, rank },
          ],
          melds,
        };
      }
    }
  }
  return null;
}

// --- Shanten (distance to tenpai) --------------------------------------
//
// Shanten counts the minimum number of discard+draw exchanges needed to
// reach tenpai (0 = already tenpai). Unlike isCompleteHand/getWaits, which
// only need to know whether a decomposition exists, shanten needs the BEST
// achievable decomposition, since a hand rarely decomposes cleanly.
//
// A "block" is a complete meld (3 tiles), a partial meld/"taatsu" (2 tiles
// needing exactly 1 more - a pair-toward-triplet, a two-sided run shape, or
// a closed/kanchan run shape), or the pair (2 matching tiles, reserved
// separately, at most one per hand). Leftover tiles are simply wasted.

interface BlockOption {
  melds: number;
  partials: number;
}

// Keeps the (melds, partials) options no other option beats on both. Meld
// counts are small, so: the most partials for each meld count, then a walk
// down from the most melds keeping only options that add partials - linear,
// where comparing every pair was the hot spot in bot play.
function paretoPrune(options: BlockOption[]): BlockOption[] {
  let maxMelds = 0;
  for (const o of options) if (o.melds > maxMelds) maxMelds = o.melds;
  const best = new Array<number>(maxMelds + 1).fill(-1);
  for (const o of options) if (o.partials > best[o.melds]) best[o.melds] = o.partials;
  const out: BlockOption[] = [];
  let top = -1;
  for (let m = maxMelds; m >= 0; m--) {
    if (best[m] > top) {
      out.push({ melds: m, partials: best[m] });
      top = best[m];
    }
  }
  return out;
}

// Every Pareto-optimal (melds, partials) combination achievable by
// decomposing `counts` - not necessarily completely, leftover tiles are
// simply left unused. `counts` is restored to its original values on return
// (mutated only transiently during the search).
//
// Memoized by the exact remaining counts from position `i` onward: many
// different branch orderings land on the identical remaining state (e.g.
// "waste one tile at i, then take a triplet at i" and "take the triplet at
// i directly" both leave the same counts behind), and without memoizing
// that, a hand with several same-suit ranks all holding 2+ copies (e.g. a
// chiitoitsu-shaped 1122334455667788m) branches combinatorially and can
// take the better part of a second for a single call. Each `search(i)` call
// returns *deltas* (relative to whatever's already been chosen before
// position i), which is what makes the memoized value reusable regardless
// of how much melds/partials had already been accumulated on the way in.
// A suit's block options depend only on its own counts, and the same suit
// shapes recur constantly (every pair / single tried by standardShanten,
// every candidate discard and draw the bots weigh), so results are kept
// across calls. Callers only read the returned arrays.
// Keys pack the counts 3 bits a rank; a shape that doesn't fit (a count
// past 7, an odd length) just isn't cached.
interface SuitShape {
  base: BlockOption[];
  // With a pair, or a single (tanki), set aside somewhere in the suit: the
  // options of every choice folded together, or null if there's none.
  pair: BlockOption[] | null;
  tanki: BlockOption[] | null;
}
const runShapes = new Map<number, SuitShape>();
const honorShapes = new Map<number, SuitShape>();
const runOptions = new Map<number, BlockOption[]>();
const honorOptions = new Map<number, BlockOption[]>();

function packCounts(counts: number[], allowRuns: boolean): number {
  if (counts.length !== (allowRuns ? 10 : 8)) return -1;
  let key = 0;
  for (let r = counts.length - 1; r >= 1; r--) {
    const c = counts[r];
    if (!(c >= 0 && c <= 7) || !Number.isInteger(c)) return -1;
    key = key * 8 + c;
  }
  return key;
}

function suitBlockOptions(counts: number[], allowRuns: boolean): BlockOption[] {
  const key = packCounts(counts, allowRuns);
  if (key < 0) return suitBlockOptionsUncached(counts, allowRuns);
  const cache = allowRuns ? runOptions : honorOptions;
  const hit = cache.get(key);
  if (hit) return hit;
  const result = suitBlockOptionsUncached(counts, allowRuns);
  if (cache.size > 200_000) cache.clear();
  cache.set(key, result);
  return result;
}

function suitShape(counts: number[], allowRuns: boolean): SuitShape {
  const key = packCounts(counts, allowRuns);
  const cache = allowRuns ? runShapes : honorShapes;
  const hit = key >= 0 ? cache.get(key) : undefined;
  if (hit) return hit;
  const set = (take: number): BlockOption[] | null => {
    const all: BlockOption[] = [];
    for (let rank = 1; rank < counts.length; rank++) {
      if (counts[rank] < take) continue;
      counts[rank] -= take;
      for (const o of suitBlockOptions(counts, allowRuns)) all.push(o);
      counts[rank] += take;
    }
    return all.length ? paretoPrune(all) : null;
  };
  const shape = { base: suitBlockOptions(counts, allowRuns), pair: set(2), tanki: set(1) };
  if (key >= 0) {
    if (cache.size > 100_000) cache.clear();
    cache.set(key, shape);
  }
  return shape;
}

function suitBlockOptionsUncached(counts: number[], allowRuns: boolean): BlockOption[] {
  const size = counts.length - 1;
  const memo = new Map<number | string, BlockOption[]>();
  const small = counts.every((c) => c >= 0 && c <= 7 && Number.isInteger(c));

  function search(from: number): BlockOption[] {
    let i = from;
    while (i <= size && counts[i] === 0) i++;
    if (i > size) return [{ melds: 0, partials: 0 }];

    // Packed 3 bits a rank behind the start (counts only drop in here).
    let key: number | string = i;
    if (small) for (let r = size; r >= i; r--) key = key * 8 + counts[r];
    else key = counts.slice(i, size + 1).join(",");
    const cached = memo.get(key);
    if (cached) return cached;

    const found: BlockOption[] = [];
    const collect = (deltaMelds: number, deltaPartials: number) => {
      for (const sub of search(i)) {
        found.push({ melds: sub.melds + deltaMelds, partials: sub.partials + deltaPartials });
      }
    };

    if (counts[i] >= 3) {
      counts[i] -= 3;
      collect(1, 0);
      counts[i] += 3;
    }
    if (counts[i] >= 2) {
      counts[i] -= 2;
      collect(0, 1);
      counts[i] += 2;
    }
    if (allowRuns) {
      if (i <= size - 2 && counts[i + 1] > 0 && counts[i + 2] > 0) {
        counts[i]--;
        counts[i + 1]--;
        counts[i + 2]--;
        collect(1, 0);
        counts[i]++;
        counts[i + 1]++;
        counts[i + 2]++;
      }
      if (i <= size - 1 && counts[i + 1] > 0) {
        counts[i]--;
        counts[i + 1]--;
        collect(0, 1);
        counts[i]++;
        counts[i + 1]++;
      }
      if (i <= size - 2 && counts[i + 2] > 0) {
        counts[i]--;
        counts[i + 2]--;
        collect(0, 1);
        counts[i]++;
        counts[i + 2]++;
      }
    }
    // Waste this single tile and move on.
    counts[i]--;
    collect(0, 0);
    counts[i]++;

    const pruned = paretoPrune(found);
    memo.set(key, pruned);
    return pruned;
  }
  return search(1);
}

// Combine each suit's independent options into the Pareto-optimal set of
// achievable (melds, partials) totals across the whole hand.
function combineBlockOptions(perSuit: BlockOption[][]): BlockOption[] {
  let combined: BlockOption[] = [{ melds: 0, partials: 0 }];
  for (const options of perSuit) combined = combineTwo(combined, options);
  return combined;
}

// paretoPrune of every sum of one option from each, without building them.
const bestByMelds: number[] = [];
function combineTwo(xs: BlockOption[], ys: BlockOption[]): BlockOption[] {
  let maxMelds = 0;
  for (const x of xs) {
    for (const y of ys) {
      const m = x.melds + y.melds;
      const p = x.partials + y.partials;
      while (maxMelds <= m) bestByMelds[maxMelds++] = -1;
      if (p > bestByMelds[m]) bestByMelds[m] = p;
    }
  }
  const out: BlockOption[] = [];
  let top = -1;
  for (let m = maxMelds - 1; m >= 0; m--) {
    if (bestByMelds[m] > top) {
      out.push({ melds: m, partials: bestByMelds[m] });
      top = bestByMelds[m];
    }
  }
  return out;
}

// Standard-shape shanten for a hand at any checkpoint size (works the same
// way isCheckpointSize/meldsForSize do for smaller practice sizes, not just
// the full 16-tile hand). Doesn't know about jokers or the special hands
// (Thirteen Orphans, Eight Pairs) - see shanten() below, which folds in
// Eight Pairs.
export function standardShanten(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED): number {
  const [m, t, b, z] = suitCounts(tiles);
  const shapes = [suitShape(m, true), suitShape(t, true), suitShape(b, true), suitShape(z, false)];

  const scoreCombos = (combos: BlockOption[], hasPair: boolean): number => {
    let best = Infinity;
    for (const { melds, partials } of combos) {
      const cappedPartials = Math.min(partials, meldsRequired - melds);
      const blocksUsed = melds + cappedPartials;
      let sh = 2 * (meldsRequired - melds) - cappedPartials - (hasPair ? 1 : 0);
      if (!hasPair && blocksUsed === meldsRequired) sh += 1; // no tiles left in reserve to start a pair
      best = Math.min(best, sh);
    }
    return best;
  };

  // Each suit's options only ever depend on that suit's own counts, so a
  // pair or tanki set aside in one suit only swaps out that suit's options -
  // and every pair (or single) in a suit is folded into one option set,
  // since shanten never gets worse with more melds or partials.
  const baseOptions = shapes.map((sh) => sh.base);
  let overallBest = scoreCombos(combineBlockOptions(baseOptions), false);

  for (let i = 0; i < shapes.length; i++) {
    const pair = shapes[i].pair;
    if (!pair) continue;
    const perSuit = baseOptions.slice();
    perSuit[i] = pair;
    overallBest = Math.min(overallBest, scoreCombos(combineBlockOptions(perSuit), true));
  }

  // Try reserving a single tile as a tanki (pair-in-progress) candidate -
  // not a complete pair yet, but enough that the "no reserve at all"
  // penalty above shouldn't apply: drawing its match completes the pair for
  // free. Without this, a lone tile left over after melds/partials (e.g.
  // 123m9m, one meld plus a tanki wait on 9m) was scored as if nothing were
  // held back at all, overstating shanten by 1 - the block search above
  // only ever considers a *complete* pair (>=2 matching), never a single.
  for (let i = 0; i < shapes.length; i++) {
    const tanki = shapes[i].tanki;
    if (!tanki) continue;
    const perSuit = baseOptions.slice();
    perSuit[i] = tanki;
    for (const { melds, partials } of combineBlockOptions(perSuit)) {
      const cappedPartials = Math.min(partials, meldsRequired - melds);
      const sh = 2 * (meldsRequired - melds) - cappedPartials; // no -1 (pair isn't complete), no +1 (a tile IS held back)
      overallBest = Math.min(overallBest, sh);
    }
  }

  return overallBest;
}

// Eight Pairs shanten: 8 - (number of "pair units", where a kind with 2
// copies is 1 unit and a kind with all 4 is 2 units) - minus 1 more if some
// kind already has exactly a 3rd copy in hand, the same "-1 for an already-
// satisfied completion condition" bonus standardShanten and
// sixteenUnrelatedShanten both apply. Without it, a genuinely complete hand
// (7 pairs + 1 triple, pairUnits=8 with one kind at count 3) scored the same
// 8-8=0 as a merely-tenpai one (8 clean pairs, pairUnits=8, no kind past 2) -
// both need to be distinguishable as -1 vs 0.
function eightPairsShanten(tiles: Tile[], kc: Uint8Array | null = kindCounts(tiles)): number {
  const counts = kc ?? countAll(tiles).values();
  let pairUnits = 0;
  let hasSpare = false;
  let hasPlainPair = false;
  for (const c of counts) {
    pairUnits += Math.floor(c / 2);
    // Only a kind held three times is the spare: all four are two pairs
    // already, and can't also be the triplet (1111 + 7 pairs + 2 singles
    // isn't ready - it read as ready, and was declared 叮).
    if (c === 3) hasSpare = true;
    if (c === 2) hasPlainPair = true;
  }
  const away = 8 - pairUnits - (hasSpare ? 1 : 0);
  // Eight pairs and no triplet waits for a third of one of them - of a kind
  // held twice. Eight pairs all made of fours (1111 2222 3333 4444) has no
  // such kind: nothing to wait for, so one more exchange away, not ready.
  // (Of a hand between turns. With the tile just drawn - 17 - it is ready:
  // a throw from one of the fours leaves a triplet, six pairs and the tile
  // drawn, waiting for its pair.)
  return away === 0 && !hasSpare && !hasPlainPair && tiles.length !== COMPLETE_SIZE ? 1 : away;
}

interface UnrelatedDpState {
  units: number;
  // Whether some selection achieving `units` also keeps a spare duplicate of
  // one of its ranks - the pair can then come "for free" from tiles already
  // in hand, rather than needing a 17th tile, unlocking a single-tile wait
  // one slot earlier (see sixteenUnrelatedShanten).
  hasPair: boolean;
}

// Best (units, hasPair) achievable for one numbered suit's rank counts, such
// that every selected pair of ranks is at least 3 apart - a DP over rank,
// capped at 3 selected ranks (see unrelatedRanksOk for why 3 is the ceiling
// in 1-9).
//
// Counted against the suit's possible finished threes (UNRELATED_THREES), not
// just "the most held ranks 3 apart": 3 and 7 are 3 apart, but no third rank
// is 3 from both, so they're one rank of a finished three plus one to swap -
// 1 unit toward it, not 2 (which read `37m 147t 147b` + the honours as ready,
// with nothing to wait for).
const UNRELATED_THREES: [number, number, number][] = [];
for (let a = 1; a <= 9; a++) for (let b = a + 3; b <= 9; b++) for (let c = b + 3; c <= 9; c++) UNRELATED_THREES.push([a, b, c]);

function maxUnrelatedWithPair(counts: number[]): UnrelatedDpState {
  let best: UnrelatedDpState = { units: 0, hasPair: false };
  for (const three of UNRELATED_THREES) {
    let units = 0;
    let hasPair = false;
    for (const r of three) {
      if (counts[r] > 0) units++;
      if (counts[r] >= 2) hasPair = true;
    }
    if (units > best.units) best = { units, hasPair };
    else if (units === best.units && hasPair) best = { units, hasPair: true };
  }
  return best;
}

// Sixteen Unrelated Tiles shanten: the target shape has 16 "slots" - all 7
// honors, plus 3 mutually-unrelated ranks in each of m/t/s - so shanten
// counts how many of those 16 slots still need a discard+draw exchange to
// fill, minus 1 more if a spare duplicate already in hand can serve as the
// pair without needing a dedicated 17th tile. Only meaningful at the full
// 16-tile hand size, matching the special hand itself.
function sixteenUnrelatedShanten(tiles: Tile[]): number {
  const [m, t, b, zCounts] = suitCounts(tiles);
  const mState = maxUnrelatedWithPair(m);
  const tState = maxUnrelatedWithPair(t);
  const bState = maxUnrelatedWithPair(b);

  let honorUnits = 0;
  let honorHasPair = false;
  for (let r = 1; r <= 7; r++) {
    if (zCounts[r] > 0) {
      honorUnits++;
      if (zCounts[r] >= 2) honorHasPair = true;
    }
  }

  const units = mState.units + tState.units + bState.units + honorUnits;
  const hasPair = mState.hasPair || tState.hasPair || bState.hasPair || honorHasPair;
  return 16 - units - (hasPair ? 1 : 0);
}

// Overall shanten: the best of the standard shape, Eight Pairs, and Sixteen
// Unrelated Tiles. Doesn't account for jokers (callers should check for
// those separately). Thirteen Orphans (its extra meld makes its distance
// awkward to count) is exact where it matters - complete, and ready - and
// not counted further out. `routes` picks the special hands counted from any
// distance (bots choose theirs: see specialRoutes in bots.ts).
export interface SpecialRoutes {
  sixteen: boolean;
  pairs: boolean;
  orphans: boolean;
}
const USUAL_ROUTES: SpecialRoutes = { sixteen: true, pairs: true, orphans: false };

export function shanten(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED, routes: SpecialRoutes = USUAL_ROUTES): number {
  let best = standardShanten(tiles, meldsRequired);
  if (meldsRequired === MELDS_REQUIRED) {
    const kc = kindCounts(tiles);
    if (routes.pairs) best = Math.min(best, eightPairsShanten(tiles, kc));
    if (routes.sixteen) best = Math.min(best, sixteenUnrelatedShanten(tiles));
    if (routes.orphans && kc) best = Math.min(best, orphansShanten(kc));
    // (Ready or complete by it needs at least 12 of the 13 orphans in hand.)
    if (kc) {
      let orphans = 0;
      for (const k of ORPHAN_INDEXES) if (kc[k]) orphans++;
      if (orphans >= 12) {
        if (best > -1 && tiles.length === COMPLETE_SIZE && orphansFromCounts(kc)) best = -1;
        else if (best > 0 && tiles.length === COMPLETE_SIZE - 1 && orphansWithAnyDraw(kc)) best = 0;
        // (With the tile just drawn: ready if some throw leaves it ready.)
        else if (best > 0 && tiles.length === COMPLETE_SIZE) {
          for (let k = 0; k < KINDS && best > 0; k++) {
            if (!kc[k]) continue;
            kc[k]--;
            if (orphansWithAnyDraw(kc)) best = 0;
            kc[k]++;
          }
        }
      }
      return best;
    }
    const orphans = new Set(tiles.filter((t) => t.suit === "z" || t.rank === 1 || t.rank === 9).map(tileKey)).size;
    if (orphans >= 12) {
      if (best > -1 && tiles.length === COMPLETE_SIZE && isThirteenOrphansComplete(tiles)) best = -1;
      else if (best > 0 && tiles.length === COMPLETE_SIZE - 1 && allTileKinds().some((t) => isThirteenOrphansComplete([...tiles, t]))) best = 0;
      else if (best > 0 && tiles.length === COMPLETE_SIZE && tiles.some((_, i) => allTileKinds().some((t) => isThirteenOrphansComplete([...tiles.filter((_, j) => j !== i), t])))) best = 0;
    }
  }
  return best;
}

// Thirteen Orphans from any distance, in the same units as shanten: one of
// each orphan, then the best of the spare tiles toward the pair (a second of
// any orphan) and the meld.
function orphansShanten(kc: Uint8Array): number {
  const spare = kc.slice();
  let held = 0;
  for (const k of ORPHAN_INDEXES) {
    if (!spare[k]) continue;
    held++;
    spare[k]--;
  }
  const towardMeld = () => {
    let best = 0;
    for (let k = 0; k < KINDS; k++) best = Math.max(best, Math.min(3, spare[k]));
    for (const base of [0, 9, 18]) for (let r = 0; r < 7; r++) best = Math.max(best, (spare[base + r] ? 1 : 0) + (spare[base + r + 1] ? 1 : 0) + (spare[base + r + 2] ? 1 : 0));
    return best;
  };
  let used = towardMeld();
  for (const k of ORPHAN_INDEXES) {
    if (!spare[k]) continue;
    spare[k]--;
    used = Math.max(used, 1 + towardMeld());
    spare[k]++;
  }
  return 16 - held - used;
}

// How far a hand is from each special hand (0: ready, -1: complete).
export function specialDistances(tiles: Tile[]): { sixteen: number; pairs: number; orphans: number } {
  const kc = kindCounts(tiles);
  return { sixteen: sixteenUnrelatedShanten(tiles), pairs: eightPairsShanten(tiles, kc), orphans: kc ? orphansShanten(kc) : Infinity };
}

// Does some drawn kind make it Thirteen Orphans? Counts restored on return.
function orphansWithAnyDraw(kc: Uint8Array): boolean {
  for (let k = 0; k < KINDS; k++) {
    kc[k]++;
    const ok = orphansFromCounts(kc);
    kc[k]--;
    if (ok) return true;
  }
  return false;
}

// For a hand one tile short of meldsRequired melds + a pair (length
// meldsRequired * 3 + 1), returns every tile kind that completes it.
export function getWaits(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED): Tile[] {
  if (tiles.length !== meldsRequired * 3 + 1) return [];

  const waits: Tile[] = [];
  const kc = kindCounts(tiles);
  if (!kc) {
    for (const candidate of allTileKinds()) {
      if (tileCount(tiles, candidate) >= 4) continue; // all 4 copies already used, can't draw a 5th
      if (isCompleteHand([...tiles, candidate], meldsRequired)) {
        waits.push(candidate);
      }
    }
    return waits;
  }

  // Counted once, each candidate added and taken back in place.
  const [m, t, b, z] = suitCounts(tiles);
  const suitsData = [
    { counts: m, allowRuns: true },
    { counts: t, allowRuns: true },
    { counts: b, allowRuns: true },
    { counts: z, allowRuns: false },
  ];
  const special = meldsRequired === MELDS_REQUIRED;
  for (const candidate of allTileKinds()) {
    const k = kindIndex(candidate);
    if (kc[k] >= 4) continue; // all 4 copies already used, can't draw a 5th
    const suit = suitsData[k < 27 ? Math.floor(k / 9) : 3].counts;
    kc[k]++;
    suit[candidate.rank]++;
    if ((special && specialFromCounts(kc)) || standardComplete(suitsData)) waits.push(candidate);
    kc[k]--;
    suit[candidate.rank]--;
  }
  return waits;
}

// Joker support: a joker tile can stand in for any of the 34 real tile
// kinds. Rather than brute-forcing which real tile each joker becomes (kept
// below, but only as a bounded fallback for special-hand detection), treat
// joker count as a shared wildcard budget spent during the ordinary
// meld/pair search - this makes wait-finding O(34 candidate draws x a
// small bounded search), independent of how many jokers are in the hand.

interface JokerSuitData {
  suit: Suit;
  counts: number[];
  allowRuns: boolean;
}

// A hard ceiling on recursive search steps, shared across one
// getWaitsWithJokers call, as a defensive guard against any pathological
// hand shape. Benchmarked well under 1000 steps for realistic 16-tile
// hands, so this should never actually trigger.
const JOKER_SEARCH_STEP_LIMIT = 300_000;

// Tries to fully decompose `suitsData` (from suitIndex onward) into exactly
// `meldsRemaining` melds, spending from the shared `jokers` budget to pad
// any shortfall. Runs are tried anchored at each of their 3 possible
// positions relative to the lowest available real rank (start/mid/end) -
// once lower ranks are drained to 0, a joker can fill in below a real tile,
// so only trying "i as the low member" would miss valid decompositions.
// On success, pushes the resolved tile for every joker spent onto
// `resolved` (excess jokers beyond what's structurally needed become
// pure-joker melds, given a placeholder value since any works).
function decomposeMeldsWithJokers(
  suitsData: JokerSuitData[],
  suitIndex: number,
  meldsRemaining: number,
  jokers: number,
  resolved: Tile[],
  steps: { count: number }
): boolean {
  steps.count++;
  if (steps.count > JOKER_SEARCH_STEP_LIMIT) return false;

  if (suitIndex === suitsData.length) {
    if (jokers !== meldsRemaining * 3) return false;
    for (let k = 0; k < meldsRemaining; k++) {
      resolved.push({ suit: "m", rank: 1 }, { suit: "m", rank: 1 }, { suit: "m", rank: 1 });
    }
    return true;
  }

  const sd = suitsData[suitIndex];
  const counts = sd.counts;
  let i = 1;
  while (i < counts.length && counts[i] === 0) i++;
  if (i >= counts.length) {
    return decomposeMeldsWithJokers(suitsData, suitIndex + 1, meldsRemaining, jokers, resolved, steps);
  }
  if (meldsRemaining <= 0) return false;

  // Triplet at i.
  const tripletCost = Math.max(0, 3 - counts[i]);
  if (tripletCost <= jokers) {
    const used = Math.min(counts[i], 3);
    counts[i] -= used;
    for (let k = 0; k < tripletCost; k++) resolved.push({ suit: sd.suit, rank: i });
    if (decomposeMeldsWithJokers(suitsData, suitIndex, meldsRemaining - 1, jokers - tripletCost, resolved, steps)) {
      counts[i] += used;
      return true;
    }
    for (let k = 0; k < tripletCost; k++) resolved.pop();
    counts[i] += used;
  }

  // Runs containing i, anchored with i as the low/mid/high member.
  if (sd.allowRuns) {
    const patterns: [number, number, number][] = [
      [i, i + 1, i + 2],
      [i - 1, i, i + 1],
      [i - 2, i - 1, i],
    ];
    for (const pattern of patterns) {
      const [a, , c] = pattern;
      if (a < 1 || c >= counts.length) continue;
      let cost = 0;
      for (const r of pattern) if (counts[r] === 0) cost++;
      if (cost > jokers) continue;
      const usedReal = pattern.map((r) => (counts[r] > 0 ? 1 : 0));
      for (let k = 0; k < 3; k++) {
        counts[pattern[k]] -= usedReal[k];
        if (usedReal[k] === 0) resolved.push({ suit: sd.suit, rank: pattern[k] });
      }
      if (decomposeMeldsWithJokers(suitsData, suitIndex, meldsRemaining - 1, jokers - cost, resolved, steps)) {
        for (let k = 0; k < 3; k++) counts[pattern[k]] += usedReal[k];
        return true;
      }
      for (let k = 0; k < 3; k++) {
        if (usedReal[k] === 0) resolved.pop();
        counts[pattern[k]] += usedReal[k];
      }
    }
  }

  return false;
}

// Joker-aware standard-shape completeness check for `nonJokerTiles` (no
// joker suit) plus `jokerCount` wildcards, decomposed into `meldsRequired`
// melds + 1 pair. Returns a valid resolution for the jokers if possible
// (one example among possibly several), or null if impossible or the
// shared step budget ran out.
function resolveStandardWithJokers(
  nonJokerTiles: Tile[],
  jokerCount: number,
  meldsRequired: number,
  steps: { count: number }
): Tile[] | null {
  if (nonJokerTiles.length + jokerCount !== meldsRequired * 3 + 2) return null;

  const suitsData: JokerSuitData[] = [
    { suit: "m", counts: countsForSuit(nonJokerTiles, "m", 9), allowRuns: true },
    { suit: "t", counts: countsForSuit(nonJokerTiles, "t", 9), allowRuns: true },
    { suit: "b", counts: countsForSuit(nonJokerTiles, "b", 9), allowRuns: true },
    { suit: "z", counts: countsForSuit(nonJokerTiles, "z", 7), allowRuns: false },
  ];

  for (const sd of suitsData) {
    for (let r = 1; r < sd.counts.length; r++) {
      if (sd.counts[r] === 0) continue;
      const used = Math.min(sd.counts[r], 2);
      const cost = 2 - used;
      if (cost > jokerCount) continue;
      sd.counts[r] -= used;
      const resolved: Tile[] = [];
      for (let k = 0; k < cost; k++) resolved.push({ suit: sd.suit, rank: r });
      const ok = decomposeMeldsWithJokers(suitsData, 0, meldsRequired, jokerCount - cost, resolved, steps);
      sd.counts[r] += used;
      if (ok) return resolved;
      if (steps.count > JOKER_SEARCH_STEP_LIMIT) return null;
    }
  }

  // Pure-joker pair (no real anchor at all).
  if (jokerCount >= 2) {
    const resolved: Tile[] = [
      { suit: "m", rank: 1 },
      { suit: "m", rank: 1 },
    ];
    if (decomposeMeldsWithJokers(suitsData, 0, meldsRequired, jokerCount - 2, resolved, steps)) {
      return resolved;
    }
  }

  return null;
}

// C(n + k - 1, k), the number of multisets of size k drawn from n kinds.
function combinationsWithRepetition(n: number, k: number): number {
  let result = 1;
  for (let i = 0; i < k; i++) {
    result = (result * (n + k - 1 - i)) / (i + 1);
  }
  return result;
}

// Every distinct multiset of `count` real tiles that could substitute for
// that many jokers, respecting the 4-copies-per-kind cap against whatever
// non-joker tiles are already present (`baseCounts`). Returns null if the
// number of combinations would exceed `cap`. Kept as a bounded fallback for
// special-hand detection (Thirteen Orphans, Eight Pairs), which the fast
// wildcard search above doesn't know about.
function jokerSubstitutions(count: number, baseCounts: Map<string, number>, cap: number): Tile[][] | null {
  if (count === 0) return [[]];
  const kinds = allTileKinds();
  const results: Tile[][] = [];
  let overflowed = false;

  function backtrack(startIndex: number, remaining: number, current: Tile[]) {
    if (overflowed) return;
    if (remaining === 0) {
      results.push([...current]);
      if (results.length > cap) overflowed = true;
      return;
    }
    for (let i = startIndex; i < kinds.length && !overflowed; i++) {
      const kind = kinds[i];
      const key = tileKey(kind);
      const alreadyUsed = (baseCounts.get(key) ?? 0) + current.filter((t) => tileKey(t) === key).length;
      if (alreadyUsed >= 4) continue;
      current.push(kind);
      backtrack(i, remaining - 1, current); // same start index -> combinations, not permutations
      current.pop();
    }
  }

  backtrack(0, count, []);
  return overflowed ? null : results;
}

// Special hands are only checked with jokers when there are few enough that
// the combinatorial fallback stays cheap (benchmarked: 4 jokers is ~66,045
// combinations, well under a second).
const SPECIAL_HAND_JOKER_LIMIT = 4;
export const MAX_JOKER_COMBINATIONS = 100_000;

export interface JokerWaitResult {
  wait: Tile;
  // What each joker resolves to for this particular wait (empty if the hand
  // has no jokers). One valid assignment among possibly several.
  jokers: Tile[];
}

export type JokerWaitsOutcome =
  | { overflowed: false; results: JokerWaitResult[] }
  | { overflowed: true; estimatedCombinations: number };

// Is `waitCount` waits every kind `held` could still be waiting on - "any tile
// completes this hand"? A kind the hand already holds all 4 of can never be a
// wait (there's no 5th copy), so it's every other kind, not always all 34.
// Jokers in `held` aren't copies of any kind.
export function isUniversalWait(waitCount: number, held: Tile[]): boolean {
  if (waitCount === 0) return false;
  return waitCount >= allTileKinds().filter((k) => tileCount(held, k) < 4).length;
}

// Joker-aware version of getWaits. Behaves exactly like getWaits when there
// are no jokers; otherwise combines the fast wildcard-decomposition search
// (standard N-melds + pair shape, any joker count) with a small bounded
// brute-force fallback that also catches special hands (Thirteen Orphans,
// Eight Pairs) when there are few enough jokers for that to be cheap.
export function getWaitsWithJokers(
  tiles: Tile[],
  meldsRequired: number = MELDS_REQUIRED
): JokerWaitsOutcome {
  const jokerCount = tiles.filter((t) => t.suit === "j").length;
  if (jokerCount === 0) {
    return { overflowed: false, results: getWaits(tiles, meldsRequired).map((wait) => ({ wait, jokers: [] })) };
  }

  const nonJokers = tiles.filter((t) => t.suit !== "j");
  const found = new Map<string, Tile[]>();
  const steps = { count: 0 };
  let overflowed = false;

  for (const candidate of allTileKinds()) {
    if (tileCount(nonJokers, candidate) >= 4) continue;
    if (steps.count > JOKER_SEARCH_STEP_LIMIT) {
      overflowed = true;
      break;
    }
    const resolution = resolveStandardWithJokers([...nonJokers, candidate], jokerCount, meldsRequired, steps);
    if (resolution) found.set(tileKey(candidate), resolution);
  }

  if (!overflowed && jokerCount <= SPECIAL_HAND_JOKER_LIMIT) {
    const baseCounts = countAll(nonJokers);
    const substitutions = jokerSubstitutions(jokerCount, baseCounts, MAX_JOKER_COMBINATIONS);
    if (substitutions !== null) {
      for (const substitution of substitutions) {
        const concreteHand = [...nonJokers, ...substitution];
        for (const wait of getWaits(concreteHand, meldsRequired)) {
          const key = tileKey(wait);
          if (!found.has(key)) found.set(key, substitution);
        }
      }
    }
  }

  if (overflowed) {
    const estimate = combinationsWithRepetition(allTileKinds().length, jokerCount);
    return { overflowed: true, estimatedCombinations: estimate };
  }

  const results = Array.from(found.entries()).map(([key, jokers]) => ({
    wait: allTileKinds().find((t) => tileKey(t) === key)!,
    jokers,
  }));
  return { overflowed: false, results };
}

export interface DiscardOption {
  discard: Tile;
  draws: Tile[];
}

function uniqueTileKinds(tiles: Tile[]): Tile[] {
  const seen = new Set<string>();
  const unique: Tile[] = [];
  for (const t of tiles) {
    const key = tileKey(t);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(t);
    }
  }
  return unique;
}

// True remaining copies of `candidate` available to draw after discarding
// `discard` from a hand: 4 minus what's visible in `hand` (the post-discard
// hand), minus 1 more if `candidate` is the same kind as `discard`. Unlike
// other players' hands (genuinely unknown, hence the plain "4 minus what's
// in your hand" convention used elsewhere), a tile you just discarded
// yourself is *certainly* unavailable - it's sitting right there in the
// discard pile. Without this, a discard that shares a kind with a draw or
// resulting wait undercounts how many of it are actually used up, and in
// the extreme case (discarding your last copy after already holding the
// other 3) can show a draw as available when all 4 are already spoken for.
// `seen` is any further tiles known to be gone from the live pool but not in
// `hand` - in practice a player's own discard pile. Passing it makes counts
// reflect what's genuinely still drawable, not just "4 minus what I hold".
function remainingCopies(hand: Tile[], discard: Tile, candidate: Tile, seen: Tile[] = []): number {
  const discardedCopy = discard.suit === candidate.suit && discard.rank === candidate.rank ? 1 : 0;
  return 4 - tileCount(hand, candidate) - discardedCopy - tileCount(seen, candidate);
}

// For a hand at a checkpoint size (meldsRequired * 3 + 1), and assuming it is
// NOT already tenpai, finds every (discard, resulting useful draws) pair:
// for each distinct tile you could discard, which tiles - once drawn - bring
// the hand back to that size and into tenpai. Options are sorted by number
// of useful draws, most first.
export function analyzeDiscards(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED): DiscardOption[] {
  const size = meldsRequired * 3 + 1;
  if (tiles.length !== size) return [];

  const options: DiscardOption[] = [];
  for (const discard of uniqueTileKinds(tiles)) {
    const discardIndex = tiles.findIndex((t) => t.suit === discard.suit && t.rank === discard.rank);
    const remaining = [...tiles.slice(0, discardIndex), ...tiles.slice(discardIndex + 1)];

    const draws: Tile[] = [];
    for (const candidate of allTileKinds()) {
      if (remainingCopies(remaining, discard, candidate) <= 0) continue;
      const redrawn = [...remaining, candidate];
      if (getWaits(redrawn, meldsRequired).length > 0) {
        draws.push(candidate);
      }
    }
    options.push({ discard, draws });
  }

  return options.sort((a, b) => b.draws.length - a.draws.length);
}

export interface DiscardDrawDetail {
  // A tile that, once drawn after this discard, brings the hand to tenpai.
  draw: Tile;
  // How many copies of `draw` are left to draw (4 minus copies already visible in hand).
  drawRemaining: number;
  // The wait the hand ends up with after drawing `draw`.
  resultingWaits: Tile[];
  // Total remaining copies across all of `resultingWaits` (the "waits count" total).
  resultingWaitsTotal: number;
}

// --- Discard-probability model ------------------------------------------------
//
// Both discard blocks (analyzeDiscardEfficiency and analyzeDiscardChoices) rate
// a discard with the same two-phase model over the next EFFICIENCY_HORIZON
// self-draws:
//
//   phase 1 (not yet tenpai): each draw advances the hand to tenpai with
//     probability a = acceptance / U, where `acceptance` is the total live
//     copies of tiles that do so and U is the count of tiles unseen from this
//     player's view (TOTAL_TILES minus the tiles held).
//   phase 2 (tenpai): each draw self-draws the win with probability
//     q = waitTotal / U.
//
// P(win within H draws) sums, over the turn t at which phase 1 completes via a
// particular entry tile, the geometric chance of still being in phase 1 at t
// times the chance phase 2 then wins within the remaining H - t draws. Entry
// tiles are kept separate because the wait each leads to - hence q - differs.
//
// Simplifications, consistent with the rest of this file:
//  - drawing a non-advancing tile is taken to leave `acceptance` unchanged;
//  - draws that only improve wait shape (without advancing shanten) are ignored;
//  - wins are self-draw only - there is no opponent / discard-pile model, so the
//    absolute numbers read low and are meant for ranking, not as table odds.

// P(at least one of `waitTotal` live tiles is drawn within `horizon` draws out
// of `unseen` unseen tiles).
function drawWithinHorizon(waitTotal: number, unseen: number, horizon: number): number {
  if (waitTotal <= 0 || unseen <= 0) return 0;
  const missOne = Math.max(0, 1 - waitTotal / unseen);
  return 1 - missOne ** horizon;
}

interface ShapeProbability {
  tenpaiProbability: number;
  winProbability: number;
  acceptance: number;
}

// One entry tile of a 1-shanten shape: `copies` live copies advance the hand to
// tenpai, landing on a wait worth `waitTotal` live tiles.
interface TenpaiEntry {
  copies: number;
  waitTotal: number;
}

// Two-phase tenpai/win probability for a hand that still needs exactly one
// advancing draw (1-shanten), given its entry tiles. See the model comment above.
function shapeProbabilityFromEntries(
  entries: TenpaiEntry[],
  unseen: number,
  horizon: number
): ShapeProbability {
  const acceptance = entries.reduce((sum, e) => sum + e.copies, 0);
  if (acceptance <= 0 || unseen <= 0) {
    return { tenpaiProbability: 0, winProbability: 0, acceptance: 0 };
  }
  const a = acceptance / unseen;
  const stayPhase1 = Math.max(0, 1 - a);

  let winProbability = 0;
  for (const entry of entries) {
    const enterOnDraw = entry.copies / unseen;
    const q = Math.min(1, Math.max(0, entry.waitTotal / unseen));
    for (let t = 1; t <= horizon - 1; t++) {
      const drawsLeft = horizon - t;
      winProbability += stayPhase1 ** (t - 1) * enterOnDraw * (1 - (1 - q) ** drawsLeft);
    }
  }

  return { tenpaiProbability: 1 - stayPhase1 ** horizon, winProbability, acceptance };
}

export interface DiscardEfficiency {
  discard: Tile;
  draws: DiscardDrawDetail[];
  // P(win within EFFICIENCY_HORIZON self-draws) via the two-phase model in the
  // "Discard-probability model" comment above. Options are sorted by this, best
  // first. Self-draw only, no opponent model - a ranking signal, not table odds.
  // Jokers unsupported (matches analyzeDiscards).
  winProbability: number;
  // P(this discard's hand reaches tenpai within EFFICIENCY_HORIZON draws).
  tenpaiProbability: number;
  // Ukeire: total live copies of tiles that bring the post-discard hand to tenpai.
  acceptance: number;
}

// Like analyzeDiscards, but for each useful draw also looks one step further:
// the remaining count of that draw tile, and the wait (plus its own remaining
// count) the hand would have once that tile is drawn. Each option also carries
// two-phase tenpai/win probabilities over EFFICIENCY_HORIZON draws (see the
// "Discard-probability model" comment). Options are sorted by winProbability,
// most likely to win first.
// (`shape`: a style's own waits - JP's 七対子 and 国士 - in place of HKTW's.)
export function analyzeDiscardEfficiency(tiles: Tile[], meldsRequired: number = MELDS_REQUIRED, shape?: HandShape): DiscardEfficiency[] {
  const size = meldsRequired * 3 + 1;
  if (tiles.length !== size) return [];
  const unseen = TOTAL_TILES - size;

  const options: DiscardEfficiency[] = [];
  for (const discard of uniqueTileKinds(tiles)) {
    const discardIndex = tiles.findIndex((t) => t.suit === discard.suit && t.rank === discard.rank);
    const remaining = [...tiles.slice(0, discardIndex), ...tiles.slice(discardIndex + 1)];

    const draws: DiscardDrawDetail[] = [];
    const entries: TenpaiEntry[] = [];
    for (const candidate of allTileKinds()) {
      const drawRemaining = remainingCopies(remaining, discard, candidate);
      if (drawRemaining <= 0) continue;
      const redrawn = [...remaining, candidate];
      const resultingWaits = (shape ? shape.waits(redrawn, meldsRequired) : getWaits(redrawn, meldsRequired)).filter((w) => remainingCopies(redrawn, discard, w) > 0);
      if (resultingWaits.length === 0) continue;

      const resultingWaitsTotal = resultingWaits.reduce((sum, w) => sum + remainingCopies(redrawn, discard, w), 0);
      draws.push({ draw: candidate, drawRemaining, resultingWaits, resultingWaitsTotal });
      entries.push({ copies: drawRemaining, waitTotal: resultingWaitsTotal });
    }

    const { winProbability, tenpaiProbability, acceptance } = shapeProbabilityFromEntries(
      entries,
      unseen,
      EFFICIENCY_HORIZON
    );
    draws.sort((a, b) => b.drawRemaining * b.resultingWaitsTotal - a.drawRemaining * a.resultingWaitsTotal);
    options.push({ discard, draws, winProbability, tenpaiProbability, acceptance });
  }

  return options.sort(
    (a, b) =>
      b.winProbability - a.winProbability ||
      b.acceptance - a.acceptance ||
      tileKey(a.discard).localeCompare(tileKey(b.discard))
  );
}

export interface DrawCount {
  draw: Tile;
  // Remaining copies of `draw` (4 minus copies already in the hand it's
  // being evaluated against).
  remaining: number;
}

export interface DiscardChoice {
  discard: Tile;
  // Shanten of the hand that results from this discard (0 = tenpai).
  resultingShanten: number;
  // Non-empty only when resultingShanten is 0 - the tiles that win.
  waits: Tile[];
  // Total remaining copies across `waits` (the "waits count" total); 0 when
  // resultingShanten is not 0.
  waitsTotal: number;
  // Non-empty only when resultingShanten is > 0 - tiles that, once drawn,
  // let some follow-up discard reduce shanten further (not necessarily all
  // the way to tenpai).
  improvingDraws: DrawCount[];
  // Total remaining copies across `improvingDraws`; 0 when resultingShanten
  // is 0 (waitsTotal covers that case instead).
  improvingDrawsTotal: number;
  // Same total, but excluding any draw that matches the discarded tile's
  // own kind - those only help via a different follow-up discard than the
  // one just made, not a "clean" improvement, so this is the more
  // conservative number to act on.
  improvingDrawsTotalExcludingRedraw: number;
  // P(this discard's resulting hand reaches tenpai within EFFICIENCY_HORIZON
  // self-draws): 1 when resultingShanten is 0, a two-phase estimate when it is
  // 1 (see the "Discard-probability model" comment), and 0 for 2+ (not
  // modelled - the UI shows a bare shanten badge there).
  tenpaiProbability: number;
  // P(the resulting hand self-draws its winning tile within EFFICIENCY_HORIZON
  // draws). Ranking signal only - self-draw wins, no opponent model. 0 for 2+
  // shanten.
  winProbability: number;
  // Live copies of tiles that immediately advance the resulting hand toward
  // tenpai (the redraw of the just-discarded kind excluded, matching
  // improvingDrawsTotalExcludingRedraw). 0 when already tenpai or 2+ shanten.
  acceptance: number;
}

export interface DiscardChoicesOutcome {
  // True when the hand is already a complete winning hand - discarding any
  // tile below breaks that win, rather than being required to reach one.
  alreadyComplete: boolean;
  // One entry per discardable tile kind, sorted by resultingShanten
  // ascending (tenpai first, then closest-to-tenpai), then by winProbability
  // descending within a tier. Computed even when alreadyComplete, so a player
  // can see what breaking the win to fish for something else would look like.
  choices: DiscardChoice[];
}

function sortedHandKey(tiles: Tile[]): string {
  return tiles.map(tileKey).sort().join(",");
}

// getWaits memoized by hand contents - the discard-analysis functions call it
// on heavily overlapping sub-hands (every follow-up discard of every improving
// draw), so caching by multiset key pays off. Bounded, cleared wholesale when
// it grows past a session-scale cap.
const getWaitsMemo = new Map<string, Tile[]>();
function getWaitsCached(tiles: Tile[], meldsRequired: number): Tile[] {
  const key = `${meldsRequired}|${sortedHandKey(tiles)}`;
  const cached = getWaitsMemo.get(key);
  if (cached !== undefined) return cached;
  const waits = getWaits(tiles, meldsRequired);
  if (getWaitsMemo.size > 20000) getWaitsMemo.clear();
  getWaitsMemo.set(key, waits);
  return waits;
}

// For a (meldsRequired*3+2)-tile hand that is shanten 0, the fattest wait total
// any single follow-up discard can leave - i.e. how good the tenpai you land in
// after this draw can be with best play. `pileDiscard` is the tile already gone
// to the pile this turn, threaded through to remainingCopies. Memoized: the
// resultingShanten===1 branch of analyzeDiscardChoices calls this across every
// improving draw.
const bestWaitTotalMemo = new Map<string, number>();

/**
 * A style's own hand shape (HK: 十三么 / 七對子 at 13-14 tiles) for the
 * discard analysis; without one, this module's (HKTW's). `id` tells its
 * memos apart: the style and its rules.
 */
export interface HandShape {
  id: string;
  isComplete(tiles: Tile[], meldsRequired: number): boolean;
  shanten(tiles: Tile[], meldsRequired: number): number;
  waits(tiles: Tile[], meldsRequired: number): Tile[];
}

export function bestWaitTotalAfterDiscard(
  hand: Tile[],
  pileDiscard: Tile,
  meldsRequired: number,
  seen: Tile[] = [],
  shape?: HandShape
): number {
  const key = `${shape ? shape.id + "|" : ""}${meldsRequired}|${tileKey(pileDiscard)}|${sortedHandKey(hand)}|${sortedHandKey(seen)}`;
  const cached = bestWaitTotalMemo.get(key);
  if (cached !== undefined) return cached;

  let best = 0;
  for (const follow of uniqueTileKinds(hand)) {
    const idx = hand.findIndex((t) => t.suit === follow.suit && t.rank === follow.rank);
    const rest = [...hand.slice(0, idx), ...hand.slice(idx + 1)];
    // Live copies are counted against `hand`, not `rest`: the follow-up
    // discard is gone too, so a wait of the same kind has one fewer to draw.
    const waits = (shape ? shape.waits(rest, meldsRequired) : getWaitsCached(rest, meldsRequired)).filter((w) => remainingCopies(hand, pileDiscard, w, seen) > 0);
    if (waits.length === 0) continue;
    const total = waits.reduce((sum, w) => sum + remainingCopies(hand, pileDiscard, w, seen), 0);
    if (total > best) best = total;
  }

  if (bestWaitTotalMemo.size > 20000) bestWaitTotalMemo.clear();
  bestWaitTotalMemo.set(key, best);
  return best;
}

// For a hand at a checkpoint (meldsRequired * 3 + 1) with shanten
// `currentShanten`, finds every tile kind that - if drawn - lets some
// follow-up discard bring shanten below `currentShanten`. Generalizes
// analyzeDiscards' "does this draw reach tenpai" check to any shanten
// level, not just the step immediately before tenpai.
//
// Computing shanten() directly on the resulting (meldsRequired*3+2)-tile
// hand, with no discard applied at all, turns out to already equal the best
// shanten achievable via *any* single discard - the block search's "waste
// this tile" fallback already explores leaving one tile unused, so it's
// discarding in every way but name. Verified against a brute-force "try
// every discard" reference across thousands of random hands (including
// meldsRequired=5 specifically, to cover Eight Pairs/Sixteen Unrelated).
// This turns what would be an O(draws x discards) search into O(draws).
function usefulDraws(
  tiles: Tile[],
  discard: Tile,
  meldsRequired: number,
  currentShanten: number,
  seen: Tile[] = [],
  shape?: HandShape
): DrawCount[] {
  const results: DrawCount[] = [];

  for (const candidate of allTileKinds()) {
    const remainingCount = remainingCopies(tiles, discard, candidate, seen);
    if (remainingCount <= 0) continue;
    const withDraw = [...tiles, candidate];
    if ((shape ? shape.shanten(withDraw, meldsRequired) : shanten(withDraw, meldsRequired)) < currentShanten) {
      results.push({ draw: candidate, remaining: remainingCount });
    }
  }

  return results;
}

// For a hand one tile past a checkpoint (meldsRequired * 3 + 2 - what you
// hold right after drawing, before discarding), figures out whether it's
// already a complete winning hand, and what discarding each distinct tile
// kind leaves you with: tenpai (with its waits), or a shanten value plus
// which draws would improve it further. Computed even when already
// complete, since a player may want to see what breaking the win looks
// like. Doesn't account for jokers (matches analyzeDiscards).
//
// `seen` is extra tiles known to be out of the live pool but not in `tiles` -
// a player's own discard pile. It shrinks the drawable count for every wait,
// improving draw, and the unseen-tile denominator, so the probabilities track
// what's actually still available rather than assuming a fresh wall.
//
// `horizon` is how many future draws the tenpai/win probabilities look ahead
// over. Defaults to EFFICIENCY_HORIZON; a caller that knows the wall is running
// low (the Endless trainer) can pass a smaller number so the odds turn
// pessimistic as fewer draws remain.
export function analyzeDiscardChoices(
  tiles: Tile[],
  meldsRequired: number = MELDS_REQUIRED,
  seen: Tile[] = [],
  horizon: number = EFFICIENCY_HORIZON,
  shape?: HandShape
): DiscardChoicesOutcome {
  const size = meldsRequired * 3 + 2;
  if (tiles.length !== size) return { alreadyComplete: false, choices: [] };
  const alreadyComplete = shape ? shape.isComplete(tiles, meldsRequired) : isCompleteHand(tiles, meldsRequired);
  const unseen = Math.max(1, TOTAL_TILES - size - seen.length);
  const steps = Math.max(1, Math.round(horizon));

  const choices: DiscardChoice[] = [];
  for (const discard of uniqueTileKinds(tiles)) {
    const discardIndex = tiles.findIndex((t) => t.suit === discard.suit && t.rank === discard.rank);
    const remaining = [...tiles.slice(0, discardIndex), ...tiles.slice(discardIndex + 1)];

    const resultingShanten = shape ? shape.shanten(remaining, meldsRequired) : shanten(remaining, meldsRequired);
    const waits =
      resultingShanten === 0
        ? (shape ? shape.waits(remaining, meldsRequired) : getWaits(remaining, meldsRequired)).filter((w) => remainingCopies(remaining, discard, w, seen) > 0)
        : [];
    const waitsTotal = waits.reduce((sum, w) => sum + remainingCopies(remaining, discard, w, seen), 0);
    const improvingDraws =
      resultingShanten > 0 ? usefulDraws(remaining, discard, meldsRequired, resultingShanten, seen, shape) : [];
    const improvingDrawsTotal = improvingDraws.reduce((sum, d) => sum + d.remaining, 0);
    const improvingDrawsTotalExcludingRedraw = improvingDraws
      .filter((d) => !(d.draw.suit === discard.suit && d.draw.rank === discard.rank))
      .reduce((sum, d) => sum + d.remaining, 0);

    // Two-phase tenpai/win probability (see the "Discard-probability model"
    // comment). Exact when this discard already leaves tenpai; a two-phase
    // estimate at 1-shanten, where each clean improving draw (redraw of the
    // just-discarded kind excluded, as with improvingDrawsTotalExcludingRedraw)
    // is an entry tile landing on the fattest wait a follow-up discard allows;
    // not modelled at 2+ shanten.
    let tenpaiProbability = 0;
    let winProbability = 0;
    let acceptance = 0;
    if (resultingShanten === 0) {
      // A tenpai whose every winning copy is already accounted for is a dead
      // shape - report it as such rather than "100% tenpai, 0% win".
      tenpaiProbability = waitsTotal > 0 ? 1 : 0;
      winProbability = drawWithinHorizon(waitsTotal, unseen, steps);
    } else if (resultingShanten === 1) {
      // Clean improving draws only (a redraw of the just-discarded kind helps
      // via a *different* follow-up discard, matching
      // improvingDrawsTotalExcludingRedraw). Every one leads to a 3n+2 hand at
      // shanten 0; rather than costing a nested best-discard search per draw,
      // sample the fattest reachable wait once, off the draw with the most live
      // copies, and reuse it as q for the whole 1-shanten shape.
      const clean = improvingDraws.filter((d) => !(d.draw.suit === discard.suit && d.draw.rank === discard.rank));
      if (clean.length > 0) {
        const sample = clean.reduce((a, b) => (b.remaining > a.remaining ? b : a));
        const waitTotal = bestWaitTotalAfterDiscard([...remaining, sample.draw], discard, meldsRequired, seen, shape);
        if (waitTotal > 0) {
          const entries: TenpaiEntry[] = clean.map((d) => ({ copies: d.remaining, waitTotal }));
          const p = shapeProbabilityFromEntries(entries, unseen, steps);
          tenpaiProbability = p.tenpaiProbability;
          winProbability = p.winProbability;
          acceptance = p.acceptance;
        }
      }
    }

    choices.push({
      discard,
      resultingShanten,
      waits,
      waitsTotal,
      improvingDraws,
      improvingDrawsTotal,
      improvingDrawsTotalExcludingRedraw,
      tenpaiProbability,
      winProbability,
      acceptance,
    });
  }

  choices.sort(
    (a, b) =>
      a.resultingShanten - b.resultingShanten ||
      b.winProbability - a.winProbability ||
      // Keeps 2+-shanten choices (all at winProbability 0) meaningfully ordered:
      // the one that leaves the most tiles working toward tenpai ranks first.
      b.improvingDrawsTotalExcludingRedraw - a.improvingDrawsTotalExcludingRedraw ||
      tileKey(a.discard).localeCompare(tileKey(b.discard))
  );
  return { alreadyComplete, choices };
}
