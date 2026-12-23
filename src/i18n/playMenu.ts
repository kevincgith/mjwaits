// Play's in-game menu (PlayPanel.tsx), offline and online.
import type { Words } from "./words";

export const PLAY_MENU_WORDS = {
  on: { en: "On", zh: "開" },
  off: { en: "Off", zh: "關" },
  hints: { en: "Hints", zh: "提示" },
  oneTap: { en: "One-tap discard", zh: "一按出牌" },
  waits: { en: "Waits", zh: "聽牌提示" },
  sort: { en: "Sort order", zh: "排序" },
  seen: { en: "Seen copies", zh: "已見張數" },
  dingMarks: { en: "叮 marks", zh: "叮牌標示" },
  riichiMarks: { en: "立直 marks", zh: "立直標示" }, // (日麻's 叮)
  marksCompact: { en: "Compact", zh: "同行" },
  marksRow: { en: "New row", zh: "換行" },
  record: { en: "Your record", zh: "我的紀錄" },
} satisfies Words;
