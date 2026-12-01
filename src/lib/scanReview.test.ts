import { describe, expect, it } from "vitest";
import { boxAfterLast, boxAt, findGaps, photoOrder, photoRows, type ReviewBox } from "./scanReview";

// A row of upright tiles 40 wide and 60 tall, touching, starting at x.
const row = (count: number, x = 0, y = 0): { box: ReviewBox; n: number }[] =>
  Array.from({ length: count }, (_, i) => ({ box: [x + i * 40, y, x + i * 40 + 40, y + 60] as ReviewBox, n: i }));

describe("photoOrder", () => {
  it("reads one row left to right whatever order the detections came in", () => {
    const tiles = row(5).reverse();
    expect(photoOrder(tiles).map((t) => t.n)).toEqual([0, 1, 2, 3, 4]);
  });

  it("reads the top row before the bottom one", () => {
    const top = row(3, 0, 0);
    const bottom = row(3, 0, 100).map((t) => ({ ...t, n: t.n + 10 }));
    expect(photoRows([...bottom, ...top]).map((r) => r.map((t) => t.n))).toEqual([
      [0, 1, 2],
      [10, 11, 12],
    ]);
  });

  it("keeps a tile turned sideways in its own row", () => {
    const tiles = [...row(4), { box: [160, 20, 220, 60] as ReviewBox, n: 4 }];
    expect(photoRows(tiles)).toHaveLength(1);
  });
});

describe("boxAt", () => {
  it("is the usual tile size, centred on the tap", () => {
    expect(boxAt(row(5), 300, 30, 600, 60)).toEqual([280, 0, 320, 60]);
  });

  it("stays inside the photo", () => {
    expect(boxAt(row(5), 598, 5, 600, 60)).toEqual([560, 0, 600, 60]);
  });

  it("still gives a box when nothing was found", () => {
    const [x1, y1, x2, y2] = boxAt([], 50, 50, 400, 100);
    expect(x2 - x1).toBeGreaterThan(0);
    expect(y2 - y1).toBeGreaterThan(0);
    expect(x1).toBeGreaterThanOrEqual(0);
    expect(y2).toBeLessThanOrEqual(100);
  });
});

describe("boxAfterLast", () => {
  it("sits straight after the last tile, so it reads last", () => {
    const tiles = row(5);
    const added = { box: boxAfterLast(tiles, 600, 60), n: 99 };
    expect(added.box).toEqual([200, 0, 240, 60]);
    expect(photoOrder([...tiles, added]).at(-1)?.n).toBe(99);
  });
});

describe("findGaps", () => {
  it("finds nothing in a row with no space in it", () => {
    expect(findGaps(row(8))).toEqual([]);
  });

  it("offers one box where one tile's width is unboxed", () => {
    const tiles = row(8).filter((t) => t.n !== 3);
    expect(findGaps(tiles)).toEqual([[120, 0, 160, 60]]);
  });

  it("offers two boxes for two tiles' width", () => {
    const tiles = row(8).filter((t) => t.n !== 3 && t.n !== 4);
    expect(findGaps(tiles)).toEqual([
      [120, 0, 160, 60],
      [160, 0, 200, 60],
    ]);
  });

  it("ignores the small space left between two melds", () => {
    const tiles = [...row(3), ...row(3, 140)];
    expect(findGaps(tiles)).toEqual([]);
  });

  it("ignores a wide space - two groups set apart, not a run of misses", () => {
    const tiles = [...row(3), ...row(3, 320)];
    expect(findGaps(tiles)).toEqual([]);
  });

  it("does not bridge two rows", () => {
    const tiles = [...row(3, 0, 0), ...row(3, 200, 100)];
    expect(findGaps(tiles)).toEqual([]);
  });
});
