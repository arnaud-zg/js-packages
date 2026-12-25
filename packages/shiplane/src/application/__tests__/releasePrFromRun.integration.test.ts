import type { Quest } from "maturity-score/decide";
import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import type { WorldUnit } from "./pathWorld";
import { RELEASE_BRANCH_PREFIX } from "../../domain/releasePr";
import { planTagged, shipTagged } from "../shipStep";
import { pathWorld } from "./pathWorld";

// A run of the ship workflow on the last step, with `autoRelease` there, when no release PR moved
// the version yet: the run opens it, merges it, tags the version and ships it, with nobody to ask.

const AUTO: ReleasePath = [
  { name: "preview", autoRelease: true },
  { name: "production", autoRelease: true },
];
const API = { name: "api" };
const WEB = { name: "web" };

/** A runner on main, as the ship workflow starts it; a release PR stays open until it is merged. */
const onRunner = (units: readonly WorldUnit[], path = AUTO) => {
  const world = pathWorld(path, units, { yes: true, interactive: false });
  world.context.options.ci = true;
  const { host } = world;
  const create = host.createPr;
  host.createPr = async (pr) => {
    const created = await create(pr);
    host.seed({ prStates: { [created.number]: ["OPEN"] } });
    return created;
  };
  const run = (names: readonly string[], step = "production") =>
    shipTagged(world.context, step, { names, asked: true });
  const merged = () => host.received.filter(({ type }) => type === "merge");
  const finalTags = () =>
    world.source.received.flatMap((event) =>
      event.type === "tag" && !event.name.includes("-preview.") ? [event.name] : [],
    );
  const toUsers = () => world.shipped().filter((line) => line.includes("fake/production"));
  return { ...world, run, merged, finalTags, toUsers };
};

/** The same, once preview ran every unit. */
const previewed = async (units: readonly WorldUnit[], path = AUTO) => {
  const world = onRunner(units, path);
  expect(
    await world.run(
      units.map(({ name }) => name),
      "preview",
    ),
  ).toBe(true);
  return world;
};

type Runner = ReturnType<typeof onRunner>;

const nothingWritten = (world: Runner) => {
  expect(world.opened()).toEqual([]);
  nothingReleased(world);
};

const nothingReleased = (world: Runner) => {
  expect(world.merged()).toEqual([]);
  expect(world.finalTags()).toEqual([]);
  expect(world.toUsers()).toEqual([]);
};

const withBuild = (world: Runner, name: string) =>
  world.files.write(
    `apps/${name}/package.json`,
    `${JSON.stringify({ name: `@acme/${name}`, version: "1.2.0", scripts: { build: "vite build" } }, null, 2)}\n`,
  );

const unmet: Quest = { check: () => Promise.resolve({ met: false, evidence: "#12 is open" }) };

describe("Feature: one run takes an app from main to its users", () => {
  it("given preview ran the code, when a run names the app, then its release PR is opened, merged, tagged and shipped", async () => {
    const world = await previewed([API]);

    expect(await world.run(["api"])).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect(world.merged()).toHaveLength(1);
    expect(world.finalTags()).toEqual(["api@1.3.0"]);
    expect(await world.host.releasedTags()).toContain("api@1.3.0");
    expect(world.toUsers()).toEqual(["api@1.3.0 fake/production success"]);
    expect(world.asked).toEqual([]);
  });

  it("given two apps waiting, when a run names one, then the other keeps its version", async () => {
    const world = await previewed([API, WEB]);

    expect(await world.run(["api"])).toBe(true);

    expect(world.finalTags()).toEqual(["api@1.3.0"]);
    expect(world.context.release.units.map(({ name, version }) => `${name} ${version}`)).toEqual([
      "api 1.3.0",
      "web 1.2.0",
    ]);
  });

  it("given the deploy failed, when the run starts again, then there is no second release PR", async () => {
    const world = await previewed([API]);
    world.shell.seedOnce("echo deploy acme-api", { status: 1 });
    expect(await world.run(["api"])).toBe(false);

    expect(await world.run(["api"])).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect(world.finalTags()).toEqual(["api@1.3.0"]);
    expect(world.toUsers().at(-1)).toBe("api@1.3.0 fake/production success");
  });

  it("given nothing new, when the run starts, then it opens no release PR and passes", async () => {
    const world = onRunner([{ name: "api", bump: null }]);

    expect(await world.run(["api"])).toBe(true);

    expect(world.output.text).toContain("nothing new to release");
    nothingWritten(world);
  });
});

describe("Feature: what stops the run before it writes anything", () => {
  it("given preview never ran this code, then it names preview", async () => {
    const world = onRunner([API]);

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("preview never ran this code, and is required first");
    nothingWritten(world);
  });

  it("given a build that fails, then it opens no release PR", async () => {
    const world = await previewed([API]);
    withBuild(world, "api");
    world.shell.seed("npm run build", { status: 1, stderr: "type error" });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("type error");
    nothingWritten(world);
  });

  it("given files nobody committed, then they never reach the release PR", async () => {
    const world = await previewed([API]);
    world.source.seed({ changed: ["apps/api/generated.ts"] });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("apps/api/generated.ts");
    nothingWritten(world);
  });

  it("given a quest not met, then it says why", async () => {
    const world = await previewed(
      [API],
      [
        { name: "preview", autoRelease: true },
        { name: "production", autoRelease: true, quests: { "Bug free": unmet } },
      ],
    );

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("#12 is open");
    nothingWritten(world);
  });

  it("given main moved since the run started, then it asks for a new run", async () => {
    const world = await previewed([API]);
    world.source.seed({ position: { branch: "main", head: "c1", originMain: "c2" } });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("main moved since this run started");
    nothingWritten(world);
  });

  it("given a release PR open already, then it names it and merges nothing", async () => {
    const world = await previewed([API]);
    world.host.seed({
      openPrs: [
        {
          branch: `${RELEASE_BRANCH_PREFIX}earlier`,
          pr: { number: 7, url: "https://host.test/acme/repo/pull/7", head: "sha-7" },
        },
      ],
    });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("#7");
    nothingWritten(world);
  });

  it("given an app that moves along unnamed, then it asks to name it too", async () => {
    const world = await previewed([API, WEB]);
    world.drags("api", "web");

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("web");
    expect(world.output.text).toContain("name it too");
    nothingWritten(world);
  });
});

describe("Feature: a merge that does not go through ships nothing", () => {
  it("given the host never allows it, then the run gives up and leaves the PR open", async () => {
    const world = await previewed([API]);
    world.host.refuseMerge(...Array.from({ length: 100 }, () => "a review is required"));

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("a review is required");
    expect(world.output.text).toContain("Merge it, then start the run again");
    expect(world.opened()).toHaveLength(1);
    nothingReleased(world);
  });

  it("given the host allows it later, then the run goes on", async () => {
    const world = await previewed([API]);
    world.host.refuseMerge("a check still runs", "a check still runs");

    expect(await world.run(["api"])).toBe(true);

    expect(world.toUsers()).toEqual(["api@1.3.0 fake/production success"]);
  });

  it("given the PR conflicts, then it does not wait", async () => {
    const world = await previewed([API]);
    world.host.seed({ conflicting: [1800] });

    expect(await world.run(["api"])).toBe(false);

    expect(world.host.polled).toEqual([]);
    nothingReleased(world);
  });

  it("given a person closes it, then nothing ships", async () => {
    const world = await previewed([API]);
    const create = world.host.createPr;
    world.host.createPr = async (pr) => {
      const created = await create(pr);
      world.host.seed({ prStates: { [created.number]: ["CLOSED"] } });
      return created;
    };

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("was closed");
    nothingReleased(world);
  });

  it("given the app changed on main while the PR merged, then nothing is tagged", async () => {
    const world = await previewed([API]);
    const load = world.context.load;
    world.context.load = async () => {
      const release = await load();
      world.merge(["api"]);
      return release;
    };

    expect(await world.run(["api"])).toBe(false);

    expect(world.finalTags()).toEqual([]);
    expect(world.toUsers()).toEqual([]);
  });
});

describe("Feature: a person still merges where the config says so", () => {
  it("given an approval is required, then the run says to merge the release PR first", async () => {
    const world = await previewed([API]);
    world.context.release.flow = { ...world.context.release.flow, approval: "required" };

    expect(await world.run(["api"])).toBe(true);

    expect(world.output.text).toContain("1.3.0 is not released yet: merge its release PR first");
    nothingWritten(world);
  });

  it("given no autoRelease on the last step, then no release PR is opened", async () => {
    const world = await previewed([API], [{ name: "preview", autoRelease: true }, "production"]);

    await world.run(["api"]);

    nothingWritten(world);
  });
});

describe("Feature: a dry run says all it would do", () => {
  it("given no release PR yet, then it names each step and writes nothing", async () => {
    const world = await previewed([API]);

    expect(await planTagged(world.context, "production", { names: ["api"], asked: true })).toBe(
      true,
    );

    expect(world.output.text).toContain(
      "api@1.3.0 would get its release PR, merged by this run, then its tag, then ship to production",
    );
    nothingWritten(world);
  });
});
