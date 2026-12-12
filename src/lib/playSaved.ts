// The game Play left on this phone, as the Play tab's page and start
// screen show it (Continue) - read here, without loading Play itself.
import type { GameState } from "@mjwaits/shared/engine/game";
import { DEFAULT_STYLE, STYLE_LABEL, STYLE_SHAPE, isStyle, type MjStyle } from "@mjwaits/shared/engine/styles/index";

export const PLAY_SAVE_KEY = "mjwaits.play";

export interface SavedSummary {
  round: string;
  you: number; // your total (a match's - JP's - points, from its start)
  points?: true; // `you` is a match's points, not a total from 0
  style?: MjStyle; // a style other than HKTW
}

// What Play deals, as its pages put it: "港式台灣牌 · 十六張", "港式 · 十三張".
const COUNT_ZH: Record<number, string> = { 13: "十三張", 16: "十六張" };
export function styleTagline(style: MjStyle = DEFAULT_STYLE): string {
  const tiles = STYLE_SHAPE[style].melds * 3 + 1;
  // JP is shown in English.
  if (style === "jp") return `${STYLE_LABEL[style].fullName} · ${tiles} tiles`;
  return `${STYLE_LABEL[style].fullName} · ${COUNT_ZH[tiles] ?? `${tiles}張`}`;
}

// A game's style, when it isn't HKTW.
// (A style this build doesn't know - a newer build's save - shows as HKTW, not a crash.)
const styleOfGame = (g: GameState) => (g.style && isStyle(g.style) && g.style !== DEFAULT_STYLE ? { style: g.style } : {});

const WIND_CHARS = ["", "東", "南", "西", "北"];

// "東圈南局", as roundLabel (game.ts) has it.
// (A match - JP - as its own label has it: "East 1".)
const roundOf = (g: GameState) =>
  g.match ? `${["", "East", "South", "West", "North"][g.roundWind]} ${((g.dealer - (g.firstDealer ?? 0) + 4) % 4) + 1}` : `${WIND_CHARS[g.roundWind]}圈${WIND_CHARS[((g.dealer - (g.firstDealer ?? 0) + 4) % 4) + 1]}局`;
// Your standing: a match's points, or your total.
const youOf = (g: GameState, totals: number[]) => (g.match ? { you: g.match.points[0], points: true as const } : { you: totals[0] });

export function savedSummary(): SavedSummary | null {
  try {
    const raw = window.localStorage.getItem(PLAY_SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { game?: GameState; totals?: number[] };
    if (!saved?.game?.players || saved.game.players.length !== 4 || !Array.isArray(saved.totals)) return null;
    return { round: roundOf(saved.game), ...youOf(saved.game, saved.totals), ...styleOfGame(saved.game) };
  } catch {
    return null;
  }
}

// 留局: games kept aside. A new game doesn't end the one in progress - it's
// put here, whole, till you pick it up again (it swaps places with the one
// on the table) or end it yourself. Your own settings (hints, timer, speed
// and the like) aren't the game's: picking one up keeps them as they are.
export const PLAY_KEPT_KEY = "mjwaits.play.kept";
const KEPT_MAX = 12;
const DEVICE_PREFS = ["hint", "timer", "speed", "oneTap", "seenCopies", "dingMarks", "sortOrder", "waits"] as const;

type SavedBlob = { game: GameState; totals: number[] } & Record<string, unknown>;
interface KeptEntry {
  id: string;
  at: number; // when it was put aside
  saved: SavedBlob;
}
export interface KeptSummary extends SavedSummary {
  id: string;
  at: number;
}

const valid = (s: unknown): s is SavedBlob => {
  const v = s as SavedBlob | null;
  return !!v?.game?.players && v.game.players.length === 4 && Array.isArray(v.totals);
};

function readActive(): SavedBlob | null {
  try {
    const raw = window.localStorage.getItem(PLAY_SAVE_KEY);
    const s = raw ? (JSON.parse(raw) as unknown) : null;
    return valid(s) ? s : null;
  } catch {
    return null;
  }
}

function readKept(): KeptEntry[] {
  try {
    const raw = window.localStorage.getItem(PLAY_KEPT_KEY);
    const list = raw ? (JSON.parse(raw) as KeptEntry[]) : [];
    return Array.isArray(list) ? list.filter((e) => e && typeof e.id === "string" && valid(e.saved)) : [];
  } catch {
    return [];
  }
}

function writeKept(list: KeptEntry[]): boolean {
  try {
    if (list.length) window.localStorage.setItem(PLAY_KEPT_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(PLAY_KEPT_KEY);
    return true;
  } catch {
    return false;
  }
}

// A game worth keeping: something's happened in it (not one just dealt).
const underway = (s: SavedBlob) => s.totals.some((n) => n !== 0) || s.game.discardsMade > 0 || s.game.phase.kind === "over" || ((s.ledger as { hands?: unknown[] } | undefined)?.hands?.length ?? 0) > 0;

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const sameGame = (a: SavedBlob, b: SavedBlob) => JSON.stringify([a.game, a.totals]) === JSON.stringify([b.game, b.totals]);

// The game in progress put aside, as a new game takes its place. (Already
// there - the same game twice - it isn't kept twice.) false: there was
// no room (storage full) - kept on the table as it was.
export function keepCurrent(): boolean {
  const active = readActive();
  if (!active || !underway(active)) return true;
  const list = readKept();
  if (list.some((e) => sameGame(e.saved, active))) return true;
  list.unshift({ id: newId(), at: Date.now(), saved: active });
  return writeKept(list.slice(0, KEPT_MAX));
}

export function keptGames(): KeptSummary[] {
  return readKept().map((e) => ({ id: e.id, at: e.at, round: roundOf(e.saved.game), ...youOf(e.saved.game, e.saved.totals), ...styleOfGame(e.saved.game) }));
}

// Pick a kept game up: it goes on the table, and the one there (if any) is kept in its place.
export function resumeKept(id: string): boolean {
  const list = readKept();
  const i = list.findIndex((e) => e.id === id);
  if (i < 0) return false;
  const entry = list[i];
  const active = readActive();
  const next = { ...entry.saved };
  if (active) for (const k of DEVICE_PREFS) if (k in active) next[k] = active[k];
  list.splice(i, 1);
  if (active && underway(active) && !list.some((e) => sameGame(e.saved, active))) list.unshift({ id: newId(), at: Date.now(), saved: active });
  try {
    window.localStorage.setItem(PLAY_SAVE_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  writeKept(list);
  return true;
}

// End a kept game for good.
export function endKept(id: string): void {
  writeKept(readKept().filter((e) => e.id !== id));
}
