// The two mahjong styles the app plays (docs/hk-rules.md). A style is fixed
// for a game - the ledger, a Play table, an online table - and the tools
// (Scoring, Waits, Drills) follow the app's current one. House rules (the
// 設定 sheet) only tweak values within a style; they never switch it.
//
// - hktw: 港式台牌, 16 tiles (5 melds + a pair), scored in 番. Everything the
//   app did before HK style - a game saved without a style is this one.
// - hk:   港式, 13 tiles (4 melds + a pair), scored in 番.
// - jp:   日麻 (立直), 13 tiles, scored in 飜 / 符 and points, a match of
//   East and South rounds (docs/jp-rules.md).

export type MjStyle = "hktw" | "hk" | "jp";

export const STYLES: readonly MjStyle[] = ["hktw", "hk", "jp"];

// What a game saved before styles existed (or anything unreadable) is.
export const DEFAULT_STYLE: MjStyle = "hktw";

export const isStyle = (v: unknown): v is MjStyle => (STYLES as readonly unknown[]).includes(v);

/** A stored or received style, falling back to HKTW for old saves. */
export const styleOf = (v: unknown): MjStyle => (isStyle(v) ? v : DEFAULT_STYLE);

export interface StyleShape {
  /** Melds a complete hand needs besides its pair. */
  melds: number;
  /** Tiles held between turns (one short of complete). */
  handSize: number;
  /** Tiles in a complete hand, kongs counted as three. */
  completeSize: number;
}

const shape = (melds: number): StyleShape => ({ melds, handSize: melds * 3 + 1, completeSize: melds * 3 + 2 });

export const STYLE_SHAPE: Record<MjStyle, StyleShape> = {
  hktw: shape(5), // 16 / 17
  hk: shape(4), // 13 / 14
  jp: shape(4),
};

export interface StyleLabel {
  /** Short badge, as the header chip and game badges show it. */
  zh: string;
  en: string;
  /** Its name in a sentence or a setting's note (港式台牌). */
  name: string;
  /** Its name written out, as the Play home's tagline has it (港式台灣牌). */
  fullName: string;
  /** The scoring unit, as every screen writes it after a number (HKTW's
   *  台 has always been called 番 in the app). */
  unit: string;
  /** What a hand at the style's ceiling is called. */
  limit: string;
}

export const STYLE_LABEL: Record<MjStyle, StyleLabel> = {
  hktw: { zh: "港台", en: "HKTW", name: "港式台牌", fullName: "港式台灣牌", unit: "番", limit: "Limit" },
  hk: { zh: "港式", en: "HK", name: "港式", fullName: "港式", unit: "番", limit: "爆棚" },
  // JP is shown in English (Riichi, han, yakuman), not Japanese. Its unit has
  // a leading space so "3 han" reads right where a count runs into it.
  jp: { zh: "Riichi", en: "JP", name: "Riichi", fullName: "Japanese riichi", unit: " han", limit: "Yakuman" },
};
