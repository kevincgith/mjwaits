// Test-only: whole games at a table, played by a simple seeded player that
// knows nothing but the engine's own rules (legal moves, shanten), with the
// table's invariants checked on every step and a Play ledger kept alongside.
//
// The baseline tests (baseline.test.ts) snapshot what these games come to;
// the style checks (styleKit.test.ts) run them for every registered style.
// The player is deliberately not bots.ts: retuning the bots must not move the
// baseline - only a change to the rules or the money should.

import { seededRng } from "./bots";
import {
  applyTurnMove,
  botClaim,
  botTurnMove,
  canFlowerWin,
  canSelfDraw,
  claimOptions,
  dealHand,
  deadWallSize,
  playFeatures,
  forbiddenDiscards,
  handShanten,
  kongOptions,
  liveTilesLeft,
  meldsNeeded,
  nextHand,
  resolveClaims,
  riichiDiscards,
  riichiForcedDiscard,
  sameTile,
  surrender,
  surrenderable,
  swapGive,
  swapTake,
  takersAfter,
  tileCensus,
  SEATS,
  type Claim,
  type GameState,
  type TurnMove,
} from "./game";
import { DEFAULT_SETTINGS, enginePays, newGame as newLedgerGame, replay, withEvent, zhaHuDefaults, type ScoreEvent, type ScoreGame, type ScoreSettings } from "./ledger";
import { tileKey, type Tile } from "./mahjong";
import { newPlayLedger, playEvents } from "./playLedger";
import { engineFor, type MjStyle } from "./styles/index";
import { blindPicks, botGive, botSplit, checkTake, pileLeft, splitsFor, type SwapRules } from "./swap";
import type { FunLevel } from "./luck";

type Rng = () => number;

export interface TableOpts {
  style?: MjStyle;
  styleRules?: unknown;
  multiWin?: boolean;
  noFanXue?: boolean;
  noBaoZimo?: boolean;
  noSecondChance?: boolean;
  /** 換牌 on these rounds (the kit's player gives and takes at random, within the rules). */
  swapRules?: SwapRules;
  /** 神之手: seat 0 dealt and drawn lucky. */
  fun?: FunLevel;
  /** Each draw everyone puts this in the pot, and a 自摸 takes it (Play's jackpot). */
  jackpot?: number;
  hands: number;
  /** The deals (walls, dice) and the players' choices, each from its own stream. */
  seed: number;
  /** How often the player calls what it may (0-1); default 0.5. */
  appetite?: number;
  /** Play with the app's own bots (bots.ts) instead of the kit's player. */
  bots?: boolean;
}

export interface HandSummary {
  dealer: number;
  streak: number;
  round: number;
  moves: number;
  winner: number | null;
  from: number | null;
  also: number[];
  total: number | null;
  patterns: string[];
  deltas: number[];
  bao?: number;
  baoRule?: string;
  fanXue?: { from: number; to: number; amount: number }[];
  bonusWin?: true;
  robKong?: true;
  tableBonuses: number[];
  lahs: string[];
  surrendered: string[];
}

export interface TableRun {
  hands: HandSummary[];
  totals: number[];
  ledger: ScoreGame;
  final: GameState;
  /** How often each kind of move came up - to see what a run covered. */
  seen: Record<string, number>;
}

const add = (a: number[], b: readonly number[]) => b.forEach((d, i) => (a[i] += d));
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);

// ---- The player -------------------------------------------------------------

function pick<T>(r: Rng, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length)];
}

// The discard that leaves the hand closest to winning, ties broken at random.
function bestDiscard(s: GameState, seat: number, r: Rng): Tile {
  const p = s.players[seat];
  const banned = forbiddenDiscards(s);
  const seen = new Set<string>();
  let best: Tile[] = [];
  let bestSh = Infinity;
  for (const t of p.hand) {
    const k = tileKey(t);
    if (seen.has(k) || banned.some((b) => sameTile(b, t))) continue;
    seen.add(k);
    const i = p.hand.findIndex((h) => sameTile(h, t));
    const rest = [...p.hand.slice(0, i), ...p.hand.slice(i + 1)];
    const sh = handShanten(s, rest, meldsNeeded(p, s));
    if (sh < bestSh) [best, bestSh] = [[t], sh];
    else if (sh === bestSh) best.push(t);
  }
  return pick(r, best);
}

export function kitTurnMove(s: GameState, r: Rng, appetite = 0.5): TurnMove {
  if (s.phase.kind !== "turn") throw new Error("not a turn");
  const seat = s.phase.seat;
  const p = s.players[seat];
  if (s.phase.owed) return canFlowerWin(s, seat) && r() < 0.9 ? { kind: "flowerWin" } : { kind: "draw" };
  if (canFlowerWin(s, seat) && r() < 0.9) return { kind: "flowerWin" };
  // Now and then a win is passed up, to walk 過水 / the passed-win bars too.
  if (canSelfDraw(s, seat) && r() < 0.95) return { kind: "selfDraw" };
  if (p.riichi) {
    const forced = riichiForcedDiscard(s);
    if (forced) return { kind: "discard", tile: forced };
  }
  // (As every caller does: no kong with nothing left to replace it.)
  const kongs = liveTilesLeft(s) > 0 ? kongOptions(p, s.phase, s) : [];
  if (kongs.length && r() < appetite + 0.2) return pick(r, kongs);
  const tile = bestDiscard(s, seat, r);
  const riichi = riichiDiscards(s, seat).some((t) => sameTile(t, tile)) && r() < 0.5;
  return { kind: "discard", tile, ...(riichi ? { riichi: true } : {}) };
}

export function kitClaim(s: GameState, seat: number, r: Rng, appetite = 0.5): Claim | null {
  const opts = claimOptions(s, seat);
  if (!opts.length) return null;
  const win = opts.find((o) => o.kind === "win");
  if (win && r() < 0.95) return win;
  const calls = opts.filter((o) => o.kind !== "win");
  if (!calls.length || r() >= appetite) return null;
  return pick(r, calls);
}

// 換牌, one step: the next seat lays its pile down, or the taker takes. The
// kit's player gives any tiles and takes any split the rules allow; the
// app's bots (`bots`) give and take as they do at Play.
export function kitSwap(s: GameState, r: Rng, bots = false): GameState {
  const ph = s.phase;
  if (ph.kind !== "swap") throw new Error("not swapping");
  if (ph.stage === "give") {
    const seat = [0, 1, 2, 3].find((i) => !ph.piles[i])!;
    const hand = s.players[seat].hand;
    if (bots) return swapGive(s, seat, botGive(hand, ph.count, r), r);
    const at = hand.map((_, i) => i);
    for (let i = at.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [at[i], at[j]] = [at[j], at[i]];
    }
    return swapGive(s, seat, at.slice(0, ph.count).map((i) => hand[i]), r);
  }
  const sizes = ph.piles.map(pileLeft);
  const after = takersAfter(ph, s.dealer);
  const split = bots ? botSplit(sizes, ph.taker, after, ph.count, r) : pick(r, splitsFor(sizes, ph.taker, ph.count).filter((sp) => checkTake(sizes, ph.taker, after, ph.count, sp).ok));
  return swapTake(s, ph.taker, ph.piles.map((pile, g) => (pile ? blindPicks(pile, split[g], r) : [])));
}

// ---- The table ----------------------------------------------------------------

// The app's bots draw on Math.random: seeded for the call, so a run repeats.
function withRandom<T>(r: Rng, f: () => T): T {
  const real = Math.random;
  Math.random = r;
  try {
    return f();
  } finally {
    Math.random = real;
  }
}

function checkCensus(s: GameState, where: string) {
  const c = tileCensus(s);
  if (c.off.length || c.total !== (c.expected ?? c.total)) throw new Error(`${where}: tiles off - ${JSON.stringify(c.off.slice(0, 4))} (${c.total} of ${c.expected})`);
}

/**
 * Plays `opts.hands` hands. Throws on anything a table must never do: an
 * illegal move the engine let through, tiles gone missing, a hand that never
 * ends, payments that don't sum to zero, a ledger that disagrees with the table.
 */
export function playTable(opts: TableOpts): TableRun {
  // (神之手's lucky draws draw on Math.random: seeded, from a stream of its
  // own, so a run repeats.)
  return opts.fun ? withRandom(seededRng(opts.seed * 2 + 3), () => runTable(opts)) : runTable(opts);
}

function runTable(opts: TableOpts): TableRun {
  const deal = seededRng(opts.seed * 2 + 1);
  const choose = seededRng(opts.seed * 2 + 2);
  const appetite = opts.appetite ?? 0.5;
  const table = { style: opts.style, styleRules: opts.styleRules };
  let s = dealHand(
    { dealer: 0, roundWind: 1, dealerStreak: 0, multiWin: opts.multiWin, noFanXue: opts.noFanXue, noBaoZimo: opts.noBaoZimo, noSecondChance: opts.noSecondChance, swapRules: opts.swapRules, fun: opts.fun, ...table },
    undefined,
    deal
  );
  const seats = ["A", "B", "C", "D"];
  let at = 1;
  let ledger: ScoreGame = newPlayLedger(seats, s.dealer, 0, `kit-${opts.seed}`, s);
  const totals = [0, 0, 0, 0];
  // A match's リーチ sticks on the table.
  let pot = 0;
  const seen: Record<string, number> = {};
  const note = (k: string) => (seen[k] = (seen[k] ?? 0) + 1);
  const step = (next: GameState) => {
    const pot = replay(ledger).pot;
    const jackpot = opts.jackpot ? { perDraw: opts.jackpot, pot } : undefined;
    ledger = { ...ledger, events: [...ledger.events, ...playEvents(s, next, seats, at++, jackpot)] };
    if (next.phase.kind === "over" && s.phase.kind !== "over" && opts.jackpot) {
      const r = next.phase.result;
      if (r.winner === null) for (let i = 0; i < SEATS; i++) totals[i] -= opts.jackpot;
      else if (r.from === null) totals[r.winner] += pot;
    }
    s = next;
  };
  const bonusesFrom = (g: GameState, from: number | null) => {
    if (from === null && g.diceBonus) {
      if (sum(g.diceBonus.deltas) !== 0) throw new Error("dice bonus doesn't sum to zero");
      add(totals, g.diceBonus.deltas);
    }
    for (const b of (g.tableBonuses ?? []).slice(from ?? 0)) {
      // (A リーチ stick goes on the table: the pot the next win takes.)
      if (b.name === "立直") pot -= sum(b.deltas);
      else if (sum(b.deltas) !== 0) throw new Error(`table bonus ${b.name} doesn't sum to zero`);
      add(totals, b.deltas);
    }
  };
  ledger.events.push(...playEvents(null, s, seats, at++));
  bonusesFrom(s, null);
  const hands: HandSummary[] = [];
  for (let hand = 0; hand < opts.hands; hand++) {
    const start = { dealer: s.dealer, streak: s.dealerStreak, round: s.roundWind };
    let moves = 0;
    checkCensus(s, `hand ${hand} dealt`);
    while (s.phase.kind !== "over") {
      if (++moves > 3000) throw new Error(`hand ${hand}: never ends`);
      const had = s.tableBonuses?.length ?? 0;
      let next: GameState;
      if (s.phase.kind === "turn") {
        const move = opts.bots ? withRandom(choose, () => botTurnMove(s)) : kitTurnMove(s, choose, appetite);
        note(move.kind + ("riichi" in move && move.riichi ? "+riichi" : ""));
        if (move.kind === "selfDraw" && s.phase.chain?.kongs) note("won:afterKong");
        try {
          next = applyTurnMove(s, move);
        } catch (e) {
          throw new Error(`hand ${hand} move ${moves}: the engine offered ${JSON.stringify(move)} then refused it - ${e instanceof Error ? e.message : e}`);
        }
      } else if (s.phase.kind === "claims") {
        const claims = Array.from({ length: SEATS }, (_, seat) => (opts.bots ? withRandom(choose, () => botClaim(s, seat)) : kitClaim(s, seat, choose, appetite)));
        claims.forEach((c) => c && note(`claim:${c.kind}`));
        if (s.phase.robKong) note("robKong-chance");
        next = resolveClaims(s, claims);
      } else if (s.phase.kind === "swap") {
        note(`swap:${s.phase.stage}`);
        next = kitSwap(s, choose, opts.bots);
      } else {
        throw new Error(`hand ${hand}: phase ${(s.phase as { kind: string }).kind} - not played by the kit`);
      }
      step(next);
      bonusesFrom(s, had);
      checkCensus(s, `hand ${hand} move ${moves}`);
      // 留底: the dead wall is never drawn from.
      if (s.wall.length < deadWallSize(s)) throw new Error(`hand ${hand} move ${moves}: drew into the dead wall (${s.wall.length} left of ${deadWallSize(s)})`);
    }
    const r = s.phase.result;
    // A 流局 is the live wall run out: exactly the dead wall is left (not a hand called off).
    if (r.winner === null && !r.abortive && s.wall.length !== deadWallSize(s)) throw new Error(`hand ${hand}: drawn with ${s.wall.length} in the wall, dead wall ${deadWallSize(s)}`);
    // (A match: a win takes the sticks on the table, as does the top player at its end.)
    const potWon = r.winner !== null || r.potTo ? pot : 0;
    if (sum(r.deltas) !== potWon) throw new Error(`hand ${hand}: deltas ${r.deltas} don't sum to ${potWon}`);
    pot -= potWon;
    if (s.match && s.match.points.reduce((a, b) => a + b, 0) + pot !== SEATS * (playFeatures(s).match?.startPoints ?? 0))
      throw new Error(`hand ${hand}: points ${s.match.points} and ${pot} on the table don't add up`);
    add(totals, r.deltas);
    note(r.winner === null ? "drawn" : r.from === null ? "won:selfDraw" : r.alsoWon?.length ? "won:multi" : "won:discard");
    if (r.bao !== undefined) note(`bao:${r.baoRule ?? "包自摸"}`);
    if (r.fanXue?.length) note("fanXue");
    if (r.bonusWin) note("flowerWin");
    if (r.robKong) note("robKong");
    if (r.scoreError) throw new Error(`hand ${hand}: couldn't score the win - ${r.scoreError}`);
    // 投降: each pulled player gives up any 拉 it may, half the time.
    let given = s;
    const surrendered: string[] = [];
    for (let pulled = 0; pulled < SEATS; pulled++) {
      for (const l of surrenderable(given, pulled)) {
        if (choose() < 0.5) continue;
        given = surrender(given, +l.holder, pulled);
        surrendered.push(`${l.holder}>${l.pulled}`);
        note("surrender");
      }
    }
    step(given);
    const rep = replay(ledger);
    const ledgerTotals = seats.map((p) => rep.totals[p] ?? 0);
    if (JSON.stringify(ledgerTotals) !== JSON.stringify(totals)) throw new Error(`hand ${hand}: ledger ${ledgerTotals} vs table ${totals}`);
    const total = r.score?.total ?? r.styleScore?.total ?? null;
    hands.push({
      ...start,
      moves,
      winner: r.winner,
      from: r.from,
      also: (r.alsoWon ?? []).map((w) => w.winner),
      total,
      patterns: r.score ? r.score.matched.map((m) => `${m.pattern.id} ${m.tai}`) : (r.styleScore?.lines ?? []).map((l) => `${l.id} ${l.value}`),
      deltas: r.deltas,
      ...(r.bao !== undefined ? { bao: r.bao } : {}),
      ...(r.baoRule ? { baoRule: r.baoRule } : {}),
      ...(r.fanXue?.length ? { fanXue: r.fanXue } : {}),
      ...(r.bonusWin ? { bonusWin: true as const } : {}),
      ...(r.robKong ? { robKong: true as const } : {}),
      tableBonuses: (s.tableBonuses ?? []).flatMap((b) => b.deltas),
      lahs: (given.lahs ?? []).map((l) => `${l.holder}>${l.pulled}:${l.value}x${l.count}`).sort(),
      surrendered,
    });
    if (hand < opts.hands - 1) {
      step(nextHand(s, undefined, deal));
      bonusesFrom(s, null);
      const after = replay(ledger);
      if (after.dealer !== s.dealer || after.streak !== s.dealerStreak) throw new Error(`hand ${hand}: ledger dealer ${after.dealer}/${after.streak} vs table ${s.dealer}/${s.dealerStreak}`);
    }
  }
  return { hands, totals, ledger, final: s, seen };
}

// ---- Ledger games entered by hand ---------------------------------------------

export interface LedgerGenOpts {
  seed: number;
  entries: number;
  style?: MjStyle;
  styleRules?: unknown;
  /** Settings changed from the defaults at the start. */
  settings?: Partial<ScoreSettings>;
}

const KIT_SETTINGS: Partial<ScoreSettings>[] = [
  {},
  { base: 5, dealerTai: 2, streakTai: 1 },
  { fanXue: false, jackpot: false, drawKeepsDealer: false },
  { lahRound: "down", tiRound: "down", fanXueDouble: 0, fanXueTriple: 0 },
  { zhaHu: null, jackpotPerDraw: 10, dealerTai: 0, streakTai: 0 },
];

/**
 * A Scores-tab game as players might key it in: wins of every kind (自摸,
 * 食胡, 雙響 / 三響, 包, the jackpot), draws, 特別獎罰, 投降, 詐胡, seat and
 * dealer changes, 設定 changes mid-game - each entry one the sheet would allow
 * at that point. Some taken back (還原) at the end, kept for 重做.
 */
export function ledgerGame(opts: LedgerGenOpts): ScoreGame {
  const r = seededRng(opts.seed * 7 + 3);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const settingsAt = (i: number): ScoreSettings => ({ ...DEFAULT_SETTINGS, ...KIT_SETTINGS[i % KIT_SETTINGS.length], ...(i === 0 ? opts.settings : {}) });
  let game = newLedgerGame(["Ann", "Bo", "Cy", "Di"], int(0, 3), settingsAt(0), opts.style, opts.styleRules);
  game = { ...game, id: `ledger-${opts.seed}`, startedAt: 0 };
  const engineMoney = !!opts.style && enginePays(opts.style);
  let at = 1;
  const others = (seat: number) => [0, 1, 2, 3].filter((s) => s !== seat);
  const value = (st: ReturnType<typeof replay>) => {
    if (!engineMoney) return int(1, 25);
    const e = engineFor(st.style);
    const rules = e.rulesOf(st.styleRules);
    return int(e.minWin(rules), e.maxWin(rules) ?? 13);
  };
  for (let n = 0; n < opts.entries; n++) {
    const st = replay(game);
    const roll = r();
    let ev: ScoreEvent;
    if (roll < 0.3) {
      // 自摸.
      const seat = int(0, 3);
      const bao = r() < 0.15 ? pick(r, others(seat)) : undefined;
      const jackpot = st.settings.jackpot && st.pot > 0 && r() < 0.6 ? { jackpotTo: st.seats[seat] } : {};
      const patterns = r() < 0.3 ? { patterns: [{ id: "self-draw", name: "自摸", tai: 1 }] } : {};
      ev = { t: "win", at, winners: [{ seat, tai: value(st), ...patterns }], from: null, source: r() < 0.3 ? "scoring" : "quick", ...jackpot, ...(bao !== undefined ? { bao } : {}) };
    } else if (roll < 0.6) {
      // 食胡, now and then 雙響 / 三響.
      const from = int(0, 3);
      const k = r() < 0.75 ? 1 : r() < 0.7 ? 2 : 3;
      const seats = others(from)
        .map((s) => ({ s, k: r() }))
        .sort((a, b) => a.k - b.k)
        .slice(0, k)
        .map((x) => x.s)
        .sort();
      const multiTai = k === 2 ? st.settings.fanXueDouble : k === 3 ? st.settings.fanXueTriple : 0;
      ev = { t: "win", at, winners: seats.map((seat) => ({ seat, tai: value(st) })), from, source: "quick", ...(k > 1 && !engineMoney ? { multiTai } : {}) };
    } else if (roll < 0.72) {
      ev = { t: "draw", at };
    } else if (roll < 0.8) {
      const seat = int(0, 3);
      const one = r() < 0.3;
      ev = { t: "bonus", at, seat, amount: int(1, 30), kind: r() < 0.5 ? "獎" : "罰", ...(one ? { other: pick(r, others(seat)) } : {}), ...(r() < 0.4 ? { name: "花" } : {}) };
    } else if (roll < 0.86 && st.lahs.length) {
      const l = pick(r, st.lahs);
      ev = { t: "surrender", at, holder: l.holder, pulled: l.pulled };
    } else if (roll < 0.9) {
      const seat = int(0, 3);
      const me = st.seats[seat];
      const dflt = zhaHuDefaults(st, seat);
      const each = st.settings.zhaHu ?? 30;
      ev = { t: "zhaHu", at, seat, pays: st.seats.map((p, i) => ({ player: p, amount: p === me ? 0 : dflt ? dflt[i] : each })) };
    } else if (roll < 0.93) {
      // 執位, now and then with a new player in for one who leaves.
      const pool = r() < 0.3 ? [...st.seats.slice(0, 3), st.players.includes("Eve") ? "Fay" : "Eve"] : st.seats.slice();
      const seats = pool
        .map((p) => ({ p, k: r() }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.p);
      ev = { t: "swap", at, seats };
    } else if (roll < 0.96) {
      ev = { t: "dealer", at, seat: int(0, 3), streak: int(0, 2), resetRound: r() < 0.3, ...(r() < 0.3 ? { round: { wind: int(0, 3), hand: int(0, 3) } } : {}) };
    } else if (roll < 0.98 && st.pot > 0) {
      ev = { t: "jackpot", at, shares: [{ player: st.seats[int(0, 3)], amount: Math.min(st.pot, int(1, 20)) }] };
    } else {
      ev = { t: "settings", at, settings: settingsAt(int(0, KIT_SETTINGS.length - 1)) };
    }
    at++;
    game = withEvent(game, ev);
  }
  // 還原 the last couple, kept for 重做.
  const back = int(0, 2);
  if (back) game = { ...game, events: game.events.slice(0, -back), undone: game.events.slice(-back) };
  return { ...game, updatedAt: at };
}
