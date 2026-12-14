// 入門 pattern: 七對子 - seven pairs. Five pairs and three singles; a sixth
// pair comes, the 北 is kept for a 單騎 wait (one 北 already out), 立直, and
// 北 throws the third 北: 立直 七對子, 3 飜 25 符 - 4800 as dealer.
//
// Stream (every draw in table order): you draw 南 (throw it); 南 北, 西 9萬,
// 北 1筒; you draw 8索 (立直 with the 6萬); 南 2筒, 西 7索, 北 3萬; your 2萬
// goes out (一發 gone); 南 9索, 西 1索, 北 北 - your win.

import type { Lesson } from "../coach";

export const chiitoiLesson: Lesson = {
  id: "chiitoi",
  zh: "七對子",
  en: "Seven pairs",
  blurb: {
    all: "Seven different pairs: closed only, 2 飜, always 25 符",
    hk: "Seven pairs - 港式 may not count it; 日麻 always does",
    hktw: "Not 嚦咕嚦咕: seven pairs in a 13-tile hand",
  },
  rig: {
    hands: { 0: "11446m7799t338b4z" },
    stream: ["2z", "4z", "9m", "1t", "8b", "2t", "7b", "3m", "2m", "9b", "1b", "4z"],
    // (6筒 dora, 中 裏寶牌 - none in the hand: the card is the pattern alone.)
    dora: ["5t"],
    ura: ["6z"],
  },
  steps: [
    {
      title: "七對子 Seven pairs",
      text: {
        all: "七對子: seven pairs, no sets at all. You have five. Tap the four singles.",
        hk: "Seven pairs - 港式 may not count it; 日麻 always does. Tap your four singles.",
        hktw: "Not 嚦咕嚦咕: 13 tiles, so seven pairs. Tap your four singles.",
      },
      more: {
        all: "Seven pairs, each a different tile - no sets at all, just pairs. Closed only (a call can't make a pair): 2 飜, and always 25 符.",
        hk: "Seven pairs, each a different tile. Some 港式 tables don't count it, or score it their own way; 日麻 always does: closed only, 2 飜, always 25 符.",
        hktw: "港台's pairs hand is built for 16 tiles. 日麻's is seven pairs, each a different tile: closed only, 2 飜, always 25 符.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "6m8b4z2z",
        count: 4,
        right: "6萬, 8索, 北 and the 南 you drew. Two of them must pair up - the rest go.",
        wrong: "That one has its twin - find a tile on its own.",
      },
    },
    {
      at: "myTurn",
      text: "One single goes each turn. Throw the 南 you drew.",
      act: { kind: "discard", tiles: "2z", why: "Keep that - throw the 南." },
    },
    {
      at: "myTurn",
      title: "單騎 A single wait",
      show: { ring: ["pond:1:4z"] },
      text: "8索 pairs up: six pairs. Keep the single others are likelier to throw - one 北 is already out (ringed). Tap it.",
      more: "七對子 always waits on one tile, the twin of your last single (單騎). So pick a single others will let go.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "4z",
        right: "北: an honour others throw once it's no use to them - one's out already (ringed).",
        wrong: "Not that - a pair stays, and 6萬 sits in others' runs. Keep the honour.",
      },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Six pairs and the 北: ready. Tap 立直, then the 6萬.",
      more: "七對子 is a 役 by itself, so 立直 is a choice: it adds a 飜 (and a 裏寶牌 chance), but the 北 wait is locked - no swapping it for a better single.",
      act: { kind: "riichi", tiles: "6m", why: "Tap 立直, then the 6萬 - keep the 北." },
    },
    {
      at: "myRon",
      show: { seats: [3], ring: ["pond:3:last"] },
      text: "北 threw the 北 - your seventh pair. Tap 胡.",
      act: { kind: "claim", claim: "win", why: "That's your 北 - tap 胡." },
    },
    {
      at: "over",
      title: "The card",
      show: { lines: ["riichi", "chiitoitsu", "fu"] },
      text: "立直 + 七對子: 3 飜, always 25 符. As dealer: 4800, all from 北 - and your stick back.",
      more: {
        all: "七對子's 25 符 is fixed - no rounding, no wait or 自摸 符. 自摸 would add 門前清自摸: 4 飜, 3200 from each.",
        hk: "飜 are 日麻's 番 - plus 符, which 港式 lacks. 25 符 is fixed - no rounding up. 自摸 would add 門前清自摸: 4 飜, 3200 from each.",
        hktw: "Counted in 飜 and 符, not 台. 25 符 is fixed - no rounding up. 自摸 would add 門前清自摸: 4 飜, 3200 from each.",
      },
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "Which of these wins as 七對子?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "1199m2288t4477b11z", right: true, why: "Yes - seven pairs, seven different tiles." },
          { tiles: "1111m2288t4477b55z", why: "No - four 1萬 aren't two pairs: seven different kinds." },
          { tiles: "1199m22288t447b11z", why: "No - a triplet and a lone 7索: that's not seven pairs." },
        ],
      },
    },
    {
      at: "over",
      text: {
        all: "Seven different pairs, closed, a single wait. Next: 一發.",
        hk: "Seven different pairs - always a 役 here. Next: 一發.",
        hktw: "Seven different pairs, not 嚦咕嚦咕's 16-tile hand. Next: 一發.",
      },
      more: "Pairs can also be 寶牌 - a dora pair is 2 飜. Pairs of 1s, 9s and honours only are 混老頭 too: +2 飜.",
      act: { kind: "finish" },
    },
  ],
};
