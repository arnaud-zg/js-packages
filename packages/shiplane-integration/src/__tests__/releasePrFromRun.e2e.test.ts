import type { ConsumerRepository } from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import { exampleRepository } from "../examples";

// The ship workflow's own command with the built CLI: real git, a local origin and real changesets.
// Only the code host is a Fake, and its merge moves main on origin, as GitHub's does.
const CONFIG = `
import { execFileSync } from "node:child_process";
import { backendService, defineRelease, releaseFlow } from "shiplane";
import { ciPipelineFake, codeHostFake, serverHostingFake } from "shiplane/testing";
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";

const codeHost = codeHostFake();
const { fake } = codeHost;
const open = fake.createPr;
const merge = fake.mergeUnattended;
let branch = "";
fake.createPr = (pr) => {
  branch = pr.head;
  return open(pr);
};
fake.mergeUnattended = async (pr, method) => {
  execFileSync("git", ["push", "--quiet", "--no-verify", "origin", branch + ":main"]);
  return merge(pr, method);
};

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost,
    ciPipeline: ciPipelineFake(),
    versioning: changesetsVersioning(),
  }),
  releasePath: [{ name: "production", autoRelease: true }],
  modules: [backendService({ serverHosting: serverHostingFake() })],
  display: { verbose: false, mascot: false },
});
`;

let repository: ConsumerRepository | undefined;
afterEach(() => repository?.remove());

const withChangeset = () => {
  repository = exampleRepository("packages/shiplane-fly/examples", {
    files: {
      "shiplane.config.ts": CONFIG,
      "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
      "apps/api/shiplane.unit.yml": "module: backend-service\nservice: acme-api\n",
    },
  });
  const { name } = JSON.parse(repository.read("apps/api/package.json")) as { name: string };
  repository.write(
    ".changeset/config.json",
    JSON.stringify({ baseBranch: "main", privatePackages: { version: true, tag: false } }),
  );
  repository.write(".changeset/quick-fox.md", `---\n"${name}": minor\n---\n\nA feature.\n`);
  repository.commitAndPush("feat: a feature");
  // As actions/checkout leaves main.
  repository.git(["branch", "--quiet", "--set-upstream-to=origin/main", "main"]);
  return repository;
};

const SHIP = ["ship", "api", "--channel", "fake/production", "--yes"];
const ON_RUNNER = { env: { CI: "true", GITHUB_ACTIONS: "true" } };

describe("one run of the ship workflow, from a change on main to its users", () => {
  it("given a pending change, when the run names the app, then main on origin has the version, its tag is on it, and it ships", () => {
    const repo = withChangeset();

    const { status, output } = repo.shiplane(SHIP, ON_RUNNER);

    expect(output).toContain("Release PR #1800 merged");
    expect(status, output).toBe(0);
    const manifest = repo.git(["show", "main:apps/api/package.json"], { in: "origin" });
    expect(JSON.parse(manifest)).toMatchObject({ version: "1.1.0" });
    expect(repo.git(["rev-parse", "api@1.1.0^{commit}"], { in: "origin" })).toBe(
      repo.git(["rev-parse", "main"], { in: "origin" }),
    );
  });

  it("given the same run with --dry-run, then origin gets nothing", () => {
    const repo = withChangeset();
    const before = repo.git(["for-each-ref"], { in: "origin" });

    const { status, output } = repo.shiplane([...SHIP, "--dry-run"], ON_RUNNER);

    expect(output).toContain("api@1.1.0 would get its release PR");
    expect(status).toBe(0);
    expect(repo.git(["for-each-ref"], { in: "origin" })).toBe(before);
  });
});
