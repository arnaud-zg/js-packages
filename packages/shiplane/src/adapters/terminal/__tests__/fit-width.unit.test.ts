import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vitest";

import { fitWidth } from "../fit-width";

const RED = (text: string) => `\u001B[31m${text}\u001B[39m`;
const LINK = (text: string) => `\u001B]8;;https://x.dev\u0007${text}\u001B]8;;\u0007`;

describe("a live line cut to the terminal's width", () => {
  it("given a line that fits, colour codes and all, when it is cut, then it is returned as it is", () => {
    const line = RED("12345");

    expect(fitWidth(line, 5)).toBe(line);
  });

  it("given a line wider than the terminal, when it is cut, then it shows that many characters, the last one …", () => {
    const cut = fitWidth(`  ◐ ${"shiplane@0.6.0-rc.9, ".repeat(9)}`, 40);

    expect(stripVTControlCharacters(cut)).toHaveLength(40);
    expect(stripVTControlCharacters(cut).endsWith("…")).toBe(true);
  });

  it("given a cut inside a colour and a link, when it is cut, then the codes stay whole and are closed after it", () => {
    const cut = fitWidth(`${RED("ab")}${LINK("cdefghij")}`, 5);

    expect(stripVTControlCharacters(cut)).toBe("abcd…");
    expect(cut.endsWith("\u001B]8;;\u0007\u001B[0m")).toBe(true);
  });
});
