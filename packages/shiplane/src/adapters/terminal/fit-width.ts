import { stripVTControlCharacters } from "node:util";

const ESC = "\u001B";
const BEL = "\u0007";
// A colour code (ESC [ … m) or a link's start or end (ESC ] 8 ; ; … BEL): shown, never counted.
const CODE = new RegExp(`^(${ESC}\\[[0-9;]*m|${ESC}\\]8;;[^${BEL}]*${BEL})`);

/**
 * A line cut to `columns` visible characters, its last one `…` when cut: colour codes and links
 * stay whole, and are closed after the cut. A line that fits is returned as it is.
 */
export const fitWidth = (line: string, columns: number) => {
  if ([...stripVTControlCharacters(line)].length <= columns) return line;
  let shown = 0;
  let out = "";
  for (let at = 0; shown < columns - 1;) {
    const code = CODE.exec(line.slice(at))?.[0];
    const next = code ?? String.fromCodePoint(line.codePointAt(at) ?? 0);
    out += next;
    at += next.length;
    if (!code) shown += 1;
  }
  return `${out}…${ESC}]8;;${BEL}${ESC}[0m`;
};
