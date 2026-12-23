// Scanning a photo (HandScanner in App.tsx), so far: its progress, the
// review's verdict and buttons, and the line after it.
import type { Words } from "./words";

export const SCAN_WORDS = {
  loading: { en: "Loading…", zh: "載入中…" },
  scanning: { en: "Scanning…", zh: "掃描中…" },
  checking: { en: "Checking…", zh: "核對中…" },
  win: { en: "✓ Win", zh: "✓ 食胡" },
  notWin: { en: "Not a win", zh: "未能食胡" },
  whichWon: { en: "Which tile won? Long-press it", zh: "長按選擇食胡的牌" },
  wrongTile: { en: "Wrong tile? Long-press another", zh: "選錯了？長按另一張牌" },
  crop: { en: "Crop", zh: "裁剪" },
  use: { en: "Use this hand", zh: "使用此牌" },
  done: { en: "Scan done", zh: "掃描完成" },
  edit: { en: "Edit", zh: "修改" },
} satisfies Words;
