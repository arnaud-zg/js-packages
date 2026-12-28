import { describe, expect, it } from "vitest";

import type { WorldUnit } from "./pathWorld";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { pathWorld } from "./pathWorld";

// A mobile app on the release path: its platform goes on building once the command ended.

const ON = { via: "local" } as const;
const STAGING = { name: "staging", optional: true };
const mobile = { name: "mobile", mobile: true } satisfies WorldUnit;
const building = async () => {
  const world = pathWorld([STAGING, "production"], [mobile]);
  world.platform.seed({ building: ["mobile@1.3.0-staging.0"] });
  world.prompter.answer({ mobile: "staging" });
  await startRelease(world.context, ON);
  return world;
};

describe("Feature: a mobile app goes through the release path", () => {
  it("given its build still runs, when the release is promoted, then it says so and nothing starts", async () => {
    const world = await building();

    await promoteRelease(world.context, ON);

    expect(world.output.text).toContain("mobile@1.3.0-staging.0 is still shipping to staging");
    expect(world.shipped()).toEqual(["mobile@1.3.0-staging.0 fake/staging in-progress"]);
    expect(world.opened()).toEqual([]);
  });

  it("given its command still runs in one terminal, when shiplane runs in another, then it asks, and the version ships once", async () => {
    const world = pathWorld([STAGING, "production"], [mobile]);
    const { attach } = world.shell;
    let ships = 0;
    world.shell.attach = async (...command) => {
      ships += 1;
      if (ships === 1) {
        world.prompter.answer("running");
        await startRelease(world.context, ON);
      }
      return attach(...command);
    };
    world.prompter.answer({ mobile: "staging" });

    await startRelease(world.context, ON);

    expect(world.asked.at(-1)).toBe(
      "Is mobile@1.3.0-staging.0 still shipping, such as in another terminal?",
    );
    expect(ships).toBe(1);
    expect(world.shipped()).toEqual(["mobile@1.3.0-staging.0 fake/staging success"]);
  });

  describe("given testing crashes for people", () => {
    const unwell = async () => {
      const world = pathWorld(
        [{ name: "testing", optional: true }, STAGING, "production"],
        [mobile],
      );
      world.prompter.answer({ mobile: "testing" });
      await startRelease(world.context, ON);
      const tag = "mobile@1.3.0-testing.0";
      world.platform.seed({
        live: { testing: "1.3.0-testing.0" },
        health: { [tag]: { ok: false, summary: "30% crash", why: "30% of launches crash" } },
      });
      return world;
    };
    const QUESTION = "Promote anyway? mobile@1.3.0-testing.0: 30% of launches crash.";

    it("when it goes on with --yes, then nothing ships and the run fails", async () => {
      const world = await unwell();
      world.context.options.yes = true;

      const ok = await startRelease(world.context, { ...ON, to: "staging" });

      expect(ok).toBe(false);
      expect(world.output.text).toContain("30% of launches crash. A person decides to go on.");
      expect(world.shipped()).toHaveLength(1);
    });

    it("when the person is asked and says no, then nothing ships", async () => {
      const world = await unwell();
      world.prompter.answer({ mobile: "staging" }, false);

      const ok = await startRelease(world.context, ON);

      expect(ok).toBe(true);
      expect(world.asked.at(-1)).toBe(QUESTION);
      expect(world.prompter.initials[QUESTION]).toBe(false);
      expect(world.shipped()).toHaveLength(1);
    });

    it("when the person goes on anyway, then staging gets it", async () => {
      const world = await unwell();
      world.prompter.answer({ mobile: "staging" }, true);

      await startRelease(world.context, ON);

      expect(world.shipped().at(-1)).toBe("mobile@1.3.0-staging.0 fake/staging success");
    });
  });

  it("given a test version, when its command runs, then the app's files say what users will see, and are put back after", async () => {
    const world = pathWorld([STAGING, "production"], [mobile]);
    const manifest = "apps/mobile/package.json";
    const binary = "apps/mobile/binary.json";
    world.files.write(binary, "1.2.0");
    const seen: (string | null)[] = [];
    const { attach } = world.shell;
    world.shell.attach = (...command) => {
      seen.push(world.files.read(binary), world.files.read(manifest));
      return attach(...command);
    };

    world.prompter.answer({ mobile: "staging" });
    await startRelease(world.context, ON);

    expect(seen).toEqual(["1.3.0", expect.stringContaining('"version": "1.3.0"')]);
    expect(world.files.read(binary)).toBe("1.2.0");
    expect(world.files.read(manifest)).toContain('"version": "1.2.0"');
  });

  it("given its build is out, when the release is promoted, then the release PR merges and users get 1.3.0", async () => {
    const world = await building();
    world.platform.seed({ building: [], live: { staging: "1.3.0-staging.0" } });
    world.prompter.answer(["mobile"], "production");

    await promoteRelease(world.context, ON);

    expect(world.opened()).toHaveLength(1);
    expect(world.shipped()).toEqual([
      "mobile@1.3.0-staging.0 fake/staging success",
      "mobile@1.3.0 fake/production success",
    ]);
  });
});
