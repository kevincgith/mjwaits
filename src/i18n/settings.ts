// The Settings page (SettingsSheet.tsx), and its place in the More menu.
import type { MjStyle } from "@mjwaits/shared/engine/styles/index";
import type { Words } from "./words";

export const SETTINGS_WORDS = {
  title: { en: "Settings", zh: "設定" },
  close: { en: "Close", zh: "關閉" },
  language: { en: "Language", zh: "語言" },
  style: { en: "Mahjong style", zh: "玩法" },
  styleNote: { en: "For the whole app. You can still change it when you start a game.", zh: "預設玩法，開局時可再選擇。" },
  look: { en: "Look", zh: "外觀" },
  tileStyle: { en: "Tile style", zh: "牌面款式" },
  tileArt: { en: "Pictures", zh: "圖案" },
  tileUnicode: { en: "Symbols", zh: "符號" },
  about: { en: "About", zh: "關於" },
  credits: { en: "Credits", zh: "鳴謝" },
} satisfies Words;

// The styles, by the names this page gives them.
export const STYLE_WORDS = {
  hktw: { en: "HKTW", zh: "港式台牌" },
  hk: { en: "Hong Kong", zh: "香港牌" },
  jp: { en: "Japanese", zh: "立直麻雀" },
} satisfies Record<MjStyle, Words[string]>;
