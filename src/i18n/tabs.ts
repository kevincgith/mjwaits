// The tab bar (App.tsx): each section's name, and the phone's More button.
import type { Words } from "./words";

export const TAB_WORDS = {
  scoring: { en: "Scoring", zh: "計番" },
  scores: { en: "Ledger", zh: "記分簿" },
  play: { en: "Play", zh: "開枱" },
  calculator: { en: "Waits", zh: "聽牌" },
  trainer: { en: "Drills", zh: "訓練" },
  dice: { en: "Dice", zh: "擲骰" },
  more: { en: "More", zh: "更多" },
} satisfies Words;
