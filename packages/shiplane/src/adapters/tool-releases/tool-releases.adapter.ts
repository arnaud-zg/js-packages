import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

import type { ToolReleases, ToolSource } from "../../ports/tool-releases.port";

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 2_000;

const Cache = z.record(z.string(), z.object({ version: z.string(), at: z.number() }));
type Cache = z.infer<typeof Cache>;

const Published = z.union([
  z.object({ version: z.string() }).transform(({ version }) => version),
  z.object({ tag_name: z.string() }).transform(({ tag_name: tag }) => tag.replace(/^v/, "")),
]);

/** The user cache folder of this platform, where a day of lookups is kept. */
export const userCacheFile = (
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
) => {
  const home = homedir();
  const byPlatform: Partial<Record<NodeJS.Platform, string>> = {
    darwin: path.join(home, "Library", "Caches"),
    win32: env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
  };
  const dir = env.XDG_CACHE_HOME ?? byPlatform[platform] ?? path.join(home, ".cache");
  return path.join(dir, "shiplane", "tool-releases.json");
};

const keyOf = (source: ToolSource) => ("npm" in source ? `npm:${source.npm}` : `url:${source.url}`);

// The publisher's own listing: the npm registry's latest tag, or the page the adapter names.
const urlOf = (source: ToolSource) =>
  "npm" in source
    ? `https://registry.npmjs.org/${source.npm.replace("/", "%2F")}/latest`
    : source.url;

const readCache = (file: string): Cache => {
  try {
    return Cache.catch({}).parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return {};
  }
};

const writeCache = (file: string, cache: Cache) => {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(cache));
  } catch {
    // A cache that cannot be written only means the next run asks again.
  }
};

/**
 * The newest releases from the npm registry or a release page, each answer kept a day in the user cache.
 * A lookup that fails or takes over `timeoutMs` is null: it never holds a release up.
 */
export const webToolReleases = ({
  fetch = globalThis.fetch,
  cacheFile = userCacheFile(),
  now = Date.now,
  timeoutMs = TIMEOUT_MS,
}: {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  cacheFile?: string;
  now?: () => number;
  timeoutMs?: number;
} = {}): ToolReleases => {
  const ask = async (source: ToolSource) => {
    const response = await fetch(urlOf(source), {
      headers: { accept: "application/json", "user-agent": "shiplane" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    return Published.safeParse(await response.json()).data ?? null;
  };
  const inTime = (source: ToolSource) =>
    Promise.race([
      ask(source),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs).unref()),
    ]).catch(() => null);
  return {
    latest: async (source) => {
      const key = keyOf(source);
      const cached = readCache(cacheFile)[key];
      if (cached && now() - cached.at < DAY_MS) return cached.version;
      const version = await inTime(source);
      if (version !== null) {
        writeCache(cacheFile, { ...readCache(cacheFile), [key]: { version, at: now() } });
      }
      return version;
    },
  };
};
