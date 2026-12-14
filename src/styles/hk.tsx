// HK style's (港式) UI: its situation chips and its 設定 sheet. The result
// card is shared by every style (StyleResult.tsx); the engine is
// shared/engine/styles/hk.ts.

import { useEffect } from "react";
import { RulesShell } from "./RulesShell";
import { DEFAULT_HK_FAN, DEFAULT_HK_RULES, HK_PATTERNS, fanOf, type HkFan, type HkPatternId, type HkRules } from "@mjwaits/shared/engine/styles/hkScoring";
import { hkPoints } from "@mjwaits/shared/engine/styles/hkMoney";
import type { HkSituationExtra } from "@mjwaits/shared/engine/styles/hk";
import type { StyleScore } from "@mjwaits/shared/engine/styles/index";
import type { StyleRulesSheetProps, StyleSituationProps, StyleUi } from "./types";

type HkSituation = HkSituationExtra & { selfDraw: boolean };

function situationLabels(s: HkSituation): string[] {
  return [
    s.heavenly === "heaven" && "天糊",
    s.heavenly === "earth" && "地糊",
    s.selfDraw && "自摸",
    s.kongDraw && (s.kongOnKong ? "槓上槓自摸" : "槓上開花"),
    s.lastTile && "海底撈月",
    s.robKong && "搶槓",
  ].filter((l): l is string => !!l);
}

/**
 * The HK situation chips. They keep each other consistent: 槓上開花 and
 * 天糊 are self-draws, 搶槓 and 地糊 are wins off another player's tile.
 */
function HkSituationChips({ value, onChange, concealed, kongs, seatWind }: StyleSituationProps<HkSituation>) {
  // (天糊 is the dealer's - 東 - and 地糊 another seat's; a seat changed takes the wrong one off.)
  const notDealer = seatWind !== undefined && seatWind !== 1;
  const dealer = seatWind === 1;
  useEffect(() => {
    if ((notDealer && value.heavenly === "heaven") || (dealer && value.heavenly === "earth")) onChange({ ...value, heavenly: "none" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notDealer, dealer, value.heavenly]);
  // (槓上開花 needs a kong declared; 槓上槓, two. Unknown - no count passed - left open.)
  const noKong = kongs !== undefined && kongs < 1;
  const oneKong = kongs !== undefined && kongs < 2;
  const set = (patch: Partial<HkSituation>) => onChange({ ...value, ...patch });
  const chip = (on: boolean, label: string, title: string, onClick: () => void, disabled = false) => (
    <button type="button" className={on ? "toggle-on" : undefined} aria-pressed={on} disabled={disabled} onClick={onClick} title={title}>
      {label}
    </button>
  );
  return (
    <div className="scoring-context chip-grid">
      {chip(value.selfDraw, "自摸", "自摸 - drew the winning tile yourself", () =>
        set(
          value.selfDraw
            ? { selfDraw: false, kongDraw: false, kongOnKong: false, lastTile: false, heavenly: value.heavenly === "heaven" ? "none" : value.heavenly }
            : { selfDraw: true, robKong: false, heavenly: value.heavenly === "earth" ? "none" : value.heavenly },
        ),
      )}
      {chip(value.kongDraw, "槓上開花", noKong ? "槓上開花 - needs a kong - declare one first" : "槓上開花 - won on a kong's replacement draw (a self-draw)", () =>
        set(value.kongDraw ? { kongDraw: false, kongOnKong: false } : { kongDraw: true, selfDraw: true, robKong: false }),
        noKong && !value.kongDraw,
      )}
      {chip(value.kongOnKong, "槓上槓", oneKong ? "槓上槓 - needs two kongs - declare them first" : "槓上槓自摸 - two kongs in a row, then won on the second's replacement draw", () =>
        set(value.kongOnKong ? { kongOnKong: false } : { kongOnKong: true, kongDraw: true, selfDraw: true, robKong: false }),
        oneKong && !value.kongOnKong,
      )}
      {chip(value.lastTile, "海底撈月", "海底撈月 - won on the wall's last tile (a self-draw)", () =>
        set(value.lastTile ? { lastTile: false } : { lastTile: true, selfDraw: true, robKong: false, heavenly: value.heavenly === "earth" ? "none" : value.heavenly }),
      )}
      {chip(value.robKong, "搶槓", "搶槓 - won on the tile another player added to a pung", () =>
        set(value.robKong ? { robKong: false } : { robKong: true, selfDraw: false, kongDraw: false, kongOnKong: false, lastTile: false, heavenly: "none" }),
      )}
      {chip(
        value.heavenly === "heaven",
        "天糊",
        notDealer ? "天糊 is the dealer's (東) - won on the deal" : concealed ? "天糊 - the dealer won on the deal" : "天糊 - needs a hand with nothing called",
        () => set(value.heavenly === "heaven" ? { heavenly: "none" } : { heavenly: "heaven", selfDraw: true, robKong: false }),
        !concealed || (notDealer && value.heavenly !== "heaven"),
      )}
      {chip(
        value.heavenly === "earth",
        "地糊",
        dealer ? "地糊 is another seat's - won on the dealer's first discard" : concealed ? "地糊 - won on the dealer's first discard" : "地糊 - needs a hand with nothing called",
        () => set(value.heavenly === "earth" ? { heavenly: "none" } : { heavenly: "earth", selfDraw: false, kongDraw: false, kongOnKong: false, lastTile: false }),
        !concealed || (dealer && value.heavenly !== "earth"),
      )}
    </div>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper hk-stepper" role="group" aria-label={label}>
      <button type="button" className="stepper-step" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Less ${label}`}>
        −
      </button>
      <span className="stepper-value">{value}</span>
      <button type="button" className="stepper-step" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label}`}>
        +
      </button>
    </div>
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

/** HK 設定: the table's options (起糊, 爆棚, 半辣/全辣, 半銃/全銃, 七對, 截糊) and each pattern's 番. */
function HkRulesSheet({ rules, onChange, onClose, inPlay }: StyleRulesSheetProps<HkRules>) {
  const set = (patch: Partial<HkRules>) => onChange({ ...rules, ...patch });
  const setFan = (id: HkPatternId, v: HkFan) => {
    const fan = { ...rules.fan };
    if (v === DEFAULT_HK_FAN[id]) delete fan[id];
    else fan[id] = v;
    set({ fan });
  };
  return (
    <RulesShell title="港式 設定 Rules" sub={inPlay ? "From the next game dealt" : undefined} inPlay={inPlay} onClose={onClose}>
          <div className="hk-rule-row">
            <span>起糊 Minimum to win</span>
            <Stepper label="起糊" value={rules.minFan} min={0} max={rules.limitFan} onChange={(minFan) => set({ minFan })} />
          </div>
          <div className="hk-rule-row">
            <span>爆棚 Limit</span>
            <Stepper label="爆棚" value={rules.limitFan} min={Math.max(1, rules.minFan)} max={20} onChange={(limitFan) => set({ limitFan })} />
          </div>
          <div className="hk-rule-row">
            <span>Points</span>
            <Choice label="Points scale" value={rules.payScale} options={[["half", "半辣"], ["full", "全辣"]]} onChange={(payScale) => set({ payScale })} />
          </div>
          <div className="hk-rule-row">
            <span>Off a discard</span>
            <Choice label="Who pays off a discard" value={rules.discardPays} options={[["half", "半銃"], ["full", "全銃"]]} onChange={(discardPays) => set({ discardPays })} />
          </div>
          <div className="hk-rule-row">
            <span>Two wins off one tile</span>
            <Choice label="Two wins off one tile" value={rules.multiWin} options={[["first", "截糊"], ["all", "一炮多響"]]} onChange={(multiWin) => set({ multiWin })} />
          </div>
          <div className="hk-rule-row">
            <span>連莊 Dealer wins</span>
            <Choice label="Dealer wins" value={rules.dealerStays ? "on" : "off"} options={[["on", "連莊"], ["off", "過莊"]]} onChange={(v) => set({ dealerStays: v === "on" })} />
          </div>
          <div className="hk-rule-row">
            <span>花牌 Flowers</span>
            <Choice label="Flowers" value={rules.flowers ? "on" : "off"} options={[["on", "144 tiles"], ["off", "136, none"]]} onChange={(v) => set({ flowers: v === "on" })} />
          </div>
          {rules.flowers && (
            <div className="hk-rule-row">
              <span>門前清 with flowers</span>
              <Choice label="門前清 with flowers" value={rules.concealedWithFlowers ? "on" : "off"} options={[["off", "No 番"], ["on", "1番"]]} onChange={(v) => set({ concealedWithFlowers: v === "on" })} />
            </div>
          )}
          <div className="hk-rule-row">
            <span>七對子 Seven pairs</span>
            <Choice label="Seven pairs" value={rules.sevenPairs ? "on" : "off"} options={[["off", "Off"], ["on", "On"]]} onChange={(v) => set({ sevenPairs: v === "on" })} />
          </div>
          <div className="hk-rule-row hk-rule-reset">
            <span />
            <button type="button" className="sheet-switch" onClick={() => onChange(DEFAULT_HK_RULES)} disabled={JSON.stringify(rules) === JSON.stringify(DEFAULT_HK_RULES)}>
              Reset to house rules
            </button>
          </div>
          <div className="sheet-subhead">番 per pattern</div>
          {HK_PATTERNS.filter((p) => (p.id !== "seven-pairs" || rules.sevenPairs) && (rules.flowers || !FLOWER_PATTERNS.has(p.id))).map((p) => {
            const v = fanOf(rules, p.id);
            const isLimit = v === "limit";
            const back = DEFAULT_HK_FAN[p.id];
            return (
              <div className="hk-rule-row hk-fan-row" key={p.id}>
                <span>
                  {p.zh} <span className="section-title-en">{p.en}</span>
                </span>
                <span className="hk-fan-edit">
                  {!isLimit && <Stepper label={p.zh} value={v} min={0} max={20} onChange={(n) => setFan(p.id, n)} />}
                  <button
                    type="button"
                    className={`sheet-switch${isLimit ? " toggle-on" : ""}`}
                    aria-pressed={isLimit}
                    onClick={() => setFan(p.id, isLimit ? (typeof back === "number" ? back : rules.limitFan) : "limit")}
                    title="Scores 爆棚 on its own"
                  >
                    爆棚
                  </button>
                </span>
              </div>
            );
          })}
    </RulesShell>
  );
}


// The 花 番, which a game played without flowers doesn't have.
const FLOWER_PATTERNS = new Set<string>(["no-flowers", "seat-flower", "flower-set", "small-flower-win", "big-flower-win"]);
export const HK_UI: StyleUi<HkRules, HkSituation> = {
  Situation: HkSituationChips,
  situationLabels,
  RulesSheet: HkRulesSheet,
  rulesSummary: (r: HkRules) =>
    [`${r.minFan}番起糊`, `${r.limitFan}番爆棚`, r.payScale === "half" ? "半辣" : "全辣", r.discardPays === "half" ? "半銃" : "全銃", r.multiWin === "first" ? "截糊" : "一炮多響", ...(r.dealerStays ? [] : ["不設連莊"]), ...(r.flowers ? [] : ["無花牌"]),
      // (What else the host set - a guest sees only this line: 七對子, 門前清 with flowers, each 番 changed.)
      ...(r.sevenPairs ? ["七對子"] : []), ...(r.flowers && r.concealedWithFlowers ? ["有花門前清"] : []),
      // (Not a pattern the table doesn't play: 七對子 off, or no flowers - as the sheet hides them.)
      ...Object.entries(r.fan).filter(([id]) => (id !== "seven-pairs" || r.sevenPairs) && (r.flowers || !FLOWER_PATTERNS.has(id))).map(([id, v]) => `${HK_PATTERNS.find((p) => p.id === id)?.zh ?? id}${v === "limit" ? "爆棚" : `${v}番`}`)].join(" · "),
  pointsNote: (score: StyleScore, rules: HkRules) => (score.isWin ? `${hkPoints(score.total, rules.payScale)} points (${rules.payScale === "half" ? "半辣" : "全辣"})` : null),
};
