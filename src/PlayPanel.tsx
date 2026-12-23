// Play tab: a full hand of 16-tile mahjong against three local bots, laid
// out as a landscape table - you along the bottom, the bots right / across /
// left in turn order. All the rules and the bots live in lib/game.ts; this
// file only renders the state, paces the bots and takes the human's input.
//
// The look borrows from commercial 16-tile apps: a wind compass in the
// middle that lights whoever is to act, each player's concealed tiles drawn
// edge-on along their side with their pond in front of them, the latest
// discard in a spotlight while it can be claimed, big round call buttons and
// a call burst by whoever calls.
//
// The table fills the screen (over the tab bar, with its own Leave button),
// and on a phone held upright it's drawn turned a quarter, filling the
// screen sideways (a web page can't lock orientation on iPhone).
//
// The same table plays online (`online`, from OnlineTable.tsx): the server
// holds the game and sends this seat's view, which seatState turns into a
// game with you at seat 0 - blanks for what you can't see - so the table
// draws it, and works out your calls, waits and hints, exactly as here.
// Your moves go to the server instead of into the game; the bots, timer and
// payments are the server's.

import { type CSSProperties, Fragment, lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  handShownAnyway,
  applyTurnMove,
  barredClaims,
  claimMatters,
  claimOptions,
  hasPassedPung,
  tileCensus,
  forbiddenDiscards,
  HUMAN,
  canWin,
  canSelfDraw as seatCanSelfDraw,
  canFlowerWin as seatCanFlowerWin,
  canAbortNine,
  scoredByStyle,
  gameStyle,
  handShanten,
  handWaits,
  furiten,
  playFeatures,
  selfDrawBarred,
  shortWin,
  kongOptions,
  liveTilesLeft,
  meldsNeeded,
  newGame,
  nextHand,
  resolveClaims,
  remakeClaim,
  KONG_BEAT_MS,
  surrender,
  surrenderable,
  swapGive,
  swapTake,
  takersAfter,
  riichiBarred,
  riichiDiscards,
  SECOND_CHANCE_S,
  TIME_CHIP_FROM_MS,
  RECHOOSE_MIN_MS,
  TIME_CHIP_MS,
  secondChance,
  settleSecondChance,
  secondChanceFan,
  riichiForcedDiscard,
  roundLabel,
  wallBreak,
  SNAKE_DICE_PENALTY,
  TRIPLE_DICE_BONUS,
  WRONG_CALL_PENALTY,
  type Dice,
  sameTile,
  SEATS,
  seatWind,
  unseenCounts,
  waitsAfterDiscard,
  waitValues,
  winningClaimSeat,
  type Claim,
  type GameMeld,
  type GameState,
  type TableBonus,
  type TurnMove,
  type WaitValue,
} from "@mjwaits/shared/engine/game";
import { allTileKinds, DEFAULT_SUIT_ORDER, isSuitOrder, sortTiles, sortTilesBy, tileKey, tileLabel, type Tile } from "@mjwaits/shared/engine/mahjong";
import { botGive, SWAP_TIMER_S, DEFAULT_SWAP_RULES, givePlans, quickSwap, SWAP_JOIN_MS, SWAP_PACE_MS, type GivePlan, type SwapPhase, type SwapRules } from "@mjwaits/shared/engine/swap";
import { FUN_LEVELS, type FunLevel } from "@mjwaits/shared/engine/luck";
import { PlayDie } from "./PlayDie";
import { AUTO_TAKE_MS, dealDiceMs, DIE_SAY_MS, evenTake, SWAP_FLIGHT_MS, SWAP_ROUND_HOLD_MS, SwapControls, SwapDice, swapDiceMs, SwapSheet, TakeRing, type Flight } from "./PlaySwap";
import { sortBonusTiles, type BonusTile } from "@mjwaits/shared/engine/scoring";
import { BonusGlyphSpan, TileGlyphSpan } from "./TileGlyphs";
import {
  BOT_PROFILES,
  botClaimFor,
  botSurrenders,
  botTurnFor,
  callLines,
  LEARNED_PREFIX,
  learnedProfile,
  learnedStyle,
  MYSTERY_PREFIX,
  mysteryProfile,
  mysteryStyle,
  profileById,
  randomStyle,
  rateDiscardsFor,
  speechOf,
  botThoughts,
  thoughtLine,
  type BotProfile,
  type CallKind,
  type Speech,
} from "@mjwaits/shared/engine/bots";
import {
  BIG_WIN_TAI,
  talkSize,
  CHATTINESS,
  isComeback,
  LineCounter,
  MYSTERY_CHATTINESS,
  forUnit,
  forRiichiWord,
  MATCH_TALK_MARGIN,
  forWin,
  NAME,
  named,
  pickSituation,
  RECENT_LINES,
  situations,
  talkDice,
  forkDice,
  type Outcome,
} from "@mjwaits/shared/engine/speech";
import { RIVALS } from "@mjwaits/shared/engine/lines/rivals";
import { getTalk, getYourVoice, isAloud, sayAloud, sayLineAloud, setAloud, setTalk, setYourVoice, tableVoices, warmVoices, type Talk, type VoiceCall, type YourVoice } from "./lib/voice";
import { winScoreView, type ResultView, type ScoreView } from "@mjwaits/shared/engine/view";
import { DEFAULT_STYLE, STYLES, STYLE_LABEL, STYLE_SHAPE, engineFor, type MjStyle, type PlayFeatures } from "@mjwaits/shared/engine/styles/index";
import { loadPlayStyle, loadStyleRules, savePlayStyle, saveStyleRules } from "./lib/appStyle";
import { STYLE_UI } from "./styles/index";
import { PLAY_MENU_WORDS } from "./i18n/playMenu";
import { useWords } from "./i18n/words";
import { MYSTERY_BOT, REACTIONS, type Reaction, type TableClientMessage, type TableState } from "@mjwaits/shared/protocol/table";
import type { VoiceView } from "./lib/tableVoice";
import { TableChat, type OnlineChat } from "./TableChat";
import { BLANK, seatState, takenFaces } from "./lib/seatState";
import { FLOWER_BONUSES, waitingHand } from "./lib/playHelpers";
import { holdStatusBar, STATUS_TABLE } from "./lib/gameMode";
import { keepCurrent, PLAY_SAVE_KEY } from "./lib/playSaved";
import { replayCached, withEvents, type Lah, type ScoreEvent, type ScoreGame } from "@mjwaits/shared/engine/ledger";
import { carriedOver, newPlayLedger, playEvents, uniqueNames } from "@mjwaits/shared/engine/playLedger";
import { PlayScores } from "./scores/playScores";
import { ReviewSheet, type Decision } from "./PlayReview";
import { RecordSheet } from "./PlayRecord";
import { isMuted, play as playSound, resumeAudio, setMuted, wakeAudio, type Sound } from "./lib/sound";
import { addHand, loadRecord, saveRecord, type Opponent } from "./lib/playRecord";
import type { CalledFrom, GLFlight, GLMine, GLPile, GLSwapRow, GLTableView, GLWall, PeekSide } from "./play3d/types";
import { SeeAllAsk, SeeAllRequests, SeeAllShown } from "./SeeAll";
import { cornerDragged, hasPeeked, noteCornerDragged, notePeeked, wallCounts, type Observe, type ObserveMode } from "./lib/observer";
import { mayPeek, peekView, type PeekView } from "@mjwaits/shared/engine/view";
import { giverOrder, swapSlots } from "./play3d/swapOrder";
import { loadLearnedModel, type LearnedModel } from "./lib/ml/browser";
import { learnedClaim, learnedTurnMove, type LearnedBot } from "./lib/ml/policy";
import { seatColours } from "./lib/seatColours";
import { claimDecisionAction, encodeObservation, legalActions, turnMoveAction } from "./lib/ml/encode";
import { countRecorded, exportRecorded, finishHand, recordDecision } from "./lib/ml/recorder";
import { countsAsMiss, cueFor, gateClaim, gatePick, gateTurn, holdsTable, lessonBotTurn, litKinds, MISSES_TO_REVEAL, quizKey, quizOrder, revealFor, ringIds, type PickTarget, missedWinWhy, shortWinWhy, offeredClaims, say as coachSay, stepReady, stepsFor, turnButtons, type LessonPlay, type Step } from "./learn/coach";
import { dealLesson, tiles as lessonTiles } from "./learn/rig";

const WIND_CHARS = ["", "東", "南", "西", "北"];
// The table's tiles drawn by WebGL: three.js and all, loaded in its own part.
const TableGL = lazy(() => import("./play3d/TableGL"));
// Ready-made tables: who sits at Right / Across / Left (seats 1-3).
const PRESETS = [
  { label: "Mixed", bots: ["veteran", "hunter", "speedster"] },
  { label: "Tough", bots: ["grandmaster", "veteran", "grandmaster"] },
  { label: "Styles", bots: ["wall", "gambler", "hunter"] },
  { label: "Friendly", bots: ["casual", "casual", "casual"] },
] as const;
const DEFAULT_OPPONENTS = [...PRESETS[0].bots];
// A table of three different personalities, drawn at random - a new game's
// line-up unless one's been picked (see randomOpponents).
const randomLineup = (random: () => number = Math.random): string[] => {
  const ids = BOT_PROFILES.map((p) => p.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, 3);
};
// Seats 1-3 as the opponents sheet names them.
const SEAT_LABELS = ["", "Right", "Across", "Left"];
// "老手 Veteran" -> "老手" / "Veteran".
const shortName = (p: BotProfile) => p.name.split(" ")[0];
const englishName = (p: BotProfile) => p.name.split(" ").slice(1).join(" ");
// Each personality's avatar: the first character of its title on its own
// colour (see .play-avatar.is-<id>).
// A learned bot wears its personality's avatar with a ring; a mystery bot
// a plain "?", whichever personality it is.
// `colour`: this seat's own, when another seat's bot would wear the same.
const Avatar = ({ bot, colour }: { bot: BotProfile; colour?: string | null }) => {
  const paint = colour ? { background: colour } : undefined;
  if (mysteryStyle(bot))
    return (
      <span className="play-avatar is-mystery" style={paint} aria-hidden="true">
        ?
      </span>
    );
  const style = learnedStyle(bot);
  return (
    <span className={`play-avatar is-${style ?? bot.id}${style ? " is-learned" : ""}`} style={paint} aria-hidden="true">
      {style ? profileById(style).name[0] : bot.name[0]}
    </span>
  );
};
// A seat's bot by id: a personality, "net-<personality>" for a learned one,
// or "mystery-<personality>" for one that doesn't say.
const botById = (id: string): BotProfile =>
  id.startsWith(LEARNED_PREFIX)
    ? learnedProfile(id.slice(LEARNED_PREFIX.length))
    : id.startsWith(MYSTERY_PREFIX)
      ? mysteryProfile(id.slice(MYSTERY_PREFIX.length))
      : profileById(id);
const knownBot = (id: string) => BOT_PROFILES.some((p) => p.id === id || LEARNED_PREFIX + p.id === id || MYSTERY_PREFIX + p.id === id);
// A new mystery bot (and a fresh one for each new game).
const newMystery = () => MYSTERY_PREFIX + randomStyle();
// Hints and the timer's fallback throw judge the way the Veteran does.
const ADVISOR = profileById("veteran");
// Where each seat sits on screen, by seat index.
const SIDES = ["bottom", "right", "top", "left"] as const;
// A called tile's giver, by how many seats on from its taker (turn order: the next seat is on their right).
const CALLED_FROM = [null, "right", "across", "left"] as const;
// A peek let go: how long its tiles take to settle back into the rack.
const PEEK_CLOSE_MS = 200;
// A peek let go: the table's turn back (TableGL's lean, out - across's
// longer) before its tiles are hidden again, and a frame or two.
const LEAN_CLOSE_MS = 520;
// How long a bot "thinks" before a move, like a person: an obvious throw
// goes almost at once, a close or risky one gets a real pause (difficulty
// 0..1 from botTurnFor), with a little jitter, and a beat more after a
// call while it re-plans its hand.
const botDelay = (difficulty: number, afterCall: boolean) => 300 + difficulty * 1300 + Math.random() * 260 + (afterCall ? 300 : 0);
// A bot works out its move this far into that pause (scaled with it), not
// at once: thinking takes a while on a phone, and then the tile just thrown
// has started to fall unhindered. Less than the shortest pause.
const BOT_THINK_AFTER_MS = 250;
// After the next frame's on screen (a frame, then a task): for work that
// shouldn't hold up the frame that shows what just happened.
function afterPaint(fn: () => void): () => void {
  let task = 0;
  const frame = requestAnimationFrame(() => (task = window.setTimeout(fn)));
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(task);
  };
}
// A discard nobody can claim moves on after a short pause - longer when a
// bot had a call to weigh and passed (a tell, as at a real table).
const PASS_DELAY_MS = 380;
const PONDER_DELAY_MS = 900;
// A discard a bot is about to take stays on the table this long first, so
// everyone sees what was thrown before it goes into the caller's meld.
const CLAIM_DELAY_MS = 1100;
// The bots' pace, from the menu: every pause is multiplied by this.
const SPEEDS = { slow: { label: "Slow", factor: 1.6 }, normal: { label: "Normal", factor: 1 }, fast: { label: "Fast", factor: 0.45 } } as const;
type Speed = keyof typeof SPEEDS;
// With hints on, a tile at least this dangerous (the Veteran's deal-in read)
// gets a red mark.
const DANGER_MARK = 0.12;
const BUBBLE_MS = 2200;
// Long enough to read: a longer line stays up longer.
const bubbleMs = (text: string) => Math.max(BUBBLE_MS, 900 + [...text].length * 160);
const BURST_MS = 1200;
// 投降: its burst, and how long the 拉 it ended stays struck through.
const SURRENDER = "投降";
// A time chip played: said at its player's seat.
const TIME_CHIP_LABEL = "+10s";
const SURRENDER_SHOW_MS = 4000;
// 見牌 Seen copies: a tile held this long (ms) greys the ponds but its copies
// - just longer than a tap, so it answers as soon as it's a hold.
const SEEN_HOLD_MS = 250;
// A tile's face (as Play's table names them: "m5") - a bonus tile's none.
const tileOfFace = (face: string): Tile | null => {
  const m = /^([mtbz])(\d)r?$/.exec(face);
  return m ? { suit: m[1] as Tile["suit"], rank: Number(m[2]) } : null;
};
// A hand's end is seen on the table first - the 胡 / 自摸 called and the
// hands laid down - and only then the result card: this long after a win,
// less after a 流局 (no call to see).
// How a hand laid down at the end topples, in seconds: from `at`, a tile
// every `step`, each falling for `dur`. The winner's first, in a slow wave
// so there's no doubt who won; then, once it's down, the others' - each
// hand falling all at once, no wave. (A 流局, or a hand shown later: at once.)
type Topple = { at: number; step: number; dur: number };
const TOPPLE_WINNER: Topple = { at: 0.2, step: 0.07, dur: 0.6 };
// How long the winning tile is shown on its own before the hand goes down.
const WIN_TILE_LEAD = 0.85;
const TOPPLE_OTHERS: Topple = { at: 2.6 + WIN_TILE_LEAD, step: 0, dur: 0.5 };
const TOPPLE_DRAW: Topple = { at: 0.15, step: 0, dur: 0.5 };
// The result card waits for all of that.
const WIN_SHOW_MS = 3700 + WIN_TILE_LEAD * 1000;
// A phone held upright: the table is drawn turned (as App.css's media query).
const TURNED = "(orientation: portrait) and (max-width: 820px)";

const DRAW_SHOW_MS = 1700;
// Your hand's tiles sliding to their new places (a swap's give or takes) -
// a suit at a time, so up to four steps (see play3d/layout's SLIDE_S,
// SUIT_STEP_S).
// (Its length is the online table's to know too - shared/engine/swap.)
const HAND_SLIDE_MS = SWAP_JOIN_MS;
// Online, how long a discard whose claim window passed unseen shows in the bubble.
const FLASH_MS = 900;
// 自動 autoplay: a bot plays your seat and you watch - the Grandmaster -
// dealing on by itself this long after each result.
const AUTOPLAY_BOT = "grandmaster";
const AUTOPLAY_NEXT_MS = 4500;
const TIMER_CHOICES = [0, 10, 20] as const;
type TimerSetting = (typeof TIMER_CHOICES)[number];

const SAVE_KEY = PLAY_SAVE_KEY;

interface Saved {
  game: GameState;
  totals: number[];
  hint: boolean;
  timer?: TimerSetting;
  speed?: Speed;
  oneTap?: boolean;
  seenCopies?: boolean; // 見牌: holding a tile greys the ponds' others (absent: on)
  dingMarks?: DingMarks | "coin"; // 叮 marks: where a 叮 fell in each pond (absent, or the old "coin": New row)
  sortOrder?: string; // 排序: the suits' order in your hand, as "mtbz" (absent: that)
  waits?: boolean; // 聽 Waits: what a ready hand waits on, and its 番 (absent: on)
  multiWin?: boolean; // 一炮多響 (else 截胡)
  multiWinSet?: boolean; // multiWin picked since it came on by default (else on)
  fanXue?: boolean; // 反雪 (absent: on)
  baoZimo?: boolean; // 包自摸 (absent: on)
  secondChance?: boolean; // a second chance on a call let go by (absent: on)
  peeking?: boolean; // after 叮, a look at the others' tiles (absent: on)
  swapRules?: SwapRules; // 換牌: which rounds, and what the dice mean
  jackpot?: number; // 獎池: each player's share per draw (0: off)
  fun?: FunLevel | null; // 神之手 Golden Hand: how lucky you're dealt and draw (absent: off)
  style?: MjStyle; // the style a new game plays (absent: HKTW); its rules are the style's 設定 (appStyle.ts)
  record?: boolean;
  // The bot ids at seats 1-3.
  opponents?: string[];
  randomOpponents?: boolean; // a fresh random line-up each new game (absent: yes)
  // The game so far as a Scores-tab game (playLedger.ts), for 戰況.
  ledger?: ScoreGame;
}

// The style a first deal plays, as Play's style state has it (loadPlayStyle)
// - with its rules as its 設定 has them.
function newStyleOpts(saved: Saved | null): { style?: MjStyle; styleRules?: unknown } {
  const style = loadPlayStyle(saved?.style ?? saved?.game?.style);
  if (style === DEFAULT_STYLE) return {};
  return { style, styleRules: loadStyleRules(style) };
}

function loadSaved(): Saved | null {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (!saved?.game?.players || saved.game.players.length !== SEATS || !Array.isArray(saved.totals)) return null;
    return saved;
  } catch {
    return null;
  }
}


// How often each bot line has been said, on this device (see LineCounter).
const LINES_KEY = "mjwaits.lines";
function loadLineCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LINES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}
function saveLineCounts(counts: Record<string, number>): void {
  try {
    localStorage.setItem(LINES_KEY, JSON.stringify(counts));
  } catch {
    // Storage full or off: the counts last this visit.
  }
}

// false: not saved (storage full or blocked) - the game wouldn't survive a
// reload, so the table says so.
function save(saved: Saved): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}
// The game's saved this long after it last changed (not at every step - the
// whole game and its record each time), and at once when the page goes.
const SAVE_DELAY_MS = 500;

// Why a call is greyed out (see barredClaims).
// 聽 Waits, for a tile held or lifted to throw: throwing it would leave you ready -
// on these, each with how many you can't see and the hand's 番 on it. Over
// the tile (`anchorX`: where it's seen, from your row's left).
// (`pond`: a フリテン table's own discards, this one's in - a wait there is 振聽.)
// A wait's worth: JP's no-役 wait reads 無役; under HK's 起糊, its 番 marked 未夠 (not
// enough off a discard - a 自摸 may still make it).
const waitFan = (w: WaitValue, unit: string, yaku: boolean) => (w.noWin && yaku ? "無役" : `${w.fan ?? "–"}${unit}${w.noWin ? " 未夠" : ""}`);
const waitFanSaid = (w: WaitValue, unit: string, yaku: boolean) => (w.noWin && yaku ? "no 役" : `${w.fan ?? "?"} ${unit}${w.noWin ? ", under the least win" : ""}`);

function WaitsCard({ tile, waits, anchorX, unit, pond, yaku = false }: { tile: Tile; waits: WaitValue[]; anchorX: () => number | null; unit: string; pond?: Tile[]; yaku?: boolean }) {
  const stuck = !!pond && waits.some((w) => pond.some((d) => sameTile(d, w.tile)));
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    const row = card?.parentElement;
    if (!card || !row) return;
    const x = anchorX();
    const w = card.offsetWidth;
    // Over the tile - kept within your row's width.
    const left = x === null ? 0 : Math.max(0, Math.min(row.offsetWidth - w, x - w / 2));
    card.style.left = `${left}px`;
    // Above the call buttons over the row's right end, if it would meet them.
    const calls = row.querySelector<HTMLElement>(".play-calls");
    const meet = !!calls && calls.childElementCount > 0 && left + w > calls.offsetLeft;
    card.style.bottom = meet ? `calc(100% + 0.7rem + ${calls.offsetHeight}px)` : "";
  });
  return (
    <div
      ref={ref}
      className={`play-waits-card${waits.length > 4 ? " is-wide" : ""}`}
      role="status"
      aria-label={`Throw ${tileLabel(tile)}, and you're ready: waiting on ${waits.map((w) => `${tileLabel(w.tile)} (${w.left} left, ${waitFanSaid(w, unit, yaku)})`).join("; ")}`}
    >
      <span className="play-waits-head">
        打<TileGlyphSpan tile={tile} /> → 聽{stuck ? " · 振聽: 自摸 only" : ""}
      </span>
      {waits.map((w) => (
        <span key={tileKey(w.tile)} className={`play-waits-row${w.left === 0 ? " is-dead" : ""}`}>
          <TileGlyphSpan tile={w.tile} />
          <span className="play-waits-left">{w.left} left</span>
          <span className="play-waits-fan">{waitFan(w, unit, yaku)}</span>
        </span>
      ))}
    </div>
  );
}

// Why a call is greyed out, in the table's own rules (PlayFeatures).
const barredWhy = (c: Claim, p: { riichi?: { passed?: boolean }; passedPung?: Tile; passedPungs?: Tile[] }, f: Pick<PlayFeatures, "callBack" | "passedWinBar">, tile?: Tile | null) =>
  c.kind !== "win" && f.callBack === "unless-bao"
    ? "包: this call would make its thrower answer for your 自摸 - not after passing it up or throwing it"
    : c.kind === "chow"
      ? "you just threw this run's tile - not back till you draw"
      : c.kind !== "win"
        ? tile && hasPassedPung(p, tile) ? "passed this pung - not again till you draw" : "you just threw this tile - not back till you draw"
        : f.passedWinBar === "furiten"
          ? p.riichi?.passed
            ? "振聽 Furiten - you passed a win after 立直: no 食胡 this hand (自摸 still wins)"
            : "振聽 Furiten - a wait is in your pond, or you passed a win: no 食胡 (自摸 still wins)"
        : p.riichi?.passed
          ? "叮: passed a win - no more this hand"
          : f.passedWinBar === "same-tile"
            ? "蘇州過後無艇搭 - passed a win on this tile: not again till you draw"
            : "過水 - no win till you throw or kong a tile that doesn't win";
const claimLabel = (c: Claim) => (c.kind === "win" ? "胡" : c.kind === "kong" ? "槓" : c.kind === "pung" ? "碰" : "上");

// ---- Pieces of the table ----------------------------------------------------

// `hideConcealed`: another player's concealed kong lies fully face down -
// nothing about it shows until the hand is over and their hand is shown,
// when its middle tile and the one stacked on it turn up (the ends stay
// down). Your own shows its two middle tiles, so you can see what you've
// set aside.
// A called run's tiles in table order: the claimed one between the other two.
function runOrder(tiles: Tile[], claimed: Tile): number[] {
  const c = tiles.findIndex((t) => sameTile(t, claimed));
  if (c < 0) return [0, 1, 2];
  const others = [0, 1, 2].filter((j) => j !== c);
  return [others[0], c, others[1]];
}

// A kong is three tiles wide, its fourth stacked on the middle one - where
// tiles lie on the table. `inRow`: its four tiles side by side instead - in
// your melds (they stand, and nothing rests on a standing tile) and on the
// result card (a flat picture, where a stack just overlaps).
// A riichi table's meld (JP, `called`): the called tile sideways on its giver's side, an
// added kong's fourth sideways on it, a concealed kong in a row with its ends face down.
function SidewaysMeld({ m, called, hideConcealed }: { m: GameMeld; called: CalledFrom | null; hideConcealed?: boolean }) {
  const back = (j: number) => <span key={j} className="play-back" />;
  if (m.concealed || called === null)
    return <span className="play-meld">{m.tiles.map((t, j) => (hideConcealed || (m.concealed && (j === 0 || j === m.tiles.length - 1)) ? back(j) : <TileGlyphSpan key={j} tile={t} />))}</span>;
  const tiles = m.added ? m.tiles.slice(0, 3) : m.tiles;
  const c = m.claimed ? Math.max(0, tiles.findIndex((t) => sameTile(t, m.claimed!))) : 0;
  const rest = tiles.filter((_, j) => j !== c);
  const at = called === "left" ? 0 : called === "right" ? tiles.length - 1 : 1;
  const order = [...rest.slice(0, at), tiles[c], ...rest.slice(at)];
  return (
    <span className="play-meld">
      {order.map((t, j) =>
        j === at ? (
          <span key={j} className={`play-sideways${m.added ? " is-added" : ""}`}>
            {m.added && <TileGlyphSpan tile={m.tiles[3]} />}
            <TileGlyphSpan tile={t} />
          </span>
        ) : (
          <TileGlyphSpan key={j} tile={t} />
        ),
      )}
    </span>
  );
}

function MeldsView({ melds, hideConcealed, inRow, calledFrom }: { melds: GameMeld[]; hideConcealed?: boolean; inRow?: boolean; calledFrom?: (CalledFrom | null)[] }) {
  if (calledFrom) return <>{melds.map((m, i) => <SidewaysMeld key={i} m={m} called={calledFrom[i] ?? null} hideConcealed={hideConcealed} />)}</>;
  return (
    <>
      {melds.map((m, i) => {
        // Face down, of a concealed kong: all of it while hidden; else its
        // ends - in a row the first and last, stacked the two either side.
        const stacked = m.kind === "kong" && m.tiles.length === 4 && !inRow;
        const tile = (j: number) =>
          m.concealed && (hideConcealed || j === 0 || j === (stacked ? 2 : 3)) ? (
            // Face down: its back.
            <span key={j} className="play-back" />
          ) : (
            <TileGlyphSpan key={j} tile={m.tiles[j]} />
          );
        return (
          <span key={i} className="play-meld">
            {m.kind === "run" && m.claimed && m.tiles.length === 3 ? (
              // A called run shows the claimed tile in the middle: 1-3-2 for
              // a 3 taken to 1-2.
              runOrder(m.tiles, m.claimed).map((j) => tile(j))
            ) : stacked ? (
              <>
                {tile(0)}
                <span className="play-kong-stack">
                  {tile(1)}
                  <span className="play-kong-top">{tile(3)}</span>
                </span>
                {tile(2)}
              </>
            ) : (
              m.tiles.map((_, j) => tile(j))
            )}
          </span>
        );
      })}
    </>
  );
}

function FlowersView({ flowers }: { flowers: BonusTile[] }) {
  if (flowers.length === 0) return null;
  return (
    <span className="play-flowers">
      {sortBonusTiles(flowers).map((f, i) => (
        <BonusGlyphSpan key={i} tile={f} />
      ))}
    </span>
  );
}

// A finished hand's concealed tiles, sorted, with the winning tile marked once.
// The tile that completed a winning hand goes last, laid sideways, as
// players mark it at the table.
// On the table (a seat's hand laid down at the end) the tiles topple from
// standing to flat one after another, as a player knocks their hand over,
// timed by `topple` (the winner's first - see TOPPLE_WINNER). A winner shows
// the winning tile first, as a player does at a real table - held up, then
// set down - and only then lays the rest of the hand down.
function RevealedHandView({ tiles, winningTile, topple = TOPPLE_WINNER, order = DEFAULT_SUIT_ORDER }: { tiles: Tile[]; winningTile: Tile | null; topple?: Topple; order?: string }) {
  const sorted = sortTilesBy(tiles, order);
  const mark = winningTile ? sorted.findIndex((t) => sameTile(t, winningTile)) : -1;
  const rest = mark < 0 ? sorted : sorted.filter((_, i) => i !== mark);
  return (
    <span
      className="play-meld is-revealed"
      style={
        {
          "--topple-at": `${topple.at}s`,
          "--topple-step": `${topple.step}s`,
          "--topple-dur": `${topple.dur}s`,
          "--win-lead": mark >= 0 ? `${WIN_TILE_LEAD}s` : "0s",
          "--n": rest.length,
        } as CSSProperties
      }
    >
      {rest.map((t, i) => (
        <span key={i} className="play-topple" style={{ "--i": i } as CSSProperties}>
          <TileGlyphSpan tile={t} />
        </span>
      ))}
      {mark >= 0 && (
        <span className="play-win-tile">
          <TileGlyphSpan tile={sorted[mark]} />
        </span>
      )}
    </span>
  );
}

// The bursts a bot says aloud (see voice.ts). (JP's 立直: not voiced - the recorded call says 叮.)
const VOICED: Record<string, VoiceCall> = { 碰: "pung", 上: "chow", 槓: "kong", 胡: "win", 雙響: "win", 三響: "win", 自摸: "selfDraw", 叮: "riichi", 搶槓: "robKong" };

// The sound for a burst: a win, 叮, a call, or (anything longer, as 正花 +2) a bonus.
// A bonus tile drawn - its replacement drawn too (see the burst for it).
const FLOWER_DRAW = "補花";

function burstSound(label: string): Sound {
  if (/胡|自摸|搶槓|響/.test(label)) return "win";
  if (label === "叮" || label === "立直" || label === "Riichi") return "riichi";
  if (label === "碰" || label === "上" || label === "槓") return "call";
  return "bonus";
}

// 叮 marks: where each 叮 fell in each pond - a bar on the felt in a gap in
// the row (Compact, saved as "bar"), or the tiles since on a new row.
type DingMarks = "off" | "bar" | "row";
function DingMarksRow({ value, set, word = "叮" }: { value: DingMarks; set: (v: DingMarks) => void; word?: string }) {
  const words = useWords(PLAY_MENU_WORDS);
  const choices: [DingMarks, string][] = [
    ["off", words.off],
    ["bar", words.marksCompact],
    ["row", words.marksRow],
  ];
  return (
    <div className="play-menu-row">
      <span>{word === "叮" ? words.dingMarks : words.riichiMarks}</span>
      <span className="play-menu-seg">
        {choices.map(([v, label]) => (
          <button key={v} type="button" className={value === v ? "toggle-on" : undefined} aria-pressed={value === v} onClick={() => set(v)}>
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}

// 枱邊講嘢: how much the bots talk - and 講出聲, whether their calls are said
// aloud - in either menu, after Sound.
function TalkRows() {
  const words = useWords(PLAY_MENU_WORDS);
  const [talk, setTalkState] = useState<Talk>(getTalk);
  const [aloud, setAloudState] = useState(isAloud);
  const [yours, setYours] = useState<YourVoice>(getYourVoice);
  const talks: [Talk, string][] = [
    ["chatty", "Chatty"],
    ["quiet", "Quiet"],
    ["off", words.off],
  ];
  return (
    <>
      <div className="play-menu-row">
        <span>枱邊講嘢 Table talk</span>
        <span className="play-menu-seg">
          {talks.map(([t, label]) => (
            <button key={t} type="button" className={talk === t ? "toggle-on" : undefined} aria-pressed={talk === t} onClick={() => (setTalk(t), setTalkState(t))}>
              {label}
            </button>
          ))}
        </span>
      </div>
      <div className="play-menu-row">
        <span>
          講出聲 Say it aloud
        </span>
        <span className="play-menu-seg">
          {[false, true].map((on) => (
            <button
              key={String(on)}
              type="button"
              disabled={talk === "off"}
              className={aloud === on ? "toggle-on" : undefined}
              aria-pressed={aloud === on}
              onClick={() => (setAloud(on), setAloudState(on))}
            >
              {on ? words.on : words.off}
            </button>
          ))}
        </span>
      </div>
      <div className="play-menu-row">
        <span>
          你把聲 Your voice
        </span>
        <span className="play-menu-seg">
          {(["male", "female"] as YourVoice[]).map((v) => (
            <button key={v} type="button" disabled={talk === "off" || !aloud} className={yours === v ? "toggle-on" : undefined} aria-pressed={yours === v} onClick={() => (setYourVoice(v), setYours(v))}>
              {v === "male" ? "Male" : "Female"}
            </button>
          ))}
        </span>
      </div>
    </>
  );
}

const MicIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

// The walkie-talkie: down to talk, up to stop. Held with the pointer captured,
// so a thumb sliding off doesn't leave the microphone on.
function TalkButton({ voice }: { voice: OnlineVoice }) {
  // (Someone else has the floor - this phone's own turn just ended isn't.)
  const busy = voice.busy;
  // Gone from the screen mid-sentence (the game over): the turn ends with it.
  const release = useRef(voice.release);
  release.current = voice.release;
  useEffect(() => () => release.current(), []);
  const state = voice.mine === "live" ? " is-live" : voice.mine !== "idle" ? " is-opening" : busy ? " is-busy" : "";
  return (
    <button
      type="button"
      className={`play-icon-button play-talk${state}`}
      aria-label={busy ? "Someone is talking" : "Hold to talk"}
      aria-pressed={voice.mine !== "idle"}
      aria-disabled={busy}
      title="Hold to talk"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        voice.press();
      }}
      onPointerUp={() => voice.release()}
      onPointerCancel={() => voice.release()}
      onLostPointerCapture={() => voice.release()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) voice.press();
      }}
      onKeyUp={() => voice.release()}
      onBlur={() => voice.release()}
    >
      <MicIcon />
    </button>
  );
}

// 對講: whose voice this phone plays - one row for each other person at the
// table, the players and then whoever's watching.
function VoiceRows({ table, voice, me }: { table: TableState; voice: OnlineVoice; me: string | null }) {
  const words = useWords(PLAY_MENU_WORDS);
  const people = [
    ...table.seats.flatMap((s) => (s?.kind === "human" ? [{ id: s.id, name: s.name }] : [])),
    ...(table.watcherIds ?? []).map((id, i) => ({ id, name: `${table.watchers?.[i] ?? "?"} (watching)` })),
  ].filter((p) => p.id !== me);
  return (
    <>
      {people.map((s) =>
        (
          <div className="play-menu-row" key={s.id}>
            <span>對講傾偈 Voice/chat: {s.name}</span>
            <span className="play-menu-seg">
              {[false, true].map((on) => (
                <button key={String(on)} type="button" className={voice.muted.includes(s.id) !== on ? "toggle-on" : undefined} aria-pressed={voice.muted.includes(s.id) !== on} onClick={() => voice.muted.includes(s.id) === on && voice.toggleMute(s.id)}>
                  {on ? words.on : words.off}
                </button>
              ))}
            </span>
          </div>
        )
      )}
    </>
  );
}

// 音效: sound on or off, in either menu.
function SoundRow() {
  const words = useWords(PLAY_MENU_WORDS);
  const [off, setOff] = useState(isMuted);
  return (
    <div className="play-menu-row">
      <span>音效 Sound</span>
      <span className="play-menu-seg">
        {[false, true].map((on) => (
          <button
            key={String(on)}
            type="button"
            className={!off === on ? "toggle-on" : undefined}
            aria-pressed={!off === on}
            onClick={() => {
              setMuted(!on);
              setOff(!on);
              if (on) wakeAudio();
            }}
          >
            {on ? words.on : words.off}
          </button>
        ))}
      </span>
    </div>
  );
}

// The result card's pieces drawn again only when what they show changes -
// the game is copied whole on every move, so they'd otherwise be rebuilt
// many times a second on a busy table.
const tilesKey = (ts: Tile[]) => ts.map(tileKey).join();
const meldsKey = (ms: GameMeld[]) =>
  ms.map((m) => `${m.kind}${m.concealed ? "c" : ""}${tilesKey(m.tiles)}${m.claimed ? tileKey(m.claimed) : ""}`).join("|");
const Melds = memo(MeldsView, (a, b) => a.hideConcealed === b.hideConcealed && a.inRow === b.inRow && meldsKey(a.melds) === meldsKey(b.melds) && String(a.calledFrom) === String(b.calledFrom));
const Flowers = memo(FlowersView, (a, b) => a.flowers.map((f) => f.kind + f.rank).join() === b.flowers.map((f) => f.kind + f.rank).join());
const RevealedHand = memo(
  RevealedHandView,
  (a, b) =>
    a.topple === b.topple && a.order === b.order && tilesKey(a.tiles) === tilesKey(b.tiles) && (a.winningTile ? tileKey(a.winningTile) : "") === (b.winningTile ? tileKey(b.winningTile) : "")
);

// The turn timer as a light bar around the compass's rim, from the top and
// clockwise: full when the clock starts, gone when it runs out. One animation
// set to where the clock's end puts it, so it always agrees with the number in
// the middle (a CSS animation only starts when it's first painted, and ran
// behind) - in small steps, not every frame: online it runs all game, and
// redrawing it at the screen's rate kept a phone's GPU busy (and hot). Red for
// the last stretch.
interface Countdown {
  total: number; // seconds
  endsAt: number; // ms
}

const COUNTDOWN_SHORT = 0.3;
const COUNTDOWN_STEPS_PER_S = 24;

function CountdownRing({ total, endsAt }: Countdown) {
  const bar = useRef<SVGPathElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ms = total * 1000;
    const left = Math.min(1, Math.max(0, (endsAt - Date.now()) / ms));
    el.classList.toggle("is-short", left < COUNTDOWN_SHORT);
    if (left <= 0 || !el.animate) {
      el.style.strokeDashoffset = String(left - 1);
      return;
    }
    const run = el.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }], {
      duration: ms,
      easing: `steps(${Math.max(1, Math.round(total * COUNTDOWN_STEPS_PER_S))})`,
      fill: "forwards",
    });
    run.currentTime = ms * (1 - left);
    const short = window.setTimeout(() => el.classList.add("is-short"), endsAt - ms * COUNTDOWN_SHORT - Date.now());
    return () => {
      run.cancel();
      window.clearTimeout(short);
    };
  }, [total, endsAt]);
  return (
    <svg className="play-countdown" viewBox="0 0 36 36">
      <path className="play-countdown-track" d={RIM} pathLength={1} />
      <path ref={bar} className="play-countdown-bar" d={RIM} pathLength={1} />
    </svg>
  );
}

// The compass's rounded edge, from the middle of its top edge clockwise.
const RIM = "M18 1H27A8 8 0 0 1 35 9V27A8 8 0 0 1 27 35H9A8 8 0 0 1 1 27V9A8 8 0 0 1 9 1Z";

// The seconds left in the compass's middle, kept here so the clock ticking
// draws only this number again - not the whole table, once a second all game
// online. Wakes once each time the number changes.
interface Clock {
  endsAt: number; // ms
  cap: number; // seconds: never shows more than this
}

function ClockNumber({ endsAt, cap }: Clock) {
  const secondsAt = () => Math.max(0, Math.min(cap, Math.ceil((endsAt - Date.now()) / 1000)));
  const [seconds, setSeconds] = useState(secondsAt);
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const now = secondsAt();
      setSeconds(now);
      if (now <= 0) return;
      // Until the number next drops (a little after, so it has).
      const ms = endsAt - Date.now() - (now - 1) * 1000;
      id = window.setTimeout(tick, Math.max(16, ms + 5));
    };
    tick();
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt, cap]);
  return <>{String(seconds).padStart(2, "0")}</>;
}

// The compass: a bar by each seat's edge, the one to act's lit gold, and a
// number in the middle: the seconds left while a clock runs, else `idle`
// (the tiles left). (Each seat's wind is on its card.)
function Compass({ active, clock, idle, countdown }: { active: number | null; clock: Clock | null; idle: string; countdown: Countdown | null }) {
  return (
    <div className="play-compass" aria-hidden="true">
      {countdown && <CountdownRing key={countdown.endsAt} {...countdown} />}
      {SIDES.map((side, seat) => (
        <span key={side} className={`play-compass-q play-compass-${side}${active === seat ? " is-active" : ""}`}>
          <span className="play-compass-lit" />
        </span>
      ))}
      <span className="play-compass-center">{clock ? <ClockNumber key={clock.endsAt} {...clock} /> : idle}</span>
    </div>
  );
}

// Signed, as a bubble shows what a seat got or paid: +15, −5.
const signed = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;

// A call or a bonus, over the seat that made it - and with a bonus, what
// every other seat it touches pays (or gets) over theirs, at the same time.
// Seat -1: no one made it (the jackpot's share on a draw) - just the payments.
function CallBurst({ seat, label, deltas }: { seat: number; label: string; deltas?: number[] }) {
  return (
    <>
      {seat >= 0 && (
        <span key={`${seat}${label}`} className={`play-burst at-${SIDES[seat]}${label.length > 1 ? " is-long" : ""}`} aria-live="polite">
          {label}
        </span>
      )}
      {deltas?.map((d, i) =>
        i === seat || !d ? null : (
          <span key={i} className={`play-burst is-long is-pay at-${SIDES[i]}${d < 0 ? " is-minus" : ""}`}>
            {signed(d)}
          </span>
        )
      )}
    </>
  );
}

// `census`: every tile counted (this device's own game; online the server checks).
// `unseen`: what to count, and `note` what those counts are of.
function TileTracker({ game, onClose, census, unseen, note }: { game: GameState; onClose: () => void; census: boolean; unseen: Map<string, number>; note: string }) {
  return (
    <div className="play-sheet-backdrop" onClick={onClose}>
      <div className="play-sheet play-tracker" role="dialog" aria-label="Tile tracker" onClick={(e) => e.stopPropagation()}>
        <div className="play-sheet-head">
          <h2>記牌器</h2>
          <span>{note}</span>
          <button type="button" className="play-sheet-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="play-tracker-grid">
          {allTileKinds().map((t) => {
            const left = Math.max(0, unseen.get(tileKey(t)) ?? 0);
            return (
              <span key={tileKey(t)} className={left === 0 ? "play-tracker-cell is-gone" : "play-tracker-cell"}>
                <TileGlyphSpan tile={t} />
                <span className="play-tracker-count">{left}</span>
              </span>
            );
          })}
        </div>
        {census && <TileCensusLine game={game} />}
      </div>
    </div>
  );
}

// A census key as a player reads it: 西, 3筒, 菊3.
const censusName = (k: string) => {
  const kind = allTileKinds().find((t) => tileKey(t) === k);
  if (kind) return kind.suit === "z" ? "東南西北中發白"[kind.rank - 1] : `${kind.rank}${{ m: "萬", t: "筒", b: "條" }[kind.suit as "m" | "t" | "b"]}`;
  const m = k.match(/^(flower|season)(\d)$/);
  return m ? `${m[1] === "flower" ? ["梅", "蘭", "菊", "竹"][Number(m[2]) - 1] : ["春", "夏", "秋", "冬"][Number(m[2]) - 1]}${m[2]}` : k;
};

// Which tile kinds aren't all there (see tileCensus) - nothing, when all
// 144 are: that's the game working, not news for the players.
function TileCensusLine({ game }: { game: GameState }) {
  const c = tileCensus(game);
  if (c.total === c.expected && c.off.length === 0) return null;
  return <p className="play-tracker-census is-off">{`⚠ ${c.total} of ${c.expected} tiles: ${c.off.map((o) => `${censusName(o.tile)} ×${o.count} (should be ${o.expected})`).join(", ")}`}</p>;
}

// Who you play against: a ready-made table, or a bot per seat from the
// whole roster. Changes take effect from the next move.
function OpponentsSheet({
  opponents,
  learned,
  onChange,
  random,
  onRandom,
  onClose,
}: {
  opponents: string[];
  // A new random line-up each new game (rather than these, kept).
  random: boolean;
  // The personalities a learned model can play, once it has loaded.
  learned: string[] | null;
  onChange: (ids: string[]) => void;
  onRandom: () => void;
  onClose: () => void;
}) {
  const choices = [...BOT_PROFILES, ...(learned ?? []).filter((st) => BOT_PROFILES.some((p) => p.id === st)).map(learnedProfile)];
  return (
    <div className="play-sheet-backdrop" onClick={onClose}>
      <div className="play-sheet play-opponents" role="dialog" aria-label="Opponents" onClick={(e) => e.stopPropagation()}>
        <div className="play-sheet-head">
          <h2>對手 Opponents</h2>
          <span>Pick a table, or a bot for each seat</span>
          <button type="button" className="play-sheet-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="play-presets">
          <button type="button" className={random ? "toggle-on" : undefined} aria-pressed={random} onClick={onRandom} title="Three different bots, new each game">
            Random
          </button>
          {PRESETS.map((p) => {
            const on = !random && p.bots.every((id, i) => opponents[i] === id);
            return (
              <button key={p.label} type="button" className={on ? "toggle-on" : undefined} aria-pressed={on} onClick={() => onChange([...p.bots])}>
                {p.label}
              </button>
            );
          })}
        </div>
        {[1, 2, 3].map((seat) => {
          const current = botById(opponents[seat - 1]);
          const mystery = !!mysteryStyle(current);
          return (
            <div key={seat} className="play-opponent-row">
              <span className="play-opponent-seat">{SEAT_LABELS[seat]}</span>
              <div className="play-opponent-chips">
                {choices.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={[!mystery && p.id === current.id && "toggle-on", learnedStyle(p) && "is-learned"].filter(Boolean).join(" ") || undefined}
                    aria-pressed={!mystery && p.id === current.id}
                    title={englishName(p)}
                    aria-label={`${SEAT_LABELS[seat]}: ${englishName(p)}`}
                    onClick={() => onChange(opponents.map((id, i) => (i === seat - 1 ? p.id : id)))}
                  >
                    {shortName(p)}
                  </button>
                ))}
                <button
                  type="button"
                  className={mystery ? "toggle-on" : undefined}
                  aria-pressed={mystery}
                  title="Mystery"
                  aria-label={`${SEAT_LABELS[seat]}: a mystery bot`}
                  onClick={() => onChange(opponents.map((id, i) => (i === seat - 1 ? newMystery() : id)))}
                >
                  神秘?
                </button>
              </div>
              <span className="play-opponent-blurb">
                <b>{englishName(current)}</b> {current.blurb}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- The table ------------------------------------------------------------

// Playing at an online table: what the server sent, and how to answer it.
const OBSERVE_MODES: { mode: ObserveMode; zh: string; en: string }[] = [
  { mode: "pov", zh: "一家", en: "One seat" },
  { mode: "corner", zh: "斜角", en: "Corner" },
  { mode: "god", zh: "全知", en: "All hands" },
];

// An observer's choice of view: from one seat, from the corner between two, or
// every hand open - and whose seat is at the bottom.
function ObservePicker({ observe, names, winds, onOpen }: { observe: NonNullable<OnlinePlay["observe"]>; names: string[]; winds: string[]; onOpen: () => void }) {
  const { mode, seat, set, open, setOpen } = observe;
  // It's over the table: a tap anywhere else, or Esc, puts it away.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".play-observe, .play-observe-toggle")) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);
  return (
    <>
      <button type="button" className={`play-icon-button play-observe-toggle${open ? " is-on" : ""}`} onClick={() => {
        if (!open) onOpen();
        setOpen(!open);
      }} aria-label="Change your view" aria-expanded={open} title="觀戰 - change your view">
        🎥
      </button>
      {open && (
        <div className="play-observe" role="menu">
          <div className="play-observe-row">
            {OBSERVE_MODES.map((m) => (
              <button key={m.mode} type="button" role="menuitemradio" aria-checked={mode === m.mode} className={mode === m.mode ? "is-on" : undefined} onClick={() => set({ mode: m.mode, seat })}>
                <b>{m.zh}</b> {m.en}
              </button>
            ))}
          </div>
          <div className="play-observe-row">
            {names.map((name, i) => {
              const next = (i + 1) % 4;
              return (
                <button key={i} type="button" role="menuitemradio" aria-checked={seat === i} className={seat === i ? "is-on" : undefined} onClick={() => set({ mode, seat: i })}>
                  {mode === "corner" ? (
                    <>
                      <b>{winds[i]}{winds[next]}</b> {name} + {names[next]}
                    </>
                  ) : (
                    <>
                      <b>{winds[i]}</b> {name}
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {mode === "corner" && <p className="play-observe-hint">Drag the table to move the camera · double-tap to reset</p>}
        </div>
      )}
    </>
  );
}

// A seat's name at the table: a bot's in English (it's "街坊 Casual" in full).
const seatName = (info: TableState["seats"][number]) => (!info ? "?" : info.kind === "bot" ? info.name.split(" ").slice(1).join(" ") || info.name : info.name);

export interface OnlinePlay {
  table: TableState;
  // The last quick reaction someone at the table sent (a new id each time).
  reaction: { seat: number; r: Reaction; id: number } | null;
  // The table's record, as the server keeps it (null until it's arrived).
  scores: ScoreGame | null;
  // The message's rid, or false if it couldn't go (not connected).
  send: (msg: Exclude<TableClientMessage, { t: "hello" }>) => string | false;
  // The last thing the table turned down (a new id each time): the rid of
  // the message, when it says.
  refused: { rid?: string; id: number } | null;
  host: boolean;
  voice: OnlineVoice;
  chat: OnlineChat;
  // Watching, let see every hand by the host: the view chosen.
  observe?: Observe & { set: (o: Observe) => void; open: boolean; setOpen: (open: boolean) => void };
}

// The table's walkie-talkie (lib/tableVoice.ts).
export interface OnlineVoice extends VoiceView {
  press: () => void;
  release: () => void;
  toggleMute: (id: string) => void;
}

type WireMove = Extract<TableClientMessage, { t: "move" }>["move"];
type WireClaim = Extract<TableClientMessage, { t: "claim" }>["claim"];
type WireTiles = Extract<TableClientMessage, { t: "give" }>["tiles"];

// `fresh`: start a new game (keeping the settings) instead of the saved one.
// The others' standing tiles: each this many of the wall's em along its row.
const EDGE_PITCH = 0.72;
// A side wall's tiles, as a share of a meld's (--play-wall over --play-tile).
const SIDE_WALL = 0.72;

// A side player's standing tiles, sized to the room along the wall: as
// long as a 15-tile hand and the drawn tile's slot (a tile short of a full
// hand's - the wall sits half a tile low, its far end clear of the table's
// edge, its near end where a full one's is: see layout.ts), however many
// are left standing - so grown into the room their melds leave, never past
// a meld's size. Steps up only on a call, as everything along that edge
// moves then anyway.
function sideWallGrow(melds: number): number {
  const length = (standing: number) => (standing + 2) * EDGE_PITCH + 0.5;
  return Math.min(1 / SIDE_WALL, length(15) / length(Math.max(0, 16 - 3 * melds)));
}

// The bonuses in `all` not among those `seen` (as bonusKey has them) - by
// who, what and how much, not by count: a 嗌錯 can take the place of the
// flower its call earned.
const bonusKey = (b: TableBonus) => JSON.stringify([b.seat, b.name, b.deltas]);
function newBonuses(all: TableBonus[], seen: string[]): TableBonus[] {
  const left = [...seen];
  return all.filter((b) => {
    const i = left.indexOf(bonusKey(b));
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
}

// Whether a hand is past its deal: a discard made or a meld laid, the swap
// under way (a give made, a take, a later round) - or done with, in a hand
// that swaps.
function pastDeal(g: GameState, swaps: boolean): boolean {
  if (g.phase.kind === "over" || g.discardsMade > 0 || g.players.some((p) => p.melds.length > 0)) return true;
  if (g.phase.kind === "swap") return g.phase.round > 1 || g.phase.stage !== "give" || g.phase.piles.some(Boolean);
  return swaps;
}

// A JP win's limit, by its 基本点 (2000 滿貫 ... 8000 役滿), as Hong Kong
// players write them (traditional characters, no kana).
function limitName(points: number): string {
  const yakuman = Math.floor(points / 8000);
  if (yakuman >= 2) return `${["", "", "雙", "三", "四", "五", "六"][Math.min(yakuman, 6)]}倍役滿`;
  return points >= 8000 ? "役滿" : points >= 6000 ? "三倍滿" : points >= 4000 ? "倍滿" : points >= 3000 ? "跳滿" : "滿貫";
}

// JP's abortive draws, by their names (kanji), with the English beside them.
const ABORTIVE_EN: Record<string, string> = {
  九種九牌: "Nine terminals",
  四風連打: "Four same winds",
  四家立直: "Four riichi",
  四開槓: "Four kongs",
  三家和: "Triple ron",
};
const placeLabel = (place: number) => ["1st", "2nd", "3rd", "4th"][place - 1] ?? `${place}th`;

// A win's patterns and total. A 嚦咕雙食 hand reads two ways and scores
// both: each reading its own list with its own subtotal, under an "and",
// so what's in both (底, 叮, 自摸...) is seen to belong to each reading.
// `limit`: the style's ceiling, named on the total when the hand hit it (HK's
// 爆棚 - its 番 lines can add up past it); JP names its own under the list.
function ResultPatterns({ score, unit, limit, lit }: { score: ScoreView; unit: string; limit?: string; lit?: Set<string> }) {
  const capped = score.limit && score.fu === undefined && limit ? ` · ${limit}` : "";
  const split = score.second;
  const readings = split ? [score.patterns.slice(0, split), score.patterns.slice(split)] : [score.patterns];
  const sum = (ps: ScoreView["patterns"]) => ps.reduce((n, p) => n + p.tai, 0);
  return (
    <>
      {readings.map((ps, r) => (
        <Fragment key={r}>
          {r > 0 && <p className="play-result-and">and · 嚦咕雙食 - the same tiles also read as an ordinary hand; both readings score</p>}
          <ul className="play-result-patterns">
            {ps.map(({ id, name, tai }, i) => (
              <li key={`${i}-${id}`} className={lit?.has(id) ? "is-pointed" : undefined}>
                <span>{name}</span>
                <span>{tai}</span>
              </li>
            ))}
            {split ? (
              <li className="play-result-subtotal">
                <span>{r === 0 ? "This reading" : "That reading"}</span>
                <span>{sum(ps)}</span>
              </li>
            ) : (
              <li className="play-result-total">
                <span>Total</span>
                <span>
                  {score.total} {unit}
                  {capped}
                </span>
              </li>
            )}
          </ul>
        </Fragment>
      ))}
      {split ? (
        <ul className="play-result-patterns is-total">
          <li className="play-result-total">
            <span>Total (both readings)</span>
            <span>
              {score.total} {unit}
              {capped}
            </span>
          </li>
        </ul>
      ) : null}
    </>
  );
}

// `quick`: that new game is dealt at once, with the rules as they were last
// set (or the defaults), rather than opening on the 開局 setup page.
export function PlayPanel({
  onExit: leaveTable,
  online,
  fresh,
  quick,
  lesson,
}: {
  onExit: () => void;
  online?: OnlinePlay;
  fresh?: boolean;
  quick?: boolean;
  /** 入門: a lesson's table - dealt as it's laid out, never saved, the coach saying what to do. */
  lesson?: LessonPlay;
}) {
  const menuWords = useWords(PLAY_MENU_WORDS);
  // The status bar in the table's dark room while it's up.
  useEffect(() => holdStatusBar(STATUS_TABLE), []);
  const saved = useMemo(loadSaved, []);
  // A quick start deals a new game at once: the one in progress is kept aside
  // first (留局 - see keepCurrent), not ended.
  useState(() => fresh && quick && !online && keepCurrent());
  // A save waiting its moment (see SAVE_DELAY_MS), and whether the last one failed.
  const pendingSave = useRef<(() => void) | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  // Leaving: the game saved first, for Play's home to show as it is.
  const onExit = () => {
    pendingSave.current?.();
    leaveTable();
  };
  // (A lesson deals its own table, and the game kept here stays as it is.)
  const resume = fresh || lesson ? null : saved;
  // A fresh table deals its first hand with the table's own rules - 截胡 or
  // 一炮多響, and which rounds swap (a 東 round that swaps swaps from the
  // first deal; dealt without them, it didn't).
  const [localGame, setGame] = useState<GameState>(
    () =>
      // (A free lesson's hand is a new one each time.)
      (lesson ? dealLesson(lesson.lesson.rig, lesson.lesson.free ? 1 + Math.floor(Math.random() * 1e9) : 1) : null) ??
      resume?.game ??
      newGame({
        multiWin: saved?.multiWinSet ? (saved.multiWin ?? true) : true,
        noFanXue: saved?.fanXue === false,
        noBaoZimo: saved?.baoZimo === false,
        noSecondChance: saved?.secondChance === false,
        swapRules: saved?.swapRules ?? saved?.game?.swapRules ?? DEFAULT_SWAP_RULES,
        fun: saved?.fun ?? undefined,
        ...newStyleOpts(saved),
      })
  );
  const [localTotals, setTotals] = useState<number[]>(() => resume?.totals ?? [0, 0, 0, 0]);
  // Online: this seat's view, turned so you're at seat 0.
  const net = useMemo(() => (online?.table.view ? seatState(online.table.view) : null), [online?.table]);
  const game = net?.game ?? localGame;
  // 入門: the lesson's steps for what the learner already plays, and the one
  // up now - its moment come (stepReady), or the table playing on to it.
  const lessonSteps = useMemo(() => (lesson ? stepsFor(lesson.lesson, lesson.bg) : []), [lesson]);
  // A laid-out lesson: its bots throw what they draw and never call. (A free one plays Play's own bots.)
  const scripted = !!lesson && !lesson.lesson.free;
  const [stepIx, setStepIx] = useState(0);
  const step: Step | undefined = lesson ? lessonSteps[stepIx] : undefined;
  const stepUp = !!step && stepReady(step, game);
  // (Reading, a quiz or Finish: the table waits.)
  const lessonHold = stepUp && holdsTable(step!);
  // Why the last tap wasn't the one - till the next step.
  const [coachWhy, setCoachWhy] = useState<string | null>(null);
  const [quizPick, setQuizPick] = useState<number | null>(null);
  // A pick step's taps so far, and whether that's all it wants.
  const [picked, setPicked] = useState<PickTarget[]>([]);
  const [pickDone, setPickDone] = useState(false);
  // A step's "Why?" opened.
  const [coachMore, setCoachMore] = useState(false);
  // Wrong tries on this step: enough, and the table shows the answer.
  const [misses, setMisses] = useState(0);
  const nextStep = () => {
    setStepIx((i) => i + 1);
    setMisses(0);
    setCoachWhy(null);
    setQuizPick(null);
    setPicked([]);
    setPickDone(false);
    setCoachMore(false);
  };
  const lit = useMemo(() => litKinds(step, game), [step, game]);
  // What the table shows for the step (rings, 現物, waits, lit result lines).
  const cue = useMemo(() => (lesson ? cueFor(step, game) : null), [lesson, step, game]);
  // (The coach sits over 西's card: it steps down below it when the step rings that card, or a name card is to be tapped -
  // but not when it also rings a tile in 西's pond: that ring and the claim's own tile say who, and a lower coach would cover them.)
  const coachLow = !!cue?.seats?.includes(2) && !cue.ring?.some((r) => r.startsWith("pond:2:"));
  const coachLowPick = step?.act.kind === "pick" && step.act.on === "seat";
  // A pick step waiting on a tap - and on what.
  const pickOn = lesson && stepUp && step?.act.kind === "pick" && !pickDone ? step.act.on : null;
  // (A refusal while the step is up counts as a miss if it's a wrong try at what the step asks - see countsAsMiss.)
  const refuse = (why: string, kind: "move" | "pick" | "again" = "move") => {
    setCoachWhy(why);
    if (stepUp && countsAsMiss(step, kind)) setMisses((m) => m + 1);
  };
  const tryPick = (t: PickTarget) => {
    if (!lesson) return;
    const r = gatePick(step, t, picked, lesson.bg);
    if (!r.ok) {
      // (Tapping one already picked again isn't a wrong answer.)
      refuse(r.why, r.again ? "again" : "pick");
      return;
    }
    setCoachWhy(null);
    setPicked((p) => [...p, t]);
    if (r.done) setPickDone(true);
  };
  const pickedSeats = picked.flatMap((p) => (p.on === "seat" ? [p.seat] : []));
  // (A hand played out: its end brings the next step.)
  const playedOut = step?.act.kind === "play" && game.phase.kind === "over";
  // (A refusal stays only till the table moves.)
  useEffect(() => setCoachWhy(null), [game]);
  useEffect(() => {
    if (playedOut) nextStep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playedOut]);
  // (On the result card the coach sits under the score: brought into view as each step comes up.)
  const [resultCoachAt, setResultCoachAt] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    resultCoachAt?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [resultCoachAt, stepIx]);
  // A step's quiz and Next - on the coach panel, or the result card once the hand's over.
  const showMore = !!step?.more && (step.act.kind !== "pick" || pickDone);
  const showNext = !!step && (step.act.kind === "next" || (step.act.kind === "pick" && pickDone) || (step.act.kind === "quiz" && quizPick !== null && step.act.options[quizPick].right));
  // (A quiz's options in their shown order - shuffled, so the right one isn't always first.)
  const quiz = step?.act.kind === "quiz" ? step.act : null;
  const quizShown = quiz && step ? quizOrder(quiz.options, quizKey(step)).map((i) => ({ o: quiz.options[i], i })) : [];
  // (On the result card, Next is the card's own big button - not a second one here.)
  const coachAnswersFor = (ownNext: boolean) =>
    lesson && step ? (
      <>
        {step.act.kind === "quiz" && (
          <div className="play-coach-quiz">
            {quizShown.map(({ o, i }) => (
              <button key={i} type="button" className={`play-coach-option${quizPick === i ? (o.right ? " is-right" : " is-wrong") : reveal?.option === i ? " is-revealed" : ""}`} onClick={() => {
                  if (!o.right && quizPick !== i) setMisses((m) => m + 1);
                  setQuizPick(i);
                }}>
                {o.tiles && (
                  <span className="play-coach-option-tiles">
                    {lessonTiles(o.tiles).map((t, j) => (
                      <TileGlyphSpan key={j} tile={t} />
                    ))}
                  </span>
                )}
                {o.label && <span>{o.label}</span>}
              </button>
            ))}
          </div>
        )}
        {step.act.kind === "quiz" && quizPick !== null && <p className={`play-coach-why${step.act.options[quizPick].right ? " is-right" : ""}`}>{coachSay(step.act.options[quizPick].why, lesson.bg)}</p>}
        {step.act.kind === "pick" && pickDone && <p className="play-coach-why is-right">{coachSay(step.act.right, lesson.bg)}</p>}
        {/* (The rest of what a step could say, for who wants it - once a pick's done.) */}
        {showMore && coachMore && step.more && <p className="play-coach-more">{coachSay(step.more, lesson.bg)}</p>}
        {(showMore || (ownNext && showNext) || (ownNext && step.act.kind === "finish")) && (
          <div className="play-coach-row">
            {showMore && (
              <button type="button" className="play-coach-more-chip" onClick={() => setCoachMore((o) => !o)}>
                {coachMore ? "Less" : "Why?"}
              </button>
            )}
            {ownNext && showNext && (
              <button type="button" className="play-coach-next" onClick={nextStep}>
                Next ›
              </button>
            )}
            {/* (A lesson's end, beside Why? - on the result card it's the card's own buttons.) */}
            {ownNext && step.act.kind === "finish" && lessonEndFor(true)}
          </div>
        )}
      </>
    ) : null;
  // A lesson's end: on to the next lesson (or done, after the last), or deal this one again.
  // (In the coach panel, its own small buttons; on the result card, the card's.)
  const lessonEndFor = (inCoach: boolean) => lesson && (
    <>
      <button type="button" className={inCoach ? "play-coach-more-chip" : "play-view-table"} onClick={() => lesson.onDone("again")}>
        {lesson.lesson.free ? "Deal another" : "Again"}
      </button>
      <button type="button" className={inCoach ? "play-coach-next" : "play-next"} onClick={() => lesson.onDone(lesson.next ? "next" : undefined)}>
        {lesson.next ? `Next: ${lesson.next.zh} ›` : "Done ✓"}
      </button>
    </>
  );
  // The style's unit after a number (番, or another style's own).
  const unit = STYLE_LABEL[gameStyle(game)].unit;
  // What a declaration of ready is called: 叮, or JP's 立直 (riichiRules).
  const riichiWord = playFeatures(game).riichiRules ? "立直" : "叮";
  // What bot talk may call one: "" where the table has no riichi at all (HK).
  const tableDing = playFeatures(game).riichi ? riichiWord : "";
  // A JP table's words for its calls and chips (English); elsewhere as they are.
  // フリテン (JP) in place of 過水.
  const furitenBar = playFeatures(game).passedWinBar === "furiten";
  const totals = online && net ? [0, 1, 2, 3].map((i) => online.table.totals[net.toTable(i)]) : localTotals;
  // Online, someone watching sits in seat 0's place but has no hand to play.
  const seated = !online || online.table.you !== null;
  // An observer's view of the table, and whether the bottom seat's tiles are theirs to see.
  const watch = online?.observe ?? null;
  const corner = watch?.mode === "corner";
  // (Watching too: anyone at the table can talk.)
  const canTalk = !!online;
  const handSeen = seated || !!watch;
  // How to move the corner camera, shown until this phone has.
  const [dragHint, setDragHint] = useState(() => !cornerDragged());
  const cameraMoved = () => {
    setDragHint(false);
    noteCornerDragged();
  };
  // Online, whether the table is waiting on you (it isn't once you've
  // answered, or while it's playing for you).
  const waitedOn = !online || (online.table.you !== null && online.table.waitingOn.includes(online.table.you));
  // Online, the hand this table opened in, if it was already past its deal
  // then: a reload mid-swap (no discard all the while) doesn't deal it again
  // - its dice, its bonuses. Opened at a deal's very start, it's dealt as ever.
  const joinedHand = useRef(online && pastDeal(game, !!playFeatures(game).swap && !!online.table.settings.swapRules?.winds.includes(game.roundWind)) ? online.table.hand : null);
  // A deal just begun - and seen beginning.
  const dealFresh = game.discardsMade === 0 && !(online && joinedHand.current === online.table.hand);
  // Something the table says or shows a moment on (a bot's line, a burst,
  // 獎池): `later`, not a bare timeout, so it's dropped when the table's left
  // or a new game starts - and never heard on Play's home, or said by the
  // last game's line-up in the next.
  const pendingSays = useRef(new Set<number>());
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      pendingSays.current.delete(id);
      fn();
    }, ms);
    pendingSays.current.add(id);
  };
  const dropPendingSays = () => {
    pendingSays.current.forEach((id) => window.clearTimeout(id));
    pendingSays.current.clear();
  };
  useEffect(() => dropPendingSays, []);
  // When this table opened: anything the table said before then (a reaction, a refusal) is old news.
  const openedAt = useRef(Date.now());
  // (A lesson: no advisor's hint, no clock - the coach lights the tiles.)
  const [hint, setHint] = useState(() => (lesson ? !!lesson.lesson.free : (saved?.hint ?? false)));
  const [timer, setTimer] = useState<TimerSetting>(() => (lesson ? 0 : (saved?.timer ?? 0)));
  // One-tap discard: a single tap throws the tile (off: tap to lift, tap again).
  const [oneTap, setOneTap] = useState(() => !lesson && (saved?.oneTap ?? false));
  // 聽 Waits: when you're ready - or a tile lifted to throw would leave you
  // ready - what you'd wait on, and what each would be worth.
  const [showWaits, setShowWaits] = useState(() => (lesson ? !!lesson.lesson.free : (saved?.waits ?? true)));
  // (A lesson shows your waits on a free hand, or where a step's cue asks.)
  const waitsOn = lesson ? (lesson.lesson.free ? showWaits : !!cue?.waits) : showWaits;
  // 見牌 Seen copies: a tile held a moment greys every other tile
  // in the ponds - its copies already out stand out.
  const [seenCopies, setSeenCopies] = useState(() => saved?.seenCopies ?? true);
  // 叮 marks: where each 叮 fell in every pond - a bar in its declarer's
  // colour on the seam, or the tiles since on a new row (as a table does).
  const [dingMarks, setDingMarks] = useState<DingMarks>(() => (saved?.dingMarks === "off" || saved?.dingMarks === "bar" ? saved.dingMarks : "row"));
  // 排序 Sort order: the suits' order in your hand (萬 筒 索 字 as usual). A
  // tap on a suit moves it one earlier - the first, round to the end.
  const [sortOrder, setSortOrder] = useState(() => (isSuitOrder(saved?.sortOrder) ? saved.sortOrder : DEFAULT_SUIT_ORDER));
  const SUIT_NAMES: Record<string, string> = { m: "萬", t: "筒", b: "索", z: "字" };
  const sortOrderChips = (
    <span className="play-menu-seg play-sort-order" role="group" aria-label="Suit order">
      {[...sortOrder].map((s, i) => (
        <button
          key={s}
          type="button"
          aria-label={i === 0 ? `${SUIT_NAMES[s]} to the end` : `${SUIT_NAMES[s]} earlier`}
          onClick={() => setSortOrder((o) => (i === 0 ? o.slice(1) + o[0] : o.slice(0, i - 1) + o[i] + o[i - 1] + o.slice(i + 1)))}
        >
          {SUIT_NAMES[s]}
        </button>
      ))}
    </span>
  );
  // 開局: a new game's rules, set before it's dealt (the menu during a game
  // keeps only what you'd change as you play). Opened for a new game - from
  // Play's home, or New game in the menu. Nothing set there touches the game
  // in progress till 開局 Start (Back puts it all back).
  const [setupOpen, setSetupOpen] = useState(() => !!fresh && !online && !quick && !lesson);
  // 一炮多響: a table setting, kept on the game itself so it carries hand to hand.
  // A new game has it on unless you've picked it since that became the
  // default (an off from before then isn't kept); a game resumed keeps its own.
  const [multiWinSet, setMultiWinSet] = useState(() => !!saved?.multiWinSet);
  const [multiWin, setMultiWin] = useState(() => (resume ? (saved?.multiWin ?? resume.game.multiWin ?? true) : saved?.multiWinSet ? (saved.multiWin ?? true) : true));
  // 反雪 (on unless turned off): on the game too.
  const [fanXue, setFanXue] = useState(() => saved?.fanXue ?? !saved?.game?.noFanXue);
  useEffect(() => {
    if (!online && !setupOpen && !game.noFanXue !== fanXue) setGame((g) => ({ ...g, ...(fanXue ? { noFanXue: undefined } : { noFanXue: true }) }));
  }, [game, fanXue, online, setupOpen]);
  // 包自摸 (on unless turned off): on the game too.
  const [baoZimo, setBaoZimo] = useState(() => saved?.baoZimo ?? !saved?.game?.noBaoZimo);
  useEffect(() => {
    if (!online && !setupOpen && !game.noBaoZimo !== baoZimo) setGame((g) => ({ ...g, ...(baoZimo ? { noBaoZimo: undefined } : { noBaoZimo: true }) }));
  }, [game, baoZimo, online, setupOpen]);
  // A second chance (on unless turned off): on the game too.
  const [secondChanceOn, setSecondChanceOn] = useState(() => saved?.secondChance ?? !saved?.game?.noSecondChance);
  useEffect(() => {
    if (!online && !setupOpen && !game.noSecondChance !== secondChanceOn) setGame((g) => ({ ...g, ...(secondChanceOn ? { noSecondChance: undefined } : { noSecondChance: true }) }));
  }, [game, secondChanceOn, online, setupOpen]);
  // 神之手 Golden Hand (off unless picked): you dealt and drawn lucky (luck.ts).
  // A single-player table only; it comes in with a new game's deal.
  const [funLevel, setFunLevel] = useState<FunLevel | null>(() => saved?.fun ?? saved?.game?.fun?.level ?? null);
  // 偷睇: after your 叮, a finger on another seat's rack. Online the server
  // sends that seat's tiles only while it's held, and tells that player.
  const [peekingOn, setPeekingOn] = useState(() => saved?.peeking ?? true);
  const [peekHold, setPeekHold] = useState<{ side: PeekSide; at: number; closing?: boolean } | null>(null);
  const peekClosing = useRef(0);
  const [peekHint, setPeekHint] = useState(() => !hasPeeked());
  const canPeek = seated && !watch && (online ? online.table.settings.peeking !== false : peekingOn) && mayPeek(game, HUMAN, HUMAN + 1);
  const peekSeat = canPeek && peekHold && !peekHold.closing ? SIDES.indexOf(peekHold.side) : null;
  // A peek: your table turned round to look over their shoulder, its tiles
  // true to size (TableGL) - till it's turned back. (Seen from a corner, a
  // window instead.)
  const leanSide = canPeek && !corner && peekHold ? peekHold.side : null;
  const leaning = useRef(false);
  leaning.current = !!leanSide;
  // Who's peeking at you, by this screen's seats.
  const peekers = online && net ? (online.table.view?.peekedBy ?? []).map(net.toLocal) : [];
  const peekSent = useRef<number | null>(null);
  const peekLast = useRef<PeekView | null>(null);
  const peekKongs = useRef<Record<number, Tile[][]>>({});
  useEffect(() => {
    if (!online || !net || peekSent.current === peekSeat) return;
    peekSent.current = peekSeat;
    online.send({ t: "peek", seat: peekSeat === null ? null : net.toTable(peekSeat) });
  }, [online, net, peekSeat]);
  const onPeek = useCallback((side: PeekSide | null, at: number) => {
    window.clearTimeout(peekClosing.current);
    if (side) {
      setPeekHold({ side, at });
      setPeekHint(false);
      notePeeked();
    } else {
      // Let go: the tiles settle back into the rack, then they're gone.
      setPeekHold((h) => h && { ...h, closing: true });
      peekClosing.current = window.setTimeout(() => setPeekHold(null), leaning.current ? LEAN_CLOSE_MS : PEEK_CLOSE_MS);
    }
  }, []);
  // 獎池: each draw everyone puts this in the pot; a 自摸 takes it all. 0: off.
  const [jackpot, setJackpot] = useState(() => saved?.jackpot ?? 5); // (5 till you choose)
  // The style a new game plays - HKTW, HK…; its rules
  // are that style's 設定, read at the deal. The game in progress keeps its own.
  const [playStyle, setPlayStyle] = useState<MjStyle>(() => loadPlayStyle(saved?.style ?? saved?.game?.style));
  // Kept with the style they're for: a style switch reads its own 設定 in
  // the same render (no frame of the old style's rules under the new one).
  const [styleRulesOf, setStyleRulesOf] = useState(() => ({ style: playStyle, rules: loadStyleRules(playStyle) }));
  if (styleRulesOf.style !== playStyle) setStyleRulesOf({ style: playStyle, rules: loadStyleRules(playStyle) });
  const playStyleRules = styleRulesOf.style === playStyle ? styleRulesOf.rules : loadStyleRules(playStyle);
  const setPlayStyleRules = (rules: unknown) => setStyleRulesOf({ style: playStyle, rules });
  const [styleRulesOpen, setStyleRulesOpen] = useState(false);
  const newGameStyle = playStyle === DEFAULT_STYLE ? {} : { style: playStyle, styleRules: playStyleRules };
  // Each rule row (換牌, 叮's peeking, 神之手, 一炮多響, 反雪, 獎池) shows where the style plays it (反雪: HKTW's own 拉 money).
  const feats = playFeatures({ style: playStyle, styleRules: playStyleRules });
  const builtInMoney = engineFor(playStyle).builtIn;
  const moreRulesShown = feats.multiWin === undefined || builtInMoney || !!feats.kongBao || !!feats.tableBonuses;
  // What the game in progress pays at the table: a style's own money has no 獎池.
  // The game's own features (the setup's `feats` are for the next game).
  const gameFeats = playFeatures(game);
  const tableJackpot = gameFeats.tableBonuses ? jackpot : 0;
  useEffect(() => {
    // (A style that sets 一炮多響 by its rules keeps it.)
    if (!online && !setupOpen && playFeatures(game).multiWin === undefined && !!game.multiWin !== multiWin) setGame((g) => ({ ...g, multiWin }));
  }, [game, multiWin, online, setupOpen]);
  // 換牌's settings ride on the game like multiWin, from the next deal.
  const [swapRules, setSwapRules] = useState<SwapRules>(() => saved?.swapRules ?? saved?.game?.swapRules ?? DEFAULT_SWAP_RULES);
  useEffect(() => {
    if (!online && !setupOpen && playFeatures(game).swap && JSON.stringify(game.swapRules) !== JSON.stringify(swapRules)) setGame((g) => ({ ...g, swapRules }));
  }, [game, swapRules, online, setupOpen]);
  const [swapSheetOpen, setSwapSheetOpen] = useState(false);
  // Record my play (off by default): your decisions, kept in this browser for
  // training a learned bot that plays like you (lib/ml/recorder.ts).
  const [record, setRecord] = useState(() => saved?.record ?? false);
  const [recorded, setRecorded] = useState<number | null>(null);
  const handId = useRef(String(Date.now()));
  const [speed, setSpeed] = useState<Speed>(() => (saved?.speed && saved.speed in SPEEDS ? saved.speed : "normal"));
  // The dealer's dice, shown tumbling in at the start of each deal while
  // play waits (rolling); remembered per deal so a reload mid-hand doesn't
  // roll again.
  const [rolling, setRolling] = useState(false);
  // Which deal it is: the dice themselves here; online, the hand number
  // (every message brings a fresh copy of the game).
  const dealKey: unknown = online ? online.table.hand : game.dice;
  // 換牌's takes fly to rows by their takers' hands (flights, see below).
  const [flights, setFlights] = useState<Flight[]>([]);
  const swapFlying = flights.length > 0;
  const swapPhase = game.phase.kind === "swap" ? game.phase : null;
  // The rows just cleared: your row's tiles are still sliding down into
  // your hand (HAND_SLIDE_MS).
  const [swapJoining, setSwapJoining] = useState(false);
  // What the piles were last time, and your hand then.
  const pilesSeen = useRef<{
    phase: SwapPhase | null;
    hand: Tile[]; // yours (online, what you take shows only once it's in your hand)
  }>({ phase: null, hand: [] });
  // The swapping done - its last take and the dealer's first draw are one
  // move, here and online - but its last rows still out (or, for the one
  // render before they're placed, the swap just seen ending): the hand
  // waits for them to join their hands - the dealer's draw shown, and their
  // turn (and its timer) begun, only then.
  const swapSettling = !swapPhase && (swapFlying || swapJoining || pilesSeen.current.phase?.stage === "take");
  // And what that draw brought waits with it - bonus tiles set out (their
  // bursts, payments and words too) and a tile off the wall: till then the
  // table shows them as the swap left them.
  const swapEnd = useRef<{ flowers: BonusTile[][]; left: number } | null>(null);
  if (swapPhase) swapEnd.current = { flowers: game.players.map((p) => p.flowers), left: liveTilesLeft(game) };
  const settled = swapSettling ? swapEnd.current : null;
  const rolledFor = useRef<unknown>(null);
  // Before the screen's drawn, so a new deal never shows a frame of the
  // table (or a swap's buttons) before its dice. (A new game's first deal
  // waits for its setup page to close: thrown behind it, its roll was
  // half over - or all - by Start.)
  useLayoutEffect(() => {
    if (setupOpen || !game.dice || rolledFor.current === dealKey || !dealFresh || game.phase.kind === "over") return;
    rolledFor.current = dealKey;
    setRolling(true);
  }, [game, dealKey, dealFresh, setupOpen]);
  // A roll that pays (圍骰 / 蛇骰): into the totals once, as the dice
  // settle. The saved paid mark stops a reload paying again; the ref stops
  // a second run of this effect before that mark has landed.
  const paidFor = useRef<Dice | null>(null);
  useEffect(() => {
    const bonus = game.diceBonus;
    // Online the server pays it.
    if (online || rolling || !bonus || bonus.paid || paidFor.current === game.dice) return;
    paidFor.current = game.dice ?? null;
    setTotals((t) => t.map((v, i) => v + bonus.deltas[i]));
    setGame((g) => (g.diceBonus ? { ...g, diceBonus: { ...g.diceBonus, paid: true } } : g));
    showBurst(game.dealer, `${bonus.name} ${signed(bonus.deltas[game.dealer])}`, bonus.deltas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolling, game.diceBonus]);
  // Online the server pays it; the table shows it, once a deal, as the dice settle.
  const diceShownFor = useRef<unknown>(null);
  useEffect(() => {
    const bonus = game.diceBonus;
    if (!online || rolling || !bonus || diceShownFor.current === dealKey) return;
    diceShownFor.current = dealKey;
    // (Not on joining a hand already under way.)
    if (!dealFresh) return;
    showBurst(game.dealer, `${bonus.name} ${signed(bonus.deltas[game.dealer])}`, bonus.deltas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, rolling, game.diceBonus, dealKey]);
  // 補花: a bonus tile drawn in play (not those set out at the deal, nor
  // what was there when this table opened) - its player's burst, before
  // any bonus it earns. Here and online alike: everyone's bonus tiles are
  // in sight.
  const flowersSeen = useRef<{ deal: unknown; counts: number[] }>({ deal: undefined, counts: [] });
  useEffect(() => {
    if (swapSettling) return;
    const counts = game.players.map((p) => p.flowers.length);
    const was = flowersSeen.current;
    flowersSeen.current = { deal: dealKey, counts };
    if (was.deal !== dealKey) return;
    counts.forEach((n, seat) => n > (was.counts[seat] ?? n) && showBurst(seat, FLOWER_DRAW));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.players, dealKey, swapSettling]);
  // Table bonuses (flowers, 暗槓) paid as they're earned, the
  // same way: marked paid in the game, and the ref remembers what this
  // hand has paid in case a stale copy of the game comes back unmarked.
  const paidBonuses = useRef<{ hand: Dice | undefined; keys: Set<string> }>({ hand: undefined, keys: new Set() });
  useEffect(() => {
    if (online) return;
    if (paidBonuses.current.hand !== game.dice) paidBonuses.current = { hand: game.dice, keys: new Set() };
    const keys = paidBonuses.current.keys;
    const unpaid = (game.tableBonuses ?? []).filter((b) => !b.paid);
    if (rolling || swapSettling || !unpaid.length) return;
    setGame((g) => (g.tableBonuses ? { ...g, tableBonuses: g.tableBonuses.map((b) => ({ ...b, paid: true })) } : g));
    // Keyed by place in the list, which only grows during a hand.
    const all = game.tableBonuses ?? [];
    const due = unpaid.filter((b) => !keys.has(String(all.indexOf(b))));
    if (!due.length) return;
    for (const b of due) keys.add(String(all.indexOf(b)));
    setTotals((t) => t.map((v, i) => v + due.reduce((sum, b) => sum + b.deltas[i], 0)));
    const last = due[due.length - 1];
    showBurst(last.seat, `${last.name} ${signed(last.deltas[last.seat])}`, last.deltas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolling, swapSettling, game.tableBonuses]);
  // How long the roll shows - timed on its own, so a re-run of the effect
  // above (which skips a deal it has seen) can't leave it showing forever.
  // (The swap's time - see dealDiceMs - with what they mean said as they land.)
  const [diceSaid, setDiceSaid] = useState(false);
  useEffect(() => {
    if (!rolling) return;
    const factor = speed === "fast" ? 0.6 : 1;
    setDiceSaid(false);
    const said = window.setTimeout(() => setDiceSaid(true), DIE_SAY_MS * factor);
    const id = window.setTimeout(() => setRolling(false), dealDiceMs(factor));
    return () => {
      window.clearTimeout(said);
      window.clearTimeout(id);
    };
  }, [rolling, speed]);
  // Online the table doesn't wait for this phone's roll: the dice go as soon
  // as the first tile is thrown, so they never sit over tiles landing on the
  // felt (iPhone Safari drew those flat under the fading overlay).
  useEffect(() => {
    if (online && rolling && game.discardsMade > 0) setRolling(false);
  }, [online, rolling, game.discardsMade]);
  // The opponents: a new random line-up for each new game, unless a table or
  // a bot for each seat has been picked - then those, kept game to game.
  const [randomOpponents, setRandomOpponents] = useState(() => saved?.randomOpponents ?? true);
  const [opponents, setOpponents] = useState<string[]>(() =>
    fresh && randomOpponents
      ? randomLineup()
      : saved?.opponents?.length === 3 && saved.opponents.every(knownBot)
        ? // A new game, new mysteries.
          saved.opponents.map((id) => (fresh && id.startsWith(MYSTERY_PREFIX) ? newMystery() : id))
        : DEFAULT_OPPONENTS
  );
  const [opponentsOpen, setOpponentsOpen] = useState(false);
  // The setup's More: the rules hardly anyone changes (一炮多響, 反雪, 包自摸).
  const [moreRules, setMoreRules] = useState(false);
  // The game so far as a Scores-tab game: started with the game (its first
  // deal's dice and flowers in it), or - a game saved before this was kept -
  // carried over from the totals.
  const playerNames = (ids: string[]) => uniqueNames(["You", ...ids.map((id) => englishName(botById(id)))]);
  const [localLedger, setLedger] = useState<ScoreGame>(() => {
    if (resume?.ledger) return resume.ledger;
    if (resume) return carriedOver(playerNames(opponents), localGame.dealer, localTotals, undefined, localGame);
    const fresh = newPlayLedger(playerNames(opponents), localGame.dealer, undefined, undefined, localGame);
    return { ...fresh, events: playEvents(null, localGame, fresh.seats) };
  });
  // Every change to the game adds what it scored (a hand's end, a bonus, 投降) -
  // and, at a hand's end, the jackpot's share: into the pot on a draw, all of
  // it to a 自摸 (the record and the totals alike).
  const ledgerFrom = useRef(localGame);
  const [potNote, setPotNote] = useState<{ fed: number; pot: number } | { won: number; seat: number } | null>(null);
  useEffect(() => {
    const before = ledgerFrom.current;
    ledgerFrom.current = localGame;
    if (before === localGame) return;
    const was = replayCached(localLedger);
    // (A match already closed - opponents changed on its last card - starts no second one:
    // the deal only seats its first dealer.)
    const evs = playEvents(before, localGame, was.seats, Date.now(), { perDraw: tableJackpot, pot: was.pot }).map((e) =>
      e.t === "dealer" && e.newMatch && was.matchHands === 0 ? { t: "dealer" as const, at: e.at, seat: e.seat, streak: 0, resetRound: true } : e
    );
    if (evs.length) setLedger((l) => withEvents(l, evs));
    if (localGame.phase.kind !== "over" || before.phase.kind === "over") {
      if (localGame.phase.kind !== "over") setPotNote(null);
      return;
    }
    const r = localGame.phase.result;
    if (r.winner === null && tableJackpot > 0) {
      setTotals((t) => t.map((v) => v - tableJackpot));
      setPotNote({ fed: tableJackpot, pot: was.pot + tableJackpot * 4 });
      showBurst(-1, "", [0, 1, 2, 3].map(() => -tableJackpot));
    } else if (r.winner !== null && r.from === null && was.pot > 0 && !localGame.match) {
      // (A match's pot is its リーチ sticks: already in the hand's deltas.)
      const seat = r.winner;
      setTotals((t) => t.map((v, i) => (i === seat ? v + was.pot : v)));
      setPotNote({ won: was.pot, seat });
      // After its 自摸.
      const pot = was.pot;
      later(() => showBurst(seat, `獎池 ${signed(pot)}`), BURST_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localGame]);
  const potNow = online ? online.table.pot : replayCached(localLedger).pot;
  // Online the table keeps the pot: as it changes at a hand's end, the same
  // bubbles and note as here - in on a draw, all of it to a 自摸.
  const potSeen = useRef<number | null>(null);
  const onlinePot = online?.table.pot ?? null;
  useEffect(() => {
    if (onlinePot === null) return;
    const was = potSeen.current;
    potSeen.current = onlinePot;
    if (game.phase.kind !== "over") {
      if (was !== null) setPotNote(null);
      return;
    }
    if (was === null || was === onlinePot) return;
    const r = game.phase.result;
    if (onlinePot > was) {
      const share = (onlinePot - was) / 4;
      setPotNote({ fed: share, pot: onlinePot });
      showBurst(-1, "", [0, 1, 2, 3].map(() => -share));
    } else if (r.winner !== null) {
      const seat = r.winner;
      setPotNote({ won: was, seat });
      later(() => showBurst(seat, `獎池 ${signed(was)}`), BURST_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlinePot, game.phase.kind]);
  // New opponents mid-game: a new seating in the record. A newcomer takes
  // over no 拉: any to or from a seat that changes hands ends there (as a
  // 投降 does, nothing paid) - at the table and in the record alike.
  useEffect(() => {
    // (Not while a new game's being set up: it starts with its own seating.)
    if (setupOpen) return;
    const names = playerNames(opponents);
    const lastSwap = localLedger.events.findLast((e) => e.t === "swap");
    const seated = lastSwap?.t === "swap" ? lastSwap.seats : localLedger.seats;
    if (names.join() === seated.join()) return;
    const at = Date.now();
    const changed = new Set(names.flatMap((n, i) => (n === seated[i] ? [] : [String(i)])));
    const ended = (localGame.lahs ?? []).filter((l) => changed.has(l.holder) || changed.has(l.pulled));
    // (A match just over - JP: its scores close with who played it, before the newcomer
    // sits; the next deal starts the new one as ever.)
    const matchOver = localGame.phase.kind === "over" && !!localGame.phase.result.gameEnd;
    setLedger((l) =>
      withEvents(l, [
        ...ended.map((x): ScoreEvent => ({ t: "surrender", at, holder: seated[Number(x.holder)], pulled: seated[Number(x.pulled)] })),
        ...(matchOver ? [{ t: "dealer", at, seat: localGame.dealer, streak: 0, resetRound: true, newMatch: true } satisfies ScoreEvent] : []),
        { t: "swap", at, seats: names },
      ])
    );
    // Nor any 反雪 owed with that seat.
    const due = localGame.fanXueDue;
    const dueLeft = due && !changed.has(String(due.loser)) ? due.winners.filter((w) => !changed.has(String(w))) : [];
    const keepDue = due && dueLeft.length === due.winners.length;
    if (ended.length || (due && !keepDue)) {
      const g: GameState = { ...localGame, lahs: (localGame.lahs ?? []).filter((l) => !ended.includes(l)) };
      if (due && !keepDue) {
        if (dueLeft.length) g.fanXueDue = { ...due, winners: dueLeft };
        else delete g.fanXueDue;
      }
      ledgerFrom.current = g; // (recorded just above)
      setGame(g);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opponents]);
  const [scoresOpen, setScoresOpen] = useState(false);
  // 回顧: your discards this hand, each with the table just before it - for
  // the review on the result card. A new deal starts a new list.
  // (Kept as the table's drawn - from an effect, it drew it all a second
  // time after each of your discards.)
  const movesSeen = useRef<{ game: GameState | null; decisions: Decision[] }>({ game: null, decisions: [] });
  if (movesSeen.current.game !== game) {
    const prev = movesSeen.current.game;
    let decisions = movesSeen.current.decisions;
    const mine = game.players[HUMAN].discards;
    // A new hand - or another deal altogether (a new game started mid-hand, a
    // table rejoined a hand later): nothing of the last one's to look back on.
    const dealt = (g: GameState) => `${g.roundWind}.${g.dealer}.${g.dealerStreak}`;
    if (prev && ((prev.phase.kind === "over" && game.phase.kind !== "over") || dealt(prev) !== dealt(game))) decisions = [];
    // (Someone watching has no discards of their own to look back on.)
    else if (prev && seated && prev.phase.kind === "turn" && prev.phase.seat === HUMAN && mine.length === prev.players[HUMAN].discards.length + 1)
      decisions = [...decisions, { before: prev, tile: mine[mine.length - 1] }];
    movesSeen.current = { game, decisions };
  }
  const decisions = movesSeen.current.decisions;
  const [reviewOpen, setReviewOpen] = useState(false);
  // Sound: woken by a tap (iPhones need one) - every tap, not just the first:
  // after a call, Siri or the lock screen the phone leaves the audio asleep,
  // and the table stayed silent for the rest of the game. (Nothing to do
  // when it's running.) Back on screen, it's tried too - where the phone
  // allows it without a tap. A clack whenever a tile hits a pond, a softer
  // tick as you draw.
  useEffect(() => {
    const wake = () => wakeAudio();
    const shown = () => document.visibilityState === "visible" && resumeAudio();
    window.addEventListener("pointerdown", wake);
    document.addEventListener("visibilitychange", shown);
    window.addEventListener("pageshow", shown);
    return () => {
      window.removeEventListener("pointerdown", wake);
      document.removeEventListener("visibilitychange", shown);
      window.removeEventListener("pageshow", shown);
    };
  }, []);
  const soundBefore = useRef<GameState | null>(null);
  useEffect(() => {
    const prev = soundBefore.current;
    soundBefore.current = game;
    if (!prev || game.phase.kind === "over") return;
    const count = (g: GameState) => g.players.reduce((n, p) => n + p.discards.length, 0);
    if (count(game) > count(prev)) playSound("discard");
    else if (game.phase.kind === "turn" && game.phase.seat === HUMAN && game.phase.drawn && !(prev.phase.kind === "turn" && prev.phase.drawn)) playSound("draw");
  }, [game]);
  // A new deal: the last hand's review closed.
  const beforeMove = useRef<GameState | null>(null);
  useEffect(() => {
    const prev = beforeMove.current;
    beforeMove.current = game;
    if (prev?.phase.kind === "over" && game.phase.kind !== "over") setReviewOpen(false);
  }, [game]);
  // Where the scores sheet is drawn: outside the table (in the app's own
  // colours), but turned with it on a phone held upright.
  const [sheetHost] = useState(() => {
    const host = document.createElement("div");
    host.className = "play-sheet-host";
    // The layer that turns (the host itself stays put - see App.css).
    const turn = document.createElement("div");
    turn.className = "play-sheet-turn";
    host.appendChild(turn);
    return host;
  });
  useEffect(() => {
    document.body.appendChild(sheetHost);
    // The page behind at its top: a scrolled page throws iPhone Safari's
    // taps off on a turned table.
    window.scrollTo(0, 0);
    return () => sheetHost.remove();
  }, [sheetHost]);
  // The WebGL table's: the felt it lies on, the table its canvas covers,
  // the compass it places, and your row's box (sized to the tiles it draws
  // there) - see play3d/TableGL.tsx.
  const feltRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const middleRef = useRef<HTMLDivElement>(null);
  const myRowRef = useRef<HTMLDivElement>(null);
  // The table as deep as the screen allows at its one angle: its far edge
  // just under the name cards. It depends only on the screen, so it's
  // worked out when that changes size - never as the game goes on, so
  // nothing on the table is resized mid-game.
  useLayoutEffect(() => {
    const felt = feltRef.current;
    const stage = felt?.parentElement;
    if (!felt || !stage) return;
    // The table's top as drawn: on a phone held upright the whole table is
    // turned a quarter (see .play-screen), its top along the phone's right
    // edge - further right is higher up.
    const turned = window.matchMedia(TURNED);
    const topOf = (el: Element) => {
      const r = el.getBoundingClientRect();
      return turned.matches ? -r.right : r.top;
    };
    // The corner camera: a square table, as big as fits turned 45deg and laid back.
    if (corner) {
      const fit = () => felt.style.setProperty("--corner-side", `${Math.round(Math.min(stage.clientWidth * 0.69, stage.clientHeight * 1.36))}px`);
      fit();
      const sized = new ResizeObserver(fit);
      sized.observe(stage);
      return () => sized.disconnect();
    }
    const fitDepth = () => {
      felt.style.height = "";
      const limit = topOf(stage) + parseFloat(getComputedStyle(stage).paddingTop);
      let lo = felt.offsetHeight;
      let hi = lo * 3;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        felt.style.height = `${mid}px`;
        if (topOf(felt) >= limit) lo = mid;
        else hi = mid;
      }
      felt.style.height = `${Math.floor(lo)}px`;
    };
    fitDepth();
    const watch = new ResizeObserver(fitDepth);
    watch.observe(stage);
    return () => watch.disconnect();
  }, []);
  const ledger = online ? online.scores : localLedger;
  // 投降 on the result card takes two taps; this is the holder armed.
  const [surrenderArmed, setSurrenderArmed] = useState<string | null>(null);
  // Online: the table's bots (a mystery one as a mystery - the server never
  // says which it is), and no one in the seats people sit in.
  const onlineSeats = online?.table.seats;
  const bots = useMemo<(BotProfile | null)[]>(() => {
    if (!onlineSeats || !net) return [null, ...opponents.map(botById)];
    return [0, 1, 2, 3].map((i) => {
      const info = onlineSeats[net.toTable(i)];
      if (info?.kind !== "bot") return null;
      return info.bot === MYSTERY_BOT ? mysteryProfile("veteran") : profileById(info.bot);
    });
  }, [opponents, onlineSeats, net]);
  // The seats bots are in, for who has something to say - watching online,
  // seat 0's too.
  const botSeats = [0, 1, 2, 3].filter((s) => !!bots[s]);
  // The learned bots' network: loaded when one is seated or the Opponents
  // sheet opens; until then (or if there's none) they play by their rules.
  const [model, setModel] = useState<LearnedModel | null>(null);
  const wantModel = !online && (opponentsOpen || opponents.some((id) => id.startsWith(LEARNED_PREFIX)));
  useEffect(() => {
    if (wantModel && !model) void loadLearnedModel().then(setModel);
  }, [wantModel, model]);
  const learnedBot = (seat: number): LearnedBot | null => {
    const style = bots[seat] && learnedStyle(bots[seat]!);
    // (Its network learned HKTW's 16-tile game: at another style's table
    // the seat's usual bot plays - it knows 花糊, 起糊 and the 13-tile hand.)
    if (!style || !model || !model.styles.includes(style) || scoredByStyle(game)) return null;
    // A little sampling, so it isn't the same robot every time.
    return { run: model.run, style: model.styles.indexOf(style), temperature: 0.25 };
  };
  // What each bot is saying, by seat (a speech bubble by its name card).
  const [bubbles, setBubbles] = useState<Record<number, { text: string; id: number }>>({});
  // Online: a quick reaction shows as a bubble by whoever sent it (you too).
  const showBubble = (seat: number, text: string) => {
    const id = Date.now() + seat;
    setBubbles((b) => ({ ...b, [seat]: { text, id } }));
    window.setTimeout(() => setBubbles((b) => (b[seat]?.id === id ? Object.fromEntries(Object.entries(b).filter(([k]) => Number(k) !== seat)) : b)), bubbleMs(text));
  };
  const reaction = online?.reaction ?? null;
  useEffect(() => {
    if (!reaction || !net || reaction.id < openedAt.current) return;
    showBubble(net.toLocal(reaction.seat), reaction.r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reaction?.id]);
  // A line of chat shows the same way.
  const chatBubble = online?.chat.bubble ?? null;
  useEffect(() => {
    if (!chatBubble || !net || chatBubble.id < openedAt.current) return;
    showBubble(net.toLocal(chatBubble.seat), chatBubble.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatBubble?.id]);
  const [reacting, setReacting] = useState(false);
  // Online: who's watching, by name - and whoever's just started, said for a
  // few seconds (not whoever was already there when this phone joined).
  const watcherNames = online?.table.watchers ?? [];
  const watcherKey = watcherNames.join("\n");
  const watchersSeen = useRef<string[] | null>(null);
  // (When each was last seen to go: a phone that drops and is straight back
  // hasn't started watching again - not said twice within a minute.)
  const watchersGone = useRef(new Map<string, number>());
  const [nowWatching, setNowWatching] = useState<string | null>(null);
  useEffect(() => {
    if (!online) return;
    const before = watchersSeen.current;
    watchersSeen.current = watcherNames;
    const now = Date.now();
    for (const n of before ?? []) if (!watcherNames.includes(n)) watchersGone.current.set(n, now);
    const came = before ? watcherNames.filter((n) => !before.includes(n) && now - (watchersGone.current.get(n) ?? 0) > 60_000) : [];
    if (came.length) setNowWatching(came.join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watcherKey]);
  useEffect(() => {
    if (!nowWatching) return;
    const id = window.setTimeout(() => setNowWatching(null), 6000);
    return () => window.clearTimeout(id);
  }, [nowWatching]);
  // Speech bubbles: the line that fits a bot has said least (counted on this
  // device, across games - see LineCounter), as readily as its personality
  // speaks, with gaps - the table quiet a few seconds between table talk, a
  // bot longer.
  //
  // Online every phone at the table decides for itself what the bots say,
  // so it must decide alike: each moment's dice come from the table, the
  // hand and what just happened (talkDice), seats are taken in the table's
  // order (not each phone's own, turned to put you at the bottom), the gaps
  // are counted in discards, not seconds, and a line is the dice's pick of
  // those that fit - not this phone's least said.
  const talkRand = (moment: string): (() => number) => (online ? talkDice(`${online.table.code}|${online.table.hand}|${moment}`) : Math.random);
  const tableSeat = (seat: number) => (online && net ? net.toTable(seat) : seat);
  const inTableOrder = (seats: number[]) => (online && net ? [...seats].sort((a, b) => net.toTable(a) - net.toTable(b)) : seats);
  const talkSeats = inTableOrder(botSeats);
  // About how long a discard takes, for the gaps online.
  const TALK_TICK_MS = 1750;
  // (`talkAt`: a discard gone by that's having its moment now - see table talk.)
  const talkAt = useRef<number | null>(null);
  const talkNow = () => (online ? online.table.hand * 1000 + (talkAt.current ?? game.discardsMade) : Date.now());
  // The last word in `times` by now - not one from a moment after a discard
  // being caught up on (see table talk), which the other phones hadn't had yet.
  const lastSpoke = (times: number[] | undefined) => (times ?? []).filter((t) => t <= talkNow()).reduce((a, b) => Math.max(a, b), -Infinity);
  const quietFor = (times: number[] | undefined, ms: number) => talkNow() - lastSpoke(times) >= (online ? ms / TALK_TICK_MS : ms);
  const lines = useRef<LineCounter | null>(null);
  // Online: the table's last lines (see say).
  const saidOnline = useRef<string[]>([]);
  lines.current ??= new LineCounter(loadLineCounts());
  const keepLines = useRef(0);
  // (When, lately - see noteSpoke.)
  const spoke = useRef<{ any: number[]; seat: Record<number, number[]> }>({ any: [], seat: {} });
  // How each seat's hands have gone this game (for 手風順 and the like).
  const history = useRef<Outcome[][]>([[], [], [], []]);
  // (Online, the table's own record of them, so every phone - one just
  // come to the table too - reads the same streaks. From a server not yet
  // sending it, this phone's own, as offline.)
  const tableOutcomes = online && net ? online.table.outcomes : undefined;
  if (tableOutcomes && net) history.current = [0, 1, 2, 3].map((s) => tableOutcomes[net.toTable(s)] ?? []);
  const chattiness = (seat: number) => {
    const bot = bots[seat];
    if (!bot) return 0;
    const base = mysteryStyle(bot) ? MYSTERY_CHATTINESS : (CHATTINESS[learnedStyle(bot) ?? bot.id] ?? 0.5);
    // (Online, quiet is left to say below - so who speaks is decided alike on every phone.)
    return getTalk() === "quiet" && !online ? base * 0.5 : base;
  };
  // Whose lines a bot speaks: its personality's ("mystery" for a mystery bot).
  const styleOf = (seat: number): string | null => {
    const bot = bots[seat];
    return bot ? (mysteryStyle(bot) ? "mystery" : (learnedStyle(bot) ?? bot.id)) : null;
  };
  // A voice for each seat (see tableVoices): the bots' all different where
  // they can be, yours (and online, other people's) one they aren't using.
  // Fetched ahead of the first call - once a tap has woken the audio, and
  // again for a new line-up.
  const voiceKey = JSON.stringify([[0, 1, 2, 3].map(styleOf), seated, getYourVoice()]);
  const voices = useMemo(() => tableVoices([0, 1, 2, 3].map(styleOf), seated ? HUMAN : null), [voiceKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warm = () => warmVoices(voices.flatMap((v) => (v ? [v.dir] : [])));
    warm();
    window.addEventListener("pointerdown", warm, { once: true });
    return () => window.removeEventListener("pointerdown", warm);
  }, [voices]);
  // A person's name to call them by - online, their nickname; else none.
  const nickOf = (seat: number): string | null => {
    if (!online || !net || bots[seat]) return null;
    const info = online.table.seats[net.toTable(seat)];
    return info && info.kind !== "bot" ? info.name : null;
  };
  // A line from a bot: of a kind, or from `pool` - in a bubble that stays
  // as long as it takes to read, and aloud if that's on. A call says which
  // (chow, pung, kong), so the line fits it; `target`, whom it's aimed at,
  // so a line can name them (see named). Quiet table talk lets half the
  // small talk go - never a win, 叮 or call. `rand`: its own dice (online,
  // the moment's - see talkRand), for whether it's said and which line.
  type SayOpts = { call?: CallKind; target?: number; pool?: string[]; tai?: number; own?: boolean };
  // Which line, decided as soon as it's on its way (online, in the order
  // things happen at the table - the same on every phone - not as each
  // phone gets round to showing it). Online: the dice's pick - or, if the
  // table's said it lately, a pick of those it hasn't (a phone just come to
  // the table, knowing nothing said, differs only then) - kept even if this
  // phone's talk is quiet or off, so it's kept alike. Null: nothing to say.
  const pickLine = (seat: number, kind: keyof Speech, opts: SayOpts, rand: () => number): { raw: string; hush: number } | null => {
    const bot = bots[seat];
    if (!bot) return null;
    const hush = rand();
    const pickAt = rand();
    const againAt = rand();
    const speech = speechOf(bot);
    const name = opts.target === undefined ? null : nickOf(opts.target);
    const pool = forRiichiWord(forUnit(opts.pool ?? (opts.call ? callLines(speech, opts.call, speech[kind]) : speech[kind]), unit), tableDing);
    const fits = named(opts.tai === undefined ? pool : forWin(pool, opts.tai, opts.own), name);
    if (!online) {
      // (Offline, a line let go by quiet talk isn't counted as said.)
      if (hushed(kind, hush)) return null;
      const raw = lines.current!.next(fits);
      window.clearTimeout(keepLines.current);
      keepLines.current = window.setTimeout(() => saveLineCounts(lines.current!.said()), 2000);
      return raw ? { raw, hush } : null;
    }
    let raw = fits[Math.floor(pickAt * fits.length)] ?? "";
    const recent = saidOnline.current;
    if (recent.includes(raw)) {
      const fresh = fits.filter((l) => !recent.includes(l));
      const notLast = fits.filter((l) => l !== recent[recent.length - 1]);
      const from = fresh.length ? fresh : notLast.length ? notLast : fits;
      raw = from[Math.floor(againAt * from.length)];
    }
    if (!raw) return null;
    saidOnline.current = [...recent, raw].slice(-RECENT_LINES);
    return { raw, hush };
  };
  // This phone's talk off, or quiet and letting this one go (half the small
  // talk - never a win, 叮 or call).
  const hushed = (kind: keyof Speech, hush: number) => {
    const talk = getTalk();
    // (A lesson's bots say nothing: the coach does the talking.)
    return !!lesson || talk === "off" || (talk === "quiet" && !["call", "win", "selfDraw", "bigWin", "riichi", "robKong"].includes(kind) && hush < 0.5);
  };
  // A line picked (pickLine) - in a bubble that stays as long as it takes
  // to read, and aloud if that's on.
  const showLine = (seat: number, kind: keyof Speech, opts: SayOpts, line: { raw: string; hush: number } | null) => {
    if (!line || !bots[seat] || hushed(kind, line.hush)) return;
    const { raw } = line;
    const name = opts.target === undefined ? null : nickOf(opts.target);
    const text = name === null ? raw : raw.replaceAll(NAME, name);
    const id = Date.now() + seat;
    setBubbles((b) => ({ ...b, [seat]: { text, id } }));
    window.setTimeout(() => setBubbles((b) => (b[seat]?.id === id ? Object.fromEntries(Object.entries(b).filter(([k]) => Number(k) !== seat)) : b)), bubbleMs(text));
    if (voices[seat]) sayLineAloud(voices[seat]!, kind, raw);
  };
  const say = (seat: number, kind: keyof Speech, opts: SayOpts = {}, rand: () => number = Math.random) => showLine(seat, kind, opts, pickLine(seat, kind, opts, rand));
  // Who's spoken, and when - as soon as a line's on its way, and even if
  // this phone's talk is quiet or off, so the gaps keep as on the others.
  const noteSpoke = (seat: number) => {
    if (!bots[seat]) return;
    const now = talkNow();
    spoke.current.any = [...spoke.current.any, now].slice(-12);
    spoke.current.seat[seat] = [...(spoke.current.seat[seat] ?? []), now].slice(-12);
  };
  // (Its dice drawn now, so what's drawn meanwhile doesn't change them.)
  const sayLater = (ms: number, seat: number, kind: keyof Speech, opts: SayOpts = {}, rand: () => number = Math.random) => {
    const line = pickLine(seat, kind, opts, forkDice(rand));
    noteSpoke(seat);
    later(() => showLine(seat, kind, opts, line), ms);
  };
  // A bot's lines for another (see RIVALS), if it has any for that one.
  const rivalLines = (seat: number, at: number): string[] | undefined => {
    const me = styleOf(seat);
    const them = styleOf(at);
    return me && them ? RIVALS[me]?.[them] : undefined;
  };
  // A dig - at `target` if there's one (else the table) - and, as at a real
  // table, sometimes a word back: from the target if it's a bot, else from
  // another bot. A bot with something particular to say to that bot (or
  // back) says that more often than not. `kind`: a dig any time, or at
  // someone who's just dealt in.
  const taunt = (ms: number, seat: number, target: number | null = null, kind: "taunt" | "dealInTaunt" = "taunt", tai?: number, rand: () => number = Math.random) => {
    const aimed = target !== null ? rivalLines(seat, target) : undefined;
    const useAimed = rand() < 0.6;
    sayLater(ms, seat, kind, { ...(target !== null ? { target } : {}), ...(aimed && useAimed ? { pool: aimed } : {}), ...(tai !== undefined ? { tai } : {}) }, rand);
    const back = target !== null ? (bots[target] ? [target] : []) : talkSeats.filter((s) => s !== seat);
    const s = back[Math.floor(rand() * back.length)];
    if (s === undefined || rand() > 0.25 + chattiness(s) * 0.5) return;
    const answer = rivalLines(s, seat);
    const wait = rand();
    const useAnswer = rand() < 0.5;
    sayLater(ms + 1800 + wait * 800, s, "retort", answer && useAnswer ? { pool: answer } : {}, rand);
  };
  // Not every call gets a word - the chattier, the likelier. And sometimes
  // the one whose discard it was has something to say about it.
  const sayCall = (seat: number, call: CallKind, from: number) => {
    const rand = talkRand(`call|${game.discardsMade}|${tableSeat(seat)}|${call}`);
    if (rand() < 0.3 + 0.65 * chattiness(seat)) {
      noteSpoke(seat);
      say(seat, "call", { call }, forkDice(rand));
    }
    if (from !== seat && bots[from] && rand() < chattiness(from) * 0.35) sayLater(1200, from, "claimedFrom", { call, target: seat }, rand);
  };
  // 叮: said by whoever declares it - and sometimes someone else reacts.
  const sayRiichi = (seat: number) => {
    const rand = talkRand(`riichi|${game.discardsMade}|${tableSeat(seat)}`);
    noteSpoke(seat);
    say(seat, "riichi", {}, forkDice(rand));
    const others = talkSeats.filter((s) => s !== seat && rand() < chattiness(s) * 0.6);
    if (others.length) sayLater(1100, others[Math.floor(rand() * others.length)], "pressure", {}, rand);
  };
  const moodOf = (seat: number) => ({
    seat,
    totals,
    history: history.current[seat],
    riichi: game.players.map((p) => !!p.riichi),
    liveLeft: liveTilesLeft(game),
    // (A match style's totals are points: a 滿貫's worth, not 6台.)
    ...(playFeatures(game).match ? { margin: MATCH_TALK_MARGIN } : {}),
  });
  // "You", or the bot's English name (老手 Veteran -> Veteran); online,
  // people by their nickname and bots by the name the table gives them.
  // Your own seat - a spectator has none (their seat 0 is the table's).
  const isMe = (seat: number | null) => seated && seat === HUMAN;
  const nameOf = (seat: number): string => {
    if (isMe(seat)) return "You";
    if (online && net) {
      return seatName(online.table.seats[net.toTable(seat)]);
    }
    return englishName(bots[seat]!);
  };
  // In a sentence: with the seat's wind, when another seat has the same name.
  const labelOf = (seat: number): string =>
    [0, 1, 2, 3].some((other) => other !== seat && nameOf(other) === nameOf(seat)) ? `${WIND_CHARS[seatWind(seat, game.dealer)]} ${nameOf(seat)}` : nameOf(seat);
  // A style's 包 line (大三元包 ...): on a 自摸 the 包 seat pays it all; on a
  // ロン it pays half with the discarder - or all of it, being the discarder.
  const baoLine = (rule: string, bao: number, winner: number, from: number | null): string => {
    const pay = isMe(bao) ? "pay" : "pays";
    const why = `${isMe(bao) ? "you" : "they"} gave ${labelOf(winner)} the set that made it`;
    if (from === null) return `${rule} · ${labelOf(bao)} ${pay} for everyone - ${why}`;
    if (from === bao) return `${rule} · ${labelOf(bao)} ${pay} it all - ${why}, then dealt in`;
    return `${rule} · ${labelOf(bao)} ${pay} half with ${labelOf(from)} - ${why}`;
  };
  // One character for a seat: 你, a bot's avatar character, a person's initial.
  const initialOf = (seat: number) =>
    seat === HUMAN && seated ? "你" : bots[seat] ? (mysteryStyle(bots[seat]!) ? "?" : bots[seat]!.name[0]) : nameOf(seat).slice(0, 1).toUpperCase();
  // Each seat's colour, its avatar's and its marks' on the felt (seatColours).
  const colours = seatColours([0, 1, 2, 3].map((s) => bots[s]), HUMAN);
  const [selected, setSelected] = useState<number | null>(null);
  // The tile a finger's held on in your row (see TableGL's onPress).
  const [pressed, setPressed] = useState<number | null>(null);
  // Held a moment (SEEN_HOLD_MS) - not a tap - and still held, on whichever tile.
  const isHeld = pressed !== null;
  const [heldLong, setHeldLong] = useState(false);
  useEffect(() => {
    setHeldLong(false);
    if (!isHeld) return;
    const id = window.setTimeout(() => setHeldLong(true), SEEN_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [isHeld]);
  // 見牌 from the table too: a tile out in the open (a pond's, a meld's)
  // held a moment - its face (see TableGL's onSeen) - its copies lit.
  // (With where it's held: the tile shown in a bubble over the finger.)
  const [seenDown, setSeenDown] = useState<{ face: string; seen?: string; x: number; y: number } | null>(null);
  // 入門: a pond tile pressed on a pick step - the answer.
  useEffect(() => {
    if (pickOn !== "pond" || !seenDown?.seen) return;
    const m = /^(\w+):pond:(\d+)$/.exec(seenDown.seen);
    if (!m) return;
    const seat = SIDES.indexOf(m[1] as (typeof SIDES)[number]);
    const index = Number(m[2]);
    const tile = seat >= 0 ? game.players[seat].discards[index] : undefined;
    if (tile) tryPick({ on: "pond", seat, index, tile });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seenDown]);
  const [seenHeld, setSeenHeld] = useState<{ face: string; x: number; y: number } | null>(null);
  useEffect(() => {
    setSeenHeld(null);
    if (seenDown === null) return;
    const id = window.setTimeout(() => setSeenHeld(seenDown), SEEN_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [seenDown]);
  // A 叮 player's plaque held a moment (as a tile for 見牌): the tiles
  // thrown since its 叮 stand out, the rest greyed.
  const [plaqueDown, setPlaqueDown] = useState<number | null>(null);
  const [plaqueHeld, setPlaqueHeld] = useState<number | null>(null);
  useEffect(() => {
    setPlaqueHeld(null);
    if (plaqueDown === null) return;
    const id = window.setTimeout(() => setPlaqueHeld(plaqueDown), SEEN_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [plaqueDown]);
  const plaqueHold = (seat: number) => ({
    onPointerDown: () => game.players[seat].riichi?.ponds && setPlaqueDown(seat),
    onPointerUp: () => setPlaqueDown(null),
    onPointerCancel: () => setPlaqueDown(null),
    onPointerLeave: () => setPlaqueDown(null),
  });
  // Where the WebGL table draws one of your tiles (see TableGL's tileXRef).
  const tileXRef = useRef<((index: number) => number | null) | null>(null);
  const [burst, setBurst] = useState<{ seat: number; label: string; id: number; deltas?: number[] } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // New game wipes the running totals, so it takes a second tap.
  const [confirmNew, setConfirmNew] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  // Online, at a match's end: the host's End table, also a second tap
  // (disarmed by the next deal).
  const [confirmEnd, setConfirmEnd] = useState(false);
  useEffect(() => setConfirmEnd(false), [game.phase.kind]);
  // The settings as they were when the setup page was opened mid-game (Back restores them).
  const setupFrom = useRef<{ opponents: string[]; randomOpponents: boolean; multiWin: boolean; fanXue: boolean; baoZimo: boolean; secondChanceOn: boolean; peekingOn: boolean; jackpot: number; swapRules: SwapRules; record: boolean; funLevel: FunLevel | null; playStyle: MjStyle } | null>(null);
  // A game started from here (so Back from the setup page returns to it).
  const ledgerStarted = useRef(!fresh || !!quick);
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [chowChoice, setChowChoice] = useState(false);
  // Choosing which 上 lasts only as long as the tile it's for: once the
  // table moves on (online, someone else's call or the window closing
  // reaches you from the table, not through a move made here), it's gone.
  const claimFor = game.phase.kind === "claims" ? `${online?.table.hand ?? ""}:${game.discardsMade}:${tileKey(game.phase.tile)}` : null;
  useEffect(() => setChowChoice(false), [claimFor]);
  // Your last chow or pung, with the discard it came from - so 嗌錯 can take
  // it back until you discard. `first`: the first call you made on that
  // discard (嗌錯's cost is by it - see takeBackCosts).
  const [lastCall, setLastCall] = useState<{ before: GameState; decisions: (Claim | null)[]; first: Claim["kind"] } | null>(null);
  // 嗌錯 taken: choosing again on the same discard (`before`, its claims
  // phase, back on the table) - everyone else's answers as they were.
  const [rechoose, setRechoose] = useState<{ before: GameState; decisions: (Claim | null)[]; first: Claim["kind"] } | null>(null);
  // A kong you've called on a discard, held KONG_BEAT_MS before it's made
  // (its replacement drawn) - 嗌錯 can take it back till then.
  // (`stands`: chosen after a 嗌錯 already - one take-back to a discard.)
  const [kongBeat, setKongBeat] = useState<{ before: GameState; decisions: (Claim | null)[]; first: Claim["kind"]; stands?: boolean } | null>(null);
  // 叮 armed: the next discard declares it (only tiles that leave you ready).
  const [riichiArmed, setRiichiArmed] = useState(false);
  const [resultHidden, setResultHidden] = useState(false);
  // Online the table moves on by itself - a timeout, a move made for you, the
  // next hand - not through a move made here (which clears these: see
  // apply). A tile picked out or a 叮 armed for a turn that's gone goes with
  // it; a new hand starts with its result card to show and no 投降 armed.
  const turnFor = online ? JSON.stringify([online.table.hand, game.discardsMade, game.phase.kind, game.phase.kind === "turn" ? game.phase.seat : null]) : null;
  useEffect(() => {
    if (turnFor === null) return;
    setSelected(null);
    setRiichiArmed(false);
  }, [turnFor]);
  const handFor = online ? online.table.hand : null;
  useEffect(() => {
    if (handFor === null) return;
    setResultHidden(false);
    setSurrenderArmed(null);
  }, [handFor]);
  // 自動: your seat played for you - online, by the table (it says whose).
  const [localAutoplay, setAutoplay] = useState(false);
  const autoplay = online ? online.table.you !== null && online.table.auto.includes(online.table.you) : localAutoplay;
  const autoBot = useMemo(() => botById(AUTOPLAY_BOT), []);

  // This device's own game (never an online one), a moment after it changes.
  useEffect(() => {
    // (Nor saved while a new game's being set up: the game there stays as it
    // was till 開局 Start - a new one opened from Play's home isn't saved
    // over the one there till then. What was waiting from before goes now.)
    // (An online table's game isn't this device's: the one kept here stays as it is. Nor a lesson's.)
    if (online || lesson) return;
    if (!ledgerStarted.current || setupOpen) return void pendingSave.current?.();
    const data: Saved = { game: localGame, totals: localTotals, hint, timer, opponents, randomOpponents, speed, oneTap, seenCopies, dingMarks, sortOrder, waits: showWaits, record, multiWin, multiWinSet, fanXue, baoZimo, secondChance: secondChanceOn, peeking: peekingOn, swapRules, jackpot, fun: funLevel, style: playStyle, ledger: localLedger };
    // (Not saved: still waiting - tried again on leaving, or the next change.)
    const write = () => {
      const ok = save(data);
      pendingSave.current = ok ? null : write;
      setSaveFailed(!ok);
    };
    pendingSave.current = write;
    const id = window.setTimeout(write, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [localGame, localTotals, hint, timer, opponents, randomOpponents, speed, oneTap, seenCopies, dingMarks, sortOrder, showWaits, record, multiWin, multiWinSet, fanXue, baoZimo, secondChanceOn, peekingOn, swapRules, jackpot, funLevel, playStyle, localLedger, setupOpen, online]);
  // The page hidden or going (a phone may not come back to it): saved now.
  useEffect(() => {
    const now = () => pendingSave.current?.();
    const hidden = () => document.visibilityState === "hidden" && now();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", now);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", now);
      now();
    };
  }, []);

  // The menu closes on a tap anywhere outside it, and disarms New game.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if ((e.target as Element).closest(".play-corner")) return;
      setMenuOpen(false);
      setConfirmNew(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  // Every state change goes through here, so a finished hand's tai lands in
  // the running totals exactly once.
  const advance = (next: GameState) => {
    // Every tile still there after the move - a warning (play goes on) if not.
    const census = tileCensus(next);
    if (census.total !== census.expected || census.off.length) console.error("Tiles not all accounted for after a move", { from: game.phase, to: next.phase, census });
    if (next.phase.kind === "over" && game.phase.kind !== "over") {
      const { deltas } = next.phase.result;
      setTotals((t) => t.map((v, i) => v + deltas[i]));
      if (record && !scoredByStyle(game)) void finishHand(handId.current, deltas[HUMAN]);
    }
    // A new deal: a new hand for the recorder.
    if (game.phase.kind === "over" && next.phase.kind !== "over") handId.current = String(Date.now());
    setSelected(null);
    setChowChoice(false);
    setRiichiArmed(false);
    setResultHidden(false);
    setLastCall(null);
    setGame(next);
  };

  // `deltas`: a bonus's payments, for the bubbles over everyone it touches.
  // A bonus's burst on another's or a 補花 put up a moment ago (the dice's
  // and a flower's, as the roll settles) waits its turn rather than
  // replacing it; so does a 補花 on anything (a kong's replacement draw:
  // 槓, then 補花, then any bonus it earns). Anything else - a call, or a
  // kong's own 暗槓 over its 槓 - shows at once.
  const burstAt = useRef<{ at: number; kind: "paid" | "flower" | "call" }>({ at: 0, kind: "call" });
  const showBurst = (seat: number, label: string, deltas?: number[]) => {
    const now = Date.now();
    // (Several 投降 at once each have their turn, as 補花 do.)
    const kind = label === FLOWER_DRAW || label === SURRENDER ? "flower" : deltas ? "paid" : "call";
    const waits = burstAt.current.at > now - 100 && (kind === "flower" || (kind === "paid" && burstAt.current.kind !== "call"));
    const at = waits ? burstAt.current.at + BURST_MS : now;
    burstAt.current = { at, kind };
    if (at > now) later(() => putBurst(seat, label, deltas), at - now);
    else putBurst(seat, label, deltas);
  };
  const putBurst = (seat: number, label: string, deltas?: number[]) => {
    playSound(burstSound(label));
    // Called out loud, in the seat's voice - a bot's, yours, anyone's.
    const voiced = VOICED[label];
    if (voiced && voices[seat]) sayAloud(voices[seat]!, voiced);
    const id = Date.now();
    setBurst({ seat, label, id, deltas });
    window.setTimeout(() => setBurst((b) => (b?.id === id ? null : b)), BURST_MS);
  };

  // Online: a burst (and a bot's line) for what just happened at the table -
  // not for whatever happened before this phone looked.
  const lastSeen = useRef<string | null>(null);
  const lastAction = online?.table.last ?? null;
  // (With the melds laid: two kongs in a row, before a discard, are each one.)
  const meldsLaid = game.players.reduce((n, p) => n + p.melds.length, 0);
  useEffect(() => {
    if (!online || !net) return;
    const key = JSON.stringify([online.table.hand, game.discardsMade, meldsLaid, lastAction]);
    if (lastSeen.current === key) return;
    // (Noted even with nothing yet, so the first thing after it does show.)
    const first = lastSeen.current === null;
    lastSeen.current = key;
    if (first || !lastAction) return;
    const at = net.toLocal;
    // Shown already, while the table gave someone a second chance (below).
    const said = chanceSaid.current;
    chanceSaid.current = null;
    if (said !== null && ((lastAction.kind === "call" && at(lastAction.seat) === said) || (lastAction.kind === "win" && lastAction.seats.length === 1 && at(lastAction.seats[0]) === said))) return;
    if (lastAction.kind === "call") {
      showBurst(at(lastAction.seat), lastAction.call === "chow" ? "上" : lastAction.call === "pung" ? "碰" : "槓");
      sayCall(at(lastAction.seat), lastAction.call, at(lastAction.from));
    } else if (lastAction.kind === "kong") showBurst(at(lastAction.seat), "槓");
    else if (lastAction.kind === "discard" && lastAction.riichi) {
      showBurst(at(lastAction.seat), riichiWord);
      sayRiichi(at(lastAction.seat));
    } else if (lastAction.kind === "win") {
      const seat = at(lastAction.seats[0]);
      const n = lastAction.seats.length;
      showBurst(seat, lastAction.robKong ? "搶槓" : lastAction.bonusWin ? "花糊" : lastAction.from === null ? "自摸" : n > 1 ? (n === 2 ? "雙響" : "三響") : "胡");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastAction, online?.table.hand, game.discardsMade, meldsLaid]);

  // Online, a second chance opening: the call that's taking the tile is seen
  // (and heard) by everyone while the table waits.
  const chanceSaid = useRef<number | null>(null);
  const chanceSeen = useRef<string | null>(null);
  useEffect(() => {
    const c = online?.table.secondChance;
    if (!online || !net || !c || game.phase.kind !== "claims") return;
    const key = JSON.stringify([online.table.hand, online.table.step]);
    if (chanceSeen.current === key) return;
    chanceSeen.current = key;
    const seat = net.toLocal(c.by[0]);
    chanceSaid.current = seat;
    showBurst(seat, game.phase.robKong ? "搶槓" : claimLabel({ kind: c.call } as Claim));
    if (c.call !== "win") sayCall(seat, c.call as CallKind, game.phase.from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online?.table.secondChance]);

  // Online, a kong held its beat: its 槓 seen (and heard) by everyone as it's
  // called - not again when it's made. Taken back, whatever's called instead
  // is shown as it comes.
  const beatSeen = useRef<string | null>(null);
  useEffect(() => {
    if (!online || !net) return;
    const b = online.table.kongBeat;
    if (!b) {
      if (beatSeen.current !== null && game.phase.kind === "claims") chanceSaid.current = null;
      beatSeen.current = null;
      return;
    }
    if (game.phase.kind !== "claims") return;
    const key = JSON.stringify([online.table.hand, online.table.step, b.by]);
    if (beatSeen.current === key) return;
    beatSeen.current = key;
    const seat = net.toLocal(b.by);
    chanceSaid.current = seat;
    showBurst(seat, "槓");
    sayCall(seat, "kong", game.phase.from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online?.table.kongBeat]);

  // Online table bonuses (flowers, 暗槓): the server pays them; the table
  // just shows each new one. After the call's burst above, so a kong's 暗槓
  // (or its replacement flower) shows over the 槓, as it does offline. (On
  // joining mid-hand, the ones already paid aren't shown again.)
  const shownBonuses = useRef<{ deal: unknown; seen: string[] }>({ deal: undefined, seen: [] });
  useEffect(() => {
    if (!online) return;
    const all = game.tableBonuses ?? [];
    if (shownBonuses.current.deal !== dealKey) shownBonuses.current = { deal: dealKey, seen: dealFresh ? [] : all.map(bonusKey) };
    const fresh = newBonuses(all, shownBonuses.current.seen);
    if (rolling || swapSettling) return;
    shownBonuses.current.seen = all.map(bonusKey);
    if (!fresh.length) return;
    const last = fresh[fresh.length - 1];
    showBurst(last.seat, `${last.name} ${signed(last.deltas[last.seat])}`, last.deltas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, rolling, swapSettling, game.tableBonuses]);

  // The end of a hand, however it came (here or online): the winner's line -
  // bigger for a big hand, a comeback from the bottom - the payer's, and a
  // word from someone looking on. Not for a hand that was already over when
  // this table opened.
  const overKey =
    game.phase.kind === "over"
      ? JSON.stringify([online?.table.hand ?? null, game.dealer, game.dealerStreak, game.discardsMade, game.phase.result.deltas, game.phase.result.winner])
      : null;
  const seenOver = useRef<string | null>(overKey);
  useEffect(() => {
    if (!overKey || seenOver.current === overKey || game.phase.kind !== "over") return;
    seenOver.current = overKey;
    const r = game.phase.result;
    // (Online the scores come with the table's result - the game's own copy has none.)
    const scored = net?.result ?? { ...r, score: winScoreView(r), alsoWon: r.alsoWon?.map((w) => ({ ...w, score: winScoreView(w) })) };
    const winners = scored.winner === null ? [] : [{ winner: scored.winner, score: scored.score }, ...(scored.alsoWon ?? [])];
    // (The table's record has this hand already.)
    if (!tableOutcomes)
      for (let seat = 0; seat < SEATS; seat++)
        history.current[seat] = [...history.current[seat], winners.some((w) => w.winner === seat) ? "win" : r.from === seat ? "dealIn" : "none"];
    // Who's sore at whom going into this hand (see Feel): dealt in to them
    // lately. And who sat under someone's 叮 without declaring.
    const sore = (a: number, b: number) => (game.feel?.sore[a]?.[b] ?? 0) >= 0.4;
    const pressured = (s: number) => !game.players[s].riichi && game.players.some((p, i) => i !== s && !!p.riichi);
    const rand = talkRand(`over|${game.discardsMade}`);
    if (!winners.length) {
      // 流局: a word or two round the table - relief, from under a 叮.
      const talkers = talkSeats.filter((s) => rand() < chattiness(s) * 0.55).slice(0, 2);
      talkers.forEach((s, i) => sayLater(400 + i * 900, s, pressured(s) && rand() < 0.5 ? "dodged" : "drawGame", {}, rand));
      return;
    }
    // How big a win it was - the biggest, with more than one - so what's said fits.
    // (In the talk's terms: a style's own count scaled to it - see talkSize.)
    const size = (total: number) => talkSize(total, game.style);
    const tai = Math.max(...winners.map((w) => size(w.score?.total ?? 0)));
    winners.forEach(({ winner, score }, i) => {
      const own = size(score?.total ?? 0);
      // Off the one who'd been winning off it: evens. Off the same one again: thanks.
      const again: keyof Speech | null =
        r.from === null || r.robKong ? null : sore(winner, r.from) && rand() < 0.6 ? "revenge" : sore(r.from, winner) && rand() < 0.5 ? "feastAgain" : null;
      const kind: keyof Speech = again
        ? again
        : own >= BIG_WIN_TAI && rand() < 0.75
          ? "bigWin"
          : isComeback(totals, r.deltas, winner) && rand() < 0.6
            ? "comeback"
            : situations(moodOf(winner)).includes("hot") && rand() < 0.35
              ? "hot"
              : r.from === null
                ? "selfDraw"
                : r.robKong && rand() < 0.7
                  ? "robKong"
                  : "win";
      sayLater(i * 700, winner, kind, { tai: own, own: true, ...(r.from !== null ? { target: r.from } : {}) }, rand);
    });
    if (r.from !== null && !r.robKong)
      sayLater(600, r.from, sore(r.from, winners[0].winner) && rand() < 0.6 ? "fedAgain" : situations(moodOf(r.from)).includes("cold") && rand() < 0.35 ? "cold" : "dealIn", { tai }, rand);
    else if (r.from !== null) sayLater(600, r.from, rand() < 0.7 ? "robbed" : "dealIn", { tai }, rand);
    const lookers = talkSeats.filter((s) => s !== r.from && !winners.some((w) => w.winner === s));
    const looker = lookers[Math.floor(rand() * lookers.length)];
    // A person at it again - dealing in, or winning, two hands of the last
    // three: you, or online anyone playing (the first in the table's order,
    // so it's the same one on every phone).
    const people = online ? inTableOrder([0, 1, 2, 3].filter((s) => !bots[s])) : seated ? [HUMAN] : [];
    const again = people
      .map((p) => {
        const last3 = history.current[p].slice(-3);
        const kind: keyof Speech | null =
          r.from === p && last3.filter((o) => o === "dealIn").length >= 2
            ? "youCold"
            : winners.some((w) => w.winner === p) && last3.filter((o) => o === "win").length >= 2
              ? "youHot"
              : null;
        return kind ? { p, kind } : null;
      })
      .find((x) => x !== null);
    if (looker !== undefined && again && rand() < 0.35 + chattiness(looker) * 0.5) sayLater(1500, looker, again.kind, { target: again.p, tai }, rand);
    else if (looker !== undefined && rand() < chattiness(looker) * 0.7) {
      if (pressured(looker) && rand() < 0.4) sayLater(1500, looker, "dodged", {}, rand);
      else if (r.from !== null && rand() < 0.4) taunt(1500, looker, r.from, "dealInTaunt", tai, rand);
      else sayLater(1500, looker, "othersWin", { target: winners[0].winner, tai }, rand);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overKey]);

  // A fresh deal: sometimes someone says something as the tiles come in -
  // about the hand, or how the game's going for them.
  const freshDealKey = game.phase.kind === "turn" && game.discardsMade === 0 ? JSON.stringify([online?.table.hand ?? null, game.dealer, game.dealerStreak, game.roundWind]) : null;
  const seenDeal = useRef<string | null>(freshDealKey);
  const dealtRound = useRef<number | null>(freshDealKey ? game.roundWind : null);
  useEffect(() => {
    if (!freshDealKey || seenDeal.current === freshDealKey) return;
    seenDeal.current = freshDealKey;
    const rand = talkRand(`deal|${tableSeat(game.dealer)}|${game.dealerStreak}|${game.roundWind}`);
    const talkers = talkSeats;
    const s = talkers[Math.floor(rand() * talkers.length)];
    const newRound = dealtRound.current !== null && dealtRound.current !== game.roundWind;
    dealtRound.current = game.roundWind;
    if (s === undefined) return;
    // A new round wind, the dice paying out, the dealer staying on (連莊):
    // said more often than not.
    if (newRound && rand() < 0.7) return void sayLater(900, s, "roundChange", {}, rand);
    if (game.diceBonus && rand() < 0.6) return void sayLater(1600, s, "dice", {}, rand);
    if (game.dealerStreak > 0 && rand() < 0.55) {
      if (bots[game.dealer]) return void sayLater(900, game.dealer, "dealerStay", {}, rand);
      return void sayLater(900, s, "dealerStaySeen", { target: game.dealer }, rand);
    }
    if (rand() > 0.25 + chattiness(s) * 0.4) return;
    // A poor (or fine) deal draws a remark - but a player gives nothing
    // away: a fine hand is as often played down, a poor one bluffed up. Not
    // online, where their hand is hidden.
    const hand = game.players[s].hand;
    const away = online || hand.some((t) => t.rank === 0) ? null : handShanten(game, hand, meldsNeeded(game.players[s], game));
    if (away !== null && (away >= 5 || away <= 2) && rand() < 0.6) return void sayLater(900, s, (away <= 2) === rand() < 0.5 ? "goodHand" : "badHand", {}, rand);
    const mood = situations(moodOf(s)).filter((x) => x === "ahead" || x === "behind" || x === "hot" || x === "cold");
    sayLater(900, s, mood.length && rand() < 0.45 ? mood[Math.floor(rand() * mood.length)] : "handStart", {}, rand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshDealKey]);

  // Table talk between discards: now and then, never on top of the last
  // thing said, and never the same bot too often. What about depends on
  // how things stand for them (see pickSituation).
  // (Online, each discard since the last look has its moment, in turn - a
  // phone that caught up on two at once still talks as the others did.)
  const talkedTo = useRef(game.discardsMade);
  useEffect(() => {
    const was = talkedTo.current;
    talkedTo.current = game.discardsMade;
    if (game.phase.kind === "over" || game.discardsMade === 0) return;
    const from = online && was < game.discardsMade && game.discardsMade - was <= 4 ? was + 1 : game.discardsMade;
    for (let n = Math.max(from, 1); n <= game.discardsMade; n++) {
      talkAt.current = n === game.discardsMade ? null : n;
      tableTalk(n);
    }
    talkAt.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.discardsMade]);
  const tableTalk = (n: number) => {
    const rand = talkRand(`talk|${n}`);
    if (!quietFor(spoke.current.any, 7000) || rand() > 0.16) return;
    const ready = talkSeats.filter((s) => quietFor(spoke.current.seat[s], 20000));
    const weight = ready.map(chattiness);
    let pick = rand() * weight.reduce((a, b) => a + b, 0);
    const seat = ready.find((_, i) => (pick -= weight[i]) < 0);
    if (seat === undefined) return;
    const about = pickSituation(moodOf(seat), rand);
    // Ahead, half the time a dig at the rest - and now and then anyway.
    // Now and then a word for one bot in particular (see RIVALS).
    const other = talkSeats.filter((s) => s !== seat && rivalLines(seat, s))[Math.floor(rand() * 2)];
    if (other !== undefined && rand() < 0.12) taunt(500, seat, other, "taunt", undefined, rand);
    else if ((about === "ahead" && rand() < 0.5) || rand() < 0.15) taunt(500, seat, null, "taunt", undefined, rand);
    else sayLater(500, seat, about, {}, rand);
  };

  // 番子攻擊: a third (or fifth) 番子 in a row from one player - the thrower
  // crows if it's a bot, or another bot remarks on it.
  const ponds = useRef<number[]>(game.players.map((p) => p.discards.length));
  useEffect(() => {
    const before = ponds.current;
    ponds.current = game.players.map((p) => p.discards.length);
    // (Online, the table says who: a pond can change by more than the one discard.)
    const thrower =
      online && net ? (lastAction?.kind === "discard" ? net.toLocal(lastAction.seat) : -1) : game.players.findIndex((p, i) => p.discards.length === before[i] + 1);
    if (thrower < 0) return;
    const pond = game.players[thrower].discards;
    let run = 0;
    while (run < pond.length && pond[pond.length - 1 - run].suit === "z") run++;
    if (run !== 3 && run !== 5) return;
    const rand = talkRand(`honours|${game.discardsMade}|${tableSeat(thrower)}`);
    if (bots[thrower] && rand() < 0.3 + chattiness(thrower) * 0.6) return void sayLater(300, thrower, "honours", {}, rand);
    const others = talkSeats.filter((s) => s !== thrower && quietFor(spoke.current.seat[s], 6000));
    const s = others[Math.floor(rand() * others.length)];
    if (s !== undefined && rand() < 0.2 + chattiness(s) * 0.6) sayLater(600, s, "honoursSeen", {}, rand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.discardsMade]);

  // Bonuses paid at the table as they come (here or online): flowers, 追,
  // 嗌錯 - a word from the one paid (or paying), or from someone else.
  const talkedBonuses = useRef<{ deal: unknown; seen: string[] }>({ deal: dealKey, seen: (game.tableBonuses ?? []).map(bonusKey) });
  useEffect(() => {
    const all = game.tableBonuses ?? [];
    if (talkedBonuses.current.deal !== dealKey) talkedBonuses.current = { deal: dealKey, seen: dealFresh ? [] : all.map(bonusKey) };
    if (swapSettling) return;
    const fresh = newBonuses(all, talkedBonuses.current.seen);
    talkedBonuses.current.seen = all.map(bonusKey);
    for (const b of fresh) {
      // (Only real flowers get the flower lines: 立直's stick is a bonus too,
      // at tables with no flowers - its word is said as it's declared.)
      const flower = FLOWER_BONUSES.has(b.name);
      const mine: keyof Speech | null = b.name === "追" ? "chased" : flower ? "flowers" : null;
      const seen: keyof Speech | null = b.name === "追" ? "chaseSeen" : b.name === "嗌錯" ? "wrongCallSeen" : flower ? "flowersSeen" : null;
      // (Not by the discards made: a phone may see the bonus and the next discard at once.)
      const rand = talkRand(`bonus|${tableSeat(b.seat)}|${b.name}|${all.indexOf(b)}`);
      if (mine && bots[b.seat] && rand() < 0.3 + chattiness(b.seat) * 0.5) {
        sayLater(900, b.seat, mine, {}, rand);
        continue;
      }
      const others = talkSeats.filter((s) => s !== b.seat);
      const s = others[Math.floor(rand() * others.length)];
      if (seen && s !== undefined && rand() < 0.25 + chattiness(s) * 0.5) sayLater(1100, s, seen, { target: b.seat }, rand);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.tableBonuses, swapSettling]);

  // 投降: a 拉 given up between hands - a bot's as Next hand deals (see
  // nextHandWithSurrenders), yours on the result card, or online anyone's
  // (below). Each is shown once the next deal's dice have settled: a 投降
  // burst over whoever gave it up (and a word from a bot), and the 拉 struck
  // through among its holder's chips a while (SURRENDER_SHOW_MS) before it goes.
  const [surrendered, setSurrendered] = useState<{ lah: Lah; id: number; shown: boolean }[]>([]);
  const noteSurrender = (gone: Lah[]) => {
    if (!gone.length) return;
    const id = Date.now();
    setSurrendered((was) => [...was, ...gone.map((lah, i) => ({ lah, id: id + i, shown: false }))]);
  };
  const diceDue = rolling || (!!game.dice && rolledFor.current !== dealKey && dealFresh && game.phase.kind !== "over");
  useEffect(() => {
    const due = surrendered.filter((x) => !x.shown);
    if (!due.length || diceDue) return;
    setSurrendered((was) => was.map((x) => (due.includes(x) ? { ...x, shown: true } : x)));
    for (const seat of new Set(due.map((x) => Number(x.lah.pulled)))) {
      showBurst(seat, SURRENDER);
      if (bots[seat]) sayLater(300, seat, "surrender", {}, talkRand(`surrender|${tableSeat(seat)}`));
    }
    const ids = new Set(due.map((x) => x.id));
    window.setTimeout(() => setSurrendered((was) => was.filter((x) => !ids.has(x.id))), SURRENDER_SHOW_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surrendered, diceDue]);
  // Online the 投降 comes with no word from the table: between hands, a 拉
  // gone since the last view is one given up.
  const lahsBefore = useRef<{ over: boolean; lahs: NonNullable<GameState["lahs"]> } | null>(null);
  useEffect(() => {
    if (!online) return;
    const before = lahsBefore.current;
    const lahs = game.lahs ?? [];
    lahsBefore.current = { over: game.phase.kind === "over", lahs };
    if (!before?.over) return;
    noteSurrender(before.lahs.filter((l) => !lahs.some((n) => n.holder === l.holder && n.pulled === l.pulled)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.lahs, game.phase.kind]);

  // Someone not a bot (you, or a person online) a long while over a move:
  // now and then a bot says so - once a turn at most.
  const slowSeat = game.phase.kind === "turn" && !bots[game.phase.seat] && !setupOpen ? game.phase.seat : null;
  // (Online timed from the turn's start - not from whatever else the table
  // sent since, which comes to each phone apart - so it's said alike.)
  const slowTurn: unknown = online ? `${online.table.hand}|${online.table.step}` : game;
  useEffect(() => {
    if (slowSeat === null) return;
    const rand = talkRand(`slow|${online?.table.step ?? 0}|${game.discardsMade}|${tableSeat(slowSeat)}`);
    const wait = window.setTimeout(() => {
      // (Online, any word since this turn began.)
      if (online ? lastSpoke(spoke.current.any) === talkNow() : !quietFor(spoke.current.any, 4000)) return;
      const ready = talkSeats.filter((s) => s !== slowSeat && quietFor(spoke.current.seat[s], 8000));
      const s = ready[Math.floor(rand() * ready.length)];
      if (s !== undefined && rand() < 0.3 + chattiness(s) * 0.6) {
        noteSpoke(s);
        say(s, "slow", {}, forkDice(rand));
      }
    }, 10000 + rand() * 5000);
    return () => window.clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slowSeat, slowTurn]);

  // The bots' claims on the current discard are decided as soon as it lands
  // (they can't see what the human will do).
  const botDecisions = useMemo(
    // (A lesson's bots never call: its wall is laid out with no calls but yours.)
    () => (!online && game.phase.kind === "claims" ? Array.from({ length: SEATS }, (_, seat) => (seat === HUMAN || scripted ? null : botClaimFor(game, seat, bots[seat]!))) : null),
    [game, bots, online, scripted]
  );
  // Your calls on it - none once a bot's call beats anything you could make
  // (your run when one pungs): you're not waited for. (A learned bot's call
  // comes later; online, the table says who it waits on.)
  const outcalled =
    !rechoose &&
    !!botDecisions &&
    !claimMatters(game, botDecisions.map((d, seat) => (seat === HUMAN || learnedBot(seat) ? undefined : d)), HUMAN);
  // A second chance (see secondChance in the engine): you let a better call
  // go by, and now you see who's taking the tile. Here it's held till you
  // answer, with the other answers; online the table holds it.
  const [heldChance, setHeldChance] = useState<{ game: GameState; decisions: (Claim | null)[]; call: Claim["kind"]; by: number[]; claims: Claim[] } | null>(null);
  const offeredChance = online
    ? net && online.table.secondChance && waitedOn
      ? { ...online.table.secondChance, by: online.table.secondChance.by.map(net.toLocal), claims: online.table.options?.claims ?? [] }
      : null
    : heldChance?.game === game
      ? heldChance
      : null;
  // Your 番 if you take it (joining whoever's winning off it).
  const chanceWin = !!offeredChance?.claims.some((c) => c.kind === "win");
  const chanceOthers = offeredChance?.call === "win" ? offeredChance.by.length : 0;
  const chanceFan = useMemo(() => (chanceWin ? secondChanceFan(game, HUMAN, chanceOthers) : null), [chanceWin, game, chanceOthers]);
  // How far the table's clock on it has run (a phone back mid-window picks it up there).
  const chanceDeadline = online?.table.secondChance ? online.table.deadline : null;
  const chanceGoneMs = useMemo(() => (chanceDeadline === null ? 0 : Math.min(SECOND_CHANCE_S * 1000, Math.max(0, SECOND_CHANCE_S * 1000 - (chanceDeadline - Date.now())))), [chanceDeadline]);
  // A kong held its beat (see kongBeat; online, the table's): nothing to call
  // meanwhile - its caller may only take it back. How long it has left (ms).
  const onlineBeat = online?.table.kongBeat ?? null;
  const inBeat = online ? !!onlineBeat : !!kongBeat;
  const beatMs = useMemo(() => (onlineBeat ? Math.max(0, Math.min(KONG_BEAT_MS, onlineBeat.endsAt - Date.now())) : KONG_BEAT_MS), [onlineBeat]);
  // (A lesson offers only the call its step teaches - the rest pass by themselves.)
  const humanClaims = game.phase.kind === "claims" && seated && waitedOn && !outcalled && !offeredChance && !inBeat ? (lesson ? offeredClaims(step, game).claims : claimOptions(game, HUMAN)) : [];
  // Calls you'd have but for passing one up (過水, a passed pung): shown
  // greyed while the discard's on the table, not taken.
  // (A lesson shows only a win you can't take - 振聽, or (its own) no 役 - when its step points at it.)
  const lessonMissed = !!lesson && !!step && step.at === "missedWin" && stepUp;
  const barredCalls = game.phase.kind === "claims" && seated && !autoplay ? (lesson && step?.act.kind !== "play" ? (lessonMissed ? [{ kind: "win" } as Claim] : []) : barredClaims(game, HUMAN)) : [];
  const claimTile = game.phase.kind === "claims" ? game.phase.tile : null;
  // A greyed 胡 for a win too short to call - JP's no 役, HK's under 起糊 (shortWin) - says so.
  const claimShort = !lessonMissed && barredCalls.some((c) => c.kind === "win") ? shortWin(game, HUMAN) : null;
  const barredCallWhy = (c: Claim) => (lessonMissed ? missedWinWhy(game) : c.kind === "win" && claimShort ? shortWinWhy(game, claimShort, false) : barredWhy(c, me, gameFeats, claimTile));


  // Learned bots decide their claims through the network (async); a resolve
  // already under way for this discard ignores a second call.
  const resolving = useRef<GameState | null>(null);
  const resolve = async (humanClaim: Claim | null) => {
    if (online) {
      online.send({ t: "claim", step: online.table.step, claim: humanClaim as WireClaim });
      return;
    }
    // Choosing again after 嗌錯: the others' answers as they were.
    if (rechoose) {
      if (rechoose.before !== game) return;
      setRechoose(null);
      settleClaim(game, rechoose.decisions, humanClaim, rechoose.first);
      return;
    }
    if (!botDecisions || resolving.current === game) return;
    resolving.current = game;
    const decisions = botDecisions.slice();
    decisions[HUMAN] = humanClaim;
    for (let seat = 1; seat < SEATS; seat++) {
      const net = learnedBot(seat);
      // (If the network fails - a phone out of memory - its seat's usual bot answers.)
      if (net) decisions[seat] = await learnedClaim(net, game, seat).catch((e) => (console.warn("Learned claim failed", e), decisions[seat]));
    }
    // Who let a better call go by sees who's taking it, and may think again:
    // a bot (or 自動) joins a win then, the hand's ending; otherwise it stays
    // with what it chose.
    const chance = secondChance(game, decisions);
    const settled = chance && settleSecondChance(chance, decisions, (seat) => seat !== HUMAN || autoplay);
    const mine = settled?.asked[0];
    if (chance && settled && mine) {
      announceClaim(chance.by[0], decisions);
      setHeldChance({ game, decisions, call: chance.call, by: settled.by, claims: mine.claims });
      return;
    }
    // (Held for a second chance: it's the answer to that that's recorded.)
    if (humanClaims.length && !autoplay) recordMine(1, claimDecisionAction(game, humanClaim));
    // (A first choice: `first` is for one made again after a 嗌錯.)
    settleClaim(game, decisions, humanClaim, null);
  };
  // The discard resolved: your call (`claim`) with everyone else's answers -
  // a kong of yours held a beat first (see kongBeat), and a call taken back
  // paying if it costs (`first`, the first call you made on it - see
  // takeBackCosts).
  const settleClaim = (before: GameState, answers: (Claim | null)[], claim: Claim | null, first: Claim["kind"] | null) => {
    const decisions = answers.slice();
    decisions[HUMAN] = claim;
    const seat = winningClaimSeat(before, decisions);
    if (seat !== null) announceClaim(seat, decisions);
    // (What's chosen after a 嗌錯 stands - one take-back to a discard, as
    // online: `first` is only there on a choice made again.)
    if (seat === HUMAN && claim?.kind === "kong" && !autoplay) return setKongBeat({ before, decisions, first: first ?? "kong", stands: first !== null });
    advance(first ? remakeClaim(before, decisions, HUMAN, claim, first) : resolveClaims(before, decisions));
    if (seat === HUMAN && claim && claim.kind !== "win" && first === null) setLastCall({ before, decisions, first: claim.kind });
  };
  const announceClaim = (seat: number, decisions: (Claim | null)[]) => {
    showBurst(seat, game.phase.kind === "claims" && game.phase.robKong ? "搶槓" : claimLabel(decisions[seat]!));
    if (decisions[seat]!.kind !== "win" && game.phase.kind === "claims") sayCall(seat, decisions[seat]!.kind as CallKind, game.phase.from);
  };
  // Your answer to a second chance: its call, or null to let it go by after all.
  const answerChance = (claim: Claim | null) => {
    if (online) {
      online.send({ t: "claim", step: online.table.step, claim: claim as WireClaim });
      return;
    }
    if (!heldChance || heldChance.game !== game) return;
    setHeldChance(null);
    const decisions = heldChance.decisions.slice();
    // (Let it go by: any lesser call you'd made still stands, should the one taking it be taken back.)
    decisions[HUMAN] = claim ?? decisions[HUMAN];
    recordMine(1, claimDecisionAction(game, decisions[HUMAN]));
    // (Passed again: the call that's taking it has been shown already.)
    const wins = decisions.filter((d) => d?.kind === "win").length;
    if (wins > 1 && claim) showBurst(winningClaimSeat(game, decisions)!, game.phase.kind === "claims" && game.phase.robKong ? "搶槓" : wins >= 3 ? "三響" : "雙響");
    else if (claim) announceClaim(HUMAN, decisions);
    // A kong of yours: held a beat first (see kongBeat).
    if (claim?.kind === "kong" && winningClaimSeat(game, decisions) === HUMAN && !autoplay) return setKongBeat({ before: game, decisions, first: "kong" });
    advance(resolveClaims(game, decisions));
    if (claim && claim.kind !== "win") setLastCall({ before: game, decisions, first: claim.kind });
  };
  // Out of time: your pass stands. (Online the table keeps the time.)
  // (Waits while the setup page is up; starts again when it goes.)
  const chanceTimeout = useRef(answerChance);
  chanceTimeout.current = answerChance;
  useEffect(() => {
    if (!heldChance || setupOpen) return;
    const id = window.setTimeout(() => chanceTimeout.current(null), SECOND_CHANCE_S * 1000);
    return () => window.clearTimeout(id);
  }, [heldChance, setupOpen]);
  // The game it was held on replaced (a new game): it goes with it.
  useEffect(() => {
    if (heldChance && heldChance.game !== game) setHeldChance(null);
  }, [heldChance, game]);

  // 嗌錯: take back your call and choose again on the same discard - your
  // chow or pung until you discard; a kong only in its beat, before its
  // replacement's drawn. Free unless you end with less than you first called
  // (see takeBackCosts).
  // (Online, the table keeps your call and says when it can go back.)
  const canRetract = lesson
    ? false
    : online
    ? !!online.table.options?.turn?.retract || !!online.table.options?.retract
    : playFeatures(game).takeBack !== false && ((!!kongBeat && !kongBeat.stands) ||
      (!!lastCall &&
      game.phase.kind === "turn" &&
      game.phase.seat === HUMAN &&
      lastCall.decisions[HUMAN]?.kind !== "kong" &&
      game.discardsMade === lastCall.before.discardsMade &&
      game.players[HUMAN].melds.length === lastCall.before.players[HUMAN].melds.length + 1));
  const retract = () => {
    if (online) {
      if (canRetract) online.send({ t: "retract", step: online.table.step });
      return;
    }
    // In a kong's beat: nothing's been made - straight back to the choice.
    if (kongBeat) {
      if (kongBeat.stands) return;
      setKongBeat(null);
      setRechoose(kongBeat);
      return;
    }
    if (!lastCall || !canRetract) return;
    // The discard back on the table, as it was (anything paid since handed back).
    const kept = lastCall.before.tableBonuses?.length ?? 0;
    const now = game.tableBonuses ?? [];
    const refund = now.slice(kept).filter((b) => b.paid);
    if (refund.length) setTotals((t) => t.map((v, i) => v - refund.reduce((sum, b) => sum + b.deltas[i], 0)));
    const back: GameState = { ...lastCall.before, tableBonuses: lastCall.before.tableBonuses?.map((b, i) => ({ ...b, paid: now[i]?.paid ?? b.paid })) };
    paidBonuses.current.keys = new Set([...paidBonuses.current.keys].filter((k) => Number(k) < kept));
    const { decisions, first } = lastCall;
    // The only call you had: nothing to choose again - let go at once.
    if (claimOptions(back, HUMAN).length === 1) return settleClaim(back, decisions, null, first);
    // (No fresh clock for choosing again: what the taken-back call's turn had
    // left, RECHOOSE_MIN_MS at least - as an online table has it.)
    const had = timerEnds.current?.endsAt;
    if (had !== undefined) timerEnds.current = { for: back, endsAt: Math.max(had, Date.now() + RECHOOSE_MIN_MS) };
    advance(back);
    setRechoose({ before: back, decisions, first });
  };
  // A kong's beat run out: it's made, its replacement drawn.
  // (Held while the setup page's up: nothing touches the game till Start.)
  useEffect(() => {
    if (!kongBeat || setupOpen) return;
    if (kongBeat.before !== game) return setKongBeat(null);
    const id = window.setTimeout(() => {
      setKongBeat(null);
      advance(remakeClaim(kongBeat.before, kongBeat.decisions, HUMAN, kongBeat.decisions[HUMAN], kongBeat.first));
    }, KONG_BEAT_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kongBeat, game, setupOpen]);
  // Choosing again, and the game's moved on another way (a new game): let it go.
  useEffect(() => {
    if (rechoose && rechoose.before !== game) setRechoose(null);
  }, [rechoose, game]);

  const me = game.players[HUMAN];
  // Your hand as its waits are read (振聽 in the bar): see waitingHand.
  const myWaitingHand = waitingHand(me.hand, game.phase, HUMAN);
  // 換牌: the swapping before the first draw (see PlaySwap). The dealer's two
  // dice tumble first (swapRolling), one then the other; then you pick the
  // tiles to give from your hand (swapHand, places in it) and, on your take,
  // the face-down tiles from the others' piles (swapPicks, places per pile).
  // The round's takes (see the flights below): each flies to a row by its
  // taker's hand and stays there till the round ends - so nobody gives for
  // the next round before they've had what they took (swapFlying), and
  // nobody takes while tiles are still in the air (swapAirborne).
  const [flown, setFlown] = useState<Set<number>>(new Set());
  const [landed, setLanded] = useState<Set<number>>(new Set());
  // The flights' news - set off, landed - gathered for a moment and taken
  // in together: a take's tiles all go (and land) at once, each saying so,
  // and the table was drawn again for every tile.
  const newsDue = useRef<{ flown: number[]; landed: number[]; timer: number }>({ flown: [], landed: [], timer: 0 });
  const flightNews = useRef((kind: "flown" | "landed", id: number) => {
    const due = newsDue.current;
    due[kind].push(id);
    if (due.timer) return;
    due.timer = window.setTimeout(() => {
      const { flown: off, landed: down } = due;
      newsDue.current = { flown: [], landed: [], timer: 0 };
      const added = (s: Set<number>, ids: number[]) => (ids.every((id) => s.has(id)) ? s : new Set([...s, ...ids]));
      if (off.length) setFlown((s) => added(s, off));
      if (down.length) setLanded((s) => added(s, down));
    });
  }).current;
  useEffect(() => () => window.clearTimeout(newsDue.current.timer), []);
  // (Quick swap's takes held where they lay aren't in the air.)
  const swapAirborne = flights.some((f) => !f.waiting && !landed.has(f.id));
  // A taken tile joins its new hand as it lands, not before: till then each
  // hand is drawn without the tiles still flying to it.
  const incoming = (seat: number) => flights.filter((f) => f.to === seat).map((f) => f.real);
  const comingToMe = useMemo(() => incoming(HUMAN), [flights]); // eslint-disable-line react-hooks/exhaustive-deps
  const myMove = seated && waitedOn && game.phase.kind === "turn" && game.phase.seat === HUMAN && !swapSettling;
  // 花糊 open on a bonus tile not yet replaced: 花糊 or 補花, nothing else
  // (no throw, no kong) till then.
  const myFlowerPause = myMove && game.phase.kind === "turn" && !!game.phase.owed;
  const myTurn = myMove && !myFlowerPause;
  // The dealer's first draw, kept out of sight while the swap settles.
  const heldDraw = (seat: number) => (swapSettling && game.phase.kind === "turn" && game.phase.seat === seat && game.phase.drawn ? game.phase.drawn : null);
  const swapDeal = swapPhase && dealFresh && swapPhase.round === 1 && swapPhase.stage === "give" && swapPhase.piles.every((p) => !p) ? JSON.stringify([game.dealer, game.dealerStreak, game.roundWind, game.dice, swapPhase.dice]) : null;
  const [swapRolling, setSwapRolling] = useState(false);
  const swapRolledFor = useRef<string | null>(null);
  // (Before the screen's drawn too: no frame of the swap before its dice.)
  useLayoutEffect(() => {
    if (!swapDeal || rolling || setupOpen || swapRolledFor.current === swapDeal) return;
    swapRolledFor.current = swapDeal;
    setSwapRolling(true);
  }, [swapDeal, rolling, setupOpen]);
  // Timed from when the swap's dice are on screen - after the deal's own
  // dice (rolling) - so both throws are seen in full.
  useEffect(() => {
    if (!swapRolling || rolling) return;
    const id = window.setTimeout(() => setSwapRolling(false), swapDiceMs(speed === "fast" ? 0.6 : 1));
    return () => window.clearTimeout(id);
  }, [swapRolling, rolling, speed]);
  // Your give - and its suggestion - only once both throws are seen: the
  // deal's dice, then the swap's own (else the pick is made before the
  // dice have said how many).
  // (Dice still to be thrown count too: a new deal's first frame comes
  // before its dice are set rolling.)
  const dicePending =
    (!!game.dice && rolledFor.current !== dealKey && dealFresh && game.phase.kind !== "over") || (swapDeal !== null && swapRolledFor.current !== swapDeal);
  const swapGiving =
    !!swapPhase &&
    seated &&
    !autoplay &&
    !rolling &&
    !swapRolling &&
    !dicePending &&
    !swapFlying &&
    // (Nor while last round's takes are still sliding into the hand: the
    // next give's picks lift once they're in.)
    !swapJoining &&
    swapPhase.stage === "give" &&
    !swapPhase.piles[HUMAN];
  // Your take: your turn at the piles, nothing still in the air.
  const myTake = !!swapPhase && seated && !autoplay && !swapRolling && !swapAirborne && swapPhase.stage === "take" && swapPhase.taker === HUMAN;
  const [swapHand, setSwapHand] = useState<number[]>([]);
  const [swapPicks, setSwapPicks] = useState<number[][]>([[], [], [], []]);
  // A step of the swap - in this deal (a new game's first step looks just
  // like the last game's, and mustn't keep its picks).
  const swapStep = swapPhase ? JSON.stringify([game.dealer, game.dealerStreak, game.roundWind, game.dice, swapPhase.round, swapPhase.stage, swapPhase.taker]) : "";
  // Your turn to give: a suggestion comes picked already - your loneliest
  // tiles (the bots' rule of thumb) - and a few more by what you might go
  // for (斷么, 混一色...; see givePlans), one tap each to try; tap tiles to
  // change any of it. `givePlanAt`: the plan picked (null once you've
  // changed it, or cleared it).
  const [givePlanList, setGivePlanList] = useState<GivePlan[]>([]);
  const [givePlanAt, setGivePlanAt] = useState<number | null>(null);
  const placesOf = (tiles: Tile[]) => {
    const used = new Set<number>();
    return tiles.map((t) => {
      const i = handTiles.findIndex((h, j) => !used.has(j) && sameTile(h, t));
      used.add(i);
      return i;
    });
  };
  useEffect(() => {
    setSwapPicks([[], [], [], []]);
    if (!swapGiving) {
      setGivePlanList([]);
      setGivePlanAt(null);
      return setSwapHand([]);
    }
    const plans = givePlans(handTiles, swapPhase!.count);
    setGivePlanList(plans);
    setGivePlanAt(0);
    setSwapHand(placesOf(plans[0].tiles));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapStep, swapGiving]);
  const nextGivePlan = () => {
    if (!givePlanList.length) return;
    const at = ((givePlanAt ?? -1) + 1) % givePlanList.length;
    setGivePlanAt(at);
    setSwapHand(placesOf(givePlanList[at].tiles));
  };
  const givePlan = { names: givePlanList.map((p) => p.name), at: givePlanAt };
  // Every take, flown: as it lands, the tiles taken all fly at once from
  // the piles they lay in to a row by the taker's hand - above your
  // concealed hand for yours, in front of the wall for the others' - in
  // groups by who gave them, left to right as those players sit, a gap
  // between groups: so you see who gave whom what. Face up if they're yours
  // to see (what you took, and your own tiles wherever they go), else face
  // down. There they stay till the round's over, then join their hands.
  // Till it sets off a tile stays drawn in its pile (`flown`: the ones that
  // have).
  // The last take of a round ends it - the piles leave the felt at once - so
  // that take's tiles are drawn where they lay (`ghost`: each pile's length)
  // until they're all down (the table flies them from the ghost itself).
  const [ghost, setGhost] = useState<number[] | null>(null);
  // The order each seat's row lays its givers' groups in (see giverOrder, below).
  const [rowOrder, setRowOrder] = useState<Record<number, number[]>>({});
  useEffect(() => {
    if (ghost && !flights.some((f) => f.ghost && !landed.has(f.id))) setGhost(null);
  }, [ghost, flights, landed]);
  const swapPiles = swapPhase?.piles ?? null;
  const swapTakenBy = swapPhase?.takenBy;
  // Online, the picks your last take sent (places per pile, yours turned):
  // the order its tiles come into your hand (see the flights below).
  const tookPicks = useRef<number[][] | null>(null);
  // Before the screen's drawn: a take shows its tiles flying from the very
  // frame it's made - never a frame of the taker's wall already grown, or
  // the piles already gapped.
  useLayoutEffect(() => {
    const prev = pilesSeen.current;
    pilesSeen.current = { phase: swapPhase, hand: me.hand.slice() };
    const was = prev.phase;
    if (!was || was.stage !== "take") return;
    // The taken: what this take took - or, the round over, all that was
    // left, which the last taker took.
    const fresh: { g: number; i: number; taker: number }[] = [];
    const roundOver = !swapPhase || swapPhase.round !== was.round;
    if (roundOver)
      was.piles.forEach((pile, g) => pile?.forEach((t, i) => t && fresh.push({ g, i, taker: was.taker })));
    else
      swapTakenBy?.forEach((row, g) =>
        row.forEach((taker, i) => {
          if (taker !== null && was.takenBy?.[g]?.[i] == null && was.piles[g]?.[i]) fresh.push({ g, i, taker });
        })
      );
    if (!fresh.length) return;
    if (roundOver) setGhost(was.piles.map((p) => p?.length ?? 0));
    const now = Date.now();
    const next: Flight[] = [];
    // Online, the others' piles are backs: what you took you see only as it
    // reaches your hand - the tiles new there, each to the flight from the
    // place it was taken from (see takenFaces).
    const back = (t: Tile) => t.suit === BLANK.suit && t.rank === BLANK.rank;
    const blindTaken = fresh.filter((f) => f.taker === HUMAN && back(was.piles[f.g]![f.i]!));
    const faces = blindTaken.length && net ? takenFaces(blindTaken, prev.hand, me.hand, net.toTable, tookPicks.current) : null;
    if (blindTaken.length) tookPicks.current = null;
    const realOf = (g: number, i: number) => {
      const t = was.piles[g]![i]!;
      return faces?.get(`${g}:${i}`) ?? t;
    };
    for (const taker of new Set(fresh.map((f) => f.taker))) {
      const theirs = fresh.filter((f) => f.taker === taker);
      // Each lands in its giver's group in the taker's row (placed below).
      const givers = [...new Set(theirs.map((f) => f.g))];
      theirs.forEach((f) => {
        const real = realOf(f.g, f.i);
        const tile = handSeen && (taker === HUMAN || f.g === HUMAN) && !back(real) ? real : null;
        // Its pile showed its back (anyone's but your own standing one): face up, it turns over on the way.
        const shownFace = f.g === HUMAN && handSeen;
        next.push({
          id: now + next.length,
          to: taker,
          real,
          seat: f.g,
          place: f.i,
          ghost: roundOver,
          tile,
          flip: !!tile && !shownFace,
          row: { group: givers.indexOf(f.g) },
        });
      });
    }
    // Quick swap: a take's tiles stay where they lay (greyed) - and the
    // round's last take sets them all off together, its own with them.
    // (Online, as the table's set: the view a phone's sent has no swapRules.)
    const quick = quickSwap(online ? online.table.settings.swapRules : game.swapRules);
    if (quick && !roundOver) next.forEach((f) => (f.waiting = true));
    setFlights((f) => [...(roundOver ? f.map((x) => (x.waiting ? { ...x, waiting: false, ghost: true, greyed: true } : x)) : f), ...next]);
    // The round over: its rows stay a moment, then every tile joins its hand.
    if (roundOver) {
      const id = window.setTimeout(() => {
        // Yours slide down from your row into your hand.
        setFlights([]);
        setFlown(new Set());
        setLanded(new Set());
        setRowOrder({});
        setSwapJoining(true);
        joinClear.current = window.setTimeout(() => setSwapJoining(false), HAND_SLIDE_MS + 150);
      }, SWAP_FLIGHT_MS + 200 + SWAP_ROUND_HOLD_MS);
      roundClear.current = id;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapPiles, swapTakenBy, swapPhase?.round, swapPhase?.stage]);
  const roundClear = useRef(0);
  const joinClear = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(roundClear.current);
      window.clearTimeout(joinClear.current);
    },
    []
  );
  // A new deal (a new game mid-swap, say) leaves nothing of the last one
  // flying or waiting to land - else the swap would wait for it forever.
  // (The deal: who deals, the streak, the round, the dice - the same all
  // hand long, swapping included.)
  const dealSeen = JSON.stringify([game.dealer, game.dealerStreak, game.roundWind, game.dice]);
  const lastDeal = useRef(dealSeen);
  useEffect(() => {
    if (lastDeal.current === dealSeen) return;
    lastDeal.current = dealSeen;
    window.clearTimeout(roundClear.current);
    window.clearTimeout(joinClear.current);
    setSwapJoining(false);
    setFlights([]);
    setFlown(new Set());
    setLanded(new Set());
    setGhost(null);
    setRowOrder({});
    pilesSeen.current = { phase: null, hand: [] };
  }, [dealSeen]);

  // Each taken tile's place in its taker's row: in its giver's group, in its
  // pile's order (keeping a take's formations apart - see swapOrder), the
  // givers' groups in the order they sit along the row (giverOrder). The
  // WebGL table flies it there (play3d/), timed from here.
  useLayoutEffect(() => {
    const pending = flights.filter((f) => f.row && f.row.place === undefined && !f.waiting);
    if (!pending.length) return;
    const placed = new Map<number, Flight>();
    for (const f of pending) {
      const group = pending.filter((x) => x.to === f.to && x.row!.group === f.row!.group);
      const order = swapSlots(SIDES[f.seat], SIDES[f.to], group.map((x) => x.place));
      placed.set(f.id, { ...f, row: { ...f.row!, place: order.indexOf(f.place) } });
    }
    setFlights((all) => all.map((f) => placed.get(f.id) ?? f));
    const takers = [...new Set(pending.map((f) => f.to))];
    setRowOrder((o) => {
      const next = { ...o };
      for (const taker of takers) {
        const theirs = flights.filter((f) => f.to === taker && f.row && !f.waiting);
        const givers = [...new Map(theirs.map((f) => [f.row!.group, { side: SIDES[f.seat], key: f.row!.group }])).values()];
        next[taker] = giverOrder(SIDES[taker], givers);
      }
      return next;
    });
    const quick = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    for (const id of placed.keys()) {
      window.setTimeout(() => flightNews("flown", id), 0);
      window.setTimeout(() => flightNews("landed", id), quick ? 1 : SWAP_FLIGHT_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flights, rowOrder]);

  // Your give: in the order they sit in your hand, each flying down from its
  // place there to its place in your pile (see GLMine.given).
  const [glGiven, setGlGiven] = useState<GLMine["given"]>(null);
  // Let go once it's down: kept, it played again whenever one of those tiles
  // was taken (quick swap leaves it in your pile, greyed - and for a moment
  // its place was empty, so the table started its fall over).
  const givenDown = !!glGiven && !!swapPhase?.piles[HUMAN];
  useEffect(() => {
    if (!givenDown) return;
    const id = window.setTimeout(() => setGlGiven(null), 1200);
    return () => window.clearTimeout(id);
  }, [givenDown, glGiven]);
  const giveSwap =(picked: number[] = swapHand) => {
    if (!swapPhase || picked.length !== swapPhase.count) return;
    // Online, once per give (the table's state, with your pile, comes back).
    if (online && swapSent.current?.step === online.table.step) return;
    const order = [...picked].sort((a, b) => a - b);
    const nth = order.map((i) => handTiles.slice(0, i).filter((t) => sameTile(t, handTiles[i])).length);
    setGlGiven({ key: Date.now(), tiles: order.map((i) => handTiles[i]), from: order, nth, count: handTiles.length });
    if (online) {
      const rid = online.send({ t: "give", step: online.table.step, tiles: order.map((i) => handTiles[i]) as WireTiles });
      // Not sent: the next tap tries again.
      if (rid === false) return;
      swapSent.current = { step: online.table.step, rid };
      return;
    }
    advance(swapGive(game, HUMAN, order.map((i) => handTiles[i]), Math.random, true));
  };
  // Your take: the tiles you tapped - or, one tap, an even take of blind picks.
  const takeSwap = (picks: number[][] = swapPicks) => {
    if (!swapPhase) return;
    if (online && net) {
      if (swapSent.current?.step === online.table.step) return;
      // By the table's seats.
      const rid = online.send({ t: "take", step: online.table.step, picks: [0, 1, 2, 3].map((t) => picks[net.toLocal(t)]) });
      if (rid !== false) {
        swapSent.current = { step: online.table.step, rid };
        tookPicks.current = picks;
      }
      return;
    }
    advance(swapTake(game, HUMAN, picks));
  };
  // Out of time on the swap (see the turn timer): your picks if they're
  // complete, else the tiles a bot would give - or an even take of blind picks.
  const swapTimeout = useRef(() => {});
  swapTimeout.current = () => {
    if (!swapPhase) return;
    if (swapPhase.stage === "give") {
      if (swapHand.length === swapPhase.count) return giveSwap();
      const used = new Set<number>();
      const picked = botGive(handTiles, swapPhase.count).map((t) => {
        const i = handTiles.findIndex((h, j) => !used.has(j) && sameTile(h, t));
        used.add(i);
        return i;
      });
      return giveSwap(picked);
    }
    try {
      swapTake(game, HUMAN, swapPicks);
      return takeSwap();
    } catch {
      return takeSwap(evenTake(swapPhase, HUMAN, takersAfter(swapPhase, game.dealer)));
    }
  };
  // 快換: your take comes by itself, an even take, after AUTO_TAKE_MS (and
  // after your give's landed, as a bot's would) - unless you've tapped a tile
  // to pick by hand. (Online too, by the table's 快換.)
  const autoTakeMs =
    myTake && !setupOpen && quickSwap(online ? online.table.settings.swapRules : game.swapRules) && swapPicks.every((p) => !p.length)
      ? AUTO_TAKE_MS
      : null;
  const autoTake = useRef(() => {});
  autoTake.current = () => swapPhase && takeSwap(evenTake(swapPhase, HUMAN, takersAfter(swapPhase, game.dealer)));
  useEffect(() => {
    if (autoTakeMs === null) return;
    const giveLeft = glGiven ? Math.max(0, glGiven.key + SWAP_PACE_MS.given - Date.now()) : 0;
    const id = window.setTimeout(() => autoTake.current(), Math.max(autoTakeMs, giveLeft));
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTakeMs, swapStep]);
  // Online: the step a give or take was last sent for - no second one for it,
  // unless the table turned it down (or said no to something, not saying
  // what): then it may go again, and a give's tiles don't fly.
  const swapSent = useRef<{ step: number; rid: string } | null>(null);
  const refused = online?.refused ?? null;
  useEffect(() => {
    const sent = swapSent.current;
    if (!refused || !sent || refused.id < openedAt.current || (refused.rid !== undefined && refused.rid !== sent.rid)) return;
    swapSent.current = null;
  }, [refused?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Your drawn tile, set apart on your turn - online too while the table
  // plays it for you (自動), when it isn't waiting on you.
  const drawn = handSeen && game.phase.kind === "turn" && game.phase.seat === HUMAN && !swapSettling ? game.phase.drawn : null;
  const forbidden = myTurn ? forbiddenDiscards(game) : [];
  // Tiles you can't throw right now: 食替, a locked 叮 hand's anything-but-
  // the-draw, and, with 叮 armed, anything that wouldn't leave you ready.
  const forced = myTurn ? riichiForcedDiscard(game) : null;
  // (No 立直 in the first lessons: it has a lesson of its own.)
  // (A lesson shows 立直 only on the step that teaches it.)
  const lessonRiichi = !!lesson && turnButtons(step, game).riichi;
  const riichiTiles = useMemo(() => (myTurn && (!lesson || lessonRiichi) ? riichiDiscards(game, HUMAN) : []), [game, myTurn, lesson, lessonRiichi]);
  const isForbidden = (t: Tile) =>
    forbidden.some((f) => sameTile(f, t)) || (forced !== null && !sameTile(forced, t)) || (riichiArmed && !riichiTiles.some((r) => sameTile(r, t)));
  // Out of time on your turn (see the turn timer) - read as it runs out, so a
  // 叮 armed since it started still declares: with the tile you've picked,
  // else the draw, else any that leaves you ready. Else the draw, or the
  // advisor's discard.
  const turnTimeout = useRef(() => {});
  turnTimeout.current = () => {
    // (Out of time on 花糊: it's declared, as the table does for you online.)
    if (myFlowerPause) return doTurn({ kind: "flowerWin" });
    if (riichiArmed && riichiTiles.length) {
      const ready = (t: Tile | null | undefined): t is Tile => !!t && riichiTiles.some((r) => sameTile(r, t));
      const pick = selected !== null ? handTiles[selected] : null;
      return doTurn({ kind: "discard", tile: [pick, drawn].find(ready) ?? riichiTiles[0], riichi: true });
    }
    const tile = drawn && !isForbidden(drawn) ? drawn : rateDiscardsFor(game, HUMAN, ADVISOR)[0].tile;
    advance(applyTurnMove(game, { kind: "discard", tile }));
  };

  // Record my play: one of your decisions, if it was a real choice.
  const recordMine = (kind: 0 | 1, action: number) => {
    // (HKTW's 16-tile play only: the model and its export know no other style.)
    if (!record || online || scoredByStyle(game)) return;
    const mask = legalActions(game, HUMAN);
    if (mask.reduce((n, m) => n + m, 0) < 2) return;
    void recordDecision({ obs: encodeObservation(game, HUMAN), mask, action, kind, hand: handId.current });
  };

  const doTurn = (move: TurnMove) => {
    if (online) {
      online.send({ t: "move", step: online.table.step, move: move as WireMove });
      setSelected(null);
      setRiichiArmed(false);
      return;
    }
    if (lesson) {
      const why = gateTurn(step, game, move, lesson.bg);
      if (why) {
        refuse(why);
        setSelected(null);
        return;
      }
      // (A hand played out moves on only with its end.)
      if (step?.act.kind !== "play") nextStep();
    }
    recordMine(0, turnMoveAction(move));
    if (move.kind === "selfDraw") showBurst(HUMAN, "自摸");
    else if (move.kind === "flowerWin") showBurst(HUMAN, "花糊");
    else if (move.kind === "discard" && move.riichi) showBurst(HUMAN, riichiWord);
    else if (move.kind === "concealedKong" || move.kind === "addedKong") showBurst(HUMAN, "槓");
    advance(applyTurnMove(game, move));
  };

  // Bot pacing: one move per botDelay(), and a discard nobody (the human
  // included) can claim moves on by itself.
  useEffect(() => {
    if (online) {
      // The server plays the bots; a locked 叮 hand still throws its draw by
      // itself - unless there's a kong it may make (JP: one keeping its waits).
      const phase = game.phase;
      if (!myTurn || phase.kind !== "turn" || !me.riichi || canWin(me, undefined, game) || !phase.drawn) return;
      if (online.table.options?.turn?.kongs?.length) return;
      const tile = phase.drawn;
      const id = window.setTimeout(() => doTurn({ kind: "discard", tile }), 700);
      return () => window.clearTimeout(id);
    }
    // (Nothing moves while a new game's rules are being set.)
    if (rolling || swapRolling || setupOpen || lessonHold) return;
    const phase = game.phase;
    // The swapping done, the hand starts once its last rows have joined
    // their hands.
    if (swapSettling) return;
    if (phase.kind === "swap") {
      const factor = SPEEDS[speed].factor;
      const bot = (seat: number) => seat !== HUMAN || autoplay;
      if (phase.stage === "give") {
        // Not till the last round's tiles are in hand (flown, and slid in).
        if (swapFlying || swapJoining) return;
        // On autoplay yours go first, as a bot would pick them but laid out
        // as when you give them - each flying from your hand to your pile
        // (the bots follow, the game moved on).
        if (autoplay && seated && !phase.piles[HUMAN]) {
          const id = window.setTimeout(() => {
            const used = new Set<number>();
            const picked = botGive(handTiles, phase.count).map((t) => {
              const i = handTiles.findIndex((h, j) => !used.has(j) && sameTile(h, t));
              used.add(i);
              return i;
            });
            giveSwap(picked);
          }, 900 * factor);
          return () => window.clearTimeout(id);
        }
        // The bots lay out their tiles together.
        const givers = [0, 1, 2, 3].filter((seat) => !phase.piles[seat] && bot(seat));
        if (!givers.length) return;
        const id = window.setTimeout(() => {
          let g = game;
          for (const seat of givers) g = swapGive(g, seat, botGive(g.players[seat].hand, phase.count));
          advance(g);
        }, 900 * factor);
        return () => window.clearTimeout(id);
      }
      if (!bot(phase.taker)) return;
      // Not while the last take's tiles are still in the air.
      if (swapAirborne) return;
      // Nor while your give's still flying down to your pile: it lands first.
      const giveLeft = glGiven ? Math.max(0, glGiven.key + SWAP_PACE_MS.given - Date.now()) : 0;
      const id = window.setTimeout(() => {
        advance(swapTake(game, phase.taker, evenTake(phase, phase.taker, takersAfter(phase, game.dealer))));
      }, giveLeft + (quickSwap(game.swapRules) ? 650 : 1100) * factor);
      return () => window.clearTimeout(id);
    }
    let move: (() => void) | null = null;
    let delay = PASS_DELAY_MS;
    if (phase.kind === "turn" && phase.seat !== HUMAN && learnedBot(phase.seat)) {
      // A learned bot asks its network (async), then moves after a steady pause.
      let cancelled = false;
      let timer = 0;
      const seat = phase.seat;
      // (If the network fails - a phone out of memory - its seat's usual bot moves.)
      void learnedTurnMove(learnedBot(seat)!, game)
        .catch((e) => (console.warn("Learned move failed", e), botTurnFor(game, bots[seat]!).move))
        .then((m) => {
          if (cancelled) return;
          timer = window.setTimeout(() => {
            if (m.kind === "selfDraw" || m.kind === "flowerWin") {
              showBurst(seat, m.kind === "flowerWin" ? "花糊" : "自摸");
            } else if (m.kind === "discard" && m.riichi) {
              showBurst(seat, riichiWord);
              sayRiichi(seat);
            } else if (m.kind === "concealedKong" || m.kind === "addedKong") showBurst(seat, "槓");
            advance(applyTurnMove(game, m));
          }, botDelay(0.4, phase.drawn === null) * SPEEDS[speed].factor);
        });
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }
    if (phase.kind === "turn" && (phase.seat !== HUMAN || autoplay)) {
      // Decide a moment in, so the pause can match how hard the choice was
      // - that moment taken off it, so the pace is as it was.
      const factor = SPEEDS[speed].factor;
      const asked = performance.now();
      let timer = 0;
      const think = window.setTimeout(() => {
        const waited = performance.now() - asked;
        // (A lesson's bots throw what they draw: the wall's laid out for it.)
        const { move: m, difficulty } = scripted && phase.seat !== HUMAN ? { move: lessonBotTurn(game, lesson!.lesson.rig)!, difficulty: 0.2 } : botTurnFor(game, phase.seat === HUMAN ? autoBot : bots[phase.seat]!);
        timer = window.setTimeout(() => {
          if (m.kind === "selfDraw" || m.kind === "flowerWin") {
            showBurst(phase.seat, m.kind === "flowerWin" ? "花糊" : "自摸");
          } else if (m.kind === "discard" && m.riichi) {
            showBurst(phase.seat, riichiWord);
            sayRiichi(phase.seat);
          } else if (m.kind === "concealedKong" || m.kind === "addedKong") showBurst(phase.seat, "槓");
          advance(applyTurnMove(game, m));
        }, Math.max(0, botDelay(difficulty, phase.drawn === null) * factor - waited));
      }, BOT_THINK_AFTER_MS * factor);
      return () => {
        window.clearTimeout(think);
        window.clearTimeout(timer);
      };
    } else if (
      phase.kind === "turn" &&
      game.players[HUMAN].riichi &&
      !canWin(game.players[HUMAN], undefined, game) &&
      !(liveTilesLeft(game) > 0 && kongOptions(game.players[HUMAN], phase, game).length > 0)
    ) {
      // Your locked 叮 hand throws the draw by itself - unless there's a kong
      // it may make (JP: one keeping its waits): that's yours to choose.
      const tile = riichiForcedDiscard(game);
      if (tile) move = () => advance(applyTurnMove(game, { kind: "discard", tile }));
      delay = 700;
    } else if (phase.kind === "claims" && (humanClaims.length === 0 || autoplay)) {
      // On autoplay your seat's call is the autoplay bot's.
      const mine = autoplay && humanClaims.length ? botClaimFor(game, HUMAN, autoBot) : null;
      move = () => resolve(mine);
      // Someone had a call to weigh: they take a moment either way; a call
      // that's coming lets the discard land first.
      // (Your greyed call, too - so it's seen.)
      const pondered = [1, 2, 3].some((seat) => seat !== phase.from && claimOptions(game, seat).length > 0) || barredCalls.length > 0;
      const called = mine !== null || botDecisions?.some((d) => d !== null);
      delay = called ? CLAIM_DELAY_MS : pondered ? PONDER_DELAY_MS + Math.random() * 300 : PASS_DELAY_MS;
    }
    if (!move) return;
    const id = window.setTimeout(move, delay * SPEEDS[speed].factor);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, rolling, swapRolling, swapFlying, swapJoining, swapSettling, swapAirborne, myTurn, autoplay, setupOpen, lessonHold]);

  // The turn timer (off by default): runs only while the human has to
  // decide, and on running out passes on a call or throws the drawn tile.
  // (Not while the deal's dice are rolling: no tap is taken then, so the
  // dealer's first turn isn't timed until they've landed.)
  const deciding = !autoplay && !setupOpen && !rolling && (myTurn || myFlowerPause || humanClaims.length > 0 || swapGiving || myTake);
  // What the timer runs for: a move - or, on 換牌, your give or take (the
  // bots giving alongside you don't restart it).
  const timerFor: unknown = swapPhase ? [game.dealer, game.dealerStreak, game.roundWind, swapPhase.round, swapPhase.stage, swapPhase.taker].join() : game;
  const [localClock, setClock] = useState<Clock | null>(null);
  const [localCountdown, setCountdown] = useState<Countdown | null>(null);
  // 換牌's give and take always have SWAP_TIMER_S; a move, the turn timer.
  const onSwap = game.phase.kind === "swap";
  const limit = onSwap ? SWAP_TIMER_S : timer;
  // Online, the server's deadline (it moves for you when it passes).
  const deadline = online?.table.deadline ?? null;
  const onlineTotal = onSwap ? SWAP_TIMER_S : online?.table.secondChance ? SECOND_CHANCE_S : (online?.table.settings.timer ?? 0);
  // (A time chip played this hand: the clock may read that much over the timer.)
  const onlineMost = onlineTotal ? onlineTotal + (online?.table.chips?.length ? TIME_CHIP_MS / 1000 : 0) : 0;
  const countdown = !online ? localCountdown : deadline !== null && onlineTotal ? { total: onlineTotal, endsAt: deadline } : null;
  // (Never more than the timer: the table's deadline can add the swap's waits to it.)
  const clock = !online ? localClock : deadline !== null ? { endsAt: deadline, cap: onlineMost || Infinity } : null;
  // (When this decision's clock ends - kept, so the time chip can add to it:
  // the same decision runs on from there; a new one starts a fresh clock.)
  const timerEnds = useRef<{ for: unknown; endsAt: number } | null>(null);
  const [chipTick, setChipTick] = useState(0);
  useEffect(() => {
    if (online) return;
    if (!limit || !deciding) {
      setClock(null);
      setCountdown(null);
      timerEnds.current = null;
      return;
    }
    const running = timerEnds.current;
    const endsAt = running && running.for === timerFor ? running.endsAt : Date.now() + limit * 1000;
    timerEnds.current = { for: timerFor, endsAt };
    const total = Math.max(limit, Math.ceil((endsAt - Date.now()) / 1000));
    setClock({ endsAt, cap: total });
    setCountdown({ total, endsAt });
    const id = window.setTimeout(
      () => {
        if (game.phase.kind === "swap") {
          swapTimeout.current();
        } else if (game.phase.kind === "claims") {
          resolve(null);
        } else if (game.phase.kind === "turn") {
          turnTimeout.current();
        }
      },
      Math.max(0, endsAt - Date.now())
    );
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerFor, limit, deciding, chipTick]);
  // The time chip, as at a poker table: once a hand, with your clock nearly
  // out (under TIME_CHIP_FROM_MS left), ten seconds more. Shown only then -
  // not on every turn - and only while you still have it. Online the table
  // adds the time (and says who's used theirs); here it's this clock's own.
  const handKey = [game.dealer, game.dealerStreak, game.roundWind, JSON.stringify(game.dice ?? null)].join("/");
  const [chipUsedIn, setChipUsedIn] = useState<string | null>(null);
  const chipUsed = online ? online.table.you !== null && !!online.table.chips?.includes(online.table.you) : chipUsedIn === handKey;
  const chipClock = online
    ? seated && !autoplay && waitedOn && !online.table.secondChance && game.phase.kind !== "over" && online.table.phase === "playing"
      ? deadline
      : null
    : (localCountdown?.endsAt ?? null);
  const [chipDue, setChipDue] = useState(false);
  useEffect(() => {
    setChipDue(false);
    if (chipClock === null || chipUsed) return;
    const id = window.setTimeout(() => setChipDue(true), Math.max(0, chipClock - TIME_CHIP_FROM_MS - Date.now()));
    return () => window.clearTimeout(id);
  }, [chipClock, chipUsed]);
  const playChip = () => {
    if (online) return void online.send({ t: "extend", step: online.table.step });
    if (!timerEnds.current || chipUsed) return;
    timerEnds.current.endsAt = Math.max(timerEnds.current.endsAt, Date.now()) + TIME_CHIP_MS;
    setChipUsedIn(handKey);
    setChipTick((n) => n + 1);
    showBurst(HUMAN, TIME_CHIP_LABEL);
  };
  // Online: someone's used theirs - said at their seat.
  const chipSeats = online?.table.chips ?? [];
  const chipsSeen = useRef<number[] | null>(null);
  useEffect(() => {
    if (!online || !net) return;
    const before = chipsSeen.current;
    chipsSeen.current = chipSeats;
    if (before) for (const s of chipSeats) if (!before.includes(s)) showBurst(net.toLocal(s), TIME_CHIP_LABEL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chipSeats.join()]);
  // Online the table moves for you at its deadline, not knowing a 叮 is
  // armed here: declare it just before then.
  const armedBy = online && riichiArmed && myTurn ? deadline : null;
  useEffect(() => {
    if (armedBy === null) return;
    const id = window.setTimeout(() => turnTimeout.current(), Math.max(0, armedBy - Date.now() - 800));
    return () => window.clearTimeout(id);
  }, [armedBy]);

  // The hand sorted, with the just-drawn tile split off at the right.
  // The tile you won this hand with, if you did.
  const myWinTile = useMemo(() => {
    if (game.phase.kind !== "over") return null;
    const r = game.phase.result;
    return r.tile && (r.winner === HUMAN || r.alsoWon?.some((w) => w.winner === HUMAN)) ? r.tile : null;
  }, [game.phase]);
  const handView = useMemo(() => {
    const tiles = me.hand.slice();
    // Tiles still flying to you aren't in your hand yet - nor, the swap still
    // settling, your first draw.
    const held = heldDraw(HUMAN);
    for (const t of held ? [...comingToMe, held] : comingToMe) {
      const i = tiles.findIndex((h) => sameTile(h, t));
      if (i >= 0) tiles.splice(i, 1);
    }
    let drawnTile: Tile | null = null;
    // Set apart at the right: the tile just drawn - or, the hand won, the
    // one you won with (drawn or claimed), not sorted in among the rest.
    const apart = drawn ?? myWinTile;
    if (apart) {
      const i = tiles.findIndex((t) => sameTile(t, apart));
      if (i >= 0) drawnTile = tiles.splice(i, 1)[0];
    }
    return { sorted: sortTilesBy(tiles, sortOrder), drawnTile };
  }, [me.hand, drawn, myWinTile, comingToMe, swapSettling, sortOrder]); // eslint-disable-line react-hooks/exhaustive-deps
  const handTiles = useMemo(() => (handView.drawnTile ? [...handView.sorted, handView.drawnTile] : handView.sorted), [handView]);
  // Missed twice: the answer, shown on the table (and said, in place of the refusal).
  // (Hand indices as the table shows the row - sorted, the draw apart - as picks are.)
  const reveal = lesson && misses >= MISSES_TO_REVEAL ? revealFor(step, game, picked, { hand: handTiles, riichiArmed }) : null;
  const revealHand = new Set(reveal?.hand ?? []);
  // Hints: the Veteran's read of your discards - worked out once the frame
  // that shows your draw is up (it takes a while on a phone), then shown.
  // Till then, a read of this same turn if there's one: online the table's
  // news brings a new copy of the game, nothing in it changed.
  const rateFor = myTurn && hint && !me.riichi ? game : null;
  const [rated, setRated] = useState<{ game: GameState; ratings: ReturnType<typeof rateDiscardsFor> } | null>(null);
  useEffect(() => {
    if (rateFor) return afterPaint(() => setRated({ game: rateFor, ratings: rateDiscardsFor(rateFor, HUMAN, ADVISOR) }));
  }, [rateFor]);
  const sameTurn = (a: GameState, b: GameState) => a.discardsMade === b.discardsMade && tilesKey(a.players[HUMAN].hand) === tilesKey(b.players[HUMAN].hand);
  const ratings = rateFor && rated && (rated.game === rateFor || sameTurn(rated.game, rateFor)) ? rated.ratings : null;
  const bestDiscard = ratings?.[0]?.tile ?? null;
  // Hints underline one copy - the drawn tile when that's the pick.
  const hintIndex = bestDiscard
    ? handView.drawnTile && sameTile(handView.drawnTile, bestDiscard)
      ? handTiles.length - 1
      : handTiles.findIndex((t) => sameTile(t, bestDiscard))
    : -1;
  // Hints: tiles risky enough to mark red, by the Veteran's read of the table.
  const dangerous = useMemo(() => new Set((ratings ?? []).filter((r) => r.danger >= DANGER_MARK).map((r) => tileKey(r.tile))), [ratings]);
  // When you're ready (聽): what you're waiting on, how many of each are
  // still unseen, and its 番. Shown whether or not hints are on - any player
  // knows this - unless 聽 Waits is off.
  const waits = useMemo(() => {
    if (!waitsOn || !seated || myTurn || me.hand.length !== meldsNeeded(me, game) * 3 + 1) return null;
    const ws = waitValues(game, HUMAN);
    return ws.length ? ws : null;
  }, [game, me, myTurn, seated, waitsOn]);
  // The bar's 聽 keeps to one line (a second would shrink the table): its
  // 番 go when they don't fit - the card still shows them - and then, still
  // too long, it's cut short. Measured with them in, for these waits at
  // this size.
  const barWaitsRef = useRef<HTMLSpanElement>(null);
  const waitsKey = waits ? waits.map((w) => tileKey(w.tile)).join() : "";
  const [tightFor, setTightFor] = useState<string | null>(null);
  const waitsTight = !!waits && tightFor === waitsKey;
  // (Measured again, 番 back in, when the screen changes size.)
  const [resized, setResized] = useState(0);
  useLayoutEffect(() => {
    const el = barWaitsRef.current;
    if (!el) return;
    const over = el.scrollWidth > el.clientWidth;
    if (!waitsTight && over) setTightFor(waitsKey);
    // Cut short even so: its end fades out.
    el.classList.toggle("is-cut", waitsTight && over);
  }, [waits, waitsKey, waitsTight, resized]);
  useEffect(() => {
    const again = () => {
      setTightFor(null);
      setResized((n) => n + 1);
    };
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  // The same for a tile held down, or lifted, to throw - if throwing it
  // would leave you ready. (Held: one-tap discard throws it on letting go.)
  // A finger held on one of your tiles, your turn to throw (see TableGL's taps).
  const pressing = myTurn && !autoplay && !rolling && pressed !== null;
  const waitsAt = myTurn && !autoplay ? (pressed ?? selected) : null;
  const waitsTile = waitsAt !== null ? (handTiles[waitsAt] ?? null) : null;
  const tileWaits = useMemo(
    () => (waitsOn && waitsTile ? waitsAfterDiscard(game, HUMAN, waitsTile, riichiArmed) : []),
    [game, waitsTile, riichiArmed, waitsOn]
  );
  // 聽 Waits, on your turn: the tiles that would leave you ready if thrown
  // (by kind) - each with a green bar on its foot.
  const readyKinds = useMemo(() => {
    const out = new Set<string>();
    if (!waitsOn || !myTurn || autoplay || me.riichi) return out;
    const melds = meldsNeeded(me, game);
    for (const t of me.hand) {
      const key = tileKey(t);
      if (out.has(key)) continue;
      const at = me.hand.indexOf(t);
      if (handWaits(game, [...me.hand.slice(0, at), ...me.hand.slice(at + 1)], melds).length) out.add(key);
    }
    return out;
  }, [waitsOn, myTurn, autoplay, me, game]);
  const myShanten = useMemo(() => {
    if (!hint || !seated) return null;
    if (myTurn) return ratings?.[0]?.shanten ?? null;
    return me.hand.length === meldsNeeded(me, game) * 3 + 1 ? handShanten(game, me.hand, meldsNeeded(me, game)) : null;
  }, [hint, myTurn, ratings, me, seated, game]);

  // (A winning hand worth a win at this table - HK's 起糊 too. Online the
  // view carries the style and its rules, and the server checks again.)
  const canSelfDraw = myTurn && (lesson ? turnButtons(step, game).selfDraw : seatCanSelfDraw(game, HUMAN));
  // 花糊: on the bonus tile that makes your 7th or 8th flower, before it's
  // replaced (or a hand dealt seven, at its first draw).
  const canFlowerWin = (myTurn || myFlowerPause) && seatCanFlowerWin(game, HUMAN);
  // 九種九牌 (a match's abortive draws, JP): call the hand off on your first draw.
  const canNine = myTurn && !lesson && canAbortNine(game, HUMAN);
  // (A hand played out in a lesson shows it too, as a missed win off a discard is.)
  const selfDrawGrey = myTurn && !autoplay && (!lesson || step?.act.kind === "play") && selfDrawBarred(me, game);
  // A complete hand whose 自摸 is too short to call (JP's no 役, HK's under 起糊): greyed too, saying so.
  const selfDrawShort = myTurn && !autoplay && (!lesson || step?.act.kind === "play") && !canSelfDraw && !selfDrawGrey ? shortWin(game, HUMAN) : null;
  const myKongs = myTurn && liveTilesLeft(game) > 0 && (!lesson || turnButtons(step, game).kong) ? kongOptions(me, game.phase, game) : [];


  // `dragged`: a press carried along your row onto this tile - with
  // one-tap it throws it, as a tap; otherwise it's only picked (never the
  // second tap's throw).
  // A finger on your row (see TableGL's onPress): dragged off it altogether,
  // nothing stays lifted - the press and any tile picked before it.
  const pressTile = (index: number | null, dropped = false) => {
    setPressed(index);
    if (dropped) setSelected(null);
  };
  // A call from its button (the table's own passes go straight to resolve):
  // in a lesson, only the one its step teaches.
  const callClaim = (c: Claim | null) => {
    if (lesson) {
      const why = gateClaim(step, c, lesson.bg);
      if (why) {
        refuse(why);
        return;
      }
      if (step?.act.kind !== "play") nextStep();
    }
    void resolve(c);
  };
  const tapTile = (index: number, dragged = false) => {
    if (rolling) return;
    if (swapGiving) {
      // 換牌: picking the tiles to give.
      // As many as you like - 放牌 waits for exactly the number.
      setSwapHand((sel) => (sel.includes(index) ? sel.filter((i) => i !== index) : [...sel, index]));
      setGivePlanAt(null);
      return;
    }
    // 入門: a pick step's tap on your hand is an answer, not a move.
    // (Once it's answered, the hand waits on Next.)
    if (pickOn || (lesson && step?.act.kind === "pick")) {
      if (pickOn === "hand" && handTiles[index] !== BLANK) tryPick({ on: "hand", index, tile: handTiles[index] });
      return;
    }
    if (!myTurn || isForbidden(handTiles[index])) return;
    // 入門: a tile the step doesn't want isn't even lifted - the coach says why.
    if (lesson) {
      const why = gateTurn(step, game, { kind: "discard", tile: handTiles[index], ...(riichiArmed ? { riichi: true } : {}) }, lesson.bg);
      if (why) {
        refuse(why);
        setSelected(null);
        return;
      }
    }
    // One-tap throws straight away - except when declaring 叮, which always
    // takes the confirming second tap.
    if ((selected === index && !dragged) || (oneTap && !riichiArmed)) doTurn({ kind: "discard", tile: handTiles[index], ...(riichiArmed ? { riichi: true } : {}) });
    else setSelected(index);
  };

  // 換牌's give by sweeping (WebGL table): a press on a tile picks it - or,
  // already picked, lets it go - and each tile the finger then slides over
  // goes the same way, without lifting it.
  const sweepPicks = useRef(true);
  const sweepTile = (index: number, first: boolean) => {
    if (rolling || !swapGiving) return;
    if (first) sweepPicks.current = !swapHand.includes(index);
    const pick = sweepPicks.current;
    setSwapHand((sel) => (pick ? (sel.includes(index) ? sel : [...sel, index]) : sel.filter((i) => i !== index)));
    setGivePlanAt(null);
  };

  // Next hand: first any bot allowed to 投降 decides (and says so), then deal.
  const nextHandWithSurrenders = () => {
    if (online) {
      online.send({ t: "ready" });
      return;
    }
    let s = game;
    for (let seat = 1; seat < SEATS; seat++) {
      const holders = botSurrenders(s, seat, bots[seat]!);
      noteSurrender((s.lahs ?? []).filter((l) => l.pulled === String(seat) && holders.includes(Number(l.holder))));
      for (const holder of holders) s = surrender(s, holder, seat);
    }
    setSurrenderArmed(null);
    advance(nextHand(s));
  };

  // The rules a new game is dealt with - on the setup page.
  const StyleRules = STYLE_UI[playStyle].RulesSheet;
  const styleSummary = STYLE_UI[playStyle].rulesSummary;
  const ruleRows = (
    <>
              {/* The style - only for a new game. */}
              {setupOpen && !online && (
                <div className="play-menu-row play-menu-wide">
                  <span>
                    玩法 Style
                    <span className="play-menu-note"> · {`${STYLE_LABEL[playStyle].name}, ${STYLE_SHAPE[playStyle].handSize} tiles, ${STYLE_LABEL[playStyle].unit}`}</span>
                  </span>
                  <span className="play-menu-seg">
                    {STYLES.map((st) => (
                      <button key={st} type="button" className={playStyle === st ? "toggle-on" : undefined} aria-pressed={playStyle === st} onClick={() => {
                        setPlayStyle(st);
                        savePlayStyle(st);
                      }}>
                        {STYLE_LABEL[st].zh}
                      </button>
                    ))}
                  </span>
                </div>
              )}
              {setupOpen && !online && StyleRules && (
                <button type="button" className="play-menu-link play-menu-wide" onClick={() => setStyleRulesOpen(true)}>
                  <span>設定 {STYLE_LABEL[playStyle].zh} rules</span>
                  <span className="play-menu-value">{styleSummary?.(playStyleRules) ?? ""} ›</span>
                </button>
              )}
              {/* Who you play, and the swap: what's most often changed, first. */}
              <button
                type="button"
                className="play-menu-link"
                onClick={() => {
                  
                  setOpponentsOpen(true);
                }}
              >
                <span>Opponents</span>
                <span className="play-menu-value">{opponents.map((id) => shortName(botById(id))).join(" · ")} ›</span>
              </button>
              {feats.swap && (
              <button
                type="button"
                className="play-menu-link"
                onClick={() => {
                  
                  setSwapSheetOpen(true);
                }}
              >
                <span>換牌 Swap tiles</span>
                <span className="play-menu-value">{swapRules.winds.length ? swapRules.winds.map((w) => ["", "東", "南", "西", "北"][w]).join(" ") : "Off"} ›</span>
              </button>
              )}
              {feats.secondChance !== false && (
              <div className="play-menu-row">
                <span title="Passed a win, then someone calls the tile (another win only under 一炮多響), or passed a pung or kong, then a run is taking it: 5 seconds to change your mind">
                  再諗過 Second chance
                  <span className="play-menu-note"> · {secondChanceOn ? "passed a call? think again when it's taken" : "off"}</span>
                </span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={secondChanceOn === on ? "toggle-on" : undefined} aria-pressed={secondChanceOn === on} onClick={() => setSecondChanceOn(on)}>
                      {on ? "On" : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
              {!online && feats.luck && (
                <div className="play-menu-row">
                  <span title="A lucky deal leaning toward a big hand, lucky draws, and once you're ready your winning tile comes sooner. Golden Hand hands aren't counted in your record.">
                    神之手 Golden Hand
                    <span className="play-menu-note"> · {funLevel ? "lucky tiles for big hands - not in your record" : "off"}</span>
                  </span>
                  <span className="play-menu-seg">
                    {([null, ...FUN_LEVELS] as (FunLevel | null)[]).map((level) => (
                      <button key={String(level)} type="button" className={funLevel === level ? "toggle-on" : undefined} aria-pressed={funLevel === level} onClick={() => setFunLevel(level)}>
                        {level === null ? "Off" : level === "lucky" ? "Lucky" : level === "veryLucky" ? "Very" : "Blessed"}
                      </button>
                    ))}
                  </span>
                </div>
              )}
              {feats.riichi && !feats.riichiRules && (
              <div className="play-menu-row">
                <span title="After declaring 叮, drag along another player's rack to look at their tiles">
                  Peeking (after declaring 叮)
                  <span className="play-menu-note"> · {peekingOn ? "drag along a rack to look" : "off"}</span>
                </span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={peekingOn === on ? "toggle-on" : undefined} aria-pressed={peekingOn === on} onClick={() => setPeekingOn(on)}>
                      {on ? "On" : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
              {!scoredByStyle({ style: playStyle, styleRules: playStyleRules }) && (
              <div className="play-menu-row">
                <span>
                  Record my play
                  {record && recorded !== null && <span className="play-menu-note"> · {recorded}</span>}
                </span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button
                      key={String(on)}
                      type="button"
                      className={record === on ? "toggle-on" : undefined}
                      aria-pressed={record === on}
                      onClick={() => {
                        setRecord(on);
                        if (on) void countRecorded().then(setRecorded);
                      }}
                    >
                      {on ? "On" : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
              {record && (
                <button
                  type="button"
                  onClick={async () => {
                    const { text, count } = await exportRecorded();
                    const url = URL.createObjectURL(new Blob([text], { type: "application/x-ndjson" }));
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `mjwaits-my-play-${new Date().toISOString().slice(0, 10)}.jsonl`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setRecorded(count);
                  }}
                >
                  Export my play for training
                </button>
              )}
              {/* The rules hardly anyone changes, out of the way (none for 日麻). */}
              {moreRulesShown && (
              <button type="button" className="play-menu-link" aria-expanded={moreRules} onClick={() => setMoreRules((o) => !o)}>
                <span>More</span>
                <span className="play-menu-value">
                  {[feats.multiWin === undefined && "一炮多響", builtInMoney && "反雪", feats.kongBao && "包自摸", feats.tableBonuses && "獎池"].filter(Boolean).join(" · ")} {moreRules ? "‹" : "›"}
                </span>
              </button>
              )}
              {moreRules && moreRulesShown && (
                <>
              {feats.multiWin === undefined && (
              <div className="play-menu-row">
                <span>
                  一炮多響
                  <span className="play-menu-note"> · {multiWin ? "everyone off one discard wins" : "截胡: first in turn takes it"}</span>
                </span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={multiWin === on ? "toggle-on" : undefined} aria-pressed={multiWin === on}
                      onClick={() => {
                        setMultiWin(on);
                        setMultiWinSet(true);
                      }}
                    >
                      {on ? "On" : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
              {builtInMoney && (
              <div className="play-menu-row">
                <span title="Dealt into a 雙響 / 三響, then self-drew the next hand anyone won: 5 (or 10) back from each of those winners, into your new 拉 on them">
                  反雪
                  <span className="play-menu-note"> · {fanXue ? "5 back from each 雙響 winner (10 for 三響)" : "off"}</span>
                </span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={fanXue === on ? "toggle-on" : undefined} aria-pressed={fanXue === on} onClick={() => setFanXue(on)}>
                      {on ? "On" : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
              {feats.kongBao && (
              <div className="play-menu-row">
                <span title="Konged someone's discard, then self-drew off the kong's replacement (bonus tiles and more kongs on the way included): only that discarder pays - their own share">
                  包自摸
                  <span className="play-menu-note"> · {baoZimo ? "自摸 off a discard's kong: its discarder pays alone" : "off"}</span>
                </span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={baoZimo === on ? "toggle-on" : undefined} aria-pressed={baoZimo === on} onClick={() => setBaoZimo(on)}>
                      {on ? "On" : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
              {feats.tableBonuses && (
              <div className="play-menu-row">
                {/* Each draw everyone puts this much in; a 自摸 takes the lot. */}
                <span title="Each draw everyone puts this much in the pot; a 自摸 takes all of it">
                  獎池 Jackpot
                  {potNow > 0 && <span className="play-menu-note"> · {potNow} in it</span>}
                </span>
                <span className="play-menu-seg">
                  {[0, 5, 10].map((n) => (
                    <button key={n} type="button" className={jackpot === n ? "toggle-on" : undefined} aria-pressed={jackpot === n} onClick={() => setJackpot(n)}>
                      {n ? n : "Off"}
                    </button>
                  ))}
                </span>
              </div>
              )}
                </>
              )}
    </>
  );
  // Every rule as a first game has it.
  const resetRules = () => {
    setMultiWin(true);
    setFanXue(true);
    setBaoZimo(true);
    setSecondChanceOn(true);
    setPeekingOn(true);
    setJackpot(5);
    setSwapRules(DEFAULT_SWAP_RULES);
    setRandomOpponents(true);
    setOpponents(randomLineup());
    setRecord(false);
    setFunLevel(null);
  };
  const startNewGame = () => {
    // The game in progress kept aside (留局), as it last was, not ended.
    if (!online) {
      pendingSave.current?.();
      keepCurrent();
    }
    // (Nothing the last game was about to say is said in this one.)
    dropPendingSays();
    setTotals([0, 0, 0, 0]);
    history.current = [[], [], [], []];
    // A new game, new mysteries.
    setOpponents((o) => o.map((id) => (id.startsWith(MYSTERY_PREFIX) ? newMystery() : id)));
    setMenuOpen(false);
    setSelected(null);
    setChowChoice(false);
    setRiichiArmed(false);
    setLastCall(null);
    setResultHidden(false);
    // Nothing of the game left behind: its discards to review, a 投降 half
    // tapped, the hand its recorded moves belong to.
    movesSeen.current = { game: null, decisions: [] };
    setSurrenderArmed(null);
    handId.current = String(Date.now());
    const g = newGame({ multiWin, noFanXue: !fanXue, noBaoZimo: !baoZimo, noSecondChance: !secondChanceOn, swapRules, fun: funLevel ?? undefined, ...newGameStyle });
    ledgerFrom.current = g;
    const fresh = newPlayLedger(playerNames(opponents), g.dealer, undefined, undefined, g);
    setLedger({ ...fresh, events: playEvents(null, g, fresh.seats) });
    setGame(g);
  };

  // The pond whose newest tile is up for claiming (not when robbing a kong:
  // that tile was never discarded).
  // The newest discard: from whichever pond just grew - not from the claim
  // window, which online is often settled before this phone sees it (no
  // drop, no pin, no bubble for most bot discards). Gone once it's claimed
  // or the hand ends. Online, a discard whose claim window passed unseen
  // still flashes in the bubble for a moment.
  // (Seen as the table's drawn - not after, from an effect, which drew it
  // all a second time for every discard.)
  const pondsSeen = useRef<{ sizes: number[] | null; latest: { seat: number; count: number; tile: Tile; id: number } | null; flash: { seat: number; tile: Tile; id: number } | null }>({ sizes: null, latest: null, flash: null });
  const sizes = game.players.map((p) => p.discards.length);
  const prevSizes = pondsSeen.current.sizes;
  if (!prevSizes || sizes.some((n, i) => n !== prevSizes[i])) {
    pondsSeen.current.sizes = sizes;
    const seat = prevSizes ? sizes.findIndex((n, i) => n > prevSizes[i]) : -1;
    if (seat >= 0) {
      const tile = game.players[seat].discards[sizes[seat] - 1];
      const id = Date.now();
      pondsSeen.current.latest = { seat, count: sizes[seat], tile, id };
      if (online && game.phase.kind !== "claims") pondsSeen.current.flash = { seat, tile, id };
    }
  }
  const latest = pondsSeen.current.latest;
  // Each flash gone a moment after its discard (a newer one stays its own while).
  const [flashDone, setFlashDone] = useState(0);
  const flashId = pondsSeen.current.flash?.id ?? 0;
  useEffect(() => {
    if (!flashId) return;
    const id = window.setTimeout(() => setFlashDone(flashId), FLASH_MS);
    return () => window.clearTimeout(id);
  }, [flashId]);
  const flash = flashId > flashDone ? pondsSeen.current.flash : null;
  const discardFrom =
    game.phase.kind === "over" ? null : latest && game.players[latest.seat].discards.length === latest.count ? latest.seat : null;
  // The finished hand, with its scores as the card shows them (online, as the server sent them).
  const shownResult: ResultView | null = useMemo(() => {
    if (net) return net.result;
    if (game.phase.kind !== "over") return null;
    const { alsoWon, score, styleScore, ...r } = game.phase.result;
    return {
      ...r,
      score: winScoreView({ score, styleScore }),
      ...(alsoWon ? { alsoWon: alsoWon.map((w) => ({ winner: w.winner, score: winScoreView(w), scoreError: w.scoreError, ...(w.bao !== undefined ? { bao: w.bao, ...(w.baoRule ? { baoRule: w.baoRule } : {}) } : {}) })) } : {}),
    };
  }, [game, net]);
  // (Nobody yet while the swap settles: the dealer's turn begins once it has.)
  const activeSeat = swapSettling ? null : game.phase.kind === "turn" ? game.phase.seat : game.phase.kind === "claims" ? game.phase.from : null;
  const over = game.phase.kind === "over";
  const result = over ? shownResult : null;
  // What each bot was up to, from its hand now it's face up (see botThoughts)
  // - with why, where its personality isn't a secret (or a network's).
  // (Not a laid-out lesson's: its bots only throw what they draw.)
  const thoughts = result && !scripted
    ? botSeats
        .map((seat) => {
          const bot = bots[seat]!;
          const all = botThoughts(game, seat, mysteryStyle(bot) || learnedStyle(bot) ? null : bot);
          return { seat, lines: all.slice(0, 2).map((t) => thoughtLine(t, (s) => (isMe(s) ? "you" : nameOf(s)))) };
        })
        .filter((x) => x.lines.length > 0)
    : [];
  // You won this hand: your tiles topple flat, as everyone's on the table do.
  const iWon = !!result && !!result.tile && (result.winner === HUMAN || !!result.alsoWon?.some((w) => w.winner === HUMAN));
  // The tile you won with, shown first: the one you drew, or the last of its kind.
  const winIndex = !iWon
    ? -1
    : handView.drawnTile && sameTile(handView.drawnTile, result!.tile!)
      ? handTiles.length - 1
      : handTiles.map((t) => sameTile(t, result!.tile!)).lastIndexOf(true);
  // The card held back while the table shows how the hand ended - only when
  // it ends in front of you (a game opened already over shows it at once).
  const [cardHeld, setCardHeld] = useState(false);
  const wasOver = useRef(over);
  // Before the screen updates (a layout effect), so the card never shows
  // for a frame first.
  useLayoutEffect(() => {
    const ended = over && !wasOver.current;
    wasOver.current = over;
    if (!ended) return;
    setCardHeld(true);
    const won = game.phase.kind === "over" && game.phase.result.winner !== null;
    const t = window.setTimeout(() => setCardHeld(false), won ? WIN_SHOW_MS : DRAW_SHOW_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  // 我的紀錄: your record across games, added to as each hand you play ends
  // (watching doesn't count) - with any big pattern won for the first time,
  // for the result card.
  const [playRecord, setPlayRecord] = useState(loadRecord);
  const [recordOpen, setRecordOpen] = useState(false);
  const [milestones, setMilestones] = useState<string[]>([]);
  const recordedOver = useRef(over);
  useEffect(() => {
    const ended = over && !recordedOver.current;
    recordedOver.current = over;
    if (!over) setMilestones([]);
    if (!ended || !result || !seated) return;
    // A 神之手 Golden Hand hand was dealt lucky: not one for your record.
    if (game.fun) return;
    // 我的紀錄 is in HKTW's 台: another style's hands (番, its own patterns) stay out.
    if (scoredByStyle(game)) return;
    const opponents: Opponent[] = [1, 2, 3].map((seat) => {
      const bot = bots[seat];
      if (!bot) return { seat, key: `people:${nameOf(seat)}`, name: nameOf(seat) };
      if (mysteryStyle(bot)) return { seat, key: "mystery", name: "Mystery" };
      return { seat, key: bot.id, name: nameOf(seat) };
    });
    const { record: next, firsts } = addHand(loadRecord(), result, opponents);
    saveRecord(next);
    setPlayRecord(next);
    setMilestones(firsts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  // On autoplay the next hand deals itself once the result has been up a while.
  useEffect(() => {
    // (Not behind a new game's setup page: the game stays as it was till Start.)
    if (!autoplay || !over || cardHeld || online || setupOpen) return;
    const t = window.setTimeout(() => nextHandWithSurrenders(), AUTOPLAY_NEXT_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, over, cardHeld, game, setupOpen]);
  // Online, between hands: whether you've said you're ready, and who hasn't.
  const meReady = !!online && online.table.you !== null && online.table.ready.includes(online.table.you);
  const notReady = online && net ? online.table.waitingOn.filter((s) => s !== online.table.you).map((s) => nameOf(net.toLocal(s))) : [];
  const tilesLeft = settled?.left ?? liveTilesLeft(game);
  const tilesLeftLabel = String(tilesLeft).padStart(2, "0");

  // (A match - JP - shows each seat's points instead: from 25000, not from 0.)
  const total = (seat: number) =>
    game.match ? (
      <span className={`play-total is-points${game.match.points[seat] < 0 ? " is-neg" : ""}`}>{game.match.points[seat]}</span>
    ) : (
      <span className={`play-total${totals[seat] < 0 ? " is-neg" : ""}`}>{totals[seat] > 0 ? `+${totals[seat]}` : totals[seat]}</span>
    );

  // The 拉 a seat holds, as chips: who it's on (their avatar character, or 你
  // for you) and its value - red when it's on you, green when it's yours.
  // One given up (投降) stays a moment, struck through.
  const lahChips = (seat: number) => {
    const held = (l: Lah) => l.holder === String(seat);
    const live = (game.lahs ?? []).filter(held).map((l) => ({ l, ended: false }));
    const ended = surrendered.filter((x) => x.shown && held(x.lah) && !live.some(({ l }) => l.pulled === x.lah.pulled)).map((x) => ({ l: x.lah, ended: true }));
    return [...live, ...ended].map(({ l, ended }) => {
      const on = Number(l.pulled);
      const who = initialOf(on);
      const tone = on === HUMAN ? " is-on-you" : seat === HUMAN ? " is-yours" : "";
      return ended ? (
        <span key={l.pulled} className={`play-lah${tone} is-ended`} role="status" title={`${nameOf(on)} 投降: ${nameOf(seat)}'s 拉 of ${l.value} ends`}>
          <s>
            拉{who} {l.value}
          </s>
          <span className="play-lah-gone">投降</span>
        </span>
      ) : (
        <span key={l.pulled} className={`play-lah${tone}`} title={`${nameOf(seat)} 拉 ${nameOf(on)}: ${l.value} (${l.count} in a row)`}>
          拉{who} {l.value}
        </span>
      );
    });
  };

  // Online: a person whose phone has dropped, or whom the table is playing for.
  const seatTag = (seat: number) => {
    if (!online || !net) return null;
    const t = net.toTable(seat);
    const info = online.table.seats[t];
    if (online.table.auto.includes(t)) return <span className="play-away">auto</span>;
    if (info?.kind === "human" && !info.connected) return <span className="play-away">away</span>;
    return null;
  };

  // The dealer's chip, with their run of wins and draws (連莊) on it.
  // (A match's dealer is 親: its 本場 count is in the bar.)
  const dealerChip = game.match ? <span className="play-dealer">莊</span> : game.dealerStreak > 0 ? <span className="play-dealer is-streak">莊連{game.dealerStreak}</span> : <span className="play-dealer">莊</span>;

  // 起莊: who dealt the game's first hand - a gold wedge in the table's
  // corner at their left.
  const firstDealer = game.firstDealer ?? 0;
  // Whoever has the walkie-talkie: a pulsing mic by their name.
  const talkChip = (seat: number) =>
    online && net && online.voice.talking?.seat != null && net.toLocal(online.voice.talking.seat) === seat ? (
      <span className="play-talking" role="status" aria-label="Talking">
        <MicIcon />
      </span>
    ) : null;
  // A bot's name card - flat, over the corner of the table like a HUD.
  const badge = (seat: number) => (
    <span
      className={`play-badge at-${SIDES[seat]}${activeSeat === seat ? " is-active" : ""}${plaqueHeld === seat ? " is-held" : ""}${cue?.seats?.includes(seat) || pickedSeats.includes(seat) || reveal?.seats?.includes(seat) ? " is-pointed" : ""}${pickOn === "seat" ? " is-pickable" : ""}`}
      {...plaqueHold(seat)}
      {...(pickOn === "seat" ? { onClick: () => tryPick({ on: "seat", seat }) } : {})}
    >
      <span className="play-badge-wind">{WIND_CHARS[seatWind(seat, game.dealer)]}</span>
      {bots[seat] && <Avatar bot={bots[seat]!} colour={colours[seat].plaque} />}
      <span className="play-badge-name">
        <span className="play-badge-name-text">{nameOf(seat)}</span>
        <span className="play-badge-chips">
          {talkChip(seat)}
          {seatTag(seat)}
          {seat === game.dealer && dealerChip}
          {game.players[seat].riichi && <span className="play-riichi">{riichiWord}</span>}
          {wonFrom === seat && <span className="play-dealt-in">出銃</span>}
          {peekers.includes(seat) && (
            <span className="play-peek-eye" role="status" aria-label="Peeking at you" title="Peeking at you">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </span>
          )}
          {lahChips(seat)}
        </span>
        {bubbles[seat] && (
          <span key={bubbles[seat].id} className="play-bubble" role="status" style={{ "--bubble-ms": `${bubbleMs(bubbles[seat].text)}ms` } as CSSProperties}>
            {bubbles[seat].text}
          </span>
        )}
      </span>
      {total(seat)}
    </span>
  );

  // Who's holding a tile just drawn (online, the table says so - not which).
  const drewSeat =
    game.phase.kind === "turn" && (game.phase.drawn !== null || ("drew" in game.phase && game.phase.drew)) ? game.phase.seat : null;
  // The tile a seat won with (to lay sideways in its hand), if it won.
  const wonWith = (seat: number) =>
    result && result.tile && (result.winner === seat || result.alsoWon?.some((w) => w.winner === seat)) ? result.tile : null;
  // A tile won off a discard: the one who threw it (not a kong robbed - that
  // tile never lay in a pond). It's gone to a winner; with more than one,
  // the one tile is shown with you if you won, else with the first of them
  // - the others hold a ghost of it.
  const wonFrom = result && result.tile && result.winner !== null && result.from !== null && !result.robKong ? result.from : null;
  const wonHolder = wonFrom === null ? null : wonWith(HUMAN) && seated ? HUMAN : result!.winner;
  // On your take: a tile of a pile picked, or put back.
  const pickFrom = (seat: number, i: number) => {
    if (!swapPhase) return;
    setSwapPicks((now) => {
      const has = now[seat].includes(i);
      if (!has && now.flat().length >= swapPhase.count) return now;
      return now.map((p, g) => (g !== seat ? p : has ? p.filter((x) => x !== i) : [...p, i]));
    });
  };
  // While swapping (or its last tiles are still to fly), the felt where the
  // discards go shows the piles.
  const showPiles = !!swapPhase || (!!ghost && game.discardsMade === 0);

  // What a peek's showing: online, as the server sent it.
  const sentPeek = online?.table.view?.peek;
  const peeked = peekSeat === null ? null : online ? (sentPeek && net?.toLocal(sentPeek.seat) === peekSeat ? sentPeek : null) : peekView(game, peekSeat);
  // What's been seen stays for the tiles to settle back with: this hand's only.
  if (!canPeek) (peekLast.current = null), (peekKongs.current = {});
  else if (peeked && peekSeat !== null) (peekLast.current = peeked), (peekKongs.current[peekSeat] = peeked.kongs);
  const peekTiles = peeked?.tiles ?? (peekHold?.closing ? (peekLast.current?.tiles ?? null) : null);

  // The WebGL table: what's on the table, for its WebGL tiles - each seat's
  // standing hand, melds and bonus tiles, the ponds, the spotlight and your row.
  // A riichi table's melds (JP): where each one's called tile came from, as its owner sees it
  // (the next seat on, their right) - laid sideways there.
  const calledFrom = (seat: number, melds: GameMeld[]) =>
    playFeatures(game).sidewaysCalls ? { calledFrom: melds.map((m) => (m.from === null || m.concealed ? null : CALLED_FROM[(m.from - seat + 4) % 4] ?? null)) } : {};
  const glWall = (seat: number): GLWall => {
    const p = game.players[seat];
    const hidden = p.hand.some((t) => t === BLANK);
    // (God mode: every hand lies open all along - nothing to tip over.)
    const god = watch?.mode === "god";
    const down = (over || god) && !hidden;
    const choosing = online?.table.settings.reveal === false;
    const topple = god ? { at: 0, step: 0, dur: 0 } : wonWith(seat) ? TOPPLE_WINNER : result?.winner === null || choosing ? TOPPLE_DRAW : TOPPLE_OTHERS;
    return {
      topple,
      count: over ? p.hand.length : p.hand.length - incoming(seat).length - (heldDraw(seat) ? 1 : 0),
      tiles: down || (corner && !hidden) ? p.hand : null,
      drawnTile: game.phase.kind === "turn" && game.phase.seat === seat ? game.phase.drawn : null,
      drew: !over && drewSeat === seat && !swapSettling,
      down,
      winningTile: wonWith(seat),
      ...(wonFrom !== null && wonWith(seat) && seat !== wonHolder ? { winGhost: true } : {}),
      melds: p.melds,
      ...calledFrom(seat, p.melds),
      // (JP declares a 暗槓 face up - its middle two shown, as at any riichi table.)
      // (Online too: the server sends a JP 暗槓's tiles though the hand comes blank.)
      hideConcealed: playFeatures(game).concealedKongShown ? false : hidden || (!over && !watch),
      ...(playFeatures(game).concealedKongShown ? { kongsShown: true } : {}),
      flowers: settled?.flowers[seat] ?? p.flowers,
      wallGrow: SIDES[seat] === "top" ? 1 : sideWallGrow(p.melds.length),
      ...(peekKongs.current[seat] ? { glassKongs: peekKongs.current[seat], peekOpen: !!peeked && peekSeat === seat } : {}),
    };
  };
  // 見牌: the tile you're holding - held a moment, not tapped - its copies lit.
  const focusAt = seenCopies && pressing && heldLong ? pressed : null;
  const pondFocus = focusAt !== null ? (handTiles[focusAt] ?? null) : null;
  const feltFocus = seenCopies && seenHeld ? tileOfFace(seenHeld.face) : null;
  // The 叮s in a pond: where each fell - its own at its declaring tile - by
  // whose it was.
  const dingsIn = (seat: number) =>
    dingMarks === "off"
      ? []
      : [0, 1, 2, 3]
          .filter((o) => game.players[o].riichi?.ponds)
          .map((o) => ({ at: game.players[o].riichi!.ponds![seat], by: SIDES[o] }));
  const glPond = (seat: number) => ({
    // (A tile won off this pond: its place kept, an outline - see GLPond.wonLast.)
    tiles: showPiles ? [] : wonFrom === seat ? [...game.players[seat].discards, result!.tile!] : game.players[seat].discards,
    ...(wonFrom === seat && !showPiles ? { wonLast: true } : {}),
    riichiAt: game.players[seat].riichi?.discard,
    pinLast: discardFrom === seat,
    dings: dingsIn(seat),
    dingMark: dingMarks === "row" ? ("row" as const) : ("bar" as const),
  });
  const spot =
    game.phase.kind === "claims"
      ? { tile: game.phase.tile, seat: game.phase.from, key: `c${game.discardsMade}` }
      : flash && game.phase.kind !== "over"
        ? { tile: flash.tile, seat: flash.seat, key: `f${flash.id}` }
        : null;
  // 換牌's piles, the rows by each hand, and the tiles flying between them.
  const glPile = (seat: number): GLPile | undefined => {
    const pile = swapPhase?.piles[seat] ?? (ghost?.[seat] ? Array<null>(ghost[seat]).fill(null) : null);
    if (swapRolling || !pile) return undefined;
    // (Not a tile already in the air: once its flight's placed, the table
    // draws it flying - drawn in its pile too it showed twice for a frame
    // or two, till the flight was marked off.)
    const held = new Map(flights.filter((f) => f.seat === seat && !flown.has(f.id) && f.row?.place === undefined).map((f) => [f.place, f.tile]));
    const standing = seat === HUMAN && handSeen && !corner;
    return {
      slots: pile.map((slot, i) => {
        const t = slot ?? (held.has(i) ? (held.get(i) ?? "back") : null);
        return t && t !== "back" && standing ? t : t ? "back" : null;
      }),
      standing,
      picked: swapPicks[seat],
      pickable: !!(swapPhase && myTake && seat !== HUMAN),
      taken: pile.map((_, i) => flights.some((f) => (f.waiting || f.greyed) && f.seat === seat && f.place === i)),
    };
  };
  const rowGroups = (seat: number) => {
    const theirs = flights.filter((f) => f.to === seat && f.row && !f.waiting);
    const present = [...new Set(theirs.map((f) => f.row!.group))];
    return { theirs, groups: (rowOrder[seat] ?? present.sort((a, b) => a - b)).filter((g) => present.includes(g)) };
  };
  const glRow = (seat: number): GLSwapRow | undefined => {
    const { theirs, groups } = rowGroups(seat);
    if (!theirs.length) return undefined;
    return {
      groups: groups.map((g) => {
        const fs = theirs.filter((f) => f.row!.group === g);
        const face = fs.find((x) => x.tile)?.tile ?? null;
        const at = fs.map((_, j) => fs.find((x) => x.row!.place === j));
        return { tiles: at.map((f) => f?.tile ?? face), shown: at.map((f) => !!f && landed.has(f.id)) };
      }),
    };
  };
  const glFlights: GLFlight[] = flights
    .filter((f) => f.row?.place !== undefined && !landed.has(f.id))
    .map((f) => ({ id: f.id, from: SIDES[f.seat], place: f.place, to: SIDES[f.to], group: rowGroups(f.to).groups.indexOf(f.row!.group), slot: f.row!.place!, tile: f.tile, flip: !!f.flip, greyed: !!f.greyed }));
  const glView: GLTableView = {
    focus: pondFocus === BLANK ? null : (pondFocus ?? feltFocus),
    // (Its own pond's from its declaring tile; a 叮 from before the melds
    // were kept lights no meld.)
    safeSince: (() => {
      const r = plaqueHeld !== null ? game.players[plaqueHeld].riichi : undefined;
      // (日麻: a 立直 player's own throws are all 現物 - 振聽 - so its whole pond stays lit.)
      const ownAll = !!playFeatures(game).riichiRules;
      if (r?.ponds) return Object.fromEntries([0, 1, 2, 3].map((s) => [SIDES[s], { pond: ownAll && s === plaqueHeld ? 0 : r.ponds![s], meld: r.melds?.[s] ?? Infinity }]));
      // 入門: a step's 現物 - the 立直 seat's whole pond, and everyone's since.
      const cr = plaqueHeld === null && cue?.safe !== undefined ? game.players[cue.safe].riichi : undefined;
      return cr?.ponds ? Object.fromEntries([0, 1, 2, 3].map((s) => [SIDES[s], { pond: s === cue!.safe ? 0 : cr.ponds![s], meld: cr.melds?.[s] ?? Infinity }])) : null;
    })(),
    // (入門: the pond tiles a step points at, and those you've picked.)
    ...(() => {
      const ids = [...ringIds(cue?.ring, game), ...picked.flatMap((p) => (p.on === "pond" ? [`pond:${SIDES[p.seat]}:${p.index}`] : [])), ...(reveal?.pond ?? [])];
      return ids.length ? { point: ids } : {};
    })(),
    walls: { right: glWall(1), top: glWall(2), left: glWall(3) },
    ponds: { bottom: glPond(HUMAN), right: glPond(1), top: glPond(2), left: glPond(3) },
    dingColours: { bottom: colours[HUMAN].felt, right: colours[1].felt, top: colours[2].felt, left: colours[3].felt },
    mine: {
      tiles: handTiles.map((t, i) => ({
        tile: t === BLANK ? null : t,
        drawn: handView.drawnTile !== null && i === handTiles.length - 1,
        // (Your picks to give only while you're picking: once given, the
        // places they name are other tiles' for a moment.)
        // (A finger held on one of yours lifts that one instead.)
        selected: (pressing ? pressed === i : selected === i) || (swapGiving && swapHand.includes(i)) || picked.some((p) => p.on === "hand" && p.index === i),
        // (入門: the tiles a step points at lit, the rest dimmed.)
        hint: i === hintIndex || (t !== BLANK && lit.has(tileKey(t))) || revealHand.has(i),
        ready: t !== BLANK && readyKinds.has(tileKey(t)) && !isForbidden(t),
        danger: hint && myTurn && dangerous.has(tileKey(t)),
        barred: isForbidden(t) || (lit.size > 0 && (t === BLANK || !lit.has(tileKey(t)))) || (revealHand.size > 0 && !revealHand.has(i) && !picked.some((p) => p.on === "hand" && p.index === i)),
        winner: i === winIndex,
        enabled: ((myTurn || swapGiving) && !isForbidden(t) && !autoplay) || (pickOn === "hand" && t !== BLANK),
      })),
      melds: me.melds,
      ...calledFrom(HUMAN, me.melds),
      hideConcealed: !handSeen,
      flowers: settled?.flowers[HUMAN] ?? me.flowers,
      toppled: iWon,
      drawKey: String(tilesLeft),
      winLead: winIndex >= 0 ? WIN_TILE_LEAD : 0,
      hints: hint,
      sliding: !!swapPhase || swapFlying || swapJoining,
      // (Each deal by its table hand online; here by its dice, dealer and
      // round - all kept the whole hand, its last takes still joining.)
      deal: JSON.stringify([online?.table.hand ?? null, game.dice ?? null, game.dealer, game.dealerStreak, game.roundWind]),
      given: swapPhase?.piles[HUMAN] ? glGiven : null,
    },
    spotlight: spot ? { tile: spot.tile, from: SIDES[spot.seat], key: spot.key } : null,
    piles: showPiles ? { bottom: glPile(HUMAN), right: glPile(1), top: glPile(2), left: glPile(3) } : null,
    rows: { bottom: glRow(HUMAN), right: glRow(1), top: glRow(2), left: glRow(3) },
    flights: glFlights,
    ...(corner ? { corner: { bottom: glWall(HUMAN) } } : {}),
    ...(canPeek ? { peek: { side: peekHold?.side ?? null, at: peekHold?.at ?? 0, tiles: peekTiles, ...(peekHold?.closing ? { closing: true } : {}), ...(leanSide ? { lean: true } : {}) } } : {}),
  };

  // Your ways to make a run with the discard - each run once (with only one,
  // 上 takes it at once; the choice shows only when there's a real choice).
  const chows = humanClaims
    .filter((c): c is Extract<Claim, { kind: "chow" }> => c.kind === "chow")
    .filter((c, i, all) => all.findIndex((d) => tilesKey(sortTiles([...d.tiles])) === tilesKey(sortTiles([...c.tiles]))) === i);
  const otherClaims = humanClaims.filter((c) => c.kind !== "chow");

  return (
    <div className={`play-screen${swapGiving ? " is-sweeping" : ""}`}>
      <div className={`play-table${corner ? " is-corner" : ""}${canTalk ? " has-talk" : ""}${leanSide && !peekHold?.closing ? " is-peeking" : ""}`} ref={tableRef}>
        <div className="play-corner">
          <button type="button" className="play-icon-button" onClick={onExit} aria-label="Leave the table" title="Leave">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          {/* (A lesson has no game menu: its table is the lesson's.) */}
          {!lesson && (
          <button type="button" className="play-icon-button" onClick={() => {
              setMenuOpen((o) => !o);
              setConfirmNew(false);
            }} aria-label="Game menu" aria-expanded={menuOpen}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 7h14M5 12h14M5 17h14" />
            </svg>
          </button>
          )}
          {/* Online: quick reactions for the table, and who's watching. */}
          {online && seated && (
            <button type="button" className={`play-icon-button${reacting ? " is-on" : ""}`} onClick={() => {
              online.chat.setOpen(false);
              setReacting((r) => !r);
            }} aria-label="Send a reaction" aria-expanded={reacting}>
              😊
            </button>
          )}
          {online && <TableChat chat={online.chat} onOpen={() => setReacting(false)} />}
          {watch && online && (
            <ObservePicker
              observe={watch}
              names={online.table.seats.map(seatName)}
              winds={[0, 1, 2, 3].map((s) => WIND_CHARS[seatWind(s, online.table.view?.dealer ?? 0)])}
              onOpen={() => {
                setMenuOpen(false);
                online.chat.setOpen(false);
              }}
            />
          )}
          {/* Watching, the hands not shown: ask the host to see them all. */}
          {online && !watch && <SeeAllAsk table={online.table} send={online.send} host={online.host} />}
          {/* Who's watching: one or two by name (the count past that) - and
              whoever's just started, said outright for a few seconds. */}
          {/* Someone's talking and this phone's sound is asleep (back from another
              app, say): a tap wakes it - this one says so. */}
          {online && online.voice.talking && online.voice.asleep && (
            <button type="button" className="play-watching is-talking play-tap-to-hear" onClick={() => wakeAudio()}>
              🔇 Tap to hear {online.voice.talking.name || "them"}
            </button>
          )}
          {/* Someone watching on the walkie-talkie: there's no name card of theirs for the mic to show by. */}
          {online && online.voice.talking && online.voice.talking.seat === null && online.voice.mine !== "live" && (
            <span className="play-watching is-talking" role="status">
              <MicIcon /> {online.voice.talking.name || "Someone watching"}
            </span>
          )}
          {online && online.table.watching > 0 && !(online.voice.talking?.seat === null && online.voice.mine !== "live") && (
            <span className={`play-watching${nowWatching ? " is-new" : ""}`} title={watcherNames.length ? `Watching: ${watcherNames.join(", ")}` : `${online.table.watching} watching`} role={nowWatching ? "status" : undefined}>
              👁 {nowWatching ? `${nowWatching} started watching` : watcherNames.length > 0 && watcherNames.length <= 2 ? watcherNames.join(", ") : online.table.watching}
            </span>
          )}
          {reacting && online && (
            <div className="play-reactions" role="menu">
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    online.send({ t: "react", r });
                    setReacting(false);
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
          {menuOpen && online && (
            <div className="play-menu">
              <p className="play-menu-note">
                Table {online.table.code} ·{" "}
                {scoredByStyle(game)
                  ? `${STYLE_LABEL[gameStyle(game)].zh} · ${STYLE_UI[gameStyle(game)].rulesSummary?.(engineFor(gameStyle(game)).rulesOf(game.styleRules) as never) ?? ""}`
                  : online.table.settings.multiWin
                    ? "一炮多響"
                    : "截胡"}{" "}
                · timer {online.table.settings.timer ? `${online.table.settings.timer}s` : "off"}
                {online.table.settings.swapRules?.winds.length && !scoredByStyle(game) ? ` · 換牌 ${online.table.settings.swapRules.winds.map((w) => WIND_CHARS[w as 1 | 2 | 3 | 4]).join("")}` : ""}
                {online.table.settings.jackpot && !online.table.settings.style ? ` · 獎池 ${online.table.settings.jackpot}` : ""}
                {online.table.settings.fanXue === false && !scoredByStyle(game) ? " · 反雪 off" : ""}
                {online.table.settings.baoZimo === false && !online.table.settings.style ? " · 包自摸 off" : ""}
                {online.table.settings.secondChance === false && playFeatures(game).secondChance !== false ? " · second chance off" : ""}
                {online.table.settings.reveal === false ? " · losing hands hidden" : ""}
                {online.table.settings.botSpeed && online.table.settings.botSpeed !== "normal" ? ` · bots ${SPEEDS[online.table.settings.botSpeed].label.toLowerCase()}` : ""}
                {online.table.watching > 0 && ` · ${online.table.watching} watching`}
              </p>
              {seated && (
                <>
                <div className="play-menu-row">
                  <span>{menuWords.hints}</span>
                  <span className="play-menu-seg">
                    {[false, true].map((on) => (
                      <button key={String(on)} type="button" className={hint === on ? "toggle-on" : undefined} aria-pressed={hint === on} onClick={() => setHint(on)}>
                        {on ? menuWords.on : menuWords.off}
                      </button>
                    ))}
                  </span>
                </div>
                <div className="play-menu-row">
                  <span>{menuWords.oneTap}</span>
                  <span className="play-menu-seg">
                    {[false, true].map((on) => (
                      <button key={String(on)} type="button" className={oneTap === on ? "toggle-on" : undefined} aria-pressed={oneTap === on} onClick={() => setOneTap(on)}>
                        {on ? menuWords.on : menuWords.off}
                      </button>
                    ))}
                  </span>
                </div>
                <div className="play-menu-row">
                  <span>{menuWords.waits}</span>
                  <span className="play-menu-seg">
                    {[false, true].map((on) => (
                      <button key={String(on)} type="button" className={showWaits === on ? "toggle-on" : undefined} aria-pressed={showWaits === on} onClick={() => setShowWaits(on)}>
                        {on ? menuWords.on : menuWords.off}
                      </button>
                    ))}
                  </span>
                </div>
                <div className="play-menu-row">
                  <span>{menuWords.sort}</span>
                  {sortOrderChips}
                </div>
                <div className="play-menu-row">
                  <span>{menuWords.seen}</span>
                  <span className="play-menu-seg">
                    {[false, true].map((on) => (
                      <button key={String(on)} type="button" className={seenCopies === on ? "toggle-on" : undefined} aria-pressed={seenCopies === on} onClick={() => setSeenCopies(on)}>
                        {on ? menuWords.on : menuWords.off}
                      </button>
                    ))}
                  </span>
                </div>
                {playFeatures(game).riichi && <DingMarksRow value={dingMarks} set={setDingMarks} word={riichiWord} />}
                </>
              )}
              {seated && (
                <button
                  type="button"
                  className="play-menu-link"
                  onClick={() => {
                    setMenuOpen(false);
                    setRecordOpen(true);
                  }}
                >
                  <span>{menuWords.record}</span>
                  <span className="play-menu-value">
                    {playRecord.hands ? `${playRecord.wins} ${playRecord.wins === 1 ? "win" : "wins"} / ${playRecord.hands}` : "–"} ›
                  </span>
                </button>
              )}
              <SoundRow />
              <TalkRows />
              <VoiceRows table={online.table} voice={online.voice} me={online.chat.me} />
              {/* The host: who's watching with every hand shown - taken back here. */}
              <SeeAllShown
                table={online.table}
                send={online.send}
                row={(name, stop) => (
                  <div className="play-menu-row">
                    <span>🎥 {name} sees every hand</span>
                    <span className="play-menu-seg">
                      <button type="button" onClick={stop}>
                        Stop
                      </button>
                    </span>
                  </div>
                )}
              />
              <button type="button" onClick={onExit}>
                {seated ? "Leave (your seat waits for you)" : "Stop watching"}
              </button>
              {online.host && (
                <button type="button" className={confirmNew ? "is-armed" : undefined} onClick={() => (confirmNew ? online.send({ t: "end" }) : setConfirmNew(true))}>
                  {confirmNew ? "Tap again to end the table" : "End the table"}
                </button>
              )}
            </div>
          )}
          {menuOpen && !online && (
            <div className="play-menu">
              <div className="play-menu-row">
                <span>{menuWords.hints}</span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={hint === on ? "toggle-on" : undefined} aria-pressed={hint === on} onClick={() => setHint(on)}>
                      {on ? menuWords.on : menuWords.off}
                    </button>
                  ))}
                </span>
              </div>
              <div className="play-menu-row">
                <span>{menuWords.oneTap}</span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={oneTap === on ? "toggle-on" : undefined} aria-pressed={oneTap === on} onClick={() => setOneTap(on)}>
                      {on ? menuWords.on : menuWords.off}
                    </button>
                  ))}
                </span>
              </div>
              <div className="play-menu-row">
                <span>{menuWords.waits}</span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={showWaits === on ? "toggle-on" : undefined} aria-pressed={showWaits === on} onClick={() => setShowWaits(on)}>
                      {on ? menuWords.on : menuWords.off}
                    </button>
                  ))}
                </span>
              </div>
              <div className="play-menu-row">
                <span>{menuWords.sort}</span>
                {sortOrderChips}
              </div>
              <div className="play-menu-row">
                <span>{menuWords.seen}</span>
                <span className="play-menu-seg">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" className={seenCopies === on ? "toggle-on" : undefined} aria-pressed={seenCopies === on} onClick={() => setSeenCopies(on)}>
                      {on ? menuWords.on : menuWords.off}
                    </button>
                  ))}
                </span>
              </div>
              {playFeatures(game).riichi && <DingMarksRow value={dingMarks} set={setDingMarks} word={riichiWord} />}
              <button
                type="button"
                className="play-menu-link"
                onClick={() => {
                  setMenuOpen(false);
                  setRecordOpen(true);
                }}
              >
                <span>{menuWords.record}</span>
                <span className="play-menu-value">
                  {playRecord.hands ? `${playRecord.wins} ${playRecord.wins === 1 ? "win" : "wins"} / ${playRecord.hands}` : "–"} ›
                </span>
              </button>
              <div className="play-menu-row">
                <span>速度 Bot speed</span>
                <span className="play-menu-seg">
                  {(Object.keys(SPEEDS) as Speed[]).map((sp) => (
                    <button key={sp} type="button" className={speed === sp ? "toggle-on" : undefined} aria-pressed={speed === sp} onClick={() => setSpeed(sp)}>
                      {SPEEDS[sp].label}
                    </button>
                  ))}
                </span>
              </div>
              <div className="play-menu-row">
                <span>限時 Turn timer</span>
                <span className="play-menu-seg">
                  {TIMER_CHOICES.map((t) => (
                    <button key={t} type="button" className={timer === t ? "toggle-on" : undefined} aria-pressed={timer === t} onClick={() => setTimer(t)}>
                      {t === 0 ? menuWords.off : `${t}s`}
                    </button>
                  ))}
                </span>
              </div>
              <SoundRow />
              <TalkRows />
              <button
                type="button"
                className="play-menu-link"
                onClick={() => {
                  setMenuOpen(false);
                  setupFrom.current = { opponents, randomOpponents, multiWin, fanXue, baoZimo, secondChanceOn, peekingOn, jackpot, swapRules, record, funLevel, playStyle };
                  // A new game, a new table - unless one's been picked.
                  if (randomOpponents) setOpponents(randomLineup());
                  setSetupOpen(true);
                }}
              >
                <span>開局 New game</span>
                <span className="play-menu-value">its rules first ›</span>
              </button>
            </div>
          )}
        </div>
        {/* 自動, 記牌器 and 戰況, top right. */}
        <div className="play-corner is-right">
          {seated && !lesson && (
            <button
              type="button"
              className={`play-icon-button${autoplay ? " is-on" : ""}`}
              onClick={() => {
                if (online) online.send({ t: "autoplay", on: !autoplay });
                else setAutoplay((a) => !a);
                setSelected(null);
                setChowChoice(false);
                setRiichiArmed(false);
              }}
              aria-pressed={autoplay}
              aria-label="自動 Autoplay"
              title={autoplay ? "自動 - the Grandmaster is playing your seat; tap to take it back" : "自動 - let the Grandmaster play your seat and watch"}
            >
              {autoplay ? "■" : "▶"}
            </button>
          )}
          <button type="button" className="play-icon-button" onClick={() => setTrackerOpen(true)} aria-label="記牌器 Tile tracker" title={seated ? "記牌器 - tiles you haven't seen" : "記牌器 - the tiles still to come"}>
            {/* A tile (白板, 7z): the tiles still to come. */}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="3" width="14" height="18" rx="2.5" strokeWidth="2" />
              <rect x="8.5" y="7" width="7" height="10" rx="1" strokeWidth="1.6" />
            </svg>
          </button>
          {ledger && (
            <button type="button" className="play-icon-button" onClick={() => setScoresOpen(true)} aria-label="戰況 Scores so far" title={`戰況 - the scores so far, ${scoredByStyle(game) ? "" : "拉, "}every hand and each player's stats`}>
              {/* A bar chart, rising: the scores so far. */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M6 19v-4M12 19V10M18 19V5" />
              </svg>
            </button>
          )}
          {/* Held while you talk: big, and off the table, in the dark corner under these. */}
          {canTalk && <TalkButton voice={online.voice} />}
        </div>

        {badge(2)}
        {badge(3)}
        {badge(1)}
        {corner && badge(HUMAN)}
        {corner && dragHint && <p className="play-corner-hint">Drag to move the camera · double-tap to reset</p>}
        {canPeek && peekHint && <p className="play-corner-hint play-peek-hint">{corner ? "Drag along a player's rack to peek" : "Hold a player's rack to peek"} · they'll know</p>}

        {/* The table itself, tipped away from you in perspective; your hand
            and the bar stay flat in front of it. */}
        <div className={`play-stage${corner ? " is-corner" : ""}`}>
          <div className={`play-felt is-gl${corner ? " is-corner" : ""}`} ref={feltRef}>
            <span className={`play-first-dealer at-${SIDES[firstDealer]}`} title={`起莊: ${nameOf(firstDealer)}`} aria-label={`起莊 ${nameOf(firstDealer)}`} />
            {/* The WebGL table: just the compass on the page's felt, where its layout puts the middle. */}
            <div className="play-middle" ref={middleRef}>
              <Compass active={over ? null : activeSeat} clock={clock} idle={tilesLeftLabel} countdown={over ? null : countdown} />
            </div>
          </div>
        </div>
        {/* Online, nobody playing a seat themself (bots, 自動): after a few
            hands the table stops and asks - a tap from anyone deals on. */}
        {/* The host: someone watching asks to see every hand. */}
        {online && <SeeAllRequests table={online.table} send={online.send} />}
        {/* 入門: the coach - what to do now, why a tap wasn't it, a quiz. (Over the hand's end, the result card says it.) */}
        {lesson && step && game.phase.kind !== "over" && (
          <div className={`play-coach${stepUp ? "" : " is-waiting"}${coachLow || coachLowPick ? " is-low" : ""}${quiz ? " is-quiz" : ""}`} role="dialog" aria-label="Lesson">
            <div className="play-coach-head">
              <span className="play-coach-count">
                {lesson.lesson.zh} · {stepIx + 1}/{lessonSteps.length}
              </span>
              {stepUp && step.title && <strong>{coachSay(step.title, lesson.bg)}</strong>}
            </div>
            {stepUp ? (
              <p className="play-coach-text">{coachSay(step.text, lesson.bg)}</p>
            ) : (
              <p className="play-coach-text">{step.at === "myClaim" || step.at === "myRon" || step.at === "missedWin" ? "Watch what the others throw…" : "The others play in turn…"}</p>
            )}
            {/* (Once the answer's shown, where to look replaces why not.) */}
            {reveal?.say ? <p className="play-coach-why is-reveal">{reveal.say}</p> : coachWhy && <p className="play-coach-why">{coachWhy}</p>}
            {stepUp && coachAnswersFor(true)}
          </div>
        )}
        {online?.table.asking && online.table.phase === "playing" && (
          <div className="play-asking" role="dialog" aria-label="Still watching?">
            <strong>Still watching?</strong>
            <span>Nobody's playing their own seat, so the table has stopped for now.</span>
            <button type="button" onClick={() => online.send({ t: "here" })}>
              Keep going
            </button>
          </div>
        )}
        <Suspense fallback={null}>
          <TableGL view={glView} rootRef={tableRef} feltRef={feltRef} handRef={myRowRef} middleRef={middleRef} onTile={tapTile} onPile={(side, i) => myTake && pickFrom(SIDES.indexOf(side), i)} sweep={swapGiving} onSweep={sweepTile} onPress={pressTile} onSeen={setSeenDown} tileXRef={tileXRef} onCameraMove={cameraMoved} onPeek={onPeek} />
          {/* 見牌 from the table: the tile held, in a bubble just above it - the finger covers it. */}
          {feltFocus && seenHeld && (
            <div className="play-seen-bubble" style={{ left: `clamp(2.5rem, ${seenHeld.x}px, calc(100% - 2.5rem))`, top: `max(${seenHeld.y}px, 4.6rem)` }} aria-hidden="true">
              <TileGlyphSpan tile={feltFocus} />
            </div>
          )}
        </Suspense>

        <div className={`play-me${autoplay ? " is-auto" : ""}`}>
          <div className="play-hand-wrap">
            <div className="play-calls">
              {/* The time chip: only as your clock runs out, once a hand. */}
              {chipDue && !chipUsed && (
                <button type="button" className="play-call play-time-chip" onClick={playChip} aria-label="Add ten seconds - your time chip, once a hand">
                  +10s
                </button>
              )}
              {swapPhase && !swapRolling && !swapAirborne && !(swapPhase.stage === "give" && swapFlying) && !rolling && !over && (
                <SwapControls
                  part="actions"
                  phase={swapPhase}
                  nameOf={(seat) => (seat === HUMAN ? "You" : nameOf(seat))}
                  seated={seated && !autoplay}
                  picks={swapPicks}
                  setPicks={setSwapPicks}
                  after={takersAfter(swapPhase, game.dealer)}
                  giveCount={swapHand.length}
                  onGive={() => giveSwap()}
                  onClearGive={() => {
                    setSwapHand([]);
                    setGivePlanAt(null);
                  }}
                  plan={givePlan}
                  onNextPlan={nextGivePlan}
                  settling={(swapFlying || swapJoining) && swapPhase.stage === "give"}
                  onTake={takeSwap}
                  autoTakeMs={autoTakeMs}
                />
              )}
              {result && resultHidden && !cardHeld && (
                <button type="button" className="play-show-result" onClick={() => setResultHidden(false)}>
                  Show result
                </button>
              )}
              {offeredChance && (
                <>
                  <span className="play-chance" role="status">
                    {offeredChance.by.map((seat, i) => (
                      <Fragment key={seat}>
                        {i > 0 && "、"}
                        <span className="play-chance-name">{nameOf(seat)}</span>
                      </Fragment>
                    ))}{" "}
                    {claimLabel({ kind: offeredChance.call } as Claim)} · 你{offeredChance.call === "win" ? "都胡" : offeredChance.claims.map(claimLabel).join("/")}?
                    {chanceFan !== null && <span className="play-chance-fan">{chanceFan} {unit}</span>}
                    <i key={String(setupOpen)} className="play-chance-time" style={{ animationDuration: `${SECOND_CHANCE_S}s`, animationDelay: `-${chanceGoneMs}ms` }} />
                  </span>
                  {offeredChance.claims.map((c, i) => (
                    <button key={i} type="button" className={`play-call${c.kind === "win" ? " is-win" : ""}`} onClick={() => answerChance(c)}>
                      {claimLabel(c)}
                    </button>
                  ))}
                  <button type="button" className={`play-call is-pass${offeredChance.claims.every((c) => c.kind === "win") ? " is-long" : ""}`} onClick={() => answerChance(null)}>
                    {offeredChance.claims.every((c) => c.kind === "win") ? "唔胡" : "過"}
                  </button>
                </>
              )}
              {chowChoice && chows.length > 1 ? (
                <>
                  {chows.map((c, i) => (
                    <button key={i} type="button" className="play-call is-chow-shape" onClick={() => callClaim(c)} aria-label={`Chow with ${c.tiles.map(tileLabel).join(" and ")}`}>
                      {sortTiles([...c.tiles, game.phase.kind === "claims" ? game.phase.tile : c.tiles[0]]).map((t, j) => (
                        <TileGlyphSpan key={j} tile={t} />
                      ))}
                    </button>
                  ))}
                  <button type="button" className="play-call is-pass" onClick={() => setChowChoice(false)} aria-label="Back">
                    ‹
                  </button>
                </>
              ) : (
                <>
                  {canRetract && (
                    <button
                      type="button"
                      className={`play-call is-pass is-minor${inBeat ? " is-beat" : ""}`}
                      onClick={retract}
                      aria-label={inBeat ? "嗌錯 - take back your kong before it's made, and choose again" : `嗌錯 - take back your call and choose again (${WRONG_CALL_PENALTY} to each if you end with less)`}
                    >
                      {/* The kong's beat running out round it. */}
                      {inBeat && <TakeRing key={onlineBeat?.endsAt ?? "beat"} ms={beatMs} />}
                      嗌錯
                    </button>
                  )}
                  {canNine && (
                    <button type="button" className="play-call is-pass is-long" onClick={() => doTurn({ kind: "nineTerminals" })} title="Nine terminals - nine different terminals and honours: call the hand off (or play on)">
                      Nine terminals
                    </button>
                  )}
                  {canFlowerWin && (
                    <button type="button" className="play-call is-win is-long" onClick={() => doTurn({ kind: "flowerWin" })} title="花糊 - win on your flowers, whatever your hand">
                      花糊
                    </button>
                  )}
                  {myFlowerPause && !autoplay && (
                    <button type="button" className="play-call is-pass is-long" onClick={() => doTurn({ kind: "draw" })} title="補花 - pass 花糊 up and draw">
                      補花
                    </button>
                  )}
                  {canSelfDraw && (
                    <button type="button" className={`play-call is-win is-long${reveal?.button === "selfDraw" ? " is-pointed" : ""}`} onClick={() => doTurn({ kind: "selfDraw" })}>
                      自摸
                    </button>
                  )}
                  {selfDrawGrey && (
                    <button type="button" className="play-call is-win is-long is-barred" disabled title={barredWhy({ kind: "win" }, me, gameFeats)} aria-label={`自摸 - ${barredWhy({ kind: "win" }, me, gameFeats)}`}>
                      自摸
                    </button>
                  )}
                  {selfDrawShort && (
                    <button type="button" className="play-call is-win is-long is-barred" disabled title={shortWinWhy(game, selfDrawShort, true)} aria-label={`自摸 - ${shortWinWhy(game, selfDrawShort, true)}`}>
                      自摸
                    </button>
                  )}
                  {riichiArmed && (
                    <button
                      type="button"
                      className="play-call is-pass is-minor"
                      onClick={() => {
                        setSelected(null);
                        setRiichiArmed(false);
                      }}
                      aria-label={`Cancel ${riichiWord} - discard as usual`}
                    >
                      {furitenBar ? "Cancel" : "取消"}
                    </button>
                  )}
                  {riichiTiles.length === 0 && myTurn && !autoplay && (!lesson || step?.act.kind === "play") && riichiBarred(game, HUMAN) && (
                    <button
                      type="button"
                      className={`play-call is-riichi is-barred${riichiWord.length > 1 ? " is-long" : ""}`}
                      disabled
                      title={
                        furitenBar
                          ? selfDrawGrey
                            ? "Your hand is already complete - no riichi on it"
                            : "Riichi now would pass up your tsumo - and a riichi that passed a win never wins"
                          : selfDrawGrey
                            ? "Your hand is already complete - no 叮 on it (過水 bars the 自摸)"
                            : "叮 now would pass up your 自摸 - and a 叮 that passed a win never wins"
                      }
                      aria-label={selfDrawGrey ? `${riichiWord} - your hand is already complete` : `${riichiWord} - would pass up your ${furitenBar ? "tsumo" : "自摸"}, so it could never win`}
                    >
                      {riichiWord}
                    </button>
                  )}
                  {riichiTiles.length > 0 && (
                    <button
                      type="button"
                      className={`play-call is-riichi${riichiWord.length > 1 ? " is-long" : ""}${riichiArmed ? " is-armed" : ""}${reveal?.button === "riichi" && !riichiArmed ? " is-pointed" : ""}`}
                      aria-pressed={riichiArmed}
                      aria-label={riichiArmed ? `Cancel ${riichiWord}` : `Declare ${riichiWord} - then choose the tile to throw`}
                      onClick={() => {
                        setSelected(null);
                        setRiichiArmed((a) => !a);
                      }}
                    >
                      {riichiWord}
                    </button>
                  )}
                  {myKongs.map((k) => (
                    <button key={`${k.kind}${tileKey(k.tile)}`} type="button" className={`play-call has-tile${reveal?.button === "concealedKong" ? " is-pointed" : ""}`} onClick={() => doTurn(k)} aria-label={`Kong ${tileLabel(k.tile)}`}>
                      槓
                      <span className="play-call-tile">
                        <TileGlyphSpan tile={k.tile} />
                      </span>
                    </button>
                  ))}
                  {otherClaims.map((c, i) => (
                    <button key={i} type="button" className={`play-call${c.kind === "win" ? " is-win" : ""}${reveal?.button === c.kind ? " is-pointed" : ""}`} onClick={() => callClaim(c)}>
                      {claimLabel(c)}
                    </button>
                  ))}
                  {barredCalls.filter((c) => c.kind !== "chow").map((c) => (
                    <button key={`barred-${c.kind}`} type="button" className={`play-call is-barred${c.kind === "win" ? " is-win" : ""}`} disabled title={barredCallWhy(c)} aria-label={`${claimLabel(c)} - ${barredCallWhy(c)}`}>
                      {claimLabel(c)}
                    </button>
                  ))}
                  {chows.length > 0 && (
                    <button type="button" className={`play-call${reveal?.button === "chow" ? " is-pointed" : ""}`} onClick={() => (chows.length === 1 ? callClaim(chows[0]) : setChowChoice(true))}>
                      上
                    </button>
                  )}
                  {chows.length === 0 && barredCalls.some((c) => c.kind === "chow") && (
                    <button type="button" className="play-call is-barred" disabled title={barredWhy(barredCalls.find((c) => c.kind === "chow")!, me, gameFeats)} aria-label={`上 - ${barredWhy(barredCalls.find((c) => c.kind === "chow")!, me, gameFeats)}`}>
                      上
                    </button>
                  )}
                  {humanClaims.length > 0 && (
                    <button type="button" className={`play-call is-pass${reveal?.button === "pass" ? " is-pointed" : ""}`} onClick={() => callClaim(null)}>
                      過
                    </button>
                  )}
                </>
              )}
            </div>
            {waitsTile && waitsAt !== null && tileWaits.length > 0 && <WaitsCard tile={waitsTile} waits={tileWaits} anchorX={() => tileXRef.current?.(waitsAt) ?? null} unit={unit} yaku={!!playFeatures(game).riichiRules} {...(furitenBar ? { pond: [...me.discards, ...(me.claimedAway ?? []), waitsTile] } : {})} />}
            {/* Your row's box, sized to the tiles the WebGL table draws in it. */}
            <div ref={myRowRef} className="play-hand is-gl" />
          </div>
        </div>

        <div className="play-bar">
          {/* The corner camera has no seat of its own: all four are on the table, with their cards. */}
          {!corner && (
            <>
              <span className={`play-bar-you${activeSeat === HUMAN ? " is-active" : ""}`}>
                <span className="play-badge-wind">{WIND_CHARS[seatWind(HUMAN, game.dealer)]}</span>
                {seated ? "You" : nameOf(HUMAN)}
                {talkChip(HUMAN)}
                {game.dealer === HUMAN && dealerChip}
                {me.riichi && <span className="play-riichi">{riichiWord}</span>}
                {wonFrom === HUMAN && seated && <span className="play-dealt-in">出銃</span>}
                {lahChips(HUMAN)}
                {bubbles[HUMAN] && (
                  <span key={bubbles[HUMAN].id} className="play-bubble is-mine" role="status" style={{ "--bubble-ms": `${bubbleMs(bubbles[HUMAN].text)}ms` } as CSSProperties}>
                    {bubbles[HUMAN].text}
                  </span>
                )}
              </span>
              {total(HUMAN)}
            </>
          )}
          <span className="play-bar-round">
            {roundLabel(game)}
          </span>
          {/* (Only once there's something to say: "0本場" took room the 聽 needed.) */}
          {game.match && (game.match.honba > 0 || game.match.sticks > 0) && (
            <span className="play-bar-left play-bar-match" title={`${game.match.honba} honba (${game.match.honba * 300} more on the next win) · ${game.match.sticks} riichi sticks on the table, to the next winner`}>
              {game.match.honba}本場{game.match.sticks > 0 ? ` · 立直棒${game.match.sticks}` : ""}
            </span>
          )}
          {game.dora && (
            <span className={`play-bar-dora${cue?.dora ? " is-pointed" : ""}`} title="寶牌 Dora indicators: the dora is the next tile of each">
              寶牌
              {game.dora.indicators.slice(0, game.dora.shown).map((t, i) => (t.rank ? <TileGlyphSpan key={i} tile={t} /> : null))}
            </span>
          )}
          <span className="play-bar-left">剩:{tilesLeft}張</span>
          {potNow > 0 && !game.match && <span className="play-bar-left play-bar-pot">獎池:{potNow}</span>}
          {saveFailed && !online && (
            <span className="play-bar-unsaved" role="alert" title="This phone's storage is full or blocked - a reload would lose this game">
              未儲存 Not saved
            </span>
          )}
          {game.dice && !rolling && (
            <span className="play-bar-dice" aria-label={`Dice ${game.dice.join(", ")}`}>
              {game.dice.map((d, i) => (
                <PlayDie key={i} value={d} rolling={false} index={i} />
              ))}
            </span>
          )}
          {swapPhase && !swapRolling ? (
            <SwapControls
              part="bar"
              phase={swapPhase}
              nameOf={(seat) => (seat === HUMAN ? "You" : nameOf(seat))}
              seated={seated && !autoplay}
              picks={swapPicks}
              setPicks={setSwapPicks}
              after={takersAfter(swapPhase, game.dealer)}
              giveCount={swapHand.length}
              onGive={() => giveSwap()}
              onClearGive={() => {
                setSwapHand([]);
                setGivePlanAt(null);
              }}
              plan={givePlan}
              onNextPlan={nextGivePlan}
              settling={(swapFlying || swapJoining) && swapPhase.stage === "give"}
              onTake={takeSwap}
              autoTakeMs={autoTakeMs}
            />
          ) : waits ? (
            <span ref={barWaitsRef} className="play-bar-waits" aria-label={`Ready, waiting on ${waits.map((w) => `${tileLabel(w.tile)} (${w.left} left, ${waitFanSaid(w, unit, !!playFeatures(game).riichiRules)})`).join(", ")}`}>
              聽
              {waits.map((w) => (
                <span key={tileKey(w.tile)} className={`play-wait${w.left === 0 ? " is-dead" : ""}`}>
                  <TileGlyphSpan tile={w.tile} />×{w.left}
                  {!waitsTight && <span className="play-wait-fan">{waitFan(w, unit, !!playFeatures(game).riichiRules)}</span>}
                </span>
              ))}
            </span>
          ) : (
            myShanten !== null && myShanten > 0 && <span className="play-bar-shanten">{myShanten} from ready</span>
          )}
          {myTurn && !over && !forced && (riichiArmed || selected !== null) && (
            <span className="play-bar-prompt">
              {riichiArmed ? (selected === null ? `${riichiWord}: choose the tile to throw (${furitenBar ? "Cancel" : "取消"} to cancel)` : `Tap again to declare ${riichiWord}`) : "Tap again to discard"}
            </span>
          )}
          {me.riichi && !over && (
            <span className="play-bar-prompt">
              {furitenBar
                ? me.riichi.passed
                  ? "立直 · 振聽 Furiten - you passed a win: none off a discard this hand (自摸 still wins)"
                  : // (Furiten only when a wait really is in the pond - on a turn, the hand before its draw.)
                    myWaitingHand && furiten({ ...me, hand: myWaitingHand }, game)
                    ? "立直 · 振聽 Furiten - a wait is in your pond: 自摸 only"
                    : "立直 - your hand is locked"
                : me.riichi.passed
                  ? `${riichiWord} - you passed a win: no more wins this hand`
                  : `${riichiWord} - your hand is locked`}
            </span>
          )}
          {furitenBar && !me.riichi && !over && seated && myWaitingHand && furiten({ ...me, hand: myWaitingHand }, game) && handWaits(game, myWaitingHand, meldsNeeded(me, game)).length > 0 && (
            <span className="play-bar-prompt">
              {/* (A wait in the pond outlasts a pass: said first.) */}
              {me.overWater && !furiten({ ...me, hand: myWaitingHand, overWater: undefined }, game)
                ? me.overWaterShort
                  ? "振聽 Furiten - a tile that completes your hand went by (no 役): none off a discard till your next discard"
                  : "振聽 Furiten - you passed a win: none off a discard till your next discard"
                : "振聽 Furiten - a wait is in your pond: 自摸 only"}
            </span>
          )}
          {me.overWater && !me.riichi && !over && !furitenBar && <span className="play-bar-prompt">過水 - no win till you throw or kong a tile that doesn't win</span>}
          {me.passedWin && !over && <span className="play-bar-prompt">過水 - no win on that tile again till your next draw</span>}
        </div>

        {burst && <CallBurst key={burst.id} seat={burst.seat} label={burst.label} deltas={burst.deltas} />}

        {swapPhase && swapRolling && !rolling && <SwapDice phase={swapPhase} factor={speed === "fast" ? 0.6 : 1} />}
        {rolling && game.dice && (
          <div className="play-dice" role="status">
            <div className="play-dice-row">
              {game.dice.map((d, i) => (
                <PlayDie key={i} value={d} rolling index={i} />
              ))}
            </div>
            <span className={`play-dice-caption${diceSaid ? " is-said" : ""}`}>
              {game.dice.join(" + ")} = {game.dice[0] + game.dice[1] + game.dice[2]} ·{" "}
              {(() => {
                const brk = wallBreak(game.dice, game.dealer);
                return `${brk.seat === HUMAN ? "your" : `${nameOf(brk.seat)}'s`} wall, ${brk.stacks} stacks in`;
              })()}
            </span>
            {game.diceBonus && (
              <span className={`play-dice-bonus${diceSaid ? " is-said" : ""}`}>
                {game.diceBonus.name} ·{" "}
                {game.diceBonus.deltas[game.dealer] > 0
                  ? `${game.dealer === HUMAN ? "you collect" : `${nameOf(game.dealer)} collects`} ${game.diceBonus.deltas[game.dealer]} (${TRIPLE_DICE_BONUS} from each)`
                  : `${game.dealer === HUMAN ? "you pay" : `${nameOf(game.dealer)} pays`} ${-game.diceBonus.deltas[game.dealer]} (${SNAKE_DICE_PENALTY} to each)`}
              </span>
            )}
          </div>
        )}

        {styleRulesOpen && StyleRules && (
          <StyleRules
            rules={playStyleRules}
            onChange={(r: unknown) => {
              setPlayStyleRules(r);
              saveStyleRules(playStyle, r);
            }}
            onClose={() => setStyleRulesOpen(false)}
            inPlay
          />
        )}
        {setupOpen && (
          <div className="play-setup-backdrop">
            <div className="play-setup" role="dialog" aria-label="New game">
              <div className="play-sheet-head">
                <h2>開局 New game</h2>
                <span>The table's rules, set before the deal</span>
              </div>
              <div className="play-menu play-setup-rules">{ruleRows}</div>
              <div className="play-setup-actions">
                <button
                  type="button"
                  className={`play-setup-reset${confirmReset ? " is-armed" : ""}`}
                  onClick={() => {
                    if (!confirmReset) return setConfirmReset(true);
                    resetRules();
                    setConfirmReset(false);
                  }}
                >
                  {confirmReset ? "Tap again to reset" : "Reset to defaults"}
                </button>
                <span className="play-setup-go">
                  <button
                    type="button"
                    className="play-setup-back"
                    data-back-close=""
                    onClick={() => {
                      setConfirmReset(false);
                      // Opened for a new game from Play's home: back there; else back to the game.
                      if (fresh && !ledgerStarted.current) return onExit();
                      // Back to the game, as it was.
                      const was = setupFrom.current;
                      if (was) {
                        setOpponents(was.opponents);
                        setRandomOpponents(was.randomOpponents);
                        setMultiWin(was.multiWin);
                        setFanXue(was.fanXue);
                        setBaoZimo(was.baoZimo);
                        setSecondChanceOn(was.secondChanceOn);
                        setPeekingOn(was.peekingOn);
                        setJackpot(was.jackpot);
                        setPlayStyle(was.playStyle);
                        savePlayStyle(was.playStyle);
                        setSwapRules(was.swapRules);
                        setRecord(was.record);
                        setFunLevel(was.funLevel);
                      }
                      setSetupOpen(false);
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="play-setup-start"
                    onClick={() => {
                      setConfirmReset(false);
                      ledgerStarted.current = true;
                      startNewGame();
                      setSetupOpen(false);
                    }}
                  >
                    開局 Start
                  </button>
                </span>
              </div>
            </div>
          </div>
        )}
        {trackerOpen && (
          <TileTracker
            game={game}
            census={!online}
            onClose={() => setTrackerOpen(false)}
            unseen={watch && watch.mode !== "pov" ? wallCounts(game) : unseenCounts(game, HUMAN)}
            note={watch && watch.mode !== "pov" ? "Tiles still to come" : seated ? "Tiles you haven't seen yet" : watch ? `Tiles ${nameOf(HUMAN)} hasn't seen yet` : "Tiles not yet shown"}
          />
        )}
        {scoresOpen && ledger && <PlayScores game={ledger} onClose={() => setScoresOpen(false)} host={sheetHost.firstElementChild} />}
        {recordOpen && <RecordSheet record={playRecord} onReset={setPlayRecord} onClose={() => setRecordOpen(false)} />}
        {reviewOpen && (
          <ReviewSheet
            riichiWord={riichiWord}
            decisions={decisions}
            dealtIn={!!result && result.winner !== null && result.from === HUMAN && !result.robKong}
            onClose={() => setReviewOpen(false)}
          />
        )}
        {swapSheetOpen && <SwapSheet rules={swapRules} onChange={setSwapRules} onClose={() => setSwapSheetOpen(false)} />}
        {opponentsOpen && (
          <OpponentsSheet
            opponents={opponents}
            random={randomOpponents}
            learned={model?.styles ?? null}
            onChange={(ids) => (setRandomOpponents(false), setOpponents(ids))}
            onRandom={() => (setRandomOpponents(true), setOpponents(randomLineup()))}
            onClose={() => setOpponentsOpen(false)}
          />
        )}

        {result && !resultHidden && !cardHeld && (
          <div className="play-result" role="dialog" aria-label="Hand result">
            <div className="play-result-card">
              <h2>
                {result.winner !== null && result.alsoWon?.length
                  ? `${result.alsoWon.length === 1 ? "雙響" : "三響"}! ${[result.winner, ...result.alsoWon.map((w) => w.winner)].map((w) => labelOf(w)).join(" and ")} won off ${
                      isMe(result.from) ? "your" : `${labelOf(result.from!)}'s`
                    } ${result.robKong ? "kong (搶槓)" : "discard"}`
                  : result.winner === null
                  ? result.abortive
                    ? `途中流局 · ${result.abortive}${ABORTIVE_EN[result.abortive] ? ` ${ABORTIVE_EN[result.abortive]}` : ""} - the hand is called off`
                    : "Draw - wall exhausted (流局)"
                  : isMe(result.winner)
                    ? result.bonusWin
                      ? "You won on your flowers! (花糊)"
                      : result.from === null
                      ? "You won by self-draw! (自摸)"
                      : result.robKong
                        ? `You robbed ${labelOf(result.from)}'s kong! (搶槓)`
                        : `You won off ${labelOf(result.from)}'s discard!`
                    : `${labelOf(result.winner)} ${
                        result.bonusWin
                          ? "won on their flowers (花糊)"
                          : result.from === null
                          ? "won by self-draw"
                          : result.robKong
                            ? `robbed ${isMe(result.from) ? "your" : `${labelOf(result.from)}'s`} kong (搶槓)`
                            : isMe(result.from)
                              ? "won off your discard"
                              : `won off ${labelOf(result.from)}`
                      }`}
              </h2>
              {result.winner !== null &&
                [{ winner: result.winner, score: result.score, scoreError: result.scoreError }, ...(result.alsoWon ?? [])].map((w) => (
                  <div key={w.winner} className="play-result-winner">
                    {result.alsoWon?.length ? <h3 className="play-result-who">{labelOf(w.winner)}</h3> : null}
                    <div className="play-result-hand">
                      <Flowers flowers={game.players[w.winner].flowers} />
                      <Melds melds={game.players[w.winner].melds} inRow {...calledFrom(w.winner, game.players[w.winner].melds)} />
                      <RevealedHand tiles={game.players[w.winner].hand} winningTile={result.tile} order={sortOrder} />
                    </div>
                    {w.score && <ResultPatterns score={w.score} unit={unit} limit={STYLE_LABEL[gameStyle(game)].limit} lit={cue?.lines ? new Set(cue.lines) : undefined} />}
                    {w.score?.fu !== undefined && (
                      <p className={`play-result-fu${cue?.lines?.includes("fu") ? " is-pointed" : ""}`}>
                        {w.score.limit ? limitName(w.score.points ?? 8000) : `${w.score.fu} fu ${w.score.total}${unit}${w.score.points && w.score.points >= 2000 ? ` · ${limitName(w.score.points)}` : ""}`}
                        {game.match && game.match.honba > 0 && w.winner === result.winner ? ` · ${game.match.honba}本場 +${game.match.honba * 300}` : ""}
                      </p>
                    )}
                    {w.scoreError && <p className="play-result-error">Couldn't score this hand: {w.scoreError}</p>}
                  </div>
                ))}
              {/* The dora it scored by - and, a 立直 win's, the 裏 under them, turned up now. */}
              {result.winner !== null && game.dora && (
                <p className={`play-result-fu play-result-dora${cue?.lines?.includes("ura") ? " is-pointed" : ""}`}>
                  寶牌
                  {game.dora.indicators.slice(0, game.dora.shown).map((t, i) => (t.rank ? <TileGlyphSpan key={i} tile={t} /> : null))}
                  {[result.winner, ...(result.alsoWon ?? []).map((w) => w.winner)].some((w) => game.players[w].riichi) && (game.dora.ura ?? []).some((t) => t.rank) && (
                    <>
                      {" · 裏寶牌"}
                      {(game.dora.ura ?? []).slice(0, game.dora.shown).map((t, i) => (t.rank ? <TileGlyphSpan key={`u${i}`} tile={t} /> : null))}
                    </>
                  )}
                </p>
              )}
              {((result.pairs ?? []).some((p) => p.lah || p.dealer) || !!result.fanXue?.length || result.bao !== undefined || !!result.alsoWon?.some((w) => w.bao !== undefined)) && (
                <ul className="play-result-lah">
                  {/* 包自摸: a 自摸 off a kong of someone's discard - they pay alone. A style's 包 (十二章包 ...): its rule names who. */}
                  {result.bao !== undefined && result.winner !== null && (
                    <li key="包自摸">
                      {result.baoRule
                        ? baoLine(result.baoRule, result.bao, result.winner, result.from)
                        : `包自摸 · ${labelOf(result.bao)} ${isMe(result.bao) ? "pay" : "pays"} alone - ${labelOf(result.winner)} konged ${isMe(result.bao) ? "your" : "their"} discard`}
                    </li>
                  )}
                  {/* A later winner's own 包 (a ダブロン's second hand). */}
                  {(result.alsoWon ?? []).map((w) =>
                    w.bao !== undefined && w.baoRule ? <li key={`包-${w.winner}`}>{baoLine(w.baoRule, w.bao, w.winner, result.from)}</li> : null,
                  )}
                  {/* 反雪: the last 雙響 / 三響's winners pay its loser back. */}
                  {(result.fanXue ?? []).map((f) => (
                    <li key={`反雪-${f.from}`}>
                      反雪 · {nameOf(f.from)} {isMe(f.from) ? "pay" : "pays"} {nameOf(f.to)} +{f.amount} back
                    </li>
                  ))}
                  {/* 莊 on another player's 自摸: the dealer pays it on top. */}
                  {(result.pairs ?? [])
                    .filter((p) => p.dealer)
                    .map((p) => (
                      <li key={`莊-${p.winner}-${p.payer}`}>
                        莊 · {nameOf(Number(p.payer))} {isMe(Number(p.payer)) ? "pay" : "pays"} {nameOf(Number(p.winner))} +{p.dealer} on top
                      </li>
                    ))}
                  {(result.pairs ?? [])
                    .filter((p) => p.lah)
                    .map((p) => (
                      <li key={`${p.winner}-${p.payer}`}>
                        {p.lahKind === "踢" ? "踢" : "拉"} · {nameOf(Number(p.payer))} {isMe(Number(p.payer)) ? "pay" : "pays"} {nameOf(Number(p.winner))} +{p.lah} on top (from {p.lahBefore})
                      </li>
                    ))}
                </ul>
              )}
              {(seated ? surrenderable(game, HUMAN) : []).map((l) => {
                const holder = Number(l.holder);
                const armed = surrenderArmed === l.holder;
                return (
                  <div key={l.holder} className="play-surrender">
                    <span>
                      {nameOf(holder)} has 拉'd you {l.count} in a row ({l.value}). 投降 ends it, paying nothing.
                    </span>
                    <button
                      type="button"
                      className={armed ? "is-armed" : undefined}
                      onClick={() => {
                        if (!armed) return setSurrenderArmed(l.holder);
                        setSurrenderArmed(null);
                        if (online && net) online.send({ t: "surrender", holder: net.toTable(holder) });
                        else {
                          noteSurrender([l]);
                          setGame(surrender(game, holder, HUMAN));
                        }
                      }}
                    >
                      {armed ? "Tap again to 投降" : "投降"}
                    </button>
                  </div>
                );
              })}
              {potNote && (
                <p className="play-result-pot">
                  {"fed" in potNote
                    ? `獎池 · everyone puts ${potNote.fed} in - ${potNote.pot} in the pot`
                    : `獎池 · ${isMe(potNote.seat) ? "you take" : `${nameOf(potNote.seat)} takes`} the pot, +${potNote.won}`}
                </p>
              )}
              {milestones.length > 0 && <p className="play-result-milestone">🏅 First time: {milestones.join(" · ")}</p>}
              {thoughts.length > 0 && (
                <ul className="play-result-thoughts" aria-label="What the bots were up to">
                  {thoughts.map(({ seat, lines }) => (
                    <li key={seat}>
                      <b>{nameOf(seat)}</b> {lines.join(" · ")}
                    </li>
                  ))}
                </ul>
              )}
              {/* A match's 流局: who was ready (聴牌) and paid in, or 流し満貫. */}
              {result.winner === null && result.tenpai && !result.abortive && (
                <p className="play-result-tenpai">
                  {result.nagashi?.length
                    ? `流局滿貫 Nagashi mangan · ${result.nagashi.map((seat) => labelOf(seat)).join(", ")}`
                    : result.tenpai.some(Boolean)
                      ? `聽牌 Tenpai · ${[0, 1, 2, 3].filter((seat) => result.tenpai![seat]).map((seat) => labelOf(seat)).join(", ")}`
                      : "冇人聽牌 Nobody tenpai"}
                </p>
              )}
              {result.potTo && (
                <p className="play-result-pot">
                  立直棒 · {isMe(result.potTo.seat) ? "you take" : `${nameOf(result.potTo.seat)} takes`} the sticks left on the table, +{result.potTo.amount}
                </p>
              )}
              {/* The match is over: its final standings, ウマ / オカ in. */}
              {result.gameEnd && (
                <div className="play-result-standings" aria-label="Final standings">
                  <h3>最終排名 Final standings</h3>
                  <ol>
                    {result.gameEnd.map((x) => (
                      <li key={x.seat} className={isMe(x.seat) ? "is-you" : undefined}>
                        <span>{placeLabel(x.place)}</span>
                        <span>{labelOf(x.seat)}</span>
                        <span>{x.points}</span>
                        <span className={x.score < 0 ? "is-neg" : "is-pos"}>{x.score > 0 ? `+${x.score.toFixed(1)}` : x.score.toFixed(1)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <div className="play-result-deltas">
                {result.deltas.map((d, seat) => (
                  <span key={seat} className={d < 0 ? "is-neg" : d > 0 ? "is-pos" : undefined}>
                    {nameOf(seat)} {d > 0 ? `+${d}` : d}
                  </span>
                ))}
              </div>
              {/* Losing hands hidden at this table: yours shows only if you say so. */}
              {online && seated && online.table.settings.reveal === false && !iWon && !handShownAnyway(game, HUMAN) && (
                <button type="button" className="play-show-hand" disabled={online.table.shown.includes(online.table.you!)} onClick={() => online.send({ t: "show" })}>
                  {online.table.shown.includes(online.table.you!) ? "亮牌 Shown ✓" : "亮牌 Show my hand"}
                </button>
              )}
              {lesson && step && stepUp && (
                <div className="play-result-coach" ref={setResultCoachAt}>
                  {step.title && <strong>{coachSay(step.title, lesson.bg)}</strong>}
                  <p>{coachSay(step.text, lesson.bg)}</p>
                  {coachAnswersFor(false)}
                </div>
              )}
              <div className="play-result-actions">
                <button type="button" className="play-view-table" onClick={() => setResultHidden(true)} data-back-close="">
                  View table
                </button>
                {seated && !lesson && decisions.length > 0 && (
                  <button type="button" className="play-view-table" onClick={() => setReviewOpen(true)}>
                    回顧 Review
                  </button>
                )}
                {seated && lesson ? (
                  // (A step's Next here; at the lesson's end, on or again. Nothing while a quiz or tap waits.)
                  step?.act.kind === "finish" ? (
                    lessonEndFor(false)
                  ) : (
                    showNext && (
                      <button type="button" className="play-next" onClick={nextStep}>
                        Next ›
                      </button>
                    )
                  )
                ) : seated && (
                  <button type="button" className="play-next" disabled={meReady} onClick={nextHandWithSurrenders}>
                    {meReady ? "Ready ✓" : result.gameEnd ? "New match" : "Next hand"}
                  </button>
                )}
                {/* The match over online: the host may end the table here instead (no new match till everyone here says so). */}
                {online?.host && result.gameEnd && online.table.phase === "playing" && (
                  <button type="button" className={`play-view-table${confirmEnd ? " is-armed" : ""}`} onClick={() => (confirmEnd ? online.send({ t: "end" }) : setConfirmEnd(true))}>
                    {confirmEnd ? "Tap again to end" : "End table (終局)"}
                  </button>
                )}
              </div>
              {notReady.length > 0 && <p className="play-menu-note">Waiting for {notReady.join(", ")}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
