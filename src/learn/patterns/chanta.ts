// 入門 帶么: 混全帶么九 and 純全帶么九 - every set and the pair holds a 1, a 9
// or (混全 only) an honour. You're dealer (東, 東 round). Throw the 5萬 that
// breaks it, then the lone 北 with 立直, and draw the 3筒 for 123筒:
// 立直 + 門前清自摸 + 純全 3 = 5 飜, a dealer 滿貫 - 4000 from each.

import type { Lesson } from "../coach";

export const chantaLesson: Lesson = {
  id: "chanta",
  zh: "帶么",
  en: "Outside hand",
  blurb: {
    all: "混全帶么九 and 純全帶么九: a 1, 9 or honour in every set",
    hk: "A 役 港式 doesn't have: a 1, 9 or honour in every set",
    hktw: "港台's 混帶么 and 全帶么 - here a call costs a 飜",
    both: "港台's 混帶么 and 全帶么 (港式 pays nothing) - a call costs a 飜",
  },
  rig: {
    hands: { 0: "123m789m12t789b9t5m" },
    // Your 14th is the 北 - throw the 5萬; 南 東, 西 西, 北 白; you draw 9筒 and 立直 with the 北;
    // 南 南, 西 中, 北 6萬; your 4索 goes out (一發 gone); 南 5筒, 西 6索, 北 東; you draw 3筒.
    stream: ["4z", "1z", "3z", "7z", "9t", "2z", "5z", "6m", "4b", "5t", "6b", "1z", "3t"],
    // (Indicator 南 makes 西 the dora, 裏 發 makes 中 - neither in your hand: the card is the pattern's.)
    dora: ["2z"],
    ura: ["6z"],
  },
  steps: [
    {
      title: "帶么 In every set",
      text: {
        all: "混全帶么九: every set and the pair holds a 1, a 9 or an honour. Tap the tile that breaks it.",
        hk: "New to 港式: every set and the pair must hold a 1, a 9 or an honour. Tap the tile that breaks it.",
        hktw: "港台's 混帶么 is 日麻's 混全帶么九: every set and the pair holds a 1, a 9 or an honour. Tap the tile that breaks it.",
        both: "港台's 混帶么 is 日麻's 混全帶么九: every set and the pair holds a 1, a 9 or an honour. Tap the tile that breaks it.",
      },
      more: {
        all: "Runs count if they touch an end: 123 or 789. A 456 can't. 混全帶么九 (with honours) is 2 飜 closed, 1 open; 純全帶么九 (no honours) 3 closed, 2 open.",
        hk: "港式 pays nothing for it. Don't mix it up with 港式's 混么九 - all 1s, 9s and honours, no runs: in 日麻 that's 混老頭. Here runs count if they hold a 1 or 9 (123, 789). 混全帶么九 is 2 飜 closed, 1 open; 純全帶么九, no honours, 3 closed, 2 open.",
        hktw: "The same shapes as 港台's 混帶么 and 全帶么 (日麻's 純全帶么九). Here they're counted in 飜: 混全 2 closed, 1 open; 純全 3 closed, 2 open - a call drops one (食下).",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "5m",
        count: 1,
        right: "5萬: no set holding a 5 can reach a 1 or a 9. Everything else touches an end.",
        wrong: "That one fits - 1s, 9s, 123, 789 and honours all touch an end. Find the middle tile.",
      },
    },
    {
      at: "myTurn",
      text: "Throw the 5萬: then every tile can sit in a set with a 1, 9 or honour.",
      act: { kind: "discard", tiles: "5m", why: "Throw the 5萬 - it's the one that breaks it." },
    },
    {
      title: "Quick check",
      text: "Which hand is 純全帶么九 - terminals in every set, no honours?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "123m789m111z789b99t", why: "No - the 東 triplet is an honour: that's 混全帶么九, 2 飜." },
          { tiles: "123m789m123t789b99t", right: true, why: "Right - a 1 or 9 in every set, no honours: 純全, 3 飜 closed." },
          { tiles: "123m789m456t789b99t", why: "No - 456筒 has no 1 or 9: neither." },
        ],
      },
    },
    {
      at: "myTurn",
      title: "門前 Closed",
      show: { waits: true },
      text: "9筒 makes your pair. The lone 北 is no set: tap 立直, then the 北. You wait on 3筒.",
      more: {
        all: "With the 北 gone there's no honour left: 純全, a 飜 more than 混全. Open, both drop a 飜 (食下) - so stay closed.",
        hk: "With the 北 gone there's no honour left: 純全, a 飜 more than 混全. Open, both drop a 飜 (食下) - 港式 has nothing like that.",
        hktw: "With the 北 gone there's no honour left: 純全, a 飜 more than 混全. Open, both drop a 飜 (食下).",
      },
      act: { kind: "riichi", tiles: "4z", why: "Tap 立直, then the 北." },
    },
    {
      at: "myWin",
      light: "123t",
      text: "3筒: 123筒. Every set holds a 1 or a 9, and no honours. Tap 自摸.",
      act: { kind: "selfDraw", why: "That's your win - tap 自摸." },
    },
    {
      at: "over",
      show: { lines: ["riichi", "menzen-tsumo", "junchan"] },
      text: "立直 1 + 自摸 1 + 純全帶么九 3 = 5 飜: a dealer 滿貫, 4000 from each.",
      more: "Had the 北 been your pair instead of 99筒, it'd be 混全, 2 飜: 4 in all - 3900 each, short of 滿貫. Your 立直 stick comes back with the win.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Open hands",
      text: "混全 and 純全: do they still count after a 碰 or 上?",
      act: {
        kind: "quiz",
        options: [
          { label: "Both, a 飜 less", right: true, why: "Right - 混全 1 飜 open, 純全 2: 食下, like 三色 and 一氣." },
          { label: "Both, the same 飜", why: "No - a call costs each a 飜: 混全 1 open, 純全 2 (食下)." },
          { label: "Neither", why: "No - unlike 立直 or 平和, they count open too, a 飜 less." },
        ],
      },
    },
    {
      at: "over",
      text: "A 1, 9 or honour in every set and the pair: 帶么. Next: 刻子役.",
      act: { kind: "finish" },
    },
  ],
};
