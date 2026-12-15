import { describe, expect, it } from "vitest";

import { nextStepVersion, taggedOn } from "../testVersion";

const FORMAT = "{name}@{version}";

const next = (overrides: Partial<Parameters<typeof nextStepVersion>[0]> = {}) =>
  nextStepVersion({
    next: "1.3.0",
    step: "staging",
    unit: "api",
    format: FORMAT,
    commits: new Map(),
    published: [],
    commit: "c2",
    shipped: new Set(),
    ...overrides,
  });

describe("the version a step takes next", () => {
  it("given a version no step saw yet, when it is numbered, then it takes 0", () => {
    expect(next()).toEqual({ version: "1.3.0-staging.0", number: 0, tagged: false });
  });

  it("given a fix after staging.0, when it is numbered, then it takes the next number", () => {
    const commits = new Map([["api@1.3.0-staging.0", "c1"]]);

    expect(next({ commits }).version).toBe("1.3.0-staging.1");
  });

  it("given a number npm took and no tag names, when it is numbered, then it is never reused", () => {
    expect(next({ published: ["1.3.0-staging.13"] }).version).toBe("1.3.0-staging.14");
  });

  it("given a tag on this commit that never shipped, when it is numbered, then that version is taken again", () => {
    const commits = new Map([["api@1.3.0-staging.4", "c2"]]);

    expect(next({ commits })).toEqual({ version: "1.3.0-staging.4", number: 4, tagged: true });
  });

  it("given a tag on this commit that has a record, when it is numbered, then its number is spent", () => {
    const commits = new Map([["api@1.3.0-staging.4", "c2"]]);

    expect(next({ commits, shipped: new Set(["1.3.0-staging.4"]) }).version).toBe(
      "1.3.0-staging.5",
    );
  });

  it("given the next version changed to 2.0.0, when it is numbered, then it starts again at 0", () => {
    const commits = new Map([["api@1.3.0-staging.4", "c1"]]);

    expect(next({ next: "2.0.0", commits }).version).toBe("2.0.0-staging.0");
  });
});

describe("the versions a step has tags for", () => {
  it("given tags of other steps, units and releases, when a step's are read, then only its own come back, newest first", () => {
    const tags = [
      "api@1.3.0-staging.2",
      "api@1.3.0-staging.10",
      "api@1.3.0-testing.0",
      "api@1.2.0",
      "web@1.3.0-staging.7",
      "api@1.3.0-pre-staging.1",
    ];

    expect(taggedOn(tags, { unit: "api", step: "staging", format: FORMAT })).toEqual([
      "1.3.0-staging.10",
      "1.3.0-staging.2",
    ]);
  });
});
