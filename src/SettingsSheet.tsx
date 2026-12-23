// The app's own settings - what's the same whichever tab you're in: its
// language, the mahjong it's set to, how tiles are drawn, and what it's made with. (Play's sound and
// table settings are in its own menu; the 番 rules are Scoring's.)
import { useContext, useEffect } from "react";
import { STYLES, type MjStyle } from "@mjwaits/shared/engine/styles/index";
import { SETTINGS_WORDS, STYLE_WORDS } from "./i18n/settings";
import { LanguageContext, useWords } from "./i18n/words";
import { LANGUAGES, type Language } from "./lib/language";
import { TILE_STYLES, TileStyleContext, type TileStyle } from "./tileArt";
import { TileGlyphSpan } from "./TileGlyphs";

const SAMPLE = [
  { suit: "m", rank: 1 },
  { suit: "t", rank: 5 },
  { suit: "b", rank: 8 },
  { suit: "z", rank: 6 },
] as const;

export function SettingsSheet({
  onLanguage,
  style,
  onStyle,
  tileStyle,
  onTileStyle,
  onCredits,
  onClose,
}: {
  onLanguage: (language: Language) => void;
  style: MjStyle; // (see lib/appStyle)
  onStyle: (style: MjStyle) => void;
  tileStyle: TileStyle;
  onTileStyle: (style: TileStyle) => void;
  onCredits: () => void;
  onClose: () => void;
}) {
  const language = useContext(LanguageContext);
  const words = useWords(SETTINGS_WORDS);
  const styleWords = useWords(STYLE_WORDS);
  const tileStyleName: Record<TileStyle, string> = { art: words.tileArt, unicode: words.tileUnicode };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet settings-sheet" role="dialog" aria-modal="true" aria-label={words.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">{words.title}</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={words.close}>
            ✕
          </button>
        </div>
        <div className="sheet-list settings-list">
          <section className="settings-section">
            <h3 className="dev-heading">{words.language}</h3>
            <div className="segmented" role="group" aria-label={words.language}>
              {LANGUAGES.map(({ value, label }) => (
                <button key={value} type="button" className={language === value ? "toggle-on" : undefined} aria-pressed={language === value} onClick={() => onLanguage(value)}>
                  {label}
                </button>
              ))}
            </div>
          </section>
          <section className="settings-section">
            <h3 className="dev-heading">{words.style}</h3>
            <div className="segmented" role="group" aria-label={words.style}>
              {STYLES.map((st) => (
                <button key={st} type="button" className={style === st ? "toggle-on" : undefined} aria-pressed={style === st} onClick={() => onStyle(st)}>
                  {styleWords[st]}
                </button>
              ))}
            </div>
            <span className="dev-note">{words.styleNote}</span>
          </section>
          <section className="settings-section">
            <h3 className="dev-heading">{words.look}</h3>
            <span className="settings-label">{words.tileStyle}</span>
            {/* Each style shown by a few of its tiles. */}
            <div className="settings-tiles" role="group" aria-label={words.tileStyle}>
              {TILE_STYLES.map(({ value }) => (
                <button key={value} type="button" className={tileStyle === value ? "toggle-on" : undefined} aria-pressed={tileStyle === value} onClick={() => onTileStyle(value)}>
                  <TileStyleContext.Provider value={value}>
                    <span className="settings-sample" aria-hidden="true">
                      {SAMPLE.map((t) => (
                        <TileGlyphSpan key={t.suit} tile={t} />
                      ))}
                    </span>
                  </TileStyleContext.Provider>
                  <span>{tileStyleName[value]}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="settings-section">
            <h3 className="dev-heading">{words.about}</h3>
            <button type="button" className="settings-link" onClick={onCredits}>
              <span>{words.credits}</span>
              <span aria-hidden="true">›</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
