// 入門 pattern: 役滿 - the limit hands, shown with 國士無雙 at the table.
// You hold eleven of the thirteen 1/9/honour kinds and two simples: throw
// the simples, draw a 9索 for the pair, wait on 白 alone, and 西 throws it.
// 國士無雙 off a discard as dealer: 役滿, 48000 - all from 西. On the way, quizzes
// on 清老頭 (vs a 混老頭 七對子 and 純全) and 四暗刻 (自摸 vs off a discard).

import type { Lesson } from "../coach";

export const yakumanLesson: Lesson = {
  id: "yakuman",
  zh: "役滿",
  en: "Limit hands",
  blurb: {
    all: "役滿, the limit hands - win 國士無雙: 48000 as dealer",
    hk: "十三么 is 國士無雙 here: a 役滿, like your 爆棚",
    hktw: "十三么 in 14 tiles: 國士無雙, a 役滿 of 48000 as dealer",
  },
  rig: {
    hands: { 0: "19m19t19b12345z5m6t" },
    // You draw 發; 南 2筒, 西 8萬, 北 4索; you draw 9索; 南 3萬; 西 白 (胡).
    stream: ["6z", "2t", "8m", "4b", "9b", "3m", "7z"],
    // (Indicator 4筒: 5筒 is dora - a 役滿 counts no dora anyway.)
    dora: ["4t"],
  },
  steps: [
    {
      title: "國士無雙",
      text: {
        all: "國士無雙: one of each 1, 9 and honour - 13 kinds - and a pair. Tap the two tiles that don't belong.",
        hk: "國士無雙 is your 十三么: the 13 kinds of 1, 9 and honour, and a pair. Tap the two that don't belong.",
        hktw: "國士無雙 is 十三么 in 14 tiles: the 13 kinds, one doubled - no extra set. Tap the two that don't belong.",
      },
      more: {
        all: "A 役滿 is the top of the scale: it needs no other 役, and ordinary 役, 符 and dora add nothing to it (only a second 役滿 does). 32000, or 48000 as dealer.",
        hk: "As 十三么 is 爆棚 in 港式, a 役滿 is 日麻's limit: 32000, 48000 as dealer. It needs no other 役, and dora add nothing to it.",
        hktw: "港台's 十三么 also needs a set - 17 tiles at the win; 日麻's is the 14 alone. A 役滿 is the limit: 32000, 48000 as dealer - no 符, no dora on top.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "5m6t",
        count: 2,
        right: "5萬 and 6筒: simples, no use to 國士. Everything else is a 1, a 9 or an honour.",
        wrong: "That's a 1, 9 or honour - 國士 keeps it. Find the simples.",
      },
    },
    {
      at: "myTurn",
      text: "Throw one of the simples.",
      act: { kind: "discard", tiles: "5m6t", why: "Keep the 1s, 9s and honours - throw 5萬 or 6筒." },
    },
    {
      at: "myTurn",
      title: "The pair",
      text: "You drew a 9索: with yours, that's the pair. Tap both.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "9b",
        count: 2,
        right: "99索: the one doubled kind. Now twelve kinds and a pair - only 白 is missing.",
        wrong: "That one's single - find the two the same.",
      },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the last simple: you're ready, on 白 alone.",
      more: "國士 stays closed - nothing to call. Hold all thirteen kinds with no pair and any of the thirteen wins (十三面): here still one 役滿, not a double.",
      act: { kind: "discard", tiles: "5m6t", why: "Throw the last simple - keep the 1s, 9s and honours." },
    },
    {
      title: "Quick check",
      text: "Which hand is a 役滿?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "111m999m111t999b99t", right: true, why: { all: "Right - only 1s and 9s: 清老頭, a 役滿 open or closed.", hk: "Right - 清老頭, your 清么九: a 役滿 here too, open or closed." } },
          { tiles: "11m99m11t99t11b55z77z", why: { all: "No - seven pairs of 1s, 9s and honours: 混老頭, 2飜, with 七對子. Not a 役滿.", hk: "No - with honours it's 混老頭 (your 混么九): 2飜, with 七對子. Not a 役滿." } },
          { tiles: "123m789m111t999b99t", why: "No - runs with a 1 or 9 are a 帶么 hand: 純全帶么九, 3飜 closed. Not a 役滿." },
        ],
      },
    },
    {
      title: "Quick check",
      text: "Closed, four triplets on a 雙碰 wait. Which win is 四暗刻 (役滿)?",
      act: {
        kind: "quiz",
        options: [
          { label: "自摸", right: true, why: "Right - all four triplets made in your hand. Off a discard, the last counts as open." },
          { label: "胡 off a discard", why: "No - the triplet it completes counts as open: 對對和 and 三暗刻, not 四暗刻." },
        ],
      },
    },
    {
      at: "myRon",
      title: "胡 Win",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 白 - your thirteenth kind. Tap 胡.",
      act: { kind: "claim", claim: "win", why: "That's your 國士 - tap 胡." },
    },
    {
      at: "over",
      show: { lines: ["kokushi"] },
      text: "國士無雙: 役滿, and you're dealer - 48000, all from 西. Next: 防守.",
      more: "Other 役滿: 四暗刻, 大三元, 字一色, 綠一色, 清老頭, 九蓮寶燈, 小四喜 and 大四喜, 四槓子, 天和 and 地和. Two in one hand pay twice. 13飜 of ordinary 役 and dora counts as one too.",
      act: { kind: "finish" },
    },
  ],
};
