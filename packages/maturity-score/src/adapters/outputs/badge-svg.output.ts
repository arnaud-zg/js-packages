import type { BoardRow, Output } from "../../ports/output.port";
import { xpBar } from "../../domain/game";

const COLORS = { start: "#e8590c", middle: "#2f9e44", top: "#d4a017" };

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Roughly how wide Verdana 11px draws a text: enough for a badge, no font needed. */
const width = (text: string) =>
  [...text].reduce(
    (sum, char) => sum + (/\p{Extended_Pictographic}/u.test(char) ? 14 : /[▰▱]/.test(char) ? 8 : 7),
    0,
  ) + 12;

export const badgeFileName = (id: string) => `${id.replace(/^@/, "").replace(/\//g, "-")}.svg`;

/** The two halves of a subject's badge: `🥚 Egg` and `▰▰▱ 2/3 · next: Calm API`. */
export const badgeText = (row: BoardRow): [string, string] => {
  const { reached: level, xp, of, next } = row.standing;
  const progress =
    of === 0 ? "top level" : `${xpBar(xp, of)} ${xp}/${of}${next ? ` · next: ${next.quest}` : ""}`;
  return [`${level.icon} ${level.name}`, progress];
};

const svg = (left: string, right: string, color: string) => {
  const [a, b] = [width(left), width(right)];
  const label = `${left}: ${right}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${a + b}" height="20" role="img" aria-label="${escape(label)}">
<title>${escape(label)}</title>
<rect width="${a}" height="20" rx="3" fill="#555"/>
<rect x="${a}" width="${b}" height="20" rx="3" fill="${color}"/>
<rect x="${a}" width="4" height="20" fill="${color}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
<text x="6" y="14">${escape(left)}</text>
<text x="${a + 6}" y="14">${escape(right)}</text>
</g>
</svg>
`;
};

/** One badge per subject, `<folder>/<id>.svg`: orange to start, gold at the top, green between. */
export const badgeSvg =
  (): Output =>
  async (board, { write }) => {
    const top = board.levels.length - 1;
    await Promise.all(
      board.rows.map((row) => {
        const level = row.standing.level;
        const color = level === 0 ? COLORS.start : level === top ? COLORS.top : COLORS.middle;
        const [left, right] = badgeText(row);
        return write(badgeFileName(row.id), svg(left, right, color));
      }),
    );
  };
