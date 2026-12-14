// 入門 pattern: 三元 - the three dragons. 小三元: two dragon triplets and a
// pair of the third; 大三元: all three triplets, a 役滿. You hold 中, 發 and
// 白 pairs; 碰 南's 中 and 西's 發, keep 白 as the pair, and win off 北's 7筒
// (嵌張). 小三元 2 + 中 1 + 發 1 = 4 飜 40 符: a dealer 滿貫, 12000 from 北.

import type { Lesson } from "../coach";

export const dragonsLesson: Lesson = {
  id: "dragons",
  zh: "三元",
  en: "Dragons",
  blurb: {
    all: "小三元 and 大三元: two dragon triplets and a pair, or all three",
    hk: "小三元 and 大三元 as in 港式 - here the dragon triplets count on top",
    hktw: "小三元 and 大三元 as in 港台 - here the dragon triplets count on top",
  },
  rig: {
    hands: { 0: "55z66z77z234m68t1b9b" },
    // You draw 9萬 and throw a loose tile; 南 中 (碰); you throw another; 南 1萬; 西 發 (碰);
    // you throw the last - the turn goes on to 南 from you: 南 南, 西 8萬, 北 7筒 - your win.
    stream: ["9m", "5z", "1m", "6z", "2z", "8m", "7t"],
    // (Indicator 3索: 4索 is dora - none in your hand.)
    dora: ["3b"],
  },
  steps: [
    {
      at: "myTurn",
      title: "三元牌 The dragons",
      text: {
        all: "中, 發 and 白 are the three dragons (三元牌). You hold a pair of each: tap all six.",
        hk: "中, 發 and 白: the three dragons, as in 港式. You hold a pair of each: tap all six.",
        hktw: "中, 發 and 白: the three dragons, as in 港台. You hold a pair of each: tap all six.",
      },
      more: {
        all: "Each dragon triplet is 役牌: 1飜. Two triplets and a pair of the third is 小三元: 2飜 more, so 4飜 at least. All three triplets is 大三元, a 役滿.",
        hk: "The same shapes as 港式: 小三元 two dragon triplets and a dragon pair, 大三元 all three. Here 小三元 is 2飜, and each dragon triplet adds its own 1飜: 4飜 at least. 大三元 is a 役滿.",
        hktw: "The same shapes as 港台. Here 小三元 is 2飜, and each dragon triplet adds its own 1飜 (役牌) on top: 4飜 at least. 大三元 is a 役滿.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "5z6z7z",
        count: 6,
        right: "中中, 發發, 白白: three dragon pairs. Two triplets and one pair make 小三元.",
        wrong: "Not that one - find the dragons: 中, 發 and 白.",
      },
    },
    {
      at: "myTurn",
      text: "Throw a loose tile - 9萬, 1索 or 9索. They're lit; the dragons stay.",
      act: { kind: "discard", tiles: "9m1b9b", why: "Keep the dragons - throw a lit tile." },
    },
    {
      at: "myClaim",
      title: "碰 Pung",
      light: "55z",
      show: { seats: [1], ring: ["pond:1:last"] },
      text: "南 threw 中: your first dragon triplet, 1飜 even open. Tap 碰.",
      more: {
        all: "A dragon triplet is a 役 open or closed, so calling it costs nothing - and 小三元 doesn't drop a 飜 when open either.",
        hk: "As in 港式, 碰 the dragon. 小三元 keeps its 2飜 open - a call costs it nothing.",
        hktw: "As in 港台, 碰 the dragon. 小三元 keeps its 2飜 open - a call costs it nothing.",
      },
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      text: "Throw another loose tile - it's lit.",
      act: { kind: "discard", tiles: "9m1b9b", why: "Keep the dragons - throw a lit tile." },
    },
    {
      at: "myClaim",
      light: "66z",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 發: a second dragon triplet. Tap 碰 - the 白 pair makes it 小三元.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the last loose tile. You wait on 7筒 between 6 and 8 (嵌張); 白白 is your pair.",
      more: "Keep the 白 as the pair: a third 白 would be 大三元, but you'd need a new pair. The 白 pair and the 嵌張 wait add 符 (2 each). (No 平和 anyway: it needs a closed hand.)",
      act: { kind: "discard", tiles: "9m1b9b", why: "Keep the dragons and 68筒 - throw the lit tile." },
    },
    {
      title: "Quick check",
      text: "Which hand is 大三元?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "555z666z77z234m678t", why: "No - two triplets and a pair: 小三元, 4飜 with the two 役牌." },
          { tiles: "555z666z777z234m88t", right: true, why: "Right - all three dragons as triplets: 大三元, a 役滿." },
          { tiles: "555z666z234m678t99b", why: "No - two dragon triplets but no dragon pair: 中 and 發, 2飜." },
        ],
      },
    },
    {
      at: "myRon",
      show: { seats: [3], ring: ["pond:3:last"] },
      text: "北 threw 7筒 - your tile. Tap 胡.",
      act: { kind: "claim", claim: "win", why: "That's your win - tap 胡." },
    },
    {
      at: "over",
      show: { lines: ["shousangen", "chun", "hatsu", "fu"] },
      text: "小三元 2 + 中 1 + 發 1: 4 飜 40 符 as dealer - 滿貫, 12000 from 北. Next: 斷么九.",
      more: {
        all: "40 符: 20, the two open dragon triplets 4 each, the 白 pair 2, the 嵌張 2 - rounded up. At 30 符 it would be 11600; 40 makes 滿貫.",
        hk: "In 日麻 the two dragon triplets count on top of 小三元. 40 符: 20, open dragon triplets 4 each, 白 pair 2, 嵌張 2 - rounded up: 滿貫.",
        hktw: "In 日麻 the two dragon triplets count on top of 小三元. 40 符: 20, open dragon triplets 4 each, 白 pair 2, 嵌張 2 - rounded up: 滿貫.",
      },
      act: { kind: "finish" },
    },
  ],
};
