// The Play tab's start screen: what you see before the table - the title
// over a fan of tiles, and the ways in: carry on with the game you left,
// start a new one against the bots, or play online. Your record and the
// sound switch sit underneath. Held upright, it's drawn turned a quarter
// like the table itself, so you never turn the phone between the two.

import { useEffect, useMemo, useState } from "react";
import type { Tile } from "@mjwaits/shared/engine/mahjong";
import { TileGlyphSpan } from "./TileGlyphs";
import { RecordSheet } from "./PlayRecord";
import { loadRecord } from "./lib/playRecord";
import { isMuted, setMuted, wakeAudio } from "./lib/sound";
import { endKept, keptGames, resumeKept, styleTagline, type SavedSummary } from "./lib/playSaved";
import { DEFAULT_STYLE, STYLE_LABEL } from "@mjwaits/shared/engine/styles/index";
import { loadPlayStyle } from "./lib/appStyle";
import { LearnSheet } from "./learn/LearnSheet";
import { LESSONS } from "./learn/lessons";
import { loadLearn } from "./learn/progress";
import type { Background } from "./learn/coach";

// 發 中 白, fanned.
const HERO: Tile[] = [
  { suit: "z", rank: 6 },
  { suit: "z", rank: 5 },
  { suit: "z", rank: 7 },
];

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function PlayHome({
  saved,
  onPlay,
  onOnline,
  onExit,
  onLearn,
  learnOpen = false,
  onLearnShown,
}: {
  saved: SavedSummary | null;
  onPlay: (fresh: boolean) => void;
  onOnline: () => void;
  onExit: () => void;
  /** 入門: a lesson picked. */
  onLearn?: (id: string, bg: Background) => void;
  /** Back from a lesson: the list open again. */
  learnOpen?: boolean;
  /** (The list's been opened for it: not again on a later visit.) */
  onLearnShown?: () => void;
}) {
  const [record, setRecord] = useState(loadRecord);
  const [recordOpen, setRecordOpen] = useState(false);
  const [soundOff, setSoundOff] = useState(isMuted);
  // 留局: games put aside by a new game, kept till you end them. Ending one
  // takes a second tap.
  const [kept, setKept] = useState(keptGames);
  const [confirmEnd, setConfirmEnd] = useState<string | null>(null);
  const newStyle = loadPlayStyle(saved?.style); // (what a new game deals; the saved one can differ)
  // 入門 Learn 日麻.
  const learnShown = !!onLearn;
  const [learnSheet, setLearnSheet] = useState(learnShown && learnOpen);
  const learnDone = useMemo(() => loadLearn().done.length, [learnSheet]);
  useEffect(() => {
    if (learnOpen) onLearnShown?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="play-screen ph-screen">
      <div className="ph-stage">
        <div className="ph-glow" aria-hidden="true" />
        <button type="button" className="play-icon-button ph-back" onClick={onExit} aria-label="Leave Play">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>

        <div className="ph-hero">
          <div className="ph-tiles" aria-hidden="true">
            {HERO.map((t, i) => (
              <span key={i} className={`ph-tile is-${i}`}>
                <TileGlyphSpan tile={t} />
              </span>
            ))}
          </div>
          <h1 className="ph-title">
            <span className="ph-title-zh">麻雀</span>
            <span className="ph-title-en">MJWaits</span>
          </h1>
          <p className="ph-tagline">{styleTagline(newStyle)}</p>
        </div>

        <nav className="ph-menu" aria-label="Play">
          {saved && (
            <button type="button" className="ph-item is-primary" onClick={() => onPlay(false)}>
              <span className="ph-item-zh">繼續</span>
              <span className="ph-item-text">
                <strong>Continue</strong>
                <small>
                  {saved.style || newStyle !== DEFAULT_STYLE ? `${STYLE_LABEL[saved.style ?? DEFAULT_STYLE].zh} · ` : ""}
                  {saved.round} · You {saved.points ? saved.you : signed(saved.you)}
                </small>
              </span>
              <Chevron />
            </button>
          )}
          <button type="button" className={`ph-item${saved ? "" : " is-primary"}`} onClick={() => onPlay(true)}>
            <span className="ph-item-zh">開局</span>
            <span className="ph-item-text">
              <strong>New game</strong>
              <small>{saved ? "The game in progress is kept" : "You against three bots"}</small>
            </span>
            <Chevron />
          </button>
          {kept.length > 0 && (
            <div className="ph-kept" role="group" aria-label="Kept games">
              <span className="ph-kept-title">留局 Kept games</span>
              {kept.map((k) => (
                <div key={k.id} className="ph-kept-row">
                  <button
                    type="button"
                    className="ph-kept-go"
                    onClick={() => {
                      if (resumeKept(k.id)) onPlay(false);
                    }}
                  >
                    <strong>
                      {k.style ? `${STYLE_LABEL[k.style].zh} · ` : ""}
                      {k.round} · You {k.points ? k.you : signed(k.you)}
                    </strong>
                    <small>Kept {keptWhen(k.at)}</small>
                  </button>
                  <button
                    type="button"
                    className={`ph-kept-end${confirmEnd === k.id ? " is-armed" : ""}`}
                    onClick={() => {
                      if (confirmEnd !== k.id) return setConfirmEnd(k.id);
                      endKept(k.id);
                      setConfirmEnd(null);
                      setKept(keptGames());
                    }}
                    onBlur={() => setConfirmEnd((c) => (c === k.id ? null : c))}
                  >
                    {confirmEnd === k.id ? "Tap to end" : "End"}
                  </button>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="ph-item" onClick={onOnline}>
            <span className="ph-item-zh">線上</span>
            <span className="ph-item-text">
              <strong>Play online</strong>
              <small>Friends on their own phones, or bots</small>
            </span>
            <Chevron />
          </button>

          <div className={`ph-minor${learnShown ? " has-learn" : ""}`}>
            {learnShown && (
              <button type="button" className="ph-chip is-learn" onClick={() => setLearnSheet(true)}>
                <span>入門</span>
                <small>{learnDone ? `Learn 日麻 · ${learnDone}/${LESSONS.length}` : "Learn 日麻"}</small>
              </button>
            )}
            <button type="button" className="ph-chip" onClick={() => setRecordOpen(true)}>
              <span>我的紀錄</span>
              <small>{record.hands ? `${record.wins} ${record.wins === 1 ? "win" : "wins"} / ${record.hands}` : "No hands yet"}</small>
            </button>
            <button
              type="button"
              className="ph-chip"
              aria-pressed={!soundOff}
              onClick={() => {
                setMuted(!soundOff);
                setSoundOff(!soundOff);
                if (soundOff) wakeAudio();
              }}
            >
              <span>音效</span>
              <small>Sound {soundOff ? "off" : "on"}</small>
            </button>
          </div>
        </nav>

        {learnSheet && onLearn && <LearnSheet onPick={onLearn} onClose={() => setLearnSheet(false)} />}
        {recordOpen && <RecordSheet record={record} onReset={setRecord} onClose={() => setRecordOpen(false)} />}
      </div>
    </div>
  );
}

// "today 14:05", "3 Dec 14:05".
function keptWhen(at: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `today ${time}` : `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}

function Chevron() {
  return (
    <svg className="ph-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}
