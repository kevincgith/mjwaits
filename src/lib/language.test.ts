import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PLAY_MENU_WORDS } from "../i18n/playMenu";
import { PATTERN_FAMILIES } from "@mjwaits/shared/engine/taiCatalog";
import { RULES_WORDS } from "../i18n/rules";
import { SCORING_WORDS } from "../i18n/scoring";
import { SCAN_WORDS } from "../i18n/scan";
import { SCORING_HELP } from "../i18n/scoringHelp";
import { TAB_WORDS } from "../i18n/tabs";
import { SETTINGS_WORDS, STYLE_WORDS } from "../i18n/settings";
import { wordsIn, type Words } from "../i18n/words";
import { loadLanguage, saveLanguage } from "./language";

describe("the app's language", () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
    };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("starts as the phone's, then stays as chosen", () => {
    for (const d of ["zh-HK", "zh-Hant-TW", "zh", "yue-Hant-HK"]) expect(loadLanguage(d)).toBe("zh");
    for (const d of ["en-GB", "ja-JP", ""]) expect(loadLanguage(d)).toBe("en");
    saveLanguage("en");
    expect(loadLanguage("zh-HK")).toBe("en");
    saveLanguage("zh");
    expect(loadLanguage("en-GB")).toBe("zh");
  });

  it("gives a screen's words in one language, never the two together", () => {
    expect(wordsIn(SETTINGS_WORDS, "en").title).toBe("Settings");
    expect(wordsIn(SETTINGS_WORDS, "zh").title).toBe("設定");
    const all: Words[] = [SETTINGS_WORDS, STYLE_WORDS, PLAY_MENU_WORDS, SCORING_WORDS, TAB_WORDS, RULES_WORDS, SCAN_WORDS, ...SCORING_HELP, Object.fromEntries(PATTERN_FAMILIES.map((f) => [f.id, f]))];
    // (Mahjong's own terms stay in Chinese in both.)
    for (const w of all.flatMap((l) => Object.values(wordsIn(l, "en")))) expect(w.replace(/叮|立直|大雞|大鴨|詐胡|明槓|暗槓|上|碰/g, "")).not.toMatch(/[\u4e00-\u9fff]/);
    for (const w of all.flatMap((l) => Object.values(wordsIn(l, "zh")))) expect(w.replace("{n}", "")).not.toMatch(/[A-Za-z]/);
  });
});
