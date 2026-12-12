// The online table: four seats - people or bots - playing real hands, the
// server holding the wall and every hand (see engine/view.ts: each phone is
// sent only what its seat may see).
//
// What a phone may send a table, checked by parseTableMessage on every
// incoming frame, and what the table sends back. Separate from the live
// scores rooms (client.ts / server.ts): a table is its own kind of room.
//
// Every move and claim names the decision `step` it answers - the table's
// counter, one higher at each new decision - so a late tap, or a second one
// after the timer has already moved for you, is refused as stale instead of
// landing on the next turn.

import type { Claim, KongMove, TurnMove } from "../engine/game";
import { DEFAULT_SWAP_RULES, SWAP_MAX_ROUNDS, SWAP_MAX_TILES, SWAP_MIN_TILES } from "../engine/swap";
import type { Tile } from "../engine/mahjong";
import type { TableView } from "../engine/view";
import { CHAT_RAW_MAX, MAX_MESSAGE_BYTES, NICKNAME_RAW_MAX, SEATS, TOKEN_PATTERN, VOICE_FRAME_MAX_CHARS } from "./limits";
import { array, bool, int, literal, nullable, object, oneOf, optional, str, tagged, type Infer, type Result } from "./schema";
import { styleRulesSchema, styleSchema } from "./game";

// The personalities a host can seat (the Play tab's roster, bots.ts).
export const TABLE_BOTS = ["grandmaster", "veteran", "speedster", "hunter", "wall", "gambler", "casual"] as const;
export type TableBot = (typeof TABLE_BOTS)[number];

// A bot the host asks for without choosing: the table picks a personality
// at random and never says which.
export const MYSTERY_BOT = "mystery";

// Quick reactions a seated player can send the table (no free text: nothing
// to moderate). Shown by their name card for a moment; never stored.
export const REACTIONS = ["👍", "👏", "😂", "😮", "😭", "😱", "🤔", "🙏", "🔥", "💪", "好牌！", "好嘢！", "勁喎！", "好彩啫", "承讓", "多謝晒", "唔好意思", "快啲啦", "等等我", "諗緊…", "唔係掛？", "冇眼睇", "衰啦", "再嚟過！"] as const;
export type Reaction = (typeof REACTIONS)[number];

// Seconds a player gets for each decision; 0 = no timer.
export const TURN_TIMERS = [0, 10, 20, 30] as const;

const rid = optional(str(16));
const seat = int(0, SEATS - 1);
const step = int(0, 1_000_000_000);
// (`red`: a red five, 赤ドラ - JP.)
const TileSchema = object({ suit: oneOf("m", "t", "b", "z"), rank: int(1, 9), red: optional(literal(true)) });

export const MoveSchema = tagged({
  discard: object({ kind: literal("discard"), tile: TileSchema, riichi: optional(bool) }),
  selfDraw: object({ kind: literal("selfDraw") }),
  flowerWin: object({ kind: literal("flowerWin") }),
  draw: object({ kind: literal("draw") }),
  nineTerminals: object({ kind: literal("nineTerminals") }),
  concealedKong: object({ kind: literal("concealedKong"), tile: TileSchema }),
  addedKong: object({ kind: literal("addedKong"), tile: TileSchema }),
}, "kind");

export const ClaimSchema = tagged({
  win: object({ kind: literal("win") }),
  kong: object({ kind: literal("kong") }),
  pung: object({ kind: literal("pung") }),
  chow: object({ kind: literal("chow"), tiles: array(TileSchema, 2, 2) }),
}, "kind");

// 換牌's rules, as the Play tab has them (engine/swap.ts SwapRules): which
// round winds swap, and what each die means.
export const SwapRulesSchema = object({
  winds: array(int(1, 4), 0, 4),
  rounds: array(int(1, SWAP_MAX_ROUNDS), 6, 6),
  tiles: array(int(SWAP_MIN_TILES, SWAP_MAX_TILES), 6, 6),
  quick: optional(bool),
});

// 獎池: each player's share into the pot on a draw (0: off); a 自摸 takes it.
export const JACKPOTS = [0, 5, 10] as const;

// How quickly the table's bots move, as the Play table's Bot speed: every
// bot pause times this. (The swap's pacing, which every phone's animations
// follow, isn't sped up or slowed.)
export const BOT_SPEEDS = { slow: 1.6, normal: 1, fast: 0.45 } as const;
export type BotSpeed = keyof typeof BOT_SPEEDS;

export const TableSettingsSchema = object({
  multiWin: bool, // 一炮多響; off = 截胡
  timer: int(0, 30), // seconds per decision, one of TURN_TIMERS
  hold: int(10, 300), // seconds a dropped player's seat waits before it's played for them
  firstDealer: seat,
  // At a hand's end: everyone's hand shown (the default), or only the
  // winner's - each other player choosing whether to show theirs.
  reveal: optional(bool),
  // 換牌 (absent: none), and the 獎池 share (absent: off).
  swapRules: optional(SwapRulesSchema),
  jackpot: optional(int(0, 10)),
  botSpeed: optional(oneOf("slow", "normal", "fast")), // absent: normal
  // (No longer a setting: No claim back is always the rule - see Player.threw.
  // Still read, and ignored, from tables set up before.)
  runBack: optional(bool),
  fanXue: optional(bool), // 反雪 (absent: on - see GameState.noFanXue)
  baoZimo: optional(bool), // 包自摸 (absent: on - see GameState.noBaoZimo)
  secondChance: optional(bool), // a second chance on a call let go by (absent: on - see GameState.noSecondChance)
  // (No longer a setting: whoever's watching sees only what's face up,
  // unless they ask the host and are let - askSeeAll. Still read, and
  // ignored, from tables set up before.)
  observers: optional(bool),
  peeking: optional(bool), // after declaring 叮, a look at the others' tiles (absent: on)
  // The style played (absent: HKTW) and its rules as the host's 設定 has
  // them - the server reads them through the style's engine. The HKTW-only
  // settings above (換牌, 反雪, 獎池, 一炮多響 where the style's rules set it)
  // give way to the style's.
  style: optional(styleSchema),
  styleRules: optional(styleRulesSchema),
});
export type TableSettings = Infer<typeof TableSettingsSchema>;

// (換牌 as the Play tab has it to start with.)
export const DEFAULT_TABLE_SETTINGS: TableSettings = { multiWin: true, timer: 20, hold: 30, firstDealer: 0, reveal: true, jackpot: 5, swapRules: DEFAULT_SWAP_RULES };

const TableClientSchema = tagged({
  // First on every connection; `token` comes back as the same person (and seat).
  // `watch`: joining to watch - not to be given a free seat.
  hello: object({ t: literal("hello"), v: int(0, 1_000_000), name: str(NICKNAME_RAW_MAX), token: optional(str(32, TOKEN_PATTERN)), watch: optional(bool), rid }),
  // In the lobby.
  sit: object({ t: literal("sit"), seat, rid }),
  stand: object({ t: literal("stand"), rid }),
  setBot: object({ t: literal("setBot"), seat, bot: nullable(oneOf(...TABLE_BOTS, MYSTERY_BOT)), rid }), // host: a bot in a seat (or a mystery one), or out of it
  setup: object({ t: literal("setup"), settings: TableSettingsSchema, rid }), // host
  start: object({ t: literal("start"), rid }), // host, with four seats filled
  // Playing: your turn's move, or your answer to a discard (null = pass).
  move: object({ t: literal("move"), step, move: MoveSchema, rid }),
  claim: object({ t: literal("claim"), step, claim: nullable(ClaimSchema), rid }),
  // 換牌: the tiles you lay face down this round (in your hand's order), and
  // your take - the places you take from each pile, by table seat.
  give: object({ t: literal("give"), step, tiles: array(TileSchema, SWAP_MIN_TILES, SWAP_MAX_TILES), rid }),
  take: object({ t: literal("take"), step, picks: array(array(int(0, SWAP_MAX_TILES - 1), 0, SWAP_MAX_TILES), SEATS, SEATS), rid }),
  // 嗌錯: take back the call you've just made (before your discard), paying each player.
  retract: object({ t: literal("retract"), step, rid }),
  // 自動: the table plays your seat (on) - or hands it back (off).
  autoplay: object({ t: literal("autoplay"), on: bool, rid }),
  // After 叮: start looking at that seat's tiles (null: stop).
  peek: object({ t: literal("peek"), seat: nullable(seat), rid }),
  // Between hands: ready for the next deal; 投降 a 拉 that holder has on you.
  // `here`: still watching - a table nobody's playing at themself asks every
  // few hands (TableState.asking), and deals on once anyone answers.
  here: object({ t: literal("here"), rid }),
  // The time chip: ten seconds more on your clock - once a hand, as it runs out.
  extend: object({ t: literal("extend"), step, rid }),
  ready: object({ t: literal("ready"), rid }),
  surrender: object({ t: literal("surrender"), holder: seat, rid }),
  // A hand over, losing hands hidden: show yours to the table.
  show: object({ t: literal("show"), rid }),
  end: object({ t: literal("end"), rid }), // host: the table's done
  // Ended: the same seats and rules back in the lobby for a new game (host).
  rematch: object({ t: literal("rematch"), rid }),
  // Seated: a quick reaction for everyone at the table.
  react: object({ t: literal("react"), r: oneOf(...REACTIONS), rid }),
  // Anyone at the table, watching too: the walkie-talkie. Ask for the floor (or let it go); while you
  // have it, your voice in frames (src/lib/adpcm.ts), passed on, never stored.
  talk: object({ t: literal("talk"), on: bool, rid }),
  // Anyone at the table, watching too: a line in its chat.
  chat: object({ t: literal("chat"), text: str(CHAT_RAW_MAX), rid }),
  voice: object({ t: literal("voice"), a: str(VOICE_FRAME_MAX_CHARS, /^[A-Za-z0-9+/]+={0,2}$/), rid }),
  // Watching: ask the host to see every hand (on), or stop asking. The host's answer to someone
  // asking, by their id (TableState.seeAllAsks) - and, to someone already let (seeAllIds), ok
  // false takes it back.
  askSeeAll: object({ t: literal("askSeeAll"), on: bool, rid }),
  answerSeeAll: object({ t: literal("answerSeeAll"), id: str(32), ok: bool, rid }),
  ping: object({ t: literal("ping"), rid }),
});

export type TableClientMessage = Infer<typeof TableClientSchema>;

const encoder = new TextEncoder();

// Checks one incoming frame: text, within the size limit, JSON, a known
// message of the right shape, and what a shape can't say (honours go to 7, a
// timer is one of TURN_TIMERS). Whether it's allowed now - your turn, legal
// in this hand - is the table's call, against the engine.
export function parseTableMessage(frame: string | ArrayBuffer): Result<TableClientMessage> {
  if (typeof frame !== "string") return { ok: false, error: "message: expected text" };
  if (frame.length * 3 > MAX_MESSAGE_BYTES && encoder.encode(frame).length > MAX_MESSAGE_BYTES) return { ok: false, error: "message: too large" };
  let data: unknown;
  try {
    data = JSON.parse(frame);
  } catch {
    return { ok: false, error: "message: not JSON" };
  }
  const r = TableClientSchema.check(data, "");
  if (!r.ok) return r;
  const m = r.value;
  const tiles: Tile[] =
    m.t === "move" && "tile" in m.move
      ? [m.move.tile as Tile]
      : m.t === "claim" && m.claim?.kind === "chow"
        ? (m.claim.tiles as Tile[])
        : m.t === "give"
          ? (m.tiles as Tile[])
          : [];
  if (tiles.some((t) => t.suit === "z" && t.rank > 7)) return { ok: false, error: "tile: honours are 1-7" };
  if (m.t === "claim" && m.claim?.kind === "chow" && m.claim.tiles.some((t) => t.suit === "z")) return { ok: false, error: "claim: no chow of honours" };
  if (m.t === "setup" && !(TURN_TIMERS as readonly number[]).includes(m.settings.timer))
    return { ok: false, error: `settings.timer: one of ${TURN_TIMERS.join(", ")}` };
  if (m.t === "setup" && m.settings.jackpot !== undefined && !(JACKPOTS as readonly number[]).includes(m.settings.jackpot))
    return { ok: false, error: `settings.jackpot: one of ${JACKPOTS.join(", ")}` };
  return r;
}

// ---- What the table sends ----------------------------------------------------

export type TableErrorCode =
  | "badMessage"
  | "tooLarge"
  | "rateLimited"
  | "version"
  | "notJoined"
  | "badToken"
  | "nameTaken"
  | "full"
  | "notHost"
  | "seatTaken"
  | "notSeated"
  | "started" // only in the lobby
  | "notStarted"
  | "seatsNotFull"
  | "notYourTurn"
  | "stale" // a move or claim for a decision that's already gone
  | "illegal" // not a legal move or claim right now
  | "ended"
  | "server"; // the table's own error: logged, the step it failed undone (and tried again)

export type SeatInfo =
  | { kind: "human"; id: string; name: string; connected: boolean; host: boolean }
  | { kind: "bot"; bot: TableBot | typeof MYSTERY_BOT; name: string };

// What this seat may do right now. The table still checks every move.
export interface YourOptions {
  // Your turn: 自摸, kongs, the discards that would declare 叮, and the
  // tiles 食替 bars you from throwing. (Any other tile in hand may go.)
  // `retract`: 嗌錯 - the call you've just made may still be taken back.
  turn: { selfDraw: boolean; kongs: KongMove[]; riichi: Tile[]; forbidden: Tile[]; retract?: boolean } | null;
  // A discard (or a kong being added) you may claim; empty if you can't.
  claims: Claim[];
  // 嗌錯 in a kong's beat (see kongBeat): the kong you've just called may be
  // taken back before it's made.
  retract?: boolean;
}

// What just happened, for the table to show it (a burst, a sound). `auto`:
// the table made that move for the seat - out of time, or away.
export type TableAction =
  | { kind: "discard"; seat: number; tile: Tile; riichi?: boolean; auto?: boolean }
  | { kind: "call"; seat: number; call: "chow" | "pung" | "kong"; from: number }
  | { kind: "kong"; seat: number; concealed: boolean; auto?: boolean }
  | { kind: "win"; seats: number[]; from: number | null; robKong?: boolean; bonusWin?: boolean } // bonusWin: 花糊
  | { kind: "draw" }; // 流局

// How a hand went for one seat (as speech.ts's Outcome).
export type HandOutcome = "win" | "dealIn" | "none";
export const OUTCOMES_KEPT = 5;

export interface TableState {
  code: string;
  version: number; // one higher each send
  host?: string | null; // the host's id (it can pass on: see the Worker's hub.ts)
  phase: "lobby" | "playing" | "ended";
  seats: (SeatInfo | null)[];
  watching: number;
  // ...and who they are, by name - so the players see who's started watching
  // (someone the host has let see every hand, most of all). Absent
  // from a server not yet sending it.
  watchers?: string[];
  watcherIds?: string[]; // (theirs, in the same order - to turn their voice and chat off)
  // Watching: whether you're sent every hand (the host has let you see
  // them all), and your ask to - waiting
  // on the host, or turned down. Absent from a server not yet sending them.
  seeAll?: boolean;
  seeAllAsk?: "waiting" | "no";
  // The host: who's watching and asking to see every hand, and who's
  // watching with every hand shown (theirs to take back).
  seeAllAsks?: { id: string; name: string }[];
  seeAllIds?: { id: string; name: string }[];
  // Nobody's playing a seat themself (bots, 自動) and it's dealt its few
  // hands: the table's waiting for anyone to say they're still watching (`here`).
  asking?: boolean;
  settings: TableSettings;
  totals: number[]; // per seat, over the hands played
  // How each seat's last few hands went (OUTCOMES_KEPT of them), so the
  // bots' talk reads the same streaks on every phone - one that's only
  // just come to the table too. Absent from a server not yet sending it.
  outcomes?: HandOutcome[][];
  hand: number; // hands dealt so far
  // Playing: the decision being waited on, and until when (ms since epoch;
  // null with no timer); `ready` - between hands, who's ready for the next.
  step: number;
  deadline: number | null;
  waitingOn: number[];
  // The time chip: the seats that have used theirs this hand (yours always;
  // another's only once it wouldn't say they can call the discard up now).
  // Absent from a server not yet sending it.
  chips?: number[];
  ready: number[];
  auto: number[]; // seats being played for, until their player is back
  shown: number[]; // the hand over, losing hands hidden: who has shown theirs
  scores: number; // entries in the table's record (GET /tables/<CODE>/scores) - fetch it again when this changes
  pot: number; // 獎池: what's in the pot (see TableSettings.jackpot)
  last: TableAction | null;
  // A second chance, open: the call taking the tile and who made it (table
  // seats), while whoever let a better one go by (`waitingOn`, for them; the
  // calls left in `options`) may change their mind.
  secondChance?: { call: Claim["kind"]; by: number[] } | null;
  // A kong called on the discard, held a beat before it's made (its
  // replacement drawn) - who called it, and when the beat ends (ms) - so
  // everyone sees the 槓, and its caller may take it back (嗌錯) till then.
  kongBeat?: { by: number; endsAt: number } | null;
  // This phone's seat (null for someone watching) and its view of the hand.
  you: number | null;
  view: TableView | null;
  options: YourOptions | null;
}

// Whoever has the walkie-talkie: their id, seat (null: watching) and name.
export interface Talker {
  id: string;
  seat: number | null;
  name: string;
}

// A line in the table's chat. `k` tells it apart; `seat` is null for someone watching.
export interface ChatMessage {
  k: string;
  id: string;
  name: string;
  seat: number | null;
  text: string;
  at: number;
}

export type TableServerMessage =
  | { t: "welcome"; v: number; token: string; id: string; name: string; host: boolean; seat: number | null; rid?: string }
  | { t: "table"; table: TableState }
  | { t: "reaction"; seat: number; r: Reaction }
  | { t: "chat"; m: ChatMessage }
  | { t: "chatLog"; messages: ChatMessage[] } // the last few, on joining
  // Who has the walkie-talkie's floor (null: nobody) - a player, by their
  // seat, or someone watching (seat null) - and their voice.
  | { t: "talking"; talker: Talker | null }
  | { t: "voice"; id: string; seat: number | null; a: string }
  | { t: "error"; code: TableErrorCode; message: string; rid?: string }
  | { t: "pong"; rid?: string };

// The engine's types, as the messages carry them (kept in step by the tests).
export type { Claim, TurnMove };
