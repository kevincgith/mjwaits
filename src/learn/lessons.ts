// 入門 Learn 日麻: the lessons. Words are 漢字 and English - no kana.
// Seats: you are 0 and deal (東); 1 is 南 on your right, 2 西 across, 3 北
// on your left - the one you can 上 (吃) off. Each rig's stream is every
// draw in table order (see rig.ts); the lesson test plays each through.

import type { Lesson } from "./coach";

const tilesAndGoal: Lesson = {
  id: "tiles",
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
        all: "日麻 plays with 136 tiles: three suits numbered 1 to 9 - 萬 characters, 筒 dots and 索 bamboo - and the 字牌 honours: the winds 東南西北 and the dragons 中發白. Four of each.",
        hk: "The same suits and honours as 港式 - 136 tiles - but no flowers or seasons at all.",
        hktw: "No flowers, and a hand is 13 tiles, not 16. The set is 136 tiles: the suits 萬筒索 and the honours 東南西北中發白.",
      },
      act: { kind: "next" },
    },
    { only: ["new"], light: "234m", text: "These are 萬 (characters): 2, 3 and 4 萬.", act: { kind: "next" } },
    { only: ["new"], light: "678t", text: "筒 (dots): 6, 7 and 8 筒.", act: { kind: "next" } },
    { only: ["new"], light: "34078b", text: "索 (bamboo). One of your 5索 is red - more on that next.", act: { kind: "next" } },
    { only: ["new"], light: "77z", text: "字牌 honours make no runs - only three the same, or a pair. These two are 白, the white dragon.", act: { kind: "next" } },
    {
      title: "赤寶牌 Red fives",
      light: "0b",
      text: {
        all: "A red 5 plays as an ordinary 5, but each one in a winning hand adds 1 han - a step up in what the win scores (lesson 8). It's a 寶牌, a bonus tile. There are three - one each in 萬, 筒 and 索.",
        hk: "New for 港式 players: a red 5 plays as an ordinary 5, but each one in a winning hand adds 1 han (a 寶牌, bonus tile). One each in 萬, 筒 and 索.",
        hktw: "New for 港台 players: a red 5 plays as an ordinary 5, but each one in a winning hand adds 1 han (a 寶牌, bonus tile). One each in 萬, 筒 and 索.",
      },
      act: { kind: "next" },
    },
    {
      title: "和 The goal",
      light: "234m678t",
      text: {
        all: "To win you need 14 tiles: four sets and a pair. A set is three in a row in one suit (順子, a run), or three the same (刻子, a triplet).",
        hk: "The goal is as in 港式: four sets and a pair, 14 tiles with the one you draw (plus 七對子, in lesson 4).",
        hktw: "港台 wants five sets and a pair; 日麻 wants four sets and a pair - 14 tiles with the one you draw.",
      },
      act: { kind: "next" },
    },
    { only: ["new"], light: "77z", text: "And a pair: two the same. Your 白白 is one.", act: { kind: "next" } },
    {
      title: "Quick check",
      text: "Which of these is a set?",
      act: {
        kind: "quiz",
        options: [
          { label: "3 4 5 筒", right: true, why: "Yes - three in a row in one suit: a run (順子)." },
          { label: "7 9 萬", why: "Two tiles, and not in a row - a set is three." },
          { label: "東 南 西", why: "Honours never make runs - only three the same, or a pair." },
        ],
      },
    },
    {
      at: "myTurn",
      title: "Your turn",
      text: "You're 東, the dealer, so you start with 14 tiles. The 北 at the right end is the tile you just drew - it fits nothing. Tap it to lift it, then tap again to throw it.",
      act: { kind: "discard", tiles: "4z", why: "Keep that one - it's part of a set. Throw the 北." },
    },
    {
      at: "myTurn",
      title: "自摸 A win",
      light: "789b",
      text: {
        all: "You drew 9索: 789索 is a run, and now you hold four sets and a pair - a winning hand. Tap 自摸 (self-draw) to win.",
        hk: "You drew 9索 - four sets and a pair. Tap 自摸 to win. (A closed 自摸 scores in 日麻 too - more in lesson 4.)",
      },
      act: { kind: "selfDraw", why: "That's a winning hand - tap 自摸." },
    },
    {
      at: "over",
      text: {
        all: "That's a win. The card shows what it scored: 門前清自摸 (a self-draw with no calls) and your red 5. Every 日麻 win needs at least one 役 like that - lesson 4. Next: a turn, step by step.",
        hk: "That's a win. It scored 門前清自摸 (closed self-draw) and the red 5. Instead of 港式's 起糊 番, every 日麻 win needs at least one 役 - and bonus tiles don't count toward it. Lesson 4.",
        hktw: "That's a win. It scored 門前清自摸 (closed self-draw) and the red 5. In 日麻 every win needs at least one 役 - unlike 港台, where any complete hand wins. Lesson 4.",
      },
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
        all: "Each turn you draw one tile and throw one. Play goes round to your right: 東 → 南 → 西 → 北.",
        hk: "Turns go as in 港式: draw one, throw one, round to your right - but with no flowers there's no 補花.",
        hktw: "Draw one, throw one, round to your right - as in 港台, but with no flowers there's no 補花.",
      },
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      text: "You're 東 with 14 tiles. Throw a tile you don't need: a lone honour - 東, 中 or 白 - fits nothing yet.",
      act: { kind: "discard", tiles: "1z5z7z", why: "Keep that - it's in a set, or close to one (45萬 waits for 3萬 or 6萬). Throw a lone honour." },
    },
    {
      title: "河 Your pond",
      text: {
        all: "Your tile went to your pond (河) in front of you, in rows of six. Everyone sees what everyone throws.",
        hk: "Your tile went to your pond (河), in rows of six - kept in order, which matters in 日麻 (more in lesson 9).",
      },
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      title: "摸切 Draw and throw",
      text: "Your turn again. The tile you drew is at the right end: 9索. It doesn't help, so throw it straight back - 摸切.",
      act: { kind: "discard", tiles: "9b", why: "Throw the 9索 you just drew - it fits nothing." },
    },
    {
      at: "myTurn",
      text: "You drew 3萬: with 45萬 it's a run, 345萬. Keep it, and throw another lone honour - they're lit.",
      act: { kind: "discard", tiles: "1z5z7z", why: "Keep your sets together - throw a lone honour." },
    },
    {
      at: "myTurn",
      title: "Quick check",
      text: "Between turns - once you've thrown - how many tiles do you hold?",
      act: {
        kind: "quiz",
        options: [
          { label: "13", right: true, why: "Yes - you draw to 14, then throw back to 13." },
          { label: "14", why: "Only for a moment, right after you draw." },
          { label: "16", why: { all: "That's another style's hand (港台). 日麻 is 13.", hktw: "16 is 港台's hand - 日麻 is 13." } },
        ],
      },
    },
    {
      at: "myTurn",
      text: "Watch the others' ponds as you play: what they throw tells you what they don't need - and later, what's safe to throw when someone is about to win (lesson 9).",
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      text: "That's a turn: draw, keep what helps, throw what doesn't. Next: taking others' tiles - 碰, 上 and 槓.",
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
        all: "You can take the tile another player just threw to finish a set: 碰 for three the same (off anyone), 上 (吃) for a run - only off the player on your left, who plays just before you - and 槓 for four.",
        hk: "Calls work as in 港式: 碰 off anyone, 上 (吃) only off your left, 槓 for four. What's new comes after.",
        hktw: "Calls work as in 港台: 碰 off anyone, 上 (吃) only off your left, 槓 for four. What's new comes after.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "First, throw the lone 南 you drew.", act: { kind: "discard", tiles: "2z", why: "Throw the 南 for now." } },
    {
      at: "myClaim",
      title: "碰 Pung",
      light: "55t",
      text: "西, across, threw 5筒 - and you hold two. Tap 碰 to take it: 555筒, face up.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    {
      at: "myTurn",
      text: "A call jumps the turn to you: no draw, but you must throw. The 碰's tiles lie face up, one turned to show who it came from. Throw a lone honour.",
      act: { kind: "discard", tiles: "4z7z", why: "Throw a lone honour - 北 or 白." },
    },
    {
      at: "myClaim",
      title: "上 Chow",
      light: "34m",
      text: "北, on your left, threw 5萬. With your 34萬 that's a run: tap 上 to take it.",
      act: { kind: "claim", claim: "chow", why: "Take it - tap 上." },
    },
    { at: "myTurn", text: "Throw your last lone honour.", act: { kind: "discard", tiles: "4z7z", why: "Throw the lone honour." } },
    {
      title: "食替 No swap",
      text: "One limit after a call: you can't throw the tile you just took - nor, after 上 at one end of a run, the tile at the other end (take 5萬 with 34萬, and 2萬 is barred too). That's 食替: those tiles dim till your next turn.",
      act: { kind: "next" },
    },
    {
      title: "副露 An open hand",
      text: {
        all: "Once you call, your hand is open. It can still win - but some scoring patterns (役, lesson 4) and declaring ready (立直, lesson 5) need a closed hand. So in 日麻 a call has a price.",
        hk: "Once you call, your hand is open. In 港式 that costs little - 門前清's 番 at most, and with flowers in play not even that. In 日麻 it can cost the win itself - an open hand can't 立直, and left with no 役 it can't win (lesson 4).",
        hktw: "Once you call, your hand is open. In 港台 that costs the 門前清 台; in 日麻 it can cost the win itself - an open hand can't 立直, and left with no 役 it can't win (lesson 4).",
      },
      act: { kind: "next" },
    },
    {
      at: "myClaim",
      title: "過 Pass",
      light: "6799b",
      text: "西 threw 9索. You could 碰 it, but your 99索 is your pair, and with 67索 you're already one tile from winning (5索 or 8索). Tap 過 to pass.",
      act: { kind: "claim", claim: "pass", why: "Pass this one - tap 過." },
    },
    {
      at: "myTurn",
      title: "暗槓 A closed kong",
      light: "1z",
      text: {
        all: "You drew the fourth 東. Four the same in your own hand: tap 槓 for a closed kong (暗槓). It counts as a set, you draw a replacement from the back of the wall, and your hand stays closed - a 槓 off someone's discard opens it, like 碰.",
        hktw: "You drew the fourth 東: tap 槓 for a closed kong (暗槓), as in 港台. It's laid face up here, two tiles turned down.",
      },
      act: { kind: "concealedKong", why: "Make the kong - tap 槓." },
    },
    {
      title: "寶牌 New dora",
      text: "After a kong, one more 寶牌 indicator turns up in the bar at the bottom - it marks more bonus tiles for everyone (lesson 7). Your replacement tile is at the right end.",
      act: { kind: "next" },
    },
    { at: "myTurn", light: "6b9b", text: "Throw the 6索 or a 9索 - either way you're one tile from winning.", act: { kind: "discard", tiles: "6b9b", why: "Throw the 6索 or a 9索." } },
    {
      title: "Quick check",
      text: "南, on your right, throws 3筒, and you hold 2筒 and 4筒. Can you 上 it?",
      act: {
        kind: "quiz",
        options: [
          { label: "Yes", why: "No - 上 (吃) is only off the player on your left, who plays just before you." },
          { label: "No", right: true, why: "Right: 上 only off your left. 碰 and 槓 are off anyone." },
        ],
      },
    },
    { text: "That's calling: 碰, 上, 槓 - and when to pass. Next: 役, the rule that makes 日麻 日麻.", act: { kind: "finish" } },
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
      title: "役 Yaku",
      text: {
        all: "日麻's big rule: a win needs at least one 役 - a scoring pattern. Four sets and a pair with no 役 is not a win.",
        hk: "港式 wants its 起糊 番; 日麻 wants at least one 役 - a scoring pattern. Bonus tiles (寶牌, like the red fives) never count toward it.",
        hktw: "港台 pays any complete hand. 日麻 doesn't: a win needs at least one 役 - a scoring pattern. Bonus tiles (寶牌) don't count toward it.",
      },
      act: { kind: "next" },
    },
    {
      title: "常見役 Closed hands",
      text: {
        all: "The 役 you'll make most. Closed hands only (no calls): 立直 (declare ready - next lesson), 門前清自摸 (win on your own draw) and 平和 (all runs, waiting two-sided - like 45 waiting on 3 or 6 - with a pair that isn't 役牌).",
        hk: "港式's 自摸 scores open or closed; 日麻's 門前清自摸 counts only with no calls - an open hand's 自摸 is no 役. Also closed only: 立直 (next lesson) and 平和 (like 平糊, all runs - but also a two-sided wait, like 45 on 3 or 6, and a pair that isn't 役牌).",
      },
      act: { kind: "next" },
    },
    {
      title: "副露 Open hands too",
      text: {
        all: "These still count after a call: 斷么九 (only 2 to 8 - no 1, 9 or honour) and 役牌 (three of a dragon, or of a scoring wind: your seat's or the round's - both 東 for you here).",
        hk: "These still count after a call: 役牌, as in 港式 (a dragon, or your seat's or the round's wind - both 東 for you here), and 斷么九 (only 2 to 8 - no 1, 9 or honour), new to you.",
      },
      act: { kind: "next" },
    },
    {
      title: "七對子 Seven pairs",
      text: {
        all: "One hand breaks the four-sets rule: 七對子, seven different pairs. It's a 役 (2 han), closed only. The rarest, 國士無雙, is one of every 1, 9 and honour plus a pair.",
        hk: "港式 here counts 七對子 only if the table turns it on; 日麻 always does: seven different pairs, a 2-han 役, closed only. 國士無雙 (十三么) wins too.",
        hktw: "港台's pairs hand is 嚦咕嚦咕; 日麻's is 七對子: seven different pairs, a 2-han 役, closed only. 國士無雙 (十三么) wins too.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw the 白 you drew. Then you're one tile from winning: a 2索 fills your 1_3索.", act: { kind: "discard", tiles: "7z", why: "Throw the 白 - it fits nothing." } },
    {
      title: "Quick check",
      text: "Your hand: 111萬 99萬 456筒 789索 and 13索. Which 役 does it have?",
      act: {
        kind: "quiz",
        options: [
          { label: "斷么九", why: "No - 斷么九 allows no 1s or 9s, and you have several." },
          { label: "役牌", why: "No - 役牌 needs a triplet of a dragon or a scoring wind. 111萬 is just a triplet." },
          { label: "None", right: true, why: "Right - none. So off another player's discard, it can't win." },
        ],
      },
    },
    {
      at: "missedWin",
      title: "無役 No 役",
      text: {
        all: "西 threw 2索. It completes your hand - but 胡 is greyed out: no 役, no win off a discard. It passes.",
        hktw: "西 threw 2索. In 港台 you'd win now. In 日麻 胡 is greyed out: no 役, no win off a discard. It passes.",
      },
      act: { kind: "next" },
    },
    {
      at: "myWin",
      title: "門前清自摸",
      text: "You drew the other 2索 yourself. Winning on your own draw with no calls made is a 役 - 門前清自摸 - so this time it counts. Tap 自摸.",
      act: { kind: "selfDraw", why: "Tap 自摸 - this one's a win." },
    },
    {
      at: "over",
      text: "One 役, 1 han: a win. That's why a closed hand matters - 門前清自摸 and 立直 give it a 役. Next: 立直.",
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
        all: "When your closed hand is one tile from winning (聽牌, ready), you can declare 立直: put up a 1000-point stick and lock your hand (you need 1000 points, and at least 4 tiles left in the wall). You throw every tile you draw unless it wins - but 立直 is a 役, so any closed hand can win with it.",
        hk: "港式 has nothing like it. When your closed hand is one tile from winning (聽牌), declare 立直: put up a 1000-point stick and lock your hand - from then on you throw every draw unless it wins. In return 立直 is a 役.",
        hktw: "You know 叮 from 港台: 立直 is much the same - declare a ready hand and it's locked. The differences: it needs a closed hand (no 碰, 上 or open 槓 - a closed kong is fine), it costs a 1000 stick, and it's a 役, so a closed hand can win off a discard. Pass up a win after it and only wins off discards are lost - 自摸 still wins (lesson 6).",
        both: "港式 has nothing like it, but you know 叮 from 港台: 立直 is much the same - declare a ready hand and it's locked. The differences: it needs a closed hand (a closed kong is fine), it costs a 1000-point stick, and it's a 役, so a closed hand can win off a discard.",
      },
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      text: "You're already one tile from winning: 7索 fills 68索. Throw the 南 you drew for now - 立直 comes next turn.",
      act: { kind: "discard", tiles: "2z", why: "Throw the 南 for now." },
    },
    {
      at: "myTurn",
      title: "宣言 Declare",
      text: "You drew 發 - throw it and you still wait on 7索. But no 役 for a win off a discard: 123萬 has a 1 (no 斷么九), and 68索 waits on one tile, not two (no 平和). Make one: tap 立直, then the 發.",
      act: { kind: "riichi", tiles: "6z", why: "Declare with the 發 - tap 立直, then the 發." },
    },
    {
      title: "鎖 Locked",
      text: "Your stick is out and your hand is locked. Every tile you draw goes out by itself unless it wins - or makes a closed kong that keeps your wait, which is yours to choose.",
      act: { kind: "next" },
    },
    {
      at: "myRon",
      title: "胡 Win",
      text: {
        all: "北 threw 7索 - your tile. Tap 胡 to win off the discard: 立直 is your 役.",
        hk: "北 threw 7索 - your tile. Tap 胡: 立直 is your 役, so a win off the discard counts.",
      },
      act: { kind: "claim", claim: "win", why: "That's your win - tap 胡." },
    },
    {
      at: "over",
      text: "立直, 1 han - and 一發, 1 more: a win within one go-around of declaring, with no call between. The 1000 stick comes back to you with the win. Next: 振聽, the trap in your own discards.",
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
        all: "One more rule before you're ready to play: what you've thrown can stop you winning off someone else's discard. Watch.",
        hk: "港式 has no rule like this one: in 日麻, what you've thrown can stop you winning off someone else's discard. Watch.",
        hktw: "港台's 過水 is the nearest thing - but in 日麻 what you've already thrown can stop you winning off a discard too. Watch.",
        both: "港台's 過水 is the nearest thing (港式 has none) - but in 日麻 what you've already thrown can stop you winning off a discard too. Watch.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "You're waiting on the 中 for a pair. Throw the 6萬 you drew.", act: { kind: "discard", tiles: "6m", why: "Throw the 6萬 this time." } },
    {
      at: "myTurn",
      text: "Another 6萬. Now throw the 中: 3456萬 waits on 3萬 or 6萬 - two tiles instead of one.",
      act: { kind: "discard", tiles: "5z", why: "Throw the 中 - 3456萬 waits on two tiles." },
    },
    {
      title: "Your discards",
      text: "But a 6萬 is in your own discards. That's 振聽: while any tile you wait on is in your pond, you can't win off anyone's discard - not even on your other tile. A 自摸 still wins.",
      act: { kind: "next" },
    },
    {
      at: "missedWin",
      text: "西 threw 3萬 - your wait, and 斷么九 (all 2 to 8) is a 役. But you're 振聽, so 胡 is greyed out and it passes.",
      act: { kind: "next" },
    },
    {
      at: "myWin",
      text: "You drew 3萬 yourself: 自摸 is fine in 振聽 (門前清自摸 and 斷么九 are your 役). Tap 自摸.",
      act: { kind: "selfDraw", why: "Tap 自摸 - it wins even in 振聽." },
    },
    {
      title: "Quick check",
      at: "over",
      text: "You wait on 2索 or 5索, and a 5索 is in your discards. 南 throws 2索 - can you win on it?",
      act: {
        kind: "quiz",
        options: [
          { label: "Yes", why: "No - any of your waits in your pond makes you 振聽 for all of them." },
          { label: "No", right: true, why: "Right: 振聽 bars every wait off a discard. Only 自摸 wins." },
        ],
      },
    },
    {
      at: "over",
      text: {
        all: "One more kind: let a winning discard pass and you're 振聽 too - till your own next throw, or after 立直 for the rest of the hand. So before 立直, check your discards. Next: 寶牌.",
        hk: "One more kind: let a winning discard pass and, unlike 蘇州過後無艇搭, every wait is barred, not just that tile - till your own next throw, or after 立直 for the rest of the hand. A 自摸 still wins. Next: 寶牌.",
        hktw: "One more kind: let a winning discard pass and you can't win off a discard till your own next throw - after 立直, for the rest of the hand. Unlike 過水 or a 叮's passed win, a 自摸 still wins. Next: 寶牌.",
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
      text: {
        all: "寶牌 (dora) are bonus tiles: each one in a winning hand adds 1 han. Which tile? The one after the indicator turned up by the wall - shown in the bar at the bottom. Here it's 2筒, so 3筒 is dora.",
        hk: "New for 港式 players: 寶牌 (dora), bonus tiles. Each one in a winning hand adds 1 han. Which tile? The one after the indicator in the bar: 2筒 shown, so 3筒 is dora.",
        hktw: "New for 港台 players: 寶牌 (dora), bonus tiles. Each one in a winning hand adds 1 han. Which tile? The one after the indicator in the bar: 2筒 shown, so 3筒 is dora.",
      },
      act: { kind: "next" },
    },
    {
      title: "下一張 The next tile",
      text: "Suits count 1 to 9 and wrap round: 9 shown makes 1 dora. Winds go 東 南 西 北 and back to 東; dragons 白 發 中 and back to 白. Each 槓 turns up one more indicator.",
      act: { kind: "next" },
    },
    {
      title: "Quick check",
      text: "The indicator is 北. Which tile is dora?",
      act: {
        kind: "quiz",
        options: [
          { label: "東", right: true, why: "Right - after 北 the winds wrap round to 東." },
          { label: "北", why: "No - the indicator points at the next tile; it isn't dora itself." },
          { label: "中", why: "No - winds and dragons stay apart: after 北 comes 東." },
        ],
      },
    },
    {
      title: "Quick check",
      text: "The indicator is 9萬. Which tile is dora?",
      act: {
        kind: "quiz",
        options: [
          { label: "8萬", why: "No - it's the tile after, not before." },
          { label: "1萬", right: true, why: "Right - 9 wraps round to 1." },
          { label: "None", why: "No - the suits wrap: 9 shown makes 1萬 dora." },
        ],
      },
    },
    {
      light: "33t0m",
      text: "Your 33筒 are two dora and your red 5萬 one more: 3 han of bonus. But 寶牌 aren't 役 - with no 役 this hand still can't win off a discard.",
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw the 南 you drew. You wait on 6索.", act: { kind: "discard", tiles: "2z", why: "Throw the 南." } },
    {
      at: "myTurn",
      text: "So give it a 役: tap 立直, then throw the 東 you drew.",
      act: { kind: "riichi", tiles: "1z", why: "Tap 立直, then the 東." },
    },
    {
      at: "myWin",
      text: "6索 - you drew it yourself. Tap 自摸.",
      act: { kind: "selfDraw", why: "Tap 自摸." },
    },
    {
      at: "over",
      title: "裏寶牌 Ura dora",
      text: "A 立直 win turns over the tile under each indicator too: 裏寶牌, more dora - here 2萬, so your 3萬 counts. Add it up on the card: 立直, 一發, 門前清自摸, 寶牌 2, 裏寶牌 1 and the red 5. That's the basics. Next: what a win is worth.",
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
        all: "A win is worth its 飜 (han: the 役 and 寶牌 added up) and its 符 (fu: points for how the hand is built and won). The table turns the two into points - you won't need to count 符 yourself.",
        hk: "港式 pays by 番 off a table. 日麻 has 飜 (han: the 役 and 寶牌 added up) and a second number, 符 (fu: how the hand is built and won). The table turns the two into points - no need to count 符 yourself.",
        hktw: "Not 台 added up: 日麻 has 飜 (han: the 役 and 寶牌) and 符 (fu: how the hand is built and won). The table turns the two into points - no need to count 符 yourself.",
      },
      act: { kind: "next" },
    },
    {
      title: "滿貫 and up",
      text: "Big hands hit limits: 滿貫 at 5 飜 (8000 - some 3-4 飜 hands with lots of 符 too), 跳滿 at 6-7 (12000), 倍滿 at 8-10 (16000), 三倍滿 at 11-12 (24000), 役滿 32000. The dealer gets half as much again: a dealer's 滿貫 is 12000.",
      act: { kind: "next" },
    },
    { at: "myTurn", text: "You're one tile from winning: 5索 or 8索. Throw the 東 - 立直 next turn.", act: { kind: "discard", tiles: "1z", why: "Throw the 東." } },
    { at: "myTurn", text: "Tap 立直, then throw the 9萬.", act: { kind: "riichi", tiles: "9m", why: "Tap 立直, then the 9萬." } },
    { text: "Locked: your draws go out by themselves till the win comes.", act: { kind: "next" } },
    { at: "myRon", text: "南 threw 5索 - tap 胡.", act: { kind: "claim", claim: "win", why: "Tap 胡 - it's your win." } },
    {
      at: "over",
      title: "The card",
      text: "Read the card: 立直, 平和 and 斷么九 - 3 飜, 30 符. As dealer, off a discard: 5800, all paid by 南, who threw it - and your 1000 stick comes back.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "Neither you nor the winner is dealer, and they win a 滿貫 off your discard. What do you pay?",
      act: {
        kind: "quiz",
        options: [
          { label: "8000", right: true, why: "Right - off a discard, the thrower pays it all: a non-dealer 滿貫 is 8000." },
          { label: "4000", why: "No - the thrower pays the whole win, not a share." },
          { label: "12000", why: "No - 12000 is a dealer's 滿貫." },
        ],
      },
    },
    {
      at: "over",
      title: "Quick check",
      text: "A player who isn't dealer wins a 滿貫 by 自摸. What does the dealer pay?",
      act: {
        kind: "quiz",
        options: [
          { label: "4000", right: true, why: "Right - a 自摸 is split: the dealer pays half (4000), the other two 2000 each." },
          { label: "2000", why: "No - the dealer pays the bigger share: 4000, the others 2000 each." },
          { label: "8000", why: "No - a 自摸 is shared out: 4000 from the dealer, 2000 from each of the others." },
        ],
      },
    },
    { at: "over", text: "That's scoring: 飜 and 符, the limits, the dealer's half again, a 自摸 shared. Next: defence - not paying.", act: { kind: "finish" } },
  ],
};

const defence: Lesson = {
  id: "defence",
  zh: "防守",
  en: "Defence",
  blurb: { all: "When someone 立直s: 現物 and 筋", hk: "Reading a 立直: 現物 and 筋", hktw: "Reading a 立直: 現物 and 筋" },
  rig: {
    hands: { 0: "69m135t79t2678b14z", 1: "234m567t789t11z45b" },
    // You throw the 白; 南 9萬, 西 南, 北 8萬; you throw a 1筒; 南 立直 with the 發; 西 西, 北 9筒;
    // you draw 6索 (throw a 現物); 南 8萬, 西 南, 北 中; you draw 3索 (another 現物).
    stream: ["7z", "9m", "2z", "8m", "1t", "6z", "3z", "9t", "6b", "8m", "2z", "5z", "3b"],
    dora: ["9b"],
    riichi: { 1: 2 },
  },
  steps: [
    {
      title: "防守 Defence",
      text: {
        all: "Throw the tile someone wins on and you pay their whole win. When another player declares 立直 they're ready - and if your hand is far off, it's time to throw safe.",
        hk: "As in 港式, dealing in costs: here the thrower pays the whole win. And a 立直 tells you a player is ready - with a slow hand, throw safe.",
        hktw: "As in 港台, dealing in costs: here the thrower pays the whole win. A 立直 tells you a player is ready, like 叮 - with a slow hand, throw safe.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw the 白 you drew.", act: { kind: "discard", tiles: "7z", why: "Throw the 白." } },
    { at: "myTurn", text: "Throw the 1筒.", act: { kind: "discard", tiles: "1t", why: "Throw a 1筒." } },
    {
      at: "myTurn",
      title: "立直!",
      text: "南 declared 立直 - their 發 lies sideways. They're ready, and your hand is far from it. Defend.",
      act: { kind: "next" },
    },
    {
      at: "myTurn",
      title: "現物 Safe tiles",
      text: "Completely safe: a tile they threw themselves (振聽 bars them from it), or one anyone threw after their 立直 that they let pass. You hold two: 9萬 (their own) and 9筒 (北 threw it after their 立直).",
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw one of them.", act: { kind: "discard", tiles: "9m9t", why: "Not that - it could be their tile. Throw a 現物: 9萬 or 9筒." } },
    {
      title: "筋 Suji",
      text: "A player threw 4萬, then declared 立直. Against a two-sided wait, which is safer: 1萬 or 2萬?",
      act: {
        kind: "quiz",
        options: [
          { label: "1萬", right: true, why: "Right - 筋: a 23萬 wait takes 1 or 4, and with 4萬 in their pond they'd be 振聽. Safer, not safe: other waits can still take it." },
          { label: "2萬", why: "No - the 4萬 doesn't cover 2萬: 34萬 waiting on 2 or 5 is still possible." },
        ],
      },
    },
    { at: "myTurn", text: "Throw your other 現物.", act: { kind: "discard", tiles: "9m9t", why: "Throw your other 現物 - 9萬 or 9筒." } },
    {
      text: "Against a 立直 with a slow hand: 現物 first, then 筋 and honours already out. Fold, and save the points for a hand you can win. Next: the match.",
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
      text: {
        all: "Everyone starts with 25000 points. The dealer (親) moves round the table: 東風戰 is one round - each player deals once - and 半莊 two, 東 then 南. Highest score at the end wins - and if anyone drops below 0 (飛), the game ends there.",
        hk: "Like 港式, a game of rounds and dealers - but kept in points: everyone starts at 25000, and the highest at the end wins - anyone below 0 (飛) ends it early. 東風戰 is one round (each player deals once), 半莊 two.",
        hktw: "Like 港台, a game of rounds and dealers - but kept in points: everyone starts at 25000, and the highest at the end wins - anyone below 0 (飛) ends it early. 東風戰 is one round (each player deals once), 半莊 two.",
      },
      act: { kind: "next" },
    },
    { at: "myTurn", text: "Throw the 白 you drew.", act: { kind: "discard", tiles: "7z", why: "Throw the 白." } },
    {
      at: "myClaim",
      light: "55z",
      text: "西 threw 中 - 碰 it: three 中 is 役牌, a 役 even with an open hand.",
      act: { kind: "claim", claim: "pung", why: "Take it - tap 碰." },
    },
    { at: "myTurn", text: "Throw the 東. You wait on 2索 or 5索.", act: { kind: "discard", tiles: "1z", why: "Throw the 東." } },
    { at: "myRon", text: "北 threw 5索 - tap 胡.", act: { kind: "claim", claim: "win", why: "Tap 胡." } },
    {
      at: "over",
      title: "連莊",
      text: "A dealer who wins deals again (連莊), with 1 本場 on the table: each 本場 adds 300 to the next win. When anyone else wins, the deal passes to the right.",
      act: { kind: "next" },
    },
    {
      at: "over",
      title: "Quick check",
      text: "The wall runs out and nobody wins - 流局. You're dealer and one tile from winning (聽牌); the others aren't. What happens?",
      act: {
        kind: "quiz",
        options: [
          { label: "You deal again", right: true, why: "Right - a ready dealer keeps the deal (連莊), and a 本場 goes up. Players not ready pay the ready ones 3000 between them." },
          { label: "The deal passes", why: "No - it passes only if the dealer isn't ready at 流局." },
          { label: "Nobody pays", why: "No - players not ready pay the ready ones 3000 between them." },
        ],
      },
    },
    {
      at: "over",
      title: "Quick check",
      text: "Someone declared 立直, and the hand ended in 流局. Where does their 1000 stick go?",
      act: {
        kind: "quiz",
        options: [
          { label: "Stays for the next win", right: true, why: "Right - sticks stay on the table till someone wins a hand, and that winner takes them all." },
          { label: "Back to them", why: "No - a stick put up stays out till someone wins." },
          { label: "To the dealer", why: "No - it stays on the table for the next winner." },
        ],
      },
    },
    { at: "over", text: "That's a match: points, dealers, 連莊, 本場 and sticks. Last: a whole hand of your own against Play's bots.", act: { kind: "finish" } },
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
      text: "A whole hand against Play's own bots - they call, 立直 and win. Play it your way; the table helps.",
      act: { kind: "next" },
    },
    {
      title: "聽 Reading the help",
      text: "A yellow bar under a tile: a good throw. A red bar: a risky one. A small triangle: throwing it leaves you ready (聽牌). Lift it and a card shows what you'd wait on, how many are left, and the win's 飜 - 無役 means no 役 yet: 立直 or 自摸 to win.",
      act: { kind: "next" },
    },
    {
      text: "Look for a 役: keep it closed for 立直 or 門前清自摸, or go for 斷么九 or 役牌. If someone 立直s and you're far off, throw safe.",
      act: { kind: "play" },
    },
    { at: "over", text: "However it went - that's 日麻. When you're ready, 開局 starts a full game.", act: { kind: "finish" } },
  ],
};

export const LESSONS: Lesson[] = [tilesAndGoal, aTurn, calls, yaku, riichi, furitenLesson, dora, scoring, defence, match, freeHand];

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
