import { describe, expect, it } from "vitest";

import { changelogSection, previousTag, releaseTags, tagName } from "../tags";

const RELEASE_COMMIT = {
  sha: "8c1d2e3",
  subject: "chore(release): expo 0.2.0, api 0.0.2 and admin 0.1.1 (#1701)",
};

describe("the tags and release notes", () => {
  it("given expo 0.2.0 came with a release pull request, when tagging, then it gets its tag and release notes on that commit", () => {
    expect(
      releaseTags(
        [{ app: "expo", version: "0.2.0", commit: RELEASE_COMMIT }],
        new Set(),
        new Set(),
      ),
    ).toEqual([
      {
        app: "expo",
        version: "0.2.0",
        tag: "expo@0.2.0",
        sha: "8c1d2e3",
        needsTag: true,
        needsNotes: true,
      },
    ]);
  });

  it("given api 0.0.4 came with a release titled for api alone, when tagging, then it gets its tag", () => {
    const commit = { sha: "9a1b2c3", subject: "chore(api): release v0.0.4 (#1740)" };

    expect(
      releaseTags([{ app: "api", version: "0.0.4", commit }], new Set(), new Set()),
    ).toMatchObject([{ tag: "api@0.0.4", sha: "9a1b2c3", needsTag: true }]);
  });

  it("given a release titled for a family, when tagging, then each member at that version gets its tag and an outsider does not", () => {
    const commit = {
      sha: "9a1b2c3",
      subject: "chore(release): shiplane and 7 plugins v0.1.0 (#27)",
    };

    expect(
      releaseTags(
        [
          { app: "shiplane", version: "0.1.0", commit },
          { app: "shiplane-npm", version: "0.1.0", commit },
          { app: "landing", version: "0.1.0", commit },
        ],
        new Set(),
        new Set(),
      ).map(({ tag }) => tag),
    ).toEqual(["shiplane@0.1.0", "shiplane-npm@0.1.0"]);
  });

  it("given a release too long to name its apps, when tagging, then the commit that changed each version tags it", () => {
    const commit = { sha: "9a1b2c3", subject: "chore(release): 8 apps (#24)" };

    expect(
      releaseTags([{ app: "shiplane-npm", version: "0.1.0", commit }], new Set(), new Set()),
    ).toMatchObject([{ tag: "shiplane-npm@0.1.0", sha: "9a1b2c3", needsTag: true }]);
  });

  it("given a release title that names some apps and counts the rest, when tagging, then each version that commit changed gets its tag", () => {
    const commit = {
      sha: "0e09ada",
      subject:
        "chore(release): expo v0.7.7, app v0.3.3, es-core v0.3.1 and 10 more packages (#2511)",
    };

    expect(
      releaseTags(
        [
          { app: "expo", version: "0.7.7", commit },
          { app: "api", version: "0.2.3", commit },
          { app: "db-client", version: "0.2.1", commit },
        ],
        new Set(),
        new Set(),
      ).map(({ tag }) => tag),
    ).toEqual(["expo@0.7.7", "api@0.2.3", "db-client@0.2.1"]);
  });

  it("given a release titled for several apps, when tagging, then each version it names gets its tag", () => {
    const commit = {
      sha: "9a1b2c3",
      subject: "chore(release): expo v0.2.0 and api v0.0.4 (#1740)",
    };

    expect(
      releaseTags(
        [
          { app: "expo", version: "0.2.0", commit },
          { app: "api", version: "0.0.4", commit },
        ],
        new Set(),
        new Set(),
      ).map(({ tag }) => tag),
    ).toEqual(["expo@0.2.0", "api@0.0.4"]);
  });

  it("given api 0.0.41 was released, when 0.0.4 is looked for, then that release does not count", () => {
    const commit = { sha: "9a1b2c3", subject: "chore(api): release v0.0.41" };

    expect(releaseTags([{ app: "api", version: "0.0.4", commit }], new Set(), new Set())).toEqual(
      [],
    );
  });

  it("given a version set by hand before releases existed, when tagging, then it is left alone", () => {
    const baseline = {
      sha: "cd43ad5",
      subject: "chore(release): the apps get versions and changelogs too",
    };

    expect(
      releaseTags([{ app: "landing", version: "0.1.0", commit: baseline }], new Set(), new Set()),
    ).toEqual([]);
  });

  it("given a tag pushed but its release notes missing, when resumed, then only the notes are written", () => {
    expect(
      releaseTags(
        [{ app: "api", version: "0.0.2", commit: RELEASE_COMMIT }],
        new Set(["api@0.0.2"]),
        new Set(),
      ),
    ).toMatchObject([{ tag: "api@0.0.2", needsTag: false, needsNotes: true }]);
  });

  it("given the tag and its notes exist, when resumed, then nothing is left to do", () => {
    const done = new Set(["api@0.0.2"]);

    expect(
      releaseTags([{ app: "api", version: "0.0.2", commit: RELEASE_COMMIT }], done, done),
    ).toEqual([]);
  });

  it("given a changelog, when a version's notes are read, then they hold that version's section only", () => {
    const changelog =
      "# @acme/expo\n\n## 0.2.1\n\n### Patch Changes\n\n- A fix.\n\n## 0.2.0\n\n### Minor Changes\n\n- Apple Vision.\n";

    expect(changelogSection(changelog, "0.2.0")).toBe("### Minor Changes\n\n- Apple Vision.");
  });

  it("given a version the changelog never mentions, when its notes are read, then it says so instead of an empty release", () => {
    expect(changelogSection("# @acme/expo\n", "0.1.114")).toBe("No changelog entry for 0.1.114.");
  });
});

const section = (body: string) => `# @acme/app\n\n## 0.7.1\n\n${body}\n\n## 0.7.0\n\n- Older.\n`;

describe("release notes read from a hard-wrapped changelog", () => {
  it("given a prettier-wrapped list item with its pull request, commit and thanks, when its notes are read, then the item is one line", () => {
    const changelog = section(
      [
        "### Patch Changes",
        "",
        "- [#2460](https://host.test/OWNER/REPO/pull/2460)",
        "  [`5f26d0c`](https://host.test/OWNER/REPO/commit/5f26d0c)",
        "  Thanks [@user](https://host.test/user)! - The preview update ships again: the 0.7.1",
        "  update failed before it was published.",
      ].join("\n"),
    );

    expect(changelogSection(changelog, "0.7.1")).toBe(
      [
        "### Patch Changes",
        "",
        "- [#2460](https://host.test/OWNER/REPO/pull/2460) [`5f26d0c`](https://host.test/OWNER/REPO/commit/5f26d0c) Thanks [@user](https://host.test/user)! - The preview update ships again: the 0.7.1 update failed before it was published.",
      ].join("\n"),
    );
  });

  it("given updated dependencies wrapped before their nested list, when the notes are read, then the item is one line and the nested items stay", () => {
    const changelog = section(
      [
        "- Updated dependencies",
        "  [[`dc4c44f`](https://host.test/OWNER/REPO/commit/dc4c44f)]:",
        "  - @acme/app@0.3.1",
        "  - @acme/ui@1.2.0",
      ].join("\n"),
    );

    expect(changelogSection(changelog, "0.7.1")).toBe(
      [
        "- Updated dependencies [[`dc4c44f`](https://host.test/OWNER/REPO/commit/dc4c44f)]:",
        "  - @acme/app@0.3.1",
        "  - @acme/ui@1.2.0",
      ].join("\n"),
    );
  });

  it("given a nested list whose items wrap, when the notes are read, then each item is one line at its own depth", () => {
    const changelog = section(
      [
        "- A parent item that wraps",
        "  onto a second line.",
        "  - A child item that also",
        "    wraps.",
        "",
        "  A second paragraph of the parent",
        "  that wraps too.",
      ].join("\n"),
    );

    expect(changelogSection(changelog, "0.7.1")).toBe(
      [
        "- A parent item that wraps onto a second line.",
        "  - A child item that also wraps.",
        "",
        "  A second paragraph of the parent that wraps too.",
      ].join("\n"),
    );
  });

  it("given a fenced code block and a table, when the notes are read, then their lines are left untouched", () => {
    const body = [
      "- Run the new command:",
      "",
      "  ```sh",
      "  shiplane ship",
      "    --dry-run",
      "  ```",
      "",
      "| Option | Default |",
      "| ------ | ------- |",
      "| a      | b       |",
    ].join("\n");

    expect(changelogSection(section(body), "0.7.1")).toBe(body);
  });
});

describe("a repository's own tag format", () => {
  it("given a single package tagged v<version>, when its version is tagged, then the tag is v0.4.0", () => {
    const commit = { sha: "9a1b2c3", subject: "chore(configs): release v0.4.0 (#40)" };

    expect(
      releaseTags(
        [{ app: "configs", version: "0.4.0", commit }],
        new Set(),
        new Set(),
        "v{version}",
      ),
    ).toMatchObject([{ tag: "v0.4.0", needsTag: true }]);
  });

  it("given plugins tagged <name>--v<version>, when the tag is named, then it follows that format", () => {
    expect(tagName("hexagonal-skill-builder", "1.2.0", "{name}--v{version}")).toBe(
      "hexagonal-skill-builder--v1.2.0",
    );
  });

  it("given no format, when the tag is named, then it stays <name>@<version>", () => {
    expect(tagName("expo", "0.4.8")).toBe("expo@0.4.8");
  });
});

describe("the tag before a version", () => {
  it("given v<version> tags, when the version before 0.4.0 is read, then it is v0.3.1", () => {
    expect(
      previousTag({
        tags: new Set(["v0.3.0", "v0.3.1", "v0.4.0"]),
        unit: "configs",
        version: "0.4.0",
        format: "v{version}",
      }),
    ).toBe("v0.3.1");
  });

  it("given api@1.0.0 and its beta before it, when the tag before 1.1.0 is read, then it is the release, not the prerelease", () => {
    expect(
      previousTag({
        tags: new Set(["api@1.0.0-beta.2", "api@1.0.0"]),
        unit: "api",
        version: "1.1.0",
      }),
    ).toBe("api@1.0.0");
  });

  it("given betas numbered past 9, when the tag before 1.0.0 is read, then it is beta.10 by number", () => {
    expect(
      previousTag({
        tags: new Set(["api@0.9.0", "api@1.0.0-beta.2", "api@1.0.0-beta.10", "api@1.0.0-beta.9"]),
        unit: "api",
        version: "1.0.0",
      }),
    ).toBe("api@1.0.0-beta.10");
  });

  it("given a prerelease, when the tag before it is read, then only the prereleases before it count", () => {
    expect(
      previousTag({
        tags: new Set(["api@0.9.0", "api@1.0.0-beta.2", "api@1.0.0-beta.12"]),
        unit: "api",
        version: "1.0.0-beta.11",
      }),
    ).toBe("api@1.0.0-beta.2");
  });

  it("given 0.1.9 and 0.1.10, when the tag before 0.2.0 is read, then versions compare as numbers", () => {
    expect(
      previousTag({
        tags: new Set(["v0.1.10", "v0.1.9"]),
        unit: "configs",
        version: "0.2.0",
        format: "v{version}",
      }),
    ).toBe("v0.1.10");
  });

  it("given a two-part tag and a three-part one, when the tag before is read, then the missing part counts as 0", () => {
    expect(
      previousTag({
        tags: new Set(["v1.0", "v1.0.1"]),
        unit: "configs",
        version: "1.1.0",
        format: "v{version}",
      }),
    ).toBe("v1.0.1");
  });

  it("given an alpha, a beta and a release candidate, when the tag before 1.0.0 is read, then it is the release candidate", () => {
    expect(
      previousTag({
        tags: new Set([
          "api@1.0.0-rc.1",
          "api@1.0.0-alpha.3",
          "api@1.0.0-beta.1",
          "api@1.0.0-beta",
        ]),
        unit: "api",
        version: "1.0.0",
      }),
    ).toBe("api@1.0.0-rc.1");
  });

  it("given another unit's newer tag, when the tag before api's 1.1.0 is read, then only api's own tags count", () => {
    expect(
      previousTag({ tags: new Set(["api@1.0.0", "web@1.0.5"]), unit: "api", version: "1.1.0" }),
    ).toBe("api@1.0.0");
  });

  it("given a format with text after the version, when the tag before is read, then the text is matched and left out of the version", () => {
    expect(
      previousTag({
        tags: new Set(["api/v1.0.0/stable", "api/v1.0.1/canary"]),
        unit: "api",
        version: "1.1.0",
        format: "{name}/v{version}/stable",
      }),
    ).toBe("api/v1.0.0/stable");
  });

  it("given a tag that only starts like a version tag, when the tag before the first release is read, then there is none", () => {
    expect(
      previousTag({
        tags: new Set(["vendor-2"]),
        unit: "configs",
        version: "0.1.0",
        format: "v{version}",
      }),
    ).toBeNull();
  });
});
