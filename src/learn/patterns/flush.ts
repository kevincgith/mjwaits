// 入門 一色: 混一色 - one suit and honours (清一色, a suit only, is next).
// You're dealer (東, 東 round: 東 is double 役牌). Throw the two tiles off the
// suit, 碰 西's 中, and win off 南's 8筒: 混一色 (open, 2) + 中 + 東 twice =
// 5 飜, a dealer 滿貫 - 12000 from 南.

import type { Lesson } from "../coach";

export const flushLesson: Lesson = {
  id: "flush",
  zh: "一色",
  en: "One suit",
  blurb: {
    all: "混一色: one suit plus honours - open, a 飜 less",
    hk: "混一色 as you know - but a call costs a 飜",
    hktw: "混一色 as you know - but a call costs a 飜",
  },
  rig: {
    hands: { 0: "234t67t9t111z55z3m8b" },
    // You draw 9筒 (throw 3萬 or 8索); 南 9萬, 西 中 (碰); you throw the other; 南 8筒 - your win.
    stream: ["9t", "9m", "5z", "8t"],
    dora: ["2b"],
  },
  steps: [
    {
      title: "混一色 Half flush",
      text: {
        all: "混一色: one suit plus honours. Tap the two tiles that are neither 筒 nor honours.",
        hk: "混一色, as in 港式: one suit plus honours. Tap the two tiles that don't fit.",
        hktw: "混一色, as in 港台: one suit plus honours. Tap the two tiles that don't fit.",
      },
      more: {
        all: "混一色 is 3 飜 closed, 2 open. With no honours at all it's 清一色 - bigger still, and the next lesson.",
        hk: "港式: 混一色 3番, open or closed. 日麻: 3 飜 closed, 2 open - a call drops one (食下). No honours at all is 清一色: next lesson.",
        hktw: "The same shape as 港台. In 日麻 it's counted in 飜: 3 closed, 2 open - a call drops one (食下). No honours at all is 清一色: next lesson.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "3m8b",
        count: 2,
        right: "3萬 and 8索: off the suit. Everything else is 筒 or an honour - they go.",
        wrong: "That one fits - 筒 and honours stay. Find the two that don't.",
      },
    },
    {
      at: "myTurn",
      text: "Your 9筒 makes a pair. Throw one of the lit tiles.",
      act: { kind: "discard", tiles: "3m8b", why: "Keep your 筒 and honours - throw 3萬 or 8索." },
    },
    {
      at: "myClaim",
      title: "碰 中",
      light: "55z",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 中: an honour, so it fits - and 役牌 too. Tap 碰.",
      more: {
        all: "Honours fit 混一色, and a dragon triplet is 役牌 besides. The 碰 opens your hand: 混一色 drops to 2 飜 - the 中 gives one back.",
        hk: "In 港式 the 碰 costs 門前清's 番 at most, and 混一色 stays 3番. Here an open 混一色 is 2 飜, not 3 (食下) - the 中 gives one back as 役牌.",
        hktw: "In 港台 the 碰 costs only 門清. Here an open 混一色 is 2 飜, not 3 (食下) - the 中 gives one back as 役牌.",
      },
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the last tile off the suit: then it's all 筒 and honours, waiting on 5筒 or 8筒.",
      act: { kind: "discard", tiles: "3m8b", why: "Throw the last off-suit tile - it's lit." },
    },
    {
      title: "Quick check",
      text: "Which hand is 混一色?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "123t555t789t222z66z", right: true, why: "Right - 筒 plus honours: 混一色, 3 飜 closed." },
          { tiles: "123t345t666t789t99t", why: "No - no honours at all: that's 清一色, a step up. Next lesson." },
          { tiles: "123t555t789t123b66z", why: "No - honours fit, but 123索 is a second suit." },
        ],
      },
    },
    {
      at: "myRon",
      show: { seats: [1], ring: ["pond:1:last"] },
      text: "南 threw 8筒 - your tile. Tap 胡.",
      act: { kind: "claim", claim: "win", why: "That's your win - tap 胡." },
    },
    {
      at: "over",
      show: { lines: ["honitsu", "chun", "seat-wind", "round-wind"] },
      text: "混一色 2 + 中 1 + 東 2 = 5 飜: a dealer 滿貫, 12000 from 南. Next: 清一色.",
      more: {
        all: "東 counts twice: it's your seat wind and the round's. Closed, the same hand would be 6 飜 - 跳滿, 18000 as dealer.",
        hk: "東 counts twice: seat and round wind. 5 飜 caps at 滿貫 whatever the 符 - 12000 for a dealer.",
        hktw: "東 counts twice: seat and round wind. 5 飜 caps at 滿貫 whatever the 符 - 12000 for a dealer.",
      },
      act: { kind: "finish" },
    },
  ],
};
