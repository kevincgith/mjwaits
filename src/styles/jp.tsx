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
    s.riichi === "double" && "Double riichi",
    s.riichi === "riichi" && "Riichi",
    s.ippatsu && "Ippatsu",
    s.selfDraw && "Tsumo",
    s.kongDraw && "Rinshan",
    s.robKong && "Chankan",
    s.lastTile && (s.selfDraw ? "Haitei" : "Houtei"),
    s.heavenly === "heaven" && "Tenhou",
    s.heavenly === "earth" && "Chiihou",
    (s.doraCount ?? 0) > 0 && `Dora ${s.doraCount}`,
    (s.uraCount ?? 0) > 0 && `Ura ${s.uraCount}`,
    s.red > 0 && `Red ${s.red}`,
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
        {chip(value.riichi === "riichi", "Riichi", concealed ? "Riichi - declared ready" : "Riichi needs a hand with nothing called", () => set(value.riichi === "riichi" ? noRiichi : { riichi: "riichi" }), !concealed)}
        {chip(value.riichi === "double", "Double riichi", concealed ? "Double riichi - declared with your first discard, no call before it" : "Needs a hand with nothing called", () => set(value.riichi === "double" ? noRiichi : { riichi: "double" }), !concealed)}
        {chip(value.ippatsu, "Ippatsu", "Ippatsu - won within a go-around of declaring, no call between", () => set(value.ippatsu ? { ippatsu: false } : { ippatsu: true, riichi: value.riichi === "none" ? "riichi" : value.riichi }), !concealed)}
        {chip(value.selfDraw, "Tsumo", "Tsumo - drew the winning tile yourself", () =>
          set(value.selfDraw ? { selfDraw: false, kongDraw: false, heavenly: "none" } : { selfDraw: true, robKong: false }),
        )}
        {chip(value.kongDraw, "Rinshan", "Rinshan kaihou - won on a kong's replacement draw", () => set(value.kongDraw ? { kongDraw: false } : { kongDraw: true, selfDraw: true, robKong: false, lastTile: false }))}
        {chip(value.robKong, "Chankan", "Chankan - won on the tile another player added to a pung", () => set(value.robKong ? { robKong: false } : { robKong: true, selfDraw: false, kongDraw: false, lastTile: false, heavenly: "none" }))}
        {chip(value.lastTile, value.selfDraw ? "Haitei" : "Houtei", value.selfDraw ? "Haitei - won on the wall's last tile" : "Houtei - won off the last discard", () =>
          set(value.lastTile ? { lastTile: false } : { lastTile: true, kongDraw: false, robKong: false }),
        )}
        {chip(value.heavenly === "heaven", "Tenhou", concealed ? "Tenhou - the dealer won on the deal" : "Needs a hand with nothing called", () => set(value.heavenly === "heaven" ? { heavenly: "none" } : { heavenly: "heaven", selfDraw: true, robKong: false }), !concealed)}
        {chip(value.heavenly === "earth", "Chiihou", concealed ? "Chiihou - a non-dealer won on its first draw, no call before it" : "Needs a hand with nothing called", () => set(value.heavenly === "earth" ? { heavenly: "none" } : { heavenly: "earth", selfDraw: true, robKong: false }), !concealed)}
      </div>
      <div className="scoring-context jp-dora-row">
        <Count label="Dora" value={value.doraCount ?? 0} max={20} onChange={(doraCount) => set({ doraCount })} />
        <Count label="Ura dora" value={value.uraCount ?? 0} max={20} disabled={value.riichi === "none"} onChange={(uraCount) => set({ uraCount })} />
        <Count label="Red fives" value={value.red} max={4} onChange={(red) => set({ red })} />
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
      <div className="sheet hk-rules-sheet" role="dialog" aria-modal="true" aria-label="Riichi rules" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">Riichi rules</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-list hk-rules-list">
          {row("Length", <Choice label="Length" value={rules.rounds} options={[["east", "East only"], ["south", "East + South"]]} onChange={(rounds) => set({ rounds })} />)}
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
  const head = score.fu !== undefined && !score.limit ? `${score.fu} fu ${score.total} han` : `${score.total} han`;
  return `${head} · Non-dealer: ron ${up100(4 * b)}, tsumo ${up100(b)}/${up100(2 * b)} · Dealer: ron ${up100(6 * b)}, tsumo ${up100(2 * b)} all`;
}

export const JP_UI: StyleUi<JpRules, JpSituation> = {
  Situation: JpSituationChips,
  situationLabels,
  RulesSheet: JpRulesSheet,
  rulesSummary: (r: JpRules) =>
    [
      r.rounds === "east" ? "East only" : "East + South",
      `${r.startPoints}/${r.returnPoints}`,
      `Uma ${UMA.find(([, u]) => u.join() === r.uma.join())?.[0] ?? r.uma.join("/")}`,
      r.multiWin === "all" ? "Double ron" : "Head bump",
      r.redFives ? `${r.redFives} red fives` : "No red fives",
      ...(r.openTanyao ? ["Open tanyao"] : ["Closed tanyao"]),
      ...(r.kiriage ? ["Kiriage"] : []),
    ].join(" · "),
  pointsNote: (score: StyleScore) => jpPointsNote(score),
};
