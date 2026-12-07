// What an HK (港式) win pays, from its 番 and the table's options
// (docs/hk-rules.md §4). Pure: the ledger keeps the log and the totals.
//
// Points for the 番 (the scale):
// - 半辣 (half): doubles up to 4番, then grows by half steps -
//   1 2 4 8 | 12 16 24 32 48 64 …
// - 全辣 (full): doubles every 番 - 1 2 4 8 16 32 64 128 256 512 …
//
// Who pays, in units of those points:
// - 自摸: each of the other three pays 2×.
// - Off a discard, 半銃: the discarder pays 2×, the other two pay 1× each.
// - Off a discard, 全銃: the discarder pays it all, 4×.
// - 包: a 自摸 the 包 seat answers for - it pays all three shares (see hkBao).
// Either way a discard win is worth 4× to the winner and a self-draw 6×.

import type { HkRules } from "./hkScoring";
import type { Bao, BaoMeld } from "./types";

/** Points for a hand of `fan` 番 (0 or less: the 1番 rate). */
export function hkPoints(fan: number, scale: HkRules["payScale"]): number {
  const f = Math.max(1, Math.floor(fan));
  if (scale === "full" || f <= 4) return 2 ** (f - 1);
  const steps = f - 4;
  return 8 * 2 ** Math.floor(steps / 2) * (steps % 2 ? 1.5 : 1);
}

export interface HkWin {
  winner: number;
  fan: number;
  /** The seat that threw the winning tile; null for 自摸. */
  discarder: number | null;
  /** 包自摸: on a 自摸, this seat pays all three shares. */
  bao?: number | null;
}

/**
 * Each seat's change for one win (winner up, payers down; sums to 0).
 * `seats` is the table's size (4).
 */
export function hkPayments(win: HkWin, rules: Pick<HkRules, "payScale" | "discardPays">, seats = 4): number[] {
  const p = hkPoints(win.fan, rules.payScale);
  const out = Array<number>(seats).fill(0);
  for (let s = 0; s < seats; s++) {
    if (s === win.winner) continue;
    let pays: number;
    if (win.discarder === null) pays = 2 * p;
    else if (rules.discardPays === "full") pays = s === win.discarder ? 4 * p : 0;
    else pays = s === win.discarder ? 2 * p : p;
    // 包自摸: one seat takes everyone's share.
    const payer = win.discarder === null && win.bao != null && win.bao !== win.winner ? win.bao : s;
    out[payer] -= pays;
    out[win.winner] += pays;
  }
  return out;
}

/**
 * 包 (HKMA rules): who pays a 自摸 alone, read off the winner's melds in the
 * order they were made. Only a 自摸 - off a discard its discarder pays.
 * - 十二章包: whoever gave the fourth shown set (a 上, 碰 or 槓 off them) pays.
 * - 大三元包: whoever gave the third dragon set pays.
 * A concealed kong as that set: no one. 包後不包先: with both, the one made
 * later. No 包 for a 自摸 off a kong's replacement (槓後自摸不用包).
 */
export function hkBao(melds: readonly BaoMeld[]): Bao | null {
  const found: { at: number; seat: number | null; rule: string }[] = [];
  if (melds.length >= 4) found.push({ at: 3, seat: melds[3].from, rule: "十二章包" });
  const dragons = melds.flatMap((m, at) => (m.kind !== "run" && m.tiles[0]?.suit === "z" && m.tiles[0].rank >= 5 ? [at] : []));
  if (dragons.length >= 3) found.push({ at: dragons[2], seat: melds[dragons[2]].from, rule: "大三元包" });
  // (A concealed kong as the set makes no 包, so an earlier one stands.)
  const made = found.filter((f): f is { at: number; seat: number; rule: string } => f.seat !== null);
  if (!made.length) return null;
  const last = made.reduce((a, b) => (b.at >= a.at ? b : a));
  return { seat: last.seat, rule: last.rule };
}

/**
 * 詐糊 (HKMA): the false winner loses what a limit hand off their discard
 * would cost them; the hand is then played again with the same dealer.
 * The rulebook gives that to no one (a tournament's points); a table's
 * money has to balance, so here it's shared out among the other three.
 */
export function hkFalseWin(offender: number, rules: Pick<HkRules, "payScale" | "discardPays" | "limitFan">, seats = 4): number[] {
  const other = (offender + 1) % seats;
  const cost = -hkPayments({ winner: other, fan: rules.limitFan, discarder: offender }, rules, seats)[offender];
  const out = Array<number>(seats).fill(0);
  const others = Array.from({ length: seats - 1 }, (_, i) => (offender + 1 + i) % seats);
  const each = Math.floor(cost / others.length);
  let left = cost - each * others.length;
  for (const s of others) {
    const share = each + (left > 0 ? 1 : 0);
    if (left > 0) left--;
    out[s] += share;
    out[offender] -= share;
  }
  return out;
}
