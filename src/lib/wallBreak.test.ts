import { describe, expect, it } from "vitest";
import { wallBreak } from "./wallBreak";

describe("the Dice tab's wall break", () => {
  it("HKTW's 18 stacks: as before - 18 opens the bottom wall at the right-hand corner", () => {
    expect(wallBreak(18)).toEqual({ side: "bottom", n: 18, gapAfter: 0, counted: "right" });
    expect(wallBreak(7)).toEqual({ side: "top", n: 7, gapAfter: 7, counted: "top" });
    expect(wallBreak(19)).toBeNull();
  });

  it("a 17-stack wall: 17 runs off the bottom wall's end onto the left wall, 18 off the right wall one stack into the bottom", () => {
    expect(wallBreak(17, 17)).toEqual({ side: "left", n: 17, gapAfter: 0, counted: "bottom" });
    expect(wallBreak(18, 17)).toEqual({ side: "bottom", n: 18, gapAfter: 1, counted: "right" });
    // (Two dice: 2..12, all inside a wall.)
    expect(wallBreak(2, 17)).toEqual({ side: "right", n: 2, gapAfter: 2, counted: "right" });
    expect(wallBreak(12, 17)).toEqual({ side: "left", n: 12, gapAfter: 12, counted: "left" });
  });
});
