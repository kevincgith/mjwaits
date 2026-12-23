import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadAppStyle, loadPlayStyle, saveAppStyle, savePlayStyle } from "./appStyle";

describe("the app's style (the Settings page's pick)", () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) },
    };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("is HKTW till one's picked, and Play keeps the saved game's", () => {
    expect(loadAppStyle()).toBe("hktw");
    expect(loadPlayStyle()).toBe("hktw");
    expect(loadPlayStyle("hk")).toBe("hk");
  });

  it("starts a new game as it too, whatever the last game was", () => {
    saveAppStyle("jp");
    expect(loadAppStyle()).toBe("jp");
    expect(loadPlayStyle("hktw")).toBe("jp");
    saveAppStyle("hktw");
    expect(loadPlayStyle("hk")).toBe("hktw");
  });

  it("isn't changed by a pick for one game", () => {
    saveAppStyle("hk");
    savePlayStyle("jp");
    expect(loadPlayStyle()).toBe("jp");
    expect(loadAppStyle()).toBe("hk");
  });
});
