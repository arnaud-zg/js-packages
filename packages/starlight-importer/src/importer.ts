// Turns docs written for a code host into Starlight pages: titles, summaries, links between pages
// and edit links. The source finds and reads the files; this part only rewrites them.
import { posix } from "node:path";

import type { DocPage, DocSource } from "./source.port";

export interface ImportOptions {
  source: DocSource;
  /** Where the site serves the docs, such as `/js-packages`. Unset: the site's root. */
  base?: string;
  /** The groups to publish, such as `expo-native-guard`. Unset: every one. */
  only?: readonly string[];
  /**
   * Imports an older version of the docs beside the latest: each group's pages are served under
   * `<group>/<name>/`, show `banner` at the top, and stay out of search. No home page, no edit link.
   */
  version?: Version;
}

/** An older version of the docs, such as `{ name: "v0.3", banner: "You are reading v0.3." }`. */
export interface Version {
  /** Its folder in each group, such as `v0.3`. */
  name: string;
  /** What the top of each page says, in HTML: usually a link to the latest docs. */
  banner?: string;
}

export interface SidebarLink {
  label: string;
  slug: string;
}

export interface SidebarGroup {
  label: string;
  items: SidebarItem[];
}

export type SidebarItem = SidebarLink | SidebarGroup;

/** Something the docs must fix before they can be published: where, what, and the likely fix. */
export interface Problem {
  file: string;
  line?: number;
  message: string;
  hint?: string;
}

export interface Imported {
  /** Each page, by its path in Starlight's content folder, such as `expo-native-guard/how-to.md`. */
  pages: Map<string, string>;
  /** Starlight's `sidebar` option: one group per docs group. */
  sidebar: SidebarItem[];
  /** Each group's changelog, by group: the source's file, such as `packages/kit/CHANGELOG.md`. */
  changelogs: Map<string, string>;
  problems: Problem[];
}

/** `kit/index.md` is served at `kit`, the home page at ``. */
const slugOf = (out: string) => out.replace(/\.md$/, "").replace(/(^|\/)index$/, "");

const levenshtein = (a: string, b: string) => {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current.push(
        Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
};

/** The closest of `names` to `wanted`, when it is close enough to be a typo. */
const nearest = (wanted: string, names: readonly string[]) => {
  const best = names
    .map((name) => ({ name, distance: levenshtein(wanted, name) }))
    .sort((a, b) => a.distance - b.distance)[0];
  return best && best.distance <= Math.max(2, Math.floor(wanted.length / 3))
    ? best.name
    : undefined;
};

/** Markdown reduced to its words: for a title, a sidebar label or a description. */
const plain = (markdown: string) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

const DESCRIPTION_LENGTH = 160;

const shorten = (text: string) => {
  if (text.length <= DESCRIPTION_LENGTH) return text;
  const cut = text.slice(0, DESCRIPTION_LENGTH - 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
};

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** Marks an inline code span set aside while links are rewritten: a character no doc uses. */
const MARK = "";

/** The first paragraph of plain prose, or undefined when the page opens on a table or a list. */
const descriptionOf = (lines: readonly string[]) => {
  const start = lines.findIndex((line) => line.trim() !== "");
  if (start === -1) return undefined;
  const end = lines.findIndex((line, i) => i > start && line.trim() === "");
  const paragraph = lines.slice(start, end === -1 ? undefined : end);
  const first = paragraph[0]?.trim() ?? "";
  if (/^(<|\||#|>|[-*+] |\d+\.|!\[)/.test(first) || FENCE.test(first)) return undefined;
  const text = plain(paragraph.join(" "));
  return text ? shorten(text) : undefined;
};

/** A link target: the URL it points at, or the problem that stops it. */
type Target = { url: string } | { problem: string; hint?: string };

const MARKDOWN_LINK = /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?)\s*\)/g;
const HTML_LINK = /\b(href|src)="([^"]+)"/g;
const DEFINITION = /^( {0,3}\[[^\]]+\]:[ \t]*)(\S+)/gm;

/** Prose and code, kept apart: a link in prose may wrap onto the next line, code is never a link. */
const blocksOf = (text: string) => {
  const blocks: { code: boolean; lines: string[] }[] = [];
  let open: string | undefined;
  for (const line of text.split("\n")) {
    const fence = FENCE.exec(line)?.[1];
    const code = open !== undefined || fence !== undefined;
    const closes = (marker: string) =>
      fence !== undefined &&
      fence[0] === marker[0] &&
      fence.length >= marker.length &&
      line.trim() === fence;
    if (open !== undefined && closes(open)) open = undefined;
    else if (open === undefined && fence !== undefined) open = fence;
    const last = blocks.at(-1);
    if (last?.code === code) last.lines.push(line);
    else blocks.push({ code, lines: [line] });
  }
  return blocks;
};

/** One page's links rewritten for the site, outside code. */
const rewriter = (source: DocSource, base: string, outOf: ReadonlyMap<string, string>) => {
  const siteUrl = (out: string) => {
    const slug = slugOf(out);
    return `${base}/${slug ? `${slug}/` : ""}`;
  };

  const resolve = (raw: string, from: string, image: boolean): Target => {
    const hosted = source.pathOf(raw);
    if (hosted) {
      const out = outOf.get(hosted.file);
      return { url: out ? `${siteUrl(out)}${hosted.hash}` : raw };
    }
    if (/^([a-z][a-z\d+.-]*:|\/\/|#|\/)/i.test(raw)) return { url: raw };
    const hashAt = raw.indexOf("#");
    const target = decodeURI(hashAt === -1 ? raw : raw.slice(0, hashAt));
    const hash = hashAt === -1 ? "" : raw.slice(hashAt);
    const file = posix.normalize(posix.join(posix.dirname(from), target)).replace(/\/$/, "");
    if (file.startsWith("..")) return { problem: `link ${raw} leads outside the docs` };
    const out = outOf.get(file);
    if (out) return { url: `${siteUrl(out)}${hash}` };
    const entry = source.entry(file);
    if (!entry) {
      const folder = posix.dirname(file);
      const name =
        source.entry(folder) === "folder"
          ? nearest(posix.basename(file), source.list(folder))
          : undefined;
      const relative = name ? posix.relative(posix.dirname(from), posix.join(folder, name)) : "";
      return {
        problem: `link ${raw} leads to no file`,
        ...(name
          ? { hint: `did you mean ${relative.startsWith(".") ? relative : `./${relative}`}?` }
          : {}),
      };
    }
    return { url: source.address(file, image && entry === "file" ? "image" : entry, hash) };
  };

  /** `firstLine` is where `text` starts in its file, so each problem names the file's own line. */
  return (text: string, from: string, firstLine: number, problems: Problem[]): string => {
    let lineAt = firstLine;
    return blocksOf(text)
      .map(({ code, lines }) => {
        const start = lineAt;
        lineAt += lines.length;
        const prose = lines.join("\n");
        if (code) return prose;
        // Inline code spans become placeholders, so no link inside them is touched.
        const spans: string[] = [];
        const masked = prose.replace(
          /(`+)[^`]*?\1/g,
          (span) => `${MARK}${String(spans.push(span) - 1)}${MARK}`,
        );
        const lineOf = (offset: number) =>
          start + (masked.slice(0, offset).match(/\n/g)?.length ?? 0);
        const at = (raw: string, image: boolean, offset: number) => {
          const target = resolve(raw, from, image);
          if ("url" in target) return target.url;
          problems.push({
            file: from,
            line: lineOf(offset),
            message: target.problem,
            ...(target.hint ? { hint: target.hint } : {}),
          });
          return raw;
        };
        const links = (part: string, shift: number): string =>
          part
            .replace(
              MARKDOWN_LINK,
              (whole, bang: string, label: string, raw: string, title: string, offset: number) => {
                const inner = bang ? label : links(label, shift + offset + 1);
                const url = at(raw, bang === "!", shift + offset + whole.indexOf("]("));
                return `${bang}[${inner}](${url}${title})`;
              },
            )
            .replace(HTML_LINK, (_, attribute: string, raw: string, offset: number) => {
              return `${attribute}="${at(raw, attribute === "src", shift + offset)}"`;
            })
            .replace(DEFINITION, (_, before: string, raw: string, offset: number) => {
              return `${before}${at(raw, false, shift + offset)}`;
            });
        return links(masked, 0).replace(
          new RegExp(`${MARK}(\\d+)${MARK}`, "g"),
          (_, i: string) => spans[Number(i)] ?? "",
        );
      })
      .join("\n");
  };
};

/** `how-to` before `how-to-ci`, each kind of page in the order a reader needs them. */
const PAGE_ORDER = [
  /^tutorial$/,
  /^how-to$/,
  /^how-to-/,
  /^reference$/,
  /^reference-/,
  /^explanation$/,
];
const rank = (name: string) => {
  const found = PAGE_ORDER.findIndex((pattern) => pattern.test(name));
  return found === -1 ? PAGE_ORDER.length : found;
};
const byReadingOrder = (a: DocPage, b: DocPage) => {
  const nameA = posix.basename(a.out, ".md");
  const nameB = posix.basename(b.out, ".md");
  return rank(nameA) - rank(nameB) || nameA.localeCompare(nameB);
};

const sidebarOf = (pages: readonly DocPage[], labels: ReadonlyMap<string, string>) => {
  const groups = [...new Set(pages.flatMap(({ group }) => (group ? [group] : [])))];
  const link = (page: DocPage): SidebarLink => ({
    label: labels.get(page.out) ?? page.out,
    slug: slugOf(page.out),
  });
  return groups.map((group): SidebarGroup => {
    const mine = pages.filter((page) => page.group === group);
    const overview = mine.filter(({ kind }) => kind === "overview");
    const docs = mine.filter(({ kind }) => kind === "page");
    const top = docs.filter(({ out }) => out.split("/").length === 2);
    const folders = [
      ...new Set(docs.filter((p) => !top.includes(p)).map((p) => p.out.split("/")[1] ?? "")),
    ];
    const nested = folders.map((folder): SidebarGroup => {
      const inside = docs.filter(({ out }) => out.split("/")[1] === folder);
      const index = inside.filter(({ out }) => out.endsWith("/index.md"));
      const rest = inside
        .filter((p) => !index.includes(p))
        .sort((a, b) => a.out.localeCompare(b.out));
      return {
        label: (folder[0]?.toUpperCase() ?? "") + folder.slice(1),
        items: [...index, ...rest].map(link),
      };
    });
    const plugins = mine.filter(({ kind }) => kind === "plugin").map(link);
    return {
      label: group,
      items: [
        ...overview.map((page) => ({ ...link(page), label: "Overview" })),
        ...[...top].sort(byReadingOrder).map(link),
        ...nested,
        ...(plugins.length > 0 ? [{ label: "Plugins", items: plugins }] : []),
      ],
    };
  });
};

const yamlString = (value: string) => JSON.stringify(value);

/** `kit/how-to.md` of version `v0.3` is served at `kit/v0.3/how-to.md`. */
const versioned = ({ out, group = "" }: DocPage, { name }: Version) =>
  `${group}/${name}/${out.slice(group.length + 1)}`;

/** Every page of the docs, ready for Starlight, with what stops any of them. */
export const importDocs = ({ source, base = "", only, version }: ImportOptions): Imported => {
  const prefix = base.replace(/\/+$/, "");
  const problems: Problem[] = [];
  const wanted = only ? new Set(only) : undefined;
  if (wanted) {
    const known = source.groups();
    for (const name of wanted) {
      if (known.includes(name)) continue;
      const hint = nearest(name, known);
      problems.push({
        file: "--only",
        message: `${source.name} has no docs named ${name}`,
        ...(hint ? { hint: `did you mean ${hint}?` } : {}),
      });
    }
  }
  const all = source
    .pages(wanted)
    .filter(({ kind }) => !version || kind !== "home")
    .map((page) => (version && page.group ? { ...page, out: versioned(page, version) } : page));
  const outOf = new Map(all.map(({ file, out }) => [file, out]));
  const rewrite = rewriter(source, prefix, outOf);
  const pages = new Map<string, string>();
  const labels = new Map<string, string>();

  for (const page of all) {
    const lines = source.read(page.file).split("\n");
    const headingAt = lines.findIndex((line) => line.startsWith("# "));
    if (headingAt === -1) {
      problems.push({
        file: page.file,
        line: 1,
        message: "no main heading (# Title) at the top",
        hint: "add one: it becomes the page title",
      });
      continue;
    }
    const title = plain((lines[headingAt] ?? "").slice(2));
    const after = lines.slice(headingAt + 1);
    const description = descriptionOf(after);
    // The lines above the title are the host's own navigation: the site draws its own.
    const text = rewrite(after.join("\n"), page.file, headingAt + 2, problems).replace(/^\n+/, "");
    const frontmatter = [
      "---",
      `title: ${yamlString(title)}`,
      ...(description ? [`description: ${yamlString(description)}`] : []),
      // An older version is read, not edited, and search finds only the latest.
      // Starlight would turn `v0.3` into `v03`: the slug keeps the folder as written.
      ...(version
        ? [
            `slug: ${yamlString(slugOf(page.out))}`,
            "editUrl: false",
            "pagefind: false",
            ...(version.banner ? ["banner:", `  content: ${yamlString(version.banner)}`] : []),
          ]
        : [`editUrl: ${yamlString(source.editAddress(page.file))}`]),
      "---",
      "",
    ];
    pages.set(page.out, `${frontmatter.join("\n")}${text}`);
    const groupSuffix = page.group ? new RegExp(`\\s*:\\s*${page.group}$`) : undefined;
    labels.set(page.out, groupSuffix ? title.replace(groupSuffix, "") : title);
  }

  const changelogs = new Map<string, string>();
  for (const group of new Set(all.flatMap(({ group }) => (group ? [group] : [])))) {
    const file = source.changelog?.(group);
    if (file && source.entry(file) === "file") changelogs.set(group, file);
  }

  return {
    pages,
    sidebar: sidebarOf(
      all.filter(({ out }) => pages.has(out)),
      labels,
    ),
    changelogs,
    problems,
  };
};

/** One problem as the terminal shows it: the place, what is wrong, then the fix. */
export const formatProblem = ({ file, line, message, hint }: Problem) =>
  `${file}${line === undefined ? "" : `:${String(line)}`}  ${message}${hint ? `\n  ${hint}` : ""}`;
