import { describe, expect, it } from "vitest";

import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { memoryRepository } from "../../testing/memoryRepository";
import { doctor } from "../doctor";
import { callerFor, callingPipeline, runningShiplane, SHIP_YML } from "./callerWorld";

// shiplane doctor checking the secrets ship.yml passes, in memory: an app ships with an adapter
// that reads EXPO_TOKEN on a runner, and the CI pipeline is a Fake making the caller workflow.

const REPO = {
  "shiplane.config.ts": "export default defineRelease({ modules: [] });\n",
  "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
  "apps/expo/package.json": JSON.stringify({ name: "@acme/expo", version: "0.1.0" }),
  "apps/expo/shiplane.unit.yml": "module: backend-service\nservice: expo\n",
};

/** A ship.yml written by hand around shiplane's workflow, pinned to the shiplane installed. */
const OWN = [
  "# Ours: ships on a manual run.",
  "name: Ship it",
  "on: workflow_dispatch",
  "permissions:",
  "  contents: read",
  "  issues: write",
  "jobs:",
  "  ship:",
  "    steps:",
  "      - uses: acme/shiplane/packages/shiplane/.github/actions/ship@sha-0.6.0 # shiplane@0.6.0",
  "        with:",
  "          destination: fake/preview",
  "          SENTRY_TOKEN: ${{ secrets.SENTRY_TOKEN }} # ours",
  "  notify:",
  "    runs-on: ubuntu-latest",
  "",
].join("\n");

/** OWN once doctor passes EXPO_TOKEN only, with the permissions the release needs. */
const FIXED = OWN.replace("  issues: write\n", "").replace(
  "          SENTRY_TOKEN: ${{ secrets.SENTRY_TOKEN }} # ours",
  "          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}",
);

const NEEDS = { apps: [], destinations: [], secrets: ["EXPO_TOKEN"], features: [] };

const given = ({
  files = {},
  interactive = true,
  secrets = ["EXPO_TOKEN"],
  passes = [],
}: {
  files?: Record<string, string>;
  interactive?: boolean;
  secrets?: string[];
  /** Secrets the adapter's deploy passes by name when they are set. */
  passes?: string[];
} = {}) => {
  const storectl = { ...serverHostingFake(), name: "storectl", passes: () => passes };
  storectl.fake.seed({
    requirements: [
      { label: "storectl", check: { command: "storectl", args: ["whoami"] }, secrets },
    ],
  });
  const repo = memoryRepository({ ...REPO, ...files }, [storectl], { interactive });
  const context = runningShiplane(repo.context, "0.6.0", callingPipeline(["0.6.0"]));
  return { ...repo, context };
};

describe("Feature: doctor checks ship.yml passes the secrets the adapters need", () => {
  it("given ship.yml passing each secret the adapters need, when doctor runs, then it says so in one line", async () => {
    const { context, output, prompter } = given({
      files: { [SHIP_YML]: callerFor("0.6.0", NEEDS) },
    });

    expect(await doctor(context)).toBe(true);

    expect(output.lines).toContain("│  ✓ ship.yml  shiplane@0.6.0");
    expect(prompter.asked).toEqual([]);
  });

  it("given an app whose deploy passes secrets by name and ship.yml passing them, when doctor runs, then it says so in one line", async () => {
    const { context, output, prompter } = given({
      passes: ["SENTRY_TOKEN"],
      files: {
        [SHIP_YML]: callerFor("0.6.0", { ...NEEDS, secrets: ["EXPO_TOKEN", "SENTRY_TOKEN"] }),
      },
    });

    expect(await doctor(context)).toBe(true);

    expect(output.lines).toContain("│  ✓ ship.yml  shiplane@0.6.0");
    expect(prompter.asked).toEqual([]);
  });

  it("given an app whose unit file lists secrets its own scripts read and ship.yml passing them, when doctor runs, then it says so in one line", async () => {
    const { context, output, prompter } = given({
      files: {
        "apps/expo/shiplane.unit.yml":
          "module: backend-service\nservice: expo\nsecrets:\n  - SENTRY_TOKEN\n",
        [SHIP_YML]: callerFor("0.6.0", { ...NEEDS, secrets: ["EXPO_TOKEN", "SENTRY_TOKEN"] }),
      },
    });

    expect(await doctor(context)).toBe(true);

    expect(output.lines).toContain("│  ✓ ship.yml  shiplane@0.6.0");
    expect(prompter.asked).toEqual([]);
  });

  it("given ship.yml missing a secret and passing one no adapter needs, when the person agrees to both, then only its secrets and permissions are rewritten", async () => {
    const { context, output, prompter, files } = given({ files: { [SHIP_YML]: OWN } });
    prompter.answer(true, true);

    expect(await doctor(context)).toBe(true);

    expect(output.lines).toContain(
      "│  ✗ ship.yml passes no EXPO_TOKEN, and apps/expo ships with storectl",
    );
    expect(output.lines).toContain("│  ✗ ship.yml passes SENTRY_TOKEN, which no adapter needs");
    const [adding = "", removing = ""] = prompter.asked;
    expect(adding).toBe(
      `Pass ${SHIP_YML} the secrets its adapters need, with the permissions they need?`,
    );
    expect(prompter.initials[adding]).toBe(true);
    expect(removing).toBe(
      `Stop passing SENTRY_TOKEN in ${SHIP_YML}? A secret an app's own scripts read belongs under secrets: in its shiplane.unit.yml.`,
    );
    expect(prompter.initials[removing]).toBe(false);
    expect(files.read(SHIP_YML)).toBe(FIXED);
    expect(output.lines).toContain(`│  ~ ${SHIP_YML}`);
  });

  it("given ship.yml passing a secret no adapter needs, when doctor runs with --yes, then the missing secret is added, that one is kept, and doctor fails", async () => {
    const { context, prompter, files } = given({ files: { [SHIP_YML]: OWN } });

    expect(await doctor(context, { yes: true })).toBe(false);

    expect(prompter.asked).toEqual([]);
    expect(files.read(SHIP_YML)).toContain("SENTRY_TOKEN: ${{ secrets.SENTRY_TOKEN }} # ours");
    expect(files.read(SHIP_YML)).toContain("EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}");
  });

  it("given ship.yml missing a secret, when the person declines, then it is kept as written and doctor fails", async () => {
    const { context, prompter, files } = given({ files: { [SHIP_YML]: OWN } });
    prompter.answer(false, false);

    expect(await doctor(context)).toBe(false);

    expect(files.read(SHIP_YML)).toBe(OWN);
  });

  it("given ship.yml passing no secret at all, when doctor runs with --yes, then the secrets go after the action's other inputs", async () => {
    const bare = OWN.replace("          SENTRY_TOKEN: ${{ secrets.SENTRY_TOKEN }} # ours\n", "");
    const { context, output, files } = given({ files: { [SHIP_YML]: bare } });

    expect(await doctor(context, { yes: true })).toBe(true);

    expect(output.lines).toContain(
      "│  ✗ ship.yml passes no EXPO_TOKEN, and apps/expo ships with storectl",
    );
    expect(files.read(SHIP_YML)).toBe(FIXED);
  });

  it("given ship.yml pinned to an older shiplane and missing a secret, when doctor runs with --yes, then both are fixed", async () => {
    const old = OWN.replace(
      "packages/shiplane/.github/actions/ship@sha-0.6.0 # shiplane@0.6.0",
      ".github/actions/ship@sha-0.5.2 # shiplane@0.5.2",
    ).replace("          SENTRY_TOKEN: ${{ secrets.SENTRY_TOKEN }} # ours\n", "");
    const { context, output, files } = given({ files: { [SHIP_YML]: old } });

    expect(await doctor(context, { yes: true })).toBe(true);

    expect(output.lines).toContain("│  ✗ ship.yml pins shiplane@0.5.2, installed 0.6.0");
    expect(files.read(SHIP_YML)).toBe(FIXED);
  });

  it("given ship.yml pinned to an older shiplane and missing a secret, when the person re-pins only, then doctor still fails", async () => {
    const old = OWN.replace("@sha-0.6.0 # shiplane@0.6.0", "@sha-0.5.2 # shiplane@0.5.2");
    const { context, prompter, files } = given({ files: { [SHIP_YML]: old } });
    prompter.answer(true, false, false);

    expect(await doctor(context)).toBe(false);

    expect(files.read(SHIP_YML)).toBe(OWN);
  });
});
