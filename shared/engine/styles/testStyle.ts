// TESTS ONLY - never registered in the app. 測試 (zz): a third style as unlike
// HKTW and HK as can be - 10 tiles (3 sets + a pair), no flowers (unless its
// rules bring them in: bonus tiles replaced beside a dead wall), a 14-tile
// dead wall, scored in 點, flat money, no 包, no special hands, no UI of its
// own. A test file calls registerTestStyle() before it lists STYLES, and then
// every per-style check runs on it too: a place where "not HKTW" quietly
// means "HK" fails there.

import type { StyleEngine } from "./types";
import { STYLES, STYLE_LABEL, STYLE_SHAPE, type MjStyle, type StyleLabel, type StyleShape } from "./style";
import { STYLE_ENGINES } from "./index";
import { getWaits, isCompleteHand, shanten } from "../mahjong";

export const TEST_STYLE = "zz" as MjStyle;

interface ZzRules {
  minPoints: number;
  maxPoints: number;
  /** Flowers and seasons in play (worth nothing; replaced from the wall's end). */
  flowers: boolean;
}

const DEFAULT_ZZ_RULES: ZzRules = { minPoints: 2, maxPoints: 8, flowers: false };
const ZZ_SHAPE: StyleShape = { melds: 3, handSize: 10, completeSize: 11 };
const ZZ_LABEL: StyleLabel = { zh: "測試", en: "ZZ", name: "測試", fullName: "測試牌", unit: "點", limit: "滿點" };

const zzRulesOf = (saved: unknown): ZzRules => {
  const s = (saved && typeof saved === "object" ? saved : {}) as Partial<ZzRules>;
  const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return { minPoints: n(s.minPoints, DEFAULT_ZZ_RULES.minPoints), maxPoints: n(s.maxPoints, DEFAULT_ZZ_RULES.maxPoints), flowers: s.flowers === true };
};

const ZZ_ENGINE: StyleEngine<ZzRules, object> = {
  id: TEST_STYLE,
  builtIn: false,
  label: ZZ_LABEL,
  shape: ZZ_SHAPE,
  defaultRules: DEFAULT_ZZ_RULES,
  rulesOf: zzRulesOf,
  defaultSituation: {},

  isComplete: (tiles, melds) => isCompleteHand(tiles, melds),
  waits: (tiles, melds) => getWaits(tiles, melds),
  shanten: (tiles, melds) => shanten(tiles, melds),
  longShots: () => ({ orphans: Infinity, pairs: Infinity }),
  // Its base, and 門清 while nothing's called: past that, a step back.
  aimShanten: (v, least) => shanten(v.tiles, ZZ_SHAPE.melds - v.melds.length) + (1 + (v.melds.every((m) => m.concealed) ? 1 : 0) >= least ? 0 : 1),

  minWin: (r) => r.minPoints,
  maxWin: (r) => r.maxPoints,
  bigWin: 6,
  bonusValue: () => 0,

  score(hand, situation, rules) {
    const melds = ZZ_SHAPE.melds - hand.declaredMelds.length;
    if (!isCompleteHand(hand.freeTiles, melds)) return null;
    const lines = [{ id: "base", zh: "底", en: "Base", count: 1, value: 1 }];
    if (situation.selfDraw) lines.push({ id: "self-draw", zh: "自摸", en: "Self-draw", count: 1, value: 1 });
    if (hand.declaredMelds.length === 0) lines.push({ id: "concealed", zh: "門清", en: "Concealed", count: 1, value: 1 });
    const honors = hand.freeTiles.filter((t) => t.suit === "z").length;
    if (honors >= 3) lines.push({ id: "honors", zh: "字", en: "Honours", count: 1, value: 2 });
    const total = Math.min(rules.maxPoints, lines.reduce((a, l) => a + l.value, 0));
    const isWin = total >= rules.minPoints;
    return { total, limit: total >= rules.maxPoints, isWin, ...(isWin ? {} : { notWinReason: `未夠點 · ${rules.minPoints}點起` }), lines };
  },

  playSituation: () => ({}),

  // Flat: a self-draw is the value from each; the discarder alone pays 3×.
  payments(win, rules, seats) {
    const v = Math.min(win.value, rules.maxPoints);
    const out = Array<number>(seats).fill(0);
    for (let s = 0; s < seats; s++) {
      if (s === win.winner) continue;
      const pays = win.discarder === null ? v : s === win.discarder ? 3 * v : 0;
      // A 包 (the Ledger can still mark one) covers the whole 自摸.
      const payer = win.discarder === null && win.bao != null && win.bao !== win.winner ? win.bao : s;
      out[payer] -= pays;
      out[win.winner] += pays;
    }
    return out;
  },

  play: (rules) => ({
    bonusTiles: rules.flowers,
    riichi: false,
    swap: false,
    passedWinBar: "none",
    deadWall: 14,
    tableBonuses: false,
    luck: false,
    multiWin: true,
    drawKeepsDealer: true,
    kongBao: false,
    bonusWin: false,
  }),
  bao: () => null,
  falseWin: (offender, _rules, seats) => Array.from({ length: seats }, (_, s) => (s === offender ? -5 * (seats - 1) : 5)),
};

/** Adds 測試 to the registry for this test file (each file runs alone). */
export function registerTestStyle(): MjStyle {
  if (!STYLES.includes(TEST_STYLE)) (STYLES as MjStyle[]).push(TEST_STYLE);
  (STYLE_SHAPE as Record<string, StyleShape>)[TEST_STYLE] = ZZ_SHAPE;
  (STYLE_LABEL as Record<string, StyleLabel>)[TEST_STYLE] = ZZ_LABEL;
  (STYLE_ENGINES as Record<string, unknown>)[TEST_STYLE] = ZZ_ENGINE;
  return TEST_STYLE;
}
