// Your give in 換牌, layout and engine together: of several alike, the tile
// you picked is the one that leaves the row - the others stay where they
// were till they close up.
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { Engine } from "./engine";
import { layoutTable, type Dims } from "./layout";
import type { Atlas } from "./textures";
import type { GLHandTile, GLMine, GLTableView, GLWall } from "./types";

vi.mock("three", async (actual) => ({
  ...(await actual<typeof import("three")>()),
  WebGLRenderer: class {
    capabilities = { getMaxAnisotropy: () => 1 };
    setClearColor() {}
    dispose() {}
    forceContextLoss() {}
  },
}));
vi.mock("./textures", () => {
  const canvas = () => ({ width: 1, height: 1 });
  return { tileShadow: canvas, rowShadow: canvas, pin: canvas, pickedRim: canvas, goldRing: canvas, gapOutline: canvas, wonOutline: canvas, pointRing: canvas, bar: canvas, triangle: canvas, bubble: canvas, peekTray: canvas, dingBar: canvas };
});

vi.stubGlobal("cancelAnimationFrame", () => {});

const DIMS: Dims = { feltW: 713, feltH: 520, rem: 16, under: 43.9, hand: 48.75, tile: 36.1, wall: 26, wallTop: 35, middle: 19.5, compass: 70.2, handTop: 470 };
const HAND = [1, 1, 1, 4, 5, 6, 7, 8];
const tileAt = (rank: number, selected = false): GLHandTile => ({ tile: { suit: "m", rank }, drawn: false, selected, hint: false, danger: false, barred: false, winner: false, enabled: true });
const wall: GLWall = { count: 16, tiles: null, drew: false, down: false, winningTile: null, melds: [], hideConcealed: true, flowers: [], wallGrow: 1, topple: { at: 0, step: 0, dur: 0.5 } };
const pond = { tiles: [], pinLast: false };
const view = (mine: Partial<GLMine>): GLTableView => ({
  walls: { right: wall, top: wall, left: wall },
  ponds: { bottom: pond, right: pond, top: pond, left: pond },
  mine: { tiles: [], melds: [], hideConcealed: false, flowers: [], toppled: false, drawKey: "", winLead: 0, sliding: true, given: null, deal: "d", ...mine },
  spotlight: null,
  piles: {},
  rows: {},
  flights: [],
});

// Where each of your standing 1萬s shows, along the row.
const ones = (e: Engine) => {
  const m = new THREE.Matrix4();
  const at = (e.hand as unknown as { pieces: { face: string; hit?: number }[] }).pieces;
  return at.flatMap((p, i) => {
    if (p.face !== "m1" || p.hit === undefined) return [];
    e.hand.tiles.getMatrixAt(i, m);
    return [Math.round(m.elements[12])];
  });
};

describe("giving one of several alike", () => {
  for (const gave of [[0], [1], [2], [0, 1], [0, 2], [1, 2]])
    it(`leaves the others where they stood (${gave.map((i) => i + 1).join(" and ")} of 111萬 given)`, () => {
      const atlas = { canvas: { width: 1, height: 1 }, rects: new Map([["back", [0, 0, 1, 1]]]) } as unknown as Atlas;
      const e = new Engine({} as HTMLCanvasElement, atlas);
      const show = (mine: Partial<GLMine>, now: number) => {
        const h = layoutTable(view(mine), DIMS).hand;
        e.hand.set(h.pieces, h.quads, e.rects, now);
      };
      show({ tiles: HAND.map((r, i) => tileAt(r, gave.includes(i))) }, 0);
      const before = ones(e);
      const left = HAND.filter((_, i) => !gave.includes(i)).map((r) => tileAt(r));
      const given = { key: 9, tiles: gave.map(() => ({ suit: "m" as const, rank: 1 })), from: gave, nth: gave, count: HAND.length };
      show({ tiles: left, given }, 1000);
      const kept = before.filter((_, i) => !gave.includes(i));
      expect(ones(e)).toEqual(kept);
      // Drawn again (it is, often): not moved on a second time.
      show({ tiles: left, given }, 1010);
      expect(ones(e)).toEqual(kept);
      // Then closed up - and the give let go, nothing stirs.
      e.hand.tick(4000);
      expect(ones(e)).toEqual(before.slice(0, kept.length));
      show({ tiles: left }, 4100);
      e.hand.tick(4200);
      expect(ones(e)).toEqual(before.slice(0, kept.length));
      e.dispose();
    });
});
