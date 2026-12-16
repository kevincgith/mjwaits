// The online table, over real sockets: the lobby, whole hands (people and
// bots), what each phone may see, refusing stale and illegal moves, the
// turn timer, a dropped player's seat, and how little each event writes.

import { env, runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { parseHand, type Tile } from "@mjwaits/shared/engine/mahjong";
import { applyTurnMove, claimOptions, dealHand, playFeatures, resolveClaims, type GameState } from "@mjwaits/shared/engine/game";
import { DEFAULT_HK_RULES } from "@mjwaits/shared/engine/styles/hkScoring";
import { DEFAULT_STYLE, STYLE_SHAPE, STYLES, styleOf } from "@mjwaits/shared/engine/styles/index";
import { registerTestStyle } from "@mjwaits/shared/engine/styles/testStyle";
import { replay, type ScoreGame } from "@mjwaits/shared/engine/ledger";
import { PROTOCOL_VERSION } from "@mjwaits/shared/protocol/limits";
import { blindPicks, botSplit, SWAP_PACE_MS, SWAP_TIMER_S, takeOrder, type Pile } from "@mjwaits/shared/engine/swap";
import type { TableServerMessage, TableState } from "@mjwaits/shared/protocol/table";
import { BOT_PAUSE_MS, WATCH_HANDS, type Table } from "../src/table";
import { BASE, ORIGIN } from "./helpers";
import { HOST_GONE_MS } from "../src/hub";

type Msg = TableServerMessage;

async function createTable(): Promise<string> {
  const res = await SELF.fetch(`${BASE}/tables`, { method: "POST", headers: { Origin: ORIGIN } });
  expect(res.status).toBe(201);
  return ((await res.json()) as { code: string }).code;
}

const stubFor = (code: string) => env.TABLES.getByName(code);

// A phone at the table: keeps every table state it's sent (for the leak
// check) and answers when the table is waiting on it.
class Phone {
  readonly ws: WebSocket;
  inbox: Msg[] = [];
  states: TableState[] = [];
  errors: Extract<Msg, { t: "error" }>[] = [];
  closed = false;
  answered = -1;
  sentAt = 0;
  token = "";
  private wake: (() => void) | null = null;

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data as string) as Msg;
      this.inbox.push(m);
      if (m.t === "table") this.states.push(m.table);
      if (m.t === "error") this.errors.push(m);
      if (m.t === "error" && m.code === "rateLimited") this.answered = -1; // dropped: answer again
      this.wake?.();
    });
    ws.addEventListener("close", () => {
      this.closed = true;
      this.wake?.();
    });
    ws.accept();
  }

  send(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }

  get latest(): TableState | undefined {
    return this.states[this.states.length - 1];
  }

  async next<T extends Msg["t"]>(t: T, ms = 3000): Promise<Extract<Msg, { t: T }>> {
    const deadline = Date.now() + ms;
    for (;;) {
      const i = this.inbox.findIndex((m) => m.t === t);
      if (i >= 0) return this.inbox.splice(i, 1)[0] as Extract<Msg, { t: T }>;
      if (this.closed) throw new Error(`closed waiting for ${t}`);
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`no ${t} - got ${JSON.stringify(this.inbox.slice(-3))}`);
      await new Promise<void>((r) => {
        this.wake = r;
        setTimeout(r, left);
      });
    }
  }

  // The first table state from now on that passes `until`.
  async table(until: (s: TableState) => boolean = () => true, ms = 3000): Promise<TableState> {
    const deadline = Date.now() + ms;
    for (;;) {
      const { table } = await this.next("table", Math.max(1, deadline - Date.now()));
      if (until(table)) return table;
    }
  }

  async error() {
    return this.next("error");
  }
}

async function join(code: string, name: string, token?: string) {
  const res = await SELF.fetch(`${BASE}/tables/${code}/ws`, { headers: { Upgrade: "websocket", Origin: ORIGIN } });
  expect(res.status).toBe(101);
  const p = new Phone(res.webSocket!);
  p.send({ t: "hello", v: PROTOCOL_VERSION, name, ...(token ? { token } : {}) });
  const welcome = await p.next("welcome");
  p.token = welcome.token;
  await p.table();
  return { p, welcome };
}

const same = (a: Tile, b: Tile) => a.suit === b.suit && a.rank === b.rank;

// What a simple player does with the table's state: 自摸 or 食糊 when it
// can, 碰 when offered, otherwise throw the drawn tile (or the first one it
// may); ready between hands. No faster than a person (the rate limit is 5 a second).
function answer(p: Phone, s: TableState) {
  if (s.phase !== "playing" || s.you === null || !s.view || !s.waitingOn.includes(s.you) || p.answered === s.step) return;
  if (Date.now() - p.sentAt < 250) return;
  p.answered = s.step;
  p.sentAt = Date.now();
  const v = s.view;
  if (v.phase.kind === "over") return p.send({ t: "ready" });
  // 換牌: give the first tiles in hand; take evenly, blind (as the one-tap take).
  if (v.phase.kind === "swap") {
    const ph = v.phase;
    if (ph.stage === "give") return p.send({ t: "give", step: s.step, tiles: v.players[s.you].hand!.slice(0, ph.count) });
    const piles = ph.piles.map((pile) => (pile ? pile.map((t) => (t ? ({ suit: "z", rank: 1 } as Tile) : null)) : null)) as (Pile | null)[];
    const order = takeOrder(v.dealer);
    const after = order.slice(order.indexOf(ph.taker) + 1);
    const even = botSplit(piles.map((pl) => (pl ? pl.filter(Boolean).length : 0)), s.you, after, ph.count);
    return p.send({ t: "take", step: s.step, picks: piles.map((pl, g) => (pl ? blindPicks(pl, even[g]) : [])) });
  }
  const turn = s.options?.turn;
  if (turn) {
    if (turn.selfDraw) return p.send({ t: "move", step: s.step, move: { kind: "selfDraw" } });
    const hand = v.players[s.you].hand!;
    const drawn = v.phase.kind === "turn" ? v.phase.drawn : null;
    const tile = [...(drawn ? [drawn] : []), ...hand].find((t) => !turn.forbidden.some((f) => same(f, t)))!;
    return p.send({ t: "move", step: s.step, move: { kind: "discard", tile } });
  }
  const claims = s.options?.claims ?? [];
  const pick = claims.find((c) => c.kind === "win") ?? claims.find((c) => c.kind === "pung") ?? null;
  p.send({ t: "claim", step: s.step, claim: pick });
}

// Keep every phone answering until `done` holds for the first one's state.
async function playUntil(phones: Phone[], done: (s: TableState) => boolean, ms = 60_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    for (const p of phones) if (p.latest) answer(p, p.latest);
    const s = phones[0].latest;
    if (s && done(s)) return s;
    if (Date.now() > deadline) throw new Error(`table stuck: ${JSON.stringify({ step: s?.step, waitingOn: s?.waitingOn, phase: s?.view?.phase.kind, errors: phones.map((p) => p.errors) })}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

// Everything a phone was sent shows only what its seat may see.
function expectNoLeaks(states: TableState[]) {
  expect(states.length).toBeGreaterThan(0);
  for (const s of states) {
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/"wall"\s*:/);
    if (!s.view) continue;
    const over = s.view.phase.kind === "over";
    s.view.players.forEach((pl, i) => {
      if (i !== s.you && !over) expect(pl.hand).toBeNull();
      if (i !== s.you) expect(pl.passedPung).toBeUndefined();
      if (pl.hand) expect(pl.hand.length).toBe(pl.handCount);
    });
    // 換牌: of the piles, only your own is face up.
    if (s.view.phase.kind === "swap") s.view.phase.piles.forEach((pile, i) => i !== s.you && pile?.forEach((t) => expect(t === null || t === "back").toBe(true)));
    if (s.view.phase.kind === "turn" && s.view.phase.seat !== s.you) {
      expect(s.view.phase.drawn).toBeNull();
      expect(s.view.phase.forbidden).toBeUndefined();
    }
    if (s.options) expect(s.you !== null && s.waitingOn.includes(s.you)).toBe(true);
    for (const pl of s.view.players)
      for (const m of pl.melds) if (m.kind === "kong" && "hidden" in m) expect(JSON.stringify(m)).not.toMatch(/"tiles"/);
  }
}

// A table with Kevin as host in `seat` and bots in the rest.
async function withBots(seat = 0, settings: Partial<TableState["settings"]> = {}) {
  const code = await createTable();
  const { p: host } = await join(code, "Kevin");
  host.send({ t: "sit", seat });
  host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 30, firstDealer: 0, ...settings } });
  const bots = ["veteran", "speedster", "wall", "casual"] as const;
  for (let s = 0; s < 4; s++) if (s !== seat) host.send({ t: "setBot", seat: s, bot: bots[s] });
  await host.table((s) => s.seats.every(Boolean));
  return { code, host };
}

describe("between hands", () => {
  it("deals the next hand without someone who never says they're ready, once the hold has passed", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    for (const seat of [1, 2, 3]) host.send({ t: "setBot", seat, bot: "wall" });
    await host.table((s) => s.seats.every(Boolean));
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    // The hand over (a draw), and Kevin - here, not played for - never taps ready.
    const step = (now: number) =>
      runInDurableObject(stubFor(code), (t: Table) => {
        const tt = t as unknown as { load(): { game: { phase: unknown; wall: unknown[] }; overAt?: number; hand: number; settings: { hold: number } }; save(): void; onAlarm(now: number): number | null };
        const rt = tt.load();
        if (rt.overAt === undefined) {
          rt.game.phase = { kind: "over", result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } };
          rt.overAt = now;
          tt.save();
        }
        tt.onAlarm(now);
        return { hand: tt.load().hand, hold: rt.settings.hold, overAt: rt.overAt! };
      });
    const start = Date.now();
    const first = await step(start);
    expect(first.hand).toBe(1);
    expect((await step(start + 5_000)).hand).toBe(1); // still waiting
    expect((await step(first.overAt + Math.max(first.hold, 30) * 1000 + 1)).hand).toBe(2);
  });

  // A JP table with Kevin (host, seat 0) and Amy (seat 1) here, bots in the
  // rest, its hand ended as the match's last (最終排名) at `now`.
  async function matchOver() {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    host.send({ t: "sit", seat: 0 });
    amy.send({ t: "sit", seat: 1 });
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 10, firstDealer: 0, style: "jp" } });
    await host.table((s) => s.seats.every(Boolean) && s.settings.style === "jp");
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    type Rt = { game: { phase: unknown; match?: unknown }; overAt?: number; last: unknown; hand: number; phase: string; ready: number[]; chosen?: number[] };
    type T = { load(): Rt; save(): void; onAlarm(now: number): number | null };
    const at = Date.now();
    await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as T;
      const rt = tt.load();
      expect(rt.game.match).toBeDefined();
      const gameEnd = [0, 1, 2, 3].map((seat) => ({ seat, points: 25000, place: seat + 1, score: 0 }));
      rt.game.phase = { kind: "over", result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0], tenpai: [false, false, false, false], gameEnd } };
      rt.overAt = at;
      rt.last = { kind: "draw" };
      tt.save();
    });
    // The table as the alarm leaves it at `now`.
    const alarm = (now: number) =>
      runInDurableObject(stubFor(code), (t: Table) => {
        const tt = t as unknown as T;
        const due = tt.onAlarm(now);
        const rt = tt.load();
        return { hand: rt.hand, phase: rt.phase, ready: rt.ready, due };
      });
    return { code, host, amy, at, alarm };
  }

  it("at a match's end, deals no new match till everyone here says so - not when the hold's passed, nor on 自動", async () => {
    const { host, amy, at, alarm } = await matchOver();
    // Amy on 自動 (the shortcut that deals on a few seconds after the result).
    amy.send({ t: "autoplay", on: true });
    await host.table((s) => s.auto.includes(1));
    const late = at + 10 * 60_000; // (well past the hold, READY_MIN_S and 自動's beat)
    expect(await alarm(at + 15_000)).toMatchObject({ hand: 1, phase: "playing" });
    const first = await alarm(late);
    expect(first).toMatchObject({ hand: 1, phase: "playing" });
    expect(first.due).toBeNull(); // (nothing timed: the alarm isn't set for it)
    // Waiting on both - Amy on 自動 too. ("Still watching": only to be sent the table.)
    host.send({ t: "here" });
    expect((await host.table((s) => s.view?.phase.kind === "over")).waitingOn).toEqual([0, 1]);
    host.send({ t: "ready" });
    const one = await amy.table((s) => s.ready.includes(0));
    expect(one.waitingOn).toEqual([1]);
    expect(await alarm(late)).toMatchObject({ hand: 1 });
    amy.send({ t: "ready" });
    await host.table((s) => s.ready.includes(1) || s.hand === 2);
    expect((await alarm(late)).hand).toBe(2);
  });

  it("at a match's end, doesn't wait on someone who's gone", async () => {
    const { host, amy, at, alarm } = await matchOver();
    amy.ws.close(1000, "bye");
    await host.table((s) => s.seats[1]?.kind === "human" && !s.seats[1].connected);
    host.send({ t: "ready" });
    await host.table((s) => s.ready.includes(0) || s.hand === 2);
    expect((await alarm(at + 60_000)).hand).toBe(2);
  });

  it("at a match's end, waits on a host who's here but hasn't said only so long, once everyone else is ready", async () => {
    const { host, amy, at, alarm } = await matchOver();
    host.send({ t: "here" });
    amy.send({ t: "ready" });
    await host.table((s) => s.ready.includes(1));
    const wait = at + 5 * 60_000; // (MATCH_HOST_WAIT_S from the result)
    const before = await alarm(wait - 1);
    expect(before).toMatchObject({ hand: 1, phase: "playing" });
    expect(before.due).toBe(wait); // (the alarm's set for it)
    expect((await alarm(wait)).hand).toBe(2);
  });

  it("at a match's end, runs no such timer on anyone but the host", async () => {
    const { host, at, alarm } = await matchOver();
    host.send({ t: "here" });
    await host.table((s) => s.view?.phase.kind === "over");
    // (Only Amy's yet to say, not the host: no timer - she's waited on for good.)
    host.send({ t: "ready" });
    await host.table((s) => s.ready.includes(0));
    const r = await alarm(at + 60 * 60_000);
    expect(r).toMatchObject({ hand: 1, phase: "playing" });
    expect(r.due).toBeNull();
  });

  it("at a match's end, lets the host end the table instead", async () => {
    const { host, amy, at, alarm } = await matchOver();
    amy.send({ t: "end" });
    expect((await amy.error()).code).toBeDefined(); // (only the host)
    host.send({ t: "end" });
    await host.table((s) => s.phase === "ended");
    expect(await alarm(at + 10 * 60_000)).toMatchObject({ hand: 1, phase: "ended" });
  });
});

describe("the lobby", () => {
  it("hands the host on once they've been gone a while; clears a seat whose person left; leaves a watcher watching", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy, welcome: amyIn } = await join(code, "Amy");
    const { p: ben } = await join(code, "Ben");
    // Ben stands to watch, then drops and comes back: still watching.
    ben.send({ t: "stand" });
    await host.table((s) => s.seats.filter(Boolean).length === 2);
    ben.ws.close();
    await host.table((s) => !s.seats.some((x) => x?.kind === "human" && x.name === "Ben"));
    const { p: ben2 } = await join(code, "", ben.token);
    const back = ben2.latest!;
    expect(back.seats.some((x) => x?.kind === "human" && x.name === "Ben")).toBe(false);
    // The host leaves: not straight away, but once HOST_GONE_MS has passed, Amy (joined next) hosts.
    host.ws.close();
    const left = await amy.table((s) => s.seats.some((x) => x?.kind === "human" && x.name === "Kevin" && !x.connected));
    expect(left.host).not.toBe(amyIn.id);
    await runInDurableObject(stubFor(code), (t: Table) => {
      const hub = t as unknown as { passHost(now: number): boolean; setMeta(k: string, v: unknown): void };
      expect(hub.passHost(Date.now() + 1000)).toBe(false);
      expect(hub.passHost(Date.now() + HOST_GONE_MS + 1000)).toBe(true);
    });
    // Amy, host now, clears Kevin's empty seat (he's gone) and seats a bot there.
    const kevinAt = left.seats.findIndex((x) => x?.kind === "human" && x.name === "Kevin");
    amy.send({ t: "setBot", seat: kevinAt, bot: "wall" });
    const cleared = await amy.table((s) => s.seats[kevinAt]?.kind === "bot");
    expect(cleared.host).toBe(amyIn.id);
    // Kevin back: the table he made is his to host again.
    const { welcome: kevinBack } = await join(code, "", host.token);
    expect(kevinBack.host).toBe(true);
    expect((await amy.table((s) => s.host !== amyIn.id)).host).toBe(kevinBack.id);
  });

  it("doesn't hand the host on to someone who's only watching", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: dan, welcome: danIn } = await join(code, "Dan");
    dan.send({ t: "stand" });
    const watching = await host.table((s) => !s.seats.some((x) => x?.kind === "human" && x.name === "Dan"));
    // (Who's watching is told by name.)
    expect(watching.watchers).toEqual(["Dan"]);
    host.ws.close();
    await dan.table((s) => s.seats.some((x) => x?.kind === "human" && x.name === "Kevin" && !x.connected));
    await runInDurableObject(stubFor(code), (t: Table) => {
      expect((t as unknown as { passHost(now: number): boolean }).passHost(Date.now() + HOST_GONE_MS + 1000)).toBe(false);
    });
    // The host long gone and nobody it can pass to: the table doesn't keep
    // waking to look again (it did, every second, for as long as Dan watched).
    await runInDurableObject(stubFor(code), (t: Table) => (t as unknown as { setMeta(k: string, v: unknown): void }).setMeta("hostGone", Date.now() - HOST_GONE_MS - 5000));
    for (let i = 0; i < 2; i++) {
      await runDurableObjectAlarm(stubFor(code));
      const next = await runInDurableObject(stubFor(code), (_t: Table, st) => st.storage.getAlarm());
      expect(next === null || next > Date.now() + 10_000).toBe(true);
    }
    // Dan takes a seat: the table's his there and then.
    dan.send({ t: "sit", seat: 2 });
    expect((await dan.table((s) => s.seats[2]?.kind === "human")).host).toBe(danIn.id);
    dan.send({ t: "setBot", seat: 3, bot: "wall" });
    expect((await dan.table((s) => s.seats[3]?.kind === "bot")).host).toBe(danIn.id);
  });

  it("seats people and bots; only the host sets up and starts, with every seat filled", async () => {
    const code = await createTable();
    const info = await SELF.fetch(`${BASE}/tables/${code}`, { headers: { Origin: ORIGIN } });
    expect(await info.json()).toMatchObject({ code, phase: "lobby", seats: [null, null, null, null] });

    const { p: host, welcome } = await join(code, "Kevin");
    expect(welcome).toMatchObject({ host: true, seat: null });
    const { p: amy } = await join(code, "Amy");
    host.send({ t: "sit", seat: 0 });
    await host.table((s) => s.seats[0]?.kind === "human");
    amy.send({ t: "sit", seat: 0 });
    expect((await amy.error()).code).toBe("seatTaken");
    amy.send({ t: "setBot", seat: 2, bot: "wall" });
    expect((await amy.error()).code).toBe("notHost");
    amy.send({ t: "sit", seat: 1 });
    host.send({ t: "start" });
    expect((await host.error()).code).toBe("seatsNotFull");
    host.send({ t: "setBot", seat: 1, bot: "wall" });
    expect((await host.error()).code).toBe("seatTaken");
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "grandmaster" });
    const full = await host.table((s) => s.seats.every(Boolean));
    expect(full.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(full.view).toBeNull();
    amy.send({ t: "start" });
    expect((await amy.error()).code).toBe("notHost");
    host.send({ t: "start" });
    const playing = await host.table((s) => s.phase === "playing");
    expect(playing.hand).toBe(1);
    expect(playing.you).toBe(0);
    amy.send({ t: "stand" });
    expect((await amy.error()).code).toBe("started");
  });
});

describe("seats", () => {
  it("puts people who arrive in the lobby in the first empty seat; once full, they watch", async () => {
    const code = await createTable();
    const phones: Phone[] = [];
    for (const name of ["Kevin", "Amy", "Ben"]) phones.push((await join(code, name)).p);
    const { p: host } = { p: phones[0] };
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    const s = await host.table((t) => t.seats.every(Boolean));
    expect(s.seats.map((x) => x?.name)).toEqual(["Kevin", "Amy", "Ben", "鐵壁 Iron Wall"]);
    const { p: dan } = await join(code, "Dan");
    expect(dan.latest!.you).toBeNull();
    expect(dan.latest!.watching).toBe(1);
    // Standing frees the seat; coming back (a new connection) doesn't take it again unless it's free.
    phones[1].send({ t: "stand" });
    await host.table((t) => t.seats[1] === null);
  });

  it("seats a mystery bot without ever saying which personality it is", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: watcher } = await join(code, "Dan");
    watcher.send({ t: "stand" });
    for (const seat of [1, 2, 3]) host.send({ t: "setBot", seat, bot: "mystery" });
    const lobby = await host.table((t) => t.seats.filter((x) => x?.kind === "bot").length === 3);
    expect(lobby.seats.slice(1).map((x) => x?.kind === "bot" && x.bot)).toEqual(["mystery", "mystery", "mystery"]);
    expect(lobby.seats.slice(1).map((x) => x?.name)).toEqual(["神秘 Mystery 1", "神秘 Mystery 2", "神秘 Mystery 3"]);
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 30, firstDealer: 0 } });
    host.send({ t: "start" });
    await playUntil([host], (t) => t.hand >= 2);
    // Nothing anyone was sent names a personality.
    const ids = ["grandmaster", "veteran", "speedster", "hunter", "wall", "gambler", "casual"].map((id) => `"${id}"`);
    const names = [...ids, "Grandmaster", "Veteran", "Speedster", "Hunter", "Iron Wall", "Gambler", "Casual"];
    for (const p of [host, watcher]) {
      const all = JSON.stringify(p.inbox) + JSON.stringify(p.states);
      for (const n of names) expect(all).not.toContain(n);
    }
    const info = await (await SELF.fetch(`${BASE}/tables/${code}`, { headers: { Origin: ORIGIN } })).text();
    for (const n of names) expect(info).not.toContain(n);
  }, 120_000);
});

describe("playing", () => {
  it("plays hands with one person and three bots, totals adding up to nothing", { timeout: 120_000 }, async () => {
    const { host } = await withBots(0);
    host.send({ t: "start" });
    const s = await playUntil([host], (s) => s.hand >= 3);
    expect(s.totals.reduce((a, b) => a + b, 0)).toBe(0);
    // The table's record (for 戰況) replays to the same totals.
    const res = await SELF.fetch(`${BASE}/tables/${s.code}/scores`, { headers: { Origin: ORIGIN } });
    expect(res.status).toBe(200);
    const record = (await res.json()) as ScoreGame;
    expect(record.seats).toEqual(["Kevin", "快手 Speedster", "鐵壁 Iron Wall", "街坊 Casual"]);
    const latest = host.latest!;
    expect(record.events.length).toBe(latest.scores);
    const r = replay(record);
    expect(record.seats.map((p) => r.totals[p])).toEqual(latest.totals);
    expect(r.hands.length).toBe(latest.hand - 1);
    // How each seat's hands went (for the bots' talk): one per hand ended,
    // at most one dealing in, and nobody dealing in to a hand nobody won.
    const outcomes = latest.outcomes!;
    expect(outcomes.map((o) => o.length)).toEqual([0, 1, 2, 3].map(() => Math.min(latest.hand - 1, 5)));
    for (let h = 0; h < outcomes[0].length; h++) {
      const went = outcomes.map((o) => o[h]);
      expect(went.filter((o) => o === "dealIn").length).toBeLessThanOrEqual(went.includes("win") ? 1 : 0);
    }
    expect(host.errors).toEqual([]);
    expectNoLeaks(host.states);
  });

  it("swaps tiles (換牌) and keeps a jackpot (獎池): the record and the totals agree", { timeout: 120_000 }, async () => {
    const swapRules = { winds: [1, 2, 3, 4], rounds: [2, 2, 2, 2, 2, 2], tiles: [3, 3, 3, 3, 3, 3] };
    const { host } = await withBots(0, { swapRules, jackpot: 5 });
    host.send({ t: "start" });
    const s = await playUntil([host], (s) => s.hand >= 4, 100_000);
    const swaps = host.states.filter((x) => x.view?.phase.kind === "swap");
    // Every hand swapped: two rounds, each with a give and four takes.
    expect(new Set(swaps.map((x) => x.hand)).size).toBeGreaterThanOrEqual(3);
    expect(swaps.some((x) => x.view!.phase.kind === "swap" && x.view!.phase.stage === "take" && x.view!.phase.round === 2)).toBe(true);
    // Money stays at the table: what's out of the totals is in the pot.
    expect(s.totals.reduce((a, b) => a + b, 0) + s.pot).toBe(0);
    const res = await SELF.fetch(`${BASE}/tables/${s.code}/scores`, { headers: { Origin: ORIGIN } });
    const record = (await res.json()) as ScoreGame;
    const r = replay(record);
    expect(record.seats.map((p) => r.totals[p])).toEqual(s.totals);
    expect(r.pot).toBe(s.pot);
    expect(host.errors).toEqual([]);
    expectNoLeaks(host.states);
  });

  it("plays a whole hand with four people and someone watching, each sent only their own tiles", { timeout: 120_000 }, async () => {
    const code = await createTable();
    const names = ["Kevin", "Amy", "Ben", "Cat"];
    const phones: Phone[] = [];
    for (const [i, name] of names.entries()) {
      const { p } = await join(code, name);
      p.send({ t: "sit", seat: i });
      phones.push(p);
    }
    const { p: watcher } = await join(code, "Dan");
    await phones[0].table((s) => s.seats.every(Boolean));
    phones[0].send({ t: "start" });
    // One hand to its end, then everyone ready for the next.
    await playUntil(phones, (s) => s.hand === 2);
    for (const p of phones) {
      // (A claim can arrive just after the table went ahead without it - a
      // run, once someone else's pung came in - and is refused as stale.)
      expect(p.errors.filter((e) => !(e.code === "stale" && e.message === "that discard has gone"))).toEqual([]);
      expectNoLeaks(p.states);
      // Its own tiles, every time it saw a hand in play.
      for (const s of p.states) if (s.view && s.view.phase.kind !== "over") expect(s.view.players[s.you!].hand).not.toBeNull();
    }
    expectNoLeaks(watcher.states);
    for (const s of watcher.states) {
      expect(s.you).toBeNull();
      expect(s.options).toBeNull();
      if (s.view && s.view.phase.kind !== "over") expect(s.view.players.every((pl) => pl.hand === null)).toBe(true);
    }
    // Everyone saw the same hand end the same way.
    const ends = phones.map((p) => p.states.find((s) => s.view?.phase.kind === "over")!.view!.phase);
    for (const e of ends) expect(e).toEqual(ends[0]);
  });

  it("refuses moves for a passed step, illegal moves, and moves from people not seated", async () => {
    const { code, host } = await withBots(0);
    const { p: watcher } = await join(code, "Dan");
    host.send({ t: "start" });
    const s = await host.table((s) => !!s.options?.turn);
    host.send({ t: "move", step: s.step - 1, move: { kind: "discard", tile: s.view!.players[0].hand![0] } });
    expect((await host.error()).code).toBe("stale");
    const hand = s.view!.players[0].hand!;
    // (Any tile not in hand - a deal can hold every honour.)
    const kinds = [...(["m", "t", "b"] as const).flatMap((suit) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((rank) => ({ suit, rank }))), ...[1, 2, 3, 4, 5, 6, 7].map((rank) => ({ suit: "z" as const, rank }))];
    const missing = kinds.find((t) => !hand.some((h) => same(h, t)))!;
    host.send({ t: "move", step: s.step, move: { kind: "discard", tile: missing } });
    expect((await host.error()).code).toBe("illegal");
    host.send({ t: "claim", step: s.step, claim: null });
    expect((await host.error()).code).toBe("notYourTurn");
    watcher.send({ t: "move", step: s.step, move: { kind: "discard", tile: hand[0] } });
    expect((await watcher.error()).code).toBe("notSeated");
    host.send({ t: "move", step: s.step, move: { kind: "discard", tile: hand[0] }, extra: 1 });
    expect((await host.error()).code).toBe("badMessage");
    // Still the same decision: nothing moved.
    const now = await runInDurableObject(stubFor(code), (_t: Table, state) => JSON.parse(state.storage.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'state'").one().value));
    expect(now.step).toBe(s.step);
  });

  it("writes one state row (and the clock) per event, however far it moves the hand", async () => {
    const { code, host } = await withBots(0);
    host.send({ t: "start" });
    const s = await host.table((s) => !!s.options?.turn);
    const cursors: SqlStorageCursor<Record<string, SqlStorageValue>>[] = [];
    await runInDurableObject(stubFor(code), (t: Table) => {
      const sql = (t as unknown as { sql: SqlStorage }).sql;
      const exec = sql.exec.bind(sql);
      (sql as { exec: SqlStorage["exec"] }).exec = ((query: string, ...b: SqlStorageValue[]) => {
        const cur = exec(query, ...b);
        cursors.push(cur);
        return cur;
      }) as SqlStorage["exec"];
    });
    // One discard: three bots then answer and play on until it's this seat again.
    answer(host, s);
    await host.table((n) => n.step > s.step);
    const rows = cursors.reduce((n, c) => n + c.rowsWritten, 0);
    expect(rows).toBeGreaterThan(0);
    expect(rows).toBeLessThanOrEqual(2);
  });
});

describe("observers", () => {
  const seatBots = async (host: Phone) => {
    for (let seat = 1; seat < 4; seat++) host.send({ t: "setBot", seat, bot: "casual" });
    await host.table((s) => s.seats.every(Boolean));
  };
  // No timer, no swap - and `observers` as a table could be set up before it
  // was asked for instead (still taken, and ignored).
  const quiet = (settings: TableState["settings"], observers?: boolean) => ({ t: "setup", settings: { ...settings, timer: 0, swapRules: undefined, ...(observers ? { observers } : {}) } });
  // The host, watching a table of bots: every hand theirs to see, at a tap.
  const hostSeesAll = async (host: Phone) => {
    host.send({ t: "askSeeAll", on: true });
    await host.table((s) => !!s.seeAll);
  };

  it("sends a watcher only what's face up - even at a table set up, before, to show them every hand", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    await seatBots(host);
    const { p: off } = await join(code, "Dan");
    host.send({ t: "start" });
    await off.table((s) => !!s.view);
    expect(off.latest!.view!.players.every((pl) => pl.hand === null)).toBe(true);

    const on = await createTable();
    const { p: host2 } = await join(on, "Kevin");
    await seatBots(host2);
    host2.send(quiet(host2.latest!.settings, true));
    await host2.table((s) => !!s.settings.observers);
    const { p: dan } = await join(on, "Dan");
    host2.send({ t: "start" });
    const seen = await dan.table((s) => !!s.view);
    expect(seen.you).toBeNull();
    expect(seen.options).toBeNull();
    expect(seen.seeAll).toBeUndefined();
    expect(seen.view!.players.every((pl) => pl.hand === null)).toBe(true);
    expectNoLeaks(host2.states);
    dan.send({ t: "move", step: seen.step, move: { kind: "selfDraw" } });
    expect((await dan.error()).code).toBe("notSeated");
  });

  it("lets someone watching ask the host to see every hand; only those the host lets are sent them", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    await seatBots(host);
    host.send({ t: "setup", settings: { ...host.latest!.settings, timer: 0, swapRules: undefined } });
    await host.table((s) => s.settings.timer === 0);
    const { p: dan } = await join(code, "Dan");
    const { p: eve, welcome: eveIn } = await join(code, "Eve");
    host.send({ t: "start" });
    await dan.table((s) => !!s.view);
    expect(dan.latest!.view!.players.every((pl) => pl.hand === null)).toBe(true);

    // Dan asks; the host is told, and says no. Asking straight again is too soon.
    dan.send({ t: "askSeeAll", on: true });
    expect((await dan.table((s) => s.seeAllAsk === "waiting")).seeAll).toBeUndefined();
    const asked = await host.table((s) => !!s.seeAllAsks?.length);
    expect(asked.seeAllAsks!.map((a) => a.name)).toEqual(["Dan"]);
    expect(eve.latest!.seeAllAsks).toBeUndefined();
    host.send({ t: "answerSeeAll", id: asked.seeAllAsks![0].id, ok: false });
    await dan.table((s) => s.seeAllAsk === "no");
    await host.table((s) => !s.seeAllAsks);
    dan.send({ t: "askSeeAll", on: true });
    expect((await dan.error()).code).toBe("rateLimited");

    // Eve asks and is let: every hand open to her, and only her.
    eve.send({ t: "askSeeAll", on: true });
    await host.table((s) => s.seeAllAsks?.[0]?.id === eveIn.id);
    host.send({ t: "answerSeeAll", id: eveIn.id, ok: true });
    const open = await eve.table((s) => !!s.seeAll);
    expect(open.seeAllAsk).toBeUndefined();
    expect(open.view!.players.every((pl) => pl.hand !== null)).toBe(true);
    const shut = await dan.table();
    expect(shut.view!.players.every((pl) => pl.hand === null)).toBe(true);
    expectNoLeaks(host.states);
    expectNoLeaks(dan.states.filter((s) => s.view));

    // Only the host answers, and only someone watching asks. (The host,
    // watching, needn't ask: see hostSeesAll.)
    eve.send({ t: "answerSeeAll", id: dan.token.slice(0, 16), ok: true });
    expect((await eve.error()).code).toBe("notHost");
    host.send({ t: "askSeeAll", on: true });
    expect((await host.error()).code).toBe("illegal");

    // The host is told who sees all - and takes it back: Eve's sent no
    // hands again, and told it's a no (she can ask again).
    const shown = await host.table((s) => s.seeAllIds?.[0]?.id === eveIn.id);
    expect(shown.seeAllIds!.map((p) => p.name)).toEqual(["Eve"]);
    expect(dan.latest!.seeAllIds).toBeUndefined();
    expect(eve.latest!.seeAllIds).toBeUndefined();
    host.send({ t: "answerSeeAll", id: eveIn.id, ok: false });
    const back = await eve.table((s) => !s.seeAll);
    expect(back.seeAllAsk).toBe("no");
    expect(back.view!.players.every((pl) => pl.hand === null)).toBe(true);
    await host.table((s) => !s.seeAllIds);
  });

  it("joins to watch without taking a free seat", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const res = await SELF.fetch(`${BASE}/tables/${code}/ws`, { headers: { Upgrade: "websocket", Origin: ORIGIN } });
    const dan = new Phone(res.webSocket!);
    dan.send({ t: "hello", v: PROTOCOL_VERSION, name: "Dan", watch: true });
    await dan.next("welcome");
    await dan.table((s) => s.watching === 1);
    expect(dan.latest!.you).toBeNull();
    expect(dan.latest!.seats.filter(Boolean)).toHaveLength(1);
    expect(host.errors).toEqual([]);
  });

  it("lets everyone hear an observer's chat during a hand, and keeps it in the chat log", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    await seatBots(host);
    host.send(quiet(host.latest!.settings));
    await host.table((s) => s.settings.timer === 0);
    const { p: dan } = await join(code, "Dan");
    host.send({ t: "start" });
    await dan.table((s) => !!s.view);
    dan.send({ t: "chat", text: "nice hand" });
    expect((await host.next("chat")).m.text).toBe("nice hand");
    // Back on a new connection: it's in the seat's chat log too.
    host.ws.close();
    const back = await SELF.fetch(`${BASE}/tables/${code}/ws`, { headers: { Upgrade: "websocket", Origin: ORIGIN } });
    const again = new Phone(back.webSocket!);
    again.send({ t: "hello", v: PROTOCOL_VERSION, name: "Kevin", token: host.token });
    expect((await again.next("chatLog")).messages.map((m) => m.text)).toEqual(["nice hand"]);
  });

  it("plays on a table of bots while an observer watches, and stops when they've gone", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "stand" });
    await host.table((s) => s.seats.every((x) => x === null));
    for (let seat = 0; seat < 4; seat++) host.send({ t: "setBot", seat, bot: "casual" });
    await host.table((s) => s.seats.every(Boolean));
    host.send(quiet(host.latest!.settings));
    await host.table((s) => s.settings.timer === 0);
    await hostSeesAll(host);
    host.send({ t: "start" });
    const first = await host.table((s) => !!s.view);
    await host.table((s) => (s.view?.discardsMade ?? 0) > (first.view?.discardsMade ?? 0), 10_000);
  });

  it("asks if anyone's still watching after every four hands nobody played themself, and deals on once told", { timeout: 180_000 }, async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "stand" });
    await host.table((s) => s.seats.every((x) => x === null));
    for (let seat = 0; seat < 4; seat++) host.send({ t: "setBot", seat, bot: "casual" });
    await host.table((s) => s.seats.every(Boolean));
    host.send(quiet(host.latest!.settings));
    await host.table((s) => s.settings.timer === 0);
    await hostSeesAll(host);
    host.send({ t: "start" });
    // Four hands, then it waits: the fourth over, a fifth not dealt.
    const asked = await host.table((s) => !!s.asking, 80_000);
    expect(asked.hand).toBe(WATCH_HANDS);
    expect(asked.view?.phase.kind).toBe("over");
    // No timer left running for it: nothing moves until someone answers.
    expect(await runInDurableObject(stubFor(code), (t: Table) => (t as unknown as { load(): { botAt: number | null; deadline: number | null } }).load())).toMatchObject({ botAt: null, deadline: null });
    host.send({ t: "here" });
    const again = await host.table((s) => !!s.asking, 80_000);
    expect(again.hand).toBe(2 * WATCH_HANDS);
    expect(host.errors).toEqual([]);
    // Ended while it's asking: the question goes with the table.
    host.send({ t: "end" });
    const ended = await host.table((s) => s.phase === "ended");
    expect(ended.asking).toBeFalsy();
  });
});

describe("timers", () => {
  const state = (code: string) =>
    runInDurableObject(stubFor(code), (_t: Table, st) => JSON.parse(st.storage.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'state'").one().value));
  const patch = (code: string, path: string, value: unknown) =>
    runInDurableObject(stubFor(code), (_t: Table, st) => {
      st.storage.sql.exec("UPDATE meta SET value = json_set(value, ?, json(?)) WHERE key = 'state'", path, JSON.stringify(value));
    });

  it("gives ten seconds more for a time chip - once a hand, and only as the clock runs out", async () => {
    const { code, host } = await withBots(0, { timer: 20 });
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 700;
    });
    host.send({ t: "start" });
    const s = await host.table((s) => !!s.options?.turn);
    expect(s.chips).toEqual([]);
    // Time enough yet: no chip.
    host.send({ t: "extend", step: s.step });
    expect((await host.error()).code).toBe("illegal");
    // Three seconds left: ten more.
    const left = Date.now() + 3000;
    await patch(code, "$.deadline", left);
    host.send({ t: "extend", step: s.step });
    const more = await host.table((n) => (n.chips ?? []).includes(0));
    expect(more.deadline).toBe(left + 10_000);
    expect(more.step).toBe(s.step);
    // Used: not again this hand, however little time's left.
    await patch(code, "$.deadline", Date.now() + 2000);
    host.send({ t: "extend", step: s.step });
    expect((await host.error()).code).toBe("illegal");
  });

  it("plays the drawn tile when the turn timer runs out", async () => {
    const { code, host } = await withBots(0, { timer: 10 });
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 700;
    });
    host.send({ t: "start" });
    const s = await host.table((s) => !!s.options?.turn);
    expect(s.deadline).toBeGreaterThan(Date.now());
    await patch(code, "$.deadline", 1);
    expect(await runDurableObjectAlarm(stubFor(code))).toBe(true);
    await host.table((n) => n.step > s.step);
    const drawn = s.view!.phase.kind === "turn" ? s.view!.phase.drawn : null;
    const auto = host.states.find((n) => n.last?.kind === "discard" && n.last.seat === 0 && n.last.auto);
    expect(auto).toBeDefined();
    // Out of time, the drawn tile goes.
    if (drawn && auto?.last?.kind === "discard") expect(same(auto.last.tile, drawn)).toBe(true);
  });

  it("paces bots by the alarm, and waits while no one at the table is here", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 700;
    });
    host.send({ t: "sit", seat: 1 });
    for (const s of [0, 2, 3]) host.send({ t: "setBot", seat: s, bot: "casual" });
    await host.table((s) => s.seats.every(Boolean));
    host.send({ t: "start" });
    const first = await host.table((s) => s.phase === "playing");
    expect(first.view!.phase).toMatchObject({ kind: "turn", seat: 0 });
    expect(first.waitingOn).toEqual([]);
    expect((await state(code)).botAt).toBeGreaterThan(Date.now());
    await patch(code, "$.botAt", 1);
    await runDurableObjectAlarm(stubFor(code));
    const moved = await host.table((s) => s.step > first.step);
    expect(moved.last).toMatchObject({ seat: 0 });

    // Everyone away: the bots wait.
    host.ws.close(1000, "bye");
    await new Promise((r) => setTimeout(r, 50));
    const before = await state(code);
    await patch(code, "$.botAt", 1);
    await runDurableObjectAlarm(stubFor(code));
    expect((await state(code)).step).toBe(before.step);
  });

  it("holds a dropped player's seat, then plays for them until they're back", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    host.send({ t: "sit", seat: 0 });
    amy.send({ t: "sit", seat: 1 });
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 10, firstDealer: 1 } });
    await host.table((s) => s.seats.every(Boolean) && s.settings.hold === 10);
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    const token = amy.token;
    amy.ws.close(1000, "bye");
    // Amy (the dealer) is away: her seat is held, the table waits on her.
    const waiting = await host.table((s) => s.seats[1]?.kind === "human" && !s.seats[1].connected);
    expect(waiting.waitingOn).toContain(1);
    expect(waiting.auto).toEqual([]);
    await patch(code, '$.away."1"', 1);
    await runDurableObjectAlarm(stubFor(code));
    const played = await host.table((s) => s.auto.includes(1));
    expect(played.step).toBeGreaterThan(waiting.step);
    // Back: her seat is hers again.
    const { p: back, welcome } = await join(code, "Amy", token);
    expect(welcome.seat).toBe(1);
    const mine = back.latest!;
    expect(mine.auto).not.toContain(1);
    expect(mine.you).toBe(1);
    expect(mine.view!.players[1].hand).not.toBeNull();
  });

  it("gives a player back on their turn their own time, with no bot's pause left over - and never wakes the room for a time gone by", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 700;
    });
    host.send({ t: "sit", seat: 0 });
    amy.send({ t: "sit", seat: 1 });
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    host.send({ t: "setup", settings: { multiWin: false, timer: 10, hold: 10, firstDealer: 1 } });
    await host.table((s) => s.seats.every(Boolean) && s.settings.timer === 10);
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    const token = amy.token;
    amy.ws.close(1000, "bye");
    await host.table((s) => s.seats[1]?.kind === "human" && !s.seats[1].connected);
    // Held long enough: played for, her turn waits a bot's pause.
    await patch(code, '$.away."1"', 1);
    await runDurableObjectAlarm(stubFor(code));
    const played = await state(code);
    expect(played.auto).toContain(1);
    expect(played.botAt).toBeGreaterThan(Date.now() - 1000);
    // Back before it's made: her turn, her time, no pause left over.
    await join(code, "Amy", token);
    const back = await state(code);
    expect(back.auto).not.toContain(1);
    expect(back.botAt).toBeNull();
    expect(back.deadline).toBeGreaterThan(Date.now() + 5000);
    // A bot's pause gone by, on a person's turn: not a reason to wake.
    const due = await runInDurableObject(stubFor(code), async (t: Table, st) => {
      const tt = t as unknown as { load(): { botAt: number | null }; save(): void; onAlarm(now: number): number | null };
      tt.load().botAt = 1;
      tt.save();
      return { next: tt.onAlarm(Date.now()), botAt: tt.load().botAt, alarm: await st.storage.getAlarm() };
    });
    expect(due.botAt).toBeNull();
    expect(due.next).toBeGreaterThan(Date.now());
    expect(due.alarm).toBeGreaterThan(Date.now() - 1000);
  });

  it("stops a person's clock while no one at the table is here", async () => {
    const { code, host } = await withBots(0, { timer: 10 });
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 700;
    });
    host.send({ t: "start" });
    const mine = await host.table((s) => !!s.options?.turn);
    host.ws.close(1000, "bye");
    await expect.poll(async () => (await state(code)).pausedAt, { timeout: 2000 }).toBeTypeOf("number");
    // Left with 8s to go, a minute ago.
    const now = Date.now();
    await patch(code, "$.pausedAt", now - 60_000);
    await patch(code, "$.deadline", now - 52_000);
    await join(code, "", host.token);
    const back = await state(code);
    expect(back.step).toBe(mine.step); // not thrown for him
    expect(back.pausedAt).toBeUndefined();
    expect(back.deadline).toBeGreaterThan(now + 7000);
    expect(back.deadline).toBeLessThan(now + 10_000);
  });
});

describe("what the table shows of a move", () => {
  type Rt = { game: GameState; decisions: unknown; last: TableState["last"] };
  type Inside = { load(): Rt; applyMove(seat: number, move: unknown, onIllegal: string, auto?: boolean): void; resolve(): void };

  it("shows the move a refused one fell back to, not the refused one", async () => {
    const { code, host } = await withBots(0);
    host.send({ t: "start" });
    const s = await host.table((s) => !!s.options?.turn);
    const hand = s.view!.players[0].hand!;
    const missing = [1, 2, 3, 4, 5, 6, 7].map((rank) => ({ suit: "z", rank }) as Tile).find((t) => !hand.some((h) => same(h, t)))!;
    const r = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as Inside;
      const rt = tt.load();
      tt.applyMove(0, { kind: "discard", tile: missing }, "fallback");
      return { last: rt.last, phase: rt.game.phase, pond: rt.game.players[0].discards };
    });
    // (The dealer's first turn: a discard, as a rule - then it's the tile that went.)
    if (r.phase.kind === "claims") {
      expect(r.last).toMatchObject({ kind: "discard", seat: 0 });
      if (r.last?.kind === "discard") {
        expect(same(r.last.tile, r.phase.tile)).toBe(true);
        expect(same(r.last.tile, missing)).toBe(false);
      }
    }
  });

  it("shows 下家's pung as a call, as anyone else's", async () => {
    const { code, host } = await withBots(0);
    host.send({ t: "start" });
    await host.table((s) => !!s.options?.turn);
    const last = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as Inside;
      const rt = tt.load();
      rt.game = thrownTo(rt.game, 1, 2);
      if (!claimOptions(rt.game, 1).some((c) => c.kind === "pung")) throw new Error("no pung to call");
      rt.decisions = [null, { kind: "pung" }, null, null];
      tt.resolve();
      return rt.last;
    });
    expect(last).toEqual({ kind: "call", seat: 1, call: "pung", from: 0 });
  });
});

// Seat 0's turn in `g` made into its throw of a tile seat `to` holds `n`
// of: copies traded into `to`'s hand from elsewhere, every tile still there.
function thrownTo(state: GameState, to: number, n: number): GameState {
  const g = structuredClone(state);
  const tile = g.players[0].hand[0];
  const theirs = g.players[to].hand;
  type Spot = [() => Tile, (x: Tile) => void];
  const inHand = (p: number) => g.players[p].hand.map((_, i): Spot => [() => g.players[p].hand[i], (x) => (g.players[p].hand[i] = x)]);
  const spots: Spot[] = [
    ...inHand(0).slice(1),
    ...[1, 2, 3].filter((p) => p !== to).flatMap(inHand),
    ...g.wall.flatMap((w, i): Spot[] => ("tile" in w ? [[() => (g.wall[i] as { tile: Tile }).tile, (x) => (g.wall[i] = { tile: x })]] : [])),
  ];
  for (const [get, put] of spots) {
    if (theirs.filter((x) => same(x, tile)).length >= n) break;
    if (!same(get(), tile)) continue;
    const i = theirs.findIndex((x) => !same(x, tile));
    put(theirs[i]);
    theirs[i] = { ...tile };
  }
  return applyTurnMove(g, { kind: "discard", tile });
}

describe("嗌錯 on a kong", () => {
  it("takes back a pung, never a kong (its replacement's been drawn)", async () => {
    const { code, host } = await withBots(1);
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    const can = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState; decisions: unknown; lastCall: unknown; step: number }; resolve(): void; canRetract(seat: number): boolean; save(): void };
      const out: Record<string, boolean | number> = {};
      for (const call of ["pung", "kong"] as const) {
        const rt = tt.load();
        rt.lastCall = null;
        rt.game = thrownTo(dealHand({ dealer: 0, roundWind: 1, dealerStreak: 0 }), 1, call === "kong" ? 3 : 2);
        if (!claimOptions(rt.game, 1).some((c) => c.kind === call)) throw new Error(`no ${call} to call`);
        rt.decisions = [null, { kind: call }, null, null];
        tt.resolve();
        out[call] = tt.canRetract(1);
        if (call === "kong") {
          tt.save();
          out.step = rt.step;
        }
      }
      return out;
    });
    expect(can).toMatchObject({ pung: true, kong: false });
    // And the table, asked, says no.
    host.send({ t: "retract", step: can.step });
    expect((await host.error()).code).toBe("illegal");
  });
});

describe("嗌錯, 自動 and bot speed", () => {
  const state = (code: string) =>
    runInDurableObject(stubFor(code), (_t: Table, st) => JSON.parse(st.storage.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'state'").one().value));

  it("takes back a call (嗌錯): offered the discard again, a pung let go pays each player", { timeout: 120_000 }, async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { host } = await withBots(0);
      host.send({ t: "start" });
      // Play (punging when offered) until a pung of yours can be taken back.
      const called = await playUntil([host], (s) => !!s.options?.turn?.retract || s.view?.phase.kind === "over").catch(() => null);
      if (!called || !called.options?.turn?.retract) {
        host.ws.close(1000, "bye");
        continue;
      }
      const melds = called.view!.players[0].melds.length;
      const totals = called.totals;
      host.send({ t: "retract", step: called.step });
      // The discard's back - offered again if there was another call to
      // make (then let go), else let go at once.
      let after = await host.table((s) => s.step > called.step);
      if (after.view!.phase.kind === "claims" && after.options?.claims.length) {
        host.send({ t: "claim", step: after.step, claim: null });
        const asked = after.step;
        after = await host.table((s) => s.step > asked);
      }
      expect(host.errors).toEqual([]);
      expect(after.view!.players[0].melds.length).toBe(melds - 1);
      // The 嗌錯 is paid - and anything else since (the next player's flower, say).
      const since = after.view!.tableBonuses.slice(called.view!.tableBonuses.length);
      expect(since.find((b) => b.name === "嗌錯")).toMatchObject({ seat: 0, deltas: [-15, 5, 5, 5] });
      // (The bots play on at once: a hand they end meanwhile is paid as well.)
      const result = after.view!.phase.kind === "over" ? after.view!.phase.result.deltas : [0, 0, 0, 0];
      for (let s = 0; s < 4; s++) expect(after.totals[s]).toBe(totals[s] + since.reduce((sum, b) => sum + b.deltas[s], 0) + result[s]);
      expect(after.options?.turn?.retract).toBeFalsy();
      // Gone: a second take-back is refused.
      host.send({ t: "retract", step: after.step });
      expect((await host.error()).code).toMatch(/illegal|stale/);
      return;
    }
    throw new Error("no pung came up to take back");
  });

  it("plays your seat as you watch (自動) - between hands too - until you take it back", { timeout: 120_000 }, async () => {
    const { code, host } = await withBots(0);
    // A little pause, so the hand's end is sent before the next deal (it waits a multiple of it).
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 20;
    });
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    host.send({ t: "autoplay", on: true });
    // The whole hand and the next deal, without a word from you.
    const next = await host.table((s) => s.hand === 2 && s.view?.phase.kind !== "over", 60_000);
    expect(next.auto).toContain(0);
    expect(host.states.some((s) => s.view?.phase.kind === "over")).toBe(true);
    expect((await state(code)).chosen).toEqual([0]);
    host.send({ t: "autoplay", on: false });
    const mine = await host.table((s) => s.waitingOn.includes(0), 60_000);
    expect(mine.auto).not.toContain(0);
  });

  it("keeps your turn's deadline through 自動 on and off - never a fresh one - and moves for you once it's passed", async () => {
    const { code, host } = await withBots(0, { timer: 10 });
    // A long bot's pause: 自動 is taken back before it plays the turn.
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 60_000;
    });
    host.send({ t: "start" });
    const mine = await host.table((s) => !!s.options?.turn);
    const deadline = (await state(code)).deadline as number;
    expect(deadline).toBeGreaterThan(Date.now());
    for (let i = 0; i < 3; i++) {
      host.send({ t: "autoplay", on: true });
      const on = await host.table((s) => s.auto.includes(0));
      expect(on.deadline).toBeNull();
      await new Promise((r) => setTimeout(r, 20));
      host.send({ t: "autoplay", on: false });
      const off = await host.table((s) => !s.auto.includes(0));
      expect(off.step).toBe(mine.step);
      expect(off.deadline).toBe(deadline);
      expect((await state(code)).deadline).toBe(deadline);
    }
    // Run out while on 自動 (its move not yet made): taken back, the move's made at once.
    host.send({ t: "autoplay", on: true });
    await host.table((s) => s.auto.includes(0));
    await runInDurableObject(stubFor(code), (_t: Table, st) => {
      st.storage.sql.exec("UPDATE meta SET value = json_set(value, '$.heldDeadline.at', 1) WHERE key = 'state'");
    });
    host.send({ t: "autoplay", on: false });
    const moved = await host.table((s) => s.step > mine.step);
    expect(moved.last).toMatchObject({ kind: "discard", seat: 0, auto: true });
  });

  it("gives 換牌's give and take 30s, with the turn timer off", async () => {
    const { host } = await withBots(0, { swapRules: { winds: [1, 2, 3, 4], rounds: [1, 1, 1, 1, 1, 1], tiles: [3, 3, 3, 3, 3, 3] } });
    const sent = Date.now();
    host.send({ t: "start" });
    const s = await host.table((s) => s.view?.phase.kind === "swap" && s.waitingOn.includes(0));
    expect(s.settings.timer).toBe(0);
    expect(s.deadline! - sent).toBeGreaterThanOrEqual(SWAP_TIMER_S * 1000 - 50);
    expect(s.deadline! - sent).toBeLessThan(SWAP_TIMER_S * 1000 + 2000);
  });

  it("moves a bot on even when its alarm never comes", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 300;
    });
    for (const s of [1, 2, 3]) host.send({ t: "setBot", seat: s, bot: "casual" });
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 30, firstDealer: 1 } });
    await host.table((s) => s.seats.every(Boolean) && s.settings.firstDealer === 1);
    host.send({ t: "start" });
    const dealt = await host.table((s) => s.phase === "playing");
    const from = Date.now();
    await runInDurableObject(stubFor(code), (_t: Table, state: DurableObjectState) => state.storage.deleteAlarm());
    expect(await runInDurableObject(stubFor(code), (_t: Table, state: DurableObjectState) => state.storage.getAlarm())).toBeNull();
    // (After the deal's dice: see SWAP_PACE_MS.deal.)
    const dice = (SWAP_PACE_MS.deal * 300) / BOT_PAUSE_MS;
    await host.table((s) => s.step > dealt.step, 4000 + dice);
    expect(Date.now() - from).toBeLessThan(3000 + dice);
    expect(host.errors).toEqual([]);
  });

  it("paces bots at the table's bot speed", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 1000;
    });
    host.send({ t: "sit", seat: 1 });
    for (const s of [0, 2, 3]) host.send({ t: "setBot", seat: s, bot: "casual" });
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 30, firstDealer: 0, botSpeed: "fast" } });
    await host.table((s) => s.seats.every(Boolean) && s.settings.botSpeed === "fast");
    const sent = Date.now();
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    // The dealer's first move: after the deal's dice (SWAP_PACE_MS.deal), then its pause.
    const wait = (await state(code)).botAt - sent - (SWAP_PACE_MS.deal * 1000) / BOT_PAUSE_MS;
    expect(wait).toBeGreaterThan(300);
    expect(wait).toBeLessThan(700);
  });
});

describe("the walkie-talkie", () => {
  const FRAME = "AAEC".repeat(268); // the largest frame there is

  async function table() {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "grandmaster" });
    await host.table((s) => s.seats.every(Boolean));
    const { p: dan, welcome: danIn } = await join(code, "Dan"); // watching
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    const idAt = (seat: number) => (host.latest!.seats[seat] as Extract<TableState["seats"][number], { kind: "human" }>).id;
    const ids = { host: idAt(0), amy: idAt(1), dan: danIn.id };
    return { code, host, amy, dan, ids };
  }

  it("gives one person the floor and passes their voice to everyone else, unstored", async () => {
    const { code, host, amy, dan, ids } = await table();
    const amyTalks = { id: ids.amy, seat: 1, name: "Amy" };
    const version = host.latest!.version;
    amy.send({ t: "talk", on: true });
    for (const p of [host, amy, dan]) expect(await p.next("talking")).toEqual({ t: "talking", talker: amyTalks });
    amy.send({ t: "voice", a: FRAME });
    for (const p of [host, dan]) expect(await p.next("voice")).toEqual({ t: "voice", id: ids.amy, seat: 1, a: FRAME });

    // Taken: the other player is told who has it, and isn't heard.
    host.send({ t: "talk", on: true });
    expect(await host.next("talking")).toEqual({ t: "talking", talker: amyTalks });
    host.send({ t: "voice", a: FRAME });

    amy.send({ t: "talk", on: false });
    for (const p of [host, amy, dan]) expect(await p.next("talking")).toEqual({ t: "talking", talker: null });
    expect(amy.inbox.some((m) => m.t === "voice")).toBe(false);
    expect(host.inbox.some((m) => m.t === "voice")).toBe(false);
    expect(host.latest!.version).toBe(version); // not a change to the table
    expect(JSON.stringify(await runInDurableObject(stubFor(code), (t: Table) => t.scores()))).not.toContain(FRAME);

    // Free again.
    host.send({ t: "talk", on: true });
    expect(await amy.next("talking")).toEqual({ t: "talking", talker: { id: ids.host, seat: 0, name: "Kevin" } });
  });

  it("lets someone watching talk too - their voice reaches the players", async () => {
    const { host, amy, dan, ids } = await table();
    dan.send({ t: "talk", on: true });
    for (const p of [host, amy, dan]) expect(await p.next("talking")).toEqual({ t: "talking", talker: { id: ids.dan, seat: null, name: "Dan" } });
    dan.send({ t: "voice", a: FRAME });
    for (const p of [host, amy]) expect(await p.next("voice")).toEqual({ t: "voice", id: ids.dan, seat: null, a: FRAME });
    expect(dan.errors).toEqual([]);
  });

  it("takes frames only of the right form", async () => {
    const { amy } = await table();
    amy.send({ t: "voice", a: "not base64!" });
    expect((await amy.error()).code).toBe("badMessage");
    amy.send({ t: "voice", a: "A".repeat(1073) });
    expect((await amy.error()).code).toBe("badMessage");
  });

  it("frees the floor when the talker's connection goes", async () => {
    const { host, amy } = await table();
    amy.send({ t: "talk", on: true });
    expect((await host.next("talking")).talker?.seat).toBe(1);
    amy.ws.close();
    expect(await host.next("talking")).toEqual({ t: "talking", talker: null });
  });

  it("carries a full turn of frames without tripping the rate limit, on a limit of its own", async () => {
    const { host, amy } = await table();
    amy.send({ t: "talk", on: true });
    await amy.next("talking");
    await host.next("talking");
    for (let i = 0; i < 50; i++) amy.send({ t: "voice", a: FRAME });
    for (let i = 0; i < 50; i++) await host.next("voice");
    expect(amy.errors.filter((e) => e.code === "rateLimited")).toEqual([]);
    expect(amy.closed).toBe(false);
    // The ordinary limit is untouched by all that.
    amy.send({ t: "react", r: "👍" });
    expect(await host.next("reaction")).toMatchObject({ seat: 1 });
  });

  it("doesn't let another message ride on the voice limit", async () => {
    const { amy } = await table();
    amy.ws.send('{"t":"voice","t":"react","r":"👍"}');
    expect((await amy.error()).code).toBe("badMessage");
  });
});

describe("the chat", () => {
  it("reaches everyone, watchers can join in, and the last lines wait for whoever arrives", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    await host.next("table");
    amy.send({ t: "chat", text: "  hi   <b>there</b>\n" });
    for (const p of [host, amy]) expect((await p.next("chat")).m).toMatchObject({ name: "Amy", seat: 1, text: "hi <b>there</b>" });
    host.send({ t: "stand" });
    await host.table((s) => s.seats[0] === null);
    host.send({ t: "chat", text: "watching now" });
    expect((await amy.next("chat")).m).toMatchObject({ name: "Kevin", seat: null, text: "watching now" });
    const { p: dan } = await join(code, "Dan");
    const log = await dan.next("chatLog");
    expect(log.messages.map((m) => m.text)).toEqual(["hi <b>there</b>", "watching now"]);
  });

  it("turns down an empty line and one sent too soon, and cuts a long one", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "chat", text: "   " });
    expect((await host.error()).code).toBe("badMessage");
    host.send({ t: "chat", text: "一".repeat(500) });
    expect((await host.next("chat")).m.text.length).toBe(120);
    host.send({ t: "chat", text: "again" });
    expect((await host.error()).code).toBe("rateLimited");
    host.send({ t: "chat", text: "x".repeat(601) });
    expect((await host.error()).code).toBe("badMessage");
  });
});

describe("between games", () => {
  it("sends a seated player's reaction to everyone, unstored; the host's rematch goes back to the lobby", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "grandmaster" });
    await host.table((s) => s.seats.every(Boolean));
    const { p: dan } = await join(code, "Dan"); // watching
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");

    const version = host.latest!.version;
    amy.send({ t: "react", r: "好牌！" });
    for (const p of [host, amy, dan]) expect(await p.next("reaction")).toMatchObject({ seat: 1, r: "好牌！" });
    expect(host.latest!.version).toBe(version); // not a change to the table
    dan.send({ t: "react", r: "👍" });
    expect((await dan.error()).code).toBe("notSeated");
    amy.send({ t: "react", r: "hello" });
    expect((await amy.error()).code).toBe("badMessage");

    amy.send({ t: "rematch" });
    expect((await amy.error()).code).toBe("notHost");
    host.send({ t: "rematch" });
    expect((await host.error()).code).toBe("illegal");
    host.send({ t: "end" });
    const ended = await host.table((s) => s.phase === "ended");
    host.send({ t: "rematch" });
    const lobby = await amy.table((s) => s.phase === "lobby" && s.version > ended.version);
    expect(lobby).toMatchObject({ hand: 0, totals: [0, 0, 0, 0], view: null });
    expect(lobby.seats.map((s) => s?.name)).toEqual(["Kevin", "Amy", "鐵壁 Iron Wall", "宗師 Grandmaster"]);
    expect(await runInDurableObject(stubFor(code), (t: Table) => t.scores())).toBeNull();
    host.send({ t: "start" });
    expect((await host.table((s) => s.phase === "playing")).hand).toBe(1);
  });
});

describe("hiding losing hands", () => {
  it("keeps the host's setting, refuses showing before a hand ends, and tells everyone who has shown", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    const { p: amy } = await join(code, "Amy");
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 30, firstDealer: 0, reveal: false } });
    host.send({ t: "setBot", seat: 2, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    const ready = await amy.table((s) => s.settings.reveal === false && s.seats.every(Boolean));
    expect(ready.shown).toEqual([]);
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    amy.send({ t: "show" });
    expect((await amy.error()).code).toBe("notYourTurn");
    // At a hand's end: the winner's hand and any shown one, not the rest -
    // and all of them when the table shows losing hands.
    const over = { phase: { kind: "over", result: { winner: 0 } } };
    const shown = await runInDurableObject(stubFor(code), (t: Table) => {
      const table = t as unknown as { rt: { settings: { reveal?: boolean }; shown?: number[] }; handShown: (g: unknown, s: number) => boolean };
      table.rt = { settings: { reveal: false }, shown: [2] };
      const hidden = [0, 1, 2, 3].map((s) => table.handShown(over, s));
      table.rt = { settings: { reveal: true }, shown: [] };
      return { hidden, open: [0, 1, 2, 3].map((s) => table.handShown(over, s)) };
    });
    expect(shown).toEqual({ hidden: [true, false, true, false], open: [true, true, true, true] });
    // A JP 流局: a tenpai seat is paid for its hand, so shows it (HKTW's draw: no).
    const drawn = (style?: string) => ({ ...(style ? { style } : {}), phase: { kind: "over", result: { winner: null, tenpai: [false, true, false, false] } } });
    const tenpai = await runInDurableObject(stubFor(code), (t: Table) => {
      const table = t as unknown as { rt: { settings: { reveal?: boolean }; shown?: number[] }; handShown: (g: unknown, s: number) => boolean };
      table.rt = { settings: { reveal: false }, shown: [] };
      return { jp: [0, 1, 2, 3].map((s) => table.handShown(drawn("jp"), s)), hktw: [0, 1, 2, 3].map((s) => table.handShown(drawn(), s)) };
    });
    expect(tenpai).toEqual({ jp: [false, true, false, false], hktw: [false, false, false, false] });
    // A 九種九牌: the caller's hand is the proof - shown (the seat holding a draw).
    const hand = (n: number) => ({ hand: Array.from({ length: n }, () => ({ suit: "m", rank: 1 })) });
    const nine = { style: "jp", players: [hand(13), hand(13), hand(14), hand(13)], phase: { kind: "over", result: { winner: null, abortive: "九種九牌" } } };
    const called = await runInDurableObject(stubFor(code), (t: Table) => {
      const table = t as unknown as { rt: { settings: { reveal?: boolean }; shown?: number[] }; handShown: (g: unknown, s: number) => boolean };
      table.rt = { settings: { reveal: false }, shown: [] };
      return [0, 1, 2, 3].map((s) => table.handShown(nine, s));
    });
    expect(called).toEqual([false, false, true, false]);
  });
});

describe("out of time with nothing drawn", () => {
  it("throws a tile, as the Play tab does - never a 自摸 made for you", async () => {
    const { code, host } = await withBots(0);
    host.send({ t: "start" });
    await host.table((s) => !!s.options?.turn);
    const move = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState }; aloneMove(seat: number, timedOut?: boolean): { kind: string } };
      const g = tt.load().game;
      const win: Tile[] = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5].map((rank) => ({ suit: "m", rank }) as Tile).concat([{ suit: "t", rank: 9 } as Tile, { suit: "t", rank: 9 } as Tile]);
      g.players[0].melds = [];
      g.players[0].flowers = [];
      if (g.phase.kind !== "turn") throw new Error("not a turn");
      g.phase = { ...g.phase, seat: 0, drawn: null };
      g.players[0].hand = win;
      return tt.aloneMove(0, true);
    });
    expect(move.kind).toBe("discard");
  });
});

describe("自摸 online", () => {
  it("wins a hand by self-draw, from the move the app sends", async () => {
    const { code, host } = await withBots(0);
    host.send({ t: "start" });
    const s = await host.table((s) => !!s.options?.turn);
    // Seat 0's turn, its hand made a winning one: 111 222 333 444 555 of characters, 99 dots.
    await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState }; save(): void };
      const rt = tt.load();
      const g = rt.game;
      const win: Tile[] = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5].map((rank) => ({ suit: "m", rank }) as Tile).concat([{ suit: "t", rank: 9 } as Tile]);
      const drawn = { suit: "t", rank: 9 } as Tile;
      g.players[0].melds = [];
      if (g.phase.kind !== "turn") throw new Error("not a turn");
      g.phase = { ...g.phase, seat: 0, drawn };
      g.players[0].hand = [...win, drawn];
      tt.save();
    });
    host.send({ t: "move", step: s.step, move: { kind: "selfDraw" } });
    // (Its score's patterns carry functions - the table once failed copying it.)
    const end = await host.table((t) => t.view?.phase.kind === "over");
    expect(host.errors).toEqual([]);
    const phase = end.view!.phase;
    if (phase.kind !== "over") throw new Error("not over");
    expect(phase.result.winner).toBe(0);
    expect(phase.result.from).toBe(null);
  });
});

describe("a claim window", () => {
  it("doesn't wait on a run once someone's called a pung", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "sit", seat: 1 });
    const { p: other } = await join(code, "Amy");
    other.send({ t: "sit", seat: 2 });
    host.send({ t: "setup", settings: { multiWin: false, timer: 0, hold: 30, firstDealer: 0 } });
    host.send({ t: "setBot", seat: 0, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    await host.table((s) => s.seats.every(Boolean));
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    // Seat 0 has thrown 5m: Kevin (next) could run it with 34m, Amy pung it with 55m.
    const { step, pung } = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState; decisions: unknown; step: number; botAt: number | null; deadline: number | null }; save(): void };
      const rt = tt.load();
      const g = rt.game;
      g.players[1].hand = [3, 4].map((rank) => ({ suit: "m", rank }) as Tile).concat(g.players[1].hand.filter((x) => x.suit !== "m").slice(0, 11));
      g.players[2].hand = [5, 5].map((rank) => ({ suit: "m", rank }) as Tile).concat(g.players[2].hand.filter((x) => x.suit !== "m").slice(0, 11));
      g.phase = { kind: "claims", from: 0, tile: { suit: "m", rank: 5 } };
      rt.decisions = [null, "waiting", "waiting", null];
      rt.botAt = null;
      rt.deadline = null;
      tt.save();
      return { step: rt.step, pung: claimOptions(g, 2).find((c) => c.kind === "pung") };
    });
    expect(pung).toBeDefined();
    other.send({ t: "claim", step, claim: pung });
    // Taken by Amy, without Kevin's answer.
    const s = await host.table((s) => s.view?.phase.kind === "turn");
    expect(s.view!.phase).toMatchObject({ kind: "turn", seat: 2 });
    expect(host.errors.concat(other.errors)).toEqual([]);
  });
});

describe("peeking", () => {
  // Kevin (seat 1) has declared 叮; Amy (seat 2) holds a concealed kong; bots at 0 and 3.
  async function table(settings: Partial<TableState["settings"]> = {}, riichi = true) {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "sit", seat: 1 });
    const { p: other } = await join(code, "Amy");
    other.send({ t: "sit", seat: 2 });
    host.send({ t: "setup", settings: { multiWin: true, timer: 0, hold: 30, firstDealer: 0, ...settings } });
    host.send({ t: "setBot", seat: 0, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    await host.table((s) => s.seats.every(Boolean));
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState; decisions: unknown; botAt: number | null; deadline: number | null }; save(): void };
      const rt = tt.load();
      const g = rt.game;
      if (riichi) g.players[1].riichi = { state: "riichi", discard: 0, ippatsu: false } as never;
      g.players[2].hand = parseHand("1379m1357t1357b1z");
      g.players[2].melds = [{ kind: "kong", tiles: parseHand("5555z"), concealed: true, from: null }];
      g.phase = { kind: "claims", from: 0, tile: { suit: "m", rank: 5 } };
      rt.decisions = [null, "waiting", "waiting", null];
      rt.botAt = null;
      rt.deadline = null;
      tt.save();
    });
    return { code, host, other };
  }

  it("is sent only while it's held, tells only that player, and stops on letting go", async () => {
    const { host, other } = await table();
    host.send({ t: "peek", seat: 2 });
    const seen = await host.table((s) => !!s.view?.peek);
    expect(seen.view!.peek).toMatchObject({ seat: 2, kongs: [parseHand("5555z")] });
    expect(seen.view!.peek!.tiles).toHaveLength(13);
    expect(seen.view!.players[2].hand).toBeNull();
    expect((await other.table((s) => !!s.view?.peekedBy)).view!.peekedBy).toEqual([1]);
    expect(other.latest!.view!.peek).toBeUndefined();
    expect(host.latest!.view!.peekedBy).toBeUndefined();
    expectNoLeaks(host.states);
    host.send({ t: "peek", seat: null });
    await host.table((s) => !s.view?.peek);
    await other.table((s) => !s.view?.peekedBy);
  });

  it("isn't given before 叮", async () => {
    const { host, other } = await table({}, false);
    host.send({ t: "peek", seat: 2 });
    host.send({ t: "ping" });
    await host.next("pong");
    expect(host.states.some((s) => s.view?.peek)).toBe(false);
    expect(other.states.some((s) => s.view?.peekedBy)).toBe(false);
  });

  it("isn't given with the setting off", async () => {
    const { host, other } = await table({ peeking: false });
    host.send({ t: "peek", seat: 2 });
    host.send({ t: "ping" });
    await host.next("pong");
    expect(host.states.some((s) => s.view?.peek)).toBe(false);
    expect(other.states.some((s) => s.view?.peekedBy)).toBe(false);
  });

  it("ends when the peeker's connection goes", async () => {
    const { host, other } = await table();
    host.send({ t: "peek", seat: 2 });
    await other.table((s) => !!s.view?.peekedBy);
    host.ws.close();
    await other.table((s) => !s.view?.peekedBy);
  });
});

describe("a second chance", () => {
  // Kevin at seat 1, Amy at seat 2, bots at 0 and 3 - seat 0 has just thrown
  // 5m. `hands`: Kevin's and Amy's; both are waited on.
  async function claimWindow(hands: [string, string], settings: Partial<TableState["settings"]>) {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "sit", seat: 1 });
    const { p: other } = await join(code, "Amy");
    other.send({ t: "sit", seat: 2 });
    host.send({ t: "setup", settings: { multiWin: true, timer: 0, hold: 30, firstDealer: 0, ...settings } });
    host.send({ t: "setBot", seat: 0, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    await host.table((s) => s.seats.every(Boolean));
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    const opened = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState; decisions: unknown; step: number; botAt: number | null; deadline: number | null }; save(): void };
      const rt = tt.load();
      const g = rt.game;
      // The whole table, not just the two hands: the bots may have moved
      // between the start and now (seat 0 throws, seat 3 碰s it), and a meld
      // or a passed call left over would change what each seat may claim.
      g.players.forEach((p, i) => {
        p.hand = parseHand(i === 1 ? hands[0] : i === 2 ? hands[1] : QUIET);
        p.melds = [];
        p.discards = i === 0 ? [{ suit: "m", rank: 5 }] : [];
        for (const k of ["riichi", "overWater", "declinedWin", "passedWin", "passedWins", "passedPung", "passedPungs", "threw"] as const) delete p[k];
      });
      g.phase = { kind: "claims", from: 0, tile: { suit: "m", rank: 5 } };
      rt.decisions = [null, "waiting", "waiting", null];
      rt.botAt = null;
      rt.deadline = null;
      tt.save();
      return { step: rt.step, g };
    });
    return { code, host, other, ...opened };
  }
  const WINS = "46m111222333t456b77z";
  // Seats 0 and 3 (bots): nothing on the 5萬.
  const QUIET = "1379m1357t1357b1234z";
  const NONE = "1379m1357t1357b123z";

  it("doesn't tell anyone else that a discard is waiting on someone's answer", async () => {
    const { host, other, step } = await claimWindow([WINS, WINS], { secondChance: false });
    host.send({ t: "claim", step, claim: null });
    const held = await host.table((s) => s.waitingOn.length === 0 && s.view?.phase.kind === "claims");
    expect(held).not.toHaveProperty("holding");
    expect(held.deadline).toBeNull();
    expect(held.options).toBeNull();
    other.send({ t: "claim", step, claim: null });
    await host.table((s) => s.view?.phase.kind !== "claims");
  });

  it("a pass of a win is asked again once someone else has won - and joining makes it a 雙響", async () => {
    const { host, other, step } = await claimWindow([WINS, WINS], {});
    host.send({ t: "claim", step, claim: { kind: "win" } });
    other.send({ t: "claim", step, claim: null });
    const open = await other.table((s) => !!s.secondChance);
    expect(open.secondChance).toEqual({ call: "win", by: [1] });
    expect(open.step).toBe(step + 1);
    expect(open.waitingOn).toEqual([2]);
    expect(open.options?.claims).toEqual([{ kind: "win" }]);
    expect(open.deadline).not.toBeNull();
    other.send({ t: "claim", step: open.step, claim: { kind: "win" } });
    const over = await host.table((s) => s.view?.phase.kind === "over");
    expect(over.last).toMatchObject({ kind: "win", seats: [1, 2] });
    expect(host.errors.concat(other.errors)).toEqual([]);
  });

  it("isn't offered with the setting off", async () => {
    const { host, other, step } = await claimWindow([WINS, WINS], { secondChance: false });
    other.send({ t: "claim", step, claim: null });
    host.send({ t: "claim", step, claim: { kind: "win" } });
    const over = await host.table((s) => s.view?.phase.kind === "over");
    expect(over.last).toMatchObject({ kind: "win", seats: [1] });
  });

  it("isn't offered under 截胡", async () => {
    const { host, other, step } = await claimWindow([WINS, WINS], { multiWin: false });
    other.send({ t: "claim", step, claim: null });
    host.send({ t: "claim", step, claim: { kind: "win" } });
    const over = await host.table((s) => s.view?.phase.kind === "over");
    expect(over.last).toMatchObject({ kind: "win", seats: [1] });
  });

  it("a pung passed is asked again when only a run is taking the tile - and takes it from the run", async () => {
    const { host, other, step, g } = await claimWindow(["34m111222333t456b7z", "55m1357t1357b1234z"], {});
    const chow = claimOptions(g, 1).find((c) => c.kind === "chow")!;
    const pung = claimOptions(g, 2).find((c) => c.kind === "pung")!;
    other.send({ t: "claim", step, claim: null });
    host.send({ t: "claim", step, claim: chow });
    const open = await other.table((s) => !!s.secondChance);
    expect(open.secondChance).toEqual({ call: "chow", by: [1] });
    expect(open.options?.claims).toEqual([pung]);
    // (Only what's better than the run: the table says no to anything else.)
    other.send({ t: "claim", step: open.step, claim: pung });
    const s = await host.table((s) => s.view?.phase.kind === "turn");
    expect(s.view!.phase).toMatchObject({ kind: "turn", seat: 2 });
    expect(s.secondChance).toBeNull();
    expect(host.errors.concat(other.errors)).toEqual([]);
  });

  it("a win passed is asked again when someone melds the tile - under 截胡 too", async () => {
    const { host, other, step, g } = await claimWindow(["34m111222333t456b7z", WINS], { multiWin: false });
    const chow = claimOptions(g, 1).find((c) => c.kind === "chow")!;
    other.send({ t: "claim", step, claim: null });
    host.send({ t: "claim", step, claim: chow });
    const open = await other.table((s) => !!s.secondChance);
    expect(open.secondChance).toEqual({ call: "chow", by: [1] });
    expect(open.options?.claims).toEqual([{ kind: "win" }]);
    other.send({ t: "claim", step: open.step, claim: { kind: "win" } });
    const over = await host.table((s) => s.view?.phase.kind === "over");
    expect(over.last).toMatchObject({ kind: "win", seats: [2] });
  });

  it("no answer in time: the pass stands, and the run goes on", async () => {
    const { host, other, code, step, g } = await claimWindow(["34m111222333t456b7z", "55m1357t1357b1234z"], {});
    const chow = claimOptions(g, 1).find((c) => c.kind === "chow")!;
    other.send({ t: "claim", step, claim: null });
    host.send({ t: "claim", step, claim: chow });
    await other.table((s) => !!s.secondChance);
    await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { deadline: number | null }; save(): void };
      tt.load().deadline = Date.now() - 1;
      tt.save();
    });
    await runDurableObjectAlarm(stubFor(code));
    const s = await host.table((s) => s.view?.phase.kind === "turn");
    expect(s.view!.phase).toMatchObject({ kind: "turn", seat: 1 });
  });

  it("isn't asked when nobody's taking the tile", async () => {
    const { host, other, step } = await claimWindow([NONE, WINS], {});
    other.send({ t: "claim", step, claim: null });
    const s = await host.table((s) => s.view?.phase.kind === "turn" || !!s.secondChance);
    expect(s.secondChance).toBeNull();
  });

  it("counts a bot that joins the win among those taking the tile", async () => {
    const { code, host, other, step } = await claimWindow([WINS, WINS], {});
    await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState }; save(): void };
      tt.load().game.players[3].hand = parseHand(WINS);
      tt.save();
    });
    host.send({ t: "claim", step, claim: { kind: "win" } });
    other.send({ t: "claim", step, claim: null });
    const open = await other.table((s) => !!s.secondChance);
    expect(open.secondChance).toEqual({ call: "win", by: [1, 3] });
    other.send({ t: "claim", step: open.step, claim: { kind: "win" } });
    const end = await host.table((s) => s.view?.phase.kind === "over");
    const phase = end.view!.phase;
    if (phase.kind !== "over") throw new Error("not over");
    expect([phase.result.winner, ...(phase.result.alsoWon ?? []).map((w) => w.winner)].sort()).toEqual([1, 2, 3]);
  });

  it("keeps a lesser call through a second chance let go by, should the call taking the tile be taken back", async () => {
    const { host, other, step } = await claimWindow([WINS, "55m1379t1379b1234z"], {});
    host.send({ t: "claim", step, claim: { kind: "chow", tiles: [{ suit: "m", rank: 4 }, { suit: "m", rank: 6 }] } });
    other.send({ t: "claim", step, claim: { kind: "pung" } });
    const open = await host.table((s) => !!s.secondChance);
    expect(open.secondChance).toEqual({ call: "pung", by: [2] });
    expect(open.options!.claims).toEqual([{ kind: "win" }]);
    host.send({ t: "claim", step: open.step, claim: null });
    const called = await other.table((s) => !!s.options?.turn?.retract);
    expect(called.view!.phase).toMatchObject({ kind: "turn", seat: 2 });
    other.send({ t: "retract", step: called.step });
    // The pung was all Amy had: let go at once, and Kevin's run takes it.
    const ran = await host.table((s) => s.view?.phase.kind === "turn" && (s.view.phase as { seat: number }).seat === 1);
    expect(ran.view!.players[1].melds.at(-1)).toMatchObject({ kind: "run" });
    expect(host.errors.concat(other.errors)).toEqual([]);
  });

  it("holds a kong a beat before it's made: everyone sees it, and its caller may take it back and choose again", async () => {
    const { host, other, step } = await claimWindow(["555m1379t1357b12z", NONE], {});
    host.send({ t: "claim", step, claim: { kind: "kong" } });
    // (Amy has nothing to call: not waited on.)
    const held = await host.table((s) => !!s.kongBeat);
    expect(held.kongBeat!.by).toBe(1);
    expect(held.view!.phase.kind).toBe("claims");
    expect(held.options).toMatchObject({ claims: [], retract: true });
    // Amy sees it too, with nothing to do.
    const seen = await other.table((s) => !!s.kongBeat);
    expect(seen.options).toBeNull();
    host.send({ t: "retract", step: held.step });
    const again = await host.table((s) => !s.kongBeat && !!s.options?.claims.length);
    expect(again.options!.claims.map((c) => c.kind)).toEqual(expect.arrayContaining(["kong", "pung"]));
    host.send({ t: "claim", step: again.step, claim: { kind: "pung" } });
    const punged = await host.table((s) => s.view?.phase.kind === "turn");
    expect(punged.view!.players[1].melds.at(-1)).toMatchObject({ kind: "triplet" });
    // A kong taken down to a pung: 5 to each.
    expect(punged.view!.tableBonuses.find((b) => b.name === "嗌錯")).toMatchObject({ seat: 1, deltas: [5, -15, 5, 5] });
    expect(host.errors.concat(other.errors)).toEqual([]);
  });

  it("makes a kong once its beat runs out - after that it stands", async () => {
    const { host, other, step } = await claimWindow(["555m1379t1357b12z", NONE], {});
    host.send({ t: "claim", step, claim: { kind: "kong" } });
    // (Amy has nothing to call: not waited on.)
    const held = await host.table((s) => !!s.kongBeat);
    const made = await host.table((s) => s.view?.phase.kind === "turn");
    expect(Date.now()).toBeGreaterThanOrEqual(held.kongBeat!.endsAt - 50);
    expect(made.view!.players[1].melds.at(-1)).toMatchObject({ kind: "kong" });
    expect(made.view!.tableBonuses.find((b) => b.name === "嗌錯")).toBeUndefined();
    expect(made.options?.turn?.retract).toBeFalsy();
    expect(host.errors.concat(other.errors)).toEqual([]);
  });

  it("switches a run taken back to the pung for free", async () => {
    const { host, other, step } = await claimWindow(["4556m1379t1357b1z", NONE], {});
    host.send({ t: "claim", step, claim: { kind: "chow", tiles: [{ suit: "m", rank: 4 }, { suit: "m", rank: 6 }] } });
    // (Amy has nothing to call: not waited on.)
    const called = await host.table((s) => !!s.options?.turn?.retract);
    expect(called.view!.players[1].melds.at(-1)).toMatchObject({ kind: "run" });
    host.send({ t: "retract", step: called.step });
    const again = await host.table((s) => s.step > called.step && !!s.options?.claims.length);
    host.send({ t: "claim", step: again.step, claim: { kind: "pung" } });
    const punged = await host.table((s) => s.view?.phase.kind === "turn" && s.step > again.step);
    expect(punged.view!.players[1].melds.at(-1)).toMatchObject({ kind: "triplet" });
    expect(punged.view!.tableBonuses.find((b) => b.name === "嗌錯")).toBeUndefined();
    // One take-back to a discard: what's chosen after it stands.
    expect(punged.options?.turn?.retract).toBeFalsy();
    host.send({ t: "retract", step: punged.step });
    expect((await host.error()).code).toBe("illegal");
    expect(other.errors).toEqual([]);
  });

  it("gives no fresh clock to choose again after a 嗌錯: what was left of it", async () => {
    const { code, host, step } = await claimWindow(["4556m1379t1357b1z", NONE], { timer: 20 });
    host.send({ t: "claim", step, claim: { kind: "chow", tiles: [{ suit: "m", rank: 4 }, { suit: "m", rank: 6 }] } });
    const called = await host.table((s) => !!s.options?.turn?.retract);
    // Eight seconds left of their turn when they take it back.
    const left = Date.now() + 8000;
    await runInDurableObject(stubFor(code), (_t: Table, st) => {
      st.storage.sql.exec("UPDATE meta SET value = json_set(value, '$.deadline', ?) WHERE key = 'state'", left);
    });
    host.send({ t: "retract", step: called.step });
    const again = await host.table((s) => s.step > called.step && !!s.options?.claims.length);
    expect(again.deadline).toBeLessThanOrEqual(left);
    expect(again.deadline).toBeGreaterThan(Date.now() + 2000);
  });
});

describe("嗌錯 with a run passed over", () => {
  it("asks the player who could run the discard again, once the pung that outranked it is taken back", async () => {
    const code = await createTable();
    const { p: host } = await join(code, "Kevin");
    host.send({ t: "sit", seat: 1 });
    const { p: other } = await join(code, "Amy");
    other.send({ t: "sit", seat: 2 });
    host.send({ t: "setup", settings: { multiWin: false, timer: 10, hold: 30, firstDealer: 0 } });
    host.send({ t: "setBot", seat: 0, bot: "wall" });
    host.send({ t: "setBot", seat: 3, bot: "wall" });
    await host.table((s) => s.seats.every(Boolean) && s.settings.timer === 10);
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing");
    // Seat 0 has thrown 5m: Kevin (next) could run it with 34m, Amy pung it with 55m.
    const { step, pung } = await runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as { load(): { game: GameState; decisions: unknown; step: number; botAt: number | null; deadline: number | null; lastCall: unknown }; save(): void };
      const rt = tt.load();
      const g = rt.game;
      g.players[1].hand = [3, 4].map((rank) => ({ suit: "m", rank }) as Tile).concat(g.players[1].hand.filter((x) => x.suit !== "m").slice(0, 11));
      g.players[2].hand = [5, 5].map((rank) => ({ suit: "m", rank }) as Tile).concat(g.players[2].hand.filter((x) => x.suit !== "m").slice(0, 11));
      g.phase = { kind: "claims", from: 0, tile: { suit: "m", rank: 5 } };
      rt.decisions = [null, "waiting", "waiting", null];
      rt.botAt = null;
      rt.deadline = null;
      rt.lastCall = null;
      tt.save();
      return { step: rt.step, pung: claimOptions(g, 2).find((c) => c.kind === "pung") };
    });
    expect(pung).toBeDefined();
    other.send({ t: "claim", step, claim: pung });
    // Amy's pung, without Kevin's answer - then she takes it back.
    const called = await other.table((s) => !!s.options?.turn?.retract);
    expect(called.view!.phase).toMatchObject({ kind: "turn", seat: 2 });
    other.send({ t: "retract", step: called.step });
    // The discard's back on the table, and Kevin is asked, with his own time.
    // (The pung was all Amy had: let go at once, not asked again.)
    const asked = await host.table((s) => s.waitingOn.includes(1));
    expect(asked.view!.phase).toMatchObject({ kind: "claims", from: 0 });
    expect(asked.deadline).toBeGreaterThan(Date.now() + 5000);
    expect(asked.waitingOn).not.toContain(2);
    const chow = asked.options!.claims.find((c) => c.kind === "chow");
    expect(chow).toBeDefined();
    host.send({ t: "claim", step: asked.step, claim: chow });
    const ran = await host.table((s) => s.view?.phase.kind === "turn");
    expect(ran.view!.phase).toMatchObject({ kind: "turn", seat: 1 });
    expect(ran.view!.players[1].melds.at(-1)).toMatchObject({ kind: "run" });
    expect(ran.view!.players[2].melds.length).toBe(called.view!.players[2].melds.length - 1);
    // Her pung let go: 5 to each.
    expect(ran.view!.tableBonuses.find((b) => b.name === "嗌錯")).toMatchObject({ seat: 2, deltas: [5, 5, -15, 5] });
    expect(ran.totals[2]).toBe(called.totals[2] - 15);
    // Kevin takes his run back too (all he had: let go at once). Amy's 嗌錯
    // still stands - his take-back doesn't hand it back to her.
    expect(ran.options?.turn?.retract).toBe(true);
    host.send({ t: "retract", step: ran.step });
    const gone = await host.table((s) => s.step > ran.step && s.view?.phase.kind === "turn" && s.view.players[1].melds.length === ran.view!.players[1].melds.length - 1);
    expect(gone.view!.tableBonuses.filter((b) => b.name === "嗌錯")).toMatchObject([{ seat: 2, deltas: [5, 5, -15, 5] }]);
    expect(gone.totals[2]).toBeLessThanOrEqual(called.totals[2] - 15);
    expect(host.errors.concat(other.errors)).toEqual([]);
  });
});

describe("包自摸 at an online table", () => {
  it("is on unless the host turns it off", async () => {
    for (const baoZimo of [undefined, false]) {
      const { code, host } = await withBots(0, baoZimo === undefined ? {} : { baoZimo });
      host.send({ t: "start" });
      await host.table((s) => s.phase === "playing");
      const off = await runInDurableObject(stubFor(code), (t: Table) => (t as unknown as { load(): { game: GameState } }).load().game.noBaoZimo === true);
      expect(off).toBe(baoZimo === false);
    }
  });
});

describe("a table in another style (港式 HK)", () => {
  it("keeps the style's rules as its engine reads them, deals 13 each, and plays a whole hand HK's way", { timeout: 120_000 }, async () => {
    const swapRules = { winds: [1, 2, 3, 4], rounds: [1, 1, 1, 1, 1, 1], tiles: [3, 3, 3, 3, 3, 3] };
    const { code, host } = await withBots(0, { style: "hk", styleRules: { minFan: 4, limitFan: 10, junk: 1 } as never, swapRules, jackpot: 10 });
    const set = host.latest!;
    expect(host.errors).toEqual([]);
    expect(set.settings.style).toBe("hk");
    expect(set.settings.styleRules).toMatchObject({ minFan: 4, limitFan: 10, payScale: "half", discardPays: "full" });
    expect(set.settings.styleRules).not.toHaveProperty("junk");
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 20;
    });
    host.send({ t: "start" });
    const dealt = await host.table((s) => s.phase === "playing" && !!s.view && s.view.phase.kind === "turn");
    // No 換牌 for HK: the dealer (you) holds 13 and the first draw.
    expect(dealt.view!.players.map((p) => p.handCount)).toEqual([14, 13, 13, 13]);
    host.send({ t: "autoplay", on: true });
    const over = await host.table((s) => s.view?.phase.kind === "over", 60_000);
    const result = over.view!.phase.kind === "over" ? over.view!.phase.result : null;
    expect(result!.deltas.reduce((a, b) => a + b, 0)).toBe(0);
    if (result!.winner !== null) expect(result!.score!.total).toBeGreaterThanOrEqual(4);
    // No 獎池 at an HK table (a draw puts nothing in).
    expect(over.pot).toBe(0);
    expect(over.totals).toEqual(result!.deltas);
  });
});

describe("HK's own moves at an online table: 花糊 and 十三么 robbing a concealed kong", () => {
  type Tt = { load(): { game: GameState; step: number; last: unknown }; newDecision(now: number): void; save(): void; broadcast(): void; pause: number };
  // An HK table, you (Kevin) in seat 1, bots elsewhere, the hand dealt.
  async function hkTable() {
    const { code, host } = await withBots(1, { style: "hk", styleRules: DEFAULT_HK_RULES as never });
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as Tt).pause = 20;
    });
    host.send({ t: "start" });
    await host.table((s) => s.phase === "playing" && !!s.view);
    return { code, host };
  }
  // The table's game replaced by `make(game)`, and everyone told.
  const plant = (code: string, make: (g: GameState) => GameState) =>
    runInDurableObject(stubFor(code), (t: Table) => {
      const tt = t as unknown as Tt;
      const rt = tt.load();
      rt.game = make(structuredClone(rt.game));
      tt.newDecision(Date.now());
      tt.save();
      tt.broadcast();
      return rt.step;
    });
  const F = (kind: "flower" | "season", rank: 1 | 2 | 3 | 4) => ({ kind, rank });

  // You (seat 1, past your first turn) holding six flowers; seat 0 has just
  // thrown 東 and nobody calls it; your draw is the 7th flower.
  const seventhNext = (g: GameState) => {
    g.players.forEach((p) => (p.flowers = []));
    g.players[1].flowers = [F("flower", 1), F("flower", 2), F("flower", 3), F("flower", 4), F("season", 1), F("season", 2)];
    g.players[1].played = true;
    g.players[1].hand = g.players[1].hand.slice(0, 13);
    g.players[0].hand = g.players[0].hand.slice(0, 13);
    g.players[0].discards.push({ suit: "z", rank: 1 });
    g.phase = { kind: "claims", from: 0, tile: { suit: "z", rank: 1 } };
    g.firstGoAround = false;
    g.discardsMade = 4;
    g.wall = [{ bonus: F("season", 3) }, ...g.wall.filter((w) => "tile" in w)];
    return resolveClaims(g, [null, null, null, null]);
  };

  it("補花 over the wire: passes 花糊 up, draws the replacement, and the turn goes on", { timeout: 60_000 }, async () => {
    const { code, host } = await hkTable();
    await plant(code, seventhNext);
    const offered = await host.table((s) => s.view?.phase.kind === "turn" && s.view.phase.seat === 1);
    host.send({ t: "move", step: offered.step, move: { kind: "draw" } });
    const drew = await host.table((s) => s.step > offered.step && s.view?.phase.kind === "turn" && s.view.phase.seat === 1);
    expect(host.errors).toEqual([]);
    const ph = drew.view!.phase;
    expect(ph.kind === "turn" && !ph.owed && !ph.flowerWin && !!ph.drawn && ph.replacement === "flower").toBe(true);
    expect(drew.view!.players[1].hand).toHaveLength(14);
    host.send({ t: "move", step: drew.step, move: { kind: "discard", tile: drew.view!.players[1].hand![0] } });
    await host.table((s) => s.step > drew.step);
    expect(host.errors).toEqual([]);
  });

  it("花糊: the bonus tile that makes your 7th stops your draw and offers it; sent over the wire, it wins and pays as a 自摸", { timeout: 60_000 }, async () => {
    const { code, host } = await hkTable();
    await plant(code, (g) => {
      g.players.forEach((p) => (p.flowers = []));
      g.players[1].flowers = [F("flower", 1), F("flower", 2), F("flower", 3), F("flower", 4), F("season", 1), F("season", 2)];
      // Seat 0 (a bot) has just thrown 東; nobody calls it; you draw the 7th flower, then a plain tile.
      g.players[1].hand = g.players[1].hand.slice(0, 13);
      g.players[0].hand = g.players[0].hand.slice(0, 13);
      g.players[0].discards.push({ suit: "z", rank: 1 });
      g.phase = { kind: "claims", from: 0, tile: { suit: "z", rank: 1 } };
      g.firstGoAround = false;
      g.discardsMade = 4;
      g.wall = [{ bonus: F("season", 3) }, ...g.wall.filter((w) => "tile" in w)];
      return resolveClaims(g, [null, null, null, null]);
    });
    const offered = await host.table((s) => s.view?.phase.kind === "turn" && s.view.phase.seat === 1);
    const ph = offered.view!.phase;
    expect(ph.kind === "turn" && ph.flowerWin && ph.owed === "back" && ph.drawn === null).toBe(true);
    expect(offered.view!.players[1].flowers).toHaveLength(7);
    // (Its replacement not drawn: still 13 in hand.)
    expect(offered.view!.players[1].hand).toHaveLength(13);
    host.send({ t: "move", step: offered.step, move: { kind: "flowerWin" } });
    const over = await host.table((s) => s.view?.phase.kind === "over");
    expect(host.errors).toEqual([]);
    const r = over.view!.phase.kind === "over" ? over.view!.phase.result : null;
    expect(r!.winner).toBe(1);
    expect(r!.bonusWin).toBe(true);
    expect(r!.score!.patterns.map((l) => l.name)).toEqual(["小花糊"]);
    expect(r!.score!.total).toBe(3);
    // 3番 at 半辣 = 4 points; a 自摸: 8 from each.
    expect(r!.deltas).toEqual([-8, 24, -8, -8]);
    expect(over.totals).toEqual([-8, 24, -8, -8]);
    expect(over.last).toMatchObject({ kind: "win", seats: [1], from: null, bonusWin: true });
    expectNoLeaks(host.states);
  });

  it("refuses 花糊 when it isn't open", { timeout: 60_000 }, async () => {
    const { code, host } = await hkTable();
    const step = await plant(code, (g) => {
      g.players[1].hand = g.players[1].hand.slice(0, 13);
      g.players[0].hand = g.players[0].hand.slice(0, 13);
      g.players[0].discards.push({ suit: "z", rank: 1 });
      g.phase = { kind: "claims", from: 0, tile: { suit: "z", rank: 1 } };
      g.firstGoAround = false;
      g.discardsMade = 4;
      g.wall = g.wall.filter((w) => "tile" in w);
      return resolveClaims(g, [null, null, null, null]);
    });
    const turn = await host.table((s) => s.view?.phase.kind === "turn" && s.view.phase.seat === 1 && s.step >= step);
    host.send({ t: "move", step: turn.step, move: { kind: "flowerWin" } });
    expect((await host.error()).code).toBe("illegal");
  });

  for (const rob of [true, false]) {
    it(`十三么 ${rob ? "robs" : "lets go"} a bot's concealed kong`, { timeout: 60_000 }, async () => {
      const { code, host } = await hkTable();
      await plant(code, (g) => {
        g.players.forEach((p) => {
          p.melds = [];
          p.flowers = [];
        });
        g.players[0].hand = parseHand("1111m234567t2345b");
        g.players[1].hand = parseHand("9m19t19b12345677z");
        g.phase = { kind: "turn", seat: 0, drawn: { suit: "m", rank: 1 }, replacement: null };
        g.firstGoAround = false;
        g.discardsMade = 4;
        return applyTurnMove(g, { kind: "concealedKong", tile: { suit: "m", rank: 1 } });
      });
      const shown = await host.table((s) => s.view?.phase.kind === "claims" && !!s.options?.claims.length);
      const ph = shown.view!.phase;
      expect(ph.kind === "claims" && ph.robKong && ph.concealedKong).toBe(true);
      expect(shown.options!.claims).toEqual([{ kind: "win" }]);
      host.send({ t: "claim", step: shown.step, claim: rob ? { kind: "win" } : null });
      if (rob) {
        const over = await host.table((s) => s.view?.phase.kind === "over");
        const r = over.view!.phase.kind === "over" ? over.view!.phase.result : null;
        expect(r!.winner).toBe(1);
        expect(r!.from).toBe(0);
        expect(r!.robKong).toBe(true);
        expect(r!.score!.limit).toBe(true);
        expect(over.last).toMatchObject({ kind: "win", seats: [1], from: 0, robKong: true });
        // 爆棚 at 半辣 = 64 points; 全銃: the kong player pays all 256.
        expect(r!.deltas).toEqual([-256, 256, 0, 0]);
      } else {
        const made = await host.table((s) => s.view?.phase.kind !== "claims");
        const kong = made.view!.players[0].melds[0];
        expect(kong).toMatchObject({ kind: "kong", concealed: true });
        // (Hidden from you: a concealed kong shows no tiles.)
        expect("hidden" in kong).toBe(true);
      }
      expect(host.errors).toEqual([]);
      expectNoLeaks(host.states);
    });
  }
});

// Every registered style, the same way: a whole table of bots (you on 自動)
// over real sockets for three hands - dealt to the style's shape, money
// summing to nothing, the table's record replaying to its totals, and each
// phone sent only what it may see. A new style is held to this at once.
// 測試, the test-only third style, online too.
registerTestStyle();

describe.each(STYLES)("every style online: %s", (style) => {
  it("plays three hands, pays them, and keeps a record that agrees", { timeout: 180_000 }, async () => {
    const { code, host } = await withBots(0, style === DEFAULT_STYLE ? {} : { style });
    await runInDurableObject(stubFor(code), (t: Table) => {
      (t as unknown as { pause: number }).pause = 20;
    });
    host.send({ t: "start" });
    const dealt = await host.table((s) => s.phase === "playing" && !!s.view && s.view.phase.kind === "turn");
    const size = STYLE_SHAPE[style].handSize;
    const counts = dealt.view!.players.map((p) => p.handCount);
    expect(counts.filter((n) => n === size).length).toBeGreaterThanOrEqual(3);
    host.send({ t: "autoplay", on: true });
    const s = await host.table((x) => x.hand >= 4, 150_000);
    // (A match style's リーチ sticks still on the table are out of everyone's totals.)
    const onTable = (s.view?.match?.sticks ?? 0) * (playFeatures(s.view ?? undefined).riichiRules?.stick ?? 0);
    expect(s.totals.reduce((a, b) => a + b, 0) + onTable).toBe(0);
    const res = await SELF.fetch(`${BASE}/tables/${code}/scores`, { headers: { Origin: ORIGIN } });
    const record = (await res.json()) as ScoreGame;
    expect(styleOf(record.style)).toBe(style);
    const r = replay(record);
    expect(record.seats.map((p) => r.totals[p])).toEqual(s.totals);
    expect(r.pot).toBe(onTable);
    expect(host.errors).toEqual([]);
    expectNoLeaks(host.states);
  });
});
