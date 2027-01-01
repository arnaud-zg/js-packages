import fs from "node:fs";
import path from "node:path";
import type { ConsumerRepository } from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import { exampleRepository, neverShipped, REPOSITORY_ROOT } from "../examples";

// Each config a reader copies from the release path page, run by the built CLI as it stands there.
const PAGE = fs.readFileSync(
  path.join(REPOSITORY_ROOT, "docs/shiplane/how-to-release-path.md"),
  "utf8",
);

const CONFIGS = PAGE.split(/^## /m).flatMap((section) => {
  const [title = ""] = section.split("\n");
  return [...section.matchAll(/```ts\n([\s\S]*?)```/g)].map(
    ([, config = ""], index) => [index === 0 ? title : `${title} (${index + 1})`, config] as const,
  );
});

const configOf = (written: string) => `
import { changesetsVersioning } from "@shiplane/changesets";
import { cloudflarePagesStaticHosting } from "@shiplane/cloudflare-pages";
import { easMobileDistribution } from "@shiplane/eas";
import { flyServerHosting } from "@shiplane/fly";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { npmPackageRegistry } from "@shiplane/npm";
import { backendService, defineRelease, mobileApp, publishedPackage, releaseFlow, testedFor, webApp } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  ${written}
});
`;

let repository: ConsumerRepository | undefined;
afterEach(() => repository?.remove());

const statusWith = (file: string, text: string) => {
  repository = exampleRepository("packages/shiplane-changesets/examples");
  repository.git([
    "rm",
    "--quiet",
    "-r",
    "shiplane.config.ts",
    "tools",
    ".changeset/quiet-seeds-wait.md",
  ]);
  repository.write(file, text);
  neverShipped(repository);
  return repository.shiplane(["status", "--no-verbose"]);
};

/** The path as `status` prints it, such as `staging → production (users)`. */
const pathIn = (output: string) => /^Release path: (.+)$/m.exec(output)?.[1];

describe("Feature: the release paths the docs give to copy", () => {
  it("given the page, when its configs are read, then every case has one", () => {
    expect(CONFIGS.length).toBeGreaterThanOrEqual(7);
  });

  it.each(CONFIGS)(
    "given the config of %j, when the maintainer runs shiplane status, then it loads and prints its path",
    (_title, config) => {
      const { output } = statusWith("shiplane.config.ts", configOf(config));

      const printed = pathIn(output);
      // A preset names no step of its own: the page quotes the path each one gives, checked below.
      if (/^releasePath: ["{]/m.test(config)) {
        expect(PAGE).toContain(`Release path: ${String(printed)}\n`);
        return;
      }
      // What a step asks names no step.
      const path = config.replace(/quests: \{[^}]*\{[^}]*\}[^}]*\}/g, "");
      const names = [
        ...(/^releasePath: \[([\s\S]*?)\],$/m.exec(path)?.[1]?.matchAll(/"([^"]+)"/g) ?? []),
      ];
      expect(printed?.split(" → ").map((step) => step.replace(/ \(.*/, ""))).toEqual(
        names.length > 0 ? names.map(([, name]) => name) : ["production"],
      );
    },
  );

  it("given the path quoted under a config, when shiplane prints it, then both are the same", () => {
    const quoted = [...PAGE.matchAll(/^Release path: (.+)$/gm)].map(([, text]) => text);
    const printed = CONFIGS.map(([, config]) => {
      const { output } = statusWith("shiplane.config.ts", configOf(config));
      repository?.remove();
      return pathIn(output);
    });

    expect(quoted.length).toBeGreaterThan(0);
    expect(quoted.filter((text) => !printed.includes(text))).toEqual([]);
  });
});
