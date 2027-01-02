import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import type { WorldUnit } from "./pathWorld";
import { startRelease } from "../releaseOnPath";
import { planTagged, shipTagged } from "../shipStep";
import { pathWorld } from "./pathWorld";

// A run names an app. What shares its changeset and what it uses goes with it, so no changeset is
// cut in two: the app would ship their code while their versions and changelogs stay behind.

const USERS: ReleasePath = [{ name: "production", autoRelease: true }];
/** A version goes to preview first, then to users. */
const PREVIEW_FIRST: ReleasePath = [
  { name: "preview", autoRelease: true },
  { name: "production", autoRelease: true },
];
const APP = { name: "mobile", changeset: "advice" };
const ADVICE = { name: "advice-kit", internal: true, changeset: "advice" };

const onRunner = (
  units: readonly WorldUnit[],
  uses: Record<string, string[]> = {},
  path: ReleasePath = USERS,
) => {
  const world = pathWorld(path, units, { yes: true, interactive: false });
  world.context.options.ci = true;
  world.versioning.dependencies = () =>
    Promise.resolve(
      Object.fromEntries(
        units.map(({ name }) => [
          `@acme/${name}`,
          (uses[name] ?? []).map((used) => `@acme/${used}`),
        ]),
      ),
    );
  const named = { names: ["mobile"], asked: true };
  const tagged = () =>
    world.source.received.flatMap((event) => (event.type === "tag" ? [event.name] : [])).sort();
  const held = () =>
    world.versioning.applied.flatMap((applied) =>
      applied.held.flatMap(({ releases }) => releases.map(({ name }) => name)),
    );
  const elsewhere = (unit: string) => {
    world.context.release = {
      ...world.context.release,
      modules: world.context.release.modules.map((module) =>
        module.name.endsWith(`-${unit}`) ? { ...module, provider: "elsewhere" } : module,
      ),
    };
  };
  return {
    ...world,
    tagged,
    held,
    elsewhere,
    run: (step = "production") => shipTagged(world.context, step, named),
    dryRun: (step = "production") => planTagged(world.context, step, named),
  };
};

describe("Feature: a run releases a changeset whole", () => {
  it("given a changeset naming an app and a package, when a run names the app, then both get their version and nothing is held back", async () => {
    const world = onRunner([APP, ADVICE]);

    expect(await world.run()).toBe(true);

    expect(world.tagged()).toEqual(["advice-kit@1.3.0", "mobile@1.3.0"]);
    expect(world.held()).toEqual([]);
    expect(world.opened()).toHaveLength(1);
    expect(world.shipped()).toEqual(["mobile@1.3.0 fake/production success"]);
    expect(world.output.text).toContain("advice-kit goes too: released with mobile");
  });

  it("given the app uses a package with its own changeset, then that package goes too", async () => {
    const world = onRunner([APP, { name: "ui", internal: true }], { mobile: ["ui"] });

    expect(await world.run()).toBe(true);

    expect(world.tagged()).toEqual(["mobile@1.3.0", "ui@1.3.0"]);
    expect(world.output.text).toContain("ui goes too: mobile uses it");
  });

  it("given only a package the app uses changed, then the run releases both", async () => {
    const world = onRunner([
      { ...APP, bump: null },
      { name: "ui", internal: true },
    ]);
    world.drags("ui", "mobile");
    world.versioning.dependencies = () =>
      Promise.resolve({ "@acme/mobile": ["@acme/ui"], "@acme/ui": [] });

    expect(await world.run()).toBe(true);

    expect(world.tagged()).toEqual(["mobile@1.2.1", "ui@1.3.0"]);
  });

  it("given an app on another destination in the same changeset, then it waits, its line kept, and the run says so", async () => {
    const world = onRunner([APP, ADVICE, { name: "admin", changeset: "advice" }]);
    world.elsewhere("admin");

    expect(await world.run()).toBe(true);

    expect(world.tagged()).toEqual(["advice-kit@1.3.0", "mobile@1.3.0"]);
    expect(world.held()).toEqual(["@acme/admin"]);
    expect(world.output.text).toContain(
      "admin waits: released with mobile, but it ships to elsewhere",
    );
  });

  it("given only a package that ships elsewhere changed, then the run opens no release PR and passes", async () => {
    const world = onRunner([{ ...APP, bump: null }, { name: "sdk" }]);
    world.drags("sdk", "mobile");
    world.versioning.dependencies = () =>
      Promise.resolve({ "@acme/mobile": ["@acme/sdk"], "@acme/sdk": [] });
    const planned = world.versioning.plan;
    // Held back, the package moves nobody.
    world.versioning.plan = async (added, held, ...rest) =>
      held.length > 0 ? { changesets: [], releases: [] } : planned(added, held, ...rest);
    world.elsewhere("sdk");

    expect(await world.run()).toBe(true);

    expect(world.opened()).toEqual([]);
    expect(world.output.text).toContain("only what it uses changed, and that waits");
  });

  it("given a unit with no link, then it keeps waiting", async () => {
    const world = onRunner([APP, ADVICE, { name: "blog" }]);

    expect(await world.run()).toBe(true);

    expect(world.tagged()).not.toContain("blog@1.3.0");
    expect(world.output.text).not.toContain("blog goes too");
  });

  it("given a dry run, then it names what goes and writes nothing", async () => {
    const world = onRunner([APP, ADVICE]);

    expect(await world.dryRun()).toBe(true);

    expect(world.output.text).toContain("advice-kit goes too: released with mobile");
    expect(world.output.text).toContain("advice-kit@1.3.0 would get its release PR");
    expect(world.opened()).toEqual([]);
    expect(world.tagged()).toEqual([]);
  });
});

describe("Feature: a package nothing deploys goes with the app, whatever step the release starts at", () => {
  const UI = { name: "ui", internal: true };
  const previewFirst = (units: readonly WorldUnit[] = [APP, ADVICE, UI]) =>
    onRunner(units, { mobile: ["ui"] }, PREVIEW_FIRST);

  it("given a path with preview first, when a dry run names the app on preview, then its packages go too and none waits", async () => {
    const world = previewFirst();

    expect(await world.dryRun("preview")).toBe(true);

    expect(world.output.text).toContain("advice-kit goes too: released with mobile");
    expect(world.output.text).toContain("ui goes too: mobile uses it");
    expect(world.output.text).toMatch(/advice-kit@1\.3\.0 would get .*, then its tag$/m);
    expect(world.output.text).toMatch(/mobile@1\.3\.0 would get .*, then ship to preview$/m);
    expect(world.output.text).not.toContain("waits");
    expect(world.opened()).toEqual([]);
    expect(world.tagged()).toEqual([]);
  });

  it("when a run releases the app on preview, then one release PR moves all three, each gets its tag, and only the app deploys", async () => {
    const world = previewFirst();

    expect(await world.run("preview")).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect(world.held()).toEqual([]);
    expect(world.tagged()).toEqual(["advice-kit@1.3.0", "mobile@1.3.0", "ui@1.3.0"]);
    expect(world.shipped()).toEqual(["mobile@1.3.0 fake/preview success"]);
  });

  it("when a later run takes the app to production, then it ships the same version, with no new release PR or tag", async () => {
    const world = previewFirst();
    await world.run("preview");
    const tags = world.tagged();

    expect(await world.run("production")).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect(world.tagged()).toEqual(tags);
    expect(world.shipped()).toEqual([
      "mobile@1.3.0 fake/preview success",
      "mobile@1.3.0 fake/production success",
    ]);
  });

  it("given the release would move an app nobody named, then the dry run stops as the run does", async () => {
    const world = previewFirst([APP, ADVICE, { name: "admin", bump: null }]);
    world.drags("advice-kit", "admin");

    expect(await world.dryRun("preview")).toBe(false);
    expect(world.output.text).toContain("admin gets a version with");

    expect(await world.run("preview")).toBe(false);
    expect(world.opened()).toEqual([]);
  });

  it("given an app that deploys elsewhere in the same changeset, then it still waits", async () => {
    const world = previewFirst([APP, ADVICE, { name: "admin", changeset: "advice" }]);
    world.elsewhere("admin");

    expect(await world.run("preview")).toBe(true);

    expect(world.tagged()).toEqual(["advice-kit@1.3.0", "mobile@1.3.0"]);
    expect(world.held()).toEqual(["@acme/admin"]);
    expect(world.output.text).toContain(
      "admin waits: released with mobile, but it ships to elsewhere",
    );
  });
});

describe("Feature: at a terminal, picking an app offers what is linked to it", () => {
  const atTerminal = (path: ReleasePath) => {
    const world = pathWorld(path, [APP, ADVICE, { name: "blog" }]);
    world.versioning.dependencies = () =>
      Promise.resolve({ "@acme/mobile": ["@acme/advice-kit"], "@acme/advice-kit": [] });
    return world;
  };
  const offered = ({ prompter }: ReturnType<typeof atTerminal>) =>
    Object.values(prompter.groups)
      .flat()
      .flatMap(({ choices }) => choices);

  it("given a changeset naming an app and a package, when shiplane asks what to release, then each brings the other, and blog nothing", async () => {
    const world = atTerminal(["production"]);
    world.prompter.answer(null);

    await startRelease(world.context, { via: "local" });

    const brings = Object.fromEntries(
      offered(world).map(({ value, brings: brought }) => [value, brought]),
    );
    expect(brings).toEqual({
      mobile: [
        {
          value: "advice-kit",
          why: "same changeset as mobile",
          without: "mobile ships its code, its changelog waits",
        },
      ],
      "advice-kit": [
        {
          value: "mobile",
          why: "same changeset as advice-kit",
          without: "its part of advice-kit's changeset waits",
        },
      ],
      blog: [],
    });
  });

  it("given the person leaves the package out, then the app is released alone and the package waits", async () => {
    const world = atTerminal(["production"]);
    world.prompter.answer({ mobile: "production" }, "production", true, true);

    expect(await startRelease(world.context, { via: "local" })).toBe(true);

    expect(world.shipped()).toEqual(["mobile@1.3.0 fake/production success"]);
    expect(world.versioning.applied.at(-1)?.held.map(({ id }) => id)).toEqual(["advice", "c-blog"]);
  });
});

describe("Feature: --only releases what is named alone", () => {
  it("given a changeset naming an app and a package, when a run names the app with only, then the package waits, its line kept", async () => {
    const world = onRunner([APP, ADVICE]);
    world.context.options.only = true;

    expect(await world.run()).toBe(true);

    expect(world.tagged()).toEqual(["mobile@1.3.0"]);
    expect(world.held()).toEqual(["@acme/advice-kit"]);
    expect(world.output.text).not.toContain("goes too");
  });

  it("given the app uses a version merged and released nowhere, then it still stops: nobody could install it", async () => {
    const world = onRunner([APP, { name: "sdk", added: true }], { mobile: ["sdk"] });
    world.context.options.only = true;

    expect(await world.run()).toBe(false);

    expect(world.output.text).toContain("Name sdk too");
    expect(world.opened()).toEqual([]);
  });

  it("given a terminal, then picking an app brings nothing", async () => {
    const world = pathWorld(["production"], [APP, ADVICE]);
    world.context.options.only = true;
    world.prompter.answer(null);

    await startRelease(world.context, { via: "local" });

    const offered = Object.values(world.prompter.groups)
      .flat()
      .flatMap(({ choices }) => choices);
    expect(offered).toHaveLength(2);
    expect(offered.flatMap(({ brings = [] }) => brings)).toEqual([]);
  });
});
