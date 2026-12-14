// 入門: a lesson's table, dealt from a wall laid out for it - the hands it
// teaches with, and the tiles drawn in the order they come off.
//
// The JP wall (see dealHand): its last ten tiles are the dora stacks
// (indicator, 裏 below it - turned over in that order); the first 52 the
// four hands, thirteen each from the dealer round; then the draws off the
// front in turn order; a kong's replacement off the back, before the dora.
// Bots in a lesson throw what they draw, so the draw stream is the whole
// script: what each player draws, they throw - in the order the table plays,
// calls included (after a 碰 the turn moves on from the caller, no draw).

import { dealHand, fullWall, SEATS, type GameState, type WallTile } from "@mjwaits/shared/engine/game";
import { tileKey, type Tile } from "@mjwaits/shared/engine/mahjong";
import { seededRng } from "@mjwaits/shared/engine/bots";
import { DEFAULT_JP_RULES, type JpRules } from "@mjwaits/shared/engine/styles/jpRules";

/** "123m456t789b11z" -> tiles; "0m" a red 5. (m 萬, t 筒, b 索, z 字: 1-4 東南西北, 5 中, 6 發, 7 白.) */
export function tiles(code: string): Tile[] {
  const out: Tile[] = [];
  for (const [, digits, suit] of code.matchAll(/(\d+)([mtbz])/g))
    for (const d of digits) out.push(d === "0" ? { suit: suit as Tile["suit"], rank: 5, red: true } : { suit: suit as Tile["suit"], rank: Number(d) });
  return out;
}

export interface Rig {
  /** Who deals: 0 makes you (seat 0) 東. */
  dealer?: number;
  /** Seats' 13 (a seat left out gets 13 from the shuffle - it only throws what it draws). */
  hands: Partial<Record<number, string>>;
  /** Every draw in the order taken: the dealer's 14th first. */
  stream: string[];
  /** Dora indicators in the order turned (the first shown at the deal), and the 裏 under them. */
  dora?: string[];
  ura?: string[];
  /** Kong replacements, in the order drawn. */
  rinshan?: string[];
  /** A bot's 立直: seat → which of its throws (1st, 2nd…) declares. Its hand must be ready then. */
  riichi?: Partial<Record<number, number>>;
}

const N = 136;
const DORA_STACKS = 5;

/** The 136 tiles laid out as the rig says, the rest shuffled from `seed` in the gaps. */
export function riggedWall(rig: Rig, seed = 1): WallTile[] {
  const dealer = rig.dealer ?? 0;
  const pool: Tile[] = fullWall(false, 3).flatMap((w) => ("tile" in w ? [w.tile] : []));
  const take = (t: Tile): Tile => {
    const i = pool.findIndex((p) => tileKey(p) === tileKey(t) && !p.red === !t.red);
    if (i < 0) throw new Error(`入門 wall: no ${t.red ? "red " : ""}${tileKey(t)} left`);
    return pool.splice(i, 1)[0];
  };
  const wall: (Tile | null)[] = Array(N).fill(null);
  const put = (i: number, t: Tile) => {
    if (wall[i]) throw new Error(`入門 wall: slot ${i} taken`);
    wall[i] = take(t);
  };
  for (let k = 0; k < SEATS; k++) {
    const seat = (dealer + k) % SEATS;
    const code = rig.hands[seat];
    if (code === undefined) continue;
    const h = tiles(code);
    if (h.length !== 13) throw new Error(`入門 wall: seat ${seat} has ${h.length} tiles, not 13`);
    h.forEach((t, n) => put(k * 13 + n, t));
  }
  rig.stream.flatMap(tiles).forEach((t, n) => put(52 + n, t));
  (rig.dora ?? []).flatMap(tiles).forEach((t, n) => put(N - 2 * DORA_STACKS + 2 * n, t));
  (rig.ura ?? []).flatMap(tiles).forEach((t, n) => put(N - 2 * DORA_STACKS + 2 * n + 1, t));
  (rig.rinshan ?? []).flatMap(tiles).forEach((t, n) => put(N - 2 * DORA_STACKS - 1 - n, t));
  const rng = seededRng(seed);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return wall.map((t) => ({ tile: t ?? pool.pop()! }));
}

/**
 * A lesson's rules: the house defaults, but no abortive draws (a planned hand
 * isn't called off) and no bust (a lesson is one hand, not a match - a 役滿
 * off one player mustn't end it in standings).
 */
export const LESSON_RULES: JpRules = { ...DEFAULT_JP_RULES, abortiveDraws: false, bust: false, redFives: 3 };

export function dealLesson(rig: Rig, seed = 1): GameState {
  return dealHand({ dealer: rig.dealer ?? 0, roundWind: 1, dealerStreak: 0, style: "jp", styleRules: LESSON_RULES, noSecondChance: true }, riggedWall(rig, seed), seededRng(seed));
}
