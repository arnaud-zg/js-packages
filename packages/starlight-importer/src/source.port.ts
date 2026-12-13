/** A Markdown file a source publishes, and where the site serves it. */
export interface DocPage {
  /** Where the source keeps it, such as `docs/kit/how-to.md`. */
  file: string;
  /** Its path in Starlight's content folder, such as `kit/how-to.md`. */
  out: string;
  /** The sidebar group it belongs to, such as `kit`. Unset for the home page. */
  group?: string;
  /** A group's overview leads it, its plugins close it. */
  kind: "home" | "overview" | "page" | "plugin";
}

/** What is at a path of the source. */
export type Entry = "file" | "folder";

/**
 * Where docs come from: the one part that knows the host and the repository's layout. The importer
 * asks it for pages and addresses, and never reads a file itself.
 */
export interface DocSource {
  /** What messages call it, such as `github`. */
  readonly name: string;
  /** The groups it can publish, such as each package with docs. */
  groups(): string[];
  /** Every page of the groups asked for. Unset: every group. */
  pages(only?: ReadonlySet<string>): DocPage[];
  read(file: string): string;
  /** A file, a folder, or nothing at that path. */
  entry(file: string): Entry | undefined;
  /** The names in a folder, so a broken link can name its likely fix. */
  list(folder: string): string[];
  /** The host's address for what is not a page: a source file, a folder or an image. */
  address(file: string, as: Entry | "image", hash: string): string;
  /** Where a reader edits a page on the host. */
  editAddress(file: string): string;
  /** A full host address that points into the source: its path and `#hash`. */
  pathOf(url: string): { file: string; hash: string } | undefined;
  /** Where a group's changelog is, such as `packages/kit/CHANGELOG.md`. Unset or none: it has none. */
  changelog?(group: string): string | undefined;
}

/** What every source takes: the checkout to read, and the version its addresses point at. */
export interface SourceOptions {
  root: string;
  ref?: string;
}

/** What a source package exports as `source`, so `starlight-importer --source <name>` finds it. */
export type SourceFactory = (options: SourceOptions) => DocSource;
