// The Scoring tab's "How to use" sheet (the ? on the Add tiles header): its
// taps and long-presses - several of them nothing on screen can show.
import type { Words } from "./words";

const TAP = { en: "Tap", zh: "按" };
const LONG_PRESS = { en: "Long-press", zh: "長按" };

/** One line: what you do, where, and what happens. */
export const SCORING_HELP = [
  {
    gesture: TAP,
    where: { en: "a tile to add", zh: "選牌區的牌" },
    does: { en: "Add it to your hand, or start the 上 / 碰 / 明槓 / 暗槓 you've picked", zh: "加入手牌；如已選上、碰、明槓或暗槓，則由該牌組成" },
  },
  {
    gesture: LONG_PRESS,
    where: { en: "a tile to add", zh: "選牌區的牌" },
    does: { en: "Add it as the winning tile, or as a 暗槓 when 明槓 is picked", zh: "加入並設為食胡的牌；如已選明槓，則組成暗槓" },
  },
  { gesture: TAP, where: { en: "a tile in your hand", zh: "已加入的牌" }, does: { en: "Remove it", zh: "移除" } },
  { gesture: LONG_PRESS, where: { en: "a concealed tile", zh: "手牌中的牌" }, does: { en: "Choose the winning tile", zh: "選擇食胡的牌" } },
  { gesture: LONG_PRESS, where: { en: "a declared kong", zh: "門前的槓" }, does: { en: "Switch 明槓 / 暗槓", zh: "轉換明槓、暗槓" } },
  { gesture: TAP, where: { en: "an empty part of Declared or Concealed", zh: "門前或手牌的空位" }, does: { en: "Add tiles there", zh: "將牌加入該處" } },
  { gesture: LONG_PRESS, where: { en: "an empty part of Declared or Concealed", zh: "門前或手牌的空位" }, does: { en: "Clear Declared or Concealed", zh: "清除門前或手牌" } },
  { gesture: TAP, where: { en: "⌫", zh: "⌫" }, does: { en: "Undo the last tile or meld", zh: "移除最後加入的牌或牌組" } },
  { gesture: LONG_PRESS, where: { en: "⌫", zh: "⌫" }, does: { en: "Clear the outlined box", zh: "清除有外框的一欄" } },
  { gesture: { en: "Tap twice", zh: "按兩次" }, where: { en: "Reset / Clear", zh: "重設 / 清除" }, does: { en: "Tap once, then again to confirm", zh: "先按一次，再按一次確定" } },
] satisfies Words[];
