# JP style (日麻 / 立直) - rules and impact

Draft, 2026-12-12. Lives on the `jp-style` branch until JP is tested end to end.

Kevin asked for an M-League / Tenhou-style table and left the details to Claude's
recommendation (2026-12-12). So the rules below are Tenhou's (天鳳) ranked rules, with
M-League's points and ウマ, and every value Kevin may want to change is an option.

| | **HKTW** (港式台牌) | **HK** (港式) | **JP** (日麻 - new) |
|---|---|---|---|
| Code id | `hktw` | `hk` | `jp` |
| Hand | 16 tiles, 5 melds + pair | 13 tiles, 4 melds + pair | 13 tiles, 4 melds + pair |
| Unit | 台 | 番 | 飜 (+ 符) |
| To win | 1台 | 3番 (起糊) | at least one **役** (dora don't count) |
| Money | base + 台 + 莊, 拉/踢 | 番 → points table | 飜 + 符 → points; 25000 each, the game played to an end |

Each rule below is marked:

- **=** same as HK: reuse its code.
- **≠** different from HK: JP has its own version.
- **JP** JP only.
- **opt** a table option (`JpRules` in `shared/engine/styles/jpRules.ts`), the default shown.

---

## 1. Tiles and table

| Rule | | JP |
|---|---|---|
| Tile set | ≠ | 136, no flowers. **3 red fives** (赤ドラ: one 5 of each suit, each 1 dora) - opt, 0 or 3 (the Scoring tab counts them by hand, 赤 stepper) |
| Hand size | = | 13 each, dealer starts on 14 |
| Win shape | ≠ | 4 melds + 1 pair, 七対子 (7 different pairs) or 国士無双 |
| Dead wall (王牌) | JP | 14 tiles: the dora indicators (表 5, 裏 5) and the 4 kong replacements (嶺上牌). A kong's replacement comes from it, and the live wall gives its last tile to keep it at 14 - so each kong ends the hand one draw sooner |
| Dora | JP | one indicator turned at the deal; the next tile in order is dora (9→1, 北→東, 白→發→中→白). Each kong turns another (カンドラ): a concealed kong at once, an open or added kong after its discard - or before the next kong's replacement draw, whichever comes first (Tenhou: 打牌または続く嶺上の直前). 裏ドラ under each turned indicator, shown to a winner in リーチ only. Dora add 飜 but never make a hand a win |
| Calls | = | チー from the left only; ポン / 明槓 / 暗槓 / 加槓 from anyone. Up to 4 kongs a hand (no fifth, with 四開槓 on or off). Passing a call bars no later call (unlike HKTW's 跟張 bar): a tile let go, or one just thrown, may be called the next time it comes. No 嗌錯 - a call made stands, and no 再諗過 (a second chance after seeing another's call): a pass is final, a passed ロン is フリテン. A 暗槓 is declared face up - the table sees which four tiles it is |
| Claim priority | = | ロン > ポン/カン > チー |
| Two wins off one discard | opt | **ダブロン** (both win, both paid); 三家和 (three) is an abortive draw. Off: 頭ハネ, the first in turn order |
| 搶槓 | JP | an added kong, by any winning hand; never a concealed kong, 国士無双 included (Tenhou: 他家が暗槓した牌では国士無双はあがれない; Mahjong Soul allows it) |
| 喰い替え | ≠ | no discarding the called tile, nor (after a チー) the tile at the run's other end (筋喰い替え) - HKTW's 食換 plus the 筋. A call that would leave nothing but barred tiles to throw isn't offered (Tenhou) |
| Rounds | opt | **東南戦** (East then South, 8+ hands); 東風戦. 西入 off (an option) |
| Dealer | JP | 連荘 when the dealer wins, or is tenpai at a 流局 (聴牌連荘); otherwise the deal passes. Each 連荘 or 流局 adds a 本場 |
| Abortive draws (途中流局) | opt | **on**: 九種九牌 (a first turn, no calls yet, with 9+ different terminals/honours - the player may call it), 四風連打 (all four throw the same wind on the first go-around), 四家立直 (all four in リーチ), 四開槓 (four kongs by more than one player), 三家和. With four kongs made (one player's four, the hand going on), no fifth kong may be made. The dealer stays, a 本場 is added, riichi sticks stay on the table |

## 2. リーチ and フリテン

| Rule | | JP |
|---|---|---|
| Declaring | JP | concealed hand (暗槓 allowed), tenpai, at least 1000 points, and at least 4 tiles left to draw. Tenpai as the draw counts it: a wait whose copies are all in the ponds still counts (空聴, Tenhou), one all four in your own hand doesn't. A complete hand may decline its ツモ and declare (passing a ツモ before リーチ bars nothing). The declaring discard is turned sideways; 1000 goes on the table (供託) once that discard isn't won off |
| After | JP | the hand is locked: every draw that doesn't win is thrown. A concealed kong is allowed only if it doesn't change the waits (Tenhou). The app's 叮 machinery already locks a hand this way |
| 一発 | JP | win before your next discard, with no call by anyone in between (a call, kong included, ends it) - 1飜 |
| ダブル立直 | JP | declared on your first discard with no call before - 2飜 instead of 1 |
| 裏ドラ | JP | a winner in リーチ adds the 裏ドラ |
| フリテン | JP | no ロン (ツモ still wins) when: one of your waits is in your own pond (捨て牌フリテン); you passed a win since your last discard (同巡内フリテン); or, in リーチ, you passed any win at all (立直後フリテン - for the rest of the hand). Replaces HKTW's 過水 and HK's 蘇州過後無艇搭 |

## 3. 役 list (Tenhou)

**Closed / open**: 飜 with a concealed hand / with calls (a dash: not open). 喰いタン is **on**
(opt): 断么九 counts open. 後付け is **on**: a hand may call before it has its yaku.

| 役 | Closed | Open | Notes |
|---|---|---|---|
| 立直 | 1 | - | |
| ダブル立直 | 2 | - | instead of 立直 |
| 一発 | 1 | - | |
| 門前清自摸和 | 1 | - | ツモ with a concealed hand |
| 平和 | 1 | - | four runs, a pair that isn't a 役牌, a two-sided wait (fu 0 apart from the base) |
| 断么九 | 1 | 1 | no terminals or honours (opt: open 0) |
| 一盃口 | 1 | - | two identical runs (not with 七対子) |
| 役牌 | 1 each | 1 each | triplet/kong of a dragon, the seat wind, the round wind (a double wind is 2) |
| 嶺上開花 | 1 | 1 | win on a kong replacement |
| 搶槓 | 1 | 1 | |
| 海底摸月 | 1 | 1 | ツモ on the last live tile |
| 河底撈魚 | 1 | 1 | ロン on the last discard |
| 三色同順 | 2 | 1 | the same run in all three suits |
| 一気通貫 | 2 | 1 | 123, 456, 789 of one suit |
| 混全帯么九 | 2 | 1 | every set and the pair has a terminal or honour, at least one run |
| 七対子 | 2 | - | 25 符 always |
| 対々和 | 2 | 2 | |
| 三暗刻 | 2 | 2 | a triplet completed off a discard isn't concealed |
| 三色同刻 | 2 | 2 | |
| 三槓子 | 2 | 2 | |
| 小三元 | 2 | 2 | plus its two 役牌 |
| 混老頭 | 2 | 2 | plus 対々和 or 七対子 |
| 二盃口 | 3 | - | instead of 一盃口 |
| 純全帯么九 | 3 | 2 | every set and the pair has a terminal |
| 混一色 | 3 | 2 | |
| 清一色 | 6 | 5 | |
| 流し満貫 | mangan | | opt **on**: at a 流局, a pond of only terminals and honours, none of them called. Paid as a ツモ mangan; the 流局's tenpai payments are not made |

Yakuman (役満, 13飜 each, opt **combine**: two yakuman pay double):

| 役満 | Notes |
|---|---|
| 国士無双 | the 13-sided wait (十三面) counts as one yakuman (opt: double off) |
| 四暗刻 | concealed; off a discard only on the pair (単騎), else it's 三暗刻 + 対々和. 単騎 single (opt) |
| 大三元 | 包 (§4) |
| 小四喜 / 大四喜 | 大四喜 包 (§4); single each |
| 字一色 / 清老頭 / 緑一色 (發 not required) | |
| 九蓮宝燈 | concealed; 純正 (nine-sided) single |
| 四槓子 | |
| 天和 / 地和 | 地和: a non-dealer's first draw, no call before. No 人和 |
| 数え役満 | opt **on**: 13+ 飜 from ordinary 役 and dora pays as a yakuman |

## 4. Points

### Score

- **符**: 20 base; +10 for a concealed ロン (門前加符); +2 for a ツモ (none with 平和); sets as
  below; +2 for a 役牌 pair (a double-wind pair +4); +2 for a 嵌張, 辺張 or 単騎 wait. Rounded up
  to 10. Exceptions: 七対子 25; 平和ツモ 20; an open hand that comes to 20 is 30 (喰い平和).

  | Set | Open | Concealed |
  |---|---|---|
  | triplet, simples | 2 | 4 |
  | triplet, terminals/honours | 4 | 8 |
  | kong, simples | 8 | 16 |
  | kong, terminals/honours | 16 | 32 |

- **基本点** = 符 × 2^(飜+2), capped: 満貫 2000 (5飜, or 3-4飜 at 2000+), 跳満 3000 (6-7),
  倍満 4000 (8-10), 三倍満 6000 (11-12), 役満 8000 (13+, or a yakuman). **切り上げ満貫** opt
  **off** (4飜30符 stays 7700).
- Non-dealer: ロン 4× from the discarder; ツモ 1× from each non-dealer, 2× from the dealer.
  Dealer: ロン 6×; ツモ 2× from each. Each payment rounded up to 100.

### Around the hand

| Rule | | JP |
|---|---|---|
| Start / return | opt | **25000 / 30000** (オカ: the top player takes the 20000 difference) |
| ウマ | opt | **+30 / +10 / -10 / -30** (thousands; M-League) |
| 本場 | JP | each adds 300 to a win (100 from each on a ツモ), to the first winner only at a ダブロン |
| 供託 | JP | riichi sticks go to the winner (the first in turn order at a ダブロン); left at the game's end, to the top player |
| 流局 tenpai | JP | 3000 from the noten players to the tenpai ones (1/3: 1000 each, 2/2: 1500, 3/1: 1000). A hand whose every wait is the player's own four isn't tenpai. All tenpai or none: nothing |
| 包 (責任払い) | JP | 大三元 (the 3rd dragon set's thrower) and 大四喜 (the 4th wind set's): on a ツモ they pay it all; on a ロン by someone else, they and the discarder pay half each. They answer for the whole hand, any other yakuman with it included, and pay the 本場 (Tenhou: 複合役満を含む得点…積み棒は包; M-League and Mahjong Soul make them answer for their own yakuman only) |
| 飛び | opt | **on**: the game ends when a player goes below 0 |
| アガリ止め | opt | **on**: in the last hand the dealer may stop after a win or tenpai if in first place - the game simply ends, for bots and players alike (Tenhou stops it the same way) |
| Ties | JP | the same points: the seat nearer the first dealer ranks higher |
| Chombo (錯和) | JP | a false ロン / ツモ: the offender pays a mangan (dealer 4000 all, else 2000 / 4000), the hand is replayed, no 本場 |

## 5. Impact on the app

**Shown in 漢字, no kana.** Kevin's ask (2026-12-12) is no Japanese kana on screen; Chinese
(漢字, the app's Cantonese labels) is fine. So a JP table reads the way Hong Kong players
talk about 日麻: the style is 日麻 (日本立直麻雀), 役 by their 漢字 names in traditional
characters (立直, 平和, 斷么九, 一盃口, 混一色, 國士無雙 ...: `JpYaku.zh`), limits 滿貫 / 跳滿
/ 倍滿 / 三倍滿 / 役滿, 寶牌 / 裏寶牌 / 赤寶牌, the round as 東一局, 本場 and 立直棒, abortive
draws by their names (九種九牌 ...) with English beside them. English sits beside the 漢字
where a newcomer needs it (each 役's line, the Scoring chips' titles, the 設定 sheet), and
han / fu, Ron / Tsumo stay in English in the points note. The table's calls and bursts (胡,
自摸, 碰, 上, 槓, 過, 出銃, 立直) are the app's Chinese, as at every other table. The game's data
keeps the Japanese spellings (the 役 table's `ja`, an abortive draw's `abortive`, the 立直
table bonus), so saved games and the protocol are unchanged.

### Engine - hand shape and scoring (`shared/engine/styles/jp*.ts`)

- **`jpShape.ts`**: 4 melds + pair (mahjong.ts's search, as HK), 七対子 and 国士無双 on 14
  tiles. Waits, shanten (the best of the three shapes).
- **`jpScoring.ts`**: a separate scorer, like HK's. Every reading of the hand (each meld split,
  七対子, 国士) and every place the winning tile could sit (its wait) is scored; the best kept by
  points, then 飜. Result: 役 lines, 飜, 符, 基本点, the limit name. With no winning tile given
  (the Scoring tab before one is marked) each of the hand's tiles is tried as the winning one
  and the best kept, flagged `bestWait` when the choice changed the score, so the screen says
  "read on its best wait" (234m567m234p456s88s reads as 平和 斷么九 30符, not 40符).
- **`jpMoney.ts`**: 基本点 → each seat's payment, 本場, 供託, 包, tenpai payments, chombo, the
  game's final ウマ / オカ.
- **StyleScore** grows an optional `fu` and `points` (基本点): JP's `total` is 飜 (a yakuman
  13 each). **StyleWin** grows `dealer`, `honba`, `pot` (riichi sticks): payments need the
  dealer, which HK never did. HKTW and HK ignore them.
- **Red fives**: `Tile` has an optional `red?: true`; `sameTile` and `tileKey` ignore it, so a red
  5 is a 5 everywhere else. The wall marks one 5 per suit (`PlayFeatures.redFives`); melds and
  discards take the hand's own tiles (a plain 5 asked for keeps the red one; bots keep theirs);
  the JP scorer counts each as a dora (`PlayWinFacts.red`). The 3D table has a red face for each
  ("m5r"), and 2D glyphs tint red. The protocol's tile takes `red`.

### Play (`shared/engine/game.ts`, `bots.ts`)

- PlayFeatures grows what JP needs, each undefined (off) for HKTW and HK (as built):
  `dora` (5 indicators and their 裏 taken off the wall's back, beside the 4 kong replacements
  of `deadWall`), `riichiRules` (the 1000 stick, closed only, 4 tiles left, points enough,
  calls end 一発, ダブル立直 needs no calls, a kong in riichi only keeping the waits),
  `passedWinBar: "furiten"` (§2, replacing 過水), `baoOnDiscard` (包 on a ron: half each),
  `match` (start points, 東風 / 半荘, 飛び, アガリ止め, 三家和, 流し満貫, abortive draws).
  A match's state is `GameState.match` (points, 本場, 供託); the dora `GameState.dora`.
- Abortive draws built: 九種九牌 (the player's choice, a button), 四風連打, 四家立直, 四開槓,
  三家和. 流し満貫 is paid as a 満貫 自摸 at the 流局.
- The 叮 state (Player.riichi) carries JP's リーチ: its lock, 一発 and the sideways tile are
  already there. JP adds the stick, the dora reveal and 一発 ended by any call.
- Points: the table keeps each seat's points (from 25000) and the 本場 / 供託 count. A JP game
  ends (§1), unlike HKTW / HK's endless Play, with a final standings sheet (ウマ / オカ).
- Bots: shanten by JP's shape; a hand with no 役 in reach doesn't call (no 後付け gamble beyond
  役牌 / タンヤオ / 混一色 / 対々 plans); riichi when tenpai and concealed with a fair wait;
  fold against riichi by genbutsu / suji / kabe (their danger model already counts discards
  after a 叮). `aimShanten` with a least of 1 = "has a 役". With フリテン a player's own
  pond (claimed-away tiles too) is sure-safe against them (`sureSafe`, 現物). Measured
  (2026-12-12, 4,000 hands a seed, seeds 11/12): 現物 alone, and with a stronger 筋 read,
  moved deal-ins nothing beyond noise - which tile matters less than whether to push - so
  筋 stays as in HKTW; 現物 stays because it's simply true.
- Arena: `npm run arena -- --style jp --session 8` plays the bots at JP (its wall, red fives,
  money); Net/hand is then the points moved, sticks and the draw's pay-in included. On
  2026-12-12 (1,600 hands a seed, seeds 3/5/9): wins 15-25%, deal-ins 10-15%, riichi 13-29%,
  about 21% drawn - in the range of human online play. 大牌 Hunter loses (about -300 a hand):
  it chases big hands, slow at JP. Letting small wins go matters little there: lowering its
  JP bar from 跳満 to 満貫 moved nothing beyond noise, so it was left as is.

### Online, ledger, UI

- Online: `style: "jp"` and its rules in the table settings; the view carries the dora
  indicators, riichi sticks, 本場 and points. Protocol bump (9).
- Ledger: Play's JP record (戰況) - wins with their points, 流局 with who was tenpai, riichi
  sticks through the pot, 本場. A JP game keyed in by hand: the win sheet takes 飜 and a 符 pick
  (its points from both; at a ダブロン the 本場 and sticks go to the first winner in turn order
  after the discarder, whichever was tapped first; a hand recorded from Scoring keeps its 符,
  limit hands included), the bonus sheet has 立直 (the stick
  onto the table), and 流局 asks who was ready (or 途中流局, called off). Each seat's card shows its
  points (25000 plus its net) and its place with the ウマ / オカ score were the game to end now
  (the sticks on the table to the top); the status shows 本場 and 供託 in place of 東 / 圈.
  Play's and online records start each new match's points over (the dealer event's
  `newMatch`), and the online 終局 page ranks a JP table as 結帳 settles it - each seat's final
  scores summed over every finished match and the one in play - with the match's own points beside.
- Play's 聽 numbers: never the face-down 裏ドラ; a wait with no 役 (undeclared) reads 無役;
  face-up dora indicators count as seen in every "left" count (bots' too); the waits card
  marks 振聽 when a wait is in your pond (the tile being thrown included).
- 結帳's share link and picture rank and settle on the final scores too; the Stats' time in
  1st / above-start rates go by each match's own points, a game's 1st by its final scores.
- The Discards drill grades with JP's hands (七對子 counts), as Endless does.
- A Ledger substitute mid-match takes over the seat's points; the one who left is settled
  on their own net (1 per 1000), so 結帳 still sums to 0. A game with no hands settles nothing.
- Online, a 流局's tenpai hands are shown even at a table hiding losing hands; out of time
  with no tile drawn, a tile is thrown (never a 自摸 or kong made for you), as offline.
- Scoring: 嶺上開花 needs a declared kong; 雙立直 allows a concealed kong, as 立直 does.
- Ledger 詐胡 stays the set penalty when sent through Scoring; no 高分 flag on JP points.
- Tried and dropped (no clear arena gain, seeds 41/42, 600 walls, one bot at a time): bots treating
  a フリテン wait as no ロン (declare riichi on it), and bots giving up the "riichi gives a 役"
  shortcut when they can't declare (under 1000 points / wall too short). Hunter lost ~110-160 a
  hand with the first; the rest moved within seed noise.
- Play's result card shows the dora indicators, and the 裏寶牌 after a 立直 win.
- Waits links carry their style (?style=jp); one from a style shown here opens in it.
- Recording a Scoring hand into a Ledger game scores it under that game's 設定.
- Bots declare リーチ on any ready concealed hand with no 役 without it (else it could only
  win by 自摸): arena seeds 41/42, 600 walls, rule on vs off per bot - net per hand Veteran
  +40/+156, Speedster +20/+143, Iron Wall +113/+251, Hunter -52/+50 (noise). Kept.
- No 自摸 straight after a 吃 / 碰: a call that completes the hand must discard (the win off
  that tile was the ロン - passed, or barred by フリテン).
- Ledger 結帳 for a JP game settles the final scores (uma / oka in, sticks still on the table
  to the top player), each finished match's added up, at $ per point.
- Ledger keyed entry: 流局滿貫 (nagashi) on the 流局 sheet; 包 for a single 役滿 win (pays all on a
  自摸, half with the discarder - or all, being the discarder - off a discard); 本場 set on
  the 座位 sheet (in place of HKTW's 連莊) for a match keyed from partway through.
- Scoring → Ledger: a 數え役滿 goes as one 役滿 (13 飜), however many 飜.
- Several yakuman in one hand: each line shows its own 13 飜, the hand named 雙倍役滿 /
  三倍役滿 ... (Scoring tab and Play's result card alike).
- 包 on the result card: a ロン by the 包 seat itself reads that it pays it all; a ダブロン's
  second winner's 包 gets its own line.
- Waits tab: a JP hand is 14 tiles at most (typed, scanned or from a link); discard advice
  counts 七對子 / 國士 draws; Breakdown reads 七對子 / 國士無雙; no joker key (HKTW's).
- Lobby: no 再諗過 row and no empty "More" section for 日麻.
- Scoring tab: the chips keep to what a table allows - 立直 and 一發 with a 暗槓 (still
  closed), no 一發 with 嶺上開花 (the kong ended it), 天和 / 地和 by the seat wind (a win on the
  deal is 天和 at 東, 地和 elsewhere), 赤ドラ up to the table's red fives; the points line
  prices the hand at the seat picked (東: the dealer).
- Scoring tab: JP chips (立直, 雙立直, 一發, 自摸, 嶺上開花, 搶槓, 海底撈月 / 河底撈魚, 天和,
  地和; 寶牌, 裏寶牌, 赤五 counters), the result in 飜 / 符, its limit (滿貫 ...), and what it
  pays as the hand was won (Ron, or Tsumo when 自摸 is on).
- The 設定 sheet ends with a newcomer's reference: how a hand scores (役 needed, 飜 / 符,
  the limits as this table's 切り上げ / 数え set them, open hands, 振聽) and every 役 by its
  value, concealed and called (open 斷么九 as the table sets it).
- Scoring tab: a kong declared after 天和 / 地和 turns the chip off (any style's), and the
  engine scores no 天和 / 地和 with a kong (its draw was a 嶺上 tile); the 赤五 count can go up
  to the red fives of the Ledger game the hand is recorded to.
- Ledger: a match's sticks go to the first winner worked out on replay, so deleting or fixing
  an earlier hand hands them on; no HKTW 預設獎罰 picks (花, 暗槓, 骰 ...) and no 拉踢 tool;
  Stats calls the pot 立直棒 / Riichi sticks and leaves out 拉踢 (HK too).
- A Waits link with no style is HKTW's and opens in HKTW.
- Online at a table that hides losing hands: the hand that called 九種九牌 is shown (it is the
  proof), and a hand shown anyway (tenpai at a 流局) offers no 亮牌 button. A watcher's tile
  count leaves out the face-up dora indicators.
- The 設定 toggle reads "South round" for 東風 (it plays on into South), "West round" for 東南.
- Hidden behind Developer → Tools → Style (`mjwaits.styles`), like HK.

## 6. Build order (smaller PRs, each its own branch)

1. This rulebook; JP shape, scorer and money as plain engine modules with tests - not yet a
   registered style, so nothing in the app changes. (PR 368)
2. Register JP (style id, label, UI chips): the Scoring tab, Waits and Drills in JP.
3. Play offline: 王牌 and dora, リーチ with sticks, フリテン, 流局 payments, 本場 / 供託,
   連荘, game end; bots.
4. Online (protocol 9, Worker) and the ledger.
5. Red fives in the tile set and the 3D table.

Step 1 shipped in PR 368; steps 2 to 5 in the PR after it, together - registering the style runs
it through every style's tests and the Worker's, so Play, online and the Ledger come with it.

## 7. Decided, and still open

Decided (2026-12-12, Claude's recommendation at Kevin's request - "M-League / Tenhou"):
everything above as defaults. Open for Kevin once he's played it:

1. ダブロン (Tenhou) or 頭ハネ (M-League).
2. ウマ: M-League's 10-30, or Tenhou's 10-20 / WRC's 5-15.
3. 西入 (Tenhou plays on into West when nobody has 30000): built as an option (設定 "West
   round"), off by default as M-League. On, the last hand ending with nobody at the return
   points plays on into West (East into South for 東風戦), sudden death: the first hand that
   ends with someone there ends the game, and West's (South's) last hand ends it - but the
   dealer keeping the deal comes first (Tenhou: 親の連荘がある場合は連荘を優先), so it plays on
   unless the dealer is the one on top at the mark and アガリ止め is on (a tie on top goes
   to the seat nearer the first dealer, as in the standings).
4. Red fives: 3 by default, as M-League (設定 can turn them off).
5. A keyed-in JP game's standings: shown live on the Ledger cards (place and ウマ / オカ score).

## 8. Checked against other rule sets and references (2026-12-12)

Kevin asked to compare the app with the popular JP games and the research on JP mahjong. A
review read Tenhou's rules page (tenhou.net/man), Mahjong Soul's ranked rules, M-League's
official rules (m-league.jp/about), Microsoft Research's Suphx paper (Li et al. 2020,
arXiv 2003.13590, trained and ranked on Tenhou's rules) and the mjx / Mortal / NAGA work, and
ran the open-source Python `mahjong` library's own test cases through the app's scorer.

- **Scoring: matches.** 118 of 118 hand cases (yaku, han, fu, every yakuman, 24 hands from
  real Tenhou games), 47 of 47 points-table cases and 16 of 16 well-known values agree.
- **Fixed where the app broke the Tenhou rules it says it follows:** 国士無双 robbing a
  concealed kong; 包 covering only its own yakuman and the discarder paying the 本場 on a
  包 ロン; 西入 ending on the dealer's 連荘; an open / added kong's dora waiting past a second
  kong; a チー / ポン offered that left only 喰い替え-barred tiles; a fifth kong with 四開槓 off.
  Each has a test.
- **Where M-League plays differently** (options the app could add if wanted): 切り上げ満貫 on,
  no 数え役満, no abortive draws, no 飛び, no 流し満貫, 頭ハネ, kan dora turned at once,
  riichi with any points, tied players splitting the place points, chombo -20 off the
  final score, 包 for 四槓子 too, and declaring noten at a draw.
- **Where Mahjong Soul plays differently:** 三家和 is paid, not a draw; 国士 may rob a
  concealed kong; a wait all in sight isn't tenpai at the draw; 包 answers for its own
  yakuman only.
- **For the bots, from the AI work:** play for the final place, not the points (Suphx learns
  from the final rank; in the last hands 4th must push for enough to move up, 1st can fold
  early); push-or-fold is the decision that matters (what the arena measured here too); and
  fold against an open hand that's clearly ready, not only against riichi.
- **Placement play, measured:** a version where, in the last hand, 1st place well clear folds
  sooner and 4th never folds and plays for value made no difference in about 1,200 games per
  seed (average place +0.01 for Veteran, -0.04 for Speedster: noise), so it isn't in. The
  arena now reports games, average place and average final score for JP (`--session 200`).
- **Reading open and closed hands, measured:** the arena's readiness calibration
  (`--calibrate`, fixed to count JP's 13-tile hands) shows the bots' threat curve, fitted on
  HKTW, is off for JP: a closed hand that hasn't declared リーチ is seldom ready (~10% at
  most - a ready closed hand mostly declares) and called hands less often than assumed
  (two calls at 7-9 discards: 29%, not 45%). A JP-fitted curve helped Veteran and hurt Iron
  Wall on both seeds tried (about 1,200 games each), so the bots keep the old curve for now.

Review round 9 (2026-12-13): bots at a JP table never say a line with 叮 in it (nor play the
recorded 叮 call: the 立直 burst is silent), and "ahead / behind" talk starts at 8,000 points,
not 6台. The Dice tab shows JP's wall: 17 stacks a side, two dice, no 換牌 Swap. A 役滿's 包
picked on the 食胡 sheet survives a trip to Scoring. 設定's 詐胡 is just on / off (the
amount is the style's chombo payment).

Review round 10 (2026-12-13): a keyed 流局 can be fixed from 最近 (who was tenpai, 流局滿貫,
abortive) and later hands follow; a chombo left at the style's amounts is marked `styled` and
priced on replay by who deals then, so fixing an earlier hand reprices it (typed amounts stay).

Melds as at a riichi table (2026-12-13, `PlayFeatures.sidewaysCalls`): on the 3D table and the
result card the called tile lies sideways where its giver sits - the left end from the player on
the left (a chow's always), second from across, the right end from the right; a 加槓's fourth
lies sideways beside the called one (toward the middle of the table: `GameMeld.added` marks it);
a 暗槓 is four in a row, its ends face down. HKTW and HK keep the called tile in the middle and
a kong's fourth on top.

Round 11 (2026-12-14, review wf_da74568f-5cc + a UI pass Kevin asked for):
- 設定 sheets (JP and HK) opened from Play's New game or an online table's setup take Play's look
  (`StyleRulesSheetProps.inPlay`, src/styles/RulesShell.tsx): its dark card and header, gold choices.
  Choices are sized to their words (no more "East + South" spilling out of its button); a choice
  group too wide beside its label takes the next line; rows no longer squash in the scrolling list;
  "Reset to house rules" sits under the rules, above the 役 / 番 reference; 番 steppers' numbers
  centred. On the New game page the style and 設定 rows span both columns of a phone on its side.
- Play's 戰況 shows each seat's points held (as the seat badges), the change since the start under
  them, ranked by points. Stats ranks a JP game by its final scores (ウマ / オカ, as 結帳): the
  leaderboard, a player's 第n名 and the past games list (which shows those scores).
- The guest's rules line names any house switch changed from the defaults (counted yakuman,
  yakuman adding up, double yakuman, abortive draws, nagashi, bust, dealer stopping).
- Scoring: an open meld after 立直 / 一發 / 裏寶牌 clears them. The review sheet doesn't mark your
  last discard 出銃 when your added kong was robbed, and highlights the very five you threw.
- 3D table: an added kong's sideways fourth no longer lands on the next column of a side seat's
  melds (`Group.inExtra`; the column is that much deeper, its melds kept on the owner's side).


### Round 12 (UI pass)

- Ledger win sheet: the 符 row sits beside its label like 飜, in an even
  grid (6 + 5), not 9 + 2 with "100 110" alone.
- Field names (流局滿貫, 包) keep to one line; a long note beside them wraps.
- Ledger 設定 at a JP table hides 封頂 (the 飜 keypad has none) and 執位提示
  (a match ends before 北圈北局).
- 詐胡 sheet: a non-dealer's chombo reads "8000 in all", not "4000 each".
- 座位 sheet: on a reset round the 本場 shown is the 本場 kept (it used to
  zero them).
- Play bar: "0本場" no longer shows; the bar's gaps close up and a long
  prompt is cut short before the 聽 is squeezed out.
- 立直 button padded like the other two-character calls (自摸).
- Result card: a sideways tile's edge is below it; the 寶牌 / 裏寶牌 tiles
  are drawn at a readable size.
- Play 戰況 from the second hanchan: the small figure is this match's change,
  and the 玩家 card ranks by points held.
- Online lobby: the rules sheet's backdrop covers the screen; a guest's tap
  on the table's style no longer loads their own rules.
- Waits: no jokers in a JP hand; a Recent hand saved in another style says
  so, and each style keeps its own Recent entry.

### Round 13

- A counted 役滿 (數え) shows its real han total, the lines above adding up
  to it (still paid as a 役滿; Scoring→Ledger caps it at 13). A real yakuman
  stays 13 each.
- The keyed win keypad ignores 封頂 at a JP table (the row is hidden there).
- Result card thoughts: "let a win go by" only for a bot that turned down a
  win it could call (new Player.declinedWin) - not JP フリテン's marks.
- 局 table: at a JP table each cell's 胡/摸/銃 mark sits over its number, a
  size down, so "摸+12000" fits a 375-wide column.
- A shared link's 玩家 card and the 走勢 picture rank by final score.
- The play bar's prompt cut-short rule is JP's only (an HKTW prompt reads in
  full, the 聽 giving way as before).

## 9. 入門 Learn 日麻 - the tutorial in Play (2026-12-14)

Play's home has an 入門 chip (only while 日麻 is a style shown). It opens a
lesson list; the first time, it asks what you already play - 新手 new,
港式 HK, 港台 HKTW or both - kept on the phone (`mjwaits.learn`, with the
lessons done) and changeable from the list. Lessons skip what carries over
and say where 日麻 differs from what you know.

How a lesson runs (`src/learn/`):

- `rig.ts` lays out the wall: hands, then each draw in table order (a call
  changes the order), dora/ura stacks and kong replacements, the rest a
  seeded shuffle. Rules: 日麻 defaults, three red fives, no abortive draws.
- `lessons.ts` holds the lessons - a rigged table and steps. A step waits
  for its moment (now, your turn, a call offered to you, the hand's end),
  says something (per background), lights tiles, and wants one thing: Next,
  a quiz answer, a discard (of given tiles), a call or 過, 自摸, a 槓, 立直,
  Play (the hand played out any way; its end brings the next step), Finish.
  A rig can have a bot declare 立直 on a given throw (`riichi`).
- `patterns/` holds the 役 pattern lessons, one file each with its own test
  (役牌, 三元, 斷么九, 順子役, 帶么, 刻子役, 一色, 清一色, 七對子, 一發,
  偶然役, 役滿): each builds its
  pattern at the table - taps on the hand, the calls or throws that make it -
  wins, and lights its line on the card, with a quiz on a sibling pattern or rule
  (in tile pictures where it's about a hand's shape). The list groups lessons under `part` headings: 基本 The
  rules, 役 The patterns, 實戰 At the table. A lesson plays with no bust: it's
  one hand, so a 役滿 off one player shows its card, not match standings.
  `walk.testkit.ts` is the walker every lesson's test runs (`checkLesson`).
- `coach.ts` is the gate between the step and Play: a tap the step doesn't
  want is refused with a reason, only the step's call is offered, only its
  buttons show. Reading, a quiz or Finish holds the table.
- In a lesson PlayPanel deals the rigged wall, never saves (your game stays
  as it was), has no menu, 自動, hints, clock, waits or bot talk, and the
  bots throw what they draw and never call (and the result card skips what
  each bot was up to). A `free` lesson instead deals at random against
  Play's own bots - calls, 立直 and all - with the hint and waits on. JP hands were never in 我的紀錄
  or the recorder, so a lesson isn't either. Offline only.
- `lessons.test.ts` plays each lesson for each background as Play would,
  and checks the gates, the offered calls, that no step passes up a win
  (振聽 - the table would say so), the tile count, no kana, one right
  answer per quiz. A free lesson is played by Play's bots from every seat,
  over a dozen deals, to its end.

Lessons now:
1 牌與和牌 tiles and the goal (tap the two tiles not yet in a set; ends in a
  門前清自摸 win);
2 一巡 a turn (tap who's next, tap your throw in your pond, 摸切, throw back
  to 13 and ready);
3 碰 上 槓 calls (tap who you can 上 off; pung, chow, 食替 behind Why?, 過 to
  keep a two-sided wait, a closed kong of 東 - double 役牌; it opens nothing,
  but the 碰 and 上 already did - and its new dora indicator in the bar);
4 役 (closed-only 役, those that survive a call, 七對子 and 國士無雙; a
  closed hand with no 役 can't take a discard - the 胡 shown greyed,
  無役 - then wins by 門前清自摸);
5 立直 (declared on the second turn - the first would be 雙立直, 2 飜, a rare
  case left out - then a 胡 off a discard with 一發);
6 振聽 (a 斷么九 hand, so only 振聽 stops it: a wait in your own pond
  greys the 胡; 自摸 still wins; passing a win - unlike 過水 or 蘇州過後無艇搭; a quiz on
  the result card);
7 寶牌 (indicator order, quizzes, dora aren't 役, then 立直 + 自摸 adding
  up 立直, 一發, 門前清自摸, 寶牌 2, 裏寶牌 1, red 1).
8 計分 scoring (飜 and 符; tap the two-sided wait of 平和; 立直 平和
  斷么九 3 飜 30 符 as dealer - 5800 from the thrower; then the limits beside
  that card, the dealer's half again; quizzes on who pays);
9 防守 defence (南 throws 4萬, then declares 立直; only 現物 may be thrown -
  their own tile or one passed after it; tap your 筋 tile, 7萬 - not
  現物, but safer);
10 一場 the match (25000 points, 東風戰 and 半莊; a 碰 of 中 for 役牌
  and a win; 連莊, 本場, 流局 and noten payments, sticks);
11 實戰 a hand of your own (free: a random deal against Play's bots; a step
  first reads the hint's marks and the waits card).

"both" words fall back to hk; hk words that say 港式 lacks something 港台
has (立直 vs 叮, 振聽 vs 過水) carry their own `both`.

Show, then say (2026-12-14): the table does the pointing, the learner taps,
and the coach's line stays short.

- A step's `show` cues the table: gold rings round pond tiles (the newest
  throw, a tile by code, a seat's sideways 立直 tile), round name cards and
  the dora bar; a seat's 現物 (everything else greyed, as holding a 立直
  card does in a game); the waits help (triangles, the waits card) on that
  step; and lit lines on the result card (a 役, the 符 line, the dora row).
- A `pick` step asks for a tap - a hand tile, a pond tile (pressed, as for
  見牌) or a name card, a given number of them. A wrong tap is refused with
  why; the right ones lift (hand) or ring (pond, card), then the answer and
  Next show. Picks replaced the quizzes that were really "find it on the
  table" (your three 筒, the red 5, who you can 上 off, what rules out
  斷么九, the wait in your pond, your dora).
- A quiz's options show shuffled (`quizOrder`, seeded by the question, so
  the same every time; "None" stays last) - the right one isn't always first.
- Missed twice, shown (`revealFor`, `MISSES_TO_REVEAL`, `countsAsMiss`):
  after two wrong tries at what a step asks - a wrong tap, a refused throw
  or call, a wrong quiz answer; not a tile tapped while a note, quiz or tap
  step holds the table, nor a re-tap of a tile already picked - the table
  shows the answer: the hand tiles still to tap lit (in the row as shown,
  sorted) and the rest dimmed, pond tiles or name cards ringed, the button
  to press ringed (碰, 上, 胡, 過, 自摸, 槓, 立直 - until it's tapped), the
  quiz's right option marked. The refusal gives way to a gold line saying
  where to look (none for a quiz: the marked option says it). A discard's
  tiles are lit already. The count starts again at each step; the test
  checks every reveal is an answer the step takes, part-picked too, in
  another hand order, and only buttons on offer.
- `more`: the rest of what a step could say sits behind a "Why?" chip
  (after a pick is answered), next to Next.
- The test caps a step's line at 110 characters (title 24, quiz answer 90,
  pick answer 120, "Why?" 330), allows no more than two Next-only steps in
  a row, wants half of each scripted lesson's steps to be taps or moves,
  and checks every cue against the table it plays: rings resolve, 現物 only
  of a seat in 立直, lit lines on the card. In a 日麻 game, holding a 立直 player's
  name card now lights their whole pond too (their own throws are 現物 by
  振聽), not just from the declaring tile - as the lesson shows; 叮 in 港台
  is unchanged. In a short landscape phone the
  coach keeps to a third of the height.

Step moments (coach.ts `At`): now, myTurn, myWin (a 自摸 there), myClaim,
myRon, missedWin (a discard completes the hand but it can't be taken -
振聽 or no 役: the table holds and shows 胡 greyed), over (the result card
carries the coach then - quiz and the card's own Next; at the last step
the card offers Again and "Next: <lesson>" - Done after the last lesson,
Deal another for the free hand). The coach panel steps down below 西's
name card when a step rings that card alone (or asks for a name card tap);
a ring on 西's thrown tile already says who, and stays uncovered.
An open hand's greyed 胡 says 無役 can't be mended by 自摸. The test pins each win's exact lines, so a lesson's words and its
table can't drift apart.
