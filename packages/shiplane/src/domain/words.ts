/** `1 version`, `3 versions`. */
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How long ago, in the largest unit that fits: `2 min ago`, `3h ago`, `5d ago`. */
export const ago = (then: Date, now: Date) => {
  const minutes = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
};

/** A size as npm shows one: `812 B`, `22.4 kB`, `1.5 MB`. */
export const size = (bytes: number) =>
  bytes < 1_000
    ? `${bytes} B`
    : bytes < 1_000_000
      ? `${(bytes / 1_000).toFixed(1)} kB`
      : `${(bytes / 1_000_000).toFixed(1)} MB`;

/**
 * What a run ships, short enough for one line: one `name@version` as it is; several as
 * `9 packages · 0.6.0-rc.9` when they share a version, else `9 packages`.
 */
export const runLabel = (names: readonly string[], noun: string) => {
  const [first] = names;
  if (names.length === 1 && first !== undefined) return first;
  const versions = new Set(names.map((name) => (name.includes("@") ? name.split("@").at(-1) : "")));
  const [version] = versions;
  return versions.size === 1 && version
    ? `${plural(names.length, noun)} · ${version}`
    : plural(names.length, noun);
};
