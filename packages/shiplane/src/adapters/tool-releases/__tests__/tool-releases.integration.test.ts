import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { webToolReleases } from "../tool-releases.adapter";

// A Fake fetch answers instead of the npm registry and GitHub; the cache is a temporary folder.

const DAY_MS = 24 * 60 * 60 * 1000;
let dir: string | undefined;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

const feed = (answers: Record<string, unknown>) => {
  const asked: string[] = [];
  const fetch = (url: string | URL | Request) => {
    asked.push(String(url));
    const body = answers[String(url)];
    if (body === undefined) return Promise.reject(new TypeError("fetch failed"));
    if (body === "hang") return new Promise<Response>(() => {});
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  };
  return { asked, fetch: fetch as typeof globalThis.fetch };
};

const releasesWith = (fetch: typeof globalThis.fetch, now = () => 1_000_000) => {
  dir = mkdtempSync(path.join(tmpdir(), "tool-releases-"));
  const cacheFile = path.join(dir, "shiplane", "tool-releases.json");
  return { releases: webToolReleases({ fetch, cacheFile, now, timeoutMs: 50 }), cacheFile };
};

const NPM = "https://registry.npmjs.org/@acme%2Fcli/latest";
const GITHUB = "https://api.github.com/repos/acme/cli/releases/latest";

describe("Feature: the newest release of a tool, from where it is published", () => {
  it("given a package on the npm registry, when its newest release is asked, then its latest version is returned", async () => {
    const { releases } = releasesWith(feed({ [NPM]: { version: "4.2.0" } }).fetch);

    expect(await releases.latest({ npm: "@acme/cli" })).toBe("4.2.0");
  });

  it("given a tool released on GitHub, when its newest release is asked, then its tag is returned without the v", async () => {
    const { releases } = releasesWith(feed({ [GITHUB]: { tag_name: "v0.3.45" } }).fetch);

    expect(await releases.latest({ github: "acme/cli" })).toBe("0.3.45");
  });

  it("given no network, when the newest release is asked, then it is unknown", async () => {
    const { releases } = releasesWith(feed({}).fetch);

    expect(await releases.latest({ npm: "@acme/cli" })).toBeNull();
  });

  it("given a registry that does not answer in time, when the newest release is asked, then it is unknown", async () => {
    const { releases } = releasesWith(feed({ [NPM]: "hang" }).fetch);

    expect(await releases.latest({ npm: "@acme/cli" })).toBeNull();
  });

  it("given a release looked up today, when it is asked again, then the cache answers without the network", async () => {
    const network = feed({ [NPM]: { version: "4.2.0" } });
    const { releases, cacheFile } = releasesWith(network.fetch);
    await releases.latest({ npm: "@acme/cli" });

    expect(await releases.latest({ npm: "@acme/cli" })).toBe("4.2.0");
    expect(network.asked).toHaveLength(1);
    expect(JSON.parse(readFileSync(cacheFile, "utf8"))).toEqual({
      "npm:@acme/cli": { version: "4.2.0", at: 1_000_000 },
    });
  });

  it("given a release looked up over a day ago, when it is asked again, then it is looked up again", async () => {
    const network = feed({ [NPM]: { version: "4.2.0" } });
    let now = 1_000_000;
    const { releases } = releasesWith(network.fetch, () => now);
    await releases.latest({ npm: "@acme/cli" });
    now += DAY_MS + 1;

    await releases.latest({ npm: "@acme/cli" });

    expect(network.asked).toHaveLength(2);
  });
});
