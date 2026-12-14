// 入門 Learn 日麻: the lessons. Words are 漢字 and English - no kana.
// Seats: you are 0 and deal (東); 1 is 南 on your right, 2 西 across, 3 北
// on your left - the one you can 上 (吃) off. Each rig's stream is every
// draw in table order (see rig.ts); the lesson test plays each through.
//
// Show, then say: a step's line stays short (the test caps it) - the table
// points (`show`: rings, 現物, waits, lit result lines), the learner taps
// (`pick`), and the rest waits behind "Why?" (`more`).

import type { Lesson } from "./coach";

import { yakuhaiLesson } from "./patterns/yakuhai";
import { tanyaoLesson } from "./patterns/tanyao";
import { runsLesson } from "./patterns/runs";
import { tripletsLesson } from "./patterns/triplets";
import { flushLesson } from "./patterns/flush";
import { chiitoiLesson } from "./patterns/chiitoi";
import { luckLesson } from "./patterns/luck";
import { yakumanLesson } from "./patterns/yakuman";
import { dragonsLesson } from "./patterns/dragons";
import { chantaLesson } from "./patterns/chanta";
import { chinitsuLesson } from "./patterns/chinitsu";
import { ippatsuLesson } from "./patterns/ippatsu";
const tilesAndGoal: Lesson = {
  id: "tiles",
  part: "基本 The rules",
  zh: "牌與和牌",
  en: "Tiles and the goal",
  blurb: { all: "The tiles, red fives, and what a winning hand is", hk: "What's the same as 港式, red fives, and a first win", hktw: "13 tiles not 16, red fives, and a first win" },
  rig: {
    hands: { 0: "234m678t340b78b77z" },
    stream: ["4z", "1m", "9t", "2z", "9b"],
    dora: ["1z"],
  },
  steps: [
    {
      title: "牌 The tiles",
      text: {
        all: "136 tiles: 萬, 筒 and 索, each 1 to 9, and 字牌 honours. Four of each.",
        hk: "The same suits and honours as 港式 - but no flowers or seasons.",
        hktw: "No flowers, and a hand is 13 tiles, not 16.",
      },
      more: {
        all: "Three suits numbered 1 to 9 - 萬 characters, 筒 dots and 索 bamboo - and the 字牌 honours: the winds 東南西北 and the dragons 中發白. Four of each: 136 tiles.",
        hktw: "The set is 136 tiles: the suits 萬筒索 and the honours 東南西北中發白 - no flowers.",
      },
      act: { kind: "next" },
    },
    {
      only: ["new"],
      text: "萬 are characters, 筒 dots, 索 bamboo. Tap your three 筒.",
      act: { kind: "pick", on: "hand", tiles: "678t", count: 3, right: "Those are 筒 - dots. Your 234 are 萬; the rest of the suits are 索.", wrong: "Not a 筒 - look for dots." },
    },
    { only: ["new"], light: "77z", text: "字牌 make no runs - only three the same, or a pair. These are 白.", act: { kind: "next" } },
    {
      title: "赤寶牌 Red fives",
      text: { all: "One of your 5索 is red. Tap it.", hk: "New for 港式 players: a red 5. Tap yours.", hktw: "New for 港台 players: a red 5. Tap yours." },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "0b",
        right: "A red 5 plays as a 5 but adds 1 han to a win - a 寶牌, a bonus tile.",
        wrong: "Not that one - look for the red 5.",
      },
      more: "Han: a step up in what a win scores (lesson 8). There are three red fives - one each in 萬, 筒 and 索.",
    },
    {
      at: "myTurn",
      title: "Your turn",
      text: "Your draw is the 北 at the right end - it fits nothing. Tap it twice to throw.",
      more: "You're 東, the dealer, so you start with 14 tiles. One tap lifts a tile; a second throws it.",
      act: { kind: "discard", tiles: "4z", why: "Keep that one - throw the 北." },
    },
    {
      title: "和 The goal",
      text: {
        all: "Win: four sets (three in a row, or three the same) and a pair. Tap the two tiles not in one yet.",
        hk: "As in 港式: four sets and a pair. Tap the two tiles not in one yet.",
        hktw: "Four sets and a pair, not five. Tap the two tiles not in one yet.",
      },
      more: { all: "A set is three in a row in one suit (順子, a run), or three the same (刻子, a triplet). A pair is two the same. 14 tiles in all.", hk: "Plus 七對子, seven pairs - in lesson 4." },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "78b",
        count: 2,
        right: "78索 wants 6索 or 9索 - one more set and you've won. The rest: 234萬, 678筒, 345索 and the 白 pair.",
        wrong: "That one's already in a set or the pair - find two that aren't.",
      },
    },
    {
      title: "Quick check",
      text: "Which of these is a set?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "345t", right: true, why: "Yes - three in a row, one suit: a run (順子)." },
          { tiles: "79m", why: "No - a set is three tiles, in a row or the same." },
          { tiles: "123z", why: "No - honours never make runs." },
        ],
      },
    },
    {
      at: "myWin",
      title: "自摸 A win",
      light: "789b",
      text: "9索 makes 789索: four sets and a pair. Tap 自摸.",
      act: { kind: "selfDraw", why: "That's a winning hand - tap 自摸." },
    },
    {
      at: "over",
      show: { lines: ["menzen-tsumo", "red"] },
      text: {
        all: "You won. The lit lines are what it scored - every win needs a 役 (lesson 4).",
        hk: "You won. Not 起糊 番: a 日麻 win needs a 役 - the lit lines (lesson 4).",
        hktw: "You won. Unlike 港台, a 日麻 win needs a 役 - the lit lines (lesson 4).",
      },
      more: "門前清自摸: a self-draw with no calls - a 役. The red 5 is a bonus, not a 役: bonus tiles never count toward that one 役.",
      act: { kind: "finish" },
    },
  ],
};

const aTurn: Lesson = {
  id: "turn",
  zh: "一巡",
  en: "A turn",
  blurb: { all: "Draw, keep what helps, throw what doesn't", hk: "Turns, ponds and 摸切 - mostly as you know", hktw: "Turns without 補花, ponds and 摸切" },
  rig: {
    hands: { 0: "45m123t678t345b1z5z" },
    stream: ["7z", "9m", "1b", "2z", "9b", "8m", "9t", "3z", "3m", "4z", "6z", "2m", "6m"],
    dora: ["8b"],
  },
  steps: [
    {
      title: "一巡 A turn",
      text: {
        all: "Draw one, throw one, round to your right. Tap who plays after you.",
        hk: "Draw one, throw one - no flowers, so no 補花. Tap who plays after you.",
        hktw: "Draw one, throw one - no flowers, so no 補花. Tap who plays after you.",
      },
      act: { kind: "pick", on: "seat", seats: [1], right: "南, on your right: play goes 東 → 南 → 西 → 北.", wrong: "Round to your right - who sits there?" },
    },
    {
      at: "myTurn",
      light: "1z5z7z",
      text: "Throw a lone honour - they're lit.",
      more: "A lone honour fits nothing yet. Your other tiles are sets, or close to one: 45萬 waits for 3萬 or 6萬.",
      act: { kind: "discard", tiles: "1z5z7z", why: "Keep that - it's in a set, or close. Throw a lit honour." },
    },
    {
      title: "河 Your pond",
      text: "Your tile went to your pond, face up for all. Tap it there.",
      more: "Ponds go in rows of six, kept in order - in 日麻 the order matters (the 防守 lesson).",
      act: { kind: "pick", on: "pond", seat: 0, tiles: "1z5z7z", right: "Your pond: everyone sees every throw - and reads your hand from it.", wrong: "Not that one - your own pond, the tile you just threw." },
    },
    {
      at: "myTurn",
      title: "摸切 Draw and throw",
      text: "Your draw, 9索, fits nothing - throw it straight back (摸切).",
      act: { kind: "discard", tiles: "9b", why: "Throw the 9索 you just drew." },
    },
    {
      at: "myTurn",
      light: "1z5z7z",
      text: "3萬 makes 345萬. Throw another lit honour.",
      act: { kind: "discard", tiles: "1z5z7z", why: "Keep your sets - throw a lit honour." },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "6萬 joins 345萬. Throw your last honour: back to 13 tiles, one from winning.",
      more: { all: "You draw to 14 and throw back to 13, every turn. Lift a tile: the triangle says it leaves you ready.", hktw: "Draw to 14, throw back to 13 - not 港台's 16. Lift a tile: the triangle says it leaves you ready." },
      act: { kind: "discard", tiles: "1z5z7z", why: "Keep 3456萬 - throw your last honour." },
    },
    {
      show: { ring: ["pond:1:last", "pond:2:last", "pond:3:last"] },
      text: "Draw, keep, throw. Their ponds (ringed, latest) show what they don't need.",
      more: "Later, the ponds show what's safe to throw when someone is about to win (the 防守 lesson).",
      act: { kind: "finish" },
    },
  ],
};

const calls: Lesson = {
  id: "calls",
  zh: "碰 上 槓",
  en: "Calls",
  blurb: { all: "Taking a thrown tile: 碰, 上 and 槓 - and when to pass", hk: "Calls as in 港式, and what an open hand costs in 日麻", hktw: "Calls, closed kongs, and what an open hand costs" },
  rig: {
    hands: { 0: "55t34m6799b111z4z7z" },
    // 東's 南; 南 9m, 西 5t (碰); you throw; 南 1t, 西 2t, 北 5m (上); you throw; 南 8m, 西 9b (pass); 北 3z; you draw the 4th 東.
    stream: ["2z", "9m", "5t", "1t", "2t", "5m", "8m", "9b", "3z", "1z"],
    dora: ["9t", "3m"],
    rinshan: ["6b"],
  },
  steps: [
    {
      title: "鳴 Calls",
      text: {
        all: "Take a thrown tile: 碰 three the same, 槓 four - off anyone. 上 a run: off one seat only. Tap it.",
        hk: "Calls as you know - 上 off one seat only. Tap it.",
        hktw: "Calls as you know - 上 off one seat only. Tap it.",
      },
      more: "上 (吃) only off the player on your left, who plays just before you.",
      act: { kind: "pick", on: "seat", seats: [3], right: "北, on your left - they play just before you. 碰 and 槓 are off anyone.", wrong: "Not them - 上 only off the player just before you." },
    },
    { at: "myTurn", text: "Throw the lone 南 you drew.", act: { kind: "discard", tiles: "2z", why: "Throw the 南 for now." } },
    {
      at: "myClaim",
      title: "碰 Pung",
      light: "55t",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 5筒, and you hold two. Tap 碰.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      text: "A call skips your draw, but you must throw. Throw a lone honour.",
      more: "The 碰 lies face up, one tile turned to show who it came from.",
      act: { kind: "discard", tiles: "4z7z", why: "Throw a lone honour - 北 or 白." },
    },
    {
      at: "myClaim",
      title: "上 Chow",
      light: "34m",
      show: { seats: [3], ring: ["pond:3:last"] },
      text: "北 threw 5萬 - with your 34萬, a run. Tap 上.",
      act: { kind: "claim", claim: "chow", why: "Take it - tap 上." },
    },
    {
      at: "myTurn",
      text: "Throw your last lone honour.",
      more: "食替: after a call, the tile you took can't go straight back - nor the run's other end. Take 5萬 with 34萬, and 5萬 and 2萬 are barred that turn; barred tiles dim.",
      act: { kind: "discard", tiles: "4z7z", why: "Throw the lone honour." },
    },
    {
      title: "副露 An open hand",
      text: {
        all: "Your hand's open now: no 立直, and some 役 are gone.",
        hk: "Open costs more here: no 立直, and with no 役 left, no win.",
        hktw: "Open costs more here: no 立直, and with no 役 left, no win.",
      },
      more: {
        all: "An open hand can still win - but some scoring patterns (役, lesson 4) and declaring ready (立直, lesson 5) need a closed hand.",
        hk: "In 港式 opening costs little - 門前清's 番 at most, and with flowers in play not even that. In 日麻 it can cost the win itself (lesson 4).",
        hktw: "In 港台 it costs the 門前清 台. In 日麻 it can cost the win itself (lesson 4).",
      },
      act: { kind: "next" },
    },
    {
      at: "myClaim",
      title: "過 Pass",
      light: "6799b",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "Don't 碰 the 9索: it breaks your 99索 pair and the 5/8索 wait of 67索. Tap 過.",
      more: "With 67索 you wait on 5索 or 8索. After a 碰 you'd be down to a one-tile wait.",
      act: { kind: "claim", claim: "pass", why: "Pass this one - tap 過." },
    },
    {
      at: "myTurn",
      title: "暗槓 A closed kong",
      light: "1z",
      text: "The fourth 東! Tap 槓. 東 is your seat wind and the round's: 役牌, twice.",
      more: {
        all: "A kong counts as a set; you draw a replacement from the back of the wall. A closed kong doesn't open a hand - but your 碰 and 上 already did.",
        hktw: "As in 港台 - laid face up here, two tiles turned down. It doesn't open a hand - your 碰 and 上 already did.",
      },
      act: { kind: "concealedKong", why: "Make the kong - tap 槓." },
    },
    {
      at: "myTurn",
      light: "6b9b",
      show: { dora: true },
      text: "A kong adds a dora indicator (ringed). Throw the 6索 or a 9索.",
      more: "Dora are bonus tiles for everyone (lesson 7). Your replacement tile is at the right end; either throw leaves you one tile from winning.",
      act: { kind: "discard", tiles: "6b9b", why: "Throw the 6索 or a 9索." },
    },
    { text: "That's calling: 碰, 上, 槓 - and passing. Next: 役.", act: { kind: "finish" } },
  ],
};

const yaku: Lesson = {
  id: "yaku",
  zh: "役",
  en: "Yaku",
  blurb: { all: "Why a whole hand may not win: every win needs a 役", hk: "Not 起糊 番 but one 役 - and 寶牌 don't count", hktw: "Why a complete hand may not win in 日麻" },
  rig: {
    hands: { 0: "111m99m456t789b13b" },
    // You throw the 白; 南 9筒, 西 2索 (no 役: no win), 北 東; you draw the other 2索.
    stream: ["7z", "9t", "2b", "1z", "2b"],
    dora: ["4z"],
  },
  steps: [
    {
      at: "myTurn",
      title: "役 Yaku",
      text: {
        all: "A win needs a 役, a scoring pattern - sets and a pair alone don't win. Throw the 白.",
        hk: "Not 起糊 番 but one 役, a scoring pattern. Throw the 白.",
        hktw: "港台 pays any whole hand; 日麻 needs a 役, a scoring pattern. Throw the 白.",
      },
      more: { all: "Bonus tiles (寶牌, like the red fives) never count toward it.", hktw: "Bonus tiles (寶牌) don't count toward it." },
      act: { kind: "discard", tiles: "7z", why: "Throw the 白 - it fits nothing." },
    },
    {
      title: "Quick check",
      text: "斷么九 allows only 2 to 8. Tap a tile that rules it out.",
      more: {
        all: "立直: declare ready (next lesson). 門前清自摸: win on your own draw. 平和: all runs, a two-sided wait (45 on 3 or 6), a pair that isn't 役牌. 七對子: seven different pairs (2 han); 國士無雙 - one of each 1, 9 and honour, plus a pair - wins too. 斷么九: only 2 to 8. 役牌: three of a dragon, or of your seat's or the round's wind - both 東 for you here.",
        hk: "港式's 自摸 scores open or closed; 日麻's 門前清自摸 only with no calls. 平和 is like 平糊 but also a two-sided wait and a pair that isn't 役牌. 七對子 counts here always; 國士無雙 (十三么) wins too. 役牌 as in 港式; 斷么九 (only 2 to 8) is new.",
        hktw: "門前清自摸: win on your own draw, no calls. 平和: all runs, a two-sided wait, a pair that isn't 役牌. 七對子 is 日麻's pairs hand (港台's is 嚦咕嚦咕); 國士無雙 (十三么) wins too. 斷么九: only 2 to 8. 役牌: a dragon, or your seat's or the round's wind.",
      },
      act: {
        kind: "pick",
        on: "hand",
        tiles: "1m9m1b9b",
        right: "No 斷么九 - and no dragon or wind triplet for 役牌. No 役 at all. A 2索 would fill 1_3索 - watch.",
        wrong: "That one's fine for 斷么九 - find a 1 or a 9.",
      },
    },
    {
      at: "missedWin",
      title: "無役 No 役",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: {
        all: "西's 2索 completes you - but 胡, the win-off-a-throw button, is grey: no 役.",
        hk: "Like a hand short of 起糊: 胡 stays grey - no 役, no win off a discard.",
        hktw: "In 港台 you'd win now. Here 胡 is grey: no 役.",
      },
      act: { kind: "next" },
    },
    {
      at: "myWin",
      title: "門前清自摸",
      text: "Your own draw, no calls: that's a 役, 門前清自摸. Tap 自摸.",
      act: { kind: "selfDraw", why: "Tap 自摸 - this one's a win." },
    },
    {
      at: "over",
      show: { lines: ["menzen-tsumo"] },
      text: "One 役 (lit) - a win. Next: 立直, a 役 you declare.",
      more: "That's why a closed hand matters: 門前清自摸 and 立直 give it a 役.",
      act: { kind: "finish" },
    },
  ],
};

const riichi: Lesson = {
  id: "riichi",
  zh: "立直",
  en: "Riichi",
  blurb: { all: "Declare ready: a 1000 stick, a locked hand, and a 役", hk: "日麻's best-known 役 - nothing like it in 港式", hktw: "Like 叮, but closed hands only, and it costs a stick", both: "Like 港台's 叮 - but closed only, a stick, and a 役" },
  rig: {
    hands: { 0: "123m567m345t77b68b" },
    // You throw the 南 (立直 on your very first throw would be 雙立直); 南 東, 西 9筒, 北 西;
    // you 立直 with the 發; 南 8萬, 西 9萬, 北 7索 - your win.
    stream: ["2z", "1z", "9t", "3z", "6z", "8m", "9m", "7b"],
    dora: ["9t"],
    ura: ["4z"],
  },
  steps: [
    {
      title: "立直 Riichi",
      text: {
        all: "Closed and one tile from winning (聽牌)? Declare 立直: it costs a 1000 stick, and it's a 役.",
        hk: "New to 港式: declare a closed, ready hand - 立直. It costs a 1000 stick, and it's a 役.",
        hktw: "Like 叮 - but closed hands only, it costs a 1000 stick, and it's a 役.",
        both: "Like 港台's 叮 - but closed hands only, it costs a 1000 stick, and it's a 役.",
      },
      more: {
        all: "Your hand then locks: every draw goes out unless it wins. You need 1000 points and at least 4 tiles left in the wall.",
        hktw: "No 碰, 上 or open 槓 (a closed kong is fine). Pass up a win after it and only wins off discards are lost - 自摸 still wins (lesson 6).",
      },
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      show: { waits: true },
      text: "You already wait on 7索. Throw the 南 for now - lift a tile to see your wait.",
      more: "Declaring on your very first throw is 雙立直 - 2 飜, not 1. It's rare, so this lesson shows the plain 立直: the 南 goes first.",
      act: { kind: "discard", tiles: "2z", why: "Throw the 南 for now." },
    },
    {
      at: "myTurn",
      title: "宣言 Declare",
      show: { waits: true },
      text: "No 役 for a 胡 yet. Make one: tap 立直, then the 發.",
      more: "123萬 has a 1 (no 斷么九), and 68索 waits on one tile, not two (no 平和).",
      act: { kind: "riichi", tiles: "6z", why: "Declare with the 發 - tap 立直, then the 發." },
    },
    {
      title: "鎖 Locked",
      show: { ring: ["riichi:0"] },
      text: "Stick out, tile sideways (ringed), hand locked: your draws go out by themselves.",
      more: "Unless a draw wins - or makes a closed kong that keeps your wait, which is yours to choose.",
      act: { kind: "next" },
    },
    {
      at: "myRon",
      title: "胡 Win",
      show: { seats: [3], ring: ["pond:3:last"] },
      text: "北 threw 7索 - your tile. Tap 胡: 立直 is your 役.",
      act: { kind: "claim", claim: "win", why: "That's your win - tap 胡." },
    },
    {
      at: "over",
      show: { lines: ["riichi", "ippatsu"] },
      text: "立直 and 一發 (lit) - and your stick comes back. Next: 振聽.",
      more: "一發: a win within one go-around of declaring, with no call between.",
      act: { kind: "finish" },
    },
  ],
};

const furitenLesson: Lesson = {
  id: "furiten",
  zh: "振聽",
  en: "Furiten",
  blurb: { all: "Why your own discards can stop a win", hk: "A rule 港式 doesn't have: your discards matter", hktw: "Like 過水, but your discards count too", both: "Like 過水, but your discards count too" },
  rig: {
    hands: { 0: "345m678t234b567b5z" },
    // 斷么九 once the 中 goes, so only 振聽 stops a win off a discard.
    // You draw 6萬 (throw it); 南 東, 西 9筒, 北 南; you draw 6萬 (throw the 中); 南 白, 西 3萬 (振聽), 北 北; you draw 3萬.
    stream: ["6m", "1z", "9t", "2z", "6m", "7z", "3m", "4z", "3m"],
    dora: ["9b"],
  },
  steps: [
    {
      title: "振聽 Furiten",
      text: {
        all: "Your own discards can stop a win. Watch.",
        hk: "A rule 港式 lacks: your own discards can stop a win. Watch.",
        hktw: "Like 過水 - but your own discards count too. Watch.",
        both: "Like 港台's 過水 - but your own discards count too. Watch.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "You wait on the 中 for a pair. Throw the 6萬 you drew.", act: { kind: "discard", tiles: "6m", why: "Throw the 6萬 this time." } },
    {
      at: "myTurn",
      show: { waits: true },
      text: "Another 6萬. Throw the 中: then 3456萬 waits on 3萬 or 6萬.",
      act: { kind: "discard", tiles: "5z", why: "Throw the 中 - 3456萬 waits on two tiles." },
    },
    {
      title: "Your discards",
      text: "You wait on 3萬 or 6萬. Tap the one already in your pond.",
      act: {
        kind: "pick",
        on: "pond",
        seat: 0,
        tiles: "6m",
        right: "That's 振聽: a wait in your pond - no win off any discard. 自摸 still wins.",
        wrong: "Not that one - which of your waits did you throw?",
      },
      more: "Not even on your other tile: while any tile you wait on is in your pond, every win off a discard is barred.",
    },
    {
      at: "missedWin",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 3萬 - 斷么九 would win, but you're 振聽: 胡 stays grey.",
      act: { kind: "next" },
    },
    {
      at: "myWin",
      text: "Your own 3萬: 自摸 still wins in 振聽. Tap it.",
      act: { kind: "selfDraw", why: "Tap 自摸 - it wins even in 振聽." },
    },
    {
      title: "Quick check",
      at: "over",
      text: "You wait on 2索 or 5索, with a 5索 in your pond. Can you win off 南's 2索?",
      act: {
        kind: "quiz",
        options: [
          { label: "Yes", why: "No - any wait in your pond bars them all." },
          { label: "No", right: true, why: "Right: 振聽 bars every wait off a discard. Only 自摸 wins." },
        ],
      },
    },
    {
      at: "over",
      text: "Let a winning tile pass and you're 振聽 too - till your own next throw.",
      more: {
        all: "After 立直, a passed win keeps you 振聽 for the rest of the hand. So before 立直, check your discards.",
        hk: "Unlike 蘇州過後無艇搭, every wait is barred, not just that tile - and after 立直 for the rest of the hand. A 自摸 still wins.",
        both: "Unlike 蘇州過後無艇搭, every wait is barred, not just that tile - and after 立直 for the rest of the hand. Unlike 過水, a 自摸 still wins.",
        hktw: "After 立直, for the rest of the hand. Unlike 過水 or a 叮's passed win, a 自摸 still wins.",
      },
      act: { kind: "finish" },
    },
  ],
};

const dora: Lesson = {
  id: "dora",
  zh: "寶牌",
  en: "Dora",
  blurb: { all: "Bonus tiles: the indicator, red fives and 裏寶牌", hk: "Bonus tiles 港式 doesn't have - and why they aren't 役", hktw: "Bonus tiles 港台 doesn't have - and why they aren't 役" },
  rig: {
    hands: { 0: "340m678m33t789t57b" },
    // You throw the 南; 南 西, 西 9萬, 北 8筒; you 立直 with the 東; 南 北, 西 8萬, 北 9筒; you draw 6索.
    stream: ["2z", "3z", "9m", "8t", "1z", "4z", "8m", "9t", "6b"],
    dora: ["2t"],
    ura: ["2m"],
  },
  steps: [
    {
      title: "寶牌 Dora",
      show: { dora: true },
      light: "33t",
      text: {
        all: "The ringed indicator is 2筒, so 3筒 is dora: +1 han each in a win.",
        hk: "New to you: dora. The ringed indicator is 2筒, so 3筒 is dora - +1 han each.",
        hktw: "New to you: dora. The ringed indicator is 2筒, so 3筒 is dora - +1 han each.",
      },
      act: { kind: "next" },
    },
    {
      title: "下一張 The next tile",
      show: { dora: true },
      text: "Count on and wrap: 9 → 1, 北 → 東, 中 → 白. Each 槓 adds an indicator.",
      more: "Winds go 東 南 西 北 and back to 東; dragons 白 發 中 and back to 白.",
      act: { kind: "next" },
    },
    {
      title: "Quick check",
      text: "The indicator is 北. Which tile is dora?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "1z", right: true, why: "Right - the winds wrap round to 東." },
          { tiles: "4z", why: "No - it points at the next tile." },
          { tiles: "5z", why: "No - winds and dragons stay apart." },
        ],
      },
    },
    {
      title: "Quick check",
      text: "The indicator is 9萬. Which tile is dora?",
      act: {
        kind: "quiz",
        options: [
          { tiles: "8m", why: "No - the tile after, not before." },
          { tiles: "1m", right: true, why: "Right - 9 wraps round to 1." },
          { label: "None", why: "No - the suits wrap: 1萬 is dora." },
        ],
      },
    },
    {
      text: "Tap every dora in your hand - red 5s count.",
      act: {
        kind: "pick",
        on: "hand",
        tiles: "3t0m",
        count: 3,
        right: "3 han of bonus - but 寶牌 aren't 役: still no win off a discard.",
        wrong: "Not dora - look for 3筒, and the red 5.",
      },
    },
    { at: "myTurn", show: { waits: true }, text: "Throw the 南. You wait on 6索.", act: { kind: "discard", tiles: "2z", why: "Throw the 南." } },
    {
      at: "myTurn",
      text: "Give it a 役: tap 立直, then the 東.",
      act: { kind: "riichi", tiles: "1z", why: "Tap 立直, then the 東." },
    },
    { at: "myWin", text: "6索 - tap 自摸.", act: { kind: "selfDraw", why: "Tap 自摸." } },
    {
      at: "over",
      title: "裏寶牌 Ura dora",
      show: { lines: ["dora", "ura", "red"] },
      text: "A 立直 win turns up 裏寶牌: 2萬 here, so your 3萬 counts. Lit: every bonus.",
      more: "裏寶牌 lie under each indicator. On the card: 立直, 一發, 門前清自摸, 寶牌 2, 裏寶牌 1 and the red 5. Next: what a win is worth.",
      act: { kind: "finish" },
    },
  ],
};

const scoring: Lesson = {
  id: "scoring",
  zh: "計分",
  en: "Scoring",
  blurb: { all: "飜 and 符 into points, the limits, the dealer's half again", hk: "番 you know - here 飜 and 符, and limits from 滿貫 up", hktw: "Not 台: 飜 and 符, and limits from 滿貫 up" },
  rig: {
    hands: { 0: "234m567m345t67b88b" },
    // You throw the 東; 南 南, 西 西, 北 北; you 立直 with the 9萬; 南 1筒, 西 9筒, 北 白; your 1萬 goes out; 南 5索 - your win.
    stream: ["1z", "2z", "3z", "4z", "9m", "1t", "9t", "7z", "1m", "5b"],
    dora: ["9b"],
    ura: ["4z"],
  },
  steps: [
    {
      title: "飜 and 符",
      text: {
        all: "A win is worth its han (飜: 役 + 寶牌) and 符. The table counts 符 for you.",
        hk: "Like 番 into points - but 符 count too. 飜: 役 + 寶牌. The table counts 符 for you.",
        hktw: "Not 台 added up: 飜 (役 + 寶牌) and 符. The table counts 符 for you.",
      },
      more: "飜 (han): the 役 and 寶牌 added up. 符 (fu): points for how the hand is built and won.",
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      title: "平和",
      text: "平和: all runs, a plain pair, a wait open at both ends. Tap the two tiles you wait with.",
      act: { kind: "pick", on: "hand", tiles: "67b", count: 2, right: "67索: open at both ends, 5索 or 8索 - 平和's wait.", wrong: "Not that one - which two want a third at either end?" },
    },
    { at: "myTurn", show: { waits: true }, text: "One tile off: 5索 or 8索. Throw the 東.", act: { kind: "discard", tiles: "1z", why: "Throw the 東." } },
    { at: "myTurn", text: "Tap 立直, then throw the 9萬.", act: { kind: "riichi", tiles: "9m", why: "Tap 立直, then the 9萬." } },
    { at: "myRon", show: { seats: [1], ring: ["pond:1:last"] }, text: "南 threw 5索 - tap 胡.", act: { kind: "claim", claim: "win", why: "Tap 胡 - it's your win." } },
    {
      at: "over",
      title: "The card",
      show: { lines: ["riichi", "pinfu", "tanyao", "fu"] },
      text: "3 飜 30 符 as dealer: 5800, all from 南 - and your stick comes back.",
      more: "Off a discard, the thrower pays the whole win.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "滿貫 and up",
      text: "5800 is small. Big hands hit limits: 滿貫 is 8000 - 12000 for a dealer.",
      more: "Not dealer: 滿貫 8000 (5 飜, or 3-4 with lots of 符), 跳滿 12000 (6-7), 倍滿 16000 (8-10), 三倍滿 24000 (11-12), 役滿 32000. A dealer gets half again: 12000, 18000, 24000, 36000, 48000.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "Neither of you is dealer; they win a 滿貫 off your discard. You pay?",
      act: {
        kind: "quiz",
        options: [
          { label: "8000", right: true, why: "Right - the thrower pays all of a non-dealer 滿貫." },
          { label: "4000", why: "No - the thrower pays the whole win." },
          { label: "12000", why: "No - 12000 is a dealer's 滿貫." },
        ],
      },
    },
    {
      at: "over",
      title: "Quick check",
      text: "A player who isn't dealer wins a 滿貫 by 自摸. The dealer pays?",
      act: {
        kind: "quiz",
        options: [
          { label: "4000", right: true, why: "Right - dealer 4000, the other two 2000 each." },
          { label: "2000", why: "No - the dealer pays the bigger share." },
          { label: "8000", why: "No - a 自摸 is split between all three." },
        ],
      },
    },
    { at: "over", text: "飜 and 符, limits, the dealer's half again, a 自摸 split. Next: the 役 patterns.", act: { kind: "finish" } },
  ],
};

const defence: Lesson = {
  id: "defence",
  part: "實戰 At the table",
  zh: "防守",
  en: "Defence",
  blurb: { all: "When someone 立直s: 現物 and 筋", hk: "Reading a 立直: 現物 and 筋", hktw: "Reading a 立直: 現物 and 筋" },
  rig: {
    hands: { 0: "47m135t79t2678b14z", 1: "234m567t789t11z45b" },
    // You throw the 白; 南 4萬, 西 南, 北 8萬; you throw a 1筒; 南 立直 with the 發; 西 西, 北 9筒;
    // you draw 6索 (throw a 現物); 南 8萬, 西 南, 北 中; you draw 3索 (another 現物).
    stream: ["7z", "4m", "2z", "8m", "1t", "6z", "3z", "9t", "6b", "8m", "2z", "5z", "3b"],
    dora: ["9b"],
    riichi: { 1: 2 },
  },
  steps: [
    {
      title: "防守 Defence",
      text: {
        all: "Throw someone's winning tile and you pay all of it.",
        hk: "As you know, dealing in costs - here the thrower pays the whole win.",
        hktw: "As you know, dealing in costs - here the thrower pays the whole win.",
      },
      more: "When another player declares 立直 they're ready - and if your hand is far off, it's time to throw safe.",
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw the 白 you drew.", act: { kind: "discard", tiles: "7z", why: "Throw the 白." } },
    { at: "myTurn", text: "Throw the 1筒.", act: { kind: "discard", tiles: "1t", why: "Throw a 1筒." } },
    {
      at: "myTurn",
      title: "立直!",
      show: { ring: ["riichi:1"], seats: [1] },
      text: "南 declared 立直 - the sideways tile. You're far off: defend.",
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      title: "現物 Safe tiles",
      show: { safe: 1 },
      text: "Lit: 南's own throws, and every throw since their 立直 - safe (現物). Throw one.",
      more: "南 can't win on a tile in their own pond (振聽), nor on one they let pass after 立直. Yours: 4萬 (their own) and 9筒 (北's, after the 立直).",
      act: { kind: "discard", tiles: "4m9t", why: "Not that - it could be their tile. Throw a 現物: 4萬 or 9筒." },
    },
    {
      title: "筋 Suji",
      show: { safe: 1 },
      text: "南 threw 4萬 before 立直. Tap your 筋 tile: not 現物, but safer.",
      more: "筋 runs 1-4-7, 2-5-8, 3-6-9 in a suit. A 56萬 wait (on 4 or 7) would be 振聽 on 南's 4萬, so 7萬 can only lose to rarer waits.",
      act: { kind: "pick", on: "hand", tiles: "7m", right: "7萬: three on from 4萬. Safer, not safe - 68萬, 89萬 or a 7萬 pair could still want it.", wrong: "Not that - count three on from 南's 4萬." },
    },
    { at: "myTurn", show: { safe: 1 }, text: "Throw your other 現物.", act: { kind: "discard", tiles: "4m9t", why: "Throw your other 現物 - 4萬 or 9筒." } },
    {
      text: "In a game, hold a 立直 player's name card to light their 現物 like this.",
      more: "Against a 立直 with a slow hand: 現物 first, then 筋 and honours already out. Fold, and save the points for a hand you can win. Next: the match.",
      act: { kind: "finish" },
    },
  ],
};

const match: Lesson = {
  id: "match",
  zh: "一場",
  en: "The match",
  blurb: { all: "Points from 25000, the dealer's turn, 連莊, 本場 and 流局", hk: "Points not 番 money: 連莊, 本場, 流局", hktw: "Points from 25000: 連莊, 本場, 流局" },
  rig: {
    hands: { 0: "55z234m678t34b99m1z" },
    // You throw the 白; 南 南, 西 中 (碰); you throw the 東; 南 9筒, 西 1筒, 北 5索 - your win.
    stream: ["7z", "2z", "5z", "9t", "1t", "5b"],
    dora: ["9b"],
  },
  steps: [
    {
      title: "一場 A match",
      text: "Everyone starts at 25000. Highest at the end wins.",
      more: {
        all: "The dealer (親) moves round the table: 東風戰 is one round - the deal goes once round, longer when a dealer keeps it - and 半莊 two, 東 then 南. If anyone drops below 0 (飛), the game ends there.",
        hk: "Like 港式, rounds and dealers - but kept in points. 東風戰 is one round (the deal goes once round, longer when a dealer keeps it), 半莊 two. Anyone below 0 (飛) ends it early.",
        hktw: "Like 港台, rounds and dealers - but kept in points. 東風戰 is one round (the deal goes once round, longer when a dealer keeps it), 半莊 two. Anyone below 0 (飛) ends it early.",
        both: "Like 港式 and 港台, rounds and dealers - but kept in points. 東風戰 is one round (the deal goes once round, longer when a dealer keeps it), 半莊 two. Anyone below 0 (飛) ends it early.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw the 白 you drew.", act: { kind: "discard", tiles: "7z", why: "Throw the 白." } },
    {
      at: "myClaim",
      light: "55z",
      show: { seats: [2], ring: ["pond:2:last"] },
      text: "西 threw 中. Three 中 is 役牌 - a 役 even open. Tap 碰.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    { at: "myTurn", show: { waits: true }, text: "Throw the 東. You wait on 2索 or 5索.", act: { kind: "discard", tiles: "1z", why: "Throw the 東." } },
    { at: "myRon", show: { seats: [3], ring: ["pond:3:last"] }, text: "北 threw 5索 - tap 胡.", act: { kind: "claim", claim: "win", why: "Tap 胡." } },
    {
      at: "over",
      title: "連莊",
      show: { lines: ["chun"] },
      text: "The dealer won: you deal again (連莊), with 1 本場 - 300 more on the next win.",
      more: "When anyone else wins, the deal passes to the right.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "流局: the wall runs out, nobody wins. You're dealer and ready; the rest aren't. Then?",
      act: {
        kind: "quiz",
        options: [
          { label: "You deal again", right: true, why: "Right - a ready dealer keeps the deal; the not-ready pay 3000 between them." },
          { label: "The deal passes", why: "No - only if the dealer isn't ready." },
          { label: "Nobody pays", why: "No - the not-ready pay the ready 3000 between them." },
        ],
      },
    },
    {
      at: "over",
      title: "Quick check",
      text: "Someone declared 立直, then 流局. Where does their 1000 stick go?",
      act: {
        kind: "quiz",
        options: [
          { label: "Stays for the next win", right: true, why: "Right - the next winner takes every stick out." },
          { label: "Back to them", why: "No - a stick put up stays out." },
          { label: "To the dealer", why: "No - it waits for the next winner." },
        ],
      },
    },
    { at: "over", text: "Points, dealers, 連莊, 本場, sticks. Last: a hand of your own.", act: { kind: "finish" } },
  ],
};

const freeHand: Lesson = {
  id: "free",
  zh: "實戰",
  en: "A hand of your own",
  blurb: { all: "A whole hand against Play's bots, the hint on", hk: "A whole hand against Play's bots, the hint on", hktw: "A whole hand against Play's bots, the hint on" },
  rig: { hands: {}, stream: [] },
  free: true,
  steps: [
    {
      title: "實戰 Your hand",
      text: "A whole hand against Play's bots - they call, 立直 and win. Play it your way.",
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      title: "聽 The help",
      text: "Gold bar: a good throw. Red: risky. Triangle: leaves you ready - lift it to see the wait.",
      more: "The card over a lifted tile shows each wait, how many are left, and the win's 飜. 無役: no 役 yet - closed, 立直 or 自摸 still wins; open, it can't win as it stands.",
      act: { kind: "next" },
    },
    {
      text: "Find a 役: stay closed for 立直, or go 斷么九 or 役牌.",
      more: "If someone 立直s and you're far off, throw 現物.",
      act: { kind: "play" },
    },
    { at: "over", text: "That's 日麻. 開局 starts a full game.", act: { kind: "finish" } },
  ],
};

export const LESSONS: Lesson[] = [
  tilesAndGoal, aTurn, calls, yaku, riichi, furitenLesson, dora, scoring,
  yakuhaiLesson, dragonsLesson, tanyaoLesson, runsLesson, chantaLesson, tripletsLesson, flushLesson, chinitsuLesson,
  chiitoiLesson, ippatsuLesson, luckLesson, yakumanLesson,
  defence, match, freeHand,
];

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
