import { describe, expect, it } from "vitest";

import type { SavedDeploy } from "../deployRecord";
import { byBranch, liveTries, tryName } from "../tries";

const record = (
  unit: string,
  branch: string,
  over: Partial<SavedDeploy> & { removed?: true } = {},
): SavedDeploy => {
  const { removed, ...rest } = over;
  return {
    id: `${unit}-${branch}`,
    ref: "a1b2c3d",
    destination: "host/try",
    commit: "a1b2c3d",
    status: "success",
    at: "2026-10-12T08:00:00Z",
    details: {
      format: 1,
      unit,
      version: "1.3.0-x.a1b2c3d",
      branch,
      environment: "try",
      provider: "host",
      target: `acme-${unit}-try`,
      url: null,
      via: "local",
      ...(removed ? { removed } : {}),
    },
    ...rest,
  };
};
const placeOf = ({ target }: { target: string }) => target;

describe("the name a branch is tried under", () => {
  it.each([
    ["feat/Login_page", "feat-login-page"],
    ["staging", "try-staging"],
    ["main", "try-main"],
    ["feat/a-very-long-branch-name-for-a-site", "feat-a-very-long-branch-name"],
  ])("given %s, when it is named, then it is %s", (branch, name) => {
    expect(tryName(branch, ["staging"])).toBe(name);
  });
});

describe("the tries still up", () => {
  it("given two branches on one place, when they are read, then only the newest is there", () => {
    const tries = liveTries([record("api", "feat/login"), record("api", "feat/search")], placeOf);

    expect(tries.map(({ branch }) => branch)).toEqual(["feat/login"]);
  });

  it("given the newest failed, when they are read, then the one before is still there", () => {
    const records = [
      record("api", "feat/login", { status: "failed" }),
      record("api", "feat/search"),
    ];

    expect(liveTries(records, placeOf).map(({ branch }) => branch)).toEqual(["feat/search"]);
  });

  it("given one was removed, when they are read, then its place is empty", () => {
    const records = [record("api", "feat/login", { removed: true }), record("api", "feat/login")];

    expect(liveTries(records, placeOf)).toEqual([]);
  });

  it("given several units of a branch, when they are grouped, then they are under it", () => {
    const tries = liveTries([record("api", "feat/login"), record("sdk", "feat/login")], placeOf);

    expect([...byBranch(tries)].map(([branch, all]) => [branch, all.length])).toEqual([
      ["feat/login", 2],
    ]);
  });
});
