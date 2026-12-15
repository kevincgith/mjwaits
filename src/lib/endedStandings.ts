import { matchSettleScores, matchStandings, type ReplayState } from "@mjwaits/shared/engine/ledger";

// A match style (JP) at its end, ranked as 戰況's 結帳 settles it: each seat's
// final scores (ウマ / オカ) summed over every finished match and the one in
// play - not the table's totals, which run on across matches, nor just the
// match in play (the Worker deals the next match as one ends, so a table
// ended a hand into it would rank on that one hand). `points` stays the
// match's own, a secondary figure: the one in play's, or the one just
// finished if the next has nothing played. Ties keep the match's order (to
// the seat nearer the first dealer). Null for other styles.
export function endedStandings(st: ReplayState): { seat: number; points: number; score: number }[] | null {
  const match = st.matchHands === 0 && st.lastMatch ? matchStandings({ ...st, totals: st.lastMatch, matchBase: undefined, pot: 0 }) : matchStandings(st);
  if (!match) return null;
  const settled = matchSettleScores(st);
  // Nothing settled yet (null, or {}): the match's own standings.
  if (!settled || !st.seats.some((p) => p in settled)) return match;
  const total = (seat: number) => settled[st.seats[seat]] ?? 0;
  return [...match].sort((a, b) => total(b.seat) - total(a.seat)).map((x) => ({ seat: x.seat, points: x.points, score: total(x.seat) }));
}
