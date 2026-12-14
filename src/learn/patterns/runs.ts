// 入門 順子役: the run patterns - 三色同順 played to a win (立直, 門前清自摸,
// 平和, 三色: 滿貫), its 2索/5索 wait where only one end makes it, and
// quizzes on 一氣通貫 and 一盃口. Seats and the stream as in ../lessons.ts.

import type { Lesson } from "../coach";

export const runsLesson: Lesson = {
  id: "runs",
  zh: "順子役",
  en: "Run patterns",
  blurb: {
    all: "三色同順, 一氣通貫, 一盃口: 役 made of runs",
    hk: "Run 役 港式 doesn't pay: 三色同順, 一氣通貫, 一盃口",
    hktw: "三相逢, 清龍 and 般高 - 日麻's way: 三色, 一氣, 一盃口",
    both: "港台's 三相逢, 清龍, 般高 - 日麻's 三色, 一氣, 一盃口",
  },
  rig: {
    hands: { 0: "345m789m345t99t3b7z" },
    // Your 14th is the 4索 - throw the 白; 南 東, 西 西, 北 8索; you draw the 北 and 立直 with it;
    // 南 1筒, 西 9索, 北 發; your 7索 goes out (一發 gone); 南 南, 西 1萬, 北 8筒; you draw 5索.
    stream: ["4b", "1z", "3z", "8b", "4z", "1t", "9b", "6z", "7b", "2z", "1m", "8t", "5b"],
    // (Indicator 南 makes 西 the dora, 裏 發 makes 中 - neither in your hand: the card is the pattern's.)
    dora: ["2z"],
    ura: ["6z"],
  },
  steps: [
    {
      title: "三色同順",
      text: {
        all: "三色同順: the same run in 萬, 筒 and 索 - 2 飜. Tap the 3 in each suit.",
        hk: "港式 pays nothing for it; here it's 2 飜 - 三色同順, the same run in all three suits. Tap the 3 in each suit.",
        both: "港台's 三相逢 (港式 pays nothing) is 日麻's 三色同順 - 2 飜. Tap the 3 in each suit.",
        hktw: "港台's 三相逢 is 日麻's 三色同順 - 2 飜. Tap the 3 in each suit.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "3m3t3b",
        count: 3,
        right: "345萬, 345筒 - and 34索 with the 4索 you drew: one tile short of 三色.",
        wrong: "Not that one - find a 3 in each suit.",
      },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the 白: you wait on 2索 or 5索.",
      more: "All runs, a plain 99筒 pair, a wait open at both ends: 平和 too.",
      act: { kind: "discard", tiles: "7z", why: "Throw the 白 - it fits nothing." },
    },
    {
      title: "Quick check",
      text: "Both win. Which one makes 三色?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "2b", why: "No - 234索 isn't 345: no 三色, 2 飜 less." },
          { tiles: "5b", right: true, why: "Right - 345 in all three suits." },
        ],
      },
    },
    {
      at: "myTurn",
      title: "門前 Closed",
      text: "Keep it closed: tap 立直, then the 北.",
      more: {
        all: "三色 counts open too, but 1 飜, not 2 (食下). 一氣通貫 the same; 一盃口 needs a closed hand. 立直 needs one anyway.",
        hktw: "Like 港台's 明/暗 - open, 三色 drops to 1 飜 (食下). 一氣通貫 the same; 一盃口 needs a closed hand - no 明般高 here. 立直 needs one anyway.",
      },
      act: { kind: "riichi", tiles: "4z", why: "Tap 立直, then the 北." },
    },
    {
      at: "myWin",
      light: "345m345t345b",
      text: "5索: 345 in all three suits. Tap 自摸.",
      act: { kind: "selfDraw", why: "That's 三色 - tap 自摸." },
    },
    {
      at: "over",
      show: { lines: ["riichi", "menzen-tsumo", "pinfu", "sanshoku"] },
      text: "立直, 門前清自摸, 平和 and 三色 (lit): 5 飜, 滿貫 - 4000 from each.",
      more: "On 2索 it'd be 3 飜 20 符: 1300 each. 三色's 2 飜 made it a 滿貫 - and your stick comes back.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "一氣通貫",
      text: { all: "一氣通貫: 123, 456, 789 in one suit. Which is it?", hktw: "一氣通貫 is 港台's 清龍. Which is it?" },
      act: {
        kind: "quiz",
        options: [
          { tiles: "123m456t789b", why: "No - three suits. 一氣 is one suit, 1 to 9." },
          { tiles: "123456789t", right: true, why: "Right - 1 to 9 in one suit: 2 飜 closed, 1 open." },
          { tiles: "123789t", why: "No - it needs the 456 too." },
        ],
      },
    },
    {
      at: "over",
      title: "一盃口",
      text: { all: "一盃口: two of the same run, one suit. Which is it?", hktw: "一盃口 is 港台's 暗般高 - closed only. Which is it?" },
      act: {
        kind: "quiz",
        options: [
          { tiles: "234m234t", why: "No - two suits. That's the start of 三色." },
          { tiles: "234567b", why: "No - two runs, but not the same." },
          { tiles: "234234b", right: true, why: "Right - twice 234索: 1 飜, closed hands only." },
        ],
      },
    },
    {
      at: "over",
      text: "Runs make 役: 三色同順, 一氣通貫, 一盃口. Next: 帶么.",
      more: "Open, 三色 and 一氣 drop a 飜 (食下); 一盃口 goes. Twice 一盃口 is 二盃口, 3 飜.",
      act: { kind: "finish" },
    },
  ],
};
