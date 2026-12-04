import { describe, expect, it } from "vitest";
import { fullWall, newGame, nextHand, HUMAN, type GameState, type WallTile } from "./game";
import { seededRng } from "./bots";
import { DESTINY_KINDS, destinyMet, destinyName, destinyTier, luckyDeal, luckyDraw, pickDestiny, themeFit, type Destiny, type FunLevel, type FunLuck } from "./luck";
import { isCompleteHand, parseHand, tileKey, type Tile } from "./mahjong";

const keys = (tiles: Tile[]) => tiles.map(tileKey).sort();
const wallTiles = (wall: WallTile[]) => wall.flatMap((w) => ("tile" in w ? [w.tile] : []));

describe("luckyDeal", () => {
  it("swaps off-theme tiles for on-theme ones without making or losing a tile", () => {
    const hand = parseHand("1234m567t19b1234z567z");
    const wall: WallTile[] = parseHand("6789m6789m2345t").map((tile) => ({ tile }));
    const before = keys([...hand, ...wallTiles(wall)]);
    const destiny: Destiny = { kind: "flush", suit: "m" };
    luckyDeal(hand, wall, "blessed", seededRng(1), destiny);
    expect(keys([...hand, ...wallTiles(wall)])).toEqual(before);
    expect(hand).toHaveLength(16);
    expect(hand.filter((t) => t.suit === "m").length).toBe(4 + 7);
  });

  it("is on a fun game's deal: your hand leans toward its destiny", () => {
    let fitted = 0;
    let plain = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const fun = newGame({ fun: "veryLucky" });
      const d = fun.fun!.destiny!;
      fitted += fun.players[HUMAN].hand.filter((t, i, h) => themeFit(d, h.slice(0, i).concat(h.slice(i + 1)), t) > 0).length;
      const normal = newGame();
      plain += normal.players[HUMAN].hand.filter((t, i, h) => themeFit(d, h.slice(0, i).concat(h.slice(i + 1)), t) > 0).length;
      // Every tile still there: 144 in all.
      const all = fun.players.flatMap((p) => p.hand.length + p.flowers.length).reduce((a, b) => a + b, 0) + fun.wall.length;
      expect(all).toBe(fullWall().length);
    }
    expect(fitted).toBeGreaterThan(plain);
  });
});

describe("luckyDraw", () => {
  const ready = parseHand("123m456m789m123t5z"); // 13 tiles, 4 melds needed + pair: waits on 5z
  it("closing help: brings a winning tile from anywhere in the wall", () => {
    const wall: WallTile[] = [...parseHand("1t2t3t4t5t6t7t8t9t1b2b3b"), { suit: "z" as const, rank: 5 }].map((tile) => ({ tile }));
    const luck: FunLuck = { seat: 0, level: "lucky" };
    expect(luckyDraw(ready, 4, wall, luck, true, () => 0)).toBe("closing");
    expect(isCompleteHand([...ready, (wall[0] as { tile: Tile }).tile], 4)).toBe(true);
    expect(luck.waited).toBe(0);
  });

  it("closing help grows each draw it misses", () => {
    const wall: WallTile[] = parseHand("1t2t3t5z").map((tile) => ({ tile }));
    const luck: FunLuck = { seat: 0, level: "lucky" }; // 0.2, then 0.32, 0.44...
    expect(luckyDraw(ready, 4, wall, luck, true, () => 0.3)).toBe(null);
    expect(luck.waited).toBe(1);
    expect(luckyDraw(ready, 4, wall, luck, true, () => 0.3)).toBe("closing");
  });

  it("no closing help once a win can't be taken", () => {
    const wall: WallTile[] = parseHand("1t2t3t5z").map((tile) => ({ tile }));
    expect(luckyDraw(ready, 4, wall, { seat: 0, level: "blessed" }, false, () => 0)).not.toBe("closing");
  });

  it("a lucky draw picks the destiny's tile from down the wall", () => {
    const hand = parseHand("11m23m46m78m89t12z3z"); // 13 tiles, 4 melds needed
    const wall: WallTile[] = parseHand("9b9b1t5m").map((tile) => ({ tile }));
    const luck: FunLuck = { seat: 0, level: "lucky", destiny: { kind: "flush", suit: "m" } };
    expect(luckyDraw(hand, 4, wall, luck, true, () => 0)).toBe("lucky");
    expect(tileKey((wall[0] as { tile: Tile }).tile)).toBe("m5");
  });
});

describe("destinies", () => {
  const hand = parseHand("1234m567t19b1234z567z");
  it("every pattern turns up, the rare ones more the luckier", () => {
    const tally = (level: FunLevel) => {
      const rng = seededRng(3);
      const seen = new Map<string, number>();
      for (let i = 0; i < 3000; i++) {
        const d = pickDestiny(hand, level, rng);
        seen.set(d.kind, (seen.get(d.kind) ?? 0) + 1);
      }
      return seen;
    };
    const blessed = tally("blessed");
    expect([...blessed.keys()].sort()).toEqual([...DESTINY_KINDS].sort());
    const legendary = (m: Map<string, number>) => DESTINY_KINDS.filter((k) => destinyTier({ kind: k }) === "legendary").reduce((n, k) => n + (m.get(k) ?? 0), 0);
    expect(legendary(blessed)).toBeGreaterThan(legendary(tally("veryLucky")));
    expect(legendary(tally("veryLucky"))).toBeGreaterThan(legendary(tally("lucky")));
  });

  it("帶X is built round the hand's own rank, and named for it", () => {
    const rng = seededRng(9);
    for (let i = 0; i < 200; i++) {
      const d = pickDestiny(parseHand("345m456m567t3b4b5b6b1z2z3z"), "blessed", rng);
      if (d.kind === "pureRank" || d.kind === "mixedRank") {
        expect(d.rank).toBe(5);
        expect(destinyName(d)).toMatch(/帶五$/);
      }
    }
  });

  it("not the same destiny two hands running", () => {
    const rng = seededRng(5);
    for (let i = 0; i < 300; i++) expect(pickDestiny(hand, "lucky", rng, "flush").kind).not.toBe("flush");
  });

  it("the next hand's deal picks a new one", () => {
    let s = newGame({ fun: "blessed" });
    for (let i = 0; i < 20; i++) {
      const was = s.fun!.destiny!.kind;
      s = { ...s, phase: { kind: "over", result: { winner: null, from: null, tile: null, score: null, scoreError: null, deltas: [0, 0, 0, 0] } } } as GameState;
      s = nextHand(s);
      expect(s.fun!.destiny!.kind).not.toBe(was);
    }
  });

  it("knows a destiny hand when it sees one", () => {
    const pung = (t: string) => ({ kind: "triplet" as const, tiles: parseHand(t) });
    expect(destinyMet({ kind: "bigDragons" }, parseHand("555z666z777z123m99m"), [])).toBe(true);
    expect(destinyMet({ kind: "bigDragons" }, parseHand("55z666z777z123m999m"), [])).toBe(false);
    expect(destinyMet({ kind: "flushPungs", suit: "t" }, parseHand("111t222t333t55t"), [pung("777t"), pung("999t")])).toBe(true);
    expect(destinyMet({ kind: "pungs" }, parseHand("111t222t333t55t"), [{ kind: "run", tiles: parseHand("789m") }])).toBe(false);
    expect(destinyMet({ kind: "allHonours" }, parseHand("111z222z333z55z"), [pung("777z"), pung("666z")])).toBe(true);
    expect(destinyMet({ kind: "pureTerminals" }, parseHand("111m999m111t99t"), [pung("999b")])).toBe(true);
    expect(destinyMet({ kind: "pureStraight", suit: "b" }, parseHand("123b456b789b55b"), [])).toBe(true);
    // 帶么: a terminal in every set; 混 needs honours somewhere, 全 none.
    expect(destinyMet({ kind: "pureOutside" }, parseHand("123m789m111t99b"), [{ kind: "run", tiles: parseHand("789t") }, pung("111b")])).toBe(true);
    expect(destinyMet({ kind: "pureOutside" }, parseHand("123m789m111t99b"), [{ kind: "run", tiles: parseHand("678t") }, pung("111b")])).toBe(false);
    expect(destinyMet({ kind: "mixedOutside" }, parseHand("123m789m111z99b"), [pung("999t"), pung("111b")])).toBe(true);
    expect(destinyMet({ kind: "mixedOutside" }, parseHand("123m789m111t99b"), [pung("999t"), pung("111b")])).toBe(false);
    // 帶X: every set holds a 5 (全: the pair too, no honours).
    expect(destinyMet({ kind: "pureRank", rank: 5 }, parseHand("345m456m567t55b"), [pung("555t"), pung("555m")])).toBe(true);
    expect(destinyMet({ kind: "pureRank", rank: 5 }, parseHand("345m456m567t55z"), [pung("555t"), pung("555m")])).toBe(false);
    expect(destinyMet({ kind: "mixedRank", rank: 5 }, parseHand("345m456m111z55z"), [pung("555t"), pung("222z")])).toBe(true);
    expect(destinyMet({ kind: "mixedRank", rank: 5 }, parseHand("345m678m111z55z"), [pung("555t"), pung("222z")])).toBe(false);
  });

  it("the closing help would rather finish the destiny hand", () => {
    // Off the destiny's way (a run to finish): its only win still comes, at half the help.
    const hand = parseHand("111z222z333z1m2m55z"); // 13 tiles, 4 melds
    const wall: WallTile[] = parseHand("3m3m5z").map((tile) => ({ tile }));
    const luck: FunLuck = { seat: 0, level: "blessed", destiny: { kind: "allHonours" } };
    expect(luckyDraw(hand, 4, wall, luck, true, () => 0)).toBe("closing");
    expect(tileKey((wall[0] as { tile: Tile }).tile)).toBe("m3"); // only win on this wait
    // On its way: the win that makes 字一色, not the 1m before it.
    const pairs = parseHand("111z222z333z44z55z"); // waits on 4z or 5z
    const wall2: WallTile[] = parseHand("1m4z").map((tile) => ({ tile }));
    expect(luckyDraw(pairs, 4, wall2, luck, true, () => 0)).toBe("closing");
    expect(tileKey((wall2[0] as { tile: Tile }).tile)).toBe("z4");
  });
});
