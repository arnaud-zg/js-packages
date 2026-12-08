import { describe, expect, it } from "vitest";

import { repoOf } from "../github";

describe("finding the repository", () => {
  it("reads owner/name from an ssh or https remote", () => {
    expect(repoOf("git@github.com:arnaud-zg/js-packages.git\n")).toBe("arnaud-zg/js-packages");
    expect(repoOf("https://github.com/arnaud-zg/js-packages")).toBe("arnaud-zg/js-packages");
  });
});
