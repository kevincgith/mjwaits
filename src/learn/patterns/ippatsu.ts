// 入門 一發: 立直's bonus 役 - 一發 (win before your next discard, no call
// between) and 裏寶牌 - played: 立直, and the very next draw wins by 自摸.
// 立直 一發 門前清自摸 一盃口 + 裏寶牌 1 = 5 飜: a dealer 滿貫, 4000 all.
// Quizzes on what ends 一發, and 雙立直.

import type { Lesson } from "../coach";
import type { Rig } from "../rig";

const rig: Rig = {
  // 112233萬 (一盃口), 567筒, 3索, 88索, 北: one tile from ready - no 立直 on the first throw, so no 雙立直.
  hands: { 0: "112233m567t3b88b4z" },
  // Your 14th is the 南 (throw a wind); 南 西, 西 白, 北 中; you draw 5索 and 立直 with the other wind;
  // 南 發, 西 9筒, 北 1筒 (nothing to call, nothing you wait on); you draw 4索 - 一發.
  stream: ["2z", "3z", "7z", "5z", "5b", "6z", "9t", "1t", "4b"],
  // Indicator 9索 → 1索: no dora. 裏 5筒 → 6筒: your one 6筒 - exactly 1 裏寶牌.
  dora: ["9b"],
  ura: ["5t"],
};

export const ippatsuLesson: Lesson = {
  id: "ippatsu",
  zh: "一發",
  en: "One shot",
  blurb: {
    all: "立直's bonus: 一發, 裏寶牌 and 雙立直",
    hk: "No 立直 in 港式 - and none of its bonuses: 一發, 裏寶牌, 雙立直",
    hktw: "Your 叮's 一發 and 天叮 / 地叮 - but a call ends 一發 here, and there's 裏寶牌",
    both: "Like 港台's 叮: 一發 and 天叮 / 地叮 - but a call ends 一發 here, and there's 裏寶牌",
  },
  rig,
  steps: [
    {
      title: "一盃口 first",
      text: "This hand has a 役 built in: 一盃口, the same run twice. Tap all six 萬.",
      more: "一盃口 is 1 飜, closed hands only - a call loses it. Here it's the base; 立直 will stack its bonuses on top.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "1m2m3m",
        count: 6,
        right: "123萬 twice: 一盃口, 1 飜. Keep the hand closed - 立直 needs that too.",
        wrong: "Not that one - the same run twice is in 萬.",
      },
    },
    {
      at: "myTurn",
      text: "Not ready yet - one tile short. Throw a wind.",
      more: {
        all: "立直 on your very first throw, with no call before it, is 雙立直: 2 飜, not 1. You can't here - the hand isn't ready.",
        hktw: "Like your 天叮 / 地叮: 立直 on your very first throw is 雙立直 - 2 飜, not 1 - but here a call by anyone before it spoils it, not just your own. You can't here - the hand isn't ready.",
        both: "Like 港台's 天叮 / 地叮: 立直 on your very first throw is 雙立直 - 2 飜, not 1 - but here a call by anyone before it spoils it, not just your own. You can't here - the hand isn't ready.",
      },
      act: { kind: "discard", tiles: "2z4z", why: "Throw one of the lit winds." },
    },
    {
      at: "myTurn",
      title: "聽牌 Ready",
      text: "That 5索 makes you ready. Tap the two tiles you wait with.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "3b5b",
        count: 2,
        right: "35索: only 4索 fits between. One wait - but 立直 doesn't care how many.",
        wrong: "Not that one - find the two that want a tile between them.",
      },
    },
    {
      at: "myTurn",
      title: "立直",
      show: { waits: true },
      text: "Tap 立直, then throw the lit wind. Win before your next throw and that's 一發.",
      more: {
        all: "一發 (one shot): win within one go-round of your 立直 - by your next draw, or off a throw before it - with no call by anyone between. 1 飜.",
        hk: "No 立直 in 港式, so this is all new. 一發: win by your next draw, or off a throw before it, with no call by anyone between. 1 飜.",
        hktw: "Like 港台's 一發 after a 叮: win by your next draw, or off a throw before it. 1 飜 - but here a call by anyone between ends it.",
        both: "Like 港台's 一發 after a 叮: win by your next draw, or off a throw before it. 1 飜 - but here a call by anyone between ends it.",
      },
      act: { kind: "riichi", tiles: "2z4z", why: "Tap 立直, then the lit wind." },
    },
    {
      at: "myWin",
      title: "一發",
      show: { ring: ["riichi:0"] },
      text: "No call since your 立直 (ringed) - and your very next draw is 4索. Tap 自摸.",
      act: { kind: "selfDraw", why: "Tap 自摸 - it wins, in one shot." },
    },
    {
      at: "over",
      title: "The card",
      show: { lines: ["riichi", "ippatsu", "menzen-tsumo", "iipeikou", "ura"], dora: true },
      text: "立直, 一發, 自摸, 一盃口, 裏寶牌 1: 5 飜, a dealer 滿貫 - 4000 from each, and your stick back.",
      more: {
        all: "裏寶牌: after a 立直 win the tile under the indicator turns. It's 5筒, so 6筒 counts as dora - you hold one. Only 立直 hands get it.",
        hk: "裏寶牌: after a 立直 win the tile under the indicator turns - 5筒, so 6筒 is dora, and you hold one. 港式 has no dora at all.",
        hktw: "裏寶牌: after a 立直 win the tile under the indicator turns - 5筒, so 6筒 is dora, and you hold one. 港台 has no dora at all.",
      },
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "You 立直. 北 then 碰s 南's throw. Your next draw wins - is it 一發?",
      act: {
        kind: "quiz",
        options: [
          {
            label: "No - the 碰 ended it",
            right: true,
            why: { all: "Right - any call by anyone before your next draw ends 一發.", hktw: "Right - in 港台 it would still count, but here any call ends 一發." },
          },
          { label: "Yes - it's my next draw", why: { all: "No - a call by anyone in between ends 一發.", hktw: "No - that's 港台's 一發. Here a call by anyone in between ends it." } },
          { label: "Only if I win off a throw", why: "No - 自摸 or off a throw, the 碰 ends 一發 either way." },
        ],
      },
    },
    {
      at: "over",
      title: "Quick check",
      text: "When is a 立直 a 雙立直, worth 2 飜?",
      act: {
        kind: "quiz",
        options: [
          { label: "On your second throw, no call before", why: "No - only the very first throw: later it's a plain 立直, 1 飜." },
          { label: "On your first throw, no call before", right: true, why: "Right - ready from the deal: 雙立直, 2 飜." },
          { label: "With two tiles to wait on", why: "No - the wait doesn't matter, only when you declare." },
        ],
      },
    },
    {
      at: "over",
      text: "一發 1 飜, 裏寶牌 +1 each, 雙立直 2 飜: only a closed 立直 hand gets them. Next: 偶然役.",
      act: { kind: "finish" },
    },
  ],
};
