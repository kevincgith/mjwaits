// 入門 清一色: the big ordinary 役, closed, with 一氣通貫 on top.
// You're dealer (東, 東 round). Shed the 白 and 8筒, draw 8萬 and
// 7萬 into 1-9 萬 plus 2223萬 (six waits: 1 3 4 6 7 9), 立直, and 自摸 the 4萬
// a turn later (no 一發): 立直 1 + 門前清自摸 1 + 平和 1 + 清一色 6 + 一氣通貫 2 =
// 11 飜, a dealer 三倍滿 - 12000 from each.

import type { Lesson } from "../coach";

export const chinitsuLesson: Lesson = {
  id: "chinitsu",
  zh: "清一色",
  en: "Full flush",
  blurb: {
    all: "清一色 closed with 一氣通貫: one suit, many waits, a 三倍滿",
    hk: "清一色 as in 港式 - 6 飜 closed here, and its famous waits",
    hktw: "清一色 as in 港台 - 6 飜 closed here, and its famous waits",
  },
  rig: {
    hands: { 0: "1234569m2223m7z8t" },
    // Your 14th is 8萬 (throw 白 or 8筒); 南 1筒, 西 9索, 北 南; you draw 7萬 and 立直 with the other;
    // 南 西, 西 1索, 北 9筒; your 北 goes out by itself (一發 gone); 南 5筒, 西 6索, 北 南; you draw 4萬.
    stream: ["8m", "1t", "9b", "2z", "7m", "3z", "1b", "9t", "4z", "5t", "6b", "2z", "4m"],
    // (Indicator 西 makes 北 the dora, 裏 發 makes 中: none in your winning hand.)
    dora: ["3z"],
    ura: ["6z"],
  },
  steps: [
    {
      title: "清一色 Full flush",
      text: {
        all: "清一色: every tile one suit, no honours - 6 飜 closed. Tap the two tiles that aren't 萬.",
        hk: "清一色, as in 港式: one suit, no honours. Tap the two tiles that aren't 萬.",
        hktw: "清一色, as in 港台: one suit, no honours. Tap the two tiles that aren't 萬.",
      },
      more: {
        all: "In 一色 you made 混一色 open. With no honours and no call, 清一色 is 6 飜 - a 跳滿 alone. Open it's 5 (食下).",
        hk: "港式 清一色 is 7番, open or closed. 日麻 counts 飜: 6 closed, 5 open - a call drops one (食下). In 一色 you made 混一色 open.",
        hktw: "The same shape as 港台. 日麻 counts 飜: 6 closed, 5 open - a call drops one (食下). In 一色 you made 混一色 open.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "7z8t",
        count: 2,
        right: "白 and 8筒: off the suit. Twelve 萬 stay, with the 8萬 you drew.",
        wrong: "That one's 萬 - it stays. Find the two that aren't.",
      },
    },
    {
      at: "myTurn",
      text: "Throw one of the lit tiles - keep every 萬.",
      act: { kind: "discard", tiles: "7z8t", why: "Keep the 萬 - throw the 白 or the 8筒." },
    },
    {
      at: "myTurn",
      title: "一氣通貫",
      text: { all: "123 456 789 in one suit is 一氣通貫: 2 飜 more. Tap the tile that just closed the gap.", hktw: "123 456 789 in one suit: 一氣通貫 (港台's 清龍), 2 飜. Tap the tile that just closed the gap." },
      more: "一氣通貫 is 2 飜 closed, 1 open. Here it sits inside 清一色 for free - every set is 萬 anyway.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "7m",
        right: "7萬: now 1 to 9 runs straight through - 一氣通貫.",
        wrong: "Not that one - which tile was missing from 1 to 9?",
      },
    },
    {
      at: "myTurn",
      title: "門前 Closed",
      text: "Ready, closed. Tap 立直, then throw the last tile that isn't 萬.",
      more: "Closed keeps 清一色 at 6 and 一氣 at 2. 立直 adds 1, and a 自摸 1 more.",
      act: { kind: "riichi", tiles: "7z8t", why: "Tap 立直, then the last tile off the suit." },
    },
    {
      title: "Which tiles win?",
      light: "2223m",
      text: "1 to 9, plus 2223萬. Which tiles win?",
      more: "清一色 waits are the famous puzzle: read the hand every way it splits. 222+3, 22+23, or the 1 to 9 split another way.",
      act: {
        kind: "quiz",
        options: [
          { tiles: "134m", why: "Close - but 6萬, 7萬 and 9萬 win too: the 1 to 9 splits other ways." },
          { tiles: "1346789m", why: "One too many - 8萬 doesn't win: no split takes a second 8." },
          { tiles: "134679m", right: true, why: "Right - six waits. 3萬: 222 and a 33 pair. 6萬 or 9萬: 222 a set, the new tile a pair." },
        ],
      },
    },
    {
      at: "myWin",
      show: { waits: true },
      text: "4萬, your own draw: 234萬 done. Tap 自摸.",
      act: { kind: "selfDraw", why: "That's your win - tap 自摸." },
    },
    {
      at: "over",
      show: { lines: ["chinitsu", "ittsu", "riichi", "menzen-tsumo", "pinfu"] },
      text: "清一色 6 + 一氣 2 + 立直, 自摸, 平和: 11 飜, a dealer 三倍滿 - 12000 from each.",
      more: {
        all: "8-10 飜 is 倍滿, 11-12 三倍滿: 36000 as dealer. 平和 counts: all runs, a 22萬 pair, a two-sided wait.",
        hk: "日麻 pays in bands past 5 飜: 6-7 跳滿, 8-10 倍滿, 11-12 三倍滿 - 36000 as dealer, 12000 each by 自摸.",
        hktw: "日麻 pays in bands past 5 飜: 6-7 跳滿, 8-10 倍滿, 11-12 三倍滿 - 36000 as dealer, 12000 each by 自摸.",
      },
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "九蓮寶燈",
      text: "One 清一色 shape is a 役滿: 九蓮寶燈. Which is it?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "1112345678999m", right: true, why: "Right - 111, 2 to 8, 999 in one suit: it waits on all nine. 役滿." },
          { tiles: "1234567892223m", why: "No - that's your hand: 清一色 and 一氣, a 三倍滿." },
          { tiles: "111m234m567m99m111z", why: "No - the 東 makes it 混一色." },
        ],
      },
    },
    {
      at: "over",
      text: "清一色: one suit, 6 飜 closed - and its waits take reading. Next: 七對子.",
      act: { kind: "finish" },
    },
  ],
};
