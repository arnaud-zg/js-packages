import { describe, expect, it } from "vitest";

import type { StatusPlan } from "../changes";
import { SAMPLE_UNITS } from "../../testing/sample";
import { appBumps } from "../changes";
import {
  firstOverlap,
  mergeChoices,
  nextStep,
  releaseBranchName,
  releaseCommitBody,
  releasePrBody,
  releaseTitle,
  waitKey,
} from "../releasePr";

// The four changesets that came with #1676, #1677, #1680 and #1681.
const LAST_WEEK: StatusPlan = {
  changesets: [
    {
      id: "android-builds-again",
      summary: "The Android app builds again.",
      releases: [
        { name: "@acme/expo", type: "patch" },
        { name: "react-native-smart-crop", type: "patch" },
      ],
    },
    {
      id: "apple-vision-cut-out",
      summary: "An iPhone on iOS 17 cuts the plant out, with Apple Vision.",
      releases: [
        { name: "@acme/expo", type: "minor" },
        { name: "react-native-subject-finder", type: "minor" },
      ],
    },
    {
      id: "plant-not-in-catalog",
      summary: "A plant not in the catalog yet never blocks its page.",
      releases: [
        { name: "@acme/api", type: "patch" },
        { name: "@acme/plant-contracts", type: "patch" },
      ],
    },
  ],
  releases: [
    {
      name: "@acme/expo",
      type: "minor",
      oldVersion: "0.1.114",
      newVersion: "0.2.0",
      changesets: ["android-builds-again", "apple-vision-cut-out"],
    },
    {
      name: "@acme/api",
      type: "patch",
      oldVersion: "0.0.1",
      newVersion: "0.0.2",
      changesets: ["plant-not-in-catalog"],
    },
    {
      name: "@acme/admin",
      type: "patch",
      oldVersion: "0.1.0",
      newVersion: "0.1.1",
      changesets: [],
    },
    {
      name: "@acme/plant-contracts",
      type: "patch",
      oldVersion: "0.1.0",
      newVersion: "0.1.1",
      changesets: ["plant-not-in-catalog"],
    },
    {
      name: "react-native-smart-crop",
      type: "patch",
      oldVersion: "0.1.0",
      newVersion: "0.1.1",
      changesets: ["android-builds-again"],
    },
  ],
};

const WORKSPACE_DEPENDENCIES = {
  "@acme/admin": ["@acme/plant-contracts", "@acme/ui"],
  "@acme/api": ["@acme/plant-contracts"],
  "@acme/expo": ["@acme/app", "react-native-smart-crop"],
};

const bumps = appBumps(LAST_WEEK, WORKSPACE_DEPENDENCIES, SAMPLE_UNITS);

describe("the next step", () => {
  const pr = { number: 1701, url: "https://host.test/acme/app/pull/1701" };

  it("given an open release pull request, when resumed, then it waits for the merge", () => {
    expect(nextStep({ pending: 0, releasePrs: [pr], untagged: 0 })).toEqual({
      step: "wait-merge",
      prs: [pr],
    });
  });

  it("given changesets pending and no release pull request, when run, then it opens one", () => {
    expect(nextStep({ pending: 4, releasePrs: [], untagged: 0 })).toEqual({
      step: "release-pr",
    });
  });

  it("given a merged release not tagged yet and new changesets, when run, then it finishes that release first", () => {
    expect(nextStep({ pending: 2, releasePrs: [], untagged: 3 })).toEqual({
      step: "ship",
    });
  });

  it("given nothing pending, when run, then it goes on to ship what main has", () => {
    expect(nextStep({ pending: 0, releasePrs: [], untagged: 0 })).toEqual({
      step: "ship",
    });
  });
});

describe("the release pull request", () => {
  it("given a Monday 09:13 release, when named, then its branch carries the time", () => {
    expect(releaseBranchName(new Date(2026, 9, 12, 9, 13))).toBe(
      "shiplane/release-2026-10-12-0913",
    );
  });

  const landing = (notes: string[]) => [
    { app: "landing" as const, from: "0.1.0", to: "0.1.1", notes, movedWith: [] },
  ];

  it("given three apps moving, when titled, then the title names each version", () => {
    expect(releaseTitle(bumps)).toBe("chore(release): expo 0.2.0, api 0.0.2, admin 0.1.1");
  });

  it("given one app with one change, when titled, then the title is that app releasing its version", () => {
    expect(
      releaseTitle(landing(["Characters beside their words look at them, the mascot first."])),
    ).toBe("chore(landing): release v0.1.1");
  });

  it("given one app with twelve changes, when titled, then the title stays the same short line", () => {
    expect(
      releaseTitle(landing(Array.from({ length: 12 }, (_, index) => `Change ${index}.`))),
    ).toBe("chore(landing): release v0.1.1");
  });

  it("given three apps moving, when committed, then the body is one line per unit, old to new, and no changelog", () => {
    expect(releaseCommitBody(bumps)).toBe(
      ["expo 0.1.114 -> 0.2.0", "api 0.0.1 -> 0.0.2", "admin 0.1.0 -> 0.1.1"].join("\n"),
    );
  });

  it("given 27 units moving, when titled, then the title stays under 100 characters, the units that deploy first, then a count", () => {
    const fleet = [
      ...["ui", "utils", "config"].flatMap((name) =>
        Array.from({ length: 8 }, (_, index) => ({
          app: `${name}-${index}`,
          from: "1.0.0",
          to: "1.1.0",
          notes: [],
          movedWith: [],
        })),
      ),
      ...["web", "api", "mobile"].map((app) => ({
        app,
        from: "2.0.0",
        to: "2.1.0",
        notes: [],
        movedWith: [],
      })),
    ];
    const releaseOnly = (app: string) => !["web", "api", "mobile"].includes(app);

    const title = releaseTitle(fleet, releaseOnly);

    expect(`${title} (#12345)`.length).toBeLessThanOrEqual(100);
    expect(title).toBe("chore(release): web 2.1.0, api 2.1.0, mobile 2.1.0 with 24 packages");
  });

  const unit = (app: string, to: string) => ({ app, from: "0.1.0", to, notes: [], movedWith: [] });
  const isPackage = (app: string) =>
    ["ui", "utils", "config"].includes(app) || app.startsWith("pkg-");

  it.each([
    ["one app", [unit("api", "1.4.0")], "chore(release): api 1.4.0"],
    [
      "apps only",
      [unit("web", "2.1.0"), unit("api", "1.4.0")],
      "chore(release): web 2.1.0, api 1.4.0",
    ],
    ["one package", [unit("ui", "1.2.0")], "chore(release): ui 1.2.0"],
    [
      "packages only",
      [unit("ui", "1.2.0"), unit("utils", "1.0.1"), unit("config", "3.0.0")],
      "chore(release): 3 packages",
    ],
    [
      "an app and one package",
      [unit("api", "1.4.0"), unit("ui", "1.2.0")],
      "chore(release): api 1.4.0 with 1 package",
    ],
    [
      "more apps than a header holds",
      [
        ...Array.from({ length: 9 }, (_, index) => unit(`storefront-region-${index}`, "10.20.30")),
        ...Array.from({ length: 24 }, (_, index) => unit(`pkg-${index}`, "1.0.0")),
      ],
      "chore(release): 9 apps and 24 packages",
    ],
  ])("given %s, when titled, then the title reads as a person would say it", (_, units, title) => {
    expect(releaseTitle(units, isPackage)).toBe(title);
  });

  it("given only internal packages moving, when titled, then the title says so", () => {
    expect(releaseTitle([])).toBe("chore(release): package changelogs");
  });

  it("given a preview build, when described, then the body says what ships on merge and what each app's users get", () => {
    const body = releasePrBody(
      bumps,
      // What each module says on merge: the mobile app builds, a web app deploys.
      ({ app, movedWith }) =>
        app === "expo"
          ? "Build iOS and Android, submitted when done"
          : `Deploy preview${movedWith.length > 0 ? ` (moved with ${movedWith.join(", ")})` : ""}`,
      "to preview",
    );

    expect(body).toContain(
      "| expo  | 0.1.114 → 0.2.0 | Build iOS and Android, submitted when done |",
    );
    expect(body).toContain(
      "| admin | 0.1.0 → 0.1.1   | Deploy preview (moved with @acme/plant-contracts) |",
    );
    expect(body).toContain("- An iPhone on iOS 17 cuts the plant out, with Apple Vision.");
  });

  it("given a release-only unit, when described, then it sits in a collapsed list and its notes are left to its changelog", () => {
    const body = releasePrBody(
      bumps,
      () => "Deploy preview",
      "to preview",
      (app) => app === "api",
    );

    expect(body).not.toMatch(/^\| api /m);
    expect(body).toContain("<summary>1 release-only unit</summary>");
    expect(body).toContain("- api 0.0.1 → 0.0.2");
    expect(body).not.toContain("A plant not in the catalog yet never blocks its page.");
    expect(body).toContain("<summary>expo 0.2.0</summary>");
  });
});

describe("merging the release PR from the terminal", () => {
  it("given squash only, as this repository allows, when merging, then Squash and merge is the one choice, preselected", () => {
    expect(mergeChoices({ allowed: ["--squash"], preselected: "--squash" })).toEqual({
      choices: [
        { value: "--squash", label: "Squash and merge", hint: "the commits combined into one" },
      ],
      initial: "--squash",
    });
  });

  it("given every method allowed and rebase preselected on the PR page, when merging, then they are listed in the host's order with rebase preselected", () => {
    const { choices, initial } = mergeChoices({
      allowed: ["--squash", "--rebase", "--merge"],
      preselected: "--rebase",
    });

    expect(choices.map(({ label }) => label)).toEqual([
      "Create a merge commit",
      "Squash and merge",
      "Rebase and merge",
    ]);
    expect(initial).toBe("--rebase");
  });

  it("given the PR page preselects a method the repository no longer allows, when merging, then the first allowed one is preselected", () => {
    expect(
      mergeChoices({ allowed: ["--squash", "--rebase"], preselected: "--merge" }).initial,
    ).toBe("--squash");
  });

  it("given no merge method allowed, when merging, then there is nothing to offer", () => {
    expect(mergeChoices({ allowed: [], preselected: null }).choices).toEqual([]);
  });

  it("given d, m or o while waiting, when pressed, then it shows the diff, merges or opens the host", () => {
    expect([waitKey("d"), waitKey("m"), waitKey("o")]).toEqual(["diff", "merge", "open"]);
  });

  it("given any other key while waiting, when pressed, then nothing happens", () => {
    expect([waitKey("x"), waitKey(undefined)]).toEqual([null, null]);
  });
});

describe("release PRs of one run never bump the same unit", () => {
  it("given the expo PR and the api PR both bumping app, when the run checks them, then it names those two to merge into one", () => {
    expect(
      firstOverlap([["expo", "app"], ["api", "admin", "app", "es-core"], ["stay-fast"]]),
    ).toEqual([0, 1]);
  });

  it("given PRs that bump different units, when the run checks them, then none overlap", () => {
    expect(firstOverlap([["expo", "app"], ["api"], ["stay-fast"]])).toBeNull();
  });
});
