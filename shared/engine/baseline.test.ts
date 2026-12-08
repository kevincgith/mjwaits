import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, exportScores, mergeScores, parseBackup, replay, type ScoreGame, type ScoreStore } from "./ledger";
import { ledgerGame, playTable, type TableOpts, type TableRun } from "./testkit";
import { sheetCsv } from "../../src/lib/scoreViews";

// The baseline: what a fixed set of games comes to, kept in __baseline__/ and
// compared byte for byte on every run - Play tables (each hand's result and
// payments, the 拉, the ledger the table keeps), Ledger games keyed in by hand
// (every total, 拉, 莊, pot and hand row as replay works them out), and both
// exports (the JSON backup and each game's CSV sheet).
//
// It is there so the style work (making room for more styles) can move code
// around without changing a single number a player sees - HKTW's above all.
// A failure means behaviour changed. If that was meant (a rule fixed on
// purpose), look at the diff, then rewrite the files:
//   npx vitest run shared/engine/baseline.test.ts -u

const json = (v: unknown) => JSON.stringify(v, null, 1) + "\n";

const SWAP_ALL = { winds: [1, 2, 3, 4] as (1 | 2 | 3 | 4)[], rounds: [1, 1, 2, 2, 3, 3], tiles: [3, 3, 3, 4, 5, 6], quick: true };

const PLAY_HKTW: TableOpts[] = [
  ...[1, 2, 3, 4, 5, 6].map((seed) => ({ hands: 16, seed })),
  ...[7, 8, 9, 10].map((seed) => ({ hands: 24, seed, multiWin: true, appetite: 0.3 })),
  // (Seed 156 is one of the few whose 雙響 loser then self-draws: 反雪.)
  { hands: 24, seed: 156, multiWin: true, appetite: 0.3 },
  ...[11, 12].map((seed) => ({ hands: 16, seed, jackpot: 5 })),
  { hands: 16, seed: 13, noFanXue: true, multiWin: true },
  { hands: 16, seed: 14, noBaoZimo: true, appetite: 0.8 },
  { hands: 16, seed: 15, noSecondChance: true, appetite: 0.2 },
  { hands: 16, seed: 16, appetite: 0.9 },
  // (Rare corners, each pinned by a seed that reaches it: 包自摸 - a self-draw
  // off a kong of someone's discard - and 搶槓.)
  { hands: 16, seed: 300, appetite: 0.9 },
  { hands: 16, seed: 331, appetite: 0.9 },
  { hands: 16, seed: 377, appetite: 0.9 },
  // (Added at the end - the exports below take the first three. 換牌 on every
  // round, the kit's player giving and taking; then 神之手 at each level.)
  { hands: 12, seed: 500, swapRules: SWAP_ALL },
  { hands: 12, seed: 502, swapRules: SWAP_ALL, multiWin: true, appetite: 0.8 },
  { hands: 12, seed: 503, fun: "lucky" },
  { hands: 12, seed: 504, fun: "veryLucky" },
  { hands: 12, seed: 505, fun: "blessed" },
];

const PLAY_HK: TableOpts[] = [
  ...[21, 22, 23].map((seed) => ({ hands: 12, seed, style: "hk" as const })),
  ...[24, 25].map((seed) => ({ hands: 12, seed, style: "hk" as const, styleRules: { minFan: 0, multiWin: "all" } })),
  { hands: 12, seed: 26, style: "hk" as const, styleRules: { minFan: 1, payScale: "full", discardPays: "full" }, appetite: 0.8 },
  { hands: 12, seed: 27, style: "hk" as const, styleRules: { flowers: false, minFan: 0 } },
  // (Rare corners, each pinned by a seed that reaches it: 十二章包 and 花糊;
  // 搶槓; a 自摸 off a kong's replacement; 包 beside 一炮多響.)
  { hands: 12, seed: 678, style: "hk" as const, appetite: 0.9 },
  { hands: 12, seed: 486, style: "hk" as const, appetite: 0.9 },
  { hands: 12, seed: 426, style: "hk" as const, appetite: 0.9 },
  { hands: 12, seed: 861, style: "hk" as const, styleRules: { minFan: 0, multiWin: "all" }, appetite: 0.9 },
];

const tableRecord = (o: TableOpts, run: TableRun) => ({ opts: o, totals: run.totals, hands: run.hands, ledger: replay(run.ledger).totals });

const covered = (runs: TableRun[]) => {
  const seen: Record<string, number> = {};
  for (const r of runs) for (const [k, n] of Object.entries(r.seen)) seen[k] = (seen[k] ?? 0) + n;
  return seen;
};

const LEDGER_HKTW = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => ({ seed, entries: 40 }));
const LEDGER_HK = [
  { seed: 31, entries: 30, style: "hk" as const },
  { seed: 32, entries: 30, style: "hk" as const, styleRules: { payScale: "full", discardPays: "full", minFan: 0 } },
  { seed: 33, entries: 30, style: "hk" as const, styleRules: { limitFan: 8, minFan: 1 } },
];

// What a ledger comes to, as every Scores view reads it.
const ledgerRecord = (g: ScoreGame) => {
  const st = replay(g);
  return {
    id: g.id,
    totals: st.totals,
    seats: st.seats,
    dealer: st.dealer,
    streak: st.streak,
    round: { wind: st.roundWind, circle: st.circle, east: st.east, label: st.label },
    lahs: st.lahs,
    pot: st.pot,
    paid: st.paid,
    fanXueDue: st.fanXueDue,
    hands: st.hands,
  };
};

describe("baseline: Play tables", () => {
  it("HKTW", async () => {
    const runs = PLAY_HKTW.map((o) => playTable(o));
    await expect(json(PLAY_HKTW.map((o, i) => tableRecord(o, runs[i])))).toMatchFileSnapshot("./__baseline__/play-hktw.json");
    // The set really walks the money's corners.
    const seen = covered(runs);
    for (const k of ["won:selfDraw", "won:discard", "won:multi", "drawn", "fanXue", "bao:包自摸", "robKong", "surrender", "discard+riichi", "concealedKong", "addedKong", "claim:kong", "swap:give", "swap:take"]) {
      expect(seen[k] ?? 0, k).toBeGreaterThan(0);
    }
  }, 120_000);

  it("HK", async () => {
    const runs = PLAY_HK.map((o) => playTable(o));
    await expect(json(PLAY_HK.map((o, i) => tableRecord(o, runs[i])))).toMatchFileSnapshot("./__baseline__/play-hk.json");
    const seen = covered(runs);
    for (const k of ["won:selfDraw", "won:discard", "won:multi", "drawn", "bao:十二章包", "flowerWin", "robKong", "won:afterKong"]) expect(seen[k] ?? 0, k).toBeGreaterThan(0);
  }, 120_000);
});

describe("baseline: Ledger games keyed in", () => {
  it("HKTW", async () => {
    await expect(json(LEDGER_HKTW.map((o) => ledgerRecord(ledgerGame(o))))).toMatchFileSnapshot("./__baseline__/ledger-hktw.json");
  });

  it("HK", async () => {
    await expect(json(LEDGER_HK.map((o) => ledgerRecord(ledgerGame(o))))).toMatchFileSnapshot("./__baseline__/ledger-hk.json");
  });
});

describe("baseline: exports", () => {
  // Every game above, as one device's Scores store.
  const games = () => [
    ...LEDGER_HKTW.map((o) => ledgerGame(o)),
    ...LEDGER_HK.map((o) => ledgerGame(o)),
    ...PLAY_HKTW.slice(0, 3).map((o) => playTable(o).ledger),
    ...PLAY_HK.slice(0, 2).map((o) => playTable(o).ledger),
  ];
  const store = (): ScoreStore => {
    const [active, ...history] = games();
    return {
      active,
      history,
      roster: [{ name: "Ann" }, { name: "Bo" }, { name: "Cy" }, { name: "Di" }, { name: "Eve" }] as ScoreStore["roster"],
      settings: { ...DEFAULT_SETTINGS, zhaHu: 50 },
    };
  };

  it("the backup file", async () => {
    const s = store();
    const text = exportScores(s, 1_700_000_000_000);
    await expect(text + "\n").toMatchFileSnapshot("./__baseline__/backup.json");
    // It reads back as it was, and merging it into itself changes nothing.
    const back = parseBackup(text);
    expect(back).toEqual(s);
    expect(mergeScores(back!, back!)).toEqual(s);
  }, 60_000);

  it("each game's CSV sheet", async () => {
    const sheets = games().flatMap((g) => {
      const st = replay(g);
      return [`### ${g.id}`, sheetCsv(g, st, st.players), `### ${g.id} merged`, sheetCsv(g, st, st.players, true)];
    });
    await expect(sheets.join("\n") + "\n").toMatchFileSnapshot("./__baseline__/sheets.csv");
  }, 60_000);
});
