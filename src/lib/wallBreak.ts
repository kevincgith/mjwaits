// The Dice tab's wall break (see App's DicePanel): where the dice total opens the wall.

// The built wall, playing with bonus tiles: 18 stacks a side (144 tiles); without, 17.
export const WALL_STACKS_PER_SIDE = 18;

export type WallSide = "top" | "right" | "bottom" | "left";

export const WALL_SIDE_LABEL: Record<WallSide, string> = {
  top: "top",
  right: "right",
  bottom: "bottom",
  left: "left",
};

// Where the dice sum breaks the wall. The seat is (sum mod 4) counted round from
// the roller; then `sum` stacks are counted clockwise along that side, so the
// side is split sum | (18 - sum). Each bar renders its stacks in clockwise order
// (see the flex-direction per side in the CSS), so `gapAfter` is simply how many
// stacks precede the gap.
// (`counted` is the wall the count starts on; a count that reaches its end -
// 18 on HKTW's 18, 17 or 18 on a 17-stack wall - breaks the next wall clockwise.)
export type WallBreak = { side: WallSide; n: number; gapAfter: number; counted: WallSide };

const NEXT_CLOCKWISE: Record<WallSide, WallSide> = { top: "right", right: "bottom", bottom: "left", left: "top" };
// Where each wall's first clockwise stack is (see diceScenes' WALL_SIDES).
export const WALL_START: Record<WallSide, string> = { top: "left-hand", right: "top", bottom: "right-hand", left: "bottom" };

export function wallBreak(total: number | null, stacks = WALL_STACKS_PER_SIDE): WallBreak | null {
  // (Three dice make 18 at most.)
  if (total == null || total < 2 || total > 18 || total > stacks + 1) return null;
  const mod = total % 4;
  const counted: WallSide = mod === 3 ? "top" : mod === 0 ? "left" : mod === 1 ? "bottom" : "right";
  // 18 counts the whole right wall and lands exactly on the bottom-right corner,
  // so the break is drawn on the bottom side, hard against the right wall (before
  // its first clockwise stack) - and any count past a wall's end runs on into the next.
  if (total >= stacks) return { side: NEXT_CLOCKWISE[counted], n: total, gapAfter: total - stacks, counted };
  return { side: counted, n: total, gapAfter: total, counted };
}
