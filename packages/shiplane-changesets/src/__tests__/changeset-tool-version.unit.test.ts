import { readToolVersion } from "shiplane/plugin";
import { describe, expect, it } from "vitest";

import { changesetsVersioning } from "../changesets-versioning.adapter";

const tool = () =>
  (changesetsVersioning().requirements?.() ?? [])
    .flatMap(({ tools }) => tools ?? [])
    .find((found) => found.name === "changeset");

describe("Feature: the changeset version the release checks", () => {
  it("given the adapter, when its tools are listed, then changeset needs 2.0.0 or later", () => {
    expect(tool()?.minimum).toBe("2.0.0");
  });

  it.each([
    ["2.27.11\n", "2.27.11"],
    ["2.0.0\n", "2.0.0"],
  ])("given changeset printing %j, when its version is read, then it is %s", (output, version) => {
    expect(tool()).toBeDefined();
    expect(readToolVersion(output)).toBe(version);
  });
});
