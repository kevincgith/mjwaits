// What every mahjong style gives the rest of the app. A style (HKTW, HK,
// later JP and others) is one StyleEngine in the registry (index.ts):
// callers - the Scoring tab, the ledger, Play, bots, the Worker - ask it,
// never branch on which style it is. Adding a style is adding a module
// that implements this, plus its UI in src/styles; the registry's
// Record<MjStyle, …> types make a missing piece a compile error.
//
// Everything here is plain data and pure functions: no React, no storage,
// no browser APIs (the Worker runs it too).

import type { Tile } from "../mahjong";
import type { BonusTile, MeldDeclaration, ParsedScoringHand, Wind } from "../scoring";
import type { MjStyle, StyleLabel, StyleShape } from "./style";

/** What a hand was won on - the part of the situation every style shares. */
export interface BaseSituation {
  seatWind: Wind;
  roundWind: Wind;
  selfDraw: boolean;
  /** The tile that completed the hand (null: not given). */
  winningTile: Tile | null;
}

/** One line of a score's breakdown. */
export interface StyleScoreLine {
  id: string;
  zh: string;
  en: string;
  /** Instances (正花 ×2…). */
  count: number;
  /** What it adds, in the style's unit; "limit" when it makes the hand a limit hand. */
  value: number | "limit";
  /** A limit line's own worth, where several stack (JP: 13 a yakuman, 26 a double). Default: the hand's total. */
  limitValue?: number;
}

/** A scored hand, in whatever unit the style counts in (台, 番, 翻…). */
export interface StyleScore {
  total: number;
  /** Reached the style's ceiling (爆棚, 役滿…). */
  limit: boolean;
  /** Which limit, for a style with several (JP: 滿貫 ... 役滿); the label's `limit` otherwise. */
  limitName?: string;
  /** Counts as a win at this table (e.g. HK's 起糊). */
  isWin: boolean;
  /** Why it isn't a win, when it isn't. */
  notWinReason?: string;
  /** Something the reading assumed that the player may want to set (JP: the winning tile). */
  note?: string;
  /** Read as a self-draw (JP: a ツモ is scored, and paid, apart from a ロン). */
  selfDraw?: boolean;
  /** Scored at the dealer's seat (JP: 東 - paid 1.5x). */
  dealer?: boolean;
  lines: StyleScoreLine[];
  /** 符 (JP): what the hand's sets and wait are worth beside its 飜. */
  fu?: number;
  /**
   * The score in points before who-pays (JP's 基本点), for a style whose
   * money reads more than the total (JP: 飜 and 符 together).
   */
  points?: number;
}

/** One win, for the money. `value` is the score's total. */
export interface StyleWin {
  winner: number;
  value: number;
  /** The seat that threw the winning tile; null for a self-draw. */
  discarder: number | null;
  /** 包自摸: on a self-draw, the one seat that pays everyone's share. */
  bao?: number | null;
  /** The score's points (StyleScore.points), for a style that pays by them. */
  points?: number;
  /** The dealer, the counters (本場) and the sticks on the table (供託), for a match style. */
  dealer?: number;
  honba?: number;
  sticks?: number;
}

/** A winner's meld as 包 reads it: who it came from (null: concealed). */
/** A hand in progress, as a bot plans it (StyleEngine.aimShanten). */
export interface AimView {
  /** The concealed tiles. */
  tiles: Tile[];
  melds: readonly MeldDeclaration[];
  bonus: BonusTile[];
  seatWind: Wind;
  roundWind: Wind;
  /** Copies of a kind not in sight, as far as the bot can tell. */
  unseen(t: Tile): number;
}

export interface BaoMeld {
  kind: "run" | "triplet" | "kong";
  tiles: Tile[];
  concealed: boolean;
  from: number | null;
}

/** Who answers for a 自摸 (包), and under which rule. */
export interface Bao {
  seat: number;
  /** The rule's name, e.g. 十二章包. */
  rule: string;
}

/**
 * How a win came about at Play's table, in table terms every style can read
 * (see StyleEngine.playSituation).
 */
export interface PlayWinFacts {
  selfDraw: boolean;
  /** Kongs replaced on the way to the winning draw this turn. */
  kongDraw: number;
  /** Of those, the kongs since the last bonus tile drawn (a flower resets HK's 槓上). */
  kongRun: number;
  /** Bonus tiles replaced on the way to it. */
  flowerDraw: number;
  /** Won on the live wall's last tile (or its last discard). */
  lastTile: boolean;
  /** Won on a tile robbed from an added kong. */
  robKong: boolean;
  /**
   * heaven: the dealer's opening hand. earth: off the dealer's first
   * discard. man: any other win by a non-dealer before their first discard,
   * with no meld.
   */
  heavenly: "none" | "heaven" | "earth" | "man";
  /** The dealer made a kong before their first discard (HK: no 天糊 / 地糊 then). */
  dealerOpeningKong: boolean;
  /** 花糊: declared on the bonus tiles alone (7 or 8), whatever the hand. */
  bonusWin: boolean;
  /** The winner's 叮 / リーチ, if declared ("none" otherwise). */
  riichi?: "none" | "riichi" | "double";
  /** 一発: won before the riichi's own next discard, with no call between. */
  ippatsu?: boolean;
  /** No call (or concealed kong) by anyone yet this hand (JP's 地和). */
  noCallsYet?: boolean;
  /** The dora indicators shown, and (for a riichi winner) the ura indicators under them. */
  doraIndicators?: Tile[];
  uraIndicators?: Tile[];
  /** 赤ドラ: the red fives in the winning hand (its melds too). */
  red?: number;
}

/** Which table features Play turns on for a style. */
export interface PlayFeatures {
  /** Flowers / seasons in the wall. */
  bonusTiles: boolean;
  /** 叮 (riichi-style declarations). */
  riichi: boolean;
  /** 換牌 swap round before the first draw. */
  swap: boolean;
  /** 過水: a passed-up win bars wins till the player's next discard. */
  /**
   * "furiten" (JP フリテン): no win off a discard while a wait is in your
   * own pond (claimed-away tiles too), nor - after passing one up - till
   * your next discard (after a リーチ, for the rest of the hand); a 自摸 is
   * never barred.
   */
  passedWinBar: "until-discard" | "same-tile" | "furiten" | "none";
  /** Tiles left unplayed at the wall's end. */
  deadWall: number;
  /** The house bonuses paid at the table: 圍骰 / 蛇骰, 花 / 八仙 / 7搶1, 暗槓, 追. */
  tableBonuses: boolean;
  /** 神之手 (fun mode's lucky deal). */
  luck: boolean;
  /** 一炮多響 set by the style's rules; undefined: the table's own setting. */
  multiWin?: boolean;
  /**
   * Whether the dealer stays on a draw (流局); undefined: the table's own way
   * (Play keeps the dealer, the ledger its 設定). HK (HKMA): the deal passes.
   */
  drawKeepsDealer?: boolean;
  /**
   * 連莊: whether the dealer stays on its own win; undefined means yes. HK's
   * 設定 can turn it off (HKMA: 初賽及複賽不設連莊 - the deal always passes).
   */
  winKeepsDealer?: boolean;
  /**
   * A concealed kong may be robbed (搶槓) only by a win that scores this
   * pattern (HK: 十三么); undefined: a concealed kong can't be robbed.
   */
  concealedKongRobbedBy?: string;
  /**
   * The fourth of a pung just claimed may be added at once, before the
   * discard; undefined: yes (HKTW's house rule). HK (HKMA): no kong right
   * after a 上 / 碰.
   */
  kongAfterClaim?: boolean;
  /**
   * A pung passed up, or the tile just thrown, called back before the next
   * draw (and a run made with the thrown tile's partners): "barred" -
   * HKTW's house rule, never (undefined means this); "unless-bao" - HK
   * (HKMA: 碰 / 上 the 跟張 and 鳴取與上一回合捨牌相同的牌 are legal) unless
   * the call would set up 包 against its discarder; "free" - JP, where
   * any call back is legal (包 or not).
   */
  callBack?: "barred" | "unless-bao" | "free";
  /** 嗌錯 - a call taken back (and its penalty): false where the style has none (JP). Default on. */
  takeBack?: boolean;
  /** 再諗過 - a second chance on a call let go by: false where the style has none (JP: a pass is final, a passed ロン フリテン). Default on. */
  secondChance?: boolean;
  /** Whether a concealed kong is shown to the table (JP: declared face up). Default: hidden till the hand ends. */
  concealedKongShown?: boolean;
  /** Melds laid as at a riichi table (JP): the called tile sideways on the side it came from, an added kong's fourth sideways beside it, a concealed kong its ends face down. Default: the called tile in the middle, a kong's fourth on top. */
  sidewaysCalls?: boolean;
  /**
   * How the style's game is played, for the bots: factors on every bot's
   * own caution (danger avoided when throwing) and foldAt (how ready the
   * table must look before it folds; 1 and over, never). Undefined, the
   * bots play as their profiles say (HKTW, where they were tuned).
   */
  botLean?: { caution: number; foldAt: number };
  /**
   * 包自摸 off a kong: a 自摸 off the replacement of a kong claimed off a
   * discard is paid by that discarder alone (the table's 包自摸 setting).
   */
  kongBao: boolean;
  /**
   * The style's 包 (StyleEngine.bao) on a 槓上自摸 - a win on a kong's
   * replacement with no bonus tile drawn since. HK false (HKMA rule 14:
   * 槓後自摸不用包); undefined means true.
   */
  baoOnKongDraw?: boolean;
  /**
   * 花糊: drawing your 7th or 8th bonus tile, you may win on them alone
   * (scored by the engine with PlayWinFacts.bonusWin).
   */
  bonusWin: boolean;
  /**
   * Dora indicators (JP): this many stacks of the dead wall's back are set
   * aside at the deal - their top tiles the indicators, shown one more per
   * kong, the ones under them the ura. Undefined: none.
   */
  dora?: number;
  /** 赤ドラ (JP): how many of the 5s in the set are red - one per suit. Undefined: none. */
  redFives?: number;
  /** リーチ's own rules on top of 叮 (JP); undefined: HKTW's 叮 as it is. */
  riichiRules?: RiichiRules;
  /** 包 on a win off a discard too (JP: the discarder and the 包 seat pay half each). */
  baoOnDiscard?: boolean;
  /**
   * The game is a match (JP): points from a start, 本場 and 供託 carried
   * from hand to hand, tenpai payments at a 流局, and an end after the last
   * round, with standings. Undefined: Play's endless hands.
   */
  match?: MatchRules;
}

/** リーチ (JP) beyond HKTW's 叮. */
export interface RiichiRules {
  /** Points put on the table to declare, paid once the declaring tile passes. */
  stick: number;
  /** Only a concealed hand may declare (a concealed kong is fine). */
  closedOnly: boolean;
  /** Live tiles that must be left to declare. */
  minLive: number;
  /** Any call (and any concealed kong) ends everyone's 一発. */
  callsEndIppatsu: boolean;
  /** ダブル立直 only with no call before it. */
  doubleNeedsNoCalls: boolean;
  /** A concealed kong of the drawn tile that leaves the waits as they were. */
  kongKeepsWaits: boolean;
}

/** How a match style's game runs (JP). */
export interface MatchRules {
  startPoints: number;
  /** Round winds played (東風 1, 東南 2). */
  rounds: number;
  /** The game ends when a player goes below 0. */
  bust: boolean;
  /** The dealer in first place ends the last hand by winning or being tenpai. */
  dealerStopsLast: boolean;
  /**
   * 西入: with nobody on this many points after the last hand, one round
   * more, ended by the first hand that leaves someone on them (absent: none).
   */
  extendTo?: number;
  /** Three wins off one discard is a draw (三家和). */
  tripleWinDraws: boolean;
  /** 流し満貫 at a 流局. */
  nagashi: boolean;
  /** Abortive draws (九種九牌, 四風連打, 四家立直, 四開槓). */
  abortiveDraws: boolean;
}

/**
 * A style's engine. `R` is its table rules (what its 設定 edits), `X` the
 * extra situation its scorer reads beyond BaseSituation.
 *
 * `builtIn` is the one answer to "is this HKTW?": HKTW's Play table, ledger
 * and Scoring tab are the app's own (game.ts's 台 context, ledger.ts's 拉 /
 * 踢 money), so it has no `playSituation` or `payments`. Every other style
 * is scored and paid through its engine and must have both - the types
 * won't let a style claim builtIn: false without them. Callers ask
 * `builtIn` (or a PlayFeatures flag), never which style it is.
 */
/** Shanten to a style's special hands: 十三么 and the all-pairs hand. */
export interface LongShots {
  orphans: number;
  pairs: number;
}

export type StyleEngine<R = unknown, X extends object = object> = StyleEngineBase<R, X> &
  (
    | { builtIn: true; playSituation?: undefined; payments?: undefined }
    | {
        builtIn: false;
        /** Play's table facts as this style's extra situation. */
        playSituation(facts: PlayWinFacts): X;
        /** Each seat's change for one win (sums to 0). */
        payments(win: StyleWin, rules: R, seats: number): number[];
        /**
         * 包: who pays everyone's share of a 自摸 by a hand with these
         * melds (in the order they were made); null when no one does.
         * With the hand's `score`, only a 包 for a line it was scored with.
         */
        bao(melds: readonly BaoMeld[], score?: StyleScore | null): Bao | null;
        /** 詐糊: each seat's change when `offender` calls a win that isn't (sums to 0). */
        falseWin(offender: number, rules: R, seats: number, dealer?: number): number[];
        /**
         * The style's fully concealed special hands as the bots' long
         * shots: shanten to each (a full hand, nothing called), Infinity
         * for one the style or table doesn't play.
         */
        longShots(tiles: Tile[], rules: R): LongShots;
        /**
         * Exchanges from ready on a hand that wins off a discard worth
         * `least` or more (the style's unit) - the nearest of the plans
         * that score that much, counting nothing for luck (自摸, 槓上).
         * How the bots build for the table's least win.
         */
        aimShanten(view: AimView, least: number, rules: R): number;
        /** A match style (PlayFeatures.match): each seat's change at a 流局 by who's ready. */
        drawPayments?(tenpai: boolean[], dealer: number, rules: R): number[];
        /** 流し満貫: each seat's change for these seats' 流し (sums to 0). */
        nagashiPayments?(seats: number[], dealer: number, rules: R): number[];
        /** A match's final standings: place and score, best first. */
        standings?(points: number[], firstDealer: number, sticks: number, rules: R): MatchStanding[];
      }
  );

interface StyleEngineBase<R, X extends object> {
  id: MjStyle;
  label: StyleLabel;
  shape: StyleShape;

  /** The rules a fresh table plays; and saved rules (anything) read over them. */
  defaultRules: R;
  rulesOf(saved: unknown): R;

  /** The extra situation, all off. */
  defaultSituation: X;

  // Hand shape. `meldsNeeded`: melds the concealed tiles still have to make.
  isComplete(tiles: Tile[], meldsNeeded: number, rules: R): boolean;
  waits(tiles: Tile[], meldsNeeded: number, rules: R): Tile[];
  shanten(tiles: Tile[], meldsNeeded: number, rules: R): number;

  /** The least a win can be worth at this table (HK's 起糊, 0 up); HKTW 1. */
  minWin(rules: R): number;

  /**
   * The most a win can be worth (HK's 爆棚 limit), or null for no cap
   * (HKTW, where only the scorer's own 封頂 setting caps the keypad).
   * Payments clamp to it, so a hand-entered total over the limit pays the limit.
   */
  maxWin(rules: R): number | null;

  /**
   * A total that makes a big win, in the style's unit (HKTW 10台, HK 7番 -
   * a 清一色): what the table talk scales a win's size to.
   */
  bigWin: number;

  /**
   * What a hand's bonus tiles (flowers / seasons) alone are worth, in the
   * style's unit - the bots' sense of a hand's worth before it's complete.
   */
  bonusValue(bonusTiles: BonusTile[], seatWind: Wind, rules: R): number;

  /** Score a complete hand; null when it isn't one. */
  score(hand: ParsedScoringHand, situation: BaseSituation & X, rules: R): StyleScore | null;

  /** Play's table features, under these rules. */
  play(rules: R): PlayFeatures;
}

/** One seat's place at a match's end. */
export interface MatchStanding {
  seat: number;
  points: number;
  /** 1 up. */
  place: number;
  /** The final score (JP: thousands, with ウマ / オカ). */
  score: number;
}

/** Any style's engine, rules and situation unknown to the caller. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyStyleEngine = StyleEngine<any, any>;
