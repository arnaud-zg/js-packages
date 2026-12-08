import { describe, expect, it } from "vitest";

import { recordedNames } from "../deploys";

describe("the environment a deploy is recorded under", () => {
  it("given records written before under the provider's name, when deploys are read, then they still count, after the plain name", () => {
    expect(recordedNames("some-registry", "latest")).toEqual(["latest", "some-registry/latest"]);
  });
});
