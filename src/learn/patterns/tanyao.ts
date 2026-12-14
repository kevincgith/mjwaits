// 入門 pattern: 斷么九 - only 2 to 8, and it holds open (喰斷). Shed a 東 and
// a 9萬, 碰 5索 off 西, and win off 南's 8萬: 斷么九 alone, 1 飜 30 符.

import type { Lesson } from "../coach";

export const tanyaoLesson: Lesson = {
  id: "tanyao",
  zh: "斷么九",
  en: "All simples",
  blurb: {
    all: "Only 2 to 8: the everyday 役 that still counts open",
    hk: "A 役 港式 lacks: all simples - and it counts open",
    hktw: "港台's 斷么 - a 役 here, and it still counts after a 碰",
    both: "港台's 斷么, a 役 港式 lacks - and it counts open",
  },
  rig: {
    hands: { 0: "234m6m567t33b55b9m1z" },
    // Your 14th is 7萬 (throw the 東); 南 9筒; 西 5索 (碰 - 北 skipped); you throw the 9萬; 南 8萬 - your win.
    stream: ["7m", "9t", "5b", "8m"],
    dora: ["9b"],
  },
  steps: [
    {
      at: "myTurn",
      title: "斷么九",
      text: {
        all: "斷么九: every tile 2 to 8 - no 1, 9 or honour. Tap the two tiles that rule it out.",
        hk: "New to 港式: 斷么九, every tile 2 to 8 - no 1, 9 or honour. Tap the two that rule it out.",
        hktw: "斷么九 is 港台's 斷么: every tile 2 to 8 - no 1, 9 or honour. Tap the two that rule it out.",
      },
      more: {
        all: "斷么九 (all simples): 1 飜. Every set and the pair too - one 1, 9 or honour anywhere and it's gone.",
        hk: "港式 has no 番 for all simples. In 日麻 it's 1 飜, and one of the commonest 役: every set and the pair 2 to 8.",
        hktw: "Like 港台's 斷么 台; in 日麻 it's 1 飜, and one of the commonest 役. Every set and the pair 2 to 8 - one 1, 9 or honour anywhere and it's gone.",
        both: "港式 has no 番 for it; 港台's 斷么 台 is the same rule. In 日麻 it's 1 飜, and one of the commonest 役: every set and the pair 2 to 8.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "9m1z",
        count: 2,
        right: "The 9萬 and the 東. Shed those two and everything left is 2 to 8.",
        wrong: "That one's 2 to 8 - look for a 9, a 1 or an honour.",
      },
    },
    {
      at: "myTurn",
      text: "One lone 東 makes nothing. Throw it.",
      more: "Three 東 would be 役牌 - twice for you, seat and round wind. One is just a stray.",
      act: { kind: "discard", tiles: "1z", why: "Throw the 東 first." },
    },
    {
      at: "myClaim",
      title: "喰斷 Open",
      light: "55b",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: {
        all: "西 threw 5索. Tap 碰: your hand opens - but 斷么九 still counts (喰斷).",
        hk: "西 threw 5索. Tap 碰: a call rules out 立直 and 平和, but 斷么九 still counts (喰斷).",
        hktw: "西 threw 5索. Tap 碰: a call rules out 立直 and 平和, but 斷么九 still counts (喰斷).",
      },
      more: {
        all: "No 役, no win off a throw (the 役 lesson) - and once you call, not even 自摸 helps: 門前清自摸 needs a closed hand. 斷么九 is 1 飜 closed or open, so you can call simples to get there.",
        hk: "In 港式 this 碰 costs only 門前清. In 日麻 it can cost the 役 itself (the 役 lesson) - not this one: 斷么九 is 1 飜 closed or open.",
        hktw: "In 港台 a 碰 costs the 門前清 台 and 斷么 stays. 日麻 too - a call can cost the 役 itself (the 役 lesson), but not this one: 斷么九 is 1 飜 closed or open.",
      },
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰. 555索 is all simples." },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Throw the 9萬: then every tile is 2 to 8. You wait on 5萬 or 8萬.",
      act: { kind: "discard", tiles: "9m", why: "Throw the 9萬 - it's what breaks 斷么九." },
    },
    {
      title: "Quick check",
      text: "You call one of these. Which keeps 斷么九?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "789m", why: "No - the 9 is a terminal." },
          { tiles: "234m", right: true, why: "Right - 2, 3 and 4: all simples." },
          { tiles: "555z", why: "No - 中 is an honour. Three 中 is 役牌, a 役 of its own." },
        ],
      },
    },
    {
      at: "myRon",
      title: "胡 Win",
      show: { seats: [1], ring: ["pond:1:last"] },
      light: "234m67m567t33b",
      text: "南 threw 8萬 - tap 胡. Open, and 斷么九 is your 役.",
      act: { kind: "claim", claim: "win", why: "That's your win - tap 胡." },
    },
    {
      at: "over",
      title: "The card",
      show: { lines: ["tanyao", "fu"] },
      text: "斷么九 alone: 1 飜 30 符 as dealer - 1500, all from 南.",
      more: {
        all: "Open, off a throw: 20 符, +2 for the open 555索, rounded up to 30. Small - but fast. In a closed hand it stacks with 立直 and 平和.",
        hk: "Small next to a 港式 big hand - but a 日麻 win only needs one 役, and calling simples gets you there fast. In a closed hand it stacks with 立直 and 平和.",
        hktw: "港台 pays any whole hand; 日麻 needs a 役 - and calling simples is the quickest way to one. In a closed hand it stacks with 立直 and 平和.",
      },
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "Which whole hand is 斷么九?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "234m567m345t678b99b", why: "No - the 99索 pair. The pair counts too." },
          { tiles: "123m567m345t678b55b", why: "No - 123萬 holds a 1. A run with a 1 or 9 breaks it too." },
          { tiles: "234m678m345t678b55b", right: true, why: "Right - every set and the pair, 2 to 8." },
        ],
      },
    },
    {
      at: "over",
      text: "斷么九: 2 to 8 only, open or closed - call for it. Next: 順子役.",
      act: { kind: "finish" },
    },
  ],
};
