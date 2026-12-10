import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { enabledStyles, loadAppStyle, saveAppStyle, showStyle } from "./appStyle";

describe("the styles shown (the developer sheet's Style switches)", () => {
  let mem: Map<string, string>;
  beforeEach(() => {
    mem = new Map();
    (globalThis as { window?: unknown }).window = {
      location: { search: "" },
      localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) },
    };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("shows HKTW alone until a style is switched on", () => {
    expect(enabledStyles("")).toEqual(["hktw"]);
  });

  it("switches HK on and off, keeping HKTW", () => {
    expect(showStyle("hk", true)).toEqual(["hktw", "hk"]);
    expect(enabledStyles("")).toEqual(["hktw", "hk"]);
    expect(showStyle("hk", false)).toEqual(["hktw"]);
    expect(showStyle("hktw", false)).toEqual(["hktw"]);
  });

  it("agrees with ?styles= links", () => {
    expect(enabledStyles("?styles=hk")).toEqual(["hktw", "hk"]);
    expect(showStyle("hk", false)).toEqual(["hktw"]);
    expect(enabledStyles("?styles=hk")).toEqual(["hktw", "hk"]);
    expect(enabledStyles("?styles=off")).toEqual(["hktw"]);
  });

  it("drops the tools' style back to HKTW once its style is hidden", () => {
    showStyle("hk", true);
    saveAppStyle("hk");
    expect(loadAppStyle(enabledStyles(""))).toBe("hk");
    showStyle("hk", false);
    expect(loadAppStyle(enabledStyles(""))).toBe("hktw");
  });
});
