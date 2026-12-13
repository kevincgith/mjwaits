// How far an HK hand is from a win the table will pay off a discard - the
// bots' plan for 起糊. A real player at a 三番起糊 table picks the 番 early
// (a flush, 對對糊, a dragon pair to pung, 門前清 and 平糊) and builds to it,
// rather than getting ready on whatever comes and hoping for a 自摸 to make
// it up. So each plan here is a shape to build (the tiles it keeps, and how
// it's made) with what it scores off a discard; plans short of the least
// win don't count, and the hand is as far as its nearest plan that does.
// Nothing is counted for 自摸, 槓上開花 or 海底, which no one can plan on.

import { standardShanten, tileKey, type Tile } from "../mahjong";
import type { AimView } from "./types";
import { fanOf, hkBonusFan, type HkPatternId, type HkRules } from "./hkScoring";
import { hkSpecialDistances, HK_MELDS } from "./hkShape";

type Suit = "m" | "t" | "b";
type Flush = { kind: "none" } | { kind: "half" | "full"; suit: Suit };
const FLUSHES: Flush[] = [{ kind: "none" }, ...(["m", "t", "b"] as Suit[]).flatMap((suit): Flush[] => [{ kind: "half", suit }, { kind: "full", suit }])];

// Exchanges from four pungs and a pair (ready 0): each pung counts two, a
// pair one, five groups at most.
function pungShanten(counts: Map<string, number>, setsMade: number): number {
  let sets = setsMade;
  let pairs = 0;
  for (const c of counts.values()) {
    if (c >= 3) sets++;
    else if (c === 2) pairs++;
  }
  sets = Math.min(HK_MELDS, sets);
  pairs = Math.min(pairs, HK_MELDS + 1 - sets);
  return 2 * (HK_MELDS - sets) - pairs;
}

function countKinds(tiles: readonly Tile[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of tiles) out.set(tileKey(t), (out.get(tileKey(t)) ?? 0) + 1);
  return out;
}

const removeKind = (tiles: Tile[], key: string, n: number): Tile[] => {
  const out: Tile[] = [];
  let left = n;
  for (const t of tiles) {
    if (left > 0 && tileKey(t) === key) left--;
    else out.push(t);
  }
  return out;
};

/**
 * Exchanges from ready on a hand that wins off a discard at `least` 番 or
 * more: 0 ready on such a plan, Infinity-free (a hand with no plan in reach
 * is counted well back of its plain shape).
 */
export function hkAimShanten(view: AimView, least: number, rules: HkRules): number {
  const fan = (id: HkPatternId) => {
    const v = fanOf(rules, id);
    return v === "limit" ? rules.limitFan : v;
  };
  const melds = view.melds;
  const meldsLeft = HK_MELDS - melds.length;
  const open = melds.some((m) => !m.concealed);
  const plain = standardShanten(view.tiles, meldsLeft);
  if (least <= 0) return plain;

  // (門前清 only where the scorer counts it: with flowers in play, only if the table says so.)
  const concealedFan = open || (rules.flowers && !rules.concealedWithFlowers) ? 0 : fan("concealed");
  const base = hkBonusFan(view.bonus, view.seatWind, rules) + concealedFan;
  const honourWorth = (rank: number) => (rank >= 5 ? fan("dragon") : 0) + (rank === view.seatWind ? fan("seat-wind") : 0) + (rank === view.roundWind ? fan("round-wind") : 0);
  const meldHonours = melds.filter((m) => m.tiles[0].suit === "z" && m.kind !== "run").reduce((a, m) => a + honourWorth(m.tiles[0].rank), 0);
  const hasRun = melds.some((m) => m.kind === "run");
  const hasPung = melds.some((m) => m.kind !== "run");

  let best = Infinity;
  for (const flush of FLUSHES) {
    // The melds must fit the plan, and the tiles it keeps are the rest's
    // material; the others are thrown (each a tile to replace).
    if (flush.kind !== "none" && melds.some((m) => m.tiles[0].suit !== flush.suit && (flush.kind === "full" || m.tiles[0].suit !== "z"))) continue;
    const kept = flush.kind === "none" ? view.tiles : view.tiles.filter((t) => t.suit === flush.suit || (flush.kind === "half" && t.suit === "z"));
    const flushFan = flush.kind === "half" ? fan("half-flush") : flush.kind === "full" ? fan("full-flush") : 0;
    const counts = countKinds(kept);
    // Value honours held: pungs (sure) and pairs (one more tile each).
    let honourFan = meldHonours;
    const pairs: { key: string; worth: number }[] = [];
    for (const [key, c] of counts) {
      if (!key.startsWith("z")) continue;
      const worth = honourWorth(Number(key.slice(1)));
      if (worth <= 0) continue;
      if (c >= 3) honourFan += worth;
      else if (c === 2 && view.unseen({ suit: "z", rank: Number(key.slice(1)) }) > 0) pairs.push({ key, worth });
    }
    pairs.sort((a, b) => b.worth - a.worth);
    const fixed = base + flushFan + honourFan;

    // 對對糊: pairs become pungs as it goes (a value pair's 番 counts, but
    // for the one left as the eye when no other pair can be).
    if (!hasRun) {
      const sh = pungShanten(counts, melds.length);
      const allPairs = [...counts.values()].filter((c) => c === 2).length;
      const pairFan = pairs.reduce((a, p) => a + p.worth, 0) - (pairs.length && pairs.length === allPairs ? pairs[pairs.length - 1].worth : 0);
      if (fixed + fan("all-triplets") + pairFan >= least) best = Math.min(best, sh);
    }
    // The usual shape, with up to two value pairs set to be punged.
    for (let k = 0; k <= Math.min(2, pairs.length); k++) {
      let rest = kept;
      let worth = 0;
      for (const p of pairs.slice(0, k)) {
        rest = removeKind(rest, p.key, 2);
        worth += p.worth;
      }
      if (meldsLeft - k < 0) continue;
      const sh = (k ? standardShanten(rest, meldsLeft - k) + k : standardShanten(rest, meldsLeft));
      if (fixed + worth >= least) best = Math.min(best, sh);
      // 平糊: runs only, honours at most the eye - a guess until ready (+½).
      else if (k === 0 && !hasPung && fixed + worth + fan("all-runs") >= least) {
        const noTrips = [...counts.values()].every((c) => c < 3);
        const honourKinds = [...counts.keys()].filter((key) => key.startsWith("z")).length;
        if (noTrips && honourKinds <= 1) best = Math.min(best, sh + 0.5);
      }
    }
  }

  // The concealed special hands (a limit, or 七對子 where it's played).
  let floor = plain;
  if (!melds.length && view.tiles.length >= 13) {
    const away = hkSpecialDistances(view.tiles, { sevenPairs: rules.sevenPairs });
    best = Math.min(best, away.orphans);
    floor = Math.min(floor, away.orphans);
    if (rules.sevenPairs && base - concealedFan + fan("seven-pairs") >= least) best = Math.min(best, away.pairs);
  }

  // No plan in reach: well back of the plain shape.
  return Number.isFinite(best) ? Math.max(best, floor) : plain + 3;
}
