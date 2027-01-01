import { describe, expect, it } from "vitest";

import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { backendService } from "../../modules/backend-service/backend-service.module";
import { testContext, testUnit } from "../../testing/releaseContext";
import { promoteRelease } from "../releaseOnPath";
import { tryBranch } from "../tryBranch";
import { unknownUnits } from "../unknownUnit";

const RULE = "A unit's name is its folder's, or the name: in its unit file. Known units: ";

/** Units by name, each with the service it ships to. */
const shipping = (services: Record<string, string | Record<string, string>>) =>
  testContext({
    units: Object.entries(services).map(([name, service]) =>
      testUnit(name, { module: "backend-service", options: { service } }),
    ),
    modules: [backendService({ serverHosting: serverHostingFake() })],
  });

const refused = (names: string[], services: Parameters<typeof shipping>[0]) => {
  const { context } = shipping(services);
  return unknownUnits(names, context.release.units, context);
};

describe("Feature: a name that is no unit gets a useful answer", () => {
  it("given the name of the place old-address ships to, when it is typed, then old-address is the name to type", () => {
    expect(refused(["acme-site"], { shop: "acme-shop", "old-address": "acme-site" })).toEqual([
      'unknown unit "acme-site"',
      '"acme-site" is where old-address (apps/old-address) ships. To ship that, type: old-address',
      `${RULE}shop, old-address`,
    ]);
  });

  it("given a place of one step only, when it is typed, then its unit is still found", () => {
    const service = { preview: "acme-site-preview", production: "acme-site" };

    expect(refused(["acme-site-preview"], { "old-address": service })?.[1]).toContain(
      "type: old-address",
    );
  });

  it("given two units shipping to one place, when it is typed, then both are named", () => {
    expect(refused(["acme-site"], { docs: "acme-site", blog: "acme-site" })?.[1]).toBe(
      '"acme-site" is where docs (apps/docs) and blog (apps/blog) ship. To ship one, type its name',
    );
  });

  it("given a typo, when it is typed, then the closest unit is suggested", () => {
    expect(refused(["shpo"], { shop: "acme-shop", docs: "acme-docs" })?.[1]).toBe(
      '"shpo": did you mean "shop"?',
    );
  });

  it("given a name like nothing else, when it is typed, then only the rule and the units are said", () => {
    expect(refused(["zzzzzzzz"], { shop: "acme-shop" })).toEqual([
      'unknown unit "zzzzzzzz"',
      `${RULE}shop`,
    ]);
  });

  it("given several unknown names, when they are typed, then each gets its own hint", () => {
    expect(
      refused(["acme-site", "shop", "dcos"], { shop: "acme-site", docs: "acme-docs" }),
    ).toEqual([
      'unknown units "acme-site" and "dcos"',
      '"acme-site" is where shop (apps/shop) ships. To ship that, type: shop',
      '"dcos": did you mean "docs"?',
      `${RULE}shop, docs`,
    ]);
  });

  it("given known names only, when they are typed, then nothing is refused", () => {
    expect(refused(["shop"], { shop: "acme-shop" })).toBeNull();
  });

  it.each([
    ["promote", promoteRelease],
    ["try", tryBranch],
  ] as const)(
    "given the place's name, when %s takes it, then it says which unit to type and ships nothing",
    async (_command, run) => {
      const { context, output, host } = shipping({ "old-address": "acme-site" });

      expect(await run(context, { units: ["acme-site"] })).toBe(false);

      expect(output.text).toContain("To ship that, type: old-address");
      expect([...host.records.values()]).toEqual([]);
    },
  );
});
