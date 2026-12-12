// The bot arena: four bots play hand after hand headless and every result
// is tallied per bot. Each wall is dealt four times with the bots rotated a
// seat each time ("duplicate" style), so every bot plays every seat on the
// same tiles and the luck of the deal largely cancels out.
//
// With `session` > 1 the walls are played in sessions of that many hands:
// 拉, the dealer and 連莊 carry from hand to hand (and bots may 投降 between
// hands), as at a real table; each whole session is replayed under the four
// seatings.

import { botClaim, botTurnMove, applyTurnMove, dealHand, fullWall, nextHand, playFeatures, resolveClaims, SEATS, surrender, type Claim, type GameState, type TurnMove, type WallTile } from "@mjwaits/shared/engine/game";
import type { MjStyle } from "@mjwaits/shared/engine/styles/style";
import { botClaimFor, botSurrenders, botTurnMoveFor, profileById, seededRng, type BotProfile, type Rng } from "@mjwaits/shared/engine/bots";

// The original single-minded bot, kept as a yardstick.
export const BASELINE: BotProfile = { ...profileById("veteran"), id: "basic", name: "基本 Basic", blurb: "The original bot: tile efficiency only, no defence." };

export interface BotStats {
  id: string;
  name: string;
  hands: number;
  wins: number;
  selfDraws: number;
  dealIns: number;
  // Tai won and lost, and the net.
  taiWon: number;
  taiLost: number;
  dealInTai: number;
  // Discards made before winning, summed (for the average win speed).
  winTurns: number;
  calls: number;
  // Hands in which it declared 叮.
  riichis: number;
  // 拉/踢 add-ons collected and paid, and 拉 it conceded (投降).
  lahWon: number;
  lahLost: number;
  surrenders: number;
  biggestWin: number;
  // A match style (JP): games finished, and the places and final scores (ウマ / オカ) in them.
  games: number;
  placeSum: number;
  gameScore: number;
}

export interface ArenaResult {
  hands: number;
  draws: number;
  stats: BotStats[];
  ms: number;
}

// `style`: a style past HKTW (JP: no bonus tiles, its red fives).
function shuffledWall(rng: Rng, style?: MjStyle): WallTile[] {
  const f = style ? playFeatures({ style }) : null;
  const w = f ? fullWall(f.bonusTiles, f.redFives ?? 0) : fullWall();
  for (let i = w.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [w[i], w[j]] = [w[j], w[i]];
  }
  return w;
}

function turnMove(s: GameState, profile: BotProfile, rng: Rng): TurnMove {
  return profile.id === "basic" ? botTurnMove(s) : botTurnMoveFor(s, profile, rng);
}

function claim(s: GameState, seat: number, profile: BotProfile, rng: Rng): Claim | null {
  return profile.id === "basic" ? botClaim(s, seat) : botClaimFor(s, seat, profile, rng);
}

// Plays one hand to the end; `seats[i]` is the profile at seat i.
// For calibrating threat(): called on every turn with the state, so the
// caller can compare what each seat shows against whether it's really ready.
export type Observer = (s: GameState) => void;

export function playHand(wall: WallTile[], dealer: number, seats: BotProfile[], rng: Rng, observe?: Observer): { end: GameState; calls: number[] } {
  return playFrom(dealHand({ dealer, roundWind: 1, dealerStreak: 0 }, wall.slice(), rng), seats, rng, observe);
}

// Plays a dealt hand to its end.
export function playFrom(start: GameState, seats: BotProfile[], rng: Rng, observe?: Observer): { end: GameState; calls: number[] } {
  let s = start;
  const calls = [0, 0, 0, 0];
  for (let steps = 0; s.phase.kind !== "over" && steps < 2000; steps++) {
    if (s.phase.kind === "turn") {
      observe?.(s);
      s = applyTurnMove(s, turnMove(s, seats[s.phase.seat], rng));
    } else {
      const decisions = Array.from({ length: SEATS }, (_, i) => claim(s, i, seats[i], rng));
      for (let i = 0; i < SEATS; i++) if (decisions[i] && decisions[i]!.kind !== "win") calls[i]++;
      s = resolveClaims(s, decisions);
    }
  }
  return { end: s, calls };
}

export function emptyStats(p: BotProfile): BotStats {
  return { id: p.id, name: p.name, hands: 0, wins: 0, selfDraws: 0, dealIns: 0, taiWon: 0, taiLost: 0, dealInTai: 0, winTurns: 0, calls: 0, riichis: 0, lahWon: 0, lahLost: 0, surrenders: 0, biggestWin: 0, games: 0, placeSum: 0, gameScore: 0 };
}

// `walls` deals, each played under 4 rotations: 4 x walls hands in all,
// in sessions of `session` hands (see the top of this file).
export function runArena(bots: BotProfile[], walls: number, seed = 1, observe?: Observer, session = 1, style?: MjStyle): ArenaResult {
  if (bots.length !== SEATS) throw new Error("The arena needs four bots");
  const t0 = Date.now();
  const rng = seededRng(seed);
  const stats = bots.map(emptyStats);
  let hands = 0;
  let draws = 0;
  for (let w = 0; w < walls; w += session) {
    const sessionWalls = Array.from({ length: Math.min(session, walls - w) }, () => shuffledWall(rng, style));
    const firstDealer = (w / session) % SEATS;
    for (let rot = 0; rot < SEATS; rot++) {
      // Bot b sits at seat (b + rot) % 4.
      const seats = Array.from({ length: SEATS }, (_, seat) => bots[(seat - rot + SEATS) % SEATS]);
      const botAt = (seat: number) => (seat - rot + SEATS) % SEATS;
      let start = dealHand({ dealer: firstDealer, roundWind: 1, dealerStreak: 0, ...(style ? { style } : {}) }, sessionWalls[0].slice(), rng);
      for (let h = 0; h < sessionWalls.length; h++) {
        const before = start.match?.points.slice();
        const { end, calls } = playFrom(start, seats, rng, observe);
        hands++;
        for (let seat = 0; seat < SEATS; seat++) {
          const st = stats[botAt(seat)];
          st.hands++;
          st.calls += calls[seat];
          if (end.players[seat].riichi) st.riichis++;
        }
        if (end.phase.kind !== "over") break;
        tally(end, botAt, stats, before);
        if (end.phase.result.winner === null) draws++;
        if (h === sessionWalls.length - 1) break;
        // Between hands: anyone allowed to 投降 decides, then the next deal.
        let between = end;
        for (let seat = 0; seat < SEATS; seat++)
          for (const holder of botSurrenders(between, seat, seats[seat])) {
            between = surrender(between, holder, seat);
            stats[botAt(seat)].surrenders++;
          }
        start = nextHand(between, sessionWalls[h + 1].slice(), rng);
      }
    }
  }
  return { hands, draws, stats, ms: Date.now() - t0 };
}

// `before`: a match style's points as the hand began - its net is then what
// the points moved (riichi sticks, the draw's ready pay-in and all).
function tally(end: GameState, botAt: (seat: number) => number, stats: BotStats[], before?: number[]) {
  if (end.phase.kind !== "over") return;
  const r = end.phase.result;
  const matchNet = !!(before && end.match);
  if (matchNet)
    for (let seat = 0; seat < SEATS; seat++) {
      const d = end.match!.points[seat] - before![seat];
      if (d > 0) stats[botAt(seat)].taiWon += d;
      if (d < 0) stats[botAt(seat)].taiLost -= d;
    }
  for (const g of r.gameEnd ?? []) {
    const st = stats[botAt(g.seat)];
    st.games++;
    st.placeSum += g.place;
    st.gameScore += g.score;
  }
  if (r.winner === null) return;
  const win = stats[botAt(r.winner)];
  win.wins++;
  if (r.from === null) win.selfDraws++;
  win.winTurns += end.players[r.winner].discards.length;
  win.biggestWin = Math.max(win.biggestWin, r.styleScore?.total ?? r.score?.total ?? 0);
  if (!matchNet)
    for (let seat = 0; seat < SEATS; seat++) {
      const d = r.deltas[seat];
      const st = stats[botAt(seat)];
      if (d > 0) st.taiWon += d;
      if (d < 0) st.taiLost -= d;
    }
  for (const p of r.pairs ?? []) {
    if (!p.lah) continue;
    stats[botAt(Number(p.winner))].lahWon += p.lah;
    stats[botAt(Number(p.payer))].lahLost += p.lah;
  }
  if (r.from !== null) {
    const loser = stats[botAt(r.from)];
    loser.dealIns++;
    loser.dealInTai -= r.deltas[r.from];
  }
}

export function mergeResults(parts: ArenaResult[]): ArenaResult {
  const out: ArenaResult = { hands: 0, draws: 0, stats: parts[0].stats.map((s) => ({ ...s, hands: 0, wins: 0, selfDraws: 0, dealIns: 0, taiWon: 0, taiLost: 0, dealInTai: 0, winTurns: 0, calls: 0, riichis: 0, lahWon: 0, lahLost: 0, surrenders: 0, biggestWin: 0, games: 0, placeSum: 0, gameScore: 0 })), ms: 0 };
  for (const p of parts) {
    out.hands += p.hands;
    out.draws += p.draws;
    out.ms = Math.max(out.ms, p.ms);
    p.stats.forEach((s, i) => {
      const o = out.stats[i];
      for (const k of ["hands", "wins", "selfDraws", "dealIns", "taiWon", "taiLost", "dealInTai", "winTurns", "calls", "riichis", "lahWon", "lahLost", "surrenders", "games", "placeSum", "gameScore"] as const) o[k] += s[k];
      o.biggestWin = Math.max(o.biggestWin, s.biggestWin);
    });
  }
  return out;
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "-");
const avg = (n: number, d: number) => (d ? (n / d).toFixed(1) : "-");

// A plain-text table, best net tai first.
export function formatArena(r: ArenaResult): string {
  const rows = r.stats
    .map((s) => ({ s, net: s.taiWon - s.taiLost }))
    .sort((a, b) => b.net - a.net)
    .map(({ s, net }) => [
      s.name,
      (net / s.hands).toFixed(2),
      pct(s.wins, s.hands),
      pct(s.selfDraws, s.wins),
      pct(s.dealIns, s.hands),
      avg(s.taiWon, s.wins),
      avg(s.dealInTai, s.dealIns),
      avg(s.winTurns, s.wins),
      avg(s.calls, s.hands),
      pct(s.riichis, s.hands),
      ((s.lahWon - s.lahLost) / s.hands).toFixed(2),
      String(s.surrenders),
      String(s.biggestWin),
    ]);
  const head = ["Bot", "Net/hand", "Win", "Tsumo", "Deal-in", "Avg win", "Avg loss", "Win turn", "Calls/hand", "叮", "拉 net", "投降", "Best"];
  const table = [head, ...rows];
  const widths = head.map((_, c) => Math.max(...table.map((row) => [...row[c]].length + (c === 0 ? 2 : 0))));
  const line = (row: string[]) => row.map((cell, c) => (c === 0 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join("  ");
  return [
    `${r.hands} hands (${r.hands / 4} walls x 4 seatings), ${pct(r.draws, r.hands)} drawn, ${(r.ms / 1000).toFixed(1)}s`,
    line(head),
    ...rows.map(line),
    // A match style: whole games, by average place.
    ...(r.stats.some((s) => s.games)
      ? ["", "Games (avg place, avg final score):", ...[...r.stats].sort((a, b) => a.placeSum / (a.games || 1) - b.placeSum / (b.games || 1)).map((s) => `  ${s.name.padEnd(widths[0])}  ${String(s.games).padStart(5)}  ${(s.placeSum / (s.games || 1)).toFixed(3)}  ${(s.gameScore / (s.games || 1)).toFixed(2)}`)]
      : []),
  ].join("\n");
}
