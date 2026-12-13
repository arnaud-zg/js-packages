import type { AfterShipContext, Feature, Shipped } from "shiplane/plugin";
import { backendService, tagName } from "shiplane/plugin";
import { serverHostingFake, shipTo, testContext, testUnit } from "shiplane/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ProjectBoardOptions } from "../project-board.options";
import { projectBoard } from "../project-board.feature";
import { projectBoardOptions } from "../project-board.options";
import { projectBoardFake } from "./project-board.fake";

const REPO = "acme/app";

const APP = testUnit("app", {
  version: "0.2.0",
  module: "backend-service",
  options: { service: "app" },
});

const BOARD_OPTIONS = [
  { id: "o-building", name: "Building", color: "blue", description: "Being built" },
  { id: "o-review", name: "Review", color: "pink", description: "On preview, check it" },
  { id: "o-approved", name: "Approved", color: "green", description: "Waiting for the promote" },
  { id: "o-done", name: "Done", color: "purple", description: "Live, the issue closes" },
] as const;

const CONFIG = {
  board: "acme/1",
  statuses: {
    building: { label: "Building", color: "blue", means: "Being built" },
    review: { label: "Review", color: "pink", means: "On preview, check it" },
    approved: { label: "Approved", color: "green", means: "Waiting for the promote" },
    done: { label: "Done", color: "purple", means: "Live, the issue closes" },
  },
  onShip: {
    preview: { to: "review" },
    production: { from: "approved", to: "done", close: true },
  },
};

const ticket = (issue: number) => `<!-- Ticket: ${REPO}#${issue} -->\n\nSomething.`;
const pr = (number: number, issue: number, merged = true) => ({
  repository: REPO,
  number,
  body: ticket(issue),
  closes: [],
  merged,
});

const setUp = ({
  boardOptions = BOARD_OPTIONS,
  config = {},
  onRunner = false,
  issues = {},
  naming = {},
}: {
  boardOptions?: readonly (typeof BOARD_OPTIONS)[number][];
  config?: Partial<Record<keyof ProjectBoardOptions, unknown>>;
  onRunner?: boolean;
  issues?: Record<string, { open: boolean; status: string | null; issueStatus?: string | null }>;
  naming?: Record<string, ReturnType<typeof pr>[]>;
} = {}) => {
  const board = projectBoardFake({
    options: boardOptions.map((option) => ({ ...option })),
    issues,
    naming,
  });
  const options = projectBoardOptions.parse({ ...CONFIG, ...config });
  const world = testContext({
    units: [APP],
    modules: [backendService({ serverHosting: serverHostingFake() })],
    features: ({ codeHost, sourceControl }) => [
      projectBoard({ codeHost, sourceControl, project: board.adapter, onRunner, ...options }),
    ],
  });
  world.source.seed({
    tags: { [tagName("app", "0.1.0")]: "t10", [tagName("app", "0.2.0")]: "t20" },
    commits: {
      [`${tagName("app", "0.1.0")}..${tagName("app", "0.2.0")}`]: [
        { subject: "feat(app): plants load faster (#11)", files: ["apps/app/src/plants.ts"] },
        { subject: "fix(app): a typo in the yard (#12)", files: ["apps/app/src/yard.ts"] },
      ],
    },
  });
  world.versioning.seed({ folders: { "@acme/app": "apps/app" } });
  world.host.seed({
    pullRequests: { 11: pr(11, 101), 12: pr(12, 102) },
  });
  return { ...world, board, feature: world.context.release.features[0] };
};

describe("moving each shipped issue on a GitHub project", () => {
  it("given a version whose PRs relate to open issues, when it ships to preview, then each issue moves to review", async () => {
    const { context, prompter, board } = setUp();
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(board.writes).toEqual([`move ${REPO}#101 to o-review`, `move ${REPO}#102 to o-review`]);
  });

  it("given a column that gives an issue status, when the version ships to preview, then each issue moves and gets that status on GitHub", async () => {
    const { context, prompter, board } = setUp({
      config: {
        statuses: {
          ...CONFIG.statuses,
          review: { ...CONFIG.statuses.review, issueStatus: "In review" },
        },
      },
    });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(board.writes).toEqual([
      `move ${REPO}#101 to o-review`,
      `status ${REPO}#101 In review`,
      `move ${REPO}#102 to o-review`,
      `status ${REPO}#102 In review`,
    ]);
  });

  it("given an issue already in the column, when the version ships again, then only its issue status is put in step, and one that matches is left alone", async () => {
    const { context, prompter, board } = setUp({
      config: {
        statuses: {
          ...CONFIG.statuses,
          review: { ...CONFIG.statuses.review, issueStatus: "In review" },
        },
      },
      issues: {
        [`${REPO}#101`]: { open: true, status: "o-review", issueStatus: "In progress" },
        [`${REPO}#102`]: { open: true, status: "o-review", issueStatus: "In review" },
      },
    });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(board.writes).toEqual([`status ${REPO}#101 In review`]);
  });

  it("given an issue already in review or closed, when the version ships to preview, then it is left alone", async () => {
    const { context, prompter, board } = setUp({
      issues: {
        [`${REPO}#101`]: { open: true, status: "o-review" },
        [`${REPO}#102`]: { open: false, status: "o-building" },
      },
    });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(board.writes).toEqual([]);
  });

  it("given an issue already past review, when the version ships to preview again, then it is never moved back", async () => {
    const { context, prompter, board } = setUp({
      issues: {
        [`${REPO}#101`]: { open: true, status: "o-approved" },
        [`${REPO}#102`]: { open: true, status: "o-building" },
      },
    });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(board.writes).toEqual([`move ${REPO}#102 to o-review`]);
  });

  it("given the board has no status to move to, when the version ships to preview, then the release says so with its fix and moves nothing", async () => {
    const { context, prompter, board, output } = setUp({
      boardOptions: BOARD_OPTIONS.filter(({ id }) => id !== "o-review"),
    });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(board.writes).toEqual([]);
    expect(output.text).toContain(
      "acme/1 has no Review: issues not moved  to fix it: shiplane doctor",
    );
  });

  it("given approved issues whose PRs are all in the version, when it is promoted to production, then each moves to done and closes", async () => {
    const { context, prompter, board, host } = setUp({
      issues: {
        [`${REPO}#101`]: { open: true, status: "o-approved" },
        [`${REPO}#102`]: { open: true, status: "o-approved" },
      },
      naming: { [`${REPO}#101`]: [pr(11, 101)], [`${REPO}#102`]: [pr(12, 102)] },
    });
    host.seed({ deployments: [{ title: "Deploy app@0.2.0 to preview", state: "done" }] });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(board.writes).toEqual([
      `move ${REPO}#101 to o-done`,
      `close ${REPO}#101`,
      `move ${REPO}#102 to o-done`,
      `close ${REPO}#102`,
    ]);
  });

  it("given an issue still in review, when the version is promoted to production, then it stays where it is", async () => {
    const { context, prompter, board, host } = setUp({
      issues: { [`${REPO}#101`]: { open: true, status: "o-review" } },
      naming: { [`${REPO}#101`]: [pr(11, 101)] },
    });
    host.seed({ deployments: [{ title: "Deploy app@0.2.0 to preview", state: "done" }] });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(board.writes.filter((write) => write.includes("#101"))).toEqual([]);
  });

  it("given an approved issue with another PR not yet merged, or merged but not live, when the version is promoted, then it stays open", async () => {
    const { context, prompter, board, host } = setUp({
      issues: {
        [`${REPO}#101`]: { open: true, status: "o-approved" },
        [`${REPO}#102`]: { open: true, status: "o-approved" },
      },
      naming: {
        [`${REPO}#101`]: [pr(11, 101), pr(30, 101, false)],
        [`${REPO}#102`]: [pr(12, 102), pr(31, 102)],
      },
    });
    host.seed({ deployments: [{ title: "Deploy app@0.2.0 to preview", state: "done" }] });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(board.writes).toEqual([]);
  });

  it("given an approved issue whose other PR was already released to production, when the version is promoted, then it moves to done and closes", async () => {
    const { context, prompter, board, host } = setUp({
      issues: { [`${REPO}#101`]: { open: true, status: "o-approved" } },
      naming: { [`${REPO}#101`]: [pr(11, 101), pr(31, 101)] },
    });
    host.seed({
      deployments: [{ title: "Deploy app@0.2.0 to preview", state: "done" }],
      comments: { [`${REPO}#31`]: ["<!-- shiplane-release: api@0.0.3 production -->"] },
    });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(board.writes).toEqual([`move ${REPO}#101 to o-done`, `close ${REPO}#101`]);
  });

  it("given onShip names an environment deployApps does not have, when the config is checked, then it names the environments there are", () => {
    const { feature } = setUp({ config: { onShip: { prodution: { to: "done" } } } });

    expect(feature?.check?.({ environments: ["preview", "production"] })).toBe(
      "project-board onShip names prodution: the release ships to preview, production",
    );
  });

  it("given a board missing a status, when shiplane checks what it needs, then it names the status, its fix writes it, and the check then passes", async () => {
    const { feature, board, shell, context } = setUp({
      boardOptions: BOARD_OPTIONS.filter(({ id }) => id !== "o-review"),
    });
    const where = { root: context.release.root, shell };

    const [requirement] = (feature?.requirements?.() ?? []).filter(({ label }) =>
      label.includes("statuses"),
    );
    const { check, fix } = requirement ?? {};
    if (!check || "command" in check || !fix || "command" in fix) {
      throw new Error("the board's check and fix are shiplane's own");
    }

    expect(await check.run(where)).toEqual(["+ create Review, pink: On preview, check it"]);
    expect(fix.label).toBe("Create or update the statuses on acme/1");
    await fix.run(where);
    expect(board.writes).toEqual([
      "write o-building=Building, o-approved=Approved, o-done=Done, new-1=Review",
    ]);
    expect(await check.run(where)).toEqual([]);
    expect(requirement?.fixAlone).toBe(true);
    expect(requirement?.optional).toBe(true);
  });

  it("given a CI runner without the project token, when a version ships, then the board is neither checked nor moved, and the log says why", async () => {
    const { context, prompter, board, feature, output } = setUp({ onRunner: true });
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(feature?.requirements?.()).toEqual([]);
    expect(board.writes).toEqual([]);
    expect(output.text).toContain(
      "acme/1 not moved on this runner: SHIPLANE_PROJECT_TOKEN is not set  to fix it: pass the workflow a SHIPLANE_PROJECT_TOKEN secret, a classic token with the project scope",
    );
  });
});

/** A beta of app, published from commit c30: no tag names a test release. */
const BETA: Shipped = {
  unit: { ...APP, version: "0.3.0-beta.0" },
  tag: tagName("app", "0.3.0-beta.0"),
  environment: "beta",
  commit: "c30",
};

/** What a feature is told once a test release is out, keeping which changes it read. */
const testReleaseContext = (open: AfterShipContext["open"]) => {
  const read: [string, string][] = [];
  const context: AfterShipContext = {
    open,
    tagFormat: "{name}@{version}",
    subjectsReaching: (_unit, from, to) => {
      read.push([from, to]);
      return Promise.resolve(["feat(app): try it on beta (#11)"]);
    },
  };
  return { context, read };
};

const runAll = async (feature: Feature | undefined, context: AfterShipContext) => {
  const followUps = (await feature?.afterShip(context, [BETA])) ?? [];
  for (const { run } of followUps) await run();
  return followUps;
};

describe("a test release on the board, for packages", () => {
  it("given onShip names beta, when a beta is out, then the issues its changes carry since the last release move", async () => {
    const world = setUp({ config: { onShip: { beta: { to: "review" } } } });
    const { context, read } = testReleaseContext(world.context.open);

    await runAll(world.feature, context);

    expect(read).toEqual([[tagName("app", "0.2.0"), "c30"]]);
    expect(world.board.writes).toEqual([`move ${REPO}#101 to o-review`]);
  });

  it("given onShip names only app environments, when a beta is out, then the board is left alone", async () => {
    const world = setUp();
    const { context } = testReleaseContext(world.context.open);

    expect(await runAll(world.feature, context)).toEqual([]);
    expect(world.board.writes).toEqual([]);
  });
});

describe("a project board written in a TypeScript config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const written = (board: ReturnType<typeof projectBoardFake>) =>
    projectBoard({
      codeHost: { name: "github", create: () => ({}) as never },
      sourceControl: { name: "git", create: () => ({}) as never },
      project: board.adapter,
      board: "acme/1",
      statuses: projectBoardOptions.parse(CONFIG).statuses,
      onShip: { preview: { to: "review" } },
    });

  it("given close left out, when it is made, then it checks the board before a ship, as YAML does", () => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    const feature = written(projectBoardFake({ options: [], issues: {}, naming: {} }));

    expect(feature.requirements?.().map(({ label }) => label)).toContain(
      "acme/1 has the statuses the config names",
    );
  });

  it("given a GitHub Actions runner without SHIPLANE_PROJECT_TOKEN, when it is made, then it needs nothing and moves nothing", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    vi.stubEnv("SHIPLANE_PROJECT_TOKEN", "");
    const feature = written(projectBoardFake({ options: [], issues: {}, naming: {} }));

    expect(feature.requirements?.()).toEqual([]);
    expect(
      await feature.afterShip(testReleaseContext(() => ({}) as never).context, [BETA]),
    ).toEqual([]);
  });

  it("given a GitHub Actions runner with SHIPLANE_PROJECT_TOKEN, when it is made, then it checks the board there too", () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    vi.stubEnv("SHIPLANE_PROJECT_TOKEN", "ghp_project");
    const feature = written(projectBoardFake({ options: [], issues: {}, naming: {} }));

    expect(feature.requirements?.().map(({ label }) => label)).toContain(
      "acme/1 has the statuses the config names",
    );
  });
});
