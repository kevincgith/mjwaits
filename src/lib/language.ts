// The app's language, set on the Settings page and kept per browser; till
// it's chosen, the phone's own. (It's being added a screen at a time: the
// screens not done yet read the same in both.)
//
// A screen's words live together in src/i18n/, each with its English and
// its 中文 (see words.ts); mahjong's own terms (自摸, 碰…) stay in Chinese in both.

export type Language = "en" | "zh";

// Each by its own name, whichever's on.
export const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "zh", label: "中文" },
];

export const LANGUAGE_KEY = "mjwaits.language";

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode / full: the choice just doesn't stick.
  }
};

/** The language to show: as chosen, else the phone's own. */
export function loadLanguage(device: string = typeof navigator === "undefined" ? "" : navigator.language): Language {
  const saved = read(LANGUAGE_KEY);
  if (saved === "en" || saved === "zh") return saved;
  return /^(zh|yue)\b/i.test(device) ? "zh" : "en";
}

export const saveLanguage = (language: Language): void => write(LANGUAGE_KEY, language);
