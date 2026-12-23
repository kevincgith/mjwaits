// Words in both languages. A screen keeps its own list (settings.ts…), every
// entry with both - so none can be left untranslated - and reads them with
// useWords, in the language that's on.
import { createContext, useContext, useMemo } from "react";
import type { Language } from "../lib/language";

export type Words = Record<string, Record<Language, string>>;

export const LanguageContext = createContext<Language>("en");

export function wordsIn<W extends Words>(words: W, language: Language): Record<keyof W, string> {
  return Object.fromEntries(Object.entries(words).map(([k, w]) => [k, w[language]])) as Record<keyof W, string>;
}

export function useWords<W extends Words>(words: W): Record<keyof W, string> {
  const language = useContext(LanguageContext);
  return useMemo(() => wordsIn(words, language), [words, language]);
}
