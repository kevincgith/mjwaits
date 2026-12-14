// JP style (日麻 / 立直) as a StyleEngine: 13 tiles, 役 / 飜 / 符, points
// from 25000, a match of East and South rounds (docs/jp-rules.md). The
// pieces live in jpShape.ts (hand shape), jpScoring.ts (役, 飜, 符),
// jpMoney.ts (points and who pays) and jpAim.ts (the bots' plans); this
// joins them up for the registry.

import type { StyleEngine } from "./types";
import { STYLE_LABEL, STYLE_SHAPE } from "./style";
import { isJpComplete, jpShanten, jpSpecialDistances, jpWaits } from "./jpShape";
import { DEFAULT_JP_CONTEXT, JP_EXTRA, JP_LIMIT_NAME, JP_YAKU_BY_ID, jpBasicPoints, scoreJpHand, type JpContext } from "./jpScoring";
import { DEFAULT_JP_RULES, jpRulesOf, type JpRules } from "./jpRules";
import { jpChombo, jpDrawPayments, jpFinalStandings, jpNagashiPayments, jpPao, jpWinPayments } from "./jpMoney";
import { jpAimShanten } from "./jpAim";

export type JpSituationExtra = Omit<JpContext, "seatWind" | "roundWind" | "selfDraw" | "winningTile">;

const { seatWind: _sw, roundWind: _rw, selfDraw: _sd, winningTile: _wt, ...DEFAULT_EXTRA } = DEFAULT_JP_CONTEXT;

/** A yakuman's 基本点 (what 包 answers for). */
const YAKUMAN_BASIC = 8000;

export const JP_ENGINE: StyleEngine<JpRules, JpSituationExtra> = {
  id: "jp",
  builtIn: false,
  label: STYLE_LABEL.jp,
  shape: STYLE_SHAPE.jp,
  defaultRules: DEFAULT_JP_RULES,
  rulesOf: jpRulesOf,
  defaultSituation: DEFAULT_EXTRA,

  isComplete: (tiles, meldsNeeded) => isJpComplete(tiles, meldsNeeded),
  waits: (tiles, meldsNeeded) => jpWaits(tiles, meldsNeeded),
  shanten: (tiles, meldsNeeded) => jpShanten(tiles, meldsNeeded),
  longShots: (tiles) => jpSpecialDistances(tiles),
  aimShanten: jpAimShanten,

  // One 役; dora alone are no win.
  minWin: () => 1,
  maxWin: () => null,
  bigWin: 6, // 跳満 - a 清一色
  bonusValue: () => 0,

  score(hand, situation, rules) {
    const r = scoreJpHand(hand, situation, rules);
    if (!r) return null;
    // (13 a yakuman for a real one; a counted 役滿 (數え) keeps its own han, so
    // the total adds up the lines above it - the Ledger hand-off caps it at 13.)
    const realYakuman = r.lines.some((l) => JP_YAKU_BY_ID.get(l.id as never)?.yakuman);
    return {
      total: r.yakuman && realYakuman ? 13 * r.yakuman : r.han,
      limit: r.limit !== null,
      // (Several yakuman: 雙倍役滿, 三倍役滿...)
      ...(r.limit ? { limitName: r.yakuman >= 2 ? `${["", "", "雙", "三", "四", "五", "六"][Math.min(r.yakuman, 6)]}倍役滿` : JP_LIMIT_NAME[r.limit].zh } : {}),
      isWin: r.isWin,
      ...(r.isWin ? {} : { notWinReason: "No yaku - a win needs at least 1 han" }),
      ...(r.bestWait ? { note: "Read on its best wait - long-press the winning tile to score the wait it really had" } : {}),
      lines: r.lines.map((l) => {
        const y = JP_YAKU_BY_ID.get(l.id as never);
        const name = y ?? JP_EXTRA[l.id as keyof typeof JP_EXTRA];
        return { id: l.id, zh: name.zh, en: name.en, count: l.count ?? 1, ...(y?.yakuman ? { value: "limit" as const, limitValue: l.han } : { value: l.han }) };
      }),
      fu: r.fu,
      points: r.basic,
      selfDraw: situation.selfDraw,
      dealer: situation.seatWind === 1,
    };
  },

  // 嶺上 on a kong's replacement; 天和 the dealer's deal (no kong first); 地和
  // a non-dealer's first draw with no call yet (人和 isn't played).
  playSituation: (f) => ({
    ...DEFAULT_EXTRA,
    riichi: f.riichi ?? "none",
    ippatsu: !!f.ippatsu && (f.riichi ?? "none") !== "none",
    kongDraw: f.selfDraw && f.kongDraw > 0,
    robKong: f.robKong,
    lastTile: f.lastTile,
    heavenly: f.heavenly === "heaven" && !f.dealerOpeningKong ? "heaven" : f.selfDraw && f.heavenly === "man" && f.noCallsYet ? "earth" : "none",
    doraIndicators: f.doraIndicators ?? [],
    uraIndicators: f.uraIndicators ?? [],
    red: f.red ?? 0,
  }),

  // A win: its 基本点 (or, keyed in by 飜 alone, 30符's), the 本場 and sticks
  // to this winner, and 包 for a 大三元 / 大四喜 (half off a discard).
  payments: (win, rules, seats) => {
    const basic = win.points ?? jpBasicPoints(Math.max(0, win.value), 30, win.value >= 13 && !rules.kazoe ? Math.floor(win.value / 13) : 0, rules).basic;
    return jpWinPayments(
      {
        winner: win.winner,
        discarder: win.discarder,
        dealer: win.dealer ?? -1,
        basic,
        honba: win.honba ?? 0,
        sticks: win.sticks ?? 0,
        // 包 answers for the whole hand, any other yakuman with it included
        // (Tenhou: 複合役満を含む得点). At least a yakuman's worth.
        pao: win.bao != null ? { seat: win.bao, basic: Math.max(basic, YAKUMAN_BASIC) } : null,
      },
      seats
    );
  },

  play: (rules) => ({
    bonusTiles: false,
    riichi: true,
    swap: false,
    passedWinBar: "furiten",
    // The 王牌's four 嶺上牌 (its ten dora / ura indicators are set aside too: `dora`).
    deadWall: 4,
    tableBonuses: false,
    luck: false,
    multiWin: rules.multiWin === "all",
    // At a 流局 the dealer stays when tenpai (the match decides: see `match`).
    winKeepsDealer: true,
    // (No 搶槓 of a concealed kong, 国士無双 included - Tenhou: 他家が暗槓した牌
    // では国士無双はあがれない. Mahjong Soul allows it.)
    // No kong in the turn a 吃 / 碰 began.
    kongAfterClaim: false,
    callBack: "free",
    // (No 嗌錯: a call made stands.)
    takeBack: false,
    // (No 再諗過: a pass is final - a passed ロン is フリテン.)
    secondChance: false,
    // (A 暗槓 is declared with its tiles shown - which four are gone is no secret.)
    concealedKongShown: true,
    sidewaysCalls: true,
    kongBao: false,
    bonusWin: false,
    dora: 5,
    ...(rules.redFives ? { redFives: rules.redFives } : {}),
    riichiRules: { stick: 1000, closedOnly: true, minLive: 4, callsEndIppatsu: true, doubleNeedsNoCalls: true, kongKeepsWaits: true },
    baoOnDiscard: true,
    match: {
      startPoints: rules.startPoints,
      rounds: rules.rounds === "east" ? 1 : 2,
      bust: rules.bust,
      dealerStopsLast: rules.agariyame,
      ...(rules.westRound ? { extendTo: rules.returnPoints } : {}),
      tripleWinDraws: rules.multiWin === "all" && rules.abortiveDraws,
      nagashi: rules.nagashi,
      abortiveDraws: rules.abortiveDraws,
    },
  }),
  bao: jpPao,
  falseWin: (offender, _rules, seats, dealer) => jpChombo(offender, dealer ?? -1, seats),
  drawPayments: (tenpai) => jpDrawPayments(tenpai),
  nagashiPayments: (seats, dealer) => jpNagashiPayments(seats, dealer),
  standings: (points, firstDealer, sticks, rules) => jpFinalStandings(points, firstDealer, rules, sticks),
};
