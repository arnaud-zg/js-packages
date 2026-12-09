import { describe, expect, it } from "vitest";

import { destinationOf, recordedNames } from "../deploys";

describe("the destination a deploy is recorded under", () => {
  it("given a provider and an environment, when a deploy is recorded, then its destination names the provider first", () => {
    expect(destinationOf("some-host", "production")).toBe("some-host/production");
  });

  it("given records written before providers named them, when deploys are read, then the plain name still counts, after the provider's", () => {
    expect(recordedNames("some-registry", "latest")).toEqual(["some-registry/latest", "latest"]);
  });
});
