import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PlannedChangeset, Shell } from "shiplane/plugin";
import { afterEach, describe, expect, it } from "vitest";

import { changesetText } from "../changeset-text";
import { changesetsVersioning } from "../changesets-versioning.adapter";
import { presets } from "../thanks";

let root = "";
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const changesetDir = () => path.join(root, ".changeset");

/** Every pending changeset on disk, by file name. */
const onDisk = () =>
  Object.fromEntries(
    fs
      .readdirSync(changesetDir())
      .filter((file) => file.endsWith(".md"))
      .sort()
      .map((file) => [file, fs.readFileSync(path.join(changesetDir(), file), "utf8")]),
  );

// One change names a unit that ships and one that waits; the other names only the waiting one.
const BOTH = `---\n"@acme/kit": minor\n"@acme/solo": patch\n---\n\nAdds a kit thing and fixes solo.\n`;
const SOLO = `---\n"@acme/solo": patch\n---\n\nFixes solo again.\n`;

const HELD: PlannedChangeset[] = [
  {
    id: "kit-and-solo",
    summary: "Adds a kit thing and fixes solo.",
    releases: [{ name: "@acme/solo", type: "patch" }],
  },
  {
    id: "solo-only",
    summary: "Fixes solo again.",
    releases: [{ name: "@acme/solo", type: "patch" }],
  },
];

const ADDED: PlannedChangeset[] = [
  { id: "forced", summary: "Forced.", releases: [{ name: "@acme/kit", type: "patch" }] },
];

const ORIGINALS = { "kit-and-solo.md": BOTH, "solo-only.md": SOLO };

/**
 * A repository with both changesets pending, and a shell whose `changeset version` and `changeset
 * status` see `.changeset` as it is while they run, then do what `onVersion` and `onStatus` say.
 */
const setUp = ({
  versionStatus = 0,
  onVersion = () => undefined,
  statusWrites = true,
}: { versionStatus?: number; onVersion?: () => void; statusWrites?: boolean } = {}) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "held-changesets-"));
  fs.mkdirSync(changesetDir());
  Object.entries(ORIGINALS).forEach(([file, text]) =>
    fs.writeFileSync(path.join(changesetDir(), file), text),
  );
  const seen: Record<string, string>[] = [];
  const shell: Shell = {
    env: () => "token",
    capture: (_command, args) => {
      seen.push(onDisk());
      const output = args.find((arg) => arg.startsWith("--output="))?.slice("--output=".length);
      if (output && statusWrites) {
        fs.writeFileSync(output, JSON.stringify({ changesets: [], releases: [] }));
      }
      return Promise.resolve({ status: 0, stdout: "", stderr: "" });
    },
    attach: () => {
      seen.push(onDisk());
      onVersion();
      return Promise.resolve(versionStatus);
    },
  };
  return { seen, port: changesetsVersioning().create({ root, shell }) };
};

/** What `changeset version` does: it consumes every changeset it reads. */
const consumeAll = () =>
  fs
    .readdirSync(changesetDir())
    .filter((file) => file.endsWith(".md"))
    .forEach((file) => fs.rmSync(path.join(changesetDir(), file)));

describe("holding changesets back while changesets versions the rest", () => {
  it("given a changeset all held and one half held, when versions are applied, then changesets sees only the lines that ship", async () => {
    const { seen, port } = setUp({ onVersion: consumeAll });

    await port.apply(ADDED, HELD);

    expect(seen).toEqual([
      {
        "forced.md": changesetText(ADDED[0] as PlannedChangeset),
        "kit-and-solo.md": `---\n"@acme/kit": minor\n---\n\nAdds a kit thing and fixes solo.\n`,
      },
    ]);
  });

  it("given versioning succeeds, when versions are applied, then each held changeset keeps only its waiting lines", async () => {
    const { port } = setUp({ onVersion: consumeAll });

    await port.apply(ADDED, HELD);

    expect(onDisk()).toEqual({
      "kit-and-solo.md": changesetText(HELD[0] as PlannedChangeset),
      "solo-only.md": changesetText(HELD[1] as PlannedChangeset),
    });
  });

  it("given changeset version exits non-zero, when versions are applied, then it fails, every held changeset is back byte for byte and the added one is gone", async () => {
    const { port } = setUp({ versionStatus: 1 });

    await expect(port.apply(ADDED, HELD)).rejects.toThrow("exited with 1");

    expect(onDisk()).toEqual(ORIGINALS);
  });

  it("given changeset version exits non-zero after consuming what it read, when versions are applied, then every held changeset is back byte for byte", async () => {
    const { port } = setUp({ versionStatus: 1, onVersion: consumeAll });

    await expect(port.apply(ADDED, HELD)).rejects.toThrow("exited with 1");

    expect(onDisk()).toEqual(ORIGINALS);
  });
});

describe("planning a release with changesets held back", () => {
  it("given a changeset all held and one half held, when the plan is read, then changesets sees only the lines that ship and every file is back after", async () => {
    const { seen, port } = setUp();

    await port.plan(ADDED, HELD);

    expect(seen).toEqual([
      {
        "forced.md": changesetText(ADDED[0] as PlannedChangeset),
        "kit-and-solo.md": `---\n"@acme/kit": minor\n---\n\nAdds a kit thing and fixes solo.\n`,
      },
    ]);
    expect(onDisk()).toEqual(ORIGINALS);
  });

  it("given changeset status writes no plan, when the plan is read, then it fails, every held changeset is back byte for byte and the added one is gone", async () => {
    const { port } = setUp({ statusWrites: false });

    await expect(port.plan(ADDED, HELD)).rejects.toThrow();

    expect(onDisk()).toEqual(ORIGINALS);
  });
});

describe("shaping release notes only where a release wrote them", () => {
  // What @changesets/changelog-github wrote for an earlier release, thanks on each line.
  const OLD = `# @acme/solo

## 2.0.0

### Major Changes

- [#1](https://github.com/acme/kit/pull/1) Thanks [@old](https://github.com/old)! - First.
`;

  const twoPackages = () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "held-changesets-"));
    fs.mkdirSync(changesetDir());
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
    ["kit", "solo"].forEach((name) => {
      fs.mkdirSync(path.join(root, "packages", name), { recursive: true });
      fs.writeFileSync(
        path.join(root, "packages", name, "package.json"),
        JSON.stringify({ name: `@acme/${name}` }),
      );
      fs.writeFileSync(
        path.join(root, "packages", name, "CHANGELOG.md"),
        OLD.replace("@acme/solo", `@acme/${name}`),
      );
    });
  };

  it("given a changelog the release did not touch, when versions are applied with a thanks preset, then it stays byte for byte", async () => {
    twoPackages();
    const kitChangelog = path.join(root, "packages/kit/CHANGELOG.md");
    const shell: Shell = {
      env: () => "token",
      capture: () => Promise.resolve({ status: 0, stdout: "", stderr: "" }),
      attach: () => {
        fs.writeFileSync(
          kitChangelog,
          `# @acme/kit\n\n## 2.1.0\n\n### Minor Changes\n\n- [#2](https://github.com/acme/kit/pull/2) Thanks [@ada](https://github.com/ada)! - Second.\n\n${OLD.split("\n\n").slice(1).join("\n\n")}`,
        );
        return Promise.resolve(0);
      },
    };

    await changesetsVersioning({ thanks: presets.sentence }).create({ root, shell }).apply([], []);

    expect(fs.readFileSync(path.join(root, "packages/solo/CHANGELOG.md"), "utf8")).toBe(OLD);
    expect(fs.readFileSync(kitChangelog, "utf8")).toContain("Thanks to [@ada]");
  });

  it("given versioning removes a changelog, when versions are applied with a thanks preset, then no empty one is written back", async () => {
    twoPackages();
    const soloChangelog = path.join(root, "packages/solo/CHANGELOG.md");
    const shell: Shell = {
      env: () => "token",
      capture: () => Promise.resolve({ status: 0, stdout: "", stderr: "" }),
      attach: () => {
        fs.rmSync(soloChangelog);
        return Promise.resolve(0);
      },
    };

    await changesetsVersioning({ thanks: presets.sentence }).create({ root, shell }).apply([], []);

    expect(fs.existsSync(soloChangelog)).toBe(false);
  });
});
