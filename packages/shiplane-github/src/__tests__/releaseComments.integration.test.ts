import type { AfterShipContext, Shipped } from "shiplane/plugin";
import type { HostEvent } from "shiplane/testing";
import { backendService, tagName } from "shiplane/plugin";
import { planShips, serverHostingFake, shipTo, testContext, testUnit } from "shiplane/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CommentTemplate } from "../issues";
import { releaseCommentPresets } from "../issues";
import { releaseComments } from "../release-comments.feature";

const REPO = "acme/app";

const EXPO = testUnit("expo", {
  version: "0.4.2",
  module: "backend-service",
  options: { service: "expo" },
});

const API = testUnit("api", {
  version: "0.0.11",
  module: "backend-service",
  options: { service: "api" },
});

const ticket = (text: string) => `<!-- Ticket: ${text} -->\n\n## What & why\n\nSomething.`;

const setUp = ({
  tagFormat,
  units = [EXPO],
  ...options
}: {
  apps?: string[];
  comment?: CommentTemplate;
  tagFormat?: string;
  units?: ReturnType<typeof testUnit>[];
} = {}) => {
  const tag = (unit: string, version: string) => tagName(unit, version, tagFormat);
  const world = testContext({
    units,
    tagFormat,
    modules: [backendService({ serverHosting: serverHostingFake() })],
    features: ({ codeHost, sourceControl }) => [
      releaseComments({ codeHost, sourceControl, ...options }),
    ],
  });
  world.source.seed({
    tags: {
      [tag("expo", "0.4.0")]: "t40",
      [tag("expo", "0.4.1")]: "t41",
      [tag("expo", "0.4.2")]: "t42",
      [tag("api", "0.0.10")]: "a10",
      [tag("api", "0.0.11")]: "a11",
    },
    commits: {
      [`${tag("expo", "0.4.1")}..${tag("expo", "0.4.2")}`]: [
        {
          subject: "chore(expo): release v0.4.2 (#1920)",
          files: ["apps/expo/package.json", "apps/expo/CHANGELOG.md"],
        },
        { subject: "feat(api): plants load faster (#1914)", files: ["apps/api/src/plants.ts"] },
        { subject: "docs(app): a written rule (#1905)", files: ["docs/live-reads.md"] },
        {
          subject: "fix(release): mobile deploy runs name the version they ship (#1913)",
          files: ["apps/expo/eas.json"],
        },
        {
          subject: "fix(build): iOS preview builds bundle without running out of memory (#1912)",
          files: ["packages/app/src/index.ts"],
        },
        { subject: "fix(app): a typo in the yard (#1915)", files: ["packages/app/src/yard.ts"] },
      ],
      [`${tag("api", "0.0.10")}..${tag("api", "0.0.11")}`]: [
        { subject: "feat(api): plants load faster (#1914)", files: ["apps/api/src/plants.ts"] },
        {
          subject: "fix(build): iOS preview builds bundle without running out of memory (#1912)",
          files: ["packages/app/src/index.ts"],
        },
      ],
    },
  });
  world.versioning.seed({
    dependencies: { "@acme/expo": ["@acme/app"], "@acme/api": ["@acme/app"] },
    folders: { "@acme/expo": "apps/expo", "@acme/app": "packages/app", "@acme/api": "apps/api" },
  });
  world.host.seed({
    pullRequests: {
      1912: {
        repository: REPO,
        number: 1912,
        body: ticket(`${REPO}#1549 (reference only, no "Closes #").`),
        closes: [],
      },
      1913: {
        repository: REPO,
        number: 1913,
        body: ticket("none (reference only). Stacked on #1912."),
        closes: [
          { repository: REPO, number: 1549 },
          { repository: REPO, number: 1550 },
        ],
      },
      1914: { repository: REPO, number: 1914, body: ticket("#1600"), closes: [] },
      1915: { repository: REPO, number: 1915, body: ticket("none"), closes: [] },
      1905: { repository: REPO, number: 1905, body: ticket("#1601"), closes: [] },
    },
  });
  return world;
};

const posted = (events: readonly HostEvent[]) =>
  events.flatMap((event) => (event.type === "comment" ? [event] : []));

const PRS = new Set([`${REPO}#1912`, `${REPO}#1913`, `${REPO}#1915`]);
const onIssues = (events: readonly HostEvent[]) =>
  posted(events).filter(({ issue }) => !PRS.has(issue));
const onPrs = (events: readonly HostEvent[]) =>
  posted(events).filter(({ issue }) => PRS.has(issue));

describe("telling PRs and issues a release shipped them", () => {
  it("given a version's merged PRs, when it ships to preview, then each PR gets one comment naming the environment, the version and its issues", async () => {
    const { context, host, prompter } = setUp();
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(onPrs(host.received)).toEqual([
      {
        type: "comment",
        issue: `${REPO}#1912`,
        body: "🚀 Released to **preview** in version **0.4.2** (expo, issue #1549).\n\n[Open](https://expo.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->",
      },
      {
        type: "comment",
        issue: `${REPO}#1913`,
        body: "🚀 Released to **preview** in version **0.4.2** (expo, issues #1549, #1550).\n\n[Open](https://expo.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->",
      },
      {
        type: "comment",
        issue: `${REPO}#1915`,
        body: "🚀 Released to **preview** in version **0.4.2** (expo).\n\n[Open](https://expo.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->",
      },
    ]);
  });

  it("given the standard preset, when a version ships to preview, then each PR reads as included, named by environment and linked to its release notes", async () => {
    const { context, host, prompter } = setUp({ comment: releaseCommentPresets.standard });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(onPrs(host.received)[0]).toEqual({
      type: "comment",
      issue: `${REPO}#1912`,
      body: `🎉 Released in **expo 0.4.2** on **preview**\n\n[Release notes](https://github.com/${REPO}/releases/tag/expo%400.4.2) · [Open](https://expo.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->`,
    });
    expect(onIssues(host.received)[0]?.body.split("\n")[0]).toBe(
      "✅ Shipped in **expo 0.4.2** on **preview** by #1912 and #1913",
    );
  });

  it("given a version whose merged PRs relate to issues, when it ships to preview, then each issue gets one comment naming the environment, the version and its PRs", async () => {
    const { context, host, prompter } = setUp();
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(onIssues(host.received)).toEqual([
      {
        type: "comment",
        issue: `${REPO}#1549`,
        body: "🚀 Released to **preview** in version **0.4.2** (expo, PR #1912, #1913).\n\n[Open](https://expo.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->",
      },
      {
        type: "comment",
        issue: `${REPO}#1550`,
        body: "🚀 Released to **preview** in version **0.4.2** (expo, PR #1913).\n\n[Open](https://expo.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->",
      },
    ]);
  });

  it("given PRs that reach another app, only touch docs, or are the release PR itself, when the version ships, then their issues are left alone", async () => {
    const { context, host, prompter } = setUp();
    prompter.answer(true);

    await shipTo(context, "preview", {});

    const issues = posted(host.received).map(({ issue }) => issue);
    expect(issues).not.toContain(`${REPO}#1600`);
    expect(issues).not.toContain(`${REPO}#1601`);
  });

  it("given a version with many merged PRs and issues, when it ships, then GitHub is read twice, whatever their number", async () => {
    const { context, host, prompter } = setUp();
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(host.reads).toEqual(["pull-requests", "comments"]);
  });

  it("given the same ship run twice, when it ships again with its deploy record gone, then no PR or issue is commented twice", async () => {
    const { context, host, prompter } = setUp();
    prompter.answer(true, true);

    await shipTo(context, "preview", {});
    host.seed({ deployments: [] });
    await shipTo(context, "preview", {});

    expect(posted(host.received)).toHaveLength(5);
  });

  it("given a custom tag format, when the same ship runs again with its deploy record gone, then no PR or issue is commented twice", async () => {
    const { context, host, prompter } = setUp({ tagFormat: "{name}--v{version}" });
    prompter.answer(true, true);

    await shipTo(context, "preview", {});
    host.seed({ deployments: [] });
    await shipTo(context, "preview", {});

    expect(posted(host.received)).toHaveLength(5);
  });

  it("given issues already told about preview, when the version is promoted to production, then they hear about production", async () => {
    const { context, host, prompter } = setUp();
    host.seed({
      deployments: [{ title: "Deploy expo@0.4.2 to preview", state: "done" }],
      comments: {
        [`${REPO}#1912`]: ["<!-- shiplane-release: expo@0.4.2 preview -->"],
        [`${REPO}#1549`]: ["<!-- shiplane-release: expo@0.4.2 preview -->"],
        [`${REPO}#1550`]: ["<!-- shiplane-release: expo@0.4.2 preview -->"],
      },
    });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(posted(host.received).map(({ body }) => body.split("\n")[0])).toEqual([
      "🚀 Released to **production** in version **0.4.2** (expo, issue #1549).",
      "🚀 Released to **production** in version **0.4.2** (expo, issues #1549, #1550).",
      "🚀 Released to **production** in version **0.4.2** (expo).",
      "🚀 Released to **production** in version **0.4.2** (expo, PR #1912, #1913).",
      "🚀 Released to **production** in version **0.4.2** (expo, PR #1913).",
    ]);
  });

  it("given GitHub refuses the comment, when the version ships, then the release still succeeds and says which comment failed", async () => {
    const { context, host, prompter, output } = setUp();
    host.failComment(new Error("gh issue comment exited with 1: HTTP 403"));
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(output.text).toContain(`comment on ${REPO}#1549: expo@0.4.2 on preview`);
    expect(output.text).toContain("HTTP 403");
  });

  it("given a PR GitHub cannot read, when the version ships, then the release still succeeds and says the hook could not read", async () => {
    const { context, host, prompter, output } = setUp();
    host.seed({ pullRequests: {} });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(posted(host.received)).toEqual([]);
    expect(output.text).toContain("release-comments  could not read: no pull request #1912");
  });

  it("given a unit left out of the plugin's units, when it ships, then its issues hear nothing", async () => {
    const { context, host, prompter } = setUp({ apps: ["api"] });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(posted(host.received)).toEqual([]);
  });

  it("given a unit's first release, when it ships, then nothing is commented", async () => {
    const { context, host, source, prompter, output } = setUp();
    source.seed({ tags: { "expo@0.4.2": "t42" } });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(posted(host.received)).toEqual([]);
    expect(host.reads).toEqual([]);
    expect(output.text).not.toContain("could not read");
  });

  it("given a plan, when it runs, then it lists the comments a ship would post and posts none", async () => {
    const { context, host, output } = setUp();

    await planShips(context, "preview");

    expect(output.text).toContain(`comment on ${REPO}#1912: expo@0.4.2 on preview`);
    expect(output.text).toContain(`comment on ${REPO}#1549: expo@0.4.2 on preview`);
    expect(output.text).toContain(`comment on ${REPO}#1550: expo@0.4.2 on preview`);
    expect(host.received).toEqual([]);
  });
});

describe("one comment per PR or issue, whatever the units that ship it", () => {
  it("given two units shipping the same PR and issue, when they ship, then each gets one comment naming both versions and carrying both markers", async () => {
    const { context, host, prompter } = setUp({ units: [EXPO, API] });
    prompter.answer(true, true);

    await shipTo(context, "preview", {});

    const on = (issue: string) => posted(host.received).filter((event) => event.issue === issue);
    expect(on(`${REPO}#1912`)).toEqual([
      {
        type: "comment",
        issue: `${REPO}#1912`,
        body: "🚀 Released to **preview** in versions **0.4.2** (expo) and **0.0.11** (api), issue #1549.\n\n[expo](https://expo.host.test) · [api](https://api.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->\n<!-- shiplane-release: api@0.0.11 preview -->",
      },
    ]);
    expect(on(`${REPO}#1549`)).toEqual([
      {
        type: "comment",
        issue: `${REPO}#1549`,
        body: "🚀 Released to **preview** in versions **0.4.2** (expo) and **0.0.11** (api), PR #1912, #1913.\n\n[expo](https://expo.host.test) · [api](https://api.host.test)\n\n<!-- shiplane-release: expo@0.4.2 preview -->\n<!-- shiplane-release: api@0.0.11 preview -->",
      },
    ]);
    expect(host.reads).toEqual(["pull-requests", "comments"]);
  });

  it("given a PR already told about one unit, when both ship, then its comment names only the other", async () => {
    const { context, host, prompter } = setUp({ units: [EXPO, API] });
    host.seed({
      comments: { [`${REPO}#1912`]: ["<!-- shiplane-release: expo@0.4.2 preview -->"] },
    });
    prompter.answer(true, true);

    await shipTo(context, "preview", {});

    expect(posted(host.received).filter(({ issue }) => issue === `${REPO}#1912`)).toEqual([
      {
        type: "comment",
        issue: `${REPO}#1912`,
        body: "🚀 Released to **preview** in version **0.0.11** (api, issue #1549).\n\n[Open](https://api.host.test)\n\n<!-- shiplane-release: api@0.0.11 preview -->",
      },
    ]);
  });

  it("given two units already shipped and commented, when the ship runs again, then nothing is commented", async () => {
    const { context, host, prompter } = setUp({ units: [EXPO, API] });
    prompter.answer(true, true, true, true);

    await shipTo(context, "preview", {});
    const first = posted(host.received).length;
    host.seed({ deployments: [] });
    await shipTo(context, "preview", {});

    expect(posted(host.received)).toHaveLength(first);
  });

  it("given two units whose PRs interleave, when they ship, then the PRs are commented lowest number first, then their issues", async () => {
    const { context, host, prompter } = setUp({ units: [EXPO, API] });
    prompter.answer(true, true);

    await shipTo(context, "preview", {});

    expect(posted(host.received).map(({ issue }) => issue)).toEqual([
      `${REPO}#1912`,
      `${REPO}#1913`,
      `${REPO}#1914`,
      `${REPO}#1915`,
      `${REPO}#1549`,
      `${REPO}#1550`,
      `${REPO}#1600`,
    ]);
  });

  it("given two units shipping the same PR, when the plan runs, then its one comment lists both tags", async () => {
    const { context, output } = setUp({ units: [EXPO, API] });

    await planShips(context, "preview");

    expect(output.text).toContain(`comment on ${REPO}#1912: expo@0.4.2, api@0.0.11 on preview`);
  });
});

describe("doctor checking release comments can reach GitHub and git", () => {
  const GH = { label: "gh", check: { command: "gh", args: ["auth", "status"] } };
  const GIT = { label: "git", check: { command: "git", args: ["--version"] } };
  const adapter = (name: string, requirements?: () => (typeof GH)[]) => ({
    name,
    create: () => {
      throw new Error("not opened");
    },
    ...(requirements ? { requirements } : {}),
  });

  it("given GitHub and git each needing a tool, when doctor runs, then release comments ask for both", () => {
    const codeHost = adapter("github", () => [GH]);
    const sourceControl = adapter("git", () => [GIT]);

    const feature = releaseComments({ codeHost, sourceControl });

    expect(feature.name).toBe("release-comments");
    expect(feature.adapters).toEqual([codeHost, sourceControl]);
    expect(feature.requirements?.()).toEqual([GH, GIT]);
  });

  it("given a code host and source control that need nothing, when doctor runs, then release comments ask for nothing", () => {
    const feature = releaseComments({
      codeHost: adapter("github"),
      sourceControl: adapter("git"),
    });

    expect(feature.requirements?.()).toEqual([]);
  });
});

describe("release comments and a test version", () => {
  const LIB = testUnit("lib", { version: "1.3.0-rc.1", module: "published-package" });
  const RC = {
    unit: LIB,
    tag: tagName("lib", "1.3.0-rc.1"),
    environment: "rc",
    commit: "c31",
    page: { label: "npm", url: "https://npm.test/lib" },
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-15T20:00:00Z"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const told = async (
    options: { commentOnReleasesTo?: string[] },
    tags: string[],
    shipped: Shipped | Shipped[] = RC,
    before: string[] = [],
  ) => {
    const { context, host, source } = setUp();
    host.seed({ comments: { [`${REPO}#1912`]: before } });
    source.seed({ tags: Object.fromEntries(tags.map((tag) => [tag, tag])) });
    const codeHost = { name: "github", create: () => host };
    const sourceControl = { name: "git", create: () => source };
    const read: [string, string][] = [];
    const after: AfterShipContext = {
      open: (adapter) => adapter.create({ root: context.release.root, shell: context.shell }),
      tagFormat: "{name}@{version}",
      subjectsReaching: (_unit, from, to) => {
        read.push([from, to]);
        return Promise.resolve(["fix(lib): a crash (#1912)"]);
      },
    };
    const feature = releaseComments({
      codeHost,
      sourceControl,
      comment: releaseCommentPresets.standard,
      ...options,
    });
    const followUps = await feature.afterShip(after, [shipped].flat());
    for (const { run } of followUps) await run();
    const tables = host.received.flatMap((event) =>
      event.type === "upsert-comment" ? [event] : [],
    );
    return {
      read,
      labels: followUps.map(({ label }) => label),
      comments: posted(host.received),
      tables,
    };
  };

  it("given no step named, when an rc is out, then no PR or issue hears of it and the run says why", async () => {
    const { read, labels, comments } = await told({}, ["lib@1.2.0"]);

    expect(comments).toEqual([]);
    expect(read).toEqual([]);
    expect(labels).toEqual(["no PR or issue told yet: they hear once your users get it"]);
  });

  it("given rc named, when an rc is out, then its PR gets a table with where to get it, and its issue nothing", async () => {
    const { comments, tables } = await told({ commentOnReleasesTo: ["rc"] }, ["lib@1.2.0"]);

    expect(comments).toEqual([]);
    expect(tables).toEqual([
      {
        type: "upsert-comment",
        issue: `${REPO}#1912`,
        edited: false,
        body: [
          "🧪 Ready to test in **lib 1.3.0-rc.1** on **rc**",
          "",
          "| Step | Version | Shipped | |",
          "| --- | --- | --- | --- |",
          "| **rc** | lib 1.3.0-rc.1 | 15 Dec 2026 | [npm](https://npm.test/lib) |",
          "",
          "<!-- shiplane-test-versions -->",
          "<!-- shiplane-release: lib@1.3.0-rc.1 rc -->",
        ].join("\n"),
      },
    ]);
  });

  const BETA_ROW = "| **beta** | lib 1.3.0-beta.0 | 10 Dec 2026 | [npm](https://npm.test/lib) |";
  const BETA = [
    "🧪 Ready to test in **lib 1.3.0-beta.0** on **beta**",
    "",
    "| Step | Version | Shipped | |",
    "| --- | --- | --- | --- |",
    BETA_ROW,
    "",
    "<!-- shiplane-test-versions -->",
    "<!-- shiplane-release: lib@1.3.0-beta.0 beta -->",
  ].join("\n");

  it("given its PR told about a beta, when an rc is out, then that comment is edited: the rc on top, the beta's row kept", async () => {
    const { comments, tables } = await told(
      { commentOnReleasesTo: ["beta", "rc"] },
      ["lib@1.2.0"],
      RC,
      [BETA],
    );

    expect(comments).toEqual([]);
    expect(tables).toHaveLength(1);
    expect(tables[0]?.edited).toBe(true);
    expect(tables[0]?.body.split("\n")).toEqual([
      "🧪 Ready to test in **lib 1.3.0-rc.1** on **rc**",
      "",
      "| Step | Version | Shipped | |",
      "| --- | --- | --- | --- |",
      "| **rc** | lib 1.3.0-rc.1 | 15 Dec 2026 | [npm](https://npm.test/lib) |",
      BETA_ROW,
      "",
      "<!-- shiplane-test-versions -->",
      "<!-- shiplane-release: lib@1.3.0-rc.1 rc -->",
      "<!-- shiplane-release: lib@1.3.0-beta.0 beta -->",
    ]);
  });

  it("given its PR told about a version already, when the ship runs again on that step, then its comment is left alone", async () => {
    const { labels, tables } = await told(
      { commentOnReleasesTo: ["beta"] },
      ["lib@1.2.0"],
      {
        ...RC,
        unit: testUnit("lib", { version: "1.3.0-beta.0", module: "published-package" }),
        tag: "lib@1.3.0-beta.0",
        environment: "beta",
      },
      [BETA],
    );

    expect(labels).toEqual([]);
    expect(tables).toEqual([]);
  });

  it("given a family of packages on rc, when its PR hears of it, then one row names the root and collapses the others", async () => {
    const plugin = {
      ...RC,
      unit: testUnit("lib-fly", { version: "1.3.0-rc.1", module: "published-package" }),
      tag: "lib-fly@1.3.0-rc.1",
      name: "@lib/fly",
    };

    const { tables } = await told(
      { commentOnReleasesTo: ["rc"] },
      ["lib@1.2.0", "lib-fly@1.2.0"],
      [RC, plugin],
    );

    const lines = tables[0]?.body.split("\n") ?? [];
    expect(lines[0]).toBe("🧪 Ready to test in **lib 1.3.0-rc.1** (+1 more) on **rc**");
    expect(lines.filter((line) => line.startsWith("| **"))).toEqual([
      '| **rc** | <details><summary>lib 1.3.0-rc.1 (+1 more)</summary><a href="https://npm.test/lib">@lib/fly</a></details> | 15 Dec 2026 | [npm](https://npm.test/lib) |',
    ]);
  });

  it("given an rc before it, when the next one is out, then only the PRs merged since that rc are read", async () => {
    const { read } = await told({ commentOnReleasesTo: ["rc"] }, [
      "lib@1.2.0",
      "lib@1.3.0-nightly.4",
      "lib@1.3.0-rc.0",
      "lib@1.3.0-rc.1",
    ]);

    expect(read).toEqual([["lib@1.3.0-rc.0", "c31"]]);
  });

  it("given only nightlies before it, when the first rc is out, then every PR since the last release is read", async () => {
    const { read } = await told({ commentOnReleasesTo: ["rc"] }, [
      "lib@1.2.0",
      "lib@1.2.0-rc.3",
      "lib@1.3.0-nightly.4",
      "lib@1.3.0-rc.1",
    ]);

    expect(read).toEqual([["lib@1.2.0", "c31"]]);
  });

  it("given only rc named, when a nightly is out, then nothing is commented", async () => {
    const { comments, labels } = await told({ commentOnReleasesTo: ["rc"] }, ["lib@1.2.0"], {
      ...RC,
      environment: "nightly",
    });

    expect(comments).toEqual([]);
    expect(labels).toEqual([]);
  });

  const RELEASED = {
    unit: testUnit("lib", { version: "1.3.0", module: "published-package" }),
    tag: tagName("lib", "1.3.0"),
    environment: "production",
  };

  it("given production left out, when a release reaches it, then nothing is commented", async () => {
    const { comments } = await told({ commentOnReleasesTo: ["rc"] }, ["lib@1.2.0"], RELEASED);

    expect(comments).toEqual([]);
  });

  it("given production named, when a release reaches it, then the PR and its issue both hear", async () => {
    const { comments } = await told(
      { commentOnReleasesTo: ["rc", "production"] },
      ["lib@1.2.0", "lib@1.3.0-rc.1"],
      RELEASED,
    );

    expect(comments.map(({ issue }) => issue)).toEqual([`${REPO}#1912`, `${REPO}#1549`]);
  });

  it("given users skipped a version, when the next one reaches them, then every PR since theirs is read", async () => {
    const { read } = await told({}, ["lib@1.1.0", "lib@1.2.0"], {
      ...RELEASED,
      since: "lib@1.1.0",
    });

    expect(read).toEqual([["lib@1.1.0", "lib@1.3.0"]]);
  });

  it("given a version on a required step before users, when that step is named, then its PR gets a row and its issue nothing", async () => {
    const { comments, tables } = await told(
      { commentOnReleasesTo: ["staging", "production"] },
      ["lib@1.2.0"],
      { ...RELEASED, environment: "staging", commit: "lib@1.3.0" },
    );

    expect(comments).toEqual([]);
    expect(tables).toHaveLength(1);
    expect(tables[0]?.body).toContain("staging");
  });

  it("given its PR holds a table of test versions, when the release reaches users, then a new comment says so and the table stays", async () => {
    const { comments, tables } = await told(
      { commentOnReleasesTo: ["beta", "production"] },
      ["lib@1.2.0", "lib@1.3.0-beta.0"],
      RELEASED,
      [BETA],
    );

    expect(comments[0]?.body.split("\n")[0]).toBe("🎉 Released in **lib 1.3.0** on **production**");
    expect(tables).toEqual([]);
  });

  it.each([
    [["rc"], null],
    [["rc", "production"], null],
    [
      ["rcc"],
      "release-comments commentOnReleasesTo names rcc: the release ships to nightly, rc, production",
    ],
  ])("given %j named, when the config loads, then it says %j", (named, said) => {
    const adapter = {
      name: "any",
      create: () => {
        throw new Error("not opened");
      },
    };
    const feature = releaseComments({
      codeHost: adapter,
      sourceControl: adapter,
      commentOnReleasesTo: named,
    });

    expect(feature.check?.({ environments: ["nightly", "rc", "production"] })).toBe(said);
  });
});
