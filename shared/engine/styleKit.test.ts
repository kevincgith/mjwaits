import { describe, expect, it } from "vitest";
import { seededRng } from "./bots";
import { exportScores, parseBackup, replay, DEFAULT_SETTINGS, type ScoreStore } from "./ledger";
import { liveTilesLeft, newGame, playFeatures, sameTile } from "./game";
import { allTileKinds, tileKey, type Tile } from "./mahjong";
import { STYLE_LABEL, STYLE_SHAPE, STYLES, engineFor, rulesFor, type AnyStyleEngine } from "./styles/index";
import { ledgerGame, playTable } from "./testkit";
import type { Wind } from "./scoring";
import { registerTestStyle } from "./styles/testStyle";

// 測試, a test-only third style, runs every check below beside the real ones.
registerTestStyle();

// What every registered style must do, checked the same way for each - no
// style named here. A new style (JP…) is held to all of it the moment it's
// registered: its hands, its money, whole games at a table with the kit's
// player and with the app's bots, and its Ledger games and exports.

type Rng = () => number;

// A random complete hand of `melds` sets and a pair, no tile kind past four.
function completeHand(r: Rng, melds: number): Tile[] {
  const kinds = allTileKinds();
  const count = new Map<string, number>();
  const take = (t: Tile, n = 1) => count.set(tileKey(t), (count.get(tileKey(t)) ?? 0) + n);
  const room = (t: Tile, n = 1) => (count.get(tileKey(t)) ?? 0) + n <= 4;
  const tiles: Tile[] = [];
  while (tiles.length < melds * 3) {
    if (r() < 0.6) {
      const suit = (["m", "t", "b"] as const)[Math.floor(r() * 3)];
      const start = 1 + Math.floor(r() * 7);
      const run = [0, 1, 2].map((d) => ({ suit, rank: start + d }) as Tile);
      if (run.every((t) => room(t))) run.forEach((t) => (take(t), tiles.push(t)));
    } else {
      const t = kinds[Math.floor(r() * kinds.length)];
      if (room(t, 3)) (take(t, 3), tiles.push(t, t, t));
    }
  }
  for (;;) {
    const t = kinds[Math.floor(r() * kinds.length)];
    if (room(t, 2)) return [...tiles, t, t];
  }
}

const situation = (e: AnyStyleEngine, selfDraw: boolean, winningTile: Tile) => ({
  seatWind: 1 as Wind,
  roundWind: 1 as Wind,
  selfDraw,
  winningTile,
  ...e.defaultSituation,
});

describe.each(STYLES)("style %s", (style) => {
  const e = engineFor(style);
  const rules = e.defaultRules;

  it("is registered whole: shape, label, rules", () => {
    expect(e.id).toBe(style);
    const shape = STYLE_SHAPE[style];
    expect(e.shape).toEqual(shape);
    expect(shape.handSize).toBe(shape.melds * 3 + 1);
    expect(shape.completeSize).toBe(shape.handSize + 1);
    expect(STYLE_LABEL[style].zh).toBeTruthy();
    expect(STYLE_LABEL[style].unit).toBeTruthy();
    // Rules read back as themselves; anything unreadable falls back, never throws.
    expect(e.rulesOf(undefined)).toEqual(rules);
    expect(e.rulesOf(JSON.parse(JSON.stringify(rules)))).toEqual(rules);
    for (const junk of [null, "x", 7, [], { nonsense: true }]) expect(() => e.rulesOf(junk)).not.toThrow();
    // Read once per saved object.
    const saved = JSON.parse(JSON.stringify(rules));
    expect(rulesFor(style, saved)).toBe(rulesFor(style, saved));
    expect(e.minWin(rules)).toBeGreaterThanOrEqual(0);
    const max = e.maxWin(rules);
    if (max !== null) expect(max).toBeGreaterThanOrEqual(e.minWin(rules));
    expect(e.bigWin).toBeGreaterThan(e.minWin(rules));
  });

  it("agrees with itself on 400 random hands: complete, waits, shanten, score", () => {
    const r = seededRng(1000 + STYLES.indexOf(style));
    const kinds = allTileKinds();
    const m = e.shape.melds;
    for (let i = 0; i < 400; i++) {
      const full = completeHand(r, m);
      expect(full.length).toBe(e.shape.completeSize);
      expect(e.isComplete(full, m, rules), JSON.stringify(full)).toBe(true);
      expect(e.shanten(full, m, rules)).toBeLessThan(0);
      // One tile out: ready, waiting on (at least) that tile - and complete
      // with each wait it names, not with a tile it doesn't.
      const k = Math.floor(r() * full.length);
      const out = full[k];
      const hand = [...full.slice(0, k), ...full.slice(k + 1)];
      expect(e.shanten(hand, m, rules)).toBe(0);
      const waits = e.waits(hand, m, rules);
      expect(waits.some((w) => sameTile(w, out)), `${JSON.stringify(hand)} waits on ${tileKey(out)}`).toBe(true);
      for (const w of waits) expect(e.isComplete([...hand, w], m, rules)).toBe(true);
      // (Not a tile the hand holds all four of: there's no fifth to wait on.)
      const other = kinds.find((t) => !waits.some((w) => sameTile(w, t)) && hand.filter((h) => sameTile(h, t)).length < 4);
      if (other) expect(e.isComplete([...hand, other], m, rules), `${JSON.stringify(hand)} + ${tileKey(other)}, waits ${waits.map(tileKey)}`).toBe(false);
      // It scores, in range, and says whether it's a win by the style's own least.
      for (const selfDraw of [false, true]) {
        const score = e.score({ declaredMelds: [], freeTiles: full, bonusTiles: [] }, situation(e, selfDraw, out), rules);
        expect(score, JSON.stringify(full)).not.toBeNull();
        expect(Number.isFinite(score!.total)).toBe(true);
        expect(score!.total).toBeGreaterThanOrEqual(0);
        const max = e.maxWin(rules);
        if (max !== null) expect(score!.total).toBeLessThanOrEqual(max);
        expect(score!.isWin).toBe(score!.total >= e.minWin(rules));
      }
    }
  }, 60_000);

  it("pays: every win and false win sums to zero, the right seats pay, the limit holds", () => {
    if (e.builtIn) return; // (HKTW's money is the ledger's: the baseline holds it.)
    const r = seededRng(2000);
    const min = e.minWin(rules);
    const max = e.maxWin(rules) ?? min + 20;
    for (let i = 0; i < 300; i++) {
      const winner = Math.floor(r() * 4);
      const value = min + Math.floor(r() * (max - min + 1));
      const selfDraw = r() < 0.5;
      const discarder = selfDraw ? null : (winner + 1 + Math.floor(r() * 3)) % 4;
      const bao = selfDraw && r() < 0.3 ? (winner + 1 + Math.floor(r() * 3)) % 4 : null;
      const pay = e.payments({ winner, value, discarder, bao }, rules, 4);
      expect(pay.reduce((a, b) => a + b, 0)).toBe(0);
      expect(pay[winner]).toBeGreaterThanOrEqual(0);
      pay.forEach((d, s) => s !== winner && expect(d).toBeLessThanOrEqual(0));
      if (bao !== null) pay.forEach((d, s) => s !== winner && s !== bao && expect(d).toBe(0));
      if (discarder !== null) expect(pay[discarder]).toBe(Math.min(...pay));
      // Over the limit pays the limit.
      if (e.maxWin(rules) !== null) expect(e.payments({ winner, value: max + 5, discarder, bao }, rules, 4)).toEqual(e.payments({ winner, value: max, discarder, bao }, rules, 4));
    }
    for (let offender = 0; offender < 4; offender++) {
      const f = e.falseWin(offender, rules, 4);
      expect(f.reduce((a, b) => a + b, 0)).toBe(0);
      expect(f[offender]).toBeLessThan(0);
      f.forEach((d, s) => s !== offender && expect(d).toBeGreaterThanOrEqual(0));
    }
  });

  it("keeps its dead wall back (留底): a 流局 leaves exactly those tiles, never drawn", () => {
    const g = newGame({ style, styleRules: rules });
    expect(liveTilesLeft(g)).toBe(g.wall.length - playFeatures(g).deadWall);
    // (playTable throws if a hand is drawn with any other count left, or a
    // draw ever reaches into the dead wall. Few calls, so hands run out.)
    let drawn = 0;
    for (const seed of [1, 2, 3]) drawn += playTable({ style, hands: 10, seed: 5500 + seed, appetite: 0.1 }).seen.drawn ?? 0;
    expect(drawn).toBeGreaterThan(0);
  }, 120_000);

  it("plays whole games with the kit's player: legal, tiles all there, money and ledger agreeing", () => {
    for (const seed of [1, 2, 3, 4]) {
      const run = playTable({ style, hands: 10, seed: 5000 + seed, appetite: seed / 5 });
      expect(run.hands).toHaveLength(10);
      // (A match's リーチ sticks still on the table are out of everyone's totals.)
      const sticks = (run.final.match?.sticks ?? 0) * (playFeatures(run.final).riichiRules?.stick ?? 0);
      expect(run.totals.reduce((a, b) => a + b, 0) + sticks).toBe(0);
    }
  }, 120_000);

  it("plays whole games with the app's bots, every move legal", () => {
    for (const seed of [1, 2]) playTable({ style, hands: 8, seed: 6000 + seed, bots: true });
  }, 120_000);

  it("keeps Ledger games keyed in: totals and pot balance, and the backup reads back", () => {
    const games = [1, 2, 3].map((seed) => ledgerGame({ seed: 7000 + seed, entries: 40, style }));
    for (const g of games) {
      const st = replay(g);
      expect(st.style).toBe(style);
      const sum = Object.values(st.totals).reduce((a, b) => a + b, 0);
      expect(sum + st.pot).toBe(0);
    }
    const store: ScoreStore = { active: games[0], history: games.slice(1), roster: [], settings: DEFAULT_SETTINGS };
    expect(parseBackup(exportScores(store, 0))).toEqual(store);
  });
});

// A dead wall beside bonus tiles: a flower's replacement comes from the
// wall's end and must stop at the dead wall too (測試 with its flowers in -
// neither HKTW nor HK keeps tiles back).
describe("a dead wall with bonus tiles in play", () => {
  it("replaces flowers without drawing into the dead wall, to the last live tile", () => {
    const style = registerTestStyle();
    const styleRules = { flowers: true };
    const g = newGame({ style, styleRules });
    expect(playFeatures(g).deadWall).toBeGreaterThan(0);
    expect(playFeatures(g).bonusTiles).toBe(true);
    // (Seeds where the last live tile drawn is a flower: nothing is left to
    // replace it with - a table that reached into the dead wall fails here.)
    let drawn = 0;
    for (const seed of [5642, 5643, 5681]) drawn += playTable({ style, styleRules, hands: 6, seed, appetite: 0.1 }).seen.drawn ?? 0;
    expect(drawn).toBeGreaterThan(0);
    for (const seed of [1, 2]) playTable({ style, styleRules, hands: 8, seed: 5700 + seed, bots: true });
  }, 120_000);
});
