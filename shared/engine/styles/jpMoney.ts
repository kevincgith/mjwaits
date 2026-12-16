// JP style (日麻) points: who pays what for a win, a 流局's tenpai, a chombo,
// and the game's final ウマ / オカ. docs/jp-rules.md §4.
//
// Everything is in points (25000 each at the start); each payment is
// rounded up to 100 on its own, as a JP table pays.

import type { Bao, BaoMeld, StyleScore } from "./types";
import { DEFAULT_JP_RULES, type JpRules } from "./jpRules";

const up100 = (n: number) => Math.ceil(n / 100) * 100;

/** 1000 a 立直 stick; 300 a 本場 on a win. */
export const RIICHI_STICK = 1000;
export const HONBA_POINTS = 300;
/** A 流局's tenpai payments, in all. */
export const NOTEN_TOTAL = 3000;

export interface JpWin {
  winner: number;
  /** The seat that threw the winning tile (or added the robbed kong); null for a ツモ. */
  discarder: number | null;
  dealer: number;
  /** 基本点 (jpBasicPoints). */
  basic: number;
  /** 本場 on the table (paid to this winner: at a ダブロン, give the others 0). */
  honba: number;
  /** 立直 sticks on the table, this one's own included (likewise). */
  sticks: number;
  /**
   * 包 (責任払い): the seat responsible for a 大三元 / 大四喜, and the 基本点
   * they answer for (JP_ENGINE: the whole hand, as Tenhou). On a ツモ they pay
   * it all; on another's ロン they and the discarder pay half each; and they
   * pay the 本場. Any 基本点 past it is paid as usual.
   */
  pao?: { seat: number; basic: number } | null;
}

// Plain payments (no 本場, sticks or 包) for `basic` points.
function plain(basic: number, winner: number, dealer: number, discarder: number | null, seats: number): number[] {
  const out = Array<number>(seats).fill(0);
  if (basic <= 0) return out;
  const pay = (from: number, n: number) => {
    out[from] -= n;
    out[winner] += n;
  };
  if (discarder !== null) {
    pay(discarder, up100(basic * (winner === dealer ? 6 : 4)));
    return out;
  }
  for (let s = 0; s < seats; s++) {
    if (s === winner) continue;
    pay(s, up100(basic * (winner === dealer || s === dealer ? 2 : 1)));
  }
  return out;
}

/** Each seat's change for one win (sums to 0). */
export function jpWinPayments(win: JpWin, seats = 4): number[] {
  const { winner, discarder, dealer } = win;
  const pao = win.pao && win.pao.seat !== winner ? win.pao : null;
  const paoBasic = pao ? Math.min(pao.basic, win.basic) : 0;
  const out = plain(win.basic - paoBasic, winner, dealer, discarder, seats);
  const move = (from: number, n: number) => {
    out[from] -= n;
    out[winner] += n;
  };
  if (pao && paoBasic > 0) {
    // What the responsible yakuman would pay off a discard.
    const ron = up100(paoBasic * (winner === dealer ? 6 : 4));
    if (discarder === null) move(pao.seat, ron);
    else if (discarder === pao.seat) move(pao.seat, ron);
    else {
      const half = up100(ron / 2);
      move(pao.seat, half);
      move(discarder, ron - half);
    }
  }
  // 本場: 300 off a discard (from the discarder), 100 from each on a ツモ -
  // under 包 the responsible player pays them all, ロン or ツモ (Tenhou:
  // 積み棒は包).
  if (win.honba > 0) {
    if (pao && paoBasic > 0) move(pao.seat, HONBA_POINTS * win.honba);
    else if (discarder !== null) move(discarder, HONBA_POINTS * win.honba);
    else for (let s = 0; s < seats; s++) if (s !== winner) move(s, (HONBA_POINTS / (seats - 1)) * win.honba);
  }
  // The sticks come off the table, not a player: the winner just gains them.
  out[winner] += RIICHI_STICK * win.sticks;
  return out;
}

/**
 * A 流局's tenpai payments (sums to 0): 3000 from the noten players to the
 * tenpai ones, split evenly; nothing when all or none are tenpai.
 */
export function jpDrawPayments(tenpai: boolean[]): number[] {
  const ready = tenpai.filter(Boolean).length;
  const out = tenpai.map(() => 0);
  if (ready === 0 || ready === tenpai.length) return out;
  const gain = NOTEN_TOTAL / ready;
  const loss = NOTEN_TOTAL / (tenpai.length - ready);
  return tenpai.map((t) => (t ? gain : -loss));
}

/** 流し満貫: paid as a ツモ mangan by each seat that made one (sums to 0). */
export function jpNagashiPayments(seats: number[], dealer: number, players = 4): number[] {
  const out = Array<number>(players).fill(0);
  for (const s of seats) plain(2000, s, dealer, null, players).forEach((d, i) => (out[i] += d));
  return out;
}

/** 錯和 (a false win): the offender pays a mangan as if the others had ツモ'd it - 4000 each from the dealer, else 2000 / 4000 (sums to 0). */
export function jpChombo(offender: number, dealer: number, seats = 4): number[] {
  const out = Array<number>(seats).fill(0);
  for (let s = 0; s < seats; s++) {
    if (s === offender) continue;
    const n = offender === dealer || s === dealer ? 4000 : 2000;
    out[s] += n;
    out[offender] -= n;
  }
  return out;
}

/**
 * 包 (責任払い): the seat that gave a 大三元's third dragon set or a
 * 大四喜's fourth wind set, by the winner's melds in the order they were
 * made; null when there's none (a concealed set doesn't count). With the
 * hand's `score`, only for a yakuman it was scored with (one yakuman at a
 * table that doesn't add them up: see jpScoring's settle).
 */
export function jpPao(melds: readonly BaoMeld[], score?: StyleScore | null): Bao | null {
  const sets = melds.filter((m) => m.kind !== "run" && m.tiles[0]?.suit === "z");
  const dragons = sets.filter((m) => m.tiles[0].rank >= 5);
  const winds = sets.filter((m) => m.tiles[0].rank <= 4);
  // The later of the two, if both.
  const found: { at: number; bao: Bao }[] = [];
  const scored = (id: string) => !score || score.lines.some((l) => l.id === id);
  if (dragons.length === 3 && dragons[2].from !== null && !dragons[2].concealed && scored("daisangen")) found.push({ at: melds.indexOf(dragons[2]), bao: { seat: dragons[2].from, rule: "大三元包" } });
  if (winds.length === 4 && winds[3].from !== null && !winds[3].concealed && scored("daisuushii")) found.push({ at: melds.indexOf(winds[3]), bao: { seat: winds[3].from, rule: "大四喜包" } });
  return found.length ? found.reduce((a, b) => (b.at > a.at ? b : a)).bao : null;
}

export interface JpStanding {
  seat: number;
  points: number;
  /** 1..4. */
  place: number;
  /** The final score in thousands: (points - return) / 1000 + ウマ, plus オカ for the top. */
  score: number;
}

/**
 * The game's final standings. `firstDealer` breaks ties: the seat nearer it
 * (in turn order) places higher. `leftoverSticks` (riichi sticks still on the
 * table) go to the top player first.
 */
export function jpFinalStandings(points: number[], firstDealer: number, rules: JpRules = DEFAULT_JP_RULES, leftoverSticks = 0): JpStanding[] {
  const n = points.length;
  const order = points
    .map((p, seat) => ({ seat, p, near: (seat - firstDealer + n) % n }))
    .sort((a, b) => b.p - a.p || a.near - b.near);
  const totals = points.slice();
  totals[order[0].seat] += RIICHI_STICK * leftoverSticks;
  const oka = ((rules.returnPoints - rules.startPoints) * n) / 1000;
  return order.map(({ seat }, i) => {
    const base = (totals[seat] - rules.returnPoints) / 1000;
    const score = Math.round((base + rules.uma[i] + (i === 0 ? oka : 0)) * 10) / 10;
    return { seat, points: totals[seat], place: i + 1, score };
  });
}
