# HK style (港式) - rules and impact

Draft, 2026-12-06. Lives on the `hk-style` branch only; nothing here reaches main until the
whole HK style is tested end to end.

The app has two **styles**. They are not house-rule sets of each other:

| | **HKTW** (港式台牌 - today's app) | **HK** (港式 - new) |
|---|---|---|
| Code id | `hktw` | `hk` |
| Hand | 16 tiles, 5 melds + pair (17 to win) | 13 tiles, 4 melds + pair (14 to win) |
| Unit | 台 | 番 |
| Money | base + 台 + 莊, 拉/踢, 反雪, jackpot | 番 → points table, 半辣/全辣, 包 |

A style is fixed for a game. House rules (the 設定 sheet) tweak values *within* a style.

Each rule below is marked:

- **=** same as HKTW: reuse its code.
- **≠** different from HKTW: HK has its own version.
- **HK** HK only.
- **?** open: a choice for Kevin. The value shown is the draft default; the code reads it from
  settings, so changing it later is a settings edit, not a rewrite.
- **opt** a table option (`HkRules` in `shared/engine/styles/hkScoring.ts`). The value shown is the
  default, as Kevin's table plays (decided 2026-12-07).

---

## 1. Tiles and table

| Rule | | HK |
|---|---|---|
| Tile set | = | 136 + 8 flowers/seasons = 144; 設定 花牌 can play 136 with none (no 花 番 then) |
| Hand size | ≠ | 13 each, dealer starts on 14 |
| Win shape | ≠ | 4 melds + 1 pair (14), or a special hand (§2) |
| Bonus tiles | = | set aside and replaced from the back of the wall |
| Wall end (留尾) | = | 0 kept back, like HKTW (HKMA: a 流局 once the last tile is drawn and its discard isn't won) |
| Calls | = | 上 from the left only; 碰 / 明槓 / 暗槓 / 加槓 from anyone |
| Claim priority | = | 食糊 > 碰/槓 > 上 |
| Two wins off one discard | opt | **截糊** (first in turn order wins), or 一炮多響 |
| 搶槓 | = | an added kong; a concealed kong only by 十三么 (HKMA: 暗槓不可以搶槓, 十三么除外 - PlayFeatures.concealedKongRobbedBy) |
| 叮 (riichi) | ≠ | none in HK |
| 過水 (passed a win) | HK | 蘇州過後無艇搭 (HKMA): a win passed up off a discard bars that tile (跟張) till your next draw; pung / chow unaffected. PlayFeatures.passedWinBar "same-tile" (HKTW: "until-discard") |
| Calling back | HK | HKMA: a passed-up pung's 跟張 may still be 碰'd, and the tile you just threw called back (上 its 諸張 too), unless the call would set up 包 against its thrower (its 4th shown set, or 3rd dragon set) - then barred till your next draw. HKTW's house rule bars them always. PlayFeatures.callBack "unless-bao" |
| 食換 (偷張) | = | no discarding the pung's tile straight after a 碰, nor the swap tile after a 上 |
| 換牌 swap round | ≠ | none in HK |
| Dealer | HK | dealer wins → 連莊 (設定 連莊 / 過莊: HKMA plays 連莊 in finals, its heats don't - 不設連莊, 16 hands a game); draw (流局) → the deal passes (HKMA: 流局時莊家不會連莊); anyone else wins → deal passes. No extra 番 for the dealer. PlayFeatures.drawKeepsDealer false, winKeepsDealer from HkRules.dealerStays |
| Minimum to win (起糊) | opt | **3番** |
| Limit (爆棚 / 滿糊) | opt | **10番** |

## 2. Special hands

| Hand | | HK |
|---|---|---|
| 十三么 | ≠ | the 13 orphan kinds + one doubled = 14. Fully concealed. Limit |
| 七對子 | opt | **off**. If on: 7 different pairs (four of a kind isn't two), 4番 |
| 九子連環 | HK | concealed one-suit 1112345678999 + any tile of that suit. Already a normal 4+1 shape, so it needs no new shape code, only a scoring pattern. Limit |
| 十六不搭, 嚦咕嚦咕 | ≠ | 16-tile only: not in HK |

## 3. 番 list (draft defaults; every value is an option)

**Limit** means it scores the 爆棚 value (§1) on its own.

| 番種 | 番 | Notes |
|---|---|---|
| 自摸 | 1 | |
| 門前清 | 1 | no 上/碰/明槓; per the HKMA rulebook only counted in games without flowers (設定 "門前清 with flowers" turns it on) |
| 無花 | 1 | no flowers or seasons |
| 正花 | 1 each | flower or season matching your seat |
| 一台花 | 2 | all 4 flowers, or all 4 seasons (instead of their 正花) |
| 平糊 | 1 | four runs, no triplet; any pair (an honour too) and any wait, 單吊 included (HKMA) |
| 對對糊 | 3 | four triplets/kongs |
| 混一色 | 3 | one suit + honors |
| 清一色 | 7 | one suit only |
| 混么九 | 1 | terminals + honors only, counted with 對對糊 (HKMA 花么) |
| 清么九 | limit | terminals only |
| 字一色 | limit | honors only |
| 三元牌 | 1 each | triplet of 中 / 發 / 白 |
| 門風 | 1 | triplet of your seat wind |
| 圈風 | 1 | triplet of the round wind |
| 小三元 | 5 | two dragon triplets + dragon pair (instead of 三元牌) |
| 大三元 | 8 | three dragon triplets (HKMA: 5番 plus its three 三元牌) |
| 小四喜 | limit | three wind triplets + wind pair (HKMA: limit; was 6 before the rulebook review) |
| 大四喜 | limit | four wind triplets |
| 坎坎糊 (四暗刻) | limit | four concealed triplets, no kong (HKMA: 不可有槓); off a discard only on the pair |
| 十八羅漢 | limit | four kongs |
| 十三么 | limit | |
| 九子連環 | limit | off a discard only on the nine-sided wait (HKMA); 自摸 any tile |
| 天糊 / 地糊 | limit | HKMA: 天糊 the dealer wins on the deal; 地糊 a non-dealer's dealt hand wins off the dealer's first discard. Neither after the dealer's concealed kong; a non-dealer's first-draw 自摸 is no 地糊 |
| 槓上開花 | 1 | win on a kong replacement draw; a flower drawn since the kong makes it a plain 自摸 (HKMA: 摸花等於狀態重設) |
| 槓上槓自摸 | limit | two kongs in a row, then win on the second replacement draw (HKMA; replaces 槓上開花) |
| 海底撈月 | 1 | 自摸 on the wall's last tile (off the last discard it scores nothing) |
| 小花糊 | 3 | 花牌 tables: win on 7 bonus tiles, whatever the hand - declared on the bonus tile that makes 7, before its replacement: the draw stops there and the turn offers 花糊 or 補花 (the `draw` move), nothing else; 補花 passes it up. A non-dealer dealt 7 declares instead of its first draw (nothing called first); the dealer dealt 7, at its first turn. No 自摸 番; 海底 / 槓上 may add (a kong's replacement that's the 7th stays 槓上); paid as a 自摸, no 包. Only where it's worth 起糊 |
| 大花糊 | limit | the same on all 8 |
| 搶槓 | 1 | paid as a discard by the kong player (HKMA pays it as a 自摸 by them alone - kept as a discard by choice, 2026-12-07) |

## 4. Money (ledger)

HK pays from the 番 through a points table, not the HKTW base + 台 + 莊 sum.

| Rule | | HK |
|---|---|---|
| 番 → points | opt | **半辣**: 1:1 2:2 3:4 4:8 5:12 6:16 7:24 8:32 9:48 10:64. 全辣 doubles every 番 |
| Off a discard | opt | **全銃** (HKMA rulebook): the discarder pays for all three (4×). 半銃: the discarder pays 2× points, the other two pay 1× each |
| 自摸 | HK | each of the three pays 2× points - half what a discarder pays under 全銃 (HKMA's 分數換算表: 3番 32 off a discard, 16 × 3 on a 自摸) |
| Dealer extra | ≠ | none (no 莊 台) |
| 拉/踢, 反雪 | ≠ | none in HK |
| Jackpot | ≠ | none (HKTW's house jackpot isn't in HK) |
| 包 (responsibility) | HK | HKMA rules, 自摸 only (off a discard the discarder pays): 十二章包 - whoever gave the 4th shown set; 大三元包 - whoever gave the 3rd dragon set. A concealed kong as that set: no 包. 包後不包先: with both, the later. 槓後自摸不用包 (HKMA rule 14): no 包 of any kind on a 槓上自摸 (a win on a kong's replacement, no bonus tile drawn since) - not HKTW's kong 包自摸, nor 十二章包 / 大三元包. `hkBao`, `baoOnKongDraw` |
| 詐糊 (false win) | ≠ | House rule (Kevin): the false winner pays each of the other three a limit 自摸's share (10番 at 半辣: 128 each, 384 in all), and the hand is replayed, same dealer. HKMA has them lose a limit off their own discard to no one - points a cash table can't take (`hkFalseWin`, the Scores 詐胡 sheet's default amounts) |
| Minimum check | HK | a hand under 起糊 can't be entered as a win (it's a 詐糊) |

## 5. Impact on the app

### Engine - hand shape (`shared/engine/mahjong.ts` + new `styles/hkShape.ts`)
- The existing win, waits and shanten functions already take a meld count, and they allow the
  HKTW special hands only when that count is 5. HK reuses the plain meld + pair search as is and
  adds its own special hands (十三么 at 14 tiles, optional 七對) in **`styles/hkShape.ts`**. HKTW code
  stays as it is.
- `style.ts` holds the style type and the per-style sizes (melds needed, hand size), so callers
  don't hard-code 16/17.

### Scoring (`shared/engine/scoring.ts` → new `styles/hkScoring.ts`)
- A **separate scorer**. HKTW's 4,400-line scorer is built around 台, 明/暗 pairs and 16-tile
  ladders; HK's list (§3) is short and has a different shape (limit hands, 起糊). Shared: the
  hand-splitting into melds, `GameContext` fields that mean the same thing (seat and round wind,
  自摸, winning tile, last tile, kong replacement, 搶槓), and the 設定 sheet's rule-set storage,
  under a per-style key.
- Result: `{ fan, limit: boolean, belowMinimum: boolean, breakdown }`.
- Scoring tab: hand area 14 (+1 per kong), shows 番, warns "未夠番" under 起糊.

### Ledger (`shared/engine/ledger.ts`)
- Keep the event log + replay design and the events (hand won, draw, bonus, seat swap, settings).
- Add `style` to the game. Replay picks the payout rule by style: HKTW's as today; HK's from §4
  (points table, 半銃/全銃, 包, 詐糊). No 拉/踢/反雪/莊 in HK.
- New settings for HK: 起糊, limit, 半辣/全辣, 半銃/全銃, points per unit. They must also go into
  the protocol schema (`shared/protocol/game.ts`) or the build breaks.
- Scores tab: style badge on the board and history ✓; stats split by style (a 港台 / 港式 switch
  when games of both are kept) ✓.

### Play (`shared/engine/game.ts`, `bots.ts`, `src/play3d`)
- Deal 13 (dealer 14). Win check, waits and claims use the HK shape and scorer. ✓
- HKTW-only flow off for HK, through the engine's `play()` features: 叮, 換牌, 過水, 神之手, and
  the house's table bonuses (圍骰 / 蛇骰, 花 / 八仙 / 7搶1, 暗槓, 追) and 獎池. 一炮多響 comes from
  the HK rules (截糊 by default), not Play's own setting. 嗌錯 stays. ✓
- A win under 起糊 isn't offered (claims, 自摸, the bots, the Worker). ✓ The bots steer toward 起糊
  (discards and claims weigh how far a hand falls short): in simulation 78% of hands reach 3番 and
  44% reach 4番 (73% / 28% before). ✓ They chase HK's own 13-tile 十三么 (and 七對子 where the
  table plays it) as long shots, by the engine's `longShots`, the way HKTW bots chase 十六不搭 /
  嚦咕嚦咕 / 十三么. ✓
- Money: each win paid by `hkPayments` (半辣 / 全辣, 半銃 / 全銃, 包 - the engine's `bao` reads it off the winner's melds); no 拉 / 踢, 莊, 反雪. Play's
  own record (戰況) is an HK-style ledger, so it pays the same. ✓ A winner whose hand can't be
  scored (a bug) is paid the least win (起糊), at the table and in the ledger alike.
- The ONNX discard model was trained on 16-tile hands: HK bots use the rule-based bots until a
  13-tile model is trained.
- 3D table: lays out 13 tiles fine. The bots' talk sizes a win against the style's own big win
  (the engine's `bigWin`: HKTW 10台, HK 7番). ✓
- Online: `style` / `styleRules` in the table settings (the Worker reads the rules through the
  engine), the lobby's 玩法 row, the view carries the style so each phone checks its own hand. ✓

### UI
- App-wide style chip in the header for the tools (Scoring, Waits, Drills); a fixed style per
  game for Ledger, Play and Online, chosen at 新局 / 開局 / lobby, shown as a badge. ✓
- Scoring tab in 番, with waits and discard suggestions (waits under 起糊 struck through). ✓
- Waits tab at 13 / 14 tiles (十三么 included); Drills to 13 tiles; Endless 13 + 1 with its own
  stats, counting a 十三么 (or 七對子, if played) as a win. ✓ Scan reads rows at the style's size (not yet tried on a real HK photo).
- Review fixes (2026-12-13):
  - Scoring tab: 槓上開花 needs a kong declared, 槓上槓 two (the chips grey out, and clear
    when the kongs go); 天糊 / 地糊 clear when a meld is declared. Recent hands and ?h= share
    links are HKTW's: Recent isn't shown in HK and a ?h= link opens in HKTW.
  - Ledger: no HKTW 預設獎罰 picks but 嗌錯, no 拉踢 tool, Stats without 彩池 / 拉踢; 包 on a
    keyed 自摸 (十二章 / 大三元); 截糊 keys one winner off a discard; the 詐糊 sheet keeps HK's set
    amount (no Scan / Score tiles).
  - Play: 蘇州過後 bars every tile passed before the next draw, not only the last; 花糊 on a
    kong's replacement is judged with its 槓上 (offered where that makes 起糊); a wait under 起糊
    shows its 番 marked 未夠 (not JP's 無役); no 叮 marks row; Record my play is HKTW-only.
  - Bots: the 起糊 planner counts 門前清 only where the table does (default: not with flowers).
    Measured one bot at a time (seeds 41/42, 600 walls): each bot +0.4 to +3.3 per hand, win
    rate up - kept.
  - Online: the rules line a guest sees adds 七對子, 有花門前清 and each 番 the host changed
    (not the 番 of a pattern the table doesn't play: 七對子 off, or no flowers).
  - Round 2: a 包 picked on the 食胡 sheet survives Score tiles / Scan and Cancel; a 自摸
    sheet sent to Scoring and cancelled keeps 自摸; 設定's 詐糊 is just on / off (the
    style sets the amount); Dice shows 17 stacks a side when played without flowers, and
    no 換牌 Swap; an online seat out of time with nothing drawn throws Play's suggestion
    (Veteran's pick), as offline.
  - Round 3: a flower pattern set to 0番 gives way to the smaller one (一台花 off: the set's
    正花 counts; 大花糊 off: 小花糊); Stats show 半銃's other two payers as 陪銃輸 (and in the
    points bar), not as nothing; bots at an HK table never say a 叮 line; the Waits tab's
    shanten note names 十三么 (and 七對子 if played); a 17-stack wall's break on 17 / 18 is
    drawn where the count really ends; a 詐糊 left at HK's amount is priced on replay.
- Picked on the Settings page (More → Settings), or per game when one starts.

### Architecture (how a style plugs in - for JP and later)
- **Engine** (`shared/engine/styles/`): one `StyleEngine` per style in the registry
  (`STYLE_ENGINES`, `Record<MjStyle, …>` - a missing style won't compile). It gives the hand
  shape (complete / waits / shanten), the scorer, `minWin` (起糊), `bigWin`, `bonusValue`, its
  rules (`defaultRules`, `rulesOf`) and Play's table features (`play()`).
- **`builtIn`** answers "is this HKTW?" and nothing else does: HKTW's 台 scorer and 拉 / 踢 money
  are the app's own. Every other style must give `playSituation` (Play's facts → its situation)
  `payments` (who pays what, 包 included), `bao` (who answers for a 自摸), `falseWin` (詐糊) and
  `longShots` (its special hands, for the bots) - the types enforce it.
  HKTW's kong 包自摸 is PlayFeatures.kongBao.
- **PlayFeatures** turn Play's HKTW flow on or off per style: bonus tiles, 叮, 換牌, 過水, dead
  wall, the house's table bonuses / 獎池, 神之手, 一炮多響. Each rule row in Play and the online
  lobby shows by its own feature.
- **UI** (`src/styles/`): `STYLE_UI` per style - its situation chips, 設定 sheet, rules summary,
  points note. Names and units on `STYLE_LABEL`.
- **Rules read once**: `rulesFor(style, saved)` caches what `rulesOf` makes of a saved object
  (HKTW's normalizes its whole 台 rule set: ~0.13 ms a call). Hot paths - bots, waits, a
  ledger's replay - use it, never `rulesOf` directly.
- **Safety net** (tests, for changing any of this):
  - `shared/engine/baseline.test.ts` - a fixed set of Play tables, keyed-in Ledger games and
    both exports (the JSON backup and each game's CSV), snapshotted byte for byte in
    `shared/engine/__baseline__/`. Its HKTW half was checked identical to main's code (Dec 2026).
    HKTW's tables include 換牌 and 神之手; HK's, seeds pinned to 十二章包, 花糊, 搶槓 and a 槓上自摸.
    A diff there is a change a player would see; if it's meant, rewrite with
    `npx vitest run shared/engine/baseline.test.ts -u`.
  - `shared/engine/styleKit.test.ts` - every registered style, no style named: random hands
    (complete / waits / shanten / score agree), money sums to zero and the limit holds, whole
    games with the kit's player and with the bots, Ledger games and the backup round trip.
  - `worker/test/table.test.ts` "every style online" - three hands per style over real sockets.
  - `shared/engine/testkit.ts` - the seeded player and table runner behind them (not bots.ts,
    so retuning the bots never moves the baseline). It throws if a 流局 leaves anything but the
    dead wall, or a draw reaches into it (測試 with flowers in walks that edge).
- **Not yet there for JP**: a hook for a hand that ends with no winner (noten payments), riichi
  with a deposit (not 叮), furiten (not 過水), dora / a 14-tile dead wall, honba, abortive draws,
  and three-player tables (the app assumes four seats). Expect PlayFeatures to grow into rule
  settings or callbacks when JP starts.

## 6. Build order (all on `hk-style`)

1. Style type + 13-tile shape engine + tests. HKTW tests unchanged. ✓
2. HK scorer (`hkScoring.ts`) and payouts (`hkMoney.ts`) ✓; Scoring tab in 番 ✓
3. HK ledger payouts + Ledger tab. ✓
4. Offline Play (deal, claims, 起糊, bots). ✓
5. Online (protocol, Worker, lobby). ✓
6. Full tap-through, offline and online, then Kevin decides on merging. ← **next** (Claude has
   tapped Scoring, Waits, Drills, Play and an online table against a local Worker; Kevin's turn)

## 7. Decided, and still open

Decided (2026-12-07), all kept as options: 3番起糊, 10番爆棚, 半辣, 全銃 (半銃 until the rulebook review), no 七對, 截糊.

Settled by the HKMA rulebook (2026-12-07/08): 自摸 at 2× from each (its points table); 大三元 8
(5 + 三元牌), 小四喜 / 坎坎糊 / 槓上槓 limit hands; 平糊 with any pair and wait; 花糊 (小花糊 3番,
大花糊 limit); 過水 as 蘇州過後無艇搭; calling back a passed or thrown tile unless 包; 連莊 a 設定;
槓後自摸不用包 (rule 14) as no 包 of any kind on a 槓上自摸 - the rule's own sentence names only
十二章包 and 大三元包, and HKMA has no kong 包 for it to mean instead (decided 2026-12-08;
the flag is baoOnKongDraw).

Still open:

1. House rules kept over HKMA's by choice: 搶槓 paid as a discard (HKMA: as a 自摸 by the kong
   player alone), 詐糊's amount (HKMA: a limit off their own discard to no one).

How bigger hands replace smaller ones (the scorer's choice, flag if wrong): 清一色 replaces
混一色; 大/小三元 replace their 三元牌; 大/小四喜 replace 門風 and 圈風; 坎坎糊 replaces 對對糊 and
門前清; 九子連環 replaces 清一色 and 門前清; 一台花 replaces that set's 正花.

Round 4 (2026-12-14): 陪銃 counts only what a seat paid on another's discard (a double win's
winners under 半銃 pay each other a share; their own wins aren't a loss). Scoring's 天糊 is the
dealer's (東) and 地糊 another seat's: the other chip greys, and a seat change clears the wrong one.
Play's result card names 爆棚 on the total when the 番 lines add up past the limit. The 設定 sheet
from Play is in Play's look (see the JP note for round 11).


### Round 5 (UI pass)

- 番 per pattern: the stepper and 爆棚 stay beside the pattern's name, at the
  right, at phone width (the name wraps in its own column).
- Waits: no jokers in an HK hand (see the JP notes for the shared fixes).

### Round 6

- 結帳 at an HK table reads "$ per point (番 → points table)", not farn.
