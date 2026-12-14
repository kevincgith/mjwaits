import {
  Fragment,
  forwardRef,
  lazy,
  Suspense,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import "./App.css";
import { usePickerLayout, type PickerLayout } from "./pickerLayout";
import {
  calcShareUrl,
  loadRecentCalc,
  loadRecentHands,
  readCalcHand,
  readCalcStyle,
  readSharedHand,
  saveRecentCalc,
  withRecentCalc,
  type RecentCalcHand,
  saveRecentHands,
  shareUrl,
  situationDiff,
  withRecent,
  type RecentHand,
} from "./sharedHands";
import { getDebug, recordTiming, setDebug, timed, useDebug, type ScanDebugRegion } from "./debug";
import {
  bonusTileLabel,
  loadTileStyle,
  saveTileStyle,
  TILE_STYLES,
  TileStyleContext,
  type TileStyle,
} from "./tileArt";
import { BonusGlyphSpan, TileGlyphSpan } from "./TileGlyphs";
import { OnlineTable, PlayHome, PlayPanel, ScoresPanel, SharedScoresView, TaiRulesSheet } from "./LazyParts";
import { Crashed } from "./Crashed";
import { rewriteAddress, useBackClose } from "./lib/backButton";
import { OfflineSheet } from "./OfflineSheet";
import { STYLE_UI } from "./styles";
import { PlainSituation, plainSituationLabels } from "./styles/plain";
import { StyleLines, StyleResult } from "./styles/StyleResult";
import { enabledStyles, loadAppStyle, loadPlayStyle, loadStyleRules, saveAppStyle, saveStyleRules, showStyle } from "./lib/appStyle";
import { DEFAULT_STYLE, engineFor, STYLE_LABEL, STYLES, styleOf, type AnyStyleEngine, type MjStyle, type StyleLabel, type StyleScore } from "@mjwaits/shared/engine/styles/index";
import { savedSummary, styleTagline } from "./lib/playSaved";
import { loadTestHands } from "./lib/lazyParts";
import { inviteLaunch, startInstallAtInvite } from "./lib/onlineTable";
import type { RecordRequest, ScoreHandRequest, SeatingResult } from "./ScoresPanel";
import { WALL_SIDE_LABEL, WALL_STACKS_PER_SIDE, WALL_START, wallBreak } from "./lib/wallBreak";
import type { SeatsTable } from "./play3d/diceScenes";
import type { SeatCard } from "./play3d/cards";
import { GAME_HASH, snapshotFromAnyHash, snapshotFromHash } from "./lib/scoreShare";
import { roomFromSearch } from "./lib/online";
import { isLadderChanged, isRuleChanged, ladderOf, rulesAffectScoring, rulesFingerprint } from "@mjwaits/shared/engine/taiRules";
import { PATTERN_NAME_MAX } from "@mjwaits/shared/protocol/limits";
import { PATTERN_CATALOG } from "@mjwaits/shared/engine/taiCatalog";
import {
  activeSet,
  HOUSE_RULES_NAME,
  loadEngine,
  loadRuleSets,
  readRulesLink,
  rulesOfSet,
  saveEngine,
  saveRuleSets,
  type RuleSetStore,
} from "./lib/taiRuleSets";
import { loadScores, saveScores, SCORES_KEY } from "./lib/scoreStore";
import { ledgerHandOff } from "./lib/handOff";
import { DEFAULT_SETTINGS as LEDGER_DEFAULTS, replayCached, type ScoreSettings } from "@mjwaits/shared/engine/ledger";
import {
  compareTiles,
  EFFICIENCY_HORIZON,
  MELDS_REQUIRED,
  ParseError,
  allTileKinds,
  analyzeDiscardChoices,
  type HandShape,
  analyzeDiscardEfficiency,
  decomposeEightPairs,
  decomposeHand,
  decomposeSixteenUnrelated,
  decomposeThirteenOrphans,
  formatHand,
  getWaits,
  getWaitsWithJokers,
  isCheckpointSize,
  isCompleteCheckpointSize,
  isCompleteHand,
  isUniversalWait,
  meldsForCompleteSize,
  meldsForSize,
  parseHand,
  shanten,
  sortTiles,
  tileCount,
  tileKey,
  tileLabel,
} from "@mjwaits/shared/engine/mahjong";
import type {
  DiscardChoice,
  DiscardChoicesOutcome,
  DiscardEfficiency,
  JokerWaitResult,
  Suit,
  Tile,
} from "@mjwaits/shared/engine/mahjong";
import {
  MAX_TRAINER_LEVEL,
  MIN_TRAINER_LEVEL,
  dealEndlessHand,
  discardMiss,
  discardRegret,
  drawFromWall,
  generateDiscardQuestion,
  generateTrainerQuestion,
  gradeDiscardOutcome,
  isOptimalDiscard,
  regretForOutcome,
  trainerHandSize,
  type DiscardTrainerQuestion,
  type TrainerQuestion,
} from "./lib/trainer";
import {
  type DiscardTrainerStatsEntry,
  type EndlessStats,
  type SavedTrainerStats,
  type TrainerStatsEntry,
  EMPTY_ENDLESS_STATS,
  addEndlessStats,
  parseTrainerStats,
} from "./lib/trainerStats";
import {
  classToBonusTile,
  cropRegion,
  IMG_SIZE,
  detectRowRegions,
  detectTiles,
  findWinningTile,
  isPairOnlyRow,
  letterbox,
  looksSideways,
  prefetchModel,
  recheckRegion,
  scanShapeOf,
  setScanShape,
  type DetectedRegions,
  type Letterbox,
  type RecheckedDetection,
  type ScanProgress,
  type ScanShape,
} from "./lib/vision";
import { boxAfterLast, boxAt, findGaps, photoOrder } from "./lib/scanReview";
import {
  groupDeclaredTiles,
  isEightPairsHand,
  isGenuineMultiWait,
  isVisiblyExhaustedMultiWait,
  isVisiblyTripledWinningTile,
  isWinningTileHeldConcealedElsewhere,
  parseScoringHand,
  patternDisplayName,
  ScoringError,
  DEFAULT_TAI_RULES,
  checkTileCopies,
  scoreParsedHand,
  sortBonusTiles,
  type BonusTile,
  type GameContext,
  type MeldDeclaration,
  type MeldKind,
  type EarlyWinState,
  type HeavenlyWinState,
  type LastTileWinState,
  type MultiWinState,
  type ParsedScoringHand,
  type TaiRules,
  type ResolvedHand,
  type RiichiState,
  type ScoreResult,
  type TaiPattern,
  type Wind,
} from "@mjwaits/shared/engine/scoring";
import type { TestHand } from "@mjwaits/shared/engine/testHands";
import { TEST_HAND_BASE_CONTEXT } from "./lib/testHandContext";
import { enterGameMode, setStatusBar, STATUS_FELT, STATUS_LIGHT } from "./lib/gameMode";
import { lessonById, LESSONS } from "./learn/lessons";
import { markDone as markLessonDone } from "./learn/progress";
import type { Background as LearnBackground } from "./learn/coach";

// A stable id per tile instance, so sorting for display never loses track
// of which underlying tile is which (needed to revert Sort cleanly, and to
// remove the right instance when several tiles share a suit/rank).
interface HandTile extends Tile {
  id: number;
}

const JOKER_TILE: Tile = { suit: "j", rank: 1 };
const SUIT_ORDER: Suit[] = ["m", "t", "b", "z"];
// Both kinds of checkpoint interleaved: 3n+1 (waits/shanten/discard-analysis
// sizes) and 3n+2 (one tile past that - already-complete/discard-choice
// sizes). Sizes of the form 3n are never a checkpoint (mid-meld).
const CHECKPOINTS = [1, 2, 4, 5, 7, 8, 10, 11, 13, 14, 16, 17];

type BreakdownMode = "off" | "on" | "sorted";
type BreakdownOrder = "on" | "sorted";
const BREAKDOWN_ORDER_TITLE: Record<BreakdownOrder, string> = {
  on: "Order: pair first — tap to switch to tile order",
  sorted: "Order: tile order — tap to switch to pair first",
};

function nextCheckpoint(size: number): number | undefined {
  return CHECKPOINTS.find((c) => c > size);
}

function formatMB(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function loadImageBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image"));
    };
    img.src = url;
  });
}

// The longest side, in pixels, a scanned photo is kept at. A phone photo
// can be 4000+ px across (12+ megapixels), and every step of a scan works
// from it - auto-fit's crops, the scan's own crops and re-check variants,
// rotateImage's full re-encode - while the model itself only ever sees
// IMG_SIZE (640) px. Even a small region (a Declared box around a few
// bonus tiles, ~13% of the photo's width) still has ~250 px of real
// detail at this size, so shrinking once up front costs nothing the model
// could use, and makes every later canvas operation work on a quarter or
// less of the pixels.
const MAX_PHOTO_SIDE = 2048;

// Loads `file`, shrunk (once, with high-quality smoothing) to fit
// MAX_PHOTO_SIDE if it's bigger - see MAX_PHOTO_SIDE. Smaller photos come
// back untouched.
async function loadImageFile(file: File): Promise<HTMLImageElement> {
  const img = await loadImageBlob(file);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  if (longest <= MAX_PHOTO_SIDE) return img;
  const scale = MAX_PHOTO_SIDE / longest;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  return blob ? loadImageBlob(blob) : img;
}

// A detection as shown in the scan review step - same shape as vision.ts's
// Detection, plus a stable id (so React can track a box across re-renders
// as it gets corrected or removed) and confidence carried through for the
// correction panel's header. `tile`/`bonus` are the *current* identity
// (what's actually counted toward the hand) and are mutually exclusive -
// at most one is non-null, both null means "not a tile" (excluded).
// `originalClassName` never changes - it's the model's raw guess, kept for
// display even after a correction. `recovery` is non-null when the re-check
// pass (see HandScanner's detectRegions) added this tile or changed its
// name - drawn dashed in review so the user knows to double-check it, and
// cleared once they tap and pick a tile for it themselves. `origin` is set
// on a box the model never drew: "manual" for one the user added where a
// tile was missed, "gap" for a tile-sized space in a row that the review
// offers as a likely miss (see findGaps). Either starts with no tile, so it
// counts for nothing until it's named; a named gap becomes "manual".
interface ReviewDetection {
  id: number;
  tile: Tile | null;
  bonus: BonusTile | null;
  originalClassName: string;
  confidence: number;
  box: [number, number, number, number];
  recovery: RecheckedDetection["recovery"];
  origin?: "manual" | "gap";
  // Set only on what a review hands to onConfirm, and only for a caller
  // that has a 食胡 tile (see HandScanner's winningGuess): true on the one
  // tile chosen as it there, false on the rest. Left undefined, the review
  // had no say - a scan applied without one - and the caller picks its own.
  winning?: boolean;
}

// Whether a detection stands for a tile at all - a box nobody has named yet
// (a fresh manual add, a gap, a class the app doesn't know) doesn't.
const isNamed = (d: ReviewDetection): boolean => d.tile !== null || d.bonus !== null;

// What leaves the review step - to the caller's checks and to onConfirm:
// only the boxes that stand for a tile.
const namedRegions = (regions: { detections: ReviewDetection[] }[]): { detections: ReviewDetection[] }[] =>
  regions.map((r) => ({ detections: r.detections.filter(isNamed) }));

// The tile a model class name stands for ("9m" - rank then suit letter, see
// tileClassLabel), or null for a bonus class or one the app doesn't know.
function classNameTile(className: string): Tile | null {
  return allTileKinds().find((t) => tileClassLabel(t) === className) ?? null;
}

// One cropped region's scan review state. `imageUrl` and each detection's
// `box` are both already cropped down to just the user's selected region
// (see runScan) - letterbox() pads that region out to a square for the
// model, but showing that padding in the review UI just wastes space, so
// it's cropped back off before anything reaches state. `imageWidth`/
// `imageHeight` (the cropped canvas's own pixel size) size DetectionOverlay's
// viewBox so the boxes still line up with the image at any display size.
interface ScanReviewRegion {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  detections: ReviewDetection[];
}

// The longer side, in pixels, of the photo a review region shows - enough
// for a tile's close-up to be read, small enough to keep as a data URL.
const REVIEW_IMAGE_SIDE = 1600;

const sameTile = (a: Tile | null, b: Tile): boolean => a !== null && a.suit === b.suit && a.rank === b.rank;
const sameBonusTile = (a: BonusTile | null, b: BonusTile): boolean => a !== null && a.kind === b.kind && a.rank === b.rank;

// Formats a tile the same way the model's class names do (rank then suit
// letter, e.g. "4t", "4b", "1z") - how classNameTile reads one back.
function tileClassLabel(t: Tile): string {
  return `${t.rank}${t.suit}`;
}

// All 8 bonus tile kinds (4 seasons then 4 flowers, as the table sets
// them out - sortBonusTiles), for the correction picker's bonus row -
// mirrors the Bonus tiles picker in ScoringPanel.
const CORRECTION_BONUS_TILES: BonusTile[] = [
  ...([1, 2, 3, 4] as const).map((rank) => ({ kind: "season" as const, rank })),
  ...([1, 2, 3, 4] as const).map((rank) => ({ kind: "flower" as const, rank })),
];

// Groups the 34 real tile kinds into suit rows for the correction picker,
// promoting the row matching the detection's original guess to the front -
// misclassifications are almost always a same-suit mix-up (e.g. 4t called
// 5t). Every row, including the promoted one, stays in plain ascending
// rank order so the picker reads like the familiar 123456789 layout; the
// model's actual guess is highlighted via `selected` instead of moved to
// the front. A detection that was originally a bonus tile (no suit to
// anchor on) just gets the standard suit order with no promoted row.
function rankedCorrectionRows(original: Tile | null): { suit: Suit; tiles: Tile[] }[] {
  const bySuit = (suit: Suit) => allTileKinds().filter((t) => t.suit === suit);
  const suitsInOrder = original ? [original.suit, ...SUIT_ORDER.filter((s) => s !== original.suit)] : SUIT_ORDER;
  return suitsInOrder.map((suit) => ({ suit, tiles: bySuit(suit) }));
}

// One detected tile's bounding box, rendered as an interactive SVG group in
// the same pixel coordinate space as the review image (see the viewBox on
// DetectionOverlay's <svg>), so it lines up with the image beneath it
// regardless of how large that image is actually displayed. Tapping it
// opens the correction picker for that detection. A separate, wider
// invisible rect beneath the visible outline pads out the tap target for
// boxes that are small relative to a touchscreen fingertip. It carries no
// name of its own: on a phone a tile here is a few millimetres wide, and a
// label that size hid the face it named - what each box was read as is in
// the row of tiles under the photo (ScanReadRow), in the same order.
function DetectionBox({
  detection,
  editing,
  winning,
  onSelect,
}: {
  detection: ReviewDetection;
  editing: boolean;
  winning: boolean;
  onSelect: () => void;
}) {
  const tap = useTap(onSelect);
  const [x1, y1, x2, y2] = detection.box;
  const pad = (x2 - x1) * 0.12;
  const groupClass = [
    "detection-box",
    detection.tile ? "included" : detection.bonus ? "bonus" : "unnamed",
    detection.recovery && "recovered",
    winning && "winning",
    editing && "editing",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <g className={groupClass} role="button" tabIndex={0} aria-label={detectionAriaLabel(detection, winning)} {...tap}>
      <rect className="detection-hit" x={x1 - pad} y={y1 - pad} width={x2 - x1 + pad * 2} height={y2 - y1 + pad * 2} />
      <rect className="detection-outline" x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
    </g>
  );
}

// What a detection is, in words - shared by its box on the photo and its
// tile in the row beneath.
function detectionAriaLabel(detection: ReviewDetection, winning = false): string {
  const tile = detection.tile ? tileLabel(detection.tile) : detection.bonus ? bonusTileLabel(detection.bonus) : null;
  if (!tile) return detection.origin === "gap" ? "A tile may have been missed here - name it" : "Name this tile";
  const name = winning ? `${tile}, the 食胡 tile` : tile;
  if (detection.recovery) return `Check ${name} - ${detection.recovery === "added" ? "found" : "renamed"} on a second look`;
  return `Correct ${name}`;
}

function DetectionOverlay({
  detections,
  editingId,
  winningId,
  onSelect,
  onAddAt,
  imageWidth,
  imageHeight,
}: {
  detections: ReviewDetection[];
  editingId: number | null;
  winningId: number | null;
  onSelect: (id: number) => void;
  // A tap on the photo outside every box, in the image's own pixels: a tile
  // the scan missed, to be boxed there.
  onAddAt: (x: number, y: number) => void;
  imageWidth: number;
  imageHeight: number;
}) {
  // A plain click, not useTap: the spot matters here, and useTap's handler
  // carries no event. The document's stray-click guard lets it through - it
  // lands where its own touch went down (see lastTouchDown).
  const addAt = (e: ReactMouseEvent<SVGRectElement>) => {
    const frame = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!frame || frame.width === 0 || frame.height === 0) return;
    onAddAt(((e.clientX - frame.left) / frame.width) * imageWidth, ((e.clientY - frame.top) / frame.height) * imageHeight);
  };
  return (
    <svg className="scan-review-boxes" viewBox={`0 0 ${imageWidth} ${imageHeight}`} preserveAspectRatio="none">
      <rect className="detection-add" x={0} y={0} width={imageWidth} height={imageHeight} onClick={addAt} />
      {detections.map((d) => (
        <DetectionBox key={d.id} detection={d} editing={d.id === editingId} winning={d.id === winningId} onSelect={() => onSelect(d.id)} />
      ))}
    </svg>
  );
}

// One tile of ScanReadRow: what a box on the photo was read as, drawn as
// the tile itself. A "?" stands for a box with no name yet. Two marks, kept
// apart so one tile can carry both: the 食胡 tile is amber, as it is
// everywhere else in the app, and a tile the scan wasn't sure of gets a
// dashed ring and a "?" badge - a shape, not a colour. Where the hand has a
// 食胡 tile, a long-press marks this one as it (the hand card's own
// gesture - see WinningTileHandButton); a tap still opens the picker.
function ScanReadTile({
  detection,
  editing,
  winning,
  onSelect,
  onToggleWinning,
}: {
  detection: ReviewDetection;
  editing: boolean;
  winning: boolean;
  onSelect: () => void;
  onToggleWinning?: () => void;
}) {
  const tap = useTapAndLongPress(onSelect, onToggleWinning ?? NOOP);
  const classes = [
    "scan-read-tile",
    detection.recovery && "needs-check",
    !isNamed(detection) && "unnamed",
    detection.tile === null && detection.bonus !== null && "is-bonus",
    editing && "editing",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={classes} aria-label={detectionAriaLabel(detection, winning)} {...tap}>
      {detection.tile ? (
        <TileGlyphSpan tile={detection.tile} large highlight={winning} />
      ) : detection.bonus ? (
        <BonusGlyphSpan tile={detection.bonus} large />
      ) : (
        <span className="scan-read-unknown" aria-hidden="true">
          ?
        </span>
      )}
    </button>
  );
}

// What the scan read, as a row of the app's own tiles in the order they lie
// on the photo above - checking a scan is then comparing two rows, at a
// size a thumb can hit. Tapping a tile opens the same correction picker its
// box does; the + at the end adds a tile the scan missed. onToggleWinning
// is given for a row whose tiles can be the 食胡 tile.
function ScanReadRow({
  detections,
  editingId,
  winningId,
  onSelect,
  onToggleWinning,
  onAdd,
}: {
  detections: ReviewDetection[];
  editingId: number | null;
  winningId: number | null;
  onSelect: (id: number) => void;
  onToggleWinning?: (id: number) => void;
  onAdd: () => void;
}) {
  const ordered = useMemo(() => photoOrder(detections), [detections]);
  return (
    <div className="scan-read-row">
      {ordered.map((d) => (
        <ScanReadTile
          key={d.id}
          detection={d}
          editing={d.id === editingId}
          winning={d.id === winningId}
          onSelect={() => onSelect(d.id)}
          onToggleWinning={onToggleWinning && d.tile ? () => onToggleWinning(d.id) : undefined}
        />
      ))}
      <button type="button" className="scan-read-add" onClick={onAdd} aria-label="Add a tile the scan missed" title="Add a missed tile">
        +
      </button>
    </div>
  );
}

// The picker shown when a detected tile's box is tapped: lets the user
// replace the model's guess with the right tile or a specific bonus tile
// (the model sometimes calls a real tile a bonus one or vice versa), or
// remove the box outright for an outright false-positive detection - a
// false positive has no "keep the box but mark it excluded" state, since
// a box that isn't a tile at all shouldn't still show as a lingering grey
// box on the review image; removing it is the only outcome that makes
// sense, so there's a single "Remove box" action for it, not a separate
// "not a tile" pick that leaves a phantom box behind.
type Correction = { tile: Tile } | { bonus: BonusTile };

// How tall the correction panel's close-up of the tile is drawn, in CSS px.
const CLOSE_UP_HEIGHT = 96;

// The close-up's style: the region's own review image as a background,
// scaled and shifted so just this box (and a little of its neighbours, to
// place it) shows.
function closeUpStyle(region: ScanReviewRegion, box: ReviewDetection["box"]): CSSProperties {
  const [x1, y1, x2, y2] = box;
  const pad = (y2 - y1) * 0.12;
  const scale = CLOSE_UP_HEIGHT / (y2 - y1 + pad * 2);
  return {
    width: Math.round((x2 - x1 + pad * 2) * scale),
    height: CLOSE_UP_HEIGHT,
    backgroundImage: `url(${region.imageUrl})`,
    backgroundSize: `${region.imageWidth * scale}px ${region.imageHeight * scale}px`,
    backgroundPosition: `${-(x1 - pad) * scale}px ${-(y1 - pad) * scale}px`,
  };
}

function CorrectionPanel({
  detection,
  region,
  completing,
  winning,
  onPick,
  onKeep,
  onRemove,
  onCancel,
}: {
  detection: ReviewDetection;
  // The region the detection lies in - its photo is where the close-up
  // comes from.
  region: ScanReviewRegion;
  // The tiles that, put in this box, make the scan a hand that adds up -
  // empty when it already does, or when nothing would.
  completing: Tile[];
  // Given for a tile that can be the 食胡 tile: whether it is, and the
  // switch - the same as a long-press on it in the row, for whoever hasn't
  // found that.
  winning?: { is: boolean; onToggle: () => void };
  onPick: (correction: Correction) => void;
  // Given for a tile the re-check flagged: the read is right as it stands.
  onKeep?: () => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const rows = useMemo(() => rankedCorrectionRows(detection.tile), [detection.tile]);
  const hasPromotedRow = detection.tile !== null;
  const bonusPromoted = detection.bonus !== null;
  const readTile = classNameTile(detection.originalClassName);
  const readBonus = readTile ? null : classToBonusTile(detection.originalClassName);
  const bonusRow = (
    <div className={`suit-row ${bonusPromoted ? "correction-row-primary" : ""}`}>
      {CORRECTION_BONUS_TILES.map((b) => (
        <BonusTileButton
          key={`${b.kind}${b.rank}`}
          tile={b}
          onClick={() => onPick({ bonus: b })}
          selected={sameBonusTile(detection.bonus, b)}
        />
      ))}
    </div>
  );
  return (
    <div className="correction-panel">
      <div className="correction-panel-header">
        <span className="correction-close-up" style={closeUpStyle(region, detection.box)} role="img" aria-label="This tile on the photo" />
        <span className="correction-panel-text">
          {readTile || readBonus ? (
            <>
              <span className="correction-read">
                Read as
                {readTile ? <TileGlyphSpan tile={readTile} /> : <BonusGlyphSpan tile={readBonus!} label />}
                <span className="correction-confidence">{Math.round(detection.confidence * 100)}%</span>
              </span>
              <span>
                {detection.recovery === "added"
                  ? "Found on a second look. Tap the right tile:"
                  : detection.recovery === "reclassified"
                    ? "Renamed on a second look. Tap the right tile:"
                    : "Tap the right tile:"}
              </span>
            </>
          ) : (
            <span>{detection.origin === "gap" ? "A tile may have been missed here. Which one?" : "Which tile is this?"}</span>
          )}
        </span>
        <button type="button" className="correction-panel-close" onClick={onCancel} aria-label="Cancel correction" data-back-close="over">
          ✕
        </button>
      </div>
      {completing.length > 0 && (
        <div className="correction-completing">
          <span className="correction-completing-label">Makes a winning hand</span>
          <div className="suit-row">
            {completing.map((t) => (
              <TileButton key={tileLabel(t)} tile={t} onClick={() => onPick({ tile: t })} selected={sameTile(detection.tile, t)} />
            ))}
          </div>
        </div>
      )}
      <div className="tile-picker correction-picker">
        {bonusPromoted && bonusRow}
        {rows.map(({ suit, tiles }, i) => (
          <div key={suit}>
            {hasPromotedRow && i === 1 && <div className="correction-other-label">Other suits</div>}
            <div className={`suit-row ${hasPromotedRow && i === 0 ? "correction-row-primary" : ""}`}>
              {tiles.map((t) => (
                <TileButton
                  key={tileLabel(t)}
                  tile={t}
                  onClick={() => onPick({ tile: t })}
                  selected={sameTile(detection.tile, t)}
                />
              ))}
            </div>
          </div>
        ))}
        {!bonusPromoted && (
          <div>
            <div className="correction-other-label">Bonus tiles</div>
            {bonusRow}
          </div>
        )}
      </div>
      <div className="correction-panel-actions">
        {onKeep && (
          <button type="button" className="correction-panel-keep" onClick={onKeep}>
            It's right
          </button>
        )}
        {winning && (
          <button
            type="button"
            className={`correction-panel-winning${winning.is ? " is-on" : ""}`}
            onClick={winning.onToggle}
            aria-pressed={winning.is}
          >
            食胡 tile
          </button>
        )}
        <button type="button" className="correction-panel-remove" onClick={onRemove}>
          {isNamed(detection) || detection.origin !== "gap" ? "Not a tile - remove box" : "Nothing here"}
        </button>
      </div>
    </div>
  );
}

// iOS Safari's native touch->click pipeline gets unreliable under fast
// successive taps on different elements - under load, its target
// resolution for the synthesized click can lag behind and fire on the
// PREVIOUS element's tap instead of the current one, which is what caused
// rapid tile taps to duplicate an earlier tile. Pointer events sidestep
// this: a touch pointer has implicit capture, so pointerup always fires on
// the exact element that got pointerdown, with no separate "which element
// was this click for" resolution step to get wrong. Mouse and keyboard
// still go through the plain onClick path (calling preventDefault on
// pointerdown only suppresses the browser's compatibility click for
// touch/pen, not a real mouse click).
//
// That compatibility click isn't always fully suppressed, though - and
// unlike pointerup, it's dispatched via ordinary hit-testing at its
// coordinates, not routed back to the original element. If our own tap
// handler already removed a tile and the list reflowed before that
// trailing click arrives, whatever tile shifted into the tapped tile's old
// screen position (i.e. the next one) receives it and gets removed too -
// reported as "tapping the Nth tile also removes the N+1th". A per-element
// suppression flag can't catch this, since the stray click lands on a
// DIFFERENT element than the one that was actually tapped. Instead, a
// single capture-phase listener on the document blocks any click that
// arrives within a short window of a real touch tap, regardless of which
// element it targets.
//
// That window mustn't swallow a NEW tap, though - e.g. Submit tapped right
// after a tile, on a plain button whose only path is its click. So each
// touch that goes down is remembered, and its click is let through when it
// lands where that touch went down and no tap handler has claimed the touch
// since (a useTap pointerup moves lastTouchTapAt past it). The stray click of
// an earlier tap still lands at that tap's spot, away from the new touch, so
// it stays blocked even if it arrives late.
let lastTouchTapAt = 0;
let lastTouchDown: { at: number; x: number; y: number } | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "mouse") lastTouchDown = { at: performance.now(), x: e.clientX, y: e.clientY };
    },
    true
  );
  document.addEventListener(
    "click",
    (e) => {
      if (performance.now() - lastTouchTapAt < 500) {
        const down = lastTouchDown;
        if (down && down.at > lastTouchTapAt && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 24) return;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
}

function useTap(onTap: () => void, disabled?: boolean) {
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (disabled) return;
    startRef.current = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== "mouse") e.preventDefault();
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (disabled || e.pointerType === "mouse") return;
    const start = startRef.current;
    startRef.current = null;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return; // a drag/scroll, not a tap
    lastTouchTapAt = performance.now();
    onTap();
  };

  const onPointerCancel = () => {
    startRef.current = null;
  };

  const onClick = () => {
    // The global listener above already blocks any click that follows a
    // real touch tap, so a click reaching here only ever means a genuine
    // mouse click or keyboard activation (Enter/Space) - both legitimate.
    if (disabled) return;
    onTap();
  };

  return { onPointerDown, onPointerUp, onPointerCancel, onClick };
}

const LONG_PRESS_MS = 500;

// A literal no-op, for a useTapAndLongPress caller that wants its
// long-press gesture to genuinely do nothing (see DeclaredMeldButton) -
// one shared reference rather than a fresh arrow function per render.
const NOOP = () => {};

// Same touch/mouse handling as useTap above, plus a timer-based long-press:
// if the pointer stays down past LONG_PRESS_MS without moving, onLongPress
// fires instead of onTap. Used by ScoringPanel's concealed-hand tiles,
// where a plain tap already means "remove this tile" (see HandTileButton) -
// long-press is the only gesture left for "mark as the 食胡 tile" without
// colliding with that.
function useTapAndLongPress(onTap: () => void, onLongPress: () => void, disabled?: boolean) {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFired = useRef(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (disabled) return;
    startRef.current = { x: e.clientX, y: e.clientY };
    longPressFired.current = false;
    if (e.pointerType !== "mouse") e.preventDefault();
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      longPressFired.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    clearTimer();
    if (disabled || e.pointerType === "mouse") return;
    const start = startRef.current;
    startRef.current = null;
    if (longPressFired.current) return; // already handled as a long-press
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return; // a drag/scroll, not a tap
    lastTouchTapAt = performance.now();
    onTap();
  };

  const onPointerCancel = () => {
    clearTimer();
    startRef.current = null;
  };

  // A finger sliding off the tile (a scroll) isn't a hold - otherwise the
  // long-press still fires once the finger has been down long enough.
  const onPointerMove = (e: ReactPointerEvent) => {
    const start = startRef.current;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clearTimer();
  };

  const onClick = () => {
    if (disabled) return;
    if (longPressFired.current) {
      longPressFired.current = false;
      return;
    }
    onTap();
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClick };
}

function TileButton({
  tile,
  onClick,
  disabled,
  selected,
  extraClass,
  title,
}: {
  tile: Tile;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
  extraClass?: string;
  title?: string;
}) {
  const tap = useTap(onClick, disabled);
  const classes = ["tile-button", selected && "selected", extraClass].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      className={classes}
      disabled={disabled}
      title={title ?? tileLabel(tile)}
      aria-label={title ?? tileLabel(tile)}
      {...tap}
    >
      <TileGlyphSpan tile={tile} />
    </button>
  );
}

function HandTileButton({ tile, onClick, newest = false }: { tile: Tile; onClick: () => void; newest?: boolean }) {
  const tap = useTap(onClick);
  return (
    <button type="button" className={`hand-tile-button${newest ? " is-newest" : ""}`} title={`Remove ${tileLabel(tile)}`} {...tap}>
      <TileGlyphSpan tile={tile} large />
    </button>
  );
}

// Scoring tab's concealed-hand tile: tap still removes it (same as
// HandTileButton), long-press toggles it as the 食胡 tile (the tile that
// completed the hand) - highlighted the same amber as a wait's completing
// tile elsewhere in the app, since it's the same idea.
// A picker tile that also takes a long-press - Scoring's 手牌 picker, where
// tap adds the tile and long-press adds it as the 食胡 (winning) tile, the
// same gesture that marks one already in the hand.
function LongPressTileButton({
  tile,
  onTap,
  onLongPress,
  disabled,
  title,
}: {
  tile: Tile;
  onTap: () => void;
  onLongPress: () => void;
  disabled?: boolean;
  title?: string;
}) {
  const tap = useTapAndLongPress(onTap, onLongPress, disabled);
  return (
    <button type="button" className="tile-button" disabled={disabled} title={title} aria-label={title} {...tap}>
      <TileGlyphSpan tile={tile} />
    </button>
  );
}

function WinningTileHandButton({
  tile,
  isWinning,
  onRemove,
  onToggleWinning,
  newest = false,
}: {
  tile: Tile;
  isWinning: boolean;
  onRemove: () => void;
  onToggleWinning: () => void;
  newest?: boolean;
}) {
  const tap = useTapAndLongPress(onRemove, onToggleWinning);
  const title = isWinning
    ? `${tileLabel(tile)} - 食胡 tile (tap to remove, long-press to unmark)`
    : `${tileLabel(tile)} - tap to remove, long-press to mark as the 食胡 tile`;
  return (
    <button type="button" className={`hand-tile-button${newest ? " is-newest" : ""}`} title={title} {...tap}>
      <TileGlyphSpan tile={tile} large highlight={isWinning} />
    </button>
  );
}

// 門前牌區's declared-meld group: tap still removes it, same as before -
// for a kong specifically, long-press instead flips it between 暗槓
// (concealed) and 明槓 (exposed), same tap/long-press split as
// WinningTileHandButton above. Non-kong melds have no concealed/exposed
// distinction to flip, so their long-press is a deliberate no-op (not
// wired to onRemove either) - holding past LONG_PRESS_MS on a
// triplet/run does nothing at all, same as it would on a static label.
function DeclaredMeldButton({
  meld,
  onRemove,
  onToggleConcealed,
  newest = false,
}: {
  meld: DeclaredMeldTile;
  onRemove: () => void;
  onToggleConcealed: () => void;
  newest?: boolean;
}) {
  const isKong = meld.kind === "kong";
  const tap = useTapAndLongPress(onRemove, isKong ? onToggleConcealed : NOOP);
  const title = isKong
    ? `${meld.kind} (${meld.concealed ? "concealed" : "exposed"} kong) - tap to remove, long-press to turn ${meld.concealed ? "exposed (明槓)" : "concealed (暗槓)"}`
    : `${meld.kind} - tap to remove`;
  return (
    <button
      type="button"
      className={`${meld.concealed ? "breakdown-group concealed-kong-meld meld-remove" : "breakdown-group meld-remove"}${newest ? " is-newest" : ""}`}
      title={title}
      {...tap}
    >
      {meld.tiles.map((t, j) => (
        <TileGlyphSpan key={j} tile={t} large />
      ))}
    </button>
  );
}

function RemainingCountBadge({ count }: { count: number }) {
  return (
    <span className="remaining-count" title={`${count} of this tile left (4 total, minus what's in your hand)`}>
      ×{count}
    </span>
  );
}

function WaitResultTile({
  result,
  remainingCount,
}: {
  result: JokerWaitResult;
  remainingCount: number | null;
}) {
  return (
    <span className="wait-result">
      <TileGlyphSpan tile={result.wait} />
      {remainingCount !== null && <RemainingCountBadge count={remainingCount} />}
      {result.jokers.length > 0 && (
        <span className="joker-hint" title="What the joker(s) resolve to for this wait">
          <TileGlyphSpan tile={JOKER_TILE} />=
          {result.jokers.map((j, i) => (
            <TileGlyphSpan key={i} tile={j} />
          ))}
        </span>
      )}
    </span>
  );
}

// Shared by WaitBreakdownRow and CompleteHandBreakdown: the pair-first (or,
// in sorted mode, tile-order) arrangement of a decomposed hand's groups.
function orderBreakdownGroups<T extends { tiles: Tile[] }>(groups: T[], sorted: boolean): T[] {
  return sorted
    ? [...groups].sort((a, b) => {
        const [ta, tb] = [a.tiles[0], b.tiles[0]];
        return SUIT_ORDER.indexOf(ta.suit) - SUIT_ORDER.indexOf(tb.suit) || ta.rank - tb.rank;
      })
    : groups;
}

interface BreakdownGroup {
  tiles: Tile[];
  key: string;
}

interface BreakdownReading {
  // Only meaningful (and only shown) when a hand decomposes more than one
  // way - e.g. 112233m112233b11222z is simultaneously a standard hand
  // (123m123m123b123b + 222z/11z) and Eight Pairs. Most hands only match
  // one shape and get a single, unlabeled reading.
  label: string;
  groups: BreakdownGroup[];
}

// Every way `hand` can be read as a complete hand: the standard melds+pair
// shape, plus any of the three special hands it also happens to satisfy.
// Usually exactly one of these applies, but a hand can genuinely be
// ambiguous (see BreakdownReading), in which case every valid reading is
// returned so the UI can show all of them instead of silently picking one.
// (`shape`: a 13-tile style's own check - with it, a 14-tile hand's 國士無雙,
// and 七對子 where the style plays it, read out too.)
function allBreakdownReadings(hand: Tile[], meldsRequired: number, shape?: HandShape): BreakdownReading[] {
  const readings: BreakdownReading[] = [];
  if (shape && hand.length === 14 && meldsRequired === 4) readings.push(...fourteenTileSpecials(hand, shape));

  const standard = decomposeHand(hand, meldsRequired);
  if (standard) {
    readings.push({
      label: "Standard hand",
      groups: [
        { tiles: standard.pair, key: "pair" },
        ...standard.melds.map((tiles, i) => ({ tiles, key: `meld-${i}` })),
      ],
    });
  }

  const orphans = decomposeThirteenOrphans(hand);
  if (orphans) {
    readings.push({
      label: "Thirteen Orphans",
      groups: [
        { tiles: orphans.pair, key: "pair" },
        { tiles: orphans.singles, key: "singles" },
        { tiles: orphans.meld, key: "meld" },
      ],
    });
  }

  const eightPairs = decomposeEightPairs(hand);
  if (eightPairs) {
    readings.push({
      label: "Eight Pairs (Liguligu)",
      groups: [
        { tiles: eightPairs.triple, key: "triple" },
        ...eightPairs.pairs.map((tiles, i) => ({ tiles, key: `pair-${i}` })),
      ],
    });
  }

  const sixteenUnrelated = decomposeSixteenUnrelated(hand);
  if (sixteenUnrelated) {
    readings.push({
      label: "Sixteen Unrelated Tiles",
      groups: [
        { tiles: sixteenUnrelated.pair, key: "pair" },
        { tiles: sixteenUnrelated.singles, key: "singles" },
      ],
    });
  }

  return readings;
}

// A 14-tile hand read as 七對子 (seven different pairs - if the style counts
// it: its check passes a hand that's only that) or 國士無雙 (one of each
// terminal and honour, one paired), from the hand's own tiles.
const SEVEN_PAIRS_PROBE = "11m33m55m77m99m11t33t";
function fourteenTileSpecials(hand: Tile[], shape: HandShape): BreakdownReading[] {
  const out: BreakdownReading[] = [];
  const byKind = new Map<string, Tile[]>();
  for (const t of hand) byKind.set(tileKey(t), [...(byKind.get(tileKey(t)) ?? []), t]);
  const kinds = [...byKind.values()];
  if (kinds.length === 7 && kinds.every((k) => k.length === 2) && shape.isComplete(parseHand(SEVEN_PAIRS_PROBE), 4)) {
    out.push({ label: "七對子 Seven pairs", groups: sortTiles(hand).filter((_, i) => i % 2 === 0).map((t, i) => ({ tiles: byKind.get(tileKey(t))!, key: `pair-${i}` })) });
  }
  const orphan = (t: Tile) => t.suit === "z" || t.rank === 1 || t.rank === 9;
  if (kinds.length === 13 && hand.every(orphan)) {
    const pair = kinds.find((k) => k.length === 2)!;
    out.push({ label: "國士無雙 Thirteen orphans", groups: [{ tiles: pair, key: "pair" }, { tiles: kinds.filter((k) => k !== pair).flat(), key: "singles" }] });
  }
  return out;
}

function WaitBreakdownRow({
  result,
  nonJokerHand,
  meldsRequired,
  sorted,
  remainingCount,
  bare,
  shape,
}: {
  shape?: HandShape;
  result: JokerWaitResult;
  nonJokerHand: Tile[];
  meldsRequired: number;
  sorted: boolean;
  remainingCount: number | null;
  /** Just the groups - no leading wait tile or arrow (a row that already
      shows the wait, like the trainer's). */
  bare?: boolean;
}) {
  const complete = [...nonJokerHand, ...result.jokers, result.wait];
  const readings = allBreakdownReadings(complete, meldsRequired, shape);

  if (readings.length === 0) {
    // Shouldn't happen for any hand that reaches this component with a wait
    // - fall back to the plain wait display just in case.
    return (
      <div className="breakdown-row">
        <WaitResultTile result={result} remainingCount={remainingCount} />
      </div>
    );
  }

  const renderReading = (reading: BreakdownReading) => {
    let waitPlaced = false;
    // Jokers resolve to concrete tiles before decomposeHand ever sees them
    // (see `complete` above), so by the time we have breakdown groups
    // there's no per-tile record of "this one came from a joker" - just
    // counts. Rebuild that by kind: each joker used up one occurrence of
    // its resolved kind, so walking the groups in the same fixed order and
    // consuming one occurrence per joker (after the wait tile claims its
    // own occurrence first) lands on the same tiles a joker search would
    // have used, which is all display needs.
    const jokerBudget = new Map<string, number>();
    for (const j of result.jokers) jokerBudget.set(tileKey(j), (jokerBudget.get(tileKey(j)) ?? 0) + 1);

    const ordered = orderBreakdownGroups(reading.groups, sorted);
    return (
      <span className="breakdown-reading" key={reading.label}>
        {!bare && <span className="discard-arrow">→</span>}
        {readings.length > 1 && <span className="reading-label">{reading.label}</span>}
        <span className="breakdown-groups">
          {ordered.map(({ tiles, key }) => (
            <span className="breakdown-group" key={key}>
              {tiles.map((t, i) => {
                const isWait = !waitPlaced && t.suit === result.wait.suit && t.rank === result.wait.rank;
                if (isWait) waitPlaced = true;
                let isJoker = false;
                if (!isWait) {
                  const tk = tileKey(t);
                  const budget = jokerBudget.get(tk) ?? 0;
                  if (budget > 0) {
                    isJoker = true;
                    jokerBudget.set(tk, budget - 1);
                  }
                }
                return <TileGlyphSpan key={i} tile={t} highlight={isWait} jokerAssumed={isJoker} />;
              })}
            </span>
          ))}
        </span>
      </span>
    );
  };

  if (bare) return <span className="breakdown-readings">{readings.map(renderReading)}</span>;
  return (
    <div className="breakdown-row">
      <TileGlyphSpan tile={result.wait} />
      {remainingCount !== null && <RemainingCountBadge count={remainingCount} />}
      <span className="breakdown-readings">{readings.map(renderReading)}</span>
    </div>
  );
}

// One of the Waits trainer's answers, in the Scoring waits-list style: the
// wait tile in a row, tap to open how the hand completes with it.
function TrainerWaitRow({ wait, hand, meldsRequired }: { wait: Tile; hand: Tile[]; meldsRequired: number }) {
  // Open from the start - after submitting, the breakdown is the point.
  const [expanded, setExpanded] = useState(true);
  return (
    <div className="projected-wait">
      <button
        type="button"
        className="projected-wait-head"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        aria-label={`${tileLabel(wait)} - tap for its breakdown`}
      >
        <TileGlyphSpan tile={wait} />
        <span className={`projected-wait-caret${expanded ? " open" : ""}`} aria-hidden="true" style={{ marginLeft: "auto" }}>
          ▸
        </span>
      </button>
      <CollapsiblePanel open={expanded}>
        <div className="trainer-wait-body">
          <WaitBreakdownRow
            result={{ wait, jokers: [] }}
            nonJokerHand={hand}
            meldsRequired={meldsRequired}
            sorted={false}
            remainingCount={null}
            bare
          />
        </div>
      </CollapsiblePanel>
    </div>
  );
}

// Meld/pair breakdown for a hand that's already complete (no wait tile to
// highlight, since nothing's missing).
function CompleteHandBreakdown({
  hand,
  meldsRequired,
  sorted,
  shape,
}: {
  hand: Tile[];
  meldsRequired: number;
  sorted: boolean;
  shape?: HandShape;
}) {
  const readings = allBreakdownReadings(hand, meldsRequired, shape);
  if (readings.length === 0) return null;

  return (
    <span className="breakdown-readings">
      {readings.map((reading) => (
        <span className="breakdown-reading" key={reading.label}>
          {readings.length > 1 && <span className="reading-label">{reading.label}</span>}
          <span className="breakdown-groups">
            {orderBreakdownGroups(reading.groups, sorted).map(({ tiles, key }) => (
              <span className="breakdown-group" key={key}>
                {tiles.map((t, i) => (
                  <TileGlyphSpan key={i} tile={t} />
                ))}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

function formatProbability(p: number): string {
  if (p <= 0) return "0%";
  if (p >= 0.9995) return "100%";
  if (p < 0.01) return "<1%";
  return `${Math.round(p * 100)}%`;
}

// Shared tenpai/win probability chip for the two discard blocks. `modelled` is
// false for post-discard hands 2+ shanten, where the probability model doesn't
// apply and only a "—" is shown.
function WinProbabilityBadge({
  tenpaiProbability,
  winProbability,
  modelled = true,
}: {
  tenpaiProbability: number;
  winProbability: number;
  modelled?: boolean;
}) {
  return (
    <span
      className="efficiency-score"
      title={
        modelled
          ? `Chance within the next ${EFFICIENCY_HORIZON} self-draws of reaching tenpai, and of self-drawing the win. Two-phase estimate: advance to tenpai at (accepting tiles ÷ unseen tiles) per draw, then win at (wait tiles ÷ unseen) per draw. Self-draw only, no opponent model — a ranking signal, not table odds.`
          : "The win-probability model only covers hands that are tenpai or one draw away after the discard."
      }
    >
      {modelled ? (
        <>
          <span className="efficiency-score-main">{formatProbability(tenpaiProbability)} tenpai</span>
          <span className="efficiency-score-sub">{formatProbability(winProbability)} win</span>
        </>
      ) : (
        "—"
      )}
    </span>
  );
}

function DiscardEfficiencyRow({ option }: { option: DiscardEfficiency }) {
  return (
    <div className="discard-row discard-efficiency-row">
      <div className="discard-efficiency-header">
        <TileGlyphSpan tile={option.discard} />
        <span className="discard-arrow">→</span>
        <WinProbabilityBadge
          tenpaiProbability={option.tenpaiProbability}
          winProbability={option.winProbability}
        />
        {option.acceptance > 0 && <DiscardTotalBadge total={option.acceptance} label="reach tenpai" />}
      </div>
      {option.draws.length > 0 ? (
        <div className="discard-efficiency-draws">
          {option.draws.map((d) => (
            <div className="draw-detail-row" key={tileLabel(d.draw)}>
              <TileGlyphSpan tile={d.draw} />
              <RemainingCountBadge count={d.drawRemaining} />
              <span className="discard-arrow">→</span>
              {d.resultingWaits.map((w) => (
                <TileGlyphSpan key={tileLabel(w)} tile={w} />
              ))}
              <span className="hint">
                ({d.resultingWaitsTotal} tile{d.resultingWaitsTotal === 1 ? "" : "s"})
              </span>
            </div>
          ))}
        </div>
      ) : (
        <span className="hint">no draw reaches tenpai</span>
      )}
    </div>
  );
}

// The headline tile count for a discard row - how many live tiles the choice is
// playing for. Sits up front with the shanten/probability badges rather than
// trailing the tile list, since it's the number that separates two rows at a
// glance.
function DiscardTotalBadge({
  total,
  cleanTotal,
  label,
}: {
  total: number;
  cleanTotal?: number;
  label: string;
}) {
  const split = cleanTotal !== undefined && cleanTotal !== total;
  return (
    <span
      className="discard-total"
      title={
        split
          ? `${total} live tiles ${label}; ${cleanTotal} of them without redrawing the tile just discarded`
          : `${total} live tiles ${label}`
      }
    >
      <strong>{split ? `${total}/${cleanTotal}↺` : total}</strong> {label}
    </span>
  );
}

// Marks a row as a best discard or the (suboptimal) one the player picked.
// Carries a glyph and text as well as the colour, so the distinction survives
// colour-blindness and greyscale.
function DiscardToneMark({ tone }: { tone: "picked" | "best" }) {
  return tone === "best" ? (
    <span className="discard-tone-mark discard-tone-best" title="One of the best discards">
      ✓<span className="visually-hidden"> best discard</span>
    </span>
  ) : (
    <span className="discard-tone-mark discard-tone-picked" title="What you discarded - not one of the best">
      ✗<span className="visually-hidden"> your pick, not a best discard</span>
    </span>
  );
}

function DiscardChoiceRow({ choice, tone }: { choice: DiscardChoice; tone?: "picked" | "best" }) {
  const toneClass = tone ? ` discard-row-${tone}` : "";
  if (choice.resultingShanten === 0) {
    return (
      <div className={`discard-row${toneClass}`}>
        {tone && <DiscardToneMark tone={tone} />}
        <TileGlyphSpan tile={choice.discard} />
        <span className="discard-arrow">→</span>
        <span className="tenpai-tag">Tenpai</span>
        <WinProbabilityBadge
          tenpaiProbability={choice.tenpaiProbability}
          winProbability={choice.winProbability}
        />
        <DiscardTotalBadge total={choice.waitsTotal} label="to win" />
        {choice.waits.map((w) => (
          <TileGlyphSpan key={tileLabel(w)} tile={w} />
        ))}
      </div>
    );
  }

  return (
    <div className={`discard-row discard-efficiency-row${toneClass}`}>
      <div className="discard-efficiency-header">
        {tone && <DiscardToneMark tone={tone} />}
        <TileGlyphSpan tile={choice.discard} />
        <span className="discard-arrow">→</span>
        <span className="shanten-badge">Shanten {choice.resultingShanten}</span>
        <WinProbabilityBadge
          tenpaiProbability={choice.tenpaiProbability}
          winProbability={choice.winProbability}
          modelled={choice.resultingShanten === 1}
        />
        {choice.improvingDraws.length > 0 && (
          <DiscardTotalBadge
            total={choice.improvingDrawsTotal}
            cleanTotal={choice.improvingDrawsTotalExcludingRedraw}
            label="toward tenpai"
          />
        )}
      </div>
      {choice.improvingDraws.length > 0 ? (
        <div className="discard-efficiency-draws">
          <div className="draw-detail-row">
            {choice.improvingDraws.map((d) => {
              const isRedraw = d.draw.suit === choice.discard.suit && d.draw.rank === choice.discard.rank;
              return (
                <span
                  className={isRedraw ? "wait-result redraw" : "wait-result"}
                  key={tileLabel(d.draw)}
                  title={isRedraw ? "Drawing this back only helps if you discard something different this time" : undefined}
                >
                  <TileGlyphSpan tile={d.draw} />
                  <RemainingCountBadge count={d.remaining} />
                  {isRedraw && <span className="redraw-mark">↺</span>}
                </span>
              );
            })}
          </div>
        </div>
      ) : (
        <span className="hint">no draw improves this further</span>
      )}
    </div>
  );
}

// Crop rect in fractions of the source image (0-1), top-left origin. Kept
// in fractions rather than pixels so it's independent of how big the image
// is displayed at vs. its natural resolution.
interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// A hand's tiles are laid out in a row, so a wide, short box centered in
// the frame is a closer starting point than the full image - the user
// mostly needs to nudge/resize it rather than shrink it down from
// scratch. Used both for the lone first region and, offset, for a second.
const REGION_W = 0.6;
const REGION_H = 0.22;
const DEFAULT_CROP: CropRect = { x: (1 - REGION_W) / 2, y: (1 - REGION_H) / 2, w: REGION_W, h: REGION_H };
const MAX_REGIONS = 2;
const MIN_CROP_FRACTION = 0.1;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const rectsOverlap = (a: CropRect, b: CropRect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const fitsInFrame = (r: CropRect): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 && r.y + r.h <= 1;

// Picks a spot for a new w x h region that doesn't overlap `existing` -
// tried directly below, above, right of, then left of it (in that order),
// each centered on `existing` along the other axis. Falls back to the
// bottom-right corner (accepting overlap) only if `existing` leaves no
// clean gap on any side, e.g. because it's been resized to fill the frame.
function nonOverlappingRegion(existing: CropRect, w: number, h: number): CropRect {
  const gap = 0.03;
  const cx = clamp(existing.x + existing.w / 2 - w / 2, 0, 1 - w);
  const cy = clamp(existing.y + existing.h / 2 - h / 2, 0, 1 - h);
  const candidates: CropRect[] = [
    { x: cx, y: existing.y + existing.h + gap, w, h },
    { x: cx, y: existing.y - gap - h, w, h },
    { x: existing.x + existing.w + gap, y: cy, w, h },
    { x: existing.x - gap - w, y: cy, w, h },
  ];
  const clear = candidates.find((c) => fitsInFrame(c) && !rectsOverlap(existing, c));
  if (clear) return clear;
  return { x: clamp(1 - w - 0.02, 0, 1 - w), y: clamp(1 - h - 0.02, 0, 1 - h), w, h };
}

// The lower of the 2 default boxes, computed once (nonOverlappingRegion is
// pure, so this is deterministic) - shared by the crop overlay's initial
// state, Reset, and post-rotate reset, all of which now default to 2
// regions (most photos have both a concealed and a declared area to crop).
// Kept as a stable reference, like DEFAULT_CROP itself, so a straight `===`
// check (see the Reset button's `disabled` prop) still cheaply detects
// "already at the default" instead of a deep-equality comparison.
const DEFAULT_LOWER_CROP: CropRect = nonOverlappingRegion(DEFAULT_CROP, REGION_W, REGION_H);
// Region 0 is always Concealed, region 1 always Declared (see
// applyScannedRegions/declaredRegionIssue) - independent of that, this
// controls which one starts on top: Declared (using DEFAULT_CROP's own
// upper/centered position) above, Concealed (DEFAULT_LOWER_CROP) near the
// bottom, matching the scan review's own Declared-before-Concealed order.
const defaultCropRegions = (): CropRect[] => [DEFAULT_LOWER_CROP, DEFAULT_CROP];

// Converts a detectRowRegions result into the [Concealed, Declared] region
// order this app uses everywhere else, or null if there's no result or the
// padded box(es) it computed don't actually fit/fail to clear each other -
// shared by HandScanner's initial pre-crop-screen fit and CropOverlay's own
// on-demand/post-rotate re-fit, so both apply the exact same sanity check
// before ever handing a detected layout to the crop screen.
//
// A result with no `declared` (see DetectedRegions' own comment - a fully
// concealed hand with no bonus tiles at all to split it by) fits a
// single-region [Concealed] array instead of the usual 2 - CropOverlay
// already supports starting in this 1-region mode (see its own "+ Add
// region" affordance), so this still gives the user a real head start
// instead of falling back to both fixed defaults over one confidently
// detected box.
function fittedRegionsFrom(result: Pick<DetectedRegions, "concealed" | "declared"> | null): CropRect[] | null {
  if (!result) return null;
  if (!result.declared) return fitsInFrame(result.concealed) ? [result.concealed] : null;
  const fitted: CropRect[] = [result.concealed, result.declared];
  return fitted.every(fitsInFrame) && !rectsOverlap(fitted[0], fitted[1]) ? fitted : null;
}

// A whole-photo read of the tiles, as detectTiles gives it.
type WholeRead = Awaited<ReturnType<typeof detectTiles>>["detections"];

// Turns a photo taken with the phone on its side the right way up, going
// by the tiles (see looksSideways) - a phone held flat over the table
// often stamps the wrong turn on the photo, and the row finder only knows
// rows that run across. Which quarter turn is right can't be told from
// the layout, so both are read and the one the model reads better is
// kept: two more reads, for such a photo only. Returns the photo to go on
// with and its whole-photo read (null if reading failed - the scan itself
// reports real errors later).
async function readUpright(image: HTMLImageElement): Promise<{ image: HTMLImageElement; read: WholeRead | null }> {
  try {
    const { detections } = await detectTiles(letterbox(image));
    if (!looksSideways(detections)) return { image, read: detections };
    const sure = (read: WholeRead) => read.reduce((sum, d) => sum + d.confidence, 0);
    const turns: { image: HTMLImageElement; read: WholeRead }[] = [];
    for (const clockwise of [true, false]) {
      const turned = await rotateImage(image, clockwise);
      turns.push({ image: turned, read: (await detectTiles(letterbox(turned))).detections });
    }
    return sure(turns[0].read) >= sure(turns[1].read) ? turns[0] : turns[1];
  } catch {
    return { image, read: null };
  }
}

// What an auto-fit found. `guess` is set when the fit rests on a reading
// of a gap in the hand's own row (see DetectedRegions.guess) - to be shown
// before it's acted on: what it assumed, in words, and - where there is
// one - the same photo fitted the plain way, with nothing moved on a gap.
interface AutoFit {
  regions: CropRect[];
  guess: { note: string; plain: CropRect[] | null } | null;
}

// Best-effort wrapper around detectRowRegions - never throws (a slow/broken
// model shouldn't block whatever's calling this, same "swallow it, the
// real scan surfaces real errors later" reasoning as prefetchModel), and
// already applies fittedRegionsFrom's own sanity check.
async function tryAutoFit(image: HTMLImageElement, firstRead?: WholeRead): Promise<AutoFit | null> {
  try {
    const result = await detectRowRegions(image, firstRead);
    const regions = fittedRegionsFrom(result);
    if (!regions) return null;
    const guess = result?.guess;
    if (!guess) return { regions, guess: null };
    return {
      regions,
      guess:
        guess.kind === "melds-declared"
          ? { note: "Some melds look set apart from the hand, so they're in the Declared box.", plain: fittedRegionsFrom(guess.plain) }
          : { note: "Some melds look set apart from the hand. If they were declared, give them the Declared box.", plain: null },
    };
  } catch {
    return null;
  }
}

type CropDragMode = "move" | "nw" | "ne" | "sw" | "se";

// Applies a pointer delta (in container-fraction units) to `start`, per
// drag mode. Corner modes keep the opposite edge fixed and clamp so the
// rect never leaves [0,1] or shrinks below MIN_CROP_FRACTION; move slides
// the whole rect without resizing it.
function applyCropDrag(mode: CropDragMode, start: CropRect, dx: number, dy: number): CropRect {
  if (mode === "move") {
    return {
      x: clamp(start.x + dx, 0, 1 - start.w),
      y: clamp(start.y + dy, 0, 1 - start.h),
      w: start.w,
      h: start.h,
    };
  }
  let { x, y, w, h } = start;
  if (mode === "nw" || mode === "sw") {
    const right = start.x + start.w;
    x = clamp(start.x + dx, 0, right - MIN_CROP_FRACTION);
    w = right - x;
  } else {
    w = clamp(start.w + dx, MIN_CROP_FRACTION, 1 - start.x);
  }
  if (mode === "nw" || mode === "ne") {
    const bottom = start.y + start.h;
    y = clamp(start.y + dy, 0, bottom - MIN_CROP_FRACTION);
    h = bottom - y;
  } else {
    h = clamp(start.h + dy, MIN_CROP_FRACTION, 1 - start.y);
  }
  return { x, y, w, h };
}

// Redraws `source` rotated a quarter turn (clockwise or counterclockwise)
// onto a canvas (swapping width/height, since a photo shot sideways needs
// that swap to display upright) and loads the result back into a fresh
// <img> - phone cameras don't always agree with the browser on which way is
// up, and unlike a CSS transform, baking the rotation into real pixels
// means every downstream consumer (crop math, the detector) just sees an
// already-upright image and needs no rotation-awareness of its own.
function rotateImage(source: HTMLImageElement, clockwise: boolean): Promise<HTMLImageElement> {
  const w = source.naturalWidth;
  const h = source.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(clockwise ? Math.PI / 2 : -Math.PI / 2);
  ctx.drawImage(source, -w / 2, -h / 2);
  return new Promise((resolve, reject) => {
    const rotated = new Image();
    rotated.onload = () => resolve(rotated);
    rotated.onerror = () => reject(new Error("Could not rotate image"));
    rotated.src = canvas.toDataURL();
  });
}

const CROP_HANDLES: CropDragMode[] = ["nw", "ne", "sw", "se"];

// Lets the user crop down to just the hand (or two, if a single photo has
// two separate hands laid out in it - e.g. two players' hands shot
// together) before it's sent to the detector. Each region gets cropped,
// letterboxed, and detected independently, then the results are merged -
// see runScan. `image` is the already-loaded element from loadImageFile;
// it's inserted into the DOM directly (rather than re-rendered via a new
// <img src>) since its object URL was already revoked once it loaded.
function CropOverlay({
  image,
  initialRegions,
  fitGuess,
  regionLabels,
  onConfirm,
  onCancel,
}: {
  image: HTMLImageElement;
  // The regions to start with - either a row-detection auto-fit result or
  // defaultCropRegions(), decided by the caller (see handleScanFile) before
  // this ever mounts, so this component doesn't need its own opinion on
  // when detection succeeded vs. should fall back.
  initialRegions: CropRect[];
  // Given when initialRegions rest on a reading of a gap in the hand's row
  // (see AutoFit.guess). The screen then says what was assumed and, where
  // there is another reading, offers it in one tap.
  fitGuess?: AutoFit["guess"];
  // Badge text for each crop box once a 2nd region is added, e.g. ["Concealed",
  // "Declared"] on the scoring tab where the two regions mean different things -
  // falls back to plain 1-based numbers (the Calculator's case, where both
  // regions are just different crops of the same hand).
  regionLabels?: string[];
  // The (possibly rotated) photo and the regions chosen on it - not
  // pre-cut canvases, since the scan's re-check pass (see HandScanner's
  // detectRegions) needs to crop the photo itself a few different ways.
  onConfirm: (image: HTMLImageElement, regions: CropRect[]) => void;
  onCancel: () => void;
}) {
  const [regions, setRegions] = useState<CropRect[]>(initialRegions);
  // What the fit on screen assumed (see fitGuess) - gone once the other
  // reading is taken, replaced when the boxes are fitted afresh.
  const [guess, setGuess] = useState<AutoFit["guess"]>(fitGuess ?? null);
  // The image actually shown/measured/cropped - starts as the `image` prop
  // but is swapped out (via rotateImage) whenever the user rotates, never
  // mutating the prop itself. Rotating changes the aspect ratio for a
  // quarter or three-quarter turn, so any regions drawn against the old
  // orientation would land on the wrong area - see handleRotate.
  const [displayImage, setDisplayImage] = useState(image);
  const [rotating, setRotating] = useState(false);
  // True while a manual or post-rotate re-fit is running (see
  // handleAutoFitClick/handleRotate) - separate from `rotating` since a
  // plain Autofit tap doesn't rotate anything, but both block the same set
  // of buttons below to avoid overlapping mutations of `regions`.
  const [autoFitting, setAutoFitting] = useState(false);
  const busy = rotating || autoFitting;
  const stageRef = useRef<HTMLDivElement>(null);
  const maskId = useId();
  const dragRef = useRef<{
    index: number;
    mode: CropDragMode;
    startX: number;
    startY: number;
    startRect: CropRect;
    w: number;
    h: number;
  } | null>(null);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    displayImage.className = "crop-image";
    displayImage.draggable = false;
    displayImage.alt = "Photo to crop before scanning";
    stage.insertBefore(displayImage, stage.firstChild);
    return () => {
      if (displayImage.parentElement === stage) stage.removeChild(displayImage);
    };
  }, [displayImage]);

  // Re-runs row-detection against `img` (see handleAutoFitClick/handleRotate,
  // its two callers) and applies the result if it found one - unlike the
  // initial pre-crop-screen fit (HandScanner), this always resolves the
  // `autoFitting` flag itself so callers can freely `await` it.
  const runAutoFit = async (img: HTMLImageElement): Promise<CropRect[] | null> => {
    setAutoFitting(true);
    const fit = await tryAutoFit(img);
    setAutoFitting(false);
    setGuess(fit?.guess ?? null);
    return fit?.regions ?? null;
  };

  const handleRotate = async (clockwise: boolean) => {
    setRotating(true);
    try {
      const rotated = await rotateImage(displayImage, clockwise);
      // The old regions are invalid regardless (rotating changes the
      // aspect ratio) - re-fit against the now-upright photo, falling back
      // to the fixed defaults same as before if that doesn't find a clean
      // 2-row split. The turned photo only goes up with its new boxes, so
      // the old ones are never shown over it.
      const fitted = (await runAutoFit(rotated)) ?? defaultCropRegions();
      setDisplayImage(rotated);
      setRegions(fitted);
    } finally {
      setRotating(false);
    }
  };

  // Unlike handleRotate's forced fallback, a manual re-fit request that
  // doesn't find a clean 2-row split leaves the current regions alone -
  // the user may have already hand-positioned them, and an on-demand
  // "improve this" action shouldn't silently discard that when it can't.
  const handleAutoFitClick = async () => {
    const fitted = await runAutoFit(displayImage);
    if (fitted) setRegions(fitted);
  };

  // Swaps which existing box is labelled Concealed vs Declared without
  // moving either one - region 0 is always Concealed and region 1 always
  // Declared (see applyScannedRegions/declaredRegionIssue), so fixing a
  // labelling mistake (whether from auto-fit's own guess or the user's own
  // framing) only ever means reordering the array, never redrawing boxes.
  const swapRegions = () => setRegions((prev) => (prev.length === 2 ? [prev[1], prev[0]] : prev));

  const beginDrag = (index: number, mode: CropDragMode) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds) return;
    dragRef.current = { index, mode, startX: e.clientX, startY: e.clientY, startRect: regions[index], w: bounds.width, h: bounds.height };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const onDragMove = (e: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / drag.w;
    const dy = (e.clientY - drag.startY) / drag.h;
    const nextRect = applyCropDrag(drag.mode, drag.startRect, dx, dy);
    setRegions((prev) => prev.map((r, i) => (i === drag.index ? nextRect : r)));
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  // With MAX_REGIONS fixed at 2, "add a region" and "remove down to 1" are
  // really just the two states of one toggle - a user only ever has 1 hand
  // or 2 hands to crop, never a variable count worth an open-ended "add
  // another" button. Dropping back to 1 always keeps the first region (the
  // per-rect remove button below still lets you remove either one
  // specifically if the second one was actually the one worth keeping).
  const toggleRegionCount = () =>
    setRegions((prev) => (prev.length >= MAX_REGIONS ? [prev[0]] : [...prev, nonOverlappingRegion(prev[0], REGION_W, REGION_H)]));
  const removeRegion = (index: number) => setRegions((prev) => prev.filter((_, i) => i !== index));
  const resetRegions = () => setRegions(defaultCropRegions());

  return (
    <div className="crop-overlay">
      <span className="hint">
        {regions.length > 1
          ? regionLabels
            ? `Drag each box to cover the ${regionLabels.join(" and ")} tiles, then tap Scan.`
            : "Drag each box to cover one hand, then tap Scan."
          : "Drag to crop out anything that isn't the hand, then tap Scan."}
      </span>
      {guess && (
        <div className="crop-guess">
          <span>{guess.note}</span>
          {guess.plain && (
            <button
              type="button"
              onClick={() => {
                setRegions(guess.plain!);
                setGuess(null);
              }}
              disabled={busy}
            >
              They're concealed
            </button>
          )}
        </div>
      )}
      <div className="crop-actions">
        <div className="crop-actions-left">
          <button
            type="button"
            className="crop-icon-button"
            onClick={() => handleRotate(false)}
            disabled={busy}
            title="Rotate photo 90° counterclockwise"
            aria-label="Rotate left"
          >
            <ToolbarIcon kind="rotate-left" />
          </button>
          <button
            type="button"
            className="crop-icon-button"
            onClick={() => handleRotate(true)}
            disabled={busy}
            title="Rotate photo 90° clockwise"
            aria-label="Rotate right"
          >
            <ToolbarIcon kind="rotate-right" />
          </button>
          <button
            type="button"
            className="crop-icon-button"
            onClick={handleAutoFitClick}
            disabled={busy}
            title={
              autoFitting
                ? "Autofitting…"
                : "Autofit - re-run row detection against the current photo and re-fit the region(s) to whatever it finds; leaves them alone if it doesn't find a clean fit"
            }
            aria-label="Autofit"
          >
            <ToolbarIcon kind="wand" />
          </button>
        </div>
        <div className="crop-actions-top-right">
          <button
            type="button"
            className={regions.length >= MAX_REGIONS ? "toggle-on" : undefined}
            aria-pressed={regions.length >= MAX_REGIONS}
            onClick={toggleRegionCount}
            disabled={busy}
            title={
              regions.length >= MAX_REGIONS
                ? "Tap to go back to 1 region"
                : "Tap to add a 2nd region (e.g. two separate hands in one photo)"
            }
          >
            {regions.length >= MAX_REGIONS ? "2 regions" : "+ Add region"}
          </button>
          <button
            type="button"
            className="crop-icon-button"
            onClick={swapRegions}
            disabled={busy || regions.length !== 2}
            title="Swap regions - swap which box is Concealed and which is Declared, without moving either one"
            aria-label="Swap regions"
          >
            <ToolbarIcon kind="swap" />
          </button>
          <button
            type="button"
            onClick={resetRegions}
            disabled={busy || (regions.length === 2 && regions[0] === DEFAULT_LOWER_CROP && regions[1] === DEFAULT_CROP)}
          >
            Reset
          </button>
        </div>
      </div>
      <div className="crop-stage" ref={stageRef}>
        <svg className="crop-dim" preserveAspectRatio="none">
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="#fff" />
            {regions.map((r, i) => (
              <rect key={i} x={`${r.x * 100}%`} y={`${r.y * 100}%`} width={`${r.w * 100}%`} height={`${r.h * 100}%`} fill="#000" />
            ))}
          </mask>
          <rect x="0" y="0" width="100%" height="100%" fill="rgba(0,0,0,0.55)" mask={`url(#${maskId})`} />
        </svg>
        {regions.map((rect, index) => (
          <div
            key={index}
            className={`crop-rect crop-rect-${index}`}
            style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
            onPointerDown={beginDrag(index, "move")}
            onPointerMove={onDragMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {(regions.length > 1 || regionLabels) && (
              <span className="crop-rect-label">{regionLabels ? regionLabels[index] : index + 1}</span>
            )}
            {regions.length > 1 && (
              <button
                type="button"
                className="crop-rect-remove"
                title={regionLabels ? `Remove ${regionLabels[index]}` : `Remove region ${index + 1}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => removeRegion(index)}
              >
                ×
              </button>
            )}
            {CROP_HANDLES.map((corner) => (
              <span
                key={corner}
                className={`crop-handle crop-handle-${corner}`}
                onPointerDown={beginDrag(index, corner)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="crop-actions">
        <div className="crop-actions-right">
          <button type="button" onClick={onCancel} data-back-close="over">
            Cancel
          </button>
          <button type="button" onClick={() => onConfirm(displayImage, regions)} disabled={busy}>
            Scan
          </button>
        </div>
      </div>
    </div>
  );
}

// The scan-a-photo flow shared by the Calculator (one hand, optionally split
// across up to 2 crops of the SAME pile - see CropOverlay's regionLabels doc
// comment) and the Scoring tab (2 crops of DIFFERENT piles - concealed hand
// vs declared melds). This component owns the camera/crop/detect/correct
// machinery only; it hands back each region's corrected detections untouched
// via onConfirm and lets the caller decide what they mean (flatten into one
// tile list, or split by region into concealed/declared/bonus - see
// applyScannedRegions in ScoringPanel for the latter).
// Imperative handle for callers that want their own trigger button placed
// elsewhere in the layout (see ScoringPanel) instead of HandScanner's own
// built-in one - `hideTrigger` suppresses the internal button while this
// still drives the same file-picker/prefetch flow.
export interface HandScannerHandle {
  trigger: () => void;
  // capture="environment" on `trigger`'s file input skips straight to the
  // camera on mobile, which is what most scans want - but that camera
  // sheet is camera-only on iOS Safari, with no way back to an existing
  // photo from inside it. triggerLibrary opens a second, capture-less
  // file input instead, landing on the OS's own Photo Library/Browse
  // picker (or its full Camera/Library/Browse action sheet, depending on
  // platform) for the person who already has the photo taken.
  triggerLibrary: () => void;
  // Discards whatever the scan flow is currently doing - mid-crop, mid-
  // download/detect, or sitting on a finished review - and drops back to
  // idle. Used by ScoringPanel's Reset button so wiping the hand also
  // dismisses an in-progress scan rather than leaving it running/showing
  // underneath the now-empty hand. Doesn't abort the underlying model
  // fetch itself (see resetScan's own comment) - only the local UI state.
  reset: () => void;
}

const HandScanner = forwardRef<
  HandScannerHandle,
  {
    regionLabels?: string[];
    // Optional per-region check run against a region's current (corrected)
    // detections - a non-null return is shown next to that region's summary.
    // `blocking: true` also disables the confirm button (used only when
    // there's truly nothing usable to fall back on); otherwise it's shown
    // as an advisory warning and confirming proceeds anyway, e.g.
    // ScoringPanel uses this to flag (but not block on) a Declared-region
    // scan that only partly grouped into whole melds.
    regionIssue?: (detections: ReviewDetection[], regionIndex: number) => { blocking: boolean; message: string } | null;
    onConfirm: (regions: { detections: ReviewDetection[] }[]) => void;
    // When given, a photo whose auto-fit regions (see handleScanFile) run
    // straight through detection - skipping the crop screen entirely - and
    // come back winning per this check gets applied immediately via
    // onConfirm, with no crop/review step shown at all. A false result (or
    // no usable auto-fit regions to try in the first place) falls back to
    // today's flow: the crop screen, pre-filled with whatever regions were
    // auto-fit. The same check also applies after a scan from the crop
    // screen: a winning result is applied straight away there too, instead
    // of stopping at the review step. Absent entirely (Calculator's usage),
    // the crop screen always shows and every scan goes to review, unchanged
    // from before this existed.
    autoApply?: (regions: { detections: ReviewDetection[] }[]) => boolean;
    // Given by a caller whose hand has a 食胡 tile (Scoring): its own pick
    // of that tile from a scan - the first region's tile set sideways,
    // say - or null when nothing marks one. The review then shows the pick
    // in amber, lets a long-press move or clear it, and hands the outcome
    // on with onConfirm (see ReviewDetection.winning). Only the first
    // region's tiles can be it: a declared meld never completes a hand.
    winningGuess?: (regions: { detections: ReviewDetection[] }[]) => ReviewDetection | null;
    // A reason, in words, not to apply a scan straight away even though it
    // passes autoApply - or null. "It's a winning hand" proves less than it
    // seems (a wrong reading is often one too), so whatever the scan can't
    // know by itself is put to the user: the review step opens and shows
    // this line. Scoring uses it for a scan that would be joined to melds
    // or bonus tiles already on screen.
    holdForReview?: (regions: { detections: ReviewDetection[] }[]) => string | null;
    // "Does this scan add up?" - when the first detection pass fails it,
    // each region is re-checked (see detectRegions) before anything is
    // shown or applied. Defaults to autoApply (ScoringPanel: is it a legal
    // winning hand?); the Calculator, which has no autoApply, passes its
    // own tile-count check instead.
    recheckUnless?: (regions: { detections: ReviewDetection[] }[]) => boolean;
    // When set, the built-in trigger button isn't rendered - the caller
    // drives scanning via the imperative handle's trigger() instead
    // (still through this same file input/model-prefetch flow), and shows
    // its own button using onBusyChange to reflect scanStatus.
    hideTrigger?: boolean;
    triggerLabel?: string;
    // Fires whenever scanStatus moves in or out of "busy" (cropping or
    // loading), so an external trigger button (hideTrigger) can disable
    // itself for the same span the built-in one would have.
    onBusyChange?: (busy: boolean) => void;
    // Fires whenever scanStatus moves in or out of "idle" entirely -
    // broader than onBusyChange (also true during "review"/"error", not
    // just "cropping"/"loading"). ScoringPanel uses this to keep its Reset
    // button enabled while a scan is in progress even when the hand itself
    // is still empty, since Reset is also this flow's only cancel button
    // once the scan is running (see HandScannerHandle.reset).
    onActiveChange?: (active: boolean) => void;
    // The scan was backed out of before anything was applied: the camera or
    // photo picker closed with no photo, or the crop screen cancelled.
    onAbandon?: () => void;
    // The hand shape to read rows for - the tab's style (absent: HKTW's).
    scanShape?: ScanShape;
  }
>(function HandScanner(
  {
    regionLabels,
    regionIssue,
    onConfirm,
    hideTrigger,
    triggerLabel = "Scan a hand",
    onBusyChange,
    onActiveChange,
    onAbandon,
    autoApply,
    winningGuess,
    holdForReview,
    recheckUnless = autoApply,
    scanShape,
  },
  ref
) {
  const scanShapeRef = useRef(scanShape);
  scanShapeRef.current = scanShape;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const libraryFileInputRef = useRef<HTMLInputElement>(null);
  // The camera / photo picker closing with nothing chosen, where the browser
  // says so with the file input's "cancel" event. (Not page focus coming
  // back: on iOS that comes before the photo does, and would drop it.)
  const onAbandonRef = useRef(onAbandon);
  onAbandonRef.current = onAbandon;
  // The checks as of now, not as of when the scan started - the hand can
  // change while the model downloads (a meld declared meanwhile).
  const autoApplyRef = useRef(autoApply);
  autoApplyRef.current = autoApply;
  const recheckUnlessRef = useRef(recheckUnless);
  recheckUnlessRef.current = recheckUnless;
  const holdForReviewRef = useRef(holdForReview);
  holdForReviewRef.current = holdForReview;
  const pickerOpenRef = useRef(false);
  useEffect(() => {
    const inputs = [fileInputRef.current, libraryFileInputRef.current].filter((el): el is HTMLInputElement => el !== null);
    const abandon = () => {
      if (!pickerOpenRef.current) return;
      pickerOpenRef.current = false;
      onAbandonRef.current?.();
    };
    inputs.forEach((el) => el.addEventListener("cancel", abandon));
    return () => inputs.forEach((el) => el.removeEventListener("cancel", abandon));
  }, []);
  const [scanStatus, setScanStatus] = useState<"idle" | "analyzing" | "cropping" | "loading" | "review" | "auto-applied" | "error">(
    "idle"
  );
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [scanPreview, setScanPreview] = useState<{ regions: ScanReviewRegion[] } | null>(null);
  const [editingDetectionId, setEditingDetectionId] = useState<number | null>(null);
  // The user's say on the 食胡 tile in this review: a detection's id once
  // they've long-pressed one, "none" once they've unmarked it, null while
  // the caller's own guess stands (see winningGuess).
  const [winningChoice, setWinningChoice] = useState<number | "none" | null>(null);
  const nextDetectionId = useRef(0);
  const [cropImage, setCropImage] = useState<HTMLImageElement | null>(null);
  // Row-detection's guess at where the 2 crop regions should start (see
  // handleScanFile), then the regions last scanned (see runScan) - null
  // falls back to defaultCropRegions() untouched, either because detection
  // hasn't run yet, found something other than a clean 2-row split, or
  // failed outright.
  const [autoFitRegions, setAutoFitRegions] = useState<CropRect[] | null>(null);
  // What the fit rests on when it's a guess (see AutoFit.guess) - for the
  // crop screen that first shows that fit.
  const [autoFitGuess, setAutoFitGuess] = useState<AutoFit["guess"]>(null);
  // Bumped by resetScan to invalidate whatever runScan call is currently
  // in flight - its await'd detectTiles call has no way to actually abort
  // (and shouldn't: the model fetch it shares is cached module-wide, see
  // vision.ts's sessionPromise, so aborting would break the *next* scan
  // too), but this stops its result from clobbering the idle state resetScan
  // just set once it does resolve.
  const scanGeneration = useRef(0);
  // Whether onConfirm has fired at least once this scan session (auto or
  // manual) - lets cancelCrop tell "adjusting an already-applied hand"
  // apart from "backing out of a fresh photo that was never applied" (see
  // cancelCrop's own comment).
  const appliedOnceRef = useRef(false);

  const triggerScan = () => {
    // Starts the (large) model download as soon as the user shows intent
    // to scan, rather than after they've picked and cropped a photo - by
    // the time runScan needs it, it's often already downloaded or well
    // underway.
    prefetchModel();
    pickerOpenRef.current = true;
    fileInputRef.current?.click();
  };
  const triggerScanLibrary = () => {
    prefetchModel();
    pickerOpenRef.current = true;
    libraryFileInputRef.current?.click();
  };
  const resetScan = () => {
    scanGeneration.current++;
    appliedOnceRef.current = false;
    setScanStatus("idle");
    setScanError(null);
    setScanProgress(null);
    setScanPreview(null);
    setEditingDetectionId(null);
    setWinningChoice(null);
    setCropImage(null);
    setAutoFitRegions(null);
    setAutoFitGuess(null);
  };
  useImperativeHandle(ref, () => ({ trigger: triggerScan, triggerLibrary: triggerScanLibrary, reset: resetScan }));

  const busy = scanStatus === "cropping" || scanStatus === "loading" || scanStatus === "analyzing";
  useEffect(() => {
    onActiveChange?.(scanStatus !== "idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanStatus]);
  useEffect(() => {
    onBusyChange?.(busy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  // Total real (non-bonus) tiles detected across every region, and the
  // per-region validation errors (if a validator was given) - recomputed
  // live as the user corrects or removes detections.
  const totalRealTiles = useMemo(
    () => (scanPreview ? scanPreview.regions.reduce((n, r) => n + r.detections.filter((d) => d.tile !== null).length, 0) : 0),
    [scanPreview]
  );
  const regionIssues = useMemo(
    () => (scanPreview && regionIssue ? namedRegions(scanPreview.regions).map((r, i) => regionIssue(r.detections, i)) : null),
    [scanPreview, regionIssue]
  );
  const hasBlockingError = regionIssues?.some((issue) => issue?.blocking) ?? false;
  // The detection being corrected, and the region it lies in.
  const editing = useMemo(() => {
    if (editingDetectionId === null || !scanPreview) return null;
    for (const region of scanPreview.regions) {
      const detection = region.detections.find((d) => d.id === editingDetectionId);
      if (detection) return { detection, region };
    }
    return null;
  }, [editingDetectionId, scanPreview]);

  // The tiles the re-check flagged and nobody has looked at yet, in the
  // order the review shows them: regions last-to-first (as rendered below),
  // each as it reads on the photo.
  const flaggedIn = (preview: { regions: ScanReviewRegion[] }): ReviewDetection[] =>
    [...preview.regions].reverse().flatMap((r) => photoOrder(r.detections).filter((d) => d.recovery));
  const flagged = useMemo(() => (scanPreview ? flaggedIn(scanPreview) : []), [scanPreview]);

  // The 食胡 tile as the review stands: the user's choice while that tile
  // is still there (and still a tile), else the caller's guess from the
  // scan as corrected so far. Always one of the first region's tiles.
  const winningId = useMemo(() => {
    if (!winningGuess || !scanPreview || winningChoice === "none") return null;
    const candidates = scanPreview.regions[0]?.detections.filter((d) => d.tile !== null) ?? [];
    if (winningChoice !== null && candidates.some((d) => d.id === winningChoice)) return winningChoice;
    const guess = winningGuess(namedRegions(scanPreview.regions));
    return guess && candidates.some((d) => d.id === guess.id) ? guess.id : null;
  }, [scanPreview, winningChoice, winningGuess]);
  // A long-press (or the picker's own switch): this tile is the 食胡 tile,
  // or - on the one that already is - no tile is.
  const toggleWinning = (id: number) => setWinningChoice(id === winningId ? "none" : id);

  // What the caller wanted seen before this scan goes in (see
  // holdForReview) - shown in the summary for as long as it holds.
  const holdNote = useMemo(
    () => (scanPreview ? (holdForReviewRef.current?.(namedRegions(scanPreview.regions)) ?? null) : null),
    [scanPreview]
  );

  // The first space the review marked as a likely missed tile and nobody
  // has named or dismissed yet - what "A tile may be missing" opens.
  const likelyMiss = useMemo(
    () => (scanPreview ? [...scanPreview.regions].reverse().flatMap((r) => photoOrder(r.detections)).find((d) => d.origin === "gap") : undefined),
    [scanPreview]
  );

  // "Does the scan add up as it stands?" by the caller's own check (Scoring:
  // a legal winning hand) - null when the caller has none (the Calculator).
  // Read through the ref, like the scan itself: the hand around the scan can
  // change while review is open.
  const addsUp = useMemo(
    () => (scanPreview && autoApply ? (autoApplyRef.current?.(namedRegions(scanPreview.regions)) ?? null) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scanPreview, autoApply]
  );

  // For the box being corrected: every tile that, put there, makes the scan
  // add up. One misread (or one missed tile) in an otherwise right hand is
  // the usual case, and the rules then name the tile outright - so it's
  // offered first. Nothing to offer when the scan adds up already, or when
  // the caller has no such check.
  const completingTiles = useMemo(() => {
    const check = autoApplyRef.current;
    if (!editing || !scanPreview || !check || addsUp) return [];
    const withTile = (tile: Tile) =>
      scanPreview.regions.map((r) => ({
        detections: r.detections.flatMap((d) => (d.id === editing.detection.id ? [{ ...d, tile, bonus: null }] : isNamed(d) ? [d] : [])),
      }));
    return allTileKinds().filter((t) => check(withTile(t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, scanPreview, addsUp]);

  // A box added by hand and left without a name is no use to anyone: it's
  // dropped as soon as the picker moves off it.
  const withoutUnnamedManual = (preview: { regions: ScanReviewRegion[] }, keepId: number | null) => ({
    regions: preview.regions.map((region) => ({
      ...region,
      detections: region.detections.filter((d) => d.id === keepId || d.origin !== "manual" || isNamed(d)),
    })),
  });
  // Opens the correction picker on a detection (or closes it, with null).
  const openDetection = (id: number | null) => {
    setScanPreview((prev) => (prev ? withoutUnnamedManual(prev, id) : prev));
    setEditingDetectionId(id);
  };

  // Applies `updater` to the single detection with matching id across
  // whichever region it lives in; a null return removes it (used by
  // "Remove box"), leaving the rest of the preview untouched.
  const updateDetection = (id: number, updater: (d: ReviewDetection) => ReviewDetection | null) => {
    setScanPreview((prev) =>
      prev
        ? {
            regions: prev.regions.map((region) => ({
              ...region,
              detections: region.detections.flatMap((d) => {
                if (d.id !== id) return [d];
                const next = updater(d);
                return next ? [next] : [];
              }),
            })),
          }
        : prev
    );
  };
  // Once a flagged tile has been dealt with, the picker moves straight to
  // the next one still waiting - checking them is then one tap each - and
  // closes after the last. Anything else just closes it.
  const afterHandling = (id: number, wasFlagged: boolean) => {
    const next = wasFlagged ? flagged.find((d) => d.id !== id) : undefined;
    setEditingDetectionId(next ? next.id : null);
  };
  const correctDetection = (detection: ReviewDetection, correction: Correction) => {
    updateDetection(detection.id, (d) => ({
      ...d,
      tile: "tile" in correction ? correction.tile : null,
      bonus: "bonus" in correction ? correction.bonus : null,
      recovery: null, // the user has now looked at it and picked it themselves
      origin: d.origin ? "manual" : undefined, // a named gap is a tile the user added
    }));
    afterHandling(detection.id, detection.recovery !== null);
  };
  // "It's right": a flagged tile kept as it was read.
  const keepDetection = (detection: ReviewDetection) => {
    updateDetection(detection.id, (d) => ({ ...d, recovery: null }));
    afterHandling(detection.id, true);
  };
  const removeDetection = (detection: ReviewDetection) => {
    updateDetection(detection.id, () => null);
    afterHandling(detection.id, detection.recovery !== null);
  };
  // A tile the scan missed, boxed by hand - where the user tapped the
  // photo, or straight after the last tile for the row's own + button -
  // with the picker opened on it to say which tile it is.
  const addDetection = (regionIndex: number, at: { x: number; y: number } | null) => {
    if (!scanPreview) return;
    const region = scanPreview.regions[regionIndex];
    if (!region) return;
    const boxed = region.detections.filter((d) => d.origin !== "gap");
    const id = nextDetectionId.current++;
    const added: ReviewDetection = {
      id,
      tile: null,
      bonus: null,
      originalClassName: "",
      confidence: 0,
      box: at ? boxAt(boxed, at.x, at.y, region.imageWidth, region.imageHeight) : boxAfterLast(boxed, region.imageWidth, region.imageHeight),
      recovery: null,
      origin: "manual",
    };
    setScanPreview((prev) => {
      if (!prev) return prev;
      const kept = withoutUnnamedManual(prev, null);
      return { regions: kept.regions.map((r, i) => (i === regionIndex ? { ...r, detections: [...r.detections, added] } : r)) };
    });
    setEditingDetectionId(id);
  };

  // Review's opening state: a "?" in each tile-sized space the scan left in
  // the hand's own row, when the hand doesn't add up - a missed tile is the
  // likeliest reason, and this is where it would be. Only for the first
  // region (the concealed hand, or the Calculator's one hand): the tiles
  // of a declared row are set apart meld by meld on purpose. And the picker
  // opens on the first tile the re-check flagged, since that's the one
  // question the scan itself is asking.
  const openReview = (regions: ScanReviewRegion[]) => {
    const settled = autoApplyRef.current?.(namedRegions(regions)) ?? recheckUnlessRef.current?.(namedRegions(regions)) ?? true;
    const withGaps = settled
      ? regions
      : regions.map((region, i) =>
          i === 0
            ? {
                ...region,
                detections: [
                  ...region.detections,
                  ...findGaps(region.detections).map(
                    (box): ReviewDetection => ({
                      id: nextDetectionId.current++,
                      tile: null,
                      bonus: null,
                      originalClassName: "",
                      confidence: 0,
                      box,
                      recovery: null,
                      origin: "gap",
                    })
                  ),
                ],
              }
            : region
        );
    const preview = { regions: withGaps };
    setScanPreview(preview);
    setWinningChoice(null);
    setEditingDetectionId(flaggedIn(preview)[0]?.id ?? null);
    setScanStatus("review");
  };

  const handleScanFile = async (e: ChangeEvent<HTMLInputElement>) => {
    pickerOpenRef.current = false;
    setScanShape(scanShapeRef.current);
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file next time
    if (!file) return;
    const myGeneration = scanGeneration.current;
    // A new photo hasn't been applied yet, whatever the last one was -
    // cancelling its crop backs out, rather than landing on the last
    // photo's "applied" banner.
    appliedOnceRef.current = false;
    setAutoFitRegions(null);
    setAutoFitGuess(null);
    setScanError(null);
    try {
      const loaded = await loadImageFile(file);
      if (scanGeneration.current !== myGeneration) return; // reset mid-read - drop the result
      setCropImage(loaded);
      setScanStatus("analyzing");
      // A photo taken with the phone on its side is turned upright first,
      // going by the tiles - see readUpright. From here on that's the photo.
      const { image, read } = await readUpright(loaded);
      if (scanGeneration.current !== myGeneration) return; // reset mid-read - drop the result
      if (image !== loaded) setCropImage(image);
      // Best-effort: run detection on the whole photo to see if it already
      // splits into 2 clear rows (declared melds, concealed hand) worth
      // seeding the crop regions with - never lets a slow/broken model
      // block the crop screen from appearing (see tryAutoFit's own comment).
      const fit = await tryAutoFit(image, read ?? undefined);
      if (scanGeneration.current !== myGeneration) return; // reset mid-analyze - drop the result
      const fitted = fit?.regions ?? null;
      if (fitted) setAutoFitRegions(fitted);
      setAutoFitGuess(fit?.guess ?? null);
      // Fully streamlined path (see autoApply's own doc comment): a caller
      // that wants it (only ScoringPanel does) gets one shot at running the
      // *actual* detection against these same auto-fit regions before the
      // crop screen ever appears - if that comes back a genuinely complete
      // hand, apply it immediately and skip crop+review altogether. No
      // usable auto-fit regions at all means nothing to try this against,
      // so straight to cropping either way. So does a fit that rests on a
      // guess (see AutoFit.guess): both readings of such a row
      // are usually winning hands, scored differently, so "it's a winning
      // hand" says nothing about which is right - the crop screen shows
      // the guess, and the other reading one tap away, before anything is
      // applied.
      if (fitted && autoApply && !fit?.guess) {
        await tryAutoScanAndApply(image, fitted, myGeneration);
      } else {
        setScanStatus("cropping");
      }
    } catch (err) {
      if (scanGeneration.current !== myGeneration) return;
      setScanError(err instanceof Error ? err.message : "Could not read that image");
      setScanStatus("error");
    }
  };

  // Shared detection core for both runScan (user-confirmed crop) and
  // tryAutoScanAndApply (the streamlined path) - each region (1 or 2) is
  // cropped from the photo, letterboxed and detected independently. The
  // (cached) model session is only fetched/initialized once regardless of
  // region count. Throws on failure; callers decide what that means (an
  // "error" state for the former, a silent fall-back to cropping for the
  // latter).
  //
  // If the first pass fails recheckUnless (not a legal winning hand, a tile
  // count the Calculator can't use), every region is re-checked before
  // returning: a tile sitting close to the model's confidence cutoff can
  // flip between found and missed on crop changes as small as nudging the
  // box by hand, so recheckRegion re-runs detection on a few variations of
  // each region and merges them by vote. Tiles the re-check added or
  // renamed carry a `recovery` flag, drawn dashed wherever review is shown.
  // A streamlined scan (see tryAutoScanAndApply) that comes back a legal
  // winning hand is still applied straight away either way, re-checked
  // tiles or not.
  const detectRegions = async (
    image: HTMLImageElement,
    rects: CropRect[],
    onProgress: (p: ScanProgress) => void
  ): Promise<ScanReviewRegion[]> => {
    const firstPass: { rect: CropRect; crop: HTMLCanvasElement; box: Letterbox; detections: RecheckedDetection[] }[] = [];
    const start = performance.now();
    for (const rect of rects) {
      const crop = cropRegion(image, rect);
      const box = letterbox(crop);
      const { detections } = await detectTiles(box, onProgress);
      firstPass.push({ rect, crop, box, detections: detections.map((d) => ({ ...d, recovery: null })) });
    }
    // For the developer sheet's Scan section: what the model saw and found.
    const ms = performance.now() - start;
    recordTiming("Scan · detect", ms);
    setDebug({ lastScan: { at: Date.now(), ms, regions: firstPass.map(({ box, detections }) => ({ canvas: box.canvas, detections })) } });
    const regions = firstPass.map(({ crop, detections }) => toReviewRegion(crop, detections));
    const addsUp = recheckUnlessRef.current;
    if (!addsUp || addsUp(regions)) return regions;

    const merged: RecheckedDetection[][] = [];
    for (const { rect, detections } of firstPass) merged.push(await recheckRegion(image, rect, detections, onProgress));
    return firstPass.map(({ crop }, i) => toReviewRegion(crop, merged[i]));
  };

  // Builds one region's review state from its crop of the photo and its
  // detections. letterbox() centers the (scaled-down) source inside an
  // IMG_SIZE square, padding the rest gray - the model needs that square,
  // but the review has no use for the padding, nor for the model's low
  // resolution: a hand is a strip, so a tile is some 35px wide in that
  // square, too few to check a tile's face against (see CorrectionPanel's
  // close-up). So the review image is drawn from the crop itself, at up to
  // REVIEW_IMAGE_SIDE on its longer side, and each detection's box is moved
  // from the square into that image's own pixels (the same centering math
  // letterbox itself used, run in reverse, then scaled up). Everything
  // downstream (the <img>, DetectionOverlay's viewBox, the left-to-right
  // sort in ScoringPanel) works against that one coordinate space.
  const toReviewRegion = (source: HTMLCanvasElement, detections: RecheckedDetection[]): ScanReviewRegion => {
    const scale = Math.min(IMG_SIZE / source.width, IMG_SIZE / source.height);
    const contentW = Math.round(source.width * scale);
    const contentH = Math.round(source.height * scale);
    const padX = (IMG_SIZE - contentW) / 2;
    const padY = (IMG_SIZE - contentH) / 2;
    const shown = Math.min(1, REVIEW_IMAGE_SIDE / Math.max(source.width, source.height));
    const displayCanvas = document.createElement("canvas");
    displayCanvas.width = Math.max(1, Math.round(source.width * shown));
    displayCanvas.height = Math.max(1, Math.round(source.height * shown));
    displayCanvas.getContext("2d")!.drawImage(source, 0, 0, displayCanvas.width, displayCanvas.height);
    const kx = displayCanvas.width / contentW;
    const ky = displayCanvas.height / contentH;
    return {
      imageUrl: displayCanvas.toDataURL("image/jpeg", 0.9),
      imageWidth: displayCanvas.width,
      imageHeight: displayCanvas.height,
      detections: detections.map((d) => ({
        id: nextDetectionId.current++,
        tile: d.tile,
        bonus: d.tile ? null : classToBonusTile(d.className),
        originalClassName: d.className,
        confidence: d.confidence,
        box: [(d.box[0] - padX) * kx, (d.box[1] - padY) * ky, (d.box[2] - padX) * kx, (d.box[3] - padY) * ky],
        recovery: d.recovery,
      })),
    };
  };

  // Whether a finished scan goes straight in, with no review. It has to
  // add up by the caller's check - and nothing in it may be a guess: no
  // tile the re-check had to add or rename (a misread that still makes a
  // legal hand is exactly what a second look turns up), and nothing the
  // caller wants seen first (see holdForReview).
  const appliesStraightAway = (regions: ScanReviewRegion[]): boolean => {
    const plain = regions.map((r) => ({ detections: r.detections }));
    if (!autoApplyRef.current?.(plain)) return false;
    if (regions.some((r) => r.detections.some((d) => d.recovery))) return false;
    return !holdForReviewRef.current?.(plain);
  };

  const runScan = async (image: HTMLImageElement, rects: CropRect[]) => {
    setScanShape(scanShapeRef.current);
    const myGeneration = scanGeneration.current;
    // "Select region"/"Adjust" reopen the crop screen as it was left - the
    // photo turned the way the user turned it, the boxes where they put them.
    setCropImage(image);
    setAutoFitRegions(rects);
    setAutoFitGuess(null); // the boxes are the user's now, guess or not
    setScanStatus("loading");
    setScanError(null);
    setScanProgress({ phase: "downloading-model", loaded: 0, total: null });
    try {
      const regions = await detectRegions(image, rects, (p) => {
        if (scanGeneration.current === myGeneration) setScanProgress(p);
      });
      if (scanGeneration.current !== myGeneration) return; // reset mid-scan - drop the result
      // Same rule as the streamlined path (see tryAutoScanAndApply): a
      // caller with autoApply (ScoringPanel) gets a legal winning hand
      // applied straight away - re-checked tiles or not - with no "Use
      // this hand" review step. Anything else (not winning, or no
      // autoApply at all - the Calculator) goes to review as before.
      const plain = regions.map((r) => ({ detections: r.detections }));
      if (appliesStraightAway(regions)) {
        onConfirm(plain);
        appliedOnceRef.current = true;
        setScanStatus("auto-applied");
      } else {
        openReview(regions);
      }
    } catch (err) {
      if (scanGeneration.current !== myGeneration) return;
      setScanError(err instanceof Error ? err.message : "Could not scan that photo");
      setScanStatus("error");
    } finally {
      // cropImage deliberately survives past this point (unlike scanProgress) -
      // confirming out of review can still land back on "Adjust" (see
      // confirmScan), which re-enters cropping and needs the original image
      // again. Only resetScan (a genuine end to this scan session) clears it.
      if (scanGeneration.current === myGeneration) setScanProgress(null);
    }
  };

  // The streamlined path handleScanFile falls into when a caller opted in
  // via autoApply and auto-fit found usable regions: runs detection against
  // those regions with no crop screen shown at all, and either applies the
  // result immediately (autoApply says it's a genuinely complete hand) or
  // falls back to cropping - silently, on a non-winning result *or* any
  // detection failure alike, per the "just fall back to region selection"
  // spec this was built to (an error here isn't yet something the user
  // asked to see - they haven't even confirmed a crop).
  const tryAutoScanAndApply = async (image: HTMLImageElement, fitted: CropRect[], myGeneration: number) => {
    setScanStatus("loading");
    setScanProgress({ phase: "downloading-model", loaded: 0, total: null });
    try {
      const regions = await detectRegions(image, fitted, (p) => {
        if (scanGeneration.current === myGeneration) setScanProgress(p);
      });
      if (scanGeneration.current !== myGeneration) return;
      const plain = regions.map((r) => ({ detections: r.detections }));
      if (appliesStraightAway(regions)) {
        onConfirm(plain);
        appliedOnceRef.current = true;
        setScanStatus("auto-applied");
      } else if (autoApplyRef.current?.(plain)) {
        // It adds up, but something about it is the user's call (see
        // appliesStraightAway) - the read is done, so straight to review.
        setAutoFitRegions(fitted);
        openReview(regions);
      } else {
        setScanStatus("cropping"); // keeps cropImage/autoFitRegions - the crop screen needs both
      }
    } catch {
      if (scanGeneration.current !== myGeneration) return;
      setScanStatus("cropping");
    } finally {
      if (scanGeneration.current === myGeneration) setScanProgress(null);
    }
  };

  // Backing out of cropping lands on the banner instead of idle if this
  // session already applied a hand at least once (i.e. cropping was
  // re-entered via the banner's own "Adjust", not a fresh photo pick) - the
  // hand is still applied either way, so losing the only way back to
  // "Adjust" here would be a dead end for someone who just wanted to back
  // out of the re-crop attempt itself, not undo the apply.
  const cancelCrop = () => {
    if (appliedOnceRef.current) {
      setScanStatus("auto-applied");
    } else {
      setCropImage(null);
      setScanStatus("idle");
      onAbandon?.();
    }
  };

  const scanStatusLabel = (p: ScanProgress | null): string => {
    if (!p) return "Scanning…";
    if (p.phase === "downloading-model") return "Downloading model…";
    if (p.phase === "initializing") return "Preparing detector…";
    if (p.phase === "rechecking") return "Double-checking tiles…";
    return "Detecting tiles…";
  };

  // Byte-level detail shown alongside the progress bar, e.g. "3.2 / 11.5 MB
  // (28%)" once the server has told us the total size, or just "3.2 MB
  // downloaded" before that (content-length is missing on some dev servers,
  // though GitHub Pages always sends it).
  const scanProgressDetail = (p: ScanProgress | null): string | null => {
    if (p?.phase !== "downloading-model") return null;
    if (p.total) {
      const pct = Math.round((p.loaded / p.total) * 100);
      return `${formatMB(p.loaded)} / ${formatMB(p.total)} MB (${pct}%)`;
    }
    return `${formatMB(p.loaded)} MB downloaded`;
  };

  const confirmScan = () => {
    if (!scanPreview) return;
    // With a 食胡 tile in play, every tile of the first region says whether
    // it's the one (see ReviewDetection.winning) - "none of them" included.
    const reviewed = namedRegions(scanPreview.regions);
    onConfirm(
      winningGuess
        ? reviewed.map((r, i) => (i === 0 ? { detections: r.detections.map((d) => ({ ...d, winning: d.id === winningId })) } : r))
        : reviewed
    );
    // A caller that opted into the streamlined path (autoApply given) also
    // gets its "Adjust" banner here, not just after an automatic apply - so
    // confirming out of a manually-reviewed scan still leaves an easy way
    // back to cropping if the user changes their mind, rather than a
    // one-way door. Calculator's plain scan-to-notation flow (no autoApply)
    // keeps going straight to idle, unchanged.
    if (autoApply) appliedOnceRef.current = true;
    setScanStatus(autoApply ? "auto-applied" : "idle");
    setScanPreview(null);
    setEditingDetectionId(null);
    setWinningChoice(null);
  };
  // Review's own "back" action - one step to region selection, not all the
  // way out (the crop screen still has its own real Cancel for that,
  // landing on the banner or idle per cancelCrop's own appliedOnceRef
  // check). cropImage/autoFitRegions both survive past review (see
  // runScan's own comment) specifically so this has something to reopen.
  const backToRegionSelection = () => {
    setScanStatus("cropping");
    setScanPreview(null);
    setScanError(null);
    setEditingDetectionId(null);
    setWinningChoice(null);
  };

  // With hideTrigger (an external button drives this instead - see the
  // Scoring tab's own Scan button), .scan-input renders nothing visible at
  // all while idle - just the always-present hidden file input. Its
  // divider/spacing styling still applied unconditionally, though, leaving
  // a bare horizontal rule floating in a chunk of empty margin+padding
  // above whatever comes next. Drop that styling in exactly this "nothing
  // to show" case so the section that follows just gets the normal single
  // gap.
  const scanInputEmpty = hideTrigger && scanStatus !== "analyzing" && scanStatus !== "loading" && scanStatus !== "error";

  return (
    <>
      <div className={`scan-input${scanInputEmpty ? " empty" : ""}`}>
        {/* capture="environment" skips straight to the rear camera on
            mobile instead of the OS's Photo Library/Camera/Browse action
            sheet - a tap saved on the common case of scanning a hand right
            in front of you. That camera sheet is camera-only on iOS Safari
            though, with no way back to an existing photo from inside it -
            libraryFileInputRef (no capture) is the escape hatch for someone
            who already has the photo taken, wired to its own trigger below.
            Desktop browsers ignore capture entirely either way. */}
        <input ref={fileInputRef} type="file" accept="image/*" capture="environment" onChange={handleScanFile} style={{ display: "none" }} />
        <input ref={libraryFileInputRef} type="file" accept="image/*" onChange={handleScanFile} style={{ display: "none" }} />
        {!hideTrigger && (
          <span className="scan-trigger-group">
            <button type="button" className="icon-label-button" onClick={triggerScan} disabled={busy}>
              <ToolbarIcon kind="camera" />
              {scanStatus === "loading" ? scanStatusLabel(scanProgress) : scanStatus === "analyzing" ? "Analyzing layout…" : triggerLabel}
            </button>
            {scanStatus !== "loading" && scanStatus !== "analyzing" && (
              <button
                type="button"
                onClick={triggerScanLibrary}
                disabled={busy}
                title="Choose an existing photo instead of the camera"
                className="icon-label-button"
              >
                <ToolbarIcon kind="photos" />
                Photos
              </button>
            )}
          </span>
        )}
        {scanStatus === "analyzing" && (
          <div className="scan-progress">
            <div className="scan-progress-track" role="progressbar" aria-label="Analyzing photo layout…" aria-valuemin={0} aria-valuemax={100}>
              <div className="scan-progress-fill indeterminate" />
            </div>
          </div>
        )}
        {scanStatus === "loading" && (
          <div className="scan-progress">
            <div
              className="scan-progress-track"
              role="progressbar"
              aria-label={scanStatusLabel(scanProgress)}
              aria-valuenow={
                scanProgress?.phase === "downloading-model" && scanProgress.total
                  ? Math.round((scanProgress.loaded / scanProgress.total) * 100)
                  : undefined
              }
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={
                  scanProgress?.phase === "downloading-model" && scanProgress.total
                    ? "scan-progress-fill"
                    : "scan-progress-fill indeterminate"
                }
                style={
                  scanProgress?.phase === "downloading-model" && scanProgress.total
                    ? { width: `${Math.round((scanProgress.loaded / scanProgress.total) * 100)}%` }
                    : undefined
                }
              />
            </div>
            {scanProgressDetail(scanProgress) && <span className="scan-progress-detail">{scanProgressDetail(scanProgress)}</span>}
          </div>
        )}
        {scanStatus === "error" && scanError && <span className="error">{scanError}</span>}
      </div>

      {scanStatus === "cropping" && cropImage && (
        <CropOverlay
          image={cropImage}
          initialRegions={autoFitRegions ?? defaultCropRegions()}
          fitGuess={autoFitGuess}
          regionLabels={regionLabels}
          onConfirm={runScan}
          onCancel={cancelCrop}
        />
      )}

      {/* Shown once a scan has applied a hand - automatically (autoApply's
          streamlined path) or after a manual review confirm (see
          confirmScan) alike, so there's always a way back to "change your
          mind" rather than a one-way door either way. Deliberately
          persistent (no dismiss control) - it only goes away via Adjust
          (which itself returns to this same banner on Cancel - see
          cancelCrop) or a real Reset/new scan, never just "hide this and
          forget a scan produced the current hand." "Adjust" re-enters
          region selection (cropImage/autoFitRegions both survive past a
          successful apply - see runScan/tryAutoScanAndApply's own
          comments - specifically so this can reopen it) rather than tile
          correction: the far more common adjustment is "the crop missed
          part of the hand," not "one tile's prediction was wrong." */}
      {scanStatus === "auto-applied" && (
        <div className="scan-auto-banner">
          <span>✅ Hand applied from scan</span>
          <div className="scan-auto-banner-actions">
            <button type="button" onClick={() => setScanStatus("cropping")}>
              Adjust
            </button>
          </div>
        </div>
      )}

      {scanStatus === "review" && scanPreview && (
        <div className="scan-review">
          <div className="scan-review-images">
            {/* Displayed last-to-first (Declared before Concealed, for the
                Scoring tab's 2-region case) - purely a display-order choice,
                region indices/labels/regionIssues below are still keyed by
                their real index (0 = Concealed, 1 = Declared), untouched
                everywhere else (applyScannedRegions, declaredRegionIssue,
                the crop step itself). */}
            {[...scanPreview.regions.entries()].reverse().map(([i, region]) => (
              <div className="scan-review-region" key={i}>
                {regionLabels && <div className="scan-review-region-title">{regionLabels[i]}</div>}
                <div className="scan-review-region-image">
                  <img
                    src={region.imageUrl}
                    alt={
                      regionLabels
                        ? `Scanned ${regionLabels[i]} region with detected tiles boxed`
                        : scanPreview.regions.length > 1
                          ? `Scanned hand region ${i + 1} with detected tiles boxed`
                          : "Scanned hand with detected tiles boxed"
                    }
                  />
                  <DetectionOverlay
                    detections={region.detections}
                    editingId={editingDetectionId}
                    winningId={winningId}
                    onSelect={openDetection}
                    onAddAt={(x, y) => addDetection(i, { x, y })}
                    imageWidth={region.imageWidth}
                    imageHeight={region.imageHeight}
                  />
                </div>
                <ScanReadRow
                  detections={region.detections}
                  editingId={editingDetectionId}
                  winningId={winningId}
                  onSelect={openDetection}
                  onToggleWinning={winningGuess && i === 0 ? toggleWinning : undefined}
                  onAdd={() => addDetection(i, null)}
                />
              </div>
            ))}
          </div>

          {editing && (
            <CorrectionPanel
              // A fresh panel per tile: the close-up and the picker's
              // promoted row both belong to the one being corrected.
              key={editing.detection.id}
              detection={editing.detection}
              region={editing.region}
              completing={completingTiles}
              winning={
                winningGuess && editing.detection.tile && editing.region === scanPreview.regions[0]
                  ? { is: editing.detection.id === winningId, onToggle: () => toggleWinning(editing.detection.id) }
                  : undefined
              }
              onPick={(correction) => correctDetection(editing.detection, correction)}
              onKeep={editing.detection.recovery && isNamed(editing.detection) ? () => keepDetection(editing.detection) : undefined}
              onRemove={() => removeDetection(editing.detection)}
              onCancel={() => openDetection(null)}
            />
          )}

          <div className="scan-review-summary">
            <div className="scan-review-info">
              {regionLabels ? (
                [...scanPreview.regions.entries()].reverse().map(([i, region]) => {
                  const tileCount = region.detections.filter((d) => d.tile !== null).length;
                  const bonusCount = region.detections.filter((d) => d.tile === null && d.bonus !== null).length;
                  return (
                    <span key={i} className="scan-review-region-count">
                      <strong>{regionLabels[i]}:</strong> {tileCount} tile{tileCount === 1 ? "" : "s"}
                      {bonusCount > 0 && ` (+${bonusCount} flower/season)`}
                      {regionIssues?.[i] && (
                        <span className={regionIssues[i]!.blocking ? "error" : "warning"}> — {regionIssues[i]!.message}</span>
                      )}
                    </span>
                  );
                })
              ) : (
                <span>
                  {totalRealTiles} tile{totalRealTiles === 1 ? "" : "s"} detected
                  {scanPreview.regions.reduce((n, r) => n + r.detections.filter((d) => d.tile === null && d.bonus !== null).length, 0) > 0 &&
                    ` (+${scanPreview.regions.reduce((n, r) => n + r.detections.filter((d) => d.tile === null && d.bonus !== null).length, 0)} flower/season tile(s) ignored)`}
                </span>
              )}
              {/* What the scan is asking, most pressing first: tiles it
                  wasn't sure of, then whether the hand adds up. */}
              {flagged.length > 0 ? (
                <button type="button" className="scan-review-check" onClick={() => openDetection(flagged[0].id)}>
                  Check {flagged.length} tile{flagged.length === 1 ? "" : "s"}
                  <span className="scan-review-check-note"> - the scan wasn't sure of {flagged.length === 1 ? "it" : "them"}</span>
                </button>
              ) : addsUp ? (
                <span className="scan-review-status ok">✓ A winning hand</span>
              ) : likelyMiss ? (
                <button type="button" className="scan-review-check" onClick={() => openDetection(likelyMiss.id)}>
                  A tile may be missing
                  <span className="scan-review-check-note"> - there's room for one at the ?</span>
                </button>
              ) : addsUp === false && totalRealTiles > 0 ? (
                <span className="scan-review-status">Not a winning hand yet</span>
              ) : null}
              <span className="scan-review-hint">
                Tap a tile to correct it. Tap the photo, or +, where one was missed
                {scanPreview.regions.some((r) => r.detections.some((d) => d.origin === "gap")) && " - ? marks a likely spot"}.
              </span>
              {holdNote && <span className="scan-review-hint held">{holdNote}</span>}
              {winningGuess && (
                <span className="scan-review-hint">
                  {winningId === null ? "Long-press the 食胡 tile to mark it." : "Amber is the 食胡 tile - long-press another to move it."}
                </span>
              )}
            </div>
            <div className="scan-review-actions">
              <button type="button" onClick={backToRegionSelection}>
                Select region
              </button>
              <button type="button" onClick={confirmScan} disabled={totalRealTiles === 0 || hasBlockingError}>
                Use this hand
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});

function Calculator({
  initialHand,
  initialStyle,
  onInitialHandLoaded,
  style = DEFAULT_STYLE,
  styleRules,
}: {
  initialHand?: string | null;
  // The style a share link's hand was read in, when not this one (and not shown here).
  initialStyle?: MjStyle | null;
  onInitialHandLoaded?: () => void;
  // The tools' style: its full hand caps the tiles (HK: 14), and at its
  // own sizes its engine finds the waits (HK's 13-tile 十三么).
  style?: MjStyle;
  styleRules?: unknown;
}) {
  const engine = engineFor(style);
  const COMPLETE_SIZE = engine.shape.completeSize;
  const rules = styleRules ?? engine.defaultRules;
  // The style's own waits / shanten at its hand's size; the shared ones below it.
  const styleSized = (size: number) => !engine.builtIn && size === engine.shape.melds * 3 + 1;
  // The style's hand shape for the discard choices (HK's 十三么 / 七對子);
  // HKTW's own, none.
  const handShape = useMemo(() => styleHandShape(engine, rules), [engine, rules]);
  const scanShape = useMemo(() => scanShapeOf(engine, rules), [engine, rules]);
  // What the shanten counts: HKTW's own shapes, or the style's (JP: 七對子 and 國士; HK:
  // 十三么, and 七對子 if played).
  const shantenTitle = engine.builtIn
    ? "Shanten: minimum discard+draw exchanges from tenpai. Covers the standard shape, Eight Pairs, and Sixteen Unrelated Tiles; doesn't yet account for jokers or Thirteen Orphans."
    : `Shanten: minimum discard+draw exchanges from tenpai. Covers the standard shape, ${
        engine.play(engine.rulesOf(rules)).riichiRules ? "七對子 and 國士無雙" : (rules as { sevenPairs?: boolean }).sevenPairs ? "七對子 and 十三么" : "and 十三么"
      }.`;
  // `hand` always holds tiles in true input order - Sort never mutates it,
  // it only changes how `displayHand` (below) is derived for rendering/text.
  const [hand, setHand] = useState<HandTile[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState(true);
  // Mirrors `sortMode` for toggleSortMode's own read-then-write, same reason
  // as handRef: a double-tap on Sort fast enough that both taps read the
  // state closure from before either committed would compute the same
  // `next` twice, so the second setSortMode(next) is a no-op (same value)
  // and silently drops what should have been a toggle back.
  const sortModeRef = useRef(true);
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>("off");
  const lastBreakdownOrder = useRef<BreakdownOrder>("on");
  const nextId = useRef(0);
  const withIds = (tiles: Tile[]): HandTile[] => tiles.map((t) => ({ ...t, id: nextId.current++ }));
  const forDisplay = (tiles: HandTile[], sorted: boolean) => (sorted ? (sortTiles(tiles) as HandTile[]) : tiles);

  const displayHand = useMemo(() => forDisplay(hand, sortMode), [hand, sortMode]);

  // Mirrors `hand`, but updated synchronously (unlike the state, which only
  // reflects reality once React commits a render). Tapping tiles fast enough
  // that two taps land before a render commits between them would otherwise
  // have both addTile calls read the SAME stale `hand` from their closures
  // and each build their "next hand" from it independently - the second call
  // clobbering the first, which is what caused rapid taps to drop or
  // duplicate tiles. Handlers read/write this ref instead so each one always
  // builds on the one immediately before it, no matter how fast they fire.
  const handRef = useRef<HandTile[]>([]);

  const commitHand = (tiles: HandTile[]) => {
    handRef.current = tiles;
    setHand(tiles);
    setText(formatHand(forDisplay(tiles, sortMode)));
    setError(null);
  };

  const addTile = (tile: Tile) => {
    if (handRef.current.length >= COMPLETE_SIZE) return;
    // Mirrors the picker button's own disabled condition (tileCount(hand, t)
    // >= 4), but checked against handRef instead of the hand state - taps
    // fast enough to land before a render commits would otherwise see a
    // stale (still-enabled) button and add a 5th+ copy of the same tile.
    // Jokers aren't capped (see parseHand), so skip the check for those.
    if (tile.suit !== "j" && tileCount(handRef.current, tile) >= 4) return;
    commitHand([...handRef.current, ...withIds([tile])]);
  };

  // (JP and HK have no jokers - one in, the tab would drop the style's
  // engine for HKTW's joker search.)
  const noJokersHere = (tiles: Tile[]): string | null =>
    !engine.builtIn && tiles.some((t) => t.suit === "j") ? `${engine.label.name} has no jokers` : null;

  const onTextChange = (value: string) => {
    setText(value);
    try {
      const parsed = withIds(parseHand(value));
      const joker = noJokersHere(parsed);
      if (joker) {
        setError(joker);
        return;
      }
      // (A style's own hand size: 14 tiles at most in JP and HK.)
      if (parsed.length > COMPLETE_SIZE) {
        setError(`A ${engine.label.name} hand has at most ${COMPLETE_SIZE} tiles`);
        return;
      }
      handRef.current = parsed;
      setHand(parsed);
      setError(null);
    } catch (e) {
      setError(e instanceof ParseError ? e.message : "Could not parse hand");
    }
  };

  const toggleSortMode = () => {
    const next = !sortModeRef.current;
    sortModeRef.current = next;
    setSortMode(next);
    setText(formatHand(forDisplay(handRef.current, next)));
  };
  const handleReset = () => commitHand([]);
  // ⌫ held: clears the hand, offering it back for a few seconds (withdrawn
  // once tiles go in again).
  const undoToast = useUndoToast();
  const clearHandWithUndo = () => {
    const tiles = handRef.current;
    handleReset();
    undoToast.show("Cleared 手牌", () => commitHand(tiles));
  };
  useEffect(() => {
    if (undoToast.offered && hand.length > 0) undoToast.dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hand.length]);
  // The hand being entered, kept when the tab's left and back on return (a
  // hand from a link takes its place: see initialHand).
  useEffect(() => {
    const kept = waitsDrafts.get(style);
    waitsDrafts.delete(style);
    draftsDropped = false;
    if (kept?.length && !initialHand) {
      nextId.current = Math.max(nextId.current, ...kept.map((t) => t.id + 1));
      commitHand(kept);
    }
    return () => {
      if (!draftsDropped) waitsDrafts.set(style, handRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Long-press the hand box to be asked whether to clear it.
  const handClear = useBoxClear("手牌", hand.length === 0, handleReset);
  const removeTile = (id: number) => commitHand(handRef.current.filter((t) => t.id !== id));
  // ⌫: the last tile in (the hand keeps the order they came in - typed
  // ones, the order typed).
  const takeBackLast = () => {
    const last = handRef.current.at(-1);
    if (last) removeTile(last.id);
  };

  const canCalculate = isCheckpointSize(hand.length);
  const upcoming = nextCheckpoint(hand.length);
  const hasJokers = useMemo(() => hand.some((t) => t.suit === "j"), [hand]);
  const outcome = useMemo(
    () =>
      canCalculate && hand.length > 0
        ? timed("Calculator · waits", () =>
            styleSized(hand.length) && !hasJokers
              ? ({ overflowed: false, results: engine.waits(hand, meldsForSize(hand.length), rules).map((wait: Tile) => ({ wait, jokers: [] })) } as ReturnType<typeof getWaitsWithJokers>)
              : getWaitsWithJokers(hand, meldsForSize(hand.length))
          )
        : null,
    [hand, canCalculate]
  );
  const shantenValue = useMemo(
    () =>
      canCalculate && hand.length > 0 && !hasJokers
        ? styleSized(hand.length)
          ? engine.shanten(hand, meldsForSize(hand.length), rules)
          : shanten(hand, meldsForSize(hand.length))
        : null,
    [hand, canCalculate, hasJokers]
  );
  const notTenpaiCheckpoint =
    !hasJokers && canCalculate && hand.length > 0 && outcome !== null && !outcome.overflowed && outcome.results.length === 0;
  const discardEfficiency = useMemo(
    () => (notTenpaiCheckpoint ? timed("Calculator · discards", () => analyzeDiscardEfficiency(hand, meldsForSize(hand.length), handShape)) : null),
    [notTenpaiCheckpoint, hand, handShape]
  );
  const atCompleteCheckpoint = isCompleteCheckpointSize(hand.length);
  const discardChoices = useMemo(
    () =>
      !hasJokers && atCompleteCheckpoint
        ? timed("Calculator · discards", () => analyzeDiscardChoices(hand, meldsForCompleteSize(hand.length), [], undefined, handShape))
        : null,
    [hasJokers, atCompleteCheckpoint, hand, handShape]
  );
  const nonJokerHand = useMemo(() => hand.filter((t) => t.suit !== "j"), [hand]);
  const remainingCounts = useMemo(() => {
    if (outcome === null || outcome.overflowed) return null;
    const byKey = new Map<string, number>();
    for (const r of outcome.results) byKey.set(tileLabel(r.wait), 4 - tileCount(nonJokerHand, r.wait));
    return byKey;
  }, [outcome, nonJokerHand]);
  const totalRemaining = useMemo(
    () => (remainingCounts ? Array.from(remainingCounts.values()).reduce((a, b) => a + b, 0) : null),
    [remainingCounts]
  );

  const handScannerRef = useRef<HandScannerHandle>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [pickerCollapsed, setPickerCollapsed] = useState(false);
  // A wrapping hand grows the card over the 選牌 header, not the picker
  // down - same as Scoring's (see useCardOverlap).
  const waitsCardRef = useRef<HTMLDivElement>(null);
  const waitsPickerRef = useRef<HTMLDivElement>(null);
  useCardOverlap(waitsCardRef, () => waitsPickerRef.current?.firstElementChild, pickerCollapsed);

  // A share link opened on the Calculator (?calc=…) loads its hand once.
  useEffect(() => {
    if (!initialHand) return;
    try {
      const tiles = parseHand(initialHand);
      if (noJokersHere(tiles)) setError(`This link's hand has jokers - ${noJokersHere(tiles)}`);
      else if (tiles.length <= COMPLETE_SIZE) {
        commitHand(withIds(tiles));
        if (initialStyle && initialStyle !== style) setError(`Shared from ${STYLE_LABEL[initialStyle].name} - read here as ${engine.label.name}, so its waits can differ`);
      } else setError(`This link's hand has ${tiles.length} tiles - a ${engine.label.name} hand has at most ${COMPLETE_SIZE}`);
    } catch {
      setError("Could not read this link's hand");
    }
    onInitialHandLoaded?.();
    // Only the hand the tab opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The hand as notation (sorted, so the same tiles always read the same) and
  // a one-line summary of what was found - for share links and Recent.
  const notation = useMemo(() => formatHand(sortTiles(hand)), [hand]);
  const summary: string | null =
    discardChoices?.alreadyComplete
      ? "winning hand"
      : outcome !== null && !outcome.overflowed && outcome.results.length > 0
        ? isUniversalWait(outcome.results.length, hand)
          ? "any tile wins"
          : `${outcome.results.length} wait${outcome.results.length === 1 ? "" : "s"}`
        : shantenValue !== null && (discardEfficiency !== null || discardChoices !== null)
          ? `shanten ${shantenValue}`
          : null;
  // The share icon rides in the first result caption (waits, discards, or
  // a winning hand) - the 選牌 header has no room left on a phone.
  const shareControl =
    summary !== null ? (
      <ShareButton url={() => calcShareUrl(notation, style)} text={`A hand's waits on MJWaits: ${summary}`} className="section-share" />
    ) : null;

  // Recent: hands the Calculator analysed, newest first; building a hand up
  // tile by tile (or trimming it) keeps updating one entry (withRecentCalc).
  const [recentCalc, setRecentCalc] = useState<RecentCalcHand[]>(loadRecentCalc);
  const [recentCollapsed, setRecentCollapsed] = useState(false);
  useEffect(() => {
    if (summary === null) return;
    setRecentCalc((prev) => {
      const next = withRecentCalc(prev, { hand: notation, summary, at: Date.now(), ...(style !== DEFAULT_STYLE ? { style } : {}) });
      if (next !== prev) saveRecentCalc(next);
      return next;
    });
  }, [notation, summary]);
  const loadRecentCalcHand = (r: RecentCalcHand) => {
    // (The list is every style's: a 16-tile HKTW hand won't go in a 14-tile one.)
    const tiles = parseHand(r.hand);
    if (tiles.length > COMPLETE_SIZE) {
      setError(`That hand has ${tiles.length} tiles - a ${engine.label.name} hand has at most ${COMPLETE_SIZE}`);
      window.scrollTo(0, 0);
      return;
    }
    const joker = noJokersHere(tiles);
    if (joker) {
      setError(`That hand has jokers - ${joker}`);
      window.scrollTo(0, 0);
      return;
    }
    commitHand(withIds(tiles));
    // (Read here in this style: its summary was the other's.)
    if ((r.style ?? DEFAULT_STYLE) !== style) setError(`Saved in ${STYLE_LABEL[r.style ?? DEFAULT_STYLE].name} - read here as ${engine.label.name}, so its waits can differ`);
    window.scrollTo(0, 0);
  };

  // Breakdown on/off, plus its ↔ order toggle while on - shown in the caption
  // of whichever result it changes (the waits, or a complete hand).
  const breakdownToggles = (
    <span className="section-head-actions">
      {breakdownMode !== "off" && (
        <button
          type="button"
          className={`region-toggle${breakdownMode === "sorted" ? " toggle-on" : ""}`}
          onClick={() =>
            setBreakdownMode((m) => {
              const next: BreakdownOrder = m === "sorted" ? "on" : "sorted";
              lastBreakdownOrder.current = next;
              return next;
            })
          }
          aria-pressed={breakdownMode === "sorted"}
          title={BREAKDOWN_ORDER_TITLE[breakdownMode as BreakdownOrder]}
        >
          ↔
        </button>
      )}
      <button
        type="button"
        className={`region-toggle${breakdownMode !== "off" ? " toggle-on" : ""}`}
        onClick={() => setBreakdownMode((m) => (m === "off" ? lastBreakdownOrder.current : "off"))}
        aria-pressed={breakdownMode !== "off"}
        title={
          breakdownMode !== "off"
            ? "Breakdown: on — shows the meld/pair split for each wait"
            : "Breakdown: off — shows just the waiting tiles"
        }
      >
        Breakdown
      </button>
      {shareControl}
    </span>
  );

  // One picker tile, shared by the Classic rows and the Numpad keypad.
  const [pickerLayout, setPickerLayout] = usePickerLayout();
  const renderPickerTile = (t: Tile): ReactNode => (
    <TileButton
      key={tileLabel(t)}
      tile={t}
      onClick={() => addTile(t)}
      disabled={hand.length >= COMPLETE_SIZE || tileCount(hand, t) >= 4}
    />
  );
  // (Jokers are HKTW's: no other style has them.)
  const jokerButton = !engine.builtIn ? null : (
    <TileButton
      key="joker"
      tile={JOKER_TILE}
      onClick={() => addTile(JOKER_TILE)}
      disabled={hand.length >= COMPLETE_SIZE}
    />
  );

  return (
    <section className="panel calculator-panel">
      {/* Same sticky toolbar as the Scoring tab: Reset / Scan / Photos, then
          the tile count. */}
      <div className="scoring-toolbar">
        <ToolbarLogo />
        {/* Reset also puts the picker back to its Classic rows. */}
        <ConfirmResetButton
          title="Clear the hand"
          onConfirm={() => {
            handleReset();
            setPickerLayout("classic");
          }}
          disabled={hand.length === 0 && pickerLayout === "classic"}
        />
        <button type="button" className="toolbar-button" onClick={() => handScannerRef.current?.trigger()} disabled={scanBusy}>
          <ToolbarIcon kind="camera" />
          <span className="toolbar-label">Scan</span>
        </button>
        <button
          type="button"
          className="toolbar-button toolbar-photos"
          onClick={() => handScannerRef.current?.triggerLibrary()}
          disabled={scanBusy}
          title="Choose an existing photo instead of the camera"
        >
          <ToolbarIcon kind="photos" />
          <span className="toolbar-label">Photos</span>
        </button>
        <span className="toolbar-status">
          {/* Tinted once the hand is ready - waits found, or already a win -
              the same rule as Scoring's pill. */}
          <span
            className={`tile-count-pill${
              (outcome !== null && !outcome.overflowed && outcome.results.length > 0) || discardChoices?.alreadyComplete
                ? " is-ready"
                : ""
            }`}
          >
            {hand.length}/{COMPLETE_SIZE}
          </span>
        </span>
      </div>

      <HandScanner
        ref={handScannerRef}
        hideTrigger
        scanShape={scanShape}
        onBusyChange={setScanBusy}
        onConfirm={(regions) => onTextChange(formatHand(regions.flatMap((r) => r.detections.flatMap((d) => (d.tile ? [d.tile] : [])))))}
        // A tile count the Calculator can't check waits for (see
        // isCheckpointSize) almost always means a tile was missed or
        // doubled - worth the scan's re-check pass.
        recheckUnless={(regions) => isCheckpointSize(regions.reduce((n, r) => n + r.detections.filter((d) => d.tile).length, 0))}
      />

      {undoToast.toast}

      {/* The input area, laid out like the Scoring tab's: the hand first and
          sticky while the picker scrolls beneath it, at a fixed size so a
          tap never moves the picker. */}
      <div className="input-zone">
        <div className="card hand-card" ref={waitsCardRef}>
          {/* Like Scoring's card: just the box, its label inside while
              empty. Sort lives on the 選牌 header; the shanten count on the
              打牌 caption, where it explains the discards. */}
          <div className="hand-region is-target">
            <div className="hand-display is-clearable" {...handClear.handlers}>
              {handClear.prompt}
              {hand.length === 0 ? (
                <span className="hand-region-empty">
                  <span className="hand-region-label hand-region-label-inset">手牌 Hand</span>
                  <span className="hand-region-hint">or type notation</span>
                </span>
              ) : (
                // The last tile in - ⌫'s next - is highlighted (sorted or not).
                displayHand.map((t) => <HandTileButton key={t.id} tile={t} onClick={() => removeTile(t.id)} newest={hand.length > 1 && t.id === hand.at(-1)?.id} />)
              )}
            </div>
          </div>
        </div>

        <div className="section-head">
          <button
            type="button"
            className="section-title section-title-toggle"
            onClick={() => setPickerCollapsed((c) => !c)}
            aria-expanded={!pickerCollapsed}
            title={pickerCollapsed ? "Show tile picker" : "Hide tile picker"}
          >
            選牌 <span className="section-title-en">Add tiles</span>
          </button>
          <PickerLayoutToggle />
          <span className="section-head-actions">
            <button
              type="button"
              className={`region-toggle${sortMode ? " toggle-on" : ""}`}
              onClick={toggleSortMode}
              aria-pressed={sortMode}
              title={sortMode ? "Sort: on — new tiles are kept in order" : "Sort: off — new tiles keep input order"}
            >
              Sort
            </button>
            <PickerCollapseToggle collapsed={pickerCollapsed} onToggle={() => setPickerCollapsed((c) => !c)} />
          </span>
        </div>

        <CollapsiblePanel open={!pickerCollapsed}>
          <div className="card picker-card" ref={waitsPickerRef}>
            {pickerLayout === "numpad" ? (
              <NumpadPicker renderTile={renderPickerTile} extraHonor={jokerButton} backspace={<BackspaceKey onClick={takeBackLast} onLongPress={clearHandWithUndo} disabled={hand.length === 0} />} />
            ) : (
            <div className="tile-picker">
              {SUIT_ORDER.map((suit) => (
                <div className="suit-row" key={suit}>
                  {allTileKinds()
                    .filter((t) => t.suit === suit)
                    .map(renderPickerTile)}
                  {/* The joker shares the honors row, straight after 白,
                      rather than taking a row of its own - and ⌫ the
                      corner after it, last of all. */}
                  {suit === "z" && jokerButton}
                  {suit === "z" && <BackspaceKey onClick={takeBackLast} onLongPress={clearHandWithUndo} disabled={hand.length === 0} />}
                </div>
              ))}
            </div>
            )}

            <div className="algebraic-input">
              <label htmlFor="algebraic">Algebraic notation</label>
              <input
                id="algebraic"
                type="text"
                value={text}
                onChange={(e) => onTextChange(e.target.value)}
                placeholder={COMPLETE_SIZE === 14 ? "e.g. 111222333m11t22b" : "e.g. 111222333444m11t22b"}
                spellCheck={false}
              />
              {error && <span className="error">{error}</span>}
            </div>
          </div>
        </CollapsiblePanel>
      </div>

      {outcome !== null && outcome.overflowed && (
        <div className="card">
          <span className="hint">
            Too many joker possibilities to calculate exactly (~{outcome.estimatedCombinations.toLocaleString()}{" "}
            combinations). Try fewer jokers.
          </span>
        </div>
      )}

      {outcome !== null && !outcome.overflowed && outcome.results.length > 0 && (
        <>
          <div className="section-head">
            <span className="section-title">
              聽牌 <span className="section-title-en">Waits</span>
              {totalRemaining !== null && (
                <span className="section-meta">
                  {totalRemaining} tile{totalRemaining === 1 ? "" : "s"} left
                </span>
              )}
            </span>
            {breakdownToggles}
          </div>
          <div className={`card${breakdownMode !== "off" ? " breakdown-list" : " wait-tiles"}`}>
            {isUniversalWait(outcome.results.length, hand) && (
              <span className="waits-label universal-wait">Universal wait — any tile completes this hand.</span>
            )}
            {breakdownMode !== "off"
              ? outcome.results.map((r) => (
                  <WaitBreakdownRow
                    key={tileLabel(r.wait)}
                    result={r}
                    nonJokerHand={nonJokerHand}
                    meldsRequired={meldsForSize(hand.length)}
                    sorted={breakdownMode === "sorted"}
                    remainingCount={remainingCounts?.get(tileLabel(r.wait)) ?? null}
                    shape={handShape}
                  />
                ))
              : outcome.results.map((r) => (
                  <WaitResultTile
                    key={tileLabel(r.wait)}
                    result={r}
                    remainingCount={remainingCounts?.get(tileLabel(r.wait)) ?? null}
                  />
                ))}
          </div>
        </>
      )}

      {outcome !== null && !outcome.overflowed && outcome.results.length === 0 && !notTenpaiCheckpoint && (
        <div className="card">
          <span className="hint">
            Not tenpai — no winning tile completes this hand{hasJokers ? ", even trying every joker possibility" : ""}.
            {hasJokers && " Discard analysis isn't available yet for hands with jokers."}
          </span>
        </div>
      )}

      {discardEfficiency !== null && (
        <>
          <div className="section-head">
            <span className="section-title">
              打牌 <span className="section-title-en">Discards</span>
              <span
                className="section-meta"
                title={shantenTitle}
              >
                {shantenValue !== null ? `shanten ${shantenValue}` : "not tenpai"} · best first
              </span>
            </span>
            <span className="section-head-actions">{shareControl}</span>
          </div>
          <div className="card discard-analysis">
            {discardEfficiency.map((o) => (
              <DiscardEfficiencyRow key={tileLabel(o.discard)} option={o} />
            ))}
          </div>
        </>
      )}

      {atCompleteCheckpoint && hasJokers && (
        <div className="card">
          <span className="hint">Discard analysis isn't available yet for hands with jokers.</span>
        </div>
      )}

      {discardChoices !== null && discardChoices.alreadyComplete && (
        <>
          <div className="section-head">
            <span className="section-title">
              食糊 <span className="section-title-en">Winning hand</span>
            </span>
            {breakdownToggles}
          </div>
          <div className={`card${breakdownMode !== "off" ? " breakdown-list" : ""}`}>
            <span className="waits-label universal-wait">You already have a winning hand!</span>
            {breakdownMode !== "off" && (
              <CompleteHandBreakdown
                hand={nonJokerHand}
                meldsRequired={meldsForCompleteSize(hand.length)}
                sorted={breakdownMode === "sorted"}
                shape={handShape}
              />
            )}
          </div>
        </>
      )}

      {discardChoices !== null && (
        <>
          <div className="section-head">
            <span className="section-title">
              打牌 <span className="section-title-en">Discards</span>
              {discardChoices.alreadyComplete ? (
                <span className="section-meta">if you discarded instead of winning</span>
              ) : (
                shantenValue !== null && (
                  <span
                    className="section-meta"
                    title={shantenTitle}
                  >
                    shanten {shantenValue}
                  </span>
                )
              )}
            </span>
            {/* A winning hand's own caption above already carries Share. */}
            {!discardChoices.alreadyComplete && <span className="section-head-actions">{shareControl}</span>}
          </div>
          <div className="card discard-analysis">
            {discardChoices.choices.map((c) => (
              <DiscardChoiceRow key={tileLabel(c.discard)} choice={c} />
            ))}
          </div>
        </>
      )}

      {outcome === null && !atCompleteCheckpoint && hand.length > 0 && upcoming !== undefined && (
        <div className="card">
          <span className="hint">
            Add {upcoming - hand.length} more tile{upcoming - hand.length === 1 ? "" : "s"} to see waits or discard
            options.
          </span>
        </div>
      )}

      {recentCalc.length > 0 && (
        <>
          <div className="section-head">
            <button
              type="button"
              className="section-title section-title-toggle"
              onClick={() => setRecentCollapsed((c) => !c)}
              aria-expanded={!recentCollapsed}
              title={recentCollapsed ? "Show recent hands" : "Hide recent hands"}
            >
              最近 <span className="section-title-en">Recent</span>
              {recentCollapsed && <span className="section-meta">{recentCalc.length}</span>}
            </button>
            <span className="section-head-actions">
              {!recentCollapsed && (
                <ConfirmTextAction
                  label="Clear"
                  onConfirm={() => {
                    setRecentCalc([]);
                    saveRecentCalc([]);
                  }}
                  title="Forget every recent hand"
                />
              )}
              <PickerCollapseToggle collapsed={recentCollapsed} onToggle={() => setRecentCollapsed((c) => !c)} label="recent hands" />
            </span>
          </div>
          <CollapsiblePanel open={!recentCollapsed}>
            <div className="card recent-list">
              {recentCalc.map((r) => (
                <RecentCalcRow key={`${r.hand}|${r.at}`} entry={r} onLoad={() => loadRecentCalcHand(r)} />
              ))}
            </div>
          </CollapsiblePanel>
        </>
      )}
    </section>
  );
}

// One tile kind's outcome after the user submits an answer: whether they
// correctly flagged it as a wait, wrongly flagged a non-wait, or missed a
// real wait entirely. `null` covers the (usual) case of a tile that's
// neither a wait nor something the user picked - nothing to call out.
type TrainerTileStatus = "hit" | "false-positive" | "missed" | null;

// Trainer stats survive a reload: all three stores saved together under one
// key, the per-level ones as their entries (keyed by trainerStatsKey).
const TRAINER_STATS_KEY = "mjwaits.trainerStats";

function loadTrainerStats(): SavedTrainerStats {
  try {
    return parseTrainerStats(window.localStorage.getItem(TRAINER_STATS_KEY));
  } catch {
    return parseTrainerStats(null);
  }
}

function saveTrainerStats(stats: SavedTrainerStats): void {
  try {
    const empty = !stats.waits.length && !stats.discards.length && stats.endless.hands === 0 && stats.endless.turns === 0;
    if (empty) window.localStorage.removeItem(TRAINER_STATS_KEY);
    else window.localStorage.setItem(TRAINER_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Storage unavailable - the stats just won't survive a reload.
  }
}

const statsMap = <T extends { level: number; flush: boolean }>(entries: T[]): Map<string, T> =>
  new Map(entries.map((e) => [trainerStatsKey(e.level, e.flush), e]));

// The graded analysis of the hand as it stood right before the most recent
// Endless discard, shown to the user each turn.
interface EndlessTrainerLastMove {
  outcome: DiscardChoicesOutcome;
  pickedKey: string;
  bestKeys: Set<string>;
  regret: number;
  optimal: boolean;
  shantenLost: number; // resulting shanten of the pick minus the best achievable
  drawn: Tile | null;
}

// The verdict for a pick that wasn't a best discard. "Loose" is only for one
// that raised shanten; at 2+ shanten a same-shanten pick can still miss by
// leaving fewer tiles working toward tenpai.
function endlessMissText(move: EndlessTrainerLastMove): string {
  const miss = discardMiss(move.outcome, move.pickedKey);
  if (miss?.kind === "loose") return `✗ loose — raises shanten${miss.shantenLost > 1 ? ` by ${miss.shantenLost}` : ""}`;
  if (miss?.kind === "fewer-draws") return `✗ fewer useful draws — ${miss.picked} vs ${miss.best}`;
  return `✗ gave up ${formatRegret(move.regret)} win prob`;
}

// The whole mutable state of one Endless hand in play - kept as a single object
// so a full snapshot for undo/redo is one assignment.
interface EndlessGame {
  hand: Tile[]; // 17 while awaiting a discard
  wall: Tile[];
  discards: { tile: Tile; optimal: boolean }[];
  handTurns: number;
  handOptimal: number;
  reachedTenpai: boolean;
  phase: "playing" | "won";
  lastWin: { turns: number; optimal: number } | null;
  lastMove: EndlessTrainerLastMove | null;
}

interface EndlessHistoryEntry {
  prev: EndlessGame;
  next: EndlessGame;
  statsDelta: EndlessStats;
}

// Draws left after the deal (136 - 16-tile concealed hand), and how deep the
// undo/redo history goes.
const ENDLESS_WALL_START = 120;
const ENDLESS_HISTORY_CAP = 80;

function trainerStatsKey(level: number, flush: boolean): string {
  return `${level}-${flush}`;
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatRegret(fraction: number): string {
  return `${(fraction * 100).toFixed(1)} pts`;
}

function WaitsTrainer({
  stats,
  setStats,
  maxLevel = MAX_TRAINER_LEVEL,
}: {
  // The biggest level the style's hand allows (HK: 4 - 13 tiles).
  maxLevel?: number;
  stats: Map<string, TrainerStatsEntry>;
  setStats: (updater: (prev: Map<string, TrainerStatsEntry>) => Map<string, TrainerStatsEntry>) => void;
}) {
  const [level, setLevel] = useState(MIN_TRAINER_LEVEL);
  const [flush, setFlush] = useState(false);
  const [question, setQuestion] = useState<TrainerQuestion | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const questionStartRef = useRef(performance.now());
  // Mirrors `selected`, updated synchronously - a tap-tap-tap-then-Submit
  // sequence fired fast enough that React hasn't re-rendered between them
  // yet would otherwise have handleSubmit's onClick (bound at the last
  // completed render) close over a `selected` from before those taps, and
  // score the answer as whatever it was several taps ago instead of what's
  // actually on screen. Same fix as Calculator's handRef, same failure mode.
  const selectedRef = useRef<Set<string>>(new Set());
  // Mirrors `submitted` for the same reason: handleSubmit's own re-entry
  // guard must see a double-tap's second call as already-submitted even
  // before React has re-rendered from the first, or a fast double-tap on
  // Submit double-records the same question into the stats table.
  const submittedRef = useRef(false);

  const debug = useDebug();
  const newQuestion = (lvl: number, flushMode: boolean) => {
    // The developer sheet's "Repeat question" asks the same hand again.
    setQuestion(debug.trainerRepeat && question ? question : generateTrainerQuestion(lvl, flushMode));
    selectedRef.current = new Set();
    setSelected(selectedRef.current);
    submittedRef.current = false;
    setSubmitted(false);
    questionStartRef.current = performance.now();
    setElapsedMs(0);
  };

  // Clears back to the "tap New hand" placeholder - used both on mount
  // (so a question doesn't pop up the instant Trainer opens) and whenever
  // level/flush changes (so the picker never shows a hand that doesn't
  // match the currently-selected level/flush controls; the user presses
  // New hand again to get a question in the new configuration).
  const clearQuestion = () => {
    setQuestion(null);
    selectedRef.current = new Set();
    setSelected(selectedRef.current);
    submittedRef.current = false;
    setSubmitted(false);
    setElapsedMs(0);
  };

  useEffect(clearQuestion, [level, flush]);

  // Ticks the visible timer while a question is active; stops (freezing the
  // last value) once submitted, and restarts fresh for each new question.
  useEffect(() => {
    if (!question || submitted) return;
    const id = setInterval(() => setElapsedMs(performance.now() - questionStartRef.current), 100);
    return () => clearInterval(id);
  }, [question, submitted]);

  const waitKeys = useMemo(() => new Set((question?.waits ?? []).map(tileKey)), [question]);
  // A wait always completes a group that already has at least one tile
  // present in the question hand (finishing a run/triplet, or pairing up a
  // single) - so only the suits actually in play are ever worth showing,
  // saving real estate especially in Flush mode (always exactly one suit).
  const relevantSuits = useMemo(
    () => SUIT_ORDER.filter((suit) => question?.tiles.some((t) => t.suit === suit)),
    [question]
  );
  const selectedCount = selected.size;
  const isCorrect = submitted && selectedCount === waitKeys.size && [...selected].every((k) => waitKeys.has(k));

  const toggleSelected = (t: Tile) => {
    if (submitted) return;
    const key = tileKey(t);
    const next = new Set(selectedRef.current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    selectedRef.current = next;
    setSelected(next);
  };

  const handleSubmit = () => {
    if (!question || submittedRef.current) return;
    submittedRef.current = true;
    const current = selectedRef.current;
    const correct = current.size === waitKeys.size && [...current].every((k) => waitKeys.has(k));
    const timeMs = performance.now() - questionStartRef.current;
    const key = trainerStatsKey(level, flush);
    setStats((prev) => {
      const next = new Map(prev);
      const existing = next.get(key) ?? { level, flush, total: 0, correct: 0, timeTotalMs: 0 };
      next.set(key, {
        level,
        flush,
        total: existing.total + 1,
        correct: existing.correct + (correct ? 1 : 0),
        timeTotalMs: existing.timeTotalMs + timeMs,
      });
      return next;
    });
    setElapsedMs(timeMs);
    setSubmitted(true);
  };

  const statsRows = useMemo(
    () => Array.from(stats.values()).sort((a, b) => a.level - b.level || Number(a.flush) - Number(b.flush)),
    [stats]
  );
  const statsTotal = useMemo(
    () =>
      statsRows.reduce(
        (acc, r) => ({ total: acc.total + r.total, correct: acc.correct + r.correct, timeTotalMs: acc.timeTotalMs + r.timeTotalMs }),
        { total: 0, correct: 0, timeTotalMs: 0 }
      ),
    [statsRows]
  );

  const statusFor = (t: Tile): TrainerTileStatus => {
    if (!submitted) return null;
    const key = tileKey(t);
    const isWait = waitKeys.has(key);
    const isSelected = selected.has(key);
    if (isWait && isSelected) return "hit";
    if (isWait && !isSelected) return "missed";
    if (!isWait && isSelected) return "false-positive";
    return null;
  };

  return (
    <>
      <div className="panel-header">
        <div className="segmented trainer-levels">
          {Array.from({ length: maxLevel - MIN_TRAINER_LEVEL + 1 }, (_, i) => MIN_TRAINER_LEVEL + i).map(
            (lvl) => (
              <button
                key={lvl}
                type="button"
                className={lvl === level ? "toggle-on" : undefined}
                aria-pressed={lvl === level}
                onClick={() => setLevel(lvl)}
                title={`Level ${lvl}: ${trainerHandSize(lvl)} tiles`}
              >
                L{lvl}
              </button>
            )
          )}
        </div>
        <button
          type="button"
          className={flush ? "toggle-on" : undefined}
          aria-pressed={flush}
          onClick={() => setFlush((f) => !f)}
          title="Flush mode: every tile comes from the same suit"
        >
          Flush
        </button>
      </div>
      <p className="trainer-hint">
        Level = hand size ({trainerHandSize(MIN_TRAINER_LEVEL)}–{trainerHandSize(maxLevel)} tiles) · Flush = one suit
      </p>

      <div className="panel-header trainer-actions">
        <button type="button" className="btn-primary" onClick={() => newQuestion(level, flush)}>
          {submitted ? "Next hand" : "New hand"}
        </button>
        {question && <span className="tile-count trainer-timer">{formatSeconds(elapsedMs)}</span>}
      </div>

      {!question && (
        <div className="waits">
          <span className="waits-label">Tap "New hand" for a hand, then pick every tile it waits on.</span>
        </div>
      )}

      {question && (
        <>
          <div className="waits">
            <div className="hand-display trainer-hand">
              {sortTiles(question.tiles).map((t, i) => (
                <TileGlyphSpan key={i} tile={t} large />
              ))}
            </div>
          </div>

          <div className="tile-picker">
            {relevantSuits.map((suit) => (
              <div className="suit-row" key={suit}>
                {allTileKinds()
                  .filter((t) => t.suit === suit)
                  .map((t) => {
                    const status = statusFor(t);
                    return (
                      <TileButton
                        key={tileLabel(t)}
                        tile={t}
                        onClick={() => toggleSelected(t)}
                        selected={selected.has(tileKey(t))}
                        extraClass={
                          status
                            ? `trainer-${status}`
                            : debug.trainerReveal && !submitted && waitKeys.has(tileKey(t))
                              ? "trainer-reveal"
                              : undefined
                        }
                        title={
                          status === "missed"
                            ? `${tileLabel(t)} - you missed this wait`
                            : status === "false-positive"
                              ? `${tileLabel(t)} - not actually a wait`
                              : tileLabel(t)
                        }
                      />
                    );
                  })}
              </div>
            ))}
          </div>

          {!submitted ? (
            <button
              type="button"
              className="trainer-submit"
              onClick={handleSubmit}
              disabled={selectedCount === 0}
              title={selectedCount === 0 ? "Pick at least one tile first" : undefined}
            >
              {selectedCount === 0 ? "Pick the waits" : `Submit (${selectedCount} selected)`}
            </button>
          ) : (
            <>
              <div className={isCorrect ? "waits trainer-result-correct" : "waits trainer-result-incorrect"}>
                <span className="waits-label trainer-result-label">
                  {isCorrect ? "Correct! This hand waits on:" : "Incorrect! This hand waits on:"}
                </span>
                {question.waits.map((w) => (
                  <TileGlyphSpan key={tileLabel(w)} tile={w} />
                ))}
              </div>
              <div className="waits projected-waits trainer-waits">
                <span className="waits-label">Breakdown</span>
                {question.waits.map((w) => (
                  <TrainerWaitRow key={tileLabel(w)} wait={w} hand={question.tiles} meldsRequired={level} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {statsRows.length > 0 && (
        <div className="trainer-stats">
          <div className="panel-header">
            <span className="panel-title">Stats</span>
            <ConfirmButton label="Reset" onConfirm={() => setStats(() => new Map())} title="Clear these stats" />
          </div>
          <div className="trainer-stats-scroll">
            <table className="trainer-stats-table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Flush</th>
                  <th>Answered</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>% Correct</th>
                  <th>Avg Time</th>
                </tr>
              </thead>
              <tbody>
                {statsRows.map((r) => (
                  <tr key={trainerStatsKey(r.level, r.flush)}>
                    <td data-label="Level">L{r.level}</td>
                    <td data-label="Flush">{r.flush ? "Yes" : "No"}</td>
                    <td data-label="Answered">{r.total}</td>
                    <td data-label="Correct">{r.correct}</td>
                    <td data-label="Wrong">{r.total - r.correct}</td>
                    <td data-label="% Correct">{Math.round((r.correct / r.total) * 100)}%</td>
                    <td data-label="Avg Time">{formatSeconds(r.timeTotalMs / r.total)}</td>
                  </tr>
                ))}
                <tr className="trainer-stats-total">
                  <td colSpan={2} data-label="Level">
                    All
                  </td>
                  <td data-label="Answered">{statsTotal.total}</td>
                  <td data-label="Correct">{statsTotal.correct}</td>
                  <td data-label="Wrong">{statsTotal.total - statsTotal.correct}</td>
                  <td data-label="% Correct">
                    {statsTotal.total > 0 ? Math.round((statsTotal.correct / statsTotal.total) * 100) : 0}%
                  </td>
                  <td data-label="Avg Time">
                    {statsTotal.total > 0 ? formatSeconds(statsTotal.timeTotalMs / statsTotal.total) : "0.0s"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

// "You just drew - which tile do you throw?" Shows a random 3n+2 hand (a tenpai
// hand plus one drawn tile); the user taps one tile and is graded on how much
// win probability the pick gave up versus the best discard (analyzeDiscardChoices).
function DiscardTrainer({
  stats,
  setStats,
  maxLevel = MAX_TRAINER_LEVEL,
  shape,
}: {
  shape?: HandShape;
  maxLevel?: number;
  stats: Map<string, DiscardTrainerStatsEntry>;
  setStats: (updater: (prev: Map<string, DiscardTrainerStatsEntry>) => Map<string, DiscardTrainerStatsEntry>) => void;
}) {
  const [level, setLevel] = useState(MIN_TRAINER_LEVEL);
  const [flush, setFlush] = useState(false);
  const [question, setQuestion] = useState<DiscardTrainerQuestion | null>(null);
  // Index into `sortedTiles` of the tile the user tapped - a specific instance,
  // so only that copy highlights, even though grading is per tile kind.
  const [selected, setSelected] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const questionStartRef = useRef(performance.now());
  // Same synchronous mirrors as WaitsTrainer, for fast tap-then-Submit sequences.
  const selectedRef = useRef<number | null>(null);
  const submittedRef = useRef(false);

  const sortedTiles = useMemo(() => (question ? sortTiles(question.tiles) : []), [question]);
  const selectedKind = selected === null ? null : tileKey(sortedTiles[selected]);

  const debug = useDebug();
  const newQuestion = (lvl: number, flushMode: boolean) => {
    // The developer sheet's "Repeat question" asks the same hand again.
    setQuestion(debug.trainerRepeat && question ? question : generateDiscardQuestion(lvl, flushMode, shape));
    selectedRef.current = null;
    setSelected(null);
    submittedRef.current = false;
    setSubmitted(false);
    questionStartRef.current = performance.now();
    setElapsedMs(0);
  };

  const clearQuestion = () => {
    setQuestion(null);
    selectedRef.current = null;
    setSelected(null);
    submittedRef.current = false;
    setSubmitted(false);
    setElapsedMs(0);
  };

  useEffect(clearQuestion, [level, flush]);

  useEffect(() => {
    if (!question || submitted) return;
    const id = setInterval(() => setElapsedMs(performance.now() - questionStartRef.current), 100);
    return () => clearInterval(id);
  }, [question, submitted]);

  const pick = (index: number) => {
    if (submittedRef.current) return;
    selectedRef.current = index;
    setSelected(index);
  };

  const handleSubmit = () => {
    if (!question || submittedRef.current || selectedRef.current === null) return;
    submittedRef.current = true;
    const picked = tileKey(sortedTiles[selectedRef.current]);
    const regret = discardRegret(question, picked);
    const correct = isOptimalDiscard(question, picked);
    const timeMs = performance.now() - questionStartRef.current;
    const key = trainerStatsKey(level, flush);
    setStats((prev) => {
      const next = new Map(prev);
      const existing = next.get(key) ?? { level, flush, total: 0, correct: 0, timeTotalMs: 0, regretTotal: 0 };
      next.set(key, {
        level,
        flush,
        total: existing.total + 1,
        correct: existing.correct + (correct ? 1 : 0),
        timeTotalMs: existing.timeTotalMs + timeMs,
        regretTotal: existing.regretTotal + regret,
      });
      return next;
    });
    setElapsedMs(timeMs);
    setSubmitted(true);
  };

  const statsRows = useMemo(
    () => Array.from(stats.values()).sort((a, b) => a.level - b.level || Number(a.flush) - Number(b.flush)),
    [stats]
  );
  const statsTotal = useMemo(
    () =>
      statsRows.reduce(
        (acc, r) => ({
          total: acc.total + r.total,
          correct: acc.correct + r.correct,
          timeTotalMs: acc.timeTotalMs + r.timeTotalMs,
          regretTotal: acc.regretTotal + r.regretTotal,
        }),
        { total: 0, correct: 0, timeTotalMs: 0, regretTotal: 0 }
      ),
    [statsRows]
  );

  const pickedRegret =
    submitted && question && selectedKind !== null ? discardRegret(question, selectedKind) : 0;
  const pickedOptimal =
    submitted && question != null && selectedKind !== null && isOptimalDiscard(question, selectedKind);

  // Only the tapped instance highlights; after submit the *other* copies of a
  // best discard kind are flagged too (unless the pick was already that kind).
  const tileStatus = (displayIndex: number, t: Tile): TrainerTileStatus => {
    if (!submitted || !question) return null;
    const kind = tileKey(t);
    const isBest = question.optimalKeys.has(kind);
    if (displayIndex === selected) return isBest ? "hit" : "false-positive";
    if (isBest && kind !== selectedKind) return "missed";
    return null;
  };

  return (
    <>
      <div className="panel-header">
        <div className="segmented trainer-levels">
          {Array.from({ length: maxLevel - MIN_TRAINER_LEVEL + 1 }, (_, i) => MIN_TRAINER_LEVEL + i).map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={lvl === level ? "toggle-on" : undefined}
              aria-pressed={lvl === level}
              onClick={() => setLevel(lvl)}
              title={`Level ${lvl}: ${trainerHandSize(lvl) + 1} tiles`}
            >
              L{lvl}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={flush ? "toggle-on" : undefined}
          aria-pressed={flush}
          onClick={() => setFlush((f) => !f)}
          title="Flush mode: every tile comes from the same suit"
        >
          Flush
        </button>
      </div>
      <p className="trainer-hint">
        Level = hand size ({trainerHandSize(MIN_TRAINER_LEVEL) + 1}–{trainerHandSize(maxLevel) + 1} tiles) · Flush =
        one suit
      </p>

      <div className="panel-header trainer-actions">
        <button type="button" className="btn-primary" onClick={() => newQuestion(level, flush)}>
          {submitted ? "Next hand" : "New hand"}
        </button>
        {question && <span className="tile-count trainer-timer">{formatSeconds(elapsedMs)}</span>}
      </div>

      {!question && (
        <div className="waits">
          <span className="waits-label">
            Tap "New hand" — you've just drawn, so tap the single best tile to discard.
          </span>
        </div>
      )}

      {question && (
        <>
          <div className="waits">
            <div className="hand-display trainer-hand trainer-discard-hand">
              {sortedTiles.map((t, i) => {
                const status = tileStatus(i, t);
                return (
                  <button
                    key={i}
                    type="button"
                    className={[
                      "trainer-discard-tile",
                      i === selected ? "selected" : "",
                      status ? `trainer-${status}` : "",
                      // The developer sheet's "Reveal answers": the best discards, outlined.
                      debug.trainerReveal && !submitted && question.optimalKeys.has(tileKey(t)) ? "trainer-reveal" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => pick(i)}
                    disabled={submitted}
                    title={tileLabel(t)}
                  >
                    <TileGlyphSpan tile={t} large />
                  </button>
                );
              })}
            </div>
          </div>

          {!submitted ? (
            <button type="button" className="trainer-submit" onClick={handleSubmit} disabled={selected === null}>
              {selected === null ? "Tap a tile to discard" : "Submit discard"}
            </button>
          ) : (
            <>
              <div className={pickedOptimal ? "waits trainer-result-correct" : "waits trainer-result-incorrect"}>
                <span className="waits-label trainer-result-label">
                  {pickedOptimal
                    ? "Best discard!"
                    : `Gave up ${formatRegret(pickedRegret)} of win probability. Best:`}
                </span>
                {!pickedOptimal &&
                  question.outcome.choices
                    .filter((c) => question.optimalKeys.has(tileKey(c.discard)))
                    .map((c) => <TileGlyphSpan key={tileLabel(c.discard)} tile={c.discard} />)}
              </div>
              <div className="waits breakdown-list discard-analysis">
                <span className="waits-label">Every discard, ranked:</span>
                {question.outcome.choices.map((c) => (
                  <DiscardChoiceRow key={tileLabel(c.discard)} choice={c} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {statsRows.length > 0 && (
        <div className="trainer-stats">
          <div className="panel-header">
            <span className="panel-title">Stats</span>
            <ConfirmButton label="Reset" onConfirm={() => setStats(() => new Map())} title="Clear these stats" />
          </div>
          <div className="trainer-stats-scroll">
            <table className="trainer-stats-table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Flush</th>
                  <th>Answered</th>
                  <th>Best</th>
                  <th>Off</th>
                  <th>% Best</th>
                  <th>Avg Regret</th>
                  <th>Avg Time</th>
                </tr>
              </thead>
              <tbody>
                {statsRows.map((r) => (
                  <tr key={trainerStatsKey(r.level, r.flush)}>
                    <td data-label="Level">L{r.level}</td>
                    <td data-label="Flush">{r.flush ? "Yes" : "No"}</td>
                    <td data-label="Answered">{r.total}</td>
                    <td data-label="Best">{r.correct}</td>
                    <td data-label="Off">{r.total - r.correct}</td>
                    <td data-label="% Best">{Math.round((r.correct / r.total) * 100)}%</td>
                    <td data-label="Avg Regret">{formatRegret(r.regretTotal / r.total)}</td>
                    <td data-label="Avg Time">{formatSeconds(r.timeTotalMs / r.total)}</td>
                  </tr>
                ))}
                <tr className="trainer-stats-total">
                  <td colSpan={2} data-label="Level">
                    All
                  </td>
                  <td data-label="Answered">{statsTotal.total}</td>
                  <td data-label="Best">{statsTotal.correct}</td>
                  <td data-label="Off">{statsTotal.total - statsTotal.correct}</td>
                  <td data-label="% Best">
                    {statsTotal.total > 0 ? Math.round((statsTotal.correct / statsTotal.total) * 100) : 0}%
                  </td>
                  <td data-label="Avg Regret">
                    {statsTotal.total > 0 ? formatRegret(statsTotal.regretTotal / statsTotal.total) : "0.0 pts"}
                  </td>
                  <td data-label="Avg Time">
                    {statsTotal.total > 0 ? formatSeconds(statsTotal.timeTotalMs / statsTotal.total) : "0.0s"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

// Endless challenge: dealt a full random hand, the player discards non-stop as a
// tile is drawn each turn - no per-question prompt. Every discard is graded live
// against analyzeDiscardChoices (best-pick rate + regret), alongside race stats
// (turns to tenpai / to win, hands won). A completed hand flashes, then one tap
// deals the next.
function EndlessTrainer({
  stats,
  setStats,
  active,
  melds = MELDS_REQUIRED,
  isWin = (hand: Tile[]) => isCompleteHand(hand, melds),
  shantenOf = (hand: Tile[]) => shanten(hand, melds),
  shape,
}: {
  // The style's melds (HK: 4 - a 13-tile hand).
  melds?: number;
  // The style's own win check and shanten (HK counts 十三么 / 七對子).
  isWin?: (hand: Tile[]) => boolean;
  shantenOf?: (hand: Tile[]) => number;
  // And its shape for grading discards (see styleHandShape).
  shape?: HandShape;
  stats: EndlessStats;
  setStats: (updater: (prev: EndlessStats) => EndlessStats) => void;
  // The component stays mounted while other sub-tabs are shown (so a hand in
  // progress survives), so keyboard shortcuts must only bind when it's visible.
  active: boolean;
}) {
  const [game, setGame] = useState<EndlessGame | null>(null);
  // Undo/redo history. Refs are the source of truth (mutated synchronously so a
  // fast double-click can't double-apply); the depth state just re-renders the
  // buttons. Cleared on a new hand, so history never crosses hands.
  const undoStackRef = useRef<EndlessHistoryEntry[]>([]);
  const redoStackRef = useRef<EndlessHistoryEntry[]>([]);
  const [undoDepth, setUndoDepth] = useState(0);
  const [redoDepth, setRedoDepth] = useState(0);
  // Sticky preference: while the hand is still far from tenpai the per-turn
  // analysis is a dozen near-identical rows, so it collapses to just the best
  // discards and the one you picked until the user asks for the rest.
  const [showAllAnalysis, setShowAllAnalysis] = useState(false);
  // Two-step guard on "New hand": abandoning a hand with real progress can't be
  // undone (history is per-hand), and the button sits next to Undo.
  const [confirmNewHand, setConfirmNewHand] = useState(false);
  const busyRef = useRef(false);

  const HAND_SIZE = melds * 3 + 2; // 17 (HK: 14)

  const clearHistory = () => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoDepth(0);
    setRedoDepth(0);
  };

  const deal = () => {
    const dealt = dealEndlessHand(melds);
    const drawn = drawFromWall(dealt.wall);
    const start = drawn.tile ? [...dealt.hand, drawn.tile] : dealt.hand;
    const won = isWin(start);
    busyRef.current = false;
    clearHistory();
    setGame({
      hand: start,
      wall: drawn.wall,
      discards: [],
      handTurns: 0,
      handOptimal: 0,
      reachedTenpai: false,
      phase: won ? "won" : "playing",
      lastWin: won ? { turns: 0, optimal: 0 } : null,
      lastMove: null,
    });
    setStats((s) => addEndlessStats(s, { ...EMPTY_ENDLESS_STATS, hands: 1, handsWon: won ? 1 : 0 }));
  };

  // Tiles this player has already thrown are genuinely gone from the wall, and
  // as the wall runs down there are fewer draws to hope on - feed both into the
  // analysis so it stops assuming a fresh, full wall.
  const seenPile = useMemo(() => (game ? game.discards.map((d) => d.tile) : []), [game]);
  const horizon = game
    ? Math.max(1, Math.min(EFFICIENCY_HORIZON, Math.round((EFFICIENCY_HORIZON * game.wall.length) / ENDLESS_WALL_START)))
    : EFFICIENCY_HORIZON;
  const outcome = useMemo(
    () =>
      game && game.phase === "playing" && game.hand.length === HAND_SIZE
        ? analyzeDiscardChoices(game.hand, melds, seenPile, horizon, shape)
        : null,
    [game, seenPile, horizon, HAND_SIZE]
  );
  const grade = useMemo(() => (outcome ? gradeDiscardOutcome(outcome) : null), [outcome]);
  const handShanten = useMemo(
    () =>
      game && game.phase === "playing" && game.hand.length === HAND_SIZE
        ? shantenOf(game.hand)
        : null,
    [game, HAND_SIZE]
  );
  const sortedTiles = useMemo(() => (game ? sortTiles(game.hand) : []), [game]);
  const bestAdvance = useMemo(
    () => (outcome ? outcome.choices.reduce((m, c) => Math.max(m, c.improvingDrawsTotalExcludingRedraw), 0) : 0),
    [outcome]
  );

  const discardAt = (index: number) => {
    if (!game || game.phase !== "playing" || busyRef.current || !outcome || !grade) return;
    busyRef.current = true;
    setConfirmNewHand(false);

    const kind = tileKey(sortedTiles[index]);
    const optimal = grade.optimalKeys.has(kind);
    const regret = regretForOutcome(outcome, grade.bestWinProbability, kind);
    const handTurns = game.handTurns + 1;

    const removeIdx = game.hand.findIndex((t) => tileKey(t) === kind);
    const afterHand = [...game.hand.slice(0, removeIdx), ...game.hand.slice(removeIdx + 1)];
    const reachedTenpaiNow = !game.reachedTenpai && shantenOf(afterHand) === 0;

    const minShanten = Math.min(...outcome.choices.map((c) => c.resultingShanten));
    const pickedShanten =
      outcome.choices.find((c) => tileKey(c.discard) === kind)?.resultingShanten ?? minShanten;
    const shantenLost = pickedShanten - minShanten;

    const drawn = drawFromWall(game.wall);
    const nextHand = drawn.tile ? [...afterHand, drawn.tile] : afterHand;
    const won = drawn.tile != null && isWin(nextHand);
    const handOptimal = game.handOptimal + (optimal ? 1 : 0);

    const statsDelta: EndlessStats = {
      hands: 0,
      handsWon: won ? 1 : 0,
      turns: 1,
      optimalCount: optimal ? 1 : 0,
      looseCount: shantenLost > 0 ? 1 : 0,
      regretTotal: regret,
      turnsToTenpaiTotal: reachedTenpaiNow ? handTurns : 0,
      tenpaiReachedCount: reachedTenpaiNow ? 1 : 0,
      turnsToWinTotal: won ? handTurns : 0,
    };
    const move: EndlessTrainerLastMove = {
      outcome,
      pickedKey: kind,
      bestKeys: grade.optimalKeys,
      regret,
      optimal,
      shantenLost,
      drawn: drawn.tile,
    };
    setStats((s) => addEndlessStats(s, statsDelta));

    if (!drawn.tile) {
      deal(); // wall exhausted - fresh hand; this turn isn't undoable
      return;
    }

    const nextGame: EndlessGame = {
      hand: nextHand,
      wall: drawn.wall,
      discards: [...game.discards, { tile: sortedTiles[index], optimal }],
      handTurns,
      handOptimal,
      reachedTenpai: game.reachedTenpai || reachedTenpaiNow,
      phase: won ? "won" : "playing",
      lastWin: won ? { turns: handTurns, optimal: handOptimal } : null,
      lastMove: move,
    };
    undoStackRef.current = [...undoStackRef.current, { prev: game, next: nextGame, statsDelta }].slice(
      -ENDLESS_HISTORY_CAP
    );
    redoStackRef.current = [];
    setUndoDepth(undoStackRef.current.length);
    setRedoDepth(0);
    setGame(nextGame);
    busyRef.current = false;
  };

  const undo = () => {
    const entry = undoStackRef.current[undoStackRef.current.length - 1];
    if (!entry) return;
    setConfirmNewHand(false);
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current, entry];
    setUndoDepth(undoStackRef.current.length);
    setRedoDepth(redoStackRef.current.length);
    setStats((s) => addEndlessStats(s, entry.statsDelta, -1));
    setGame(entry.prev);
    busyRef.current = false;
  };

  const redo = () => {
    const entry = redoStackRef.current[redoStackRef.current.length - 1];
    if (!entry) return;
    setConfirmNewHand(false);
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current, entry].slice(-ENDLESS_HISTORY_CAP);
    setUndoDepth(undoStackRef.current.length);
    setRedoDepth(redoStackRef.current.length);
    setStats((s) => addEndlessStats(s, entry.statsDelta));
    setGame(entry.next);
    busyRef.current = false;
  };

  const startNewHand = () => {
    if (game && game.phase === "playing" && game.handTurns >= 5 && !confirmNewHand) {
      setConfirmNewHand(true);
      return;
    }
    setConfirmNewHand(false);
    deal();
  };

  // Keyboard shortcuts, bound only while this sub-tab is the visible one. No
  // dependency array: rebinding each render keeps the handler closed over the
  // current undo/redo/deal, which is cheaper than memoising all three.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        startNewHand();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const phase = game ? game.phase : "idle";
  const pct = stats.turns > 0 ? Math.round((stats.optimalCount / stats.turns) * 100) : 0;
  const avgTenpai =
    stats.tenpaiReachedCount > 0 ? (stats.turnsToTenpaiTotal / stats.tenpaiReachedCount).toFixed(1) : "—";
  const avgWin = stats.handsWon > 0 ? (stats.turnsToWinTotal / stats.handsWon).toFixed(1) : "—";
  const lastMove = game ? game.lastMove : null;

  // Once the hand is tenpai or one away the rows genuinely differ and all of
  // them are worth reading; further out they're a dozen near-identical
  // "Shanten N" lines, so show only the best discards plus the one picked.
  const analysisCollapsible = lastMove != null && (lastMove.outcome.choices[0]?.resultingShanten ?? 0) >= 2;
  const analysisRows = useMemo(() => {
    if (!lastMove) return [];
    const rows = lastMove.outcome.choices.map((choice) => {
      const k = tileKey(choice.discard);
      const tone: "picked" | "best" | undefined =
        k === lastMove.pickedKey
          ? lastMove.optimal
            ? "best"
            : "picked"
          : lastMove.bestKeys.has(k)
            ? "best"
            : undefined;
      return { choice, tone };
    });
    const collapse = (lastMove.outcome.choices[0]?.resultingShanten ?? 0) >= 2 && !showAllAnalysis;
    return collapse ? rows.filter((r) => r.tone !== undefined) : rows;
  }, [lastMove, showAllAnalysis]);

  return (
    <>
      {/* Undo/Redo keep their slots even when unavailable: they'd otherwise
          appear and vanish mid-session, sliding the neighbouring buttons under
          the user's thumb. */}
      <div className="panel-header endless-controls">
        <button type="button" onClick={startNewHand} className={confirmNewHand ? "endless-confirm" : undefined}>
          {confirmNewHand ? "Discard this hand?" : "New hand"}
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={undoDepth === 0}
          title="Take back the last discard and draw (⌘/Ctrl+Z)"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={redoDepth === 0}
          title="Replay the discard you took back (⇧⌘/Ctrl+Z)"
        >
          Redo
        </button>
      </div>

      {phase === "idle" && (
        <div className="waits">
          <span className="waits-label">
            Tap "New hand" — you'll get a full hand and keep discarding, one draw at a time, with no
            prompts. Every discard is scored against the best play.
          </span>
        </div>
      )}

      {game && (
        <div className="endless-hud">
          <div>
            {game.phase === "won" ? (
              <strong>
                Win
                {game.lastWin
                  ? ` — ${game.lastWin.turns} turns, ${game.lastWin.optimal}/${game.lastWin.turns} best`
                  : ""}
              </strong>
            ) : (
              <>
                Turn {game.handTurns + 1} · Shanten {handShanten ?? "—"} ·{" "}
                {grade && grade.bestWinProbability > 0
                  ? `best win ${formatProbability(grade.bestWinProbability)}`
                  : `${bestAdvance} tile${bestAdvance === 1 ? "" : "s"} toward tenpai`}
              </>
            )}
          </div>
          <dl className="endless-hud-session">
            <div>
              <dt>Hands</dt>
              <dd>
                {stats.hands} <span className="endless-stat-note">({stats.handsWon} won)</span>
              </dd>
            </div>
            <div>
              <dt>Best discards</dt>
              <dd>
                {pct}% <span className="endless-stat-note">({stats.optimalCount}/{stats.turns})</span>
              </dd>
            </div>
            <div>
              <dt>Loose</dt>
              <dd>{stats.looseCount}</dd>
            </div>
            <div>
              <dt>Avg regret</dt>
              <dd>{stats.turns > 0 ? formatRegret(stats.regretTotal / stats.turns) : "—"}</dd>
            </div>
            <div>
              <dt>Turns→tenpai</dt>
              <dd>{avgTenpai}</dd>
            </div>
            <div>
              <dt>Turns→win</dt>
              <dd>{avgWin}</dd>
            </div>
          </dl>
          {stats.turns > 0 && (
            <ConfirmButton
              label="Reset"
              className="endless-reset-stats"
              onConfirm={() => {
                // The undo/redo history holds deltas against the old totals -
                // undoing one after a reset would push the counts below zero.
                clearHistory();
                setStats(() => EMPTY_ENDLESS_STATS);
              }}
              title="Clear these stats"
            />
          )}
        </div>
      )}

      {game && (
        <div className="waits endless-table">
          <div className="hand-display trainer-hand trainer-discard-hand">
            {sortedTiles.map((t, i) => (
              <button
                key={i}
                type="button"
                className="trainer-discard-tile"
                onClick={() => discardAt(i)}
                disabled={game.phase !== "playing"}
                title={game.phase === "playing" ? `Discard ${tileLabel(t)}` : tileLabel(t)}
                aria-label={game.phase === "playing" ? `Discard ${tileLabel(t)}` : tileLabel(t)}
              >
                <TileGlyphSpan tile={t} large />
              </button>
            ))}
          </div>
          {game.discards.length > 0 && (
            <div className="endless-discard-pile" aria-label="Discards this hand">
              {game.discards.map((d, i) => (
                <span
                  key={i}
                  className={d.optimal ? "endless-discard-good" : "endless-discard-bad"}
                  title={d.optimal ? `${tileLabel(d.tile)} — a best discard` : `${tileLabel(d.tile)} — not a best discard`}
                >
                  <TileGlyphSpan tile={d.tile} />
                  <span className="endless-discard-mark" aria-hidden="true">
                    {d.optimal ? "✓" : "✗"}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {lastMove && (
        <div className="waits discard-analysis endless-analysis-wrap">
          {/* Labelled cells rather than one `·`-joined sentence: inline tile
              glyphs inside running text wrapped mid-phrase on narrow screens. */}
          <div className="endless-verdict">
            <div className="endless-verdict-cell">
              <span className="endless-verdict-key">Threw</span>
              <TileGlyphSpan
                tile={
                  lastMove.outcome.choices.find((c) => tileKey(c.discard) === lastMove.pickedKey)?.discard ??
                  lastMove.outcome.choices[0].discard
                }
              />
              {lastMove.optimal ? (
                <span className="endless-verdict-good">
                  {lastMove.bestKeys.size >= lastMove.outcome.choices.length ? "any discard is fine" : "best ✓"}
                </span>
              ) : (
                <span className="endless-verdict-bad">{endlessMissText(lastMove)}</span>
              )}
            </div>
            {!lastMove.optimal && lastMove.bestKeys.size < lastMove.outcome.choices.length && (
              <div className="endless-verdict-cell">
                <span className="endless-verdict-key">Best</span>
                {lastMove.outcome.choices
                  .filter((c) => lastMove.bestKeys.has(tileKey(c.discard)))
                  .slice(0, 5)
                  .map((c) => (
                    <TileGlyphSpan key={tileLabel(c.discard)} tile={c.discard} />
                  ))}
              </div>
            )}
            {lastMove.drawn && (
              <div className="endless-verdict-cell">
                <span className="endless-verdict-key">Drew</span>
                <TileGlyphSpan tile={lastMove.drawn} />
              </div>
            )}
          </div>
          <div className="endless-analysis">
            {analysisRows.map(({ choice, tone }) => (
              <DiscardChoiceRow key={tileLabel(choice.discard)} choice={choice} tone={tone} />
            ))}
          </div>
          {analysisCollapsible && (
            <button
              type="button"
              className="endless-analysis-toggle"
              onClick={() => setShowAllAnalysis((v) => !v)}
            >
              {showAllAnalysis
                ? "Show only the best discards"
                : `Show all ${lastMove.outcome.choices.length} discards`}
            </button>
          )}
        </div>
      )}

      {phase === "won" && (
        <button type="button" className="trainer-submit" onClick={deal}>
          Deal next hand
        </button>
      )}
    </>
  );
}

// Trainer tab shell: three sub-tabs, each its own drill with its own stats.
// Stats live in App so they survive switching sub-tabs (and the top tab) and back.
function TrainerPanel({
  waitsStats,
  setWaitsStats,
  discardStats,
  setDiscardStats,
  endlessStats,
  setEndlessStats,
  style,
  styleRules,
}: {
  waitsStats: Map<string, TrainerStatsEntry>;
  setWaitsStats: (updater: (prev: Map<string, TrainerStatsEntry>) => Map<string, TrainerStatsEntry>) => void;
  discardStats: Map<string, DiscardTrainerStatsEntry>;
  setDiscardStats: (updater: (prev: Map<string, DiscardTrainerStatsEntry>) => Map<string, DiscardTrainerStatsEntry>) => void;
  endlessStats: EndlessStats;
  setEndlessStats: (updater: (prev: EndlessStats) => EndlessStats) => void;
  // The tools' style: its hand size caps the levels and deals Endless.
  style?: MjStyle;
  // That style's saved rules (HK: whether 七對子 counts).
  styleRules?: unknown;
}) {
  const [sub, setSub] = useState<"waits" | "discards" | "endless">("waits");
  const engine = engineFor(style ?? DEFAULT_STYLE) as AnyStyleEngine;
  const melds = engine.shape.melds;
  const rules = useMemo(() => engine.rulesOf(styleRules), [engine, styleRules]);
  const isWin = (hand: Tile[]) => engine.isComplete(hand, melds, rules);
  const shantenOf = (hand: Tile[]) => engine.shanten(hand, melds, rules);
  const shape = useMemo(() => styleHandShape(engine, rules), [engine, rules]);
  const maxLevel = Math.min(MAX_TRAINER_LEVEL, melds);
  return (
    <section className="panel trainer-panel">
      <div className="segmented sub-tabs">
        <button
          type="button"
          className={sub === "waits" ? "toggle-on" : undefined}
          aria-pressed={sub === "waits"}
          onClick={() => setSub("waits")}
        >
          聽 Waits
        </button>
        <button
          type="button"
          className={sub === "discards" ? "toggle-on" : undefined}
          aria-pressed={sub === "discards"}
          onClick={() => setSub("discards")}
        >
          打牌 Discards
        </button>
        <button
          type="button"
          className={sub === "endless" ? "toggle-on" : undefined}
          aria-pressed={sub === "endless"}
          onClick={() => setSub("endless")}
        >
          連打 Endless
        </button>
      </div>
      <div className="card">
        {sub === "waits" && <WaitsTrainer stats={waitsStats} setStats={setWaitsStats} maxLevel={maxLevel} />}
        {sub === "discards" && <DiscardTrainer stats={discardStats} setStats={setDiscardStats} maxLevel={maxLevel} shape={shape} />}
        {/* Endless stays mounted so a hand in progress survives a sub-tab switch;
            `display: contents` keeps its children laid out as if direct siblings. */}
        <div style={{ display: sub === "endless" ? "contents" : "none" }}>
          <EndlessTrainer stats={endlessStats} setStats={setEndlessStats} active={sub === "endless"} melds={melds} isWin={isWin} shantenOf={shantenOf} shape={shape} />
        </div>
      </div>
    </section>
  );
}

const WIND_LABELS: Record<Wind, string> = { 1: "East", 2: "South", 3: "West", 4: "North" };
const WIND_SHORT: Record<Wind, string> = { 1: "東", 2: "南", 3: "西", 4: "北" };

// Round / seat wind: a caption over an iOS segmented control of the four
// wind characters - one tap picks.
function WindPicker({
  label,
  zh,
  value,
  onChange,
}: {
  label: string;
  zh: string;
  value: Wind;
  onChange: (w: Wind) => void;
}) {
  return (
    <div className="wind-picker" role="group" aria-label={label}>
      <span className="wind-picker-label">
        <span className="wind-picker-zh">{zh}</span>
        <span className="wind-picker-en">{label}</span>
      </span>
      <div className="segmented wind-segmented">
        {([1, 2, 3, 4] as Wind[]).map((w) => (
          <button
            key={w}
            type="button"
            className={value === w ? "toggle-on" : undefined}
            aria-pressed={value === w}
            aria-label={`${label}: ${WIND_LABELS[w]}`}
            onClick={() => onChange(w)}
            title={`${WIND_SHORT[w]} ${WIND_LABELS[w]}`}
          >
            {WIND_SHORT[w]}
          </button>
        ))}
      </div>
    </div>
  );
}

// Collapses/expands a tile-picker grid, placed at the end of that section's
// panel-header - the already-picked melds/hand display stays visible
// either way, this only hides the (often multi-row, space-hungry) tap-to-
// add grid once its tiles are already chosen. A plain chevron icon-toggle,
// same idiom as the Calculator tab's Breakdown-order icon-toggle.
function PickerCollapseToggle({
  collapsed,
  onToggle,
  label = "tile picker",
}: {
  collapsed: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-toggle${collapsed ? "" : " open"}`}
      onClick={onToggle}
      aria-expanded={!collapsed}
      title={collapsed ? `Show ${label}` : `Hide ${label}`}
    >
      ▸
    </button>
  );
}

// The 選牌 header's Classic / Numpad switch (see pickerLayout.ts) - two
// small icons rather than words, since the header is already full on a
// phone: rows of tiles for Classic, a 3x3 keypad for Numpad.
function PickerLayoutToggle() {
  const [layout, setLayout] = usePickerLayout();
  const options: { value: PickerLayout; label: string; icon: ReactNode }[] = [
    {
      value: "classic",
      label: "Classic - every suit at once",
      icon: [3, 7, 11].map((y) => <rect key={y} x="1.5" y={y} width="13" height="2.4" rx="1.2" />),
    },
    {
      value: "numpad",
      label: "Numpad - one suit at a time, in a 3x3 keypad",
      icon: [2, 6.75, 11.5].flatMap((y) =>
        [2, 6.75, 11.5].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="2.5" height="2.5" rx="0.6" />)
      ),
    },
  ];
  return (
    <div className="segmented layout-toggle" role="group" aria-label="Tile picker layout">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={layout === o.value ? "toggle-on" : undefined}
          aria-pressed={layout === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => setLayout(o.value)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            {o.icon}
          </svg>
        </button>
      ))}
    </div>
  );
}

type NumpadGroup = "bonus" | "z" | "m" | "t" | "b";

const NUMPAD_GROUP_LABELS: Record<NumpadGroup, string> = { bonus: "花", z: "字", m: "萬", t: "筒", b: "索" };

const BONUS_TILES: BonusTile[] = (["season", "flower"] as const).flatMap((kind) =>
  ([1, 2, 3, 4] as const).map((rank) => ({ kind, rank }))
);

// The picker's Numpad layout: tabs for 花 字 萬 筒 索, then that one group's
// tiles as a keypad: 3x3 for a suit (1 2 3 / 4 5 6 / 7 8 9), 2x4 for 字
// (the winds over the dragons) and 花 (the flowers over the seasons). The tiles come from the caller - `renderTile` / `renderBonus`
// return the same buttons the Classic rows use, so taps and long-presses
// behave the same in both layouts. 花 only shows when `renderBonus` is
// given; `extraHonor` (the Calculator's joker) takes the cell after 白.
// `backspace` (Scoring's ⌫) runs the width of the keypad, under every group.
function NumpadPicker({
  renderTile,
  renderBonus,
  extraHonor,
  backspace,
}: {
  renderTile: (tile: Tile) => ReactNode;
  renderBonus?: (tile: BonusTile) => ReactNode;
  extraHonor?: ReactNode;
  backspace?: ReactNode;
}) {
  // With 花 (Scoring) the tabs split like the add-to row above them - 花 字
  // under 手牌, 萬 筒 索 under 門前's four - so the three bars line up.
  const tabGroups: NumpadGroup[][] = renderBonus ? [["bonus", "z"], ["m", "t", "b"]] : [["z", "m", "t", "b"]];
  const [picked, setGroup] = useState<NumpadGroup>("m");
  // (花 picked, then flowers taken out of play - the table's rules changed: 字 instead.)
  const group: NumpadGroup = picked === "bonus" && !renderBonus ? "z" : picked;
  const cells: ReactNode[] =
    group === "bonus"
      ? BONUS_TILES.map((t) => renderBonus?.(t))
      : allTileKinds()
          .filter((t) => t.suit === group)
          .map(renderTile);
  if (group === "z" && extraHonor) cells.push(extraHonor);
  return (
    <div className="numpad-picker">
      <div className={`numpad-tabs${tabGroups.length > 1 ? " is-split" : ""}`} role="tablist" aria-label="Tile group">
        {tabGroups.map((tabs) => (
          <div className="numpad-tab-group" key={tabs.join()}>
            <div className="segmented">
              {tabs.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={group === g}
                  className={group === g ? "toggle-on" : undefined}
                  onClick={() => setGroup(g)}
                >
                  {NUMPAD_GROUP_LABELS[g]}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={`numpad-grid${group === "bonus" || group === "z" ? " is-four" : ""}`} role="tabpanel">
        {cells}
        {backspace}
      </div>
    </div>
  );
}

// Wraps a collapsible section's content so toggling it animates smoothly
// instead of the content just popping in/out. Content stays mounted at all
// times (collapsed just drives the CSS) - grid-template-rows: 0fr collapses
// a track to zero height the same way height: 0 would, but without needing
// to know the content's own height up front (which a plain height
// transition would, since these sections' content is variable - a
// different number of declared melds, waits, etc). See .collapsible-panel
// in App.css.
function CollapsiblePanel({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`collapsible-panel${open ? " open" : ""}${className ? ` ${className}` : ""}`}>
      <div className="collapsible-panel-inner">{children}</div>
    </div>
  );
}

// A meld sitting in the 門前牌區 (the melds laid out in front of you on the
// table - called triplets/runs, plus kongs of either kind, since a kong is
// always set apart from your hand even when concealed). `id` is only for
// React keys/removal, same reason HandTile has one.
interface DeclaredMeldTile {
  id: number;
  kind: MeldKind;
  concealed: boolean;
  tiles: Tile[];
}

// The declared-melds picker's own kind selector - 4 flat peer choices, kong
// split up front into concealed/exposed rather than a single "Kong" choice
// plus a same-styled modifier button that only appeared once Kong was
// picked (that read as a hidden 4th peer option shifting the row in and
// out, not as a modifier of Kong - see git history). scoring.ts's own
// MeldKind stays a plain "triplet" | "run" | "kong" (concealed/exposed is
// a separate `concealed` field there, on MeldDeclaration) - this is a
// UI-only split, collapsed back in addMeldStartingAt.
type MeldPickerKind = "run" | "triplet" | "concealed-kong" | "exposed-kong";
const MELD_PICKER_LABELS: Record<MeldPickerKind, string> = {
  run: "上",
  triplet: "碰",
  "concealed-kong": "暗槓",
  "exposed-kong": "明槓",
};
const meldPickerIsConcealed = (k: MeldPickerKind): boolean => k === "concealed-kong";

// 叮's declared state cycles through these 4 steps on each tap, wrapping
// back to "none" - see the Self-draw row in ScoringPanel.
const RIICHI_CYCLE: RiichiState[] = ["none", "riichi", "heavenly-riichi", "earthly-riichi"];
const RIICHI_LABELS: Record<RiichiState, string> = {
  none: "叮",
  riichi: "叮",
  "heavenly-riichi": "天叮",
  "earthly-riichi": "地叮",
};

// Same cycling idiom as RIICHI_CYCLE, for 四子內/七子內/十子內.
const EARLY_WIN_CYCLE: EarlyWinState[] = ["none", "four", "seven", "ten"];
const EARLY_WIN_LABELS: Record<EarlyWinState, string> = {
  none: "四子內",
  four: "四子內",
  seven: "七子內",
  ten: "十子內",
};

// Same cycling idiom, for 雙響/三響 - only 3 steps (no plain "off" label
// distinct from a first named step needed beyond "none" itself).
const MULTI_WIN_CYCLE: MultiWinState[] = ["none", "double", "triple"];
const MULTI_WIN_LABELS: Record<MultiWinState, string> = {
  none: "雙響",
  double: "雙響",
  triple: "三響",
};

// Same cycling idiom, for 天胡/地胡/人胡.
const HEAVENLY_WIN_CYCLE: HeavenlyWinState[] = ["none", "heaven", "earth", "man"];
const HEAVENLY_WIN_LABELS: Record<HeavenlyWinState, string> = {
  none: "天胡",
  heaven: "天胡",
  earth: "地胡",
  man: "人胡",
};
// 天胡 (the dealer's initial deal is already complete, before anyone
// discards) forces 自摸 on, same reasoning as 花摸/槓摸/海底撈月 above -
// 地胡 (off the dealer's first discard) is a claimed win instead, and 人胡
// (a non-dealer's win before their first discard) can be either.
const isSelfDrawHeavenlyWin = (s: HeavenlyWinState): boolean => s === "heaven";

// Same cycling idiom, for 河底撈魚/海底撈月 - 海底撈月(一筒) isn't its own
// state to cycle to (see LastTileWinState's own comment in scoring.ts): it
// fires automatically, behind the scenes, whenever 海底撈月 coincides with
// a self-drawn 1 Tong.
const LAST_TILE_WIN_CYCLE: LastTileWinState[] = ["none", "river-bottom", "sea-bottom"];
const LAST_TILE_WIN_LABELS: Record<LastTileWinState, string> = {
  none: "河底撈魚",
  "river-bottom": "河底撈魚",
  "sea-bottom": "海底撈月",
};
// Both lastTileWin states (per this house rule, including 河底撈魚) force
// 自摸 on - only "none" doesn't.
const isSelfDrawLastTileWin = (s: LastTileWinState): boolean => s !== "none";

// 花摸/槓摸/搶槓 cycle through a plain count instead of named states - tap
// advances 0 -> 1 -> ... -> max -> 0. Label shows "花摸xN" once N > 0, or
// just the bare name at 0 (matching the other cycling buttons' "off"
// label being the same text as their first active step).
const cycleCount = (current: number, max: number) => (current + 1) % (max + 1);
const countLabel = (base: string, count: number) => (count === 0 ? base : `${base}x${count}`);

// 莊's own label - doesn't fit countLabel's "base"/"basexN" shape: n<=1
// reads as plain "莊" (off at n=0, just-activated-with-no-streak-yet at
// n=1 - same label either way, distinguished only by toggle-on styling),
// n>=2 reads as "莊連(n-1)" (an (n-1)-win streak) - see GameContext's own
// dealerStreak comment for why n and the displayed streak number differ
// by 1.
const dealerStreakLabel = (n: number): string => (n <= 1 ? "莊" : `莊連${n - 1}`);

// 明絕/絕絕 share a single button - 絕絕 is structurally a strictly stronger
// finding than 明絕 (see isVisiblyExhaustedMultiWait's doc comment in
// scoring.ts: whenever the multi-way wait is exhausted, the winning tile's
// own declared count is necessarily already 3, i.e. 明絕's own condition),
// so they read naturally as one three-step scale rather than two
// independent toggles. This state is purely a UI grouping - GameContext
// still takes the two original manualVisibleTripleWin/
// manualVisibleExhaustedMultiWait booleans, derived from this below.
type VisibleExhaustState = "none" | "triple" | "exhausted";

// The hand being entered on Scoring - and on Waits - when its tab was last
// left: back when it's opened again (see ScoringPanel, Calculator). In
// memory only: a reload starts clean. One Scoring hand per style: a 13-tile
// hand means nothing to a 16-tile scorer.
const scoringDrafts = new Map<MjStyle, ScoringSnapshot>();
// A style's hand shape for the shared discard analysis (mahjong.ts), read
// with its rules; undefined for HKTW, whose shapes it already knows.
function styleHandShape(engine: AnyStyleEngine, rules: unknown): HandShape | undefined {
  if (engine.builtIn) return undefined;
  return {
    id: `${engine.id}:${JSON.stringify(rules)}`,
    isComplete: (tiles, melds) => engine.isComplete(tiles, melds, rules),
    shanten: (tiles, melds) => engine.shanten(tiles, melds, rules),
    waits: (tiles, melds) => engine.waits(tiles, melds, rules),
  };
}

// (One per style too: a 16-tile hand means nothing at 13.)
const waitsDrafts = new Map<MjStyle, HandTile[]>();
// A tab that couldn't be drawn (see Crashed) lets go of its hand: brought
// back, it would only fail the same way on Try again. Set as it fails, so
// the panel going away doesn't keep it after all; a fresh panel clears it.
let draftsDropped = false;
function dropDrafts() {
  draftsDropped = true;
  scoringDrafts.clear();
  waitsDrafts.clear();
}

// Scoring's hand and Situation card, as Back to Scoring brings them back.
type ScoringSnapshot = {
  // A style's own situation chips (HK's 槓上開花, 海底…); absent in older snapshots.
  styleSituation?: Record<string, unknown> & { selfDraw: boolean };
  concealed: HandTile[];
  declared: DeclaredMeldTile[];
  bonus: BonusTile[];
  winningTile: HandTile | null;
  seatWind: Wind;
  roundWind: Wind;
  selfDraw: boolean;
  riichi: RiichiState;
  instantWin: boolean;
  eatRiichi: boolean;
  earlyWin: EarlyWinState;
  multiWin: MultiWinState;
  heavenlyWin: HeavenlyWinState;
  lastTileWin: LastTileWinState;
  flowerDraw: number;
  kongDraw: number;
  robKong: number;
  dealerStreak: number;
  manualVisibleExhaust: VisibleExhaustState;
};
const VISIBLE_EXHAUST_CYCLE: VisibleExhaustState[] = ["none", "triple", "exhausted"];
const VISIBLE_EXHAUST_RANK: Record<VisibleExhaustState, number> = { none: 0, triple: 1, exhausted: 2 };
const VISIBLE_EXHAUST_LABELS: Record<VisibleExhaustState, string> = {
  none: "明絕",
  triple: "明絕",
  exhausted: "絕絕",
};


function BonusTileButton({
  tile,
  onClick,
  disabled,
  selected,
}: {
  tile: BonusTile;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  const tap = useTap(onClick, disabled);
  const classes = ["tile-button", selected && "selected"].filter(Boolean).join(" ");
  return (
    <button type="button" className={classes} disabled={disabled} title={bonusTileLabel(tile)} {...tap}>
      <BonusGlyphSpan tile={tile} />
    </button>
  );
}

// Which physical tile instance in the resolved hand the 食胡 tile actually
// is, for highlighting purposes - see the comment in ScoringBreakdown for
// why this searches in priority order (pair, then triplet/kong, then run)
// rather than taking whichever group happens to render first. Declared
// melds are never searched at all (see `declaredCount`, used only to slice
// them off): the 食胡 tile is set via long-press on a CONCEALED-hand tile
// (see WinningTileHandButton) - a declared meld is entered as a complete,
// already-exposed group from the start, never "waiting" on a tile, so it
// can never be the one that actually completed the hand. Without this
// exclusion, a rank held both in a declared meld and a concealed one (e.g.
// declared 888t plus a concealed 789t run) would wrongly match the
// declared copy first, highlighting the wrong section entirely - and since
// a declared triplet/kong's 3-4 tiles are literally the same object
// repeated (see pushMeld in ScoringPanel), a reference-equality highlight
// check would then light up every tile in that meld at once.
function findWinningTileInstance(hand: ResolvedHand, declaredCount: number, winningTile: Tile | null): Tile | null {
  if (winningTile === null) return null;
  const matches = (t: Tile) => t.suit === winningTile.suit && t.rank === winningTile.rank;
  // The scoring pass already settled which group the winning tile completed
  // when more than one could have (see winningMeldCandidateHands) - follow
  // that instead of re-deriving it from the priority order below.
  if (hand.completedMeld) {
    const t = hand.completedMeld.tiles.find(matches);
    if (t) return t;
  }
  const pairMatch = hand.pair.find(matches);
  if (pairMatch) return pairMatch;
  const concealedMelds = hand.melds.slice(declaredCount);
  for (const kind of ["triplet", "kong"] as const) {
    for (const meld of concealedMelds) {
      if (meld.kind !== kind) continue;
      const t = meld.tiles.find(matches);
      if (t) return t;
    }
  }
  for (const meld of concealedMelds) {
    if (meld.kind !== "run") continue;
    const t = meld.tiles.find(matches);
    if (t) return t;
  }
  return null;
}

// The patterns list + Declared/Concealed hand-sections for one scored
// reading - factored out so 嚦咕雙食 (see ScoreResult.second) can render a
// second reading identically below the primary one, rather than
// duplicating this whole block.
// A pattern's name as the Chinese on one line and its English gloss -
// the "(…)" part of names like "暗清龍 (Pure straight, concealed)" - smaller
// and grey underneath, like the section captions, rather than both wrapping
// together on one line.
// A pattern's name: the Chinese, then its English gloss on a line below.
// `expand` marks a row that opens to show its tiles - a small chevron after
// the Chinese, turned down while open - so the tai column stays clear.
function PatternName({ name, expand }: { name: string; expand?: "closed" | "open" }) {
  const split = name.indexOf(" (");
  const plain = split === -1 || !name.endsWith(")");
  const hint = expand && (
    <svg className={`pattern-expand-hint${expand === "open" ? " open" : ""}`} width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
      <path d="M2.5 1.5L5.5 4l-3 2.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return (
    <span className="scoring-pattern-name">
      {plain ? name : name.slice(0, split)}
      {hint}
      {!plain && <span className="scoring-pattern-name-en">{name.slice(split + 2, -1)}</span>}
    </span>
  );
}

// One row of the Patterns list - tappable to expand the specific tiles
// behind that pattern's tai, when it has any (see TaiPattern.tiles). A
// pure game-context pattern (自摸, riichi, dealer streak, and similar)
// has no `tiles` at all - nothing to point at - so it just renders as a
// plain, non-interactive row, same look as before this feature existed.
// Same tap-to-expand idiom as ProjectedWaitRow (own collapsed-by-default
// state, CollapsiblePanel for the animated reveal).
//
// Separately, once expanded, each individual meld/pair group shown in the
// breakdown is itself press-able: press and hold one and it lights up
// back in the DECLARED/CONCEALED summary below - or, in the main Scoring
// result, which has no summary, in the hand strip (see ScoringBreakdown's
// pressedGroup and onPressedGroupChange) - momentary, gone the instant the finger/mouse lifts, and
// independent of the row's own expanded/collapsed state (which stays
// exactly as it was, driven only by the row's onClick). onPointerLeave is
// a mouse-only safety net: a touch pointer has implicit capture (see the
// useTap comment above) so it always still gets pointerup/pointercancel
// here even if the finger drifts off the group first, but a mouse has no
// such capture - button-mashing then dragging off before releasing would
// otherwise leave the highlight stuck on with no pointerup ever landing
// on this element to clear it.
//
// onGroupPressEnd takes no argument and unconditionally clears - it used
// to compare the specific group being released against whatever's
// currently pressed (only clearing on a match, to avoid a stale release
// clobbering a newer press), but pattern.tiles(hand, ctx) above is called
// fresh on every render, including the very render onGroupPressStart's
// own setPressedGroup triggers - by the time the finger/mouse actually
// lifts, the onPointerUp handler already bound to a *new* `group` array
// (same tiles, different object) than what got stored in state on
// pointerdown, so the old "does this match?" guard silently never matched
// and the highlight never cleared. A single pointer can only ever be
// pressing one thing at a time, so there's nothing to protect against
// here - always clearing is correct.
function PatternRow({
  pattern,
  tai,
  hand,
  ctx,
  onGroupPressStart,
  onGroupPressEnd,
}: {
  pattern: TaiPattern;
  tai: number;
  hand: ResolvedHand;
  ctx: GameContext;
  onGroupPressStart: (group: Tile[]) => void;
  onGroupPressEnd: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = pattern.tiles?.(hand, ctx);
  // A dot where this pattern's rule isn't the house list's, so a custom
  // number at the table is visibly one.
  const ladder = ladderOf(pattern.id);
  const custom =
    !!ctx.rules &&
    ctx.rules.engine === "custom" &&
    (isRuleChanged(pattern.id, ctx.rules.patterns[pattern.id]) || (!!ladder && isLadderChanged(ctx.rules, ladder.id)));
  const customMark = custom && <span className="custom-rule-dot" title="Custom farn rule (設定)" aria-label="custom rule" />;
  // Counted more than once (二連刻 twice, 大三連刻 over three overlapping
  // windows…): "30 × 3", so a stacked total reads as one value times a count.
  const perRule = PATTERN_CATALOG[pattern.id]?.value.kind === "per" ? (ctx.rules ?? DEFAULT_TAI_RULES).patterns[pattern.id] : undefined;
  const times = perRule && perRule.tai > 0 ? Math.round(tai / perRule.tai) : 1;
  const timesMark = times > 1 && (
    <span className="scoring-pattern-times" title={`${perRule!.tai} farn × ${times}`}>
      {perRule!.tai} × {times}
    </span>
  );
  if (!rows || rows.length === 0) {
    return (
      <div className="pattern-row">
        <div className="scoring-pattern-row" title={pattern.caveat}>
          <PatternName name={patternDisplayName(pattern, hand)} />
          <span className="scoring-pattern-meta">
            {customMark}
            {timesMark}
            <span className="scoring-pattern-tai">{tai}<span className="visually-hidden"> farn</span></span>
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="pattern-row">
      <button type="button" className="scoring-pattern-row" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} title={pattern.caveat}>
        <PatternName name={patternDisplayName(pattern, hand)} expand={expanded ? "open" : "closed"} />
        <span className="scoring-pattern-meta">
          {customMark}
          {timesMark}
          <span className="scoring-pattern-tai">{tai}<span className="visually-hidden"> farn</span></span>
        </span>
      </button>
      <CollapsiblePanel open={expanded}>
        <div className="scoring-pattern-tiles">
          {/* One row per matched instance (see TaiPattern.tiles) - a
              stacking pattern with several instances (e.g. 3 separate
              步步高 windows) renders as 3 separate rows, rather than every
              instance's melds all wrapping together into one undifferentiated
              block. */}
          {rows.map((row, i) => (
            <div className="breakdown-groups" key={i}>
              {row.map((group, j) => (
                <span
                  className="breakdown-group"
                  key={j}
                  onPointerDown={() => onGroupPressStart(group)}
                  onPointerUp={onGroupPressEnd}
                  onPointerCancel={onGroupPressEnd}
                  onPointerLeave={onGroupPressEnd}
                >
                  {group.map((t, k) => (
                    <TileGlyphSpan key={k} tile={t} />
                  ))}
                </span>
              ))}
            </div>
          ))}
        </div>
      </CollapsiblePanel>
    </div>
  );
}

// In a 嚦咕嚦咕 hand (see isEightPairsHand), a quad (4 copies of one kind,
// counting as 2 of the 8 pairs - see scoreEightPairs) stays a single 4-tile
// meld in the data model, but displaying it as one block reads like a kong,
// not the two independent pairs it actually is - split it into 2 groups of
// 2, to fit the shape of the hand itself. A real kong elsewhere (ordinary
// hands) is unaffected - isEightPairsHand only ever fires for this one
// special construction.
function displayGroupsFor(hand: ResolvedHand, tiles: Tile[]): Tile[][] {
  return isEightPairsHand(hand) && tiles.length === 4 ? [tiles.slice(0, 2), tiles.slice(2, 4)] : [tiles];
}

// The scored hand's concealed part as display groups, shared by the result's
// CONCEALED box and the hand strip so the two always match. An ordinary
// hand reads melds (after the declared ones) then the pair. In 嚦咕嚦咕 every
// pair is alike - which one the scorer keeps as `pair` is arbitrary - so
// there all the groups are put in plain tile order instead of tacking that
// one pair onto the end.
function concealedDisplayGroups(hand: ResolvedHand, declaredCount: number): { tiles: Tile[]; title: string }[] {
  const groups = [
    ...hand.melds
      .slice(declaredCount)
      .flatMap((meld) => displayGroupsFor(hand, meld.tiles).map((tiles) => ({ tiles, title: meld.kind as string }))),
    { tiles: hand.pair, title: "Pair" },
  ];
  return isEightPairsHand(hand) ? groups.sort((a, b) => compareTiles(a.tiles[0], b.tiles[0])) : groups;
}

// Whether `group` is the pressed one: by tile membership, not array
// identity - see ScoringBreakdown's pressedGroup comment for why.
function isSameGroup(group: Tile[], pressed: Tile[] | null): boolean {
  return pressed !== null && group.length === pressed.length && group.every((t) => pressed.includes(t));
}

// A resolved hand as its 門前 Declared and 手牌 Concealed boxes, tiles
// grouped meld by meld - the breakdowns' hand view, also used by the
// Recent list.
function HandSections({
  hand,
  declaredCount,
  isWinningInstance,
  isGroupHighlighted = () => false,
  labels = true,
}: {
  hand: ResolvedHand;
  declaredCount: number;
  isWinningInstance: (t: Tile) => boolean;
  isGroupHighlighted?: (group: Tile[]) => boolean;
  /** Recent leaves both boxes unlabelled - green 門前 over grey 手牌 already
      says which is which. */
  labels?: boolean;
}) {
  return (
    <div className="hand-sections">
      {/* Nothing declared (and no bonus tiles): skip the box rather than
          spend a row saying "None". */}
      {(declaredCount > 0 || hand.bonusTiles.length > 0) && (
        <div className="hand-section declared-section">
          {labels && <span className="hand-section-label">Declared</span>}
          <div className="hand-display breakdown-groups">
            {hand.bonusTiles.length > 0 && (
              <span className="breakdown-group bonus-tile-group" title="Bonus tiles">
                {sortBonusTiles(hand.bonusTiles).map((tile, i) => (
                  <BonusGlyphSpan key={i} tile={tile} />
                ))}
              </span>
            )}
            {hand.melds.slice(0, declaredCount).flatMap((meld, i) =>
              displayGroupsFor(hand, meld.tiles).map((group, j) => (
                <span
                  className={["breakdown-group", meld.concealed && "concealed-kong-meld", isGroupHighlighted(group) && "pattern-highlighted"]
                    .filter(Boolean)
                    .join(" ")}
                  key={`${i}-${j}`}
                  title={`${meld.kind}${meld.concealed ? " (concealed kong)" : ""}`}
                >
                  {group.map((t, k) => (
                    <TileGlyphSpan key={k} tile={t} highlight={isWinningInstance(t)} />
                  ))}
                </span>
              ))
            )}
          </div>
        </div>
      )}
      <div className="hand-section concealed-section">
        {labels && <span className="hand-section-label">Concealed</span>}
        <div className="hand-display breakdown-groups">
          {concealedDisplayGroups(hand, declaredCount).map(({ tiles, title }, i) => (
            <span
              className={`breakdown-group${isGroupHighlighted(tiles) ? " pattern-highlighted" : ""}`}
              key={i}
              title={title}
            >
              {tiles.map((t, k) => (
                <TileGlyphSpan key={k} tile={t} highlight={isWinningInstance(t)} />
              ))}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScoringBreakdown({
  matched,
  hand,
  declaredCount,
  winningTile,
  ctx,
  showHand = true,
  onPressedGroupChange,
  title = "Patterns",
}: {
  matched: ScoreResult["matched"];
  hand: ResolvedHand;
  declaredCount: number;
  winningTile: Tile | null;
  ctx: GameContext;
  /** Render the DECLARED/CONCEALED boxes. The main Scoring result turns
      them off - the hand strip above already shows that decomposition. */
  showHand?: boolean;
  /** Told of every pressed group too, so a breakdown without its own boxes
      can light the group up somewhere else (the hand strip). */
  onPressedGroupChange?: (group: Tile[] | null) => void;
  /** The card's header label - a 嚦咕雙食 hand's second reading names
      itself here rather than in a separate caption. */
  title?: string;
}) {
  // scoring.ts's Tile (unlike the picker's HandTile) has no id to pin down
  // which physical instance was the 食胡 tile, so this only knows its kind -
  // matching every tile of the same kind would highlight extras whenever
  // that kind appears more than once (e.g. inside a quad). When the kind
  // appears in more than one group, highlighting whichever one renders
  // first (declared-then-concealed array order) doesn't necessarily land on
  // the group the scoring actually cared about - e.g. nine gates
  // (1112345678999m111z) completed by 9m scores 對碰 (shanpon: pair→
  // triplet), which is about the 999m triplet, but 9m also sits at the edge
  // of the 789m run that happens to render first, highlighting the wrong
  // one even though the tai is correct either way. Searching in priority
  // order instead - pair (單騎/tanki) first, then triplet/kong (對碰/暗刻
  // chain/quads), then run (嵌張/邊張/ordinary two-sided) - picks whichever
  // group is the most specific/notable completion role, matching the
  // pattern that's actually likely to have scored.
  const winningInstance = findWinningTileInstance(hand, declaredCount, winningTile);
  const isWinningInstance = (t: Tile): boolean => t === winningInstance;
  // The one meld/pair group (if any) currently being pressed under an
  // expanded pattern's breakdown below - momentary, not the same as that
  // row's own expanded/collapsed state (see PatternRow's own comment).
  // Every TaiPattern.tiles implementation derives its groups by filtering
  // hand.melds/hand.pair's own arrays rather than fabricating new Tile
  // objects (see e.g. wholeHandGroupsFlat and the rest of scoring.ts), and
  // each returned group is always exactly one meld's own tiles array or
  // hand.pair itself, never a hand-built combination of pieces from more
  // than one (see TaiPattern.tiles' own doc comment - "one group per
  // relevant unit"). So a pressed group's *tiles* are the very same Tile
  // object references as some meld.tiles/hand.pair below, even when the
  // outer array isn't (e.g. 將眼's 嚦咕嚦咕 variant and displayGroupsFor
  // below both independently slice() the same quad meld.tiles into 2
  // halves - two different array objects, but slice() carries the
  // original elements through unchanged, so each half's 2 Tile objects
  // are still the exact same instances either way). Matching by tile
  // membership rather than whole-array identity catches that case too,
  // while staying just as precise as reference equality for two
  // genuinely distinct melds that happen to hold equal-*valued* tiles
  // (e.g. two separate 123m runs) - those are still different Tile
  // object instances, so this can't confuse them.
  const [pressedGroup, setPressedGroupState] = useState<Tile[] | null>(null);
  const setPressedGroup = (group: Tile[] | null) => {
    setPressedGroupState(group);
    onPressedGroupChange?.(group);
  };
  const isGroupHighlighted = (group: Tile[]): boolean => isSameGroup(group, pressedGroup);
  // Declaration order (the default) already reads as a rough thematic
  // grouping - PATTERNS is authored one related family at a time - so
  // sorting by tai is opt-in rather than the default, same "toggle changes
  // the view, doesn't change what fired" spirit as the projected-waits
  // list's own score/tile sort toggle. Both tai directions keep their ties
  // in original order for free (Array.prototype.sort is stable).
  const patternSortCycle = ["order", "tai-desc", "tai-asc"] as const;
  type PatternSort = (typeof patternSortCycle)[number];
  const [patternSort, setPatternSort] = useState<PatternSort>("order");
  const displayedMatched =
    patternSort === "order"
      ? matched
      : [...matched].sort((a, b) => (patternSort === "tai-desc" ? b.tai - a.tai : a.tai - b.tai));
  const patternSortLabel: Record<PatternSort, string> = { order: "Sort: order", "tai-desc": "Sort: farn ↓", "tai-asc": "Sort: farn ↑" };
  const patternSortTitle: Record<PatternSort, string> = {
    order: "Sorted in the order they were checked - tap to sort by farn, highest first",
    "tai-desc": "Sorted by farn, highest first - tap to sort by farn, lowest first",
    "tai-asc": "Sorted by farn, lowest first - tap to sort by the order they were checked",
  };
  return (
    <>
      {showHand && (
        <HandSections
          hand={hand}
          declaredCount={declaredCount}
          isWinningInstance={isWinningInstance}
          isGroupHighlighted={isGroupHighlighted}
        />
      )}
      <div className="waits breakdown-list">
        <div className="patterns-header">
          <span className="waits-label">{title}</span>
          {matched.length > 1 && (
            <button
              type="button"
              className="projected-sort-toggle"
              onClick={() => setPatternSort((s) => patternSortCycle[(patternSortCycle.indexOf(s) + 1) % patternSortCycle.length])}
              title={patternSortTitle[patternSort]}
            >
              {patternSortLabel[patternSort]}
            </button>
          )}
          {/* This reading's own sum - the hand's total for an ordinary hand,
              one reading's share for 嚦咕雙食. */}
          {/* Laid out like a pattern row's tai, so the subtotal sits right
              above the tai column. */}
          <span className="scoring-pattern-meta patterns-subtotal-meta">
            <span className="patterns-subtotal" title="Sum of these patterns">
              {matched.reduce((sum, m) => sum + m.tai, 0)}
              <span className="visually-hidden"> farn</span>
            </span>
          </span>
        </div>
        {matched.length === 0 ? (
          <span className="hint">No patterns matched yet — this is an early version, more get added over time.</span>
        ) : (
          displayedMatched.map(({ pattern, tai }) => (
            <PatternRow
              key={pattern.id}
              pattern={pattern}
              tai={tai}
              hand={hand}
              ctx={ctx}
              onGroupPressStart={setPressedGroup}
              onGroupPressEnd={() => setPressedGroup(null)}
            />
          ))
        )}
      </div>
    </>
  );
}

// One tenpai wait's projected outcome: the tile that would complete the
// concealed hand, and the score the whole hand lands on if it does (with
// that tile taken as the 食胡 tile - see the projectedWaits memo). `result`
// is null only if scoreParsedHand somehow rejects a hand getWaits already
// vouched for as structurally complete - not expected, but surfaced rather
// than swallowed.
interface ProjectedWait {
  wait: Tile;
  result: ScoreResult | null;
  /** Scored by another style's engine (HK…) instead of `result`. */
  styleScore?: StyleScore | null;
  error: string | null;
  live: number; // copies of `wait` not already in this hand or its discard
}

// A wait's total, in whichever style scored it (null: not scoreable).
const waitTotal = (pw: ProjectedWait): number | null => pw.result?.total ?? pw.styleScore?.total ?? null;

// The same as projectWaits, for a style scored by its engine (HK…): its
// own waits at its hand's size, each scored as the winning tile. A wait
// short of the table's least win (HK's 起糊) still shows, marked by its
// score's isWin.
function projectStyleWaits(
  concealed: Tile[],
  declaredMelds: ParsedScoringHand["declaredMelds"],
  bonusTiles: ParsedScoringHand["bonusTiles"],
  engine: AnyStyleEngine,
  rules: unknown,
  situation: Record<string, unknown>,
  copiesUsed: (tile: Tile) => number
): ProjectedWait[] {
  return engine
    .waits(concealed, engine.shape.melds - declaredMelds.length, rules)
    .map((wait: Tile): ProjectedWait => {
      const live = Math.max(0, 4 - copiesUsed(wait));
      const parsed: ParsedScoringHand = { declaredMelds, freeTiles: [...concealed, wait], bonusTiles };
      try {
        return { wait, result: null, styleScore: engine.score(parsed, { ...situation, winningTile: wait }, rules), error: null, live };
      } catch (e) {
        return { wait, result: null, styleScore: null, error: e instanceof Error ? e.message : "Could not score hand", live };
      }
    })
    .sort((a: ProjectedWait, b: ProjectedWait) => SUIT_ORDER.indexOf(a.wait.suit) - SUIT_ORDER.indexOf(b.wait.suit) || a.wait.rank - b.wait.rank);
}

// Every tile that completes `concealed` (alongside the declared melds),
// each scored as the 食胡 tile. `copiesUsed` counts how many of a kind the
// player can already see in their own hand (plus the discard, when
// projecting a discard) - getWaits only counts copies within the concealed
// tiles it's given, so a wait kind whose remaining copies are all sitting
// in a declared meld (or the discard) is structurally a wait but physically
// impossible to draw. Those dead waits are kept with `live` 0 rather than
// dropped, so the UI can grey them out instead of leaving a wait mysteriously
// missing. Returned in canonical tile order (suit then rank).
function projectWaits(
  concealed: Tile[],
  declaredMelds: ParsedScoringHand["declaredMelds"],
  bonusTiles: ParsedScoringHand["bonusTiles"],
  ctx: GameContext,
  copiesUsed: (tile: Tile) => number
): ProjectedWait[] {
  return getWaits(concealed, MELDS_REQUIRED - declaredMelds.length)
    .map((wait): ProjectedWait => {
      const live = Math.max(0, 4 - copiesUsed(wait));
      const parsed: ParsedScoringHand = { declaredMelds, freeTiles: [...concealed, wait], bonusTiles };
      try {
        // Each wait is, by definition, the tile that completed the hand -
        // score it as the 食胡 tile regardless of any long-press mark (the
        // marked tile, if any, isn't the completing one while tenpai).
        return { wait, result: scoreParsedHand(parsed, { ...ctx, winningTile: wait }), error: null, live };
      } catch (e) {
        return { wait, result: null, error: e instanceof ScoringError ? e.message : "Could not score hand", live };
      }
    })
    .sort((a, b) => SUIT_ORDER.indexOf(a.wait.suit) - SUIT_ORDER.indexOf(b.wait.suit) || a.wait.rank - b.wait.rank);
}

// Highest tai first, ties in tile order, with dead waits (0 left) sunk to
// the bottom whatever they'd score. Re-sorts a copy, so callers can keep
// the canonically ordered original.
function sortByScore(waits: ProjectedWait[]): ProjectedWait[] {
  return [...waits].sort(
    (a, b) =>
      Number(b.live > 0) - Number(a.live > 0) ||
      (waitTotal(b) ?? -1) - (waitTotal(a) ?? -1) ||
      SUIT_ORDER.indexOf(a.wait.suit) - SUIT_ORDER.indexOf(b.wait.suit) ||
      a.wait.rank - b.wait.rank
  );
}

// One discard from a full hand that leaves it tenpai, with each resulting
// wait already scored. `liveTotal` is how many tiles left in the wall could
// complete it (as far as this hand can see); `topTai` the best of the live
// completions, null when every wait is dead.
interface DiscardOption {
  discard: Tile;
  waits: ProjectedWait[]; // sorted by score
  liveTotal: number;
  topTai: number | null;
  /** No live wait reaches the table's least win (HK's 起糊): topTai is the best short one. */
  short?: boolean;
}

// A wait that counts as a win here (every HKTW wait; another style's only at its 起糊).
const waitWins = (pw: ProjectedWait) => pw.styleScore?.isWin !== false;

// One row of the full-hand "discard options" list: discard tile → its waits,
// live tile count and best tai, expanding to a ProjectedWaitRow per wait.
// Same collapsed-by-default idiom as ProjectedWaitRow itself.
// How many discard options show before "Show all".
const DISCARDS_SHOWN = 5;

function DiscardOptionRow({
  option,
  declaredCount,
  ctx,
  styleLabel,
}: {
  option: DiscardOption;
  declaredCount: number;
  ctx: GameContext;
  /** Another style's (HK…): its unit, and its waits' own breakdowns. */
  styleLabel?: StyleLabel;
}) {
  const unitWord = styleLabel?.unit ?? "farn";
  const [expanded, setExpanded] = useState(false);
  // CollapsiblePanel keeps its content mounted, and each wait row carries a
  // full ScoringBreakdown - across every discard that's dozens of hidden
  // breakdowns re-rendering on each context toggle. So the waits only mount
  // on first open, then stay mounted so collapsing still animates.
  const [opened, setOpened] = useState(false);
  const { discard, waits, liveTotal, topTai, short } = option;
  // A long wait list (e.g. 十三么's 13-way wait) would swamp the summary
  // line - fall back to a count past what fits on one line at phone width.
  const showGlyphs = waits.length <= 6;
  return (
    <div className={`projected-wait${topTai === null ? " dead-wait" : ""}`}>
      <button
        type="button"
        className="projected-wait-head discard-option-head"
        onClick={() => {
          setExpanded((e) => !e);
          setOpened(true);
        }}
        aria-expanded={expanded}
        aria-label={`Discard ${tileLabel(discard)}: ${waits.length} wait${waits.length === 1 ? "" : "s"}, ${liveTotal} live tile${liveTotal === 1 ? "" : "s"}, ${topTai === null ? "all waits dead" : `up to ${topTai} ${unitWord}`}, tap for waits`}
      >
        <TileGlyphSpan tile={discard} />
        <span className="discard-arrow">→</span>
        <span className="discard-option-waits">
          {showGlyphs
            ? waits.map((pw) => (
                <span key={tileKey(pw.wait)} className={pw.live === 0 ? "dead-wait" : undefined}>
                  <TileGlyphSpan tile={pw.wait} />
                </span>
              ))
            : `${waits.length} waits`}
        </span>
        <span className="discard-option-score">
          {/* No "tai" unit, to keep the rows quiet - the title and
              aria-label spell it out. */}
          <span className="discard-option-live" title="Live tiles across these waits">
            {liveTotal} left
          </span>
          <span className={`projected-wait-tai${short ? " is-short" : ""}`} title={topTai === null ? "Every wait is dead" : short ? `No live wait reaches the table's least win` : `Best ${unitWord} among the live waits`}>
            {topTai === null ? "dead" : `best ${topTai}`}
          </span>
          <span className={`projected-wait-caret${expanded ? " open" : ""}`} aria-hidden="true">
            ▸
          </span>
        </span>
      </button>
      <CollapsiblePanel open={expanded}>
        {opened && (
          <div className="discard-option-detail">
            {waits.map((pw) => (
              <ProjectedWaitRow key={tileKey(pw.wait)} projected={pw} declaredCount={declaredCount} ctx={ctx} styleLabel={styleLabel} />
            ))}
          </div>
        )}
      </CollapsiblePanel>
    </div>
  );
}

// One row of the near-complete "if this wait completes the hand" list: a
// tap-to-expand summary (wait tile + total tai) over the full
// ScoringBreakdown for that completion, including 嚦咕雙食's second reading
// when scoreParsedHand returns one. Collapsed by default so a hand with
// many waits stays scannable.
function ProjectedWaitRow({
  projected,
  declaredCount,
  ctx,
  styleLabel,
}: {
  projected: ProjectedWait;
  declaredCount: number;
  ctx: GameContext;
  styleLabel?: StyleLabel;
}) {
  const [expanded, setExpanded] = useState(false);
  const { wait, result, styleScore, error, live } = projected;
  const total = waitTotal(projected);
  const unitWord = styleLabel?.unit ?? "farn";
  // Short of the table's least win (HK's 起糊): shown, but marked.
  const short = !!styleScore && !styleScore.isWin;
  // Each wait's own effective context - same override the projectedWaits
  // memo itself applies before scoring (see ScoringPanel), since PatternRow
  // needs a ctx with winningTile pinned to THIS row's wait, not whatever
  // the ambient hand's own marked 食胡 tile happens to be.
  const waitCtx: GameContext = { ...ctx, winningTile: wait };
  return (
    <div className={`projected-wait${live === 0 ? " dead-wait" : ""}`}>
      <button
        type="button"
        className="projected-wait-head"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        aria-label={`${tileLabel(wait)} (${live === 0 ? "dead, no copies left to draw" : `${live} left`}) — ${total !== null ? `${total} ${unitWord}${short ? `, ${styleScore?.notWinReason ?? "not a win"}` : ""}` : "not scoreable"}, tap for breakdown`}
      >
        <TileGlyphSpan tile={wait} />
        <span
          className="projected-wait-live"
          title={
            live === 0
              ? "Dead wait - all 4 copies are already in your hand (or the tile just discarded)"
              : "Copies left to draw"
          }
        >
          {live} left
        </span>
        <span className={`projected-wait-tai${short ? " is-short" : ""}`} title={short ? (styleScore?.notWinReason ?? "Not a win") : unitWord === "farn" ? "Farn" : unitWord}>
          {total ?? "—"}
        </span>
        <span className={`projected-wait-caret${expanded ? " open" : ""}`} aria-hidden="true">
          ▸
        </span>
      </button>
      <CollapsiblePanel open={expanded}>
        {error ? (
          <span className="error">{error}</span>
        ) : styleScore && styleLabel ? (
          <div className="style-breakdown">
            {short && <div className="hint">{styleScore.notWinReason ?? "Not a win"}</div>}
            <StyleLines score={styleScore} label={styleLabel} />
          </div>
        ) : result ? (
          <>
            <ScoringBreakdown
              matched={result.matched}
              hand={result.hand}
              declaredCount={declaredCount}
              winningTile={wait}
              ctx={waitCtx}
            />
            {result.second && (
              <>
                <div className="reading-and" title="嚦咕雙食 - the same tiles also read as an ordinary hand, and both readings score">
                  and
                </div>
                <ScoringBreakdown
                  matched={result.second.matched}
                  hand={result.second.hand}
                  declaredCount={0}
                  winningTile={wait}
                  ctx={waitCtx}
                />
              </>
            )}
          </>
        ) : null}
      </CollapsiblePanel>
    </div>
  );
}

// This models the table, not a text format: 手牌區 (concealed hand) is a
// plain multiset of tiles still to be decomposed, and 門前牌區 (declared
// melds) is a list of already-fixed groups - exactly mahjong.ts's
// freeTiles/declaredMelds split, just built by tapping instead of typed
// notation (see scoring.ts's parseScoringHand for the equivalent text
// grammar, still used by scoreHand/tests).
// Small line icons for the Scoring toolbar's Reset / Scan / Photos buttons.
// The toolbar's Reset, with a second-tap confirmation: the first tap arms
// it (red, "Confirm"), a second tap within a few seconds resets. Disarms on
// its own after that, or on a tap anywhere else - a stray tap never wipes a
// hand.
const RESET_ARM_MS = 3000;

// Two-tap confirmation shared by the destructive buttons: `press` arms on
// the first tap and runs `onConfirm` on the second; it disarms after
// RESET_ARM_MS, on a tap anywhere else, or when the button disables.
function useArmedConfirm(disabled?: boolean) {
  const [armed, setArmed] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), RESET_ARM_MS);
    const onPointerDown = (e: PointerEvent) => {
      if (!buttonRef.current?.contains(e.target as Node)) setArmed(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [armed]);
  useEffect(() => {
    if (disabled) setArmed(false);
  }, [disabled]);
  const press = (onConfirm: () => void) => {
    if (armed) {
      setArmed(false);
      onConfirm();
    } else setArmed(true);
  };
  return { armed, buttonRef, press };
}

function ConfirmResetButton({ onConfirm, disabled, title }: { onConfirm: () => void; disabled?: boolean; title: string }) {
  const { armed, buttonRef, press } = useArmedConfirm(disabled);
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`toolbar-button toolbar-reset${armed ? " is-armed" : ""}`}
      title={armed ? "Tap again to reset" : title}
      aria-label={armed ? "Tap again to reset" : "Reset"}
      onClick={() => press(onConfirm)}
      disabled={disabled}
    >
      <ToolbarIcon kind="reset" />
      <span className="toolbar-label">{armed ? "Confirm" : "Reset"}</span>
    </button>
  );
}

// A caption's text action (like 選牌's Clear) with the same two-tap
// confirmation: the first tap turns it into a red "Confirm" pill.
function ConfirmTextAction({ label, onConfirm, title }: { label: string; onConfirm: () => void; title: string }) {
  const { armed, buttonRef, press } = useArmedConfirm();
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`section-action${armed ? " is-armed" : ""}`}
      onClick={() => press(onConfirm)}
      title={armed ? "Tap again to confirm" : title}
    >
      {armed ? "Confirm" : label}
    </button>
  );
}

// On a phone, a hand that wraps grows the card down over the space below
// it (the 選牌 header and the add-to buttons) instead of pushing the picker
// down - the tiles stay exactly where the finger is. Only as far as 6px
// above the picker's first row of tiles; past that the card pushes the
// page down as usual. Done with a negative bottom margin the size of the
// wrapped lines, so the card takes up its one-line height in the page.
// At the page's top too - tiles tapped in from there stay put. What it
// covers (the 選牌 header and its buttons) comes back gradually, never
// in one jump: once the page settles with the card pinned, the covered
// lines are swapped for the same amount of page scroll (nothing on
// screen moves), so scrolling up then reveals the header like any other
// content; at the top (card not pinned), a pull down uncovers it with the
// finger. `released`: the wrapped lines given back to the page that way;
// `releaseTo`: how many to give back at the next fit; `overlapNow`: what
// the card is covering at the moment.
// Shared by Scoring and Waits: `cardRef` the sticky hand card, `getTiles`
// the picker's first row of tiles (its top is the limit), `pickerCollapsed`
// turns it off.
function useCardOverlap(cardRef: React.RefObject<HTMLDivElement | null>, getTiles: () => Element | null | undefined, pickerCollapsed: boolean) {
  const naturalGap = useRef<number | null>(null);
  const released = useRef(0);
  const releaseTo = useRef<number | null>(null);
  const overlapNow = useRef(0);
  const fitCard = () => {
    const card = cardRef.current;
    const next = card?.nextElementSibling as HTMLElement | null | undefined;
    const tiles = getTiles();
    if (!card || !next) return;
    if (naturalGap.current === null) {
      // The space between the card and the 選牌 header (their margins
      // collapse to the larger one), read before any overlap is applied.
      naturalGap.current = Math.max(
        parseFloat(getComputedStyle(card).marginBottom) || 0,
        parseFloat(getComputedStyle(next).marginTop) || 0
      );
    }
    let overlap = 0;
    if (tiles && !pickerCollapsed && window.matchMedia("(max-width: 700px)").matches) {
      // How much taller the boxes are than one line each.
      let extra = 0;
      card.querySelectorAll<HTMLElement>(".hand-display").forEach((box) => {
        const kids = [...box.children].filter((k) => !(k as HTMLElement).classList.contains("box-clear-prompt"));
        if (kids.length < 2) return;
        const rects = kids.map((k) => k.getBoundingClientRect()).filter((r) => r.height > 0);
        if (!rects.length) return;
        const top = Math.min(...rects.map((r) => r.top));
        const bottom = Math.max(...rects.map((r) => r.bottom));
        const line = Math.max(...rects.map((r) => r.height));
        extra += Math.max(0, bottom - top - line);
      });
      released.current = Math.min(extra, Math.max(released.current, releaseTo.current ?? 0));
      extra -= released.current;
      // Room from the card's one-line bottom down to 6px above the tiles -
      // measured from the header, which moves with the page (the card may
      // be pinned), plus the gap the card's margin currently takes away.
      const room = tiles.getBoundingClientRect().top - next.getBoundingClientRect().top + naturalGap.current - 6;
      overlap = Math.max(0, Math.min(Math.round(extra), Math.floor(room)));
    }
    releaseTo.current = null;
    overlapNow.current = overlap;
    // A negative margin collapses with the header's positive one into their
    // sum, so this leaves the gap at naturalGap - overlap.
    const headerMargin = parseFloat(getComputedStyle(next).marginTop) || 0;
    const value = overlap ? `${headerMargin - naturalGap.current - overlap}px` : "";
    if (card.style.marginBottom !== value) card.style.marginBottom = value;
    // The 選牌 header fades as the card slides over it, so no sliver of it
    // is left peeking out from under the card - and it fades back in as it
    // comes out, rather than popping in.
    const covered = Math.max(0, overlap - naturalGap.current) / Math.max(1, next.offsetHeight);
    const opacity = covered > 0 ? String(Math.max(0, 1 - covered * 1.5).toFixed(2)) : "";
    if (next.style.opacity !== opacity) next.style.opacity = opacity;
  };
  useLayoutEffect(fitCard);
  const fitCardRef = useRef(fitCard);
  fitCardRef.current = fitCard;
  useEffect(() => {
    // The card is pinned under the toolbar (its sticky top) - swapping its
    // overlap for page scroll then leaves everything on screen where it is.
    const pinned = () => {
      const card = cardRef.current;
      if (!card || window.scrollY <= 0) return false;
      return card.getBoundingClientRect().top <= parseFloat(getComputedStyle(card).top) + 0.5;
    };
    let touching = false;
    let settleTimer = 0;
    // Once scrolling has stopped (no finger down, no glide), never during
    // it: moving the page in the middle of a scroll fights it on iOS.
    const settle = () => {
      if (touching || !overlapNow.current || !pinned()) return;
      const lines = overlapNow.current;
      releaseTo.current = Infinity;
      fitCardRef.current();
      window.scrollBy(0, lines);
    };
    const scheduleSettle = () => {
      clearTimeout(settleTimer);
      settleTimer = window.setTimeout(settle, 160);
    };
    let pullFrom: number | null = null;
    let pullBase = 0;
    const onTouchStart = (e: TouchEvent) => {
      touching = true;
      clearTimeout(settleTimer);
      pullFrom = window.scrollY <= 0 ? e.touches[0].clientY : null;
      pullBase = released.current;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (pullFrom === null || window.scrollY > 0) return;
      const pull = e.touches[0].clientY - pullFrom;
      if (pull <= 0 || !overlapNow.current) return;
      releaseTo.current = pullBase + pull;
      fitCardRef.current();
    };
    const onTouchEnd = () => {
      touching = false;
      pullFrom = null;
      scheduleSettle();
    };
    window.addEventListener("scroll", scheduleSettle, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      clearTimeout(settleTimer);
      window.removeEventListener("scroll", scheduleSettle);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);
}

// Long-press a filled hand box (not a tile in it - tiles have their own
// long-presses) to be asked, in a small prompt over the box, whether to
// clear just that box. The hand cards have no label line or Clear links to
// spare the room. Spread `handlers` on the box and render `prompt` inside
// it; a box that also has a tap action checks `consumeLongPress()` first,
// since the click that ends a long-press isn't a tap.
function useBoxClear(label: string, empty: boolean, onClear: () => void) {
  const [open, setOpen] = useState(false);
  const press = useRef<{ timer: number | null; x: number; y: number; fired: boolean }>({ timer: null, x: 0, y: 0, fired: false });
  const cancel = () => {
    if (press.current.timer !== null) window.clearTimeout(press.current.timer);
    press.current.timer = null;
  };
  const handlers = {
    onPointerDown: (e: ReactPointerEvent) => {
      cancel();
      press.current.fired = false;
      if (empty || (e.target as Element).closest("button")) return;
      press.current.x = e.clientX;
      press.current.y = e.clientY;
      press.current.timer = window.setTimeout(() => {
        press.current.timer = null;
        press.current.fired = true;
        setOpen(true);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    // No iOS/desktop context menu over the hold.
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  const consumeLongPress = () => {
    const fired = press.current.fired;
    press.current.fired = false;
    return fired;
  };
  const prompt = open && !empty && (
    <div className="box-clear-prompt" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-label={`Clear ${label}?`}>
      <span className="box-clear-question">Clear {label}?</span>
      <button type="button" className="box-clear-cancel" onClick={() => setOpen(false)}>
        Cancel
      </button>
      <button
        type="button"
        className="box-clear-confirm"
        onClick={() => {
          onClear();
          setOpen(false);
        }}
      >
        Clear
      </button>
    </div>
  );
  return { handlers, prompt, consumeLongPress };
}

// The Scoring tab's gestures in one place (the ? on the 選牌 header) -
// several are long-presses, which nothing on screen can show.
const GESTURES: { gesture: string; where: string; does: string }[] = [
  { gesture: "Tap", where: "a picker tile", does: "Add it to 手牌, or declare the picked meld (上 碰 明槓 暗槓) starting at it" },
  { gesture: "Long-press", where: "a picker tile", does: "手牌: add it as the 食胡 (winning) tile · 明槓: declare a 暗槓 instead" },
  { gesture: "Tap", where: "a tile in your hand", does: "Remove it" },
  { gesture: "Long-press", where: "a tile in 手牌", does: "Mark or unmark it as the 食胡 tile" },
  { gesture: "Long-press", where: "a declared kong", does: "Flip it between 明槓 and 暗槓" },
  { gesture: "Tap", where: "an empty part of 門前 / 手牌", does: "Point the picker at that box" },
  { gesture: "Long-press", where: "an empty part of 門前 / 手牌", does: "Clear just that box" },
  { gesture: "Tap", where: "⌫", does: "Take back the last tile, meld or bonus tile added" },
  { gesture: "Long-press", where: "⌫", does: "Clear the box being filled (the outlined one)" },
  { gesture: "Tap twice", where: "Reset / Clear", does: "The first tap turns it red; the second confirms" },
];

function GesturesSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet gestures-sheet" role="dialog" aria-modal="true" aria-label="Gestures" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">Gestures</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-list">
          {GESTURES.map((g, i) => (
            <div className="gesture-row" key={i}>
              <span className="gesture-name">{g.gesture}</span>
              <span className="gesture-text">
                <span className="gesture-where">{g.where}</span>
                {g.does}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// A plain button with the two-tap confirmation (the trainers' stats Reset):
// the first tap turns it red and reads "Confirm".
function ConfirmButton({ label, onConfirm, className, title }: { label: string; onConfirm: () => void; className?: string; title: string }) {
  const { armed, buttonRef, press } = useArmedConfirm();
  return (
    <button
      ref={buttonRef}
      type="button"
      className={[className, "confirm-button", armed && "is-armed"].filter(Boolean).join(" ")}
      onClick={() => press(onConfirm)}
      title={armed ? "Tap again to confirm" : title}
    >
      {armed ? "Confirm" : label}
    </button>
  );
}

// Copies `text`, reporting whether it worked. The Clipboard API only exists
// on a secure (https) page - the dev server on a phone is plain http - so
// without it this falls back to the old select-and-copy, which still works
// there (it must run inside the tap, before any await).
async function copyText(text: string): Promise<boolean> {
  if (!window.isSecureContext || !navigator.clipboard) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(area);
    area.focus();
    area.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Direct share targets for the share menu, each a web address that opens
// the service with the message filled in. Shown on computers (a mouse or
// trackpad) and wherever the browser has no share sheet; a phone's share
// sheet already reaches all of these.
const SHARE_TARGETS: { label: string; href: (url: string, text: string) => string }[] = [
  { label: "WhatsApp", href: (url, text) => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
  { label: "Telegram", href: (url, text) => `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}` },
  {
    label: "Email",
    href: (url, text) => `mailto:?subject=${encodeURIComponent("MJWaits hand")}&body=${encodeURIComponent(`${text}\n${url}`)}`,
  },
  { label: "X", href: (url, text) => `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}` },
];
const SHARE_TARGETS_SHOWN =
  typeof window !== "undefined" && (window.matchMedia("(pointer: fine)").matches || !("share" in navigator));

// Shares a hand as a link. Tapping the icon opens a small menu: Copy link
// (one tap, then it says "Copied"); Share… where the system has a share
// sheet (messages, AirDrop and the rest); and on computers, or without a
// share sheet, direct WhatsApp / Telegram / Email / X (SHARE_TARGETS).
function ShareButton({ url, text, className }: { url: () => string; text: string; className?: string }) {
  // Where the menu goes, on screen: fixed rather than absolute, so the
  // Recent list's collapsible panel (which clips its content) can't cut it
  // off. It closes on scroll rather than following the icon.
  const [menuAt, setMenuAt] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const open = menuAt !== null;
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const toggle = () => {
    if (open) return setMenuAt(null);
    const r = wrapRef.current!.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    // Opens upward when there's no room below for it (the phone tab bar
    // takes the screen's last ~90px).
    const items = 1 + ("share" in navigator ? 1 : 0) + (SHARE_TARGETS_SHOWN ? SHARE_TARGETS.length : 0);
    const roomBelow = window.innerHeight - r.bottom;
    setMenuAt(roomBelow < items * 46 + 100 ? { bottom: window.innerHeight - r.top + 6, right } : { top: r.bottom + 6, right });
  };
  const setOpen = (o: boolean) => !o && setMenuAt(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onScroll = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const copy = async () => {
    const link = url();
    if (await copyText(link)) {
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 1200);
    } else {
      setOpen(false);
      window.prompt("Copy this link", link);
    }
  };
  const systemShare = async () => {
    setOpen(false);
    try {
      await navigator.share({ title: "MJWaits hand", text, url: url() });
    } catch {
      // Dismissed - nothing to do.
    }
  };
  return (
    <span className={["share-wrap", className].filter(Boolean).join(" ")} ref={wrapRef}>
      <button
        type="button"
        className="share-button"
        onClick={toggle}
        aria-label="Share this hand"
        aria-expanded={open}
        title="Share this hand as a link"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12" />
          <path d="M8 7l4-4 4 4" />
          <path d="M6 11H5.5A1.5 1.5 0 0 0 4 12.5v7A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H18" />
        </svg>
      </button>
      {open && (
        <span className="share-menu" role="menu" style={menuAt}>
          <button type="button" role="menuitem" className={copied ? "is-done" : undefined} onClick={copy}>
            {copied ? "Copied ✓" : "Copy link"}
          </button>
          {"share" in navigator && (
            <button type="button" role="menuitem" onClick={systemShare}>
              Share…
            </button>
          )}
          {SHARE_TARGETS_SHOWN &&
            SHARE_TARGETS.map((t) => (
              <button
                key={t.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  const href = t.href(url(), text);
                  if (href.startsWith("mailto:")) window.location.href = href;
                  else window.open(href, "_blank", "noopener");
                }}
              >
                {t.label}
              </button>
            ))}
        </span>
      )}
    </span>
  );
}

// One row of the Recent list: the hand decomposed into its 門前 / 手牌
// boxes (the same view as the breakdowns), with its total, age and share
// button in a column beside them. Tap the boxes to load the hand back.
function RecentHandRow({ entry, onLoad, rulesNow }: { entry: RecentHand; onLoad: () => void; rulesNow: string | null }) {
  // Its total was worked out under other tai rules than the ones in use now.
  const otherRules = (entry.rules ?? null) !== rulesNow;
  const resolved = useMemo(() => {
    try {
      const parsed = parseScoringHand(entry.hand);
      const ctx: GameContext = { ...TEST_HAND_BASE_CONTEXT, ...entry.ctx };
      const hand = scoreParsedHand({ ...parsed, bonusTiles: entry.bonus }, ctx).hand;
      const declaredCount = parsed.declaredMelds.length;
      return { hand, declaredCount, winning: findWinningTileInstance(hand, declaredCount, ctx.winningTile) };
    } catch {
      return null; // Saved by an older version and no longer scores - shown without boxes.
    }
  }, [entry]);
  const when = timeAgo(entry.at);
  return (
    <div className="recent-row">
      <button type="button" className="recent-load" onClick={onLoad} title="Load this hand" aria-label={`Load this ${entry.total}-farn hand`}>
        {resolved ? (
          <HandSections
            hand={resolved.hand}
            declaredCount={resolved.declaredCount}
            isWinningInstance={(t) => t === resolved.winning}
            labels={false}
          />
        ) : (
          <code className="dev-code">{entry.hand}</code>
        )}
      </button>
      <div className="recent-meta">
        <span className="recent-total">{entry.total}</span>
        {otherRules && (
          <span className="recent-rules" title="Scored under different farn rules than the ones in use now">
            other rules
          </span>
        )}
        <span className="recent-when">{when}</span>
        <ShareButton url={() => shareUrl(entry)} text={`A ${entry.total}-farn hand on MJWaits`} className="recent-share" />
      </div>
    </div>
  );
}

// How long ago, short: "just now", "5m ago", "3h ago", then the date.
function timeAgo(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
  return new Date(at).toLocaleDateString();
}

// One row of the Calculator's Recent list: the tiles in a grey box (tap to
// load them back), with what the Calculator found, how long ago, and share.
function RecentCalcRow({ entry, onLoad }: { entry: RecentCalcHand; onLoad: () => void }) {
  const tiles = useMemo(() => {
    try {
      return sortTiles(parseHand(entry.hand));
    } catch {
      return [];
    }
  }, [entry.hand]);
  return (
    <div className="recent-row">
      <button type="button" className="recent-load" onClick={onLoad} title="Load this hand" aria-label="Load this hand">
        <div className="hand-sections">
          <div className="hand-section concealed-section">
            <div className="hand-display breakdown-groups">
              <span className="breakdown-group">
                {tiles.map((t, i) => (
                  <TileGlyphSpan key={i} tile={t} />
                ))}
              </span>
            </div>
          </div>
        </div>
      </button>
      <div className="recent-meta">
        <span className="recent-summary">{entry.summary}</span>
        <span className="recent-when">{timeAgo(entry.at)}</span>
        <ShareButton url={() => calcShareUrl(entry.hand, entry.style)} text={`A hand's waits on MJWaits: ${entry.summary}`} className="recent-share" />
      </div>
    </div>
  );
}

// The app's name, centred in the sticky toolbar once the page's own header
// has scrolled away (html.header-hidden, set by App) - like an iOS title
// bar. Tapping it goes back to the top.
// The picker's ⌫: takes back the last tile (or meld, or bonus tile) added.
// Held (`onLongPress`, where given): clears the whole box being filled -
// the click that ends the hold doesn't also take a tile back.
function BackspaceKey({ onClick, onLongPress, disabled }: { onClick: () => void; onLongPress?: () => void; disabled: boolean }) {
  const press = useRef<{ timer: number | null; x: number; y: number; fired: boolean }>({ timer: null, x: 0, y: 0, fired: false });
  // While held: the key fills from the left over LONG_PRESS_MS, so it's
  // plain the box is about to be cleared (let go before it's full to stop).
  const [holding, setHolding] = useState(false);
  const cancel = () => {
    if (press.current.timer !== null) window.clearTimeout(press.current.timer);
    press.current.timer = null;
    setHolding(false);
  };
  useEffect(
    () => () => {
      if (press.current.timer !== null) window.clearTimeout(press.current.timer);
    },
    []
  );
  const holdHandlers = onLongPress
    ? {
        onPointerDown: (e: ReactPointerEvent) => {
          cancel();
          press.current = { timer: null, x: e.clientX, y: e.clientY, fired: false };
          setHolding(true);
          press.current.timer = window.setTimeout(() => {
            press.current.timer = null;
            press.current.fired = true;
            setHolding(false);
            onLongPress();
          }, LONG_PRESS_MS);
        },
        onPointerMove: (e: ReactPointerEvent) => {
          if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) cancel();
        },
        onPointerUp: cancel,
        onPointerCancel: cancel,
        onPointerLeave: cancel,
        onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      }
    : {};
  return (
    <button
      type="button"
      className={`backspace-key${holding ? " is-holding" : ""}`}
      style={{ "--hold-ms": `${LONG_PRESS_MS}ms` } as React.CSSProperties}
      onClick={() => {
        if (press.current.fired) {
          press.current.fired = false;
          return;
        }
        onClick();
      }}
      {...holdHandlers}
      disabled={disabled}
      aria-label="Remove the last tile added"
      title={onLongPress ? "Remove the last tile added (hold: clear the box)" : "Remove the last tile added"}
    >
      <svg width="26" height="20" viewBox="0 0 26 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8l-6.5-8z" />
        <path d="M12 6.5l7 7M19 6.5l-7 7" />
      </svg>
    </button>
  );
}

// "Cleared 手牌 · Undo" over the tab bar for a few seconds after holding ⌫
// clears a box - the hold has no confirm, so a slip costs one tap to undo.
// `show(text, undo)` offers it (replacing any earlier one); `dismiss()`
// withdraws it (the box was filled again, so there's nothing to put back).
function useUndoToast() {
  const [offer, setOffer] = useState<{ id: number; text: string; undo: () => void } | null>(null);
  const timer = useRef(0);
  const seq = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const dismiss = () => {
    window.clearTimeout(timer.current);
    setOffer(null);
  };
  const show = (text: string, undo: () => void) => {
    window.clearTimeout(timer.current);
    const id = ++seq.current;
    setOffer({ id, text, undo });
    timer.current = window.setTimeout(() => setOffer((o) => (o?.id === id ? null : o)), 6000);
  };
  const toast =
    offer &&
    createPortal(
      <div className="undo-toast" role="status" key={offer.id}>
        <span className="undo-toast-text">{offer.text}</span>
        <button
          type="button"
          className="undo-toast-action"
          onClick={() => {
            offer.undo();
            dismiss();
          }}
        >
          Undo
        </button>
      </div>,
      document.body
    );
  return { show, dismiss, offered: offer !== null, toast };
}

function ToolbarLogo() {
  return (
    <button type="button" className="toolbar-logo" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top" tabIndex={-1}>
      MJWaits
    </button>
  );
}

function ToolbarIcon({ kind }: { kind: "reset" | "camera" | "photos" | "wand" | "rotate-left" | "rotate-right" | "swap" | "settings" }) {
  return (
    <svg className="toolbar-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "reset" && (
        <>
          <path d="M4 12a8 8 0 1 0 2.4-5.7" />
          <path d="M4 4v4.5h4.5" />
        </>
      )}
      {kind === "camera" && (
        <>
          <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.5-2h5.6l1.5 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
          <circle cx="12" cy="13" r="3.3" />
        </>
      )}
      {kind === "photos" && (
        <>
          <rect x="3.5" y="5" width="17" height="14" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="M20.5 16l-5-5-8 8" />
        </>
      )}
      {kind === "rotate-left" && (
        <>
          <path d="M5 13a7 7 0 1 0 2.1-5" />
          <path d="M5 4v4h4" />
        </>
      )}
      {kind === "rotate-right" && (
        <>
          <path d="M19 13a7 7 0 1 1-2.1-5" />
          <path d="M19 4v4h-4" />
        </>
      )}
      {kind === "swap" && (
        <>
          <path d="M4 8h15M15.5 4.5L19 8l-3.5 3.5" />
          <path d="M20 16H5M8.5 12.5L5 16l3.5 3.5" />
        </>
      )}
      {kind === "wand" && (
        <>
          <path d="M4 20L15 9" />
          <path d="M13.5 7.5l3 3" />
          <path d="M18 2.5v4M16 4.5h4" />
          <path d="M9 3v3M7.5 4.5h3" />
          <path d="M19.5 11v3M18 12.5h3" />
        </>
      )}
      {kind === "settings" && (
        <>
          <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="12" r="2" />
          <circle cx="17" cy="17" r="2" />
        </>
      )}
    </svg>
  );
}

// A test hand the hidden developer sheet asked the Scoring tab to load; the
// nonce makes picking the same hand twice still count as a new request.
interface TestHandRequest {
  hand: TestHand;
  /** Flowers / seasons to set too - a shared or recent hand can have them. */
  bonus?: BonusTile[];
  nonce: number;
}

function ScoringPanel({
  testHandRequest,
  onTestHandLoaded,
  canRecord,
  recordRules,
  ledgerSettings,
  onRecord,
  forScores,
  onCancelForScores,
  taiRules,
  ruleStore,
  onSaveRuleStore,
  incomingRules,
  onIncomingRulesHandled,
  style = "hktw",
  styleRules,
  onStyleRules,
}: {
  testHandRequest: TestHandRequest | null;
  onTestHandLoaded: () => void;
  // A Scores game is in progress, so a scored hand can be sent to it.
  canRecord: boolean;
  // The Ledger game's own 設定, when recording a plain Scoring hand into it.
  recordRules?: unknown;
  // That game's 設定 as they stand: what it adds itself (底, 莊/連莊, 雙響/三響)
  // comes out of a hand sent to it.
  ledgerSettings: ScoreSettings | null;
  onRecord: (request: Omit<RecordRequest, "nonce">) => void;
  // Opened from a Scores 食胡 sheet to work out one winner's hand: start
  // fresh with that game's winds (and 自摸), say who it's for, and send the
  // result straight back.
  forScores?: ScoreHandRequest | null;
  onCancelForScores?: () => void;
  // The tai rules in use (設定) - the active named set, or the house list -
  // applied to every score this tab works out (the result, the waits and
  // discard lists). App holds the sets so the developer sheet and a shared
  // rules link reach them too.
  taiRules: { rules: TaiRules; corrupt: boolean; name: string };
  ruleStore: RuleSetStore;
  onSaveRuleStore: (store: RuleSetStore, engine: TaiRules["engine"]) => void;
  // Rules opened from a shared link (#r=…), to review in the sheet.
  incomingRules?: { name: string | null; rules: TaiRules } | null;
  onIncomingRulesHandled?: () => void;
  // The style the tab scores in (港台 16 tiles in 台, 港式 13 in 番, …).
  // HKTW is this panel's own 台 scoring; any other style's engine and UI
  // come from the registries (shared/engine/styles, src/styles), so a new
  // style needs nothing here.
  style?: MjStyle;
  // That style's table rules (unused for HKTW, which has taiRules).
  styleRules?: unknown;
  onStyleRules?: (rules: unknown) => void;
}) {
  const engine = engineFor(style);
  const styleUi = STYLE_UI[style];
  // A registry style, scored by its engine and shown by the shared parts.
  const otherStyle = !engine.builtIn;
  const shape = engine.shape;
  const rulesForStyle = styleRules ?? engine.defaultRules;
  const scanShape = useMemo(() => scanShapeOf(engine, rulesForStyle), [engine, rulesForStyle]);
  // Flowers and seasons in play (HKTW always; HK unless its rules take them out).
  const usesBonus = !otherStyle || engine.play(rulesForStyle).bonusTiles;
  // Its situation: 自摸 and its own extras (winds are the shared pickers).
  const [styleSituation, setStyleSituation] = useState<Record<string, unknown> & { selfDraw: boolean }>(() => ({ selfDraw: false, ...engine.defaultSituation }));
  const [styleRulesOpen, setStyleRulesOpen] = useState(false);
  const [concealedTiles, setConcealedTiles] = useState<HandTile[]>([]);
  // The 選牌 header's Sort toggle, like Waits': on (the default), 手牌 is
  // shown sorted; off, in the order the tiles went in (concealedTiles keeps
  // that order - a scan or a link comes in sorted).
  const [sortMode, setSortMode] = useState(true);
  const shownConcealed = useMemo(() => (sortMode ? (sortTiles(concealedTiles) as HandTile[]) : concealedTiles), [concealedTiles, sortMode]);
  const [declaredMelds, setDeclaredMelds] = useState<DeclaredMeldTile[]>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  // A shared rules link opens the sheet with them, to review before saving.
  useEffect(() => {
    if (incomingRules) setRulesOpen(true);
  }, [incomingRules]);
  // The current hand's total under some other rules - the 設定 sheet's live
  // preview of a draft. null while the hand isn't complete or doesn't score.
  const previewTotal = (rules: TaiRules): number | null => {
    if (totalTiles !== requiredSize) return null;
    const parsed: ParsedScoringHand = {
      declaredMelds: declaredMelds.map(({ kind, concealed, tiles }) => ({ kind, concealed, tiles })),
      freeTiles: concealedTiles.map(({ id: _id, ...tile }) => tile),
      bonusTiles,
    };
    try {
      return scoreParsedHand(parsed, { ...ctx, rules }).total;
    } catch {
      return null;
    }
  };
  // 槓摸/搶槓's tai-by-count, for their buttons' tooltips.
  const kongDrawTable = taiRules.rules.patterns["kong-draw"]?.table ?? [];
  const robKongTable = taiRules.rules.patterns["rob-kong"]?.table ?? [];
  // 天叮/地叮/天胡/地胡/人胡 all need a hand with no declared meld at all
  // (see isFullyConcealed in scoring.ts) - a concealed kong (暗槓) included:
  // it's declared on a turn of your own, so it's not your first any more.
  const hasDeclaredMeld = declaredMelds.length > 0;
  // Bonus tiles (flowers/seasons) live in 門前牌區 alongside declared melds
  // (see BonusTile's doc comment in scoring.ts) but aren't melds themselves
  // and don't count toward hand completeness - kept as separate state rather
  // than folded into declaredMelds. A standard set has exactly one physical
  // copy of each kind+rank, so no counter/id is needed - the pair itself is
  // a stable enough key.
  const [bonusTiles, setBonusTiles] = useState<BonusTile[]>([]);
  const [meldKind, setMeldKind] = useState<MeldPickerKind>("run");
  const [seatWind, setSeatWind] = useState<Wind>(1);
  const [roundWind, setRoundWind] = useState<Wind>(1);
  const [selfDraw, setSelfDraw] = useState(false);
  const [riichi, setRiichi] = useState<RiichiState>("none");
  const [instantWin, setInstantWin] = useState(false);
  const [eatRiichi, setEatRiichi] = useState(false);
  // Tapping 叮 advances it through none -> 叮 -> 天叮 -> 地叮 -> none...;
  // 一發 only makes sense (and only scores) once riichi is declared, so
  // stepping back to "none" resets it rather than leaving a stale true
  // value stuck behind its own disabled button with no way to un-toggle
  // it. 食叮 is left alone here - unlike 一發, it scores its flat 5 tai
  // regardless of whether 叮 is declared at all, per the user's own house
  // rule, so there's no "riichi went back to none" case to reset it for.
  // With an open declared meld, 天叮/地叮 are skipped entirely (not just
  // their own tai zeroed - see scoring.ts) since they're unreachable: the
  // cycle only ever lands on none/叮 in that case, rather than disabling
  // the whole button, since plain 叮 is still perfectly legal with a call.
  // The button itself is fully disabled whenever 天胡/地胡/人胡 is active
  // (see its own JSX below), so this branch is mostly defensive - mirrors
  // cycleHeavenlyWin's own reciprocal clearing of riichi.
  const cycleRiichi = () => {
    const reachable: RiichiState[] = hasDeclaredMeld ? ["none", "riichi"] : RIICHI_CYCLE;
    setRiichi((prev) => {
      const fromIdx = reachable.indexOf(prev);
      const next = reachable[(fromIdx === -1 ? 0 : fromIdx + 1) % reachable.length];
      if (next === "none") setInstantWin(false);
      else setHeavenlyWin("none");
      return next;
    });
  };
  const [earlyWin, setEarlyWin] = useState<EarlyWinState>("none");
  // 四子內/七子內/十子內 (won within the first N discards) and 河底撈魚/
  // 海底撈月 (won on the very last tile) are mutually exclusive by
  // definition - the wall can't be both nearly full and exhausted at once
  // - so activating either cycle clears the other back to "none". 天胡/地胡/
  // 人胡 take their place (the house rule: they don't stack), so the two
  // clear each other too.
  const cycleEarlyWin = () => {
    const next = EARLY_WIN_CYCLE[(EARLY_WIN_CYCLE.indexOf(earlyWin) + 1) % EARLY_WIN_CYCLE.length];
    if (next !== "none") {
      setLastTileWin("none");
      setHeavenlyWin("none");
    }
    setEarlyWin(next);
  };
  const [multiWin, setMultiWin] = useState<MultiWinState>("none");
  const [heavenlyWin, setHeavenlyWin] = useState<HeavenlyWinState>("none");
  // 天胡 forces 自摸 on (the dealer's initial deal - inherently self-drawn);
  // 地胡 forces it off (this house rule's 地胡 is winning off the dealer's
  // very first discard - claimed, not self-drawn, joining 搶槓/雙響/三響's
  // group); 人胡 (self-drawn or claimed) is left unlinked either way. All 3 (天胡/地胡/人胡) are also mutually exclusive with
  // 河底撈魚/海底撈月 - both describe extreme ends of the hand (won on
  // essentially the very first tile vs. the very last one),
  // so activating any of the 3 clears lastTileWin, same shape as
  // cycleEarlyWin/cycleLastTileWin's own exclusion below. The deactivate
  // helpers are called before setHeavenlyWin so this transition's own
  // authoritative next value - set last - always wins over anything a
  // helper's (stale, pre-transition) heavenlyWin check might otherwise
  // clear it back to (see deactivateSelfDrawGroup/deactivateClaimedWinGroup
  // below).
  const cycleHeavenlyWin = () => {
    const next = HEAVENLY_WIN_CYCLE[(HEAVENLY_WIN_CYCLE.indexOf(heavenlyWin) + 1) % HEAVENLY_WIN_CYCLE.length];
    if (next === "heaven") deactivateClaimedWinGroup();
    else if (next === "earth") deactivateSelfDrawGroup();
    if (next !== "none") {
      setLastTileWin("none");
      setEarlyWin("none"); // see cycleEarlyWin's own comment
      // 天胡/地胡/人胡 block the whole 叮 family (see scoring.ts) - winning
      // on the very first opportunity leaves no prior turn to have
      // declared riichi on at all, not even plain 叮.
      setRiichi("none");
      setInstantWin(false);
    }
    setHeavenlyWin(next);
  };
  const [lastTileWin, setLastTileWin] = useState<LastTileWinState>("none");
  const cycleLastTileWin = () => {
    const next = LAST_TILE_WIN_CYCLE[(LAST_TILE_WIN_CYCLE.indexOf(lastTileWin) + 1) % LAST_TILE_WIN_CYCLE.length];
    if (next !== "none") {
      setEarlyWin("none"); // see cycleEarlyWin's own comment
      setHeavenlyWin("none"); // mutually exclusive with 天胡/地胡/人胡 - see cycleHeavenlyWin's own comment
    }
    setLastTileWin(next);
    if (!isSelfDrawLastTileWin(lastTileWin) && isSelfDrawLastTileWin(next)) deactivateClaimedWinGroup();
  };
  const [flowerDraw, setFlowerDraw] = useState(0);
  const [kongDraw, setKongDraw] = useState(0);
  const [robKong, setRobKong] = useState(0);
  // 莊 (連莊) - independent of every self-draw/claimed-win signal above
  // (a dealer can extend their streak by either self-drawing or claiming a
  // discard, so this has no business joining either mutual-exclusion
  // group). Tapping the button itself toggles between inactive (0) and
  // just-active-with-no-streak-yet (1, shown as plain "莊", 1 tai); +/- then
  // step it further into 莊連1/莊連2/... (shown with the streak number,
  // 2n-1 tai) - see dealerStreakLabel and toggleDealerStreak/
  // bumpDealerStreak, and GameContext.dealerStreak's own comment in
  // scoring.ts for the full n-to-label-to-tai mapping.
  const [dealerStreak, setDealerStreak] = useState(0);
  const toggleDealerStreak = () => setDealerStreak((n) => (n > 0 ? 0 : 1));
  const bumpDealerStreak = (delta: 1 | -1) => setDealerStreak((n) => Math.max(0, n + delta));
  // 自摸 (incl. its 花摸/槓摸/河底撈魚/海底撈月/天胡-forced form) and {搶槓,
  // 雙響/三響, 地胡, 食叮} are mutually exclusive - the latter group all mean
  // the win was claimed off another player (robbing a kong, multiple players
  // claiming the same discard, this house rule's 地胡 being won off the very
  // first discard, or 食叮 - eating straight into the completed hand off a
  // discard once 叮 is declared), the opposite of a self-draw. Activating
  // either group clears every self-draw-implying/claimed-win-implying field
  // in the other, rather than letting the two silently coexist as a
  // contradictory state.
  const deactivateSelfDrawGroup = () => {
    setSelfDraw(false);
    setFlowerDraw(0);
    setKongDraw(0);
    if (isSelfDrawLastTileWin(lastTileWin)) setLastTileWin("none");
    if (isSelfDrawHeavenlyWin(heavenlyWin)) setHeavenlyWin("none");
  };
  const deactivateClaimedWinGroup = () => {
    setRobKong(0);
    setMultiWin("none");
    if (heavenlyWin === "earth") setHeavenlyWin("none");
    setEatRiichi(false);
  };
  const cycleMultiWin = () => {
    const next = MULTI_WIN_CYCLE[(MULTI_WIN_CYCLE.indexOf(multiWin) + 1) % MULTI_WIN_CYCLE.length];
    setMultiWin(next);
    if (multiWin === "none" && next !== "none") deactivateSelfDrawGroup();
  };
  // 花摸's cap is however many bonus tiles are actually in the hand right
  // now (can't have flowered into more replacement tiles than bonus tiles
  // drawn), and 槓摸's is however many kongs are actually declared (see
  // `kongCount` below) - both computed live off the current hand rather
  // than the fixed 8/5 ceilings used before. A separate effect (below,
  // after those are computed) clamps the count down if the hand changes
  // out from under an already-declared value.
  const cycleFlowerDraw = () => {
    const next = cycleCount(flowerDraw, bonusTiles.length);
    setFlowerDraw(next);
    if (flowerDraw === 0 && next > 0) deactivateClaimedWinGroup();
  };
  const cycleKongDraw = () => {
    const next = cycleCount(kongDraw, kongCount);
    setKongDraw(next);
    if (kongDraw === 0 && next > 0) deactivateClaimedWinGroup();
  };
  // Robbing a kong means the robbed tile was already 3 copies deep into
  // someone else's kong declaration - 明絕's own condition ("won on a tile
  // already declared 3 times") is trivially true whenever 搶槓 applies, so
  // turning 搶槓 on also turns 明絕 on if nothing already has it on (auto-
  // detection or a stronger existing manual 絕絕) - and if it's already on
  // some other way, there's nothing to add, so the manual override is left
  // alone rather than needlessly overwriting it (see visibleExhaustEffective
  // below, referenced here via closure - defined later in this same
  // component body, but not read until this handler is actually called).
  const cycleRobKong = () => {
    const next = cycleCount(robKong, 5);
    setRobKong(next);
    if (robKong === 0 && next > 0) {
      deactivateSelfDrawGroup();
      if (visibleExhaustEffective === "none") setManualVisibleExhaust("triple");
    }
  };
  // 明絕/絕絕's manual override, as one shared tri-state (see
  // VisibleExhaustState above) - only advanceable by the user past whatever
  // floor the auto-detect checks already prove (see the button's own
  // `disabled`/cycle logic below); once set past that floor, cycling/
  // removing tiles could make the auto-check start failing again without
  // this manual state noticing, so it's left as whatever the user last set
  // rather than trying to track that.
  const [manualVisibleExhaust, setManualVisibleExhaust] = useState<VisibleExhaustState>("none");
  // The 食胡 tile - the specific tile instance (not just its kind) that
  // completed the hand, set via long-press on a concealed-hand tile (see
  // WinningTileHandButton). Tracked by id so that long-pressing one of
  // several same-kind tiles highlights only that one - which instance was
  // pressed can matter for how a decomposition-sensitive pattern (e.g.
  // 假獨) reads the hand, even though scoring.ts's GameContext.winningTile
  // itself is still kind-based (see the ctx construction below).
  const [winningTile, setWinningTile] = useState<HandTile | null>(null);
  const nextTileId = useRef(0);
  const nextMeldId = useRef(0);
  // The scan trigger button lives in the panel header (next to Reset)
  // rather than HandScanner's own built-in one - see HandScannerHandle.
  const handScannerRef = useRef<HandScannerHandle>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  // The "Your hand" card, watched so the toolbar's compact hand strip only
  // shows once the card has scrolled up out of view - never the hand twice.
  const handCardRef = useRef<HTMLDivElement>(null);
  const [handCardVisible, setHandCardVisible] = useState(true);
  useEffect(() => {
    const el = handCardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Insets roughly cover the sticky toolbar above and the phone tab bar
    // below, so a card hidden behind either still counts as out of view; a
    // sliver peeking out doesn't count as seen either.
    // Only scrolled off the *top* counts as out of view - the card sits
    // first, right under the toolbar, so it's never below the screen.
    const observer = new IntersectionObserver(
      ([entry]) =>
        setHandCardVisible(
          (entry.isIntersecting && entry.intersectionRect.height > 64) ||
            entry.boundingClientRect.top > (entry.rootBounds?.top ?? 0)
        ),
      { rootMargin: "-72px 0px 0px 0px", threshold: [0, 0.1, 0.25, 0.5, 1] }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [scanBusy, setScanBusy] = useState(false);
  // Broader than scanBusy - also true while the scan flow is sitting on a
  // finished review or an error, not just mid-crop/mid-detect. Keeps Reset
  // enabled through the whole scan flow (see handleReset below, which also
  // cancels it) even when the hand itself is still empty and would
  // otherwise leave Reset looking like there's nothing to do.
  const [scanActive, setScanActive] = useState(false);
  // One shared tile picker feeds both regions: `addTo` says whether a tap
  // adds a concealed tile ("hand") or starts a declared meld of that kind.
  // The whole picker collapses to reclaim vertical space once the tiles are
  // picked - the 門前/手牌 display below it stays visible either way.
  const [addTo, setAddTo] = useState<"hand" | MeldPickerKind>("hand");
  const [pickerCollapsed, setPickerCollapsed] = useState(false);
  const [situationCollapsed, setSituationCollapsed] = useState(false);

  // The hand card grows a line as the hand needs one (手牌's second line,
  // 門前 wrapping). It's sticky and in the page's flow, so growing pushes
  // the picker down - or, once pinned, covers more of it. So when a tile
  // makes it grow, the card eases open to its new height while the page
  // scrolls in step, ending with the picker's add-to row (Concealed / 門前
  // Declared) just under the card - past the 選牌 heading - and the whole
  // picker showing below it. The scroll is animated here rather than with
  // scrollTo's "smooth", which iOS Safari can skip mid-tap or cut short on
  // the next one.
  const addToRowRef = useRef<HTMLDivElement>(null);
  // Empty room at the bottom of the panel, grown just enough when the page
  // is too short for that scroll to reach (little below the picker yet).
  const scrollRoomRef = useRef<HTMLDivElement>(null);
  // The scroll position that puts the add-to row 20px under the pinned hand
  // card (of the given height), growing the bottom room until the page can
  // actually scroll that far - a few passes, since the page's minimum
  // height can absorb part of each one.
  const pickerScrollTarget = (card: HTMLElement, cardHeight: number, row: HTMLElement): number => {
    const pinnedBottom = parseFloat(getComputedStyle(card).top) + cardHeight;
    const target = Math.max(0, window.scrollY + row.getBoundingClientRect().top - (pinnedBottom + 20));
    // Phones only: on a wide screen the page is usually shorter than the
    // window, so the room would just show as a big blank below the footer -
    // there the scroll simply goes as far as the page allows.
    const room = window.matchMedia("(max-width: 700px)").matches ? scrollRoomRef.current : null;
    for (let pass = 0; room && pass < 4; pass++) {
      const shortfall = target - (document.documentElement.scrollHeight - window.innerHeight);
      if (shortfall <= 0) break;
      room.style.height = `${(parseFloat(room.style.height) || 0) + shortfall + 1}px`;
    }
    return target;
  };
  // Eases the page to `target`, calling `onFrame` with the progress (0-1)
  // each frame - frame by frame rather than scrollTo's "smooth", which iOS
  // Safari can skip mid-tap or cut short on the next one.
  const scrollAnimating = useRef(false);
  const animateScroll = (target: number, onFrame?: (k: number) => void, onDone?: () => void) => {
    scrollAnimating.current = true;
    const duration = 240;
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const startY = window.scrollY;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const k = ease(t);
      onFrame?.(k);
      window.scrollTo(0, startY + (target - startY) * k);
      if (t < 1) requestAnimationFrame(step);
      else {
        scrollAnimating.current = false;
        onDone?.();
      }
    };
    requestAnimationFrame(step);
  };
  // Keeps the bottom room down to what's actually holding the page where
  // it is: whatever of it sits below the screen's bottom edge is given
  // back, so there's never empty space to scroll down into. Runs after
  // each render and on scroll; skipped while an animation is moving the
  // page (it grows the room for that on purpose).
  const trimScrollRoom = () => {
    const room = scrollRoomRef.current;
    const height = room ? parseFloat(room.style.height) || 0 : 0;
    if (!room || !height || scrollAnimating.current) return;
    const below = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
    if (below <= 0) return;
    const next = Math.max(0, height - below);
    room.style.height = next ? `${next}px` : "";
  };
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(trimScrollRoom);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
    // trimScrollRoom only reads refs, so the first one serves throughout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // After every render, on purpose (anything can change the page's
  // height) - cheap while the room is empty: it returns before measuring.
  useEffect(() => {
    trimScrollRoom();
  });

  useCardOverlap(handCardRef, () => addToRowRef.current?.nextElementSibling, pickerCollapsed);
  // Once the card sits over the add-to buttons (the hand wrapped over them,
  // or the page is scrolled under the pinned card), the outlined box shows
  // which way the picker adds - 手牌 / 上 / 碰 / 明槓 / 暗槓 - in a chip
  // (data-covering on the card; see .picker-mode-chip).
  const markModeCovered = () => {
    const card = handCardRef.current;
    const buttons = addToRowRef.current?.querySelector(".segmented");
    if (!card) return;
    const covered =
      !pickerCollapsed && !!buttons && card.getBoundingClientRect().bottom > buttons.getBoundingClientRect().top + buttons.getBoundingClientRect().height / 2;
    if (covered !== (card.dataset.covering === "1")) {
      if (covered) card.dataset.covering = "1";
      else delete card.dataset.covering;
    }
  };
  useLayoutEffect(markModeCovered);
  const markModeCoveredRef = useRef(markModeCovered);
  markModeCoveredRef.current = markModeCovered;
  useEffect(() => {
    // Two rect reads a scroll event - cheap enough to do straight away.
    const onScroll = () => markModeCoveredRef.current();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const cardGrowth = useRef({ height: 0, tiles: 0, animating: false });
  useLayoutEffect(() => {
    const card = handCardRef.current;
    const row = addToRowRef.current;
    const state = cardGrowth.current;
    if (!card || state.animating) return;
    const height = card.offsetHeight;
    const from = state.height;
    const addedTiles = totalTiles > state.tiles;
    state.height = height;
    state.tiles = totalTiles;
    // Only a tile going in grows it on purpose - not the first render, a
    // window resize, or a collapsed picker with nothing to keep in view -
    // and only on phones, where the picker is under a finger (on a wide
    // screen the hand fits one line and the pointer isn't in the way).
    if (!from || height - from < 4 || !addedTiles || pickerCollapsed || !row) return;
    if (!window.matchMedia("(max-width: 700px)").matches) return;
    // Only when the grown card now covers the picker's first row of tiles
    // (the top 萬 row) - otherwise the page stays put, so tapping in tile
    // after tile isn't interrupted by the page moving under the finger.
    const firstTiles = row.nextElementSibling;
    if (!firstTiles) return;
    const covered = card.getBoundingClientRect().bottom - firstTiles.getBoundingClientRect().top;
    if (covered <= 0) return;

    // Just far enough to bring that row out from under the card, 6px clear -
    // not on to the add-to buttons above it - so the page travels as little
    // as it can.
    const target = Math.max(0, window.scrollY - (covered + 6));

    // Ease the card from its old height to the new one (clipping the new
    // line as it opens), and the scroll from here to the target, together.
    state.animating = true;
    // Heights here are measured with padding, so animate them that way.
    card.style.boxSizing = "border-box";
    card.style.overflow = "hidden";
    card.style.height = `${from}px`;
    animateScroll(
      target,
      (k) => {
        card.style.height = `${from + (height - from) * k}px`;
      },
      () => {
        card.style.height = "";
        card.style.overflow = "";
        card.style.boxSizing = "";
        state.animating = false;
        state.height = card.offsetHeight;
      }
    );
  });

  // Tapping the 門前 or 手牌 box (not a tile in it - those remove) points
  // the picker at that region and brings it up under the card: 手牌 for
  // the concealed box; for the declared box, 上 - unless a declared meld
  // kind is already picked, which is kept.
  // Long-pressing a filled box (not a tile in it) asks whether to clear
  // just that box - see useBoxClear.
  const [gesturesOpen, setGesturesOpen] = useState(false);
  const declaredClear = useBoxClear("門前", declaredMelds.length === 0 && bonusTiles.length === 0, () => resetDeclared());
  const concealedClear = useBoxClear("手牌", concealedTiles.length === 0, () => resetConcealed());

  const focusPicker = (region: "declared" | "concealed") => (e: React.MouseEvent) => {
    // The click that ends a long-press isn't a tap.
    if ((region === "declared" ? declaredClear : concealedClear).consumeLongPress()) return;
    if ((e.target as Element).closest("button")) return;
    if (region === "concealed") setAddTo("hand");
    else if (addTo === "hand") {
      setAddTo("run");
      setMeldKind("run");
    }
    setPickerCollapsed(false);
    // After the render (and the picker opening, if it was collapsed).
    requestAnimationFrame(() => {
      const card = handCardRef.current;
      const row = addToRowRef.current;
      if (card && row) animateScroll(pickerScrollTarget(card, card.offsetHeight, row));
    });
  };

  // Mirrors the three state arrays above, updated synchronously - same
  // reason Calculator's handRef exists (see its comment at handRef's
  // declaration): two taps landing before a render commits between them
  // would otherwise both read the same stale state closure and independently
  // decide "not at the cap yet", letting a rapid double-tap add a 5th copy of
  // a tile or a duplicate bonus tile past its 1-copy limit. Every add/remove
  // handler below reads and writes these refs first, then mirrors the result
  // into state to trigger a render.
  const concealedRef = useRef<HandTile[]>([]);
  const declaredRef = useRef<DeclaredMeldTile[]>([]);
  const bonusRef = useRef<BonusTile[]>([]);
  // What the picker's added, in order - for ⌫ (see takeBackLast).
  const addedOrder = useRef<({ kind: "tile" | "meld"; id: number } | { kind: "bonus"; tile: BonusTile })[]>([]);
  // (Not a whole hand that came in at once - a scan or a link: only one
  // that's being tapped in, where the last tile is the last one tapped.)

  const totalCopiesUsedRef = (tile: Tile): number => {
    let n = tileCount(concealedRef.current, tile);
    for (const meld of declaredRef.current) n += tileCount(meld.tiles, tile);
    return n;
  };
  const atCapRef = (): boolean => {
    const kongs = declaredRef.current.filter((m) => m.kind === "kong").length;
    const total = concealedRef.current.length + declaredRef.current.reduce((n, m) => n + m.tiles.length, 0);
    return total >= shape.completeSize + kongs;
  };
  // How many tiles of "room" are left before the hand's required size
  // (COMPLETE_SIZE + however many kongs are already declared) would be
  // exceeded - unlike atCapRef (a single-tile check, correct for
  // addConcealedTile which only ever adds one tile at a time), declaring a
  // new meld adds 3 or 4 tiles in one go, so atCapRef alone isn't enough to
  // stop one from being started too close to the cap: it only blocks once
  // the hand is ALREADY full, not once there's merely too little room left
  // for a WHOLE new meld to fit (e.g. 4 melds already declared plus 3+
  // concealed tiles leaves only 2 slots for the 5th meld's minimum 3,
  // but atCapRef alone wouldn't catch that). Every meld costs exactly 3 of
  // this budget regardless of kind - a kong's 4th tile is exactly offset
  // by the 1 extra tile it adds to the required size itself, so the "cost"
  // for room-accounting purposes is the same 3 either way. Used as
  // `meldRoomRef() < 3` to gate declaring any new meld at all.
  const meldRoomRef = (): number => {
    const kongs = declaredRef.current.filter((m) => m.kind === "kong").length;
    const total = concealedRef.current.length + declaredRef.current.reduce((n, m) => n + m.tiles.length, 0);
    return shape.completeSize + kongs - total;
  };

  // Render-time counterpart of totalCopiesUsedRef, derived from state - used
  // only for `disabled` props (a UI hint that's correct as of the last
  // commit), never for the actual gating decision inside a handler (that's
  // what the Ref-suffixed versions above are for).
  const totalCopiesUsed = (tile: Tile): number => {
    let n = tileCount(concealedTiles, tile);
    for (const meld of declaredMelds) n += tileCount(meld.tiles, tile);
    return n;
  };

  const kongCount = declaredMelds.filter((m) => m.kind === "kong").length;
  const requiredSize = shape.completeSize + kongCount;
  const totalTiles = concealedTiles.length + declaredMelds.reduce((n, m) => n + m.tiles.length, 0);
  // An emptied hand needs no scroll room - give it back.
  useEffect(() => {
    if (totalTiles === 0 && scrollRoomRef.current) scrollRoomRef.current.style.height = "";
  }, [totalTiles]);
  const atCap = totalTiles >= requiredSize;
  const meldsFull = declaredMelds.length >= shape.melds;
  // Render-time counterpart of meldRoomRef - see its own comment.
  const meldRoom = requiredSize - totalTiles;
  // Keeps 花摸/槓摸's declared counts from outliving their caps - e.g.
  // removing a declared kong after already cycling 槓摸 up to x2 would
  // otherwise leave a stale x2 sitting above the new (lower) kongCount
  // until the button happened to be tapped again.
  useEffect(() => {
    setFlowerDraw((c) => Math.min(c, bonusTiles.length));
  }, [bonusTiles.length]);
  // A style or table with no flowers drops any already entered (a scan, a
  // link, or the rules just switched them off).
  useEffect(() => {
    if (!usesBonus && bonusTiles.length > 0) setBonusTiles([]);
  }, [usesBonus, bonusTiles.length]);
  useEffect(() => {
    setKongDraw((c) => Math.min(c, kongCount));
    // (And a style's own 槓 draw - JP's 嶺上開花 - once no kong is left.)
    // (HK's 槓上槓 goes with it.)
    if (kongCount === 0) setStyleSituation((sit) => (sit.kongDraw || sit.kongOnKong ? { ...sit, kongDraw: false, ...("kongOnKong" in sit ? { kongOnKong: false } : {}) } : sit));
    // (HK's 槓上槓 needs two.)
    else if (kongCount === 1) setStyleSituation((sit) => (sit.kongOnKong ? { ...sit, kongOnKong: false } : sit));
  }, [kongCount]);
  // Same clamp idiom as flowerDraw/kongDraw above: adding a declared
  // meld AFTER 天叮/地叮/天胡/地胡/人胡 was already set (rather than being
  // blocked by the disabled button/skipped cycle step up front) would
  // otherwise leave a stale, now-invalid value in place.
  useEffect(() => {
    if (!hasDeclaredMeld) return;
    setRiichi((r) => (r === "heavenly-riichi" || r === "earthly-riichi" ? "riichi" : r));
    setHeavenlyWin("none");
    // (A style's own 天和 / 地和 chip - JP, HK - goes the same way.)
    setStyleSituation((sit) => ("heavenly" in sit && sit.heavenly !== "none" ? { ...sit, heavenly: "none" } : sit));
  }, [hasDeclaredMeld]);

  const addConcealedTile = (tile: Tile) => {
    if (atCapRef() || totalCopiesUsedRef(tile) >= 4) return;
    const id = nextTileId.current++;
    addedOrder.current.push({ kind: "tile", id });
    const next = [...concealedRef.current, { ...tile, id }];
    concealedRef.current = next;
    setConcealedTiles(next);
  };
  // Long-press in the picker: add the tile and make it the 食胡 tile in one
  // go (replacing any earlier mark).
  const addWinningTile = (tile: Tile) => {
    if (atCapRef() || totalCopiesUsedRef(tile) >= 4) return;
    const added: HandTile = { ...tile, id: nextTileId.current++ };
    addedOrder.current.push({ kind: "tile", id: added.id });
    const next = [...concealedRef.current, added];
    concealedRef.current = next;
    setConcealedTiles(next);
    setWinningTile(added);
  };
  const removeConcealedTile = (id: number) => {
    const next = concealedRef.current.filter((t) => t.id !== id);
    concealedRef.current = next;
    setConcealedTiles(next);
    setWinningTile((prev) => (prev && prev.id === id ? null : prev));
  };

  const pushMeld = (kind: MeldKind, concealed: boolean, tiles: Tile[]) => {
    if (meldRoomRef() < 3 || declaredRef.current.length >= 5) return;
    const id = nextMeldId.current++;
    addedOrder.current.push({ kind: "meld", id });
    const next = [...declaredRef.current, { id, kind, concealed, tiles }];
    declaredRef.current = next;
    setDeclaredMelds(next);
  };
  const addMeldStartingAt = (tile: Tile) => {
    if (meldKind === "triplet") {
      if (totalCopiesUsedRef(tile) + 3 > 4) return;
      pushMeld("triplet", false, [tile, tile, tile]);
    } else if (meldKind === "concealed-kong" || meldKind === "exposed-kong") {
      if (totalCopiesUsedRef(tile) > 0) return;
      pushMeld("kong", meldPickerIsConcealed(meldKind), [tile, tile, tile, tile]);
    } else {
      const run = [0, 1, 2].map((d) => ({ suit: tile.suit, rank: tile.rank + d }));
      if (run.some((t) => totalCopiesUsedRef(t) + 1 > 4)) return;
      pushMeld("run", false, run);
    }
  };
  // Long-press with 明槓 picked: declare the kong as 暗槓 instead - the
  // other kong in one gesture, without switching segments.
  const addConcealedKongAt = (tile: Tile) => {
    if (totalCopiesUsedRef(tile) > 0) return;
    pushMeld("kong", true, [tile, tile, tile, tile]);
  };
  const removeMeld = (id: number) => {
    const next = declaredRef.current.filter((m) => m.id !== id);
    declaredRef.current = next;
    setDeclaredMelds(next);
  };
  // Flips a declared kong between 暗槓 (concealed) and 明槓 (exposed) in
  // place - see DeclaredMeldButton's long-press wiring. DeclaredMeldButton
  // only ever wires this to a kong's long-press (a non-kong meld's
  // long-press calls onRemove instead) - this doesn't re-check `kind`
  // itself, so it must stay that way: flipping `concealed` on a
  // triplet/run isn't inert, it actually feeds hiddenTripletOrKongCount's
  // own 暗刻-chain scoring the same as a kong would.
  const toggleMeldConcealed = (id: number) => {
    const next = declaredRef.current.map((m) => (m.id === id ? { ...m, concealed: !m.concealed } : m));
    declaredRef.current = next;
    setDeclaredMelds(next);
  };

  const hasBonusTileRef = (tile: BonusTile) => bonusRef.current.some((b) => b.kind === tile.kind && b.rank === tile.rank);
  const hasBonusTile = (tile: BonusTile) => bonusTiles.some((b) => b.kind === tile.kind && b.rank === tile.rank);
  const addBonusTile = (tile: BonusTile) => {
    if (hasBonusTileRef(tile)) return;
    addedOrder.current.push({ kind: "bonus", tile });
    const next = [...bonusRef.current, tile];
    bonusRef.current = next;
    setBonusTiles(next);
  };
  const removeBonusTile = (tile: BonusTile) => {
    const next = bonusRef.current.filter((b) => !(b.kind === tile.kind && b.rank === tile.rank));
    bonusRef.current = next;
    setBonusTiles(next);
  };
  // ⌫: takes back the last thing added - a tile, a whole declared meld, a
  // bonus tile. (Anything already gone is passed over; a hand that came in
  // whole - a scan, a link - goes from its end: 手牌's last tile, then
  // 門前's last meld, then its last bonus tile.)
  const takeBackLast = () => {
    while (addedOrder.current.length) {
      const a = addedOrder.current.pop()!;
      if (a.kind === "tile" && concealedRef.current.some((t) => t.id === a.id)) return removeConcealedTile(a.id);
      if (a.kind === "meld" && declaredRef.current.some((m) => m.id === a.id)) return removeMeld(a.id);
      if (a.kind === "bonus" && hasBonusTileRef(a.tile)) return removeBonusTile(a.tile);
    }
    const tile = concealedRef.current.at(-1);
    if (tile) return removeConcealedTile(tile.id);
    const meld = declaredRef.current.at(-1);
    if (meld) return removeMeld(meld.id);
    const bonus = bonusRef.current.at(-1);
    if (bonus) removeBonusTile(bonus);
  };

  const canAddMeldTile = (tile: Tile): boolean => {
    if (meldRoom < 3 || meldsFull) return false;
    if (meldKind === "triplet") return totalCopiesUsed(tile) + 3 <= 4;
    if (meldKind === "concealed-kong" || meldKind === "exposed-kong") return totalCopiesUsed(tile) === 0;
    // A run starting at rank 8 or 9 would need a rank 10 or 11 tile, which
    // doesn't exist - the picker keeps these tiles visible (rather
    // than hiding them, which reflows the rest of the row) so this needs
    // its own explicit range check; totalCopiesUsed alone wouldn't catch
    // it (an out-of-range rank just always reads as "0 copies used").
    if (tile.rank > 7) return false;
    const run = [0, 1, 2].map((d) => ({ suit: tile.suit, rank: tile.rank + d }));
    return run.every((t) => totalCopiesUsed(t) + 1 <= 4);
  };

  // Everything in the Situation card - both winds back to 東 and every
  // situational declaration (莊, 自摸, 叮, … 明絕) off. Shared by that card's
  // own Reset and the toolbar's full Reset.
  const resetConditions = () => {
    setSeatWind(1);
    setRoundWind(1);
    setSelfDraw(false);
    setRiichi("none");
    setInstantWin(false);
    setEatRiichi(false);
    setEarlyWin("none");
    setMultiWin("none");
    setHeavenlyWin("none");
    setLastTileWin("none");
    setFlowerDraw(0);
    setKongDraw(0);
    setRobKong(0);
    setDealerStreak(0);
    setManualVisibleExhaust("none");
    setStyleSituation({ selfDraw: false, ...engine.defaultSituation });
  };
  const styleSituationAtDefault = !otherStyle || JSON.stringify(styleSituation) === JSON.stringify({ selfDraw: false, ...engine.defaultSituation });
  const styleRulesCustom = otherStyle && JSON.stringify(rulesForStyle) !== JSON.stringify(engine.defaultRules);
  const conditionsAtDefault =
    styleSituationAtDefault &&
    seatWind === 1 &&
    roundWind === 1 &&
    !selfDraw &&
    riichi === "none" &&
    !instantWin &&
    !eatRiichi &&
    earlyWin === "none" &&
    multiWin === "none" &&
    heavenlyWin === "none" &&
    lastTileWin === "none" &&
    flowerDraw === 0 &&
    kongDraw === 0 &&
    robKong === 0 &&
    dealerStreak === 0 &&
    manualVisibleExhaust === "none";

  // Per-region clears for the "Your hand" card. 門前 = the declared melds
  // plus bonus tiles; 手牌 = the concealed tiles plus their 食胡 mark. The
  // Situation card is left alone - 花摸/槓摸 clamp themselves to whatever
  // bonus tiles/kongs remain on their own (see the effect above).
  const resetDeclared = () => {
    declaredRef.current = [];
    bonusRef.current = [];
    setDeclaredMelds([]);
    setBonusTiles([]);
  };
  const resetConcealed = () => {
    concealedRef.current = [];
    setConcealedTiles([]);
    setWinningTile(null);
  };
  const declaredEmpty = declaredMelds.length === 0 && bonusTiles.length === 0;
  const handEmpty = declaredEmpty && concealedTiles.length === 0;
  // ⌫'s hold-to-clear undo: withdrawn once the cleared box is filled again
  // (there'd be nothing sensible to put back over new tiles).
  const undoToast = useUndoToast();
  const undoBox = useRef<"hand" | "declared" | null>(null);
  useEffect(() => {
    if (!undoToast.offered) return;
    if (undoBox.current === "hand" ? concealedTiles.length > 0 : !declaredEmpty) undoToast.dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concealedTiles.length, declaredEmpty]);

  // Everything, plus any scan in progress (which would otherwise drop its
  // tiles straight back in).
  const handleReset = () => {
    resetDeclared();
    resetConcealed();
    resetConditions();
    handScannerRef.current?.reset();
    setLoadedTestHand(null);
  };

  // The hand and the Situation card as they stand, kept with a hand sent to
  // the Ledger so its 食胡 sheet can bring them back (Back to Scoring).
  const snapshot = (): ScoringSnapshot => ({
    styleSituation,
    concealed: concealedTiles,
    declared: declaredMelds,
    bonus: bonusTiles,
    winningTile,
    seatWind,
    roundWind,
    selfDraw,
    riichi,
    instantWin,
    eatRiichi,
    earlyWin,
    multiWin,
    heavenlyWin,
    lastTileWin,
    flowerDraw,
    kongDraw,
    robKong,
    dealerStreak,
    manualVisibleExhaust,
  });
  const restoreSnapshot = (snap: ScoringSnapshot) => {
    // (Its ids are the ones it had: none of what's been added since.)
    addedOrder.current = [];
    concealedRef.current = snap.concealed;
    declaredRef.current = snap.declared;
    bonusRef.current = snap.bonus;
    setConcealedTiles(snap.concealed);
    setDeclaredMelds(snap.declared);
    setBonusTiles(snap.bonus);
    setWinningTile(snap.winningTile);
    // New tiles get ids past the ones coming back.
    nextTileId.current = Math.max(nextTileId.current, ...snap.concealed.map((t) => t.id + 1), ...(snap.winningTile ? [snap.winningTile.id + 1] : []));
    // (Melds too: a new one mustn't share an id with one that came back.)
    nextMeldId.current = Math.max(nextMeldId.current, ...snap.declared.map((m) => m.id + 1));
    setSeatWind(snap.seatWind);
    setRoundWind(snap.roundWind);
    setSelfDraw(snap.selfDraw);
    setRiichi(snap.riichi);
    setInstantWin(snap.instantWin);
    setEatRiichi(snap.eatRiichi);
    setEarlyWin(snap.earlyWin);
    setMultiWin(snap.multiWin);
    setHeavenlyWin(snap.heavenlyWin);
    setLastTileWin(snap.lastTileWin);
    setFlowerDraw(snap.flowerDraw);
    setKongDraw(snap.kongDraw);
    setRobKong(snap.robKong);
    setDealerStreak(snap.dealerStreak);
    setManualVisibleExhaust(snap.manualVisibleExhaust);
    if (snap.styleSituation) setStyleSituation(snap.styleSituation);
  };

  // The hand being entered is kept when the tab's left (this panel is only
  // there while its tab shows) and brought back on return - so a look at the
  // Ledger or 設定 mid-hand doesn't lose it. Not a hand being worked out for
  // Scores (that one's theirs), and not while one's coming in from there or
  // from the test hands: whatever was kept waits for the next plain visit.
  // Nor a hand that's been sent to the Ledger: that one's done - the tab
  // comes back empty for the next (kept, it sat there with Record live, a
  // tap from being recorded twice).
  const draftNow = useRef<ScoringSnapshot | null>(null);
  draftNow.current = forScores ? null : snapshot();
  const recorded = useRef(false);
  useEffect(() => {
    draftsDropped = false;
    if (!forScores && !testHandRequest) {
      const kept = scoringDrafts.get(style);
      scoringDrafts.delete(style);
      if (kept && (kept.concealed.length || kept.declared.length || kept.bonus.length || kept.winningTile)) restoreSnapshot(kept);
    }
    return () => {
      if (draftsDropped) return;
      if (recorded.current) scoringDrafts.delete(style);
      else if (draftNow.current) scoringDrafts.set(style, draftNow.current);
    };
    // (Once, on arriving - and its cleanup on leaving.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Arriving from Scores: a fresh hand with that game's winds, 自摸 or
  // 雙響/三響 if it was picked there, and the camera straight away for Scan
  // hand (a phone may refuse that without a tap here - then the Scan button
  // is lit).
  useEffect(() => {
    if (!forScores) return;
    // Back to Scoring: the hand as it was scored, to check or fix. The winds
    // still come from the game (the winner may have been changed since).
    if (forScores.restore) {
      handScannerRef.current?.reset();
      restoreSnapshot(forScores.restore as ScoringSnapshot);
      setSeatWind(forScores.seatWind);
      setRoundWind(forScores.roundWind);
      return;
    }
    handleReset();
    setSeatWind(forScores.seatWind);
    setRoundWind(forScores.roundWind);
    if (forScores.from === null) {
      setSelfDraw(true);
      // (A style's own situation: HKTW's has nothing to clear it with.)
      if (otherStyle) setStyleSituation((s) => ({ ...s, selfDraw: true }));
    }
    const winners = forScores.draft?.entries.length ?? 1;
    if (winners > 1) setMultiWin(winners === 2 ? "double" : "triple");
    if (forScores.scan) handScannerRef.current?.trigger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forScores?.nonce]);

  // Loads one of the scoring tests' hands (the hidden developer sheet):
  // replaces the tiles, then resets the Situation card and applies that
  // test's own situation on top. Set straight into state, without the
  // toggles' usual cascades - each test's situation is already consistent.
  const [loadedTestHand, setLoadedTestHand] = useState<{ hand: TestHand; total: number } | null>(null);
  const loadTestHand = (t: TestHand, bonus: BonusTile[] = []) => {
    const testCtx: GameContext = { ...TEST_HAND_BASE_CONTEXT, ...t.ctx };
    // The notation declares concealed kongs as "[1111z]" - they land in 門前
    // as 暗槓 (concealed: true), exactly as if picked with the 暗槓 button.
    const parsed = parseScoringHand(t.hand);
    handScannerRef.current?.reset();
    const nextDeclared = parsed.declaredMelds.map((m) => ({ id: nextMeldId.current++, kind: m.kind, concealed: m.concealed, tiles: m.tiles }));
    const nextConcealed = (sortTiles(parsed.freeTiles) as Tile[]).map((tile) => ({ ...tile, id: nextTileId.current++ }));
    declaredRef.current = nextDeclared;
    concealedRef.current = nextConcealed;
    bonusRef.current = bonus;
    setDeclaredMelds(nextDeclared);
    setConcealedTiles(nextConcealed);
    setBonusTiles(bonus);
    resetConditions();
    // 花摸/槓摸 can't count more bonus tiles/kongs than the hand has - a link
    // or Recent hand may say otherwise, and the clamps above only run when
    // those counts change, so a stale count would otherwise stick.
    const kongs = nextDeclared.filter((m) => m.kind === "kong").length;
    const fitted = { ...t.ctx, flowerDraw: Math.min(t.ctx.flowerDraw ?? 0, bonus.length), kongDraw: Math.min(t.ctx.kongDraw ?? 0, kongs) };
    // A shared link or a Recent hand goes by the 情況 buttons' links: one
    // from before a rule changed can hold a pair they'd no longer allow, and
    // 自摸 is saved as shown - held on by 海底撈月/人胡…, not set by hand.
    // (The developer sheet's test hands load exactly as written.)
    const c = t.group
      ? t.ctx
      : (() => {
          const first = !!fitted.heavenlyWin && fitted.heavenlyWin !== "none";
          const early = !!fitted.earlyWin && fitted.earlyWin !== "none";
          const held =
            !!fitted.flowerDraw || !!fitted.kongDraw || isSelfDrawLastTileWin(fitted.lastTileWin ?? "none") || isSelfDrawHeavenlyWin(fitted.heavenlyWin ?? "none");
          return {
            ...fitted,
            ...(first ? { earlyWin: undefined } : {}),
            ...(first || early ? { lastTileWin: undefined } : {}),
            ...(held ? { selfDraw: undefined } : {}),
          };
        })();
    if (c.seatWind) setSeatWind(c.seatWind);
    if (c.roundWind) setRoundWind(c.roundWind);
    if (c.selfDraw) setSelfDraw(true);
    if (c.riichi) setRiichi(c.riichi);
    if (c.instantWin) setInstantWin(true);
    if (c.eatRiichi) setEatRiichi(true);
    if (c.earlyWin) setEarlyWin(c.earlyWin);
    if (c.multiWin) setMultiWin(c.multiWin);
    if (c.heavenlyWin) setHeavenlyWin(c.heavenlyWin);
    if (c.lastTileWin) setLastTileWin(c.lastTileWin);
    if (c.flowerDraw) setFlowerDraw(c.flowerDraw);
    if (c.kongDraw) setKongDraw(c.kongDraw);
    if (c.robKong) setRobKong(c.robKong);
    if (c.dealerStreak) setDealerStreak(c.dealerStreak);
    if (c.manualVisibleExhaustedMultiWait) setManualVisibleExhaust("exhausted");
    else if (c.manualVisibleTripleWin) setManualVisibleExhaust("triple");
    // The 食胡 tile can only be marked among the concealed tiles here.
    const w = c.winningTile;
    setWinningTile(w ? (nextConcealed.find((x) => x.suit === w.suit && x.rank === w.rank) ?? null) : null);
    // A hand pasted into the developer sheet has no test behind it (and no
    // expected total), so no banner.
    setLoadedTestHand(t.group ? { hand: t, total: scoreParsedHand(parsed, testCtx).total } : null);
  };
  useEffect(() => {
    if (!testHandRequest) return;
    loadTestHand(testHandRequest.hand, testHandRequest.bonus);
    onTestHandLoaded();
    // Only a new request should load - loadTestHand itself changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testHandRequest]);

  // A scanned detection's meaning for the declared-melds region: a real
  // tile, a bonus tile, or excluded (marked "not a tile", i.e. a false
  // positive) - both `tile` and `bonus` are already resolved as of
  // detection creation/correction (see ReviewDetection's doc comment).
  const classifyDeclaredDetection = (
    d: ReviewDetection
  ): { kind: "tile"; tile: Tile } | { kind: "bonus"; bonus: BonusTile } | { kind: "excluded" } => {
    if (d.tile) return { kind: "tile", tile: d.tile };
    if (d.bonus) return { kind: "bonus", bonus: d.bonus };
    return { kind: "excluded" };
  };

  // Sorts a region's detections into table (left-to-right) order - required
  // by groupDeclaredTiles, which assumes one meld's tiles are consecutive -
  // then splits them into the real tiles (for grouping) and bonus tiles.
  const declaredScanTiles = (detections: ReviewDetection[]): { realTiles: Tile[]; bonusTiles: BonusTile[] } => {
    const sorted = [...detections].sort((a, b) => a.box[0] - b.box[0]);
    const realTiles: Tile[] = [];
    const bonusTiles: BonusTile[] = [];
    for (const d of sorted) {
      const c = classifyDeclaredDetection(d);
      if (c.kind === "tile") realTiles.push(c.tile);
      else if (c.kind === "bonus") bonusTiles.push(c.bonus);
    }
    return { realTiles, bonusTiles };
  };

  // Bonus tiles are never part of the concealed hand, so any the Concealed
  // region's scan picked up (one big box drawn around a hand with its
  // flowers in the same row, say) count as declared bonus tiles, merged
  // with the Declared region's own (`declaredBonus`, null when there's no
  // Declared region). Each bonus tile exists only once in a set, so one
  // seen in both regions - a split crop's neighbouring edges can both catch
  // it - is counted once. Returns null when there's no Declared region and
  // the Concealed one had no bonus tiles either: bonusTiles is then left
  // untouched, same as before ("region 1 absent means untouched" - see
  // applyScannedRegions).
  const scannedBonusTiles = (concealedDetections: ReviewDetection[], declaredBonus: BonusTile[] | null): BonusTile[] | null => {
    const fromConcealed = concealedDetections.flatMap((d) => (d.tile === null && d.bonus ? [d.bonus] : []));
    if (declaredBonus === null && fromConcealed.length === 0) return null;
    const merged: BonusTile[] = [];
    for (const b of [...(declaredBonus ?? []), ...fromConcealed]) if (!merged.some((m) => sameBonusTile(m, b))) merged.push(b);
    return merged;
  };

  // Two boxes in one region read as the same flower or season. A set has
  // one of each, so one of the two is misread - and scannedBonusTiles,
  // which counts each bonus tile once, would quietly fold them into one:
  // three flowers on the table, one in the hand. (One seen by both regions
  // is different - the same tile, caught at the edge of two crops.)
  const hasRepeatedBonus = (detections: ReviewDetection[]): boolean => {
    const seen: BonusTile[] = [];
    for (const d of detections) {
      const bonus = d.tile === null ? d.bonus : null;
      if (!bonus) continue;
      if (seen.some((b) => sameBonusTile(b, bonus))) return true;
      seen.push(bonus);
    }
    return false;
  };

  // HandScanner's regionIssue: a repeated bonus tile in either region (see
  // hasRepeatedBonus), else the Declared region's own grouping check.
  const scanRegionIssue = (detections: ReviewDetection[], regionIndex: number): { blocking: boolean; message: string } | null =>
    hasRepeatedBonus(detections)
      ? { blocking: false, message: "two tiles read as the same flower or season - one is misread, tap it to fix" }
      : declaredRegionIssue(detections, regionIndex);

  // The Declared region's part of that. groupDeclaredTiles
  // assumes melds are laid out left-to-right and consecutive - a photo
  // grouped some other way (e.g. stacked top-to-bottom) breaks that
  // assumption partway through, leaving the rest of the tiles as leftover.
  // That's just an advisory warning (confirming anyway scores the melds
  // that WERE recognized, silently dropping the leftover - see
  // applyScannedRegions): the user can always fix the boxes and rescan for
  // a clean read, but forcing them to before they can even see a score
  // isn't worth it. The only case actually worth blocking on is zero
  // melds recognized at all - there's no "best effort" breakdown to fall
  // back on then, just an empty declared-melds region.
  const declaredRegionIssue = (
    detections: ReviewDetection[],
    regionIndex: number
  ): { blocking: boolean; message: string } | null => {
    if (regionIndex !== 1) return null;
    const { melds, leftover } = groupDeclaredTiles(declaredScanTiles(detections).realTiles);
    if (leftover.length === 0) return null;
    if (melds.length === 0) {
      return {
        blocking: true,
        message: `${leftover.length} tile${leftover.length === 1 ? "" : "s"} don't form a full meld - correct or remove ${
          leftover.length === 1 ? "its" : "their"
        } box${leftover.length === 1 ? "" : "es"} above`,
      };
    }
    return {
      blocking: false,
      message: `Grouping isn't clear from this photo (${leftover.length} tile${
        leftover.length === 1 ? "" : "s"
      } unmatched) - consider rescanning. Confirming will score using the melds detected so far.`,
    };
  };

  // HandScanner's holdForReview. A scan with no Declared region leaves the
  // declared melds alone, and the bonus tiles too unless it found some of
  // its own (see applyScannedRegions) - right for a hand whose melds were
  // entered by hand first, wrong for a new hand scanned over the last one,
  // where it would be scored with the old hand's melds or flowers. The
  // scan can't tell which, so it says what it would keep and asks.
  const scanKeepsWhatsOnScreen = (regions: { detections: ReviewDetection[] }[]): string | null => {
    if (regions.length > 1) return null;
    const melds = declaredRef.current.length;
    const scannedBonus = (regions[0]?.detections ?? []).some((d) => d.tile === null && d.bonus !== null);
    const bonus = scannedBonus ? 0 : bonusRef.current.length;
    if (melds === 0 && bonus === 0) return null;
    const kept = [
      melds > 0 && `${melds} declared meld${melds === 1 ? "" : "s"}`,
      bonus > 0 && `${bonus} bonus tile${bonus === 1 ? "" : "s"}`,
    ].filter(Boolean);
    return `This keeps the ${kept.join(" and ")} already entered. For a new hand, Reset first.`;
  };

  // The scan's own pick of the 食胡 tile from the concealed region - what
  // applyScannedRegions falls back on, and what the review step shows and
  // lets the user change (HandScanner's winningGuess). See the comment in
  // applyScannedRegions for the two signals.
  const guessWinningDetection = (detections: ReviewDetection[]): ReviewDetection | null =>
    findWinningTile(detections) ?? (isPairOnlyRow(detections) ? detections[0] : null);

  // HandScanner's onConfirm: region 0 is always the concealed hand and fully
  // replaces concealedTiles (same "scan replaces" behavior as the
  // Calculator). Region 1, the declared melds, is optional (the crop step
  // only produces it if the user added a 2nd region) - when present it fully
  // replaces both declaredMelds and bonusTiles; when absent, those are left
  // untouched, since the user simply wasn't scanning that part this time.
  // Bonus tiles found in the concealed region always count as declared
  // ones though (see scannedBonusTiles), with or without region 1.
  const applyScannedRegions = (regions: { detections: ReviewDetection[] }[]) => {
    const [concealedRegion, declaredRegion] = regions;
    if (concealedRegion) {
      // Unlike the declared region, concealed tiles aren't clustered - each
      // detection is independent, so the model's raw left-to-right order
      // carries no meaning (and needn't be perfectly sorted to begin with,
      // e.g. "576t" instead of "567t" - see groupDeclaredTiles for the
      // declared region's equivalent). Just sort the whole bag by tile order.
      const detectedTiles = concealedRegion.detections.flatMap((d) => (d.tile ? [d.tile] : []));
      const nextConcealed = (sortTiles(detectedTiles) as Tile[]).map((t) => ({ ...t, id: nextTileId.current++ }));
      concealedRef.current = nextConcealed;
      setConcealedTiles(nextConcealed);
      // If one tile in the concealed hand photo comes back conspicuously
      // rotated relative to the rest (see findRotatedOutlier's own
      // reasoning - a claimed or self-drawn winning tile is often laid at
      // an angle to mark it apart), assume it's the 食胡 tile. Failing
      // that, a concealed region that's JUST the hand's own pair (將眼,
      // once every meld is declared elsewhere - see isPairOnlyRow) needs
      // no rotation signal at all: findRotatedOutlier can't tell anything
      // apart from only 2 tiles (not enough for its median comparison to
      // mean anything), but both tiles ARE the exact same kind here, so
      // either one is safely the 食胡 tile regardless. Either way, matched
      // back to `nextConcealed` by kind only (post-sort, the original
      // detection order is gone) - any instance of that kind works, since
      // scoring only ever cares about the winning tile's kind, not which
      // physical copy. Falls back to no pre-selected winning tile (as
      // before) when neither signal finds anything.
      // A scan that went through review says outright which tile it is
      // (or that none is - see ReviewDetection.winning), and that stands.
      const reviewed = concealedRegion.detections.some((d) => d.winning !== undefined);
      const winningKind = reviewed
        ? (concealedRegion.detections.find((d) => d.winning)?.tile ?? null)
        : (guessWinningDetection(concealedRegion.detections)?.tile ?? null);
      const winningMatch = winningKind ? nextConcealed.find((t) => t.suit === winningKind.suit && t.rank === winningKind.rank) : undefined;
      setWinningTile(winningMatch ?? null);
      setPickerCollapsed(true);
    }
    let declaredBonus: BonusTile[] | null = null;
    if (declaredRegion) {
      const { realTiles, bonusTiles } = declaredScanTiles(declaredRegion.detections);
      const { melds } = groupDeclaredTiles(realTiles);
      const nextDeclared = melds.map((m) => ({ id: nextMeldId.current++, ...m }));
      declaredRef.current = nextDeclared;
      setDeclaredMelds(nextDeclared);
      declaredBonus = bonusTiles;
      setPickerCollapsed(true);
    }
    const nextBonus = scannedBonusTiles(concealedRegion?.detections ?? [], declaredBonus);
    if (nextBonus) {
      bonusRef.current = nextBonus;
      setBonusTiles(nextBonus);
    }
  };

  const isWinningTile = (tile: HandTile): boolean => winningTile !== null && winningTile.id === tile.id;
  const toggleWinningTile = (tile: HandTile) =>
    setWinningTile((prev) => (prev && prev.id === tile.id ? null : tile));

  // 花摸/槓摸 (declared at all), either of 河底撈魚/海底撈月, and
  // 天胡 all force 自摸 on regardless of its own manual state (per this
  // house rule - see isSelfDrawLastTileWin's own comment for 河底撈魚
  // specifically) - but 搶槓/雙響/三響/地胡 deliberately do NOT (see
  // deactivateSelfDrawGroup/deactivateClaimedWinGroup above for the full
  // mutual-exclusion wiring).
  // See the 自摸 button below for the other half of this: tapping it off
  // while forced on this way cascades back through deactivateSelfDrawGroup.
  const effectiveSelfDraw =
    selfDraw || flowerDraw > 0 || kongDraw > 0 || isSelfDrawLastTileWin(lastTileWin) || isSelfDrawHeavenlyWin(heavenlyWin);

  // scoring.ts only cares about the winning tile's kind (see GameContext's
  // doc comment there) - the id above exists purely to disambiguate which
  // instance the UI highlights.
  const ctx: GameContext = {
    seatWind,
    roundWind,
    selfDraw: effectiveSelfDraw,
    winningTile,
    riichi,
    instantWin,
    eatRiichi,
    earlyWin,
    multiWin,
    heavenlyWin,
    lastTileWin,
    flowerDraw,
    kongDraw,
    robKong,
    dealerStreak,
    manualVisibleTripleWin: manualVisibleExhaust !== "none",
    manualVisibleExhaustedMultiWait: manualVisibleExhaust === "exhausted",
    rules: taiRules.rules,
  };

  // autoApply for HandScanner's streamlined scan path (see its own doc
  // comment) - mirrors applyScannedRegions' own declared/concealed split
  // and "region 1 absent means untouched" rule, but as a pure check: would
  // applying this scan result in a genuine, complete, scoreable hand?
  // Reuses scoreParsedHand's own validation (its only 2 throw sites are
  // both about hand completeness, nothing ctx-dependent that could throw
  // for an unrelated reason) rather than reimplementing that logic. A
  // declared-region grouping with leftover tiles is also treated as "no" -
  // the same bar declaredRegionIssue already blocks review's own confirm
  // button on, so the streamlined path never applies something the manual
  // one would have flagged as broken. So is a 5th copy of any tile (a
  // misread, or a concealed pair of a tile already declared as a triplet):
  // scoring alone doesn't catch that. The hand on screen is read from the
  // refs, not this render's state - a meld declared while the model was
  // still downloading counts too.
  const isScannedHandWinning = (regions: { detections: ReviewDetection[] }[]): boolean => {
    const [concealedRegion, declaredRegion] = regions;
    if (!concealedRegion) return false;
    // A misread bonus tile is a scan that doesn't add up, however good the
    // rest - it goes to review rather than straight in (see hasRepeatedBonus).
    if (regions.some((r) => hasRepeatedBonus(r.detections))) return false;
    const freeTiles = concealedRegion.detections.flatMap((d) => (d.tile ? [d.tile] : []));
    let nextDeclaredMelds: MeldDeclaration[];
    let nextBonusTiles: BonusTile[];
    if (declaredRegion) {
      const { realTiles, bonusTiles: declaredBonus } = declaredScanTiles(declaredRegion.detections);
      const { melds, leftover } = groupDeclaredTiles(realTiles);
      if (leftover.length > 0) return false;
      nextDeclaredMelds = melds;
      nextBonusTiles = scannedBonusTiles(concealedRegion.detections, declaredBonus)!;
    } else {
      nextDeclaredMelds = declaredRef.current.map(({ kind, concealed, tiles }) => ({ kind, concealed, tiles }));
      nextBonusTiles = scannedBonusTiles(concealedRegion.detections, null) ?? bonusRef.current;
    }
    try {
      checkTileCopies(nextDeclaredMelds, freeTiles);
      if (otherStyle) return engine.score({ declaredMelds: nextDeclaredMelds, freeTiles, bonusTiles: nextBonusTiles }, styleContext, rulesForStyle) !== null;
      scoreParsedHand({ declaredMelds: nextDeclaredMelds, freeTiles, bonusTiles: nextBonusTiles }, ctx);
      return true;
    } catch {
      return false;
    }
  };

  const scoring = useMemo(() => {
    if (otherStyle || totalTiles !== requiredSize) return null;
    const parsed: ParsedScoringHand = {
      declaredMelds: declaredMelds.map(({ kind, concealed, tiles }) => ({ kind, concealed, tiles })),
      freeTiles: concealedTiles.map(({ id: _id, ...tile }) => tile),
      bonusTiles,
    };
    try {
      // A 5th copy can only come from a scan confirmed as it was read -
      // the tile picker stops at 4 - but it's never a real hand.
      checkTileCopies(parsed.declaredMelds, parsed.freeTiles);
      return { ok: true as const, result: timed("Scoring · score", () => scoreParsedHand(parsed, ctx)) };
    } catch (e) {
      const message = e instanceof ScoringError || e instanceof ParseError ? e.message : "Could not score hand";
      return { ok: false as const, message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [

    concealedTiles,
    declaredMelds,
    bonusTiles,
    totalTiles,
    requiredSize,
    seatWind,
    roundWind,
    selfDraw,
    riichi,
    instantWin,
    eatRiichi,
    earlyWin,
    multiWin,
    heavenlyWin,
    lastTileWin,
    flowerDraw,
    kongDraw,
    robKong,
    dealerStreak,
    manualVisibleExhaust,
    taiRules,
    winningTile,
    otherStyle,
  ]);

  // The same hand under a registry style, by its engine.
  const styleContext = { ...styleSituation, seatWind, roundWind, winningTile };
  const scoreStyleWith = (rules: unknown) => {
    if (!otherStyle || totalTiles !== requiredSize) return null;
    const parsed: ParsedScoringHand = {
      declaredMelds: declaredMelds.map(({ kind, concealed, tiles }) => ({ kind, concealed, tiles })),
      freeTiles: concealedTiles.map(({ id: _id, ...tile }) => tile),
      bonusTiles,
    };
    try {
      checkTileCopies(parsed.declaredMelds, parsed.freeTiles);
      const result = engine.score(parsed, styleContext, rules);
      return result ? { ok: true as const, result } : { ok: false as const, message: `Not a winning hand - ${shape.melds} melds and a pair, or a special hand` };
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : "Could not score hand" };
    }
  };
  const styleScoring = useMemo(
    () => scoreStyleWith(rulesForStyle),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [otherStyle, engine, concealedTiles, declaredMelds, bonusTiles, totalTiles, requiredSize, seatWind, roundWind, winningTile, styleSituation, rulesForStyle],
  );
  // Recorded into a Ledger game with 設定 of its own: scored under those, as the
  // game pays it (the tools' own can differ - 數え役滿, red fives, 喰いタン).
  const recordRulesDiffer = recordRules !== undefined && JSON.stringify(recordRules) !== JSON.stringify(rulesForStyle);
  const recordScoring = useMemo(
    () => (recordRulesDiffer ? scoreStyleWith(recordRules) : styleScoring),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [styleScoring, recordRulesDiffer, recordRules],
  );
  // (The chips cap the 赤五 count at the table's red fives: when the Ledger game the hand is
  // recorded to has more than the tools' own 設定, it can still be entered - each scoring caps it.)
  const situationRules = useMemo(() => {
    const own = (rulesForStyle ?? {}) as { redFives?: number };
    const rec = (recordRulesDiffer ? recordRules : undefined) as { redFives?: number } | undefined;
    return rec?.redFives !== undefined && own.redFives !== undefined && rec.redFives > own.redFives ? { ...own, redFives: rec.redFives } : rulesForStyle;
  }, [rulesForStyle, recordRules, recordRulesDiffer]);

  // One picker tile - shared by the Classic rows and the Numpad keypad, so
  // both layouts tap and long-press the same way.
  // Held: clears the box the picker is filling (the outlined one) - 手牌,
  // or 門前 with its bonus tiles - then offers it back (see useUndoToast).
  const clearActiveBox = () => {
    if (addTo === "hand") {
      const tiles = concealedRef.current;
      const winning = winningTile;
      resetConcealed();
      undoBox.current = "hand";
      undoToast.show("Cleared 手牌", () => {
        concealedRef.current = tiles;
        setConcealedTiles(tiles);
        setWinningTile(winning);
      });
    } else {
      const melds = declaredRef.current;
      const bonus = bonusRef.current;
      resetDeclared();
      undoBox.current = "declared";
      undoToast.show("Cleared 門前", () => {
        declaredRef.current = melds;
        bonusRef.current = bonus;
        setDeclaredMelds(melds);
        setBonusTiles(bonus);
      });
    }
  };
  const activeBoxEmpty = addTo === "hand" ? concealedTiles.length === 0 : declaredEmpty;
  const backspaceKey = <BackspaceKey onClick={takeBackLast} onLongPress={activeBoxEmpty ? undefined : clearActiveBox} disabled={handEmpty} />;
  const renderPickerTile = (t: Tile): ReactNode =>
    addTo === "hand" ? (
      <LongPressTileButton
        key={tileLabel(t)}
        tile={t}
        onTap={() => addConcealedTile(t)}
        onLongPress={() => addWinningTile(t)}
        disabled={atCap || totalCopiesUsed(t) >= 4}
        title={`${tileLabel(t)} - tap to add, long-press to add as the 食胡 tile`}
      />
    ) : addTo === "exposed-kong" ? (
      <LongPressTileButton
        key={tileLabel(t)}
        tile={t}
        onTap={() => addMeldStartingAt(t)}
        onLongPress={() => addConcealedKongAt(t)}
        disabled={!canAddMeldTile(t)}
        title={`${tileLabel(t)} - tap to declare a 明槓, long-press for a 暗槓`}
      />
    ) : (
      // Honors stay in place (just disabled) for a run, so switching kinds
      // never reflows the grid under the finger.
      <TileButton
        key={tileLabel(t)}
        tile={t}
        onClick={() => addMeldStartingAt(t)}
        disabled={(addTo === "run" && t.suit === "z") || !canAddMeldTile(t)}
      />
    );
  // Bonus tiles (flowers/seasons) always go to 門前 - they're set aside the
  // moment they're drawn - whatever `addTo` says.
  // (None for a style or table that plays without flowers.)
  const renderPickerBonus = (tile: BonusTile): ReactNode => (
    <BonusTileButton key={`${tile.kind}${tile.rank}`} tile={tile} onClick={() => addBonusTile(tile)} disabled={hasBonusTile(tile)} />
  );
  const [pickerLayout, setPickerLayout] = usePickerLayout();

  // The tiles as notation - declared melds as "(123m)", a 暗槓 as
  // "[1111z]", then the concealed tiles - for share links, the Recent list
  // and the developer sheet's Copy.
  const notation = useMemo(
    () =>
      declaredMelds.map((m) => (m.concealed ? `[${formatHand(m.tiles)}]` : `(${formatHand(m.tiles)})`)).join("") +
      // Sorted, so the same hand reads the same however it was entered.
      formatHand(sortTiles(concealedTiles)),
    [declaredMelds, concealedTiles]
  );
  useEffect(() => {
    if (getDebug().scoringNotation !== notation) setDebug({ scoringNotation: notation });
  }, [notation]);

  // Recent: every hand that scores, newest first (see withRecent for how a
  // re-scored hand replaces its own entry). Test hands from the developer
  // sheet stay out of it.
  const [recentHands, setRecentHands] = useState<RecentHand[]>(loadRecentHands);
  useEffect(() => {
    if (!scoring?.ok || loadedTestHand) return;
    const fingerprint = rulesFingerprint(taiRules.rules);
    const entry: RecentHand = {
      hand: notation,
      bonus: bonusTiles,
      ctx: situationDiff(ctx),
      total: scoring.result.total,
      at: Date.now(),
      ...(fingerprint ? { rules: fingerprint } : {}),
    };
    setRecentHands((prev) => {
      const next = withRecent(prev, entry);
      if (next !== prev) saveRecentHands(next);
      return next;
    });
    // `scoring` changes whenever the tiles or situation do; ctx is rebuilt
    // every render, so it isn't a dependency itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoring, loadedTestHand]);
  const loadRecentHand = (r: RecentHand) => {
    loadTestHand({ group: "", name: "Recent hand", hand: r.hand, ctx: r.ctx }, r.bonus);
    window.scrollTo(0, 0);
  };
  const [recentCollapsed, setRecentCollapsed] = useState(false);
  const clearRecentHands = () => {
    setRecentHands([]);
    saveRecentHands([]);
  };

  // Scrolls to the TOTAL card - from the toolbar's total pill, or a tap on
  // the card itself.
  const jumpToResult = () => {
    // Lands the result card just below whatever is pinned above it -
    // the toolbar plus the hand strip, whose height varies with the
    // hand - measured now rather than guessed with a fixed offset.
    // The strip counts even while still closed: it opens once the
    // hand card scrolls away, which this scroll is about to do.
    const card = resultRef.current;
    const toolbar = toolbarRef.current;
    if (!card || !toolbar) return;
    const strip = toolbar.querySelector<HTMLElement>(".hand-strip");
    const stripHeight = strip ? strip.scrollHeight + 8 : 0; // + its 0.5rem bottom margin
    // Where the toolbar sits once pinned, not where it is now (at the
    // top of the page it's still below the app header).
    const pinnedBottom = parseFloat(getComputedStyle(toolbar).top) + toolbar.offsetHeight + stripHeight;
    window.scrollBy({ top: card.getBoundingClientRect().top - pinnedBottom - 12, behavior: "smooth" });
  };

  // Once the hand scores, every picker tile is spent - fold the picker away
  // so the result comes up; reopen it if a tile comes off and the hand no
  // longer scores. (Tapping a box or the ▸ reopens it any time.)
  const scoredOk = !!scoring?.ok || !!styleScoring?.ok;
  const wasScored = useRef(false);
  useEffect(() => {
    if (scoredOk && !wasScored.current) setPickerCollapsed(true);
    else if (!scoredOk && wasScored.current) setPickerCollapsed(false);
    wasScored.current = scoredOk;
  }, [scoredOk]);

  // "Near-complete" = the concealed hand is exactly one tile short of a full
  // hand (declared melds are always complete by construction, so the missing
  // tile is necessarily concealed). Jokers and kongs never enter the picture
  // here: the concealed tile-picker can't produce a joker, and a concealed
  // kong isn't scoreable via this tap UI anyway (see the `scoring` memo's
  // exact-size gate) - so the plain no-wildcard getWaits on the concealed
  // tiles is all that's needed to enumerate what completes the hand.
  const nearComplete = totalTiles === requiredSize - 1;
  // Waits as the tab's style finds and scores them: HKTW's 台, or another
  // style's engine with its situation and table rules. (The memos below
  // list what it reads, ctx field by field.)
  const projectFor = (concealed: Tile[], declared: ParsedScoringHand["declaredMelds"]): ProjectedWait[] =>
    otherStyle
      ? projectStyleWaits(concealed, declared, bonusTiles, engine, rulesForStyle, { ...styleSituation, seatWind, roundWind }, totalCopiesUsed)
      : projectWaits(concealed, declared, bonusTiles, ctx, totalCopiesUsed);
  const projectedWaits = useMemo<ProjectedWait[] | null>(() => {
    if (!nearComplete) return null;
    const concealed = concealedTiles.map(({ id: _id, ...tile }) => tile);
    const declared = declaredMelds.map(({ kind, concealed: c, tiles }) => ({ kind, concealed: c, tiles }));
    // Canonical tile order; the display-order toggle re-sorts a copy of
    // this without recomputing any scores.
    // (A hand this can't work out shows no waits - it doesn't take the tab down.)
    try {
      return timed("Scoring · waits", () => projectFor(concealed, declared));
    } catch (e) {
      console.error("Scoring: couldn't project the waits", e);
      return null;
    }
    // Same deps as `scoring` above minus winningTile (overridden per wait); ctx
    // is rebuilt every render so its primitive inputs are listed individually.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    nearComplete,
    concealedTiles,
    declaredMelds,
    bonusTiles,
    seatWind,
    roundWind,
    selfDraw,
    riichi,
    instantWin,
    eatRiichi,
    earlyWin,
    multiWin,
    heavenlyWin,
    lastTileWin,
    flowerDraw,
    kongDraw,
    robKong,
    dealerStreak,
    manualVisibleExhaust,
    taiRules,
    otherStyle,
    engine,
    rulesForStyle,
    styleSituation,
  ]);

  // Full hand: for each distinct concealed tile kind, what discarding one
  // copy leaves - only the discards that keep the hand tenpai, each with its
  // waits scored exactly as the near-complete list above would score them.
  // Declared melds are fixed, so only concealed tiles are candidates. The
  // discarded copy stays counted in totalCopiesUsed: it's on the table, so
  // it's as dead as a copy still in hand.
  const fullHand = totalTiles === requiredSize;
  const discardOptions = useMemo<DiscardOption[] | null>(() => {
    if (!fullHand || concealedTiles.length === 0) return null;
    const concealed = concealedTiles.map(({ id: _id, ...tile }) => tile);
    const declared = declaredMelds.map(({ kind, concealed: c, tiles }) => ({ kind, concealed: c, tiles }));
    const options: DiscardOption[] = [];
    const start = performance.now();
    for (const discard of sortTiles(concealed)) {
      if (options.some((o) => tileKey(o.discard) === tileKey(discard))) continue;
      const rest = [...concealed];
      rest.splice(
        rest.findIndex((t) => tileKey(t) === tileKey(discard)),
        1
      );
      // (A discard this can't work out is left off the list - not the tab taken down.)
      let waits: ProjectedWait[];
      try {
        waits = projectFor(rest, declared);
      } catch (e) {
        console.error("Scoring: couldn't work out a discard", e);
        continue;
      }
      if (waits.length === 0) continue;
      const live = waits.filter((w) => w.live > 0);
      const winning = live.filter(waitWins);
      const best = winning.length ? winning : live;
      options.push({
        discard,
        waits: sortByScore(waits),
        liveTotal: waits.reduce((n, w) => n + w.live, 0),
        topTai: best.length ? Math.max(...best.map((w) => waitTotal(w) ?? 0)) : null,
        ...(live.length && !winning.length ? { short: true } : {}),
      });
    }
    recordTiming("Scoring · discards", performance.now() - start);
    return options;
    // Same deps as projectedWaits above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    fullHand,
    concealedTiles,
    declaredMelds,
    bonusTiles,
    seatWind,
    roundWind,
    selfDraw,
    riichi,
    instantWin,
    eatRiichi,
    earlyWin,
    multiWin,
    heavenlyWin,
    lastTileWin,
    flowerDraw,
    kongDraw,
    robKong,
    dealerStreak,
    manualVisibleExhaust,
    taiRules,
    otherStyle,
    engine,
    rulesForStyle,
    styleSituation,
  ]);

  // Display order for the projected-waits list: highest tai first, or plain
  // tile order. Only reorders the already-scored rows, so flipping it is
  // cheap.
  const [projectedSort, setProjectedSort] = useState<"score" | "tiles">("score");
  const displayedProjectedWaits = useMemo(() => {
    if (!projectedWaits || projectedSort === "tiles") return projectedWaits;
    return sortByScore(projectedWaits);
  }, [projectedWaits, projectedSort]);
  // Always - one short, whole, or 食胡 marked too (a tile that's both the
  // newest and the 食胡 tile: green fill, amber outline).
  // What ⌫ takes back next: the last thing added that's still there (as
  // takeBackLast finds it).
  const lastAdded = (() => {
    for (let i = addedOrder.current.length - 1; i >= 0; i--) {
      const a = addedOrder.current[i];
      if (a.kind === "bonus") {
        if (bonusTiles.some((b) => b.kind === a.tile.kind && b.rank === a.tile.rank)) return a;
      } else if (a.kind === "tile" ? concealedTiles.some((t) => t.id === a.id) : declaredMelds.some((m) => m.id === a.id)) return a;
    }
    return undefined;
  })();
  const newestConcealedId = lastAdded?.kind === "tile" ? lastAdded.id : undefined;
  // The same for 門前: the meld (or bonus tile) just declared.
  const newestMeldId = lastAdded?.kind === "meld" ? lastAdded.id : undefined;
  const newestBonus = lastAdded?.kind === "bonus" ? lastAdded.tile : undefined;

  // Display order for the discard-options list: best tai first (ties to more
  // live tiles), or most live tiles first (ties to better tai) - payout vs
  // odds. discardOptions itself stays in tile order.
  const [discardSort, setDiscardSort] = useState<"score" | "live">("score");
  const [showAllDiscards, setShowAllDiscards] = useState(false);
  // On a hand that already wins, the discard list is only a what-if, so it
  // starts folded behind one row; it folds again each time the hand wins.
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  useEffect(() => {
    if (scoredOk) setWhatIfOpen(false);
  }, [scoredOk]);
  const discardsFoldable = scoredOk && !!discardOptions && discardOptions.length > 0;
  const discardsFolded = discardsFoldable && !whatIfOpen;
  // "Show fewer" takes rows out above the button, so the page shrinks under
  // the finger and would leave the view on empty space at the bottom. Keep
  // the button where it was on screen instead (the remaining rows land
  // just above it), and give back any scroll room - a result is tall enough.
  const toggleShowAllDiscards = (e: React.MouseEvent<HTMLButtonElement>) => {
    const button = e.currentTarget;
    const before = button.getBoundingClientRect().top;
    const collapsing = showAllDiscards;
    setShowAllDiscards(!showAllDiscards);
    if (!collapsing) return;
    requestAnimationFrame(() => {
      if (scrollRoomRef.current) scrollRoomRef.current.style.height = "";
      window.scrollBy(0, button.getBoundingClientRect().top - before);
    });
  };
  const displayedDiscardOptions = useMemo(() => {
    if (!discardOptions) return null;
    return [...discardOptions].sort((a, b) =>
      // (Discards whose waits all fall short of 起糊 go last, however they'd score.)
      Number(!!a.short) - Number(!!b.short) ||
      (discardSort === "score"
        ? (b.topTai ?? -1) - (a.topTai ?? -1) || b.liveTotal - a.liveTotal
        : b.liveTotal - a.liveTotal || (b.topTai ?? -1) - (a.topTai ?? -1))
    );
  }, [discardOptions, discardSort]);

  // Whether 明絕/絕絕's auto-detect alone (ignoring the manual state) already
  // proves one of the two true, purely to decide the shared button's floor -
  // see manualVisibleExhaust's own doc comment. Checked as exhausted first
  // since it's the strictly stronger finding (see VisibleExhaustState).
  const visibleExhaustAuto: VisibleExhaustState = scoring?.ok
    ? isVisiblyExhaustedMultiWait(scoring.result.hand, ctx)
      ? "exhausted"
      : isVisiblyTripledWinningTile(scoring.result.hand, ctx)
        ? "triple"
        : "none"
    : "none";
  // Whether the winning tile's kind is ALSO sitting elsewhere in this
  // hand's own concealed tiles - if so, the MANUAL half of 明絕/絕絕 (both
  // of them - see isWinningTileHeldConcealedElsewhere's own doc comment) is
  // blocked entirely: unlike the auto-detect floor above, the manual
  // override isn't derived from declared-meld counts, so it isn't
  // automatically safe from this collision, and this tool CAN see the
  // player's own concealed hand even though it can't see the discard pile
  // or other players' melds.
  const visibleExhaustManualBlocked = scoring?.ok ? isWinningTileHeldConcealedElsewhere(scoring.result.hand, ctx) : false;
  // Whether this hand's own concealed pre-completion wait genuinely was
  // multi-way - if not, the MANUAL half of 絕絕 specifically is blocked
  // (see isGenuineMultiWait's own doc comment: 明絕 doesn't care about wait
  // count, so this only caps escalation to "exhausted", not to "triple").
  const visibleExhaustGenuineMultiWait = scoring?.ok ? isGenuineMultiWait(scoring.result.hand, ctx) : false;
  // The manual override's ceiling, folding both blocks above into a single
  // reachable top state: pinned to the auto floor when the concealed-
  // duplicate block applies (blocks both 明絕 and 絕絕 manually), else
  // capped at "triple" when the wait wasn't genuinely multi-way (blocks
  // only 絕絕 manually - 明絕 stays reachable), else uncapped.
  const visibleExhaustCeiling: VisibleExhaustState = visibleExhaustManualBlocked
    ? visibleExhaustAuto
    : visibleExhaustGenuineMultiWait
      ? "exhausted"
      : VISIBLE_EXHAUST_RANK[visibleExhaustAuto] > VISIBLE_EXHAUST_RANK.triple
        ? visibleExhaustAuto
        : "triple";
  // Every state the shared button can currently land on: at or above the
  // auto-detected floor, at or below the manual ceiling above. A floor of
  // "exhausted" (or a floor pinned to the ceiling by either block above)
  // leaves only one reachable state, which is why the button is also
  // `disabled` then.
  const visibleExhaustReachable = VISIBLE_EXHAUST_CYCLE.filter(
    (s) => VISIBLE_EXHAUST_RANK[s] >= VISIBLE_EXHAUST_RANK[visibleExhaustAuto] && VISIBLE_EXHAUST_RANK[s] <= VISIBLE_EXHAUST_RANK[visibleExhaustCeiling],
  );
  // The manual declaration, clamped to the reachable ceiling - matters when
  // the winning tile changes out from under an already-declared manual
  // state (e.g. it now collides with a concealed duplicate that didn't
  // exist a moment ago), so the button never displays a state the scoring
  // engine has actually stopped counting.
  const visibleExhaustManualClamped: VisibleExhaustState =
    VISIBLE_EXHAUST_RANK[manualVisibleExhaust] > VISIBLE_EXHAUST_RANK[visibleExhaustCeiling] ? visibleExhaustCeiling : manualVisibleExhaust;
  // The state actually shown/scored: whichever of the (clamped) manual
  // declaration and the auto-detected floor is stronger - the user can only
  // ever cycle upward from the floor (see cycleVisibleExhaust), so this is
  // just "whichever one currently has the higher rank."
  const visibleExhaustEffective: VisibleExhaustState =
    VISIBLE_EXHAUST_RANK[visibleExhaustManualClamped] > VISIBLE_EXHAUST_RANK[visibleExhaustAuto] ? visibleExhaustManualClamped : visibleExhaustAuto;
  // Steps the shared button to its next reachable state.
  const cycleVisibleExhaust = () => {
    const idx = visibleExhaustReachable.indexOf(visibleExhaustEffective);
    const next = visibleExhaustReachable[(idx + 1) % visibleExhaustReachable.length];
    setManualVisibleExhaust(next);
    // The reverse of cycleRobKong's own linkage: 搶槓 depends on 明絕 always
    // being true, so if this cycle actually turns 明絕 off - checked as the
    // *effective* state (auto-detect OR manual), not just this manual step
    // alone, since auto-detection can still be holding it on regardless of
    // what the user just cycled to - 搶槓 no longer has a leg to stand on
    // either.
    const nextEffective = VISIBLE_EXHAUST_RANK[next] > VISIBLE_EXHAUST_RANK[visibleExhaustAuto] ? next : visibleExhaustAuto;
    if (nextEffective === "none" && robKong > 0) setRobKong(0);
  };

  // The 食胡 tile's own instance within the scored decomposition, for the hand
  // strip's grouped 手牌 row (same lookup the result breakdown uses).
  const scoredWinningInstance = scoring?.ok
    ? findWinningTileInstance(scoring.result.hand, declaredMelds.length, winningTile)
    : null;
  const secondWinningInstance = scoring?.ok && scoring.result.second
    ? findWinningTileInstance(scoring.result.second.hand, 0, winningTile)
    : null;
  // Tapping the strip goes back to entering tiles: the picker opens if it
  // was collapsed, and the page scrolls to the top of the input area, so
  // the hand card sits under the toolbar with the picker right below it.
  // Measured from the input area rather than the card itself - the card is
  // sticky, so its own position isn't where it sits in the page.
  const jumpToPicker = () => {
    setPickerCollapsed(false);
    const zone = handCardRef.current?.parentElement;
    if (!zone) return;
    const toolbarBottom = toolbarRef.current?.getBoundingClientRect().bottom ?? 0;
    window.scrollTo({ top: zone.getBoundingClientRect().top + window.scrollY - toolbarBottom, behavior: "smooth" });
  };

  // The group held down in a result pattern's breakdown. The result has no
  // DECLARED/CONCEALED boxes of its own (the strip shows the hand), so it
  // lights up here in the strip instead.
  const [pressedResultGroup, setPressedResultGroup] = useState<Tile[] | null>(null);
  const stripGroupClass = (tiles: Tile[], extra = "") =>
    ["hand-strip-group", extra, isSameGroup(tiles, pressedResultGroup) && "pattern-highlighted"].filter(Boolean).join(" ");

  // What the collapsed Situation card lists: each declaration that's on, by
  // the same label its chip shows.
  const activeConditionLabels = [
    dealerStreak > 0 && dealerStreakLabel(dealerStreak),
    effectiveSelfDraw && "自摸",
    riichi !== "none" && RIICHI_LABELS[riichi],
    instantWin && "一發",
    eatRiichi && "食叮",
    earlyWin !== "none" && EARLY_WIN_LABELS[earlyWin],
    multiWin !== "none" && MULTI_WIN_LABELS[multiWin],
    heavenlyWin !== "none" && HEAVENLY_WIN_LABELS[heavenlyWin],
    lastTileWin !== "none" && LAST_TILE_WIN_LABELS[lastTileWin],
    flowerDraw > 0 && countLabel("花摸", flowerDraw),
    kongDraw > 0 && countLabel("槓摸", kongDraw),
    robKong > 0 && countLabel("搶槓", robKong),
    visibleExhaustEffective !== "none" && VISIBLE_EXHAUST_LABELS[visibleExhaustEffective],
  ].filter((l): l is string => typeof l === "string");
  // A style with no chips of its own still gets 自摸.
  const summaryLabels = otherStyle ? (styleUi.Situation ? (styleUi.situationLabels?.(styleSituation) ?? []) : plainSituationLabels(styleSituation)) : activeConditionLabels;
  const StyleSituation = otherStyle ? (styleUi.Situation ?? PlainSituation) : undefined;
  const StyleRulesSheet = otherStyle ? styleUi.RulesSheet : undefined;

  return (
    <section className="panel scoring-panel">
      {forScores && (
        <div className="for-scores-banner" role="status">
          <span className="for-scores-text">
            <span>
              <strong>For Ledger:</strong> {forScores.player} {forScores.zhaHu ? "詐胡 - what the hand is worth" : forScores.from === null ? "自摸" : forScores.fromName ? `食 ${forScores.fromName}` : "食胡"}
              {(forScores.draft?.entries.length ?? 1) > 1 && ` · ${forScores.draft!.entries.length === 2 ? "雙響" : "三響"}`}
            </span>
            <span className="for-scores-sub">
              Winds set: {"東南西北"[forScores.roundWind - 1]}圈 · {"東南西北"[forScores.seatWind - 1]}家
            </span>
          </span>
          <button type="button" className="for-scores-cancel" onClick={onCancelForScores}>
            Cancel
          </button>
        </div>
      )}
      {styleRulesOpen && StyleRulesSheet && (
        <StyleRulesSheet rules={rulesForStyle} onChange={(r: unknown) => onStyleRules?.(r)} onClose={() => setStyleRulesOpen(false)} />
      )}
      {rulesOpen && (
        <TaiRulesSheet
          store={ruleStore}
          engine={taiRules.rules.engine}
          incoming={incomingRules ?? null}
          corrupt={taiRules.corrupt}
          previewTotal={previewTotal}
          onClose={() => {
            setRulesOpen(false);
            onIncomingRulesHandled?.();
          }}
          onSave={(store, engine) => {
            onSaveRuleStore(store, engine);
            setRulesOpen(false);
            onIncomingRulesHandled?.();
          }}
        />
      )}
      <div className="scoring-toolbar" ref={toolbarRef}>
        <ToolbarLogo />
        {/* Reset also puts the picker back to its Classic rows. */}
        <ConfirmResetButton
          title="Reset the hand, winds and declarations"
          onConfirm={() => {
            handleReset();
            setPickerLayout("classic");
          }}
          disabled={handEmpty && conditionsAtDefault && !scanActive && pickerLayout === "classic"}
        />
        <button
          type="button"
          className={`toolbar-button toolbar-scan${forScores?.scan && handEmpty && !scanActive ? " is-attention" : ""}`}
          onClick={() => handScannerRef.current?.trigger()}
          disabled={scanBusy}
        >
          <ToolbarIcon kind="camera" />
          <span className="toolbar-label">Scan</span>
        </button>
        {/* The camera sheet 📷 Scan opens (capture="environment") is
            camera-only on iOS Safari - no way back to an existing photo
            from inside it - so this is the separate escape hatch straight
            to the OS's own photo picker for someone who already has the
            shot taken. */}
        <button
          type="button"
          className="toolbar-button toolbar-photos"
          onClick={() => handScannerRef.current?.triggerLibrary()}
          disabled={scanBusy}
          title="Choose an existing photo instead of the camera"
        >
          <ToolbarIcon kind="photos" />
          <span className="toolbar-label">Photos</span>
        </button>
        {(!otherStyle || StyleRulesSheet) && (
        <button
          type="button"
          className={`toolbar-button toolbar-rules${(otherStyle ? styleRulesCustom : rulesAffectScoring(taiRules.rules)) ? " is-custom" : ""}`}
          onClick={() => (otherStyle ? setStyleRulesOpen(true) : setRulesOpen(true))}
          title={otherStyle ? `設定 - the ${engine.label.zh} table rules` : `設定 - the farn rules (${taiRules.name})`}
        >
          <ToolbarIcon kind="settings" />
          <span className="toolbar-label">設定</span>
        </button>
        )}
        <span className="toolbar-status">
          {/* The tile count while entering, then the total in its place once
              the hand scores (a scored hand is always complete, so the count
              would only repeat it). The total stays in reach while scrolled
              up at the picker; tapping it jumps down to the full result. */}
          {styleScoring?.ok && (
            <button type="button" className="toolbar-total" onClick={jumpToResult} title="Jump to the score breakdown">
              {styleScoring.result.total}
              {engine.label.unit}
            </button>
          )}
          {!scoring?.ok && !styleScoring?.ok && (
            // Tinted once the hand is ready - one tile from a win, with
            // waits listed below.
            <span className={`tile-count-pill${projectedWaits && projectedWaits.length > 0 ? " is-ready" : ""}`}>
              {totalTiles}/{requiredSize}
            </span>
          )}
          {scoring?.ok && (
            <button
              type="button"
              className="toolbar-total"
              onClick={jumpToResult}
              title="Jump to the score breakdown"
            >
              {scoring.result.total}
              <span className="visually-hidden"> farn</span>
            </button>
          )}
        </span>
        <CollapsiblePanel open={!handCardVisible && totalTiles > 0} className="hand-strip-wrap">
          <button
            type="button"
            className="hand-strip"
            onClick={jumpToPicker}
            title="Back to the tile picker"
            tabIndex={handCardVisible ? -1 : undefined}
          >
            {/* One tinted panel per region, in table order: bonus tiles,
                then the declared melds (both green, as in the result's
                DECLARED box), then the concealed tiles (grey; 8 a line, so a
                long hand wraps). */}
            {bonusTiles.length > 0 && (
              <span className="hand-strip-row hand-strip-tint is-declared">
                {sortBonusTiles(bonusTiles).map((tile) => (
                  <BonusGlyphSpan key={`${tile.kind}${tile.rank}`} tile={tile} label />
                ))}
              </span>
            )}
            {/* Scored, the declared melds come from the decomposition too,
                so a pattern's pressed group can light up here. */}
            {declaredMelds.length > 0 && scoring?.ok && (
              <span className="hand-strip-row hand-strip-melds hand-strip-tint is-declared">
                {scoring.result.hand.melds.slice(0, declaredMelds.length).flatMap((meld, i) =>
                  displayGroupsFor(scoring.result.hand, meld.tiles).map((tiles, j) => (
                    <span key={`${i}-${j}`} className={stripGroupClass(tiles, meld.concealed ? "concealed-kong-meld" : "")}>
                      {tiles.map((t, k) => (
                        <TileGlyphSpan key={k} tile={t} highlight={t === scoredWinningInstance} />
                      ))}
                    </span>
                  ))
                )}
              </span>
            )}
            {declaredMelds.length > 0 && !scoring?.ok && (
              <span className="hand-strip-row hand-strip-melds hand-strip-tint is-declared">
                {declaredMelds.map((meld) => (
                  <span key={meld.id} className={`hand-strip-group${meld.concealed ? " concealed-kong-meld" : ""}`}>
                    {meld.tiles.map((t, i) => (
                      <TileGlyphSpan key={i} tile={t} />
                    ))}
                  </span>
                ))}
              </span>
            )}
            {/* Once the hand scores, 手牌 shows the scored decomposition -
                melds, then the pair - like the result's CONCEALED box; a
                嚦咕雙食 hand, which also reads as an ordinary hand, gets a
                second row for that reading, under an "and" divider (嚦咕雙食
                scores both readings). Until the hand scores,
                just the sorted tiles. */}
            {concealedTiles.length > 0 &&
              (scoring?.ok ? (
                <span className="hand-strip-tint is-concealed">
                  <span className="hand-strip-row hand-strip-melds">
                    {concealedDisplayGroups(scoring.result.hand, declaredMelds.length).map(({ tiles }, i) => (
                      <span key={i} className={stripGroupClass(tiles)}>
                        {tiles.map((t, j) => (
                          <TileGlyphSpan key={j} tile={t} highlight={t === scoredWinningInstance} />
                        ))}
                      </span>
                    ))}
                  </span>
                  {scoring.result.second && (
                    <span className="hand-strip-row hand-strip-melds hand-strip-alt">
                      {/* Sits on the divider between the two readings. */}
                      <span className="hand-strip-tag" title="嚦咕雙食 - also reads as an ordinary hand, and both readings score">
                        and
                      </span>
                      {concealedDisplayGroups(scoring.result.second.hand, 0).map(({ tiles }, i) => (
                        <span key={i} className={stripGroupClass(tiles)}>
                          {tiles.map((t, j) => (
                            <TileGlyphSpan key={j} tile={t} highlight={t === secondWinningInstance} />
                          ))}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              ) : (
                <span className="hand-strip-row hand-strip-tint is-concealed">
                  {shownConcealed.map((t) => (
                    <TileGlyphSpan key={t.id} tile={t} highlight={!nearComplete && isWinningTile(t)} />
                  ))}
                </span>
              ))}
          </button>
        </CollapsiblePanel>
      </div>

      <HandScanner
        ref={handScannerRef}
        hideTrigger
        scanShape={scanShape}
        onBusyChange={setScanBusy}
        onActiveChange={setScanActive}
        // A scan asked for from Scores and backed out of: straight back there.
        onAbandon={() => {
          if (forScores?.scan && handEmpty) onCancelForScores?.();
        }}
        regionLabels={["Concealed", "Declared"]}
        regionIssue={scanRegionIssue}
        onConfirm={applyScannedRegions}
        autoApply={isScannedHandWinning}
        winningGuess={(regions) => guessWinningDetection(regions[0]?.detections ?? [])}
        holdForReview={scanKeepsWhatsOnScreen}
      />

      {loadedTestHand && (
        <div className="test-hand-banner">
          <span className="test-hand-banner-text">
            <span className="test-hand-banner-kicker">Test hand · {testHandGroupLabel(loadedTestHand.hand.group)}</span>
            {loadedTestHand.hand.name}
            <span className="test-hand-banner-total">
              Test total {loadedTestHand.total}
              {scoring?.ok && scoring.result.total !== loadedTestHand.total && (
                <>
                  {" "}
                  · app shows {scoring.result.total}: this test sets a situation the app's buttons don't allow, so the
                  app adjusts it
                </>
              )}
            </span>
          </span>
          <button type="button" onClick={() => setLoadedTestHand(null)} aria-label="Dismiss" title="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* The input area: the hand card and the picker. Inside it the hand
          card is sticky under the toolbar, so the picker scrolls beneath it
          and every picker row can be reached with the hand still in view;
          once scrolled past the picker the card leaves with the area, and
          the toolbar's compact strip takes over. */}
      <div className="input-zone">
        <div className="card hand-card" ref={handCardRef}>
          <div className={`hand-region${addTo === "hand" ? "" : " is-target"}`}>
            {/* No label line: the sticky card is kept to just its two boxes.
                An empty box carries its label inside; once filled, its tiles
                speak for it. Clearing is the 選牌 header's Clear (both boxes)
                or a tap on a tile. */}
            <div
              className="hand-display breakdown-groups is-focusable"
              onClick={focusPicker("declared")}
              {...declaredClear.handlers}
              title={declaredEmpty ? "門前 - tap to declare a meld (上 / 碰 / 明槓 / 暗槓), or tap a flower below" : undefined}
            >
              {declaredClear.prompt}
              {declaredMelds.length === 0 && bonusTiles.length === 0 ? (
                <span className="hand-region-label hand-region-label-inset">門前 Declared</span>
              ) : (
                <>
                  {bonusTiles.length > 0 && (
                    <div className="breakdown-group bonus-tile-group">
                      {sortBonusTiles(bonusTiles).map((tile) => (
                        <button
                          type="button"
                          key={`${tile.kind}${tile.rank}`}
                          className={`bonus-tile-remove${newestBonus && newestBonus.kind === tile.kind && newestBonus.rank === tile.rank ? " is-newest" : ""}`}
                          onClick={() => removeBonusTile(tile)}
                          title={`${bonusTileLabel(tile)} - tap to remove`}
                        >
                          <BonusGlyphSpan tile={tile} large />
                        </button>
                      ))}
                    </div>
                  )}
                  {declaredMelds.map((meld) => (
                    <DeclaredMeldButton
                      key={meld.id}
                      meld={meld}
                      onRemove={() => removeMeld(meld.id)}
                      onToggleConcealed={() => toggleMeldConcealed(meld.id)}
                      newest={meld.id === newestMeldId}
                    />
                  ))}
                </>
              )}
            </div>
            {addTo !== "hand" && <span className="picker-mode-chip">{MELD_PICKER_LABELS[addTo]}</span>}
          </div>
          <div className={`hand-region${addTo === "hand" ? " is-target" : ""}`}>
            {/* Same as 門前: empty, the label sits inside the box (the
                long-presses are listed under the 選牌 header's ?). */}
            <div
              className="hand-display is-focusable"
              onClick={focusPicker("concealed")}
              {...concealedClear.handlers}
              title={concealedTiles.length === 0 ? "手牌 - tap to pick tiles below" : undefined}
            >
              {concealedClear.prompt}
              {concealedTiles.length === 0 ? (
                <span className="hand-region-empty">
                  <span className="hand-region-label hand-region-label-inset">手牌 Concealed</span>
                </span>
              ) : (
                // While near-complete, the tile that completes the hand isn't in
                // hand yet - each projected wait supplies its own 食胡 tile - so the
                // long-press marker is meaningless here: fall back to plain
                // tap-to-remove tiles and drop the hint until the hand is whole.
                // The last tile in - ⌫'s next - is highlighted (sorted or not).
                shownConcealed.map((t) =>
                  nearComplete ? (
                    <HandTileButton key={t.id} tile={t} onClick={() => removeConcealedTile(t.id)} newest={t.id === newestConcealedId} />
                  ) : (
                    <WinningTileHandButton
                      key={t.id}
                      tile={t}
                      isWinning={isWinningTile(t)}
                      onRemove={() => removeConcealedTile(t.id)}
                      onToggleWinning={() => toggleWinningTile(t)}
                      newest={t.id === newestConcealedId}
                    />
                  )
                )
              )}
            </div>
            {addTo === "hand" && <span className="picker-mode-chip">手牌</span>}
          </div>
        </div>

        <div className="section-head picker-head">
          <button
            type="button"
            className="section-title section-title-toggle"
            onClick={() => setPickerCollapsed((c) => !c)}
            aria-expanded={!pickerCollapsed}
            title={pickerCollapsed ? "Show tile picker" : "Hide tile picker"}
          >
            選牌 <span className="section-title-en">Add tiles</span>
          </button>
          <PickerLayoutToggle />
          <span className="section-head-actions">
            <button
              type="button"
              className={`region-toggle${sortMode ? " toggle-on" : ""}`}
              onClick={() => setSortMode((v) => !v)}
              aria-pressed={sortMode}
              title={sortMode ? "Sort: on — new tiles are kept in order" : "Sort: off — new tiles keep input order"}
            >
              Sort
            </button>
            {/* Empties both 門前 and 手牌 at once (the situation stays) -
                shown only when there's something to clear. */}
            {!handEmpty && (
              <ConfirmTextAction
                label="Clear"
                onConfirm={() => {
                  resetDeclared();
                  resetConcealed();
                  setLoadedTestHand(null);
                }}
                title="Remove every tile - 門前 and 手牌 - and keep the situation"
              />
            )}
            <button
              type="button"
              className="help-toggle"
              onClick={() => setGesturesOpen(true)}
              aria-label="Gestures"
              title="Taps and long-presses"
            >
              ?
            </button>
            <PickerCollapseToggle collapsed={pickerCollapsed} onToggle={() => setPickerCollapsed((c) => !c)} />
          </span>
        </div>
        {gesturesOpen && <GesturesSheet onClose={() => setGesturesOpen(false)} />}
        {undoToast.toast}

        <CollapsiblePanel open={!pickerCollapsed}>
          <div className="card picker-card">
            {/* Where a tap lands, as two separate groups: 手牌 adds one
                concealed tile; the 門前 group's four meld kinds drop a whole
                declared meld starting at the tapped tile. Still one tap to any
                choice - the split and the captions are what keep the two
                apart. */}
            <div className="add-to-row" ref={addToRowRef}>
              <div className="add-to-group add-to-concealed">
                <span className="add-to-caption">手牌 Concealed</span>
                <div className="segmented" role="group" aria-label="Add to concealed hand">
                  <button
                    type="button"
                    className={addTo === "hand" ? "toggle-on" : undefined}
                    aria-pressed={addTo === "hand"}
                    onClick={() => setAddTo("hand")}
                    title="Tap a tile to add it to the concealed hand"
                  >
                    手牌
                  </button>
                </div>
              </div>
              <div className="add-to-group add-to-declared">
                <span className="add-to-caption">門前 Declared</span>
                <div className="segmented" role="group" aria-label="Declare a meld">
                  {(["run", "triplet", "exposed-kong", "concealed-kong"] as MeldPickerKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={addTo === k ? "toggle-on" : undefined}
                      aria-pressed={addTo === k}
                      onClick={() => {
                        setAddTo(k);
                        setMeldKind(k);
                      }}
                      title={`Tap a tile to declare a ${MELD_PICKER_LABELS[k]} starting at it`}
                    >
                      {MELD_PICKER_LABELS[k]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {pickerLayout === "numpad" ? (
              <NumpadPicker renderTile={renderPickerTile} renderBonus={usesBonus ? renderPickerBonus : undefined} backspace={backspaceKey} />
            ) : (
            <div className="tile-picker">
              {SUIT_ORDER.map((suit) => (
                <div className="suit-row" key={suit}>
                  {allTileKinds()
                    .filter((t) => t.suit === suit)
                    .map(renderPickerTile)}
                </div>
              ))}
              {/* ⌫ last of all, in the corner after 竹. */}
              <div className="suit-row bonus-row">
                {usesBonus && BONUS_TILES.map(renderPickerBonus)}
                {backspaceKey}
              </div>
            </div>
            )}
          </div>
        </CollapsiblePanel>
      </div>

      <div className="section-head">
        <button
          type="button"
          className="section-title section-title-toggle"
          onClick={() => setSituationCollapsed((c) => !c)}
          aria-expanded={!situationCollapsed}
          title={situationCollapsed ? "Show situation" : "Hide situation"}
        >
          情況 <span className="section-title-en">Situation</span>
        </button>
        <span className="section-head-actions">
          {/* The scoped resets only appear once their block has something to
              clear, so a fresh screen shows just the toolbar's ↺. */}
          {!conditionsAtDefault && (
            <ConfirmTextAction
              label="Reset"
              onConfirm={resetConditions}
              title="Set both winds back to 東 and turn off every declaration (莊, 自摸, 叮 …)"
            />
          )}
          <PickerCollapseToggle
            collapsed={situationCollapsed}
            onToggle={() => setSituationCollapsed((c) => !c)}
            label="situation"
          />
        </span>
      </div>

      {/* Collapsed: one line of what's set - the winds, then whatever is
          switched on - so the conditions stay visible; tap to expand. */}
      <CollapsiblePanel open={situationCollapsed}>
        <button
          type="button"
          className="card situation-summary"
          onClick={() => setSituationCollapsed(false)}
          title="Show the situation controls"
          tabIndex={situationCollapsed ? undefined : -1}
        >
          {/* The winds are pills too, like every switched-on declaration. */}
          <span className="situation-summary-chip">{WIND_SHORT[roundWind]}圈</span>
          <span className="situation-summary-chip">{WIND_SHORT[seatWind]}位</span>
          {summaryLabels.length > 0 ? (
            summaryLabels.map((label) => (
              <span key={label} className="situation-summary-chip">
                {label}
              </span>
            ))
          ) : (
            <span className="hint">No declarations</span>
          )}
        </button>
      </CollapsiblePanel>

      <CollapsiblePanel open={!situationCollapsed}>
        <div className="card">
          <div className="wind-pickers">
            <WindPicker label="Round wind" zh="圈風" value={roundWind} onChange={setRoundWind} />
            <WindPicker label="Seat wind" zh="門風" value={seatWind} onChange={setSeatWind} />
          </div>

          {StyleSituation && <StyleSituation value={styleSituation} onChange={setStyleSituation} concealed={!hasDeclaredMeld} closed={declaredMelds.every((m) => m.concealed)} kongs={kongCount} rules={situationRules} seatWind={seatWind} />}
          {!otherStyle && (
          <div className="scoring-context chip-grid">
            {/* 莊 and its 連莊 streak as one stepper, first in the grid and
                two chips wide: 0 = not dealer (莊 unhighlighted), 1 = 莊, n = 莊連(n-1).
                A fixed slot, so turning it on never reshuffles the chips. */}
            <div className="stepper chip-stepper" role="group" aria-label="Dealer streak">
              <button
                type="button"
                className="stepper-step"
                onClick={() => bumpDealerStreak(-1)}
                disabled={dealerStreak === 0}
                aria-label="Decrease dealer streak"
                title="莊 - step the streak down by 1 (to off at 0)"
              >
                −
              </button>
              <button
                type="button"
                className={`stepper-value${dealerStreak > 0 ? " toggle-on" : ""}`}
                aria-pressed={dealerStreak > 0}
                onClick={toggleDealerStreak}
                title={dealerStreak > 0 ? "莊 - tap to turn off (0 farn)" : "莊 - tap to declare (1 farn); use + / − to build up a 連莊 streak"}
              >
                {dealerStreakLabel(dealerStreak)}
              </button>
              <button
                type="button"
                className="stepper-step"
                onClick={() => bumpDealerStreak(1)}
                aria-label="Increase dealer streak"
                title={dealerStreak > 0 ? "莊 - step the streak up by 1 (連莊)" : "莊 - declare dealer (1 farn)"}
              >
                +
              </button>
            </div>
            <button
              type="button"
              className={effectiveSelfDraw ? "toggle-on" : undefined}
              aria-pressed={effectiveSelfDraw}
              onClick={() => {
                if (effectiveSelfDraw) {
                  // Turning off while forced/held on by 花摸/槓摸/河底撈魚/
                  // 海底撈月/天胡 cascades to turning those off too (see
                  // deactivateSelfDrawGroup), not just flip the
                  // (possibly already false) manual flag and leave 自摸 stuck
                  // on regardless.
                  deactivateSelfDrawGroup();
                } else {
                  setSelfDraw(true);
                  deactivateClaimedWinGroup();
                }
              }}
              title="自摸 - self-draw vs won off a discard (also turned on by 花摸/槓摸/河底撈魚/海底撈月/天胡, and mutually exclusive with 搶槓/雙響/三響/地胡/食叮 - turning any one of these on turns the others off)"
            >
              自摸
            </button>
            <button
              type="button"
              className={riichi !== "none" ? "toggle-on" : undefined}
              aria-pressed={riichi !== "none"}
              disabled={heavenlyWin !== "none"}
              onClick={cycleRiichi}
              title={
                heavenlyWin !== "none"
                  ? "叮 - blocked by 天胡/地胡/人胡: winning on the very first opportunity leaves no prior turn to have declared riichi on"
                  : hasDeclaredMeld
                    ? "叮 - tap to cycle 叮 / off (天叮/地叮 need a fully concealed hand - a declared meld rules them out)"
                    : "叮 - tap to cycle 叮 / 天叮 / 地叮 / off"
              }
            >
              {RIICHI_LABELS[riichi]}
            </button>
            <button
              type="button"
              className={instantWin ? "toggle-on" : undefined}
              aria-pressed={instantWin}
              disabled={riichi === "none"}
              onClick={() => setInstantWin((w) => !w)}
              title={
                riichi === "none"
                  ? "一發 - only counts once 叮 is declared"
                  : "一發 - the hand completed within the immediate round after declaring - adds 5 farn"
              }
            >
              一發
            </button>
            <button
              type="button"
              className={eatRiichi ? "toggle-on" : undefined}
              aria-pressed={eatRiichi}
              onClick={() => {
                const next = !eatRiichi;
                setEatRiichi(next);
                // Eating into the completed hand off a discard is a claimed
                // win, mutually exclusive with self-draw - see
                // deactivateSelfDrawGroup's own comment.
                if (next) deactivateSelfDrawGroup();
              }}
              title="食叮 - adds 5 farn regardless of whether 叮 is declared; mutually exclusive with 自摸/花摸/槓摸/河底撈魚/海底撈月/天胡"
            >
              食叮
            </button>
            <button
              type="button"
              className={earlyWin !== "none" ? "toggle-on" : undefined}
              aria-pressed={earlyWin !== "none"}
              onClick={cycleEarlyWin}
              title="Won while the discard count (excluding the completing tile) was still at or under this number - tap to cycle 四子內(60) / 七子內(30) / 十子內(15) / off (mutually exclusive with 河底撈魚/海底撈月)"
            >
              {EARLY_WIN_LABELS[earlyWin]}
            </button>
            <button
              type="button"
              className={multiWin !== "none" ? "toggle-on" : undefined}
              aria-pressed={multiWin !== "none"}
              onClick={cycleMultiWin}
              title="Multiple players won off the same discard - tap to cycle 雙響(5) / 三響(10) / off (mutually exclusive with 自摸, same as 搶槓)"
            >
              {MULTI_WIN_LABELS[multiWin]}
            </button>
            <button
              type="button"
              className={heavenlyWin !== "none" ? "toggle-on" : undefined}
              aria-pressed={heavenlyWin !== "none"}
              disabled={hasDeclaredMeld || riichi !== "none"}
              onClick={cycleHeavenlyWin}
              title={
                hasDeclaredMeld
                  ? "天胡/地胡/人胡 all need a fully concealed hand (an untouched initial-turn win) - a declared meld rules them out"
                  : riichi !== "none"
                    ? "天胡/地胡/人胡 - blocked by 叮: these describe winning before any turn, which couldn't have happened once riichi was already declared"
                    : "Tap to cycle 天胡(160) / 地胡(120) / 人胡(80) / off - 天胡 also turns on 自摸 (deactivating 搶槓/雙響/三響/地胡), 地胡 also turns off 自摸; all 3 are mutually exclusive with 河底撈魚/海底撈月"
              }
            >
              {HEAVENLY_WIN_LABELS[heavenlyWin]}
            </button>
            <button
              type="button"
              className={lastTileWin !== "none" ? "toggle-on" : undefined}
              aria-pressed={lastTileWin !== "none"}
              onClick={cycleLastTileWin}
              title="Tap to cycle 河底撈魚(5) / 海底撈月(10) / off - 海底撈月 auto-upgrades to 海底撈月(一筒)(20) if the winning tile is 1 Tong, no separate declaration needed; either state also turns on 自摸 (deactivating 搶槓/雙響/三響/地胡); also mutually exclusive with 四子內/七子內/十子內 and with 天胡/地胡/人胡"
            >
              {LAST_TILE_WIN_LABELS[lastTileWin]}
            </button>
            <button
              type="button"
              className={flowerDraw > 0 ? "toggle-on" : undefined}
              aria-pressed={flowerDraw > 0}
              disabled={bonusTiles.length === 0}
              onClick={cycleFlowerDraw}
              title={
                bonusTiles.length === 0
                  ? "花摸 - no bonus tiles in hand to have flowered off of"
                  : `Tap to cycle 花摸x0-x${bonusTiles.length} (2 farn each, capped at the ${bonusTiles.length} bonus tile${bonusTiles.length === 1 ? "" : "s"} in hand) - also turns on 自摸, deactivating 搶槓/雙響/三響`
              }
            >
              {countLabel("花摸", flowerDraw)}
            </button>
            <button
              type="button"
              className={kongDraw > 0 ? "toggle-on" : undefined}
              aria-pressed={kongDraw > 0}
              disabled={kongCount === 0}
              onClick={cycleKongDraw}
              title={
                kongCount === 0
                  ? "槓摸 - no kongs declared to have drawn a replacement tile for"
                  : `Tap to cycle 槓摸x0-x${kongCount} (farn: ${kongDrawTable.slice(1, kongCount + 1).join("/")}, capped at the ${kongCount} kong${kongCount === 1 ? "" : "s"} declared) - also turns on 自摸, deactivating 搶槓/雙響/三響`
              }
            >
              {countLabel("槓摸", kongDraw)}
            </button>
            <button
              type="button"
              className={robKong > 0 ? "toggle-on" : undefined}
              aria-pressed={robKong > 0}
              onClick={cycleRobKong}
              title={`Tap to cycle 搶槓x0-x5 (farn: ${robKongTable.slice(1).join("/")}) - mutually exclusive with 自摸`}
            >
              {countLabel("搶槓", robKong)}
            </button>
            <button
              type="button"
              className={visibleExhaustEffective !== "none" ? "toggle-on" : undefined}
              aria-pressed={visibleExhaustEffective !== "none"}
              disabled={visibleExhaustReachable.length <= 1}
              onClick={cycleVisibleExhaust}
              title={
                visibleExhaustAuto === "exhausted"
                  ? "絕絕 - already true from this hand's own declared melds"
                  : visibleExhaustAuto === "triple"
                    ? "明絕 already true from this hand's own declared melds - tap to also declare 絕絕(10 farn) manually"
                    : visibleExhaustManualBlocked
                      ? "Can't declare manually - the winning tile is also sitting elsewhere in this hand's own concealed tiles, so it wasn't the last copy anywhere"
                      : !visibleExhaustGenuineMultiWait
                        ? "明絕(5) can still be declared manually, but 絕絕(10) can't - this hand's own concealed wait was only ever a single wait, not genuinely multi-way"
                        : "Tap to cycle 明絕(5) / 絕絕(10) / off - declare manually when this hand's own declared melds alone can't prove it (e.g. you saw the other copies discarded)"
              }
            >
              {VISIBLE_EXHAUST_LABELS[visibleExhaustEffective]}
            </button>
          </div>
          )}
        </div>
      </CollapsiblePanel>

      {scoring && !scoring.ok && <span className="error">{scoring.message}</span>}
      {styleScoring && !styleScoring.ok && <span className="error">{styleScoring.message}</span>}
      {styleScoring?.ok && (
        <StyleResult
          score={styleScoring.result}
          label={engine.label}
          custom={styleRulesCustom}
          pointsNote={styleUi.pointsNote?.(styleScoring.result, rulesForStyle) ?? null}
          onRules={StyleRulesSheet ? () => setStyleRulesOpen(true) : undefined}
          resultRef={resultRef}
          onJump={jumpToResult}
        />
      )}
      {styleScoring?.ok && styleScoring.result.isWin && canRecord && recordRulesDiffer && !(recordScoring?.ok && recordScoring.result.isWin) && (
        <p className="calc-help">Not a win under this Ledger game's own 設定, so it can't be recorded there.</p>
      )}
      {styleScoring?.ok && styleScoring.result.isWin && canRecord && recordScoring?.ok && recordScoring.result.isWin && (
        <button
          type="button"
          className={`record-to-scores${forScores ? "" : " is-quiet"}`}
          title={recordRulesDiffer ? `Recorded under the game's own 設定: ${recordScoring.result.total}${engine.label.unit ?? ""}` : undefined}
          onClick={() => {
            const result = recordScoring.result;
            recorded.current = true;
            onRecord({
              seatWind,
              selfDraw: styleSituation.selfDraw,
              // (JP: 13+ 飜 short of 役滿 - 數え役滿 off - is a 三倍滿; the
              // Ledger keys 13 飜 as 役滿, so it goes in as 12, which pays the same.)
              // (A 數え役滿 - 13+ 飜 with no yakuman of its own - is one 役滿, however many.)
              tai: result.limitName === "三倍滿" ? Math.min(result.total, 12) : result.limitName === "役滿" && !result.lines.some((l) => l.value === "limit") ? Math.min(result.total, 13) : result.total,
              removedDealerTai: 0,
              patterns: result.lines.map((l) => ({ id: l.id, name: l.zh.slice(0, PATTERN_NAME_MAX), tai: l.value === "limit" ? (l.limitValue ?? result.total) : l.value })),
              // A style with 符 (JP): the hand's, so the Ledger pays it as
              // scored - a limit's too (4 飜 40 符 is a 滿貫 only with its 符).
              ...(result.fu !== undefined ? { fu: result.fu } : {}),
              scoring: snapshot(),
            });
          }}
        >
          {forScores ? "Back to Ledger" : "Record to Ledger ›"}
        </button>
      )}

      {scoring?.ok && (
        <>
          {/* One-row total above the patterns - the toolbar pill's jump
              target. */}
          {/* Tapping the card does what the toolbar's total pill does. (To
              share the hand, it's the top row of Recent below.) */}
          <div className="result-total" ref={resultRef} onClick={jumpToResult}>
            <span className="result-total-label">
              Total
              {/* How this total was worked out, when it isn't the plain house list. */}
              {scoring.result.engineFallback ? (
                <button type="button" className="rules-badge is-warning" onClick={(e) => (e.stopPropagation(), setRulesOpen(true))}>
                  Original rules · custom scoring failed
                </button>
              ) : taiRules.rules.engine === "legacy" ? (
                <button type="button" className="rules-badge" onClick={(e) => (e.stopPropagation(), setRulesOpen(true))}>
                  Original rules
                </button>
              ) : (
                rulesAffectScoring(taiRules.rules) && (
                  <button type="button" className="rules-badge" onClick={(e) => (e.stopPropagation(), setRulesOpen(true))}>
                    {taiRules.name}
                  </button>
                )
              )}
            </span>
            <span className="result-total-value">
              {scoring.result.total}
              <span className="visually-hidden"> farn</span>
            </span>
          </div>
          {canRecord && (
            <button
              type="button"
              className={`record-to-scores${forScores ? "" : " is-quiet"}`}
              onClick={() => {
                // Whatever of 底, 莊/連莊 and 雙響/三響 this Ledger game adds
                // itself comes out here; what it's set not to add stays in.
                const readings = [scoring.result, ...(scoring.result.second ? [scoring.result.second] : [])];
                const off = ledgerHandOff(readings, scoring.result.total, ledgerSettings ?? LEDGER_DEFAULTS);
                recorded.current = true;
                onRecord({
                  seatWind,
                  selfDraw: effectiveSelfDraw,
                  tai: off.tai,
                  removedDealerTai: off.removedDealerTai,
                  ...(off.removedMultiTai ? { removedMultiTai: off.removedMultiTai } : {}),
                  ...(off.removedBaseTai ? { removedBaseTai: off.removedBaseTai } : {}),
                  ...(rulesFingerprint(taiRules.rules) ? { rules: rulesFingerprint(taiRules.rules)! } : {}),
                  patterns: readings.flatMap((r) =>
                    r.matched
                      .filter((m) => !off.ledgerAdds(m.pattern.id))
                      .map((m) => ({ id: m.pattern.id, name: patternDisplayName(m.pattern, r.hand).slice(0, PATTERN_NAME_MAX), tai: m.tai }))
                  ),
                  scoring: snapshot(),
                });
              }}
            >
              {forScores ? "Back to Ledger" : "Record to Ledger ›"}
            </button>
          )}

          <ScoringBreakdown
            matched={scoring.result.matched}
            hand={scoring.result.hand}
            declaredCount={declaredMelds.length}
            winningTile={winningTile}
            ctx={ctx}
            showHand={false}
            onPressedGroupChange={setPressedResultGroup}
          />

          {scoring.result.second && (
            <>
              {/* 嚦咕雙食: the same tiles also read as an ordinary hand, and
                  both readings score - so "and", not "or". */}
              <div className="reading-and" title="嚦咕雙食 - the same tiles also read as an ordinary hand, and both readings score">
                and
              </div>
              <ScoringBreakdown
                matched={scoring.result.second.matched}
                hand={scoring.result.second.hand}
                declaredCount={0}
                winningTile={winningTile}
                ctx={ctx}
                showHand={false}
                onPressedGroupChange={setPressedResultGroup}
              />
            </>
          )}
        </>
      )}

      {nearComplete && displayedProjectedWaits !== null && (
        <>
          <div className="section-head">
            <span className="section-title">
              聽牌 <span className="section-title-en">Waits</span>
              {displayedProjectedWaits.length > 0 && <span className="section-meta">tap a wait for its score</span>}
            </span>
            {displayedProjectedWaits.length > 1 && (
              <button
                type="button"
                className="projected-sort-toggle"
                onClick={() => setProjectedSort((s) => (s === "score" ? "tiles" : "score"))}
                title={
                  projectedSort === "score" ? "Sorted by score — tap to sort by tile" : "Sorted by tile — tap to sort by score"
                }
              >
                {projectedSort === "score" ? "Sort: score" : "Sort: tile"}
              </button>
            )}
          </div>
          <div className="waits projected-waits">
            {displayedProjectedWaits.length === 0 ? (
              <span className="waits-label">Not tenpai — no tile completes this hand.</span>
            ) : (
              <>
                {isUniversalWait(displayedProjectedWaits.length, concealedTiles) && (
                  <span className="waits-label universal-wait">Universal wait — any tile completes this hand.</span>
                )}
                {displayedProjectedWaits.map((pw) => (
                  <ProjectedWaitRow key={tileKey(pw.wait)} projected={pw} declaredCount={declaredMelds.length} ctx={ctx} styleLabel={otherStyle ? engine.label : undefined} />
                ))}
              </>
            )}
          </div>
        </>
      )}

      {displayedDiscardOptions !== null && (
        <>
          <div className="section-head">
            {(() => {
              const caption = (
                <>
                  打牌 <span className="section-title-en">Discards</span>
                  {displayedDiscardOptions.length > 0 && (
                    <span className="section-meta">
                      {displayedDiscardOptions.length} keep tenpai
                    </span>
                  )}
                </>
              );
              // On a winning hand the list is a what-if that folds - so, like
              // the other folding sections, its title and ▾ fold it again.
              return discardsFoldable ? (
                <button
                  type="button"
                  className="section-title section-title-toggle"
                  onClick={() => setWhatIfOpen((o) => !o)}
                  aria-expanded={whatIfOpen}
                  title={whatIfOpen ? "Hide discards" : "Show discards"}
                >
                  {caption}
                </button>
              ) : (
                <span className="section-title">{caption}</span>
              );
            })()}
            <span className="section-head-actions">
              {displayedDiscardOptions.length > 1 && !discardsFolded && (
                <button
                  type="button"
                  className="projected-sort-toggle"
                  onClick={() => setDiscardSort((s) => (s === "score" ? "live" : "score"))}
                  title={
                    discardSort === "score"
                      ? `Sorted by best ${otherStyle ? engine.label.unit : "farn"} — tap to sort by live tiles`
                      : `Sorted by live tiles — tap to sort by best ${otherStyle ? engine.label.unit : "farn"}`
                  }
                >
                  {discardSort === "score" ? `Sort: ${otherStyle ? engine.label.unit : "farn"}` : "Sort: left"}
                </button>
              )}
              {discardsFoldable && (
                <PickerCollapseToggle collapsed={!whatIfOpen} onToggle={() => setWhatIfOpen((o) => !o)} label="discards" />
              )}
            </span>
          </div>
          <div className="waits projected-waits">
            {discardsFolded && displayedDiscardOptions.length > 0 ? (
              <button type="button" className="show-more-row" onClick={() => setWhatIfOpen(true)}>
                What if I discard…
              </button>
            ) : displayedDiscardOptions.length === 0 ? (
              <span className="waits-label">No discard leaves this hand tenpai.</span>
            ) : (
              <>
                {/* The best few, then the rest on request - a long list would
                    otherwise bury everything below it. */}
                {(showAllDiscards ? displayedDiscardOptions : displayedDiscardOptions.slice(0, DISCARDS_SHOWN)).map((o) => (
                  <DiscardOptionRow key={tileKey(o.discard)} option={o} declaredCount={declaredMelds.length} ctx={ctx} styleLabel={otherStyle ? engine.label : undefined} />
                ))}
                {displayedDiscardOptions.length > DISCARDS_SHOWN && (
                  <button type="button" className="show-more-row" onClick={toggleShowAllDiscards}>
                    {showAllDiscards ? "Show fewer" : `Show all ${displayedDiscardOptions.length}`}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
      {/* (Recent hands are HKTW's: scored and saved only there.) */}
      {!otherStyle && recentHands.length > 0 && (
        <>
          <div className="section-head">
            <button
              type="button"
              className="section-title section-title-toggle"
              onClick={() => setRecentCollapsed((c) => !c)}
              aria-expanded={!recentCollapsed}
              title={recentCollapsed ? "Show recent hands" : "Hide recent hands"}
            >
              最近 <span className="section-title-en">Recent</span>
              {recentCollapsed && <span className="section-meta">{recentHands.length}</span>}
            </button>
            <span className="section-head-actions">
              {!recentCollapsed && <ConfirmTextAction label="Clear" onConfirm={clearRecentHands} title="Forget every recent hand" />}
              <PickerCollapseToggle
                collapsed={recentCollapsed}
                onToggle={() => setRecentCollapsed((c) => !c)}
                label="recent hands"
              />
            </span>
          </div>
          <CollapsiblePanel open={!recentCollapsed}>
            <div className="card recent-list">
              {recentHands.map((r) => (
                <RecentHandRow key={`${r.hand}|${r.at}`} entry={r} onLoad={() => loadRecentHand(r)} rulesNow={rulesFingerprint(taiRules.rules)} />
              ))}
            </div>
          </CollapsiblePanel>
        </>
      )}
      <div className="scroll-room" ref={scrollRoomRef} aria-hidden="true" />
    </section>
  );
}

// The pip layout for each die face, as grid cells (1-9, reading left-to-right,
// top-to-bottom) that carry a pip. Rendered as a 3x3 grid so the pips land in
// the familiar positions without a sprite.
const DIE_PIPS: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

// Chinese dice: the 1 and the 4 have red pips (and the 1's is big).
const DIE_RED: Record<number, boolean> = { 1: true, 4: true };

function Die({
  value,
  onBump,
  disabled,
}: {
  value: number;
  onBump: () => void;
  disabled: boolean;
}) {
  const pips = DIE_PIPS[value] ?? [];
  return (
    <button
      type="button"
      className={`die${DIE_RED[value] ? " is-red" : ""}${value === 1 ? " is-one" : ""}${value ? "" : " is-unrolled"}`}
      onClick={onBump}
      disabled={disabled}
      aria-label={value ? `Die showing ${value} — tap to change` : "Die not rolled yet — tap to set it"}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={pips.includes(i + 1) ? "die-pip" : "die-cell"} />
      ))}
    </button>
  );
}

// The wall and where the dice break it: see lib/wallBreak.

// The longest a throw on the Dice tab's table lasts (see play3d/dice.ts's
// THROW_MS); the result shows as it ends (see useDiceRoll) - or as soon as
// the table says its dice lie still (landIn).
const WALL_THROW_MS = 2200;

// The Dice tab's tables (擲骰's wall, 座位's seats): Play's WebGL tiles on a
// tipped felt (see play3d/FeltGL), fetched with the tab.
const WallTilesGL = lazy(() => import("./play3d/DiceTableGL").then((m) => ({ default: m.WallTilesGL })));
const SeatTilesGL = lazy(() => import("./play3d/DiceTableGL").then((m) => ({ default: m.SeatTilesGL })));

// The dice for a table (see play3d/DiceTableGL): thrown (once per roll),
// or laid there - set by hand, or changed by a tap since the throw.
function diceOnTable(values: number[], rollCount: number, lastThrow: number[] | null, which = "") {
  const thrown = lastThrow !== null && values.every((v, i) => v === lastThrow[i]);
  return { key: thrown ? `${which}t${rollCount}` : `${which}l${values.join("")}`, values, thrown };
}

// The Dice tab's table no bigger than leaves the whole tab on screen: its
// felt narrowed by as much as the page runs past the screen's foot (and back
// to its usual width when there's room), so the tab never scrolls.
// (No smaller than this, though: on a screen that short the tab scrolls.)
const FELT_MIN = 230;
function useFitStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      stage.style.removeProperty("--felt-fit");
      const page = document.scrollingElement ?? document.documentElement;
      const over = page.scrollHeight - (window.visualViewport?.height ?? window.innerHeight);
      if (over <= 0) return;
      const seen = parseFloat(getComputedStyle(stage).getPropertyValue("--felt-seen")) || 1;
      stage.style.setProperty("--felt-fit", `${Math.max(FELT_MIN, Math.floor(stage.offsetWidth - over / seen))}px`);
    };
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    fit();
    window.addEventListener("resize", soon);
    window.visualViewport?.addEventListener("resize", soon);
    // (What's round it changing height - a caption, a step's buttons.)
    const seen = new ResizeObserver(soon);
    for (const el of stage.parentElement?.children ?? []) if (el !== stage) seen.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", soon);
      window.visualViewport?.removeEventListener("resize", soon);
      seen.disconnect();
    };
  }, []);
  return stageRef;
}

// Shared dice-roll state: `count` d6 that cycle 1..6 when a die is tapped
// (bumpDie). roll() tumbles the dice faces for ~0.6s, then commits one settled
// result. `dice` is that settled result (stable during a roll, so derived
// readouts don't flicker); `faces` is what the tray shows - the tumbling values
// mid-roll, the settled ones otherwise. With `blankUntilRolled`, there is no
// result until the first roll (or a tap): `ready` is false and the faces are
// blank (0), so no total or wall break shows before anything has been rolled.
// (The Seating ceremony keeps dice that start on 1 - it only reads them after
// its own throws.) `rollMs` is how long a roll lasts - Dice & wall's matches
// its dice landing on the table (WALL_THROW_MS).
function useDiceRoll(count: number, blankUntilRolled = false, rollMs = 600) {
  const [dice, setDice] = useState<number[]>(() => Array<number>(count).fill(blankUntilRolled ? 0 : 1));
  const ready = dice.every((v) => v > 0);
  const [tumbling, setTumbling] = useState<number[] | null>(null);
  // Bumped on every roll, so a per-roll animation (the dice thrown onto the
  // table, see play3d/dice.ts) can restart.
  const [rollCount, setRollCount] = useState(0);
  // The result is decided when the roll starts (and committed when it ends),
  // so an animation can land on it - see play3d/dice.ts.
  const [target, setTarget] = useState<number[] | null>(null);
  // What the last roll threw (kept after it lands): dice still showing it
  // were thrown; changed by a tap since, they were set by hand.
  const [lastThrow, setLastThrow] = useState<number[] | null>(null);
  const rollTimer = useRef<number | null>(null);
  // When the roll ends (ms, as Date.now()).
  const rollEnds = useRef(0);

  useEffect(
    () => () => {
      if (rollTimer.current !== null) window.clearInterval(rollTimer.current);
    },
    []
  );

  const rollOnce = () => Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6));
  const rolling = tumbling !== null;

  const roll = () => {
    if (rolling) return;
    const result = rollOnce();
    setTarget(result);
    setLastThrow(result);
    setRollCount((n) => n + 1);
    setTumbling(rollOnce());
    rollEnds.current = Date.now() + rollMs;
    if (rollTimer.current !== null) window.clearInterval(rollTimer.current);
    rollTimer.current = window.setInterval(() => {
      if (Date.now() >= rollEnds.current) {
        if (rollTimer.current !== null) window.clearInterval(rollTimer.current);
        rollTimer.current = null;
        setDice(result);
        setTarget(null);
        setTumbling(null);
      } else {
        setTumbling(rollOnce());
      }
    }, 60);
  };

  // The table's thrown this roll's dice: they lie still in `ms`, and the
  // roll ends then (not at rollMs, the longest a throw can last).
  const landIn = (ms: number) => {
    if (rollTimer.current !== null) rollEnds.current = Date.now() + ms;
  };

  // A roll stopped where it is (the ceremony reset mid-throw): nothing
  // committed, ready to roll again.
  const cancel = () => {
    if (rollTimer.current !== null) window.clearInterval(rollTimer.current);
    rollTimer.current = null;
    setTarget(null);
    setTumbling(null);
  };

  const bumpDie = (idx: number) => {
    if (rolling) return;
    // Set by hand from now on, till the next roll - even tapped round to
    // what was thrown (else the table would throw them all over again).
    setLastThrow(null);
    // The first tap on unrolled dice sets them all to 1; after that a tap
    // cycles just that die.
    setDice((d) => (d.every((v) => v > 0) ? d.map((v, i) => (i === idx ? (v % 6) + 1 : v)) : d.map(() => 1)));
  };

  return { dice, faces: tumbling ?? dice, rolling, ready, rollCount, target, lastThrow, roll, landIn, cancel, bumpDie };
}

// The wall the tools' style builds: 18 stacks a side with bonus tiles (144), 17
// without (136: JP, HK played without flowers); JP breaks it with two dice.
function wallOf(style: MjStyle, rules: unknown): { stacks: number; dice: number } {
  const engine = engineFor(style);
  const feats = engine.play(engine.rulesOf(rules));
  return { stacks: feats.bonusTiles === false ? 17 : WALL_STACKS_PER_SIDE, dice: feats.riichiRules ? 2 : 3 };
}

function DicePanel({ stacks = WALL_STACKS_PER_SIDE, diceCount = 3 }: { stacks?: number; diceCount?: number }) {
  const { dice, faces, rolling, ready, rollCount, target, lastThrow, roll, landIn, bumpDie } = useDiceRoll(diceCount, true, WALL_THROW_MS);

  const total = dice.reduce((a, b) => a + b, 0);
  // Nothing to show until there's a result: no total, no break.
  const shown = ready && !rolling;
  const brk = shown ? wallBreak(total, stacks) : null;
  const feltRef = useRef<HTMLDivElement>(null);
  const stageRef = useFitStage();
  // The dice land inside the walls (see diceScenes' wallScene).
  // The dice on the table: thrown with each roll, laid there when set by tap.
  const onTable = ready || rolling ? diceOnTable(target ?? dice, rollCount, lastThrow) : null;

  // Highlight two notable rolls (based on the settled dice): a three-of-a-kind
  // (green) and a 1-2-3 in any order (red).
  const sortedDice = [...dice].sort((a, b) => a - b);
  const rollTint = !shown || dice.length !== 3
    ? ""
    : sortedDice[0] === sortedDice[2]
      ? " dice-total-trips"
      : sortedDice[0] === 1 && sortedDice[1] === 2 && sortedDice[2] === 3
        ? " dice-total-run"
        : "";

  return (
    <>
      <div className="dice-tray">
        {faces.map((v, i) => (
          <Die key={i} value={v} onBump={() => bumpDie(i)} disabled={rolling} />
        ))}
      </div>

      <button type="button" className="dice-roll" onClick={roll} disabled={rolling}>
        {rolling ? "Rolling…" : "Roll the dice"}
      </button>

      <div className={`waits dice-total${rollTint}`}>
        <span className="waits-label">Total:</span>
        <span className="scoring-total-value">{shown ? total : "–"}</span>
      </div>

      {/* The wall: Play's tiles on a tipped felt (see play3d/diceScenes),
          the dice thrown inside it. */}
      <div className="gl-stage" ref={stageRef}>
        <div className="gl-felt" ref={feltRef}>
        </div>
        <Suspense fallback={null}>
          <WallTilesGL feltRef={feltRef} stacks={stacks} brk={brk && { side: brk.side, gapAfter: brk.gapAfter }} dice={onTable} onThrown={(key, ms) => key === onTable?.key && landIn(ms)} />
        </Suspense>
      </div>
      {/* (Kept through the roll, two lines as the break's are - so nothing
          below jumps, nor the table shrink to fit as it shows: useFitStage.) */}
      {!brk && (
        <div className="wall-break-caption">
          <strong>{rolling ? "Rolling…" : "Roll the dice"}</strong>
          <span className="wall-break-detail">{rolling ? "\u00a0" : "or tap a die to set it"}</span>
        </div>
      )}

      {brk && (
        <div className="wall-break-caption">
          {brk.n === stacks ? (
            <>
              <strong>Break the {WALL_SIDE_LABEL[brk.side]} wall</strong>
              <span className="wall-break-detail">at its {WALL_START[brk.side]} corner - {stacks} lands on the wall’s end</span>
            </>
          ) : brk.n > stacks ? (
            <>
              <strong>Break the {WALL_SIDE_LABEL[brk.side]} wall</strong>
              <span className="wall-break-detail">
                count all {stacks} stacks of the {WALL_SIDE_LABEL[brk.counted]} wall · then {brk.n - stacks} more
              </span>
            </>
          ) : (
            <>
              <strong>Break the {WALL_SIDE_LABEL[brk.side]} wall</strong>
              <span className="wall-break-detail">
                count {brk.n} stacks clockwise · {stacks - brk.n} stay on that wall
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
}

function ExchangePanel() {
  const { dice, faces, rolling, ready, roll, bumpDie } = useDiceRoll(2, true);
  const shown = ready && !rolling;
  // The first die picks a round: 1-2 -> 1, 3-4 -> 2, 5-6 -> 3.
  const round = Math.ceil(dice[0] / 2);
  // The second die picks a tile count, with a floor of 3.
  const tiles = Math.max(dice[1], 3);
  return (
    <>
      <div className="dice-tray exchange-tray">
        <div className="exchange-die">
          <span className="exchange-die-label">Round</span>
          <Die value={faces[0]} onBump={() => bumpDie(0)} disabled={rolling} />
        </div>
        <div className="exchange-die">
          <span className="exchange-die-label">Tiles</span>
          <Die value={faces[1]} onBump={() => bumpDie(1)} disabled={rolling} />
        </div>
      </div>

      <button type="button" className="dice-roll" onClick={roll} disabled={rolling}>
        {rolling ? "Rolling…" : "Roll the dice"}
      </button>

      <div className="dice-result-boxes">
        <div className="waits dice-total">
          <span className="waits-label">Round:</span>
          <span className="scoring-total-value">{shown ? round : "–"}</span>
        </div>
        <div className="waits dice-total">
          <span className="waits-label">Tiles:</span>
          <span className="scoring-total-value">{shown ? tiles : "–"}</span>
        </div>
      </div>

      <div className="waits dice-total">
        <span className="waits-label">Total:</span>
        <span className="scoring-total-value">{shown ? round * tiles : "–"}</span>
      </div>
      {!ready && !rolling && <p className="dice-hint">Roll the dice, or tap a die to set it</p>}
    </>
  );
}

// --- Seating ceremony ------------------------------------------------------
//
// Four players A/B/C/D sit at four fixed table positions in counter-clockwise
// order (A -> B -> C -> D -> A). "Count n from player x" lands on player
// (x + n - 1) mod 4, so n = 1,5,9,13,17 comes back to the roller.

// Default player names. Any player can be renamed to one- or two-letter
// initials (A..Z, AA..ZZ) by long-pressing their card - see SeatRenamePicker.
// Each player's place in this list also keys their card's colours (see
// play3d/cards), so colours follow the player, not whatever name they've chosen.
const DEFAULT_SEAT_NAMES = ["A", "B", "C", "D"] as const;
const ALPHABET = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

// Custom names persist across reloads in localStorage (the only thing in the
// app that does). Anything unexpected in storage - wrong shape, bad letters,
// duplicate names, unreadable storage - falls back to the defaults.
const SEAT_NAMES_KEY = "mjwaits.seatNames";
const isSeatName = (s: unknown): s is string => typeof s === "string" && /^[A-Z]{1,2}$/.test(s);
const isDefaultSeatNames = (names: readonly string[]) =>
  names.every((n, i) => n === DEFAULT_SEAT_NAMES[i]);

function loadSeatNames(): readonly string[] {
  try {
    const raw = window.localStorage.getItem(SEAT_NAMES_KEY);
    if (raw !== null) {
      const saved: unknown = JSON.parse(raw);
      if (Array.isArray(saved) && saved.length === 4 && saved.every(isSeatName) && new Set(saved).size === 4) {
        return saved;
      }
    }
  } catch {
    // Storage blocked (private mode etc.) or corrupt JSON - use the defaults.
  }
  return DEFAULT_SEAT_NAMES;
}

function saveSeatNames(names: readonly string[]): void {
  try {
    // Back at the defaults there's nothing worth keeping - clear the entry.
    if (isDefaultSeatNames(names)) window.localStorage.removeItem(SEAT_NAMES_KEY);
    else window.localStorage.setItem(SEAT_NAMES_KEY, JSON.stringify(names));
  } catch {
    // Storage unavailable - names just won't survive a reload this time.
  }
}

// The six ceremony tiles: 東 南 西 北 + 一筒 (odd) 二筒 (even).
const CEREMONY_TILES: Tile[] = [
  { suit: "z", rank: 1 },
  { suit: "z", rank: 2 },
  { suit: "z", rank: 3 },
  { suit: "z", rank: 4 },
  { suit: "t", rank: 1 },
  { suit: "t", rank: 2 },
];

// Screen anchor (percent of the square table) for each position index, laid
// out so stepping 0 -> 1 -> 2 -> 3 goes counter-clockwise on screen (bottom,
// right, top, left) - i.e. mahjong turn order, with each seat's CCW neighbour
// to its "right". Every "count round the players" helper steps +index.
// (On the felt, a little in from its edges: where each player's name card
// stands - as play3d/cards' CARD_AT.)
const SEAT_ANCHORS = [
  { left: "50%", top: "92%" },
  { left: "88.8%", top: "50%" },
  { left: "50%", top: "8%" },
  { left: "11.2%", top: "50%" },
];

// The shuffled row: a permutation of 0..5 into CEREMONY_TILES. (The two dice
// throws use the shared useDiceRoll hook, same as the other Dice-rolling tabs.)
function newShuffle(): number[] {
  const order = [0, 1, 2, 3, 4, 5];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const sum3 = (t: readonly number[]) => t[0] + t[1] + t[2];
const countAround = (from: number, n: number) => (from + n - 1) % 4;

// Step 8: the 筒 that appears first in the revealed row goes to the left edge,
// the other to the right; the winds keep their revealed order in the middle.
function edgePins(revealed: Tile[]) {
  const pins = revealed.filter((t) => t.suit === "t");
  const winds = revealed.filter((t) => t.suit === "z");
  return { left: pins[0], right: pins[1], winds };
}

// Step 10: read the four middle winds from the parity-chosen edge (even -> 二筒
// edge, odd -> 一筒 edge) and hand them out counter-clockwise from `firstPerson`.
function dealWinds(
  edged: { left: Tile; right: Tile; winds: Tile[] },
  secondSum: number,
  firstPerson: number
): Wind[] {
  const twoPinIsLeft = edged.left.rank === 2;
  const fromLeftEdge = secondSum % 2 === 0 ? twoPinIsLeft : !twoPinIsLeft;
  const ordered = fromLeftEdge ? edged.winds : [...edged.winds].reverse();
  const out: Wind[] = [1, 1, 1, 1];
  for (let k = 0; k < 4; k++) out[(firstPerson + k) % 4] = ordered[k].rank as Wind;
  return out;
}

const SEATING_STEPS = 9; // 0..8
// The button's label at each step: what it does next.
const SEATING_NEXT = [
  "First throw",
  "Count to the real East",
  "Second throw",
  "Turn the tiles over",
  "一筒 / 二筒 to the ends",
  "Count to the first pick",
  "Deal the winds",
  "Take your seats",
];
const SEATING_CAPTIONS_HELP = [
  "Tap: provisional East · Double-tap: swap seats · Long-press: rename",
  "The provisional East makes the first throw.",
  "The first throw's total picks the real East seat.",
  "The player now at the real East seat makes the second throw.",
  "Turn all six tiles face up.",
  "一筒 / 二筒 slide out to the ends; the winds keep their order.",
  "The second throw's total picks who takes the first wind.",
  "Deal the four winds out from the parity end.",
  "Everyone moves to the seat of the wind they were dealt.",
];

// Run all: how long each step stays on screen before the next (a throw's
// counted from its dice landing) - long enough to read the caption and see
// the tiles move.
const SEATING_AUTO_MS = [700, 1000, 1400, 1000, 900, 1000, 1400, 1300];

// Two taps on the same player within this window count as a double-tap
// (select for a seat swap) rather than two single taps.
const DOUBLE_TAP_MS = 250;

// One player on the seating table: an unseen button over their name card
// (drawn on the table - see play3d/cards). While `interactive` (step 0
// only) its taps go to `onTap`, which SeatingPanel sorts into single-tap
// (provisional East / complete a swap) vs double-tap (select for a swap). A
// long-press - or right-click / the context-menu key on desktop - opens the
// rename picker at any step. Never `disabled`, since a disabled button
// wouldn't receive the long-press.
function SeatToken({
  name,
  pos,
  interactive,
  swapSelected,
  onTap,
  onRename,
}: {
  name: string;
  pos: number;
  interactive: boolean;
  swapSelected: boolean;
  onTap: () => void;
  onRename: () => void;
}) {
  const press = useTapAndLongPress(interactive ? onTap : NOOP, onRename);
  return (
    <button
      type="button"
      className={`seat-token${interactive ? " is-pickable" : ""}`}
      style={SEAT_ANCHORS[pos]}
      aria-label={
        swapSelected
          ? `${name}, selected to swap: tap another player to swap seats, or tap ${name} again to cancel`
          : interactive
            ? `${name}: tap for provisional East, double-tap to swap seats, long-press to rename`
            : `Player ${name} (long-press to rename)`
      }
      onContextMenu={(e) => {
        e.preventDefault();
        onRename();
      }}
      {...press}
    />
  );
}

// Modal letter picker for a player's initials - tap a first letter, then
// either a second (AA..ZZ) or "Use just K" for a single letter, with no
// typing. Anything another player already uses - including a single letter
// that's someone's default, like "B" - is disabled, so the four names stay
// distinct (the captions refer to players by name). Escape, ✕ or tapping
// outside cancels; Back re-picks the first letter; "Reset to A" restores the
// default (disabled if another player has since taken that letter).
function SeatRenamePicker({
  currentName,
  defaultName,
  takenNames,
  onPick,
  onClose,
}: {
  currentName: string;
  defaultName: string;
  takenNames: readonly string[];
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const [first, setFirst] = useState<string | null>(null);
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cardRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="seat-rename-backdrop"
      onClick={(e) => {
        // Only a click on the backdrop itself - clicks inside the card bubble here too.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        className="seat-rename"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="seat-rename-header">
          <span id={titleId}>Rename {currentName}</span>
          <button type="button" className="seat-rename-close" onClick={onClose} aria-label="Cancel" data-back-close="over">
            ✕
          </button>
        </div>

        <div className="seat-rename-preview" aria-hidden="true">
          <span className={`seat-rename-slot${first === null ? " is-current" : ""}`}>{first ?? ""}</span>
          <span className={`seat-rename-slot${first === null ? "" : " is-current"}`} />
        </div>
        <p className="seat-rename-prompt">
          {first === null ? "Tap the first letter" : `Tap a second letter, or use just ${first}`}
        </p>

        <div className="seat-rename-grid">
          {ALPHABET.map((letter) => {
            const candidate = first === null ? null : first + letter;
            const taken = candidate !== null && takenNames.includes(candidate);
            return (
              <button
                key={letter}
                type="button"
                className="seat-rename-letter"
                disabled={taken}
                aria-label={taken ? `${candidate}, already used` : (candidate ?? letter)}
                onClick={() => (first === null ? setFirst(letter) : onPick(first + letter))}
              >
                {letter}
              </button>
            );
          })}
        </div>

        <div className="seat-rename-actions">
          {first !== null ? (
            <>
              <button type="button" onClick={() => setFirst(null)}>
                ← Back
              </button>
              <button
                type="button"
                className="seat-rename-single"
                disabled={takenNames.includes(first)}
                title={takenNames.includes(first) ? `${first} is already used` : undefined}
                onClick={() => onPick(first)}
              >
                Use just {first}
              </button>
            </>
          ) : currentName !== defaultName ? (
            <button
              type="button"
              disabled={takenNames.includes(defaultName)}
              title={takenNames.includes(defaultName) ? `${defaultName} is used by another player` : undefined}
              onClick={() => onPick(defaultName)}
            >
              Reset to {defaultName}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// Positions vs players: the ceremony works entirely in table *positions*
// (0..3, counter-clockwise) - provEast, realEast, firstPerson, the dealt/finalPos
// arrays are all positional. `seatOrder[pos]` says which player sits there
// (players are indexed by their default name A..D, which also keys their
// colour and `names`), so swapping two players just swaps two seatOrder
// entries and none of the ceremony maths changes.
function SeatingPanel({
  names,
  seatOrder,
  onRename,
  onSwap,
  onResetNames,
  fullNames,
  onUse,
  initialEast = null,
  colors,
}: {
  names: readonly string[];
  seatOrder: readonly number[];
  onRename: (player: number, name: string) => void;
  onSwap: (posA: number, posB: number) => void;
  onResetNames: () => void;
  // The game's own players from Scores: whole names, nothing to rename.
  fullNames?: boolean;
  // Opened from Scores: the final seating goes back there - who sits at each
  // table position (bottom, right, top, left, as on the Scores board) and the
  // position that drew 東.
  onUse?: (seats: string[], east: number) => void;
  // A position to start as the provisional East (from Scores: the last winner).
  initialEast?: number | null;
  // Each player's colour (from Scores: their Ledger colour) - else the plaques'
  // own four.
  colors?: readonly string[];
}) {
  const [order, setOrder] = useState<number[]>(newShuffle);
  // Which player's rename picker is open (player index), if any.
  const [renaming, setRenaming] = useState<number | null>(null);
  const [step, setStep] = useState(0);

  // "Reset names" sits right next to "Reset" and wipes names that now
  // persist, so it takes a second tap to confirm; the armed state lapses by
  // itself after a few seconds.
  const [confirmingResetNames, setConfirmingResetNames] = useState(false);
  useEffect(() => {
    if (!confirmingResetNames) return;
    const t = window.setTimeout(() => setConfirmingResetNames(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmingResetNames]);
  const onResetNamesClick = () => {
    if (!confirmingResetNames) {
      setConfirmingResetNames(true);
      return;
    }
    setConfirmingResetNames(false);
    onResetNames();
  };

  // provEast (a position) and swapFrom (the position selected for a swap) are
  // each mirrored in a ref, same idea as ScoringPanel's handRef: the tap
  // handlers below commit from a timer (see onTokenTap), so they read the
  // refs rather than a possibly-stale render's state.
  const [provEast, setProvEastState] = useState<number | null>(initialEast);
  const provEastRef = useRef<number | null>(initialEast);
  const setProvEast = (pos: number | null) => {
    provEastRef.current = pos;
    setProvEastState(pos);
  };
  const [swapFrom, setSwapFromState] = useState<number | null>(null);
  const swapFromRef = useRef<number | null>(null);
  const setSwapFrom = (pos: number | null) => {
    swapFromRef.current = pos;
    setSwapFromState(pos);
  };

  // Single vs double tap. A tap waits DOUBLE_TAP_MS for a second tap on the
  // same player: if one comes it's a double-tap (select for swap), otherwise
  // it commits as a single tap (provisional East, or finish a pending swap).
  // A tap on a different player drops the pending one - last tap wins.
  const pendingTap = useRef<{ pos: number; timer: number } | null>(null);
  const cancelPendingTap = () => {
    if (pendingTap.current) window.clearTimeout(pendingTap.current.timer);
    pendingTap.current = null;
  };
  useEffect(() => cancelPendingTap, []);

  const swapSeats = (a: number, b: number) => {
    onSwap(a, b);
    // The provisional East is a person, so it moves with them.
    const pe = provEastRef.current;
    if (pe === a) setProvEast(b);
    else if (pe === b) setProvEast(a);
  };
  const commitSingleTap = (pos: number) => {
    const from = swapFromRef.current;
    if (from === null) setProvEast(pos);
    else if (from === pos) setSwapFrom(null); // tapping the selected player again cancels
    else {
      swapSeats(from, pos);
      setSwapFrom(null);
    }
  };
  const onTokenTap = (pos: number) => {
    const pending = pendingTap.current;
    cancelPendingTap();
    if (pending && pending.pos === pos) {
      // Double-tap: select this player for a swap (or deselect if already selected).
      setSwapFrom(swapFromRef.current === pos ? null : pos);
      return;
    }
    const timer = window.setTimeout(() => {
      pendingTap.current = null;
      commitSingleTap(pos);
    }, DOUBLE_TAP_MS);
    pendingTap.current = { pos, timer };
  };
  const openRename = (player: number) => {
    cancelPendingTap();
    setRenaming(player);
  };
  const nameAt = (pos: number) => names[seatOrder[pos]];

  // The two throws reuse the shared dice-roll hook (value-cycling animation,
  // same as Dice & wall / Exchange tiles).
  const throw1 = useDiceRoll(3, false, WALL_THROW_MS);
  const throw2 = useDiceRoll(3, false, WALL_THROW_MS);
  const rollingNow = step === 1 ? throw1.rolling : step === 3 ? throw2.rolling : false;

  const revealed = useMemo(() => order.map((i) => CEREMONY_TILES[i]), [order]);
  const edged = useMemo(() => edgePins(revealed), [revealed]);
  const edgedRow = useMemo(() => [edged.left, ...edged.winds, edged.right], [edged]);

  const sum1 = sum3(throw1.dice);
  const sum2 = sum3(throw2.dice);
  const realEast = provEast === null ? null : countAround(provEast, sum1);
  const firstPerson = realEast === null ? null : countAround(realEast, sum2);
  const dealt = firstPerson === null ? null : dealWinds(edged, sum2, firstPerson);
  const finalPos =
    dealt === null || realEast === null
      ? null
      : dealt.map((w) => (realEast + (w - 1)) % 4);
  const dealFromTwoPin = sum2 % 2 === 0;
  // Everyone in their final seat, by table position.
  const finalSeats = (): string[] | null => {
    if (!finalPos) return null;
    const out: string[] = [];
    finalPos.forEach((to, from) => (out[to] = nameAt(from)));
    return out;
  };

  const reset = () => {
    cancelPendingTap();
    setAuto(false);
    throw1.cancel();
    throw2.cancel();
    setOrder(newShuffle());
    setProvEast(initialEast);
    setSwapFrom(null);
    setStep(0);
  };
  const advance = () => {
    // A tap still waiting on its double-tap window must not land after the
    // ceremony has moved on (e.g. change the provisional East mid-throw).
    cancelPendingTap();
    setSwapFrom(null);
    const ns = step + 1;
    if (ns === 1) throw1.roll();
    else if (ns === 3) throw2.roll();
    setStep(ns);
  };
  const canNext =
    !rollingNow && step < SEATING_STEPS - 1 && !(step === 0 && provEast === null);

  // Run all: the rest of the ceremony in one go, a step at a time (no
  // provisional East yet: one picked at random). Pause stops it where it is;
  // Next or Run all carry on from there.
  const [auto, setAuto] = useState(false);
  const advanceRef = useRef(advance);
  advanceRef.current = advance;
  useEffect(() => {
    if (!auto) return;
    if (step >= SEATING_STEPS - 1) return setAuto(false);
    if (rollingNow) return;
    const id = window.setTimeout(() => advanceRef.current(), SEATING_AUTO_MS[step]);
    return () => window.clearTimeout(id);
  }, [auto, step, rollingNow]);
  const runAll = () => {
    cancelPendingTap();
    setSwapFrom(null);
    if (provEastRef.current === null) setProvEast(Math.floor(Math.random() * 4));
    setAuto(true);
  };
  // The progress bar: the SEATING_STEPS done - running, filling on to the next one
  // over the time it'll take (held while the dice tumble).
  const filling = auto && !rollingNow && step < SEATING_STEPS - 1;
  const progress = (filling ? step + 1 : step) / (SEATING_STEPS - 1);

  // Where the token that started at position `p` is drawn right now (its
  // final seat once everyone has re-seated at step 8).
  const tokenPos = (p: number) => (step >= 8 && finalPos ? finalPos[p] : p);
  // The six tiles on the felt, for Play's engine (see play3d/diceScenes):
  // the shuffled row, the row with the 筒 at its ends, and from step 7 each
  // wind's player - where they sat when it was dealt, where they sit after,
  // and its turn in the deal (from the first pick, round the table).
  const feltRef = useRef<HTMLDivElement>(null);
  const stageRef = useFitStage();
  const tileFace = (t: Tile) => `${t.suit}${t.rank}`;
  const seatsTable: SeatsTable = {
    step,
    revealed: revealed.map(tileFace),
    edged: edgedRow.map(tileFace),
    dealt:
      dealt && finalPos && firstPerson !== null
        ? Object.fromEntries(dealt.map((w, player) => [`z${w}`, { at: player, seat: finalPos[player], order: (player - firstPerson + 4) % 4 }]))
        : null,
    // (Counting to the first, and dealing: the end it starts from.)
    dealFrom: step === 6 || step === 7 ? tileFace(dealFromTwoPin ? edgedRow.find((t) => t.suit === "t" && t.rank === 2)! : edgedRow.find((t) => t.suit === "t" && t.rank === 1)!) : null,
  };

  const eastHolder = dealt ? dealt.indexOf(1) : null; // player dealt 東
  // The 東 lies by the East: the provisional one (who makes the first
  // throw), then the real one (the second) - and once everyone has
  // re-seated, it's whoever actually holds 東.
  const eastAt = step >= 8 ? eastHolder : step >= 2 ? realEast : provEast;

  const diceFaces =
    step === 0 ? null : step <= 2 ? throw1.faces : throw2.faces;
  const thrown = step === 0 || step >= 7 ? null : step <= 2 ? throw1 : throw2;
  const onTable = thrown && diceOnTable(thrown.target ?? thrown.dice, thrown.rollCount, thrown.lastThrow, step <= 2 ? "first" : "second");

  const caption = (() => {
    const L = nameAt;
    switch (step) {
      case 0:
        if (swapFrom !== null) return `${L(swapFrom)} picked - tap another to swap.`;
        return provEast === null
          ? "Pick the provisional East."
          : `Provisional East: ${L(provEast)}.`;
      case 1:
        return rollingNow ? "First throw…" : `First throw: ${sum1}.`;
      case 2:
        return `Count ${sum1} from ${L(provEast!)} → East: ${L(realEast!)}.`;
      case 3:
        return rollingNow
          ? "Second throw…"
          : `Second throw: ${sum2} (${sum2 % 2 === 0 ? "even" : "odd"}).`;
      case 4:
        return "Reveal the six tiles.";
      case 5:
        return "一筒 / 二筒 to the ends.";
      case 6:
        return `Count ${sum2} from ${L(realEast!)} → first: ${L(firstPerson!)}.`;
      case 7:
        return `Deal from the ${dealFromTwoPin ? "二筒" : "一筒"} end.`;
      case 8:
        return "Final seating.";
      default:
        return "";
    }
  })();

  // The players' name cards on the table (see play3d/cards).
  const seatCards: SeatCard[] = DEFAULT_SEAT_NAMES.map((_, player) => {
    const seat = seatOrder.indexOf(player);
    return {
      name: names[player],
      player,
      color: colors?.[player],
      at: tokenPos(seat),
      // (Once the winds are dealt, the 東 dealt to East says it.)
      east: eastAt === seat && step < 7,
      picked: step === 0 && swapFrom === seat,
      // (Counting to them, and dealing: who's dealt the first tile.)
      first: (step === 6 || step === 7) && firstPerson === seat,
    };
  });

  return (
    <div className="seat-sim">
      {/* Laid out as 擲骰 Dice is: the dice, the button, the result bar,
          the felt, a hint under it. */}
      <div className="dice-tray">
        {[0, 1, 2].map((i) => (
          <Die key={i} value={diceFaces?.[i] ?? 0} onBump={NOOP} disabled />
        ))}
      </div>

      <div className="seat-main">
        {/* At the end, from Scores: back there with this seating. */}
        {step === SEATING_STEPS - 1 && onUse ? (
          <button
            type="button"
            className="dice-roll seat-next"
            onClick={() => {
              const seats = finalSeats();
              if (seats && realEast !== null) onUse(seats, realEast);
            }}
          >
            Use in Scores
          </button>
        ) : step === SEATING_STEPS - 1 ? (
          <button type="button" className="dice-roll seat-next" disabled>
            Seated
          </button>
        ) : auto ? (
          <button type="button" className="dice-roll seat-next" onClick={() => setAuto(false)}>
            Pause
          </button>
        ) : (
          <>
            <button type="button" className="dice-roll seat-next" onClick={advance} disabled={!canNext}>
              {SEATING_NEXT[step]}
            </button>
            <button type="button" className="seat-run-all" onClick={runAll} disabled={rollingNow} title="Every step in one go">
              Run all
            </button>
          </>
        )}
      </div>

      <div className="waits seat-status">
        <span className="seat-step-n">
          {step + 1}/{SEATING_STEPS}
        </span>
        <span className="seat-caption">{caption}</span>
        <div className="seat-progress" role="progressbar" aria-label="Seating ceremony" aria-valuemin={0} aria-valuemax={SEATING_STEPS - 1} aria-valuenow={step}>
          <span style={{ width: `${progress * 100}%`, transitionDuration: filling ? `${SEATING_AUTO_MS[step]}ms` : undefined }} />
        </div>
      </div>

      <div className="gl-stage" ref={stageRef}>
        <div className="gl-felt" ref={feltRef}>
          {/* Rendered in fixed player order (keyed by player), with each one's
              position looked up - so a swap just changes two tokens' left/top
              and they slide, rather than React reordering DOM nodes (which
              would drop the CSS transition and make them jump). */}
        </div>

        {/* The tiles: Play's own, drawn by its engine over the felt - and
            the dice, from a throw under way (or just made) until the winds
            are dealt. */}
        <Suspense fallback={null}>
          <SeatTilesGL feltRef={feltRef} table={seatsTable} cards={seatCards} dice={onTable} onThrown={(key, ms) => key === onTable?.key && thrown?.landIn(ms)} />
        </Suspense>
        {/* Where the players' name cards stand (drawn on the table, as solid
            as its tiles - see play3d/cards): each one's taps, over its card. */}
        <div className="gl-felt gl-felt-over">
          {DEFAULT_SEAT_NAMES.map((defaultName, player) => {
            const seat = seatOrder.indexOf(player);
            return (
              <SeatToken
                key={defaultName}
                name={names[player]}
                pos={tokenPos(seat)}
                // Not while a rename is open: a long-press that opened it via
                // the context-menu path mustn't also land as a tap on release.
                interactive={step === 0 && renaming === null && !auto}
                swapSelected={step === 0 && swapFrom === seat}
                onTap={() => onTokenTap(seat)}
                onRename={fullNames ? NOOP : () => openRename(player)}
              />
            );
          })}
        </div>
      </div>

      {/* (Two lines' room always, however long the step's - so the table
          keeps its size from step to step: useFitStage.) */}
      <div className="wall-break-caption is-two-lines">
        <span className="wall-break-detail">{SEATING_CAPTIONS_HELP[step]}</span>
      </div>
      <div className="seat-secondary">
        <button type="button" className="seat-reset" onClick={reset}>
          Reset
        </button>
        {!fullNames && !isDefaultSeatNames(names) && (
          <button
            type="button"
            className={`seat-reset${confirmingResetNames ? " is-confirming" : ""}`}
            onClick={onResetNamesClick}
          >
            {confirmingResetNames ? "Tap again to reset names" : "Reset names"}
          </button>
        )}
      </div>

      {renaming !== null && (
        <SeatRenamePicker
          key={renaming}
          currentName={names[renaming]}
          defaultName={DEFAULT_SEAT_NAMES[renaming]}
          takenNames={names.filter((_, i) => i !== renaming)}
          onPick={(name) => {
            onRename(renaming, name);
            setRenaming(null);
          }}
          onClose={() => setRenaming(null)}
        />
      )}
    </div>
  );
}

function DiceTab({
  seatNames,
  seatOrder,
  onRenameSeat,
  onSwapSeats,
  onResetSeatNames,
  gameNames,
  gameEast = null,
  gameColors,
  onUseSeating,
  style = DEFAULT_STYLE,
  styleRules,
}: {
  // The tools' style: its wall (17 or 18 a side, 2 or 3 dice), and 換牌 only where it's played.
  style?: MjStyle;
  styleRules?: unknown;
  seatNames: readonly string[];
  seatOrder: readonly number[];
  onRenameSeat: (player: number, name: string) => void;
  onSwapSeats: (posA: number, posB: number) => void;
  onResetSeatNames: () => void;
  onUseSeating?: (seats: string[], east: number) => void;
  // Opened from Scores' 座位 Dice button: straight to Seating, with the
  // game's four players by full name (just for this visit - the saved
  // letters and their order stay as they were).
  gameNames?: readonly string[];
  gameEast?: number | null; // ...with whoever won last as the provisional East
  gameColors?: readonly string[]; // ...and each in their Ledger colour
}) {
  const wall = wallOf(style, styleRules);
  const swapPlayed = engineFor(style).play(engineFor(style).rulesOf(styleRules)).swap !== false;
  const [subPicked, setSub] = useState<"wall" | "exchange" | "seating">(gameNames ? "seating" : "wall");
  const sub = subPicked === "exchange" && !swapPlayed ? "wall" : subPicked;
  const [gameOrder, setGameOrder] = useState<readonly number[]>([0, 1, 2, 3]);
  return (
    <section className="panel dice-panel">
      <div className="segmented sub-tabs">
        <button
          type="button"
          className={sub === "wall" ? "toggle-on" : undefined}
          aria-pressed={sub === "wall"}
          onClick={() => setSub("wall")}
        >
          擲骰 Dice
        </button>
        {swapPlayed && (
        <button
          type="button"
          className={sub === "exchange" ? "toggle-on" : undefined}
          aria-pressed={sub === "exchange"}
          onClick={() => setSub("exchange")}
        >
          換牌 Swap
        </button>
        )}
        <button
          type="button"
          className={sub === "seating" ? "toggle-on" : undefined}
          aria-pressed={sub === "seating"}
          onClick={() => setSub("seating")}
        >
          座位 Seats
        </button>
      </div>
      <div className="card">
        {sub === "wall" && <DicePanel key={`${wall.stacks}-${wall.dice}`} stacks={wall.stacks} diceCount={wall.dice} />}
        {sub === "exchange" && <ExchangePanel />}
        {sub === "seating" && (
          <SeatingPanel
            names={gameNames ?? seatNames}
            seatOrder={gameNames ? gameOrder : seatOrder}
            onRename={onRenameSeat}
            onSwap={
              gameNames
                ? (a, b) => setGameOrder((prev) => prev.map((player, pos) => (pos === a ? prev[b] : pos === b ? prev[a] : player)))
                : onSwapSeats
            }
            onResetNames={onResetSeatNames}
            fullNames={gameNames !== undefined}
            colors={gameColors}
            onUse={gameNames ? onUseSeating : undefined}
            // gameEast is the last winner's place on the Scores board, which
            // is also their player index (gameOrder starts in board order).
            // Swaps outlive Reset and switching sub-tabs, so pass where that
            // person sits now - Reset puts 東 back on them, not on the seat.
            initialEast={gameNames && gameEast !== null ? gameOrder.indexOf(gameEast) : null}
          />
        )}
      </div>
    </section>
  );
}

// "PATTERNS: 清一色 (one suit)" -> "清一色 (one suit)": the test file's own
// describe() prefix carries nothing for a reader.
const testHandGroupLabel = (group: string): string => group.replace(/^PATTERNS:\s*/, "");

// The hidden developer sheet (three taps on the logo): every winning hand from
// the scoring tests, grouped by test section and searchable, plus a Random
// pick - for trying the scorer against known decompositions by hand.
function SheetSwitch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" className={`sheet-switch${on ? " toggle-on" : ""}`} aria-pressed={on} onClick={() => onChange(!on)}>
      {label}
    </button>
  );
}

// What the developer sheet's "Reset saved settings" clears: settings
// alone, never games, scores or rule sets.
const RESETTABLE_SETTINGS = [
  "mjwaits.tileStyle",
  "mjwaits.pickerLayout",
  "mjwaits.debugLayout",
  "mjwaits.sheetView",
  "mjwaits.patternsView",
  "mjwaits.careerSmoothing",
  "mjwaits.careerPeriod",
  "mjwaits.pastGamesOpen",
  "mjwaits.talk",
  "mjwaits.voice",
  "mjwaits.yourVoice",
  "mjwaits.soundOff",
  "mjwaits.installTip",
];

// The developer sheet's Tools tab: layout and device diagnostics, hand
// notation in and out of Scoring, calculation timings, Trainer switches,
// the last scan's raw detections, and a reset for saved settings.
// The developer sheet's Style section: which styles past HKTW are shown
// (in Play, the Ledger and online tables too), and the tools' style.
type DevStyles = {
  shown: readonly MjStyle[];
  appStyle: MjStyle;
  onAppStyle: (style: MjStyle) => void;
  onShown: (style: MjStyle, on: boolean) => void;
};

function DeveloperTools({
  onLoadNotation,
  tileStyle,
  onTileStyleChange,
  styles,
}: {
  onLoadNotation: (notation: string) => void;
  tileStyle: TileStyle;
  onTileStyleChange: (style: TileStyle) => void;
  styles: DevStyles;
}) {
  const debug = useDebug();
  const [notation, setNotation] = useState("");
  const [notationError, setNotationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const loadNotation = () => {
    try {
      parseScoringHand(notation);
    } catch (e) {
      setNotationError(e instanceof Error ? e.message : "Couldn't read that notation");
      return;
    }
    setNotationError(null);
    onLoadNotation(notation.trim());
  };
  const copyNotation = async () => {
    if (await copyText(debug.scoringNotation)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } else {
      setNotation(debug.scoringNotation); // No clipboard access - put it in the box to copy by hand.
    }
  };

  // Safe-area insets can only be read through CSS, so measure a probe.
  const [insets, setInsets] = useState("–");
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    setInsets([cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((v) => parseFloat(v)).join(" / "));
    probe.remove();
  }, []);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const device: [string, string][] = [
    ["Viewport", `${window.innerWidth} × ${window.innerHeight}`],
    ["Screen", `${window.screen.width} × ${window.screen.height} @${window.devicePixelRatio}x`],
    ["Safe area", `${insets} (top / right / bottom / left)`],
    ["Home screen", standalone ? "yes" : "no"],
    ["Touch", navigator.maxTouchPoints > 0 ? `${navigator.maxTouchPoints} points` : "no"],
    ["Reduced motion", window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "on" : "off"],
    ["Build", __BUILD_TIME__],
  ];

  // Only settings - how things look and sound - never what's been played or
  // made: games and scores (and their unreadable copies), rule sets, Play's
  // saved game and record, online passes, trainer stats, recent hands. It's
  // a list of what to clear, so anything saved later is kept unless added.
  const savedKeys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && RESETTABLE_SETTINGS.includes(key)) savedKeys.push(key);
    }
  } catch {
    // Storage blocked - nothing saved to list.
  }
  const resetSaved = () => {
    try {
      savedKeys.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Storage blocked - nothing to clear.
    }
    window.location.reload();
  };

  const timings = Object.entries(debug.timings).sort(([a], [b]) => a.localeCompare(b));
  const scan = debug.lastScan;

  return (
    <div className="dev-tools">
      <section className="dev-section">
        <h3 className="dev-heading">Style</h3>
        {STYLES.filter((st) => st !== DEFAULT_STYLE).map((st) => (
          <SheetSwitch
            key={st}
            on={styles.shown.includes(st)}
            onChange={(on) => styles.onShown(st, on)}
            label={`Show ${STYLE_LABEL[st].zh} ${STYLE_LABEL[st].en}`}
          />
        ))}
        <span className="dev-note">A style shown is offered in Play, the Ledger and online tables, and below.</span>
        {styles.shown.length > 1 && (
          <div className="sheet-setting">
            <span className="sheet-setting-label">Scoring, Waits and Drills</span>
            <div className="segmented" role="group" aria-label="Tools' style">
              {styles.shown.map((st) => (
                <button
                  key={st}
                  type="button"
                  className={styles.appStyle === st ? "toggle-on" : undefined}
                  aria-pressed={styles.appStyle === st}
                  onClick={() => styles.onAppStyle(st)}
                >
                  {STYLE_LABEL[st].zh}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section className="dev-section">
        <h3 className="dev-heading">Display</h3>
        <div className="sheet-setting">
          <span className="sheet-setting-label">Tile style</span>
          <div className="segmented" role="group" aria-label="Tile style">
            {TILE_STYLES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={tileStyle === value ? "toggle-on" : undefined}
                aria-pressed={tileStyle === value}
                onClick={() => onTileStyleChange(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <SheetSwitch on={debug.layoutOverlay} onChange={(on) => setDebug({ layoutOverlay: on })} label="Layout overlay" />
        <span className="dev-note">Page height, bottom spacer and space below the footer, live; the spacer shows striped.</span>
      </section>

      <section className="dev-section">
        <h3 className="dev-heading">Scoring hand</h3>
        <div className="dev-row">
          <input
            className="sheet-search dev-notation"
            type="text"
            value={notation}
            onChange={(e) => setNotation(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadNotation()}
            placeholder="e.g. (123m)[1111z]456t77b"
            spellCheck={false}
            autoCapitalize="off"
            aria-label="Hand notation"
          />
          <button type="button" className="btn-primary" onClick={loadNotation} disabled={!notation.trim()}>
            Load
          </button>
        </div>
        {notationError && <span className="error">{notationError}</span>}
        <div className="dev-row">
          <code className="dev-code">{debug.scoringNotation || "(no tiles)"}</code>
          <button type="button" className="sheet-switch" onClick={copyNotation} disabled={!debug.scoringNotation}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <span className="dev-note">"(…)" declared, "[…]" 暗槓, the rest concealed. Load resets the situation; flowers aren't included.</span>
      </section>

      <section className="dev-section">
        <h3 className="dev-heading">Timings</h3>
        {timings.length === 0 ? (
          <span className="dev-note">Nothing calculated yet.</span>
        ) : (
          <dl className="dev-table">
            {timings.map(([name, ms]) => (
              <Fragment key={name}>
                <dt>{name}</dt>
                <dd>{ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms</dd>
              </Fragment>
            ))}
          </dl>
        )}
        <span className="dev-note">The latest run of each, this session.</span>
      </section>

      <section className="dev-section">
        <h3 className="dev-heading">Drills</h3>
        <div className="dev-row">
          <SheetSwitch on={debug.trainerReveal} onChange={(on) => setDebug({ trainerReveal: on })} label="Reveal answers" />
          <SheetSwitch on={debug.trainerRepeat} onChange={(on) => setDebug({ trainerRepeat: on })} label="Repeat question" />
        </div>
        <span className="dev-note">Waits and Discards: answers outlined before you submit; New hand asks the same hand again.</span>
      </section>

      <section className="dev-section">
        <h3 className="dev-heading">Last scan</h3>
        {!scan ? (
          <span className="dev-note">No scan yet this session.</span>
        ) : (
          <>
            <span className="dev-note">
              {new Date(scan.at).toLocaleTimeString()} · {Math.round(scan.ms)} ms ·{" "}
              {scan.regions.reduce((n, r) => n + r.detections.length, 0)} detections (first pass, before re-checks)
            </span>
            {scan.regions.map((r, i) => (
              <ScanDebugRegionView key={`${scan.at}-${i}`} region={r} />
            ))}
          </>
        )}
      </section>

      <section className="dev-section">
        <h3 className="dev-heading">Device</h3>
        <dl className="dev-table">
          {device.map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
        </dl>
      </section>

      <section className="dev-section">
        <h3 className="dev-heading">Saved settings</h3>
        <span className="dev-note">
          {savedKeys.length ? `Clears: ${savedKeys.join(", ")}.` : "No settings saved."} Games, scores, rule sets, Play's game and online tables are kept.
        </span>
        <ConfirmButton
          label="Reset saved settings"
          onConfirm={resetSaved}
          className="sheet-switch"
          title="Clear the settings listed (not games, scores or rule sets), then reload"
        />
      </section>
    </div>
  );
}

// One scanned region as the model saw it (the letterboxed square), with
// each raw detection boxed and labelled with its class and confidence.
function ScanDebugRegionView({ region }: { region: ScanDebugRegion }) {
  const src = useMemo(() => region.canvas.toDataURL("image/jpeg", 0.8), [region.canvas]);
  const sorted = [...region.detections].sort((a, b) => a.box[0] - b.box[0]);
  return (
    <div className="dev-scan">
      <div className="dev-scan-image">
        <img src={src} alt="" />
        <svg viewBox={`0 0 ${IMG_SIZE} ${IMG_SIZE}`} preserveAspectRatio="none" aria-hidden="true">
          {sorted.map((d, i) => (
            <g key={i} className={d.confidence < 0.6 ? "is-low" : undefined}>
              <rect x={d.box[0]} y={d.box[1]} width={d.box[2] - d.box[0]} height={d.box[3] - d.box[1]} />
              <text x={d.box[0] + 2} y={d.box[1] - 3}>
                {Math.round(d.confidence * 100)}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <span className="dev-note">
        {sorted.map((d) => `${d.className} ${Math.round(d.confidence * 100)}%`).join(" · ") || "No tiles found."}
      </span>
    </div>
  );
}

// The developer sheet's "Layout overlay": a small live readout of the
// page's heights - for chasing blank space below the footer - with the
// Scoring tab's bottom spacer striped (see .debug-layout in App.css).
function LayoutOverlay() {
  const [m, setM] = useState({ vw: 0, vh: 0, y: 0, page: 0, spacer: 0, belowFooter: 0 });
  useEffect(() => {
    document.documentElement.classList.add("debug-layout");
    const measure = () => {
      const footer = document.querySelector(".build-version");
      const room = document.querySelector<HTMLElement>(".scroll-room");
      const page = document.documentElement.scrollHeight;
      const footerBottom = footer ? footer.getBoundingClientRect().bottom + window.scrollY : page;
      setM({
        vw: window.innerWidth,
        vh: window.innerHeight,
        y: Math.round(window.scrollY),
        page,
        spacer: room ? Math.round(room.getBoundingClientRect().height) : 0,
        belowFooter: Math.round(page - footerBottom),
      });
    };
    measure();
    const id = window.setInterval(measure, 250);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      window.clearInterval(id);
      window.removeEventListener("scroll", measure);
      document.documentElement.classList.remove("debug-layout");
    };
  }, []);
  return (
    <div className="layout-overlay" aria-hidden="true">
      <span>
        {m.vw}×{m.vh} · y {m.y}
      </span>
      <span>page {m.page}</span>
      <span>spacer {m.spacer}</span>
      <span>below footer {m.belowFooter}</span>
    </div>
  );
}

function TestHandsSheet({
  onPick,
  onClose,
  tileStyle,
  onTileStyleChange,
  styles,
}: {
  onPick: (hand: TestHand) => void;
  onClose: () => void;
  tileStyle: TileStyle;
  onTileStyleChange: (style: TileStyle) => void;
  styles: DevStyles;
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"hands" | "tools">("hands");
  // The list is only fetched for this sheet (see lib/lazyParts.ts).
  const [TEST_HANDS, setTestHands] = useState<TestHand[]>([]);
  useEffect(() => {
    let live = true;
    void loadTestHands().then((m) => live && setTestHands(m.TEST_HANDS));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const q = query.trim().toLowerCase();
  const matches = q
    ? TEST_HANDS.filter((t) => `${t.group} ${t.name} ${t.hand}`.toLowerCase().includes(q))
    : TEST_HANDS;
  const groups: [string, TestHand[]][] = [];
  for (const t of matches) {
    const last = groups[groups.length - 1];
    if (last && last[0] === t.group) last[1].push(t);
    else groups.push([t.group, [t]]);
  }
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Developer" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">Developer</span>
          <span className="sheet-subtitle">
            {tab === "hands" ? `${TEST_HANDS.length} hands from the scoring tests` : "Diagnostics and switches"}
          </span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="segmented" role="tablist" aria-label="Developer sections">
          {(["hands", "tools"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "toggle-on" : undefined}
              onClick={() => setTab(t)}
            >
              {t === "hands" ? "Test hands" : "Tools"}
            </button>
          ))}
        </div>
        {tab === "tools" ? (
          <div className="sheet-list">
            <DeveloperTools
              onLoadNotation={(hand) => onPick({ group: "", name: "Pasted hand", hand, ctx: {} })}
              tileStyle={tileStyle}
              onTileStyleChange={onTileStyleChange}
              styles={styles}
            />
          </div>
        ) : (
        <>
        <button
          type="button"
          className="btn-primary sheet-random"
          disabled={TEST_HANDS.length === 0}
          onClick={() => onPick(TEST_HANDS[Math.floor(Math.random() * TEST_HANDS.length)])}
        >
          Random hand
        </button>
        <input
          className="sheet-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by pattern, test or tiles (e.g. 嚦咕, 清一色, 111z)"
          spellCheck={false}
        />
        <div className="sheet-list">
          {groups.length === 0 && <span className="hint">No test hands match.</span>}
          {groups.map(([group, hands]) => (
            <div className="test-hand-group" key={group}>
              <div className="test-hand-group-title">{testHandGroupLabel(group)}</div>
              {hands.map((t) => (
                <button type="button" className="test-hand-row" key={t.hand + JSON.stringify(t.ctx)} onClick={() => onPick(t)}>
                  <span className="test-hand-name">{t.name}</span>
                  <span className="test-hand-notation">{t.hand}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        </>
        )}
      </div>
    </div>
  );
}

// Whether a newer build is live than the one running. iPhone keeps a home
// screen app paused in memory, so coming back to it doesn't reload - this
// checks whenever the app comes back into view (at most once a minute) and
// every 30 minutes while it stays open: it fetches the page and compares
// its main script's hashed name with the running one's. Production only.
function useNewVersionAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
    if (!running) return;
    const runningPath = new URL(running.src).pathname;
    let lastCheck = Date.now(); // this launch already loaded the latest page
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      try {
        // no-store: straight from the server, past every cache (sw.js lets it through).
        const html = await (await fetch(import.meta.env.BASE_URL, { cache: "no-store" })).text();
        const latest = html.match(/\/assets\/index-[\w-]+\.js/)?.[0];
        if (latest && !runningPath.endsWith(latest)) setAvailable(true);
      } catch {
        // Offline - try again next time.
      }
    };
    document.addEventListener("visibilitychange", check);
    const id = window.setInterval(check, 30 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(id);
    };
  }, []);
  return available;
}

// The bar a new build brings up (see useNewVersionAvailable). It doesn't
// reload by itself, so a hand being entered is never lost; ✕ hides it.
function UpdateBar() {
  const available = useNewVersionAvailable();
  const [dismissed, setDismissed] = useState(false);
  if (!available || dismissed) return null;
  return (
    <div className="update-bar" role="status">
      <span>New version available</span>
      <button type="button" className="update-bar-reload" onClick={() => window.location.reload()}>
        Reload
      </button>
      <button type="button" className="update-bar-close" onClick={() => setDismissed(true)} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}

// What the app is built on, and the credit / licence each asks for - opened
// from "Credits" in the footer, so the attributions are one tap away without
// taking room on any screen.
const CREDITS: { title: string; items: { name: string; by: string; licence: string; href: string; note?: string }[] }[] = [
  {
    title: "Tile art",
    items: [
      {
        name: "Oblique mahjong tiles",
        by: "Cangjie6 et al., Wikimedia Commons",
        licence: "CC BY-SA 4.0",
        href: "https://commons.wikimedia.org/wiki/Category:SVG_Oblique_illustrations_of_Mahjong_tiles",
        note: "Cropped to the tile face.",
      },
    ],
  },
  {
    title: "Tile scanner",
    items: [
      { name: "YOLOv8", by: "Ultralytics", licence: "AGPL-3.0", href: "https://github.com/ultralytics/ultralytics", note: "The detection model, trained with it." },
      { name: "MahjongVis", by: "Andy8647", licence: "MIT", href: "https://github.com/Andy8647/MahjongVis", note: "Training images." },
      {
        name: "MJOD-2136",
        by: "jaheel",
        licence: "CC BY-NC-SA 4.0",
        href: "https://github.com/jaheel/MJOD-2136",
        note: "Training images, merged with MahjongVis and relabelled.",
      },
      { name: "ONNX Runtime Web", by: "Microsoft", licence: "MIT", href: "https://github.com/microsoft/onnxruntime", note: "Runs the model in the browser." },
    ],
  },
  {
    title: "App",
    items: [{ name: "React", by: "Meta", licence: "MIT", href: "https://react.dev" }],
  },
];

function CreditsSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Credits" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <span className="sheet-title">Credits</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-list credits-list">
          {CREDITS.map((section) => (
            <section className="dev-section" key={section.title}>
              <h3 className="dev-heading">{section.title}</h3>
              {section.items.map((c) => (
                <a className="credit-row" key={c.name} href={c.href} target="_blank" rel="noreferrer">
                  <span className="credit-name">
                    {c.name} <span className="credit-by">· {c.by}</span>
                  </span>
                  <span className="credit-licence">{c.licence}</span>
                  {c.note && <span className="credit-note">{c.note}</span>}
                </a>
              ))}
            </section>
          ))}
          <p className="credit-note credits-own">
            MJWaits by Kevin Chan —{" "}
            <a href="https://github.com/kevincgith/mjwaits" target="_blank" rel="noreferrer">
              source on GitHub
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}

// Asks before any link leaves the app (the footer's GitHub link, the
// Credits rows), so a stray tap doesn't throw the user out to another site.
// One capture-phase listener catches every external <a>; the share menu's
// WhatsApp / Telegram / X open by their own deliberate choice, not links.
function ExternalLinkConfirm() {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.hostname === window.location.hostname || !/^https?:$/.test(a.protocol)) return;
      e.preventDefault();
      e.stopPropagation();
      setHref(a.href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  useEffect(() => {
    if (!href) return;
    // Captured first and stopped, so Escape closes only this - not the
    // sheet it was opened from as well.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setHref(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [href]);
  if (!href) return null;
  const host = new URL(href).hostname.replace(/^www\./, "");
  return (
    <div className="sheet-backdrop link-confirm-backdrop" onClick={() => setHref(null)}>
      <div className="link-confirm" role="alertdialog" aria-modal="true" aria-label={`Open ${host}?`} onClick={(e) => e.stopPropagation()}>
        <span className="link-confirm-title">Open {host}?</span>
        <span className="link-confirm-body">This leaves MJWaits for another site.</span>
        <div className="link-confirm-actions">
          <button type="button" onClick={() => setHref(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="is-primary"
            onClick={() => {
              window.open(href, "_blank", "noopener");
              setHref(null);
            }}
          >
            Open
          </button>
        </div>
      </div>
    </div>
  );
}

// "table": an online table (OnlineTable), opened from Play or a ?table= invite.
type AppMode = "scoring" | "calculator" | "trainer" | "scores" | "play" | "table" | "dice";

// Tab-bar glyphs: 24px line icons drawn in currentColor, so they pick up the
// tab's selected/unselected colour like the label does.
const TAB_ICON_PROPS = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

// Phones fit five tabs, so the ones marked `more` fold into a More menu
// there; wide screens show every tab in the row.
const TAB_ITEMS: { id: Exclude<AppMode, "table">; label: string; icon: ReactNode; more?: true }[] = [
  {
    id: "scoring",
    label: "Scoring",
    icon: (
      <svg {...TAB_ICON_PROPS}>
        <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
        <path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3.6M17 6h2.5a2.5 2.5 0 0 1-2.6 3.6" />
        <path d="M12 14v3M8.5 20h7M10 17h4l.5 3h-5z" />
      </svg>
    ),
  },
  {
    id: "scores",
    label: "Ledger",
    icon: (
      <svg {...TAB_ICON_PROPS}>
        {/* A podium: 1st in the middle with a star, 2nd and 3rd either side. */}
        <path d="M9 21V9h6v12M3 21v-7h6M15 21v-5h6v5M2 21h20" />
        <path d="M12 3.5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 5.6l2-.3z" />
      </svg>
    ),
  },
  {
    id: "play",
    label: "Play",
    icon: (
      <svg {...TAB_ICON_PROPS}>
        {/* Two tiles leaning in to clink, sparks above where they meet. */}
        <rect x="3" y="7" width="8" height="12" rx="1.8" transform="rotate(-14 7 19)" />
        <rect x="13" y="7" width="8" height="12" rx="1.8" transform="rotate(14 17 19)" />
        <path d="M12 2.5v2.2M9 3.5l1 1.6M15 3.5l-1 1.6" strokeWidth={1.5} />
      </svg>
    ),
  },
  {
    id: "trainer",
    more: true,
    label: "Drills",
    icon: (
      <svg {...TAB_ICON_PROPS}>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: "calculator",
    label: "Waits",
    icon: (
      <svg {...TAB_ICON_PROPS}>
        <rect x="5" y="3" width="14" height="18" rx="2.5" />
        <rect x="8" y="6" width="8" height="3.5" rx="0.8" />
        <path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01" strokeWidth={2.6} />
      </svg>
    ),
  },
  {
    id: "dice",
    more: true,
    label: "Dice",
    icon: (
      <svg {...TAB_ICON_PROPS}>
        <rect x="4" y="4" width="16" height="16" rx="3.5" />
        <circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="15.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
];

// The Play tab's own page, inside the normal app: quick ways in - carry
// on, deal a game against the bots - and the full start screen, for the
// rest (online tables among it). Each takes over the whole screen (and asks
// a phone to turn sideways), so nothing opens until one's tapped.
const PLAY_INTRO_TILES: Tile[] = [
  { suit: "z", rank: 6 },
  { suit: "z", rank: 5 },
  { suit: "z", rank: 7 },
];

function PlayIntro({
  onContinue,
  onQuickStart,
  onMore,
}: {
  onContinue: () => void;
  onQuickStart: () => void;
  onMore: () => void;
}) {
  const saved = savedSummary();
  // On a phone the page is sized to the screen while this is up, so it
  // doesn't scroll (see html.play-intro-shown).
  useEffect(() => {
    document.documentElement.classList.add("play-intro-shown");
    return () => document.documentElement.classList.remove("play-intro-shown");
  }, []);
  return (
    <section className="panel play-intro">
      <div className="play-intro-felt">
        <div className="play-intro-hero">
          <div className="play-intro-tiles" aria-hidden="true">
            {PLAY_INTRO_TILES.map((t, i) => (
              <span key={i} className={`ph-tile is-${i}`}>
                <TileGlyphSpan tile={t} />
              </span>
            ))}
          </div>
          <h2 className="play-intro-title">
            <span lang="zh-Hant">麻雀</span>
            <small>Play · {styleTagline(saved ? saved.style : loadPlayStyle()).replace(" · ", " ")}</small>
          </h2>
        </div>

        <div className="play-intro-menu">
          {saved && (
            <button type="button" className="ph-item is-primary" onClick={onContinue}>
              <span className="ph-item-zh">繼續</span>
              <span className="ph-item-text">
                <strong>Continue</strong>
                <small>
                  {saved.style ? `${STYLE_LABEL[saved.style].zh} · ` : ""}{saved.round} · You {saved.you > 0 && !saved.points ? `+${saved.you}` : saved.you}
                </small>
              </span>
              <IntroChevron />
            </button>
          )}
          <button type="button" className={`ph-item${saved ? "" : " is-primary"}`} onClick={onQuickStart}>
            <span className="ph-item-zh">快開</span>
            <span className="ph-item-text">
              <strong>Quick start</strong>
              <small>{saved ? "Deal now · the game in progress is kept" : "Deal now · you against three bots"}</small>
            </span>
            <IntroChevron />
          </button>
          <button type="button" className="ph-item" onClick={onMore}>
            <span className="ph-item-zh">大廳</span>
            <span className="ph-item-text">
              <strong>Full game</strong>
              <small>Your rules · online tables · record</small>
            </span>
            <IntroChevron />
          </button>
        </div>
      </div>
      <p className="play-intro-note">Play fills the screen. On a phone, turn it sideways.</p>
    </section>
  );
}

function IntroChevron() {
  return (
    <svg className="ph-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function App() {
  // A table invite (?room=…) opens the Scores tab's 線上 on that table.
  const [joinCode] = useState(() => roomFromSearch(window.location.search));
  // An online table invite (?table=…) opens that table - and installing the
  // app from it starts the app there.
  const [tableCode] = useState(() => inviteLaunch(window.location.search));
  useEffect(() => {
    if (tableCode) startInstallAtInvite(tableCode);
  }, [tableCode]);
  // The tools' style (Scoring now; Waits and Drills to follow) and each
  // registry style's table rules. Styles past HKTW show once flagged on (the
  // developer sheet's Style switches, or ?styles=hk) - until then the app is
  // exactly HKTW.
  const [shownStyles, setShownStyles] = useState(() => enabledStyles());
  // (A Waits link from a style shown here opens in it - not saved as the tools' style. A
  // Scoring link, ?h=, is HKTW's hand: it opens in HKTW.)
  const [appStyle, setAppStyleState] = useState<MjStyle>(() => {
    const linked = readCalcStyle(window.location.search) ?? (readSharedHand(window.location.search) ? DEFAULT_STYLE : null);
    return linked && shownStyles.includes(linked) ? linked : loadAppStyle(shownStyles);
  });
  const setAppStyle = (style: MjStyle) => {
    setAppStyleState(style);
    saveAppStyle(style);
  };
  const setStyleShown = (style: MjStyle, on: boolean) => {
    setShownStyles(showStyle(style, on));
    if (!on && appStyle === style) setAppStyle(DEFAULT_STYLE);
  };
  // (Each read once: the same object every render, so memos keyed on it hold.)
  const [styleRules, setStyleRulesState] = useState<Partial<Record<MjStyle, unknown>>>(() => Object.fromEntries(shownStyles.map((s) => [s, loadStyleRules(s)])));
  const rulesFor = (style: MjStyle) => (style in styleRules ? styleRules[style] : loadStyleRules(style));
  const setRulesFor = (style: MjStyle, rules: unknown) => {
    setStyleRulesState((all) => ({ ...all, [style]: rules }));
    saveStyleRules(style, rules);
  };
  const [mode, setMode] = useState<AppMode>(() => (readCalcHand(window.location.search) ? "calculator" : tableCode ? "table" : joinCode ? "scores" : "scoring"));
  // Play's setup and the online lobby save a style's 設定 too: read again on
  // each tab change, so the tools score by them (and a 設定 change here
  // doesn't write the old ones back over them). Unchanged rules keep their
  // object, so memos keyed on it hold.
  useEffect(() => {
    setStyleRulesState((all) => {
      let next = all;
      for (const s of shownStyles) {
        const saved = loadStyleRules(s);
        if (JSON.stringify(saved) !== JSON.stringify(all[s])) next = { ...next, [s]: saved };
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  // A shared scores link (#s=… totals, #z=… the whole game) opens its
  // read-only view over the app; "Open MJWaits" drops the hash and carries on
  // as normal. #z= is compressed, so it's read once the page is up.
  const [sharedScores, setSharedScores] = useState(() => snapshotFromHash(window.location.hash));
  // (Android's Back, on someone's shared scores: to this phone's own app.)
  useBackClose(
    sharedScores &&
      (() => {
        rewriteAddress(window.location.pathname + window.location.search);
        setSharedScores(null);
        setMode("scores");
      }),
  );
  // A link opened while the app's already up (the installed app, taking a
  // shared hand's or scores' link from a chat): only its part after the #
  // changes, so the page isn't loaded again - it's read here as at the start.
  const [hashSeen, setHashSeen] = useState(0);
  useEffect(() => {
    const changed = () => {
      const snap = snapshotFromHash(window.location.hash);
      if (snap) setSharedScores(snap);
      setHashSeen((n) => n + 1);
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    if (!window.location.hash.startsWith(GAME_HASH)) return;
    let live = true;
    void snapshotFromAnyHash(window.location.hash).then((snap) => live && snap && setSharedScores(snap));
    return () => {
      live = false;
    };
  }, [hashSeen]);
  // The Scoring tab's tai rule sets and scoring engine (設定), saved in
  // localStorage - here so a shared rules link reaches them. taiRules is
  // what scoring uses: the active set, under the chosen engine.
  const [ruleSets, setRuleSets] = useState(loadRuleSets);
  const [rulesEngine, setRulesEngine] = useState(loadEngine);
  const taiRules = useMemo(() => {
    const set = activeSet(ruleSets.store);
    return { rules: { ...rulesOfSet(set), engine: rulesEngine }, corrupt: ruleSets.corrupt, name: set?.name ?? HOUSE_RULES_NAME };
  }, [ruleSets, rulesEngine]);
  const saveRuleStore = (store: RuleSetStore, engine: TaiRules["engine"]) => {
    saveRuleSets(store);
    setRuleSets({ store, corrupt: false });
    saveEngine(engine);
    setRulesEngine(engine);
  };
  // A shared rules link (#r=…) opens the Scoring tab's 設定 sheet with them
  // to review; the hash goes once they're saved or dismissed. Links are
  // compressed, so reading one is async.
  const [incomingRules, setIncomingRules] = useState<{ name: string | null; rules: TaiRules } | null>(null);
  useEffect(() => {
    void readRulesLink(window.location.hash).then((shared) => {
      if (!shared) return;
      setIncomingRules(shared);
      setMode("scoring");
    });
  }, [hashSeen]);
  const dropIncomingRules = () => {
    setIncomingRules(null);
    if (window.location.hash.startsWith("#r=")) rewriteAddress(window.location.pathname + window.location.search);
  };
  // The Scores tab's games and roster - here so the Scoring tab can send a
  // hand to the game in progress. Saved on every change.
  const [scoreStore, setScoreStore] = useState(loadScores);
  // false when this phone couldn't keep the last change (storage full or
  // blocked) - the Scores tab warns, since a reload would lose it.
  const [scoresSaved, setScoresSaved] = useState(true);
  // Not the store just loaded: it's what's saved already.
  const loadedScores = useRef(scoreStore);
  useEffect(() => {
    if (scoreStore !== loadedScores.current) setScoresSaved(saveScores(scoreStore));
  }, [scoreStore]);
  // Another copy of the app open on this device (the installed app and a
  // browser tab) saved its scores: take them up, or this copy's next save
  // would write back over the hands it recorded. What's taken up counts as
  // saved already, so it isn't written straight back.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== window.localStorage || (e.key !== null && e.key !== SCORES_KEY)) return;
      const saved = loadScores();
      loadedScores.current = saved;
      setScoreStore(saved);
      setScoresSaved(true);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const [recordRequest, setRecordRequest] = useState<RecordRequest | null>(null);
  // A Scores 食胡 sheet asked Scoring to work a hand out (see ScoreHandRequest).
  // Dropped if you leave Scoring any other way than Back to Scores / Cancel.
  const [scoreFor, setScoreFor] = useState<ScoreHandRequest | null>(null);
  // Scoring a Ledger game's hand: in that game's style and its rules as it
  // started; otherwise the tools' own.
  const scoringGame = scoreFor ? scoreStore.active : null;
  const scoringStyle: MjStyle = scoringGame ? styleOf(scoringGame.style) : appStyle;
  // (A 設定 change while scoring a game's hand is for that hand only: the
  // game keeps the rules it started with, the tools their own.)
  const [handRules, setHandRules] = useState<unknown>(undefined);
  const gameRules = scoringGame && scoringGame.styleRules !== undefined;
  const scoringRules = gameRules ? (handRules ?? scoringGame.styleRules) : rulesFor(scoringStyle);
  useEffect(() => {
    if (mode !== "scoring" && scoreFor) setScoreFor(null);
  }, [mode, scoreFor]);
  useEffect(() => {
    if (!scoreFor) setHandRules(undefined);
  }, [scoreFor]);
  // Where the Play table's Leave button goes back to.
  const lastNonPlayMode = useRef<AppMode>("scoring");
  // Play opens on its start screen; from there, the table - the saved game
  // ("resume") or a new one ("new") - or an online table, which comes back
  // to the start screen when you leave it.
  const [playScreen, setPlayScreen] = useState<"home" | "resume" | "new" | "quick" | "learn">("home");
  // 入門: the lesson at the table, and whether Play's home opens on the lesson list (back from one).
  // (`round` deals a lesson afresh for Again.)
  const [learning, setLearning] = useState<{ id: string; bg: LearnBackground; round?: number } | null>(null);
  const [learnBack, setLearnBack] = useState(false);
  const tableFromPlay = useRef(false);
  if (mode !== "play" && mode !== "table") lastNonPlayMode.current = mode;
  // The table fills the screen; html.playing hides the page around it - and
  // while it's up, it behaves like a game on a phone (see enterGameMode).
  // Picking the Play tab shows PlayIntro first; its Start button sets this.
  const [playStarted, setPlayStarted] = useState(false);
  const playing = (mode === "play" && playStarted) || mode === "table";
  useEffect(() => {
    document.documentElement.classList.toggle("playing", playing);
    return playing ? enterGameMode() : undefined;
  }, [playing]);
  // The status bar runs on from the page: Play's felt while it's up (the
  // table, over it, holds its own - see PlayPanel), else the light page.
  useEffect(() => setStatusBar(playing ? STATUS_FELT : STATUS_LIGHT), [playing]);
  // Lifted above TrainerPanel so stats survive switching back to the
  // Calculator tab and back - the trainers themselves unmount (and their other
  // state - the in-progress question, timer, etc. - resets) on every tab
  // switch, but a session's accumulated stats shouldn't disappear with it.
  // One store per sub-tab (Waits / Discards / Endless), each with its own stats.
  // Saved too (see loadTrainerStats), so a reload keeps them.
  const [savedStats] = useState(loadTrainerStats);
  const [waitsTrainerStats, setWaitsTrainerStats] = useState<Map<string, TrainerStatsEntry>>(() => statsMap(savedStats.waits));
  const [discardTrainerStats, setDiscardTrainerStats] = useState<Map<string, DiscardTrainerStatsEntry>>(() =>
    statsMap(savedStats.discards)
  );
  const [endlessTrainerStats, setEndlessTrainerStats] = useState<EndlessStats>(savedStats.endless);
  // Endless in another style (another hand size) keeps its own tally.
  const [endlessBy, setEndlessBy] = useState<Record<string, EndlessStats>>(savedStats.endlessBy ?? {});
  useEffect(
    () =>
      saveTrainerStats({
        waits: [...waitsTrainerStats.values()],
        discards: [...discardTrainerStats.values()],
        endless: endlessTrainerStats,
        ...(Object.keys(endlessBy).length ? { endlessBy } : {}),
      }),
    [waitsTrainerStats, discardTrainerStats, endlessTrainerStats, endlessBy]
  );
  // Seating tab player names, lifted here for the same reason: custom initials
  // should survive switching sub-tabs / tabs and the seating Reset - it's the same
  // four people at the table. Unlike everything else here they're also saved
  // to localStorage, so they survive a page reload too.
  const [seatNames, setSeatNames] = useState<readonly string[]>(loadSeatNames);
  useEffect(() => saveSeatNames(seatNames), [seatNames]);
  const resetSeatNames = () => setSeatNames(DEFAULT_SEAT_NAMES);
  const renameSeat = (player: number, name: string) =>
    setSeatNames((prev) => prev.map((n, i) => (i === player ? name : n)));
  // Who sits at each table position (seatOrder[pos] = player index), changed
  // by double-tap-then-tap swaps on the Seating tab. Kept here with the names
  // so a rearranged table also survives tab switches and the seating Reset.
  const [seatOrder, setSeatOrder] = useState<readonly number[]>([0, 1, 2, 3]);
  // Scores' 座位 Dice button opens the Dice tab on Seating; leaving Dice
  // clears it, so the tab's own button still opens on Dice & wall.
  const [diceSeating, setDiceSeating] = useState<{ names: readonly string[]; east: number | null; colors: readonly string[] } | null>(null);
  // ...and the ceremony's final seating on its way back to 座位.
  const [seatingResult, setSeatingResult] = useState<SeatingResult | null>(null);
  useEffect(() => {
    if (mode !== "dice" && diceSeating) setDiceSeating(null);
  }, [mode, diceSeating]);
  const swapSeats = (a: number, b: number) =>
    setSeatOrder((prev) => prev.map((player, pos) => (pos === a ? prev[b] : pos === b ? prev[a] : player)));

  // Hidden developer sheet: three quick taps on the logo (each within 800ms
  // of the last) open it; picking a hand switches to Scoring and loads it.
  const [testHandsOpen, setTestHandsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [tileStyle, setTileStyle] = useState<TileStyle>(loadTileStyle);
  const changeTileStyle = (style: TileStyle) => {
    setTileStyle(style);
    saveTileStyle(style);
  };
  // A Calculator share link (?calc=…) opens on the Calculator with its hand.
  const [calcLinkHand, setCalcLinkHand] = useState(() => readCalcHand(window.location.search));
  const [calcLinkStyle] = useState(() => readCalcStyle(window.location.search) ?? DEFAULT_STYLE);
  // A share link (?h=…) opens straight into Scoring with that hand loaded.
  const [testHandRequest, setTestHandRequest] = useState<TestHandRequest | null>(() => {
    const shared = readSharedHand(window.location.search);
    return shared
      ? { hand: { group: "", name: "Shared hand", hand: shared.hand, ctx: shared.ctx }, bonus: shared.bonus, nonce: Date.now() }
      : null;
  });
  // Then the hand (or table invite) comes off the address bar, so a reload
  // doesn't load it over whatever was entered since.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // (?styles= too: applied once at startup - left in the address, every later read would undo
    // a Style switch flipped in the developer sheet.)
    if (params.has("h") || params.has("calc") || params.has("room")) {
      rewriteAddress(window.location.pathname + window.location.hash);
    } else if (params.has("styles")) {
      params.delete("styles");
      const rest = params.toString();
      rewriteAddress(window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
    }
  }, []);
  const debug = useDebug();
  // Once the header (logo + name) has scrolled off the top of the screen,
  // html gets .header-hidden: the toolbar then shows the logo, centred, and
  // on phones folds Scan / Photos to icons to make room for it.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    // The toolbar only reaches the top of the screen once the header has
    // scrolled past it, so "gone" is simply "off the screen".
    const observer = new IntersectionObserver(([entry]) =>
      document.documentElement.classList.toggle("header-hidden", !entry.isIntersecting)
    );
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.classList.remove("header-hidden");
    };
  }, []);
  const logoTaps = useRef({ count: 0, last: 0, open: 0 });
  const onLogoTap = () => {
    const now = Date.now();
    const taps = logoTaps.current;
    taps.count = now - taps.last < 800 ? taps.count + 1 : 1;
    taps.last = now;
    // One tap: what's stored for offline use - once it's clear no more taps
    // are coming (three open the test hands).
    window.clearTimeout(taps.open);
    if (taps.count >= 3) {
      taps.count = 0;
      setTestHandsOpen(true);
    } else if (taps.count === 1) taps.open = window.setTimeout(() => setOfflineOpen(true), 450);
  };
  const [offlineOpen, setOfflineOpen] = useState(false);
  const logoPress = useTapAndLongPress(onLogoTap, NOOP);
  // The phone tab bar's More menu (Trainer, Dice).
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = TAB_ITEMS.some((item) => item.more && item.id === mode);
  const openTab = (id: Exclude<AppMode, "table">) => {
    // Leaving a shared scores view: back to this phone's own app.
    if (sharedScores) {
      rewriteAddress(window.location.pathname + window.location.search);
      setSharedScores(null);
    }
    if (id === "play") {
      setPlayScreen("home");
      setPlayStarted(false);
    }
    setMoreOpen(false);
    setMode(id);
  };
  const pickTestHand = (hand: TestHand) => {
    setTestHandRequest({ hand, nonce: Date.now() });
    setMode("scoring");
    setTestHandsOpen(false);
  };

  return (
    <TileStyleContext.Provider value={tileStyle}>
    <div className="page">
      <header className="app-header" ref={headerRef}>
        <img
          className="app-logo"
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          {...logoPress}
          draggable={false}
        />
        <div className="app-title">
          <h1>MJWaits</h1>
          <span className="app-tagline">{STYLE_LABEL[appStyle].en} mahjong scoring, waits &amp; trainer</span>
        </div>
      </header>
      {/* Top-level navigation: a segmented control under the title on wide
          screens, a fixed translucent iOS-style tab bar on phones (see
          .tab-bar in App.css). Same buttons either way. */}
      <nav className="tab-bar" aria-label="Sections">
        {TAB_ITEMS.map(({ id, label, icon, more }) => (
          <button
            key={id}
            type="button"
            className={[!sharedScores && mode === id && "toggle-on", more && "tab-bar-more-item"].filter(Boolean).join(" ") || undefined}
            aria-pressed={!sharedScores && mode === id}
            onClick={() => openTab(id)}
          >
            <span className="tab-bar-icon" aria-hidden="true">
              {icon}
            </span>
            <span className="tab-bar-label">{label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`tab-bar-more${!sharedScores && moreActive ? " toggle-on" : ""}`}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((open) => !open)}
        >
          <span className="tab-bar-icon" aria-hidden="true">
            <svg {...TAB_ICON_PROPS}>
              <circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none" />
              <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
              <circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <span className="tab-bar-label">More</span>
        </button>
      </nav>
      {moreOpen && (
        <>
          <div className="tab-more-backdrop" onClick={() => setMoreOpen(false)} />
          <div className="tab-more-menu" role="menu">
            {TAB_ITEMS.filter((item) => item.more).map(({ id, label, icon }) => (
              <button
                key={id}
                type="button"
                role="menuitem"
                className={!sharedScores && mode === id ? "is-current" : undefined}
                onClick={() => openTab(id)}
              >
                <span className="tab-bar-icon" aria-hidden="true">
                  {icon}
                </span>
                <span>{label}</span>
                {!sharedScores && mode === id && (
                  <svg className="tab-more-check" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              className="tab-more-secondary"
              onClick={() => {
                setMoreOpen(false);
                setCreditsOpen(true);
              }}
            >
              <span className="tab-bar-icon" aria-hidden="true">
                <svg {...TAB_ICON_PROPS}>
                  <circle cx="12" cy="12" r="8.5" />
                  <path d="M12 11v5.5" />
                  <circle cx="12" cy="7.8" r="1.2" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span>Credits</span>
            </button>
          </div>
        </>
      )}
      {/* (A tab that throws as it's drawn says so in its own place - the
          tab bar and the other tabs go on working: see Crashed.) */}
      <Crashed resetKey={sharedScores ? "shared" : mode} onCrash={dropDrafts}>
      {sharedScores && (
        <SharedScoresView
          snap={sharedScores}
          onClose={() => {
            rewriteAddress(window.location.pathname + window.location.search);
            setSharedScores(null);
            setMode("scores");
          }}
        />
      )}
      {!sharedScores && mode === "scoring" && (
        <ScoringPanel
          // A new style is a new hand: the tile entry starts fresh.
          key={scoringStyle}
          style={scoringStyle}
          styleRules={scoringRules}
          onStyleRules={(r) => (gameRules ? setHandRules(r) : setRulesFor(scoringStyle, r))}
          testHandRequest={testHandRequest}
          onTestHandLoaded={() => setTestHandRequest(null)}
          // Only into a game of the same style: 番 mean nothing to a 台 ledger.
          canRecord={scoreStore.active !== null && styleOf(scoreStore.active.style) === scoringStyle}
          recordRules={!scoringGame && scoreStore.active && styleOf(scoreStore.active.style) === scoringStyle ? scoreStore.active.styleRules : undefined}
          ledgerSettings={scoreStore.active ? replayCached(scoreStore.active).settings : null}
          onRecord={(request) => {
            // Back to the sheet it came from: same winner, 銃 and Jackpot.
            // (A 雙響/三響 also brings its whole draft back.)
            const back = scoreFor ? { seat: scoreFor.seat, from: scoreFor.from, jackpot: scoreFor.jackpot, draft: scoreFor.draft, zhaHu: scoreFor.zhaHu, ...(scoreFor.bao !== undefined ? { bao: scoreFor.bao } : {}) } : {};
            setRecordRequest({ ...request, ...back, nonce: Date.now() });
            setScoreFor(null);
            setMode("scores");
          }}
          forScores={scoreFor}
          taiRules={taiRules}
          ruleStore={ruleSets.store}
          onSaveRuleStore={saveRuleStore}
          incomingRules={incomingRules}
          onIncomingRulesHandled={dropIncomingRules}
          onCancelForScores={() => {
            // Back to the 食胡 sheet it came from, as it was - or just the
            // table, for a card's own Scan button. After Back to Scoring,
            // the sheet as it was left, its tai and patterns too.
            if (scoreFor?.reopen)
              setRecordRequest({ seatWind: scoreFor.seatWind, selfDraw: false, tai: 0, patterns: [], removedDealerTai: 0, reopen: scoreFor.reopen, nonce: Date.now() });
            else if (scoreFor && !scoreFor.fromCard)
              setRecordRequest({
                seatWind: scoreFor.seatWind,
                selfDraw: scoreFor.from === null,
                tai: 0,
                patterns: [],
                removedDealerTai: 0,
                seat: scoreFor.seat,
                from: scoreFor.from,
                jackpot: scoreFor.jackpot,
                ...(scoreFor.bao !== undefined ? { bao: scoreFor.bao } : {}),
                draft: scoreFor.draft,
                zhaHu: scoreFor.zhaHu,
                reopenOnly: true,
                nonce: Date.now(),
              });
            setScoreFor(null);
            setMode("scores");
          }}
        />
      )}
      {!sharedScores && mode === "calculator" && (
        <Calculator key={appStyle} style={appStyle} styleRules={rulesFor(appStyle)} initialHand={calcLinkHand} initialStyle={calcLinkStyle} onInitialHandLoaded={() => setCalcLinkHand(null)} />
      )}
      {!sharedScores && mode === "trainer" && (
        <TrainerPanel
          waitsStats={waitsTrainerStats}
          setWaitsStats={setWaitsTrainerStats}
          discardStats={discardTrainerStats}
          setDiscardStats={setDiscardTrainerStats}
          key={appStyle}
          style={appStyle}
          styleRules={rulesFor(appStyle)}
          endlessStats={appStyle === DEFAULT_STYLE ? endlessTrainerStats : (endlessBy[appStyle] ?? EMPTY_ENDLESS_STATS)}
          setEndlessStats={
            appStyle === DEFAULT_STYLE
              ? setEndlessTrainerStats
              : (up) => setEndlessBy((by) => ({ ...by, [appStyle]: up(by[appStyle] ?? EMPTY_ENDLESS_STATS) }))
          }
        />
      )}
      {!sharedScores && mode === "scores" && (
        <ScoresPanel
          styles={shownStyles}
          appStyle={appStyle}
          rulesFor={rulesFor}
          store={scoreStore}
          setStore={setScoreStore}
          saveFailed={!scoresSaved}
          seatNames={seatOrder.map((player) => seatNames[player])}
          request={recordRequest}
          onRequestDone={() => setRecordRequest(null)}
          onScoreHand={(req) => {
            setScoreFor({ ...req, nonce: Date.now() });
            setMode("scoring");
          }}
          onOpenSeating={(names, east, colors) => {
            setDiceSeating({ names, east, colors });
            setMode("dice");
          }}
          seatingResult={seatingResult}
          onSeatingResultDone={() => setSeatingResult(null)}
          joinCode={joinCode}
        />
      )}
      {!sharedScores &&
        mode === "play" &&
        (!playStarted ? (
          <PlayIntro
            onContinue={() => {
              setPlayScreen("resume");
              setPlayStarted(true);
            }}
            onQuickStart={() => {
              setPlayScreen("quick");
              setPlayStarted(true);
            }}
            onMore={() => setPlayStarted(true)}
          />
        ) : playScreen === "home" ? (
          <PlayHome
            learnOpen={learnBack}
            onLearnShown={() => setLearnBack(false)}
            onLearn={(id, bg) => {
              setLearning({ id, bg });
              setPlayScreen("learn");
            }}
            onPlay={(fresh) => setPlayScreen(fresh ? "new" : "resume")}
            onOnline={() => {
              tableFromPlay.current = true;
              setMode("table");
            }}
            onExit={() => setPlayStarted(false)}
          />
        ) : playScreen === "learn" && learning && lessonById(learning.id) ? (
          <PlayPanel
            key={`${learning.id}:${learning.round ?? 0}`}
            lesson={{
              lesson: lessonById(learning.id)!,
              bg: learning.bg,
              next: LESSONS[LESSONS.findIndex((l) => l.id === learning.id) + 1],
              onDone: (then) => {
                markLessonDone(learning.id);
                const next = LESSONS[LESSONS.findIndex((l) => l.id === learning.id) + 1];
                if (then === "again") setLearning({ ...learning, round: (learning.round ?? 0) + 1 });
                else if (then === "next" && next) setLearning({ id: next.id, bg: learning.bg });
                else {
                  setLearnBack(true);
                  setPlayScreen("home");
                }
              },
            }}
            onExit={() => {
              setLearnBack(true);
              setPlayScreen("home");
            }}
          />
        ) : (
          <PlayPanel
            fresh={playScreen === "new" || playScreen === "quick"}
            quick={playScreen === "quick"}
            onExit={() => setPlayScreen("home")}
          />
        ))}
      {!sharedScores && mode === "table" && (
        <OnlineTable
          initialCode={tableCode}
          onExit={() => {
            if (tableFromPlay.current) {
              tableFromPlay.current = false;
              setPlayScreen("home");
              setMode("play");
            } else setMode(lastNonPlayMode.current);
          }}
        />
      )}
      {!sharedScores && mode === "dice" && (
        <DiceTab
          key={diceSeating ? "seating" : "dice"}
          style={appStyle}
          styleRules={rulesFor(appStyle)}
          gameNames={diceSeating?.names}
          gameEast={diceSeating?.east ?? null}
          gameColors={diceSeating?.colors}
          seatNames={seatNames}
          seatOrder={seatOrder}
          onRenameSeat={renameSeat}
          onSwapSeats={swapSeats}
          onResetSeatNames={resetSeatNames}
          onUseSeating={(seats, east) => {
            // Back to Scores, where 座位 opens with this seating to confirm.
            setSeatingResult({ seats, east: seats[east], nonce: Date.now() });
            setMode("scores");
          }}
        />
      )}
      </Crashed>
      {/* The maker's credit first and clearest (linking to the source on
          GitHub), then the build and a Credits link - every attribution the
          tile art and the scanner ask for - small beneath it. */}
      <footer className="build-version">
        <a className="footer-credit" href="https://github.com/kevincgith/mjwaits" target="_blank" rel="noreferrer" title="Source code on GitHub">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
          </svg>
          <span>
            Made by <strong>Kevin Chan</strong>
          </span>
        </a>
        <span className="footer-fine">
          v{__BUILD_TIME__}
          {/* On phones Credits lives in the tab bar's More menu instead. */}
          <span className="footer-credits">
            {" · "}
            <button type="button" className="footer-link" onClick={() => setCreditsOpen(true)}>
              Credits
            </button>
          </span>
        </span>
      </footer>
      {debug.layoutOverlay && <LayoutOverlay />}
      <UpdateBar />
      {creditsOpen && <CreditsSheet onClose={() => setCreditsOpen(false)} />}
      {offlineOpen && <OfflineSheet onClose={() => setOfflineOpen(false)} />}
      {testHandsOpen && (
        <TestHandsSheet
          onPick={pickTestHand}
          onClose={() => setTestHandsOpen(false)}
          tileStyle={tileStyle}
          onTileStyleChange={changeTileStyle}
          styles={{ shown: shownStyles, appStyle, onAppStyle: setAppStyle, onShown: setStyleShown }}
        />
      )}
      {/* Last, so it sits above any sheet a link was tapped in. */}
      <ExternalLinkConfirm />
    </div>
    </TileStyleContext.Provider>
  );
}

export default App;
