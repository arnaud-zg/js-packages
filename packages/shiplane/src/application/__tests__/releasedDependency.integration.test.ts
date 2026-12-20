import { describe, expect, it } from "vitest";

import { startRelease } from "../releaseOnPath";
import { pathWorld } from "./pathWorld";

const TESTS = ["nightly", "alpha", "beta", "rc"];
const PATH = [...TESTS.map((name) => ({ name, optional: true })), "production"];
const ON = { via: "local" } as const;
const WHAT = "What do you want to release, and where?";

/** `app` ships to `step`. */
const shippedTo = async (step: string) => {
  const world = pathWorld(PATH, [
    { name: "lib", package: true, bump: null },
    { name: "app", package: true },
  ]);
  world.prompter.answer({ app: step }, ...(step === "production" ? ["production"] : []));
  expect(await startRelease(world.context, ON)).toBe(true);
  expect(world.shipped()).toHaveLength(1);
  // The fake publish only echoes: its registry learns of users' version here, as npm would.
  if (step === "production") world.registry.publish("@acme/app@1.3.0");
  return world;
};

/** `app` uses `lib`, and main gains a commit that only touches lib's package.json. */
const libMoves = (world: Awaited<ReturnType<typeof shippedTo>>, moved: object) => {
  const lib = { name: "@acme/lib", version: "1.2.0" };
  const shas = ["c1", "c2"];
  world.versioning.seed({ dependencies: { "@acme/app": ["@acme/lib"] } });
  world.source.seed({
    position: { branch: "main", head: "c3", originMain: "c3" },
    diffs: Object.fromEntries(shas.map((sha) => [`${sha}..HEAD`, ["apps/lib/package.json"]])),
    files: {
      ...Object.fromEntries(
        shas.map((sha) => [`${sha}:apps/lib/package.json`, JSON.stringify(lib)]),
      ),
      "HEAD:apps/lib/package.json": JSON.stringify({ ...lib, ...moved }),
    },
  });
};

/** The steps shiplane offers for `app` when it runs again; none when it asks nothing. */
const offered = async (world: Awaited<ReturnType<typeof shippedTo>>) => {
  const before = world.asked.length;
  world.prompter.answer(null);
  await startRelease(world.context, ON);
  if (world.asked.length === before) return [];
  return (world.prompter.groups[WHAT] ?? [])
    .flatMap(({ choices }) => choices)
    .filter(({ value }) => value === "app")
    .flatMap(({ steps = [] }) => steps.map(({ value }) => value));
};

describe("Feature: a package it uses is released after a step ran it", () => {
  it.each(TESTS)(
    "given %s ran it, when only that package's version moved, then only the steps after are offered",
    async (step) => {
      const world = await shippedTo(step);
      libMoves(world, { version: "1.3.0" });
      expect(await offered(world)).toEqual([...TESTS, "production"].slice(TESTS.indexOf(step) + 1));
    },
  );

  it.each(TESTS)(
    "given %s ran it, when that package really changed, then every step is offered, this one too",
    async (step) => {
      const world = await shippedTo(step);
      libMoves(world, { version: "1.3.0", dependencies: { zod: "4.0.0" } });
      expect(await offered(world)).toEqual([...TESTS, "production"]);
    },
  );

  it("given users have it, when only that package's version moved, then nothing is offered", async () => {
    const world = await shippedTo("production");
    libMoves(world, { version: "1.3.0" });
    expect(await offered(world)).toEqual([]);
  });

  it("given users have it, when a new changeset is merged, then every step is offered", async () => {
    const world = await shippedTo("production");
    world.merge(["app"], "feat: more (#50)", "minor");
    expect(await offered(world)).toEqual([...TESTS, "production"]);
  });
});
