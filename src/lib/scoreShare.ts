// A read-only snapshot of a Scores game, small enough to put in a link (and
// so a QR code): who's playing and where they stand, the round, the 局 count
// and the settle-up. There's no server - it's the scores as they were when
// shared, and a newer link replaces it.

import { matchOf, matchSettleScores, replay, settle, type ScoreGame, type ScoreStore } from "@mjwaits/shared/engine/ledger";
import { checkGame } from "@mjwaits/shared/protocol/game";
import { array, bool, int, num, object, optional, record, str, type Schema } from "@mjwaits/shared/protocol/schema";

export interface SnapshotPlayer {
  n: string; // name
  t: number; // total
  c: number; // colour index (the Scores palette), -1 for none
  w: number; // 胡
  s: number; // 摸
  d: number; // 銃
}

export interface ScoreSnapshot {
  v: 1 | 2;
  name?: string;
  at: number; // when it was shared
  started: number;
  label: string; // 東圈南局
  hands: number;
  east: number;
  circle: number;
  dealer: string;
  players: SnapshotPlayer[]; // the table, in seat order
  pays: [string, string, number][]; // [from, to, amount], fewest transfers
  ended: boolean;
  // A match style's game (JP): `t` and the payments are final scores, uma / oka in.
  scored?: boolean;
  // v2 - the whole game, so the shared page can show the Stats views too, and
  // each player's colour.
  game?: ScoreGame;
  colors?: Record<string, number>;
}

export function snapshotOf(store: ScoreStore, game: ScoreGame, now = Date.now()): ScoreSnapshot {
  const state = replay(game);
  // (JP: as 結帳 settles it - each match's final scores.)
  const scores = matchSettleScores(state);
  // (Never a match's raw points as dollars, even with nothing scored yet.)
  const nets = matchOf(state) ? (scores ?? {}) : state.totals;
  const tally = (player: string) => {
    const won = state.hands.filter((h) => h.winners.some((w) => w.player === player));
    return {
      w: won.length,
      s: won.filter((h) => h.selfDraw).length,
      d: state.hands.filter((h) => h.kind === "win" && !h.selfDraw && h.from === player).length,
    };
  };
  const colour = (n: string) => store.roster.find((p) => p.name === n)?.color ?? -1;
  // Everyone who has played, seated first, so a substitute still shows.
  const names = [...state.seats, ...state.players.filter((p) => !state.seats.includes(p) && state.hands.some((h) => h.seatsAfter.includes(p)))];
  return {
    v: 1,
    ...(game.name ? { name: game.name } : {}),
    at: now,
    started: game.startedAt,
    label: state.label,
    hands: state.hands.length,
    east: state.east,
    circle: state.circle,
    dealer: state.seats[state.dealer],
    players: names.map((n) => ({ n, t: nets[n] ?? 0, c: colour(n), ...tally(n) })),
    pays: settle(nets, 1).map((p) => [p.from, p.to, p.amount]),
    ended: game.endedAt !== undefined,
    ...(scores && Object.keys(scores).length ? { scored: true } : {}),
  };
}

// base64url of the UTF-8 JSON - names can be Chinese.
export function encodeSnapshot(snap: ScoreSnapshot): string {
  const bytes = new TextEncoder().encode(JSON.stringify(snap));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// A link is anyone's text, so it's checked field by field before the shared
// view draws it: a crafted or garbled one that got through would throw while
// drawing, and the hash would bring it back on every reload. Unknown fields
// are dropped, as for a game from a phone.
const strip = { strip: true };
const text = str(200);
const count = int(0, 1_000_000);
const total = num(-1e12, 1e12);
const colour = int(-1, 1000);
const Pay: Schema<[string, string, number]> = {
  check: (v, path) => {
    if (!Array.isArray(v) || v.length !== 3) return { ok: false, error: `${path}: expected [from, to, amount]` };
    const from = text.check(v[0], `${path}[0]`);
    if (!from.ok) return from;
    const to = text.check(v[1], `${path}[1]`);
    if (!to.ok) return to;
    const amount = total.check(v[2], `${path}[2]`);
    if (!amount.ok) return amount;
    return { ok: true, value: [from.value, to.value, amount.value] };
  },
};
const SnapshotSchema = object(
  {
    v: int(1, 2),
    name: optional(text),
    at: num(0, 1e14),
    started: num(0, 1e14),
    label: text,
    hands: count,
    east: count,
    circle: count,
    dealer: text,
    players: array(object({ n: text, t: total, c: colour, w: count, s: count, d: count }, strip), 0, 32),
    pays: array(Pay, 0, 32),
    ended: bool,
    scored: optional(bool),
    colors: optional(record(text, colour, 64)),
  },
  strip
);

// The snapshot as checked, or null. A v2 game must pass the server's own
// check too (checkGame: its shape, and that the ledger can replay it).
function checkSnapshot(value: unknown, versions: number[]): ScoreSnapshot | null {
  const r = SnapshotSchema.check(value, "snapshot");
  if (!r.ok || !versions.includes(r.value.v)) return null;
  const snap: ScoreSnapshot = { ...r.value, v: r.value.v as 1 | 2 };
  const game = (value as { game?: unknown }).game;
  if (game !== undefined) {
    const checked = checkGame(game);
    if (!checked.ok) return null;
    snap.game = checked.value;
  }
  return snap;
}

export function decodeSnapshot(code: string): ScoreSnapshot | null {
  try {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return checkSnapshot(JSON.parse(new TextDecoder().decode(bytes)), [1, 2]);
  } catch {
    return null;
  }
}

// The link that opens it: this page, with the snapshot in the hash (never
// sent to a server, so it doesn't land in any log).
export const SHARE_HASH = "#s=";

export function snapshotUrl(snap: ScoreSnapshot, base = `${window.location.origin}${window.location.pathname}`): string {
  return `${base}${SHARE_HASH}${encodeSnapshot(snap)}`;
}

export function snapshotFromHash(hash: string): ScoreSnapshot | null {
  return hash.startsWith(SHARE_HASH) ? decodeSnapshot(hash.slice(SHARE_HASH.length)) : null;
}

// ---- v2: the whole game, compressed ------------------------------------------
// The game rides along (less what only this phone needs: its 重做 stack), so
// the shared page can replay it and show 走勢, 局 and 玩家. Compressed with the
// browser's own deflate, so a night's game still fits a QR code.
export const GAME_HASH = "#z=";

export function fullSnapshotOf(store: ScoreStore, game: ScoreGame, now = Date.now()): ScoreSnapshot {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { undone, ...kept } = game;
  // This game's players only: the rest of the roster is nobody else's to
  // read, and the link's check takes 64 names at most.
  const players = new Set(replay(game).players);
  const colors = Object.fromEntries(store.roster.filter((p) => players.has(p.name)).map((p) => [p.name, p.color]));
  return { ...snapshotOf(store, game, now), v: 2, game: kept, colors };
}

const base64url = (bytes: Uint8Array) => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64url = (code: string) => Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

export async function encodeFull(snap: ScoreSnapshot): Promise<string> {
  return base64url(await pipe(new TextEncoder().encode(JSON.stringify(snap)), new CompressionStream("deflate-raw")));
}

export async function decodeFull(code: string): Promise<ScoreSnapshot | null> {
  try {
    return checkSnapshot(JSON.parse(new TextDecoder().decode(await pipe(fromBase64url(code), new DecompressionStream("deflate-raw")))), [2]);
  } catch {
    return null;
  }
}

// The link for a game: the whole of it where the browser can compress (#z=),
// else the totals alone (#s=).
export async function fullSnapshotUrl(snap: ScoreSnapshot, base = `${window.location.origin}${window.location.pathname}`): Promise<string> {
  if (!canCompress() || !snap.game) return snapshotUrl({ ...snap, v: 1, game: undefined, colors: undefined }, base);
  return `${base}${GAME_HASH}${await encodeFull(snap)}`;
}

// Either kind of link, read back.
export async function snapshotFromAnyHash(hash: string): Promise<ScoreSnapshot | null> {
  if (hash.startsWith(GAME_HASH)) return canCompress() ? decodeFull(hash.slice(GAME_HASH.length)) : null;
  return snapshotFromHash(hash);
}
