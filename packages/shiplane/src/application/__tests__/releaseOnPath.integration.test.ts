import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import type { Approval } from "../../domain/releasePr";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { pathWorld } from "./pathWorld";

// The examples of the release path, as a person goes through them.

const optional = (name: string) => ({ name, optional: true });
const STAGED = [optional("staging"), "production"];
const REQUIRED = ["staging", "production"];
const THREE = [optional("testing"), "staging", "production"];
const ON = { via: "local" } as const;
const WHAT = "What do you want to release, and where?";
const TO_USERS = "What do you want to promote to production?";

type World = ReturnType<typeof pathWorld>;
/** The tree a question showed: each folder and its units, those that go with the one above indented. */
const folders = ({ prompter }: World, question: string) =>
  (prompter.groups[question] ?? []).map(({ label, choices }) => [
    label,
    choices.map((choice) => `${choice.nested ? "  " : ""}${choice.label}`),
  ]);
const choicesOf = ({ prompter }: World, question: string) =>
  (prompter.groups[question] ?? []).flatMap(({ choices }) => choices);

describe("Feature: one step, straight to users", () => {
  it("given a package with a changeset, when shiplane runs and its step is typed, then the release PR merges and 1.3.0 ships", async () => {
    // given
    const world = pathWorld(["production"], [{ name: "lib", package: true }]);
    world.prompter.answer({ lib: "production" }, "production");

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.asked).toEqual([WHAT, 'Release lib 1.3.0 to production? Type "production":']);
    expect(world.opened()).toHaveLength(1);
    expect(world.shipped()).toEqual(["lib@1.3.0 fake/production success"]);
  });

  it("given another word typed, when users are next, then nothing is opened nor shipped", async () => {
    // given
    const world = pathWorld(["production"], [{ name: "lib", package: true }]);
    world.prompter.answer({ lib: "production" }, "prod");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.opened()).toEqual([]);
    expect(world.shipped()).toEqual([]);
  });

  it("given --yes, when users are next, then it is refused", async () => {
    // given
    const world = pathWorld(["production"], [{ name: "lib", package: true }], { yes: true });

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("a person types its name, --yes is not enough");
    expect(world.shipped()).toEqual([]);
  });
});

describe("Feature: a step with autoRelease merges its own release PR, from a laptop too", () => {
  /** A release of lib from a terminal; its PR stays open until someone, or shiplane, merges it. */
  const fromLaptop = (path: ReleasePath, step: string, approval: Approval = "none") => {
    const world = pathWorld(path, [{ name: "lib", package: true }]);
    world.context.release = {
      ...world.context.release,
      flow: { ...world.context.release.flow, approval },
    };
    const { host, prompter } = world;
    const create = host.createPr;
    host.createPr = async (pr) => {
      const created = await create(pr);
      host.seed({ prStates: { [created.number]: ["OPEN", "MERGED"] } });
      return created;
    };
    prompter.answer({ lib: step }, ...(step === "production" ? [step] : []));
    const merged = () => host.received.filter(({ type }) => type === "merge");
    return { ...world, merged, run: () => startRelease(world.context, ON) };
  };
  const auto = (name: string) => ({ name, autoRelease: true });

  it("given autoRelease on production, when its name is typed, then nothing else is asked: the PR merges and 1.3.0 ships", async () => {
    const world = fromLaptop([auto("production")], "production");

    expect(await world.run()).toBe(true);

    expect(world.asked).toEqual([WHAT, 'Release lib 1.3.0 to production? Type "production":']);
    expect(world.merged()).toHaveLength(1);
    expect(world.output.text).toContain("Open the release PR, then merge it once");
    expect(world.shipped()).toEqual(["lib@1.3.0 fake/production success"]);
  });

  it.each<[string, ReleasePath, string, Approval]>([
    ["no autoRelease", ["production"], "production", "none"],
    ["autoRelease on another step only", ["staging", auto("production")], "staging", "none"],
    ["an approval required", [auto("production")], "production", "required"],
  ])(
    "given %s, when a release starts, then shiplane leaves the merge to a person",
    async (_, path, step, approval) => {
      const world = fromLaptop(path, step, approval);

      await world.run();

      expect(world.opened()).toHaveLength(1);
      expect(world.merged()).toEqual([]);
    },
  );
});

describe("Feature: tested first, then users", () => {
  it("given an app, when it starts, then its version ships to staging once the person picked what and where", async () => {
    // given
    const world = pathWorld(REQUIRED, [{ name: "site" }]);

    // when
    world.prompter.answer({ site: "staging" });
    await startRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([WHAT]);
    expect(folders(world, WHAT)).toEqual([["apps/", ["site"]]]);
    expect(choicesOf(world, WHAT)[0]?.steps).toEqual([
      { value: "staging", label: "staging", hint: "" },
      {
        value: "production",
        label: "production",
        disabled: true,
        hint: "not yet: staging is required first",
        example: [
          "Example: pnpm shiplane --to staging, then pnpm shiplane --to production",
          'To allow skipping, in releasePath: { name: "staging", optional: true }',
        ],
      },
    ]);
    expect(world.shipped()).toEqual(["site@1.3.0 fake/staging success"]);
    expect(world.opened()).toHaveLength(1);
    expect(world.output.text).toContain("Next: pnpm shiplane promote");
  });

  it("given staging.0 and a fix merged since, when shiplane runs again, then staging.1 ships", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "site" }]);
    world.prompter.answer({ site: "staging" }, { site: "staging" });
    await startRelease(world.context, ON);
    world.merge(["site"]);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped()).toEqual([
      "site@1.3.0-staging.0 fake/staging success",
      "site@1.3.0-staging.1 fake/staging success",
    ]);
  });

  it("given staging runs main, when it is promoted, then the release PR merges and users get 1.3.0", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "site" }]);
    world.prompter.answer({ site: "staging" });
    await startRelease(world.context, ON);
    world.prompter.answer(["site"], "production");

    // when
    const ok = await promoteRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.output.text).toContain("✓ staging runs site@1.3.0-staging.0");
    expect(world.asked.slice(1)).toEqual([
      TO_USERS,
      'Promote site 1.3.0 to production? Type "production":',
    ]);
    expect(world.opened()).toHaveLength(1);
    expect(world.shipped().at(-1)).toBe("site@1.3.0 fake/production success");
  });

  it("given staging runs main, when shiplane runs again, then it offers to take it to users, the same list as promote", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "site" }]);
    world.prompter.answer({ site: "staging" });
    await startRelease(world.context, ON);
    world.prompter.answer({ site: "production" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    const [site] = choicesOf(world, WHAT);
    expect(site?.hint).toBe("on staging");
    expect(site?.steps?.map(({ value }) => value)).toEqual(["production"]);
    expect(world.shipped().at(-1)).toBe("site@1.3.0 fake/production success");
  });

  it("given --yes and staging runs main, when shiplane runs again, then it ships nothing and names the next command", async () => {
    // given
    const world = pathWorld(REQUIRED, [{ name: "site" }], { yes: true });
    await startRelease(world.context, ON);

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.shipped()).toHaveLength(1);
    expect(world.output.text).toContain("✓ Staging runs everything on main.");
    expect(world.output.text).toContain("Next: pnpm shiplane promote");
  });

  it("given nothing new on main, when shiplane runs, then users have everything", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "site", bump: null }]);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("✓ Production runs everything on main.");
  });
});

describe("Feature: steps a release may skip", () => {
  it("given a first release, when the person picks staging, then picking is the consent to skip testing", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api", first: true }]);
    world.prompter.answer({ api: "staging" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([WHAT]);
    expect(world.shipped()).toEqual(["api@1.3.0 fake/staging success"]);
  });

  it("given testing runs main and staging is required, when shiplane runs, then the version is made at staging", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api", first: true }]);
    world.prompter.answer({ api: "testing" }, { api: "staging" });
    await startRelease(world.context, ON);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped()).toEqual([
      "api@1.3.0-testing.0 fake/testing success",
      "api@1.3.0 fake/staging success",
    ]);
  });

  it("given testing runs main and staging is required, when it is promoted, then nothing is offered and it names shiplane", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api", first: true }]);
    world.prompter.answer({ api: "testing" });
    await startRelease(world.context, ON);
    expect(world.output.lines.at(-1)).toBe("  Next: pnpm shiplane");

    // when
    await promoteRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([WHAT]);
    expect(world.output.text).toContain(
      "Nothing can go to production yet: staging is required first.",
    );
    expect(world.output.text).toContain('{ name: "staging", optional: true }');
    expect(world.output.lines.at(-1)).toBe("  Next: pnpm shiplane");
    expect(world.shipped()).toHaveLength(1);
  });

  it("given --to staging, when testing never ran it, then it says so and ships", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api" }]);
    world.prompter.answer(["api"]);

    // when
    await startRelease(world.context, { ...ON, to: "staging" });

    // then
    expect(world.output.text).toContain("Skips testing: never tested there");
    expect(world.shipped()).toEqual(["api@1.3.0 fake/staging success"]);
  });

  it("given --to production, when staging is required and has not run it, then it stops and names staging", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api" }]);

    // when
    const ok = await startRelease(world.context, { ...ON, to: "production" });

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("Can't go to production yet: staging is required first.");
    expect(world.output.text).toContain("pnpm shiplane --to staging");
  });

  it("given --yes and --to staging, when testing is skipped, then an optional step holds nothing back", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api" }], { yes: true });

    // when
    const ok = await startRelease(world.context, { ...ON, to: "staging" });

    // then
    expect(ok).toBe(true);
    expect(world.output.text).toContain("Skips testing: never tested there");
    expect(world.shipped()).toEqual(["api@1.3.0 fake/staging success"]);
  });

  it("given --yes and several steps possible, when none is named, then it stops and says to name one", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api" }], { yes: true });
    world.source.seed({
      tags: { "api@1.2.0": "c0", "api@1.2.0-staging.0": "c0" },
    });

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("testing and staging are possible: name one with --to.");
    expect(world.output.text).toContain("pnpm shiplane --to testing");
    expect(world.output.text).toContain("pnpm shiplane --to staging");
    expect(world.shipped()).toEqual([]);
  });

  it("given --yes and the step named, when it skips nothing, then it ships there with no question", async () => {
    // given
    const world = pathWorld(THREE, [{ name: "api" }], { yes: true });

    // when
    await startRelease(world.context, { ...ON, to: "testing" });

    // then
    expect(world.asked).toEqual([]);
    expect(world.shipped()).toEqual(["api@1.3.0-testing.0 fake/testing success"]);
  });

  it("given --yes and one step possible, when the wait ends, then it says the step and ships there", async () => {
    // given
    const world = pathWorld(REQUIRED, [{ name: "api" }], { yes: true });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("Going to staging: api 1.3.0, the only step possible");
    expect(world.shipped()).toEqual(["api@1.3.0 fake/staging success"]);
  });

  it("given --yes and one step possible, when Esc is pressed during the wait, then nothing ships", async () => {
    // given
    const world = pathWorld(REQUIRED, [{ name: "api" }], { yes: true });
    world.prompter.press("escape");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("Nothing shipped.");
    expect(world.shipped()).toEqual([]);
  });

  it("given --yes and no terminal, when one step is possible, then it says the step and ships with no wait", async () => {
    // given
    const world = pathWorld(REQUIRED, [{ name: "api" }], { yes: true, interactive: false });
    world.prompter.press("escape");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("Going to staging: api 1.3.0, the only step possible");
    expect(world.shipped()).toEqual(["api@1.3.0 fake/staging success"]);
  });
});

describe("Feature: apps and packages together", () => {
  it("given an app and a package, when both are picked, then both ship to staging and go to users in one promote", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }, { name: "sdk", package: true }]);
    world.prompter.answer({ api: "staging", sdk: "staging" });
    world.prompter.answer(["api", "sdk"], "production");
    await startRelease(world.context, ON);

    // when
    await promoteRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([
      WHAT,
      TO_USERS,
      'Promote api and sdk to production? Type "production":',
    ]);
    expect(world.output.text).toContain("npm i @acme/sdk@staging");
    expect(world.shipped()).toEqual([
      "api@1.3.0-staging.0 fake/staging success",
      "sdk@1.3.0-staging.0 fake/staging success",
      "api@1.3.0 fake/production success",
      "sdk@1.3.0 fake/production success",
    ]);
  });

  it("given two packages on staging, when only one is picked to promote, then users get that one and the other can go later", async () => {
    // given
    const world = pathWorld(STAGED, [
      { name: "cli", package: true },
      { name: "sdk", package: true },
    ]);
    world.prompter.answer({ cli: "staging", sdk: "staging" });
    world.prompter.answer(["sdk"], "production");
    world.prompter.answer(["cli"], "production");
    await startRelease(world.context, ON);

    // when
    await promoteRelease(world.context, ON);

    // then
    expect(world.asked.slice(1)).toEqual([
      TO_USERS,
      'Promote sdk 1.3.0 to production? Type "production":',
    ]);
    expect(world.shipped().slice(2)).toEqual(["sdk@1.3.0 fake/production success"]);

    // when
    await promoteRelease(world.context, ON);

    // then
    expect(world.shipped().slice(3)).toEqual(["cli@1.3.0 fake/production success"]);
  });

  it("given three paths, when the release goes on, then each unit joins at its own first step", async () => {
    // given
    const world = pathWorld(
      ["testing", "preview", "production"],
      [
        { name: "api" },
        { name: "mobile", path: ["preview", "production"] },
        { name: "sdk", package: true, path: ["production"] },
      ],
    );
    world.prompter.answer({ api: "testing" }, { api: "preview", mobile: "preview" });
    world.prompter.answer(["api", "mobile", "sdk"], "production");

    // when
    await startRelease(world.context, ON);
    await startRelease(world.context, ON);
    await promoteRelease(world.context, ON);

    // then
    expect(world.shipped()).toEqual([
      "api@1.3.0 fake/testing success",
      "api@1.3.0 fake/preview success",
      "mobile@1.3.0 fake/preview success",
      "api@1.3.0 fake/production success",
      "mobile@1.3.0 fake/production success",
      "sdk@1.3.0 fake/production success",
    ]);
  });
});

describe("Feature: main moved on", () => {
  it("given two changes staging never ran, when it is promoted, then it names them before the last word, and shiplane ships them to staging", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.prompter.answer({ api: "staging" }, ["api"], "no", { api: "staging" });
    await startRelease(world.context, ON);
    world.merge(["api"], "fix: one (#48)");
    world.merge(["api"], "fix: two (#49)");

    // when
    await promoteRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("No step ran 2 changes of main: #49, #48");
    expect(world.shipped()).toHaveLength(1);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped().at(-1)).toBe("api@1.3.0-staging.1 fake/staging success");
    expect(world.opened()).toEqual([]);
  });

  it("given a breaking change after staging.0, when shiplane runs, then it says the version changed and starts 2.0.0 again at 0", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.prompter.answer({ api: "staging" }, { api: "staging" });
    await startRelease(world.context, ON);
    world.merge(["api"], "feat!: break (#50)", "major");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("The next version is now 2.0.0, not 1.3.0.");
    expect(world.shipped().at(-1)).toBe("api@2.0.0-staging.0 fake/staging success");
  });

  it("given another unit changed only, when api is promoted, then it still goes to users", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }, { name: "web", bump: null }]);
    world.prompter.answer({ api: "staging" });
    await startRelease(world.context, ON);
    world.merge(["web"], "feat: new (#48)", "minor");
    world.prompter.answer(["api"], "production");

    // when
    await promoteRelease(world.context, ON);

    // then
    expect(world.shipped().at(-1)).toBe("api@1.3.0 fake/production success");
  });
});

describe("Feature: run it again", () => {
  it("given a ship that failed, when shiplane runs again, then it offers the same version", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.shell.seedOnce("echo deploy", { status: 1 });
    world.prompter.answer({ api: "staging" });
    expect(await startRelease(world.context, ON)).toBe(false);
    world.prompter.answer({ api: "staging" }, true);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("✗ api@1.3.0-staging.0 failed on staging");
    expect(world.asked.at(-1)).toBe("Ship api 1.3.0 to staging again?");
    expect(world.shipped()).toEqual([
      "api@1.3.0-staging.0 fake/staging failed",
      "api@1.3.0-staging.0 fake/staging success",
    ]);
  });

  it("given a ship still running, when shiplane or promote runs, then it says so and starts nothing", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.source.seed({ tags: { "api@1.2.0": "c0", "api@1.3.0-staging.0": "c1" } });
    world.host.leave({
      ref: "api@1.3.0-staging.0",
      destination: "fake/staging",
      commit: "c1",
      logUrl: "https://ci.example/runs/7",
    });
    world.ci.runAt = () => ({ id: "7", title: "Ship", url: "https://ci.example/runs/7" });
    world.ci.seed({ outcomes: { 7: "running" } });

    // when
    await startRelease(world.context, ON);
    await promoteRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("api@1.3.0-staging.0 is still shipping to staging");
    expect(world.shipped()).toEqual(["api@1.3.0-staging.0 fake/staging in-progress"]);
  });

  it("given the records cannot be read, when shiplane runs, then nothing ships", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.host.failDeployments(new Error("HTTP 500"));

    // when
    const run = startRelease(world.context, ON);

    // then
    await expect(run).rejects.toThrow("can't tell what each environment runs. Nothing shipped");
    expect(world.shipped()).toEqual([]);
  });

  it("given a package tested before records existed, when a fix ships, then its number follows the registry's", async () => {
    // given
    const world = pathWorld(
      [optional("alpha"), optional("rc"), "production"],
      [{ name: "lib", package: true }],
    );
    world.registry.seed({ recorded: true, published: ["@acme/lib@1.3.0-rc.13"] });
    world.prompter.answer({ lib: "rc" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([WHAT]);
    expect(world.shipped()).toEqual(["lib@1.3.0-rc.14 fake/rc success"]);
  });
});

describe("Feature: the units are asked first, and one never holds back another", () => {
  const MANY = [optional("beta"), optional("rc"), "production"];
  /** score is on rc; cli and its plugin release together, and the plugin failed there. */
  const halfShipped = async () => {
    const world = pathWorld(MANY, [{ name: "score" }, { name: "cli" }, { name: "plugin" }]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/cli", "@acme/plugin"]]);
    world.prompter.answer({ score: "rc" });
    await startRelease(world.context, ON);
    world.prompter.answer({ cli: "rc" });
    world.shell.seedOnce("echo deploy acme-plugin", { status: 1 });
    expect(await startRelease(world.context, ON)).toBe(false);
    expect(world.shipped()).toEqual([
      "score@1.3.0-rc.0 fake/rc success",
      "cli@1.3.0-rc.0 fake/rc success",
      "plugin@1.3.0-rc.0 fake/rc failed",
    ]);
    world.asked.length = 0;
    return world;
  };

  it("given score runs on rc and the plugin failed there, when shiplane runs, then each is offered, with where it can go", async () => {
    // given
    const world = await halfShipped();
    world.prompter.answer(null);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([WHAT]);
    expect(
      choicesOf(world, WHAT).map(({ value, disabled, steps }) => [
        value,
        disabled,
        steps?.map((step) => step.value),
      ]),
    ).toEqual([
      ["score", false, ["production"]],
      ["cli", false, ["beta", "rc", "production"]],
      ["plugin", false, ["beta", "rc", "production"]],
    ]);
  });

  it("given only units that always release together, when shiplane runs, then they show under each other and picking one takes the others", async () => {
    // given
    const world = pathWorld(MANY, [{ name: "cli-git" }, { name: "site" }, { name: "cli" }]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/cli", "@acme/cli-git"]]);
    world.prompter.answer({ "cli-git": "rc" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(folders(world, WHAT)).toEqual([["apps/", ["cli", "  cli-git", "site"]]]);
    const links = choicesOf(world, WHAT).map(({ together }) => together);
    expect(links[1]).toBe(links[0]);
    expect(links[2]).not.toBe(links[0]);
    expect([...world.shipped()].sort()).toEqual([
      "cli-git@1.3.0-rc.0 fake/rc success",
      "cli@1.3.0-rc.0 fake/rc success",
    ]);
  });

  it("given units on different versions, when shiplane asks what to release, then no version is shown", async () => {
    // given
    const world = pathWorld(MANY, [
      { name: "cli" },
      { name: "site" },
      { name: "fresh", first: true },
    ]);
    world.prompter.answer({ cli: "rc" });
    await startRelease(world.context, ON);
    world.merge(["cli"]);
    world.prompter.answer(null);

    // when
    await startRelease(world.context, ON);

    // then
    expect(choicesOf(world, WHAT).map(({ value, hint }) => [value, hint])).toEqual([
      ["cli", ""],
      ["site", ""],
      ["fresh", ""],
    ]);
  });

  it("given the plugin failed on rc, when score is promoted, then users get it alone, and the others say they skip rc", async () => {
    // given
    const world = await halfShipped();
    world.prompter.answer(["score"], "production");

    // when
    const ok = await promoteRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.asked).toEqual([
      TO_USERS,
      'Promote score 1.3.0 to production? Type "production":',
    ]);
    expect(choicesOf(world, TO_USERS).map(({ value, hint }) => [value, hint])).toEqual([
      ["score", "on rc"],
      ["cli", "skips beta and rc"],
      ["plugin", "skips beta and rc"],
    ]);
    expect(world.shipped().at(-1)).toBe("score@1.3.0 fake/production success");
  });

  it("given the plugin failed on rc, when shiplane runs again, then only the plugin ships, at the same version", async () => {
    // given
    const world = await halfShipped();
    world.prompter.answer({ cli: "rc" }, true);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked.at(-1)).toBe("Ship plugin 1.3.0 to rc again?");
    expect(world.shipped().slice(2)).toEqual([
      "plugin@1.3.0-rc.0 fake/rc failed",
      "plugin@1.3.0-rc.0 fake/rc success",
    ]);
  });

  it("given the plugin failed on rc and its fix merged, when shiplane runs again, then both ship at the next number", async () => {
    // given
    const world = await halfShipped();
    world.merge(["plugin"]);
    world.prompter.answer({ cli: "rc" }, true);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped().slice(3)).toEqual([
      "cli@1.3.0-rc.1 fake/rc success",
      "plugin@1.3.0-rc.1 fake/rc success",
    ]);
  });
});

describe("Feature: each picked unit goes where the person says", () => {
  const OPTIONAL = [optional("staging"), "production"];
  const api = { name: "api" };
  const site = { name: "site" };

  it("given two units picked, when each gets its own step, then both are asked before anything ships, and users come last", async () => {
    // given
    const world = pathWorld(OPTIONAL, [api, site]);
    world.prompter.answer({ api: "production", site: "staging" }, "production");

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.asked).toEqual([WHAT, 'Release api 1.3.0 to production? Type "production":']);
    expect(world.shipped()).toEqual([
      "site@1.3.0-staging.0 fake/staging success",
      "api@1.3.0 fake/production success",
    ]);
  });

  it("given a fixed group and another unit, when both are picked, then the group goes whole", async () => {
    // given
    const world = pathWorld(OPTIONAL, [{ name: "cli" }, { name: "plugin" }, site]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/cli", "@acme/plugin"]]);
    world.prompter.answer({ cli: "staging", site: "staging" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked).toEqual([WHAT]);
    expect(world.shipped()).toEqual([
      "cli@1.3.0-staging.0 fake/staging success",
      "plugin@1.3.0-staging.0 fake/staging success",
      "site@1.3.0-staging.0 fake/staging success",
    ]);
  });

  it("given the question is cancelled, when shiplane runs, then nothing ships", async () => {
    // given
    const world = pathWorld(OPTIONAL, [api, site]);
    world.prompter.answer(null);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("Nothing shipped.");
    expect(world.shipped()).toEqual([]);
  });

  it("given the last word is refused, when another unit goes to a test step, then neither ships", async () => {
    // given
    const world = pathWorld(OPTIONAL, [api, site]);
    world.prompter.answer({ api: "production", site: "staging" }, "no");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.opened()).toEqual([]);
    expect(world.shipped()).toEqual([]);
  });

  it("given api uses sdk, when sdk goes to users and api was sent to staging, then it stops rather than take api along", async () => {
    // given
    const world = pathWorld(OPTIONAL, [api, { name: "sdk", package: true }]);
    world.drags("sdk", "api");
    world.prompter.answer({ api: "staging", sdk: "production" });

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("api would go too");
    expect(world.output.text).toContain("you picked staging for it");
    expect(world.shipped()).toEqual([]);
  });

  it("given the test step fails, when users were next, then their release does not start and it says so", async () => {
    // given
    const world = pathWorld(OPTIONAL, [api, site]);
    world.shell.seedOnce("echo deploy acme-site", { status: 1 });
    world.prompter.answer({ api: "production", site: "staging" }, "production");

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("Not started: api 1.3.0 to production.");
    expect(world.opened()).toEqual([]);
    expect(world.shipped()).toEqual(["site@1.3.0-staging.0 fake/staging failed"]);
  });
});

describe("Feature: each step picked starts, whatever the runs of the one before do", () => {
  /** api picked for users and site for staging, both shipping through the CI pipeline. */
  const throughCi = () => {
    const world = pathWorld(
      [optional("staging"), "production"],
      [{ name: "api" }, { name: "site" }],
    );
    world.context.options = { ...world.context.options, watch: true };
    world.source.seed({
      files: {
        "site@1.3.0-staging.0:ci/ship.yml": "on: dispatch",
        "api@1.3.0:ci/ship.yml": "on: dispatch",
      },
    });
    world.prompter.answer({ api: "production", site: "staging" }, "production");
    return world;
  };
  const refs = ({ ci }: World) => ci.received.map(({ ref }) => ref);

  it("given the staging run still going, when it is left running, then production was started too and both pages are said", async () => {
    // given
    const world = throughCi();
    world.ci.seed({ outcomes: { "run-1": "running", "run-2": "running" } });
    world.prompter.press("q");

    // when
    const ok = await startRelease(world.context, { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(refs(world)).toEqual(["site@1.3.0-staging.0", "api@1.3.0"]);
    const { lines } = world.output;
    const next = lines.indexOf("  Now: api 1.3.0 to production");
    expect(next).toBeGreaterThan(
      lines.indexOf("  · site@1.3.0-staging.0 started  https://ci.example/runs/1"),
    );
    expect(next).toBeLessThan(lines.findIndex((line) => line.includes("Release PR")));
    expect(world.prompter.frames[0]?.[0]).toBe("  Following 2 runs on Fake CI");
    expect(world.output.text).toContain(
      "site@1.3.0-staging.0 still running  https://ci.example/runs/1",
    );
    expect(world.output.text).toContain("api@1.3.0 still running  https://ci.example/runs/2");
  });

  it("given the staging run fails, when both are followed, then production went out, the command fails and only staging is offered again", async () => {
    // given
    const world = throughCi();
    world.ci.seed({ outcomes: { "run-1": "failed" } });

    // when
    const ok = await startRelease(world.context, { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(refs(world)).toEqual(["site@1.3.0-staging.0", "api@1.3.0"]);
    expect(world.output.text).toContain("it offers site@1.3.0-staging.0 again");
    expect(world.output.text).not.toContain("offers api@1.3.0 again");
  });

  it("given runs are not followed, when both start, then the command that lists them is said", async () => {
    // given
    const world = throughCi();
    world.context.options = { ...world.context.options, watch: false };

    // when
    const ok = await startRelease(world.context, { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(refs(world)).toHaveLength(2);
    expect(world.ci.watched).toEqual([]);
    expect(world.output.text).toContain("fake-ci runs");
  });

  it("given the pipeline is slow to list runs, when both start, then each run is still matched to what it ships", async () => {
    // given
    const world = throughCi();
    const list = world.ci.startedRuns;
    let looks = 0;
    world.ci.startedRuns = async (workflow) => {
      looks += 1;
      const runs = await list(workflow);
      return looks === 1 || looks === 3 ? runs.slice(0, -1) : runs;
    };

    // when
    await startRelease(world.context, { via: "ci" });

    // then
    expect(world.output.text).toContain("site@1.3.0-staging.0 started  https://ci.example/runs/1");
    expect(world.output.text).toContain("api@1.3.0 started  https://ci.example/runs/2");
  });

  it("given two packages, one for rc and one for users, when the rc run is left running, then the other is published to users too", async () => {
    // given
    const world = pathWorld(
      [optional("rc"), "production"],
      [
        { name: "cli", package: true },
        { name: "guard", package: true },
      ],
    );
    world.context.options = { ...world.context.options, watch: true };
    world.ci.offers = () => true;
    world.source.seed({
      files: {
        "cli@1.3.0-rc.0:ci/ship.yml": "on: dispatch",
        "guard@1.3.0:ci/ship.yml": "on: dispatch",
      },
    });
    world.ci.seed({ outcomes: { "run-1": "running", "run-2": "running" } });
    world.prompter.answer({ cli: "rc", guard: "production" }, "production").press("q");

    // when
    const ok = await startRelease(world.context, { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(world.ci.received.map(({ ref, inputs }) => [ref, inputs.destination])).toEqual([
      ["cli@1.3.0-rc.0", "fake/rc"],
      ["guard@1.3.0", "fake/production"],
    ]);
  });

  it("given the release PR is closed, when staging was started before it, then its run is still followed", async () => {
    // given
    const world = throughCi();
    const open = world.host.createPr;
    world.host.createPr = async (pr) => {
      const created = await open(pr);
      world.host.seed({ prStates: { [created.number]: ["CLOSED"] } });
      return created;
    };

    // when
    await startRelease(world.context, { via: "ci" });

    // then
    expect(refs(world)).toEqual(["site@1.3.0-staging.0"]);
    expect(world.output.text).toContain("site@1.3.0-staging.0 succeeded");
  });

  it("given three steps, when the second can't start, then users get nothing and the first one's run is still followed", async () => {
    // given
    const world = pathWorld(
      [optional("staging"), optional("beta"), "production"],
      [{ name: "api" }, { name: "site" }, { name: "web" }],
    );
    world.context.options = { ...world.context.options, watch: true };
    world.source.seed({ files: { "site@1.3.0-staging.0:ci/ship.yml": "on: dispatch" } });
    world.prompter.answer({ api: "production", site: "staging", web: "beta" }, "production");

    // when
    const ok = await startRelease(world.context, { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(refs(world)).toEqual(["site@1.3.0-staging.0"]);
    expect(world.output.text).toContain("Not started: api 1.3.0 to production.");
    expect(world.output.text).toContain("site@1.3.0-staging.0 succeeded");
    expect(world.opened()).toEqual([]);
  });
});

describe("Feature: a run that shipped nothing never looks like it did", () => {
  it("given no way to ship through CI, when shiplane runs with --via ci, then the run fails and names no next step", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.prompter.answer({ api: "staging" });

    // when
    const ok = await startRelease(world.context, { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("ship it from this machine");
    expect(world.output.text).not.toContain("Next:");
    expect(world.shipped()).toEqual([]);
  });
});

describe("Feature: the step is asked, never guessed", () => {
  const MANY = [optional("alpha"), optional("beta"), optional("rc"), "production"];
  const onRc = async () => {
    const world = pathWorld(MANY, [{ name: "api" }]);
    world.prompter.answer({ api: "rc" });
    await startRelease(world.context, ON);
    world.merge(["api"]);
    return world;
  };

  it("given 1.3.0 is on rc and a fix merged, when shiplane runs, then it offers every step, shows what rc runs and selects none", async () => {
    // given
    const world = await onRc();
    world.prompter.answer({ api: "rc" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.prompter.initials).toEqual({});
    const offered = choicesOf(world, WHAT)[0]?.steps ?? [];
    expect(offered.map(({ value }) => value)).toEqual(["alpha", "beta", "rc", "production"]);
    expect(offered[2]?.hint).toMatch(/^1\.3\.0-rc\.0, .+ · continue here$/);
    expect(world.shipped().at(-1)).toBe("api@1.3.0-rc.1 fake/rc success");
  });

  it("given 1.3.0 is on rc, when the person picks beta, then beta gets it", async () => {
    // given
    const world = await onRc();
    world.prompter.answer({ api: "beta" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped().at(-1)).toBe("api@1.3.0-beta.0 fake/beta success");
  });
});

describe("Feature: what stops a release", () => {
  it("given a feature branch, when the person switches, then main is pulled and the release starts there", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.source.seed({ position: { branch: "feat/login", head: "c1", originMain: "c1" } });
    world.prompter.answer(null);

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.asked).toEqual(["You're on feat/login. Releases start from main."]);
    expect(world.shipped()).toEqual([]);
  });

  it("given --dry-run, when shiplane runs, then it shows the version and the commands, and writes nothing", async () => {
    // given
    const world = pathWorld(REQUIRED, [{ name: "api" }]);

    // when
    await startRelease(world.context, { ...ON, dryRun: true });

    // then
    expect(world.output.text).toContain("api@1.3.0 would ship to staging");
    expect(world.output.text).toContain("echo deploy acme-api api@1.3.0");
    expect(world.shipped()).toEqual([]);
    expect(world.source.received).toEqual([]);
  });
});

describe("Feature: nothing ships that the person did not pick or agree to", () => {
  const OPTIONAL = [optional("testing"), optional("staging"), "production"];
  const two = [{ name: "api" }, { name: "site" }];

  it("given two units and --to, when only one is picked, then only that one ships", async () => {
    const world = pathWorld(STAGED, two);
    world.prompter.answer(["site"]);

    await startRelease(world.context, { ...ON, to: "staging" });

    expect(world.asked).toEqual(["What do you want to release to staging?"]);
    expect(world.shipped()).toEqual(["site@1.3.0-staging.0 fake/staging success"]);
  });

  it("given two merged versions not tagged yet, when only one is picked, then the other is neither tagged nor shipped, and it is said", async () => {
    // given
    const world = pathWorld(
      ["production"],
      [
        { name: "shop", added: true },
        { name: "moved-page", added: true },
      ],
    );
    world.prompter.answer({ shop: "production" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped()).toEqual(["shop@1.2.0 fake/production success"]);
    expect(await world.source.tagCommit("moved-page@1.2.0")).toBeNull();
    expect(world.output.text).toContain("moved-page 1.2.0 is merged too, and not picked: it waits");
  });

  it("given a merged version left unpicked, when shiplane runs again, then it can still be released", async () => {
    // given
    const world = pathWorld(
      ["production"],
      [
        { name: "shop", added: true },
        { name: "moved-page", added: true },
      ],
    );
    world.prompter.answer({ shop: "production" }, "production");
    world.prompter.answer({ "moved-page": "production" }, "production");
    await startRelease(world.context, ON);

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped().slice(1)).toEqual(["moved-page@1.2.0 fake/production success"]);
  });

  it("given another unit's merged version waits, when a unit with changes is picked, then its release PR opens and only it ships", async () => {
    // given
    const world = pathWorld(
      ["production"],
      [{ name: "shop" }, { name: "moved-page", added: true }],
    );
    world.prompter.answer({ shop: "production" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.opened()).toHaveLength(1);
    expect(world.shipped()).toEqual(["shop@1.3.0 fake/production success"]);
    expect(await world.source.tagCommit("moved-page@1.2.0")).toBeNull();
  });

  /** cli uses core, which uses sdk; docs is linked to none of them. */
  const linked = (...units: Parameters<typeof pathWorld>[1]) => {
    const world = pathWorld(["production"], units);
    world.versioning.seed({
      dependencies: { "@acme/cli": ["@acme/core"], "@acme/core": ["@acme/sdk"] },
    });
    world.prompter.answer({ cli: "production" }, "production");
    return world;
  };

  it("given the unit picked depends on a merged version nobody has, when it is released, then both ship, named in the last word, and an unlinked one waits", async () => {
    // given
    const world = linked(
      { name: "cli", package: true, added: true },
      { name: "sdk", package: true, added: true },
      { name: "docs", added: true },
    );

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("+ sdk 1.2.0 goes too: what you picked depends on it");
    expect(world.asked.at(-1)).toBe('Release sdk and cli to production? Type "production":');
    expect([...world.shipped()].sort()).toEqual([
      "cli@1.2.0 fake/production success",
      "sdk@1.2.0 fake/production success",
    ]);
  });

  it("given the unit picked needs its release PR, when it is released, then the version it depends on ships with it", async () => {
    // given
    const world = linked(
      { name: "cli", package: true },
      { name: "sdk", package: true, added: true },
    );

    // when
    await startRelease(world.context, ON);

    // then
    expect([...world.shipped()].sort()).toEqual([
      "cli@1.3.0 fake/production success",
      "sdk@1.2.0 fake/production success",
    ]);
  });

  it("given the last word is refused, when a dependency would go too, then neither ships", async () => {
    // given
    const world = pathWorld(
      ["production"],
      [
        { name: "cli", package: true, added: true },
        { name: "sdk", package: true, added: true },
      ],
    );
    world.versioning.seed({ dependencies: { "@acme/cli": ["@acme/sdk"] } });
    world.prompter.answer({ cli: "production" }, "no");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.shipped()).toEqual([]);
  });

  it("given a version on staging uses another one there, when only the first is promoted, then users get both", async () => {
    // given
    const world = pathWorld(REQUIRED, [
      { name: "cli", package: true },
      { name: "sdk", package: true },
    ]);
    world.prompter.answer({ cli: "staging", sdk: "staging" });
    world.prompter.answer(["cli"], "production");
    await startRelease(world.context, ON);
    world.versioning.seed({ dependencies: { "@acme/cli": ["@acme/sdk"] } });

    // when
    await promoteRelease(world.context, ON);

    // then
    expect([...world.shipped()].sort()).toEqual([
      "cli@1.3.0 fake/production success",
      "cli@1.3.0 fake/staging success",
      "sdk@1.3.0 fake/production success",
      "sdk@1.3.0 fake/staging success",
    ]);
  });

  it("given a unit that moves with the one picked, when the release PR merges, then both ship, as the release said", async () => {
    // given
    const world = pathWorld(
      ["production"],
      [
        { name: "sdk", package: true },
        { name: "api", bump: null },
      ],
    );
    world.drags("sdk", "api");
    world.prompter.answer(["sdk"], "production");

    // when
    await startRelease(world.context, { ...ON, to: "production" });

    // then
    expect(world.shipped()).toEqual([
      "sdk@1.3.0 fake/production success",
      "api@1.2.1 fake/production success",
    ]);
  });

  it("given a fixed group and --to, when one of them is picked, then the whole group ships and nothing else", async () => {
    const world = pathWorld(STAGED, [...two, { name: "api-sdk" }]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/api", "@acme/api-sdk"]]);
    world.prompter.answer(["api-sdk"]);

    await startRelease(world.context, { ...ON, to: "staging" });

    expect([...world.shipped()].sort()).toEqual([
      "api-sdk@1.3.0-staging.0 fake/staging success",
      "api@1.3.0-staging.0 fake/staging success",
    ]);
  });

  it.each([
    ["picks nothing", []],
    ["cancels", null],
  ])("given --to, when the person %s, then nothing ships", async (_, answer) => {
    const world = pathWorld(STAGED, two);
    world.prompter.answer(answer);

    await startRelease(world.context, { ...ON, to: "staging" });

    expect(world.output.text).toContain("Nothing shipped.");
    expect(world.shipped()).toEqual([]);
  });

  it("given api runs on staging already, when --to staging asks, then api is greyed out with why and site is offered", async () => {
    const world = pathWorld(STAGED, two);
    world.prompter.answer({ api: "staging" }, null);
    await startRelease(world.context, ON);

    await startRelease(world.context, { ...ON, to: "staging" });

    const offered = choicesOf(world, "What do you want to release to staging?");
    expect(offered.map(({ value, disabled, hint }) => [value, disabled, hint])).toEqual([
      ["site", false, ""],
      ["api", true, "staging runs it"],
    ]);
  });

  it("given --to past an optional step, when it is picked, then it ships there and says what it skips", async () => {
    const world = pathWorld(OPTIONAL, [{ name: "api" }]);
    world.prompter.answer(["api"]);

    await startRelease(world.context, { ...ON, to: "staging" });

    expect(world.output.text).toContain("Skips testing: never tested there");
    expect(world.shipped()).toEqual(["api@1.3.0-staging.0 fake/staging success"]);
  });

  it("given --yes and a first release, when several steps are possible, then none is picked for the person", async () => {
    const world = pathWorld(OPTIONAL, [{ name: "api", first: true }], { yes: true });

    const ok = await startRelease(world.context, ON);

    expect(ok).toBe(false);
    expect(world.output.text).toContain("name one with --to");
    expect(world.shipped()).toEqual([]);
  });

  it("given no terminal and no --yes, when one step is possible, then nothing ships and it says to pass --yes", async () => {
    const world = pathWorld(REQUIRED, [{ name: "api" }], { interactive: false });

    const ok = await startRelease(world.context, ON);

    expect(ok).toBe(false);
    expect(world.output.text).toContain("pass --yes to run it");
    expect(world.shipped()).toEqual([]);
  });

  it("given --yes and users next, when shiplane runs, then it is refused without saying it goes there", async () => {
    const world = pathWorld(["production"], [{ name: "lib", package: true }], { yes: true });

    await startRelease(world.context, ON);

    expect(world.output.text).not.toContain("Going to production");
    expect(world.shipped()).toEqual([]);
  });

  it("given no terminal and no --yes, when one step is possible, then it does not say it goes there", async () => {
    const world = pathWorld(STAGED, [{ name: "api" }], { interactive: false });

    await startRelease(world.context, ON);

    expect(world.output.text).not.toContain("Going to staging");
  });

  it("given --yes on a feature branch, when shiplane runs, then it fails and ships nothing", async () => {
    const world = pathWorld(STAGED, [{ name: "api" }], { yes: true });
    world.source.seed({ position: { branch: "feat/login", head: "c1", originMain: "c1" } });

    const ok = await startRelease(world.context, ON);

    expect(ok).toBe(false);
    expect(world.output.text).toContain("You're on feat/login");
    expect(world.shipped()).toEqual([]);
  });

  it("given changes not committed, when shiplane runs, then it stops before asking", async () => {
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.context.services.sourceControl.isClean = () => Promise.resolve(false);

    const ok = await startRelease(world.context, ON);

    expect(ok).toBe(false);
    expect(world.asked).toEqual([]);
    expect(world.shipped()).toEqual([]);
  });

  it("given a sign-in that fails, when a test version is about to ship, then nothing ships", async () => {
    const world = pathWorld(STAGED, [{ name: "sdk", package: true }]);
    const check = { command: "registry", args: ["whoami"] };
    world.registry.seed({ recorded: true, requirements: [{ label: "registry sign-in", check }] });
    world.shell.seed("registry whoami", { status: 1 });
    world.prompter.answer({ sdk: "staging" });

    const ok = await startRelease(world.context, ON);

    expect(ok).toBe(false);
    expect(world.shipped()).toEqual([]);
  });

  it("given units of a group on different versions at a step, when the one left ships, then the whole group starts at a new number", async () => {
    const world = pathWorld(OPTIONAL, [{ name: "cli" }, { name: "lib" }, { name: "plugin" }]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/cli", "@acme/lib", "@acme/plugin"]]);
    world.source.seed({
      tags: {
        "cli@1.2.0": "c0",
        "lib@1.2.0": "c0",
        "plugin@1.2.0": "c0",
        "cli@1.3.0-staging.0": "c1",
        "lib@1.3.0-staging.1": "c1",
      },
    });
    for (const ref of ["cli@1.3.0-staging.0", "lib@1.3.0-staging.1"])
      world.host.leave({ ref, destination: "fake/staging", commit: "c1", status: "success" });
    const before = world.shipped().length;
    world.prompter.answer({ cli: "staging" });

    await startRelease(world.context, ON);

    expect(world.shipped().slice(before).sort()).toEqual([
      "cli@1.3.0-staging.2 fake/staging success",
      "lib@1.3.0-staging.2 fake/staging success",
      "plugin@1.3.0-staging.2 fake/staging success",
    ]);
  });

  it("given a release merged and never tagged, when shiplane runs, then it only asks the last word, and refusing it ships nothing", async () => {
    const world = pathWorld(STAGED, [{ name: "api", first: true, bump: null }, { name: "site" }]);
    world.source.seed({
      tags: { "site@1.2.0": "c0" },
      versionCommits: {
        "apps/api@1.2.0": { sha: "c1", subject: "chore(release): api v1.2.0" },
      },
    });
    world.prompter.answer("no");

    await startRelease(world.context, ON);

    expect(world.asked).toEqual(['Release api 1.2.0 to production? Type "production":']);
    expect(world.shipped()).toEqual([]);
  });

  it("given the plugin's publish was cut off after its registry took the number, when shiplane runs again, then the whole group gets a new one", async () => {
    const world = pathWorld(STAGED, [
      { name: "cli", package: true },
      { name: "plugin", package: true },
    ]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/cli", "@acme/plugin"]]);
    world.source.seed({
      tags: { "cli@1.2.0": "c0", "plugin@1.2.0": "c0", "cli@1.3.0-staging.0": "c1" },
    });
    world.host.leave({
      ref: "cli@1.3.0-staging.0",
      destination: "fake/staging",
      commit: "c1",
      status: "success",
    });
    world.registry.seed({
      recorded: true,
      published: ["@acme/cli@1.3.0-staging.0", "@acme/plugin@1.3.0-staging.0"],
    });
    world.prompter.answer({ cli: "staging" });

    await startRelease(world.context, ON);

    expect(world.shipped().slice(1).sort()).toEqual([
      "cli@1.3.0-staging.1 fake/staging success",
      "plugin@1.3.0-staging.1 fake/staging success",
    ]);
  });

  it("given main moved on elsewhere, when the unit a group left out ships, then it ships from the commit the others did", async () => {
    const world = pathWorld(STAGED, [
      { name: "cli" },
      { name: "plugin" },
      { name: "web", bump: null },
    ]);
    world.context.services.versioning.fixedGroups = () =>
      Promise.resolve([["@acme/cli", "@acme/plugin"]]);
    world.shell.seedOnce("echo deploy acme-plugin", { status: 1 });
    world.prompter.answer({ cli: "staging" }, { cli: "staging" }, true);
    await startRelease(world.context, ON);
    world.merge(["web"]);

    await startRelease(world.context, ON);

    expect(world.shipped().at(-1)).toBe("plugin@1.3.0-staging.0 fake/staging success");
    expect([...world.host.records.values()].at(-1)?.commit).toBe("c1");
  });

  it("given a ship whose run ended since, when shiplane runs with --dry-run, then its record is left as it is", async () => {
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.source.seed({ tags: { "api@1.2.0": "c0", "api@1.3.0-staging.0": "c1" } });
    world.host.leave({
      ref: "api@1.3.0-staging.0",
      destination: "fake/staging",
      commit: "c1",
      logUrl: "https://ci.example/runs/7",
    });
    world.ci.runAt = () => ({ id: "7", title: "Ship", url: "https://ci.example/runs/7" });
    world.ci.seed({ outcomes: { 7: "succeeded" } });

    await startRelease(world.context, { ...ON, dryRun: true });

    expect(world.shipped()).toEqual(["api@1.3.0-staging.0 fake/staging in-progress"]);
  });
});

describe("Feature: a run says which version each step got", () => {
  const PATH = [optional("rc"), "production"];
  /** cli picked for rc and guard for users, shipping through the CI pipeline. */
  const throughCi = () => {
    const world = pathWorld(PATH, [
      { name: "cli", package: true },
      { name: "guard", package: true },
    ]);
    world.context.options = { ...world.context.options, watch: true };
    world.ci.offers = () => true;
    world.source.seed({
      files: {
        "cli@1.3.0-rc.0:ci/ship.yml": "on: dispatch",
        "guard@1.3.0:ci/ship.yml": "on: dispatch",
      },
    });
    world.prompter.answer({ cli: "rc", guard: "production" }, "production");
    return world;
  };
  const rowOf = ({ output }: World, unit: string) =>
    output.lines.find((line) => line.startsWith(`  ${unit} `));

  it("given one unit released to rc and one for users, when the release is summed up, then the first shows its rc version", async () => {
    // given
    const world = pathWorld(PATH, [{ name: "api" }, { name: "site" }]);
    world.prompter.answer({ api: "production", site: "rc" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(rowOf(world, "site")).toContain("✓ 1.3.0-rc.0 released to rc, not in this release");
    expect(world.output.text).toContain("1 released to rc");
    expect(world.output.text).not.toContain("held");
  });

  it("given the rc run still going, when the release is summed up, then the unit is only said pending", async () => {
    // given
    const world = throughCi();
    world.ci.seed({ outcomes: { "run-1": "running", "run-2": "running" } });
    world.prompter.press("q");

    // when
    await startRelease(world.context, { via: "ci" });

    // then
    expect(rowOf(world, "cli")).toContain("⏸ held, its changesets stay pending");
    expect(rowOf(world, "cli")).not.toContain("rc.0");
    expect(world.output.text).toContain("◐ rc          1.3.0-rc.0  cli    pending");
    expect(world.output.text).not.toContain("npm i @acme/cli@rc");
  });

  it("given two packages shipped to two steps, when the run ends, then each step shows its version and how to install it", async () => {
    // given
    const world = pathWorld(PATH, [
      { name: "cli", package: true },
      { name: "guard", package: true },
    ]);
    world.prompter.answer({ cli: "rc", guard: "production" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("✓ rc          1.3.0-rc.0  cli    npm i @acme/cli@rc");
    expect(world.output.text).toContain("✓ production  1.3.0       guard  npm i @acme/guard\n");
  });

  it("given a service shipped, when the run ends, then its address is said, to open it", async () => {
    // given
    const world = pathWorld(PATH, [{ name: "api" }]);
    world.prompter.answer({ api: "rc" });

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toMatch(/✓ rc {2}1\.3\.0-rc\.0 {2}api {2}https:\/\/\S+/);
  });

  it("given a version its registry holds for approval, when the run ends, then it is not said released", async () => {
    // given
    const world = throughCi();
    const read = world.host.deployments;
    world.host.deployments = async () =>
      (await read()).map((deploy) =>
        deploy.saved?.ref === "guard@1.3.0" && deploy.saved.details
          ? {
              ...deploy,
              saved: {
                ...deploy.saved,
                status: "in-progress" as const,
                details: { ...deploy.saved.details, awaits: "approve it on npmjs.com" },
              },
            }
          : deploy,
      );

    // when
    await startRelease(world.context, { via: "ci" });

    // then
    expect(world.output.text).toMatch(
      /◐ production {2}1\.3\.0 +guard {2}waits for you: approve it on npmjs\.com/,
    );
  });

  it("given more than three packages at one version, when the run ends, then they are counted on one line", async () => {
    // given
    const names = ["cli", "core", "guard", "sdk"];
    const world = pathWorld(
      PATH,
      names.map((name) => ({ name, package: true })),
    );
    world.prompter.answer(Object.fromEntries(names.map((name) => [name, "rc"])));

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.output.text).toContain("✓ rc  1.3.0-rc.0  cli and 3 more  npm i @acme/cli@rc");
  });
});
