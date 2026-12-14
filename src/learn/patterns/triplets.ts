// 入門 pattern: 刻子役 - 對對和 and 三暗刻, built at the table.
// You hold 999萬 and 222索 closed, 碰 西's 7筒, wait on two pairs (雙碰:
// 44萬 / 88索) and draw the 8索 yourself - a third closed triplet.
// 對對和 2 + 三暗刻 2 = 4 飜 40 符: a dealer's 滿貫 by 自摸, 4000 from each.

import type { Lesson } from "../coach";

export const tripletsLesson: Lesson = {
  id: "triplets",
  zh: "刻子役",
  en: "Triplet hands",
  blurb: {
    all: "對對和 and 三暗刻: a hand of triplets, and a 雙碰 wait",
    hk: "對對糊 is 對對和 here (2飜) - and 三暗刻 is new",
    hktw: "對對胡 and 三暗刻 as you know them - counted in 飜",
    both: "對對糊 is 對對和 here (2飜) - 三暗刻 as in 港台",
  },
  rig: {
    hands: { 0: "999m222b77t44m88b7z" },
    // You draw 西 and throw it; 南 1筒, 西 7筒 (碰); you throw the 白 - the turn goes on to
    // 南 from you: 南 發, 西 1萬, 北 3筒; you draw 8索.
    stream: ["3z", "1t", "7t", "6z", "1m", "3t", "8b"],
    // (Indicator 東: 南 is dora - none in your hand.)
    dora: ["1z"],
  },
  steps: [
    {
      title: "對對和 All triplets",
      text: {
        all: "對對和: four triplets (刻子) and a pair, 2飜 - open or closed. You hold two: tap them.",
        hk: "Like 對對糊 - but 2飜 here, not 3番. You hold two triplets: tap them.",
        hktw: "Like 對對胡 (碰碰胡) - here 2飜. You hold two triplets: tap them.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "9m2b",
        count: 6,
        right: "999萬 and 222索, made in your own hand: closed triplets (暗刻). Two more sets to go.",
        wrong: "Not that one - find three the same.",
      },
    },
    {
      at: "myTurn",
      text: "Throw the 西 you drew - it fits nothing.",
      act: { kind: "discard", tiles: "3z", why: "Throw the 西." },
    },
    {
      at: "myClaim",
      title: "碰 Pung",
      light: "77t",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: { all: "西 threw 7筒. 對對和 stays a 役 open: tap 碰.", hk: "西 threw 7筒. As in 港式, 碰 is fine for 對對和: tap 碰." },
      more: "Unlike 三色同順 or 一氣通貫, 對對和 loses nothing for a call: 2飜 open or closed. Its 役 is in the shape, so the open hand can still win off a discard.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      title: "雙碰 Two pairs",
      text: "Tap your two pairs: whichever comes in turns its pair into the last triplet.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "4m8b",
        count: 4,
        right: "44萬 and 88索: wait on 4萬 or 8索 (雙碰). One becomes a triplet, the other stays the pair.",
        wrong: "Not a pair - find the two pairs.",
      },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the 白: you're ready, on 4萬 or 8索.",
      more: "A 雙碰 wait is two tiles of two kinds - four left at best, often fewer. 對對和 trades a wide wait for its 飜.",
      act: { kind: "discard", tiles: "7z", why: "Keep the pairs - throw the 白." },
    },
    {
      title: "Quick check",
      text: "三色同刻 (2飜): the same triplet in all three suits. Which is it?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "222m222t222b", right: true, why: "Right - 2 in 萬, 筒 and 索. It counts open too." },
          { tiles: "222m333m444m", why: "No - one suit. Three suits, one number." },
          { tiles: "123m123t123b", why: "No - those are runs: 三色同順." },
        ],
      },
    },
    {
      at: "myWin",
      title: "三暗刻",
      light: "9m2b8b",
      text: "Your own 8索: with 999萬 and 222索, three triplets made in your hand - 三暗刻, 2飜 more. Tap 自摸.",
      more: {
        all: "Off a discard, the triplet it completes counts as open: 對對和 alone, no 三暗刻. 自摸 keeps it closed.",
        hk: "三暗刻 is new to 港式. Off a discard, the triplet it completes counts as open - no 三暗刻. Four closed - won by 自摸, or off a discard that only completes the pair: 四暗刻, 港式's 坎坎糊.",
        hktw: "As in 港台: off a discard, the triplet it completes counts as open - no 三暗刻.",
        both: "As in 港台: off a discard, the triplet it completes counts as open - no 三暗刻. Four closed - won by 自摸, or off a discard that only completes the pair: 四暗刻, 港式's 坎坎糊.",
      },
      act: { kind: "selfDraw", why: "Tap 自摸 - the 8索 wins." },
    },
    {
      at: "over",
      show: { lines: ["toitoi", "sanankou", "fu"] },
      text: "對對和 2 + 三暗刻 2: 4 飜 40 符, a dealer 滿貫 - 4000 from each. Next: 一色.",
      more: "Closed triplets earn 符 (a closed 999萬: 8). Your 碰 opened the hand - no 門前清自摸 - but both 役 count open. All four closed - won by 自摸, or off a discard that only completes the pair - is 四暗刻, a 役滿.",
      act: { kind: "finish" },
    },
  ],
};
