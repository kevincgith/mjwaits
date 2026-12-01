// Geometry for the scan review step (HandScanner in App.tsx): the order the
// tiles read in on the photo, where a tile added by hand goes, and where the
// scan looks to have skipped one. All in the review image's own pixels - the
// same space as each detection's box.

export type ReviewBox = [number, number, number, number];

interface Boxed {
  box: ReviewBox;
}

const width = (b: ReviewBox) => b[2] - b[0];
const height = (b: ReviewBox) => b[3] - b[1];
const centerY = (b: ReviewBox) => (b[1] + b[3]) / 2;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// Two boxes whose centres are further apart than this share of a tile's
// height sit on different rows.
const ROW_GAP_FACTOR = 0.6;

// The detections split into the rows they lie in on the photo, top row
// first, each row left to right.
export function photoRows<T extends Boxed>(detections: T[]): T[][] {
  if (detections.length === 0) return [];
  const tileHeight = median(detections.map((d) => height(d.box)));
  const byY = [...detections].sort((a, b) => centerY(a.box) - centerY(b.box));
  const rows: T[][] = [[byY[0]]];
  for (let i = 1; i < byY.length; i++) {
    if (centerY(byY[i].box) - centerY(byY[i - 1].box) > tileHeight * ROW_GAP_FACTOR) rows.push([]);
    rows[rows.length - 1].push(byY[i]);
  }
  return rows.map((row) => row.sort((a, b) => a.box[0] - b.box[0]));
}

// The detections as they read on the photo: row by row, left to right.
export function photoOrder<T extends Boxed>(detections: T[]): T[] {
  return photoRows(detections).flat();
}

// The size a tile has in this photo: the median of the boxes found, or a
// guess from the image when nothing was found at all.
function typicalSize(detections: Boxed[], imageWidth: number, imageHeight: number): { w: number; h: number } {
  if (detections.length === 0) {
    const h = imageHeight * 0.8;
    return { w: Math.min(h * 0.75, imageWidth), h };
  }
  return { w: median(detections.map((d) => width(d.box))), h: median(detections.map((d) => height(d.box))) };
}

function clampBox(cx: number, cy: number, w: number, h: number, imageWidth: number, imageHeight: number): ReviewBox {
  const x1 = Math.max(0, Math.min(imageWidth - w, cx - w / 2));
  const y1 = Math.max(0, Math.min(imageHeight - h, cy - h / 2));
  return [x1, y1, Math.min(imageWidth, x1 + w), Math.min(imageHeight, y1 + h)];
}

// A box for a tile the user points at: the usual tile size, centred where
// they tapped, kept inside the photo.
export function boxAt(detections: Boxed[], x: number, y: number, imageWidth: number, imageHeight: number): ReviewBox {
  const { w, h } = typicalSize(detections, imageWidth, imageHeight);
  return clampBox(x, y, w, h, imageWidth, imageHeight);
}

// A box for a tile added without pointing: straight after the last tile of
// the last row, so it reads last.
export function boxAfterLast(detections: Boxed[], imageWidth: number, imageHeight: number): ReviewBox {
  const { w, h } = typicalSize(detections, imageWidth, imageHeight);
  const rows = photoRows(detections);
  const last = rows.length > 0 ? rows[rows.length - 1].at(-1) : undefined;
  if (!last) return clampBox(imageWidth / 2, imageHeight / 2, w, h, imageWidth, imageHeight);
  return clampBox(last.box[2] + w / 2, centerY(last.box), w, h, imageWidth, imageHeight);
}

// The space between two neighbours has to be this share of a tile's width
// before it counts as room for a tile nobody boxed. Below it the gap is
// just how the tiles were pushed together (or apart, between two melds).
const GAP_MIN_FACTOR = 0.8;
// No single gap is offered more than this many tiles - a wider one is two
// groups set apart on purpose, not a run of misses.
const GAP_MAX_TILES = 2;

// Where a row looks to have a tile nobody boxed: one box per tile-sized
// space between two neighbours of the same row.
export function findGaps(detections: Boxed[]): ReviewBox[] {
  if (detections.length < 3) return [];
  const w = median(detections.map((d) => width(d.box)));
  if (w <= 0) return [];
  const gaps: ReviewBox[] = [];
  for (const row of photoRows(detections)) {
    for (let i = 1; i < row.length; i++) {
      const left = row[i - 1].box;
      const right = row[i].box;
      const space = right[0] - left[2];
      if (space < w * GAP_MIN_FACTOR) continue;
      const count = Math.round(space / w);
      if (count < 1 || count > GAP_MAX_TILES) continue;
      const each = space / count;
      const y1 = (left[1] + right[1]) / 2;
      const y2 = (left[3] + right[3]) / 2;
      for (let k = 0; k < count; k++) {
        const cx = left[2] + each * (k + 0.5);
        gaps.push([cx - w / 2, y1, cx + w / 2, y2]);
      }
    }
  }
  return gaps;
}
