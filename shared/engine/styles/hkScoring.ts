// HK style (港式) scoring, in 番. docs/hk-rules.md §3 is the list; this file
// is the one place its values live, and every one of them - the 番 per
// pattern, 起糊, 爆棚, the special hands - is an option on the table's HK
// rules (HkRules), with Kevin's table as the defaults.
//
// Separate from scoring.ts on purpose: that scorer is built around HKTW's
// 台 (16 tiles, 明/暗 pairs, long ladders). What's shared is the hand input
// (ParsedScoringHand, the same notation and 門前 area), the meld search
// (decomposeHandAll) and the context fields that mean the same thing.
//
// How a hand scores: every way of reading it (each meld + pair split, or a
// special hand) is scored and the best kept. A limit pattern (清么九,
// 十三么…) scores 爆棚 on its own; otherwise the 番 add up and stop at
// 爆棚. A hand under 起糊 can't be declared - the result says so
// (belowMinimum) rather than refusing to score it, so the Scoring tab can
// show what it's worth and why it isn't a win.

import type { Tile } from "../mahjong";
import { decomposeHandAll, type BonusTile, type ParsedScoringHand, type ResolvedMeld, type Wind } from "../scoring";
import { HK_MELDS, hkSpecialHand } from "./hkShape";

export type HkPatternId =
  | "self-draw"
  | "concealed"
  | "no-flowers"
  | "seat-flower"
  | "flower-set"
  | "all-runs"
  | "all-triplets"
  | "half-flush"
  | "full-flush"
  | "mixed-terminals"
  | "pure-terminals"
  | "all-honors"
  | "dragon"
  | "seat-wind"
  | "round-wind"
  | "small-dragons"
  | "big-dragons"
  | "small-winds"
  | "big-winds"
  | "four-concealed-triplets"
  | "four-kongs"
  | "thirteen-orphans"
  | "nine-gates"
  | "seven-pairs"
  | "heavenly-win"
  | "earthly-win"
  | "kong-draw"
  | "kong-on-kong"
  | "small-flower-win"
  | "big-flower-win"
  | "last-tile"
  | "rob-kong";

/** A pattern's value: 番, or "limit" (scores 爆棚 on its own). */
export type HkFan = number | "limit";

export interface HkPattern {
  id: HkPatternId;
  zh: string;
  en: string;
  /** Per instance (正花, 三元牌) or once. */
  per?: boolean;
}

// Display order: the order the Scoring tab lists a breakdown in.
export const HK_PATTERNS: HkPattern[] = [
  { id: "heavenly-win", zh: "天糊", en: "Heavenly win" },
  { id: "earthly-win", zh: "地糊", en: "Earthly win" },
  { id: "thirteen-orphans", zh: "十三么", en: "Thirteen orphans" },
  { id: "nine-gates", zh: "九子連環", en: "Nine gates" },
  { id: "four-kongs", zh: "十八羅漢", en: "Four kongs" },
  { id: "four-concealed-triplets", zh: "坎坎糊", en: "Four concealed triplets" },
  { id: "big-winds", zh: "大四喜", en: "Big four winds" },
  { id: "small-winds", zh: "小四喜", en: "Small four winds" },
  { id: "big-dragons", zh: "大三元", en: "Big three dragons" },
  { id: "small-dragons", zh: "小三元", en: "Small three dragons" },
  { id: "all-honors", zh: "字一色", en: "All honors" },
  { id: "pure-terminals", zh: "清么九", en: "All terminals" },
  { id: "full-flush", zh: "清一色", en: "Full flush" },
  { id: "half-flush", zh: "混一色", en: "Half flush" },
  { id: "seven-pairs", zh: "七對子", en: "Seven pairs" },
  { id: "all-triplets", zh: "對對糊", en: "All triplets" },
  { id: "mixed-terminals", zh: "混么九", en: "Terminals and honors" },
  { id: "all-runs", zh: "平糊", en: "All runs" },
  { id: "dragon", zh: "三元牌", en: "Dragon triplet", per: true },
  { id: "seat-wind", zh: "門風", en: "Seat wind" },
  { id: "round-wind", zh: "圈風", en: "Round wind" },
  { id: "concealed", zh: "門前清", en: "Concealed hand" },
  { id: "self-draw", zh: "自摸", en: "Self-draw" },
  { id: "kong-draw", zh: "槓上開花", en: "Win on a kong draw" },
  { id: "kong-on-kong", zh: "槓上槓自摸", en: "Win on a second kong's draw" },
  { id: "small-flower-win", zh: "小花糊", en: "Win on seven bonus tiles" },
  { id: "big-flower-win", zh: "大花糊", en: "Win on all eight bonus tiles" },
  { id: "last-tile", zh: "海底撈月", en: "Win on the last tile" },
  { id: "rob-kong", zh: "搶槓", en: "Robbing a kong" },
  { id: "flower-set", zh: "一台花", en: "All four flowers or seasons", per: true },
  { id: "seat-flower", zh: "正花", en: "Seat flower", per: true },
  { id: "no-flowers", zh: "無花", en: "No flowers" },
];

export const HK_PATTERN_BY_ID = new Map(HK_PATTERNS.map((p) => [p.id, p]));

export const DEFAULT_HK_FAN: Record<HkPatternId, HkFan> = {
  "self-draw": 1,
  concealed: 1,
  "no-flowers": 1,
  "seat-flower": 1,
  "flower-set": 2,
  "all-runs": 1,
  "all-triplets": 3,
  "half-flush": 3,
  "full-flush": 7,
  "mixed-terminals": 1,
  "pure-terminals": "limit",
  "all-honors": "limit",
  dragon: 1,
  "seat-wind": 1,
  "round-wind": 1,
  "small-dragons": 5,
  "big-dragons": 8,
  "small-winds": "limit",
  "big-winds": "limit",
  "four-concealed-triplets": "limit",
  "four-kongs": "limit",
  "thirteen-orphans": "limit",
  "nine-gates": "limit",
  "seven-pairs": 4,
  "heavenly-win": "limit",
  "earthly-win": "limit",
  "kong-draw": 1,
  "kong-on-kong": "limit",
  "small-flower-win": 3,
  "big-flower-win": "limit",
  "last-tile": 1,
  "rob-kong": 1,
};

// What a pattern drops when it counts: the bigger hand takes the place of
// the smaller ones it's made of.
const REPLACES: Partial<Record<HkPatternId, HkPatternId[]>> = {
  "full-flush": ["half-flush"],
  "pure-terminals": ["mixed-terminals"],
  "all-honors": ["mixed-terminals", "half-flush"],
  "big-dragons": ["dragon", "small-dragons"],
  "small-dragons": ["dragon"],
  "big-winds": ["small-winds", "seat-wind", "round-wind"],
  "small-winds": ["seat-wind", "round-wind"],
  "four-concealed-triplets": ["all-triplets", "concealed"],
  "four-kongs": ["all-triplets"],
  "nine-gates": ["full-flush", "concealed"],
  "thirteen-orphans": ["concealed", "mixed-terminals"],
  "seven-pairs": ["concealed"],
  "kong-on-kong": ["kong-draw"],
  "big-flower-win": ["small-flower-win"],
};

/** How the table plays HK. Kevin's table is the default; every field is an option. */
export interface HkRules {
  /** 起糊: the fewest 番 a win needs. */
  minFan: number;
  /** 爆棚: the most a hand scores, and what a limit hand scores. */
  limitFan: number;
  /** 半辣 (the points double every 番 up to 4, then by half steps) or 全辣 (double every 番). */
  payScale: "half" | "full";
  /** 半銃 (the discarder pays double, the others pay their share) or 全銃 (the discarder pays for everyone). */
  discardPays: "half" | "full";
  /** 七對子 counts as a winning hand. */
  sevenPairs: boolean;
  /** 花牌: the 8 flowers and seasons are in play (144 tiles); off, 136 and no 花 番 (無花 / 正花 / 一台花). */
  flowers: boolean;
  /**
   * 門前清 where flowers are in play. The HK Mahjong Association's rules
   * count 門前清 only in a game played without them (「無花」規則限定);
   * many home tables count it either way.
   */
  concealedWithFlowers: boolean;
  /** Two wins off one discard: 截糊 (the first in turn order wins) or 一炮多響 (all win). */
  multiWin: "first" | "all";
  /**
   * 連莊: the dealer stays on its own win. HKMA plays it in finals; its
   * heats don't (不設連莊 - one go round each, 16 hands). A 流局 passes the
   * deal either way.
   */
  dealerStays: boolean;
  /** 番 per pattern; a missing entry is the default. 0 turns a pattern off. */
  fan: Partial<Record<HkPatternId, HkFan>>;
}

export const DEFAULT_HK_RULES: HkRules = {
  minFan: 3,
  limitFan: 10,
  payScale: "half",
  discardPays: "full",
  sevenPairs: false,
  flowers: true,
  concealedWithFlowers: false,
  multiWin: "first",
  dealerStays: true,
  fan: {},
};

/** Saved rules (from storage or a link: anything) over the defaults. */
export function hkRulesOf(saved: unknown): HkRules {
  const s = (saved && typeof saved === "object" ? saved : {}) as Partial<HkRules>;
  const num = (v: unknown, d: number, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : d);
  const fan: Partial<Record<HkPatternId, HkFan>> = {};
  if (s.fan && typeof s.fan === "object") {
    for (const [id, v] of Object.entries(s.fan)) {
      if (HK_PATTERN_BY_ID.has(id as HkPatternId) && (v === "limit" || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 99))) {
        fan[id as HkPatternId] = v;
      }
    }
  }
  const limitFan = num(s.limitFan, DEFAULT_HK_RULES.limitFan, 1, 99);
  return {
    minFan: Math.min(num(s.minFan, DEFAULT_HK_RULES.minFan, 0, 99), limitFan),
    limitFan,
    payScale: s.payScale === "full" ? "full" : "half",
    discardPays: s.discardPays === "half" ? "half" : "full",
    sevenPairs: s.sevenPairs === true,
    flowers: s.flowers !== false,
    concealedWithFlowers: s.concealedWithFlowers === true,
    multiWin: s.multiWin === "all" ? "all" : "first",
    dealerStays: s.dealerStays !== false,
    fan,
  };
}

export const fanOf = (rules: HkRules, id: HkPatternId): HkFan => rules.fan[id] ?? DEFAULT_HK_FAN[id];

/** The table's situation when the hand was won - what the tiles alone can't tell. */
export interface HkContext {
  seatWind: Wind;
  roundWind: Wind;
  selfDraw: boolean;
  /** The tile that completed the hand (null: not given). */
  winningTile: Tile | null;
  /** 槓上開花: won on a kong's replacement draw. */
  kongDraw: boolean;
  /** 槓上槓自摸: that kong was itself made off a kong's replacement draw (kongDraw too). */
  kongOnKong: boolean;
  /** 花糊: declared on 7 or 8 bonus tiles, whatever the hand (Play's table only). */
  flowerWin?: boolean;
  /** 海底撈月: won on the wall's last tile. */
  lastTile: boolean;
  /** 搶槓: won on the tile another player added to a pung. */
  robKong: boolean;
  /** 天糊 (the dealer's dealt hand) / 地糊 (a non-dealer's dealt hand, off the dealer's first discard). */
  heavenly: "none" | "heaven" | "earth";
}

export const DEFAULT_HK_CONTEXT: HkContext = {
  seatWind: 1,
  roundWind: 1,
  selfDraw: false,
  winningTile: null,
  kongDraw: false,
  kongOnKong: false,
  lastTile: false,
  robKong: false,
  heavenly: "none",
};

export interface HkMatch {
  id: HkPatternId;
  /** Instances (正花 ×2, 三元牌 ×2…). */
  count: number;
  /** What it adds: 番 × count, or "limit". */
  fan: HkFan;
}

/** How the hand was read: melds + pair, or a special hand. */
export type HkReading =
  | { shape: "melds"; pair: Tile[]; melds: ResolvedMeld[] }
  | { shape: "thirteen-orphans" | "seven-pairs"; tiles: Tile[] }
  | { shape: "flowers"; tiles: Tile[] };

export interface HkScore {
  /** The hand's 番, capped at 爆棚 (a limit hand is 爆棚). */
  fan: number;
  /** Scored 爆棚: a limit pattern, or enough 番 to reach it. */
  limit: boolean;
  /** Under 起糊: not a win. */
  belowMinimum: boolean;
  matched: HkMatch[];
  reading: HkReading;
}

const isHonor = (t: Tile) => t.suit === "z";
const isTerminal = (t: Tile) => t.suit !== "z" && (t.rank === 1 || t.rank === 9);
const sameKind = (a: Tile, b: Tile) => a.suit === b.suit && a.rank === b.rank;
const isTripletLike = (m: ResolvedMeld) => m.kind === "triplet" || m.kind === "kong";

// Suits and honors across every tile, for the flush family.
function suitMix(tiles: Tile[]): { suits: Set<string>; honors: boolean } {
  const suits = new Set<string>();
  let honors = false;
  for (const t of tiles) {
    if (isHonor(t)) honors = true;
    else suits.add(t.suit);
  }
  return { suits, honors };
}

// Patterns the whole tile set decides, whatever the reading.
function tilePatterns(all: Tile[]): Partial<Record<HkPatternId, number>> {
  const out: Partial<Record<HkPatternId, number>> = {};
  const { suits, honors } = suitMix(all);
  if (suits.size === 0) out["all-honors"] = 1;
  else if (suits.size === 1) out[honors ? "half-flush" : "full-flush"] = 1;
  if (all.every(isTerminal)) out["pure-terminals"] = 1;
  else if (all.every((t) => isTerminal(t) || isHonor(t)) && all.some(isTerminal) && honors) out["mixed-terminals"] = 1;
  return out;
}

// (A pattern set to 0番 gives way to the smaller one it replaces, as settle does: with
// 一台花 off, a full set's seat flower counts as 正花.)
function bonusPatterns(bonus: BonusTile[], seat: Wind, rules: HkRules): Partial<Record<HkPatternId, number>> {
  const setsCount = fanOf(rules, "flower-set") !== 0;
  if (!bonus.length) return { "no-flowers": 1 };
  const out: Partial<Record<HkPatternId, number>> = {};
  let sets = 0;
  let seatFlowers = 0;
  for (const kind of ["flower", "season"] as const) {
    const held = bonus.filter((b) => b.kind === kind);
    if (setsCount && new Set(held.map((b) => b.rank)).size === 4) sets++;
    else if (held.some((b) => b.rank === seat)) seatFlowers++;
  }
  if (sets) out["flower-set"] = sets;
  if (seatFlowers) out["seat-flower"] = seatFlowers;
  return out;
}

/** What the bonus tiles alone are worth under these rules (無花 / 正花 / 一台花), 番. */
export function hkBonusFan(bonus: BonusTile[], seat: Wind, rules: HkRules = DEFAULT_HK_RULES): number {
  if (!rules.flowers) return 0;
  const counts = bonusPatterns(bonus, seat, rules);
  let fan = 0;
  for (const id of Object.keys(counts) as HkPatternId[]) {
    const v = fanOf(rules, id);
    fan += v === "limit" ? rules.limitFan : v * (counts[id] ?? 0);
  }
  return Math.min(fan, rules.limitFan);
}

function situationPatterns(ctx: HkContext): Partial<Record<HkPatternId, number>> {
  const out: Partial<Record<HkPatternId, number>> = {};
  if (ctx.heavenly === "heaven") out["heavenly-win"] = 1;
  if (ctx.heavenly === "earth") out["earthly-win"] = 1;
  if (ctx.selfDraw) out["self-draw"] = 1;
  if (ctx.kongDraw) out["kong-draw"] = 1;
  if (ctx.kongDraw && ctx.kongOnKong) out["kong-on-kong"] = 1;
  // 海底撈月 is the wall's last tile drawn yourself; off the last discard it scores nothing.
  if (ctx.lastTile && ctx.selfDraw) out["last-tile"] = 1;
  if (ctx.robKong) out["rob-kong"] = 1;
  return out;
}

// 九子連環: one suit, all concealed, 1112345678999 plus one more of the suit.
// Off a discard (HKMA) the hand must have waited on all nine: the discard
// is that one more, 1112345678999 left without it. 自摸: the shape is enough.
function isNineGates(tiles: Tile[], ctx: HkContext): boolean {
  if (tiles.length !== 14 || isHonor(tiles[0]) || tiles.some((t) => t.suit !== tiles[0].suit)) return false;
  const counts = Array(10).fill(0);
  for (const t of tiles) counts[t.rank]++;
  const need = [0, 3, 1, 1, 1, 1, 1, 1, 1, 3];
  if (!need.every((n, r) => counts[r] >= n)) return false;
  const w = ctx.winningTile;
  if (ctx.selfDraw || !w) return true;
  return w.suit === tiles[0].suit && counts[w.rank] - 1 === need[w.rank];
}

// Patterns of a melds + pair reading.
function meldPatterns(pair: Tile[], melds: ResolvedMeld[], ctx: HkContext): Partial<Record<HkPatternId, number>> {
  const out: Partial<Record<HkPatternId, number>> = {};
  const p = pair[0];
  const tripletsOf = (pred: (t: Tile) => boolean) => melds.filter((m) => isTripletLike(m) && pred(m.tiles[0])).length;

  if (melds.every((m) => m.kind === "run")) out["all-runs"] = 1;
  if (melds.every(isTripletLike)) out["all-triplets"] = 1;
  if (melds.filter((m) => m.kind === "kong").length === 4) out["four-kongs"] = 1;

  const dragons = tripletsOf((t) => isHonor(t) && t.rank >= 5);
  const dragonPair = isHonor(p) && p.rank >= 5;
  if (dragons === 3) out["big-dragons"] = 1;
  else if (dragons === 2 && dragonPair) out["small-dragons"] = 1;
  if (dragons) out.dragon = dragons;

  const winds = tripletsOf((t) => isHonor(t) && t.rank <= 4);
  const windPair = isHonor(p) && p.rank <= 4;
  if (winds === 4) out["big-winds"] = 1;
  else if (winds === 3 && windPair) out["small-winds"] = 1;
  if (tripletsOf((t) => isHonor(t) && t.rank === ctx.seatWind)) out["seat-wind"] = 1;
  if (tripletsOf((t) => isHonor(t) && t.rank === ctx.roundWind)) out["round-wind"] = 1;

  // 門前清: nothing called (a concealed kong is still 門前).
  const open = melds.some((m) => !m.concealed);
  if (!open) out.concealed = 1;

  // 坎坎糊: four concealed triplets, no kong (HKMA: 不可有槓). Won off a
  // discard, the triplet that tile finished was claimed - unless the tile
  // can be read as the pair's or a run's instead.
  const hidden = melds.some((m) => m.kind === "kong") ? [] : melds.filter((m) => isTripletLike(m) && m.concealed);
  let concealedTriplets = hidden.length;
  const w = ctx.winningTile;
  if (!ctx.selfDraw && w && !sameKind(p, w) && !melds.some((m) => m.kind === "run" && m.concealed && m.tiles.some((t) => sameKind(t, w)))) {
    if (hidden.some((m) => sameKind(m.tiles[0], w))) concealedTriplets--;
  }
  if (concealedTriplets === 4) out["four-concealed-triplets"] = 1;
  return out;
}

function settle(counts: Partial<Record<HkPatternId, number>>, rules: HkRules, reading: HkReading): HkScore {
  const ids = (Object.keys(counts) as HkPatternId[]).filter((id) => (counts[id] ?? 0) > 0 && fanOf(rules, id) !== 0);
  const dropped = new Set<HkPatternId>();
  for (const id of ids) for (const r of REPLACES[id] ?? []) dropped.add(r);
  const order = new Map(HK_PATTERNS.map((p, i) => [p.id, i]));
  const matched: HkMatch[] = ids
    .filter((id) => !dropped.has(id))
    .sort((a, b) => order.get(a)! - order.get(b)!)
    .map((id) => {
      const v = fanOf(rules, id);
      const count = counts[id]!;
      return { id, count, fan: v === "limit" ? "limit" : v * count };
    });
  const limitHand = matched.some((m) => m.fan === "limit");
  const sum = matched.reduce((n, m) => n + (m.fan === "limit" ? 0 : m.fan), 0);
  const fan = limitHand ? rules.limitFan : Math.min(sum, rules.limitFan);
  return { fan, limit: limitHand || sum >= rules.limitFan, belowMinimum: fan < rules.minFan, matched, reading };
}

/**
 * Score a complete HK hand. `parsed` is the hand as the Scoring tab (or
 * Play) holds it - called melds and concealed kongs declared, the rest free,
 * the winning tile among them. Null when it isn't a complete HK hand.
 */
export function scoreHkHand(parsed: ParsedScoringHand, ctx: HkContext = DEFAULT_HK_CONTEXT, rules: HkRules = DEFAULT_HK_RULES): HkScore | null {
  if (ctx.flowerWin) return scoreHkFlowerWin(parsed, ctx, rules);
  const declared = parsed.declaredMelds.length;
  const meldsNeeded = HK_MELDS - declared;
  if (meldsNeeded < 0) return null;
  const free = parsed.freeTiles;
  const all = [...parsed.declaredMelds.flatMap((m) => m.tiles), ...free];

  // (No 花 番 in a game played without flowers.)
  const common = { ...tilePatterns(all), ...(rules.flowers ? bonusPatterns(parsed.bonusTiles, ctx.seatWind, rules) : {}), ...situationPatterns(ctx) };
  const candidates: HkScore[] = [];

  const special = hkSpecialHand(free, meldsNeeded, { sevenPairs: rules.sevenPairs });
  if (special === "thirteen-orphans") {
    candidates.push(settle({ ...common, "thirteen-orphans": 1 }, rules, { shape: "thirteen-orphans", tiles: free }));
  }
  // 七對子 also reads as a melds + pair hand sometimes (112233m…): both are
  // scored below and the better kept.
  if (special === "seven-pairs") {
    candidates.push(settle({ ...common, "seven-pairs": 1 }, rules, { shape: "seven-pairs", tiles: free }));
  }

  const declaredMelds: ResolvedMeld[] = parsed.declaredMelds.map((m) => ({ tiles: m.tiles, kind: m.kind, concealed: m.concealed }));
  const nineGates = declared === 0 && isNineGates(free, ctx);
  for (const { pair, melds } of decomposeHandAll(free, meldsNeeded)) {
    const allMelds = [...declaredMelds, ...melds.map((m) => ({ ...m, concealed: true }))];
    const counts = { ...common, ...meldPatterns(pair, allMelds, ctx) };
    // 門前清 with flowers in play, only where the table counts it.
    if (rules.flowers && !rules.concealedWithFlowers) delete counts.concealed;
    if (nineGates) counts["nine-gates"] = 1;
    candidates.push(settle(counts, rules, { shape: "melds", pair, melds: allMelds }));
  }

  if (!candidates.length) return null;
  // The best reading: the most 番, then the one that reached 爆棚 by a limit pattern.
  return candidates.reduce((best, c) => (c.fan > best.fan || (c.fan === best.fan && c.limit && !best.limit) ? c : best));
}

/**
 * 花糊 (HKMA, 花牌 tables only): won on the bonus tiles alone - 小花糊 on
 * seven (3番, no 自摸 番 on top), 大花糊 on all eight (limit). The hand
 * doesn't count; 海底撈月, 槓上自摸 and 槓上槓自摸 may add. Null with fewer
 * than seven, or at a table without flowers.
 */
export function scoreHkFlowerWin(parsed: ParsedScoringHand, ctx: HkContext, rules: HkRules): HkScore | null {
  const n = parsed.bonusTiles.length;
  if (!rules.flowers || n < 7) return null;
  const { "self-draw": _selfDraw, ...situation } = situationPatterns({ ...ctx, heavenly: "none", robKong: false });
  // (All eight hold seven too: with 大花糊 at 0番, 小花糊 is what's left - settle drops it otherwise.)
  const counts: Partial<Record<HkPatternId, number>> = { ...situation, "small-flower-win": 1, ...(n >= 8 ? { "big-flower-win": 1 } : {}) };
  return settle(counts, rules, { shape: "flowers", tiles: [...parsed.declaredMelds.flatMap((m) => m.tiles), ...parsed.freeTiles] });
}
