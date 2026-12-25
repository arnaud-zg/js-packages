import type { PlannedChangeset } from "shiplane/plugin";
import type { Workspace } from "shiplane/testing";
import { mobileApp } from "shiplane/plugin";
import {
  changesetText,
  createWorkspace,
  nodeFiles,
  planFrom,
  promoteRelease,
  shipTo,
  startRelease,
  testContext,
  testUnit,
  tryBranch,
} from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import { easMobileDistribution } from "../eas-mobile-distribution.adapter";

// A mobile app on a release path: EAS says which binary each step runs, the version file never moves
// before users get the version.

const VERSION_FILE = "apps/mobile/app-version.json";
const ON = { via: "local" } as const;
const HEAD = "c1c1c1c1";
const CHANGE: PlannedChangeset = {
  id: "c-mobile",
  summary: "A new screen.",
  releases: [{ name: "@acme/mobile", type: "minor" }],
};

type Platform = "ios" | "android";
interface Build {
  status?: string;
  profile?: string;
  version?: string;
  fingerprint?: string;
  commit?: string;
  createdAt?: string;
}

const listed = (platform: Platform, index: number, build: Build) => ({
  id: `${platform}-${index}`,
  status: build.status ?? "FINISHED",
  buildProfile: build.profile ?? "preview",
  isForIosSimulator: false,
  appVersion: build.version ?? "3.0.0",
  appBuildVersion: "158",
  gitCommitHash: build.commit ?? "c0",
  createdAt: build.createdAt ?? "2026-10-12T08:50:00Z",
  fingerprint: { hash: `${build.fingerprint ?? "native-1"}@${build.version ?? "3.0.0"}` },
});

let workspace: Workspace | undefined;
afterEach(() => workspace?.remove());

const setUp = ({ native = "native-1", eas = {} }: { native?: string; eas?: unknown } = {}) => {
  const made = createWorkspace({
    // Older than the binary testers have: a step before users never moves it.
    [VERSION_FILE]: JSON.stringify({
      preview: { version: "2.9.0" },
      production: { version: "2.9.0" },
    }),
    "apps/mobile/eas.json": JSON.stringify(eas),
    "apps/mobile/package.json": JSON.stringify({
      name: "@acme/mobile",
      version: "3.0.0",
      scripts: { "eas:update:preview": "eas update --branch preview" },
    }),
  });
  workspace = made;
  const world = testContext({
    root: made.root,
    units: [
      testUnit("mobile", {
        version: "3.0.0",
        module: "mobile-app",
        options: {
          update: { preview: "eas:update:preview", production: "eas:update:production" },
        },
      }),
    ],
    modules: [mobileApp({ mobileDistribution: easMobileDistribution() })],
    appFlow: { path: ["preview", "production"], users: "production", optional: ["preview"] },
    files: nodeFiles(made.root),
  });
  const { shell, source, versioning, context } = world;
  source.seed({ position: { branch: "main", head: HEAD, originMain: HEAD } });
  versioning.seed({
    pending: [{ id: CHANGE.id, text: changesetText({ "@acme/mobile": "minor" }, CHANGE.summary) }],
    plan: planFrom([CHANGE], { "@acme/mobile": "3.0.0" }),
    folders: { "@acme/mobile": "apps/mobile" },
  });

  const builds: Record<Platform, Build[]> = { ios: [{}], android: [{}] };
  const submissions: Record<Platform, { build: string; status: string }[]> = {
    ios: [],
    android: [],
  };
  const updates: { group: string; rolloutPercentage?: number }[] = [];
  const launches: Partial<Record<Platform, { installs: number; failedInstalls: number }>> = {};
  const capture = shell.capture;
  const json = (value: unknown) =>
    Promise.resolve({ status: 0, stdout: JSON.stringify(value), stderr: "" });
  shell.capture = (command, args, options) => {
    const [, , verb = ""] = args;
    const platform: Platform = args.includes("android") ? "android" : "ios";
    if (verb === "fingerprint:generate") {
      // The app version is part of the fingerprint, as on EAS.
      const step = options?.env?.APP_VARIANT ?? "";
      const { version } = JSON.parse(made.read(VERSION_FILE))[step];
      return json({ hash: `${native}@${version}`, sources: [] });
    }
    if (verb === "build:list") {
      return json(builds[platform].map((build, index) => listed(platform, index, build)));
    }
    if (verb === "submit:list") {
      return json(
        submissions[platform].map(({ build, status }, index) => ({
          id: `s-${index}`,
          status,
          createdAt: "2026-10-12T08:55:00Z",
          submittedBuild: { id: build },
        })),
      );
    }
    if (verb === "update:list") return json({ currentPage: updates });
    if (verb === "update:view") return json([{ gitCommitHash: HEAD, createdAt: null }]);
    if (verb === "update:insights") {
      return json({
        platforms: Object.entries(launches).map(([platform, totals]) => ({
          platform,
          totals: { uniqueUsers: 0, crashRatePercent: 0, ...totals },
        })),
      });
    }
    return capture(command, args, options);
  };

  /** Each command that shipped, with the app version it read. */
  const ran: { line: string; version: string; packageVersion: string }[] = [];
  const attach = shell.attach;
  shell.attach = (command, args, options) => {
    if (args.includes("eas") || args.includes("run")) {
      ran.push({
        line: args.join(" "),
        version: JSON.parse(made.read(VERSION_FILE)).preview.version,
        packageVersion: JSON.parse(made.read("apps/mobile/package.json")).version,
      });
    }
    return attach(command, args, options);
  };
  const statuses = () =>
    [...world.host.records.values()].map(
      ({ ref, destination, status }) => `${ref} ${destination} ${status}`,
    );
  return { ...world, builds, submissions, updates, launches, ran, statuses, read: made.read };
};

const FRESH = { version: "3.1.0", fingerprint: "native-2", commit: HEAD };

/** The app, once the person picked it and its first step. */
const starting = (options: Parameters<typeof setUp>[0] = {}) => {
  const world = setUp(options);
  world.prompter.answer({ mobile: "preview" });
  return world;
};

describe("Feature: a mobile app on a step before users", () => {
  it("given native code changed, when the app ships, then EAS builds 3.1.0, the files are put back and the record waits for EAS", async () => {
    const { context, ran, statuses, read } = starting({ native: "native-2" });

    const ok = await startRelease(context, ON);

    expect(ok).toBe(true);
    expect(ran).toEqual([
      {
        line: "exec eas build --profile preview --platform all --auto-submit --no-wait",
        version: "3.1.0",
        packageVersion: "3.1.0",
      },
    ]);
    expect(read(VERSION_FILE)).toContain("2.9.0");
    expect(read("apps/mobile/package.json")).toContain("3.0.0");
    expect(statuses()).toEqual(["mobile@3.1.0-preview.0 eas/preview in-progress"]);
  });

  it("given the native layer testers have, when the app ships, then it goes over the air to the binary they run", async () => {
    const { context, ran, statuses, read } = starting();

    await startRelease(context, ON);

    expect(ran).toEqual([
      {
        line: "run eas:update:preview --message mobile@3.1.0-preview.0",
        version: "3.0.0",
        packageVersion: "3.1.0",
      },
    ]);
    expect(read(VERSION_FILE)).toContain("2.9.0");
    expect(statuses()).toEqual(["mobile@3.1.0-preview.0 eas/preview success"]);
  });

  it("given the build still runs on EAS, when the release runs again, then it says so and starts no second build", async () => {
    const { context, builds, ran, output, statuses } = starting({ native: "native-2" });
    await startRelease(context, ON);
    const running = { ...FRESH, status: "IN_PROGRESS" };
    builds.ios.unshift(running);
    builds.android.unshift(running);

    await startRelease(context, ON);

    expect(output.text).toContain("mobile@3.1.0-preview.0 is still shipping to preview");
    expect(ran).toHaveLength(1);
    expect(statuses()).toEqual(["mobile@3.1.0-preview.0 eas/preview in-progress"]);
  });

  it("given both builds were submitted, when the release runs again, then its record is closed as done", async () => {
    const { context, builds, submissions, ran, statuses, prompter } = starting({
      native: "native-2",
    });
    await startRelease(context, ON);
    prompter.answer(null);
    builds.ios.unshift(FRESH);
    builds.android.unshift(FRESH);
    submissions.ios.push({ build: "ios-0", status: "FINISHED" });
    submissions.android.push({ build: "android-0", status: "FINISHED" });

    await startRelease(context, ON);

    expect(ran).toHaveLength(1);
    expect(statuses()).toEqual(["mobile@3.1.0-preview.0 eas/preview success"]);
  });

  it("given EAS has no build of it, when the release runs again, then it asks if the command still runs, and starts no second build", async () => {
    const { context, ran, statuses, prompter } = starting({ native: "native-2" });
    await startRelease(context, ON);
    prompter.answer("running");

    await startRelease(context, ON);

    expect(prompter.asked.at(-1)).toBe(
      "Is mobile@3.1.0-preview.0 still shipping, such as in another terminal?",
    );
    expect(ran).toHaveLength(1);
    expect(statuses()).toEqual(["mobile@3.1.0-preview.0 eas/preview in-progress"]);
  });

  it("given only the Android build failed, when the release runs again, then the same version builds for Android alone", async () => {
    const { context, builds, submissions, ran, statuses, prompter } = starting({
      native: "native-2",
    });
    await startRelease(context, ON);
    builds.ios.unshift(FRESH);
    builds.android.unshift({ ...FRESH, status: "ERRORED" });
    submissions.ios.push({ build: "ios-0", status: "FINISHED" });
    prompter.answer({ mobile: "preview" }, true, true);

    await startRelease(context, ON);

    expect(ran.map(({ line }) => line).slice(1)).toEqual([
      "exec eas build --profile preview --platform android --auto-submit --no-wait",
    ]);
    expect(statuses()).toEqual([
      "mobile@3.1.0-preview.0 eas/preview failed",
      "mobile@3.1.0-preview.0 eas/preview in-progress",
    ]);
  });

  it("given eas.json asks for a commit, when the app ships, then it says which setting to change and nothing starts", async () => {
    const { context, ran, output, statuses } = starting({ eas: { cli: { requireCommit: true } } });

    const ok = await startRelease(context, ON);

    expect(ok).toBe(false);
    expect(output.text).toContain("set `cli.requireCommit` to false");
    expect(ran).toEqual([]);
    expect(statuses()).toEqual([]);
  });
});

describe("Feature: what testers saw, before users get it", () => {
  const onPreview = async (failedInstalls: number) => {
    const world = starting();
    await startRelease(world.context, ON);
    world.prompter.asked.length = 0;
    world.updates.push({ group: "g1" });
    world.launches.ios = { installs: 3, failedInstalls: 0 };
    world.launches.android = { installs: 12, failedInstalls };
    return world;
  };

  it("given the update crashed once on preview, when promoting, then it shows the launches, asks before going on and stops when refused", async () => {
    const { context, output, prompter, ran } = await onPreview(1);
    prompter.answer(["mobile"], false);

    await promoteRelease(context, ON);

    expect(output.text).toContain("Android 12 launches, 1 crash");
    expect(prompter.asked).toEqual([
      "What do you want to promote to production?",
      expect.stringContaining("Promote anyway?"),
    ]);
    expect(ran).toHaveLength(1);
  });

  it("given the update ran with no crash on preview, when promoting, then it shows the launches and goes on to its users", async () => {
    const { context, output, prompter } = await onPreview(0);
    prompter.answer(["mobile"], null);

    await promoteRelease(context, ON);

    expect(output.text).toContain("iOS 3 launches, 0 crashes");
    expect(prompter.asked).toEqual([
      "What do you want to promote to production?",
      'Promote mobile 3.1.0 to production? Type "production":',
    ]);
  });
});

describe("Feature: a mobile app reaches its users", () => {
  /** Main once the release PR of 3.1.0 merged, narrowed to the last step as a promote does. */
  const released = (binary: string) => {
    const world = setUp();
    const { release } = world.context;
    const units = release.units.map((unit) => ({ ...unit, version: "3.1.0" }));
    world.context.release = {
      ...release,
      units,
      appFlow: { path: ["production"], users: "production" },
      step: { name: "production", test: false, users: true, paths: ["preview", "production"] },
    };
    world.source.seed({ tags: { "mobile@3.1.0": HEAD } });
    workspace?.write(
      VERSION_FILE,
      JSON.stringify({ preview: { version: "2.9.0" }, production: { version: binary } }),
    );
    return world;
  };
  const users = { profile: "production", commit: "c0" };

  it("given the release PR moved the binary version, when it ships, then EAS builds it and the record waits for EAS", async () => {
    const { context, builds, ran, statuses, prompter } = released("3.1.0");
    builds.ios = [users];
    builds.android = [users];
    prompter.answer("production", true);

    await shipTo(context, "production", ON);

    expect(ran.map(({ line }) => line)).toEqual([
      "exec eas build --profile production --platform all --auto-submit --no-wait",
    ]);
    expect(statuses()).toEqual(["mobile@3.1.0 eas/production in-progress"]);
  });

  it("given its update reaches 10% of users, when it ships again, then shiplane asks how far it should go", async () => {
    const { context, builds, updates, prompter } = released("3.0.0");
    builds.ios = [users];
    builds.android = [users];
    updates.push({ group: "g1", rolloutPercentage: 10 });
    prompter.answer("production", "stay");

    await shipTo(context, "production", ON);

    expect(prompter.asked.join("\n")).toContain("How far should mobile@3.1.0 go on production?");
  });
});

describe("Feature: trying a mobile branch", () => {
  const onBranch = (options: Parameters<typeof setUp>[0] = {}) => {
    const world = setUp(options);
    world.source.seed({ position: { branch: "feat/login", head: HEAD, originMain: "c0" } });
    world.context.services.sourceControl.pushedHead = () => Promise.resolve(HEAD);
    return world;
  };

  it("given the native layer testers have, when a branch is tried, then its update is on its own EAS branch, never through the step's script", async () => {
    const { context, prompter, ran, output, statuses } = onBranch();
    prompter.answer(["mobile"]);

    const ok = await tryBranch(context, ON);

    expect(ok).toBe(true);
    expect(ran).toEqual([
      {
        line: "exec eas update --branch login --message mobile@3.1.0-login.c1c1c1c --environment preview --non-interactive",
        version: "3.0.0",
        packageVersion: "3.1.0",
      },
    ]);
    expect(output.text).toContain("EAS branch login");
    expect(statuses()).toEqual([`${HEAD} eas/try success`]);
  });

  it("given native code changed, when a branch is tried, then the app is left out and says why", async () => {
    const { context, ran, output } = onBranch({ native: "native-2" });

    await tryBranch(context, ON);

    expect(output.text).toContain(
      "mobile left out: its native code changed, an update can't carry it",
    );
    expect(ran).toEqual([]);
  });
});

describe("Feature: a release takes down the finished mobile tries", () => {
  const DELETE = "pnpm exec eas branch:delete login --non-interactive";
  const MERGED = {
    how: "merged",
    at: "2026-10-12T08:55:00Z",
    into: "main",
    commit: "m1",
  } as const;

  /** A branch tried, then merged, and main about to go to the preview. */
  const merged = async () => {
    const world = setUp();
    const { context, source, host, prompter, shell } = world;
    source.seed({ position: { branch: "feat/login", head: HEAD, originMain: "c0" } });
    context.services.sourceControl.pushedHead = () => Promise.resolve(HEAD);
    prompter.answer(["mobile"], { mobile: "preview" });
    await tryBranch(context, ON);
    host.seed({ endedPrs: { "feat/login": MERGED } });
    source.seed({ position: { branch: "main", head: HEAD, originMain: HEAD } });
    const deleted = () => shell.calls.filter(({ args }) => args.includes("branch:delete"));
    return { ...world, deleted };
  };

  it("given a merged branch, when the app ships, then its EAS branch is deleted, read as the step it was based on", async () => {
    const { context, deleted, output, shell } = await merged();

    expect(await startRelease(context, ON)).toBe(true);

    expect(shell.shielded).toContain(DELETE);
    expect(deleted()).toHaveLength(1);
    expect(deleted()[0]?.cwd).toMatch(/apps\/mobile$/);
    expect(deleted()[0]?.env).toMatchObject({ APP_VARIANT: "preview" });
    expect(output.text).toContain("removed the try mobile of feat/login");
  });

  it("given an EAS branch someone deleted by hand, when the app ships, then the try counts as removed", async () => {
    const { context, output, shell } = await merged();
    shell.seed(DELETE, { status: 1, stderr: "Could not find branch login on @acme/mobile\n" });

    expect(await startRelease(context, ON)).toBe(true);

    expect(output.text).toContain("removed the try mobile of feat/login");
  });

  it("given EAS refuses, when the app ships, then it says so and the release is fine", async () => {
    const { context, output, shell } = await merged();
    shell.seed(DELETE, { status: 1, stderr: "You don't have the required permissions\n" });

    expect(await startRelease(context, ON)).toBe(true);

    expect(output.text).toContain("Could not remove the try mobile of feat/login");
  });

  it("given cleanTries is false, when the app ships, then its EAS branch stays", async () => {
    const { context, deleted } = await merged();
    context.release.cleanTries = false;

    await startRelease(context, ON);

    expect(deleted()).toEqual([]);
  });
});
