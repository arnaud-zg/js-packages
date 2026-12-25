import { describe, expect, it } from "vitest";

import type { SetupContext } from "../setupContext";
import { testContext, testUnit } from "../../testing/releaseContext";
import { doctor } from "../doctor";
import { SHIP_YML } from "./callerWorld";

// `shiplane doctor` says whether a run may open the release PR, before a run finds out.

const WORKFLOW = "name: Ship\n";
const TODO = "tick the box in https://host.test/settings";

interface Given {
  answer?: string | null | Error;
  autoRelease?: string[];
  /** Steps a release may skip; preview unless said. */
  optional?: string[];
  approval?: "none" | "required";
  workflow?: string | null;
  env?: Record<string, string>;
}

/** A release whose last step may release from a run, with its workflow in place. */
const clinic = ({
  answer = null,
  autoRelease = ["production"],
  optional = ["preview"],
  approval = "none",
  workflow = WORKFLOW,
  env = {},
}: Given = {}) => {
  const { context, output, prompter, host, shell } = testContext({ units: [testUnit("api")] });
  const { release } = context;
  release.appFlow = { ...release.appFlow, autoRelease, optional };
  release.flow = { ...release.flow, approval };
  host.seed({ toLetRunsOpenPrs: answer });
  if (workflow !== null) context.files.write(SHIP_YML, workflow);
  const setup: SetupContext = {
    root: "/repo",
    files: context.files,
    shell: { ...shell, capture: shell.capture, attach: shell.attach, env: (name) => env[name] },
    prompter,
    output,
    adapters: [],
    load: () => Promise.resolve(release),
    compose: () => context,
  };
  const said = () => output.lines.filter((line) => line.includes("open the release PR"));
  return { setup, host, said };
};

describe("Feature: doctor says whether a run may open the release PR", () => {
  it("given a host that lets runs open pull requests, when doctor runs, then it says so and passes", async () => {
    const { setup, host, said } = clinic();

    expect(await doctor(setup)).toBe(true);
    expect(said()).toEqual(["│  ✓ runs may open the release PR"]);
    expect(host.askedAbout).toEqual([WORKFLOW]);
  });

  it("given a host that does not, when doctor runs, then it says what to do and does not pass", async () => {
    const { setup, said } = clinic({ answer: TODO });

    expect(await doctor(setup)).toBe(false);
    expect(said()).toEqual([`│  ✗ runs may not open the release PR  fix: ${TODO}`]);
  });

  it("given a setting this person may not read, when doctor runs, then it says so and still passes", async () => {
    const { setup, said } = clinic({ answer: new Error("HTTP 404") });

    expect(await doctor(setup)).toBe(true);
    expect(said()).toEqual([
      "│  ! can't tell if Fake Host lets runs open the release PR: HTTP 404",
    ]);
  });

  it.each<[string, Given]>([
    ["no step releases from a run", { autoRelease: [] }],
    ["only a step that gets a tag made before does", { optional: [] }],
    ["a person must approve the release PR", { approval: "required" }],
    ["there is no workflow yet", { workflow: null }],
    ["doctor runs on a runner", { env: { CI: "true" } }],
  ])("given %s, when doctor runs, then the host is not asked", async (_, given) => {
    const { setup, host, said } = clinic({ answer: TODO, ...given });

    await doctor(setup);

    expect(said()).toEqual([]);
    expect(host.askedAbout).toEqual([]);
  });
});
