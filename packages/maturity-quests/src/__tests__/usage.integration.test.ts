import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import { usedByOtherRepos } from "../used-by-other-repos.quest";
import { usedEveryDay } from "../used-every-day.quest";

const NPM = "https://api.npmjs.org/downloads/range/2026-11-08:2026-12-07";
const subject = sampleSubject({ id: "shiplane", names: ["shiplane", "@shiplane/npm"] });
const daily = (...counts: number[]) =>
  fakeContext({
    fetch: { [`${NPM}/shiplane`]: { downloads: counts.map((downloads) => ({ downloads })) } },
  });

describe("Used every day, read from the npm daily downloads API", () => {
  it("given a typical day over the bar, then it is met, counting the family's lead only", async () => {
    expect(await usedEveryDay().check(subject, daily(30, 25, 40, 1400, 22))).toEqual({
      met: true,
      evidence: "30 downloads on a typical day, last 30 days",
    });
  });

  it("given release-day spikes over quiet days, then the spikes do not count", async () => {
    expect(await usedEveryDay().check(subject, daily(0, 3, 851, 4, 2, 300, 5))).toEqual({
      met: false,
      evidence: "4 downloads on a typical day, last 30 days; needs 20",
    });
  });

  it("given a package npm does not know, then it is not on npm", async () => {
    expect(await usedEveryDay().check(sampleSubject(), daily(50))).toEqual({
      met: false,
      evidence: "not on npm",
    });
  });
});

const SEARCH = "https://api.github.com/search/code";
const file = (repo: string) => `https://api.github.com/repos/${repo}/contents/package.json`;
const hit = (repo: string, isPrivate = false) => ({
  url: file(repo),
  repository: { full_name: repo, private: isPrivate, owner: { login: repo.split("/")[0] } },
});
const manifest = (json: object) => ({
  content: Buffer.from(JSON.stringify(json)).toString("base64"),
});
const github = (hits: ReturnType<typeof hit>[], files: Record<string, object>) =>
  fakeContext({
    env: { GITHUB_TOKEN: "token" },
    fetch: {
      [SEARCH]: { items: hits },
      ...Object.fromEntries(
        Object.entries(files).map(([repo, json]) => [file(repo), manifest(json)]),
      ),
    },
  });

describe("Used by other repos, read from GitHub code search", () => {
  it("given 2 outside public repos that depend on it, then it is met and names them", async () => {
    const context = github([hit("alice/app"), hit("bob/site")], {
      "alice/app": { dependencies: { shiplane: "^0.5.0" } },
      "bob/site": { devDependencies: { shiplane: "^0.5.0" } },
    });

    expect(await usedByOtherRepos().check(subject, context)).toEqual({
      met: true,
      evidence: "2 public repos use it: alice/app, bob/site",
    });
  });

  it("given the maintainer's repos, private repos and look-alike names, then none count", async () => {
    const context = github(
      [hit("me/tool"), hit("my-org/app"), hit("carol/secret", true), hit("dave/shiplane")],
      {
        "me/tool": { dependencies: { shiplane: "^0.5.0" } },
        "my-org/app": { dependencies: { shiplane: "^0.5.0" } },
        "carol/secret": { dependencies: { shiplane: "^0.5.0" } },
        "dave/shiplane": { name: "shiplane" },
      },
    );

    expect(await usedByOtherRepos({ owners: ["Me", "my-org"] }).check(subject, context)).toEqual({
      met: false,
      evidence: "0 of 2 public repos use it",
    });
  });

  it("given no token, then it throws so the last answer is kept", async () => {
    await expect(usedByOtherRepos().check(subject, fakeContext())).rejects.toThrow(
      "GitHub code search needs GITHUB_TOKEN",
    );
  });
});

questContract("usedEveryDay", () => usedEveryDay(), { subject, context: daily(1, 2, 3) });
questContract("usedByOtherRepos", () => usedByOtherRepos(), {
  subject,
  context: github([], {}),
});
