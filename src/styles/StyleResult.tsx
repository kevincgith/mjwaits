// A scored hand for any style that isn't built in: the total in the
// style's unit, whether it wins at this table, then each line.

import type { StyleLabel, StyleScore } from "@mjwaits/shared/engine/styles/index";

export function StyleResult({
  score,
  label,
  custom,
  pointsNote,
  onRules,
  resultRef,
  onJump,
}: {
  score: StyleScore;
  label: StyleLabel;
  /** The table's rules differ from the house's. */
  custom: boolean;
  pointsNote: string | null;
  /** Opens the style's 設定 sheet (none if it has no table rules). */
  onRules?: () => void;
  resultRef?: React.Ref<HTMLDivElement>;
  onJump?: () => void;
}) {
  const unit = label.unit;
  return (
    <>
      <div className="result-total" ref={resultRef} onClick={onJump}>
        <span className="result-total-label">
          Total
          {score.limit && <span className="rules-badge">{score.limitName ?? label.limit}</span>}
          {!score.isWin &&
            (onRules ? (
              <button type="button" className="rules-badge is-warning" onClick={(e) => (e.stopPropagation(), onRules())}>
                {score.notWinReason ?? "Not a win"}
              </button>
            ) : (
              <span className="rules-badge is-warning">{score.notWinReason ?? "Not a win"}</span>
            ))}
          {custom && score.isWin && onRules && (
            <button type="button" className="rules-badge" onClick={(e) => (e.stopPropagation(), onRules())}>
              Table rules
            </button>
          )}
        </span>
        <span className="result-total-value">
          {score.total}
          <span className="style-unit">{unit}</span>
        </span>
      </div>
      <div className="card style-breakdown">
        <StyleLines score={score} label={label} />
        {pointsNote && <div className="hint style-points">{pointsNote}</div>}
        {score.note && <div className="hint style-note">{score.note}</div>}
      </div>
    </>
  );
}

/** A score's lines, one row each (the result card's, and each wait's breakdown). */
export function StyleLines({ score, label }: { score: StyleScore; label: StyleLabel }) {
  return (
    <>
      {score.lines.length === 0 && <div className="hint">No {label.unit}</div>}
      {score.lines.map((l) => (
        <div className="pattern-row" key={l.id}>
          <div className="scoring-pattern-row">
            <span className="scoring-pattern-name">
              {l.zh}
              {l.count > 1 && <span className="scoring-pattern-times"> ×{l.count}</span>}
              {l.en && <span className="section-title-en"> {l.en}</span>}
            </span>
            <span className="scoring-pattern-meta">
              <span className="scoring-pattern-tai">{l.value === "limit" ? label.limit : l.value}</span>
            </span>
          </div>
        </div>
      ))}
    </>
  );
}
