// A Play table's hands as a Scores-tab game: the same ScoreGame the Scores
// tab keeps (ledger.ts), so everything it shows - the standings, 胡·摸·銃,
// the 拉 / 踢 in play, every hand, the trend, each player's stats - works for
// a game against bots or at an online table too.
//
// (反雪 and the dealer's 莊 on another's 自摸 ride on the win event itself.)
// Play already settles the way the ledger does (settleWins is previewWin
// with 底 / 莊 / 連莊 off - its tai count them), so a hand is just its winners'
// tai and who paid; the table's bonuses (flowers, dice, 暗槓, 追, 嗌錯) are
// 特別獎罰, and 投降 is 投降. playEvents reads them off one step of the game,
// before -> after, so whoever runs the game - this phone, or the server -
// keeps the record as it goes.

import { gameStyle, leastWin, PLAY_LAH_SETTINGS, SEATS, type GameState, type TableBonus, type TableStyle } from "./game";
import type { ScoreEvent, ScoreGame, ScoreSettings } from "./ledger";
import { DEFAULT_STYLE } from "./styles/index";
import { winScoreView } from "./view";

// The Scores tab's settings for a Play game: what Play settles by (no 反雪,
// no Jackpot; the dealer keeps the deal on a 流局, as at the table).
export const PLAY_SCORE_SETTINGS: ScoreSettings = { ...PLAY_LAH_SETTINGS, fanXue: false, jackpot: false, drawKeepsDealer: true };

// Each name once: a second "Casual" becomes "Casual 2" (or "Casual 3", if
// there's a "Casual 2" already).
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((n) => {
    let name = n;
    for (let k = 2; used.has(name); k++) name = `${n} ${k}`;
    used.add(name);
    return name;
  });
}

// `table`: the game's style (HK…) - the record pays by its engine, as the
// table does. Absent: HKTW.
export function newPlayLedger(seats: string[], firstDealer: number, now = Date.now(), id = `play-${now}`, table?: TableStyle): ScoreGame {
  const style = gameStyle(table);
  return {
    id,
    startedAt: now,
    seats: uniqueNames(seats),
    firstDealer,
    settings: PLAY_SCORE_SETTINGS,
    events: [],
    updatedAt: now,
    ...(style !== DEFAULT_STYLE ? { style, ...(table?.styleRules !== undefined ? { styleRules: table.styleRules as ScoreGame["styleRules"] } : {}) } : {}),
  };
}

// One payment pattern, as 特別獎罰: `seat` collects from (or pays) each of
// the others, or just one (`other`).
function bonusEvents(seat: number, deltas: number[], name: string, at: number): ScoreEvent[] {
  const others = [0, 1, 2, 3].filter((i) => i !== seat);
  const paying = others.filter((i) => deltas[i] !== 0);
  if (paying.length === 0) return [];
  const label = { name };
  if (paying.length === 1) {
    const other = paying[0];
    const amount = Math.abs(deltas[other]);
    return [{ t: "bonus", at, seat, amount, kind: deltas[seat] > 0 ? "獎" : "罰", other, ...label }];
  }
  // From (or to) each: one event if they're all the same, else one each.
  if (paying.length === 3 && paying.every((i) => deltas[i] === deltas[paying[0]]))
    return [{ t: "bonus", at, seat, amount: Math.abs(deltas[paying[0]]), kind: deltas[seat] > 0 ? "獎" : "罰", ...label }];
  return paying.map((other) => ({ t: "bonus", at, seat, amount: Math.abs(deltas[other]), kind: deltas[other] < 0 ? "獎" : "罰", other, ...label }) as ScoreEvent);
}

// (A リーチ stick goes on the table: into the pot, which a win takes.)
const bonusOf = (b: TableBonus, at: number, seats: string[]): ScoreEvent[] =>
  b.name === "立直" ? [{ t: "jackpotIn", at, shares: [{ player: seats[b.seat], amount: -b.deltas[b.seat] }] }] : bonusEvents(b.seat, b.deltas, b.name, at);
// A bonus taken back (嗌錯 hands back what the call earned): the same, the other way.
const reversed = (b: TableBonus, at: number) => bonusEvents(b.seat, b.deltas.map((d) => -d), `${b.name} 退`, at);

// Play's jackpot (獎池), a table setting: each draw everyone puts `perDraw`
// in the pot, and a 自摸 takes all of it (`pot`: what's in it before this
// step). Off (perDraw 0), a pot still there goes to the next 自摸 all the same.
export interface PlayJackpot {
  perDraw: number;
  pot: number;
}

// What changed in one step of a Play game, as Scores-tab entries. `seats`:
// the ledger's player names by seat (for 投降, which names them, and the
// jackpot). A step is one move, one claim resolved, a 投降, or the next
// deal - never more than a hand.
export function playEvents(before: GameState | null, after: GameState, seats: string[], at = Date.now(), jackpot?: PlayJackpot): ScoreEvent[] {
  const out: ScoreEvent[] = [];
  const newDeal = !before || (before.phase.kind === "over" && after.phase.kind !== "over");
  // Dice and the table's bonuses, as they come up.
  if (newDeal && after.diceBonus) out.push(...bonusEvents(after.dealer, after.diceBonus.deltas, after.diceBonus.name, at));
  // Past what the two have in common: a 嗌錯 can take bonuses back and add
  // its own at once, so the lists can differ at the same length.
  const was = newDeal ? [] : (before?.tableBonuses ?? []);
  const now = after.tableBonuses ?? [];
  const same = (a: TableBonus, b: TableBonus) => a.seat === b.seat && a.name === b.name && a.deltas.join() === b.deltas.join();
  let common = 0;
  while (common < was.length && common < now.length && same(was[common], now[common])) common++;
  for (const b of was.slice(common)) out.push(...reversed(b, at));
  for (const b of now.slice(common)) out.push(...bonusOf(b, at, seats));
  // A match started over (its last hand ended it): back to the first deal, no 本場.
  if (before?.phase.kind === "over" && before.phase.result.gameEnd && after.phase.kind !== "over") out.push({ t: "dealer", at, seat: after.dealer, streak: 0, resetRound: true, newMatch: true });
  // A hand's end.
  if (after.phase.kind === "over" && before?.phase.kind !== "over") {
    const r = after.phase.result;
    if (r.winner === null) {
      const tenpai = r.tenpai?.flatMap((t, seat) => (t ? [seat] : []));
      out.push({ t: "draw", at, ...(tenpai ? { tenpai } : {}), ...(r.nagashi?.length ? { nagashi: r.nagashi } : {}), ...(r.abortive ? { abortive: r.abortive } : {}) });
      if (jackpot && jackpot.perDraw > 0) out.push({ t: "jackpotIn", at, shares: seats.map((player) => ({ player, amount: jackpot.perDraw })) });
    } else {
      const winners = [{ winner: r.winner, score: r.score, styleScore: r.styleScore } as { winner: number; score: typeof r.score; styleScore?: typeof r.styleScore; bao?: number }, ...(r.alsoWon ?? [])].map((w) => {
        const view = winScoreView(w);
        // (Unscored: what the table paid it - the least win, 0 at HKTW's.)
        // (JP: the Ledger keys 13 飜 as 役滿, so - as the Scoring tab records it - a
        // 三倍滿 of 13+ counted 飜 goes in as 12, which pays the same, and a 數え役滿
        // (13+ 飜, no yakuman line) as 13, one 役滿 however many; else reopening the
        // entry would read 14 as a 役滿.)
        const st = w.styleScore;
        const tai =
          view && st?.limitName === "三倍滿"
            ? Math.min(view.total, 12)
            : view && st?.limitName === "役滿" && !st.lines.some((l) => l.value === "limit")
              ? Math.min(view.total, 13)
              : (view?.total ?? leastWin(after));
        return { seat: w.winner, tai, ...(view ? { patterns: view.patterns } : {}), ...(w.styleScore?.points !== undefined ? { points: w.styleScore.points } : {}), ...(w.bao !== undefined ? { bao: w.bao } : {}) };
      });
      // 莊 the dealer paid on top of another player's 自摸.
      const dealerExtra = (r.pairs ?? []).reduce((n, p) => n + p.dealer, 0);
      out.push({
        t: "win",
        at,
        winners,
        from: r.from,
        source: "scoring",
        ...(r.from === null && jackpot && jackpot.pot > 0 ? { jackpotTo: seats[r.winner] } : {}),
        // A match's リーチ sticks: to the first winner, off a discard too.
        ...(before?.match?.sticks ? { jackpotTo: seats[r.winner] } : {}),
        ...(dealerExtra ? { dealerExtra } : {}),
        ...(r.fanXue?.length ? { fanXuePaid: r.fanXue.map((f) => ({ from: seats[f.from], to: seats[f.to], amount: f.amount })) } : {}),
        ...(r.bao !== undefined ? { bao: r.bao } : {}),
      });
    }
    // The match over: the sticks left on the table to the top player.
    if (r.potTo) out.push({ t: "jackpot", at, shares: [{ player: seats[r.potTo.seat], amount: r.potTo.amount }] });
  }
  // 投降: a 拉 gone between hands - whether the next deal is in the same
  // step or not (a deal carries every 拉 over, so one that's gone was given up).
  if (before?.phase.kind === "over") {
    for (const l of before.lahs ?? [])
      if (!(after.lahs ?? []).some((x) => x.holder === l.holder && x.pulled === l.pulled))
        out.push({ t: "surrender", at, holder: seats[Number(l.holder)], pulled: seats[Number(l.pulled)] });
  }
  return out;
}

// A game already under way (a Play game saved before its record was kept):
// a record starting from these totals, carried over as 承上 between seat 0
// and each of the others.
export function carriedOver(seats: string[], dealer: number, totals: number[], now = Date.now(), table?: TableStyle): ScoreGame {
  const g = newPlayLedger(seats, dealer, now, undefined, table);
  for (let seat = 1; seat < SEATS; seat++)
    if (totals[seat]) g.events.push({ t: "bonus", at: now, seat, amount: Math.abs(totals[seat]), kind: totals[seat] > 0 ? "獎" : "罰", other: 0, name: "承上" });
  return g;
}
