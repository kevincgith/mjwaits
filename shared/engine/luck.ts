// 神之手 Golden Hand ("fun" in the code): one seat gets very lucky. A
// single-player table only - never set at an online table, where it would
// be cheating.
//
// Nothing is made up: every tile still comes out of the real wall, so the
// counts stay right. The luck only moves tiles about inside the wall:
//   - the deal: a "destiny" big hand is picked for the lucky seat, and a few
//     of its off-theme tiles are swapped for on-theme ones from the wall;
//   - its draws: often the best tile a little way down the wall is brought
//     to the front (the one that fits the destiny hand, then the one that
//     brings the hand nearest ready);
//   - the closing help: once ready, the chance its next draw is a winning
//     tile goes up each draw it waits.

import { getWaits, isCompleteHand, MELDS_REQUIRED, shanten, tileKey, type SpecialRoutes, type Tile } from "./mahjong";
import { decomposeHandAll } from "./scoring";

export type FunLevel = "lucky" | "veryLucky" | "blessed";
export const FUN_LEVELS: FunLevel[] = ["lucky", "veryLucky", "blessed"];

// The big hand the luck steers toward. `suit`: the one suit a pattern
// that wants one is built in (the one the deal held most of).
export type DestinyKind =
  // Big: often
  | "flush" // 清一色
  | "halfFlush" // 混一色
  | "pungs" // 對對胡
  | "smallDragons" // 小三元 (in a 混一色)
  | "mixedOutside" // 混帶么: a terminal in every numbered set, honours too
  | "mixedRank" // 混帶X: every numbered set shares a rank
  // Huge
  | "flushPungs" // 清一色 對對胡
  | "bigDragons" // 大三元
  | "smallWinds" // 小四喜
  | "pureStraight" // 清龍 in a 清一色
  | "eightPairs" // 嚦咕嚦咕
  | "mixedTerminals" // 混老頭
  | "pureOutside" // 全帶么: a terminal in every set and the pair, no honours
  | "pureRank" // 全帶X: every set and the pair share a rank, no honours
  // Legendary: rare even when blessed
  | "allHonours" // 字一色
  | "bigWinds" // 大四喜
  | "pureTerminals" // 清老頭
  | "orphans"; // 十三么
export interface Destiny {
  kind: DestinyKind;
  suit?: "m" | "t" | "b";
  rank?: number; // 帶X's X: the rank every set is built round
}

export interface FunLuck {
  seat: number;
  level: FunLevel;
  destiny?: Destiny;
  // Draws taken while ready without winning - the closing help grows with it.
  waited?: number;
}

interface Tuning {
  dealSwaps: number; // off-theme tiles swapped out at the deal
  drawChance: number; // a draw picked from down the wall
  window: number; // how far down the wall it looks
  closeBase: number; // the closing help on the first ready draw
  closeStep: number; // and how much it grows each draw after
}

export const FUN_TUNING: Record<FunLevel, Tuning> = {
  lucky: { dealSwaps: 3, drawChance: 0.45, window: 4, closeBase: 0.2, closeStep: 0.12 },
  veryLucky: { dealSwaps: 5, drawChance: 0.65, window: 6, closeBase: 0.35, closeStep: 0.15 },
  blessed: { dealSwaps: 7, drawChance: 0.85, window: 10, closeBase: 0.5, closeStep: 0.2 },
};

// A wall slot: an ordinary tile or a flower/season (the luck leaves those be).
type Slot = { tile: Tile } | { bonus: unknown };

const SUITS = ["m", "t", "b"] as const;

type Tier = "big" | "huge" | "legendary";
const DESTINIES: Record<DestinyKind, { name: string; tier: Tier }> = {
  flush: { name: "清一色", tier: "big" },
  halfFlush: { name: "混一色", tier: "big" },
  pungs: { name: "對對胡", tier: "big" },
  smallDragons: { name: "小三元", tier: "big" },
  mixedOutside: { name: "混帶么", tier: "big" },
  mixedRank: { name: "混帶X", tier: "big" },
  flushPungs: { name: "清一色對對胡", tier: "huge" },
  bigDragons: { name: "大三元", tier: "huge" },
  smallWinds: { name: "小四喜", tier: "huge" },
  pureStraight: { name: "清龍", tier: "huge" },
  eightPairs: { name: "嚦咕嚦咕", tier: "huge" },
  mixedTerminals: { name: "混老頭", tier: "huge" },
  pureOutside: { name: "全帶么", tier: "huge" },
  pureRank: { name: "全帶X", tier: "huge" },
  allHonours: { name: "字一色", tier: "legendary" },
  bigWinds: { name: "大四喜", tier: "legendary" },
  pureTerminals: { name: "清老頭", tier: "legendary" },
  orphans: { name: "十三么", tier: "legendary" },
};
// The pattern's name, with 帶X's rank in it when it has one (全帶五).
const RANK_CHARS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
export const destinyName = (d: Destiny) => (d.rank ? DESTINIES[d.kind].name.replace("X", RANK_CHARS[d.rank]) : DESTINIES[d.kind].name);
export const destinyTier = (d: Destiny) => DESTINIES[d.kind].tier;
export const DESTINY_KINDS = Object.keys(DESTINIES) as DestinyKind[];

// How often each tier comes up, by level: the luckier, the rarer the hand.
const TIER_ODDS: Record<FunLevel, Record<Tier, number>> = {
  lucky: { big: 70, huge: 27, legendary: 3 },
  veryLucky: { big: 35, huge: 50, legendary: 15 },
  blessed: { big: 15, huge: 50, legendary: 35 },
};
// The rarer the hand, the more of the deal is steered toward it.
const TIER_SWAPS: Record<Tier, number> = { big: 0, huge: 3, legendary: 6 };
// And the more often a draw is picked for it, from further down the wall.
const TIER_DRAW: Record<Tier, { chance: number; window: number }> = { big: { chance: 0, window: 0 }, huge: { chance: 0.1, window: 2 }, legendary: { chance: 0.15, window: 4 } };

// Picks the destiny hand for a dealt hand: a tier by the level's odds, then
// any pattern in it - not `last` (the hand before's) if there's another.
export function pickDestiny(hand: Tile[], level: FunLevel = "veryLucky", random: () => number = Math.random, last?: DestinyKind): Destiny {
  const counts = SUITS.map((s) => hand.filter((t) => t.suit === s).length);
  const suit = SUITS[counts.indexOf(Math.max(...counts))];
  const odds = TIER_ODDS[level];
  let r = random() * (odds.big + odds.huge + odds.legendary);
  const tier: Tier = r < odds.big ? "big" : (r -= odds.big) < odds.huge ? "huge" : "legendary";
  const kinds = DESTINY_KINDS.filter((k) => DESTINIES[k].tier === tier);
  const fresh = kinds.filter((k) => k !== last);
  const pool = fresh.length ? fresh : kinds;
  const kind = pool[Math.floor(random() * pool.length)];
  return kind === "mixedRank" || kind === "pureRank" ? { kind, suit, rank: bestRank(hand) } : { kind, suit };
}

// 帶X's X: the rank the hand's numbered tiles gather round most (a tile
// counts toward every X a set of it could hold: within two).
function bestRank(hand: Tile[]): number {
  let best = 5;
  let most = -1;
  for (let x = 1; x <= 9; x++) {
    const near = hand.reduce((n, t) => n + (t.suit !== "z" && t.suit !== "j" ? (t.rank === x ? 2 : Math.abs(t.rank - x) <= 2 ? 1 : 0) : 0), 0);
    if (near > most) (most = near), (best = x);
  }
  return best;
}

const countOf = (tiles: Tile[], t: Tile) => tiles.reduce((n, x) => n + (x.suit === t.suit && x.rank === t.rank ? 1 : 0), 0);
const isHonour = (t: Tile) => t.suit === "z";
const isDragon = (t: Tile) => t.suit === "z" && t.rank >= 5;
const isWind = (t: Tile) => t.suit === "z" && t.rank <= 4;
const isSuited = (t: Tile) => t.suit !== "z" && t.suit !== "j";
const isTerminal = (t: Tile) => isSuited(t) && (t.rank === 1 || t.rank === 9);

// How much a tile, added to `hand`, fits the destiny hand: 0 not at all.
export function themeFit(destiny: Destiny, hand: Tile[], t: Tile): number {
  const n = countOf(hand, t);
  const inSuit = t.suit === destiny.suit;
  const toPung = n < 3 ? 1 : 0; // a pair or a pung still to make of it
  switch (destiny.kind) {
    case "flush":
      return inSuit ? 1 : 0;
    case "halfFlush":
      return inSuit ? 1 : isHonour(t) ? 0.8 : 0;
    case "pungs":
      return n === 1 || n === 2 ? 1 : 0;
    case "smallDragons":
      return isDragon(t) ? 1.2 * toPung : inSuit ? 0.8 : isHonour(t) ? 0.5 : 0;
    case "flushPungs":
      return inSuit ? (n === 1 || n === 2 ? 1.2 : n === 0 ? 0.6 : 0) : 0;
    case "bigDragons":
      return isDragon(t) ? 1.5 * toPung : inSuit ? 0.7 : isHonour(t) ? 0.4 : 0;
    case "smallWinds":
    case "bigWinds":
      return isWind(t) ? 1.5 * toPung : inSuit ? 0.6 : isDragon(t) ? 0.4 : 0;
    case "pureStraight":
      return inSuit ? (n === 0 ? 1.3 : 0.9) : 0;
    case "eightPairs":
      return n === 1 ? 1 : n === 3 ? 0.6 : 0;
    case "mixedTerminals":
      return isTerminal(t) || isHonour(t) ? toPung : 0;
    case "allHonours":
      return isHonour(t) ? toPung : 0;
    case "pureTerminals":
      return isTerminal(t) ? toPung : 0;
    case "orphans":
      return isTerminal(t) || isHonour(t) ? (n === 0 ? 1.3 : n === 1 ? 0.5 : 0) : 0;
    case "mixedOutside":
    case "pureOutside": {
      // A set with a 1 or 9 in it: 123, 789, 111, 999 - so ranks 1-3 and 7-9.
      const near = isSuited(t) ? (isTerminal(t) ? 1.2 : t.rank <= 3 || t.rank >= 7 ? 0.8 : 0) : 0;
      return near || (destiny.kind === "mixedOutside" && isHonour(t) ? 0.7 * toPung : 0);
    }
    case "mixedRank":
    case "pureRank": {
      const x = destiny.rank ?? 5;
      const near = isSuited(t) ? (t.rank === x ? 1.2 : Math.abs(t.rank - x) <= 2 ? 0.8 : 0) : 0;
      return near || (destiny.kind === "mixedRank" && isHonour(t) ? 0.6 * toPung : 0);
    }
  }
}

// Whether a held tile belongs to the destiny hand (so the deal keeps it):
// it would still fit if it were drawn now.
function keeps(destiny: Destiny, hand: Tile[], i: number): boolean {
  return themeFit(destiny, [...hand.slice(0, i), ...hand.slice(i + 1)], hand[i]) > 0;
}

export interface MeldLike {
  kind: "run" | "triplet" | "kong";
  tiles: Tile[];
}

// Whether a winning hand (its concealed tiles, `win` among them, and its
// melds) is the destiny hand - near enough: judged by its tiles, not scored.
export function destinyMet(destiny: Destiny, concealed: Tile[], melds: MeldLike[]): boolean {
  const all = [...concealed, ...melds.flatMap((m) => m.tiles)];
  const counts = new Map<string, number>();
  for (const t of all) counts.set(tileKey(t), (counts.get(tileKey(t)) ?? 0) + 1);
  const n = (suit: string, rank: number) => counts.get(`${suit}${rank}`) ?? 0;
  const every = (f: (t: Tile) => boolean) => all.every(f);
  const inSuit = (t: Tile) => t.suit === destiny.suit;
  // All pungs: no runs called, and the concealed tiles all pairs or more with one pair.
  const allPungs = () => {
    if (melds.some((m) => m.kind === "run")) return false;
    const c = new Map<string, number>();
    for (const t of concealed) c.set(tileKey(t), (c.get(tileKey(t)) ?? 0) + 1);
    const v = [...c.values()];
    return v.every((x) => x >= 2) && v.filter((x) => x === 2).length === 1;
  };
  const dragons = [5, 6, 7].map((r) => n("z", r));
  const winds = [1, 2, 3, 4].map((r) => n("z", r));
  switch (destiny.kind) {
    case "flush":
      return every(inSuit);
    case "halfFlush":
      return every((t) => inSuit(t) || isHonour(t)) && all.some(isHonour);
    case "pungs":
      return allPungs();
    case "flushPungs":
      return every(inSuit) && allPungs();
    case "smallDragons":
      return dragons.every((x) => x >= 2) && dragons.filter((x) => x >= 3).length === 2;
    case "bigDragons":
      return dragons.every((x) => x >= 3);
    case "smallWinds":
      return winds.every((x) => x >= 2) && winds.filter((x) => x >= 3).length === 3;
    case "bigWinds":
      return winds.every((x) => x >= 3);
    case "pureStraight":
      return [1, 2, 3, 4, 5, 6, 7, 8, 9].every((r) => n(destiny.suit ?? "", r) >= 1);
    case "mixedTerminals":
      return every((t) => isTerminal(t) || isHonour(t)) && all.some(isTerminal) && all.some(isHonour);
    case "allHonours":
      return every(isHonour);
    case "pureTerminals":
      return every(isTerminal);
    case "eightPairs":
    case "orphans":
      return true; // its shape is its only win
    case "mixedOutside":
    case "pureOutside":
    case "mixedRank":
    case "pureRank":
      return carries(destiny.kind, concealed, melds);
  }
}

// 帶么 / 帶X, as the scorer has them: some way to set out the concealed
// tiles where every set (and the pair) carries a terminal, or rank X.
function carries(kind: "mixedOutside" | "pureOutside" | "mixedRank" | "pureRank", concealed: Tile[], melds: MeldLike[]): boolean {
  const honour = (g: Tile[]) => g[0].suit === "z";
  const has = (g: Tile[], f: (t: Tile) => boolean) => g.some(f);
  return decomposeHandAll(concealed, MELDS_REQUIRED - melds.length).some(({ pair, melds: free }) => {
    const groups = [...free.map((m) => m.tiles), ...melds.map((m) => m.tiles)];
    const numbered = groups.filter((g) => !honour(g));
    const anyHonour = groups.some(honour) || honour(pair);
    switch (kind) {
      case "pureOutside":
        return !anyHonour && groups.every((g) => has(g, isTerminal)) && has(pair, isTerminal);
      case "mixedOutside":
        return anyHonour && numbered.length > 0 && numbered.every((g) => has(g, isTerminal)) && (honour(pair) || has(pair, isTerminal));
      case "pureRank":
        return !anyHonour && [1, 2, 3, 4, 5, 6, 7, 8, 9].some((x) => groups.every((g) => has(g, (t) => t.rank === x)) && pair[0].rank === x);
      case "mixedRank":
        return (numbered.length > 0 || !honour(pair)) && [1, 2, 3, 4, 5, 6, 7, 8, 9].some((x) => numbered.every((g) => has(g, (t) => t.rank === x)) && (honour(pair) || pair[0].rank === x));
    }
  });
}

// Whether a ready hand waits on a tile that makes the destiny hand.
function readyFor(hand: Tile[], meldsRequired: number, destiny: Destiny, melds: MeldLike[]): boolean {
  return getWaits(hand, meldsRequired).some((w) => destinyMet(destiny, [...hand, w], melds));
}

// The special hands a destiny counts toward, for how near ready a hand is.
const routesFor = (d?: Destiny): SpecialRoutes => ({ sixteen: false, pairs: d?.kind === "eightPairs", orphans: d?.kind === "orphans" });

// The deal: swaps up to `dealSwaps` off-theme tiles from `hand` for on-theme
// ones from `wall`, each where the other was. Mutates both; returns the
// destiny hand it steered for.
export function luckyDeal(hand: Tile[], wall: Slot[], level: FunLevel, random: () => number = Math.random, destiny: Destiny = pickDestiny(hand, level, random)): Destiny {
  const swaps = FUN_TUNING[level].dealSwaps + TIER_SWAPS[destinyTier(destiny)];
  for (let n = 0; n < swaps; n++) {
    const out = hand.map((t, i) => ({ t, i })).filter(({ i }) => !keeps(destiny, hand, i));
    if (!out.length) break;
    const give = out[Math.floor(random() * out.length)];
    // The wall's tile that fits best (ties: a random one of them).
    let best: number[] = [];
    let bestFit = 0;
    wall.forEach((w, i) => {
      if (!("tile" in w)) return;
      const fit = themeFit(destiny, hand, w.tile);
      if (fit > bestFit) (best = [i]), (bestFit = fit);
      else if (fit === bestFit && fit > 0) best.push(i);
    });
    if (!best.length) break;
    const at = best[Math.floor(random() * best.length)];
    const got = (wall[at] as { tile: Tile }).tile;
    wall[at] = { tile: give.t };
    hand[give.i] = got;
  }
  return destiny;
}

// How near ready `hand` (one drawn tile over) is once its best discard goes.
function shantenAfterDiscard(hand: Tile[], meldsRequired: number, routes: SpecialRoutes): number {
  let best = Infinity;
  const seen = new Set<string>();
  hand.forEach((t, i) => {
    const key = tileKey(t);
    if (seen.has(key)) return;
    seen.add(key);
    best = Math.min(best, shanten([...hand.slice(0, i), ...hand.slice(i + 1)], meldsRequired, routes));
  });
  return best;
}

const swapToFront = (wall: Slot[], i: number) => {
  if (i > 0) [wall[0], wall[i]] = [wall[i], wall[0]];
};

// Before the lucky seat draws off the front: maybe bring a better tile to the
// front. `hand` is what it holds now (16 less its melds), `canWin` whether
// it may win at all (not after passing up a 叮). Mutates `wall` and `luck`
// (`waited`); returns why it moved a tile, if it did.
export function luckyDraw(
  hand: Tile[],
  meldsRequired: number,
  wall: Slot[],
  luck: FunLuck,
  canWin: boolean,
  random: () => number = Math.random,
  melds: MeldLike[] = []
): "closing" | "lucky" | null {
  const tune = FUN_TUNING[luck.level];
  // The closing help: ready, so a winning tile anywhere in the wall may come.
  const waits = canWin ? getWaits(hand, meldsRequired) : [];
  if (waits.length) {
    const chance = Math.min(0.95, tune.closeBase + tune.closeStep * (luck.waited ?? 0));
    luck.waited = (luck.waited ?? 0) + 1;
    const wins = wall.flatMap((w, i) => ("tile" in w && isCompleteHand([...hand, w.tile], meldsRequired) ? [{ i, tile: w.tile }] : []));
    // A win that makes the destiny hand first; with none to be had on this
    // wait, any win - at half the help.
    const big = luck.destiny ? wins.filter((w) => destinyMet(luck.destiny!, [...hand, w.tile], melds)) : wins;
    const pick = big.length ? big : wins;
    if (pick.length && random() < (big.length ? chance : chance / 2)) {
      swapToFront(wall, pick[0].i);
      luck.waited = 0;
      return "closing";
    }
    // Ready on a wait that can't make it: rather than nothing, maybe a tile
    // that turns the hand onto one that can (the lucky draw, below).
    if (big.length || !luck.destiny) return null;
  } else luck.waited = 0;
  const boost = TIER_DRAW[luck.destiny ? destinyTier(luck.destiny) : "big"];
  if (random() >= Math.min(0.95, tune.drawChance + boost.chance)) return null;
  // The best of the next few tiles: the destiny's first, then nearest ready.
  const routes = routesFor(luck.destiny);
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0, seen = 0; i < wall.length && seen < tune.window + boost.window; i++) {
    const w = wall[i];
    if (!("tile" in w)) continue;
    seen++;
    const fit = luck.destiny ? themeFit(luck.destiny, hand, w.tile) : 0;
    const drawn = [...hand, w.tile];
    const away = shantenAfterDiscard(drawn, meldsRequired, routes);
    // Best of all: a tile that leaves the hand ready for the destiny hand itself.
    const readyForIt = away === 0 && luck.destiny && drawn.some((_, d) => readyFor([...drawn.slice(0, d), ...drawn.slice(d + 1)], meldsRequired, luck.destiny!, melds));
    const score = fit * 15 - away * 10 + (readyForIt ? 25 : 0);
    if (score > bestScore) (bestScore = score), (best = i);
  }
  if (best <= 0) return null;
  swapToFront(wall, best);
  return "lucky";
}

// The discard that best keeps a hand on its way to `destiny`: nearest ready,
// then the tile that fits the destiny least. (What a player aiming for it
// would throw - for a hint, and the simulations.)
export function destinyDiscard(hand: Tile[], meldsRequired: number, destiny: Destiny, barred: Tile[] = [], melds: MeldLike[] = []): Tile {
  const routes = routesFor(destiny);
  let best = hand[hand.length - 1];
  let bestScore = Infinity;
  const seen = new Set<string>();
  hand.forEach((t, i) => {
    const key = tileKey(t);
    if (seen.has(key) || barred.some((b) => tileKey(b) === key)) return;
    seen.add(key);
    const rest = [...hand.slice(0, i), ...hand.slice(i + 1)];
    // (十三么 counts its distance by kinds held, so it weighs fit less.)
    const away = shanten(rest, meldsRequired, routes);
    const score = away * 10 + themeFit(destiny, rest, t) * (destiny.kind === "orphans" ? 15 : 30) - (away === 0 && readyFor(rest, meldsRequired, destiny, melds) ? 40 : 0);
    if (score < bestScore) (bestScore = score), (best = t);
  });
  return best;
}

// The calls a hand aiming for `destiny` would make: no runs for the pung and
// honour hands, none at all for the concealed shapes (but a win).
export function destinyCalls(destiny: Destiny): "all" | "noChow" | "winOnly" {
  switch (destiny.kind) {
    case "flush":
    case "halfFlush":
    case "pureStraight":
    case "smallDragons":
    case "bigDragons":
    case "smallWinds":
    case "mixedOutside":
    case "pureOutside":
    case "mixedRank":
    case "pureRank":
      return "all";
    case "eightPairs":
    case "orphans":
      return "winOnly";
    default:
      return "noChow";
  }
}
