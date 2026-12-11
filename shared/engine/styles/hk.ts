// HK style (港式) as a StyleEngine: 13 tiles, 番, 起糊 / 爆棚, 半辣 / 半銃.
// The pieces live in hkShape.ts (hand shape), hkScoring.ts (番) and
// hkMoney.ts (points and who pays); this joins them up for the registry.

import type { StyleEngine } from "./types";
import { STYLE_LABEL, STYLE_SHAPE } from "./style";
import { hkShanten, hkSpecialDistances, hkWaits, isHkComplete } from "./hkShape";
import { DEFAULT_HK_RULES, HK_PATTERN_BY_ID, hkBonusFan, hkRulesOf, scoreHkHand, type HkContext, type HkRules } from "./hkScoring";
import { hkBao, hkFalseWin, hkPayments } from "./hkMoney";
import { hkAimShanten } from "./hkAim";

export type HkSituationExtra = Pick<HkContext, "kongDraw" | "kongOnKong" | "lastTile" | "robKong" | "heavenly" | "flowerWin">;

const shapeRules = (r: HkRules) => ({ sevenPairs: r.sevenPairs });

export const HK_ENGINE: StyleEngine<HkRules, HkSituationExtra> = {
  id: "hk",
  builtIn: false,
  label: STYLE_LABEL.hk,
  shape: STYLE_SHAPE.hk,
  defaultRules: DEFAULT_HK_RULES,
  rulesOf: hkRulesOf,
  defaultSituation: { kongDraw: false, kongOnKong: false, lastTile: false, robKong: false, heavenly: "none", flowerWin: false },

  isComplete: (tiles, meldsNeeded, rules) => isHkComplete(tiles, meldsNeeded, shapeRules(rules)),
  waits: (tiles, meldsNeeded, rules) => hkWaits(tiles, meldsNeeded, shapeRules(rules)),
  shanten: (tiles, meldsNeeded, rules) => hkShanten(tiles, meldsNeeded, shapeRules(rules)),
  longShots: (tiles, rules) => hkSpecialDistances(tiles, shapeRules(rules)),
  aimShanten: hkAimShanten,

  minWin: (rules) => Math.max(0, rules.minFan),
  maxWin: (rules) => rules.limitFan,
  bigWin: 7, // 清一色
  bonusValue: (bonus, seat, rules) => hkBonusFan(bonus, seat, rules),

  score(hand, situation, rules) {
    const r = scoreHkHand(hand, situation, rules);
    if (!r) return null;
    return {
      total: r.fan,
      limit: r.limit,
      isWin: !r.belowMinimum,
      ...(r.belowMinimum ? { notWinReason: `未夠番 · ${rules.minFan}番起糊` } : {}),
      lines: r.matched.map((m) => {
        const p = HK_PATTERN_BY_ID.get(m.id)!;
        return { id: m.id, zh: p.zh, en: p.en, count: m.count, value: m.fan };
      }),
    };
  },

  // 槓上開花 on any kong's replacement; 天糊 the dealer's opening hand; 地糊
  // off the dealer's first discard or on a non-dealer's first draw (a
  // 人糊 off a later discard is no special hand here).
  playSituation: (f) => ({
    // 槓上 (HKMA): a flower drawn since the kong makes it a plain 自摸.
    kongDraw: f.selfDraw && f.kongRun > 0,
    kongOnKong: f.selfDraw && f.kongRun > 1,
    // 海底撈月: 自摸 on the wall's last tile (HKMA 1.11) - not a discard after it.
    lastTile: f.selfDraw && f.lastTile,
    robKong: f.robKong,
    // HKMA: 天糊 the dealer's deal, 地糊 off the dealer's first discard - neither
    // after the dealer's concealed kong; a non-dealer's first-draw 自摸 is no 地糊.
    heavenly: f.dealerOpeningKong ? "none" : f.heavenly === "heaven" ? "heaven" : f.heavenly === "earth" ? "earth" : "none",
    flowerWin: f.bonusWin,
  }),

  // 爆棚: a total over the limit (a Ledger hand added up by hand) pays the limit.
  payments: (win, rules, seats) =>
    hkPayments({ winner: win.winner, fan: Math.min(win.value, rules.limitFan), discarder: win.discarder, bao: win.bao ?? null }, rules, seats),

  play: (rules) => ({
    bonusTiles: rules.flowers,
    riichi: false,
    swap: false,
    // 蘇州過後無艇搭 (HKMA): a passed-up win bars that tile till the next draw.
    passedWinBar: "same-tile",
    deadWall: 0,
    tableBonuses: false,
    luck: false,
    multiWin: rules.multiWin === "all",
    // HKMA: 流局時莊家不會連莊.
    drawKeepsDealer: false,
    winKeepsDealer: rules.dealerStays,
    // HKMA: 暗槓不可以搶槓, 十三么除外.
    concealedKongRobbedBy: "thirteen-orphans",
    // HKMA: 上/碰了牌後不能開槓.
    kongAfterClaim: false,
    // HKMA: a passed-up pung's 跟張, or the tile you just threw, may be
    // called - unless the call would make its thrower answer for 包.
    callBack: "unless-bao",
    // HK is an open, pushing game: in self-play bots at well under half
    // their HKTW caution, and slower to fold, won clearly more off bots
    // playing as tuned for HKTW (and far fewer hands ran dry).
    botLean: { caution: 0.45, foldAt: 1.4 },
    kongBao: false,
    // HKMA rule 14: 槓後自摸不用包 - no 十二章包 / 大三元包 on a 槓上自摸.
    baoOnKongDraw: false,
    bonusWin: rules.flowers,
  }),
  bao: hkBao,
  falseWin: hkFalseWin,
};
