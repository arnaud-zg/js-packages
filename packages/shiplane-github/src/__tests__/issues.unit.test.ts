import { describe, expect, it } from "vitest";

import type { CommentTemplate, Release } from "../issues";
import {
  pullRequestNumbers,
  relatedIssues,
  releaseComment,
  releaseCommentPresets,
} from "../issues";

const REPO = "acme/app";
const pr = (body: string, closes: { repository: string; number: number }[] = []) => ({
  repository: REPO,
  number: 10,
  body,
  closes,
});

describe("the pull requests a release holds", () => {
  it("given squash-merged commits, when a release finds its PRs, then only a trailing (#n) counts, once each, and the release PR itself is left out", () => {
    expect(
      pullRequestNumbers([
        "feat: plants (#12)",
        "fix: yard (#12)",
        "fix: trailing space (#13)  ",
        "docs: mentions (#14) in the middle",
        "chore: direct push",
        "chore(expo): release v0.4.2 (#15)",
      ]),
    ).toEqual([12, 13]);
  });
});

describe("the issues a pull request relates to", () => {
  it("given a PR without a ticket line, when a release finds its issues, then they are what GitHub says it closes", () => {
    expect(relatedIssues(pr("No template here.", [{ repository: REPO, number: 3 }]))).toEqual([
      { repository: REPO, number: 3 },
    ]);
  });

  it("given a ticket line without spaces, when a release finds its issues, then the ticket's issue counts", () => {
    expect(relatedIssues(pr("<!--Ticket:#21-->"))).toEqual([{ repository: REPO, number: 21 }]);
  });

  it("given a bare issue after some spaces, when a release finds its issues, then it is an issue of the PR's repository", () => {
    expect(relatedIssues(pr("<!-- Ticket:   #1600 -->"))).toEqual([
      { repository: REPO, number: 1600 },
    ]);
  });

  it("given a ticket naming an issue in another repository, when a release finds its issues, then it keeps that repository", () => {
    expect(relatedIssues(pr("<!-- Ticket: other/lib#5 -->"))).toEqual([
      { repository: "other/lib", number: 5 },
    ]);
  });

  it("given the same issue closed and named in the ticket, when a release finds its issues, then it comes back once", () => {
    expect(
      relatedIssues(pr(`<!-- Ticket: ${REPO}#3 -->`, [{ repository: REPO, number: 3 }])),
    ).toEqual([{ repository: REPO, number: 3 }]);
  });

  it("given the same number in two repositories, when a release finds its issues, then both come back", () => {
    expect(
      relatedIssues(pr("<!-- Ticket: other/lib#3 -->", [{ repository: REPO, number: 3 }])),
    ).toEqual([
      { repository: REPO, number: 3 },
      { repository: "other/lib", number: 3 },
    ]);
  });
});

describe("the comment a shipped PR or issue reads", () => {
  it("given an issue whose PR lives in another repository, when it hears of the release, then the PR is named with its repository", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 1 },
        releases: [{ unit: "api", version: "1.0.0", tag: "api@1.0.0" }],
        environment: "production",
        mention: { kind: "pr", refs: [{ repository: "other/lib", number: 9 }] },
      }),
    ).toBe(
      "🚀 Released to **production** in version **1.0.0** (api, PR other/lib#9).\n\n<!-- shiplane-release: api@1.0.0 production -->",
    );
  });

  it("given three units shipped together, when the comment names them, then it reads as a list ending in and", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 1 },
        releases: [
          { unit: "api", version: "1.0.0", tag: "api@1.0.0" },
          { unit: "web", version: "2.0.0", tag: "web@2.0.0" },
          { unit: "expo", version: "3.0.0", tag: "expo@3.0.0" },
        ],
        environment: "preview",
        mention: { kind: "issue", refs: [] },
      }).split("\n")[0],
    ).toBe(
      "🚀 Released to **preview** in versions **1.0.0** (api), **2.0.0** (web) and **3.0.0** (expo).",
    );
  });
});

describe("the standard preset's comment a shipped PR or issue reads", () => {
  const PACKAGE = {
    unit: "expo-native-guard",
    version: "0.2.0",
    tag: "expo-native-guard@0.2.0",
    name: "expo-native-guard",
    page: { label: "npm", url: "https://www.npmjs.com/package/expo-native-guard/v/0.2.0" },
  };
  const NOTES = `https://github.com/${REPO}/releases/tag/expo-native-guard%400.2.0`;
  const MARKER = "<!-- shiplane-release: expo-native-guard@0.2.0 production -->";

  it("given a PR shipped in one npm package, when it hears of the release, then it reads as included, with its release notes and the page its module names", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 198 },
        releases: [PACKAGE],
        environment: "production",
        mention: { kind: "issue", refs: [{ repository: REPO, number: 190 }] },
        template: releaseCommentPresets.standard,
      }),
    ).toBe(
      `🎉 Released in **expo-native-guard 0.2.0** on **production**\n\n[Release notes](${NOTES}) · [npm](https://www.npmjs.com/package/expo-native-guard/v/0.2.0)\n\n${MARKER}`,
    );
  });

  it("given an issue its PR fixed, when it hears of the release, then it reads as shipped by that PR", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 190 },
        releases: [PACKAGE],
        environment: "production",
        mention: { kind: "pr", refs: [{ repository: REPO, number: 198 }] },
        template: releaseCommentPresets.standard,
      }).split("\n")[0],
    ).toBe("✅ Shipped in **expo-native-guard 0.2.0** on **production** by #198");
  });

  it("given a PR shipped in several packages, when it hears of the release, then it names each package with its version", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 430 },
        releases: [
          { unit: "shiplane", version: "0.9.0", tag: "shiplane@0.9.0" },
          {
            unit: "shiplane-github",
            version: "0.6.0",
            tag: "shiplane-github@0.6.0",
            name: "@shiplane/github",
          },
        ],
        environment: "production",
        mention: { kind: "issue", refs: [] },
        template: releaseCommentPresets.standard,
      }).split("\n")[0],
    ).toBe("🎉 Released in **shiplane 0.9.0** and **@shiplane/github 0.6.0** on **production**");
  });

  it("given an app deployed to production, when its PR hears of it, then the environment is named and only its release notes are linked", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 12 },
        releases: [{ unit: "api", version: "1.4.0", tag: "api@1.4.0" }],
        environment: "production",
        mention: { kind: "issue", refs: [] },
        template: releaseCommentPresets.standard,
      }),
    ).toBe(
      `🎉 Released in **api 1.4.0** on **production**\n\n[Release notes](https://github.com/${REPO}/releases/tag/api%401.4.0)\n\n<!-- shiplane-release: api@1.4.0 production -->`,
    );
  });
});

describe("a family of packages released at one version", () => {
  const family = ["shiplane", "shiplane-fly", "shiplane-npm"].map((unit) => ({
    unit,
    version: "0.6.0",
    tag: `${unit}@0.6.0`,
    name: unit.replace("shiplane-", "@shiplane/"),
    page: { label: "npm", url: `https://npm.test/${unit}` },
  }));
  const comment = (template?: CommentTemplate, releases: Release[] = family) =>
    releaseComment({
      about: { repository: REPO, number: 12 },
      releases,
      environment: "production",
      mention: { kind: "issue", refs: [] },
      ...(template ? { template } : {}),
    });

  it("given the standard preset, when its PR hears of the release, then the root names them all, its links show and the others are collapsed", () => {
    expect(comment(releaseCommentPresets.standard).split("\n\n").slice(0, 3)).toEqual([
      "🎉 Released in **shiplane 0.6.0** (+2 more) on **production**",
      `[Release notes](https://github.com/${REPO}/releases/tag/shiplane%400.6.0) · [npm](https://npm.test/shiplane)`,
      '<details><summary>Released with it</summary><a href="https://npm.test/shiplane-fly">@shiplane/fly 0.6.0</a><br><a href="https://npm.test/shiplane-npm">@shiplane/npm 0.6.0</a></details>',
    ]);
  });

  it("given no template, when its PR hears of the release, then the root names them all", () => {
    expect(comment().split("\n")[0]).toBe(
      "🚀 Released to **production** in version **0.6.0** (shiplane and 2 more).",
    );
  });

  it("given the comment names the root alone, when the ship runs again, then every package's tag is still marked as told", () => {
    const text = comment(releaseCommentPresets.compact);

    for (const { tag } of family)
      expect(text).toContain(`<!-- shiplane-release: ${tag} production -->`);
  });

  it("given one of them at another version, when its PR hears of the release, then it is named apart", () => {
    const apart = family.map((release) =>
      release.unit === "shiplane-npm" ? { ...release, version: "0.7.0" } : release,
    );

    expect(comment(releaseCommentPresets.compact, apart).split("\n")[0]).toBe(
      "🎉 Released in **shiplane 0.6.0** (+1 more) and **@shiplane/npm 0.7.0** on **production**",
    );
  });
});

describe("where to open what shipped", () => {
  const site = (unit: string): Release => ({
    unit,
    version: "1.4.0",
    tag: `${unit}@1.4.0`,
    page: { label: "Open", url: `https://${unit}.test` },
  });
  const comment = (releases: Release[], template?: CommentTemplate) =>
    releaseComment({
      about: { repository: REPO, number: 12 },
      releases,
      environment: "production",
      mention: { kind: "issue", refs: [] },
      ...(template ? { template } : {}),
    }).split("\n\n");

  it("given one site and no template, when its PR hears of the release, then the comment links to it", () => {
    expect(comment([site("web")])[1]).toBe("[Open](https://web.test)");
  });

  it.each([undefined, releaseCommentPresets.standard])(
    "given a site and an API, when their PR hears of the release, then each is linked by its name",
    (template) => {
      expect(comment([site("web"), site("api")], template)[1]).toBe(
        "[web](https://web.test) · [api](https://api.test)",
      );
    },
  );
});

describe("a release comment of your own", () => {
  it("given your own template, when a PR hears of the release, then its placeholders are filled and the lines left empty are dropped", () => {
    expect(
      releaseComment({
        about: { repository: REPO, number: 12 },
        releases: [{ unit: "api", version: "1.4.0", tag: "api@1.4.0" }],
        environment: "production",
        mention: { kind: "issue", refs: [] },
        template: { pr: "Out in {versions}{environment}.\n\n{prs}", issue: "Fixed by {prs}." },
      }),
    ).toBe(
      "Out in **api 1.4.0** on **production**.\n\n<!-- shiplane-release: api@1.4.0 production -->",
    );
  });
});
