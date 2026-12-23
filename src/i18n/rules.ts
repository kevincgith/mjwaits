// The 番數規則 sheet (TaiRulesSheet.tsx): its header, saved sets, search,
// changes list, bottom buttons and rows so far (not yet a row's details).
import type { Words } from "./words";

export const RULES_WORDS = {
  title: { en: "Rules", zh: "番數規則" },
  // The built-in set's name on screen (HOUSE_RULES_NAME is the stored one).
  houseRules: { en: "House rules", zh: "港式台牌規則" },
  ruleSet: { en: "Rule set", zh: "已存規則" },
  inUse: { en: "In use: {n}", zh: "使用中：{n}" },
  inUseTag: { en: "in use", zh: "使用中" },
  new: { en: "New", zh: "新增" },
  duplicate: { en: "Duplicate", zh: "複製" },
  delete: { en: "Delete", zh: "刪除" },
  share: { en: "Share & files…", zh: "分享…" },
  shareLink: { en: "Share", zh: "分享" },
  thisHand: { en: "This hand", zh: "此牌" },
  farn: { en: "farn", zh: "番" },
  search: { en: "Search patterns", zh: "搜尋番種" },
  changed: { en: "Changed", zh: "已修改" },
  resetAll: { en: "Reset all", zh: "全部重設" },
  save: { en: "Save", zh: "儲存" },
  saveAndUse: { en: "Save & use", zh: "儲存並使用" },
  saveToSwitch: { en: "Save to switch", zh: "儲存後轉用" },
  // A new set's starting name.
  myRules: { en: "My rules", zh: "自訂規則" },
  changes: { en: "Changed rules", zh: "已修改項目" },
  noChanges: { en: "Nothing changed", zh: "未有修改" },
  undo: { en: "Undo", zh: "還原" },
  keepEditing: { en: "Keep editing", zh: "繼續修改" },
  discard: { en: "Discard changes", zh: "不儲存" },
  unsaved: { en: "These changes aren't saved yet. Keep editing to save them, or discard them.", zh: "修改尚未儲存。" },
  copyMade: { en: "Editing a copy of the house rules - it's saved as a new set.", zh: "已建立副本，原有規則不變。" },
  onlyHighest: { en: "Highest only", zh: "只計最高一項" },
  everyTier: { en: "All add up", zh: "全部疊加" },
  // A pattern's other names.
  aka: { en: "aka {n}", zh: "又稱{n}" },
  // An opened pattern's details.
  cancels: { en: "Cancels these", zh: "不再計算以下番種" },
  cancelledBy: { en: "Cancelled by", zh: "有以下番種時不計" },
  none: { en: "None", zh: "沒有" },
  add: { en: "+ Add", zh: "＋ 加入" },
  oftenTogether: { en: "Often together", zh: "常見組合" },
  allOthers: { en: "All others", zh: "其他番種" },
  resetOne: { en: "Reset {n}", zh: "還原{n}" },
  // Its example hand.
  onlyWait: { en: "Only wait", zh: "只聽" },
  waits: { en: "Waits", zh: "聽" },
  worth: { en: "{n} farn", zh: "此例計 {n} 番" },
} satisfies Words;
