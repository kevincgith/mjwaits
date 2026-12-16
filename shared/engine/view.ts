// One seat's view of a hand: everything that seat may see, and nothing more.
//
// The multiplayer server holds the whole GameState - the wall and all four
// hands - and sends each player only viewFor(state, theirSeat): their own
// tiles, and of everyone else what's face up on the table (melds, flowers,
// ponds, 叮). Other hands are a count; the wall is a count; another player's
// concealed kong lies face down. Once the hand is over every hand is shown,
// as at a real table. view.test.ts checks that a view doesn't change when
// everything the seat can't see is shuffled.

import { sortTiles, type Tile } from "./mahjong";
import { deadWallSize, liveTilesLeft, playFeatures, type Chain, type GameMeld, type GameState, type HandResult, type Player, type TableBonus } from "./game";
import { patternDisplayName, type ScoreResult } from "./scoring";
import type { StyleScore } from "./styles/index";

// A meld as another seat sees it: a concealed kong is four face-down tiles.
export type MeldView = GameMeld | { kind: "kong"; concealed: true; hidden: true; from: null };

export interface SeatView {
  // The tiles in hand: this seat's own, or everyone's once the hand is over;
  // otherwise null - only `handCount` is known.
  hand: Tile[] | null;
  handCount: number;
  melds: MeldView[];
  flowers: Player["flowers"];
  discards: Tile[];
  riichi?: Player["riichi"]; // `passed` your own only (it tells you held a win)
  overWater?: boolean; // your own only, likewise
  overWaterShort?: boolean; // likewise
  declinedWin?: boolean; // likewise
  passedWin?: Tile; // your own only, likewise
  passedWins?: Tile[]; // likewise
  played?: true; // past its first turn (地叮 / 人胡)
  passedPung?: Tile; // your own only (it tells what you hold)
  passedPungs?: Tile[]; // likewise
  threw?: Tile; // your own only: the last throw, barring a claim back of it
  claimedAway?: Tile[]; // its discards others claimed (フリテン reads them)
}

// A finished hand's result as it travels: the score as its total and the
// patterns by name - ScoreResult itself holds the pattern definitions,
// functions and all.
export interface ScoreView {
  total: number;
  patterns: { id: string; name: string; tai: number }[];
  // 嚦咕雙食: the same tiles read two ways, both scored (total is their sum).
  // `patterns` holds both readings, the second from this index on - so each
  // is shown as its own list, not one list with everything in it twice.
  second?: number;
  // A style's ceiling reached (HK's 爆棚).
  limit?: true;
  // A style paid by more than its total (JP): 符, and the points (基本点).
  fu?: number;
  points?: number;
}
export type ResultView = Omit<HandResult, "score" | "styleScore" | "alsoWon"> & {
  score: ScoreView | null;
  alsoWon?: { winner: number; score: ScoreView | null; scoreError: string | null; bao?: number; baoRule?: string }[];
};

// A score a style's engine made (HK…): its lines by their Chinese names; a
// limit pattern shows the hand's total.
export function styleScoreView(score: StyleScore): ScoreView {
  return {
    total: score.total,
    patterns: score.lines.map((l) => ({ id: l.id, name: l.count > 1 ? `${l.zh} ×${l.count}` : l.zh, tai: l.value === "limit" ? (l.limitValue ?? score.total) : l.value })),
    ...(score.limit ? { limit: true as const } : {}),
    ...(score.fu !== undefined ? { fu: score.fu } : {}),
    ...(score.points !== undefined ? { points: score.points } : {}),
  };
}

// One winner's score as it travels, whichever scorer made it.
export const winScoreView = (w: { score: ScoreResult | null; styleScore?: StyleScore | null }): ScoreView | null =>
  w.score ? scoreView(w.score) : w.styleScore ? styleScoreView(w.styleScore) : null;

export function scoreView(score: ScoreResult): ScoreView {
  const named = (matched: ScoreResult["matched"], hand: ScoreResult["hand"]) =>
    matched.map(({ pattern, tai }) => ({ id: pattern.id, name: patternDisplayName(pattern, hand), tai }));
  const first = named(score.matched, score.hand);
  if (!score.second) return { total: score.total, patterns: first };
  return { total: score.total, patterns: [...first, ...named(score.second.matched, score.second.hand)], second: first.length };
}

export type PhaseView =
  // `drawn` and `forbidden` only for the seat whose turn it is; `drew` for
  // everyone - that they're holding a tile just drawn (not which: whether a
  // player drew or called is seen by all), so it can stand apart.
  // `chain` (the kongs and bonus tiles replaced this turn) for everyone: all were seen.
  // `flowerWin` (花糊 may be declared) and `owed` (it waits on that before
  // its draw) for everyone: the flowers are in sight.
  | { kind: "turn"; seat: number; drawn: Tile | null; drew?: true; replacement: "flower" | "kong" | null; forbidden?: Tile[]; chain?: Chain; flowerWin?: true; owed?: "front" | "back" }
  | { kind: "claims"; from: number; tile: Tile; robKong?: true; concealedKong?: true } // robKong: a kong shown for 搶槓, not a discard (concealedKong: a 暗槓, robbed by 十三么 only)
  // 換牌: every pile laid face down - your own you see, the others' only as
  // backs ("back"); a place taken, empty (null); and who took each.
  | {
      kind: "swap";
      dice: [number, number];
      rounds: number;
      count: number;
      round: number;
      stage: "give" | "take";
      piles: ((Tile | "back" | null)[] | null)[];
      taker: number;
      took: number[];
      takenBy?: (number | null)[][];
    }
  | { kind: "over"; result: ResultView };

// A look at another seat's tiles (see mayPeek): what's standing in its hand,
// without a tile just drawn, and its concealed kongs. Nothing else of what it
// knows or has passed up.
export interface PeekView {
  seat: number;
  tiles: Tile[];
  kongs: Tile[][];
}

// 偷睇: a player who has declared 叮 may look at another seat's tiles while the
// hand is on. Their own hand is locked, so what they see can't change it.
// (Not at a JP table: リーチ is no license to look.)
export function mayPeek(s: GameState, you: number, seat: number): boolean {
  if (playFeatures(s).riichiRules) return false;
  return you >= 0 && seat >= 0 && seat !== you && !!s.players[you]?.riichi && !!s.players[seat] && (s.phase.kind === "turn" || s.phase.kind === "claims");
}

export function peekView(s: GameState, seat: number): PeekView {
  const p = s.players[seat];
  const tiles = copyTiles(p.hand);
  const drawn = s.phase.kind === "turn" && s.phase.seat === seat ? s.phase.drawn : null;
  if (drawn) {
    const at = tiles.findIndex((t) => t.suit === drawn.suit && t.rank === drawn.rank);
    if (at >= 0) tiles.splice(at, 1);
  }
  return { seat, tiles: sortTiles(tiles), kongs: p.melds.filter((m) => m.kind === "kong" && m.concealed).map((m) => copyTiles(m.tiles)) };
}

export interface TableView {
  // The seat you're peeking at, while you are (see mayPeek).
  peek?: PeekView;
  // Who's peeking at you, right now. Only you are told.
  peekedBy?: number[];
  you: number;
  players: SeatView[];
  wallLeft: number; // live tiles left to draw
  deadWall: number;
  dealer: number;
  roundWind: GameState["roundWind"];
  dealerStreak: number;
  firstDealer: number;
  phase: PhaseView;
  firstGoAround: boolean;
  discardsMade: number;
  lahs: NonNullable<GameState["lahs"]>;
  multiWin: boolean;
  dice?: GameState["dice"];
  diceBonus?: GameState["diceBonus"];
  tableBonuses: TableBonus[];
  chase?: GameState["chase"];
  // How the game's been going for each seat (see Feel) - by table seat.
  feel?: GameState["feel"];
  // The style played (absent: HKTW) and its rules - for each phone's own
  // hand checks (13 tiles, 起糊…).
  style?: GameState["style"];
  styleRules?: GameState["styleRules"];
  // A match style (JP): the points, 本場 and sticks; the dora indicators
  // face up (the ura only once the hand is over), and how many are up.
  match?: GameState["match"];
  dora?: { indicators: Tile[]; ura: Tile[]; shown: number; pending?: number };
}

const copyTiles = (tiles: Tile[]) => tiles.map((t) => ({ suit: t.suit, rank: t.rank, ...(t.red ? { red: true as const } : {}) }));

// `shown`: at a hand's end, whose hands everyone sees - all of them unless
// the table keeps losing hands hidden (then the winners', and whoever
// chose to show). You always see your own. `seeAll`: someone watching whom
// the host has let see every tile (the table's askSeeAll).
// A concealed kong (暗槓) stays face down to the others till the hand's
// over - then it's shown with the rest of that player's hand (a hand kept
// hidden keeps it hidden too).
// `peek`: the seat you're looking at, and who's looking at you.
export function viewFor(s: GameState, you: number, shown: (seat: number) => boolean = () => true, seeAll = false, peek?: { at: number | null; by: number[] }): TableView {
  const over = s.phase.kind === "over";
  // (JP declares a 暗槓 face up: nothing to hide.)
  const kongShown = !!playFeatures(s).concealedKongShown;
  const players: SeatView[] = s.players.map((p, seat) => {
    const open = seeAll || seat === you || (over && shown(seat));
    return {
      hand: open ? copyTiles(p.hand) : null,
      handCount: p.hand.length,
      melds: p.melds.map((m): MeldView => (m.kind === "kong" && m.concealed && !open && !kongShown ? { kind: "kong", concealed: true, hidden: true, from: null } : { ...m, tiles: copyTiles(m.tiles) })),
      flowers: p.flowers.map((f) => ({ ...f })),
      discards: copyTiles(p.discards),
      // A passed-up win says the hand was ready: only to whoever sees the hand.
      ...(p.riichi ? { riichi: open ? { ...p.riichi } : { state: p.riichi.state, discard: p.riichi.discard, ippatsu: p.riichi.ippatsu, ...(p.riichi.ponds ? { ponds: p.riichi.ponds } : {}), ...(p.riichi.melds ? { melds: p.riichi.melds } : {}) } } : {}),
      ...(open && p.overWater ? { overWater: true } : {}),
      ...(open && p.overWaterShort ? { overWaterShort: true } : {}),
      ...(open && p.declinedWin ? { declinedWin: true } : {}),
      ...(open && p.passedWin ? { passedWin: { ...p.passedWin } } : {}),
      ...(open && p.passedWins ? { passedWins: p.passedWins.map((t) => ({ ...t })) } : {}),
      ...(p.played ? { played: true as const } : {}),
      ...(seat === you && p.passedPung ? { passedPung: { ...p.passedPung } } : {}),
      ...(seat === you && p.passedPungs ? { passedPungs: p.passedPungs.map((t) => ({ ...t })) } : {}),
      ...(seat === you && p.threw ? { threw: { ...p.threw } } : {}),
      ...(p.claimedAway ? { claimedAway: copyTiles(p.claimedAway) } : {}),
    };
  });
  let phase: PhaseView;
  if (s.phase.kind === "turn") {
    const mine = seeAll || s.phase.seat === you;
    phase = {
      kind: "turn",
      seat: s.phase.seat,
      drawn: mine && s.phase.drawn ? { ...s.phase.drawn } : null,
      ...(s.phase.drawn ? { drew: true as const } : {}),
      replacement: s.phase.replacement,
      ...(mine && s.phase.forbidden ? { forbidden: copyTiles(s.phase.forbidden) } : {}),
      ...(s.phase.chain ? { chain: { ...s.phase.chain } } : {}),
      ...(s.phase.flowerWin ? { flowerWin: true as const } : {}),
      ...(s.phase.owed ? { owed: s.phase.owed } : {}),
    };
  } else if (s.phase.kind === "claims") {
    phase = { kind: "claims", from: s.phase.from, tile: { ...s.phase.tile }, ...(s.phase.robKong ? { robKong: true as const } : {}), ...(s.phase.concealedKong ? { concealedKong: true as const } : {}) };
  } else if (s.phase.kind === "swap") {
    const ph = s.phase;
    phase = {
      kind: "swap",
      dice: [...ph.dice] as [number, number],
      rounds: ph.rounds,
      count: ph.count,
      round: ph.round,
      stage: ph.stage,
      piles: ph.piles.map((pile, seat) => (pile ? pile.map((t) => (!t ? null : seeAll || seat === you ? { suit: t.suit, rank: t.rank, ...(t.red ? { red: true as const } : {}) } : "back")) : null)),
      taker: ph.taker,
      took: [...ph.took],
      ...(ph.takenBy ? { takenBy: ph.takenBy.map((row) => [...row]) } : {}),
    };
  } else {
    const { score, styleScore, alsoWon, ...rest } = s.phase.result;
    phase = {
      kind: "over",
      result: {
        ...structuredClone(rest),
        score: winScoreView({ score, styleScore }),
        ...(alsoWon ? { alsoWon: alsoWon.map((w) => ({ winner: w.winner, score: winScoreView(w), scoreError: w.scoreError, ...(w.bao !== undefined ? { bao: w.bao, ...(w.baoRule ? { baoRule: w.baoRule } : {}) } : {}) })) } : {}),
      },
    };
  }
  const peekedBy = peek?.by.filter((seat) => mayPeek(s, seat, you)) ?? [];
  return {
    ...(peek && peek.at !== null && mayPeek(s, you, peek.at) ? { peek: peekView(s, peek.at) } : {}),
    ...(peekedBy.length ? { peekedBy } : {}),
    you,
    players,
    wallLeft: liveTilesLeft(s),
    deadWall: Math.min(deadWallSize(s), s.wall.length),
    dealer: s.dealer,
    roundWind: s.roundWind,
    dealerStreak: s.dealerStreak,
    firstDealer: s.firstDealer ?? 0,
    phase,
    firstGoAround: s.firstGoAround,
    discardsMade: s.discardsMade,
    lahs: structuredClone(s.lahs ?? []),
    multiWin: !!s.multiWin,
    ...(s.dice ? { dice: [...s.dice] as GameState["dice"] } : {}),
    ...(s.diceBonus ? { diceBonus: structuredClone(s.diceBonus) } : {}),
    tableBonuses: structuredClone(s.tableBonuses ?? []),
    ...(s.chase ? { chase: structuredClone(s.chase) } : {}),
    ...(s.feel ? { feel: structuredClone(s.feel) } : {}),
    ...(s.style ? { style: s.style } : {}),
    ...(s.styleRules !== undefined ? { styleRules: structuredClone(s.styleRules) } : {}),
    ...(s.match ? { match: structuredClone(s.match) } : {}),
    // (The indicators not yet turned, and the ura till the hand's over, stay face down: the server keeps them.)
    ...(s.dora
      ? {
          dora: {
            indicators: copyTiles(s.dora.indicators.slice(0, s.dora.shown)),
            ura: over || seeAll ? copyTiles(s.dora.ura.slice(0, s.dora.shown)) : [],
            shown: s.dora.shown,
            ...(s.dora.pending ? { pending: s.dora.pending } : {}),
          },
        }
      : {}),
  };
}
