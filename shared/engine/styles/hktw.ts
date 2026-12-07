// HKTW style (港式台牌) as a StyleEngine: a thin adapter over the engine the
// app was built on - mahjong.ts's 16-tile shapes, scoring.ts's 台 scorer
// with its TaiRules, and ledger.ts's money (base + 台 + 莊, 拉/踢), which
// stays there: HKTW has no `payments`. Its Scoring tab and 設定 sheet are
// the app's own, richer than this interface (see src/styles).

import { getWaits, isCompleteHand, shanten } from "../mahjong";
import { scoreParsedHand, valueOf, type BonusTile, type GameContext, type TaiRules, type Wind } from "../scoring";
import { normalizeRules } from "../taiRules";
import type { StyleEngine } from "./types";
import { STYLE_LABEL, STYLE_SHAPE } from "./style";

/** HKTW's situation beyond the shared one: everything else GameContext declares. */
export type HktwSituationExtra = Omit<GameContext, "seatWind" | "roundWind" | "selfDraw" | "winningTile" | "rules">;

const NONE: HktwSituationExtra = {
  riichi: "none",
  instantWin: false,
  eatRiichi: false,
  earlyWin: "none",
  multiWin: "none",
  heavenlyWin: "none",
  lastTileWin: "none",
  flowerDraw: 0,
  kongDraw: 0,
  robKong: 0,
  dealerStreak: 0,
  manualVisibleTripleWin: false,
  manualVisibleExhaustedMultiWait: false,
};

export const HKTW_ENGINE: StyleEngine<TaiRules, HktwSituationExtra> = {
  id: "hktw",
  builtIn: true,
  label: STYLE_LABEL.hktw,
  shape: STYLE_SHAPE.hktw,
  defaultRules: normalizeRules(undefined).rules,
  rulesOf: (saved) => normalizeRules(saved).rules,
  defaultSituation: NONE,

  isComplete: (tiles, meldsNeeded) => isCompleteHand(tiles, meldsNeeded),
  waits: (tiles, meldsNeeded) => getWaits(tiles, meldsNeeded),
  shanten: (tiles, meldsNeeded) => shanten(tiles, meldsNeeded),

  minWin: () => 1,
  maxWin: () => null,
  bigWin: 10,
  bonusValue: (bonus, seat, rules) => hktwBonusTai(bonus, seat, rules),

  score(hand, situation, rules) {
    let r;
    try {
      r = scoreParsedHand(hand, { ...situation, rules });
    } catch {
      return null;
    }
    const lines = [...r.matched, ...(r.second?.matched ?? [])].map((m) => ({
      id: m.pattern.id,
      zh: m.pattern.name,
      en: "",
      count: 1,
      value: m.tai,
    }));
    return { total: r.total, limit: false, isWin: true, lines };
  },

  // HKTW plays every tile (no 留底) - game.ts's DEAD_WALL_SIZE.
  // (一炮多響 is the table's own setting here.)
  play: () => ({ bonusTiles: true, riichi: true, swap: true, passedWinBar: "until-discard", deadWall: 0, tableBonuses: true, luck: true, kongBao: true, bonusWin: false }),
};

// 無花 / 正花 / 爛花 under these rules - what the flowers alone add, 台.
function hktwBonusTai(bonus: BonusTile[], seat: Wind, rules: TaiRules): number {
  const counts: Record<string, number> = {
    "no-flowers": bonus.length === 0 ? 1 : 0,
    "correct-flower": bonus.filter((b) => b.rank === seat).length,
    "wrong-flower": bonus.filter((b) => b.rank !== seat).length,
  };
  let tai = 0;
  for (const [id, n] of Object.entries(counts)) {
    const rule = rules.patterns[id];
    if (rule?.enabled) tai += valueOf(id, n, rule);
  }
  return tai;
}
