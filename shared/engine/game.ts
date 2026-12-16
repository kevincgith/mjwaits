// A playable 4-seat Taiwanese 16-tile hand: one human (seat 0) against three
// local bots (seats 1-3, counter-clockwise turn order 0 -> 1 -> 2 -> 3).
//
// Pure state + transitions, no React: every function takes a GameState and
// returns a new one (or a list of the moves open to a seat), so the Play tab
// just renders state and feeds back what the human or a bot picked.
//
// Rules modelled: 144 tiles (136 + 8 flowers/seasons), 16 tiles each, bonus
// tiles set aside and replaced from the back of the wall, chow (from the
// player on your left only), pung, exposed / concealed / added kong with a
// replacement draw, win off a discard or by self-draw, and an exhaustive draw
// once the wall is used up - every tile is played (HKTW keeps no dead wall;
// see deadWallSize). Claim priority
// is win > pung/kong > chow; two wins off one discard go to the first winner
// in turn order (截胡) - or, at a table that plays 一炮多響 (GameState
// multiWin), every one of them wins and is paid (雙響 / 三響). 叮 (riichi): a ready player may declare with a
// discard, which locks the hand (see Riichi). 搶槓: adding a tile to a
// declared pung (加槓) gives anyone who could win on that tile the chance to
// take it, as if it were a discard (see Robbing a kong). Not modelled: other
// purely declared house calls.
//
// Scoring hands the finished hand to scoring.ts's scoreParsedHand, with the
// context the table actually knows (seat/round wind, self-draw, the winning
// tile, last-tile / replacement-draw / heavenly wins, dealer).
//
// Styles: a game plays one style (GameState.style - HKTW when absent). The
// hand's size, what makes it complete, the least a win must be worth, the
// table's features (叮, 換牌, 過水, the house bonuses) and, for every style but
// HKTW, the scoring and the money all come from that style's engine
// (styles/index.ts). HKTW's own 台 / 拉 path below is its engine's built-in.

import {
  allTileKinds,
  getWaits,
  sortTiles,
  tileCount,
  tileKey,
  type Tile,
} from "./mahjong";
import { DEFAULT_SETTINGS, nextLahs, previewWin, type Lah, type PairPayment, type ScoreSettings } from "./ledger";
import {
  scoreParsedHand,
  type BonusTile,
  type GameContext,
  type MeldDeclaration,
  type RiichiState,
  type ScoreResult,
  type Wind,
} from "./scoring";
import { luckyDeal, luckyDraw, pickDestiny, type DestinyKind, type FunLevel, type FunLuck } from "./luck";
import { checkTake, pileLeft, swapCount, swapRounds, swapsOn, takeOrder, type Split, type SwapPhase, type SwapRules } from "./swap";
import { DEFAULT_STYLE, engineFor, rulesFor, styleOf, type AnyStyleEngine, type MatchStanding, type MjStyle, type PlayFeatures, type PlayWinFacts, type StyleScore } from "./styles/index";

export const SEATS = 4;
export const HUMAN = 0;
// Tiles left unplayed at the back of the wall: once only these remain, the
// hand is an exhaustive draw (流局). Taiwanese tables commonly keep 16.
// Tiles kept back at the wall's end, never drawn (留底): the style's own
// count (PlayFeatures.deadWall). HKTW and HK play every tile: none.
export const deadWallSize = (s: TableStyle) => playFeatures(s).deadWall;

export type WallTile = { tile: Tile } | { bonus: BonusTile };

export interface GameMeld {
  kind: "run" | "triplet" | "kong";
  tiles: Tile[];
  concealed: boolean;
  // Who it was claimed from (null for concealed kongs). An added kong keeps
  // its original pung's source.
  from: number | null;
  // A called run: the tile taken from the discard (shown in the middle).
  claimed?: Tile;
  // A kong made by adding the fourth to a called pung (加槓): its last tile the added one.
  added?: true;
}

// 叮: declared with a discard that leaves the hand ready. From then on the
// hand is locked - every draw that doesn't win is thrown, and the player can
// call only a win. `state` is 天叮 (dealer) / 地叮 when declared with the
// player's first discard before any call, else plain 叮. `discard` is the
// index in the pond of the declaring tile (drawn sideways). `ippatsu` (一發)
// holds until the player's own next discard - calls and kongs at the table
// don't end it.
export interface Riichi {
  state: Exclude<RiichiState, "none">;
  discard: number;
  ippatsu: boolean;
  // How many tiles each pond held when it was declared (by seat; its own the
  // tiles before its declaring one): every tile thrown since is past it - the
  // new row a table starts at a 叮, its own pond's with the declaring tile.
  ponds?: number[];
  // And how many melds each seat had: every one since has its claimed tile
  // thrown since the 叮 (an added kong keeps its pung's place).
  melds?: number[];
  // Passed up a win (on a discard, or its own draw): no more wins this hand.
  // (Under フリテン, PlayFeatures.passedWinBar "furiten": no more wins off a
  // discard - a 自摸 still wins.)
  passed?: boolean;
  // リーチ (PlayFeatures.riichiRules): its stick, put on the table once the
  // declaring tile passes without a win off it.
  stickDue?: true;
}

export interface Player {
  hand: Tile[];
  melds: GameMeld[];
  flowers: BonusTile[];
  discards: Tile[];
  riichi?: Riichi;
  // 過水: passed up a win (not 叮) - no win, off a discard or drawn, till
  // it throws a tile that doesn't complete its hand - or kongs one that
  // doesn't: a kong's tile counts as a tile thrown, its own (暗槓/加槓) or
  // one claimed (明槓). So a kong made with a win there to call - off a
  // complete hand, or off a discard that would have won - is that win
  // passed up, and the replacement can't win.
  overWater?: boolean;
  // (フリテン) The overWater above came only off tiles that completed the
  // hand with no win worth calling (JP's no 役) - none was offered: its bar
  // says so. Goes with overWater.
  overWaterShort?: boolean;
  // Turned down a win it could have called this hand (a 和 offered, a 自摸
  // there): what the result card's thoughts say - not the フリテン bookkeeping
  // above, which marks any tile it would complete, 役 or not.
  declinedWin?: boolean;
  // 蘇州過後無艇搭 (a style whose 過水 is "same-tile", HK): passed up a win
  // off this tile - no win on it again till this player's next draw.
  passedWin?: Tile;
  // Earlier wins passed up before the same draw (passedWin is the latest): each tile barred too.
  passedWins?: Tile[];
  // Passed up a pung (or kong) of this tile: no calling it again till the
  // next draw or call - the same tile thrown by someone else meanwhile is barred.
  passedPung?: Tile;
  // Any passed before that one in the same go-around (see hasPassedPung).
  passedPungs?: Tile[];
  // The tile it last threw, till its next draw or call: no claiming that
  // tile back (pung, kong or run) - nor a run made with two tiles the thrown
  // one made a run with too (threw 1m from 123m: no 234m off a 4m - a 456m
  // off it is fine). See runBarred.
  threw?: Tile;
  // Has thrown a tile this hand (its pond can be empty again once a discard
  // is claimed): its first turn is behind it - for 地叮 / 人胡.
  played?: true;
  // フリテン (PlayFeatures.passedWinBar "furiten"): its discards others
  // claimed - still its own pond as furiten reads it.
  claimedAway?: Tile[];
}

// Whether `threw` (see Player.threw) bars taking `tile` into a run with the
// ranks `a` and `b` (of its suit): it's the thrown tile, or the thrown tile
// would have made a run with those same two - taking `tile` would only swap
// one end of that run for the other (threw 5m, holding 67m: no 678m off an
// 8m; 789m with 79m is a run 5m never fitted, so it's fine).
export function runBarred(threw: Tile | undefined, tile: Tile, a: number, b: number): boolean {
  if (!threw || threw.suit !== tile.suit) return false;
  if (threw.rank === tile.rank) return true;
  const [lo, hi] = [Math.min(a, b, threw.rank), Math.max(a, b, threw.rank)];
  return hi - lo === 2 && new Set([a, b, threw.rank]).size === 3;
}

export type Phase =
  // `seat` holds a full hand (3k+2 tiles) and must discard, kong or win.
  // `forbidden`: 食替 - tiles that can't be discarded straight after a chow or
  // pung (see swapDiscardBan). Optional so games saved before it load as "none".
  // `chain`: the kongs and bonus tiles replaced so far this turn, for 槓摸 /
  // 花摸 on a win at the end of it.
  // `flowerWin`: 花糊 may be declared now (see canFlowerWin).
  // `owed`: the turn waits on that choice before its draw - the bonus tile
  // that opened 花糊 not yet replaced ("back", from the wall's end), or a
  // hand dealt seven at its first draw ("front"). 補花 (the `draw` move)
  // passes 花糊 up and draws; nothing else can be done till then.
  | { kind: "turn"; seat: number; drawn: Tile | null; replacement: "flower" | "kong" | null; forbidden?: Tile[]; chain?: Chain; flowerWin?: true; owed?: "front" | "back" }
  // `seat` just discarded `tile`; the others may claim it. `robKong`: `seat`
  // is adding `tile` to a pung instead - the others may only win on it (搶槓),
  // and it's in no one's pond; `chain` is that turn's, carried on if the kong
  // stands.
  // `concealedKong`: the kong shown is a concealed one - robbed only where
  // the style allows (HK's 十三么; see robsConcealedKong).
  | { kind: "claims"; from: number; tile: Tile; robKong?: true; concealedKong?: true; chain?: Chain }
  | { kind: "over"; result: HandResult }
  // 換牌 before the first draw, on a round that swaps (see swap.ts).
  | SwapPhase;

// `bao`: the seat whose discard the chain's first kong was claimed off (包自摸).
// `kongRun`: the kongs since the last bonus tile drawn - HK's 槓上, which a
// flower resets (absent: as many as `kongs`).
export type Chain = { kongs: number; flowers: number; bao?: number; kongRun?: number };

// 包自摸 off a kong: the style plays it (HKTW) and the table hasn't turned it off.
const kongBaoOn = (s: GameState) => playFeatures(s).kongBao && !s.noBaoZimo;

// The chain so far with one more kong and/or `flowers` more bonus tiles;
// left off the phase while it's empty.
// (The flowers come after the kong: drawn off its replacement.)
function extendChain(chain: Chain | undefined, kongs: number, flowers: number): { chain?: Chain } {
  const allKongs = (chain?.kongs ?? 0) + kongs;
  const kongRun = flowers > 0 ? 0 : (chain?.kongRun ?? chain?.kongs ?? 0) + kongs;
  const next: Chain = { kongs: allKongs, flowers: (chain?.flowers ?? 0) + flowers, ...(kongRun !== allKongs ? { kongRun } : {}), ...(chain?.bao !== undefined ? { bao: chain.bao } : {}) };
  return next.kongs || next.flowers ? { chain: next } : {};
}

export interface HandResult {
  winner: number | null; // null = exhaustive draw
  from: number | null; // discarder, null on self-draw / draw
  tile: Tile | null;
  score: ScoreResult | null;
  // A style scored by its engine (HK…): its score here, `score` null.
  styleScore?: StyleScore | null;
  scoreError: string | null;
  // Tai change per seat: the winner gains what the payer(s) lose.
  deltas: number[];
  // Each payer's share, with any 拉/踢 add-on (see settleWin). Optional so
  // results saved before 拉 load.
  pairs?: PairPayment[];
  robKong?: true; // 搶槓: won on `from`'s kong tile, not a discard
  // 一炮多響: the other winners off the same discard, in turn order after
  // `winner`. Their payments are in `deltas` and `pairs` with the first's.
  // (bao: that winner's own 包 seat, where it differs from the first's - JP's ダブロン.)
  alsoWon?: { winner: number; score: ScoreResult | null; styleScore?: StyleScore | null; scoreError: string | null; bao?: number; baoRule?: string }[];
  // 反雪 paid on this 自摸: each of the last 雙響 / 三響's winners to the
  // player who dealt into it (see GameState.fanXueDue). In `deltas` too.
  fanXue?: { from: number; to: number; amount: number }[];
  // 包自摸: a 自摸 at the end of a chain a kong off this seat's discard
  // started - this seat alone paid (its own share; see Chain.bao). Or, at a
  // style's table, the seat its 包 rule names, paying everyone's share.
  bao?: number;
  // The style's 包 rule that made `bao` pay (e.g. 十二章包); absent: 包自摸.
  baoRule?: string;
  // 花糊: won on the bonus tiles alone.
  bonusWin?: true;
  // A match style's 流局 (PlayFeatures.match): who was ready, and the seats
  // that made 流し満貫 (paid instead of the tenpai payments).
  tenpai?: boolean[];
  nagashi?: number[];
  // 途中流局: the hand called off (九種九牌, 四風連打, 四家立直, 四開槓, 三家和).
  abortive?: "九種九牌" | "四風連打" | "四家立直" | "四開槓" | "三家和";
  // The match ended with this hand: its final standings, best first; and
  // the リーチ sticks still on the table, to the top player.
  gameEnd?: MatchStanding[];
  potTo?: { seat: number; amount: number };
}

export interface GameState {
  wall: WallTile[]; // live wall: draws come off the front, replacements off the back
  players: Player[];
  dealer: number;
  roundWind: Wind;
  dealerStreak: number; // consecutive dealer wins/draws before this hand (連莊)
  // The game's first dealer: the round wind moves on when the deal comes
  // back to them, and 東局/南局/... count from them. Absent: seat 0 (as
  // every game saved before it began).
  firstDealer?: number;
  phase: Phase;
  // True until the first claim or the dealer's first discard round completes -
  // what heavenly/earthly wins need.
  firstGoAround: boolean;
  discardsMade: number;
  log: string[];
  // 拉 between seats ("0".."3"), carried from hand to hand - the house
  // rules the Scores tab keeps (see ledger.ts): a repeat win off the same
  // player adds half the 拉, winning back (踢) adds half and resets it, a
  // draw keeps every 拉 and any other win ends the holder's. Optional so
  // games saved before 拉 load.
  lahs?: Lah[];
  // 換牌: the house rule's settings, carried from hand to hand like
  // multiWin - absent at a table that never swaps.
  swapRules?: SwapRules;
  // The dealer's three dice for this deal (see rollDice); absent when the
  // wall was laid out in advance (the arena's duplicate deals).
  dice?: Dice;
  // A number 0..1 per seat, drawn at the deal: how a bot feels about a long
  // shot this hand (see specialRoutes in bots.ts). Never sent to a phone.
  moods?: number[];
  // How the game has been going, carried from hand to hand (see feelAfter):
  // what the bots' tempers and grudges go by (bots.ts). Nothing hidden in
  // it - it's all from hands everyone saw end.
  feel?: Feel;
  // What the dice pay before the first discard (圍骰), per seat, and whether
  // the table has already paid it - so a reload can't pay it twice.
  diceBonus?: { name: string; deltas: number[]; paid: boolean };
  // Bonuses paid at the table during the hand - flowers (花 / 草 / 花草 /
  // 八仙過海, 7搶1 / 1搶7, see flowerBonus), 暗槓, 追 and 嗌錯 - in the order they
  // came, each marked once the table has paid it.
  tableBonuses?: TableBonus[];
  // The run of the same tile discarded seat after seat with no call between,
  // toward 追 (see CHASE_PENALTY).
  chase?: { seat: number; tile: Tile; run: number };
  // 一炮多響: every player who wins off a discard (or a robbed kong) wins
  // and is paid. Off (the default) is 截胡: the first in turn order takes it.
  // A table setting, carried from hand to hand.
  multiWin?: boolean;
  // 反雪 (on unless this says otherwise; see the Scores tab's, ledger.ts):
  // the player who dealt into a 雙響 / 三響 and self-draws the next hand
  // anyone wins gets FAN_XUE from each of those winners, into their new 拉
  // on them. `true` here turns it off. A table setting, carried like multiWin.
  noFanXue?: boolean;
  // 包自摸 (on unless this says otherwise): a self-drawn win at the end of
  // a chain started by a kong off someone's discard is paid by that
  // discarder alone - their own share, the others nothing. `true` here turns
  // it off. A table setting, carried like multiWin.
  noBaoZimo?: boolean;
  // A second chance (on unless this says otherwise; see secondChance): `true`
  // here turns it off. A table setting, carried like multiWin.
  noSecondChance?: boolean;
  // The last 雙響 / 三響 - who dealt in, who won, and what each would pay
  // back - till the next win (a draw keeps it).
  fanXueDue?: { loser: number; winners: number[]; amount: number };
  // 神之手 Golden Hand (fun mode, see luck.ts): one seat dealt and drawn lucky. Set only
  // at a single-player table, carried from hand to hand like multiWin.
  fun?: FunLuck;
  // The style played - absent: HKTW (every game saved before styles) - and
  // its table rules as saved (read through its engine: see tableRules).
  // Carried from hand to hand.
  style?: MjStyle;
  styleRules?: unknown;
  // A match style (PlayFeatures.match, JP): each seat's points now (sticks
  // put up already off), the 本場 count and the リーチ sticks on the table
  // (供託). Carried from hand to hand; a new match starts them over.
  match?: { points: number[]; honba: number; sticks: number };
  // Dora (PlayFeatures.dora): the indicators set aside at the deal, the
  // first `shown` face up; the ura under them (seen at a リーチ win);
  // `pending`: open kongs whose new indicator turns at their maker's discard.
  dora?: { indicators: Tile[]; ura: Tile[]; shown: number; pending?: number };
}

// ---- The style ------------------------------------------------------------

// What the style helpers read: a GameState, or anything carrying its style.
export type TableStyle = Pick<GameState, "style" | "styleRules">;

// (A save from a later build with a style this one lacks reads as HKTW, not a crash.)
export const gameStyle = (t?: TableStyle): MjStyle => styleOf(t?.style);
const styleEngine = (t?: TableStyle): AnyStyleEngine => engineFor(gameStyle(t));

// The style's rules (read once per saved object: see rulesFor).
export const tableRules = (t?: TableStyle): unknown => rulesFor(gameStyle(t), t?.styleRules);

// Which of the table's features this game plays (叮, 換牌, 過水, the house bonuses…).
export const playFeatures = (t?: TableStyle): PlayFeatures => styleEngine(t).play(tableRules(t));

// Scored and paid by the style's engine (every style but HKTW's built-in 台 / 拉).
export const scoredByStyle = (t?: TableStyle) => !styleEngine(t).builtIn;

// The least a win must be worth at this table, in the style's unit (HK's
// 起糊); 0 where any win counts.
export const leastWin = (t?: TableStyle): number => (scoredByStyle(t) ? styleEngine(t).minWin(tableRules(t)) : 0);

// Tiles dealt to each seat (the dealer's first draw makes one more).
export const dealSize = (t?: TableStyle) => styleEngine(t).shape.melds * 3 + 1;

// Shanten as the style counts it (HK: 十三么 at 13 tiles).
export const handShanten = (t: TableStyle | undefined, tiles: Tile[], melds: number) => styleEngine(t).shanten(tiles, melds, tableRules(t));

// The tiles that would complete these, as the style counts it.
export const handWaits = (t: TableStyle | undefined, tiles: Tile[], melds: number) => styleEngine(t).waits(tiles, melds, tableRules(t));

export interface TableBonus {
  seat: number;
  name: "花" | "草" | "花草" | "八仙過海" | "7搶1" | "1搶7" | "暗槓" | "追" | "嗌錯" | "立直";
  deltas: number[];
  paid: boolean;
}

// Seats as the ledger names players, and its settlement with everything
// the tai list already counts (底, 莊, 連莊) switched off so nothing is
// counted twice - leaving the 拉/踢 add-on, and 莊 on another player's 自摸
// (see settleWins).
const SEAT_IDS = ["0", "1", "2", "3"];
export const PLAY_LAH_SETTINGS: ScoreSettings = { ...DEFAULT_SETTINGS, base: 0, dealerTai: 0, streakTai: 0, lahRound: "up", tiRound: "up" };

// What one winner collects, per payer, given the 拉 in play - the same
// numbers the Scores tab's 食胡 sheet would show.
// `bao`: 包自摸 - on a 自摸, only this seat pays (its own share).
export function settleWin(lahs: Lah[], dealer: number, winner: number, from: number | null, tai: number, dealerStreak = 0, bao: number | null = null): PairPayment[] {
  return settleWins(lahs, dealer, [{ seat: winner, tai }], from, dealerStreak, bao);
}

// The same for several winners off one discard (一炮多響): the Scores tab's
// 雙響 / 三響 settlement.
// 莊 is in the hand's farn when the dealer wins or deals in. On another
// player's 自摸 the dealer still pays it (1 + 2 per 連莊), as the Scores tab
// has it - on the dealer's own pair alone.
export function settleWins(lahs: Lah[], dealer: number, winners: { seat: number; tai: number }[], from: number | null, dealerStreak = 0, bao: number | null = null): PairPayment[] {
  const dealerPays = from === null && !winners.some((w) => w.seat === dealer);
  const extra = dealerPays ? DEFAULT_SETTINGS.dealerTai + DEFAULT_SETTINGS.streakTai * dealerStreak : 0;
  return previewWin({ seats: SEAT_IDS, dealer, streak: 0, lahs, settings: PLAY_LAH_SETTINGS }, winners, from, 0, extra, bao);
}

// The 拉/踢 add-on `winner` would get from `payer` right now (0 if none).
export function lahAddOn(lahs: Lah[] | undefined, winner: number, payer: number): { amount: number; kind: "拉" | "踢" | null; value: number } {
  const pull = lahs?.find((l) => l.holder === SEAT_IDS[winner] && l.pulled === SEAT_IDS[payer]);
  if (pull) return { amount: Math.ceil(pull.value / 2), kind: "拉", value: pull.value };
  const kick = lahs?.find((l) => l.holder === SEAT_IDS[payer] && l.pulled === SEAT_IDS[winner]);
  if (kick) return { amount: Math.ceil(kick.value / 2), kind: "踢", value: kick.value };
  return { amount: 0, kind: null, value: 0 };
}

// 投降: a player 拉'd 3 or more times in a row by the same holder may end
// that 拉 between hands, paying nothing - giving up the chance to 踢 it back -
// but only straight after a hand that involved them: the holder has just
// won from them (their discard, or the holder's self-draw). After a draw,
// or a hand the holder won off someone else, the 拉 stands.
// This is the Play table's house rule; the Scores tab leaves 投降 to the
// players (house rules vary).
export const SURRENDER_AFTER = 3;

// The 拉 `pulled` may surrender right now: its chain against them is long
// enough, and the hand is over (surrender happens between hands).
export function surrenderable(s: GameState, pulled: number): Lah[] {
  if (s.phase.kind !== "over") return [];
  const paid = s.phase.result.pairs ?? [];
  return (s.lahs ?? []).filter(
    (l) => l.pulled === SEAT_IDS[pulled] && l.count >= SURRENDER_AFTER && paid.some((p) => p.winner === l.holder && p.payer === l.pulled)
  );
}

export function surrender(s: GameState, holder: number, pulled: number): GameState {
  if (!surrenderable(s, pulled).some((l) => l.holder === SEAT_IDS[holder])) throw new Error("投降 needs a 拉 of 3 or more, between hands");
  return { ...s, lahs: (s.lahs ?? []).filter((l) => !(l.holder === SEAT_IDS[holder] && l.pulled === SEAT_IDS[pulled])) };
}

// ---- Wall ---------------------------------------------------------------

// Where the randomness comes from: a number in [0, 1). Math.random on a phone;
// the multiplayer server passes one built on crypto.getRandomValues.
export type Random = () => number;

function shuffled<T>(arr: T[], random: Random = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// `redFives`: one 5 of each of that many suits red (赤ドラ, JP).
export function fullWall(bonusTiles = true, redFives = 0): WallTile[] {
  const wall: WallTile[] = [];
  const reds = (["m", "t", "b"] as const).slice(0, redFives);
  for (const kind of allTileKinds()) for (let i = 0; i < 4; i++) wall.push({ tile: i === 0 && kind.rank === 5 && (reds as readonly string[]).includes(kind.suit) ? { ...kind, red: true } : { ...kind } });
  if (bonusTiles)
    for (const kind of ["flower", "season"] as const)
      for (const rank of [1, 2, 3, 4] as const) wall.push({ bonus: { kind, rank } });
  return wall;
}

// The tiles a table of this style plays: 144, or 136 where the style leaves
// the flowers out (an HK table played without them).
export const tileTotal = (t?: TableStyle) => (playFeatures(t).bonusTiles ? 144 : 136);

export function seatWind(seat: number, dealer: number): Wind {
  return (((seat - dealer + SEATS) % SEATS) + 1) as Wind;
}

export const sameTile = (a: Tile, b: Tile) => a.suit === b.suit && a.rank === b.rank;

// The tiles out of a hand, and the ones taken: a red five (赤ドラ) or not as
// asked for where the hand holds both (a plain 5 asked for keeps the red one).
function takeTiles(hand: Tile[], tiles: Tile[]): { rest: Tile[]; taken: Tile[] } {
  const rest = hand.slice();
  const taken: Tile[] = [];
  for (const t of tiles) {
    let i = rest.findIndex((h) => sameTile(h, t) && !h.red === !t.red);
    if (i < 0) i = rest.findIndex((h) => sameTile(h, t));
    if (i < 0) throw new Error(`Tile ${tileKey(t)} not in hand`);
    taken.push(rest.splice(i, 1)[0]);
  }
  return { rest, taken };
}

function removeTiles(hand: Tile[], tiles: Tile[]): Tile[] {
  return takeTiles(hand, tiles).rest;
}

// The hand's own copy of a tile (a red five's mark and all): a red five
// asked for, or a plain one where the hand holds one.
function ownTile(hand: Tile[], t: Tile): Tile {
  const own = hand.find((h) => sameTile(h, t) && !h.red === !t.red) ?? hand.find((h) => sameTile(h, t));
  return own ? { ...own } : { suit: t.suit, rank: t.rank };
}

function cloneState(s: GameState): GameState {
  return {
    ...s,
    wall: s.wall.slice(),
    players: s.players.map((p) => ({
      hand: p.hand.slice(),
      melds: p.melds.map((m) => ({ ...m, tiles: m.tiles.slice() })),
      flowers: p.flowers.slice(),
      discards: p.discards.slice(),
      ...(p.riichi ? { riichi: { ...p.riichi } } : {}),
      ...(p.overWater ? { overWater: true } : {}),
      ...(p.overWaterShort ? { overWaterShort: true } : {}),
      ...(p.passedWin ? { passedWin: { ...p.passedWin } } : {}),
      ...(p.passedWins ? { passedWins: p.passedWins.map((t) => ({ ...t })) } : {}),
      // (The bars on a claim back and a passed pung, kept - dropped here,
      // they were gone a step after they were set.)
      ...(p.passedPung ? { passedPung: { ...p.passedPung } } : {}),
      ...(p.passedPungs ? { passedPungs: p.passedPungs.map((t) => ({ ...t })) } : {}),
      ...(p.threw ? { threw: { ...p.threw } } : {}),
      ...(p.played ? { played: true as const } : {}),
      ...(p.claimedAway ? { claimedAway: p.claimedAway.slice() } : {}),
    })),
    log: s.log.slice(),
    ...(s.tableBonuses ? { tableBonuses: s.tableBonuses.slice() } : {}),
    ...(s.fun ? { fun: { ...s.fun } } : {}),
    ...(s.match ? { match: { ...s.match, points: s.match.points.slice() } } : {}),
    ...(s.dora ? { dora: { ...s.dora } } : {}),
  };
}

export const liveTilesLeft = (s: GameState) => Math.max(0, s.wall.length - deadWallSize(s));

// Draws one tile for `seat` (front of the wall, or the back for a
// replacement), setting aside any bonus tiles and replacing them from the
// back. Returns the ordinary tile that ends up in hand, or null if the live
// wall ran out first. Mutates `s`.
interface Drawn {
  tile: Tile | null;
  flowered: boolean;
  flowers: number;
  // 花糊: stopped on the bonus tile that opened it, before its replacement.
  paused?: true;
}

// `pause`: a draw in play (not the deal) - it stops on a bonus tile that
// opens 花糊 (see flowerWinOpens), judged with the turn's chain as afterDraw
// would put it on the pause (`turn`: chain, kongs, carried - as afterDraw's).
type TurnChain = { chain: Chain | undefined; kongs: number; carried: number };
function drawInto(s: GameState, seat: number, fromBack: boolean, pause: false | TurnChain = false): Drawn {
  let back = fromBack;
  let flowers = 0;
  // 神之手: the lucky seat's own draw (not a tile of the deal) may be one
  // from further down the wall.
  const p = s.players[seat];
  if (!fromBack && s.fun?.seat === seat && p.hand.length === meldsNeeded(p, s) * 3 + 1) {
    luckyDraw(p.hand, meldsNeeded(p, s), s.wall, s.fun, !p.riichi?.passed && !p.overWater, Math.random, p.melds);
  }
  const dead = deadWallSize(s);
  while (s.wall.length > dead) {
    delete s.players[seat].passedPung; // a draw lifts a passed pung
    delete s.players[seat].passedWin; // and a passed win's tile (蘇州過後無艇搭)
    delete s.players[seat].passedWins;
    delete s.players[seat].passedPungs;
    delete s.players[seat].threw; // and the bar on a claim back
    const w = back ? s.wall.pop()! : s.wall.shift()!;
    if ("bonus" in w) {
      s.players[seat].flowers.push(w.bonus);
      const earned = flowerBonus(s.players[seat].flowers, (s.tableBonuses ?? []).filter((b) => b.seat === seat).map((b) => b.name));
      // (The house's flower bonuses: only where the style pays them.)
      const bonuses = playFeatures(s).tableBonuses;
      if (bonuses) for (const name of earned) (s.tableBonuses ??= []).push({ seat, name, deltas: collectFromEach(seat, FLOWER_BONUS[name]), paid: false });
      const rob = bonuses ? flowerRobbery(s.players.map((p) => p.flowers.length), seat) : null;
      if (rob) (s.tableBonuses ??= []).push({ seat: rob.seat, name: rob.name, deltas: collectFromOne(rob.seat, rob.from, FLOWER_ROBBERY), paid: false });
      flowers++;
      back = true;
      if (pause && flowerWinOpens(s, seat, extendChain(pause.chain, pause.kongs, pause.carried + flowers - 1).chain ?? null)) return { tile: null, flowered: true, flowers, paused: true };
      continue;
    }
    s.players[seat].hand.push(w.tile);
    return { tile: w.tile, flowered: flowers > 0, flowers };
  }
  return { tile: null, flowered: flowers > 0, flowers };
}

// ---- Dealing --------------------------------------------------------------

// ---- Dice ---------------------------------------------------------------------

export type Dice = [number, number, number];

// The wall: 144 tiles in 72 stacks of two, 18 stacks in front of each seat.
const STACKS_PER_SIDE = 18;

// 圍骰: all three dice the same - the dealer collects this from each player.
export const TRIPLE_DICE_BONUS = 5;
// 蛇骰: a 1-2-3 (in any order) - the dealer, who rolled it, pays this to each.
export const SNAKE_DICE_PENALTY = 5;

// What a roll pays, per seat, before the hand is played (null if nothing).
export function diceBonus(dice: Dice, dealer: number): { name: string; deltas: number[] } | null {
  if (dice[0] === dice[1] && dice[1] === dice[2]) {
    const deltas = Array.from({ length: SEATS }, (_, seat) => (seat === dealer ? TRIPLE_DICE_BONUS * (SEATS - 1) : -TRIPLE_DICE_BONUS));
    return { name: "圍骰", deltas };
  }
  if ([...dice].sort((a, b) => a - b).join("") === "123") {
    const deltas = Array.from({ length: SEATS }, (_, seat) => (seat === dealer ? -SNAKE_DICE_PENALTY * (SEATS - 1) : SNAKE_DICE_PENALTY));
    return { name: "蛇骰", deltas };
  }
  return null;
}

// ---- Flower bonuses -----------------------------------------------------------

// What each other player pays the one who completes:
//   草 - a 1-2-3-4 from both sets mixed (1f 2f 3s 4s)
//   花 - a 1-2-3-4 of one set (梅蘭菊竹 or 春夏秋冬)
//   花草 - one flower completing both at once (5 + 3)
//   八仙過海 - all eight
// At most one 花 and one 草 per player per hand, however many more form.
export const FLOWER_BONUS = { 草: 3, 花: 5, 花草: 8, 八仙過海: 100 } as const;

// 暗槓: a concealed kong collects this from each player when declared.
export const CONCEALED_KONG_BONUS = 5;

// 追: four players in a row discard the same tile, with no call between -
// the first of them pays each of the others this (an honour tile, or m/t/b).
export const CHASE_PENALTY = { honour: 5, suited: 10 };

// 7搶1 / 1搶7: the last of the eight flowers out, split seven and one - paid
// by the other of the two only.
export const FLOWER_ROBBERY = 30;

const collectFromOne = (seat: number, from: number, amount: number) =>
  Array.from({ length: SEATS }, (_, i) => (i === seat ? amount : i === from ? -amount : 0));

// Given each seat's flower count just after `drew` took one: the eighth out,
// with one seat holding seven and another one. Drawing it into the seven is
// 7搶1 (collects off the one); drawing it as the lone one is 1搶7 (collects
// off the seven).
export function flowerRobbery(counts: number[], drew: number): { seat: number; from: number; name: "7搶1" | "1搶7" } | null {
  if (counts.reduce((a, b) => a + b, 0) !== 8) return null;
  const seven = counts.indexOf(7);
  const one = counts.indexOf(1);
  if (seven < 0 || one < 0) return null;
  if (drew === seven) return { seat: seven, from: one, name: "7搶1" };
  if (drew === one) return { seat: one, from: seven, name: "1搶7" };
  return null;
}

const collectFromEach = (seat: number, amount: number) =>
  Array.from({ length: SEATS }, (_, i) => (i === seat ? amount * (SEATS - 1) : -amount));

// What a seat's flowers newly earn, given what it has already collected.
export function flowerBonus(flowers: BonusTile[], had: TableBonus["name"][]): (keyof typeof FLOWER_BONUS)[] {
  const ranks = (kind: BonusTile["kind"]) => new Set(flowers.filter((f) => f.kind === kind).map((f) => f.rank));
  const fl = ranks("flower");
  const se = ranks("season");
  const hua = fl.size === 4 || se.size === 4;
  // Every rank, with both sets among them: a mixed 1-2-3-4 can always be picked.
  const cao = new Set([...fl, ...se]).size === 4 && fl.size > 0 && se.size > 0;
  const hadHua = had.includes("花") || had.includes("花草");
  const hadCao = had.includes("草") || had.includes("花草");
  const out: (keyof typeof FLOWER_BONUS)[] = [];
  const newHua = hua && !hadHua;
  const newCao = cao && !hadCao;
  if (newHua && newCao) out.push("花草");
  else if (newHua) out.push("花");
  else if (newCao) out.push("草");
  if (fl.size === 4 && se.size === 4 && !had.includes("八仙過海")) out.push("八仙過海");
  return out;
}

export const rollDice = (rng: () => number = Math.random): Dice => [1, 2, 3].map(() => 1 + Math.floor(rng() * 6)) as Dice;

// Where the dice break the wall, as at a real table: the total, counted
// round from the dealer (1 = the dealer's own wall, 2 the next seat's, 3
// across, 4 the one before), picks whose wall; that many stacks are counted
// in from its end, and the deal starts from the break. Same rule as the
// Dice tab.
export function wallBreak(dice: Dice, dealer: number): { seat: number; stacks: number } {
  const total = dice[0] + dice[1] + dice[2];
  return { seat: (dealer + total - 1) % SEATS, stacks: total };
}

// The shuffled wall turned so drawing starts at the break (replacements come
// off the other end of the same break). Every arrangement is equally likely
// either way - this makes the deal work like the real thing.
function breakWall(wall: WallTile[], dice: Dice, dealer: number): WallTile[] {
  const { seat, stacks } = wallBreak(dice, dealer);
  // (18 stacks a side; 17 without the flowers.)
  const perSide = wall.length === 144 ? STACKS_PER_SIDE : Math.floor(wall.length / 8);
  const at = (((seat * perSide + stacks) * 2) % wall.length + wall.length) % wall.length;
  return [...wall.slice(at), ...wall.slice(0, at)];
}

// How the session is going for each seat, from the hands so far.
export interface Feel {
  // -1..1 per seat: on a losing run .. on a winning one. Each hand's tai
  // moves it; it fades back toward 0 over a few hands.
  form: number[];
  // sore[a][b], 0..1: how sore seat `a` is at seat `b` - from dealing in to
  // them (a lot), or their self-draws (a little). Fades too.
  sore: number[][];
}
export const NO_FEEL = (): Feel => ({ form: [0, 0, 0, 0], sore: Array.from({ length: SEATS }, () => [0, 0, 0, 0]) });
const FORM_KEEP = 0.65;
const FORM_TAI = 80; // a hand's tai for a full step
const SORE_KEEP = 0.7;
const SORE_DEAL_IN = 0.6;
const SORE_SELF_DRAW = 0.15;

// `s.feel` after the hand `s` has just ended (see Feel).
export function feelAfter(s: GameState): Feel {
  const was = s.feel ?? NO_FEEL();
  if (s.phase.kind !== "over") return was;
  const r = s.phase.result;
  const unit = (x: number) => Math.max(-1, Math.min(1, x));
  const form = was.form.map((f, i) => unit(FORM_KEEP * f + (r.deltas[i] ?? 0) / FORM_TAI));
  const sore = was.sore.map((row) => row.map((x) => x * SORE_KEEP));
  const winners = r.winner === null ? [] : [r.winner, ...(r.alsoWon ?? []).map((w) => w.winner)];
  for (const w of winners) {
    if (r.from !== null) sore[r.from][w] = Math.min(1, sore[r.from][w] + SORE_DEAL_IN);
    else for (let a = 0; a < SEATS; a++) if (a !== w) sore[a][w] = Math.min(1, sore[a][w] + SORE_SELF_DRAW);
    // (A win off someone settles some of the score with them.)
    if (r.from !== null) sore[w][r.from] *= 0.4;
  }
  return { form, sore };
}

export function newGame(
  opts: { multiWin?: boolean; noFanXue?: boolean; noBaoZimo?: boolean; noSecondChance?: boolean; swapRules?: SwapRules; fun?: FunLevel; style?: MjStyle; styleRules?: unknown } = {}
): GameState {
  return dealHand({ dealer: 0, roundWind: 1, dealerStreak: 0, ...opts });
}

export function dealHand(
  opts: {
    dealer: number;
    roundWind: Wind;
    dealerStreak: number;
    firstDealer?: number;
    lahs?: Lah[];
    multiWin?: boolean;
    noFanXue?: boolean;
    noBaoZimo?: boolean;
    noSecondChance?: boolean;
    fanXueDue?: GameState["fanXueDue"];
    swapRules?: SwapRules;
    feel?: Feel;
    fun?: FunLevel; // 神之手: you (seat 0) dealt and drawn lucky
    funLast?: DestinyKind; // the hand before's destiny, not dealt twice running
    style?: MjStyle; // absent: HKTW
    styleRules?: unknown;
    match?: GameState["match"]; // a match style's points, 本場 and sticks (absent: a new match)
  },
  wall?: WallTile[],
  random: Random = Math.random
): GameState {
  // A table-made wall: shuffled, the dice rolled, broken where they say. A
  // wall passed in (the arena, tests) is dealt as it is.
  const dice = wall ? undefined : rollDice(random);
  // What this style plays: the rest of the table's options give way to it.
  const style = opts.style && opts.style !== DEFAULT_STYLE ? { style: opts.style, ...(opts.styleRules !== undefined ? { styleRules: opts.styleRules } : {}) } : {};
  const features = playFeatures(style);
  const multiWin = features.multiWin ?? opts.multiWin;
  const swapRules = features.swap ? opts.swapRules : undefined;
  const fun = features.luck ? opts.fun : undefined;
  const s: GameState = {
    wall: wall ?? breakWall(shuffled(fullWall(features.bonusTiles, features.redFives ?? 0), random), dice!, opts.dealer),
    players: Array.from({ length: SEATS }, () => ({ hand: [], melds: [], flowers: [], discards: [] })),
    dealer: opts.dealer,
    roundWind: opts.roundWind,
    dealerStreak: opts.dealerStreak,
    // (A game's first hand: its dealer.)
    ...((opts.firstDealer ?? opts.dealer) ? { firstDealer: opts.firstDealer ?? opts.dealer } : {}),
    phase: { kind: "turn", seat: opts.dealer, drawn: null, replacement: null },
    firstGoAround: true,
    discardsMade: 0,
    log: [],
    lahs: opts.lahs ?? [],
    ...style,
    ...(multiWin ? { multiWin: true } : {}),
    ...(opts.noFanXue ? { noFanXue: true } : {}),
    ...(opts.noBaoZimo ? { noBaoZimo: true } : {}),
    ...(opts.noSecondChance ? { noSecondChance: true } : {}),
    ...(opts.fanXueDue ? { fanXueDue: opts.fanXueDue } : {}),
    ...(swapRules ? { swapRules } : {}),
    ...(opts.feel ? { feel: opts.feel } : {}),
    ...(dice ? { dice } : {}),
  };
  const bonus = dice && features.tableBonuses ? diceBonus(dice, opts.dealer) : null;
  if (bonus) s.diceBonus = { ...bonus, paid: false };
  // A match style: the points so far (a new match: everyone at the start).
  if (features.match) s.match = opts.match ? { ...opts.match, points: opts.match.points.slice() } : { points: Array(SEATS).fill(features.match.startPoints), honba: 0, sticks: 0 };
  // Dora: the indicator stacks set aside from the wall's back, the first shown.
  if (features.dora) {
    const stacks = s.wall.splice(s.wall.length - 2 * features.dora).map((w) => ("tile" in w ? w.tile : null)).filter((t): t is Tile => !!t);
    s.dora = { indicators: stacks.filter((_, i) => i % 2 === 0), ura: stacks.filter((_, i) => i % 2 === 1), shown: 1 };
  }
  s.moods = Array.from({ length: SEATS }, () => random());
  // 16 each (HK: 13), in deal order from the dealer; bonus tiles are replaced as they come.
  const size = dealSize(s);
  for (let i = 0; i < SEATS; i++) {
    const seat = (opts.dealer + i) % SEATS;
    for (let n = 0; n < size; n++) drawInto(s, seat, false);
  }
  // 神之手: your 16 steered toward a big hand, from the wall.
  if (fun) {
    const hand = s.players[HUMAN].hand;
    const destiny = luckyDeal(hand, s.wall, fun, random, pickDestiny(hand, fun, random, opts.funLast));
    s.fun = { seat: HUMAN, level: fun, destiny };
  }
  // A round that swaps: the dealer's two dice, and the swapping before the
  // first draw (see swap.ts).
  if (swapsOn(swapRules, opts.roundWind)) {
    const die = () => 1 + Math.floor(random() * 6);
    const swapDice: [number, number] = [die(), die()];
    s.phase = {
      kind: "swap",
      dice: swapDice,
      rounds: swapRounds(swapRules!, swapDice[0]),
      count: swapCount(swapRules!, swapDice[1]),
      round: 1,
      stage: "give",
      piles: [null, null, null, null],
      taker: opts.dealer,
      took: [],
    };
    return s;
  }
  // The dealer's 17th tile: their first draw.
  return dealerFirstDraw(s);
}

// ---- What a seat can do ---------------------------------------------------

// `t`: the game (its style); absent, HKTW.
export const meldsNeeded = (p: Player, t?: TableStyle) => styleEngine(t).shape.melds - p.melds.length;
// Past its first turn (a game saved before `played` was kept goes by its pond).
const hasPlayed = (p: Player) => !!p.played || p.discards.length > 0;

// 花糊 (where the style plays it, HKMA rules): declared on the bonus tile
// that makes 7 or 8, before it's replaced - replacing it (補花) passes it
// up. A hand dealt seven declares at its first draw instead of drawing -
// nothing called first; the dealer, whose deal is its draw, at its first
// turn. Only where 花糊 is worth a win at this table.
// (`chain`: the turn's kongs so far - a kong's replacement that makes 7 adds its 槓上.)
const bonusWinWorth = (s: GameState, seat: number, chain: Chain | null = null) => {
  const p = s.players[seat];
  return playFeatures(s).bonusWin && winWorthIt(s, seat, null, p.hand[p.hand.length - 1], chain, false, true);
};
// The bonus tile just drawn makes 7 or 8.
function flowerWinOpens(s: GameState, seat: number, chain: Chain | null): boolean {
  const n = s.players[seat].flowers.length;
  return (n === 7 || n === 8) && bonusWinWorth(s, seat, chain);
}
// Dealt seven or more, at the first turn, nothing called.
function dealtFlowerWin(s: GameState, seat: number): boolean {
  const p = s.players[seat];
  return p.flowers.length >= 7 && !hasPlayed(p) && p.melds.length === 0 && bonusWinWorth(s, seat);
}

// The turn after a draw (`d`), or - stopped on a bonus tile that opens 花糊
// - the pause before its replacement. `chain`, `kongs`: as extendChain;
// `carried`: bonus tiles drawn this turn before `d` (a 補花 after a pause).
// (The bonus tile a pause stopped on isn't in its chain: the 花糊 is won on
// it, so a kong's replacement that brought it stays 槓上.)
function afterDraw(s: GameState, seat: number, d: Drawn, chain: Chain | undefined, kongs: number, replacement: "kong" | null, carried = 0): GameState {
  if (d.paused) {
    s.phase = { kind: "turn", seat, drawn: null, replacement: "flower", ...extendChain(chain, kongs, carried + d.flowers - 1), flowerWin: true, owed: "back" };
    return s;
  }
  if (!d.tile) return endInDraw(s);
  s.phase = { kind: "turn", seat, drawn: d.tile, replacement: d.flowered || carried ? "flower" : replacement, ...extendChain(chain, kongs, carried + d.flowers) };
  return s;
}

// A draw in play and the turn after it (afterDraw's arguments).
const drawThen = (s: GameState, seat: number, fromBack: boolean, chain: Chain | undefined, kongs: number, replacement: "kong" | null, carried = 0) =>
  afterDraw(s, seat, drawInto(s, seat, fromBack, { chain, kongs, carried }), chain, kongs, replacement, carried);

// The dealer's first draw, ending the deal.
function dealerFirstDraw(s: GameState): GameState {
  const seat = s.dealer;
  drawThen(s, seat, false, undefined, 0, null);
  if (s.phase.kind === "turn" && !s.phase.owed && dealtFlowerWin(s, seat)) s.phase.flowerWin = true;
  return s;
}

/**
 * 九種九牌 (a match's abortive draws, JP): on its first draw, with no call
 * yet at the table, a hand holding nine or more different terminals and
 * honours may call the hand off.
 */
export function canAbortNine(s: GameState, seat: number): boolean {
  if (s.phase.kind !== "turn" || s.phase.seat !== seat || s.phase.owed || !s.firstGoAround || !playFeatures(s).match?.abortiveDraws) return false;
  const p = s.players[seat];
  if (hasPlayed(p) || p.melds.length) return false;
  return new Set(p.hand.filter(isTerminalOrHonour).map(tileKey)).size >= 9;
}

/** 花糊: whether `seat` may win on its bonus tiles now. */
export function canFlowerWin(s: GameState, seat: number): boolean {
  return s.phase.kind === "turn" && s.phase.seat === seat && !!s.phase.flowerWin;
}

export function isWinningHand(p: Player, extra?: Tile, t?: TableStyle): boolean {
  const hand = extra ? [...p.hand, extra] : p.hand;
  return styleEngine(t).isComplete(hand, meldsNeeded(p, t), tableRules(t));
}

// May win with this hand (and the tile, if one's offered): a winning hand -
// unless it's passed one up: a 叮 hand for the rest of the hand (see
// Riichi.passed), any other till 過水 lifts (see Player.overWater).
// (Its shape only: whether it's worth enough at this table - HK's 起糊 -
// is winWorthIt's, which claimOptions and canSelfDraw ask too.)
export const canWin = (p: Player, extra?: Tile, t?: TableStyle) =>
  playFeatures(t).passedWinBar === "furiten"
    ? !(extra && furiten(p, t)) && isWinningHand(p, extra, t)
    : !p.riichi?.passed && !p.overWater && !(extra && passedWinOn(p, extra)) && isWinningHand(p, extra, t);
// 蘇州過後無艇搭: a win passed up on this tile since the last draw (any of them).
const passedWinOn = (p: Player, tile: Tile) => (!!p.passedWin && sameTile(tile, p.passedWin)) || !!p.passedWins?.some((w) => sameTile(tile, w));

/**
 * フリテン (PlayFeatures.passedWinBar "furiten"): no win off a discard - a
 * wait of this (ready) hand is in its own pond, claimed-away tiles too; or it
 * passed one up since its last discard (Player.overWater), or since its
 * リーチ (Riichi.passed).
 */
export function furiten(p: Player, t?: TableStyle): boolean {
  if (p.riichi?.passed || p.overWater) return true;
  const pond = p.claimedAway ? [...p.discards, ...p.claimedAway] : p.discards;
  if (!pond.length) return false;
  return handWaits(t, p.hand, meldsNeeded(p, t)).some((w) => pond.some((d) => sameTile(d, w)));
}

// Whether `seat` may 自摸 now: a winning hand, not passed up, worth a win.
export function canSelfDraw(s: GameState, seat: number): boolean {
  if (s.phase.kind !== "turn" || s.phase.seat !== seat || s.phase.owed) return false;
  // (Straight after a 上 / 碰 nothing's been drawn: a hand the call made whole
  // throws - a win off that tile was the ロン, passed or barred.)
  if (justClaimed(s.phase)) return false;
  const p = s.players[seat];
  if (!canWin(p, undefined, s)) return false;
  return winWorthIt(s, seat, null, s.phase.drawn ?? p.hand[p.hand.length - 1], s.phase.chain ?? null, false);
}

// Whether this win is worth calling at this table: always, but where the
// style sets a least worth (HK's 起糊) - scored as it would be won. With
// `from` the tile isn't in hand yet.
export function winWorthIt(s: GameState, seat: number, from: number | null, tile: Tile, chain: Chain | null, robKong: boolean, bonusWin = false): boolean {
  if (!scoredByStyle(s)) return true;
  const t = from === null ? s : cloneState(s);
  if (from !== null) t.players[seat].hand.push(tile);
  try {
    return !!styleScoreWin(t, seat, from, tile, chain, robKong, bonusWin)?.isWin;
  } catch {
    return false;
  }
}

// A win `seat` has the shape for and may take now - off the discard on the
// table, or a 自摸 on its turn - but that isn't worth one at this table
// (winWorthIt: JP's no 役, HK's under 起糊): its score, for the greyed
// button's reason. Null otherwise; never where every win's worth it (HKTW).
export function shortWin(s: GameState, seat: number): StyleScore | null {
  if (!scoredByStyle(s)) return null;
  const p = s.players[seat];
  let score: StyleScore | null = null;
  try {
    if (s.phase.kind === "claims") {
      const { from, tile } = s.phase;
      if (seat === from || (s.phase.concealedKong && !robsConcealedKong(s, seat, from, tile)) || !canWin(p, tile, s)) return null;
      const t = cloneState(s);
      t.players[seat].hand.push(tile);
      score = styleScoreWin(t, seat, from, tile, null, !!s.phase.robKong);
    } else if (s.phase.kind === "turn" && s.phase.seat === seat && !s.phase.owed && !justClaimed(s.phase) && canWin(p, undefined, s)) {
      score = styleScoreWin(s, seat, null, s.phase.drawn ?? p.hand[p.hand.length - 1], s.phase.chain ?? null, false);
    }
  } catch {
    return null;
  }
  return score && !score.isWin ? score : null;
}

// 過水 lifted (and what it came off).
function liftOverWater(p: Player) {
  delete p.overWater;
  delete p.overWaterShort;
}

// Passing up a win: 叮, for good; otherwise 過水 - where the style bars one.
// `tile`: the discard passed up (none for a 自摸 passed).
function passUp(p: Player, t?: TableStyle, tile?: Tile) {
  const bar = playFeatures(t).passedWinBar;
  // フリテン: a win off a discard passed up bars the next - till its own
  // discard, or after a リーチ for good. A 自摸 passed bars nothing (its tile
  // is in the pond now: that's furiten enough).
  if (bar === "furiten") {
    if (tile && p.riichi) p.riichi.passed = true;
    else if (tile) p.overWater = true;
    return;
  }
  if (p.riichi) p.riichi.passed = true;
  else if (bar === "until-discard") p.overWater = true;
  else if (bar === "same-tile" && tile) {
    // (Every tile passed before the next draw stays barred, not only the last.)
    if (p.passedWin && !sameTile(p.passedWin, tile) && !p.passedWins?.some((w) => sameTile(w, tile))) (p.passedWins ??= []).push(p.passedWin);
    p.passedWin = { ...tile };
  }
}

export type TurnMove =
  // `riichi`: declare 叮 with this discard (see riichiDiscards).
  | { kind: "discard"; tile: Tile; riichi?: boolean }
  | { kind: "selfDraw" }
  // 花糊: win on the bonus tiles alone (see canFlowerWin).
  | { kind: "flowerWin" }
  // 補花: pass 花糊 up and draw (only while the turn owes its draw).
  | { kind: "draw" }
  | { kind: "concealedKong"; tile: Tile }
  | { kind: "addedKong"; tile: Tile }
  // 九種九牌: call the hand off (see canAbortNine).
  | { kind: "nineTerminals" };

export type KongMove = Extract<TurnMove, { kind: "concealedKong" | "addedKong" }>;

// A turn begun by claiming a run or a pung (上 / 碰) - the only turns with
// tiles barred from the discard that follows (食替).
// A match style's table (JP): four kongs made - one player's four, or the
// hand went on (四開槓 off) - is all there are; no fifth.
function kongsAllMade(t: TableStyle & { players?: Player[] }): boolean {
  if (!t.players || !playFeatures(t).match) return false;
  return t.players.reduce((n, p) => n + p.melds.filter((m) => m.kind === "kong").length, 0) >= 4;
}

export const justClaimed = (phase: GameState["phase"]) => phase.kind === "turn" && phase.forbidden !== undefined;

// Right after claiming a pung, the one kong there may be: the fourth of
// that very tile, still in hand (three held, the discard made the pung) -
// added to it at once. A run claimed: none.
const claimedPungTile = (p: Player) => {
  const m = p.melds[p.melds.length - 1];
  return m && m.kind === "triplet" && m.from !== null && tileCount(p.hand, m.tiles[0]) > 0 ? m.tiles[0] : null;
};

// `phase`: the turn it is - right after claiming a run or a pung there's no
// kong (the claim's discard comes first) but the fourth of a pung just
// claimed (see claimedPungTile).
// `table`: the game (its style) - HK has no kong at all right after a claim.
export function kongOptions(p: Player, phase?: GameState["phase"], table?: TableStyle & { players?: Player[] }): KongMove[] {
  const moves: KongMove[] = [];
  if (table && kongsAllMade(table)) return moves;
  // A locked 叮 hand can't kong - but, under リーチ's rules, a concealed
  // kong of the tile just drawn that leaves its waits as they were. Nor a
  // turn still owing its draw (花糊).
  if (phase?.kind === "turn" && phase.owed) return moves;
  if (p.riichi) {
    const drawn = phase?.kind === "turn" ? phase.drawn : null;
    if (drawn && playFeatures(table).riichiRules?.kongKeepsWaits && riichiKongKeepsWaits(p, drawn, table)) moves.push({ kind: "concealedKong", tile: drawn });
    return moves;
  }
  if (phase && justClaimed(phase)) {
    if (playFeatures(table).kongAfterClaim === false) return moves;
    const t = claimedPungTile(p);
    return t ? [{ kind: "addedKong", tile: t }] : moves;
  }
  const seen = new Set<string>();
  for (const t of p.hand) {
    const key = tileKey(t);
    if (seen.has(key)) continue;
    seen.add(key);
    if (tileCount(p.hand, t) === 4) moves.push({ kind: "concealedKong", tile: t });
    if (p.melds.some((m) => m.kind === "triplet" && sameTile(m.tiles[0], t))) moves.push({ kind: "addedKong", tile: t });
  }
  return moves;
}

// A リーチ hand's concealed kong of `tile` (just drawn, all four held) keeps
// its waits: the same tiles complete it before the kong and after.
function riichiKongKeepsWaits(p: Player, tile: Tile, t?: TableStyle): boolean {
  if (tileCount(p.hand, tile) !== 4) return false;
  const before = handWaits(t, removeTiles(p.hand, [tile]), meldsNeeded(p, t));
  const after = handWaits(t, removeTiles(p.hand, [tile, tile, tile, tile]), meldsNeeded(p, t) - 1);
  return before.length > 0 && before.length === after.length && before.every((w) => after.some((a) => sameTile(a, w)));
}

export type Claim =
  | { kind: "win" }
  | { kind: "kong" }
  | { kind: "pung" }
  // `tiles` are the two from hand that go with the discard.
  | { kind: "chow"; tiles: [Tile, Tile] };

// Passed up a pung of `tile` since its last draw or call (see Player.passedPung).
export const hasPassedPung = (p: Pick<Player, "passedPung" | "passedPungs">, tile: Tile) =>
  (!!p.passedPung && sameTile(p.passedPung, tile)) || !!p.passedPungs?.some((t) => sameTile(t, tile));

// A call back (a passed pung, or the tile just thrown - see
// PlayFeatures.callBack) that stays barred: always (HKTW), where the call
// would set up a new 包 against the discarder (HK), or never (JP: passing a
// call bars nothing - only a passed win does, as フリテン).
function callBackBarred(s: GameState, seat: number, from: number, kind: "run" | "triplet" | "kong", tiles: Tile[]): boolean {
  const engine = styleEngine(s);
  const rule = playFeatures(s).callBack;
  if (!engine.builtIn && rule === "free") return false;
  if (engine.builtIn || rule !== "unless-bao") return true;
  const melds = s.players[seat].melds;
  const before = engine.bao(melds);
  const after = engine.bao([...melds, { kind, tiles, concealed: false, from }]);
  return !!after && after.seat === from && (before?.seat !== after.seat || before?.rule !== after.rule);
}

export function claimOptions(s: GameState, seat: number): Claim[] {
  if (s.phase.kind !== "claims" || seat === s.phase.from) return [];
  const { from, tile } = s.phase;
  const p = s.players[seat];
  const opts: Claim[] = [];
  if (s.phase.concealedKong && !robsConcealedKong(s, seat, from, tile)) return opts;
  if (canWin(p, tile, s) && winWorthIt(s, seat, from, tile, null, !!s.phase.robKong)) opts.push({ kind: "win" });
  // Claims other than a win need a tile left to draw afterwards, and a
  // locked 叮 hand can only win - as can anyone robbing a kong.
  if (liveTilesLeft(s) === 0 || p.riichi || s.phase.robKong) return opts;
  const held = tileCount(p.hand, tile);
  // 喰い替え (JP, as Tenhou): no 吃 / 碰 that would leave nothing but barred
  // tiles to throw - elsewhere the bar is waived then (forbiddenDiscards).
  const swapStrict = !!playFeatures(s).riichiRules;
  const leavesThrow = (used: Tile[], ban: Tile[]) => !swapStrict || removeTiles(p.hand, used).some((t) => !ban.some((b) => sameTile(b, t)));
  // A passed pung, or the tile just thrown (no claim back - see callBackBarred).
  const passed = hasPassedPung(p, tile) || (!!p.threw && sameTile(p.threw, tile));
  if (held >= 3 && !kongsAllMade(s) && !(passed && callBackBarred(s, seat, from, "kong", [tile, tile, tile, tile]))) opts.push({ kind: "kong" });
  if (held >= 2 && leavesThrow([tile, tile], [tile]) && !(passed && callBackBarred(s, seat, from, "triplet", [tile, tile, tile]))) opts.push({ kind: "pung" });
  if (seat === (from + 1) % SEATS && tile.suit !== "z") {
    const has = (r: number) => r >= 1 && r <= 9 && p.hand.some((h) => h.suit === tile.suit && h.rank === r);
    const t = (r: number): Tile => ({ suit: tile.suit, rank: r });
    for (const [a, b] of [
      [tile.rank - 2, tile.rank - 1],
      [tile.rank - 1, tile.rank + 1],
      [tile.rank + 1, tile.rank + 2],
    ]) {
      if (has(a) && has(b) && leavesThrow([t(a), t(b)], swapDiscardBan(tile, [t(a), t(b)])) && !(runBarred(p.threw, tile, a, b) && callBackBarred(s, seat, from, "run", [t(a), tile, t(b)])))
        opts.push({ kind: "chow", tiles: [t(a), t(b)] });
    }
  }
  return opts;
}

// The calls `seat` would have on this discard but for having passed one up
// (過水, a 叮 hand's passed win, a passed pung) or for no claim back - shown
// greyed, not taken. A win too short to call (shortWin) is shown greyed too.
export function barredClaims(s: GameState, seat: number): Claim[] {
  if (s.phase.kind !== "claims" || seat === s.phase.from) return [];
  const { tile } = s.phase;
  const p = s.players[seat];
  const out: Claim[] = [];
  if ((!canWin(p, tile, s) && isWinningHand(p, tile, s)) || shortWin(s, seat)) out.push({ kind: "win" });
  if (liveTilesLeft(s) === 0 || p.riichi || s.phase.robKong) return out;
  const from = s.phase.from;
  if (hasPassedPung(p, tile) || (p.threw && sameTile(p.threw, tile))) {
    const held = tileCount(p.hand, tile);
    if (held >= 3 && callBackBarred(s, seat, from, "kong", [tile, tile, tile, tile])) out.push({ kind: "kong" });
    if (held >= 2 && callBackBarred(s, seat, from, "triplet", [tile, tile, tile])) out.push({ kind: "pung" });
  }
  if (seat === (from + 1) % SEATS && tile.suit !== "z") {
    const has = (r: number) => r >= 1 && r <= 9 && p.hand.some((h) => h.suit === tile.suit && h.rank === r);
    const t = (r: number): Tile => ({ suit: tile.suit, rank: r });
    for (const [a, b] of [
      [tile.rank - 2, tile.rank - 1],
      [tile.rank - 1, tile.rank + 1],
      [tile.rank + 1, tile.rank + 2],
    ]) {
      if (has(a) && has(b) && runBarred(p.threw, tile, a, b) && callBackBarred(s, seat, from, "run", [t(a), tile, t(b)])) out.push({ kind: "chow", tiles: [t(a), t(b)] });
    }
  }
  return out;
}

// On your turn: a 自摸 you'd have but for having passed a win up. (One
// too short to call: shortWin.)
export const selfDrawBarred = (p: Player, t?: TableStyle) => !canWin(p, undefined, t) && isWinningHand(p, undefined, t);

// ---- 叮 ----------------------------------------------------------------------

// Whether some tile would complete this hand that can still come - one
// with a copy `unseen` by its player (see unseenCounts: not in their hand
// or melds, nor thrown, nor in anyone's open melds). A hand whose only
// waits are all in sight is a dead wait: it can never win.
function hasLiveWait(p: Player, unseen: Map<string, number>, t?: TableStyle): boolean {
  return allTileKinds().some((k) => (unseen.get(tileKey(k)) ?? 0) > 0 && isWinningHand(p, k, t));
}

// The discards that would leave `seat` ready, i.e. the tiles it may declare
// 叮 with - empty if it isn't its turn, it has already declared, or no tile
// is left to draw after it. Nor when its hand is already complete: throwing
// then passes up a 自摸, and a 叮 that has passed one up never wins - and
// under 過水, with the 自摸 barred, still no 叮 on a hand that's done (see
// riichiBarred - shown greyed).
export function riichiDiscards(s: GameState, seat: number): Tile[] {
  return riichiBarred(s, seat) ? [] : riichiShapes(s, seat);
}

// 叮 there to declare but for a complete hand (a 自摸, or one 過水 bars).
// (Not under リーチ's rules: passing up a ツモ there bars no later win, so
// the hand may decline it and declare - riichiRules, passedWinBar "furiten".)
export function riichiBarred(s: GameState, seat: number): boolean {
  if (playFeatures(s).riichiRules) return false;
  return isWinningHand(s.players[seat], undefined, s) && riichiShapes(s, seat).length > 0;
}

function riichiShapes(s: GameState, seat: number): Tile[] {
  if (s.phase.kind !== "turn" || s.phase.seat !== seat || liveTilesLeft(s) === 0 || !playFeatures(s).riichi) return [];
  const p = s.players[seat];
  if (p.riichi) return [];
  // リーチ's own rules: concealed, enough wall left, the stick to put up.
  const rr = playFeatures(s).riichiRules;
  if (rr && ((rr.closedOnly && p.melds.some((m) => !m.concealed)) || liveTilesLeft(s) < rr.minLive || (s.match && s.match.points[seat] < rr.stick))) return [];
  const forbidden = forbiddenDiscards(s);
  // (Counted with the tile to throw still in hand - it's in sight in the
  // pond once thrown, all the same.)
  const unseen = unseenCounts(s, seat);
  const out: Tile[] = [];
  for (const t of p.hand) {
    if (out.some((o) => sameTile(o, t)) || forbidden.some((f) => sameTile(f, t))) continue;
    // Ready, and on a wait that can still come (see hasLiveWait).
    const rest = removeTiles(p.hand, [t]);
    // Under リーチ's rules a wait all in sight in the ponds is still tenpai
    // (空聴, as the draw's tenpai payments count it: isReady); only one all
    // four in the hand itself isn't.
    const ok = rr ? isReady(s, { ...p, hand: rest }) : hasLiveWait({ ...p, hand: rest }, unseen, s);
    if (handShanten(s, rest, meldsNeeded(p, s)) === 0 && ok) out.push(t);
  }
  return out;
}

// The tile a locked 叮 hand must throw: the one just drawn.
export function riichiForcedDiscard(s: GameState): Tile | null {
  if (s.phase.kind !== "turn") return null;
  const p = s.players[s.phase.seat];
  if (!p.riichi) return null;
  return s.phase.drawn ?? p.hand[p.hand.length - 1];
}

// ---- Transitions ----------------------------------------------------------

function nextTurn(s: GameState, seat: number): GameState {
  // 花糊 on a hand dealt seven: declared instead of the first draw.
  if (liveTilesLeft(s) > 0 && dealtFlowerWin(s, seat)) {
    s.phase = { kind: "turn", seat, drawn: null, replacement: null, flowerWin: true, owed: "front" };
    return s;
  }
  return drawThen(s, seat, false, undefined, 0, null);
}

function endInDraw(s: GameState): GameState {
  s.log.push("Wall exhausted - draw (流局)");
  s.phase = {
    kind: "over",
    result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] },
  };
  const match = playFeatures(s).match;
  const engine = styleEngine(s);
  if (match && !engine.builtIn) {
    const result = s.phase.result;
    const rules = tableRules(s);
    result.tenpai = s.players.map((p) => isReady(s, p));
    // 流し満貫: every discard a terminal or an honour, none claimed (paid
    // as a mangan ツモ, in place of the tenpai payments).
    const nagashi = match.nagashi && engine.nagashiPayments ? s.players.map((p, seat) => (p.discards.length && !p.claimedAway?.length && p.discards.every(isTerminalOrHonour) ? seat : -1)).filter((seat) => seat >= 0) : [];
    if (nagashi.length) {
      result.nagashi = nagashi;
      result.deltas = engine.nagashiPayments!(nagashi, s.dealer, rules);
    } else if (engine.drawPayments) result.deltas = engine.drawPayments(result.tenpai, s.dealer, rules);
    settleMatch(s);
  }
  return s;
}

const isTerminalOrHonour = (t: Tile) => t.suit === "z" || t.rank === 1 || t.rank === 9;

// Ready at a 流局 (a match style's tenpai payments): some tile would complete
// the hand that isn't all four its own already - in hand or in its melds
// (a punged 5萬 with the fourth held as the wait isn't tenpai).
function isReady(s: GameState, p: Player): boolean {
  const own = (w: Tile) => tileCount(p.hand, w) + p.melds.reduce((n, m) => n + tileCount(m.tiles, w), 0);
  return handWaits(s, p.hand, meldsNeeded(p, s)).some((w) => own(w) < 4);
}

// リーチ (PlayFeatures.riichiRules): `seat`'s declaring tile has passed with
// no win off it - its stick goes on the table (a table bonus the totals take
// in like any other, and the match's points at once).
function payRiichiStick(s: GameState, seat: number) {
  const r = s.players[seat].riichi;
  const rr = playFeatures(s).riichiRules;
  if (!r?.stickDue || !rr || !s.match) return;
  delete r.stickDue;
  s.match.points[seat] -= rr.stick;
  s.match.sticks++;
  const deltas = [0, 0, 0, 0];
  deltas[seat] = -rr.stick;
  (s.tableBonuses ??= []).push({ seat, name: "立直", deltas, paid: false });
}

// 途中流局 a discard that passed brings on (PlayFeatures.match.abortiveDraws):
// four winds alike as the first four discards, all four in リーチ, or a
// fourth kong not all one player's.
function abortiveAfterDiscard(s: GameState): HandResult["abortive"] | null {
  if (!playFeatures(s).match?.abortiveDraws) return null;
  const ps = s.players;
  const first = ps[s.dealer].discards[0];
  if (s.discardsMade === SEATS && first?.suit === "z" && first.rank <= 4 && ps.every((p) => p.melds.length === 0 && p.discards.length === 1 && sameTile(p.discards[0], first))) return "四風連打";
  if (ps.every((p) => p.riichi && !p.riichi.stickDue)) return "四家立直";
  const kongs = ps.map((p) => p.melds.filter((m) => m.kind === "kong").length);
  if (kongs.reduce((a, b) => a + b, 0) >= 4 && !kongs.includes(4)) return "四開槓";
  return null;
}

// At a table that hides losing hands, the ones shown anyway at a match style's
// hand end: a tenpai seat at a 流局 (paid for its hand; its ponds prove a 流し滿貫)
// and the seat that called 九種九牌 (its hand is the proof - the one holding a draw).
export function handShownAnyway(g: GameState, seat: number): boolean {
  if (g.phase.kind !== "over" || !playFeatures(g).match) return false;
  const r = g.phase.result;
  return !!r.tenpai?.[seat] || (r.abortive === "九種九牌" && g.players[seat].hand.length % 3 === 2);
}

// A hand called off: no one pays, the dealer stays, the sticks stay up.
function abortiveDraw(s: GameState, name: NonNullable<HandResult["abortive"]>): GameState {
  s.log.push(`${name} - draw (途中流局)`);
  s.phase = {
    kind: "over",
    result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0], abortive: name },
  };
  settleMatch(s);
  return s;
}

// Whether the dealer deals again after this result: on its own win (where
// the style plays 連莊), on a draw where the style keeps it - at a match,
// when it was ready, or the hand was called off.
function dealerStays(s: GameState, result: HandResult): boolean {
  const feats = playFeatures(s);
  if (result.winner === null) return feats.match ? !!result.abortive || !!result.tenpai?.[s.dealer] : feats.drawKeepsDealer !== false;
  const dealerWon = result.winner === s.dealer || !!result.alsoWon?.some((w) => w.winner === s.dealer);
  return dealerWon && feats.winKeepsDealer !== false;
}

// A match style's hand over: its payments into the points, the sticks to
// the winner, and - if this was the match's last hand - the standings.
function settleMatch(s: GameState) {
  const match = playFeatures(s).match;
  const engine = styleEngine(s);
  if (!match || !s.match || s.phase.kind !== "over" || engine.builtIn) return;
  const result = s.phase.result;
  s.match.points = s.match.points.map((p, i) => p + result.deltas[i]);
  if (result.winner !== null) s.match.sticks = 0;
  const first = s.firstDealer ?? 0;
  const pts = s.match.points;
  // The last hand: the last dealer of the last round.
  const lastOf = (round: number) => s.roundWind >= round && (s.dealer - first + SEATS) % SEATS === SEATS - 1;
  const lastHand = lastOf(match.rounds);
  // (Ties go to the seat nearer the first dealer: the last dealer must be strictly ahead.)
  const dealerTop = pts.every((p, i) => i === s.dealer || p < pts[s.dealer]);
  const stays = dealerStays(s, result);
  const bust = match.bust && pts.some((p) => p < 0);
  const stopsTop = match.dealerStopsLast && dealerTop && (result.winner !== null || !!result.tenpai?.[s.dealer]);
  let over = bust || (lastHand && (!stays || stopsTop));
  // 西入: nobody at the mark, a round more - sudden death: over at the first
  // hand that leaves someone there, or at that round's last hand as the last
  // round's is. The dealer keeping the deal comes first (Tenhou): it plays on
  // unless the dealer is the one on top, at the mark.
  if (match.extendTo !== undefined && !bust) {
    const reached = pts.some((p) => p >= match.extendTo!);
    // (Here the dealer may sit before a tied seat - on top by the standings' tie-break.)
    const dealerFirst = !!engine.standings && engine.standings(pts, first, 0, tableRules(s))[0].seat === s.dealer;
    const dealerStops = !!match.dealerStopsLast && dealerFirst && (result.winner !== null || !!result.tenpai?.[s.dealer]);
    if (s.roundWind > match.rounds) over = stays ? dealerStops && pts[s.dealer] >= match.extendTo : reached || lastOf(match.rounds + 1);
    else if (over && !reached) over = false;
  }
  if (!over || !engine.standings) return;
  // The sticks left on the table go to the top player (in the points, and so the hand's deltas).
  const rules = tableRules(s);
  if (s.match.sticks > 0) {
    const top = engine.standings(pts, first, 0, rules)[0].seat;
    const amount = s.match.sticks * (playFeatures(s).riichiRules?.stick ?? 0);
    result.deltas = result.deltas.map((d, i) => (i === top ? d + amount : d));
    pts[top] += amount;
    s.match.sticks = 0;
    result.potTo = { seat: top, amount };
  }
  result.gameEnd = engine.standings(pts, first, 0, rules);
}

export function applyTurnMove(state: GameState, move: TurnMove): GameState {
  if (state.phase.kind !== "turn") throw new Error("Not a turn");
  const s = cloneState(state);
  const phase = state.phase;
  const seat = phase.seat;
  const p = s.players[seat];
  // The tile moved is the hand's own (a red five stays red, a plain one plain) -
  // and a move can't make a red five of a plain one: a red the hand doesn't
  // hold becomes the hand's plain copy. (No red anywhere: the move as sent.)
  if ((move.kind === "discard" || move.kind === "concealedKong" || move.kind === "addedKong") && (move.tile.red || p.hand.some((h) => h.red))) move = { ...move, tile: ownTile(p.hand, move.tile) };
  if (phase.owed && move.kind !== "flowerWin" && move.kind !== "draw") throw new Error("花糊 or 補花 first");

  switch (move.kind) {
    case "draw": {
      if (!phase.owed) throw new Error("補花: only while 花糊 waits");
      const { chain } = phase;
      // (A bonus tile the pause stopped on joins the chain now: see afterDraw.)
      return phase.owed === "back"
        ? drawThen(s, seat, true, chain, 0, null, 1)
        : drawThen(s, seat, false, chain, 0, null);
    }
    case "discard": {
      if (forbiddenDiscards(state).some((t) => sameTile(t, move.tile))) throw new Error("食替: can't discard that now");
      if (p.riichi) {
        const forced = riichiForcedDiscard(state);
        if (!forced || !sameTile(forced, move.tile)) throw new Error("叮: a locked hand throws what it draws");
        // The first discard after declaring ends 一發.
        p.riichi.ippatsu = false;
      }
      if (move.riichi && !riichiDiscards(state, seat).some((t) => sameTile(t, move.tile))) throw new Error("叮: that discard doesn't leave the hand ready");
      // A locked リーチ hand throws the very tile it drew (a red five drawn goes, not a plain one held).
      const thrown: Tile = p.riichi ? { ...riichiForcedDiscard(state)! } : move.tile;
      if (move.riichi) {
        // 天叮 / 地叮: on your own first discard, with no meld of your own (a
        // concealed kong included). Others' calls before it don't matter -
        // but for ダブル立直 (PlayFeatures.riichiRules), where any call does.
        const rr = playFeatures(s).riichiRules;
        const first = !hasPlayed(p) && p.melds.length === 0 && (!rr?.doubleNeedsNoCalls || s.firstGoAround);
        p.riichi = {
          state: first ? (seat === s.dealer ? "heavenly-riichi" : "earthly-riichi") : "riichi",
          discard: p.discards.length,
          ippatsu: true,
          ponds: s.players.map((o) => o.discards.length),
          melds: s.players.map((o) => o.melds.length),
          ...(rr && s.match ? { stickDue: true as const } : {}),
        };
      }
      // Throwing when it could have won on its own draw is passing up that win.
      // (A win it really turned down only where the 自摸 was there to call -
      // JP's フリテン marks any complete shape, 役 or not.)
      if (canWin(p, undefined, s)) {
        passUp(p, s);
        if (canSelfDraw(state, seat)) p.declinedWin = true;
      }
      p.hand = removeTiles(p.hand, [thrown]);
      p.discards.push(thrown);
      p.played = true;
      p.threw = { ...thrown };
      // 過水 lifts with a throw that wouldn't have completed the hand (a
      // passed win's フリテン, with any throw).
      if (p.overWater && (playFeatures(s).passedWinBar === "furiten" || !isWinningHand(p, thrown, s))) liftOverWater(p);
      // An open kong's new dora indicator turns with its maker's discard.
      if (s.dora?.pending) {
        turnPendingDora(s);
      }
      // 追: the same tile thrown by four players in a row - the first of them
      // (the one after this seat) pays the rest.
      const run = s.chase && sameTile(s.chase.tile, thrown) && (s.chase.seat + 1) % SEATS === seat ? s.chase.run + 1 : 1;
      if (run === SEATS) {
        const first = (seat + 1) % SEATS;
        const penalty = thrown.suit === "z" ? CHASE_PENALTY.honour : CHASE_PENALTY.suited;
        if (playFeatures(s).tableBonuses) (s.tableBonuses ??= []).push({ seat: first, name: "追", deltas: collectFromEach(first, -penalty), paid: false });
        s.chase = undefined;
      } else s.chase = { seat, tile: thrown, run };
      s.discardsMade++;
      if (s.discardsMade >= SEATS) s.firstGoAround = false;
      s.phase = { kind: "claims", from: seat, tile: thrown };
      return s;
    }
    case "selfDraw": {
      if (!canWin(p, undefined, s)) throw new Error(p.riichi?.passed ? "叮: passed a win - no more this hand" : "Not a winning hand");
      if (!canSelfDraw(s, seat)) throw new Error("Not worth a win at this table");
      return finishWin(s, seat, null, phase.drawn ?? p.hand[p.hand.length - 1], phase.chain ?? null);
    }
    case "nineTerminals": {
      if (!canAbortNine(state, seat)) throw new Error("九種九牌: nine different terminals and honours, on your first draw, before any call");
      return abortiveDraw(s, "九種九牌");
    }
    case "flowerWin": {
      if (!phase.flowerWin) throw new Error("花糊: only on the bonus tile that makes your 7th or 8th flower");
      return finishStyleWins(s, [seat], null, phase.drawn ?? p.hand[p.hand.length - 1], phase.chain ?? null, false, true);
    }
    case "concealedKong":
    case "addedKong": {
      if (p.riichi && !kongOptions(p, phase, state).some((k) => k.kind === move.kind && sameTile(k.tile, move.tile))) throw new Error("叮: a locked hand can't kong");
      if (liveTilesLeft(state) === 0) throw new Error("No kong once the wall is empty - nothing left to replace it");
      if (kongsAllMade(state)) throw new Error("Four kongs made: no fifth");
      if (justClaimed(phase) && playFeatures(s).kongAfterClaim === false) throw new Error("No kong straight after a 上 or 碰");
      if (justClaimed(phase) && !(move.kind === "addedKong" && claimedPungTile(p) && sameTile(claimedPungTile(p)!, move.tile)))
        throw new Error("No kong straight after claiming a run or a pung - but the fourth of the pung just claimed");
      // (Checked before anyone's asked to rob it: a kong of tiles not held is no move.)
      if (move.kind === "concealedKong" && tileCount(p.hand, move.tile) < 4) throw new Error("暗槓: all four must be in hand");
      // A kong's tile is as a tile thrown. Off a hand that's complete - a
      // 自摸 there to call - the kong passes that win up: 過水, and no win on
      // the replacement. Off any other hand, 過水 lifts, as with a throw.
      if (isWinningHand(p, undefined, s)) {
        passUp(p, s);
        if (canSelfDraw(state, seat)) p.declinedWin = true;
      } else liftOverWater(p);
      if (move.kind === "concealedKong") {
        // 搶槓 of a concealed kong, where the style allows it (HK: 十三么 only).
        if (s.players.some((pl, i) => i !== seat && canWin(pl, move.tile, s) && robsConcealedKong(s, i, seat, move.tile))) {
          p.hand = removeTiles(p.hand, [move.tile]);
          s.firstGoAround = false;
          s.phase = { kind: "claims", from: seat, tile: move.tile, robKong: true, concealedKong: true, ...(phase.chain ? { chain: { ...phase.chain } } : {}) };
          return s;
        }
        p.hand = removeTiles(p.hand, [move.tile]);
        return completeConcealedKong(s, seat, move.tile);
      }
      const pung = p.melds.find((m) => m.kind === "triplet" && sameTile(m.tiles[0], move.tile));
      if (!pung) throw new Error("No pung of that tile to add to");
      // The fourth added to a pung just claimed is that discard konged, the
      // long way round: 包自摸 is on its thrower all the same (see Chain.bao).
      const chain = justClaimed(phase) && kongBaoOn(s) && pung.from !== null ? { kongs: 0, flowers: 0, bao: pung.from } : phase.chain;
      if (chain) s.phase = { ...phase, chain: { ...chain } };
      p.hand = removeTiles(p.hand, [move.tile]);
      s.firstGoAround = false;
      // 搶槓: anyone who'd win on the added tile may take it first.
      if (s.players.some((pl, i) => i !== seat && canWin(pl, move.tile, s) && winWorthIt(s, i, seat, move.tile, null, true))) {
        s.phase = { kind: "claims", from: seat, tile: move.tile, robKong: true, ...(chain ? { chain: { ...chain } } : {}) };
        return s;
      }
      return completeAddedKong(s, seat, move.tile);
    }
  }
}

// ---- Robbing a kong -------------------------------------------------------------
//
// 搶槓: a player adding a tile to their declared pung (加槓) - whether just
// drawn or held - shows it to the table first. Anyone who could win on it may
// take it (win off the kong player, who pays, scored with 搶槓); with more
// than one, the first in turn order, as with a discard. Otherwise the kong
// stands and its replacement is drawn. Only an added kong can be robbed.

// An open or added kong's new indicator waits for its maker's discard - or
// for the next kong, whose replacement draw comes after it (Tenhou: 打牌
// または続く嶺上の直前).
function turnPendingDora(s: GameState) {
  if (!s.dora?.pending) return;
  s.dora.shown = Math.min(s.dora.indicators.length, s.dora.shown + s.dora.pending);
  delete s.dora.pending;
}

// The concealed kong made (its fourth tile already out of hand); then the replacement draw.
function completeConcealedKong(s: GameState, seat: number, tile: Tile): GameState {
  const p = s.players[seat];
  const { rest, taken } = takeTiles(p.hand, [tile, tile, tile]);
  p.hand = rest;
  p.melds.push({ kind: "kong", tiles: [tile, ...taken], concealed: true, from: null });
  if (playFeatures(s).tableBonuses) (s.tableBonuses ??= []).push({ seat, name: "暗槓", deltas: collectFromEach(seat, CONCEALED_KONG_BONUS), paid: false });
  s.firstGoAround = false;
  // (Dora: a concealed kong's new indicator turns at once - after any an
  // earlier kong left waiting.)
  turnPendingDora(s);
  if (s.dora) s.dora.shown = Math.min(s.dora.indicators.length, s.dora.shown + 1);
  callMade(s);
  return kongReplacement(s, seat);
}

// Whether `seat` may rob `from`'s concealed kong of `tile`: only with a win
// scoring the pattern the style names (HK: 十三么).
function robsConcealedKong(s: GameState, seat: number, from: number, tile: Tile): boolean {
  const pattern = playFeatures(s).concealedKongRobbedBy;
  if (!pattern || !scoredByStyle(s)) return false;
  const t = cloneState(s);
  t.players[seat].hand.push(tile);
  try {
    return !!styleScoreWin(t, seat, from, tile, null, true)?.lines.some((l) => l.id === pattern);
  } catch {
    return false;
  }
}

// The pung becomes a kong; then the replacement draw.
function completeAddedKong(s: GameState, seat: number, tile: Tile): GameState {
  const m = s.players[seat].melds.find((m) => m.kind === "triplet" && sameTile(m.tiles[0], tile))!;
  m.kind = "kong";
  m.tiles.push(tile);
  m.added = true;
  turnPendingDora(s);
  if (s.dora) s.dora.pending = (s.dora.pending ?? 0) + 1;
  callMade(s);
  return kongReplacement(s, seat);
}

// A call or a kong: where リーチ's rules say so, it ends everyone's 一発.
function callMade(s: GameState) {
  if (!playFeatures(s).riichiRules?.callsEndIppatsu) return;
  for (const p of s.players) if (p.riichi) p.riichi.ippatsu = false;
}

function kongReplacement(s: GameState, seat: number): GameState {
  // The turn's chain so far (an added kong passes it through 搶槓's claims).
  const before = s.phase.kind === "turn" || s.phase.kind === "claims" ? s.phase.chain : undefined;
  return drawThen(s, seat, true, before, 1, "kong");
}

// Resolves a discard: `decisions[seat]` is that seat's claim, or null to pass
// (the discarder's own entry is ignored). Picks by priority, then turn order.
// The seats after `from`, in turn order.
const claimOrder = (from: number) => [1, 2, 3].map((i) => (from + i) % SEATS);

// A claim's standing: a win over a pung or kong, over a run.
const claimRank = (c: Claim | null | undefined) => (!c ? 0 : c.kind === "win" ? 3 : c.kind === "chow" ? 1 : 2);

export function winningClaimSeat(state: GameState, decisions: (Claim | null)[]): number | null {
  if (state.phase.kind !== "claims") return null;
  const order = [1, 2, 3].map((i) => (state.phase.kind === "claims" ? state.phase.from + i : i) % SEATS);
  let best: number | null = null;
  for (const seat of order) {
    if (claimRank(decisions[seat]) > (best === null ? 0 : claimRank(decisions[best]))) best = seat;
  }
  return best;
}

// Whether `seat`'s answer on the discard could still change who takes it,
// given the answers already in (undefined: not answered yet). A run needn't
// be waited for once someone's called a pung, kong or win; nor anything
// but another win (and only one that comes first, or 一炮多響) once
// someone's called a win.
export function claimMatters(state: GameState, decisions: (Claim | null | undefined)[], seat: number): boolean {
  const phase = state.phase;
  if (phase.kind !== "claims") return false;
  // (Robbing a kong is a win or nothing.)
  const options = claimOptions(state, seat).filter((c) => !phase.robKong || c.kind === "win");
  const mine = Math.max(0, ...options.map(claimRank));
  const best = winningClaimSeat(state, decisions.map((d) => d ?? null));
  if (best === null) return mine > 0;
  const theirs = claimRank(decisions[best]);
  if (mine !== theirs) return mine > theirs;
  if (mine === 3 && state.multiWin) return true;
  const after = (s: number) => (s - phase.from + SEATS) % SEATS;
  return after(seat) < after(best);
}

// 食替: straight after a call you can't throw the tile you just claimed - nor,
// after a chow taken at one end of the run, the tile at the run's far side
// that the same two tiles also wait on (claim 4 with 56: 7 is barred too;
// claim 7 with 89, or 7 with 68: only 7). Pass `with` only for a chow.
export function swapDiscardBan(claimed: Tile, withTiles?: Tile[]): Tile[] {
  const ban = [claimed];
  if (withTiles) {
    const ranks = withTiles.map((t) => t.rank).sort((a, b) => a - b);
    const far = claimed.rank < ranks[0] ? claimed.rank + 3 : claimed.rank > ranks[1] ? claimed.rank - 3 : null;
    if (far !== null && far >= 1 && far <= 9) ban.push({ suit: claimed.suit, rank: far });
  }
  return ban;
}

// The discards barred right now - empty unless the seat to act just called.
// Waived when it would leave nothing legal to throw.
export function forbiddenDiscards(s: GameState): Tile[] {
  if (s.phase.kind !== "turn" || !s.phase.forbidden?.length) return [];
  const ban = s.phase.forbidden;
  const hand = s.players[s.phase.seat].hand;
  return hand.every((t) => ban.some((b) => sameTile(b, t))) ? [] : ban;
}

const WIND_CHARS = ["", "東", "南", "西", "北"];
const NUMBER_CHARS = ["", "一", "二", "三", "四"];

// "東圈南局": the round wind, then which of the four deals in it this is -
// counted from seat 0, who deals first in every round.
export function roundLabel(s: GameState): string {
  // A match (JP): "東一局" - the round, then which of its four deals.
  if (s.match) return `${WIND_CHARS[s.roundWind]}${NUMBER_CHARS[seatWind(s.dealer, s.firstDealer ?? 0)]}局`;
  return `${WIND_CHARS[s.roundWind]}圈${WIND_CHARS[seatWind(s.dealer, s.firstDealer ?? 0)]}局`;
}

// 嗌錯: a player takes back a call they've just made off a discard (a chow,
// a pung, or a kong before its replacement draw) and chooses again - another
// call on the tile, or none. Free unless they end with less than they first
// called on it: a pung or a kong taken down to a run, or to nothing, costs
// this to each of the others - once, whatever they chose in between. A run
// first costs nothing however it ends; so does ending on a win.
export const WRONG_CALL_PENALTY = 5;
// A kong called on a discard is held this long (ms) before it's made - its
// replacement drawn - with 嗌錯 on offer: a wrong call can be taken back
// before anything's been seen. (After the draw, it stands.)
export const KONG_BEAT_MS = 1500;
const CALL_RANK: Record<Claim["kind"], number> = { chow: 1, pung: 2, kong: 3, win: 4 };

// Whether ending on `end` (null: no call) after first calling `first` costs 嗌錯.
export function takeBackCosts(first: Claim["kind"], end: Claim["kind"] | null): boolean {
  if (first !== "pung" && first !== "kong") return false;
  return end === null || CALL_RANK[end] < CALL_RANK[first];
}

// The discard resolved again from `before` (its claims phase), `seat` now
// calling `claim` (null: passing) and everyone else as they answered - and,
// if it costs (see takeBackCosts), the 嗌錯 for `seat` to pay.
export function remakeClaim(before: GameState, decisions: (Claim | null)[], seat: number, claim: Claim | null, first: Claim["kind"]): GameState {
  const made = decisions.slice();
  made[seat] = claim;
  const s = resolveClaims(before, made);
  return takeBackCosts(first, claim?.kind ?? null) ? chargeWrongCall(s, seat) : s;
}

// 嗌錯 for `seat` to pay, on a discard just resolved.
export function chargeWrongCall(state: GameState, seat: number): GameState {
  const s = cloneState(state);
  (s.tableBonuses ??= []).push({ seat, name: "嗌錯", deltas: collectFromEach(seat, -WRONG_CALL_PENALTY), paid: false });
  s.log.push(`Seat ${seat} took back a call (嗌錯)`);
  return s;
}

// A second chance: how long someone who let a call go by has to change
// their mind, once they've seen who's taking the tile.
export const SECOND_CHANCE_S = 5;

// The time chip (as at a poker table): once a hand, a player whose clock is
// nearly out - under TIME_CHIP_FROM_MS left - may add TIME_CHIP_MS to it.
// On a turn, an answer to a discard, a 換牌 give or take; only with a timer
// running.
export const TIME_CHIP_MS = 10_000;
export const TIME_CHIP_FROM_MS = 5_000;
// After a 嗌錯, the least time there is to choose again (ms): the clock
// otherwise runs on from where the taken-back call left it.
export const RECHOOSE_MIN_MS = 3000;

export interface SecondChance {
  // The call that's taking the tile, and who made it.
  call: Claim["kind"];
  by: number[];
  // Who let a better call go by, and what they may still call.
  offers: { seat: number; claims: Claim[] }[];
}

// What a second chance on `call` still allows: a win over anything; a pung
// or kong over a run.
export const chanceAllows = (call: Claim["kind"], c: Claim) => c.kind === "win" || (call === "chow" && c.kind !== "chow");

// As at a real table, a pass can be taken back once you see who's taking the
// tile. A win let go by, when someone calls the tile: you pass for a bigger
// hand, and now it's going. A pung or kong let go by, when a run is taking
// it. Before resolveClaims: till the tile's settled, a pass costs nothing
// (過水, a passed 叮, a passed pung). A win against a win only under 一炮多響:
// under 截胡 it would take the tile from the one who called it. null: nobody
// to ask.
export function secondChance(state: GameState, decisions: (Claim | null)[]): SecondChance | null {
  if (state.phase.kind !== "claims" || state.noSecondChance || playFeatures(state).secondChance === false) return null;
  const { from } = state.phase;
  const best = winningClaimSeat(state, decisions);
  const call = best === null ? null : decisions[best]!.kind;
  if (call === null || (call === "win" && !state.multiWin)) return null;
  const by = claimOrder(from).filter((seat) => decisions[seat]?.kind === call);
  const offers = claimOrder(from)
    .filter((seat) => !by.includes(seat))
    .map((seat) => ({ seat, claims: claimOptions(state, seat).filter((c) => chanceAllows(call, c)) }))
    .filter((o) => o.claims.length > 0);
  return offers.length ? { call, by, offers } : null;
}

// Those who act alone (bots, 自動) aren't asked: they join a win - the hand's
// ending - and otherwise keep what they chose. Their joining goes into
// `decisions`. Returns who's left to ask, and everyone then taking the tile.
export function settleSecondChance(chance: SecondChance, decisions: (Claim | null | "waiting")[], alone: (seat: number) => boolean) {
  const joined = chance.call === "win" ? chance.offers.filter((o) => alone(o.seat)).map((o) => o.seat) : [];
  for (const seat of joined) decisions[seat] = { kind: "win" };
  return { by: [...chance.by, ...joined], asked: chance.offers.filter((o) => !alone(o.seat)) };
}

// What `seat`'s win on this tile would score, joining `others` already
// winning off it (see finishWins) - from what it can see. null: couldn't be scored.
export function secondChanceFan(state: GameState, seat: number, others: number): number | null {
  if (state.phase.kind !== "claims") return null;
  const { from, tile, robKong } = state.phase;
  const s = cloneState(state);
  if (!robKong) s.players[from].discards.pop();
  s.players[seat].hand.push(tile);
  try {
    if (scoredByStyle(s)) return styleScoreWin(s, seat, from, tile, null, !!robKong)?.total ?? null;
    return scoreWin(s, seat, from, tile, null, !!robKong, others + 1).total;
  } catch {
    return null;
  }
}

export function resolveClaims(state: GameState, decisions: (Claim | null)[]): GameState {
  if (state.phase.kind !== "claims") throw new Error("No discard to claim");
  const { from, tile } = state.phase;
  // Robbing a kong is a win or nothing.
  if (state.phase.robKong) decisions = decisions.map((d) => (d?.kind === "win" ? d : null));
  const best = winningClaimSeat(state, decisions);

  const s = cloneState(state);
  const feats = playFeatures(s);
  const offConcealedKong = !!state.phase.concealedKong;
  // Anyone who could have won on this tile and didn't call it has passed up
  // that win. (フリテン: anyone it completes, 役 or not.)
  s.players.forEach((pl, seat) => {
    const couldWin = feats.passedWinBar === "furiten" && !offConcealedKong ? isWinningHand(state.players[seat], tile, s) : claimOptions(state, seat).some((c) => c.kind === "win");
    const offered = claimOptions(state, seat).some((c) => c.kind === "win");
    if (seat !== from && decisions[seat]?.kind !== "win" && couldWin) {
      // (A tile that completed the hand with no win offered for want of a
      // 役 - shortWin - is フリテン all the same; said so, unless a real win
      // was passed already. Not one withheld as the hand was フリテン already.)
      const wasOver = !!pl.overWater;
      const short = !offered && !!shortWin(state, seat);
      passUp(pl, s, tile);
      if (offered) delete pl.overWaterShort;
      else if (pl.overWater && !wasOver && short) pl.overWaterShort = true;
    }
    if (seat !== from && decisions[seat]?.kind !== "win" && offered) pl.declinedWin = true;
    // And anyone who could have punged it and didn't, till their next draw.
    const d = decisions[seat]?.kind;
    if (seat !== from && d !== "pung" && d !== "kong" && d !== "win" && claimOptions(state, seat).some((c) => c.kind === "pung")) {
      // (One passed already this go-around stays barred too.)
      if (pl.passedPung && !sameTile(pl.passedPung, tile)) pl.passedPungs = [...(pl.passedPungs ?? []), pl.passedPung];
      pl.passedPung = { ...tile };
    }
  });
  // リーチ: the declaring tile passed with no win off it - its stick goes up.
  const won = best !== null && decisions[best]?.kind === "win";
  if (!won && !state.phase.robKong) {
    payRiichiStick(s, from);
    const abort = abortiveAfterDiscard(s);
    if (abort) return abortiveDraw(s, abort);
  }
  if (best === null) {
    // No one robbed the kong: it stands.
    if (state.phase.concealedKong) return completeConcealedKong(s, from, tile);
    if (state.phase.robKong) return completeAddedKong(s, from, tile);
    if (liveTilesLeft(s) === 0) return endInDraw(s);
    return nextTurn(s, (from + 1) % SEATS);
  }

  // 一炮多響: everyone who called a win off it wins (three of them, where
  // the match says so, is 三家和 - the hand called off).
  const winners = state.multiWin ? claimOrder(from).filter((seat) => decisions[seat]?.kind === "win") : [];
  if (winners.length >= 3 && feats.match?.tripleWinDraws) return abortiveDraw(s, "三家和");
  if (winners.length > 1) return finishWins(s, winners, from, tile, !!state.phase.robKong);

  const claim = decisions[best]!;
  const p = s.players[best];
  delete p.threw; // a call lifts the bar on a claim back
  // And a passed pung, as a draw would: taking a run off a tile you hold a
  // pair of isn't passing it up for the rest of the go-around.
  delete p.passedPung;
  delete p.passedPungs;
  if (state.phase.robKong) {
    // Robbed: the tile goes to the winner, and the pung stays a pung.
    p.hand.push(tile);
    return finishWin(s, best, from, tile, null, true);
  }
  // The claimed tile leaves the discarder's pond (under フリテン, still theirs).
  s.players[from].discards.pop();
  if (feats.passedWinBar === "furiten" && claim.kind !== "win") (s.players[from].claimedAway ??= []).push({ ...tile });
  s.chase = undefined;
  // A win is scored while the first go-around still stands (地胡).
  if (claim.kind === "win") {
    p.hand.push(tile);
    return finishWin(s, best, from, tile, null);
  }
  // A call ends the first go-around (not 一發 - only its player's own
  // discard does; but under リーチ's rules, any call ends it).
  s.firstGoAround = false;
  callMade(s);
  if (claim.kind === "chow") {
    const { rest, taken } = takeTiles(p.hand, claim.tiles);
    p.hand = rest;
    p.melds.push({ kind: "run", tiles: sortTiles([...taken, tile]), concealed: false, from, claimed: tile });
    s.phase = { kind: "turn", seat: best, drawn: null, replacement: null, forbidden: swapDiscardBan(tile, claim.tiles) };
    return s;
  }
  if (claim.kind === "pung") {
    const { rest, taken } = takeTiles(p.hand, [tile, tile]);
    p.hand = rest;
    p.melds.push({ kind: "triplet", tiles: [tile, ...taken], concealed: false, from });
    s.phase = { kind: "turn", seat: best, drawn: null, replacement: null, forbidden: [tile] };
    return s;
  }
  // Exposed kong: replacement draw. The kong's tile is as a tile thrown, here
  // too: one they could have won on, kept for a kong, is a win passed up
  // (passUp above; under 過水 already, it stays) - any other lifts 過水, and
  // the replacement may win.
  if (p.overWater && !isWinningHand(state.players[best], tile, s)) liftOverWater(p);
  const { rest, taken } = takeTiles(p.hand, [tile, tile, tile]);
  p.hand = rest;
  p.melds.push({ kind: "kong", tiles: [tile, ...taken], concealed: false, from });
  turnPendingDora(s);
  if (s.dora) s.dora.pending = (s.dora.pending ?? 0) + 1;
  // (包自摸: the chain remembers whose discard it began with.)
  return drawThen(s, best, true, kongBaoOn(s) ? { kongs: 0, flowers: 0, bao: from } : undefined, 1, "kong");
}

export function scoreWin(
  s: GameState,
  winner: number,
  from: number | null,
  tile: Tile,
  chain: Chain | null, // the replacement draws that led to a self-drawn win
  robKong = false,
  winnersOffOne = 1 // 一炮多響: how many won off this discard
): ScoreResult {
  return scoreHeld(s, winner, winContext(s, winner, from, tile, chain, robKong, winnersOffOne));
}

// `seat`'s hand (the winning tile in it) scored in `ctx`.
function scoreHeld(s: GameState, seat: number, ctx: GameContext): ScoreResult {
  const p = s.players[seat];
  const declaredMelds: MeldDeclaration[] = p.melds.map((m) => ({ tiles: m.tiles, kind: m.kind, concealed: m.concealed }));
  return scoreParsedHand({ declaredMelds, freeTiles: p.hand, bonusTiles: p.flowers }, ctx);
}

// How a win came about, in table terms every style reads (see PlayWinFacts).
function winFacts(s: GameState, winner: number, from: number | null, chain: Chain | null, robKong: boolean, bonusWin = false): PlayWinFacts {
  const p = s.players[winner];
  const selfDraw = from === null;
  const isDealer = winner === s.dealer;
  return {
    selfDraw,
    kongDraw: selfDraw ? (chain?.kongs ?? 0) : 0,
    kongRun: selfDraw ? (chain?.kongRun ?? chain?.kongs ?? 0) : 0,
    flowerDraw: selfDraw ? (chain?.flowers ?? 0) : 0,
    lastTile: liveTilesLeft(s) === 0,
    robKong,
    heavenly:
      selfDraw && isDealer && s.discardsMade === 0 && s.firstGoAround
        ? "heaven"
        : !selfDraw && !robKong && from === s.dealer && s.discardsMade === 1 && p.melds.length === 0
          ? "earth"
          : !isDealer && !robKong && !hasPlayed(p) && p.melds.length === 0
            ? "man"
            : "none",
    // Before the dealer's first discard every kong of theirs is concealed.
    dealerOpeningKong: s.discardsMade <= 1 && s.players[s.dealer].melds.some((m) => m.kind === "kong"),
    bonusWin,
    ...(p.riichi ? { riichi: p.riichi.state === "riichi" ? ("riichi" as const) : ("double" as const), ippatsu: p.riichi.ippatsu } : {}),
    noCallsYet: s.firstGoAround,
    ...(s.dora ? { doraIndicators: s.dora.indicators.slice(0, s.dora.shown), ...(p.riichi ? { uraIndicators: s.dora.ura.slice(0, s.dora.shown) } : {}) } : {}),
    ...(playFeatures(s).redFives ? { red: [...p.hand, ...p.melds.flatMap((m) => m.tiles)].filter((t) => t.red).length } : {}),
  };
}

// A win scored by the game's style's engine (HK…) - `winner`'s hand holding
// the winning tile. null: not a complete hand.
// `bonusWin`: 花糊 - scored on the bonus tiles, whatever the hand.
export function styleScoreWin(s: GameState, winner: number, from: number | null, tile: Tile, chain: Chain | null, robKong = false, bonusWin = false): StyleScore | null {
  const engine = styleEngine(s);
  const p = s.players[winner];
  const declaredMelds: MeldDeclaration[] = p.melds.map((m) => ({ tiles: m.tiles, kind: m.kind, concealed: m.concealed }));
  const situation = {
    seatWind: seatWind(winner, s.dealer),
    roundWind: s.roundWind,
    selfDraw: from === null,
    winningTile: tile,
    ...(engine.builtIn ? engine.defaultSituation : engine.playSituation(winFacts(s, winner, from, chain, robKong, bonusWin))),
  };
  return engine.score({ declaredMelds, freeTiles: p.hand, bonusTiles: p.flowers }, situation, tableRules(s));
}

// How a win came about, for its scoring (see scoreWin).
function winContext(s: GameState, winner: number, from: number | null, tile: Tile, chain: Chain | null, robKong: boolean, winnersOffOne: number): GameContext {
  const p = s.players[winner];
  const selfDraw = from === null;
  const isDealer = winner === s.dealer;
  const lastTile = liveTilesLeft(s) === 0;
  // 明絕 / 絕絕 count every copy in sight: in the ponds and in every exposed
  // meld at the table (a concealed kong stays hidden).
  const seen = (t: Tile) =>
    s.players.reduce(
      (n, pl) => n + pl.discards.filter((d) => sameTile(d, t)).length + pl.melds.filter((m) => !m.concealed).reduce((k, m) => k + m.tiles.filter((x) => sameTile(x, t)).length, 0),
      0
    );
  const waits = getWaits(removeTiles(p.hand, [tile]), meldsNeeded(p));
  const facts = winFacts(s, winner, from, chain, robKong);
  return {
    seatWind: seatWind(winner, s.dealer),
    roundWind: s.roundWind,
    selfDraw,
    winningTile: tile,
    riichi: p.riichi?.state ?? "none",
    instantWin: p.riichi?.ippatsu ?? false,
    // 食叮: winning off the very tile a player declared 叮 with - not a later
    // discard of theirs. Their 一發 stands from declaring till their next
    // discard, so it's still on exactly while their declaring tile is up.
    eatRiichi: from !== null && !!s.players[from].riichi?.ippatsu,
    // 四子內/七子內/十子內: won with that many tiles or fewer in the ponds -
    // the tiles still lying there: not the one won off (it's left the pond
    // by now), nor any claimed into a meld.
    earlyWin: ((n) => (n <= 4 ? "four" : n <= 7 ? "seven" : n <= 10 ? "ten" : "none"))(s.players.reduce((n, pl) => n + pl.discards.length, 0)),
    multiWin: winnersOffOne >= 3 ? "triple" : winnersOffOne === 2 ? "double" : "none",
    // 天胡: the dealer's opening hand, before any kong. 地胡: off the dealer's
    // very first discard (a concealed kong of theirs before it doesn't
    // matter). 人胡: any other win by a non-dealer before they've thrown a
    // tile - 自摸 on their first draw, or off a later discard - with no meld
    // of their own (so not off a kong's replacement); others' calls before
    // it don't matter.
    heavenlyWin: facts.heavenly,
    lastTileWin: lastTile ? (selfDraw ? "sea-bottom" : "river-bottom") : "none",
    // 花摸 / 槓摸: every bonus tile and kong replaced on the way to the
    // winning draw this turn.
    flowerDraw: selfDraw ? Math.min(8, chain?.flowers ?? 0) : 0,
    kongDraw: selfDraw ? Math.min(5, chain?.kongs ?? 0) : 0,
    robKong: robKong ? 1 : 0,
    // 莊 counts when the dealer wins or pays; 連莊 adds the streak.
    dealerStreak: isDealer || from === s.dealer ? s.dealerStreak + 1 : 0,
    // 明絕: the other three copies of the winning tile are all in sight.
    manualVisibleTripleWin: seen(tile) === 3,
    // 絕絕: a wait on two or more tiles with only one copy of them all unseen.
    manualVisibleExhaustedMultiWait: waits.length >= 2 && waits.reduce((n, w) => n + 4 - seen(w), 0) === 1,
  };
}

function finishWin(
  s: GameState,
  winner: number,
  from: number | null,
  tile: Tile,
  chain: Chain | null,
  robKong = false
): GameState {
  if (scoredByStyle(s)) return finishStyleWins(s, [winner], from, tile, chain, robKong);
  let score: ScoreResult | null = null;
  let scoreError: string | null = null;
  try {
    score = scoreWin(s, winner, from, tile, chain, robKong);
  } catch (e) {
    scoreError = e instanceof Error ? e.message : String(e);
  }
  const tai = score?.total ?? 0;
  // 包自摸: a 自摸 at the end of a chain a kong off someone's discard began.
  const bao = from === null && chain?.bao !== undefined && chain.bao !== winner ? chain.bao : null;
  // Each payer pays the tai plus any 拉/踢 add-on between the two of them.
  const pairs = settleWin(s.lahs ?? [], s.dealer, winner, from, tai, s.dealerStreak, bao);
  const deltas = [0, 0, 0, 0];
  for (const p of pairs) {
    deltas[Number(p.winner)] += p.worth;
    deltas[Number(p.payer)] -= p.worth;
  }
  s.lahs = nextLahs(s.lahs ?? [], pairs, new Set([SEAT_IDS[winner]]));
  // 反雪: paid, and riding in the 拉 this 自摸 just started on each of them.
  const fanXue = fanXueOn(s, winner, from);
  for (const f of fanXue) {
    deltas[f.to] += f.amount;
    deltas[f.from] -= f.amount;
  }
  s.lahs = s.lahs.map((l) => {
    const f = fanXue.find((x) => SEAT_IDS[x.to] === l.holder && SEAT_IDS[x.from] === l.pulled);
    return f ? { ...l, value: l.value + f.amount } : l;
  });
  delete s.fanXueDue;
  s.phase = {
    kind: "over",
    result: { winner, from, tile, score, scoreError, deltas, pairs, ...(robKong ? { robKong: true as const } : {}), ...(fanXue.length ? { fanXue } : {}), ...(bao !== null ? { bao } : {}) },
  };
  return s;
}

// 反雪 owed on this win: `winner` self-drew the first hand anyone has won
// since dealing into a 雙響 / 三響 - each of its winners pays them back.
const FAN_XUE = { double: DEFAULT_SETTINGS.fanXueDouble, triple: DEFAULT_SETTINGS.fanXueTriple };
function fanXueOn(s: GameState, winner: number, from: number | null): { from: number; to: number; amount: number }[] {
  const due = s.fanXueDue;
  if (s.noFanXue || from !== null || !due || due.loser !== winner) return [];
  return due.winners.map((w) => ({ from: w, to: winner, amount: due.amount }));
}

// 一炮多響: several winners off one discard (or one robbed kong), in turn
// order. Each takes the tile into their hand, is scored with 雙響 / 三響, and
// is paid by `from`; 拉 / 踢 settle as the Scores tab settles a 雙響.
function finishWins(s: GameState, seats: number[], from: number, tile: Tile, robKong: boolean): GameState {
  // The discard leaves the pond (a robbed kong's tile was never in it).
  if (!robKong) s.players[from].discards.pop();
  s.chase = undefined;
  for (const seat of seats) s.players[seat].hand.push(tile);
  if (scoredByStyle(s)) return finishStyleWins(s, seats, from, tile, null, robKong);
  const scored = seats.map((seat) => {
    try {
      return { winner: seat, score: scoreWin(s, seat, from, tile, null, robKong, seats.length) as ScoreResult | null, scoreError: null as string | null };
    } catch (e) {
      return { winner: seat, score: null, scoreError: e instanceof Error ? e.message : String(e) };
    }
  });
  const pairs = settleWins(s.lahs ?? [], s.dealer, scored.map((w) => ({ seat: w.winner, tai: w.score?.total ?? 0 })), from);
  const deltas = [0, 0, 0, 0];
  for (const p of pairs) {
    deltas[Number(p.winner)] += p.worth;
    deltas[Number(p.payer)] -= p.worth;
  }
  s.lahs = nextLahs(s.lahs ?? [], pairs, new Set(seats.map((seat) => SEAT_IDS[seat])));
  // Owed back as 反雪 if `from` self-draws the next hand anyone wins.
  s.fanXueDue = { loser: from, winners: seats.slice(), amount: seats.length >= 3 ? FAN_XUE.triple : FAN_XUE.double };
  const [first, ...rest] = scored;
  s.phase = {
    kind: "over",
    result: { winner: first.winner, from, tile, score: first.score, scoreError: first.scoreError, deltas, pairs, alsoWon: rest, ...(robKong ? { robKong: true as const } : {}) },
  };
  return s;
}

// A win (or 一炮多響's several, in turn order) scored and paid by the
// style's engine: no 拉 / 踢, 莊 or 反雪 - each winner is paid what the
// style's payments say. The winning tile is in each winner's hand.
function finishStyleWins(s: GameState, seats: number[], from: number | null, tile: Tile, chain: Chain | null, robKong: boolean, bonusWin = false): GameState {
  const engine = styleEngine(s);
  if (engine.builtIn) throw new Error("finishStyleWins: HKTW is paid by its own 台 / 拉 settlement");
  const rules = tableRules(s);
  const scored = seats.map((seat) => {
    try {
      return { winner: seat, score: null, styleScore: styleScoreWin(s, seat, from, tile, chain, robKong, bonusWin), scoreError: null as string | null };
    } catch (e) {
      return { winner: seat, score: null, styleScore: null, scoreError: e instanceof Error ? e.message : String(e) };
    }
  });
  // 包: on a 自摸, the seat the style's rule names (read off the winner's melds).
  // (花糊 is won on the flowers, not the hand: no 包. Nor, where the style
  // says so, a 槓上自摸 - HK's 槓後自摸不用包.)
  // (Where the style says so - JP - off a discard too: shared with the discarder.)
  const feats = playFeatures(s);
  const kongDraw = from === null && (chain?.kongRun ?? chain?.kongs ?? 0) > 0;
  const baoBarred = kongDraw && feats.baoOnKongDraw === false;
  const baoOf = (seat: number) => {
    // (Only for a line the hand was scored with - see StyleEngine.bao.)
    const score = scored.find((w) => w.winner === seat)?.styleScore;
    const found = (from === null || feats.baoOnDiscard) && !bonusWin && !baoBarred ? engine.bao(s.players[seat].melds, score) : null;
    return found && found.seat !== seat ? found : null;
  };
  const found = baoOf(seats[0]);
  const bao = found ? found.seat : null;
  const deltas = [0, 0, 0, 0];
  scored.forEach((w, i) => {
    // (A winner whose hand couldn't be scored is paid the least win - and the
    // Scores ledger records the same, see playEvents.)
    const value = w.styleScore?.total ?? engine.minWin(rules);
    // A match: the dealer, and the 本場 and sticks - to the first winner in turn order.
    const match = s.match ? { dealer: s.dealer, honba: i === 0 ? s.match.honba : 0, sticks: i === 0 ? s.match.sticks : 0, ...(w.styleScore?.points !== undefined ? { points: w.styleScore.points } : {}) } : {};
    const wBao = i === 0 ? bao : (baoOf(w.winner)?.seat ?? null);
    engine.payments({ winner: w.winner, value, discarder: from, bao: wBao, ...match }, rules, SEATS).forEach((d, i) => (deltas[i] += d));
  });
  delete s.fanXueDue;
  const [first, ...rest] = scored;
  s.phase = {
    kind: "over",
    result: {
      winner: first.winner,
      from,
      tile,
      score: null,
      styleScore: first.styleScore,
      scoreError: first.scoreError,
      deltas,
      pairs: [],
      // Each later winner with a 包 of its own carries it (the first's is `bao`).
      ...(rest.length ? { alsoWon: rest.map((w) => { const b = baoOf(w.winner); return b ? { ...w, bao: b.seat, baoRule: b.rule } : w; }) } : {}),
      ...(robKong ? { robKong: true as const } : {}),
      ...(bao !== null && found ? { bao, baoRule: found.rule } : {}),
      ...(bonusWin ? { bonusWin: true as const } : {}),
    },
  };
  settleMatch(s);
  return s;
}

// The next hand: the dealer stays on a dealer win or a draw (連莊), otherwise
// the deal passes on; a full lap of dealers moves the round wind.
// 拉 carries over. `wall` is for the arena, which deals set walls.
export function nextHand(s: GameState, wall?: WallTile[], random: Random = Math.random): GameState {
  if (s.phase.kind !== "over") throw new Error("Hand not over");
  const { winner } = s.phase.result;
  const lahs = s.lahs ?? [];
  const multiWin = s.multiWin;
  const swapRules = s.swapRules;
  const firstDealer = s.firstDealer ?? 0;
  const carried: Omit<Parameters<typeof dealHand>[0], "dealer" | "roundWind" | "dealerStreak"> = { firstDealer, lahs, multiWin, swapRules, noFanXue: s.noFanXue, noBaoZimo: s.noBaoZimo, noSecondChance: s.noSecondChance, fanXueDue: s.fanXueDue, feel: feelAfter(s), fun: s.fun?.level, funLast: s.fun?.destiny?.kind, style: s.style, styleRules: s.styleRules };
  // A match: over, a new one (everyone back at the start); else its points
  // carried, a 本場 more on a draw or the dealer's 連荘, none after another's win.
  const result = s.phase.result;
  if (s.match) {
    if (result.gameEnd) return dealHand({ dealer: firstDealer, roundWind: 1, dealerStreak: 0, ...carried }, wall, random);
    const honba = winner === null || dealerStays(s, result) ? s.match.honba + 1 : 0;
    carried.match = { ...s.match, points: s.match.points.slice(), honba };
  }
  // The dealer stays on a draw (where the style keeps it), or when among the
  // winners (where the style plays 連莊).
  if (dealerStays(s, result)) {
    return dealHand({ dealer: s.dealer, roundWind: s.roundWind, dealerStreak: s.dealerStreak + 1, ...carried }, wall, random);
  }
  const dealer = (s.dealer + 1) % SEATS;
  const roundWind = (dealer === firstDealer ? (s.roundWind % 4) + 1 : s.roundWind) as Wind;
  return dealHand({ dealer, roundWind, dealerStreak: 0, ...carried }, wall, random);
}

// ---- 換牌 ------------------------------------------------------------------------

// `seat` lays `tiles` (from its hand, `count` of them) face down. Once all
// four have, the taking starts with the dealer. The pile is shuffled: where
// a tile lies says nothing of what it is - unless `inOrder` (you, laying
// yours down as they left your hand: the others take blind, so their order
// tells them nothing either).
export function swapGive(state: GameState, seat: number, tiles: Tile[], random: Random = Math.random, inOrder = false): GameState {
  const ph = state.phase;
  if (ph.kind !== "swap" || ph.stage !== "give") throw new Error("Not giving now");
  if (ph.piles[seat]) throw new Error("Already given");
  if (tiles.length !== ph.count) throw new Error(`Give ${ph.count}`);
  const s = cloneState(state);
  const p = s.players[seat];
  p.hand = removeTiles(p.hand, tiles);
  const piles = ph.piles.slice();
  piles[seat] = inOrder ? tiles.slice() : shuffled(tiles, random);
  const all = piles.every(Boolean);
  s.phase = { ...ph, piles, stage: all ? "take" : "give", taker: s.dealer, took: [] };
  return s;
}

// The seats still to take after `taker` this round.
export function takersAfter(ph: SwapPhase, dealer: number): number[] {
  const order = takeOrder(dealer);
  return order.slice(order.indexOf(ph.taker) + 1);
}

// `seat`, whose turn it is, takes the tiles at these places in each pile,
// leaving the places empty. After the last taker, the next round - or, the
// rounds done, the dealer's first draw.
export function swapTake(state: GameState, seat: number, picks: number[][]): GameState {
  const ph = state.phase;
  if (ph.kind !== "swap" || ph.stage !== "take" || ph.taker !== seat) throw new Error("Not your take");
  const sizes = ph.piles.map(pileLeft);
  const split: Split = picks.map((idx) => new Set(idx).size);
  if (picks.some((idx, g) => idx.some((i) => !ph.piles[g]?.[i]))) throw new Error("No tile there");
  const check = checkTake(sizes, seat, takersAfter(ph, state.dealer), ph.count, split);
  if (!check.ok) throw new Error(check.error);
  const s = cloneState(state);
  const piles = ph.piles.map((pile, g) => pile!.map((t, i) => (picks[g].includes(i) ? null : t)));
  s.players[seat].hand.push(...ph.piles.flatMap((pile, g) => [...new Set(picks[g])].map((i) => pile![i]!)));
  const took = [...ph.took, seat];
  const takenBy = ph.piles.map((pile, g) => pile!.map((_, i) => (picks[g].includes(i) ? seat : (ph.takenBy?.[g]?.[i] ?? null))));
  if (took.length < SEATS) {
    s.phase = { ...ph, piles, took, takenBy, taker: (seat + 1) % SEATS };
    return s;
  }
  if (ph.round < ph.rounds) {
    s.phase = { ...ph, round: ph.round + 1, stage: "give", piles: [null, null, null, null], took: [], takenBy: undefined, taker: s.dealer };
    return s;
  }
  return dealerFirstDraw(s);
}

// ---- Bots -------------------------------------------------------------------

// Copies of each tile kind a seat can't see anywhere: 4 minus its own hand,
// every pond and every exposed meld.
// Every tile accounted for: 4 of each of the 34 kinds and each of the 8
// bonus tiles once - 144 - wherever it is: the wall, hands, melds, ponds,
// bonus tiles set out, 換牌's piles, and an added kong's tile held in the
// claim while it may be robbed (搶槓). At a 一炮多響 hand's end each extra
// winner holds the one discard too, so it's counted once. `off` lists any
// kind that isn't as it should be (empty: all there).
export interface TileCensus {
  total: number;
  /** How many tiles the table plays (144, or 136 without flowers). */
  expected: number;
  off: { tile: string; count: number; expected: number }[];
}

export function tileCensus(s: GameState): TileCensus {
  const n = new Map<string, number>();
  const add = (k: string, by = 1) => n.set(k, (n.get(k) ?? 0) + by);
  const tile = (t: Tile) => add(tileKey(t));
  for (const w of s.wall) "bonus" in w ? add(`${w.bonus.kind}${w.bonus.rank}`) : tile(w.tile);
  for (const p of s.players) {
    p.hand.forEach(tile);
    p.discards.forEach(tile);
    for (const m of p.melds) m.tiles.forEach(tile);
    for (const f of p.flowers) add(`${f.kind}${f.rank}`);
  }
  if (s.phase.kind === "swap") for (const pile of s.phase.piles) for (const t of pile ?? []) if (t) tile(t);
  if (s.phase.kind === "claims" && s.phase.robKong) tile(s.phase.tile);
  if (s.dora) [...s.dora.indicators, ...s.dora.ura].forEach(tile);
  if (s.phase.kind === "over" && s.phase.result.tile && s.phase.result.alsoWon?.length) add(tileKey(s.phase.result.tile), -s.phase.result.alsoWon.length);
  const off: TileCensus["off"] = [];
  for (const k of allTileKinds()) if ((n.get(tileKey(k)) ?? 0) !== 4) off.push({ tile: tileKey(k), count: n.get(tileKey(k)) ?? 0, expected: 4 });
  const bonusCopies = playFeatures(s).bonusTiles ? 1 : 0;
  for (const kind of ["flower", "season"] as const)
    for (const rank of [1, 2, 3, 4]) if ((n.get(`${kind}${rank}`) ?? 0) !== bonusCopies) off.push({ tile: `${kind}${rank}`, count: n.get(`${kind}${rank}`) ?? 0, expected: bonusCopies });
  // (Anything that's no kind at all - a fifth suit, say.)
  const known = new Set([...allTileKinds().map(tileKey), ...["flower", "season"].flatMap((k) => [1, 2, 3, 4].map((r) => `${k}${r}`))]);
  for (const [k, c] of n) if (!known.has(k) && c) off.push({ tile: k, count: c, expected: 0 });
  return { total: [...n.values()].reduce((a, b) => a + b, 0), expected: tileTotal(s), off };
}

export function unseenCounts(s: GameState, seat: number): Map<string, number> {
  const counts = new Map<string, number>();
  for (const k of allTileKinds()) counts.set(tileKey(k), 4);
  const see = (t: Tile) => counts.set(tileKey(t), (counts.get(tileKey(t)) ?? 0) - 1);
  s.players[seat].hand.forEach(see);
  // (A concealed kong is known where it's declared face up - JP.)
  const kongShown = !!playFeatures(s).concealedKongShown;
  for (let i = 0; i < SEATS; i++) {
    const p = s.players[i];
    p.discards.forEach(see);
    for (const m of p.melds) if (!m.concealed || i === seat || kongShown) m.tiles.forEach(see);
  }
  // The dora indicators face up (JP) are tiles out of play too.
  if (s.dora) s.dora.indicators.slice(0, s.dora.shown).forEach(see);
  return counts;
}

// ---- 聽: what a ready hand waits on, and what each would be worth -----------

export interface WaitValue {
  tile: Tile;
  // Copies its player can't see (see unseenCounts) - 0: a dead wait.
  left: number;
  // 番 the hand would be worth won on it off a discard - the hand's own,
  // without what depends on how and when the win comes (see waitValues).
  // null: couldn't be scored.
  fan: number | null;
  // Not a win off a discard at this table (JP: no 役 - dora alone count for nothing).
  noWin?: true;
}

// `seat`'s waits while it holds a ready hand, worked out from what it can
// see: its own hand and what's on the table - never another's hand.
export function waitValues(s: GameState, seat: number): WaitValue[] {
  const p = s.players[seat];
  if (p.hand.length !== meldsNeeded(p, s) * 3 + 1) return [];
  const unseen = unseenCounts(s, seat);
  const noWin = new Set<string>();
  const worth = (tile: Tile) => {
    // (The 裏ドラ stay face down: a wait's worth never counts them.)
    const won = { ...s, players: s.players.map((pl, i) => (i === seat ? { ...pl, hand: [...pl.hand, tile] } : pl)), ...(s.dora ? { dora: { ...s.dora, ura: [] } } : {}) };
    try {
      // A style's engine: off the next seat's discard, as it stands now.
      if (scoredByStyle(s)) {
        const r = styleScoreWin(won, seat, (seat + 1) % SEATS, tile, null);
        if (r && !r.isWin) noWin.add(tileKey(tile));
        return r?.total ?? null;
      }
      // Off the next seat's discard - and without 莊, 四子內 and the like,
      // 天/地/人胡, 海底/河底, 一發, 食叮, 明絕/絕絕: what they'd add
      // depends on who throws it, and when.
      const ctx = winContext(won, seat, (seat + 1) % SEATS, tile, null, false, 1);
      return scoreHeld(won, seat, {
        ...ctx,
        dealerStreak: 0,
        earlyWin: "none",
        heavenlyWin: "none",
        lastTileWin: "none",
        instantWin: false,
        eatRiichi: false,
        manualVisibleTripleWin: false,
        manualVisibleExhaustedMultiWait: false,
      }).total;
    } catch {
      return null;
    }
  };
  return handWaits(s, p.hand, meldsNeeded(p, s)).map((tile) => {
    const fan = worth(tile);
    return { tile, left: Math.max(0, unseen.get(tileKey(tile)) ?? 0), fan, ...(noWin.has(tileKey(tile)) ? { noWin: true as const } : {}) };
  });
}

// The same, were `seat` to throw `tile` on its turn now (declaring 叮 with
// it, if `riichi`) - empty if that wouldn't leave it ready.
export function waitsAfterDiscard(s: GameState, seat: number, tile: Tile, riichi = false): WaitValue[] {
  if (s.phase.kind !== "turn" || s.phase.seat !== seat) return [];
  try {
    return waitValues(applyTurnMove(s, { kind: "discard", tile, ...(riichi ? { riichi: true } : {}) }), seat);
  } catch {
    return [];
  }
}

export interface DiscardRating {
  tile: Tile;
  shanten: number;
  // Unseen copies of the tiles that would bring the hand one step closer.
  acceptance: number;
}

// Rates every distinct discard from a full hand: shanten after it, then how
// many unseen tiles would improve on that. Best first.
export function rateDiscards(s: GameState, seat: number): DiscardRating[] {
  const p = s.players[seat];
  const melds = meldsNeeded(p, s);
  const shanten = (tiles: Tile[], m: number) => handShanten(s, tiles, m);
  const unseen = unseenCounts(s, seat);
  const out: DiscardRating[] = [];
  const seen = new Set<string>();
  const forbidden = s.phase.kind === "turn" && s.phase.seat === seat ? forbiddenDiscards(s) : [];
  for (const t of p.hand) {
    if (seen.has(tileKey(t)) || forbidden.some((f) => sameTile(f, t))) continue;
    seen.add(tileKey(t));
    const rest = removeTiles(p.hand, [t]);
    const sh = shanten(rest, melds);
    let acceptance = 0;
    for (const k of allTileKinds()) {
      const left = unseen.get(tileKey(k)) ?? 0;
      if (left <= 0) continue;
      if (shanten([...rest, k], melds) < sh) acceptance += left;
    }
    out.push({ tile: t, shanten: sh, acceptance });
  }
  // Ties: throw what's already safe-looking (seen in a pond), then isolated honors.
  const pondCount = (t: Tile) => s.players.reduce((n, pl) => n + tileCount(pl.discards, t), 0);
  return out.sort(
    (a, b) =>
      a.shanten - b.shanten ||
      b.acceptance - a.acceptance ||
      pondCount(b.tile) - pondCount(a.tile) ||
      Number(b.tile.suit === "z") - Number(a.tile.suit === "z")
  );
}

export function botTurnMove(s: GameState): TurnMove {
  if (s.phase.kind !== "turn") throw new Error("Not a turn");
  const p = s.players[s.phase.seat];
  if (canFlowerWin(s, s.phase.seat)) return { kind: "flowerWin" };
  if (canSelfDraw(s, s.phase.seat)) return { kind: "selfDraw" };
  const forced = riichiForcedDiscard(s);
  if (forced) return { kind: "discard", tile: forced };
  const best = rateDiscards(s, s.phase.seat);
  if (liveTilesLeft(s) > 0) {
    // Kong when it doesn't set the hand back.
    for (const k of kongOptions(p, s.phase, s)) {
      if (k.kind === "addedKong") return k;
      const rest = removeTiles(p.hand, [k.tile, k.tile, k.tile, k.tile]);
      // After a kong the replacement draw arrives, so compare at the same size as now-minus-a-discard.
      if (handShanten(s, rest, meldsNeeded(p, s) - 1) <= best[0].shanten) return k;
    }
  }
  return { kind: "discard", tile: best[0].tile };
}

const isValueHonor = (t: Tile, s: GameState, seat: number) =>
  t.suit === "z" && (t.rank >= 5 || t.rank === s.roundWind || t.rank === seatWind(seat, s.dealer));

export function botClaim(s: GameState, seat: number): Claim | null {
  const options = claimOptions(s, seat);
  if (options.length === 0 || s.phase.kind !== "claims") return null;
  if (options.some((o) => o.kind === "win")) return { kind: "win" };
  const tile = s.phase.tile;
  const p = s.players[seat];
  const shanten = (tiles: Tile[], m: number) => handShanten(s, tiles, m);
  const now = shanten(p.hand, meldsNeeded(p, s));
  // Shanten after taking the claim and making the best discard.
  const after = (used: Tile[]): number => {
    const rest = removeTiles(p.hand, used);
    const melds = meldsNeeded(p, s) - 1;
    let best = Infinity;
    for (const t of rest) best = Math.min(best, shanten(removeTiles(rest, [t]), melds));
    return best;
  };
  for (const o of options) {
    if (o.kind === "kong" && shanten(removeTiles(p.hand, [tile, tile, tile]), meldsNeeded(p, s) - 1) <= now) return o;
  }
  for (const o of options) {
    if (o.kind === "pung" && (after([tile, tile]) < now || (isValueHonor(tile, s, seat) && after([tile, tile]) <= now)))
      return o;
  }
  for (const o of options) {
    if (o.kind === "chow" && after(o.tiles) < now) return o;
  }
  return null;
}
