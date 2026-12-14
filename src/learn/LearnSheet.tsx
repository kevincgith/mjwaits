// 入門 Learn 日麻: the lesson list, on Play's home. The first time, it asks
// what you already play - lessons skip what carries over from there.

import { useState } from "react";
import { say, type Background } from "./coach";
import { LESSONS } from "./lessons";
import { loadLearn, saveLearn } from "./progress";

const BG_CHOICES: { bg: Background; zh: string; en: string; note: string }[] = [
  { bg: "new", zh: "新手", en: "New to mahjong", note: "Start from the tiles" },
  { bg: "hk", zh: "港式", en: "I play HK", note: "13 tiles, 番" },
  { bg: "hktw", zh: "港台", en: "I play HKTW", note: "16 tiles, flowers, 叮" },
  { bg: "both", zh: "兩種", en: "I play both", note: "港式 and 港台" },
];

const BG_NAME: Record<Background, string> = { new: "new players", hk: "港式 players", hktw: "港台 players", both: "港式 and 港台 players" };

// Still to come (the next two parts of 入門).
const COMING = "scoring · defence · a full game";

export function LearnSheet({ onPick, onClose }: { onPick: (id: string, bg: Background) => void; onClose: () => void }) {
  const [progress, setProgress] = useState(loadLearn);
  const [asking, setAsking] = useState(progress.bg === null);
  const choose = (bg: Background) => {
    const next = { ...progress, bg };
    saveLearn(next);
    setProgress(next);
    setAsking(false);
  };
  const nextUp = LESSONS.find((l) => !progress.done.includes(l.id))?.id;
  return (
    <div className="play-sheet-backdrop" onClick={onClose}>
      <div className="play-sheet learn-sheet" role="dialog" aria-label="入門 Learn 日麻" onClick={(e) => e.stopPropagation()}>
        <div className="play-sheet-head">
          <h2>入門 Learn 日麻</h2>
          <span>{asking ? "First, what do you already play?" : `Lessons for ${BG_NAME[progress.bg!]}`}</span>
          <button type="button" className="play-sheet-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {asking ? (
          <div className="learn-bg">
            {BG_CHOICES.map((c) => (
              <button key={c.bg} type="button" className={`learn-bg-choice${progress.bg === c.bg ? " is-on" : ""}`} onClick={() => choose(c.bg)}>
                <span className="learn-bg-zh">{c.zh}</span>
                <strong>{c.en}</strong>
                <small>{c.note}</small>
              </button>
            ))}
            <p className="learn-note">Lessons skip what carries over from what you know, and say where 日麻 is different.</p>
          </div>
        ) : (
          <>
            <ol className="learn-list">
              {LESSONS.map((l, i) => {
                const done = progress.done.includes(l.id);
                return (
                  <li key={l.id}>
                    <button type="button" className={`learn-lesson${done ? " is-done" : ""}${l.id === nextUp ? " is-next" : ""}`} onClick={() => onPick(l.id, progress.bg!)}>
                      <span className="learn-num">{done ? "✓" : i + 1}</span>
                      <span className="learn-lesson-text">
                        <strong>
                          {l.zh} <span>{l.en}</span>
                        </strong>
                        <small>{say(l.blurb, progress.bg!)}</small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="learn-note">Coming next: {COMING}.</p>
            <button type="button" className="learn-change" onClick={() => setAsking(true)}>
              Change what you play ›
            </button>
          </>
        )}
      </div>
    </div>
  );
}
