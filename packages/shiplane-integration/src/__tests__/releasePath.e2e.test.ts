import type { ConsumerRepository } from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import { exampleRepository } from "../examples";

// The built CLI on a release path: real git, a local origin, and gh offline or a Fake code host.
const config = (codeHost: "fake" | "github") => `
import { backendService, defineRelease, releaseFlow } from "shiplane";
import { ciPipelineFake, codeHostFake } from "shiplane/testing";
import { changesetsVersioning } from "@shiplane/changesets";
import { flyServerHosting } from "@shiplane/fly";
import { gitSourceControl } from "@shiplane/git";
import { gitHubCodeHost } from "@shiplane/github";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: ${codeHost === "fake" ? "codeHostFake()" : "gitHubCodeHost()"},
    ciPipeline: ciPipelineFake(),
    versioning: changesetsVersioning(),
  }),
  releasePath: ["preview", "production"],
  modules: [backendService({ serverHosting: flyServerHosting() })],
  display: { verbose: false, mascot: false },
});
`;

let repository: ConsumerRepository | undefined;
afterEach(() => repository?.remove());

const withChangeset = (codeHost: "fake" | "github") => {
  repository = exampleRepository("packages/shiplane-fly/examples", {
    files: {
      "shiplane.config.ts": config(codeHost),
      "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
    },
  });
  const { name } = JSON.parse(repository.read("apps/api/package.json")) as { name: string };
  repository.write(
    ".changeset/config.json",
    JSON.stringify({ baseBranch: "main", privatePackages: { version: true, tag: false } }),
  );
  repository.write(".changeset/quick-fox.md", `---\n"${name}": minor\n---\n\nA feature.\n`);
  repository.commitAndPush("feat: a feature");
  return repository;
};

describe("a release path with the built CLI", () => {
  it("given a pending changeset, when the maintainer rehearses a release, then it shows the test version and its commands, and tags nothing", () => {
    const repo = withChangeset("fake");

    const { status, output } = repo.shiplane(["--dry-run"]);

    expect(output).toContain("api@1.1.0-preview.0 would ship to preview");
    expect(output).toContain("flyctl deploy");
    expect(status).toBe(0);
    expect(repo.git(["tag", "--list"])).toBe("");
  });

  it("given a pending changeset, when the maintainer reads the status, then it prints the path, the version waiting and the next command", () => {
    const { status, output } = withChangeset("fake").shiplane(["status"]);

    expect(status).toBe(0);
    expect(output).toContain("Release path: preview → production (users)");
    expect(output).toContain("1.1.0 waiting");
    expect(output).toContain("Next: pnpm shiplane");
  });

  it("given a required step that has not run, when the maintainer names the last one, then it is refused", () => {
    const { status, output } = withChangeset("fake").shiplane(["--to", "production"]);

    expect(status).toBe(1);
    expect(output).toContain("Can't skip preview: it is required.");
  });

  it("given an app with no place to try a branch, when the maintainer tries one, then it names the key to add and ships nothing", () => {
    const { status, output } = withChangeset("fake").shiplane(["try", "--dry-run"]);

    expect(status).toBe(1);
    expect(output).toContain("api left out: no test place, add `try` to its");
  });

  it("given GitHub cannot be read, when the maintainer releases, then nothing ships and it says why", () => {
    const repo = withChangeset("github");

    const { status, output } = repo.shiplane(["--yes"]);

    expect(status).toBe(1);
    expect(output).toContain("Nothing shipped");
    expect(repo.git(["tag", "--list"])).toBe("");
  });

  it("given a changeset for a package that is gone, when the maintainer asks for the status, then it names both and shows no stack", () => {
    const repo = withChangeset("fake");
    repo.write(".changeset/lost-fox.md", '---\n"@acme/gone": minor\n---\n\nA feature.\n');

    const { status, output } = repo.shiplane(["status"]);

    expect(status).toBe(1);
    expect(output).toContain("Found changeset lost-fox for package @acme/gone");
    expect(output).not.toContain("    at ");
  });
});
