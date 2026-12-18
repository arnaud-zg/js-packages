import type { BoardRow, Output } from "../../ports/output.port";
import { xpBar } from "../../domain/game";

/** A level box's colour: the first level, the levels between, the top level. */
export interface BadgeColors {
  start: string;
  middle: string;
  top: string;
}

/**
 * Ready-made colours for the level box. `accessible`, `blue-ramp` and `okabe-ito` keep white text
 * at WCAG AA (4.5:1); `accessible` also tells its levels apart best for colour-blind readers.
 */
export const badgePalettes = {
  /** Orange, green, gold: the default. Bright, but under AA contrast for white text. */
  classic: { start: "#e8590c", middle: "#2f9e44", top: "#d4a017" },
  /** Orange, teal, navy: AA, and the most distinct levels for every kind of colour blindness. */
  accessible: { start: "#b54708", middle: "#0e7c7b", top: "#1d3a8a" },
  /** Slate, blue, navy: AA; the levels darken, so they read even in greyscale. */
  "blue-ramp": { start: "#5b6b7f", middle: "#1f6feb", top: "#0b2f6b" },
  /** Orange, blue, purple, after Okabe-Ito: AA. */
  "okabe-ito": { start: "#b34700", middle: "#0b6e99", top: "#6a3d9a" },
} satisfies Record<string, BadgeColors>;

export type BadgePalette = keyof typeof badgePalettes;

export interface BadgeOptions {
  /**
   * The level box's colours: a palette's name, such as `"accessible"`, or your own colours; the
   * ones left out keep `classic`'s. Build on a palette with `{ ...badgePalettes.accessible, top }`.
   */
  colors?: BadgePalette | Partial<BadgeColors>;
  /**
   * `"shared"`, the default: every badge as wide as the widest level, so a column of badges lines
   * up. `"own"`: each badge as wide as its own level, for a badge shown alone.
   */
  width?: "shared" | "own";
}

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Close to what Verdana 11px draws, never much under: a wide guess only adds margin. */
const charWidth = (char: string) =>
  /\p{Extended_Pictographic}/u.test(char)
    ? 15
    : /[ ijlft.,:;'!|-]/.test(char)
      ? 4
      : /[mwMW]/.test(char)
        ? 10
        : /[A-Z]/.test(char)
          ? 7.5
          : 6.6;

const textWidth = (text: string) =>
  Math.ceil([...text.replace(/\uFE0F/g, "")].reduce((sum, char) => sum + charWidth(char), 0));

/** The padding inside each box, on each side. */
const PAD = 4;

/** An XP step is a box this wide, with this space after it: drawn, not a font's glyph. */
const STEP = 6;
const STEP_GAP = 2;

/** How wide `steps` XP steps draw. */
const barWidth = (steps: number) => (steps === 0 ? 0 : steps * (STEP + STEP_GAP) - STEP_GAP);

/** The steps a badge shows: toward the next level, or at the top its own quests, all met. */
const stepsOf = ({ standing }: BoardRow) =>
  standing.of === 0
    ? { done: standing.reached.quests.length, of: standing.reached.quests.length }
    : { done: standing.xp, of: standing.of };

/** The space between a level's name and its XP steps. */
const SPACE = 6;

/** The space between the icon box and the level box. */
const GAP = 2;

export const badgeFileName = (id: string) => `${id.replace(/^@/, "").replace(/\//g, "-")}.svg`;

/** A subject's standing in full, `🥚 Egg` and `▰▰▱ 2/3 · next: Calm API`: the badge's tooltip, the terminal. */
export const badgeText = (row: BoardRow): [string, string] => {
  const { reached: level, xp, of, next } = row.standing;
  const progress =
    of === 0 ? "top level" : `${xpBar(xp, of)} ${xp}/${of}${next ? ` · next: ${next.quest}` : ""}`;
  return [`${level.icon} ${level.name}`, progress];
};

/** The space a badge gives its icon, its name and its XP steps. */
interface Layout {
  icon: number;
  name: number;
  bar: number;
}

/** The widest of each part over the given levels, each with the XP steps it shows. */
const layout = (levels: { icon: string; name: string; steps: number }[]): Layout => ({
  icon: Math.max(...levels.map((level) => textWidth(level.icon))) + 2 * PAD,
  name: Math.max(...levels.map((level) => textWidth(level.name))),
  bar: Math.max(...levels.map((level) => barWidth(level.steps))),
});

/** The icon centred in its box; the name on the left; the XP steps in a column after the widest name. */
const svg = (row: BoardRow, color: string, { icon, name, bar }: Layout) => {
  const level = row.standing.reached;
  const { done, of } = stepsOf(row);
  const label = badgeText(row).join(": ");
  const x = icon + GAP;
  const box = PAD + name + (bar === 0 ? 0 : SPACE + bar) + PAD;
  const column = x + PAD + name + SPACE;
  const steps = Array.from({ length: of }, (_, step) => {
    const left = column + step * (STEP + STEP_GAP);
    const todo = step < done ? "" : ' fill-opacity=".35"';
    return `\n<rect class="step" x="${left}" y="6" width="${STEP}" height="8" rx="1"${todo}/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${x + box}" height="20" role="img" aria-label="${escape(label)}">
<title>${escape(label)}</title>
<rect width="${icon}" height="20" rx="3" fill="#555"/>
<rect x="${x}" width="${box}" height="20" rx="3" fill="${color}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
<text x="${icon / 2}" y="14" text-anchor="middle">${escape(level.icon)}</text>
<text x="${x + PAD}" y="14">${escape(level.name)}</text>${steps}
</g>
</svg>
`;
};

/** One badge per subject, `<folder>/<id>.svg`: orange to start, gold at the top, green between. */
export const badgeSvg =
  ({ colors, width = "shared" }: BadgeOptions = {}): Output =>
  async (board, { write }) => {
    const palette: BadgeColors =
      typeof colors === "string" ? badgePalettes[colors] : { ...badgePalettes.classic, ...colors };
    const top = board.levels.length - 1;
    const shared = layout(
      board.levels.map((level, index) => ({
        ...level,
        steps: (board.levels[index + 1] ?? level).quests.length,
      })),
    );
    await Promise.all(
      board.rows.map((row) => {
        const { level, reached } = row.standing;
        const color = level === 0 ? palette.start : level === top ? palette.top : palette.middle;
        const size = width === "own" ? layout([{ ...reached, steps: stepsOf(row).of }]) : shared;
        return write(badgeFileName(row.id), svg(row, color, size));
      }),
    );
  };
