import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { REPOSITORY_ROOT } from "../examples";

const LINK =
  /https:\/\/github\.com\/arnaud-zg\/js-packages\/blob\/main\/([\w./-]+\.md)(?:#([\w-]+))?/g;

/** A heading's anchor, as GitHub writes it. */
const anchorOf = (heading: string) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

const anchorsIn = (page: string) =>
  [...fs.readFileSync(page, "utf8").matchAll(/^#+ (.+)$/gm)].map(([, heading = ""]) =>
    anchorOf(heading),
  );

/** Every link to this repository's docs that code, workflows and READMEs print or hold. */
const links = execFileSync("git", ["ls-files", "packages", ".github"], {
  cwd: REPOSITORY_ROOT,
  encoding: "utf8",
})
  .split("\n")
  .filter((file) => /\.(?:ts|mjs|js|ya?ml|md)$/.test(file) && !file.endsWith("CHANGELOG.md"))
  .filter((file) => fs.existsSync(path.join(REPOSITORY_ROOT, file)))
  .flatMap((file) =>
    [...fs.readFileSync(path.join(REPOSITORY_ROOT, file), "utf8").matchAll(LINK)].map(
      ([, page = "", anchor]) => ({ file, page, anchor }),
    ),
  );

describe("Rule: a docs link in the code leads somewhere", () => {
  it("given every docs link the code holds, when it is followed, then its page and heading exist", () => {
    const broken = links.filter(({ page, anchor }) => {
      const at = path.join(REPOSITORY_ROOT, page);
      return !fs.existsSync(at) || (anchor !== undefined && !anchorsIn(at).includes(anchor));
    });

    expect(links.length).toBeGreaterThan(0);
    expect(broken).toEqual([]);
  });
});
