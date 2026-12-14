import { useEffect, type ReactNode } from "react";

/**
 * A style's 設定 sheet: the app's sheet in the tools (Scoring, Ledger), or
 * Play's own - its dark card, header and gold choices - when opened from a
 * Play or online table's setup (`inPlay`).
 */
export function RulesShell({ title, sub, inPlay, onClose, children }: { title: string; sub?: string; inPlay?: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (inPlay)
    return (
      <div className="play-sheet-backdrop play-rules-backdrop" onClick={onClose}>
        <div className="play-sheet play-rules-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
          <div className="play-sheet-head">
            <h2>{title}</h2>
            <span>{sub ?? ""}</span>
            <button type="button" className="play-sheet-close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
          <div className="hk-rules-list">{children}</div>
        </div>
      </div>
    );
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet hk-rules-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">{title}</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-list hk-rules-list">{children}</div>
      </div>
    </div>
  );
}
