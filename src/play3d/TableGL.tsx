// Play's tiles: a WebGL canvas over the table (see engine.ts), drawing
// what PlayPanel says is on it (GLTableView) where layout.ts lays it out.
// The table's own sizes are read off the page only when the screen changes
// size; the compass is set where the layout puts the middle, and your
// row's box is sized to the tiles drawn in it, so the call buttons above it
// and the bar under it sit as they do in Play.
//
// Loaded on its own (with three.js) - see lib/lazyParts.ts.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Engine, type Frame } from "./engine";
import { offsetIn, readFrame } from "./frame";
import * as THREE from "three";
import { BACK, bubbleBox, feltToHand, layoutTable, lying, lyingDown, SHADOW_W, shadowAt, SWAP_ROW, THICK, TILE_H, TILE_W, type Dims, type Layout, type Piece, type Rack } from "./layout";
import { chain, rotateX, rotateZ, scale, translate, type Mat } from "./mat";
import { cornerZoom, layoutCorner } from "./corner";
import { sharedAtlas, type Atlas } from "./textures";
import { CORNER_TILT, CORNER_TILT_MAX, CORNER_TILT_MIN, CORNER_YAW, type CornerCamera, type GLSide, type GLTableView, type PeekSide } from "./types";

// The table's CSS sizes, by a probe set in the felt for a moment.
function readDims(felt: HTMLElement, middle: HTMLElement): Dims {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden";
  felt.appendChild(probe);
  const size = (v: string) => {
    probe.style.fontSize = `var(${v})`;
    return parseFloat(getComputedStyle(probe).fontSize);
  };
  const dims: Dims = {
    feltW: felt.offsetWidth,
    feltH: felt.offsetHeight,
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
    under: size("--play-under"),
    hand: size("--play-hand"),
    tile: size("--play-tile"),
    wall: size("--play-wall"),
    wallTop: size("--play-wall-top"),
    middle: parseFloat(getComputedStyle(middle).fontSize),
    compass: (middle.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0,
    handTop: Infinity,
  };
  probe.remove();
  return dims;
}

// The felt's y (in its own plane, down the middle) that's seen at the
// canvas's `screenY` - through its tilt and the stage's perspective.
function feltYAt(f: Frame, screenY: number, x: number, depth: number): number {
  const m = new DOMMatrix(f.felt);
  const seen = (y: number) => {
    const p = m.transformPoint(new DOMPoint(x, y, 0));
    return f.stage.oy + ((p.y - f.stage.oy) * f.stage.d) / (f.stage.d - p.z);
  };
  if (seen(depth) <= screenY) return depth;
  let lo = 0;
  let hi = depth;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (seen(mid) < screenY) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Where a pointer is, in the table's own pixels - it's drawn turned a quarter
// on a phone held upright.
function pointerIn(root: HTMLElement, e: { clientX: number; clientY: number }): DOMPoint {
  const turn = new DOMMatrix(getComputedStyle(root).transform === "none" ? undefined : getComputedStyle(root).transform);
  return turn.inverse().transformPoint(new DOMPoint(e.clientX - root.offsetLeft, e.clientY - root.offsetTop));
}

// A context lost and not given back within this long (the page in view):
// a new canvas, and the table started again on it.
const CONTEXT_WAIT_MS = 4000;

// A press on the page's own controls, not on the table - a sheet's dimmed
// backdrop too (tapped to close it: not a tap on the tile under it).
const offTable = (e: PointerEvent) =>
  !!(e.target as Element | null)?.closest("button, a, input, [role=dialog], [role=menu], .play-menu, .play-calls, .sc-sheet, .play-sheet-backdrop, .play-setup-backdrop");

// The free camera: degrees per pixel dragged, and the longest gap between a double tap's taps.
const DRAG_YAW = 0.4;
const DRAG_TILT = 0.25;
const DOUBLE_TAP_MS = 320;

// A side peek's lean (see TableGL): toward which seat, how far (0..1) and
// where it's easing, and your table at rest - its felt's turn, its depth of
// view and where your row lay on it.
type Lean = { side: PeekSide | null; v: number; from: number; to: number; at: number; raf: number; base: string; persp: number; hand0: number[] | null };

// Each other seat's concealed kongs on the felt (their tiles' ids `kong:`), as boxes.
function concealedKongs(layout: Layout) {
  const out: { side: string; x0: number; y0: number; x1: number; y1: number }[] = [];
  const melds = new Set(layout.felt.pieces.flatMap((p) => (p.id?.startsWith("kong:") ? [p.id.split(":").slice(0, 3).join(":")] : [])));
  for (const meld of melds) {
    const ps = layout.felt.pieces.filter((p) => p.id?.startsWith(`${meld}:`));
    const r = Math.max(...ps.map((p) => Math.hypot(p.m[0], p.m[1], p.m[2]))) * 0.5 * TILE_H;
    out.push({ side: meld.split(":")[1], x0: Math.min(...ps.map((p) => p.m[12])) - r, x1: Math.max(...ps.map((p) => p.m[12])) + r, y0: Math.min(...ps.map((p) => p.m[13])) - r, y1: Math.max(...ps.map((p) => p.m[13])) + r });
  }
  return out;
}

// Every tile, `L.v` of the way to its true size - all the size of the
// table's own (the ponds' and melds'), as on a real table - each row grown
// or shrunk about its middle on the felt, so it stays where it lies: the
// side racks and across's a size up, your row (moved from its own view
// onto the felt where it's seen) down.
function trueSizes(layout: Layout, d: Dims, L: Lean) {
  const v = L.v;
  const sizeOf = (m: Mat) => Math.hypot(m[0], m[1], m[2]);
  // (Grown or shrunk `r` about `c`, its middle then at `to`.)
  const about = (ps: Piece[], c: [number, number], r: number, to: [number, number] = c) => {
    const k = 1 + (r - 1) * v;
    const s = chain(translate(c[0] + (to[0] - c[0]) * v, c[1] + (to[1] - c[1]) * v, 0), scale(k), translate(-c[0], -c[1], 0));
    for (const p of ps) p.m = chain(s, p.m);
  };
  const middleOf = (ps: Piece[]): [number, number] => {
    const xs = ps.map((p) => p.m[12]);
    const ys = ps.map((p) => p.m[13]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  };
  // (The spotlight's bubble - standing to face you as you sit - put away as
  // you lean, back as you sit back: shrunk to nothing about its middle.)
  const keep = Math.max(0, 1 - v / 0.3);
  const bubble = layout.felt.quads.find((q) => q.kind.startsWith("bubble-"));
  if (keep < 1 && bubble) {
    const [bx, by, bz] = [bubble.m[12], bubble.m[13], bubble.m[14]];
    const shrink = chain(translate(bx, by, bz), scale(keep), translate(-bx, -by, -bz));
    for (const q of [bubble, ...layout.felt.pieces.filter((p) => p.id === "spot")]) {
      q.m = chain(shrink, q.m);
      const pose = q.anim?.pose;
      if (pose) q.anim = { ...q.anim!, pose: (t) => chain(shrink, pose(t)) };
    }
  }
  // (A side rack no longer than the table: grown only as far as the felt's
  // length leaves room for, a little in from each end - and kept on it.)
  const [y0, y1] = [0.45 * d.rem + 0.15 * d.tile, d.feltH - d.under - 0.35 * d.rem - 0.15 * d.tile];
  const [x0, x1] = [0.7 * d.rem + 0.15 * d.tile, d.feltW - 0.7 * d.rem - 0.15 * d.tile];
  for (const side of ["left", "right", "top"] as const) {
    const row = layout.felt.pieces.filter((p) => p.id?.startsWith(`wall:${side}:`));
    if (!row.length) continue;
    const size = sizeOf(row[0].m);
    const c = middleOf(row);
    const along = side === "top" ? 12 : 13;
    const [lo, hi] = side === "top" ? [x0, x1] : [y0, y1];
    const span = Math.max(...row.map((p) => p.m[along])) - Math.min(...row.map((p) => p.m[along])) + TILE_W * size;
    const r = Math.min(d.tile / size, (hi - lo) / span);
    const half = (span * r) / 2;
    const mid = Math.max(lo + half, Math.min(hi - half, c[along - 12]));
    about(row, c, r, side === "top" ? [mid, c[1]] : [c[0], mid]);
  }
  // Your row: from where it's seen at rest (moved from its own view onto the
  // felt - its pieces run from its left end, feltToHand's from its middle) to
  // sitting straight on the table at your edge, the table's size, in one line
  // as it's seen: your melds and bonus tiles on the left lying flat, your
  // tiles standing upright facing you (a drawn tile still apart).
  if (L.hand0 && layout.hand.pieces.length) {
    const back = chain(DOMMatrix.fromFloat32Array(new Float32Array(L.hand0)).inverse().toFloat32Array(), translate(-layout.hand.width / 2, 0, 0));
    const seen = layout.hand.pieces.map((p) => ({ ...p, m: chain(back, p.m), anim: undefined, fly: undefined, ease: undefined }));
    const T = d.tile;
    const pitch = TILE_W * T;
    const cx = d.feltW / 2;
    // (Side by side in the order they're seen, touching - a gap kept only
    // where there was one: between melds, before your tiles, before a drawn
    // tile. Each kind is measured against its own spacing - your melds sit
    // closer at rest than your tiles, so one measure made gaps everywhere.)
    const lineUp = (ps: typeof seen) => {
      const sorted = [...ps].sort((a, b) => a.m[12] - b.m[12]);
      const stands = (p: (typeof seen)[number]) => p.hit !== undefined;
      const steps = (k: boolean) => sorted.slice(1).flatMap((q, j) => (stands(q) === k && stands(sorted[j]) === k ? [q.m[12] - sorted[j].m[12]] : [])).filter((g) => g > 1);
      const unit = { true: Math.min(...steps(true)), false: Math.min(...steps(false)) };
      const gaps = sorted.map((p, i) => {
        if (!i) return 0;
        const q = sorted[i - 1];
        if (stands(p) !== stands(q)) return 0.3 * T;
        return p.m[12] - q.m[12] > 1.25 * unit[`${stands(p)}`] ? 0.3 * T : 0;
      });
      const xs: number[] = [];
      let x = 0;
      sorted.forEach((_, i) => (x += i ? pitch + gaps[i] : 0, xs.push(x)));
      const mid = xs.length ? xs[xs.length - 1] / 2 : 0;
      return sorted.map((p, i) => ({ p, x: cx + xs[i] - mid }));
    };
    // (One line, in the order it's seen - your melds and bonus tiles on the
    // left lying flat, your tiles on the right standing - every tile's near
    // edge just in from your edge of the felt: by the rim, never on it.)
    const target = new Map<Piece, Mat>();
    const tops = seen.filter((p) => p.id?.endsWith(":top"));
    const line = lineUp(seen.filter((p) => !tops.includes(p)));
    const edge = d.feltH - 0.04 * T;
    // (How far each reaches in from there: a standing tile its thickness, a lying one its length.)
    const depth = (p: Piece) => (p.hit !== undefined ? THICK * T : TILE_H * T);
    // (Your pond - its last line near your edge, under where your row sits
    // at rest - slid in toward the middle as it settles, as far as it takes
    // to clear your row: each tile only of what lies in line with it. Its
    // lines kept as they are; over where the compass was - it's put away as
    // you look - but never past the middle.)
    const pond = layout.felt.pieces.filter((p) => p.id?.startsWith("pond:bottom:"));
    const half = (q: Piece) => [(Math.abs(q.m[0]) * TILE_W + Math.abs(q.m[4]) * TILE_H) / 2, (Math.abs(q.m[1]) * TILE_W + Math.abs(q.m[5]) * TILE_H) / 2];
    const short = Math.max(0, ...line.flatMap(({ p, x }) => pond.filter((q) => Math.abs(q.m[12] - x) < half(q)[0] + 0.5 * TILE_W * T).map((q) => q.m[13] + half(q)[1] + 0.15 * T - (edge - depth(p)))));
    const pondTop = pond.length ? Math.min(...pond.map((q) => q.m[13] - half(q)[1])) : Infinity;
    const need = Math.min(short, Math.max(0, pondTop - (layout.middle.y + 0.15 * T)));
    const w = 1 - Math.pow(1 - v, 3);
    const slide = need * w;
    if (slide > 0) {
      const by = translate(0, -slide, 0);
      const [px0, px1] = [Math.min(...pond.map((q) => q.m[12])) - 0.6 * T, Math.max(...pond.map((q) => q.m[12])) + 0.6 * T];
      const [py0, py1] = [Math.min(...pond.map((q) => q.m[13])) - 0.6 * T, Math.max(...pond.map((q) => q.m[13])) + 0.6 * T];
      for (const q of pond) {
        q.m = chain(by, q.m);
        const pose = q.anim?.pose;
        if (pose) q.anim = { ...q.anim!, pose: (t) => chain(by, pose(t)) };
      }
      // (Its shadows, last-discard pin and 叮 bars with it.)
      for (const q of layout.felt.quads) {
        if (!(q.kind === "shadow" || q.kind === "pin" || q.kind.startsWith("ding-")) || q.m[12] < px0 || q.m[12] > px1 || q.m[13] < py0 || q.m[13] > py1) continue;
        q.m = chain(by, q.m);
        const pose = q.anim?.pose;
        if (pose) q.anim = { ...q.anim!, pose: (t) => chain(by, pose(t)) };
      }
    }
    // (A standing tile's thickness runs from its foot toward you.)
    const foot = edge - THICK * T;
    const flatY = edge - 0.5 * TILE_H * T;
    for (const { p, x } of line) target.set(p, p.hit !== undefined ? chain(translate(x, foot, 0), rotateX(-90), translate(0, (-TILE_H / 2) * T, 0), scale(T)) : p.face === BACK ? lyingDown(x, flatY, T) : lying(x, flatY, T));
    // (Their shadows on the felt, as every tile lying there has - growing
    // in as they settle, not waiting where they'll land. A standing tile's
    // round its foot.)
    const shade = Math.max(0, Math.min(1, (1 - Math.pow(1 - v, 3) - 0.8) / 0.2));
    if (shade > 0) {
      for (const { p, x } of line) {
        const q = p.hit !== undefined ? { kind: "shadow" as const, m: chain(translate(x, foot + 0.5 * THICK * T, 0.4), scale(SHADOW_W * T, 1.6 * THICK * T, 1)) } : shadowAt(x, flatY, T);
        const [cx, cy] = [q.m[12], q.m[13]];
        layout.felt.quads.push({ ...q, m: chain(translate(cx, cy, 0), scale(shade, shade, 1), translate(-cx, -cy, 0), q.m) });
      }
    }
    // (A kong's fourth on the one it's over.)
    const laid = line.filter(({ p }) => p.hit === undefined);
    for (const t of tops) {
      const under = laid.reduce((a, b) => (Math.abs(b.p.m[12] - t.m[12]) < Math.abs(a.p.m[12] - t.m[12]) ? b : a), laid[0]);
      if (under) target.set(t, lying(under.x, flatY, T, 0, THICK * T + 1));
    }
    // (Never down through the table on the way - nor what's lying on it: kept
    // above a lying tile's top till it's nearly there, then set down.)
    // (And settled early in the turn - small and down at your edge before
    // the table's turned far - so it's soon clear of your pond.)
    const floor = THICK * T + 1;
    const clear = w < 0.85 ? floor : floor * (1 - (w - 0.85) / 0.15);
    for (const p of seen) {
      const to = target.get(p);
      if (!to) continue;
      const m = blend(p.m, to, w);
      const low = m[14] - (Math.abs(m[2]) * TILE_W) / 2 - (Math.abs(m[6]) * TILE_H) / 2 + Math.min(0, m[10] * THICK);
      const atRest = to[14] - (Math.abs(to[2]) * TILE_W) / 2 - (Math.abs(to[6]) * TILE_H) / 2 + Math.min(0, to[10] * THICK);
      const need = Math.max(atRest, clear) - low;
      p.m = need > 0 ? chain(translate(0, 0, need), m) : m;
    }
    layout.felt.pieces.push(...seen);
    // (Gone from its own view meanwhile - but still there, shrunk to
    // nothing, so it knows what's played: let go, your tiles don't topple
    // over again. Not eased away: just gone.)
    const gone = scale(0);
    layout.hand.pieces = layout.hand.pieces.map((p) => ({ ...p, m: gone, ease: undefined }));
    layout.hand.quads = layout.hand.quads.map((q) => ({ ...q, m: gone, ease: undefined }));
  }
  // (Going round behind across, every tile lying on the table - drawn to
  // be read from your seat - turned where it lies to be read from theirs:
  // its face fading out as the table turns, turned half way round, and
  // fading back in.)
  if (L.side === "top") {
    const k = Math.max(0, 1 - Math.abs(v - 0.5) / 0.22);
    const blank = k * k * (3 - 2 * k);
    const half = rotateZ(180);
    for (const p of layout.felt.pieces) {
      if (Math.abs(p.m[10]) < 0.7 * sizeOf(p.m)) continue;
      if (blank > 0 && p.face !== BACK) p.blank = blank;
      if (v < 0.5) continue;
      p.m = chain(p.m, half);
      const pose = p.anim?.pose;
      if (pose) p.anim = { ...p.anim!, pose: (t) => chain(pose(t), half) };
    }
  }
}

// Between two poses, `k` of the way: place and size straight, turn the shortest way round.
function blend(a: ArrayLike<number>, b: ArrayLike<number>, k: number): Mat {
  const [pa, pb, sa, sb] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [qa, qb] = [new THREE.Quaternion(), new THREE.Quaternion()];
  new THREE.Matrix4().fromArray(Array.from(a)).decompose(pa, qa, sa);
  new THREE.Matrix4().fromArray(Array.from(b)).decompose(pb, qb, sb);
  return new Float32Array(new THREE.Matrix4().compose(pa.lerp(pb, k), qa.slerp(qb, k), sa.lerp(sb, k)).toArray());
}

// Each seat's name card outside its edge of the table, wherever the
// camera has put that, kept on the screen and clear of the top buttons and the bar.
function placeBadges(root: HTMLElement, f: Frame, feltW: number) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const m = new DOMMatrix(f.felt);
  const c = feltW / 2;
  // (Far enough out to clear the hand standing at that edge.)
  const out = c * 1.45;
  for (const [side, dx, dy] of [["bottom", 0, 1], ["right", 1, 0], ["top", 0, -1], ["left", -1, 0]] as const) {
    const el = root.querySelector<HTMLElement>(`.play-badge.at-${side}`);
    if (!el) continue;
    const p = m.transformPoint(new DOMPoint(c + dx * out, c + dy * out, 0));
    const s = f.stage.d / (f.stage.d - p.z);
    const hw = el.offsetWidth / 2;
    const hh = el.offsetHeight / 2;
    const fit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const x = fit(f.stage.ox + (p.x - f.stage.ox) * s, hw + 6, f.width - hw - 6);
    // (Only under the buttons at the screen's top corners need it stay lower.)
    const top = x - hw > 12.5 * rem && x + hw < f.width - 6.5 * rem ? 0.45 * rem : 3 * rem;
    el.style.left = `${x}px`;
    el.style.top = `${fit(f.stage.oy + (p.y - f.stage.oy) * s, top + hh, f.height - 2.6 * rem - hh)}px`;
  }
}

// Canvases whose context has been given back (see Engine.dispose): one
// can't be drawn on again, so the next engine gets a fresh canvas.
const spent = new WeakSet<HTMLCanvasElement>();

export default function TableGL({
  view,
  rootRef,
  feltRef,
  handRef,
  middleRef,
  onTile,
  onPile,
  sweep = false,
  onSweep,
  onPress,
  onSeen,
  tileXRef,
  onCameraMove,
  onPeek,
}: {
  view: GLTableView;
  // A tap on a pile's tile, on your take (換牌).
  onPile: (side: GLSide, index: number) => void;
  // A tap on one of your tiles (by its place in your hand).
  // `dragged`: a press carried along your row to this tile (see the taps, below).
  onTile: (index: number, dragged?: boolean) => void;
  // `sweep`: a press on one of your tiles and a slide across others, finger
  // down all the while (換牌's give) - each tile in turn, `first` the one
  // pressed. The press is no tap then.
  sweep?: boolean;
  onSweep?: (index: number, first: boolean) => void;
  // The tile a finger is held on in your row, from press to let go (null:
  // none - let go, or slid off it, which is no tap). `dropped`: the finger
  // went off your row altogether - the selection's cancelled too.
  onPress?: (index: number | null, dropped?: boolean) => void;
  // A finger on a tile out in the open (a pond's, a meld's): its face (null:
  // let go, or moved off) - for 見牌.
  // (Where it's seen, in the table's own pixels - for a bubble by it.)
  onSeen?: (seen: { face: string; seen?: string; x: number; y: number } | null) => void;
  // Set to where one of your tiles is seen: the x of its middle, from your
  // row's box's left (null: not drawn) - for what's shown over it.
  tileXRef?: RefObject<((index: number) => number | null) | null>;
  // The corner camera's been dragged.
  onCameraMove?: () => void;
  // A finger on another seat's rack, after your 叮: which, and the place along
  // it (null: let go).
  onPeek?: (side: PeekSide | null, at: number) => void;
  rootRef: RefObject<HTMLElement | null>;
  feltRef: RefObject<HTMLElement | null>;
  handRef: RefObject<HTMLElement | null>;
  middleRef: RefObject<HTMLElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  // The browser wouldn't give it WebGL (iOS can refuse): a message and a
  // retry, over the felt - the game itself carries on in PlayPanel.
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [canvasKey, setCanvasKey] = useState(0);
  const engine = useRef<Engine | null>(null);
  const dims = useRef<Dims | null>(null);
  const camera = useRef<CornerCamera>({ yaw: CORNER_YAW, tilt: CORNER_TILT });
  const viewRef = useRef(view);
  viewRef.current = view;
  const racks = useRef<Rack[]>([]);
  const kongs = useRef<{ side: string; x0: number; y0: number; x1: number; y1: number }[]>([]);
  const onPeekRef = useRef(onPeek);
  onPeekRef.current = onPeek;
  if (import.meta.env.DEV) (window as unknown as { __glView: GLTableView }).__glView = view;
  const onTileRef = useRef(onTile);
  onTileRef.current = onTile;
  const onPileRef = useRef(onPile);
  onPileRef.current = onPile;
  const sweepRef = useRef(sweep);
  sweepRef.current = sweep;
  const onSweepRef = useRef(onSweep);
  onSweepRef.current = onSweep;
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const onSeenRef = useRef(onSeen);
  onSeenRef.current = onSeen;

  useEffect(() => {
    let live = true;
    sharedAtlas().then(
      (a) => live && setAtlas(a),
      (err: unknown) => {
        console.error("Play's table: no tile faces", err);
        if (live) setFailed(true);
      }
    );
    return () => {
      live = false;
    };
  }, [tries]);

  useEffect(() => {
    if (!tileXRef) return;
    tileXRef.current = (i) => {
      const e3 = engine.current;
      const root = rootRef.current;
      const hand = handRef.current;
      const x = e3 && root && hand ? e3.handTileX(i, root.clientWidth) : null;
      return x === null ? null : x - offsetIn(hand!, root!).x;
    };
    return () => void (tileXRef.current = null);
  }, [tileXRef, rootRef, handRef]);

  // Lay the table out and draw it: the compass where the middle is, your
  // row's box the size of what's in it, then the tiles.
  const draw = useRef((remeasure: boolean) => {
    const e = engine.current;
    const root = rootRef.current;
    const felt = feltRef.current;
    const hand = handRef.current;
    const middle = middleRef.current;
    if (!e || !root || !felt || !hand || !middle) return;
    const corner = !!viewRef.current.corner;
    if (corner) {
      felt.style.setProperty("--corner-yaw", `${camera.current.yaw}deg`);
      felt.style.setProperty("--corner-tilt", `${camera.current.tilt}deg`);
      felt.style.setProperty("--corner-zoom", String(cornerZoom(camera.current)));
    }
    if (remeasure || !dims.current) {
      const d = readDims(felt, middle);
      // Where your standing tiles' tops are seen, on the felt (your pond stops short of them).
      hand.style.height = `${1.2 * d.hand}px`;
      const f = readFrame(root, felt, hand);
      d.handTop = feltYAt(f, f.hand.y + 0.2 * d.hand, d.feltW / 2, d.feltH);
      // (Its tiles 0.8 of your hand's, standing a row's height above it, leant back as yours.)
      d.rowTop = feltYAt(f, f.hand.y - 0.25 * d.rem - 1.12 * SWAP_ROW * d.hand, d.feltW / 2, d.feltH);
      d.rowRoom = root.clientWidth;
      // The felt as seen from your row: from the middle of its top edge (it's centred, so that stays put).
      const tilt = new DOMMatrix(f.felt);
      const handMid = f.hand.x + hand.offsetWidth / 2;
      d.feltToHand = feltToHand(new Float32Array(f.felt), f.stage, f.hand, handMid, f.hand.y);
      d.project = (x, y, z) => {
        const p = tilt.transformPoint(new DOMPoint(x, y, z));
        const s = f.stage.d / (f.stage.d - p.z);
        return { x: f.stage.ox + (p.x - f.stage.ox) * s - handMid, y: f.stage.oy + (p.y - f.stage.oy) * s - f.hand.y, s };
      };
      const eye = tilt.inverse().transformPoint(new DOMPoint(f.stage.ox, f.stage.oy, f.stage.d));
      d.eye = [eye.x / eye.w, eye.y / eye.w, eye.z / eye.w];
      const below = tilt.inverse().transformPoint(new DOMPoint(f.stage.ox, f.stage.oy + 100, 0));
      const at = tilt.inverse().transformPoint(new DOMPoint(f.stage.ox, f.stage.oy, 0));
      d.eyeDown = [below.x / below.w - at.x / at.w, below.y / below.w - at.y / at.w, below.z / below.w - at.z / at.w];
      dims.current = d;
      const b = bubbleBox(dims.current);
      e.sizeBubbles(b.bw, b.bh, b.em, Math.min(3, window.devicePixelRatio || 1) * 1.5);
    }
    const layout = corner ? layoutCorner(viewRef.current, dims.current, camera.current) : layoutTable(viewRef.current, dims.current);
    // Leaning in to a side seat (see lean): its tiles true to size, your
    // own row down on the table with the rest.
    // (Each seat's concealed kongs, where a finger starts a peek too - before
    // the lean moves anything.)
    kongs.current = concealedKongs(layout);
    if (!corner && lean.current.v > 0.001) trueSizes(layout, dims.current, lean.current);
    racks.current = layout.felt.racks ?? [];
    middle.style.left = `${layout.middle.x}px`;
    middle.style.top = `${layout.middle.y}px`;
    hand.style.width = `${layout.hand.width}px`;
    hand.style.height = `${layout.hand.height}px`;
    const frame = readFrame(root, felt, hand);
    e.frame(frame, Math.min(3, window.devicePixelRatio || 1));
    if (corner) placeBadges(root, frame, dims.current.feltW);
    e.dingColours(viewRef.current.dingColours);
    e.show(layout);
    e.render();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!atlas || !canvas || failed) return;
    // (Its context already given back - React's dev double mount: a new canvas.)
    if (spent.has(canvas)) {
      setCanvasKey((k) => k + 1);
      return;
    }
    let e: Engine;
    try {
      e = new Engine(canvas, atlas);
    } catch (err) {
      console.error("Play's table couldn't start", err);
      spent.add(canvas);
      setFailed(true);
      return;
    }
    engine.current = e;
    if (import.meta.env.DEV) (window as unknown as { __gl: Engine }).__gl = e;
    draw.current(true);
    // Re-measured whenever the table, the felt (its depth is fitted to the
    // screen) or your row changes size.
    const watch = new ResizeObserver(() => draw.current(true));
    [rootRef.current, feltRef.current].forEach((el) => el && watch.observe(el));
    // iOS drops the context when the app's put away: kept restorable, and
    // drawn again in full once it's back (three uploads everything again,
    // but only draws when told to) - and on coming back to the app.
    // (Not given back at all - iOS, short of memory, needn't: started again
    // on a new canvas, rather than a table with no tiles on it.)
    let gone = false;
    let wait = 0;
    const giveUp = () => {
      window.clearTimeout(wait);
      if (gone && document.visibilityState === "visible") wait = window.setTimeout(() => gone && document.visibilityState === "visible" && setCanvasKey((k) => k + 1), CONTEXT_WAIT_MS);
    };
    const lost = (ev: Event) => {
      ev.preventDefault();
      gone = true;
      giveUp();
    };
    // (Again a frame later: the browser can show the first frame after a
    // restore blank, or black.)
    let again = 0;
    const restored = () => {
      gone = false;
      window.clearTimeout(wait);
      draw.current(true);
      cancelAnimationFrame(again);
      again = requestAnimationFrame(() => draw.current(false));
    };
    const back = () => {
      giveUp();
      if (document.visibilityState === "visible") draw.current(true);
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    document.addEventListener("visibilitychange", back);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      document.removeEventListener("visibilitychange", back);
      cancelAnimationFrame(again);
      window.clearTimeout(wait);
      watch.disconnect();
      engine.current = null;
      spent.add(canvas);
      e.dispose();
    };
  }, [atlas, failed, canvasKey, rootRef, feltRef]);

  // Taps on your tiles: a ray from where you tapped into your row (the
  // canvas lets taps through to the page; buttons and sheets keep theirs).
  // While sweeping is on, a press on a tile and the slide after it instead.
  // A press on a tile follows the finger along your row (the tile under it
  // is the one pressed - lifted, its waits shown) and is let go where the
  // finger lifts: a tap on that tile, `dragged` if it moved. Over a tile
  // that can't be played (greyed), nothing's pressed - let go there, no tap.
  // Off the row, it's dropped - no tap, whatever happens after.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let down: { x: number; y: number; at: number } | null = null;
    // A sweep under way: the tile the finger was last over.
    let swept: number | null = null;
    // The tile a finger's held on (see onPress), and whether it's moved on
    // from the tile it went down on - or been dropped, off your row.
    let pressed: number | null = null;
    // Whether this touch went down on one of your tiles (and so is a press, even while over none).
    let holding = false;
    let slid = false;
    let dropped = false;
    let seenOn = false;
    const letSeen = () => {
      if (!seenOn) return;
      seenOn = false;
      onSeenRef.current?.(null);
    };
    const press = (i: number | null, gone = false) => {
      if (i === pressed && !gone) return;
      pressed = i;
      onPressRef.current?.(i, gone);
    };
    const moved = (e: PointerEvent, from: { x: number; y: number }) => Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10;
    const at = (e: PointerEvent) => pointerIn(root, e);
    const tileAt = (e: PointerEvent): number | null => {
      const e3 = engine.current;
      if (!e3) return null;
      const p = at(e);
      const i = e3.pickHand(p.x, p.y, root.clientWidth, root.clientHeight);
      return i !== null && viewRef.current.mine.tiles[i]?.enabled ? i : null;
    };
    const outside = offTable;
    // Still over your row: its box (a lifted tile stays inside it), or any
    // of its tiles (the drawn one, set apart, reaches past the box's end) -
    // the moment the finger's past them, onto the felt, it's left.
    // (Below, to the screen's foot: there's nothing else there.)
    const onRow = (e: PointerEvent) => {
      const r = handRef.current?.getBoundingClientRect();
      if (!r) return false;
      // (In the table's own pixels, as every other press is read: on an
      // upright phone the table's turned a quarter, and "below" is to the side.)
      const p = at(e);
      const corners = [r.left, r.right].flatMap((clientX) => [r.top, r.bottom].map((clientY) => pointerIn(root, { clientX, clientY })));
      const xs = corners.map((c) => c.x);
      if (p.x >= Math.min(...xs) && p.x <= Math.max(...xs) && p.y >= Math.min(...corners.map((c) => c.y))) return true;
      const e3 = engine.current;
      return !!e3 && e3.pickHand(p.x, p.y, root.clientWidth, root.clientHeight) !== null;
    };
    const onDown = (e: PointerEvent) => {
      down = e.isPrimary ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
      swept = null;
      slid = false;
      dropped = false;
      if (!down || outside(e)) return;
      const i = tileAt(e);
      // (On no tile of yours: perhaps one out in the open, for 見牌.)
      const e3 = engine.current;
      const p = at(e);
      const seen = i === null && !sweepRef.current && e3 && e3.pickHand(p.x, p.y, root.clientWidth, root.clientHeight) === null ? e3.pickSeen(p.x, p.y, root.clientWidth, root.clientHeight) : null;
      seenOn = seen !== null;
      // (The bubble's point on the tile's top edge, at its middle.)
      if (seen) onSeenRef.current?.({ face: seen.face, seen: seen.seen, x: (seen.x0 + seen.x1) / 2, y: seen.y0 });
      holding = !sweepRef.current && i !== null;
      if (!sweepRef.current) return press(i);
      if (i === null) return;
      swept = i;
      onSweepRef.current?.(i, true);
    };
    const onMove = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      // Let go outside the window: no pointerup ever came.
      if (e.pointerType === "mouse" && e.buttons === 0 && (down || holding || pressed !== null || swept !== null)) return onCancel();
      if (seenOn && down && moved(e, down)) letSeen();
      // Held on a tile: it follows the finger along your row (between
      // tiles the last stays; over one that can't be played, none is
      // pressed); off the row, it's dropped. (Not by a tap's wobble: a
      // finger that's not moved on as far as a tap may stays a tap.)
      if (holding && down && !dropped) {
        if (!onRow(e) && moved(e, down)) {
          dropped = true;
          press(null, true);
        } else {
          const e3 = engine.current;
          const p = at(e);
          const over = e3 ? e3.pickHand(p.x, p.y, root.clientWidth, root.clientHeight) : null;
          const i = over !== null && viewRef.current.mine.tiles[over]?.enabled ? over : null;
          if (over !== null && i !== pressed) slid = true;
          press(over === null ? pressed : i);
        }
      }
      if (swept === null) return;
      const i = tileAt(e);
      if (i === null || i === swept) return;
      // Every tile between, too - a quick slide can pass one between two
      // moves. (Your row's places run in order across it.)
      const step = i > swept ? 1 : -1;
      for (let k = swept + step; k !== i + step; k += step) if (viewRef.current.mine.tiles[k]?.enabled) onSweepRef.current?.(k, false);
      swept = i;
    };
    const onUp = (e: PointerEvent) => {
      letSeen();
      const start = down;
      down = null;
      const held = pressed;
      const wasHolding = holding;
      holding = false;
      press(null);
      // (A sweep has done its picking as it went.)
      if (swept !== null) return void (swept = null);
      // A press carried along your row: let go on the tile it's on.
      if (dropped) return;
      // (Let go over a tile that can't be played: nothing.)
      if (wasHolding && held === null) return;
      if (held !== null && e.isPrimary && (slid || (start && moved(e, start)))) {
        if (viewRef.current.mine.tiles[held]?.enabled) onTileRef.current(held, true);
        return;
      }
      const e3 = engine.current;
      // (A long press is a tap still if it was held on one of your tiles -
      // to read its waits.)
      if (!start || !e3 || !e.isPrimary || moved(e, start) || (e.timeStamp - start.at > 800 && held === null)) return;
      if (outside(e)) return;
      const p = at(e);
      // (Held on a tile, it's that one: pressed, it's lifted out from under
      // where the finger went down - near its edge, the finger's no longer
      // on it.)
      const i = held ?? e3.pickHand(p.x, p.y, root.clientWidth, root.clientHeight);
      if (i !== null) {
        if (viewRef.current.mine.tiles[i]?.enabled) onTileRef.current(i);
        return;
      }
      const pile = e3.pickPile(p.x, p.y, root.clientWidth, root.clientHeight);
      if (pile) onPileRef.current(pile[0] as GLSide, pile[1]);
    };
    const onCancel = () => {
      letSeen();
      down = null;
      swept = null;
      dropped = true;
      holding = false;
      press(null);
    };
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onCancel);
    return () => {
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onCancel);
    };
  }, [rootRef, handRef]);

  const cameraMoved = useRef(onCameraMove);
  cameraMoved.current = onCameraMove;
  // The free camera: a drag across the table circles it (side to side) and
  // lays it back or stands it up (up and down), the table following the
  // finger; a double tap puts the camera back where it started.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let drag: (CornerCamera & { x: number; y: number; moved: boolean }) | null = null;
    let lastTap = 0;
    let queued = 0;
    const letGo = () => {
      drag = null;
      root.classList.remove("is-dragging");
    };
    const redraw = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        draw.current(false);
      });
    };
    const onDown = (e: PointerEvent) => {
      if (!viewRef.current.corner || !e.isPrimary || offTable(e)) return;
      const p = pointerIn(root, e);
      drag = { ...camera.current, x: p.x, y: p.y, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || !e.isPrimary) return;
      // Let go outside the window: no pointerup ever came.
      if (e.pointerType === "mouse" && e.buttons === 0) return letGo();
      const p = pointerIn(root, e);
      const dx = p.x - drag.x;
      const dy = p.y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      if (!drag.moved) {
        root.classList.add("is-dragging");
        cameraMoved.current?.();
      }
      drag.moved = true;
      camera.current = { yaw: drag.yaw - dx * DRAG_YAW, tilt: Math.max(CORNER_TILT_MIN, Math.min(CORNER_TILT_MAX, drag.tilt - dy * DRAG_TILT)) };
      redraw();
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || !e.isPrimary) return;
      const tapped = !drag.moved;
      letGo();
      if (!tapped) return;
      if (e.timeStamp - lastTap < DOUBLE_TAP_MS) {
        lastTap = 0;
        camera.current = { yaw: CORNER_YAW, tilt: CORNER_TILT };
        redraw();
      } else lastTap = e.timeStamp;
    };
    const onCancel = letGo;
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onCancel);
    return () => {
      cancelAnimationFrame(queued);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onCancel);
    };
  }, [rootRef]);

  // A peek: a press on another seat's rack, and a slide along it.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let held: { rack: Rack; at: number; id: number } | null = null;
    const feltAt = (e: PointerEvent) => {
      const p = pointerIn(root, e);
      return engine.current?.feltPoint(p.x, p.y, root.clientWidth, root.clientHeight) ?? null;
    };
    // The tile of a rack nearest a point on the felt.
    const placeOn = (rack: Rack, p: { x: number; y: number }) => {
      const v = rack.axis === "x" ? p.x : p.y;
      return rack.centres.reduce((best, c, i) => (Math.abs(c - v) < Math.abs(rack.centres[best] - v) ? i : best), 0);
    };
    const letGo = () => {
      if (!held) return;
      held = null;
      delete root.dataset.peek;
      onPeekRef.current?.(null, 0);
    };
    const onDown = (e: PointerEvent) => {
      const e3 = engine.current;
      if (!e3 || !viewRef.current.peek || !e.isPrimary || offTable(e)) return;
      const q = pointerIn(root, e);
      if (e3.pickHand(q.x, q.y, root.clientWidth, root.clientHeight) !== null) return;
      const p = feltAt(e);
      // (On their standing tiles, or a concealed kong - not their other melds.)
      const inside = (b: { x0: number; y0: number; x1: number; y1: number }) => !!p && p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
      const rack = p && racks.current.find((r) => r.centres.length && (inside(r.hit) || kongs.current.some((k) => k.side === r.side && inside(k))));
      if (!p || !rack) return;
      held = { rack, at: placeOn(rack, p), id: e.pointerId };
      root.setPointerCapture(e.pointerId);
      root.dataset.peek = rack.side;
      onPeekRef.current?.(rack.side, held.at);
    };
    const onMove = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.id) return;
      // Let go outside the window: no pointerup ever came.
      if (e.pointerType === "mouse" && e.buttons === 0) return letGo();
      const p = feltAt(e);
      if (!p) return;
      const at = placeOn(held.rack, p);
      if (at === held.at) return;
      held.at = at;
      onPeekRef.current?.(held.rack.side, at);
    };
    const onEnd = (e: PointerEvent) => {
      if (held && e.pointerId === held.id) letGo();
    };
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onEnd);
    root.addEventListener("pointercancel", onEnd);
    return () => {
      letGo();
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onEnd);
      root.removeEventListener("pointercancel", onEnd);
    };
  }, [rootRef]);

  // Drawn again only when what's on the table changes.
  const shown = useRef("");
  useLayoutEffect(() => {
    const key = JSON.stringify(view);
    if (key === shown.current || !engine.current) return;
    shown.current = key;
    draw.current(false);
  });

  // Looking over a seat's shoulder at their hand: your table turned about
  // their rack (across's most of the way round), lower and nearer - their
  // hand standing facing you - every tile its true size (the racks a size
  // up, your row down onto the table; all else where it lies). Let go, it
  // all turns back. The felt's own CSS turn: the tiles follow it,
  // re-measured each frame.
  const lean = useRef<Lean>({ side: null, v: 0, from: 0, to: 0, at: 0, raf: 0, base: "", persp: 1100, hand0: null });
  useEffect(() => {
    const felt = feltRef.current;
    const stage = felt?.parentElement;
    if (!felt || !stage || view.corner) return;
    const p = view.peek;
    const side = p?.lean && p.side && p.tiles && !p.closing ? p.side : null;
    const L = lean.current;
    const to = side ? 1 : 0;
    if (to === L.to && (!side || side === L.side)) return;
    const tune = { angle: 60, across: 165, tilt: 24, scale: 1.1, up: 0.45, acrossUp: 0.2, lift: 0.12, pull: 0.8, far: 3.2, inMs: 440, outMs: 340, acrossSlow: 1.4, ...(import.meta.env.DEV ? (window as unknown as { __lean?: object }).__lean : {}) };
    if (L.v < 0.001) {
      // (Your table at rest: its turn, its depth of view, and where your row
      // is on it - kept there as the table turns.)
      felt.style.transform = "";
      stage.style.perspective = "";
      L.base = getComputedStyle(felt).transform;
      L.persp = parseFloat(getComputedStyle(stage).perspective) || 1100;
      L.hand0 = dims.current?.feltToHand ? Array.from(dims.current.feltToHand) : null;
    }
    if (side) L.side = side;
    L.from = L.v;
    L.to = to;
    L.at = performance.now();
    cancelAnimationFrame(L.raf);
    const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const place = () => {
      const rack = racks.current.find((r) => r.side === L.side);
      if (!rack || L.v < 0.001) {
        felt.style.transform = "";
        stage.style.perspective = "";
        return;
      }
      const W = felt.offsetWidth;
      const H = felt.offsetHeight;
      // (From the felt's transform origin, its bottom edge's middle.)
      const rx = (rack.box.x0 + rack.box.x1) / 2 - W / 2;
      const ry = (rack.axis === "x" ? (rack.box.y0 + rack.box.y1) / 2 : (rack.centres[0] + rack.centres[rack.centres.length - 1]) / 2) - H;
      const v = L.v;
      // (Only part way to the middle: a lean of the head toward them, not a seat change.)
      // (Across's held lower: the table turned round fills the screen below it.)
      const up = L.side === "top" ? tune.acrossUp : tune.up;
      const [tx, ty] = [rx + (0 - rx) * tune.pull * v, ry + (-up * H - ry) * tune.pull * v];
      // (Across: most of the way round, as if behind them - their hand facing you.)
      const a = (L.side === "left" ? -1 : 1) * (L.side === "top" ? tune.across : tune.angle) * v;
      const sc = 1 + (tune.scale - 1) * v;
      // (Seen from further off as it turns - a narrower view, nothing stretched
      // - lifted clear of your row, and laid back: your head lower.)
      stage.style.perspective = `${L.persp * (1 + (tune.far - 1) * v)}px`;
      felt.style.transform = `translateY(${-tune.lift * H * v}px) ${L.base} rotateX(${tune.tilt * v}deg) translate(${tx}px, ${ty}px) rotateZ(${a}deg) scale3d(${sc}, ${sc}, ${sc}) translate(${-rx}px, ${-ry}px)`;
    };
    // (Dev only: held part way, to look at.)
    const hold = (tune as { hold?: number }).hold;
    if (import.meta.env.DEV && typeof hold === "number" && L.to) {
      L.v = hold;
      place();
      draw.current(true);
      return;
    }
    // (Across's most of the way round: a little longer.)
    const slow = L.side === "top" ? tune.acrossSlow : 1;
    // (Reduced motion: turned at once.)
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const step = () => {
      const k = still ? 1 : Math.min(1, (performance.now() - L.at) / ((L.to ? tune.inMs : tune.outMs) * slow));
      L.v = L.from + (L.to - L.from) * ease(k);
      place();
      draw.current(true);
      if (k < 1) L.raf = requestAnimationFrame(step);
      else if (!L.to) L.side = null;
    };
    L.raf = requestAnimationFrame(step);
  }, [view, feltRef]);
  useEffect(() => () => cancelAnimationFrame(lean.current.raf), []);

  return (
    <>
      <canvas key={canvasKey} ref={canvasRef} className="play-gl" aria-hidden="true" />
      {failed && (
        <div role="alert" style={{ position: "absolute", inset: 0, zIndex: 2, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.6rem", padding: "0.9rem 1.2rem", borderRadius: "0.8rem", background: "rgba(14, 18, 16, 0.92)", border: "1px solid rgba(255, 209, 102, 0.85)", color: "#f4f7f5", textAlign: "center", pointerEvents: "auto" }}>
            <span>The table couldn't start</span>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setFailed(false);
                setCanvasKey((k) => k + 1);
                setTries((t) => t + 1);
              }}
            >
              再試 Try again
            </button>
          </div>
        </div>
      )}
    </>
  );
}
