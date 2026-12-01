import type { PlannedChangeset } from "shiplane/plugin";

/** A changeset file as changesets reads it: each package's bump, then the summary. */
export const changesetText = ({ releases, summary }: PlannedChangeset) =>
  `---\n${releases.map(({ name, type }) => `"${name}": ${type}`).join("\n")}\n---\n\n${summary}\n`;

// A frontmatter line, its name double-quoted, single-quoted or bare, as YAML allows each.
const LINE = /^(?:"([^"]+)"|'([^']+)'|([^\s"'#@`][^:]*?))\s*:\s*(major|minor|patch|none)\s*$/;

/** The package a frontmatter line releases, however its name is quoted; none for any other line. */
export const packageOfLine = (line: string) => {
  const match = LINE.exec(line.trim());
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined;
};

/** The packages a changeset file releases, read from its frontmatter. */
export const packagesOf = (text: string) =>
  (text.split("---")[1] ?? "").split("\n").flatMap((line) => packageOfLine(line) ?? []);
