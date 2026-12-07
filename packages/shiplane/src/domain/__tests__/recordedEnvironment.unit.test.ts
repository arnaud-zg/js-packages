import { describe, expect, it } from "vitest";

import { recordedEnvironment, recordedNames } from "../deploys";

describe("the environment a deploy is recorded under", () => {
  it("given a provider and an environment, when a deploy is recorded, then its environment names the provider first", () => {
    expect(recordedEnvironment("some-host", "production")).toBe("some-host/production");
  });

  it("given records written before providers named them, when deploys are read, then the plain name still counts, after the provider's", () => {
    expect(recordedNames("some-registry", "latest")).toEqual(["some-registry/latest", "latest"]);
  });
});
