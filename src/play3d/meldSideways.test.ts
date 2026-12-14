import { describe, expect, it } from "vitest";
import { parseHand } from "@mjwaits/shared/engine/mahjong";
import type { GameMeld } from "@mjwaits/shared/engine/game";
import { faceOf, layoutTable, meldGroup, TILE_H, TILE_W, type Dims } from "./layout";
import type { GLTableView, GLWall } from "./types";

const DIMS: Dims = { feltW: 713, feltH: 520, rem: 16, under: 43.9, hand: 48.75, tile: 36.1, wall: 26, wallTop: 35, middle: 19.5, compass: 70.2, handTop: 470 };
DIMS.project = (x, y) => ({ x: x - DIMS.feltW / 2, y: y - DIMS.feltH - 40, s: 1 });

const t = (s: string) => parseHand(s);
const pung: GameMeld = { kind: "triplet", tiles: t("555m"), concealed: false, from: 1 };
// The faces in order, a sideways one marked ^ (an added kong's fourth: ^^).
const read = (m: GameMeld, from: "left" | "across" | "right" | null) =>
  meldGroup(m, false, false, 10, false, from).slots.map((s, j, all) => (s.face === null ? "x" : s.turn ? (all.slice(0, j).some((o) => o.turn) ? "^^" : "^") : "."));

describe("a riichi table's melds (JP)", () => {
  it("turns the called tile sideways on the side it came from", () => {
    expect(read(pung, "left")).toEqual(["^", ".", "."]);
    expect(read(pung, "across")).toEqual([".", "^", "."]);
    expect(read(pung, "right")).toEqual([".", ".", "^"]);
  });

  it("a chow: the taken tile at the left end, the other two after it in order", () => {
    const chow: GameMeld = { kind: "run", tiles: t("345t"), concealed: false, from: 3, claimed: t("4t")[0] };
    const g = meldGroup(chow, false, false, 10, false, "left");
    expect(g.slots.map((s) => s.face)).toEqual([faceOf(t("4t")[0]), faceOf(t("3t")[0]), faceOf(t("5t")[0])]);
    // As long as two upright and one sideways, padded.
    expect(g.along).toBeCloseTo(2 * TILE_W * 10 + TILE_H * 10 + 0.8, 5);
  });

  it("an added kong's fourth lies sideways beside the called one; an open kong in a row of four", () => {
    expect(read({ ...pung, kind: "kong", tiles: t("5555m"), added: true }, "across")).toEqual([".", "^", "^^", "."]);
    const added = meldGroup({ ...pung, kind: "kong", tiles: t("5555m"), added: true }, false, false, 10, false, "across").slots;
    expect(added[1].pos).toBe(added[2].pos);
    expect(added[2].shift!).toBeLessThan(added[1].shift!);
    expect(read({ ...pung, kind: "kong", tiles: t("5555m") }, "right")).toEqual([".", ".", ".", "^"]);
  });

  it("a concealed kong: four in a row, the ends face down", () => {
    expect(read({ kind: "kong", tiles: t("1111z"), concealed: true, from: null }, null)).toEqual(["x", ".", ".", "x"]);
  });

  it("elsewhere (no source given) as before: the called tile in the middle, a kong's fourth on top", () => {
    const g = meldGroup({ ...pung, kind: "kong", tiles: t("5555m") }, false, false, 10);
    expect(g.slots.length).toBe(3);
    expect(g.slots[1].top).toBeDefined();
  });
});

describe("a riichi table's melds at every seat", () => {
  // Each seat's left-to-right, on the felt (y down the screen).
  const RIGHTWARD: Record<"right" | "top" | "left", [number, number]> = { top: [-1, 0], left: [0, 1], right: [0, -1] };
  const view = (side: "right" | "top" | "left", from: "left" | "across" | "right"): GLTableView => {
    const w = (melds: GameMeld[], calledFrom?: ("left" | "across" | "right")[]): GLWall => ({ count: 10, tiles: null, drew: false, down: false, winningTile: null, melds, ...(calledFrom ? { calledFrom } : {}), hideConcealed: true, flowers: [], wallGrow: 1, topple: { at: 0, step: 0, dur: 0.5 } });
    const walls = { right: w([]), top: w([]), left: w([]) };
    walls[side] = w([pung], [from]);
    return {
      walls,
      ponds: { bottom: { tiles: [], pinLast: false }, right: { tiles: [], pinLast: false }, top: { tiles: [], pinLast: false }, left: { tiles: [], pinLast: false } },
      mine: { tiles: [], melds: [], hideConcealed: false, flowers: [], toppled: false, drawKey: "", winLead: 0, sliding: true, given: null },
      spotlight: null,
      piles: null,
      rows: {},
      flights: [],
    };
  };
  for (const side of ["right", "top", "left"] as const)
    for (const from of ["left", "across", "right"] as const)
      it(`${side}: a pung from their ${from} has its sideways tile there`, () => {
        const ps = layoutTable(view(side, from), DIMS).felt.pieces.filter((p) => p.id?.startsWith(`meld:${side}:0:`));
        expect(ps.length).toBe(3);
        const [rx, ry] = RIGHTWARD[side];
        const along = ps.map((p) => p.m[12] * rx + p.m[13] * ry);
        // The sideways one: its x axis turned a quarter from the others'.
        const axis = (p: (typeof ps)[number]) => Math.round(Math.atan2(p.m[1], p.m[0]) / (Math.PI / 2));
        const odd = ps.findIndex((p) => ps.filter((q) => axis(q) === axis(p)).length === 1);
        const rank = [...along].sort((a, b) => a - b).indexOf(along[odd]);
        expect(rank).toBe(from === "left" ? 0 : from === "across" ? 1 : 2);
      });
});

describe("a riichi table's melds don't overlap", () => {
  // A tile's footprint on the felt, from its matrix (scale and turn in it).
  const corners = (m: ArrayLike<number>): [number, number][] =>
    [[-TILE_W / 2, -TILE_H / 2], [TILE_W / 2, -TILE_H / 2], [TILE_W / 2, TILE_H / 2], [-TILE_W / 2, TILE_H / 2]].map(([a, b]) => [m[12] + m[0] * a + m[4] * b, m[13] + m[1] * a + m[5] * b]);
  const overlap = (a: [number, number][], b: [number, number][]) => {
    for (const poly of [a, b])
      for (let i = 0; i < 4; i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % 4];
        const [nx, ny] = [y2 - y1, x1 - x2];
        const pa = a.map(([x, y]) => x * nx + y * ny), pb = b.map(([x, y]) => x * nx + y * ny);
        const tol = 0.5 * Math.hypot(nx, ny);
        if (Math.max(...pa) <= Math.min(...pb) + tol || Math.max(...pb) <= Math.min(...pa) + tol) return false;
      }
    return true;
  };
  const kong = (s: string, extra: Partial<GameMeld> = {}): GameMeld => ({ kind: "kong", tiles: t(s), concealed: false, from: 1, ...extra });
  const pungOf = (s: string): GameMeld => ({ kind: "triplet", tiles: t(s), concealed: false, from: 1 });
  // A 加槓 and three pungs at every seat - a side seat's melds wrapped into columns on a short felt.
  const melds = [kong("5555m", { added: true }), pungOf("666t"), pungOf("777b"), pungOf("111z")];
  const from: ("left" | "across" | "right")[] = ["across", "left", "left", "right"];
  for (const [feltW, feltH] of [[713, 520], [844, 390], [667, 375]])
    it(`at ${feltW}x${feltH}, an added kong's fourth stays clear of the next column`, () => {
      const w: GLWall = { count: 1, tiles: null, drew: false, down: false, winningTile: null, melds, calledFrom: from, hideConcealed: false, flowers: [], wallGrow: 1, topple: { at: 0, step: 0, dur: 0.5 } };
      const empty = { tiles: [], pinLast: false };
      const view: GLTableView = {
        walls: { right: w, top: w, left: w },
        ponds: { bottom: empty, right: empty, top: empty, left: empty },
        mine: { tiles: [], melds: [], hideConcealed: false, flowers: [], toppled: false, drawKey: "", winLead: 0, sliding: true, given: null },
        spotlight: null,
        piles: null,
        rows: {},
        flights: [],
      };
      const ps = layoutTable(view, { ...DIMS, feltW, feltH }).felt.pieces.filter((p) => p.id?.startsWith("meld:") && !p.id.endsWith(":top"));
      const meldOf = (id: string) => id.split(":").slice(0, 3).join(":");
      const clashes: string[] = [];
      for (let i = 0; i < ps.length; i++)
        for (let j = i + 1; j < ps.length; j++)
          if (meldOf(ps[i].id!) !== meldOf(ps[j].id!) && overlap(corners(ps[i].m), corners(ps[j].m))) clashes.push(`${ps[i].id} x ${ps[j].id}`);
      expect(clashes).toEqual([]);
    });
});
