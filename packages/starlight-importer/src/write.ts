import fs from "node:fs";
import path from "node:path";

import type { Imported } from "./importer";
import { formatProblem } from "./importer";

/** The files under `folder`, as paths relative to it. */
const filesIn = (folder: string): string[] =>
  fs.existsSync(folder)
    ? fs
        .readdirSync(folder, { withFileTypes: true, recursive: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)))
    : [];

/**
 * Writes the pages into Starlight's content folder and the sidebar beside it. Only what changed is
 * written and pages that are gone are removed, so a running preview reloads only what moved.
 */
export const writeImport = ({ pages, sidebar }: Imported, out: string, sidebarFile: string) => {
  const wanted = new Set([...pages.keys()].map((page) => path.normalize(page)));
  for (const stale of filesIn(out).filter((file) => !wanted.has(file))) {
    fs.rmSync(path.join(out, stale));
  }
  pages.forEach((text, page) => {
    const file = path.join(out, page);
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  });
  const json = `${JSON.stringify(sidebar, null, 2)}\n`;
  if (!fs.existsSync(sidebarFile) || fs.readFileSync(sidebarFile, "utf8") !== json) {
    fs.mkdirSync(path.dirname(sidebarFile), { recursive: true });
    fs.writeFileSync(sidebarFile, json);
  }
};

/** What the run tells the terminal: each problem with its fix, then one summary line. */
export const report = ({ pages, problems }: Imported, from: string) => {
  problems.forEach((problem) => console.error(formatProblem(problem)));
  const summary = `docs: ${String(pages.size)} pages from ${from}`;
  if (problems.length === 0) console.info(`${summary}, ready for Starlight`);
  else console.error(`${summary}, ${String(problems.length)} to fix`);
};
