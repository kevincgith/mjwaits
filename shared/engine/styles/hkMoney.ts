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
// - 包自摸: a 自摸 the 包 seat answers for - it pays all three shares.
// Either way a discard win is worth 4× to the winner and a self-draw 6×.

import type { HkRules } from "./hkScoring";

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
