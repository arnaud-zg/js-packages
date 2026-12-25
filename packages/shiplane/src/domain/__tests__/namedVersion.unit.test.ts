import { describe, expect, it } from "vitest";

import { namedVersion } from "../namedVersion";

describe("Rule: a person names a unit, or one exact version of it", () => {
  it.each([
    ["site", { unit: "site" }],
    ["site@1.2.0", { unit: "site", version: "1.2.0" }],
    ["site@1.2.0-rc.0", { unit: "site", version: "1.2.0-rc.0" }],
    ["@acme/site", { unit: "@acme/site" }],
    ["@acme/site@1.2.0", { unit: "@acme/site", version: "1.2.0" }],
    ["site@latest", { unit: "site@latest" }],
  ])("given %s, then it is %j", (text, named) => {
    expect(namedVersion(text)).toEqual(named);
  });
});
