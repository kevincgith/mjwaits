// What Scoring shows for a style that brings no situation chips of its own:
// just 自摸, which every style's engine reads (StyleSituation.selfDraw).

import type { StyleSituationProps } from "./types";

type Plain = { selfDraw: boolean };

export function PlainSituation({ value, onChange }: StyleSituationProps<Plain>) {
  return (
    <div className="scoring-context chip-grid">
      <button
        type="button"
        className={value.selfDraw ? "toggle-on" : undefined}
        aria-pressed={value.selfDraw}
        onClick={() => onChange({ ...value, selfDraw: !value.selfDraw })}
        title="自摸 - drew the winning tile yourself"
      >
        自摸
      </button>
    </div>
  );
}

export const plainSituationLabels = (s: Plain): string[] => (s.selfDraw ? ["自摸"] : []);
