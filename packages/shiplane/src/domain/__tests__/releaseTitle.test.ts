import { describe, expect, it } from "vitest";

import type { AppBump } from "../changes";
import { mainBumps, releaseTitle, titleFits } from "../releasePr";
import { cameWithRelease } from "../tags";

const bump = (app: string, to = "0.1.0"): AppBump => ({
  app,
  from: "0.0.0",
  to,
  notes: [],
  movedWith: [],
});
const RELEASE_ONLY = new Set<string>();
const app = (name: string, to?: string) => bump(name, to);
const pkg = (name: string, to?: string) => {
  RELEASE_ONLY.add(name);
  return bump(name, to);
};
const releaseOnly = (name: string) => RELEASE_ONLY.has(name);
const packages = (count: number) =>
  Array.from({ length: count }, (_, index) => pkg(`pkg-${index}`, "1.1.0"));

// Every case: the one release PR's title.
const CASES: [string, AppBump[], string][] = [
  ["nothing moves", [], "chore(release): package changelogs"],
  ["one app", [app("api", "0.0.4")], "chore(release): api 0.0.4"],
  ["one package", [pkg("ui", "1.2.0")], "chore(release): ui 1.2.0"],
  ["two apps", [app("web", "2.1.0"), app("api", "1.4.0")], "chore(release): web 2.1.0, api 1.4.0"],
  [
    "more packages than a header holds",
    packages(24),
    "chore(release): pkg-0 1.1.0, pkg-1 1.1.0, pkg-2 1.1.0 and 21 more",
  ],
  [
    "long names, some left out",
    ["", "-changesets", "-charts", "-badge"].map((end) => app(`maturity-score${end}`, "0.2.0")),
    "chore(release): maturity-score 0.2.0, maturity-score-changesets 0.2.0 and 2 more",
  ],
  ["a name no header holds", [app("a".repeat(90), "1.0.0")], "chore(release): 1 unit"],
  [
    "three apps and 24 packages",
    [...packages(24), app("web", "2.1.0"), app("api", "1.4.0"), app("mobile", "3.0.0")],
    "chore(release): web 2.1.0, api 1.4.0, mobile 3.0.0 with 24 packages",
  ],
  [
    "a prerelease app",
    [app("web", "1.0.0-beta.12"), pkg("ui")],
    "chore(release): web 1.0.0-beta.12 with 1 package",
  ],
  [
    "more apps than a header holds",
    [
      ...["admin", "landing", "docs", "storefront", "checkout", "billing", "notifications"].map(
        (name) => app(`${name}-service`, "10.20.30"),
      ),
      app("design-system-playground", "0.3.0"),
      app("web", "2.1.0"),
      ...packages(24),
    ],
    "chore(release): admin-service 10.20.30, landing-service 10.20.30 and 31 more",
  ],
];

describe("the release PR title, from best case to worst", () => {
  it.each(CASES)("given %s, when titled, then it reads %s", (_, bumps, title) => {
    expect(releaseTitle(bumps, releaseOnly)).toBe(title);
  });

  it.each(CASES)(
    "given %s, when squash merged as #12345, then the header stays within commitlint's 100",
    (_, bumps) => {
      expect(titleFits(releaseTitle(bumps, releaseOnly))).toBe(true);
    },
  );

  it.each(CASES)(
    "given %s, when the PR merges, then every unit its manifests moved is tagged on its commit",
    (_, bumps) => {
      const commit = { sha: "9a1b2c3", subject: `${releaseTitle(bumps, releaseOnly)} (#12345)` };
      bumps.forEach(({ app: name, to }) => {
        expect(cameWithRelease({ app: name, version: to, commit, moved: true })).toBe(true);
      });
    },
  );
});

describe("the main package of a fixed group", () => {
  const titled = (names: string[], fixed: string[][]) =>
    releaseTitle(
      mainBumps(
        names.map((name) => app(name)),
        fixed,
        (name) => name,
      ),
    );

  it.each([
    ["a scope named after it", ["score", "@score/charts", "@score/badge"], "score 0.1.0"],
    ["names that start with its own", ["kit-cli", "kit", "kit-vue"], "kit 0.1.0"],
    ["no main package", ["cli", "plugin"], "cli 0.1.0, plugin 0.1.0"],
  ])("given %s, when the group is titled, then it reads %s", (_, group, expected) => {
    expect(titled(group, [group])).toBe(`chore(release): ${expected}`);
  });

  it("given a main package that does not move, when titled, then the moving members are named", () => {
    expect(titled(["kit-cli"], [["kit", "kit-cli"]])).toBe("chore(release): kit-cli 0.1.0");
  });

  it("given another package beside the group, when titled, then both are named", () => {
    expect(titled(["kit", "kit-cli", "site"], [["kit", "kit-cli"]])).toBe(
      "chore(release): kit 0.1.0, site 0.1.0",
    );
  });
});

describe("release subjects written before tagging read the manifests", () => {
  it("given a family title, when an outsider, a near name or another version is checked, then it is not tagged", () => {
    const commit = {
      sha: "9a1b2c3",
      subject:
        "chore(release): shiplane and 7 plugins v0.1.0, landing v1.2.0 and expo v2.1.0 (#27)",
    };

    expect(cameWithRelease({ app: "admin", version: "0.1.0", commit })).toBe(false);
    expect(cameWithRelease({ app: "shiplane-npm", version: "0.2.0", commit })).toBe(false);
    expect(cameWithRelease({ app: "shiplanex", version: "0.1.0", commit })).toBe(false);
    expect(cameWithRelease({ app: "shiplane", version: "0.2.0", commit })).toBe(false);
    expect(cameWithRelease({ app: "landing", version: "1.2.0", commit })).toBe(true);
  });

  it("given an app named inside another's name, when a release names only the other, then it is not tagged there", () => {
    const commit = {
      sha: "9a1b2c3",
      subject: "chore(release): shiplane-api v0.1.0 and expo v2.1.0 (#30)",
    };

    expect(cameWithRelease({ app: "api", version: "0.1.0", commit })).toBe(false);
    expect(cameWithRelease({ app: "shiplane-api", version: "0.1.0", commit })).toBe(true);
  });

  it("given a revert of a family's release, when a member is checked, then it is not tagged there", () => {
    const commit = { sha: "9a1b2c3", subject: 'Revert "chore(web): release v2.1.0" (#32)' };

    expect(cameWithRelease({ app: "web-api", version: "1.1.0", commit })).toBe(false);
  });
});
