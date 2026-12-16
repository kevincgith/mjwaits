// One online table: four seats - people or bots - playing real hands. (What
// every kind of room has in common - joining, tokens, rate limits, expiry -
// is in hub.ts.)
//
// The table holds everything: the wall and all four hands (the engine's
// GameState), and sends each phone only what its seat may see (viewFor). It
// moves the hand on itself (`run`): it waits for a person's move or claim -
// with a deadline when there's a turn timer - and lets bots, and anyone who's
// been away longer than the hold time, act on their own after a short pause
// so the table can follow. Every move is checked against the engine: the
// right step, the right seat, a legal move.
//
// Storage: the whole table is one row ("state"), written once per event - a
// message or the alarm - however many steps that event moved the hand on,
// plus the hub's clock row. The table's record - the hands as a Scores-tab
// game (playLedger.ts), for 戰況 on every phone - is a row per entry, added
// as the hands are played (a few a hand), and fetched by phones over HTTP. (The free plan's daily limit on rows written is
// the one a busy table would meet first.)
//
// Timers share the room's one alarm: the turn deadline, the next bot move,
// and when an away player's seat stops being held. If every person at the
// table is away, nothing moves until someone is back.

import {
  applyTurnMove,
  botTurnMove,
  canFlowerWin,
  handShownAnyway,
  claimMatters,
  SECOND_CHANCE_S,
  TIME_CHIP_FROM_MS,
  RECHOOSE_MIN_MS,
  TIME_CHIP_MS,
  secondChance,
  settleSecondChance,
  chanceAllows,
  claimOptions,
  dealHand,
  forbiddenDiscards,
  canSelfDraw,
  playFeatures,
  kongOptions,
  liveTilesLeft,
  nextHand,
  resolveClaims,
  KONG_BEAT_MS,
  remakeClaim,
  chargeWrongCall,
  takeBackCosts,
  winningClaimSeat,
  tileCensus,
  riichiDiscards,
  riichiForcedDiscard,
  sameTile,
  SEATS,
  surrender,
  swapGive,
  swapTake,
  takersAfter,
  type Claim,
  type GameState,
  type TurnMove,
} from "@mjwaits/shared/engine/game";
import { blindPicks, botGive, botSplit, pileLeft, quickSwap, SWAP_PACE_MS, SWAP_TIMER_S, type SwapRules } from "@mjwaits/shared/engine/swap";
import { botClaimFor, botSurrenders, botTurnMoveFor, MYSTERY_NAME, profileById, randomStyle, rateDiscardsFor } from "@mjwaits/shared/engine/bots";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { mayPeek, viewFor } from "@mjwaits/shared/engine/view";
import type { ScoreEvent, ScoreGame } from "@mjwaits/shared/engine/ledger";
import { newPlayLedger, playEvents } from "@mjwaits/shared/engine/playLedger";
import { engineFor } from "@mjwaits/shared/engine/styles/index";
import { CHAT_GAP_MS, CHAT_HISTORY, cleanChat, PROTOCOL_VERSION, VOICE_MAX_MS, VOICE_QUIET_MS } from "@mjwaits/shared/protocol/limits";
import {
  BOT_SPEEDS,
  DEFAULT_TABLE_SETTINGS,
  MYSTERY_BOT,
  OUTCOMES_KEPT,
  parseTableMessage,
  type ChatMessage,
  type HandOutcome,
  type SeatInfo,
  type TableAction,
  type TableBot,
  type TableClientMessage,
  type TableServerMessage,
  type TableSettings,
  type TableState,
  type Talker,
  type YourOptions,
} from "@mjwaits/shared/protocol/table";
import { Hub, randomHex, Refusal } from "./hub";

// A bot's (or an away player's) move waits this long, so people can follow.
export const BOT_PAUSE_MS = 700;
// A discard that's being called stays on the table this many bot pauses
// first, so everyone sees what was thrown before it's taken.
const CLAIM_PAUSES = 1.6;
// Any other discard, with a person at the table to see it, this many - as
// the Play table's pass (PASS_DELAY_MS): a greyed call shows, and the wait
// is the same whoever holds one.
const PASS_PAUSES = 380 / BOT_PAUSE_MS;
// An engine error: the table tries the same step again this long after.
const RETRY_MS = 30_000;
// How long after something's due the table moves on without its alarm, and
// how far ahead that's kept up: within this a table stays awake regardless.
const BACKSTOP_MS = 1500;
const BACKSTOP_RANGE_MS = 10_000;

// A mystery bot keeps its personality here and nowhere else: phones are
// sent only "mystery".
type SeatRow = { kind: "human"; id: string } | { kind: "bot"; bot: TableBot; mystery?: true };
type Decision = Claim | null | "waiting";
type TableMessage = Exclude<TableClientMessage, { t: "hello" | "ping" }>;

// The whole table: one row.
interface Runtime {
  phase: TableState["phase"];
  seats: (SeatRow | null)[];
  settings: TableSettings;
  game: GameState | null;
  totals: number[];
  hand: number;
  step: number; // one higher at each new decision
  deadline: number | null; // the people being waited on must act by then
  // A person's deadline put aside while their seat is played for (自動): theirs
  // again - not a fresh one - if they take it back on the same step (see retime).
  heldDeadline?: { step: number; at: number } | null;
  botAt: number | null; // when the next bot (or away player) acts
  decisions: Decision[] | null; // a claim window's answers so far
  // People the window passed without asking (see unwait) - asked again if a
  // call that outranked theirs is taken back (嗌錯).
  unwaited?: number[];
  // A second chance, open: the call taking the tile and who made it, while
  // those who let a better one go by may change their mind (see
  // openSecondChance). `chanceSpent`: this window's had one - or was
  // reopened by a 嗌錯, whose caller doesn't get to think again.
  secondChance?: { call: Claim["kind"]; by: number[] } | null;
  chanceSpent?: boolean;
  chanceKept?: Record<number, Claim> | null; // the lesser calls those being asked had made
  ready: number[]; // between hands
  away: Record<number, number>; // seat -> when its player dropped
  watching?: string[]; // people who stood to watch: not sat back down when they reconnect
  // 觀戰: who the host has let see every hand, who's asked and is waiting,
  // and who was told no. (A table set up to show everyone watching every
  // hand, before it was asked for instead, shows no one: settings.observers
  // is ignored.)
  seeAll?: string[];
  seeAllAsks?: string[];
  seeAllNo?: string[];
  auto: number[]; // seats being played for
  last: TableAction | null;
  settled: number; // the last hand whose payments are in `totals`
  // How each seat's last few hands went (won, dealt in, neither) - for the
  // bots' talk, so every phone reads the same streaks (see TableState).
  outcomes?: HandOutcome[][];
  scores: number; // entries in the record
  shown?: number[]; // this hand's end, losing hands hidden: who has shown theirs
  peeks?: Record<number, number>; // after 叮: who's looking at whose tiles, by seat
  pot?: number; // 獎池: what's in the pot (see TableSettings.jackpot)
  // 自動: seats whose people asked the table to play for them (unlike `auto`,
  // kept when they're back) - as the Grandmaster.
  chosen?: number[];
  // The last call a person made (上 / 碰 / 槓), with the discard it came from -
  // for 嗌錯, until their discard. `unwaited`: who the window passed without
  // asking, for it to reopen to.
  // `first`: the first call they made on that discard (嗌錯's cost is by it).
  // `earlier`: 嗌錯 taken on that discard before this call was made (see earlierCalls).
  lastCall?: { before: GameState; decisions: (Claim | null)[]; seat: number; first: Claim["kind"]; unwaited?: number[]; earlier?: { seat: number; kind: Claim["kind"] }[] } | null;
  // 嗌錯 taken: the seat choosing again on the discard, and the first call
  // they made on it - paid for at its resolve if they end with less (see
  // takeBackCosts).
  firstCall?: { seat: number; kind: Claim["kind"] } | null;
  // Others who took a call back on this same discard before that: each
  // still pays at its resolve, whoever takes theirs back after.
  earlierCalls?: { seat: number; kind: Claim["kind"] }[] | null;
  // A person's kong on the discard, held till `endsAt` before it's made (its
  // replacement drawn) - everyone sees the 槓, and they may take it back.
  kongBeat?: { seat: number; endsAt: number } | null;
  overAt?: number; // when the last hand ended
  pausedAt?: number; // when the last person at the table left (see run)
  // The first of the hands in a row that ended with nobody playing a seat
  // themself - every seat a bot's or played for (自動, or its person gone) -
  // and, after WATCH_HANDS of them, the table waiting to be told someone's
  // still watching (see run).
  idleSince?: number | null;
  asking?: boolean;
  // The time chip: who's used theirs this hand (by seat), and at which step.
  chips?: Record<number, number>;
  // The step the discard now up was first asked about (a second chance or a
  // 嗌錯 asks again, a step on): a chip used since is one used on it.
  discardStep?: number;
  discardKey?: string;
}

// A table nobody's playing at themself deals this many hands, then asks
// whoever's there if they're still watching - and waits for a tap: a
// forgotten tab doesn't keep it dealing (and writing) for ever.
export const WATCH_HANDS = 4;

// Someone watching asks the host to see every hand at most this often (a
// no, then asking straight again, would only nag).
const SEE_ALL_ASK_GAP_MS = 15_000;

// Playing a seat for its person (自動): the Grandmaster, as the Play tab's 自動.
const AUTOPLAY_BOT = "grandmaster";
// A table where someone's on 自動, or only observers are left, deals on by
// itself: once the hand's end has played out on their screens (the Play tab's
// WIN_SHOW_MS or DRAW_SHOW_MS) and the result has been up this long (its 自動).
const WIN_SHOW_MS = 4550;
const DRAW_SHOW_MS = 1700;
const AUTOPLAY_NEXT_MS = 4500;
// Between hands, the least time the table waits for someone not yet ready (see readyBy).
const READY_MIN_S = 30;
// At a match's end, how long everyone else here, all ready, waits on a host
// who's here but hasn't said (their phone left open, say) - see readyBy.
const MATCH_HOST_WAIT_S = 5 * 60;

// crypto.getRandomValues as a number in [0, 1), for the wall, the dice and the bots.
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

const sameClaim = (a: Claim, b: Claim) =>
  a.kind === b.kind && (a.kind !== "chow" || (b.kind === "chow" && [...a.tiles].map(key).sort().join() === [...b.tiles].map(key).sort().join()));
const key = (t: Tile) => `${t.suit}${t.rank}`;

export class Table extends Hub<TableMessage> {
  // 2: the table's record (a Scores-tab game) alongside it.
  protected get schema() {
    return 2;
  }

  protected get streamType() {
    return "voice";
  }

  // The walkie-talkie's floor: one talker at a time. Only ever in memory -
  // if the table is put away mid-sentence, the turn just ends.
  private floor: { person: string; seat: number | null; since: number; heard: number } | null = null;

  private rt!: Runtime; // loaded for each event
  // BOT_PAUSE_MS, unless the environment says otherwise (the tests: 0).
  protected pause = this.env.TABLE_PAUSE_MS === undefined ? BOT_PAUSE_MS : Number(this.env.TABLE_PAUSE_MS);
  // A bot's pause at the table's Bot speed (the swap's pace keeps to `pause`).
  private get botPause() {
    return this.pause * BOT_SPEEDS[this.rt.settings.botSpeed ?? "normal"];
  }

  protected initialize() {
    const fresh: Runtime = {
      phase: "lobby",
      seats: [null, null, null, null],
      settings: DEFAULT_TABLE_SETTINGS,
      game: null,
      totals: [0, 0, 0, 0],
      hand: 0,
      step: 0,
      deadline: null,
      botAt: null,
      decisions: null,
      ready: [],
      away: {},
      auto: [],
      last: null,
      settled: 0,
      scores: 0,
    };
    this.setMeta("state", fresh);
  }

  protected get handsOnHost(): boolean {
    return true;
  }

  // The host passes on only to someone with a seat - not to whoever's just
  // watching (who could end the table, or wipe its record with a rematch).
  protected canHost(personId: string): boolean {
    this.load(); // (asked between events - a hello, the alarm: the seats as they are now)
    return this.seatOf(personId) !== null;
  }

  private load(): Runtime {
    this.rt = this.meta<Runtime>("state")!;
    this.staged = [];
    // A game dealt before it kept its first dealer: the table's, from its settings.
    const g = this.rt?.game;
    if (g && g.firstDealer === undefined && this.rt.settings.firstDealer) g.firstDealer = this.rt.settings.firstDealer;
    return this.rt;
  }

  private save() {
    for (const [i, body] of this.staged) this.sql.exec("INSERT INTO record (i, body) VALUES (?, ?)", i, body);
    this.staged = [];
    this.setMeta("state", this.rt);
  }

  protected extraTables() {
    return "CREATE TABLE IF NOT EXISTS record (i INTEGER PRIMARY KEY, body TEXT NOT NULL);";
  }

  // ---- The record -------------------------------------------------------------------

  // What one step of the game scored, into the record.
  private record(before: GameState | null, after: GameState) {
    // Every change passes here: every tile still there after it - logged
    // (play goes on) if not.
    const census = tileCensus(after);
    if (census.total !== census.expected || census.off.length)
      console.error("Tiles not all accounted for", JSON.stringify({ table: this.meta<string>("code"), step: this.rt.step, from: before?.phase.kind, to: after.phase.kind, census }));
    const head = this.meta<ScoreGame>("recordHead");
    if (!head) return;
    this.addToRecord(playEvents(before, after, head.seats, Date.now(), { perDraw: playFeatures(after).tableBonuses ? (this.rt.settings.jackpot ?? 0) : 0, pot: this.rt.pot ?? 0 }));
  }

  // The record's new rows wait with the table (see save), so neither is
  // written without the other.
  private staged: [number, string][] = [];
  private addToRecord(events: ScoreEvent[]) {
    for (const ev of events) this.staged.push([this.rt.scores++, JSON.stringify(ev)]);
  }

  // The table so far as a Scores-tab game, or null before the first deal.
  async scores(): Promise<ScoreGame | null> {
    const head = this.meta<ScoreGame>("recordHead");
    if (!head) return null;
    const events = this.sql.exec<{ body: string }>("SELECT body FROM record ORDER BY i").toArray().map((r) => JSON.parse(r.body) as ScoreEvent);
    return { ...head, events };
  }

  protected parse(frame: string | ArrayBuffer) {
    return parseTableMessage(frame);
  }

  async info(): Promise<{ phase: Runtime["phase"]; seats: (string | null)[] } | null> {
    if (this.meta("code") === null) return null;
    const rt = this.load();
    return { phase: rt.phase, seats: rt.seats.map((s) => (s ? this.seatName(s) : null)) };
  }

  private seatName(s: SeatRow): string {
    if (s.kind === "human") return this.person(s.id)?.name ?? "?";
    if (!s.mystery) return profileById(s.bot).name;
    // Several mystery bots are told apart by number.
    const mysteries = this.rt.seats.filter((x) => x?.kind === "bot" && x.mystery);
    return mysteries.length > 1 ? `${MYSTERY_NAME} ${mysteries.indexOf(s) + 1}` : MYSTERY_NAME;
  }

  private seatOf(personId: string): number | null {
    const i = this.rt.seats.findIndex((s) => s?.kind === "human" && s.id === personId);
    return i >= 0 ? i : null;
  }

  // Whether the table's clock is running for this seat's own decision: its
  // turn, its answer to a discard (not a kong's beat - that's its own short
  // wait), its give or take in a 換牌.
  private onTheClock(seat: number): boolean {
    const g = this.rt.game;
    if (!g || this.actsAlone(seat)) return false;
    if (g.phase.kind === "turn") return g.phase.seat === seat;
    if (g.phase.kind === "claims") return this.rt.decisions?.[seat] === "waiting";
    if (g.phase.kind === "swap") return g.phase.stage === "give" ? !(g.phase.piles as unknown[])[seat] : g.phase.taker === seat;
    return false;
  }

  // The hand just ended a match (JP's 最終排名): the next one waits on people, not a timer.
  private matchOver(): boolean {
    const ph = this.rt.game?.phase;
    return ph?.kind === "over" && !!ph.result.gameEnd;
  }

  // Bots, and people being played for, act on their own.
  private actsAlone(seat: number): boolean {
    return this.rt.seats[seat]?.kind === "bot" || this.rt.auto.includes(seat) || !!this.rt.chosen?.includes(seat);
  }

  protected welcome(id: string, token: string, rid?: string): TableServerMessage {
    this.load();
    return { t: "welcome", v: PROTOCOL_VERSION, token, id, name: this.person(id)!.name, host: this.isHost(id), seat: this.seatOf(id), ...(rid === undefined ? {} : { rid }) };
  }

  // ---- Arriving and leaving ----------------------------------------------------

  // (Someone holding a seat keeps their place, here or not.)
  protected forgettable(personId: string): boolean {
    this.load();
    return this.seatOf(personId) === null;
  }

  protected onArrive(personId: string, watch: boolean) {
    const rt = this.load();
    // In the lobby, someone arriving takes the first empty seat (they can
    // move, or stand to watch) - unless they came to watch.
    if (rt.phase === "lobby" && this.seatOf(personId) === null) {
      if (rt.watching?.includes(personId)) return;
      if (watch) {
        rt.watching = [...(rt.watching ?? []), personId];
        this.save();
        return;
      }
      const free = rt.seats.indexOf(null);
      if (free >= 0) {
        rt.seats[free] = { kind: "human", id: personId };
        this.save();
      }
      return;
    }
    const seat = this.seatOf(personId);
    if (seat === null) {
      // An observer arriving: a table paused for want of anyone to see it goes on.
      if (rt.phase === "playing" && this.seesAll(personId)) {
        const now = Date.now();
        this.advance(now);
        this.save();
        void this.schedule(now);
      }
      return;
    }
    delete rt.away[seat];
    rt.auto = rt.auto.filter((s) => s !== seat);
    const now = Date.now();
    this.advance(now);
    this.retime(now);
    this.save();
    void this.schedule(now);
  }

  protected onLeave(personId: string) {
    if (this.floor?.person === personId) this.setFloor(null);
    const rt = this.load();
    const seat = this.seatOf(personId);
    if (seat === null || rt.phase !== "playing") return;
    rt.away[seat] = Date.now();
    if (rt.peeks) delete rt.peeks[seat];
    // The last person at the table gone: its clocks stop (see run). Others
    // still here: the table moves on at once if it was waiting on this one
    // (the next hand, with everyone else ready).
    if (!this.attended()) rt.pausedAt ??= Date.now();
    else this.advance(Date.now());
    this.save();
    void this.schedule();
  }

  // ---- Messages -------------------------------------------------------------------

  // Everyone who's joined hears who has the floor.
  private setFloor(floor: Table["floor"]) {
    this.floor = floor;
    const talker = this.talker();
    for (const [ws, c] of this.conns()) if (c.person) this.send(ws, { t: "talking", talker });
  }

  private talker(): Talker | null {
    const floor = this.floor;
    return floor ? { id: floor.person, seat: floor.seat, name: this.person(floor.person)?.name ?? "?" } : null;
  }

  private talk(personId: string, on: boolean, ws: WebSocket) {
    if (!on) {
      if (this.floor?.person === personId) this.setFloor(null);
      return;
    }
    // (Watching too: anyone at the table may talk.)
    this.load();
    const seat = this.seatOf(personId);
    const now = Date.now();
    const held = this.floor;
    if (held && held.person !== personId && now - held.heard <= VOICE_QUIET_MS && now - held.since <= VOICE_MAX_MS + VOICE_QUIET_MS) {
      this.send(ws, { t: "talking", talker: this.talker() });
      return;
    }
    this.setFloor({ person: personId, seat, since: now, heard: now });
  }

  // A frame goes straight out to everyone else; nothing is read or written
  // (ten of these a second), and only whoever has the floor is heard.
  private relayVoice(personId: string, a: string, from: WebSocket) {
    const floor = this.floor;
    if (floor?.person !== personId) return;
    const now = Date.now();
    if (now - floor.since > VOICE_MAX_MS + VOICE_QUIET_MS) return this.setFloor(null);
    floor.heard = now;
    for (const [ws, c] of this.conns(from)) if (c.person && c.person !== personId) this.send(ws, { t: "voice", id: personId, seat: floor.seat, a });
  }

  // A line of chat: kept with the table (the last few), for whoever joins.
  private chatAt = new Map<string, number>();
  private chat(personId: string, raw: string) {
    const text = cleanChat(raw);
    if (!text) throw new Refusal("badMessage", "say something first");
    const now = Date.now();
    if (now - (this.chatAt.get(personId) ?? 0) < CHAT_GAP_MS) throw new Refusal("rateLimited", "a little slower");
    this.chatAt.set(personId, now);
    this.load();
    const m: ChatMessage = { k: `${now.toString(36)}${randomHex(2)}`, id: personId, name: this.person(personId)!.name, seat: this.seatOf(personId), text, at: now };
    this.setMeta("chat", [...(this.meta<ChatMessage[]>("chat") ?? []), m].slice(-CHAT_HISTORY));
    for (const [ws, c] of this.conns()) if (c.person) this.send(ws, { t: "chat", m });
  }

  protected onWelcomed(ws: WebSocket) {
    const messages = this.meta<ChatMessage[]>("chat");
    if (messages?.length) this.send(ws, { t: "chatLog", messages });
  }

  // Whether anyone's here for the table to play on for: someone seated, or
  // someone watching it who's sent every hand (a table of bots, say).
  private attended(online = this.online()): boolean {
    return this.rt.seats.some((s) => s?.kind === "human" && online.has(s.id)) || this.watchedOpen(online);
  }

  // Whether this person, watching, is sent every hand: the host has let them see all.
  private seesAll(personId: string): boolean {
    return !!this.rt.seeAll?.includes(personId);
  }

  // Whether someone here is watching with every hand open.
  private watchedOpen(online = this.online()): boolean {
    return [...online].some((id) => this.seatOf(id) === null && this.seesAll(id));
  }

  // Asking the host to see every hand, at most this often (after a no, say).
  private seeAllAskedAt = new Map<string, number>();

  protected async act(personId: string, msg: TableMessage, ws: WebSocket) {
    if (msg.t === "chat") return this.chat(personId, msg.text);
    if (msg.t === "voice") return this.relayVoice(personId, msg.a, ws);
    if (msg.t === "talk") return this.talk(personId, msg.on, ws);
    try {
      this.apply(personId, msg);
    } catch (e) {
      this.load(); // nothing of it kept
      throw e;
    }
    if (msg.t === "react") return;
    const now = Date.now();
    this.advance(now);
    this.save();
    // (Someone's taken a seat: with the host long gone, the table's theirs.
    // After the save - it reads the seats as they're stored.)
    if (msg.t === "sit") this.reconsiderHost();
    this.changed();
    await this.schedule(now);
  }

  // What a message changes, before the table moves on from it.
  private apply(personId: string, msg: TableMessage) {
    const rt = this.load();
    const host = this.isHost(personId);
    const mine = this.seatOf(personId);
    const lobby = () => {
      if (rt.phase !== "lobby") throw new Refusal("started", "the game has started");
    };
    const playing = () => {
      if (rt.phase === "lobby") throw new Refusal("notStarted", "the game hasn't started");
      if (rt.phase === "ended") throw new Refusal("ended", "the table has finished");
    };
    const hostOnly = () => {
      if (!host) throw new Refusal("notHost", "only the host can do that");
    };
    const seated = (): number => {
      if (mine === null) throw new Refusal("notSeated", "only the players at the table can do that");
      return mine;
    };
    switch (msg.t) {
      case "sit": {
        lobby();
        const taken = rt.seats[msg.seat];
        if (taken && !(taken.kind === "human" && taken.id === personId)) throw new Refusal("seatTaken", "someone is in that seat");
        if (mine !== null) rt.seats[mine] = null;
        rt.seats[msg.seat] = { kind: "human", id: personId };
        rt.watching = (rt.watching ?? []).filter((id) => id !== personId);
        break;
      }
      case "stand":
        lobby();
        if (mine !== null) rt.seats[mine] = null;
        rt.watching = [...(rt.watching ?? []).filter((id) => id !== personId), personId];
        break;
      case "setBot": {
        lobby();
        hostOnly();
        const taken = rt.seats[msg.seat];
        // (Someone who's left - their phone no longer at the table - the host can clear.)
        if (taken?.kind === "human" && this.online().has(taken.id)) throw new Refusal("seatTaken", "someone is in that seat");
        rt.seats[msg.seat] = !msg.bot
          ? null
          : msg.bot === MYSTERY_BOT
            ? { kind: "bot", bot: randomStyle(random) as TableBot, mystery: true }
            : { kind: "bot", bot: msg.bot };
        break;
      }
      case "setup":
        lobby();
        hostOnly();
        // A style's rules read through its engine (anything else dropped).
        rt.settings =
          msg.settings.style && !engineFor(msg.settings.style).builtIn
            ? { ...msg.settings, styleRules: engineFor(msg.settings.style).rulesOf(msg.settings.styleRules) as typeof msg.settings.styleRules }
            : (({ style: _s, styleRules: _r, ...rest }) => rest)(msg.settings);
        break;
      case "start": {
        lobby();
        hostOnly();
        if (rt.seats.some((s) => s === null)) throw new Refusal("seatsNotFull", "every seat needs a player or a bot");
        rt.game = dealHand(
          { dealer: rt.settings.firstDealer, roundWind: 1, dealerStreak: 0, multiWin: rt.settings.multiWin, ...(rt.settings.fanXue === false ? { noFanXue: true } : {}), ...(rt.settings.baoZimo === false ? { noBaoZimo: true } : {}), ...(rt.settings.secondChance === false ? { noSecondChance: true } : {}), ...(rt.settings.swapRules ? { swapRules: rt.settings.swapRules as SwapRules } : {}), ...(rt.settings.style ? { style: rt.settings.style, styleRules: rt.settings.styleRules } : {}) },
          undefined,
          random
        );
        this.justDealt = true;
        rt.pot = 0;
        rt.phase = "playing";
        delete rt.pausedAt; // (a pause from the last game's no part of this one)
        // The record starts with the first deal (its dice and flowers).
        this.setMeta("recordHead", newPlayLedger(rt.seats.map((x) => this.seatName(x!)), rt.settings.firstDealer, Date.now(), `table-${this.meta("code")}`, rt.game));
        this.record(null, rt.game);
        rt.hand = 1;
        rt.step = 1;
        rt.chips = {};
        rt.totals = [0, 0, 0, 0];
        rt.outcomes = [[], [], [], []];
        // Anyone seated but not here is away from the first deal.
        const online = this.online();
        rt.seats.forEach((s, i) => s?.kind === "human" && !online.has(s.id) && (rt.away[i] = Date.now()));
        this.collectBonuses();
        this.newDecision(Date.now());
        break;
      }
      case "move": {
        playing();
        const seat = seated();
        const g = rt.game!;
        if (msg.step !== rt.step) throw new Refusal("stale", "that turn has passed");
        if (g.phase.kind !== "turn" || g.phase.seat !== seat || this.actsAlone(seat)) throw new Refusal("notYourTurn", "it isn't your turn");
        this.applyMove(seat, msg.move as TurnMove, "refuse");
        break;
      }
      case "claim": {
        playing();
        const seat = seated();
        const g = rt.game!;
        if (msg.step !== rt.step) throw new Refusal("stale", "that discard has gone");
        if (g.phase.kind !== "claims" || rt.decisions?.[seat] !== "waiting") throw new Refusal("notYourTurn", "nothing to claim right now");
        const claim = msg.claim as Claim | null;
        if (claim && !claimOptions(g, seat).some((o) => sameClaim(o, claim))) throw new Refusal("illegal", "you can't make that claim");
        if (claim && rt.secondChance && !this.chanceClaim(claim)) throw new Refusal("illegal", "that call has gone");
        rt.decisions![seat] = claim;
        break;
      }
      case "give": {
        playing();
        const seat = seated();
        const g = rt.game!;
        if (msg.step !== rt.step) throw new Refusal("stale", "that give has passed");
        if (g.phase.kind !== "swap" || g.phase.stage !== "give" || g.phase.piles[seat] || this.actsAlone(seat)) throw new Refusal("notYourTurn", "nothing to give right now");
        this.swapStep(() => swapGive(g, seat, msg.tiles as Tile[], random), true);
        break;
      }
      case "take": {
        playing();
        const seat = seated();
        const g = rt.game!;
        if (msg.step !== rt.step) throw new Refusal("stale", "that take has passed");
        if (g.phase.kind !== "swap" || g.phase.stage !== "take" || g.phase.taker !== seat || this.actsAlone(seat)) throw new Refusal("notYourTurn", "it isn't your take");
        this.swapStep(() => swapTake(g, seat, msg.picks), true);
        break;
      }
      case "retract": {
        playing();
        const seat = seated();
        if (msg.step !== rt.step) throw new Refusal("stale", "that call has passed");
        if (!this.canRetract(seat)) throw new Refusal("illegal", "that call can't be taken back now");
        this.retract(seat);
        break;
      }
      case "autoplay": {
        playing();
        const seat = seated();
        const chosen = (rt.chosen ??= []).filter((s) => s !== seat);
        rt.chosen = msg.on ? [...chosen, seat] : chosen;
        this.retime(Date.now());
        break;
      }
      case "extend": {
        // The time chip: ten seconds more on the clock you're being waited
        // on by - once a hand each, and only as it runs out.
        playing();
        const seat = seated();
        if (msg.step !== rt.step) throw new Refusal("stale", "that turn has passed");
        const now = Date.now();
        // (Not the few seconds of a second chance: that's a look, not a turn.)
        if (rt.deadline === null || rt.secondChance || !this.onTheClock(seat)) throw new Refusal("notYourTurn", "there's no clock running for you");
        if (rt.chips?.[seat] !== undefined) throw new Refusal("illegal", "your time chip's been used this hand");
        // (A little grace over the app's own "under five seconds": the message takes a moment.)
        if (rt.deadline - now > TIME_CHIP_FROM_MS + 1500) throw new Refusal("illegal", "there's time enough yet");
        rt.deadline = Math.max(rt.deadline, now) + TIME_CHIP_MS;
        rt.chips = { ...(rt.chips ?? {}), [seat]: rt.step };
        break;
      }
      case "askSeeAll": {
        if (mine !== null) throw new Refusal("illegal", "only someone watching can ask that");
        const without = (ids: string[] | undefined) => (ids ?? []).filter((id) => id !== personId);
        rt.seeAllAsks = without(rt.seeAllAsks);
        if (!msg.on || this.seesAll(personId)) break;
        // The host watching: theirs to let.
        if (host) {
          rt.seeAll = [...without(rt.seeAll), personId];
          rt.seeAllNo = without(rt.seeAllNo);
          break;
        }
        const now = Date.now();
        if (now - (this.seeAllAskedAt.get(personId) ?? 0) < SEE_ALL_ASK_GAP_MS) throw new Refusal("rateLimited", "ask again in a little while");
        this.seeAllAskedAt.set(personId, now);
        rt.seeAllNo = without(rt.seeAllNo);
        rt.seeAllAsks.push(personId);
        break;
      }
      case "answerSeeAll": {
        hostOnly();
        // Let see all already: a no takes it back (they can ask again).
        if (!msg.ok && msg.id !== personId && this.seesAll(msg.id)) {
          rt.seeAll = rt.seeAll!.filter((id) => id !== msg.id);
          rt.seeAllNo = [...(rt.seeAllNo ?? []).filter((id) => id !== msg.id), msg.id];
          break;
        }
        // (Gone from the asks - they stopped asking, or sat down: nothing to answer.)
        if (!rt.seeAllAsks?.includes(msg.id)) break;
        rt.seeAllAsks = rt.seeAllAsks.filter((id) => id !== msg.id);
        if (msg.ok) rt.seeAll = [...(rt.seeAll ?? []).filter((id) => id !== msg.id), msg.id];
        else rt.seeAllNo = [...(rt.seeAllNo ?? []).filter((id) => id !== msg.id), msg.id];
        break;
      }
      case "here":
        // Still watching (anyone at the table, seated or not): it deals on.
        playing();
        rt.idleSince = rt.hand + 1; // (the next few hands count afresh)
        rt.asking = false;
        break;
      case "ready": {
        playing();
        const seat = seated();
        if (rt.game?.phase.kind !== "over") throw new Refusal("notYourTurn", "the hand isn't over");
        if (!rt.ready.includes(seat)) rt.ready.push(seat);
        // (Asked if anyone's still watching: "Next hand" says so too.)
        if (rt.asking) {
          rt.idleSince = rt.hand + 1;
          rt.asking = false;
        }
        break;
      }
      case "peek": {
        playing();
        const seat = seated();
        const peeks = (rt.peeks ??= {});
        // (Not allowed by the time it got here - the hand's just ended, say: no look.)
        if (msg.seat !== null && rt.settings.peeking !== false && rt.game && mayPeek(rt.game, seat, msg.seat)) peeks[seat] = msg.seat;
        else delete peeks[seat];
        break;
      }
      case "show": {
        playing();
        const seat = seated();
        if (rt.game?.phase.kind !== "over") throw new Refusal("notYourTurn", "the hand isn't over");
        if (!(rt.shown ??= []).includes(seat)) rt.shown.push(seat);
        break;
      }
      case "surrender": {
        playing();
        const seat = seated();
        const before = rt.game!;
        try {
          rt.game = surrender(before, msg.holder, seat);
        } catch {
          throw new Refusal("illegal", "that 拉 can't be surrendered now");
        }
        this.record(before, rt.game);
        break;
      }
      case "end":
        hostOnly();
        rt.phase = "ended";
        rt.deadline = null;
        rt.botAt = null;
        // (Nothing left waiting to be answered: not "Still watching?", nor a kong's beat.)
        rt.asking = false;
        rt.idleSince = null;
        rt.kongBeat = null;
        break;
      case "rematch": {
        hostOnly();
        if (rt.phase !== "ended") throw new Refusal("illegal", "the table hasn't finished");
        // Back to the lobby: the same seats and rules, a new game and record.
        Object.assign(rt, {
          phase: "lobby",
          game: null,
          totals: [0, 0, 0, 0],
          hand: 0,
          step: 0,
          deadline: null,
          botAt: null,
          decisions: null,
          ready: [],
          away: {},
          auto: [],
          last: null,
          settled: 0,
          scores: 0,
          shown: [],
          peeks: {},
          pot: 0,
          chosen: [],
          lastCall: null,
          chips: {},
          idleSince: null,
          asking: false,
        } satisfies Partial<Runtime>);
        this.sql.exec("DELETE FROM record");
        this.setMeta("recordHead", null);
        break;
      }
      case "react": {
        // Straight out to everyone - not stored, not a change to the table.
        const seat = seated();
        for (const [ws, c] of this.conns()) if (c.person) this.send(ws, { t: "reaction", seat, r: msg.r });
        return;
      }
    }
  }

  // Who acts on the decision in hand has changed (someone back, 自動 on or
  // off): a bot's pause only while a bot (or someone played for) has it to
  // make, and a person's time running - from now, if it wasn't. A deadline
  // set aside while the seat was played for comes back as it was, not
  // restarted - or 自動 off and on again would stall the table for good. (If
  // it's gone by, the move is made for them at once.)
  private retime(now: number) {
    const rt = this.rt;
    const ph = rt.game?.phase;
    if (rt.phase !== "playing" || !ph) return;
    // (A claim window keeps its own - see newDecision; between hands, readyBy.)
    const yet = ph.kind === "turn" ? [ph.seat] : ph.kind === "swap" ? (ph.stage === "give" ? [0, 1, 2, 3].filter((s) => !ph.piles[s]) : [ph.taker]) : null;
    if (!yet) return;
    if (!yet.some((s) => this.actsAlone(s))) rt.botAt = null;
    const limit = ph.kind === "swap" ? SWAP_TIMER_S : rt.settings.timer;
    if (!yet.some((s) => !this.actsAlone(s))) {
      if (rt.deadline !== null) rt.heldDeadline = { step: rt.step, at: rt.deadline };
      rt.deadline = null;
    } else if (rt.deadline === null && limit) rt.deadline = rt.heldDeadline?.step === rt.step ? rt.heldDeadline.at : now + limit * 1000;
  }

  // ---- Moving the hand on -------------------------------------------------------------

  // A new decision: count it, and set who's waited on until when. A claim
  // window reopened (嗌錯) keeps the answers already given (`answered`;
  // undefined: asked again).
  private newDecision(now: number, answered?: (Claim | null | undefined)[]) {
    const rt = this.rt;
    const g = rt.game!;
    rt.step++;
    // A discard asked about for the first time (see discardStep).
    if (g.phase.kind === "claims") {
      const key = `${rt.hand}.${g.discardsMade}.${g.phase.robKong ? 1 : 0}`;
      if (rt.discardKey !== key) {
        rt.discardKey = key;
        rt.discardStep = rt.step;
      }
    }
    rt.deadline = null;
    rt.heldDeadline = null;
    rt.botAt = null;
    rt.decisions = null;
    rt.unwaited = [];
    rt.secondChance = null;
    rt.chanceSpent = false;
    rt.chanceKept = null;
    rt.firstCall = null;
    rt.earlierCalls = null;
    rt.kongBeat = null;
    const timer = rt.settings.timer * 1000;
    if (g.phase.kind === "turn") {
      // The dealer's first turn after 換牌 waits for its last rows to join the
      // hands; straight after the deal, for its dice.
      const settle = this.swapJustEnded ? this.swapWait("settle") : this.justDealt ? this.swapWait("deal") : 0;
      this.swapJustEnded = false;
      this.justDealt = false;
      if (this.actsAlone(g.phase.seat)) rt.botAt = now + settle + this.botPause;
      else if (timer) rt.deadline = now + settle + timer;
    } else if (g.phase.kind === "swap") {
      // 換牌: everyone gives at once (one decision for the round's give), then
      // each takes in turn - each step once the last has been seen (the dice,
      // a take's flight, a round's rows; see SWAP_PACE_MS).
      const ph = g.phase;
      this.justDealt = false; // (the deal's dice are in "dice")
      const given = this.giveJustMade;
      this.giveJustMade = false;
      const wait = this.swapWait(ph.stage === "give" ? (ph.round === 1 ? "dice" : "settle") : ph.took.length ? (quickSwap(g.swapRules) ? "quickTake" : "take") : given ? "given" : "none");
      const alone = ph.stage === "give" ? [0, 1, 2, 3].some((s) => !ph.piles[s] && this.actsAlone(s)) : this.actsAlone(ph.taker);
      const people = ph.stage === "give" ? [0, 1, 2, 3].some((s) => !ph.piles[s] && !this.actsAlone(s)) : !this.actsAlone(ph.taker);
      if (alone) rt.botAt = now + wait + this.botPause;
      if (people) rt.deadline = now + wait + SWAP_TIMER_S * 1000;
    } else if (g.phase.kind === "claims") {
      // Bots and away players answer at once; people with something to claim
      // are waited on; everyone else passes.
      rt.decisions = Array.from({ length: SEATS }, (_, seat): Decision => {
        if (g.phase.kind !== "claims" || seat === g.phase.from || claimOptions(g, seat).length === 0) return null;
        if (answered?.[seat] !== undefined) return answered[seat];
        return this.actsAlone(seat) ? this.aloneClaim(seat) : "waiting";
      });
      this.unwait();
      if (timer && rt.decisions.includes("waiting")) rt.deadline = now + timer;
      // Only bots (or away players) answered, and one calls: the discard
      // stays on the table a moment before it's taken. (If someone was
      // waited on, everyone has already seen it.)
      if (!rt.decisions.includes("waiting") && rt.decisions.some((x) => x !== null) && this.pause > 0) rt.botAt = now + this.botPause * CLAIM_PAUSES;
      // Passed by all: a moment still while a person sees it (see PASS_PAUSES).
      else if (!rt.decisions.includes("waiting") && this.pause > 0) {
        const from = g.phase.from;
        if (this.watchedOpen() || [0, 1, 2, 3].some((seat) => seat !== from && rt.seats[seat]?.kind === "human" && !this.actsAlone(seat))) rt.botAt = now + this.botPause * PASS_PAUSES;
      }
    } else {
      rt.ready = [];
    }
  }

  // ---- 換牌 -----------------------------------------------------------------------------

  // Set when this step ended the swap, for the dealer's first turn (newDecision) - the same event.
  private swapJustEnded = false;
  // Set when a hand's just been dealt, likewise: its dice roll before the dealer's first turn.
  private justDealt = false;
  // Set when a person's give ended the round's give: the first take waits for
  // its tiles to land in their pile (they fly there on their screen).
  private giveJustMade = false;

  // A pause in the swap's pace (SWAP_PACE_MS), at the table's speed (none in the tests).
  private swapWait(kind: keyof typeof SWAP_PACE_MS | "none"): number {
    return kind === "none" ? 0 : Math.round((SWAP_PACE_MS[kind] * this.pause) / BOT_PAUSE_MS);
  }

  // One step of the swap - a give (or several at once) or a take. While the
  // round's give goes on, it's still the same decision: whoever's yet to
  // give keeps their step and their time. A person's (`person`) that the
  // engine turns down is refused; one the table made for a seat is its own
  // error (see advance).
  private swapStep(change: () => GameState, person = false) {
    const rt = this.rt;
    const before = rt.game!;
    let next: GameState;
    try {
      next = change();
    } catch (e) {
      if (person) throw new Refusal("illegal", e instanceof Error ? e.message : "not allowed");
      throw e;
    }
    rt.game = next;
    this.record(before, next);
    rt.last = null;
    this.collectBonuses();
    const b = before.phase;
    const a = next.phase;
    if (b.kind === "swap" && a.kind === "swap" && b.stage === "give" && a.stage === "give" && a.round === b.round) {
      this.retime(Date.now());
      return;
    }
    if (b.kind === "swap" && a.kind !== "swap") this.swapJustEnded = true;
    if (person && b.kind === "swap" && a.kind === "swap" && b.stage === "give" && a.stage === "take") this.giveJustMade = true;
    this.newDecision(Date.now());
  }

  // A take made for a seat: an even one, blind - as a bot takes, or the one-tap take.
  private blindTake(g: GameState, seat: number): number[][] {
    const ph = g.phase;
    if (ph.kind !== "swap") return [[], [], [], []];
    const even = botSplit(ph.piles.map(pileLeft), seat, takersAfter(ph, g.dealer), ph.count, random);
    return ph.piles.map((pile, s) => (pile ? blindPicks(pile, even[s], random) : []));
  }

  // The bots (and anyone being played for) yet to give: all at once.
  private giveForAll(seats: number[]) {
    this.swapStep(
      () =>
        seats.reduce((st, s) => {
          const ph = st.phase;
          return ph.kind === "swap" ? swapGive(st, s, botGive(st.players[s].hand, ph.count, random), random) : st;
        }, this.rt.game!)
    );
  }

  // `auto`: the table is moving for a person (out of time, or away).
  private applyMove(seat: number, move: TurnMove, onIllegal: "refuse" | "fallback", auto = false) {
    const rt = this.rt;
    let next: GameState;
    try {
      next = applyTurnMove(rt.game!, move);
    } catch (e) {
      if (onIllegal === "refuse") throw new Refusal("illegal", e instanceof Error ? e.message : "not a legal move");
      move = botTurnMove(rt.game!); // (and it's this one that's shown)
      next = applyTurnMove(rt.game!, move);
    }
    const before = rt.game!;
    rt.game = next;
    rt.lastCall = null; // any move ends the chance to take back a call
    this.record(before, next);
    const by = auto ? { auto: true } : {};
    if (move.kind === "discard" && next.phase.kind === "claims" && !next.phase.robKong) rt.last = { kind: "discard", seat, tile: move.tile, ...(move.riichi ? { riichi: true } : {}), ...by };
    else if (move.kind === "concealedKong" || move.kind === "addedKong") rt.last = { kind: "kong", seat, concealed: move.kind === "concealedKong", ...by };
    this.collectBonuses();
    this.afterStep(before);
  }

  // A claim window's people whose answer can no longer change who takes the
  // discard (a run, once someone's called a pung): passed, not waited for.
  private unwait() {
    const g = this.rt.game!;
    const d = this.rt.decisions!;
    const known = d.map((x) => (x === "waiting" ? undefined : x));
    for (let s = 0; s < SEATS; s++)
      if (d[s] === "waiting" && !claimMatters(g, known, s)) {
        d[s] = null;
        (this.rt.unwaited ??= []).push(s);
      }
  }

  // What a second chance still allows.
  private chanceClaim(c: Claim): boolean {
    return !!this.rt.secondChance && chanceAllows(this.rt.secondChance.call, c);
  }

  // Everyone has answered, and someone's taking the tile: whoever let a
  // better call go by may change their mind, for a moment - a new step, with
  // only those calls (see secondChance). Bots, and anyone played for, join a
  // win at once - the hand's ending - and otherwise leave things as they
  // left them. False if nobody's asked.
  private openSecondChance(now: number): boolean {
    const rt = this.rt;
    if (rt.chanceSpent) return false;
    rt.chanceSpent = true;
    const chance = secondChance(rt.game!, rt.decisions!.map((d) => (d === "waiting" ? null : d)));
    if (!chance) return false;
    const { by, asked } = settleSecondChance(chance, rt.decisions!, (seat) => this.actsAlone(seat));
    if (!asked.length) return false;
    rt.secondChance = { call: chance.call, by };
    rt.step++;
    rt.heldDeadline = null;
    rt.botAt = null;
    rt.chanceKept = {};
    for (const o of asked) {
      const had = rt.decisions![o.seat];
      if (had && had !== "waiting") rt.chanceKept[o.seat] = had;
      rt.decisions![o.seat] = "waiting";
    }
    rt.deadline = now + SECOND_CHANCE_S * 1000;
    return true;
  }

  // The window's answers, settled. (Whoever let a second chance go by still
  // has the call they'd made.)
  private answers(): (Claim | null)[] {
    const rt = this.rt;
    return rt.decisions!.map((d, seat) => (d === "waiting" || d === null ? (rt.chanceKept?.[seat] ?? null) : d));
  }

  // A person's kong taking the tile is held a beat before it's made (see
  // KONG_BEAT_MS): everyone sees the 槓, and they may take it back (嗌錯).
  // True while it's held.
  private holdKong(now: number): boolean {
    const rt = this.rt;
    if (rt.kongBeat) {
      if (now >= rt.kongBeat.endsAt) return false;
      rt.botAt = rt.kongBeat.endsAt;
      return true;
    }
    const decisions = this.answers();
    const seat = winningClaimSeat(rt.game!, decisions);
    if (seat === null || decisions[seat]?.kind !== "kong" || rt.seats[seat]?.kind !== "human" || this.actsAlone(seat)) return false;
    rt.kongBeat = { seat, endsAt: now + KONG_BEAT_MS };
    rt.botAt = rt.kongBeat.endsAt;
    return true;
  }

  private resolve() {
    const rt = this.rt;
    const before = rt.game!;
    const decisions = this.answers();
    rt.kongBeat = null;
    // Chosen again after 嗌錯: paid for if it ends with less (see takeBackCosts).
    const first = rt.firstCall;
    const earlier = (rt.earlierCalls ?? []).filter((e) => e.seat !== first?.seat);
    rt.game = first ? remakeClaim(before, decisions, first.seat, decisions[first.seat], first.kind) : resolveClaims(before, decisions);
    for (const e of earlier) if (takeBackCosts(e.kind, decisions[e.seat]?.kind ?? null)) rt.game = chargeWrongCall(rt.game, e.seat);
    const taken = [...earlier, ...(first ? [first] : [])];
    this.record(before, rt.game);
    const g = rt.game;
    // A person's call (not a win), for 嗌錯 - until their discard.
    const caller = g.phase.kind === "turn" ? g.phase.seat : null;
    const call = caller === null ? null : decisions[caller];
    const unwaited = rt.unwaited?.length ? { unwaited: rt.unwaited } : {};
    rt.lastCall =
      caller !== null && call && call.kind !== "win" && rt.seats[caller]?.kind === "human" && !this.actsAlone(caller)
        ? // (Chosen again after a 嗌錯 already, this one stands: one take-back to a discard.)
          first?.seat === caller
          ? null
          : { before, decisions, seat: caller, first: call.kind, ...unwaited, ...(taken.length ? { earlier: taken } : {}) }
        : null;
    // The turn on a call (下家's too: a pung or kong as well as a run).
    if (before.phase.kind === "claims" && g.phase.kind === "turn") {
      const claim = decisions[g.phase.seat];
      if (claim && claim.kind !== "win") rt.last = { kind: "call", seat: g.phase.seat, call: claim.kind, from: before.phase.from };
    }
    this.collectBonuses();
    this.afterStep(before);
  }

  // After the engine moved: note a finished hand's result, then the next decision.
  private afterStep(before: GameState) {
    const rt = this.rt;
    const g = rt.game!;
    if (g.phase.kind === "over" && before.phase.kind !== "over") {
      rt.overAt = Date.now();
      const r = g.phase.result;
      rt.last = r.winner === null ? { kind: "draw" } : { kind: "win", seats: [r.winner, ...(r.alsoWon ?? []).map((w) => w.winner)], from: r.from, ...(r.robKong ? { robKong: true } : {}), ...(r.bonusWin ? { bonusWin: true } : {}) };
      if (rt.settled < rt.hand) {
        for (let i = 0; i < SEATS; i++) rt.totals[i] += r.deltas[i];
        // 獎池: a draw puts everyone's share in; a 自摸 takes the lot.
        const share = playFeatures(g).tableBonuses ? (rt.settings.jackpot ?? 0) : 0;
        if (r.winner === null && share > 0) {
          for (let i = 0; i < SEATS; i++) rt.totals[i] -= share;
          rt.pot = (rt.pot ?? 0) + share * SEATS;
        } else if (r.winner !== null && r.from === null && (rt.pot ?? 0) > 0) {
          rt.totals[r.winner] += rt.pot!;
          rt.pot = 0;
        }
        // (A hand with more than one winner counts as a win for each.)
        const winners = r.winner === null ? [] : [r.winner, ...(r.alsoWon ?? []).map((w) => w.winner)];
        const was = rt.outcomes ?? [[], [], [], []];
        rt.outcomes = was.map((o, i) => [...o, winners.includes(i) ? "win" : r.from === i ? "dealIn" : "none"].slice(-OUTCOMES_KEPT) as HandOutcome[]);
        rt.settled = rt.hand;
      }
    }
    this.newDecision(Date.now());
  }

  // 嗌錯: whether `seat` can still take back their call - their kong in its
  // beat; or their chow or pung, it's their turn off it and they've neither
  // discarded nor melded since. (Not a kong once made: its replacement tile
  // has been drawn.)
  private canRetract(seat: number): boolean {
    const c = this.rt.lastCall;
    const g = this.rt.game;
    // (No 嗌錯 where the style has none - JP.)
    if (g && playFeatures(g).takeBack === false) return false;
    // (A kong's beat - unless it's the kong chosen after a 嗌錯: that one stands.)
    if (this.rt.kongBeat?.seat === seat && g?.phase.kind === "claims") return this.rt.firstCall?.seat !== seat;
    return (
      !!c &&
      !!g &&
      c.seat === seat &&
      c.decisions[seat]?.kind !== "kong" &&
      g.phase.kind === "turn" &&
      g.phase.seat === seat &&
      g.discardsMade === c.before.discardsMade &&
      g.players[seat].melds.length === c.before.players[seat].melds.length + 1
    );
  }

  // 嗌錯: the call taken back, and its caller choosing again on the same
  // discard - back on the table as it was, anything paid since handed back -
  // with everyone else's answers kept (asked again: anyone the window passed
  // without asking, as the call taken back outranked theirs). Paid for at the
  // resolve if they end with less than they first called (see
  // takeBackCosts). In a kong's beat nothing's been made: the window simply
  // reopens to them.
  private retract(seat: number) {
    const rt = this.rt;
    let decisions: (Claim | null)[];
    let first: Claim["kind"];
    let unwaited: number[];
    let earlier: { seat: number; kind: Claim["kind"] }[];
    if (rt.kongBeat?.seat === seat) {
      decisions = this.answers();
      first = rt.firstCall?.seat === seat ? rt.firstCall.kind : "kong";
      unwaited = rt.unwaited ?? [];
      earlier = [...(rt.earlierCalls ?? []), ...(rt.firstCall && rt.firstCall.seat !== seat ? [rt.firstCall] : [])];
    } else {
      const c = rt.lastCall!;
      const now = rt.game!;
      const kept = c.before.tableBonuses?.length ?? 0;
      for (const b of (now.tableBonuses ?? []).slice(kept)) if (b.paid) for (let i = 0; i < SEATS; i++) rt.totals[i] -= b.deltas[i];
      const back = JSON.parse(JSON.stringify(c.before)) as GameState;
      back.tableBonuses = back.tableBonuses?.map((b, i) => ({ ...b, paid: now.tableBonuses?.[i]?.paid ?? b.paid }));
      rt.game = back;
      this.record(now, back);
      decisions = c.decisions;
      first = c.first;
      unwaited = c.unwaited ?? [];
      earlier = c.earlier ?? [];
      rt.lastCall = null;
      rt.last = null;
    }
    // (The only call they had: nothing to choose again - let go at once.)
    const only = claimOptions(rt.game!, seat).length === 1;
    // Choosing again runs on the clock they had - what's left of it (a few
    // seconds at least, to choose in) - not a fresh one: a take-back isn't
    // more time.
    const had = rt.deadline;
    const now = Date.now();
    this.newDecision(now, decisions.map((d, s) => (s === seat ? (only ? null : undefined) : unwaited.includes(s) ? undefined : d)));
    // (Unless the window now asks someone it had passed by: they've had no
    // clock on this tile yet, and get a whole one.)
    const asked = unwaited.some((s) => s !== seat && claimOptions(rt.game!, s).length > 0);
    if (!asked && had !== null && rt.deadline !== null) rt.deadline = Math.min(rt.deadline, Math.max(had, now + RECHOOSE_MIN_MS));
    // (Its caller doesn't get to think again; a win let go by stays gone.)
    rt.chanceSpent = true;
    rt.firstCall = { seat, kind: first };
    rt.earlierCalls = earlier.filter((e) => e.seat !== seat);
  }

  // Dice and flower bonuses, paid as they come up.
  private collectBonuses() {
    const rt = this.rt;
    const g = rt.game!;
    if (g.diceBonus && !g.diceBonus.paid) {
      for (let i = 0; i < SEATS; i++) rt.totals[i] += g.diceBonus.deltas[i];
      g.diceBonus = { ...g.diceBonus, paid: true };
    }
    if (g.tableBonuses?.some((b) => !b.paid)) {
      g.tableBonuses = g.tableBonuses.map((b) => {
        if (b.paid) return b;
        for (let i = 0; i < SEATS; i++) rt.totals[i] += b.deltas[i];
        return { ...b, paid: true };
      });
    }
  }

  // What a bot, or someone being played for, does with a claim.
  private aloneClaim(seat: number): Claim | null {
    const row = this.rt.seats[seat]!;
    const g = this.rt.game!;
    if (row.kind === "bot") return botClaimFor(g, seat, profileById(row.bot), random);
    if (this.rt.chosen?.includes(seat)) return botClaimFor(g, seat, profileById(AUTOPLAY_BOT), random);
    return claimOptions(g, seat).find((o) => o.kind === "win") ?? null; // played for: win if you can, else pass
  }

  // What a bot, or someone being played for, does on their turn. Out of
  // time (`timedOut`): the drawn tile goes, as on the Play tab.
  private aloneMove(seat: number, timedOut = false): TurnMove {
    const row = this.rt.seats[seat]!;
    const g = this.rt.game!;
    if (row.kind === "bot" && !timedOut) return botTurnMoveFor(g, profileById(row.bot), random);
    if (this.rt.chosen?.includes(seat) && !timedOut) return botTurnMoveFor(g, profileById(AUTOPLAY_BOT), random);
    if (!timedOut && canSelfDraw(g, seat)) return { kind: "selfDraw" };
    const forced = riichiForcedDiscard(g);
    if (forced) return { kind: "discard", tile: forced };
    const drawn = g.phase.kind === "turn" ? g.phase.drawn : null;
    if (drawn && !forbiddenDiscards(g).some((t) => sameTile(t, drawn))) return { kind: "discard", tile: drawn };
    // (Out of time with nothing drawn - the dealer's first turn, or after a 上 / 碰:
    // a tile goes, as on the Play tab, never a 自摸 or a kong made for you.)
    if (timedOut) return canFlowerWin(g, seat) ? { kind: "flowerWin" } : { kind: "discard", tile: rateDiscardsFor(g, seat, profileById("veteran"))[0].tile };
    return botTurnMove(g);
  }

  // `run`, guarded: an engine error leaves the table as it was before it -
  // logged, told to everyone, and tried again in a while (the bots choose
  // at random) - rather than half moved on. (Copied as it's saved - as JSON:
  // a hand's score carries its patterns' functions, which structuredClone
  // refuses.)
  private advance(now: number) {
    const was = JSON.parse(JSON.stringify(this.rt)) as Runtime;
    const staged = this.staged.length;
    try {
      this.run(now);
    } catch (e) {
      console.error("Table stuck", JSON.stringify({ table: this.meta<string>("code"), step: was.step, phase: was.game?.phase.kind, error: e instanceof Error ? (e.stack ?? e.message) : String(e) }));
      this.rt = was;
      this.staged.length = staged;
      this.rt.botAt = now + RETRY_MS;
      for (const [ws, c] of this.conns()) if (c.person) this.refuse(ws, "server", "the table hit a problem - it will try again shortly");
    }
  }

  // Move the hand on as far as it goes without waiting for a person. Runs
  // on every event; writes nothing itself (the caller saves once).
  private run(now: number) {
    const rt = this.rt;
    if (rt.phase !== "playing" || !rt.game) return;
    // Nobody at the table is here: nothing moves until someone's back.
    const online = this.online();
    const humans = rt.seats.flatMap((s, i) => (s?.kind === "human" ? [{ seat: i, id: s.id }] : []));
    if (!this.attended(online)) {
      rt.pausedAt ??= now;
      return;
    }
    // Back from that: a person's clock goes on from where it stopped.
    if (rt.pausedAt !== undefined) {
      if (rt.deadline !== null) rt.deadline += Math.max(0, now - rt.pausedAt);
      if (rt.heldDeadline) rt.heldDeadline.at += Math.max(0, now - rt.pausedAt);
      delete rt.pausedAt;
    }
    // Seats held long enough are played for.
    for (const h of humans) {
      const since = rt.away[h.seat];
      if (since !== undefined && now >= since + rt.settings.hold * 1000 && !rt.auto.includes(h.seat)) rt.auto.push(h.seat);
    }
    for (let guard = 0; guard < 500; guard++) {
      const g = rt.game;
      if (g.phase.kind === "turn") {
        const seat = g.phase.seat;
        if (this.actsAlone(seat)) {
          if (rt.botAt === null) rt.botAt = now + this.botPause;
          if (now < rt.botAt) return;
          this.applyMove(seat, this.aloneMove(seat), "fallback", rt.auto.includes(seat));
          continue;
        }
        if (rt.deadline !== null && now >= rt.deadline) {
          this.applyMove(seat, this.aloneMove(seat, true), "fallback", true);
          continue;
        }
        rt.botAt = null; // (a person's turn: no bot's pause left over)
        return;
      }
      if (g.phase.kind === "swap") {
        const ph = g.phase;
        const yet = ph.stage === "give" ? [0, 1, 2, 3].filter((s) => !ph.piles[s]) : [ph.taker];
        const alone = yet.filter((s) => this.actsAlone(s));
        if (alone.length) {
          if (rt.botAt === null) rt.botAt = now + this.botPause;
          if (now >= rt.botAt) {
            if (ph.stage === "give") this.giveForAll(alone);
            else this.swapStep(() => swapTake(g, ph.taker, this.blindTake(g, ph.taker)));
            continue;
          }
        } else rt.botAt = null;
        // Out of time: given (or taken) for them, as a bot would.
        if (rt.deadline !== null && now >= rt.deadline && yet.some((s) => !this.actsAlone(s))) {
          if (ph.stage === "give") this.giveForAll(yet.filter((s) => !this.actsAlone(s)));
          else this.swapStep(() => swapTake(g, ph.taker, this.blindTake(g, ph.taker)));
          continue;
        }
        return;
      }
      if (g.phase.kind === "claims") {
        const d = rt.decisions!;
        // Someone who's just become away, or is now played for, answers alone.
        for (let s = 0; s < SEATS; s++) if (d[s] === "waiting" && this.actsAlone(s)) d[s] = rt.secondChance ? (rt.secondChance.call === "win" ? { kind: "win" } : null) : this.aloneClaim(s);
        this.unwait();
        if (d.includes("waiting")) {
          if (rt.deadline !== null && now >= rt.deadline) d.forEach((x, s) => x === "waiting" && (d[s] = null)); // out of time: pass
          else return;
        }
        // A bot's call: the discard is seen on the table first (see newDecision).
        if (rt.botAt !== null && now < rt.botAt) return;
        if (this.openSecondChance(now)) continue;
        if (this.holdKong(now)) return;
        this.resolve();
        continue;
      }
      // Between hands: bots surrender a long 拉 by personality; the next hand
      // is dealt once every person here (and not played for) is ready - or,
      // anyone still not, once the hold has passed (see readyBy).
      for (const [s, row] of rt.seats.entries()) {
        if (row?.kind !== "bot") continue;
        for (const holder of botSurrenders(g, s, profileById(row.bot))) {
          const before = rt.game;
          rt.game = surrender(before, holder, s);
          this.record(before, rt.game);
        }
      }
      // A match over (JP): no new one till everyone here has said so - 自動
      // or not, and no hold running out on them. (Only those here: someone
      // gone doesn't keep the table waiting. The host may end it instead -
      // and a host who's the only one left not saying is waited on only so
      // long: see readyBy.)
      const matchOver = this.matchOver();
      const waiting = humans.filter((h) => online.has(h.id) && (matchOver || !this.actsAlone(h.seat)) && !rt.ready.includes(h.seat));
      if (waiting.length && now < this.readyBy()) {
        rt.botAt = null;
        return;
      }
      // Someone on 自動, or only observers here: the result's seen before the next deal.
      // (However fast the bots: reading the result takes as long.)
      const shownFor = (rt.last?.kind === "draw" ? DRAW_SHOW_MS : WIN_SHOW_MS) + AUTOPLAY_NEXT_MS;
      const dealAt = (rt.chosen?.length || !humans.some((h) => online.has(h.id))) && rt.overAt !== undefined ? rt.overAt + (shownFor * this.pause) / BOT_PAUSE_MS : 0;
      if (now < dealAt) {
        rt.botAt = dealAt;
        return;
      }
      // Nobody playing a seat themself (bots, 自動, people gone): after
      // WATCH_HANDS such hands the table asks if anyone's still watching,
      // and waits to be told (`here`) - no timer, nothing written meanwhile.
      const idle = !humans.some((h) => online.has(h.id) && !this.actsAlone(h.seat));
      if (!idle) rt.idleSince = null;
      else {
        rt.idleSince ??= rt.hand;
        if (rt.hand - rt.idleSince + 1 >= WATCH_HANDS) {
          rt.asking = true;
          rt.botAt = null;
          return;
        }
      }
      rt.asking = false;
      const ended = rt.game;
      rt.game = nextHand(ended, undefined, random);
      this.justDealt = true;
      this.record(ended, rt.game);
      rt.shown = [];
      rt.peeks = {};
      rt.hand++;
      rt.chips = {}; // (everyone's time chip back for the new hand)
      rt.last = null;
      rt.lastCall = null;
      rt.botAt = null;
      this.collectBonuses();
      this.newDecision(now);
    }
    // That many steps in one go (bots with no pause, on 自動): the rest a beat later.
    console.warn("Table ran 500 steps in one event", this.meta<string>("code"));
    rt.botAt = now + 1000;
  }

  // ---- The alarm: bots, deadlines, held seats ----------------------------------------

  // Between hands, how long the table waits for someone who's here but
  // hasn't said they're ready: the hold (as for a dropped player), at least
  // READY_MIN_S - time to read the result. (At a match's end no time runs
  // out on anyone - see advance - but the host: once everyone else here is
  // ready, a host who still hasn't said - nor ended the table - is waited on
  // MATCH_HOST_WAIT_S from the result, so their phone left open can't hold
  // the rest for good.)
  private readyBy(): number {
    const rt = this.rt;
    if (rt.game?.phase.kind !== "over" || rt.overAt === undefined) return Infinity;
    if (!this.matchOver()) return rt.overAt + Math.max(rt.settings.hold, READY_MIN_S) * 1000;
    const online = this.online();
    const here = rt.seats.flatMap((s, i) => (s?.kind === "human" && online.has(s.id) ? [{ seat: i, id: s.id }] : []));
    const others = here.filter((h) => !this.isHost(h.id));
    const hostOnly = others.length > 0 && others.every((h) => rt.ready.includes(h.seat)) && here.some((h) => this.isHost(h.id) && !rt.ready.includes(h.seat));
    return hostOnly ? rt.overAt + MATCH_HOST_WAIT_S * 1000 : Infinity;
  }

  // The next moment something is due, after `now` - when the table has just
  // run: whatever was due by then it has done, or can't yet (no one here),
  // so a time gone by is never handed back to wake the room again at once.
  private nextDue(now: number): number | null {
    const rt = this.rt;
    if (rt.phase !== "playing") return null;
    const holds = Object.entries(rt.away).map(([seat, since]) => (rt.auto.includes(Number(seat)) ? Infinity : since + rt.settings.hold * 1000));
    const due = Math.min(...[rt.botAt ?? Infinity, rt.deadline ?? Infinity, this.readyBy(), ...holds].map((t) => (t > now ? t : Infinity)));
    return Number.isFinite(due) ? due : null;
  }

  // Set the alarm for exactly the next thing due - replacing a deadline that
  // was met - so it only fires when there's something to do.
  private async schedule(now = Date.now()) {
    const due = this.nextDue(now);
    this.armBackstop(due, now);
    // (Only ever sooner: the alarm also keeps the heartbeat - see Hub.sweep -
    // and works out the next due time itself whenever it goes off.)
    if (due !== null) await this.wakeAt(due);
  }

  // Now and then a live table's alarm doesn't come (about one move in 800,
  // with the right time set: a bot sat until the 25-second heartbeat, on
  // everyone's phone). So a timer in memory follows each near due time; if
  // the alarm has done its work, there's nothing left for it to do.
  private backstop: ReturnType<typeof setTimeout> | null = null;
  private armBackstop(due: number | null, now: number) {
    if (this.backstop !== null) clearTimeout(this.backstop);
    this.backstop = null;
    if (due === null || due - now > BACKSTOP_RANGE_MS) return;
    this.backstop = setTimeout(() => this.rescue(), due - now + BACKSTOP_MS);
  }

  private rescue() {
    this.backstop = null;
    if (this.meta("code") === null) return;
    const now = Date.now();
    const before = JSON.stringify(this.load());
    this.advance(now);
    if (JSON.stringify(this.rt) !== before) {
      console.warn("Table alarm missed", JSON.stringify({ table: this.meta<string>("code"), step: this.rt.step }));
      this.save();
      this.changed();
    }
    void this.schedule(now);
  }

  protected onAlarm(now: number): number | null {
    if (this.meta("code") === null) return null;
    const before = JSON.stringify(this.load());
    this.advance(now);
    if (JSON.stringify(this.rt) !== before) {
      this.save();
      this.changed();
    }
    // Paused (no one here) or idle: nothing of the table's own is pending.
    const next = this.attended() ? this.nextDue(now) : null;
    this.armBackstop(next, now);
    return next;
  }

  // ---- What each phone is sent ------------------------------------------------------------

  private stateFor(person: string, seat: number | null, except?: WebSocket): TableState {
    const rt = this.rt;
    const online = this.online(except);
    const g = rt.game;
    const seats: (SeatInfo | null)[] = rt.seats.map((s) =>
      !s
        ? null
        : s.kind === "bot"
          ? { kind: "bot", bot: s.mystery ? MYSTERY_BOT : s.bot, name: this.seatName(s) }
          : { kind: "human", id: s.id, name: this.seatName(s), connected: online.has(s.id), host: this.isHost(s.id) }
    );
    const waitingOn: number[] = !g
      ? []
      : g.phase.kind === "turn"
        ? this.actsAlone(g.phase.seat)
          ? []
          : [g.phase.seat]
        : g.phase.kind === "claims"
          ? // Only whether it's you: who else is waited on would say who can call the tile.
            (rt.decisions ?? []).flatMap((d, s) => ((d === "waiting" || rt.kongBeat?.seat === s) && s === seat ? [s] : []))
          : g.phase.kind === "swap"
            ? g.phase.stage === "give"
              ? (g.phase.piles as unknown[]).flatMap((pile, s) => (!pile && !this.actsAlone(s) ? [s] : []))
              : this.actsAlone(g.phase.taker)
                ? []
                : [g.phase.taker]
            : this.matchOver()
              ? // (A match over: everyone here, 自動 too - see advance.)
                rt.seats.flatMap((s, i) => (s?.kind === "human" && online.has(s.id) && !rt.ready.includes(i) ? [i] : []))
              : rt.seats.flatMap((s, i) => (s?.kind === "human" && !this.actsAlone(i) && !rt.ready.includes(i) ? [i] : []));
    let options: YourOptions | null = null;
    if (g && seat !== null && rt.phase === "playing" && waitingOn.includes(seat)) {
      const p = g.players[seat];
      options =
        g.phase.kind === "turn"
          ? { turn: { selfDraw: canSelfDraw(g, seat), kongs: liveTilesLeft(g) === 0 ? [] : kongOptions(p, g.phase, g), riichi: riichiDiscards(g, seat), forbidden: forbiddenDiscards(g), ...(this.canRetract(seat) ? { retract: true } : {}) }, claims: [] }
          : rt.kongBeat?.seat === seat
            ? { turn: null, claims: [], ...(this.canRetract(seat) ? { retract: true } : {}) }
            : { turn: null, claims: g.phase.kind === "claims" ? claimOptions(g, seat).filter((c) => !rt.secondChance || this.chanceClaim(c)) : [] };
    }
    const people = this.people();
    // Who's here without a seat, by name: the players are told who's watching.
    const watching = people.filter((p) => online.has(p.id) && !rt.seats.some((s) => s?.kind === "human" && s.id === p.id));
    const watchers = watching.map((p) => p.name);
    const seesAll = seat === null && this.seesAll(person);
    // The host is told who's asking to see every hand (those still here, watching).
    const asks = this.isHost(person) ? people.filter((p) => rt.seeAllAsks?.includes(p.id) && online.has(p.id) && this.seatOf(p.id) === null).map((p) => ({ id: p.id, name: p.name })) : [];
    // And who's watching with every hand shown - not the host themself.
    const shown = this.isHost(person) ? watching.filter((p) => p.id !== person && this.seesAll(p.id)).map((p) => ({ id: p.id, name: p.name })) : [];
    return {
      code: this.meta<string>("code")!,
      version: this.clock.version,
      host: this.meta<string>("host"),
      phase: rt.phase,
      seats,
      watching: watchers.length,
      watchers,
      watcherIds: watching.map((p) => p.id),
      ...(rt.asking ? { asking: true } : {}),
      ...(seesAll ? { seeAll: true } : {}),
      ...(seat === null && !seesAll && rt.seeAllAsks?.includes(person) ? { seeAllAsk: "waiting" as const } : seat === null && !seesAll && rt.seeAllNo?.includes(person) ? { seeAllAsk: "no" as const } : {}),
      ...(asks.length ? { seeAllAsks: asks } : {}),
      ...(shown.length ? { seeAllIds: shown } : {}),
      settings: rt.settings,
      totals: rt.totals,
      ...(rt.outcomes ? { outcomes: rt.outcomes } : {}),
      hand: rt.hand,
      step: rt.step,
      // (In a claims window, its clock too: only for the ones it waits on.)
      deadline: g?.phase.kind === "claims" && !waitingOn.length ? null : rt.deadline,
      waitingOn,
      // Who's used their time chip this hand - but not, of anyone else, one
      // being used on the discard up now: that would say who can call it.
      chips: Object.entries(rt.chips ?? {})
        .filter(([s, step]) => Number(s) === seat || !(g?.phase.kind === "claims" && step >= (rt.discardStep ?? rt.step)))
        .map(([s]) => Number(s)),
      ready: rt.ready,
      auto: [...new Set([...rt.auto, ...(rt.chosen ?? [])])],
      shown: rt.shown ?? [],
      scores: rt.scores,
      pot: rt.pot ?? 0,
      last: rt.last,
      secondChance: rt.secondChance ?? null,
      kongBeat: rt.kongBeat ? { by: rt.kongBeat.seat, endsAt: rt.kongBeat.endsAt } : null,
      you: seat,
      view: g ? viewFor(g, seat ?? -1, (s) => this.handShown(g, s), seesAll, this.peeksFor(seat)) : null,
      options,
    };
  }

  // At a hand's end, whether everyone sees this seat's hand: always, unless
  // the table keeps losing hands hidden - then a winner's, or one shown.
  // Who this seat is looking at, and who's looking at it (see mayPeek).
  private peeksFor(seat: number | null): { at: number | null; by: number[] } {
    const peeks = this.rt.peeks;
    if (seat === null || !peeks || this.rt.settings.peeking === false) return { at: null, by: [] };
    return { at: peeks[seat] ?? null, by: Object.keys(peeks).map(Number).filter((p) => peeks[p] === seat) };
  }

  private handShown(g: GameState, seat: number): boolean {
    if (this.rt.settings.reveal !== false || g.phase.kind !== "over") return true;
    const r = g.phase.result;
    return r.winner === seat || !!r.alsoWon?.some((w) => w.winner === seat) || handShownAnyway(g, seat) || !!this.rt.shown?.includes(seat);
  }

  protected broadcast(except?: WebSocket) {
    if (!this.rt) this.load();
    for (const [ws, c] of this.conns(except)) {
      if (!c.person) continue;
      this.send(ws, { t: "table", table: this.stateFor(c.person, this.seatOf(c.person), except) } satisfies TableServerMessage);
    }
  }
}
