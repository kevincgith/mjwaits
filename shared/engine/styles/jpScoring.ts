// JP style (日麻 / 立直) scoring: 役, 飜 and 符. docs/jp-rules.md §3-4 is the
// list; this file is the one place its values live.
//
// Separate from scoring.ts and hkScoring.ts on purpose: JP needs a 役 to win
// (dora never make one), counts 符 off the wait and each set, and pays off
// both through a points table (jpMoney.ts). What's shared is the hand input
// (ParsedScoringHand: called melds and concealed kongs declared, the rest
// free with the winning tile among them) and the meld search
// (decomposeHandAll).
//
// How a hand scores: every reading of it - each meld + pair split, and for
// each the set the winning tile could have finished (its wait), 七対子,
// 国士無双 - is scored, and the one that pays most is kept (then the most
// 飜, then 符), as a JP table scores it.

import type { Tile } from "../mahjong";
import { decomposeHandAll, type ParsedScoringHand, type ResolvedMeld, type Wind } from "../scoring";
import { JP_MELDS, jpSpecialHand } from "./jpShape";
import { DEFAULT_JP_RULES, type JpRules } from "./jpRules";

export type JpYakuId =
  | "riichi"
  | "double-riichi"
  | "ippatsu"
  | "menzen-tsumo"
  | "pinfu"
  | "tanyao"
  | "iipeikou"
  | "haku"
  | "hatsu"
  | "chun"
  | "seat-wind"
  | "round-wind"
  | "rinshan"
  | "chankan"
  | "haitei"
  | "houtei"
  | "sanshoku"
  | "ittsu"
  | "chanta"
  | "chiitoitsu"
  | "toitoi"
  | "sanankou"
  | "sanshoku-doukou"
  | "sankantsu"
  | "shousangen"
  | "honroutou"
  | "ryanpeikou"
  | "junchan"
  | "honitsu"
  | "chinitsu"
  | "kokushi"
  | "suuankou"
  | "daisangen"
  | "shousuushii"
  | "daisuushii"
  | "tsuuiisou"
  | "chinroutou"
  | "ryuuiisou"
  | "chuuren"
  | "suukantsu"
  | "tenhou"
  | "chiihou";

export type JpExtraId = "dora" | "ura" | "red";

export interface JpYaku {
  id: JpYakuId;
  /** As Hong Kong players call it (traditional characters, no kana) - what the app shows. */
  zh: string;
  /** The Japanese name, as the rulebooks write it (docs only). */
  ja: string;
  en: string;
  /** 飜 with a concealed hand. */
  closed: number;
  /** 飜 with calls; null: a concealed hand only. */
  open: number | null;
  /** A yakuman: counts as this many (13飜 each), whatever else the hand has. */
  yakuman?: boolean;
}

// Display order: the order a breakdown lists them in.
export const JP_YAKU: JpYaku[] = [
  { id: "tenhou", zh: "天和", ja: "天和", en: "Blessing of heaven", closed: 13, open: null, yakuman: true },
  { id: "chiihou", zh: "地和", ja: "地和", en: "Blessing of earth", closed: 13, open: null, yakuman: true },
  { id: "kokushi", zh: "國士無雙", ja: "国士無双", en: "Thirteen orphans", closed: 13, open: null, yakuman: true },
  { id: "suuankou", zh: "四暗刻", ja: "四暗刻", en: "Four concealed triplets", closed: 13, open: null, yakuman: true },
  { id: "daisangen", zh: "大三元", ja: "大三元", en: "Big three dragons", closed: 13, open: 13, yakuman: true },
  { id: "daisuushii", zh: "大四喜", ja: "大四喜", en: "Big four winds", closed: 13, open: 13, yakuman: true },
  { id: "shousuushii", zh: "小四喜", ja: "小四喜", en: "Little four winds", closed: 13, open: 13, yakuman: true },
  { id: "tsuuiisou", zh: "字一色", ja: "字一色", en: "All honours", closed: 13, open: 13, yakuman: true },
  { id: "chinroutou", zh: "清老頭", ja: "清老頭", en: "All terminals", closed: 13, open: 13, yakuman: true },
  { id: "ryuuiisou", zh: "綠一色", ja: "緑一色", en: "All green", closed: 13, open: 13, yakuman: true },
  { id: "chuuren", zh: "九蓮寶燈", ja: "九蓮宝燈", en: "Nine gates", closed: 13, open: null, yakuman: true },
  { id: "suukantsu", zh: "四槓子", ja: "四槓子", en: "Four kongs", closed: 13, open: 13, yakuman: true },
  { id: "double-riichi", zh: "雙立直", ja: "ダブル立直", en: "Double riichi", closed: 2, open: null },
  { id: "riichi", zh: "立直", ja: "立直", en: "Riichi", closed: 1, open: null },
  { id: "ippatsu", zh: "一發", ja: "一発", en: "Ippatsu", closed: 1, open: null },
  { id: "menzen-tsumo", zh: "門前清自摸", ja: "門前清自摸和", en: "Concealed self-draw", closed: 1, open: null },
  { id: "pinfu", zh: "平和", ja: "平和", en: "Pinfu", closed: 1, open: null },
  { id: "tanyao", zh: "斷么九", ja: "断么九", en: "All simples", closed: 1, open: 1 },
  { id: "iipeikou", zh: "一盃口", ja: "一盃口", en: "Pure double run", closed: 1, open: null },
  { id: "haku", zh: "役牌 白", ja: "役牌 白", en: "White dragon", closed: 1, open: 1 },
  { id: "hatsu", zh: "役牌 發", ja: "役牌 發", en: "Green dragon", closed: 1, open: 1 },
  { id: "chun", zh: "役牌 中", ja: "役牌 中", en: "Red dragon", closed: 1, open: 1 },
  { id: "seat-wind", zh: "門風", ja: "自風", en: "Seat wind", closed: 1, open: 1 },
  { id: "round-wind", zh: "圈風", ja: "場風", en: "Round wind", closed: 1, open: 1 },
  { id: "rinshan", zh: "嶺上開花", ja: "嶺上開花", en: "Win on a kong draw", closed: 1, open: 1 },
  { id: "chankan", zh: "搶槓", ja: "搶槓", en: "Robbing a kong", closed: 1, open: 1 },
  { id: "haitei", zh: "海底撈月", ja: "海底摸月", en: "Last tile self-draw", closed: 1, open: 1 },
  { id: "houtei", zh: "河底撈魚", ja: "河底撈魚", en: "Last discard", closed: 1, open: 1 },
  { id: "chiitoitsu", zh: "七對子", ja: "七対子", en: "Seven pairs", closed: 2, open: null },
  { id: "sanshoku", zh: "三色同順", ja: "三色同順", en: "Mixed triple run", closed: 2, open: 1 },
  { id: "ittsu", zh: "一氣通貫", ja: "一気通貫", en: "Straight", closed: 2, open: 1 },
  { id: "toitoi", zh: "對對和", ja: "対々和", en: "All triplets", closed: 2, open: 2 },
  { id: "sanankou", zh: "三暗刻", ja: "三暗刻", en: "Three concealed triplets", closed: 2, open: 2 },
  { id: "sanshoku-doukou", zh: "三色同刻", ja: "三色同刻", en: "Triple triplets", closed: 2, open: 2 },
  { id: "sankantsu", zh: "三槓子", ja: "三槓子", en: "Three kongs", closed: 2, open: 2 },
  { id: "shousangen", zh: "小三元", ja: "小三元", en: "Little three dragons", closed: 2, open: 2 },
  { id: "honroutou", zh: "混老頭", ja: "混老頭", en: "All terminals and honours", closed: 2, open: 2 },
  { id: "chanta", zh: "混全帶么九", ja: "混全帯么九", en: "Outside hand", closed: 2, open: 1 },
  { id: "junchan", zh: "純全帶么九", ja: "純全帯么九", en: "Terminals in every set", closed: 3, open: 2 },
  { id: "ryanpeikou", zh: "二盃口", ja: "二盃口", en: "Twice pure double run", closed: 3, open: null },
  { id: "honitsu", zh: "混一色", ja: "混一色", en: "Half flush", closed: 3, open: 2 },
  { id: "chinitsu", zh: "清一色", ja: "清一色", en: "Full flush", closed: 6, open: 5 },
];

export const JP_YAKU_BY_ID = new Map(JP_YAKU.map((y) => [y.id, y]));

export const JP_EXTRA: Record<JpExtraId, { zh: string; ja: string; en: string }> = {
  dora: { zh: "寶牌", ja: "ドラ", en: "Dora" },
  ura: { zh: "裏寶牌", ja: "裏ドラ", en: "Ura dora" },
  red: { zh: "赤寶牌", ja: "赤ドラ", en: "Red five" },
};

// What a yaku drops when it counts: the bigger hand takes the place of the
// smaller ones it's made of.
const REPLACES: Partial<Record<JpYakuId, JpYakuId[]>> = {
  "double-riichi": ["riichi"],
  ryanpeikou: ["iipeikou"],
  junchan: ["chanta"],
  chinitsu: ["honitsu"],
  honroutou: ["chanta", "junchan"],
};

/** The table's situation when the hand was won - what the tiles alone can't tell. */
export interface JpContext {
  seatWind: Wind;
  roundWind: Wind;
  selfDraw: boolean;
  /** The tile that completed the hand (null: not given - no wait 符, a triplet it might have finished counts concealed). */
  winningTile: Tile | null;
  /** 立直 declared (ダブル立直: on the first discard, nothing called before). */
  riichi: "none" | "riichi" | "double";
  /** 一発: won before the riichi player's next discard, with no call between. */
  ippatsu: boolean;
  /** 嶺上開花: won on a kong's replacement. */
  kongDraw: boolean;
  /** 搶槓: won on a tile added to a pung (or 国士 off a concealed kong). */
  robKong: boolean;
  /** Won on the last live tile (海底摸月) or its discard (河底撈魚). */
  lastTile: boolean;
  /** 天和 (the dealer's dealt hand) / 地和 (a non-dealer's first draw, no call before). */
  heavenly: "none" | "heaven" | "earth";
  /** Dora indicators turned (the dora is the next tile of each). */
  doraIndicators: Tile[];
  /** 裏ドラ indicators (counted only in riichi). */
  uraIndicators: Tile[];
  /** Dora and ura counted by hand (the Scoring tab's steppers), on top of any indicators. */
  doraCount?: number;
  uraCount?: number;
  /** Red fives in the hand. */
  red: number;
}

export const DEFAULT_JP_CONTEXT: JpContext = {
  seatWind: 1,
  roundWind: 1,
  selfDraw: false,
  winningTile: null,
  riichi: "none",
  ippatsu: false,
  kongDraw: false,
  robKong: false,
  lastTile: false,
  heavenly: "none",
  doraIndicators: [],
  uraIndicators: [],
  red: 0,
};

export type JpLimit = "mangan" | "haneman" | "baiman" | "sanbaiman" | "yakuman";

/** Each limit's name: `zh` as Hong Kong players write it (what the app shows), `ja` for the docs. */
export const JP_LIMIT_NAME: Record<JpLimit, { zh: string; ja: string; en: string }> = {
  mangan: { zh: "滿貫", ja: "満貫", en: "Mangan" },
  haneman: { zh: "跳滿", ja: "跳満", en: "Haneman" },
  baiman: { zh: "倍滿", ja: "倍満", en: "Baiman" },
  sanbaiman: { zh: "三倍滿", ja: "三倍満", en: "Sanbaiman" },
  yakuman: { zh: "役滿", ja: "役満", en: "Yakuman" },
};

export interface JpLine {
  id: JpYakuId | JpExtraId;
  /** 飜 (a yakuman line: 13 for each yakuman it counts as). */
  han: number;
  /** Dora: how many. */
  count?: number;
}

/** How the hand was read: melds + pair (and the wait), or a special hand. */
export type JpReading =
  | { shape: "melds"; pair: Tile[]; melds: ResolvedMeld[]; wait: JpWait }
  | { shape: "chiitoitsu" | "kokushi"; tiles: Tile[] };

export type JpWait = "ryanmen" | "kanchan" | "penchan" | "tanki" | "shanpon" | "unknown";

export interface JpScore {
  /** 飜, dora included; a yakuman hand 13 per yakuman. */
  han: number;
  fu: number;
  /** Yakuman the hand counts as (0: none; a 数え役満 is 1). */
  yakuman: number;
  /** 基本点: 符 × 2^(飜+2), capped by the limits (jpBasicPoints). */
  basic: number;
  limit: JpLimit | null;
  /** Has a 役: a win at all. Dora alone aren't one. */
  isWin: boolean;
  lines: JpLine[];
  reading: JpReading;
  /**
   * No winning tile given, and which tile it was would change the score: this
   * is the hand read on its best one (平和's two-sided wait, a 単騎's 符…).
   */
  bestWait?: boolean;
}

// ---- Tiles -----------------------------------------------------------------

const isHonor = (t: Tile) => t.suit === "z";
const isTerminal = (t: Tile) => t.suit !== "z" && (t.rank === 1 || t.rank === 9);
const isOrphan = (t: Tile) => isHonor(t) || isTerminal(t);
const isDragon = (t: Tile) => isHonor(t) && t.rank >= 5;
const isWind = (t: Tile) => isHonor(t) && t.rank <= 4;
const same = (a: Tile, b: Tile) => a.suit === b.suit && a.rank === b.rank;
const isTripletLike = (m: ResolvedMeld) => m.kind === "triplet" || m.kind === "kong";
// 緑一色: 2 3 4 6 8 索 and 發.
const isGreen = (t: Tile) => (t.suit === "b" && [2, 3, 4, 6, 8].includes(t.rank)) || (t.suit === "z" && t.rank === 6);

/** The dora an indicator shows: the next tile of its kind (9→1, 北→東, 白→發→中→白). */
export function doraOf(indicator: Tile): Tile {
  if (indicator.suit !== "z") return { suit: indicator.suit, rank: (indicator.rank % 9) + 1 };
  if (indicator.rank <= 4) return { suit: "z", rank: (indicator.rank % 4) + 1 };
  // Honours 5 中, 6 發, 7 白: 白 → 發 → 中 → 白.
  return { suit: "z", rank: indicator.rank === 7 ? 6 : indicator.rank === 6 ? 5 : 7 };
}

const doraCount = (indicators: Tile[], all: Tile[]) => indicators.reduce((n, ind) => n + all.filter((t) => same(t, doraOf(ind))).length, 0);

// The 役牌 a pair or triplet of this tile is, for this seat and round.
function yakuhaiOf(t: Tile, ctx: JpContext): JpYakuId[] {
  if (!isHonor(t)) return [];
  if (t.rank === 7) return ["haku"];
  if (t.rank === 6) return ["hatsu"];
  if (t.rank === 5) return ["chun"];
  const out: JpYakuId[] = [];
  if (t.rank === ctx.seatWind) out.push("seat-wind");
  if (t.rank === ctx.roundWind) out.push("round-wind");
  return out;
}

// ---- Points ----------------------------------------------------------------

/**
 * 基本点 for a hand: 符 × 2^(飜+2), up to 満貫's 2000, then the limits by
 * 飜. `yakuman` counts first (8000 each).
 */
export function jpBasicPoints(han: number, fu: number, yakuman: number, rules: JpRules = DEFAULT_JP_RULES): { basic: number; limit: JpLimit | null } {
  if (yakuman > 0) return { basic: 8000 * yakuman, limit: "yakuman" };
  if (han >= 13 && rules.kazoe) return { basic: 8000, limit: "yakuman" };
  if (han >= 11) return { basic: 6000, limit: "sanbaiman" };
  if (han >= 8) return { basic: 4000, limit: "baiman" };
  if (han >= 6) return { basic: 3000, limit: "haneman" };
  if (han >= 5) return { basic: 2000, limit: "mangan" };
  if (han <= 0) return { basic: 0, limit: null };
  const raw = fu * 2 ** (han + 2);
  if (raw >= 2000 || (rules.kiriage && raw >= 1920)) return { basic: 2000, limit: "mangan" };
  return { basic: raw, limit: null };
}

// ---- Readings --------------------------------------------------------------

interface Tally {
  yaku: Map<JpYakuId, number>;
  yakuman: Map<JpYakuId, number>;
  fu: number;
}

function addYaku(t: Tally, id: JpYakuId, han: number) {
  if (han > 0) t.yaku.set(id, (t.yaku.get(id) ?? 0) + han);
}

// What the situation adds whatever the shape (riichi, 一発, ツモ, the
// last tile, kongs). `closed`: nothing called. `hasKong`: 嶺上開花 needs a kong
// (Scoring's chips can be set on any hand).
function situationYaku(t: Tally, given: JpContext, closed: boolean, hasKong: boolean) {
  const ctx = hasKong || !given.kongDraw ? given : { ...given, kongDraw: false };
  if (closed && ctx.riichi !== "none") {
    addYaku(t, ctx.riichi === "double" ? "double-riichi" : "riichi", ctx.riichi === "double" ? 2 : 1);
    // (A kong - its 嶺上 draw - ends 一発, one's own concealed kong too.)
    if (ctx.ippatsu && !ctx.kongDraw) addYaku(t, "ippatsu", 1);
  }
  if (closed && ctx.selfDraw) addYaku(t, "menzen-tsumo", 1);
  if (ctx.kongDraw && ctx.selfDraw) addYaku(t, "rinshan", 1);
  if (ctx.robKong && !ctx.selfDraw) addYaku(t, "chankan", 1);
  // 嶺上開花 isn't 海底 too: the replacement isn't the wall's last tile.
  if (ctx.lastTile && ctx.selfDraw && !ctx.kongDraw) addYaku(t, "haitei", 1);
  if (ctx.lastTile && !ctx.selfDraw && !ctx.robKong) addYaku(t, "houtei", 1);
}

// Yakuman by the hand's tiles alone, and 天和 / 地和.
function tileYakuman(t: Tally, all: Tile[], ctx: JpContext, closed: boolean, hasKong = false) {
  if (all.every(isHonor)) t.yakuman.set("tsuuiisou", 1);
  if (all.every(isTerminal)) t.yakuman.set("chinroutou", 1);
  if (all.every(isGreen)) t.yakuman.set("ryuuiisou", 1);
  // A win on the deal / the first draw: 天和 for the dealer (seat 東), 地和
  // for anyone else - whichever was keyed, the seat decides. (A kong first: its draw is a
  // 嶺上 tile, not the deal's - no 天和 / 地和.)
  if (closed && !hasKong && ctx.heavenly !== "none" && ctx.selfDraw) t.yakuman.set(ctx.seatWind === 1 ? "tenhou" : "chiihou", 1);
}

// 役 by the hand's tiles alone (the flush family, 断么九, 混老頭).
function tileYaku(t: Tally, all: Tile[], closed: boolean, rules: JpRules) {
  const yaku = (id: JpYakuId) => {
    const y = JP_YAKU_BY_ID.get(id)!;
    const han = closed ? y.closed : y.open;
    if (han) addYaku(t, id, han);
  };
  const suits = new Set(all.filter((x) => !isHonor(x)).map((x) => x.suit));
  const honors = all.some(isHonor);
  if (suits.size === 1) yaku(honors ? "honitsu" : "chinitsu");
  if (!all.some(isOrphan) && (closed || rules.openTanyao)) yaku("tanyao");
  if (all.every(isOrphan) && honors && all.some(isTerminal)) yaku("honroutou");
}

// 九蓮宝燈: concealed (nothing declared), one suit, 1112345678999 plus one.
// 純正 (nine-sided): the hand without the winning tile is exactly that.
function chuuren(tiles: Tile[], win: Tile | null): "plain" | "pure" | null {
  if (tiles.length !== 14 || isHonor(tiles[0]) || tiles.some((x) => x.suit !== tiles[0].suit)) return null;
  const counts = Array(10).fill(0);
  for (const x of tiles) counts[x.rank]++;
  const need = [0, 3, 1, 1, 1, 1, 1, 1, 1, 3];
  if (!need.every((n, r) => counts[r] >= n)) return null;
  return win && win.suit === tiles[0].suit && counts[win.rank] - 1 === need[win.rank] ? "pure" : "plain";
}

// Every way the winning tile could have finished this split: the set (or
// pair) it sits in, and what wait that was. A tile given but in none of
// them (a bad input) reads as unknown.
function waitsOf(pair: Tile[], concealedMelds: ResolvedMeld[], win: Tile | null): { wait: JpWait; meld: number | null }[] {
  if (!win) return [{ wait: "unknown", meld: null }];
  const out: { wait: JpWait; meld: number | null }[] = [];
  if (same(pair[0], win)) out.push({ wait: "tanki", meld: null });
  concealedMelds.forEach((m, i) => {
    if (!m.tiles.some((x) => same(x, win))) return;
    if (m.kind !== "run") {
      out.push({ wait: "shanpon", meld: i });
      return;
    }
    const lo = Math.min(...m.tiles.map((x) => x.rank));
    const pos = win.rank - lo;
    const wait: JpWait = pos === 1 ? "kanchan" : (pos === 2 && lo === 1) || (pos === 0 && lo === 7) ? "penchan" : "ryanmen";
    out.push({ wait, meld: i });
  });
  return out.length ? out : [{ wait: "unknown", meld: null }];
}

function meldReading(pair: Tile[], declared: ResolvedMeld[], concealed: ResolvedMeld[], wait: { wait: JpWait; meld: number | null }, ctx: JpContext, rules: JpRules, freeTiles: Tile[]): Tally {
  const t: Tally = { yaku: new Map(), yakuman: new Map(), fu: 0 };
  const melds = [...declared, ...concealed];
  const all = [...melds.flatMap((m) => m.tiles), ...pair];
  const closed = declared.every((m) => m.concealed);
  const runs = melds.filter((m) => m.kind === "run");
  const sets = melds.filter(isTripletLike);
  const kongs = melds.filter((m) => m.kind === "kong").length;
  const low = (m: ResolvedMeld) => Math.min(...m.tiles.map((x) => x.rank));

  // A triplet finished off a discard was called, as far as 三暗刻 and 符 go.
  const ronSet = !ctx.selfDraw && wait.wait === "shanpon" ? wait.meld : null;
  const isConcealedSet = (m: ResolvedMeld) => m.concealed && (ronSet === null || concealed[ronSet] !== m);
  const concealedSets = sets.filter(isConcealedSet).length;

  // ---- Yakuman.
  tileYakuman(t, all, ctx, closed, kongs > 0);
  const dragonSets = sets.filter((m) => isDragon(m.tiles[0])).length;
  const windSets = sets.filter((m) => isWind(m.tiles[0])).length;
  if (dragonSets === 3) t.yakuman.set("daisangen", 1);
  if (windSets === 4) t.yakuman.set("daisuushii", rules.doubleYakuman ? 2 : 1);
  else if (windSets === 3 && isWind(pair[0])) t.yakuman.set("shousuushii", 1);
  if (concealedSets === 4) t.yakuman.set("suuankou", rules.doubleYakuman && wait.wait === "tanki" ? 2 : 1);
  if (kongs === 4) t.yakuman.set("suukantsu", 1);
  if (declared.length === 0) {
    const c = chuuren(freeTiles, ctx.winningTile);
    if (c) t.yakuman.set("chuuren", rules.doubleYakuman && c === "pure" ? 2 : 1);
  }
  if (t.yakuman.size) return t;

  // ---- 役.
  situationYaku(t, ctx, closed, kongs > 0);
  tileYaku(t, all, closed, rules);
  const yaku = (id: JpYakuId) => {
    const y = JP_YAKU_BY_ID.get(id)!;
    const han = closed ? y.closed : y.open;
    if (han) addYaku(t, id, han);
  };
  for (const m of sets) for (const id of yakuhaiOf(m.tiles[0], ctx)) addYaku(t, id, 1);

  const yakuhaiPair = yakuhaiOf(pair[0], ctx).length > 0;
  const pinfu = closed && runs.length === 4 && !yakuhaiPair && wait.wait === "ryanmen";
  if (pinfu) yaku("pinfu");

  if (closed) {
    const keys = new Map<string, number>();
    for (const m of runs) {
      const k = `${m.tiles[0].suit}${low(m)}`;
      keys.set(k, (keys.get(k) ?? 0) + 1);
    }
    const doubles = [...keys.values()].reduce((n, c) => n + Math.floor(c / 2), 0);
    if (doubles >= 2) yaku("ryanpeikou");
    else if (doubles === 1) yaku("iipeikou");
  }
  for (const r of [1, 2, 3, 4, 5, 6, 7]) {
    if (["m", "t", "b"].every((s) => runs.some((m) => m.tiles[0].suit === s && low(m) === r))) {
      yaku("sanshoku");
      break;
    }
  }
  for (const s of ["m", "t", "b"]) {
    if ([1, 4, 7].every((r) => runs.some((m) => m.tiles[0].suit === s && low(m) === r))) yaku("ittsu");
  }
  for (const r of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    if (["m", "t", "b"].every((s) => sets.some((m) => m.tiles[0].suit === s && m.tiles[0].rank === r))) yaku("sanshoku-doukou");
  }
  if (runs.length && [...melds.map((m) => m.tiles), pair].every((g) => g.some(isOrphan))) {
    yaku(all.some(isHonor) ? "chanta" : "junchan");
  }
  if (sets.length === 4) yaku("toitoi");
  if (concealedSets === 3) yaku("sanankou");
  if (kongs === 3) yaku("sankantsu");
  if (dragonSets === 2 && isDragon(pair[0])) yaku("shousangen");

  // ---- 符.
  if (pinfu) {
    t.fu = ctx.selfDraw ? 20 : 30;
    return t;
  }
  let fu = 20;
  if (closed && !ctx.selfDraw) fu += 10;
  if (ctx.selfDraw) fu += 2;
  for (const m of sets) {
    let f = m.kind === "kong" ? 8 : 2;
    if (isOrphan(m.tiles[0])) f *= 2;
    if (isConcealedSet(m)) f *= 2;
    fu += f;
  }
  fu += 2 * yakuhaiOf(pair[0], ctx).length;
  if (wait.wait === "tanki" || wait.wait === "kanchan" || wait.wait === "penchan") fu += 2;
  // 喰い平和: an open hand that comes to no more than the base is 30.
  if (!closed && fu === 20) fu = 30;
  t.fu = Math.ceil(fu / 10) * 10;
  return t;
}

function settle(t: Tally, ctx: JpContext, all: Tile[], closed: boolean, rules: JpRules, reading: JpReading): JpScore {
  const order = new Map(JP_YAKU.map((y, i) => [y.id, i]));
  const byOrder = (a: JpLine, b: JpLine) => (order.get(a.id as JpYakuId) ?? 99) - (order.get(b.id as JpYakuId) ?? 99);
  if (t.yakuman.size) {
    let lines: JpLine[] = [...t.yakuman].map(([id, n]) => ({ id, han: 13 * n }));
    // One yakuman at most, where the table doesn't add them up: the biggest -
    // on a tie a 包 one (大三元 / 大四喜), so the line shown is the one 包 is for.
    const liable = (l: JpLine) => l.id === "daisangen" || l.id === "daisuushii";
    if (!rules.multiYakuman) lines = [lines.reduce((a, b) => (b.han > a.han || (b.han === a.han && liable(b) && !liable(a)) ? b : a))];
    lines.sort(byOrder);
    const yakuman = lines.reduce((n, l) => n + l.han / 13, 0);
    const { basic, limit } = jpBasicPoints(0, 0, yakuman, rules);
    return { han: 13 * yakuman, fu: t.fu, yakuman, basic, limit, isWin: true, lines, reading };
  }
  const dropped = new Set<JpYakuId>();
  for (const id of t.yaku.keys()) for (const r of REPLACES[id] ?? []) dropped.add(r);
  const lines: JpLine[] = [...t.yaku].filter(([id]) => !dropped.has(id)).map(([id, han]) => ({ id, han }));
  lines.sort(byOrder);
  const yakuHan = lines.reduce((n, l) => n + l.han, 0);
  const isWin = yakuHan > 0;
  const dora = doraCount(ctx.doraIndicators, all) + Math.max(0, ctx.doraCount ?? 0);
  const ura = closed && ctx.riichi !== "none" ? doraCount(ctx.uraIndicators, all) + Math.max(0, ctx.uraCount ?? 0) : 0;
  if (dora) lines.push({ id: "dora", han: dora, count: dora });
  if (ura) lines.push({ id: "ura", han: ura, count: ura });
  // 赤ドラ: up to the table's red fives (none with them off).
  const red = Math.max(0, Math.min(ctx.red, rules.redFives));
  if (red > 0) lines.push({ id: "red", han: red, count: red });
  const han = yakuHan + dora + ura + red;
  const { basic, limit } = isWin ? jpBasicPoints(han, t.fu, 0, rules) : { basic: 0, limit: null };
  const yakuman = limit === "yakuman" ? 1 : 0;
  return { han, fu: t.fu, yakuman, basic, limit, isWin, lines, reading };
}

const better = (a: JpScore, b: JpScore) =>
  Number(b.isWin) - Number(a.isWin) || b.basic - a.basic || b.han - a.han || b.fu - a.fu;

/**
 * Score a complete JP hand. `parsed` is the hand as the Scoring tab (or
 * Play) holds it - called melds and concealed kongs declared, the rest free,
 * the winning tile among them. Null when it isn't a complete JP hand. A
 * complete hand with no 役 scores with `isWin` false (and its dora shown).
 */
export function scoreJpHand(parsed: ParsedScoringHand, ctx: JpContext = DEFAULT_JP_CONTEXT, rules: JpRules = DEFAULT_JP_RULES): JpScore | null {
  // No winning tile given (Scoring, before one's marked): it was one of the
  // hand's own free tiles, so each is tried and the best reading kept - with
  // a flag when the choice mattered, so the screen can ask for the tile.
  if (!ctx.winningTile) {
    const kinds = parsed.freeTiles.filter((x, i, all) => all.findIndex((y) => same(x, y)) === i);
    let best: JpScore | null = null;
    let first: JpScore | null = null;
    let differs = false;
    for (const k of kinds) {
      const r = scoreJpHand(parsed, { ...ctx, winningTile: { suit: k.suit, rank: k.rank } }, rules);
      if (!r) continue;
      if (!first) first = r;
      else if (r.isWin !== first.isWin || r.basic !== first.basic || r.han !== first.han || r.fu !== first.fu) differs = true;
      if (!best || better(r, best) < 0) best = r;
    }
    return best && differs ? { ...best, bestWait: true } : best;
  }
  const declared: ResolvedMeld[] = parsed.declaredMelds.map((m) => ({ tiles: m.tiles, kind: m.kind, concealed: m.concealed }));
  const meldsNeeded = JP_MELDS - declared.length;
  if (meldsNeeded < 0) return null;
  const free = parsed.freeTiles;
  if (free.length !== meldsNeeded * 3 + 2) return null;
  const all = [...declared.flatMap((m) => m.tiles), ...free];
  const closed = declared.every((m) => m.concealed);
  const candidates: JpScore[] = [];

  const special = jpSpecialHand(free, meldsNeeded);
  if (special === "kokushi") {
    const t: Tally = { yaku: new Map(), yakuman: new Map(), fu: 0 };
    // 十三面: the hand waited on all thirteen - every kind held once without the winning tile.
    const w = ctx.winningTile;
    const thirteen = !!w && free.filter((x) => same(x, w)).length === 2;
    t.yakuman.set("kokushi", rules.doubleYakuman && thirteen ? 2 : 1);
    tileYakuman(t, all, ctx, true);
    candidates.push(settle(t, ctx, all, true, rules, { shape: "kokushi", tiles: free }));
  }
  if (special === "chiitoitsu") {
    const t: Tally = { yaku: new Map(), yakuman: new Map(), fu: 25 };
    tileYakuman(t, all, ctx, true);
    if (!t.yakuman.size) {
      addYaku(t, "chiitoitsu", 2);
      situationYaku(t, ctx, true, false);
      tileYaku(t, all, true, rules);
    }
    candidates.push(settle(t, ctx, all, true, rules, { shape: "chiitoitsu", tiles: free }));
  }

  for (const { pair, melds } of decomposeHandAll(free, meldsNeeded)) {
    // (Free tiles are never a kong: a kong is declared.)
    if (melds.some((m) => m.kind === "kong")) continue;
    const concealed = melds.map((m) => ({ ...m, concealed: true }));
    for (const wait of waitsOf(pair, concealed, ctx.winningTile)) {
      const t = meldReading(pair, declared, concealed, wait, ctx, rules, free);
      candidates.push(settle(t, ctx, all, closed, rules, { shape: "melds", pair, melds: [...declared, ...concealed], wait: wait.wait }));
    }
  }

  if (!candidates.length) return null;
  return candidates.sort(better)[0];
}
