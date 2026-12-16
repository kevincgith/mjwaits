// JP style's (日麻) UI: its situation chips (リーチ, 一発, ツモ, 嶺上, 海底 /
// 河底, 搶槓, 天和 / 地和, and the dora counted by hand) and its 設定 sheet.
// The result card is shared by every style (StyleResult.tsx); the engine is
// shared/engine/styles/jp.ts.

import { useEffect } from "react";
import { RulesShell } from "./RulesShell";
import { DEFAULT_JP_RULES, type JpRules } from "@mjwaits/shared/engine/styles/jpRules";
import type { JpSituationExtra } from "@mjwaits/shared/engine/styles/jp";
import type { StyleScore } from "@mjwaits/shared/engine/styles/index";
import { JP_YAKU, type JpYaku } from "@mjwaits/shared/engine/styles/jpScoring";
import type { StyleRulesSheetProps, StyleSituationProps, StyleUi } from "./types";

type JpSituation = JpSituationExtra & { selfDraw: boolean };

function situationLabels(s: JpSituation): string[] {
  return [
    s.riichi === "double" && "雙立直",
    s.riichi === "riichi" && "立直",
    s.ippatsu && "一發",
    s.selfDraw && "自摸",
    s.kongDraw && "嶺上開花",
    s.robKong && "搶槓",
    s.lastTile && (s.selfDraw ? "海底撈月" : "河底撈魚"),
    s.heavenly === "heaven" && "天和",
    s.heavenly === "earth" && "地和",
    (s.doraCount ?? 0) > 0 && `寶牌 ${s.doraCount}`,
    (s.uraCount ?? 0) > 0 && `裏寶牌 ${s.uraCount}`,
    s.red > 0 && `赤寶牌 ${s.red}`,
  ].filter((l): l is string => !!l);
}

function Count({ label, value, max, onChange, disabled = false }: { label: string; value: number; max: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <span className="stepper hk-stepper" role="group" aria-label={label}>
      <span className="jp-count-label">{label}</span>
      <button type="button" className="stepper-step" disabled={disabled || value <= 0} onClick={() => onChange(value - 1)} aria-label={`Less ${label}`}>
        −
      </button>
      <span className="stepper-value">{value}</span>
      <button type="button" className="stepper-step" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label}`}>
        +
      </button>
    </span>
  );
}

/**
 * A 天和 / 地和 the seat can't have: 天和 is the dealer's (東), 地和 another
 * seat's. Unknown seat: neither is wrong.
 */
export function wrongHeavenly(heavenly: JpSituation["heavenly"], seatWind: number | undefined): boolean {
  if (seatWind === undefined) return false;
  return (heavenly === "heaven" && seatWind !== 1) || (heavenly === "earth" && seatWind === 1);
}

/**
 * The JP situation chips. They keep each other consistent: リーチ and 一発
 * need a concealed hand; 嶺上, 海底 and 天和 / 地和 are ツモ; 搶槓 isn't.
 */
function JpSituationChips({ value, onChange, concealed, closed = concealed, kongs, rules, seatWind }: StyleSituationProps<JpSituation>) {
  const set = (patch: Partial<JpSituation>) => onChange({ ...value, ...patch });
  // (天和 is the dealer's - 東 - and 地和 another seat's; the engine picks by
  // seat whatever was pressed, so a seat changed takes the wrong one off.)
  const notDealer = seatWind !== undefined && seatWind !== 1;
  const dealer = seatWind === 1;
  useEffect(() => {
    if (wrongHeavenly(value.heavenly, seatWind)) onChange({ ...value, heavenly: "none" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatWind, value.heavenly]);
  // (Fewer red fives at this table - none - and the count comes down with them.)
  const reds = ((rules as Partial<JpRules> | undefined) ?? DEFAULT_JP_RULES).redFives ?? DEFAULT_JP_RULES.redFives;
  useEffect(() => {
    if (value.red > reds) onChange({ ...value, red: reds });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reds, value.red]);
  // (An open meld declared after 立直 / 一發 / 裏寶牌 were set: they go, rather
  // than stay pressed on chips that can't be turned off.)
  useEffect(() => {
    if (!closed && (value.riichi !== "none" || value.ippatsu || (value.uraCount ?? 0) > 0)) onChange({ ...value, riichi: "none", ippatsu: false, uraCount: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed, value.riichi, value.ippatsu, value.uraCount]);
  const chip = (on: boolean, label: string, title: string, onClick: () => void, disabled = false) => (
    <button type="button" className={on ? "toggle-on" : undefined} aria-pressed={on} disabled={disabled} onClick={onClick} title={title}>
      {label}
    </button>
  );
  const noRiichi = { riichi: "none" as const, ippatsu: false, uraCount: 0 };
  return (
    <>
      <div className="scoring-context chip-grid">
        {chip(value.riichi === "riichi", "立直", closed ? "立直 Riichi - declared ready" : "Riichi needs a hand with nothing called (a concealed kong is fine)", () => set(value.riichi === "riichi" ? noRiichi : { riichi: "riichi" }), !closed)}
        {chip(value.riichi === "double", "雙立直", closed ? "雙立直 Double riichi - declared with your first discard, no call before it" : "Double riichi needs a hand with nothing called (a concealed kong is fine)", () => set(value.riichi === "double" ? noRiichi : { riichi: "double" }), !closed)}
        {chip(value.ippatsu, "一發", "一發 Ippatsu - won within a go-around of declaring, no call between", () => set(value.ippatsu ? { ippatsu: false } : { ippatsu: true, kongDraw: false, riichi: value.riichi === "none" ? "riichi" : value.riichi }), !closed)}
        {chip(value.selfDraw, "自摸", "自摸 Tsumo - drew the winning tile yourself", () =>
          set(value.selfDraw ? { selfDraw: false, kongDraw: false, heavenly: "none" } : { selfDraw: true, robKong: false }),
        )}
        {chip(value.kongDraw, "嶺上開花", kongs === 0 ? "嶺上開花 needs a kong - declare one first" : "嶺上開花 Rinshan - won on a kong's replacement draw", () => set(value.kongDraw ? { kongDraw: false } : { kongDraw: true, selfDraw: true, robKong: false, lastTile: false, ippatsu: false }), kongs === 0)}
        {chip(value.robKong, "搶槓", "搶槓 Chankan - won on the tile another player added to a pung", () => set(value.robKong ? { robKong: false } : { robKong: true, selfDraw: false, kongDraw: false, lastTile: false, heavenly: "none" }))}
        {chip(value.lastTile, value.selfDraw ? "海底撈月" : "河底撈魚", value.selfDraw ? "海底撈月 Haitei - won on the wall's last tile" : "河底撈魚 Houtei - won off the last discard", () =>
          set(value.lastTile ? { lastTile: false } : { lastTile: true, kongDraw: false, robKong: false }),
        )}
        {chip(
          value.heavenly === "heaven",
          "天和",
          notDealer ? "天和 is the dealer's (東) - won on the deal" : concealed ? "天和 Tenhou - the dealer won on the deal" : "Needs a hand with nothing called",
          () => set(value.heavenly === "heaven" ? { heavenly: "none" } : { heavenly: "heaven", selfDraw: true, robKong: false }),
          !concealed || (notDealer && value.heavenly !== "heaven"),
        )}
        {chip(
          value.heavenly === "earth",
          "地和",
          dealer ? "地和 is another seat's - the dealer's first-draw win is 天和" : concealed ? "地和 Chiihou - a non-dealer won on its first draw, no call before it" : "Needs a hand with nothing called",
          () => set(value.heavenly === "earth" ? { heavenly: "none" } : { heavenly: "earth", selfDraw: true, robKong: false }),
          !concealed || (dealer && value.heavenly !== "earth"),
        )}
      </div>
      <div className="scoring-context jp-dora-row">
        <Count label="寶牌 Dora" value={value.doraCount ?? 0} max={20} onChange={(doraCount) => set({ doraCount })} />
        <Count label="裏寶牌 Ura" value={value.uraCount ?? 0} max={20} disabled={value.riichi === "none"} onChange={(uraCount) => set({ uraCount })} />
        {reds > 0 && <Count label="赤五 Red" value={value.red} max={reds} onChange={(red) => set({ red })} />}
      </div>
    </>
  );
}

function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className={value === v ? "toggle-on" : undefined} aria-pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const UMA: [string, JpRules["uma"]][] = [
  ["10-30", [30, 10, -10, -30]],
  ["10-20", [20, 10, -10, -20]],
  ["5-15", [15, 5, -5, -15]],
];

const onOff = (v: boolean) => (v ? "on" : "off");

/** JP 設定: the match's length and points, ウマ, and the house options. */
function JpRulesSheet({ rules, onChange, onClose, inPlay }: StyleRulesSheetProps<JpRules>) {
  const set = (patch: Partial<JpRules>) => onChange({ ...rules, ...patch });
  const uma = UMA.find(([, u]) => u.join() === rules.uma.join())?.[0] ?? "10-30";
  const row = (label: string, body: React.ReactNode) => (
    <div className="hk-rule-row">
      <span>{label}</span>
      {body}
    </div>
  );
  const toggle = (label: string, key: keyof JpRules, on = "On", off = "Off") =>
    row(label, <Choice label={label} value={onOff(rules[key] as boolean)} options={[["on", on], ["off", off]]} onChange={(v) => set({ [key]: v === "on" } as Partial<JpRules>)} />);
  return (
    <RulesShell title="日麻 設定 Rules" sub={inPlay ? "From the next game dealt" : undefined} inPlay={inPlay} onClose={onClose}>
          {row("Length", <Choice label="Length" value={rules.rounds} options={[["east", "東風 East only"], ["south", "東南 East + South"]]} onChange={(rounds) => set({ rounds })} />)}
          {row(
            "Start / return",
            <Choice
              label="Start and return points"
              value={`${rules.startPoints}/${rules.returnPoints}`}
              options={[
                ["25000/30000", "25000/30000"],
                ["30000/30000", "30000/30000"],
                ["25000/25000", "25000/25000"],
              ]}
              onChange={(v) => {
                const [startPoints, returnPoints] = v.split("/").map(Number);
                set({ startPoints, returnPoints });
              }}
            />,
          )}
          {row("Uma", <Choice label="Uma" value={uma} options={UMA.map(([k]) => [k, k] as [string, string])} onChange={(k) => set({ uma: UMA.find(([key]) => key === k)![1] })} />)}
          {row(
            "Two wins off one tile",
            <Choice label="Two wins off one tile" value={rules.multiWin} options={[["all", "Both win"], ["first", "First in turn"]]} onChange={(multiWin) => set({ multiWin })} />,
          )}
          {row("Red fives", <Choice label="Red fives" value={String(rules.redFives)} options={[["3", "3"], ["0", "None"]]} onChange={(v) => set({ redFives: v === "3" ? 3 : 0 })} />)}
          {toggle("Open tanyao (all simples)", "openTanyao")}
          {toggle("Kiriage mangan (round 4 han 30 fu up)", "kiriage")}
          {toggle("Counted yakuman (13 han)", "kazoe")}
          {toggle("Yakuman add up", "multiYakuman")}
          {toggle("Double yakuman hands", "doubleYakuman")}
          {toggle("Abortive draws", "abortiveDraws")}
          {toggle("Nagashi mangan", "nagashi")}
          {toggle("Bust ends the game", "bust")}
          {toggle("Dealer in 1st can stop at the end", "agariyame")}
          {toggle(`${rules.rounds === "east" ? "South" : "West"} round if nobody has ${rules.returnPoints}`, "westRound")}
          <div className="hk-rule-row hk-rule-reset">
            <span />
            <button type="button" className="sheet-switch" onClick={() => onChange(DEFAULT_JP_RULES)} disabled={JSON.stringify(rules) === JSON.stringify(DEFAULT_JP_RULES)}>
              Reset to house rules
            </button>
          </div>
          <YakuList rules={rules} />
    </RulesShell>
  );
}

// What a 役 is worth at this table: 飜 concealed, and called (or not at all).
function yakuValue(y: JpYaku, rules: JpRules): string {
  if (y.yakuman) return y.open === null ? "役滿 · concealed only" : "役滿";
  const open = y.id === "tanyao" && !rules.openTanyao ? null : y.open;
  if (open === null) return `${y.closed} han · concealed only`;
  return open === y.closed ? `${y.closed} han` : `${y.closed} han · ${open} called`;
}

// The 役 at a glance, by what they're worth concealed, and how a hand's
// 飜 and 符 come to points - a newcomer's reference beside the table rules.
function YakuList({ rules }: { rules: JpRules }) {
  const groups: [string, JpYaku[]][] = [
    ["1 han", JP_YAKU.filter((y) => !y.yakuman && y.closed === 1)],
    ["2 han", JP_YAKU.filter((y) => !y.yakuman && y.closed === 2)],
    ["3 han", JP_YAKU.filter((y) => !y.yakuman && y.closed === 3)],
    ["6 han", JP_YAKU.filter((y) => !y.yakuman && y.closed === 6)],
    ["役滿 Yakuman", JP_YAKU.filter((y) => y.yakuman)],
  ];
  return (
    <>
      <div className="sheet-subhead">計分 How a hand scores</div>
      <ul className="jp-score-notes">
        <li>A win needs at least one 役 (yaku). 寶牌 dora add han but are never a 役 on their own.</li>
        <li>Han and fu (符, from the sets and the wait) make the points. A 平和 ron is 30 fu, most other wins 30-40.</li>
        <li>
          Limits: 滿貫 5 han, or 4 han {rules.kiriage ? "30" : "40"}+ fu, or 3 han {rules.kiriage ? "60" : "70"}+ fu; 跳滿 6-7; 倍滿 8-10; 三倍滿 11-12; 13 and more{" "}
          {rules.kazoe ? "役滿" : "三倍滿"}.
        </li>
        <li>Calling a tile (上 / 碰 / 明槓) makes the hand open: 立直 and some 役 are concealed-only, others drop a han.</li>
        <li>振聽 Furiten: with a wait in your own pond, or a win passed up, you can only win by 自摸.</li>
      </ul>
      <div className="sheet-subhead">役 Yaku</div>
      {groups.map(([head, list]) => (
        <div key={head} className="jp-yaku-group">
          <div className="jp-yaku-head">{head}</div>
          {list.map((y) => (
            <div className="hk-rule-row jp-yaku-row" key={y.id}>
              <span>
                {y.zh} <span className="section-title-en">{y.en}</span>
              </span>
              <span className="jp-yaku-han">{yakuValue(y, rules)}</span>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

const up100 = (n: number) => Math.ceil(n / 100) * 100;

/**
 * What a JP score pays, the way it was won: a ロン or a ツモ is a different
 * score (ツモ adds 門前清自摸, and 平和's fu), so only the one read is shown -
 * as a non-dealer, then as the dealer.
 */
export function jpPointsNote(score: StyleScore): string | null {
  if (!score.isWin || score.points === undefined) return null;
  const b = score.points;
  const head = score.fu !== undefined && !score.limit ? `${score.fu} fu ${score.total} han` : `${score.total} han`;
  // (Priced at the seat it was scored for: 東 is the dealer, whose 役牌 and
  // pair 符 it counted.)
  if (score.dealer) return score.selfDraw ? `${head} · 莊 dealer 自摸 Tsumo: ${up100(2 * b)} all` : `${head} · 莊 dealer 食胡 Ron: ${up100(6 * b)}`;
  return score.selfDraw ? `${head} · 自摸 Tsumo: ${up100(b)}/${up100(2 * b)}` : `${head} · 食胡 Ron: ${up100(4 * b)}`;
}

const JP_SWITCHES: [keyof JpRules, string, string][] = [
  ["kazoe", "Counted yakuman", "No counted yakuman"],
  ["multiYakuman", "Yakuman add up", "Yakuman don't add up"],
  ["doubleYakuman", "Double yakuman", "No double yakuman"],
  ["abortiveDraws", "Abortive draws", "No abortive draws"],
  ["nagashi", "Nagashi mangan", "No nagashi mangan"],
  ["bust", "Bust ends it", "No bust"],
  ["agariyame", "Dealer may stop", "Dealer plays on"],
];

export const JP_UI: StyleUi<JpRules, JpSituation> = {
  Situation: JpSituationChips,
  situationLabels,
  RulesSheet: JpRulesSheet,
  rulesSummary: (r: JpRules) =>
    [
      r.rounds === "east" ? "東風戰" : "半莊",
      `${r.startPoints}/${r.returnPoints}`,
      `Uma ${UMA.find(([, u]) => u.join() === r.uma.join())?.[0] ?? r.uma.join("/")}`,
      r.multiWin === "all" ? "Double ron" : "Head bump",
      r.redFives ? `${r.redFives} red fives` : "No red fives",
      ...(r.openTanyao ? ["Open tanyao"] : ["Closed tanyao"]),
      ...(r.kiriage ? ["Kiriage"] : []),
      ...(r.westRound ? [r.rounds === "east" ? "South round" : "West round"] : []),
      // The house switches, only where they differ from the house rules (a
      // guest online sees this line, not the sheet).
      ...JP_SWITCHES.filter(([key]) => r[key] !== DEFAULT_JP_RULES[key]).map(([key, on, off]) => (r[key] ? on : off)),
    ].join(" · "),
  pointsNote: (score: StyleScore) => jpPointsNote(score),
};
