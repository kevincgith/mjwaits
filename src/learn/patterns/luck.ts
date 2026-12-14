// 入門 偶然役: the win-condition 役 - here 嶺上開花, played: a closed kong
// whose replacement tile completes the hand.
import type { Lesson } from "../coach";
import type { Rig } from "../rig";

const rig: Rig = {
  // 8萬 ×3, 123筒, 456索, 78索 (waits 6/9索), 99萬 - no 役 of its own: a 1 and 9s rule out 斷么九, the 8萬 kong rules out 平和.
  hands: { 0: "888m123t456b78b99m" },
  // Your 北; 南 南, 西 西, 北 發 (honours: nothing to call); you draw the 4th 8萬.
  stream: ["4z", "2z", "3z", "6z", "8m"],
  // 4萬 → dora 5萬; the kong's 2萬 → 3萬: neither in your hand.
  dora: ["4m", "2m"],
  rinshan: ["6b"],
};

export const luckLesson: Lesson = {
  id: "luck",
  zh: "偶然役",
  en: "Lucky wins",
  blurb: {
    all: "役 from how you win: a kong's replacement, the last tile, a robbed kong",
    hk: "槓上開花, 海底撈月, 搶槓 as you know, plus 河底撈魚 - 1飜 each here, and each a 役",
    hktw: "槓摸, 海底撈月, 河底撈魚, 搶槓 as you know - 1飜 each here, and each a 役",
  },
  rig,
  steps: [
    {
      at: "myTurn",
      title: "嶺上開花",
      text: {
        all: "Some 役 come from how you win. 嶺上開花: win on a kong's replacement tile. Tap your three 8萬.",
        hk: "槓上開花 is 嶺上開花 here: win on a kong's replacement. Tap your three 8萬.",
        hktw: "Your 槓摸 is 嶺上開花 here: win on a kong's replacement. Tap your three 8萬.",
      },
      more: {
        all: "These 役 need no shape at all - just the moment you win. 嶺上開花, 海底撈月, 河底撈魚 and 搶槓 are 1飜 each, open or closed, so each alone lets a hand with no other 役 win.",
        hk: "港式 has all but 河底撈魚 (a win off the last discard). Here they're 1飜 each, open or closed - and since each is a 役, it alone lets a hand with no other 役 win.",
        hktw: "Same idea as 港台. 1飜 each, open or closed - and since each is a 役, it alone lets a hand with no other 役 win.",
      },
      act: { kind: "pick", on: "hand", tiles: "8m", count: 3, right: "Three 8萬 - one more and it's a kong, with a tile from the back of the wall.", wrong: "Not that one - find the 8萬." },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "One tile off: 6索 or 9索 to 78索. Throw the 北.",
      more: "No 斷么九 (the 1筒, the 9萬), no 役牌, no 立直: off a plain discard this hand can't win. 自摸 can (門前清自摸) - or a luck 役.",
      act: { kind: "discard", tiles: "4z", why: "Throw the 北 - it fits nothing." },
    },
    {
      at: "myTurn",
      title: "暗槓",
      light: "8m",
      text: "The fourth 8萬. Tap 槓 - a replacement comes off the back of the wall.",
      more: "A closed kong (暗槓) keeps your hand closed. It's still one set, but of four tiles - so you draw a replacement from the back of the wall to keep your count.",
      act: { kind: "concealedKong", why: "Make the kong - tap 槓." },
    },
    {
      at: "myWin",
      show: { dora: true },
      text: "A new dora indicator (ringed) - 2萬, so 3萬: none for you. The replacement 6索 wins! Tap 自摸.",
      more: "In 日麻 a closed kong turns its dora indicator at once. Your hand: 123筒 456索 678索 99萬, and the 8萬 kong.",
      act: { kind: "selfDraw", why: "Tap 自摸 - the replacement wins." },
    },
    {
      at: "over",
      title: "The card",
      show: { lines: ["rinshan", "menzen-tsumo", "fu"] },
      text: "嶺上開花 1 + 門前清自摸 1: 2飜 40符 as dealer, 1300 from each - 3900.",
      more: "The closed kong of 8萬 is 16符 - with the base 20 and 2 for 自摸, 38, rounded up to 40. Open, the hand would still win: 嶺上開花 counts open too.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "You wait on 5筒. 南 adds a 5筒 to their 碰 of 5筒, making a kong. You win on it - with which 役?",
      more: "搶槓: rob a tile someone adds to their 碰 - a win off it, as if thrown. 1飜, open or closed.",
      act: {
        kind: "quiz",
        options: [
          { label: "搶槓", right: true, why: { all: "Right - you rob their kong: 1飜.", hk: "Right - 搶槓, as in 港式: 1飜 here." } },
          { label: "嶺上開花", why: "No - that's the kong maker's own replacement tile." },
          { label: "河底撈魚", why: "No - that's a win off the hand's last discard." },
        ],
      },
    },
    {
      at: "over",
      title: "Quick check",
      text: "You 立直; your next draw, no calls between, wins - and it's the wall's last tile. Which 役 score?",
      more: "一發, from the last lesson: a win within one go-round of your 立直, no call by anyone between. 海底撈月: 自摸 on the wall's last tile. 河底撈魚: a win off the last discard.",
      act: {
        kind: "quiz",
        options: [
          { label: "立直 一發 門前清自摸 海底撈月", right: true, why: "Right - 4飜 of 役, two of them luck: 一發 and 海底撈月." },
          { label: "立直 一發 門前清自摸 河底撈魚", why: "No - 河底撈魚 is a win off the last discard; 自摸 on the last tile is 海底撈月." },
          { label: "立直 門前清自摸 海底撈月", why: "No - your next draw with no call between: 一發 too." },
        ],
      },
    },
    {
      at: "over",
      text: {
        all: "Luck 役: 嶺上開花, 海底撈月, 河底撈魚, 搶槓, 一發 - 1飜 each. Next: 役滿.",
        hk: "嶺上開花 (your 槓上開花), 海底撈月, 搶槓 - plus 河底撈魚 and 一發: 1飜 each. Next: 役滿.",
        hktw: "嶺上開花 (your 槓摸), 海底撈月, 河底撈魚, 搶槓 - plus 一發: 1飜 each. Next: 役滿.",
        both: "嶺上開花 (your 槓上開花), 海底撈月, 河底撈魚, 搶槓 - plus 一發: 1飜 each. Next: 役滿.",
      },
      act: { kind: "finish" },
    },
  ],
};
