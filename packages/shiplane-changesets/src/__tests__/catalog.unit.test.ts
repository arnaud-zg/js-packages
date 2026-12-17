import { describe, expect, it } from "vitest";

import { catalog } from "../catalog";

describe("the versioning a shiplane.yml names", () => {
  it.each(catalog.map((entry) => [entry.name, entry] as const))(
    "given %s with its own version command, when shiplane.yml is read, then the command is kept",
    (_name, entry) => {
      const version = ["pnpm", "-s", "changeset:version"];

      expect(entry.options.parse({ version })).toMatchObject({ version });
    },
  );
});
