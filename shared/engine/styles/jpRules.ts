// JP style (日麻 / 立直) table rules: docs/jp-rules.md. Tenhou's ranked rules
// with M-League's points and ウマ are the defaults; every field is an option.

export interface JpRules {
  /** 東南戦 (East and South rounds) or 東風戦 (East only). */
  rounds: "east" | "south";
  /** Each player's points at the start. */
  startPoints: number;
  /** 返し: what the final scores count from (the difference is the top player's オカ). */
  returnPoints: number;
  /** ウマ, by final place, in thousands (they sum to 0). */
  uma: [number, number, number, number];
  /** 赤ドラ: red fives in the set (one per suit), each a dora. */
  redFives: 0 | 3;
  /** 喰いタン: 断么九 counts in an open hand. */
  openTanyao: boolean;
  /** 切り上げ満貫: 4飜30符 and 3飜60符 pay as 満貫. */
  kiriage: boolean;
  /** 数え役満: 13飜 and over from ordinary 役 and dora pay as a yakuman. */
  kazoe: boolean;
  /** Two yakuman in one hand pay double (else one yakuman at most). */
  multiYakuman: boolean;
  /** 国士十三面, 四暗刻単騎, 純正九蓮宝燈, 大四喜 pay double. */
  doubleYakuman: boolean;
  /** Two or three wins off one discard: ダブロン (all; three is 三家和, a draw) or 頭ハネ (the first in turn order). */
  multiWin: "all" | "first";
  /** 途中流局: 九種九牌, 四風連打, 四家立直, 四開槓, 三家和. */
  abortiveDraws: boolean;
  /** 流し満貫 at a 流局. */
  nagashi: boolean;
  /** 飛び: the game ends when a player's points go below 0. */
  bust: boolean;
  /** アガリ止め: the dealer in first place may end the last hand after a win or tenpai. */
  agariyame: boolean;
  /**
   * 西入 (Tenhou): nobody at the return points after the last hand, the game
   * plays on a round more (West; South after East only), ending as soon as a
   * hand leaves someone there - at that round's last hand at the latest.
   */
  westRound: boolean;
}

export const DEFAULT_JP_RULES: JpRules = {
  rounds: "south",
  startPoints: 25000,
  returnPoints: 30000,
  uma: [30, 10, -10, -30],
  // (M-League plays 3.)
  redFives: 3,
  openTanyao: true,
  kiriage: false,
  kazoe: true,
  multiYakuman: true,
  doubleYakuman: false,
  multiWin: "all",
  abortiveDraws: true,
  nagashi: true,
  bust: true,
  agariyame: true,
  // (M-League plays no 西入.)
  westRound: false,
};

/** Saved rules (from storage or a link: anything) over the defaults. */
export function jpRulesOf(saved: unknown): JpRules {
  const s = (saved && typeof saved === "object" ? saved : {}) as Partial<Record<keyof JpRules, unknown>>;
  const d = DEFAULT_JP_RULES;
  const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  const points = (v: unknown, def: number) => (typeof v === "number" && Number.isInteger(v) && v >= 1000 && v <= 1_000_000 && v % 100 === 0 ? v : def);
  const startPoints = points(s.startPoints, d.startPoints);
  const returnPoints = points(s.returnPoints, d.returnPoints);
  const uma =
    Array.isArray(s.uma) && s.uma.length === 4 && s.uma.every((u) => typeof u === "number" && Number.isInteger(u) && Math.abs(u) <= 1000) && s.uma.reduce((a: number, b: number) => a + b, 0) === 0
      ? (s.uma.slice() as JpRules["uma"])
      : (d.uma.slice() as JpRules["uma"]);
  return {
    rounds: s.rounds === "east" ? "east" : "south",
    startPoints,
    // Returning to less than the start would pay the top player a negative オカ.
    returnPoints: Math.max(returnPoints, startPoints),
    uma,
    redFives: s.redFives === 0 || s.redFives === 3 ? s.redFives : d.redFives,
    openTanyao: bool(s.openTanyao, d.openTanyao),
    kiriage: bool(s.kiriage, d.kiriage),
    kazoe: bool(s.kazoe, d.kazoe),
    multiYakuman: bool(s.multiYakuman, d.multiYakuman),
    doubleYakuman: bool(s.doubleYakuman, d.doubleYakuman),
    multiWin: s.multiWin === "first" ? "first" : "all",
    abortiveDraws: bool(s.abortiveDraws, d.abortiveDraws),
    nagashi: bool(s.nagashi, d.nagashi),
    bust: bool(s.bust, d.bust),
    agariyame: bool(s.agariyame, d.agariyame),
    westRound: bool(s.westRound, d.westRound),
  };
}
