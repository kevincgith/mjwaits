// 入門 pattern: 役牌 - dragons, your seat wind, the round wind. You're 東 seat
// in the 東 round, so 東 counts twice. Throw the 南 (not yours), 碰 南's 東,
// wait on 西 or 發 (雙碰) and win off 西's 發: 門風 1 + 圈風 1 + 發 1 =
// 3 飜 30 符, a dealer's 5800 all from 西. The 西 pair is worth nothing to you.
// (港台 differs: it pays any wind triplet - 正位風, 爛位風 - but not the round's.)

import type { Lesson } from "../coach";

export const yakuhaiLesson: Lesson = {
  id: "yakuhai",
  part: "役 The patterns",
  zh: "役牌",
  en: "Value tiles",
  blurb: {
    all: "Dragons, your seat wind, the round wind - and 東 counted twice",
    hk: "番子 as in 港式 - 1飜 each, open or closed",
    hktw: "三元牌 and 正位風 as in 港台 - plus the round wind, and no 爛位風",
  },
  rig: {
    hands: { 0: "11z33z66z2z234m567t" },
    // Your 14th is 9索 (throw the 南); 南 東 (碰); you throw the 9索; 南 9筒; 西 發 - your win.
    stream: ["9b", "1z", "9t", "6z"],
    // (Indicator 9索: 1索 is dora - none in your hand.)
    dora: ["9b"],
  },
  steps: [
    {
      at: "myTurn",
      title: "役牌 Value tiles",
      text: {
        all: "役牌: three of a dragon, your seat wind or the round's - 1飜 each. You're 東 seat, 東 round: tap your 役牌 pairs.",
        hk: "Like 港式's 番子 (三元牌, 門風, 圈風): here 1飜 each, open too. Tap your 役牌 pairs.",
        hktw: "Like 港台's 三元牌 and 正位風 - and the round wind counts too. 1飜 each, open too. Tap your 役牌 pairs.",
      },
      more: {
        all: "You're 東 seat (dealer) in the 東 round: 東 is your seat wind AND the round wind, so three 東 is 2飜. 南 is the wind of the seat on your right, 西 across, 北 on your left - nothing for you. The dragons 中發白 count for everyone.",
        hk: "As in 港式, 門風 and 圈風 add up: the 東 dealer in the 東 round counts 東 twice - 2飜 here. 南, 西 and 北 are the other seats' winds: nothing for you. A 役牌 pair is no 役 - only 符 (2, your 東 pair 4).",
        hktw: "Unlike 港台, the round wind pays: the 東 dealer in the 東 round counts 東 twice - seat and round, 2飜. And no 爛位風: 南, 西 and 北 are nothing for you. A 役牌 pair is no 役 - only 符 (2, your 東 pair 4).",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "1z6z",
        count: 4,
        right: "東 (2飜: seat wind and round wind) and 發 (1飜, a dragon). 南 and 西 are other seats' winds.",
        wrong: "Not that one - look for your own wind and a dragon.",
      },
    },
    {
      at: "myTurn",
      text: "Throw the 南: it's the wind of the seat on your right, not yours.",
      act: { kind: "discard", tiles: "2z", why: "Throw the 南 - it's nothing for you." },
    },
    {
      at: "myClaim",
      title: "Double 東",
      light: "11z",
      show: { seats: [1], ring: ["pond:1:last"] },
      text: { all: "南 threw 東. Three 東: 2飜 for you, a 役 even open. Tap 碰.", hk: "南 threw 東. As in 港式, 碰 it - 2飜 here, a 役 even open. Tap 碰." },
      more: "With a 役牌 triplet the hand can win off a discard however many calls you make - its 役 is in the sets. An open hand needs a 役 that holds open, or it can't win.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      title: "Whose wind?",
      text: "One pair is a wind worth nothing to you. Tap both tiles.",
      more: {
        all: "西 is the wind of the seat across. Three 西 would be 役牌 for them - for you, no 役, no 飜. Only the round's wind - 東 here - counts for everyone.",
        hktw: "西 is the wind of the seat across. 港台 would pay 爛位風 for three of it; 日麻 pays nothing - no 役, no 飜. Only the round's wind - 東 here - counts for everyone.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "3z",
        count: 2,
        right: { all: "西: the seat across's wind. As a triplet, as a pair - nothing for you.", hktw: "西: the seat across's wind. No 爛位風 here - triplet or pair, nothing for you." },
        wrong: "Not that one - find the wind that's neither yours nor the round's.",
      },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the 9索: you wait on 西 or 發 (雙碰). The 發 would add 1飜; the 西, none.",
      act: { kind: "discard", tiles: "9b", why: "Keep the pairs - throw the 9索." },
    },
    {
      title: "Quick check",
      text: "Say it's the 南 round, and you're still 東 seat. Which triplet would be a 役 for you?",
      more: {
        all: "The round's wind is 役牌 for all four seats; a seat wind, for that seat only. Your 東 would drop to 1飜 - seat wind alone.",
        hktw: "港台 pays a triplet of any wind - 正位風 for yours, 爛位風 for the others - but nothing extra for the round's. 日麻 pays only your seat wind and the round wind - the round's for all four seats. Your 東 would drop to 1飜.",
      },
      act: {
        kind: "quiz",
        options: [
          { tiles: "333z", why: "No - 西 is the seat across's wind, and not the round's: no 飜 for you." },
          { tiles: "222z", right: true, why: "Right - 南 would be the round wind: 役牌 for every seat, 1飜." },
          { tiles: "444z", why: { all: "No - 北 is the seat on your left's wind, not the round's: no 飜 for you.", hktw: "No - 港台's 爛位風 isn't a 役 here: 北 is neither your wind nor the round's." } },
        ],
      },
    },
    {
      at: "myRon",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 發 - your third: 1飜 more. Tap 胡.",
      act: { kind: "claim", claim: "win", why: "Tap 胡 - the 發 wins." },
    },
    {
      at: "over",
      title: "The card",
      show: { lines: ["seat-wind", "round-wind", "hatsu", "fu"] },
      text: "門風 1 + 圈風 1 + 發 1: 3 飜 30 符 as dealer - 5800, all from 西. Next: 三元.",
      more: {
        all: "東 shows twice on the card: 門風 (your seat) and 圈風 (the round). The 西 pair adds nothing; a 役牌 pair adds 符 (2, 4 for 東), still no 飜. In the 南 round, the 東 dealer's 東 is 1飜 only.",
        hk: "As in 港式, 門風 and 圈風 are two lines. The 西 pair adds nothing; a 役牌 pair adds 符 (2, 4 for 東), still no 飜. In the 南 round, the 東 dealer's 東 is 1飜 only.",
        hktw: "港台 adds nothing for the round wind; here 圈風 is a line of its own, beside 門風. The 西 pair adds nothing; a 役牌 pair adds 符 (2, 4 for 東), still no 飜. In the 南 round, the 東 dealer's 東 is 1飜 only.",
      },
      act: { kind: "finish" },
    },
  ],
};
