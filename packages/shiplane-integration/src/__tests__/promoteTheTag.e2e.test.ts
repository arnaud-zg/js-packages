import fs from "node:fs";
import path from "node:path";
import type { ConsumerRepository } from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import { exampleRepository } from "../examples";

// The promise of a release, with the built CLI, real git, a local origin and real changesets: users
// get the files that were tested, whatever main holds since. Only the code host is a Fake, which
// keeps its records in a file, as GitHub keeps them between two runs. The deploy command writes down
// the file it ships.
const CONFIG = `
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { backendService, defineRelease, releaseFlow, shellServerHosting } from "shiplane";
import { ciPipelineFake, codeHostFake } from "shiplane/testing";
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";

// The config loads again once the release PR merged: GitHub stays the same one.
const known = globalThis.codeHost;
const codeHost = (globalThis.codeHost ??= codeHostFake());
const { fake } = codeHost;
const kept = process.env.KEPT_RECORDS;
if (!known) {
if (fs.existsSync(kept)) JSON.parse(fs.readFileSync(kept, "utf8")).forEach((record) => fake.leave(record));
const start = fake.startDeployment;
fake.startDeployment = (record) => {
  const commit = execFileSync("git", ["rev-parse", record.ref + "^{commit}"], { encoding: "utf8" }).trim();
  return start(record).then((id) => {
    fake.records.get(id).commit = commit;
    return id;
  });
};
process.on("exit", () => fs.writeFileSync(kept, JSON.stringify([...fake.records.values()])));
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
}

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost,
    ciPipeline: ciPipelineFake(),
    versioning: changesetsVersioning(),
  }),
  releasePath: [
    { name: "staging", autoRelease: true },
    { name: "production", autoRelease: true },
  ],
  modules: [backendService({ serverHosting: shellServerHosting() })],
  display: { verbose: false, mascot: false },
});
`;

const UNIT = `module: backend-service
deploy:
  staging: [sh, ./deploy.sh, staging]
  production: [sh, ./deploy.sh, production]
`;

let repository: ConsumerRepository | undefined;
afterEach(() => repository?.remove());

const world = () => {
  const repo = exampleRepository("packages/shiplane-fly/examples", {
    files: {
      "shiplane.config.ts": CONFIG,
      "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
      "apps/api/shiplane.unit.yml": UNIT,
      "deploy.sh": 'echo "$1: $(cat apps/api/feature.txt)" >> "$SHIPPED_FILES"\n',
    },
  });
  repository = repo;
  const outside = path.join(repo.root, "..");
  // The checkout of a tag installs what it needs: nothing here.
  fs.writeFileSync(path.join(outside, "bin/npm"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const shippedFile = path.join(outside, "shipped.txt");
  const { name } = JSON.parse(repo.read("apps/api/package.json")) as { name: string };
  repo.write(
    ".changeset/config.json",
    JSON.stringify({ baseBranch: "main", privatePackages: { version: true, tag: false } }),
  );
  const env = {
    CI: "true",
    GITHUB_ACTIONS: "true",
    KEPT_RECORDS: path.join(outside, "records.json"),
    SHIPPED_FILES: shippedFile,
  };
  /** A pull request merged on main: its code, and its changeset. */
  const merge = (feature: string) => {
    repo.write("apps/api/feature.txt", feature);
    repo.write(`.changeset/${feature}.md`, `---\n"${name}": minor\n---\n\n${feature}.\n`);
    repo.commitAndPush(`feat: ${feature}`);
    repo.git(["branch", "--quiet", "--set-upstream-to=origin/main", "main"]);
  };
  const run = (unit: string, step: string) => {
    const { status, output } = repo.shiplane(
      ["ship", unit, "--channel", `shell/${step}`, "--yes"],
      { env },
    );
    // A new run checks out main again.
    repo.git(["checkout", "--quiet", "main"]);
    repo.git(["reset", "--quiet", "--hard", "origin/main"]);
    // GitHub deletes the branch of a merged release PR.
    const branches = repo.git(["branch", "--list", "shiplane/*", "--format=%(refname:short)"]);
    for (const branch of branches.split("\n").filter(Boolean)) {
      repo.git(["branch", "--quiet", "-D", branch]);
      repo.git(["branch", "--quiet", "-D", branch], { in: "origin" });
    }
    return { status, output };
  };
  const shipped = () =>
    fs.existsSync(shippedFile) ? fs.readFileSync(shippedFile, "utf8").trim().split("\n") : [];
  return { repo, merge, run, shipped };
};

describe("users get the files that were tested", () => {
  it("given a merge after staging, when production runs from main, then it ships the tested files, and the merge waits for the next version", () => {
    const { merge, run, shipped } = world();
    merge("first");
    const staging = run("api", "staging");
    expect(staging.status, staging.output).toBe(0);
    merge("second");

    const production = run("api", "production");

    expect(production.status, production.output).toBe(0);
    expect(shipped()).toEqual(["staging: first", "production: first"]);
  });

  it("given the next version is live, when the one before is named, then its files come back, and the next run leaves them", () => {
    const { merge, run, shipped } = world();
    for (const feature of ["first", "second"]) {
      merge(feature);
      for (const step of ["staging", "production"]) {
        const { status, output } = run("api", step);
        expect(status, output).toBe(0);
      }
    }

    const back = run("api@1.1.0", "production");
    const weekly = run("api", "production");

    expect(back.status, back.output).toBe(0);
    expect(weekly.status, weekly.output).toBe(0);
    expect(shipped()).toEqual([
      "staging: first",
      "production: first",
      "staging: second",
      "production: second",
      "production: first",
    ]);
  });
});
