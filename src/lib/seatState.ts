// An online table, as the Play table shows it. The server sends each phone
// its seat's view (TableView: its own tiles, everyone's melds and ponds,
// counts for the rest); the Play table draws a GameState with you at seat 0.
// seatState turns one into the other: other hands and the wall become blank
// tiles of the right number, and the seats are turned so you're at 0 - so
// everything the Play table works out from the game (what you may call, the
// waits, the hints, the tile tracker) reads only what you can see.

import type { GameMeld, GameState, HandResult, Phase } from "@mjwaits/shared/engine/game";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import type { ResultView, TableView } from "@mjwaits/shared/engine/view";

// A tile no one may see: never drawn face up (hands and walls show their
// backs, a hidden kong is face down), only counted.
export const BLANK: Tile = { suit: "z", rank: 0 } as Tile;

export interface SeatState {
  game: GameState; // you at seat 0
  // The finished hand's result with its scores as they travel (the
  // GameState's own result has no ScoreResult to give), seats turned the same way.
  result: ResultView | null;
  // Seat numbers: the table's to this game's, and back.
  toLocal: (seat: number) => number;
  toTable: (seat: number) => number;
}

export function seatState(view: TableView): SeatState {
  const k = view.you < 0 ? 0 : view.you;
  const toLocal = (seat: number) => (seat - k + 4) % 4;
  const toTable = (seat: number) => (seat + k) % 4;
  // An array by table seat, in local seat order.
  const turn = <T,>(bySeat: T[]): T[] => bySeat.map((_, i) => bySeat[toTable(i)]);
  const id = (seat: string) => String(toLocal(Number(seat)));

  const players = turn(view.players).map((p) => ({
    hand: p.hand ? p.hand.map((t) => ({ ...t })) : Array.from({ length: p.handCount }, () => BLANK),
    melds: p.melds.map(
      (m): GameMeld =>
        "hidden" in m ? { kind: "kong", tiles: [BLANK, BLANK, BLANK, BLANK], concealed: true, from: null } : { ...m, from: m.from === null ? null : toLocal(m.from) }
    ),
    flowers: p.flowers,
    discards: p.discards,
    // (Its ponds by table seat, turned as the seats are.)
    ...(p.riichi ? { riichi: { ...p.riichi, ...(p.riichi.ponds ? { ponds: turn(p.riichi.ponds) } : {}), ...(p.riichi.melds ? { melds: turn(p.riichi.melds) } : {}) } } : {}),
    ...(p.overWater ? { overWater: true } : {}),
    ...(p.overWaterShort ? { overWaterShort: true } : {}),
    ...(p.declinedWin ? { declinedWin: true } : {}),
    ...(p.passedWin ? { passedWin: p.passedWin } : {}),
    ...(p.passedWins ? { passedWins: p.passedWins } : {}),
    ...(p.passedPung ? { passedPung: p.passedPung } : {}),
    ...(p.passedPungs ? { passedPungs: p.passedPungs } : {}),
    ...(p.threw ? { threw: p.threw } : {}),
    ...(p.played ? { played: true as const } : {}),
    ...(p.claimedAway ? { claimedAway: p.claimedAway } : {}),
  }));

  let phase: Phase;
  let result: ResultView | null = null;
  const vp = view.phase;
  // (包自摸: whose discard a kong was claimed off - a seat too.)
  const chain = (c: { bao?: number } | undefined) => (c && c.bao !== undefined ? { chain: { ...c, bao: toLocal(c.bao) } } : {});
  if (vp.kind === "turn") phase = { ...vp, seat: toLocal(vp.seat), ...chain(vp.chain) } as Phase;
  else if (vp.kind === "claims") phase = { ...vp, from: toLocal(vp.from) };
  else if (vp.kind === "swap") {
    // The others' piles as backs (BLANK), yours as it is; seats turned.
    phase = {
      ...vp,
      piles: turn(vp.piles.map((pile) => (pile ? pile.map((t) => (t === "back" ? BLANK : t ? { ...t } : null)) : null))),
      taker: toLocal(vp.taker),
      took: vp.took.map(toLocal),
      ...(vp.takenBy ? { takenBy: turn(vp.takenBy.map((row) => row.map((t) => (t === null ? null : toLocal(t))))) } : {}),
    };
  } else {
    const r = vp.result;
    result = {
      ...r,
      winner: r.winner === null ? null : toLocal(r.winner),
      from: r.from === null ? null : toLocal(r.from),
      deltas: turn(r.deltas),
      ...(r.pairs ? { pairs: r.pairs.map((p) => ({ ...p, winner: id(p.winner), payer: id(p.payer) })) } : {}),
      ...(r.alsoWon ? { alsoWon: r.alsoWon.map((w) => ({ ...w, winner: toLocal(w.winner), ...(w.bao !== undefined ? { bao: toLocal(w.bao) } : {}) })) } : {}),
      ...(r.fanXue ? { fanXue: r.fanXue.map((f) => ({ ...f, from: toLocal(f.from), to: toLocal(f.to) })) } : {}),
      ...(r.bao !== undefined ? { bao: toLocal(r.bao) } : {}),
      ...(r.tenpai ? { tenpai: turn(r.tenpai) } : {}),
      ...(r.nagashi ? { nagashi: r.nagashi.map(toLocal) } : {}),
      ...(r.gameEnd ? { gameEnd: r.gameEnd.map((x) => ({ ...x, seat: toLocal(x.seat) })) } : {}),
      ...(r.potTo ? { potTo: { ...r.potTo, seat: toLocal(r.potTo.seat) } } : {}),
    };
    // The game's own copy: the same, without scores (the table shows `result`'s).
    const { alsoWon, ...rest } = result;
    phase = {
      kind: "over",
      result: { ...rest, score: null, ...(alsoWon ? { alsoWon: alsoWon.map((w) => ({ ...w, score: null })) } : {}) } as HandResult,
    };
  }

  const game: GameState = {
    wall: Array.from({ length: view.wallLeft + view.deadWall }, () => ({ tile: BLANK })),
    players,
    dealer: toLocal(view.dealer),
    roundWind: view.roundWind,
    dealerStreak: view.dealerStreak,
    // (Tables from before it was sent: seat 0, as they were dealt.)
    ...(toLocal(view.firstDealer ?? 0) ? { firstDealer: toLocal(view.firstDealer ?? 0) } : {}),
    phase,
    firstGoAround: view.firstGoAround,
    discardsMade: view.discardsMade,
    log: [],
    lahs: view.lahs.map((l) => ({ ...l, holder: id(l.holder), pulled: id(l.pulled) })),
    ...(view.dice ? { dice: view.dice } : {}),
    ...(view.diceBonus ? { diceBonus: { ...view.diceBonus, deltas: turn(view.diceBonus.deltas) } } : {}),
    tableBonuses: view.tableBonuses.map((b) => ({ ...b, seat: toLocal(b.seat), deltas: turn(b.deltas) })),
    ...(view.chase ? { chase: { ...view.chase, seat: toLocal(view.chase.seat) } } : {}),
    ...(view.feel ? { feel: { form: turn(view.feel.form), sore: turn(view.feel.sore.map(turn)) } } : {}),
    multiWin: view.multiWin,
    ...(view.style ? { style: view.style } : {}),
    ...(view.styleRules !== undefined ? { styleRules: view.styleRules } : {}),
    ...(view.match ? { match: { ...view.match, points: turn(view.match.points) } } : {}),
    // (The face-down indicators as blanks: the count is what matters here.)
    ...(view.dora ? { dora: { ...view.dora, indicators: [...view.dora.indicators, ...Array(Math.max(0, 5 - view.dora.indicators.length)).fill(BLANK)], ura: view.dora.ura } } : {}),
  };
  return { game, result, toLocal, toTable };
}

// Online, the tiles your 換牌 take brought into your hand (`hand`, against
// `before`), each to the place it was taken from (`taken`: by this screen's
// seats). The table adds them pile by pile in its own seats' order - not
// this screen's, which starts from you - each pile's in the order they were
// picked (`picks`, as sent, by this screen's seats; without them, in place
// order). Keyed "pile:place".
export function takenFaces(
  taken: { g: number; i: number }[],
  before: Tile[],
  hand: Tile[],
  toTable: (seat: number) => number,
  picks: number[][] | null
): Map<string, Tile> {
  const gained = hand.slice();
  for (const t of before) {
    const i = gained.findIndex((h) => h.suit === t.suit && h.rank === t.rank);
    if (i >= 0) gained.splice(i, 1);
  }
  const pickOrder = (g: number, i: number) => (picks?.[g]?.includes(i) ? picks[g].indexOf(i) : i);
  const inOrder = [...taken].sort((a, b) => toTable(a.g) - toTable(b.g) || pickOrder(a.g, a.i) - pickOrder(b.g, b.i));
  const faces = new Map<string, Tile>();
  inOrder.forEach((f, n) => gained[n] && faces.set(`${f.g}:${f.i}`, gained[n]));
  return faces;
}
