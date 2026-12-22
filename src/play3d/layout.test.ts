import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BACK, faceOf, feltToHand, layoutTable, THICK, TILE_H, TILE_W, type Dims, type Piece } from "./layout";
import { apply, chain, rotateX, translate } from "./mat";
import { giverOrder, swapSlots } from "./swapOrder";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import type { GLFlight, GLSide, GLSwapRow, GLTableView, GLWall } from "./types";

// A phone on its side (844 x 390), as the table measures it there.
const DIMS: Dims = { feltW: 713, feltH: 520, rem: 16, under: 43.9, hand: 48.75, tile: 36.1, wall: 26, wallTop: 35, middle: 19.5, compass: 70.2, handTop: 470 };
// (Seen from your row: near enough the felt's own plane for this.)
DIMS.project = (x, y) => ({ x: x - DIMS.feltW / 2, y: y - DIMS.feltH - 40, s: 1 });

const wall = (count: number): GLWall => ({ count, tiles: null, drew: false, down: false, winningTile: null, melds: [], hideConcealed: true, flowers: [], wallGrow: 1, topple: { at: 0, step: 0, dur: 0.5 } });
const SIDES: GLSide[] = ["bottom", "right", "top", "left"];

// Each taker taking `n` from every other pile, as PlayPanel lays a take out.
function take(taker: GLSide, n: number): GLTableView {
  const givers = SIDES.filter((s) => s !== taker);
  const order = giverOrder(taker, givers.map((side, key) => ({ side, key })));
  const flights: GLFlight[] = [];
  const rowGroups: GLSwapRow["groups"] = [];
  order.forEach((key, group) => {
    const from = givers[key];
    const places = Array.from({ length: n }, (_, i) => i + 1);
    const slots = swapSlots(from, taker, places);
    slots.forEach((place, slot) => flights.push({ id: flights.length + 1, from, place, to: taker, group, slot, tile: null, flip: false }));
    rowGroups.push({ tiles: places.map(() => null), shown: places.map(() => false) });
  });
  const pile = { slots: Array.from({ length: 6 }, () => "back" as const), standing: false, picked: [], pickable: false };
  return {
    walls: { right: wall(16), top: wall(16), left: wall(16) },
    ponds: { bottom: { tiles: [], pinLast: false }, right: { tiles: [], pinLast: false }, top: { tiles: [], pinLast: false }, left: { tiles: [], pinLast: false } },
    mine: { tiles: [], melds: [], hideConcealed: false, flowers: [], toppled: false, drawKey: "", winLead: 0, sliding: true, given: null },
    spotlight: null,
    piles: { bottom: pile, right: pile, top: pile, left: pile },
    rows: { [taker]: { groups: rowGroups } },
    flights,
  };
}

const flying = (ps: Piece[]) => ps.filter((p) => p.fly?.pose);
const centre = (m: Float32Array) => [m[12], m[13]];
const size = (m: Float32Array) => Math.hypot(m[0], m[1], m[2]);

describe("換牌 flights on the WebGL table", () => {
  for (const taker of SIDES)
    it(`never touch on the way to ${taker}'s row`, () => {
      const out = layoutTable(take(taker, 3), DIMS);
      const ps = flying(taker === "bottom" ? out.hand.pieces : out.felt.pieces);
      expect(ps.length).toBe(9);
      // Through the formation's part of the flight (eased in and out of it at the ends).
      for (let v = 0.15; v <= 0.85; v += 0.01) {
        const ms = ps.map((p) => p.fly!.pose!(v));
        for (let i = 0; i < ms.length; i++)
          for (let j = i + 1; j < ms.length; j++) {
            const [a, b] = [centre(ms[i]), centre(ms[j])];
            const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
            // Never nearer than a tile is wide (0.72em), at the size they show.
            expect(gap, `tiles ${i} and ${j} at ${v.toFixed(2)}`).toBeGreaterThanOrEqual(0.72 * Math.max(size(ms[i]), size(ms[j])) - 0.5);
          }
      }
    });
});

describe("換牌 rows on the WebGL table", () => {
  for (const taker of ["left", "right"] as const)
    it(`leave the piles where they lie when ${taker}'s row lands`, () => {
      const before = take(taker, 3);
      const piles = (v: GLTableView) => layoutTable({ ...v, flights: [] }, DIMS).felt.pieces.filter((p) => p.face === "back").map((p) => centre(p.m).map((n) => Math.round(n)).join());
      const shown = { ...before, rows: { [taker]: { groups: before.rows[taker]!.groups.map((g) => ({ ...g, shown: g.shown.map(() => true) })) } } };
      const noRow = { ...before, rows: {} };
      // (The pile places only - every back on the felt but the row's own.)
      const a = piles(noRow);
      const b = piles(shown);
      expect(b.filter((p) => !a.includes(p)).length).toBe(9);
      expect(a.every((p) => b.includes(p))).toBe(true);
    });
  it("turn a formation at most a quarter on the way across", () => {
    for (const taker of SIDES) {
      const out = layoutTable(take(taker, 3), DIMS);
      for (const p of flying(taker === "bottom" ? out.hand.pieces : out.felt.pieces)) {
        const a = p.fly!.pose!(0.15);
        const b = p.fly!.pose!(0.85);
        const turn = Math.abs(((Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0])) * 180) / Math.PI);
        expect(Math.min(turn, 360 - turn), `to ${taker}`).toBeLessThanOrEqual(91);
      }
    }
  });
});

describe("a side seat's melds on the WebGL table", () => {
  for (const taker of ["left", "right"] as const)
    it(`stay put while ${taker}'s 換牌 row is there`, () => {
      const v = take(taker, 3);
      const meld = { kind: "triplet" as const, tiles: [1, 1, 1].map(() => ({ suit: "m" as const, rank: 5 })), concealed: false, from: 1 };
      const withMelds = { ...v, walls: { ...v.walls, [taker]: { ...v.walls[taker], melds: [meld, meld] } } };
      const melds = (w: GLTableView) => layoutTable({ ...w, flights: [] }, DIMS).felt.pieces.filter((p) => p.face === "m5").map((p) => centre(p.m).map((n) => Math.round(n)).join());
      const shown = { ...withMelds, rows: { [taker]: { groups: withMelds.rows[taker]!.groups.map((g) => ({ ...g, shown: g.shown.map(() => true) })) } } };
      expect(melds(shown)).toEqual(melds({ ...withMelds, rows: {} }));
    });
});

describe("your row on the WebGL table", () => {
  it("puts your bonus tiles out a row, above it, once it runs past the screen", () => {
    const v = take("bottom", 1);
    const meld = { kind: "triplet" as const, tiles: [1, 1, 1].map(() => ({ suit: "b" as const, rank: 2 })), concealed: false, from: 1 };
    const flowers = [1, 2, 3, 4].map((rank) => ({ kind: "flower" as const, rank: rank as 1 | 2 | 3 | 4 }));
    const tiles = Array.from({ length: 7 }, () => ({ tile: { suit: "m" as const, rank: 3 }, drawn: false, selected: false, hint: false, danger: false, barred: false, winner: false, enabled: false }));
    const mine = { ...v.mine, tiles, melds: [meld, meld, meld], flowers, sliding: false };
    const row = (room: number) => layoutTable({ ...v, mine, rows: {}, flights: [] }, { ...DIMS, rowRoom: room }).hand.pieces.filter((p) => p.face.startsWith("flower"));
    expect(row(5000).every((p) => p.m[13] > 0)).toBe(true);
    expect(row(400).every((p) => p.m[13] < 0)).toBe(true);
  });
});

describe("換牌 flights keep their tiles' orientation", () => {
  // The way a tile's own x and y point, as drawn (unit vectors).
  const axes = (m: Float32Array) => {
    const n = (i: number) => {
      const v = [m[i], m[i + 1], m[i + 2]];
      const l = Math.hypot(...v);
      return v.map((x) => x / l);
    };
    return [n(0), n(4)];
  };
  const angle = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
  for (const taker of SIDES)
    it(`from pile to ${taker}'s row - no turn when the formation takes over, nor when it hands over`, () => {
      const d = { ...DIMS, feltToHand: undefined };
      const out = layoutTable(take(taker, 3), d);
      for (const p of flying(taker === "bottom" ? out.hand.pieces : out.felt.pieces)) {
        const [sx, sy] = axes(p.fly!.from);
        const [fx, fy] = axes(p.fly!.pose!(0));
        const [ex, ey] = axes(p.m);
        const [gx, gy] = axes(p.fly!.pose!(1));
        // (Your row's flights start as seen on the tilted felt: allow its 32deg.)
        const slack = taker === "bottom" ? 35 : 1;
        expect(Math.max(angle(sx, fx), angle(sy, fy)), "at take-off").toBeLessThanOrEqual(slack);
        expect(Math.max(angle(ex, gx), angle(ey, gy)), "at landing").toBeLessThanOrEqual(slack);
      }
    });
});

describe("the felt seen from your row (feltToHand)", () => {
  it("draws a felt point exactly where the felt's own view does", () => {
    // The felt tipped back 32deg about its foot, in a canvas; the two eyes apart.
    const felt = chain(translate(60, 40, 0), translate(356, 520, 0), rotateX(32), translate(-356, -520, 0));
    const stage = { d: 1100, ox: 422, oy: 160 };
    const row = { ox: 430, oy: 310 - 0.6 * 60 };
    const hand = { x: 120, y: 310 };
    const handMid = hand.x + 300;
    const seen = (d: number, ox: number, oy: number, p: number[]) => [ox + ((p[0] - ox) * d) / (d - p[2]), oy + ((p[1] - oy) * d) / (d - p[2])];
    const m = feltToHand(felt, stage, row, handMid, hand.y);
    for (const q of [[0, 0, 0], [700, 500, 0], [350, 260, 18], [120, 480, 40]]) {
      const byFelt = seen(stage.d, stage.ox, stage.oy, apply(felt, q[0], q[1], q[2]));
      const inRow = apply(m, q[0], q[1], q[2]);
      const byRow = seen(stage.d, row.ox, row.oy, [inRow[0] + handMid, inRow[1] + hand.y, inRow[2]]);
      expect(byRow[0]).toBeCloseTo(byFelt[0], 3);
      expect(byRow[1]).toBeCloseTo(byFelt[1], 3);
    }
  });
});

describe("a side seat's 換牌 row", () => {
  for (const taker of ["left", "right"] as const)
    for (const setup of ["a flower", "a flower and two melds", "nothing else"] as const)
      it(`stays within ${taker}'s wall with ${setup} in front of it`, () => {
        const v = take(taker, 2);
        const meld = { kind: "triplet" as const, tiles: [1, 1, 1].map(() => ({ suit: "m" as const, rank: 5 })), concealed: false, from: 1 };
        const wall = { ...v.walls[taker], flowers: setup === "nothing else" ? [] : [{ kind: "flower" as const, rank: 1 as const }], melds: setup.includes("melds") ? [meld, meld] : [] };
        const shown = { ...v, piles: null, walls: { ...v.walls, [taker]: wall }, flights: [], rows: { [taker]: { groups: v.rows[taker]!.groups.map((g) => ({ ...g, shown: g.shown.map(() => true) })) } } };
        const out = layoutTable(shown, DIMS).felt.pieces;
        const theirs = (p: Piece) => (taker === "left" ? p.m[12] < DIMS.feltW * 0.3 : p.m[12] > DIMS.feltW * 0.7);
        const wallYs = out.filter((p) => p.face === "z7" && theirs(p)).map((p) => p.m[13]);
        const rowYs = out.filter((p) => p.face === "back" && theirs(p)).map((p) => p.m[13]);
        expect(rowYs.length).toBe(6);
        const [lo, hi] = [Math.min(...wallYs), Math.max(...wallYs)];
        for (const y of rowYs) {
          expect(y).toBeGreaterThanOrEqual(lo - DIMS.tile);
          expect(y).toBeLessThanOrEqual(hi + DIMS.tile);
        }
      });
  for (const taker of ["left", "right"] as const)
    it(`lies in front of ${taker}'s bonus tiles, not on in line with them`, () => {
      // (Three from one giver: short enough to go on in line after them.)
      const v = take(taker, 3);
      const wall = { ...v.walls[taker], flowers: [{ kind: "flower" as const, rank: 1 as const }] };
      const shown = { ...v, piles: null, walls: { ...v.walls, [taker]: wall }, flights: [], rows: { [taker]: { groups: v.rows[taker]!.groups.slice(0, 1).map((g) => ({ ...g, shown: g.shown.map(() => true) })) } } };
      const out = layoutTable(shown, DIMS).felt.pieces;
      const flowerX = out.find((p) => p.face.startsWith("flower"))!.m[12];
      const theirs = (p: Piece) => (taker === "left" ? p.m[12] < DIMS.feltW * 0.3 : p.m[12] > DIMS.feltW * 0.7);
      const rowXs = out.filter((p) => p.face === "back" && theirs(p)).map((p) => p.m[12]);
      expect(rowXs.length).toBe(3);
      // Toward the middle of the table by more than a tile.
      for (const x of rowXs) expect(taker === "left" ? x - flowerX : flowerX - x).toBeGreaterThan(0.9 * DIMS.tile);
    });
});

describe("your 換牌 pile", () => {
  it("stands on the felt, not over it", () => {
    const v = take("right", 1);
    const mine = { slots: [1, 2, 3].map((rank) => ({ suit: "m" as const, rank })), standing: true, picked: [], pickable: false };
    const out = layoutTable({ ...v, piles: { bottom: mine }, flights: [], rows: {} }, DIMS).felt.pieces.filter((p) => p.face.startsWith("m"));
    expect(out.length).toBe(3);
    for (const p of out) {
      // Its block's eight corners: the lowest touches the felt.
      const zs = [-0.36, 0.36].flatMap((x) => [-0.4565, 0.4565].flatMap((y) => [0, 0.42].map((z) => apply(p.m, x, y, z)[2])));
      expect(Math.min(...zs)).toBeCloseTo(0, 3);
    }
  });
});

describe("a side seat's 換牌 row, alone in front of the wall", () => {
  for (const taker of ["left", "right"] as const)
    it(`keeps clear of ${taker}'s standing tiles`, () => {
      const v = take(taker, 2);
      const shown = { ...v, piles: null, flights: [], rows: { [taker]: { groups: v.rows[taker]!.groups.map((g) => ({ ...g, shown: g.shown.map(() => true) })) } } };
      const out = layoutTable(shown, DIMS).felt.pieces;
      const theirs = (p: Piece) => (taker === "left" ? p.m[12] < DIMS.feltW * 0.3 : p.m[12] > DIMS.feltW * 0.7);
      // The standing tiles' extent across (every corner of each block), and the row tiles'.
      const xs = (p: Piece) => [-0.36, 0.36].flatMap((x) => [-0.4565, 0.4565].flatMap((y) => [0, 0.42].map((z) => apply(p.m, x, y, z)[0])));
      // (A side wall's blocks stand with their thickness across the table.)
      const wall = out.filter((p) => p.face === "z7" && Math.abs(p.m[8]) > Math.abs(p.m[9]) && theirs(p)).flatMap(xs);
      const row = out.filter((p) => p.face === "back" && theirs(p)).flatMap(xs);
      if (taker === "left") expect(Math.min(...row)).toBeGreaterThan(Math.max(...wall));
      else expect(Math.max(...row)).toBeLessThan(Math.min(...wall));
    });
});

describe("a quick swap's round-end flights", () => {
  // Every take of the round at once: each seat takes one from each other's pile.
  function roundEnd(): GLTableView {
    const v = take("right", 1);
    const flights: GLFlight[] = [];
    const rows: GLTableView["rows"] = {};
    for (const taker of SIDES) {
      const givers = SIDES.filter((s) => s !== taker);
      const order = giverOrder(taker, givers.map((side, key) => ({ side, key })));
      order.forEach((key, group) => {
        const from = givers[key];
        // (Each pile's three: one to each of the others, by where they sit.)
        const place = SIDES.filter((s) => s !== from).indexOf(taker);
        flights.push({ id: flights.length + 1, from, place, to: taker, group, slot: 0, tile: null, flip: false });
      });
      rows[taker] = { groups: order.map(() => ({ tiles: [null], shown: [false] })) };
    }
    const pile = { slots: Array.from({ length: 3 }, () => "back" as const), standing: false, picked: [], pickable: false };
    return { ...v, piles: { bottom: pile, right: pile, top: pile, left: pile }, rows, flights };
  }
  // A tile's block, sampled: does any of its points lie inside the other's?
  const box = (m: Float32Array | number[]) => new THREE.Matrix4().fromArray(m as number[]);
  const pts: [number, number, number][] = [];
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) for (const y of [-0.5, -0.25, 0, 0.25, 0.5]) for (const z of [0, 0.5, 1]) pts.push([x * TILE_W, y * TILE_H, z * THICK]);
  const inside = (a: THREE.Matrix4, bInv: THREE.Matrix4) =>
    pts.some(([x, y, z]) => {
      const q = new THREE.Vector3(x, y, z).applyMatrix4(a).applyMatrix4(bInv);
      return Math.abs(q.x) < 0.48 * TILE_W && Math.abs(q.y) < 0.48 * TILE_H && q.z > 0.02 * THICK && q.z < 0.98 * THICK;
    });
  it("fly clear of each other - none passes through another", () => {
    const out = layoutTable(roundEnd(), DIMS).felt;
    const fl = flying(out.pieces);
    expect(fl.length).toBe(9);
    const hits: string[] = [];
    for (let s = 0; s <= 48; s++) {
      const v = 0.02 + (0.96 * s) / 48;
      const ms = fl.map((p) => box(p.fly!.pose!(v)));
      const inv = ms.map((m) => m.clone().invert());
      for (let i = 0; i < ms.length; i++) for (let j = 0; j < ms.length; j++) if (i !== j && inside(ms[i], inv[j])) hits.push(`${fl[i].fly!.key}/${fl[j].fly!.key}@${v.toFixed(2)}`);
    }
    expect(hits).toEqual([]);
  });
});

describe("your give on the WebGL table", () => {
  it("shows each tile's shadow on your pile only once the tile has landed", () => {
    const v = take("right", 1);
    const tiles = [1, 2, 3].map((rank) => ({ suit: "m" as const, rank }));
    const mine = { slots: tiles, standing: true, picked: [], pickable: false };
    const view = { ...v, piles: { bottom: mine }, flights: [], rows: {}, mine: { ...v.mine, given: { key: 7, tiles, from: [0, 1, 2], nth: [0, 0, 0], count: 16 } } };
    const out = layoutTable(view, DIMS).felt;
    const pile = out.pieces.filter((p) => p.face.startsWith("m"));
    const shadows = out.quads.filter((q) => q.kind === "shadow" && q.anim?.key.startsWith("give:"));
    expect(pile.every((p) => p.anim)).toBe(true);
    expect(shadows.length).toBe(3);
    // Hidden (no size) until it lands, with its tile.
    for (const q of shadows) {
      expect(q.anim!.dur).toBe(pile[0].anim!.dur);
      expect(Math.hypot(...q.anim!.pose(0.5).slice(0, 3))).toBe(0);
    }
  });

  it("doesn't drop a given tile from your hand again once it's taken (quick swap greys it in your pile)", () => {
    const v = take("right", 1);
    const tiles = [1, 2, 3].map((rank) => ({ suit: "m" as const, rank }));
    const mine = { slots: tiles, standing: true, picked: [], pickable: false, taken: [true, false, false] };
    const view = { ...v, piles: { bottom: mine }, flights: [], rows: {}, mine: { ...v.mine, given: { key: 7, tiles, from: [0, 1, 2], nth: [0, 0, 0], count: 16 } } };
    const out = layoutTable(view, DIMS);
    const keys = [...out.felt.pieces, ...out.hand.pieces].flatMap((p) => [p.anim?.key, p.fly?.key]).filter((k) => k?.startsWith("give:"));
    expect(keys.some((k) => k!.startsWith("give:7:0"))).toBe(false);
    expect(keys.some((k) => k!.startsWith("give:7:1"))).toBe(true);
  });
});

describe("your row in 換牌", () => {
  const tile = (rank: number) => ({ tile: { suit: "m" as const, rank }, drawn: false, selected: false, hint: false, danger: false, barred: false, winner: false, enabled: true });
  it("knows its tiles by what they are within a deal - a fresh deal's are all new, so none slides from the last hand", () => {
    const v = take("right", 1);
    const row = (deal: string) => {
      const out = layoutTable({ ...v, piles: null, flights: [], rows: {}, mine: { ...v.mine, tiles: Array.from({ length: 16 }, (_, i) => tile((i % 9) + 1)), sliding: true, deal } }, DIMS).hand;
      return new Set(out.pieces.filter((p) => p.hit !== undefined).map((p) => p.ease!.key));
    };
    const [a, again, next] = [row("deal 1"), row("deal 1"), row("deal 2")];
    expect([...a].every((k) => again.has(k))).toBe(true);
    expect([...a].some((k) => next.has(k))).toBe(false);
  });
  it("keeps its width as you give - nothing re-centres - and closes its gaps once the given tiles are clear", () => {
    const v = take("right", 1);
    const before = { ...v, piles: null, flights: [], rows: {}, mine: { ...v.mine, tiles: Array.from({ length: 16 }, (_, i) => tile((i % 9) + 1)), sliding: true } };
    const b = layoutTable(before, DIMS).hand;
    const gave = [2, 5, 9];
    const tiles = before.mine.tiles.filter((_, i) => !gave.includes(i));
    const after = { ...before, mine: { ...before.mine, tiles, given: { key: 1, tiles: gave.map((i) => before.mine.tiles[i].tile), from: gave, nth: gave.map(() => 0), count: 16 } } };
    // (No width remembered from before: worked out from the hand alone.)
    const a = layoutTable(after, DIMS).hand;
    expect(a.width).toBeCloseTo(b.width, 6);
    const first = (h: typeof a) => h.pieces.find((p) => p.hit === 0)!.m[12];
    expect(first(a)).toBeCloseTo(first(b), 3);
    expect(a.pieces.filter((p) => p.hit !== undefined).every((p) => (p.ease?.delay ?? 0) > 0)).toBe(true);
  });
  it("is as wide as a full hand is outside 換牌 - centred the same", () => {
    const v = take("right", 1);
    const tiles = Array.from({ length: 16 }, (_, i) => tile((i % 9) + 1));
    const sliding = layoutTable({ ...v, piles: null, flights: [], rows: {}, mine: { ...v.mine, tiles, sliding: true } }, DIMS).hand;
    const playing = layoutTable({ ...v, piles: null, flights: [], rows: {}, mine: { ...v.mine, tiles, sliding: false } }, DIMS).hand;
    expect(sliding.width).toBeCloseTo(playing.width, 6);
  });
});

describe("your 換牌 pile's gaps", () => {
  it("outline where a taken tile met the felt, in line with the tiles still standing", () => {
    const v = take("right", 1);
    const mine = { slots: [{ suit: "m" as const, rank: 1 }, null, { suit: "m" as const, rank: 3 }], standing: true, picked: [], pickable: false };
    const out = layoutTable({ ...v, piles: { bottom: mine }, flights: [], rows: {} }, DIMS).felt;
    const tile = out.pieces.find((p) => p.face === "m1")!;
    const gap = out.quads.find((q) => q.kind === "gap")!;
    // The standing tile's foot: the edge it rests on, and its near top edge seen from above.
    const rest = apply(tile.m, 0, 0.4565, 0);
    const front = apply(tile.m, 0, 0.4565, 0.42);
    expect(rest[2]).toBeCloseTo(0, 3);
    const [cy, half] = [gap.m[13], gap.m[5] / 2];
    expect(cy - half).toBeCloseTo(rest[1], 1);
    expect(cy + half).toBeCloseTo(front[1], 1);
  });
});

describe("叮 on the WebGL table", () => {
  it("lays the declaring discard the other way, flush with its row's compass side, on every side", () => {
    const suits = { bottom: "m", top: "t", left: "b", right: "s" } as const;
    const base = take("bottom", 0);
    const ponds = Object.fromEntries(
      SIDES.map((side) => [side, { tiles: [1, 2, 3, 4].map((rank) => ({ suit: side === "right" ? "m" : suits[side], rank: side === "right" ? rank + 5 : rank })), pinLast: false, riichiAt: 1 }])
    ) as unknown as GLTableView["ponds"];
    const felt = layoutTable({ ...base, piles: {}, rows: {}, flights: [], ponds }, DIMS).felt.pieces;
    // Toward the compass: up from you, down from across, right from the left seat, left from the right.
    const toCompass = { bottom: [1, -1], top: [1, 1], left: [0, 1], right: [0, -1] } as const;
    for (const side of SIDES) {
      const faces = ponds[side].tiles.map((t) => `${t.suit}${t.rank}`);
      const [a, ding] = faces.slice(0, 2).map((f) => felt.find((p) => p.face === f)!);
      const [k, dir] = toCompass[side];
      const em = size(a.m);
      // Its compass-side edge (half a tile's width out) where its neighbour's is (half its length out).
      expect(ding.m[12 + k] + (dir * TILE_W * em) / 2, side).toBeCloseTo(a.m[12 + k] + (dir * TILE_H * em) / 2, 3);
    }
  });
});

describe("a hand laid down on the WebGL table", () => {
  it("puts the winning tile at its player's right, the rest in order from their left", () => {
    const tiles = [1, 2, 3, 4].map((rank) => ({ suit: "m" as const, rank }));
    const base = take("bottom", 0);
    // Where each of its player's tiles lies, along the way they read: from their left to their right.
    const reading = (side: "left" | "top" | "right") => {
      const won = { ...wall(4), down: true, tiles, winningTile: tiles[1] };
      const felt = layoutTable({ ...base, piles: {}, rows: {}, flights: [], walls: { ...base.walls, [side]: won } }, DIMS).felt.pieces;
      const along = (p: Piece) => (side === "top" ? -p.m[12] : side === "left" ? p.m[13] : -p.m[13]);
      return felt
        .filter((p) => /^m[1-4]$/.test(p.face))
        .sort((a, b) => along(a) - along(b))
        .map((p) => p.face);
    };
    for (const side of ["left", "top", "right"] as const) expect(reading(side), side).toEqual(["m1", "m3", "m4", "m2"]);
  });

  it("mirrors the side hands - a tile set apart past the right end - and keeps a full concealed hand on the felt", () => {
    // Sixteen in hand, no melds - the side walls at their longest - and the winning tile.
    const tiles = [...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((rank) => ({ suit: "m" as const, rank })), ...[1, 2, 3, 4, 5, 6, 7, 8].map((rank) => ({ suit: "t" as const, rank }))];
    const base = take("bottom", 0);
    const sideTiles = (side: "left" | "right", w: GLWall) =>
      layoutTable({ ...base, piles: {}, rows: {}, flights: [], walls: { ...base.walls, [side]: w } }, DIMS).felt.pieces.filter((p) => (side === "left" ? p.m[12] < DIMS.feltW / 8 : p.m[12] > (7 * DIMS.feltW) / 8));
    const across = layoutTable({ ...base, piles: {}, rows: {}, flights: [] }, DIMS).felt.pieces.filter((p) => Math.abs(p.m[12] - DIMS.feltW / 2) < DIMS.feltW / 4 && p.m[13] < DIMS.feltH / 4);
    const acrossFront = Math.max(...across.map((p) => p.m[13] + (TILE_H * size(p.m)) / 2));
    // A tile drawn moves nothing - the left player's below their hand, where it's seen.
    const ys = (side: "left" | "right", w: GLWall) => sideTiles(side, w).map((p) => Math.round(p.m[13])).sort((a, b) => a - b);
    const mid = (0.45 * DIMS.rem + DIMS.feltH - DIMS.under - 0.35 * DIMS.rem) / 2;
    expect(ys("left", { ...wall(17), drew: true }).slice(0, -1)).toEqual(ys("left", wall(16)));
    const standing = ys("left", wall(16));
    // (Half a tile below the middle: see layout.ts.)
    expect((standing[0] + standing[standing.length - 1]) / 2).toBeCloseTo(mid + 0.36 * DIMS.wall, -0.5);
    for (const w of [{ ...wall(17), drew: true }, { ...wall(17), down: true, tiles, winningTile: tiles[12] }]) {
      const [l, r] = (["left", "right"] as const).map((side) => sideTiles(side, w).map((p) => p.m[13]).sort((a, b) => a - b));
      // The same tiles in hand on both sides; the one set apart below the left's, above the right's.
      expect(r.slice(1).map(Math.round), w.down ? "won" : "drew").toEqual(l.slice(0, -1).map(Math.round));
      for (const side of ["left", "right"] as const) {
        const ends = sideTiles(side, w).map((p) => [p.m[13] - (TILE_H * size(p.m)) / 2, p.m[13] + (TILE_H * size(p.m)) / 2]);
        expect(Math.min(...ends.map((e) => e[0])), side).toBeGreaterThan(acrossFront);
        expect(Math.max(...ends.map((e) => e[1])), side).toBeLessThanOrEqual(DIMS.feltH - DIMS.under);
      }
    }
  });
});

describe("bonus tiles on the WebGL table", () => {
  it("set out seasons 1-4, then flowers 1-4, from each player's left - however they were drawn", () => {
    const drawn = [
      { kind: "flower" as const, rank: 3 as const },
      { kind: "season" as const, rank: 4 as const },
      { kind: "flower" as const, rank: 1 as const },
      { kind: "season" as const, rank: 2 as const },
    ];
    const base = take("bottom", 0);
    const v = { ...base, piles: {}, rows: {}, flights: [], walls: { left: { ...wall(12), flowers: drawn }, top: { ...wall(12), flowers: drawn }, right: { ...wall(12), flowers: drawn } }, mine: { ...base.mine, flowers: drawn } };
    const out = layoutTable(v, DIMS);
    // From each player's left to their right.
    const along = { bottom: (p: Piece) => p.m[12], top: (p: Piece) => -p.m[12], left: (p: Piece) => p.m[13], right: (p: Piece) => -p.m[13] };
    const near = { bottom: () => true, top: (p: Piece) => p.m[13] < DIMS.feltH / 3, left: (p: Piece) => p.m[12] < DIMS.feltW / 3 && p.m[13] > DIMS.feltH / 5, right: (p: Piece) => p.m[12] > (2 * DIMS.feltW) / 3 && p.m[13] > DIMS.feltH / 5 };
    for (const side of SIDES) {
      const ps = (side === "bottom" ? out.hand.pieces : out.felt.pieces).filter((p) => /^(season|flower)\d$/.test(p.face) && near[side](p));
      expect(ps.sort((a, b) => along[side](a) - along[side](b)).map((p) => p.face), side).toEqual(["season2", "season4", "flower1", "flower3"]);
    }
  });
});

describe("your hand's lift on the WebGL table", () => {
  const tile = (rank: number, selected = false) => ({ tile: { suit: "m" as const, rank }, drawn: false, selected, hint: false, danger: false, barred: false, winner: false, enabled: true });
  const hand = (tiles: ReturnType<typeof tile>[]) => {
    const v = take("bottom", 0);
    return layoutTable({ ...v, piles: null, flights: [], rows: {}, mine: { ...v.mine, tiles, sliding: false } }, DIMS).hand.pieces.filter((p) => p.hit !== undefined);
  };
  const keys = (ps: Piece[]) => ps.map((p) => p.ease!.key);
  it("eases a tile's own lift and drop", () => {
    const ranks = [1, 2, 3, 5, 5, 7];
    expect(keys(hand(ranks.map((r, i) => tile(r, i === 3))))).toEqual(keys(hand(ranks.map((r) => tile(r)))));
  });
  it("never hands a thrown tile's lift to the tile that takes its place", () => {
    for (const ranks of [
      [1, 2, 3, 4, 7],
      [1, 2, 5, 5, 7],
    ]) {
      const before = keys(hand(ranks.map((r, i) => tile(r, i === 2))));
      const after = keys(hand(ranks.filter((_, i) => i !== 2).map((r) => tile(r))));
      expect(after.filter((k) => before.includes(k))).toEqual([]);
    }
  });
});

describe("a peek on the WebGL table", () => {
  const face = (rank: number): Tile => ({ suit: "m", rank }) as Tile;
  const tiles = Array.from({ length: 16 }, (_, i) => face((i % 9) + 1));
  const table = (peek?: GLTableView["peek"], top = wall(16)): GLTableView => ({ ...take("bottom", 0), piles: null, rows: {}, flights: [], walls: { right: wall(16), top, left: wall(16) }, peek });
  const lifted = (ps: Piece[]) => ps.filter((p) => p.ease?.key.startsWith("peek:"));
  const clear = (ps: Piece[]) => ps.filter((p) => !p.ease);

  it("marks out a rack for each other seat, and draws nothing till a finger's on one", () => {
    const out = layoutTable(table({ side: null, at: 0, tiles: null }), DIMS);
    expect(out.felt.racks!.map((r) => r.side).sort()).toEqual(["left", "right", "top"]);
    for (const r of out.felt.racks!) expect(r.centres).toHaveLength(16);
    expect(out.felt.glass).toEqual([]);
  });

  it("stands seven real tiles up there at once, one size, solid - each tinted by its place from the finger", () => {
    const ps = lifted(layoutTable(table({ side: "left", at: 8, tiles }), DIMS).felt.glass!);
    expect(ps).toHaveLength(7);
    // (PEEK_TINT and its place across the screen: glassMaterial dims each
    // point of it by how far it is, the last each side cut at the box's end.)
    expect(ps.map((p) => p.tint - 10).sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
    const byTint = [...ps].sort((a, b) => a.tint - b.tint).map((p) => p.m[12]);
    for (let i = 1; i < byTint.length; i++) expect(byTint[i]).toBeGreaterThan(byTint[i - 1]);
    const sizes = ps.map((p) => size(p.m));
    for (const s of sizes) expect(s).toBeCloseTo(sizes[0], 6);
    // (No flight out of the rack.)
    for (const p of ps) expect(p.anim).toBeUndefined();
  });

  it("stands them in a row, side by side, on the table", () => {
    for (const side of ["left", "right", "top"] as const) {
      const ps = lifted(layoutTable(table({ side, at: 8, tiles }), DIMS).felt.glass!);
      const xs = ps.map((p) => p.m[12]).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(0.85 * DIMS.tile);
      for (const x of xs) expect(x > 0 && x < DIMS.feltW).toBe(true);
      expect(new Set(ps.map((p) => Math.round(p.m[13] / 12))).size).toBeLessThanOrEqual(2);
    }
  });

  it("stands them in a box upright behind them, its ends just past where the end tiles are cut", () => {
    const out = layoutTable(table({ side: "top", at: 8, tiles }), DIMS).felt;
    const tray = out.glassQuads!.find((q) => q.kind === "tray")!;
    const ps = lifted(out.glass!);
    const xs = ps.map((p) => p.m[12]);
    const w = Math.hypot(tray.m[0], tray.m[1], tray.m[2]);
    const pitch = (Math.max(...xs) - Math.min(...xs)) / 6;
    // (Cut 3 places out; the box a margin past that.)
    expect(w / 2).toBeGreaterThan(3 * pitch);
    expect(w / 2).toBeLessThan(3.3 * pitch);
    // Leant as the tiles are: its plane's normal the tiles' own.
    const n = (m: number[] | Float32Array) => [m[8], m[9], m[10]].map((v) => v / Math.hypot(m[8], m[9], m[10]));
    n(tray.m).forEach((v, i) => expect(v).toBeCloseTo(n(ps[0].m)[i], 6));
  });

  it("stands them on a tray, gone once it's let go", () => {
    expect(layoutTable(table({ side: "left", at: 8, tiles }), DIMS).felt.glassQuads!.map((q) => q.kind)).toEqual(["tray"]);
    expect(layoutTable(table({ side: "left", at: 8, tiles, closing: true }), DIMS).felt.glassQuads).toEqual([]);
    expect(layoutTable(table({ side: null, at: 0, tiles: null }), DIMS).felt.glassQuads).toEqual([]);
  });

  it("shows fewer at the end of the rack", () => {
    expect(lifted(layoutTable(table({ side: "right", at: 0, tiles }), DIMS).felt.glass!)).toHaveLength(4);
  });

  it("makes the standing tiles it's looking through clear, and leaves the rest", () => {
    const out = layoutTable(table({ side: "top", at: 8, tiles }), DIMS);
    expect(clear(out.felt.glass!)).toHaveLength(7);
    expect(clear(out.felt.glass!).every((p) => p.tint < 0.5)).toBe(true);
    const none = layoutTable(table({ side: null, at: 0, tiles: null }), DIMS);
    expect(out.felt.pieces.length).toBe(none.felt.pieces.length - 7);
  });

  it("is simply gone on letting go - no flight back into the rack", () => {
    const out = layoutTable(table({ side: "top", at: 8, tiles, closing: true }), DIMS);
    expect(lifted(out.felt.glass!)).toHaveLength(0);
    expect(clear(out.felt.glass!)).toHaveLength(0);
  });
  it("stays where it is as the finger runs along - the tiles slide through it", () => {
    for (const side of ["left", "right", "top"] as const) {
      const at = (n: number) => layoutTable(table({ side, at: n, tiles }), DIMS).felt;
      const tray = (n: number) => at(n).glassQuads!.find((q) => q.kind === "tray")!.m;
      expect(tray(3)[12]).toBeCloseTo(tray(11)[12], 6);
      expect(tray(3)[13]).toBeCloseTo(tray(11)[13], 6);
      const mid = (n: number) => lifted(at(n).glass!).find((p) => p.tint === 10)!.m;
      expect(mid(3)[12]).toBeCloseTo(mid(11)[12], 6);
      expect(mid(3)[13]).toBeCloseTo(mid(11)[13], 6);
    }
  });
  it("stands across's window just above the compass, clear of a finger on the rack", () => {
    const out = layoutTable(table({ side: "top", at: 8, tiles }), DIMS);
    const tray = out.felt.glassQuads!.find((q) => q.kind === "tray")!.m;
    const top = out.middle.y - DIMS.compass / 2;
    // Its near edge on the felt (its centre and half its leant height) a hair above the compass.
    const foot = tray[13] + Math.abs(tray[5]) / 2;
    expect(foot).toBeLessThan(top);
    expect(foot).toBeGreaterThan(top - 0.6 * DIMS.tile);
  });
  it("starts a peek only from a seat's standing tiles or a concealed kong - not its other melds", () => {
    const t = (rank: number) => ({ suit: "t" as const, rank });
    const melds = [
      { kind: "kong" as const, tiles: [t(3), t(3), t(3), t(3)], concealed: true, from: null },
      { kind: "triplet" as const, tiles: [t(7), t(7), t(7)], concealed: false, from: 1 },
    ];
    const out = layoutTable({ ...table(), walls: { right: wall(16), top: wall(16), left: { ...wall(10), melds } } }, DIMS).felt;
    const rack = out.racks!.find((r) => r.side === "left")!;
    const inHit = (p: Piece) => p.m[12] >= rack.hit.x0 && p.m[12] <= rack.hit.x1 && p.m[13] >= rack.hit.y0 && p.m[13] <= rack.hit.y1;
    // (Its standing tiles inside; its pung - and its kong, found by its own ids - not.)
    expect(out.pieces.filter((p) => p.id?.startsWith("wall:left:")).every(inHit)).toBe(true);
    const pung = out.pieces.filter((p) => p.id?.startsWith("meld:left:1:"));
    const kong = out.pieces.filter((p) => p.id?.startsWith("kong:left:0:"));
    expect(pung).toHaveLength(3);
    expect(kong.length).toBeGreaterThanOrEqual(4);
    expect(pung.some(inHit)).toBe(false);
  });
  it("leant toward, a seat's own standing tiles show their faces - no window, nothing seen through", () => {
    const out = layoutTable(table({ side: "left", at: 8, tiles, lean: true }), DIMS).felt;
    expect(out.glass).toEqual([]);
    expect(out.glassQuads).toEqual([]);
    const shown = out.pieces.filter((p) => p.face === "m1" && Math.abs(p.m[14]) > 0);
    expect(shown.length).toBeGreaterThan(0);
    // (Across's too, looked at over their shoulder - their tiles from their left.)
    const across = layoutTable(table({ side: "top", at: 8, tiles, lean: true }), DIMS).felt;
    expect(across.glass).toEqual([]);
    const theirs = across.pieces.filter((p) => p.id?.startsWith("wall:top:")).sort((a, b) => Number(a.id!.split(":")[2]) - Number(b.id!.split(":")[2]));
    expect(theirs.slice(0, tiles.length).map((p) => p.face)).toEqual(tiles.map(faceOf));
  });
  it("slides its tiles along with the finger", () => {
    const at = (n: number) => lifted(layoutTable(table({ side: "top", at: n, tiles }), DIMS).felt.glass!);
    const before = new Set(at(8).map((p) => p.ease!.key));
    expect(at(9).filter((p) => before.has(p.ease!.key))).toHaveLength(6);
  });

  const kong = { kind: "kong" as const, tiles: [face(5), face(5), face(5), face(5)], concealed: true, from: null };
  // (The kong's top tile: the highest of its pieces.)
  const kongTop = (open: boolean) => {
    const ps = layoutTable(table({ side: "top", at: 3, tiles: tiles.slice(0, 13) }, { ...wall(13), melds: [kong], glassKongs: [kong.tiles], peekOpen: open }), DIMS).felt.pieces.filter((p) => p.face === "m5");
    return ps.reduce((a, b) => (b.m[14] > a.m[14] ? b : a));
  };

  it("turns a concealed kong's top tile face up where it lies, rolling over, and back", () => {
    const [up, down] = [kongTop(true), kongTop(false)];
    // Same place and height - only turned over (no lift into the air).
    expect(up.m[12]).toBeCloseTo(down.m[12], 6);
    expect(up.m[13]).toBeCloseTo(down.m[13], 6);
    // (Face down, its matrix starts a tile's thickness up - turned over in place.)
    expect(down.m[14] - up.m[14]).toBeCloseTo(THICK * size(up.m), 3);
    expect(up.m[10]).toBeCloseTo(-down.m[10], 6);
    // Turned over along its length to get there, ending just where it lies.
    for (const p of [up, down]) {
      const end = p.anim!.pose(1);
      for (let i = 0; i < 16; i++) expect(end[i]).toBeCloseTo(p.m[i], 3);
    }
    // (Barely lifted mid-way - a quarter of a tile.)
    expect(up.anim!.pose(0.5)[14] - up.m[14]).toBeLessThan(0.3 * size(up.m));
    expect(up.anim!.key).not.toBe(down.anim!.key);
  });

  it("lays out as before with no peek allowed", () => {
    const out = layoutTable(table(undefined), DIMS);
    expect(out.felt.glass).toEqual([]);
    expect(out.felt.pieces.every((p) => p.tint === 1)).toBe(true);
  });
});

describe("見牌 seen copies on the WebGL table", () => {
  const m = (rank: number): Tile => ({ suit: "m", rank }) as Tile;
  const kong = { kind: "kong" as const, tiles: [m(5), m(5), m(5), m(5)], concealed: true, from: null };
  const pong = { kind: "triplet" as const, tiles: [m(2), m(2), m(2)], concealed: false, from: 1 };
  const held = (focus: Tile | null) => {
    const v = take("bottom", 0);
    return layoutTable({ ...v, piles: null, rows: {}, flights: [], walls: { ...v.walls, right: { ...wall(10), melds: [kong, pong] } }, focus }, DIMS).felt.pieces.filter((p) => p.seen?.startsWith("seen:"));
  };

  it("greys the open tiles that aren't the one held - never a concealed kong's, face down", () => {
    const out = held(m(9));
    const down = out.filter((p) => p.face === BACK);
    expect(down.length).toBeGreaterThan(0);
    expect(down.every((p) => p.tint === 1 && !p.fade)).toBe(true);
    expect(out.filter((p) => p.face === "m2").every((p) => p.tint < 1)).toBe(true);
  });
});

describe("叮 marks in the ponds", () => {
  const m = (rank: number): Tile => ({ suit: "m", rank });
  const pond = (n: number, extra = {}) => ({ tiles: Array.from({ length: n }, (_, i) => m((i % 9) + 1)), pinLast: false, ...extra });
  const base = (): GLTableView => ({
    ...take("bottom", 0),
    piles: null,
    rows: {},
    flights: [],
    ponds: { bottom: pond(8, { dings: [{ at: 5, by: "right" as const }] }), right: pond(8, { riichiAt: 4, dings: [{ at: 4, by: "right" as const }] }), top: pond(8), left: pond(8) },
    dingColours: { bottom: "#ffd166", right: "#b3261e", top: "#2f6fb5", left: "#0e7c86" },
  });

  it("holding a 叮 player's plaque greys every pond tile but those thrown since its 叮", () => {
    const since = (pond: number) => ({ pond, meld: Infinity });
    const out = layoutTable({ ...base(), safeSince: { bottom: since(5), right: since(4), top: since(4), left: since(4) } }, DIMS).felt.pieces;
    const tint = (key: string) => out.find((p) => p.seen === key)!.tint;
    expect(tint("bottom:pond:4")).toBeLessThan(1);
    expect(tint("bottom:pond:5")).toBe(1);
    expect(tint("right:pond:3")).toBeLessThan(1);
    expect(tint("right:pond:4")).toBe(1); // its own declaring tile
    expect(tint("right:pond:5")).toBe(1);
    expect(tint("top:pond:3")).toBeLessThan(1);
    expect(tint("top:pond:4")).toBe(1);
  });

  it("keeps lit the tile claimed into each meld made since the 叮 - not those before", () => {
    const view = base();
    const p = (rank: number): Tile => ({ suit: "t", rank });
    const s = (rank: number): Tile => ({ suit: "b", rank });
    view.walls.left = { ...view.walls.left, melds: [
      { kind: "triplet", tiles: [p(5), p(5), p(5)], concealed: false, from: 0 },
      { kind: "run", tiles: [s(3), s(4), s(5)], concealed: false, from: 0, claimed: s(4) },
    ] };
    const out = layoutTable({ ...view, safeSince: { bottom: { pond: 9, meld: 0 }, right: { pond: 9, meld: 0 }, top: { pond: 9, meld: 0 }, left: { pond: 9, meld: 1 } } }, DIMS).felt.pieces;
    const tints = (face: string) => out.filter((q) => q.face === face).map((q) => q.tint);
    expect(tints("b4")).toEqual([1]);
    expect(tints("b3").every((t) => t < 1)).toBe(true);
    expect(tints("t5").every((t) => t < 1)).toBe(true);
  });

  it("入門's point ring: one round the named pond tile, none without a point", () => {
    expect(layoutTable(base(), DIMS).felt.quads.filter((q) => q.kind === "point")).toHaveLength(0);
    const out = layoutTable({ ...base(), point: ["pond:right:3"] }, DIMS).felt;
    const rings = out.quads.filter((q) => q.kind === "point");
    expect(rings).toHaveLength(1);
    const tile = out.pieces.find((p) => p.seen === "right:pond:3")!;
    expect(rings[0].m[12]).toBeCloseTo(tile.m[12], 3);
    expect(rings[0].m[13]).toBeCloseTo(tile.m[13], 3);
  });

  // Where a quad or a tile lies on the felt: its box, as drawn.
  const box = (m: Parameters<typeof apply>[0], hx: number, hy: number) => {
    const cs = [[-hx, -hy], [hx, -hy], [-hx, hy], [hx, hy]].map(([x, y]) => apply(m, x, y, 0));
    return { x0: Math.min(...cs.map((c) => c[0])), x1: Math.max(...cs.map((c) => c[0])), y0: Math.min(...cs.map((c) => c[1])), y1: Math.max(...cs.map((c) => c[1])), z: cs[0][2] };
  };
  const tileBox = (p: Piece) => box(p.m, TILE_W / 2, TILE_H / 2);
  const barBoxes = (quads: { kind: string; m: Parameters<typeof apply>[0] }[]) => quads.filter((q) => q.kind.startsWith("ding-")).map((q) => box(q.m, 0.5, 0.5));
  const overlaps = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;

  it("Compact: the row opens a gap where a 叮 fell, its bar on the felt in it", () => {
    const plain = layoutTable({ ...base(), ponds: { ...base().ponds, bottom: pond(8) } }, DIMS);
    const out = layoutTable(base(), DIMS);
    const x = (l: typeof out, i: number) => l.felt.pieces.find((p) => p.seen === `bottom:pond:${i}`)!.m[12];
    const gap = x(out, 5) - x(out, 4) - (x(plain, 5) - x(plain, 4));
    expect(gap).toBeGreaterThan(5);
    const bar = out.felt.quads.find((q) => q.kind === "ding-right" && Math.abs(q.m[13] - out.felt.pieces.find((p) => p.seen === "bottom:pond:4")!.m[13]) < 30)!;
    expect(bar.m[12]).toBeGreaterThan(tileBox(out.felt.pieces.find((p) => p.seen === "bottom:pond:4")!).x1);
    expect(bar.m[12]).toBeLessThan(tileBox(out.felt.pieces.find((p) => p.seen === "bottom:pond:5")!).x0);
    // (On the felt, under the tiles' tops.)
    expect(barBoxes(out.felt.quads).every((b) => b.z < 1)).toBe(true);
  });

  // The worst a pond can see: four 叮s at one place - its owner's and the
  // other three - in full ponds, every one of them busy.
  // (`at`: where they fell - 0, before each pond's first discard: its first
  // row full length, its bars at its start, by the corner the last pond's
  // first row runs into.)
  const crowded = (mark: "bar" | "row", at = 6): GLTableView => {
    const all = SIDES.map((by) => ({ at, by }));
    const full = (riichiAt?: number) => pond(22, { ...(riichiAt === undefined ? {} : { riichiAt }), dingMark: mark, dings: all });
    const v = base();
    const melds = [
      { kind: "kong" as const, tiles: [m(9), m(9), m(9), m(9)], concealed: false, from: 1 },
      { kind: "triplet" as const, tiles: [m(5), m(5), m(5)], concealed: false, from: 2 },
      { kind: "run" as const, tiles: [m(1), m(2), m(3)], concealed: false, from: 3, claimed: m(2) },
    ];
    const flowers = ([1, 2, 3, 4] as const).map((rank) => ({ kind: "flower" as const, rank }));
    const busy = (w: GLWall): GLWall => ({ ...w, count: 7, melds, flowers });
    return {
      ...v,
      walls: { right: busy(v.walls.right), top: busy(v.walls.top), left: busy(v.walls.left) },
      mine: { ...v.mine, melds, flowers },
      ponds: at ? { bottom: full(at), right: full(at), top: full(at), left: full(at) } : { bottom: full(), right: full(), top: full(), left: full() },
    };
  };
  it("New row: a row a 叮 starts begins where the first row does - its lines on the felt before it", () => {
    for (const dims of [DIMS, PHONE]) {
      const out = layoutTable(crowded("row", 6), dims);
      for (const side of ["bottom", "top"] as const) {
        // (Its start edge: a 叮 tile, laid the other way, is longer.)
        const edge = (i: number) => {
          const b = tileBox(out.felt.pieces.find((p) => p.seen === `${side}:pond:${i}`)!);
          return side === "bottom" ? b.x0 : b.x1;
        };
        expect(Math.abs(edge(6) - edge(0))).toBeLessThan(1);
        const first = tileBox(out.felt.pieces.find((p) => p.seen === `${side}:pond:6`)!);
        const lines = barBoxes(out.felt.quads).filter((b) => b.y0 < first.y1 && first.y0 < b.y1 && Math.abs(b.x0 - first.x0) < 3 * dims.tile);
        expect(lines).toHaveLength(4);
        for (const b of lines) expect(side === "bottom" ? b.x1 <= first.x0 : b.x0 >= first.x1).toBe(true);
      }
    }
  });
  // (A phone held sideways, as Play measures it: a smaller compass, the
  // ponds closer round it - their corners tighter.)
  const PHONE: Dims = { feltW: 801, feltH: 523, rem: 16, under: 48.38, hand: 53.75, tile: 39.78, wall: 28.64, wallTop: 38.58, middle: 21.5, compass: 45, handTop: 483.36, rowTop: 405.87, rowRoom: 932 };
  for (const mark of ["row", "bar"] as const) for (const [size, dims] of [["the tests' table", DIMS], ["a phone", PHONE]] as const) for (const at of [6, 0]) {
    it(`four 叮s at one place (${mark === "row" ? "New row" : "Compact"}, ${size}, at ${at}): each bar clear of every tile on the table`, () => {
      const out = layoutTable(crowded(mark, at), dims);
      const bars = barBoxes(out.felt.quads);
      expect(bars).toHaveLength(16);
      const tiles = out.felt.pieces.map(tileBox);
      for (const b of bars) expect(tiles.filter((t) => overlaps(b, t))).toEqual([]);
    });
  }

});

describe("a tile won off a discard", () => {
  const tiles = [1, 2, 3, 4].map((rank) => ({ suit: "m" as const, rank }));
  const base = take("bottom", 0);
  const table = (view: Partial<GLTableView>) => layoutTable({ ...base, piles: {}, rows: {}, flights: [], ...view }, DIMS).felt;

  it("stays in its thrower's pond as a ghost, rimmed - where it would lie as a tile", () => {
    const pond = { tiles: [...tiles, { suit: "t" as const, rank: 9 }], pinLast: false };
    for (const side of SIDES) {
      const solid = table({ ponds: { ...base.ponds, [side]: pond } });
      const won = table({ ponds: { ...base.ponds, [side]: { ...pond, wonLast: true } } });
      const there = solid.pieces.find((p) => p.face === "t9")!;
      expect(won.pieces.some((p) => p.face === "t9"), side).toBe(false);
      expect(won.glass?.map((p) => p.face), side).toEqual(["t9"]);
      expect(won.glass![0].m, side).toEqual(there.m);
      expect(won.quads.filter((q) => q.kind === "won-gap").length, side).toBe(1);
      expect(solid.quads.some((q) => q.kind === "won-gap"), side).toBe(false);
      // (The rest of the pond as it was.)
      expect(won.pieces.filter((p) => /^m[1-4]$/.test(p.face)).length, side).toBe(4);
    }
  });

  it("is a ghost in a winner's hand who isn't shown holding it - in the same place", () => {
    for (const side of ["left", "top", "right"] as const) {
      const hand = { ...wall(4), down: true, tiles, winningTile: tiles[1] };
      const real = table({ walls: { ...base.walls, [side]: hand } });
      const ghost = table({ walls: { ...base.walls, [side]: { ...hand, winGhost: true } } });
      expect(real.glass ?? [], side).toEqual([]);
      expect(ghost.glass?.map((p) => p.face), side).toEqual(["m2"]);
      expect(ghost.glass![0].m, side).toEqual(real.pieces.find((p) => p.face === "m2")!.m);
      expect(ghost.pieces.filter((p) => /^m[1-4]$/.test(p.face)).map((p) => p.face).sort(), side).toEqual(["m1", "m3", "m4"]);
    }
  });
});

describe("red fives on the table", () => {
  it("a won-on red five is the one set aside as the winning tile", async () => {
    const { wallFaces } = await import("./layout");
    const red: Tile = { suit: "m", rank: 5, red: true };
    const plain: Tile = { suit: "m", rank: 5 };
    const w = (tiles: Tile[], win: Tile) => ({ ...wall(tiles.length), down: true, tiles, winningTile: win });
    const a = wallFaces(w([red, plain, { suit: "m", rank: 6 }], plain));
    expect(a.faces[a.win]).toBe("m5");
    const b = wallFaces(w([plain, red, { suit: "m", rank: 6 }], red));
    expect(b.faces[b.win]).toBe("m5r");
  });
});
