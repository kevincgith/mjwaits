// JP style's (日麻) UI: its situation chips (リーチ, 一発, ツモ, 嶺上, 海底 /
// 河底, 搶槓, 天和 / 地和, and the dora counted by hand) and its 設定 sheet.
// The result card is shared by every style (StyleResult.tsx); the engine is
// shared/engine/styles/jp.ts.

import { useEffect } from "react";
import { DEFAULT_JP_RULES, type JpRules } from "@mjwaits/shared/engine/styles/jpRules";
import type { JpSituationExtra } from "@mjwaits/shared/engine/styles/jp";
import type { StyleScore } from "@mjwaits/shared/engine/styles/index";
import type { StyleRulesSheetProps, StyleSituationProps, StyleUi } from "./types";

type JpSituation = JpSituationExtra & { selfDraw: boolean };

function situationLabels(s: JpSituation): string[] {
  return [
    s.riichi === "double" && "ダブル立直",
    s.riichi === "riichi" && "立直",
    s.ippatsu && "一発",
    s.selfDraw && "ツモ",
    s.kongDraw && "嶺上開花",
    s.robKong && "搶槓",
    s.lastTile && (s.selfDraw ? "海底" : "河底"),
    s.heavenly === "heaven" && "天和",
    s.heavenly === "earth" && "地和",
    (s.doraCount ?? 0) > 0 && `ドラ${s.doraCount}`,
    (s.uraCount ?? 0) > 0 && `裏${s.uraCount}`,
    s.red > 0 && `赤${s.red}`,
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
 * The JP situation chips. They keep each other consistent: リーチ and 一発
 * need a concealed hand; 嶺上, 海底 and 天和 / 地和 are ツモ; 搶槓 isn't.
 */
function JpSituationChips({ value, onChange, concealed }: StyleSituationProps<JpSituation>) {
  const set = (patch: Partial<JpSituation>) => onChange({ ...value, ...patch });
  const chip = (on: boolean, label: string, title: string, onClick: () => void, disabled = false) => (
    <button type="button" className={on ? "toggle-on" : undefined} aria-pressed={on} disabled={disabled} onClick={onClick} title={title}>
      {label}
    </button>
  );
  const noRiichi = { riichi: "none" as const, ippatsu: false, uraCount: 0 };
  return (
    <>
      <div className="scoring-context chip-grid">
        {chip(value.riichi === "riichi", "立直", concealed ? "立直 Riichi - declared ready" : "立直 needs a hand with nothing called", () => set(value.riichi === "riichi" ? noRiichi : { riichi: "riichi" }), !concealed)}
        {chip(value.riichi === "double", "ダブル立直", concealed ? "ダブル立直 - declared with your first discard, no call before it" : "Needs a hand with nothing called", () => set(value.riichi === "double" ? noRiichi : { riichi: "double" }), !concealed)}
        {chip(value.ippatsu, "一発", "一発 - won within a go-around of declaring, no call between", () => set(value.ippatsu ? { ippatsu: false } : { ippatsu: true, riichi: value.riichi === "none" ? "riichi" : value.riichi }), !concealed)}
        {chip(value.selfDraw, "ツモ", "ツモ - drew the winning tile yourself", () =>
          set(value.selfDraw ? { selfDraw: false, kongDraw: false, heavenly: "none" } : { selfDraw: true, robKong: false }),
        )}
        {chip(value.kongDraw, "嶺上開花", "嶺上開花 - won on a kong's replacement draw", () => set(value.kongDraw ? { kongDraw: false } : { kongDraw: true, selfDraw: true, robKong: false, lastTile: false }))}
        {chip(value.robKong, "搶槓", "搶槓 - won on the tile another player added to a pung", () => set(value.robKong ? { robKong: false } : { robKong: true, selfDraw: false, kongDraw: false, lastTile: false, heavenly: "none" }))}
        {chip(value.lastTile, value.selfDraw ? "海底摸月" : "河底撈魚", value.selfDraw ? "海底摸月 - won on the wall's last tile" : "河底撈魚 - won off the last discard", () =>
          set(value.lastTile ? { lastTile: false } : { lastTile: true, kongDraw: false, robKong: false }),
        )}
        {chip(value.heavenly === "heaven", "天和", concealed ? "天和 - the dealer won on the deal" : "Needs a hand with nothing called", () => set(value.heavenly === "heaven" ? { heavenly: "none" } : { heavenly: "heaven", selfDraw: true, robKong: false }), !concealed)}
        {chip(value.heavenly === "earth", "地和", concealed ? "地和 - a non-dealer won on its first draw, no call before it" : "Needs a hand with nothing called", () => set(value.heavenly === "earth" ? { heavenly: "none" } : { heavenly: "earth", selfDraw: true, robKong: false }), !concealed)}
      </div>
      <div className="scoring-context jp-dora-row">
        <Count label="ドラ" value={value.doraCount ?? 0} max={20} onChange={(doraCount) => set({ doraCount })} />
        <Count label="裏ドラ" value={value.uraCount ?? 0} max={20} disabled={value.riichi === "none"} onChange={(uraCount) => set({ uraCount })} />
        <Count label="赤" value={value.red} max={4} onChange={(red) => set({ red })} />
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
function JpRulesSheet({ rules, onChange, onClose }: StyleRulesSheetProps<JpRules>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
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
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet hk-rules-sheet" role="dialog" aria-modal="true" aria-label="JP rules" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">設定 · 日麻 rules</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-list hk-rules-list">
          {row("Length", <Choice label="Length" value={rules.rounds} options={[["east", "東風戦"], ["south", "東南戦"]]} onChange={(rounds) => set({ rounds })} />)}
          {row(
            "Start / return",
            <Choice
              label="Start and return points"
              value={`${rules.startPoints}/${rules.returnPoints}`}
              options={[
                ["25000/30000", "25000 / 30000"],
                ["30000/30000", "30000 / 30000"],
                ["25000/25000", "25000 / 25000"],
              ]}
              onChange={(v) => {
                const [startPoints, returnPoints] = v.split("/").map(Number);
                set({ startPoints, returnPoints });
              }}
            />,
          )}
          {row("ウマ", <Choice label="ウマ" value={uma} options={UMA.map(([k]) => [k, k] as [string, string])} onChange={(k) => set({ uma: UMA.find(([key]) => key === k)![1] })} />)}
          {row(
            "Two wins off one tile",
            <Choice label="Two wins off one tile" value={rules.multiWin} options={[["all", "ダブロン"], ["first", "頭ハネ"]]} onChange={(multiWin) => set({ multiWin })} />,
          )}
          {row("赤ドラ Red fives", <Choice label="Red fives" value={String(rules.redFives)} options={[["3", "3"], ["0", "None"]]} onChange={(v) => set({ redFives: v === "3" ? 3 : 0 })} />)}
          {toggle("喰いタン Open all-simples", "openTanyao")}
          {toggle("切り上げ満貫", "kiriage")}
          {toggle("数え役満 13飜", "kazoe")}
          {toggle("複合役満 Yakuman add up", "multiYakuman")}
          {toggle("ダブル役満", "doubleYakuman")}
          {toggle("途中流局 Abortive draws", "abortiveDraws")}
          {toggle("流し満貫", "nagashi")}
          {toggle("飛び Bust ends it", "bust")}
          {toggle("アガリ止め", "agariyame")}
          <div className="hk-rule-row">
            <span />
            <button type="button" className="sheet-switch" onClick={() => onChange(DEFAULT_JP_RULES)} disabled={JSON.stringify(rules) === JSON.stringify(DEFAULT_JP_RULES)}>
              Reset to house rules
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const up100 = (n: number) => Math.ceil(n / 100) * 100;

/** What a JP score pays: ロン and ツモ, as a non-dealer and as the dealer. */
export function jpPointsNote(score: StyleScore): string | null {
  if (!score.isWin || score.points === undefined) return null;
  const b = score.points;
  const head = score.fu !== undefined && !score.limit ? `${score.fu}符 ${score.total}飜` : `${score.total}飜`;
  return `${head} · 子 ロン ${up100(4 * b)}, ツモ ${up100(b)}/${up100(2 * b)} · 親 ロン ${up100(6 * b)}, ツモ ${up100(2 * b)} all`;
}

export const JP_UI: StyleUi<JpRules, JpSituation> = {
  Situation: JpSituationChips,
  situationLabels,
  RulesSheet: JpRulesSheet,
  rulesSummary: (r: JpRules) =>
    [
      r.rounds === "east" ? "東風戦" : "東南戦",
      `${r.startPoints}/${r.returnPoints}`,
      `ウマ ${UMA.find(([, u]) => u.join() === r.uma.join())?.[0] ?? r.uma.join("/")}`,
      r.multiWin === "all" ? "ダブロン" : "頭ハネ",
      r.redFives ? `赤${r.redFives}` : "赤なし",
      ...(r.openTanyao ? ["喰いタン"] : ["喰いタンなし"]),
      ...(r.kiriage ? ["切り上げ"] : []),
    ].join(" · "),
  pointsNote: (score: StyleScore) => jpPointsNote(score),
};
