// 線上對局: a table of four - people on their own phones, or bots - played
// on the server (worker/src/table.ts). This screen is the way in - a
// nickname, a new table or a code - the lobby (the invite, the seats, bots,
// the table's rules) and the final scores. The hands themselves are played
// on the Play tab's table (PlayPanel, given `online`): the server holds the
// wall and every hand, sends this phone only what its seat may see, and
// checks every move.

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { playFeatures, seatWind } from "@mjwaits/shared/engine/game";
import { MYSTERY_NAME, profileById } from "@mjwaits/shared/engine/bots";
import { cleanNickname, normalizeRoomCode, ROOM_CODE_LENGTH } from "@mjwaits/shared/protocol/limits";
import { rewriteAddress } from "./lib/backButton";
import { BOT_SPEEDS, JACKPOTS, MYSTERY_BOT, TABLE_BOTS, type BotSpeed, type ChatMessage, TURN_TIMERS, type TableBot, type TableClientMessage, type TableSettings, type TableState } from "@mjwaits/shared/protocol/table";
import { DEFAULT_SWAP_RULES } from "@mjwaits/shared/engine/swap";
import { DEFAULT_STYLE, STYLE_LABEL, STYLE_SHAPE, engineFor, type MjStyle } from "@mjwaits/shared/engine/styles/index";
import { enabledStyles, loadStyleRules, saveStyleRules } from "./lib/appStyle";
import { STYLE_UI } from "./styles/index";
import { SWAP_PRESETS } from "./PlaySwap";
import { defaultNickname, isRecent, type ConnectionStatus } from "./lib/online";
import {
  codeFromInvite,
  createTable,
  isAppleMobile,
  isInstalledApp,
  loadTables,
  mergeChat,
  saveTables,
  TableClient,
  tableLink,
  tableScores,
  tableToken,
  withoutTable,
  withTable,
} from "./lib/onlineTable";
import { matchStandings, replay, type ScoreGame } from "@mjwaits/shared/engine/ledger";
import { TableVoice, type VoiceView } from "./lib/tableVoice";
import { playLoud } from "./lib/sound";
import { loadObserve, observedView, saveObserve, type Observe } from "./lib/observer";
import { TableChat, type OnlineChat } from "./TableChat";
import { SeeAllAsk, SeeAllRequests, SeeAllShown } from "./SeeAll";
import { PlayScores } from "./scores/playScores";
import { PlayPanel, type OnlinePlay } from "./PlayPanel";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { TileGlyphSpan } from "./TileGlyphs";
import "./OnlineTable.css";

const WIND_CHARS = ["", "東", "南", "西", "北"];
const HOLDS = [30, 60, 120] as const;

type Send = Exclude<TableClientMessage, { t: "hello" }>;
type Welcome = { id: string; host: boolean };

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const tone = (n: number) => (n > 0 ? " is-pos" : n < 0 ? " is-neg" : "");
const botName = (bot: TableBot) => profileById(bot).name;
// A name's first letter (or character), for its round token.
const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? "?";
const PLACINGS = ["冠", "亞", "季", "殿"];

// 東 南 西 北, fanned over the title.
const WIND_TILES: Tile[] = [1, 2, 3, 4].map((rank) => ({ suit: "z", rank }));

function BackButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="play-icon-button ot-back" onClick={onClick} aria-label={label} data-back-close="">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}

function Chevron() {
  return (
    <svg className="ph-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function BotFace() {
  return (
    <svg width="58%" height="58%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="4" y="7" width="16" height="12" rx="3.5" />
      <path d="M12 3v4M9 12.5v1M15 12.5v1M2 12v3M22 12v3" />
    </svg>
  );
}

// ---- The screen ------------------------------------------------------------------------

export function OnlineTable({ initialCode, onExit }: { initialCode: string | null; onExit: () => void }) {
  const [memory, setMemory] = useState(loadTables);
  useEffect(() => saveTables(memory), [memory]);
  const [code, setCode] = useState<string | null>(initialCode && tableToken(loadTables(), initialCode) ? initialCode : null);
  const [joinCode, setJoinCode] = useState(initialCode ?? "");
  const [name, setName] = useState(() => memory.name || defaultNickname());
  const [table, setTable] = useState<TableState | null>(null);
  const [me, setMe] = useState<Welcome | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const client = useRef<TableClient | null>(null);
  // Joining to watch, not for a seat - and, watching a table that shows
  // this phone everything, how it's looking at it.
  const joinToWatch = useRef(false);
  const [observe, setObserve] = useState<Observe>(loadObserve);
  const [observeOpen, setObserveOpen] = useState(false);
  // The table's record (for 戰況), fetched again whenever it grows.
  const [scores, setScores] = useState<ScoreGame | null>(null);
  const [reaction, setReaction] = useState<OnlinePlay["reaction"]>(null);
  const [refused, setRefused] = useState<OnlinePlay["refused"]>(null);
  // The walkie-talkie.
  const voice = useRef<TableVoice | null>(null);
  const [voiceView, setVoiceView] = useState<VoiceView>({ mine: "idle", talking: null, busy: false, asleep: false, muted: [] });
  // The chat: every line this phone has, how many it hasn't seen, and the
  // last to show as a bubble at the table. (Read from the connection's
  // callbacks, so kept in refs too.)
  const [chatLines, setChatLines] = useState<ChatMessage[]>([]);
  const [chatUnread, setChatUnread] = useState(0);
  const [chatOpen, setChatOpenState] = useState(false);
  const [chatBubble, setChatBubble] = useState<OnlineChat["bubble"]>(null);
  const chatOpenNow = useRef(false);
  const myId = useRef<string | null>(null);
  const setChatOpen = (open: boolean) => {
    chatOpenNow.current = open;
    setChatOpenState(open);
    if (open) setChatUnread(0);
  };
  const scoreCount = table?.scores ?? 0;
  const started = !!table && table.phase !== "lobby";
  useEffect(() => {
    if (!code || !started) return;
    let live = true;
    // Once the entries have stopped coming for a moment - a hand's flowers
    // and kongs arrive in a burst: one fetch for them, not one each.
    const wait = window.setTimeout(() => {
      tableScores(code)
        .then((g) => live && setScores(g))
        // (Kept quiet - 戰況 just waits for the next try.)
        .catch((e) => console.warn("Couldn't fetch the table's record", e));
    }, 700);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [code, scoreCount, started]);

  const say = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 3500);
  };

  // The table stays in the address (?table=…), so a reload comes straight back.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set("table", code);
    else url.searchParams.delete("table");
    rewriteAddress(url.pathname + url.search + url.hash);
  }, [code]);
  useEffect(
    () => () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("table");
      rewriteAddress(url.pathname + url.search + url.hash);
    },
    []
  );

  // At a table, its sound is heard with the iPhone's silent switch on - a
  // friend's walkie-talkie above all (see playLoud). Gone: the usual again.
  useEffect(() => {
    if (!code) return;
    playLoud(true);
    return () => playLoud(false);
  }, [code]);

  // One connection per table this screen is at.
  useEffect(() => {
    if (!code) return;
    const mem = loadTables();
    // Nothing of the last table carries over.
    setTable(null);
    setMe(null);
    setScores(null);
    setReaction(null);
    setRefused(null);
    setChatLines([]);
    setChatUnread(0);
    setChatBubble(null);
    setChatOpen(false);
    myId.current = null;
    const v = new TableVoice(
      {
        code,
        send: (msg) => c.send(msg),
        backlog: () => c.backlog,
        me: () => myId.current,
      },
      setVoiceView,
      say
    );
    voice.current = v;
    setVoiceView(v.view);
    const c = new TableClient({
      code,
      name: mem.name,
      token: tableToken(mem, code),
      watch: joinToWatch.current,
      onWelcome: (w) => {
        myId.current = w.id;
        setMe({ id: w.id, host: w.host });
        setMemory((m) => withTable(m, code, w.token));
      },
      // Each update drawn on its own, not two that come in the same frame as
      // one: the table's every call and discard is seen - and the bots'
      // talk on them decided (PlayPanel's say) - as on every other phone.
      onTable: (t) => flushSync(() => setTable(t)),
      onReaction: (seat, r) => setReaction({ seat, r, id: Date.now() }),
      onTalking: (talker) => v.onTalking(talker),
      onVoice: (id, a, seat) => v.onVoice(id, a, seat),
      onChatLog: (messages) => setChatLines((have) => mergeChat(have, messages)),
      onChat: (m) => {
        setChatLines((have) => mergeChat(have, [m]));
        if (v.view.muted.includes(m.id)) return;
        if (m.seat !== null) setChatBubble({ seat: m.seat, text: m.text, id: Date.now() });
        if (m.id !== myId.current && !chatOpenNow.current) setChatUnread((n) => n + 1);
      },
      onStatus: setStatus,
      onError: (errorCode, message, rid) => {
        setRefused({ rid, id: Date.now() });
        if (errorCode === "nameTaken" || errorCode === "version" || errorCode === "full") {
          say(message);
          setCode(null);
          return;
        }
        // A move the table had already gone past (a run tapped just as
        // someone else's pung took the tile): the table's own update shows
        // what happened instead.
        if (errorCode === "stale") return;
        say(message);
      },
      onGone: () => {
        say(`Table ${code} has closed`);
        setMemory((m) => withoutTable(m, code));
        setCode(null);
      },
    });
    client.current = c;
    const wake = () => document.visibilityState === "visible" && c.nudge();
    // The app put away mid-sentence: the microphone goes off.
    const hide = () => document.visibilityState === "hidden" && v.release();
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("online", wake);
      v.dispose();
      voice.current = null;
      c.stop();
      client.current = null;
    };
  }, [code]);

  // The connection lost mid-sentence: the same.
  useEffect(() => {
    if (status !== "open") voice.current?.release();
  }, [status]);

  const send = (msg: Send) => {
    const rid = client.current?.send(msg) ?? false;
    if (rid === false) say("Not connected - wait a moment");
    return rid;
  };

  // Joining: the nickname first, kept for next time.
  const enter = async (target: string | "new", watch = false) => {
    const nick = cleanNickname(name);
    if (!nick) return say("Pick a nickname first");
    joinToWatch.current = watch;
    setMemory((m) => ({ ...m, name: nick }));
    saveTables({ ...loadTables(), name: nick });
    if (target !== "new") return setCode(target);
    setBusy(true);
    try {
      setCode(await createTable());
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't make a table");
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    setCode(null);
    setTable(null);
  };

  // Watching with every hand sent (the host let this phone see them): as
  // this phone is looking at it.
  const observing = !!table && table.you === null && !!table.seeAll;
  const chooseView = (o: Observe) => {
    setObserve(o);
    saveObserve(o);
    setObserveOpen(false);
  };
  const shownTable = useMemo(() => (table?.view && observing ? { ...table, view: observedView(table.view, observe) } : table), [table, observing, observe]);

  // Whether you're host now: the table says (it hands the host on when they've
  // been gone a while); a table from before it said, as you joined.
  const you: Welcome | null = me && { ...me, host: table?.host ? table.host === me.id : me.host };

  const chat: OnlineChat = {
    messages: chatLines.filter((m) => !voiceView.muted.includes(m.id)),
    unread: chatUnread,
    open: chatOpen,
    setOpen: setChatOpen,
    send: (text) => send({ t: "chat", text }) !== false,
    bubble: chatBubble,
    me: me?.id ?? null,
  };

  // The hand itself: the Play tab's table.
  if (code && shownTable?.phase === "playing" && shownTable.view && you)
    return (
      <>
        {/* (Another view is another table to draw: started afresh, nothing of the last carried over.) */}
        <PlayPanel key={observing ? `${observe.mode}:${observe.seat}` : "seat"} onExit={leave} online={{ table: shownTable, observe: observing ? { ...observe, set: chooseView, open: observeOpen, setOpen: setObserveOpen } : undefined, send, host: you.host, scores, reaction, refused, chat, voice: { ...voiceView, press: () => voice.current?.press(), release: () => voice.current?.release(), toggleMute: (id) => voice.current?.toggleMute(id) } }} />
        {status !== "open" && <div className="ot-status">{status === "closed" ? "Disconnected" : "Reconnecting…"}</div>}
        {toast && (
          <div className="ot-toast" role="status">
            {toast}
          </div>
        )}
      </>
    );

  return (
    <div className="play-screen ot-screen">
      <div className="ph-glow" aria-hidden="true" />
      {/* (Turned with the table on a phone held upright: see .ot-turn.) */}
      <div className="ot-turn">
        {!code ? (
          <Entry
            name={name}
            setName={setName}
            joinCode={joinCode}
            setJoinCode={setJoinCode}
            invited={initialCode}
            recent={memory.tables.filter((t) => isRecent(t.at)).map((t) => t.code)}
            onForget={(c) => setMemory((m) => withoutTable(m, c))}
            busy={busy}
            onEnter={enter}
            onExit={onExit}
          />
        ) : !table || !you ? (
          <div className="ot-center-card">
            <span className="ot-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <p>{status === "reconnecting" ? "Reconnecting…" : `Joining table ${code}…`}</p>
            <button type="button" className="ot-chip-button" onClick={leave}>
              Cancel
            </button>
          </div>
        ) : table.phase === "lobby" ? (
          <Lobby table={table} me={you} send={send} onLeave={leave} />
        ) : table.phase === "ended" ? (
          <Ended table={table} scores={scores} onLeave={leave} host={you.host} onRematch={() => send({ t: "rematch" })} />
        ) : null}
        {code && table && you && (
          <div className="ot-chat">
            <TableChat chat={chat} />
          </div>
        )}
        {code && table && status !== "open" && <div className="ot-status">{status === "closed" ? "Disconnected" : "Reconnecting…"}</div>}
        {toast && (
          <div className="ot-toast" role="status">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Before joining ---------------------------------------------------------------------

const INSTALL_TIP_KEY = "mjwaits.installTip";

function Entry({
  name,
  setName,
  joinCode,
  setJoinCode,
  invited,
  recent,
  onForget,
  busy,
  onEnter,
  onExit,
}: {
  name: string;
  setName: (s: string) => void;
  joinCode: string;
  setJoinCode: (s: string) => void;
  invited: string | null; // opened from an invite link to this table
  recent: string[];
  onForget: (code: string) => void;
  busy: boolean;
  onEnter: (code: string | "new", watch?: boolean) => void;
  onExit: () => void;
}) {
  const normalized = normalizeRoomCode(joinCode);
  // In a browser tab or the app on the home screen: on iPhone a link always
  // opens the browser, so an invite is carried over by copy and paste.
  const installed = isInstalledApp();
  const apple = isAppleMobile();
  const [note, setNote] = useState<string | null>(null);
  const [installTip, setInstallTip] = useState(() => {
    try {
      return !installed && localStorage.getItem(INSTALL_TIP_KEY) !== "dismissed";
    } catch {
      return !installed;
    }
  });
  const dismissInstallTip = () => {
    setInstallTip(false);
    try {
      localStorage.setItem(INSTALL_TIP_KEY, "dismissed");
    } catch {
      // Private mode: it just comes back next time.
    }
  };
  const copyInvite = async () => {
    if (!invited) return;
    try {
      await navigator.clipboard.writeText(tableLink(invited));
      setNote("Invite copied - now open MJWaits from your home screen and tap Paste invite.");
    } catch {
      setNote(`Couldn't copy - the table code is ${invited}.`);
    }
  };
  const pasteInvite = async () => {
    try {
      const code = codeFromInvite(await navigator.clipboard.readText());
      if (!code) return setNote("No invite copied - copy the link or the table code first.");
      setJoinCode(code);
      onEnter(code);
    } catch {
      setNote("Couldn't read what you copied - type the table code instead.");
    }
  };
  return (
    <div className="ot-page ot-entry">
      <BackButton onClick={onExit} label="Back" />
      <div className="ot-hero">
        <div className="ot-winds" aria-hidden="true">
          {WIND_TILES.map((t, i) => (
            <span key={i} className={`ot-wind-tile is-${i}`}>
              <TileGlyphSpan tile={t} />
            </span>
          ))}
        </div>
        <h1 className="ot-title">
          <span className="ot-title-zh">線上對局</span>
          <span className="ot-title-en">Online table</span>
        </h1>
        <p className="ot-tagline">Four seats · friends on their own phones, or bots</p>
      </div>

      <div className="ot-panel">
        <label className="ot-name">
          <span className="ot-avatar" aria-hidden="true">
            {initial(name)}
          </span>
          <span className="ot-name-text">
            <small>Playing as</small>
            <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="nickname" />
          </span>
        </label>

        <button type="button" className="ph-item is-primary" disabled={busy} onClick={() => onEnter("new")}>
          <span className="ph-item-zh">開枱</span>
          <span className="ph-item-text">
            <strong>{busy ? "Making a table…" : "New table"}</strong>
            <small>You host · invite friends with a code</small>
          </span>
          <Chevron />
        </button>

        <div className="ot-join">
          <span className="ph-item-zh">入座</span>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && normalized && onEnter(normalized)}
            placeholder="CODE"
            aria-label="Table code"
            maxLength={ROOM_CODE_LENGTH + 2}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="ot-go" disabled={!normalized} onClick={() => normalized && onEnter(normalized)}>
            Join
          </button>
          <button type="button" className="ot-go is-quiet" disabled={!normalized} onClick={() => normalized && onEnter(normalized, true)}>
            Watch
          </button>
        </div>
        {installed && (
          <button type="button" className="ot-chip-button" onClick={pasteInvite}>
            Paste invite
          </button>
        )}
        {note && <p className="ot-note">{note}</p>}

        {recent.length > 0 && (
          <section className="ot-recent">
            <h2>Your tables</h2>
            <div className="ot-recent-list">
              {recent.map((c) => (
                <span key={c} className="ot-recent-chip">
                  <button type="button" onClick={() => onEnter(c)} aria-label={`Back to ${c}`}>
                    {c}
                  </button>
                  <button type="button" className="ot-recent-x" aria-label={`Dismiss ${c}`} title="Dismiss" onClick={() => onForget(c)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Opened from an invite in the browser: if they've the app, how to take it there. */}
        {!installed && invited && (
          <section className="ot-tip">
            <h2>Got MJWaits on your home screen?</h2>
            <p>
              Links always open in the browser{apple ? " on iPhone" : ""}. To play this table in the app: tap <strong>Copy invite</strong>, open MJWaits
              from your home screen, hold its logo to open the Play table, then <strong>線上 Play online</strong> and <strong>Paste invite</strong>.
            </p>
            <button type="button" className="ot-chip-button" onClick={copyInvite}>
              Copy invite
            </button>
          </section>
        )}
        {installTip && (
          <section className="ot-tip">
            <button type="button" className="ot-tip-close" aria-label="Dismiss" onClick={dismissInstallTip}>
              ×
            </button>
            <h2>Install MJWaits</h2>
            <p>
              {apple ? (
                <>
                  Tap <strong>Share</strong> in Safari, then <strong>Add to Home Screen</strong>.
                </>
              ) : (
                <>
                  Open the browser menu, then <strong>Install app</strong> (or <strong>Add to Home screen</strong>).
                </>
              )}{" "}
              It opens full screen like an app, and keeps your tables and games on this phone.
              {invited && " Install from this page and the app opens straight at this table."}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

// ---- The lobby ------------------------------------------------------------------------------

// Seats drawn round the table as you'd sit at it: yours at the near edge,
// the next to play on your right, across, then on your left.
const PLACES = ["bottom", "right", "top", "left"] as const;
// `n` different bots at random, none of `kept` (already at the table) - and,
// picking again, none in the seat it was in (`before`), where that can be.
function randomBots(n: number, kept: Set<TableBot>, before: (TableState["seats"][number] | undefined)[]): TableBot[] {
  const pool = TABLE_BOTS.filter((b) => !kept.has(b));
  let best: TableBot[] = [];
  for (let tries = 0; tries < 20; tries++) {
    // (Fisher-Yates: every order as likely as any other.)
    const order = [...pool];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    order.length = Math.min(n, order.length);
    best = order;
    if (order.every((b, k) => !(before[k]?.kind === "bot" && before[k]!.bot === b))) break;
  }
  return best;
}

// What each bot is like, in a line for the picker (the whole of it in the
// title: its blurb).
const BOT_LINES: Record<TableBot | typeof MYSTERY_BOT, string> = {
  grandmaster: "The strongest - fast, greedy, hardly defends",
  veteran: "Quick and sharp, defends a little",
  speedster: "Races to ready, calls almost everything",
  hunter: "Chases flushes, all-pungs and honours",
  wall: "Stays 門清, folds against anyone ready",
  gambler: "Big hands at full speed, never folds",
  casual: "A friendly club player - the odd lazy throw",
  [MYSTERY_BOT]: "One of them at random - which, you guess",
};

// A seat's bot, chosen from a sheet over the lobby: every personality, the
// mystery one, or none - in a two-column grid, each with a line on what it's like.
function BotPicker({ title, clear, onPick, onClose }: { title: string; clear: string | null; onPick: (bot: TableBot | typeof MYSTERY_BOT | null) => void; onClose: () => void }) {
  return (
    <div className="ot-sheet-backdrop" onClick={onClose}>
      <div className="ot-sheet" role="dialog" aria-label={`A bot for the ${title}`} onClick={(e) => e.stopPropagation()}>
        <div className="ot-sheet-head">
          <strong>{title}</strong>
          <button type="button" className="ot-sheet-close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="ot-sheet-list">
          {TABLE_BOTS.map((b) => (
            <button key={b} type="button" className="ot-bot-choice" title={profileById(b).blurb} onClick={() => onPick(b)}>
              <BotFace />
              <span>
                <strong>{botName(b)}</strong>
                <small>{BOT_LINES[b]}</small>
              </span>
            </button>
          ))}
          <button type="button" className="ot-bot-choice" title="One of the personalities, picked at random - which one is for you to work out." onClick={() => onPick(MYSTERY_BOT)}>
            <BotFace />
            <span>
              <strong>{MYSTERY_NAME}</strong>
              <small>{BOT_LINES[MYSTERY_BOT]}</small>
            </span>
          </button>
          {clear && (
            <button type="button" className="ot-bot-choice is-clear" onClick={() => onPick(null)}>
              <strong>{clear}</strong>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// How long lobby settings sent wait to be confirmed by the table (see Lobby).
const DRAFT_MS = 4000;
// The same settings, whatever order their keys came in (and with an unset one the same as absent).
const sortedJson = (v: unknown): string =>
  v && typeof v === "object" && !Array.isArray(v)
    ? `{${Object.keys(v)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${sortedJson((v as Record<string, unknown>)[k])}`)
        .join(",")}}`
    : JSON.stringify(v);
const sameSettings = (a: TableSettings, b: TableSettings) => sortedJson(a) === sortedJson(b);

function Lobby({ table, me, send, onLeave }: { table: TableState; me: Welcome; send: (m: Send) => void; onLeave: () => void }) {
  const mySeat = table.seats.findIndex((s) => s?.kind === "human" && s.id === me.id);
  const full = table.seats.every(Boolean);
  const filled = table.seats.filter(Boolean).length;
  // Each change goes as the whole settings - built on the ones still on their
  // way, not just the last the table sent, so quick taps don't undo each
  // other. Shown at once; let go once the table has them (or after a while,
  // if it never does - a change it refused).
  const [draft, setDraft] = useState<TableSettings | null>(null);
  const s = draft ?? table.settings;
  const setup = (patch: Partial<TableSettings>) => {
    const next = { ...s, ...patch };
    setDraft(next);
    send({ t: "setup", settings: next });
  };
  useEffect(() => {
    if (draft && sameSettings(draft, table.settings)) setDraft(null);
  }, [draft, table.settings]);
  useEffect(() => {
    if (!draft) return;
    const t = window.setTimeout(() => setDraft(null), DRAFT_MS);
    return () => window.clearTimeout(t);
  }, [draft]);
  // The style (HKTW, or behind ?styles= HK…): the host's pick, its rules
  // as the host's 設定 has them. Everyone sees which; each table row shows
  // only where the style plays it (its PlayFeatures; 反雪 rides on HKTW's
  // own 拉 money).
  const shownStyles = useMemo(() => enabledStyles(), []);
  const style: MjStyle = s.style ?? DEFAULT_STYLE;
  const builtIn = engineFor(style).builtIn;
  const feats = playFeatures({ style, styleRules: s.styleRules });
  const moreRows = [feats.multiWin === undefined && "一炮多響", builtIn && "反雪", feats.kongBao && "包自摸", feats.tableBonuses && "獎池"].filter(Boolean).join(" · ");
  const styleUi = STYLE_UI[style];
  const StyleRules = styleUi.RulesSheet;
  const [styleRulesOpen, setStyleRulesOpen] = useState(false);
  // (The host's to pick, and only a change: a guest's tap on the table's own style
  // would load their own saved rules into the draft.)
  const pickStyle = (st: MjStyle) => !me.host || st === style ? undefined : setup(st === DEFAULT_STYLE ? { style: undefined, styleRules: undefined } : { style: st, styleRules: loadStyleRules(st) as TableSettings["styleRules"] });
  const link = tableLink(table.code);
  const [shared, setShared] = useState(false);
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "MJWaits table", text: `Join my mahjong table ${table.code}`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setShared(true);
        window.setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // Dismissed.
    }
  };
  const near = mySeat >= 0 ? mySeat : 0;
  // The host choosing a bot for a seat (in a sheet of the page's own - a
  // phone's own list for a <select> is a poor fit upright).
  const [picking, setPicking] = useState<number | null>(null);
  const pickingSeat = picking === null ? null : table.seats[picking];
  // 🎲: every empty seat a bot, all different - and once the seats are full,
  // the bots there picked again.
  const empties = table.seats.flatMap((x, i) => (x ? [] : [i]));
  const botSeats = table.seats.flatMap((x, i) => (x?.kind === "bot" ? [i] : []));
  const dice = () => {
    const seats = empties.length ? empties : botSeats;
    const kept = new Set(table.seats.flatMap((x, i) => (x?.kind === "bot" && !seats.includes(i) && x.bot !== MYSTERY_BOT ? [x.bot] : [])));
    const picks = randomBots(seats.length, kept, empties.length ? [] : seats.map((i) => table.seats[i]));
    seats.forEach((seat, k) => send({ t: "setBot", seat, bot: picks[k] }));
  };
  return (
    <div className="ot-page ot-lobby">
      <BackButton onClick={onLeave} label="Leave" />
      <SeeAllRequests table={table} send={send} />
      {picking !== null && (
        <BotPicker
          title={`${WIND_CHARS[seatWind(picking, s.firstDealer)]} seat`}
          clear={pickingSeat ? (pickingSeat.kind === "human" ? `Clear ${pickingSeat.name}'s seat` : "Remove the bot") : null}
          onPick={(bot) => {
            send({ t: "setBot", seat: picking, bot });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
      <div className="ot-room">
        <div className="ot-table">
          <div className="ot-felt" aria-hidden="true" />
          <div className="ot-center">
            <span className="ot-center-label">枱號 Table code</span>
            <span className="ot-code" aria-label={`Table code ${table.code}`}>
              {[...table.code].map((ch, i) => (
                <span key={i}>{ch}</span>
              ))}
            </span>
            <button type="button" className="ot-share" onClick={share}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
              </svg>
              {shared ? "Link copied" : "Invite"}
            </button>
            {/* (Who, where the table says: up to three by name.) */}
            {table.watching > 0 && (
              <span className="ot-watching" title={table.watchers?.join(", ")}>
                {table.watchers?.length && table.watchers.length <= 3 ? `${table.watchers.join(", ")} watching` : `${table.watching} watching`}
              </span>
            )}
            {/* Watching, the hands not shown: ask the host to see them all. */}
            <SeeAllAsk table={table} send={send} host={me.host} className="ot-see-all" />
            {/* The host: who's been let see every hand - and a Stop. */}
            <SeeAllShown
              table={table}
              send={send}
              row={(name, stop) => (
                <span className="see-all-shown">
                  🎥 {name} sees every hand
                  <button type="button" onClick={stop}>
                    Stop
                  </button>
                </span>
              )}
            />
          </div>
          {[0, 1, 2, 3].map((k) => {
            const i = (near + k) % 4;
            const seat = table.seats[i];
            const wind = seatWind(i, s.firstDealer);
            return (
              <div
                key={i}
                aria-label={seat ? undefined : "Empty seat"}
                className={`ot-chair is-${PLACES[k]}${seat ? "" : " is-empty"}${i === mySeat ? " is-me" : ""}${seat?.kind === "human" && !seat.connected ? " is-away" : ""}`}
              >
                <span className="ot-avatar">
                  {seat ? (seat.kind === "bot" ? <BotFace /> : initial(seat.name)) : "+"}
                  <span className="ot-wind">{WIND_CHARS[wind]}</span>
                  {s.firstDealer === i && <span className="ot-dealer">莊</span>}
                </span>
                {seat && <span className="ot-chair-name">{seat.name}</span>}
                <span className="ot-chair-tags">
                  {i === mySeat && <span className="ot-tag is-you">you</span>}
                  {seat?.kind === "human" && seat.host && <span className="ot-tag">host</span>}
                  {seat?.kind === "bot" && <span className="ot-tag">bot</span>}
                  {seat?.kind === "human" && !seat.connected && <span className="ot-tag is-away">away</span>}
                </span>
                <span className="ot-chair-actions">
                  {!seat && (
                    <button type="button" className={`ot-mini${mySeat >= 0 ? "" : " is-gold"}`} onClick={() => send({ t: "sit", seat: i })}>
                      {mySeat >= 0 ? "Move" : "Sit"}
                    </button>
                  )}
                  {i === mySeat && (
                    <button type="button" className="ot-mini" onClick={() => send({ t: "stand" })}>
                      Stand
                    </button>
                  )}
                  {/* (Someone who's left the lobby, the host can clear or put a bot in for.) */}
                  {me.host && (seat?.kind !== "human" || (!seat.connected && i !== mySeat)) && (
                    <button type="button" className="ot-mini" aria-label={`Bot in seat ${i + 1}`} onClick={() => setPicking(i)}>
                      {seat ? "Swap" : "+ Bot"}
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="ot-side">
        <section className="ot-rules">
          <h2>
            枱例 Table rules
            {!me.host && <small> · set by the host</small>}
          </h2>
          {(shownStyles.length > 1 || !builtIn) && (
            <Setting label="玩法 Style" note={`${STYLE_LABEL[style].name} · ${styleUi.rulesSummary?.(s.styleRules) ?? `${STYLE_SHAPE[style].handSize} tiles · ${STYLE_LABEL[style].unit}`}`}>
              {(me.host ? shownStyles : [style]).map((st) => (
                <Seg key={st} on={style === st} disabled={!me.host} onClick={() => pickStyle(st)}>
                  {STYLE_LABEL[st].zh}
                </Seg>
              ))}
              {me.host && StyleRules && (
                <Seg on={false} disabled={false} onClick={() => setStyleRulesOpen(true)}>
                  設定 ›
                </Seg>
              )}
            </Setting>
          )}
          {styleRulesOpen && StyleRules && (
            <StyleRules
              rules={s.styleRules}
              onChange={(r: unknown) => {
                saveStyleRules(style, r);
                setup({ styleRules: r as TableSettings["styleRules"] });
              }}
              onClose={() => setStyleRulesOpen(false)}
              inPlay
            />
          )}
          <Setting
            label="Losing hands at a hand's end"
            note={s.reveal === false ? "only the winner's is shown - each other player chooses whether to show theirs" : "everyone's hand is shown"}
          >
            {[true, false].map((on) => (
              <Seg key={String(on)} on={(s.reveal !== false) === on} disabled={!me.host} onClick={() => setup({ reveal: on })}>
                {on ? "Shown" : "Players choose"}
              </Seg>
            ))}
          </Setting>
          <Setting label="Turn timer">
            {TURN_TIMERS.map((t) => (
              <Seg key={t} on={s.timer === t} disabled={!me.host} onClick={() => setup({ timer: t })}>
                {t ? `${t}s` : "Off"}
              </Seg>
            ))}
          </Setting>
          <Setting label="If someone drops" note={`their seat waits ${s.hold}s, then plays itself until they're back`}>
            {HOLDS.map((h) => (
              <Seg key={h} on={s.hold === h} disabled={!me.host} onClick={() => setup({ hold: h })}>
                {h < 60 ? `${h}s` : `${h / 60}m`}
              </Seg>
            ))}
          </Setting>
          {feats.swap && (
          <>
          {/* 換牌, as the Play table has it: off, or a preset - and which round winds swap. */}
          <Setting
            label="換牌 Swap tiles"
            note={
              s.swapRules
                ? `${SWAP_PRESETS.find((p) => p.rounds.join() === s.swapRules!.rounds.join() && p.tiles.join() === s.swapRules!.tiles.join())?.label ?? "your own dice"} · before each hand of the rounds below`
                : "no swapping"
            }
          >
            <Seg on={!s.swapRules} disabled={!me.host} onClick={() => setup({ swapRules: undefined })}>
              Off
            </Seg>
            {SWAP_PRESETS.map((p) => (
              <Seg
                key={p.name}
                on={!!s.swapRules && p.rounds.join() === s.swapRules.rounds.join() && p.tiles.join() === s.swapRules.tiles.join()}
                disabled={!me.host}
                onClick={() => setup({ swapRules: { winds: s.swapRules?.winds ?? DEFAULT_SWAP_RULES.winds, rounds: p.rounds, tiles: p.tiles, ...(s.swapRules?.quick === false ? { quick: false } : {}) } })}
              >
                {p.name}
              </Seg>
            ))}
          </Setting>
          {s.swapRules && (
            <Setting label="Rounds that swap">
              {[1, 2, 3, 4].map((w) => {
                const on = s.swapRules!.winds.includes(w);
                return (
                  <Seg
                    key={w}
                    on={on}
                    disabled={!me.host}
                    onClick={() => setup({ swapRules: { ...s.swapRules!, winds: on ? s.swapRules!.winds.filter((x) => x !== w) : [...s.swapRules!.winds, w].sort() } })}
                  >
                    {"東南西北"[w - 1]}圈
                  </Seg>
                );
              })}
            </Setting>
          )}
          {s.swapRules && (
            <Setting label="快換 Quick swap" note={s.swapRules.quick !== false ? "taken tiles grey out; each round's fly together at its end" : "each take's tiles fly as it's made"}>
              {[false, true].map((on) => (
                <Seg key={String(on)} on={(s.swapRules!.quick !== false) === on} disabled={!me.host} onClick={() => setup({ swapRules: { ...s.swapRules!, quick: on } })}>
                  {on ? "On" : "Off"}
                </Seg>
              ))}
            </Setting>
          )}
          </>
          )}
          <Setting label="Bot speed">
            {(Object.keys(BOT_SPEEDS) as BotSpeed[]).map((sp) => (
              <Seg key={sp} on={(s.botSpeed ?? "normal") === sp} disabled={!me.host} onClick={() => setup({ botSpeed: sp })}>
                {sp[0].toUpperCase() + sp.slice(1)}
              </Seg>
            ))}
          </Setting>
          {/* (Not in 日麻: a pass is final there.) */}
          {feats.secondChance !== false && (
          <Setting label="再諗過 Second chance" note={s.secondChance === false ? "off" : "passed a win or a pung, then saw who's taking the tile: 5 seconds to change your mind"}>
            {[true, false].map((on) => (
              <Seg key={String(on)} on={(s.secondChance !== false) === on} disabled={!me.host} onClick={() => setup({ secondChance: on })}>
                {on ? "On" : "Off"}
              </Seg>
            ))}
          </Setting>
          )}
          {feats.riichi && !feats.riichiRules && (
          <>
          <Setting label="Peeking (after declaring 叮)" note={s.peeking === false ? "off" : "after 叮, drag along a rack to look at that player's tiles - they're told"}>
            {[true, false].map((on) => (
              <Seg key={String(on)} on={(s.peeking !== false) === on} disabled={!me.host} onClick={() => setup({ peeking: on })}>
                {on ? "On" : "Off"}
              </Seg>
            ))}
          </Setting>
          </>
          )}
          <Setting label="First dealer (莊)">
            {[0, 1, 2, 3].map((d) => (
              <Seg key={d} on={s.firstDealer === d} disabled={!me.host} onClick={() => setup({ firstDealer: d })}>
                {table.seats[d]?.name.split(" ")[0] ?? `Seat ${d + 1}`}
              </Seg>
            ))}
          </Setting>
          {/* The rules hardly anyone changes, out of the way (none in 日麻). */}
          {moreRows && (
          <details className="ot-more">
            <summary>More · {moreRows}</summary>
          {feats.multiWin === undefined && (
          <>
          <Setting label="One discard, several winners" note={s.multiWin ? "一炮多響: everyone who can win, wins" : "截糊: the first in turn takes it"}>
            {[false, true].map((on) => (
              <Seg key={String(on)} on={s.multiWin === on} disabled={!me.host} onClick={() => setup({ multiWin: on })}>
                {on ? "一炮多響" : "截糊"}
              </Seg>
            ))}
          </Setting>
          </>
          )}
          {builtIn && (
          <>
          <Setting label="反雪" note={s.fanXue === false ? "off" : "dealt into a 雙響 / 三響, then self-drew the next hand won: 5 (10) back from each of those winners"}>
            {[true, false].map((on) => (
              <Seg key={String(on)} on={(s.fanXue !== false) === on} disabled={!me.host} onClick={() => setup({ fanXue: on })}>
                {on ? "On" : "Off"}
              </Seg>
            ))}
          </Setting>
          </>
          )}
          {feats.kongBao && (
          <Setting label="包自摸" note={s.baoZimo === false ? "off" : "konged someone's discard, then self-drew off its replacement: only that discarder pays (their own share)"}>
            {[true, false].map((on) => (
              <Seg key={String(on)} on={(s.baoZimo !== false) === on} disabled={!me.host} onClick={() => setup({ baoZimo: on })}>
                {on ? "On" : "Off"}
              </Seg>
            ))}
          </Setting>
          )}
          {feats.tableBonuses && (
          <>
          <Setting label="獎池 Jackpot" note={s.jackpot ? `each puts ${s.jackpot} in on a draw; a 自摸 takes it all` : "off"}>
            {JACKPOTS.map((j) => (
              <Seg key={j} on={(s.jackpot ?? 0) === j} disabled={!me.host} onClick={() => setup({ jackpot: j })}>
                {j ? j : "Off"}
              </Seg>
            ))}
          </Setting>
          </>
          )}
          </details>
          )}
        </section>

        <div className="ot-start">
          <span className="ot-pips" aria-label={`${filled} of 4 seats filled`}>
            {table.seats.map((seat, i) => (
              <span key={i} className={seat ? "is-on" : undefined} />
            ))}
          </span>
          {me.host && (empties.length > 0 || botSeats.length > 0) && (
            <button type="button" className="ot-chip-button ot-dice" onClick={dice}>
              🎲 {empties.length ? `Fill ${empties.length === 1 ? "the empty seat" : `the ${empties.length} empty seats`} with bots` : botSeats.length === 1 ? "Pick the bot again" : "Pick the bots again"}
            </button>
          )}
          {me.host ? (
            <button type="button" className={`ph-item is-primary${full ? " is-ready" : ""}`} disabled={!full} onClick={() => send({ t: "start" })}>
              <span className="ph-item-zh">開局</span>
              <span className="ph-item-text">
                <strong>{full ? "Start the game" : `${4 - filled} seat${filled === 3 ? "" : "s"} to fill`}</strong>
                <small>{full ? "Everyone's seated" : "Invite friends or add bots"}</small>
              </span>
              <Chevron />
            </button>
          ) : (
            <p className="ot-wait-note">
              <span className="ot-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Waiting for the host to start
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Setting({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="ot-setting">
      <span>
        {label}
        {note && <span className="ot-muted"> · {note}</span>}
      </span>
      <span className="ot-seg">{children}</span>
    </div>
  );
}

function Seg({ on, disabled, onClick, children }: { on: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={on ? "toggle-on" : undefined} aria-pressed={on} disabled={disabled && !on} onClick={onClick}>
      {children}
    </button>
  );
}

// ---- The table's done -----------------------------------------------------------------------

// `onRematch` (the host): the same seats and rules back in the lobby.
function Ended({
  table,
  scores,
  onLeave,
  host,
  onRematch,
}: {
  table: TableState;
  scores: ScoreGame | null;
  onLeave: () => void;
  host: boolean;
  onRematch: () => void;
}) {
  // A match style (JP): the match's standings - its points, place and final
  // score (ウマ / オカ, ties to the seat nearer the first dealer) - not the
  // table's totals, which run on across matches.
  // (Ended just after a match finished and the next was dealt: that finished
  // match, not the new one with nothing played.)
  const standings = useMemo(() => {
    if (!scores) return null;
    const st = replay(scores);
    if (st.matchHands === 0 && st.lastMatch) return matchStandings({ ...st, totals: st.lastMatch, matchBase: undefined, pot: 0 });
    return matchStandings(st);
  }, [scores]);
  const order = standings ? standings.map((st) => st.seat) : [0, 1, 2, 3].sort((a, b) => table.totals[b] - table.totals[a]);
  const scoreOf = (seat: number) => {
    const st = standings?.find((x) => x.seat === seat);
    return st ? `${st.points} · ${signed(st.score)}` : signed(table.totals[seat]);
  };
  const toneOf = (seat: number) => tone(standings?.find((x) => x.seat === seat)?.score ?? table.totals[seat]);
  const [open, setOpen] = useState(false);
  return (
    <div className="ot-page ot-ended">
      <div className="ot-hero">
        <span className="ot-trophy" aria-hidden="true">
          {initial(table.seats[order[0]]?.name ?? "?")}
        </span>
        <h1 className="ot-title">
          <span className="ot-title-zh">終局</span>
          <span className="ot-title-en">
            Table {table.code} · {table.hand} hand{table.hand === 1 ? "" : "s"}
          </span>
        </h1>
        <p className="ot-tagline">{table.seats[order[0]]?.name ?? "?"} takes the table</p>
      </div>
      <div className="ot-panel">
        <ol className="ot-final">
          {order.map((seat, rank) => (
            <li key={seat} className={`is-${rank}`} style={{ animationDelay: `${0.1 + rank * 0.08}s` }}>
              <span className="ot-place">{PLACINGS[rank]}</span>
              <span className="ot-final-name">{table.seats[seat]?.name ?? "?"}</span>
              <span className={`ot-final-score${toneOf(seat)}`}>{scoreOf(seat)}</span>
            </li>
          ))}
        </ol>
        {scores && (
          <button type="button" className="ph-item" onClick={() => setOpen(true)}>
            <span className="ph-item-zh">戰況</span>
            <span className="ph-item-text">
              <strong>Every hand</strong>
              <small>And each player's stats</small>
            </span>
            <Chevron />
          </button>
        )}
        {host ? (
          <button type="button" className="ph-item is-primary" onClick={onRematch}>
            <span className="ph-item-zh">再來</span>
            <span className="ph-item-text">
              <strong>Rematch</strong>
              <small>Same seats, same rules</small>
            </span>
            <Chevron />
          </button>
        ) : (
          <p className="ot-wait-note">Waiting for the host - they can start a rematch with the same seats.</p>
        )}
        <button type="button" className="ot-chip-button" onClick={onLeave}>
          Done
        </button>
      </div>
      {open && scores && <PlayScores game={scores} onClose={() => setOpen(false)} />}
    </div>
  );
}
