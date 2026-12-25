import { describe, expect, it } from "vitest";

import type { StatusPlan } from "../changes";
import { TEST_FLOW } from "../../testing/flow";
import { SAMPLE_UNITS } from "../../testing/sample";
import { draggedUnits, leftBehind } from "../companions";

const DEPENDENCIES = {
  "@acme/expo": ["@acme/shared", "@acme/assets"],
  "@acme/api": ["@acme/translator", "@acme/core"],
  "@acme/admin": ["@acme/assets", "@acme/core"],
  "@acme/translator": ["@acme/assets"],
  "@acme/landing": [],
};

// What changeset status answers when expo's translations change: assets moves, its users follow.
const TRANSLATIONS: StatusPlan = {
  changesets: [
    {
      id: "home-news",
      summary: "the home screen says when a message is new.",
      releases: [
        { name: "@acme/expo", type: "patch" },
        { name: "@acme/assets", type: "patch" },
      ],
    },
  ],
  releases: [
    {
      name: "@acme/expo",
      type: "patch",
      oldVersion: "0.2.1",
      newVersion: "0.2.2",
      changesets: ["home-news"],
    },
    {
      name: "@acme/assets",
      type: "patch",
      oldVersion: "0.1.0",
      newVersion: "0.1.1",
      changesets: ["home-news"],
    },
    {
      name: "@acme/translator",
      type: "patch",
      oldVersion: "0.1.1",
      newVersion: "0.1.2",
      changesets: [],
    },
    { name: "@acme/api", type: "patch", oldVersion: "0.0.7", newVersion: "0.0.8", changesets: [] },
    {
      name: "@acme/admin",
      type: "patch",
      oldVersion: "0.1.4",
      newVersion: "0.1.5",
      changesets: [],
    },
  ],
};

describe("apps a preview release takes along without being picked", () => {
  it("given only expo picked and its changes move assets, when the release is planned, then api and admin go too, each with the package that drags it", () => {
    expect(draggedUnits(TRANSLATIONS, DEPENDENCIES, SAMPLE_UNITS, new Set(["expo"]))).toEqual([
      {
        app: "api",
        version: "0.0.8",
        with: ["expo"],
        why: "uses @acme/translator → @acme/assets, which expo's changes move",
      },
      {
        app: "admin",
        version: "0.1.5",
        with: ["expo"],
        why: "uses @acme/assets, which expo's changes move",
      },
    ]);
  });

  it("given status lists landing with no bump, when only expo is picked, then landing does not go along", () => {
    const unmoved: StatusPlan = {
      ...TRANSLATIONS,
      releases: [
        ...TRANSLATIONS.releases,
        {
          name: "@acme/landing",
          type: "none",
          oldVersion: "0.4.0",
          newVersion: "0.4.0",
          changesets: [],
        },
      ],
    };

    expect(
      draggedUnits(unmoved, DEPENDENCIES, SAMPLE_UNITS, new Set(["expo"])).map(({ app }) => app),
    ).toEqual(["api", "admin"]);
  });

  it("given every moving app picked, when the release is planned, then nothing goes along unasked", () => {
    expect(
      draggedUnits(TRANSLATIONS, DEPENDENCIES, SAMPLE_UNITS, new Set(["expo", "api", "admin"])),
    ).toEqual([]);
  });
});

const notes = (...lines: string[]) => `### Patch Changes\n\n${lines.join("\n")}`;

describe("packages that stay at their version when one they use is released", () => {
  const UNITS = ["score", "tool", "tool-git", "site"].map((name) => ({ name, packageName: name }));
  const USES = { score: [], tool: ["score"], "tool-git": ["tool"], site: ["assets"], assets: [] };
  const moved = (...names: string[]): StatusPlan => ({
    changesets: [
      { id: "decide", summary: "decides.", releases: [{ name: names[0] ?? "", type: "minor" }] },
    ],
    releases: names.map((name, index) => ({
      name,
      type: index === 0 ? "minor" : "patch",
      oldVersion: "0.2.0",
      newVersion: index === 0 ? "0.3.0" : "0.2.1",
      changesets: index === 0 ? ["decide"] : [],
    })),
  });
  const behind = (
    plan: StatusPlan,
    scope: string[],
    fixed: string[][] = [],
    uses: Record<string, string[]> = USES,
  ) => leftBehind(plan, uses, UNITS, { scope: new Set(scope), fixed });

  it("given only score picked, when tool uses it and tool-git uses tool, then both stay", () => {
    const stays = behind(moved("score", "tool", "tool-git"), ["score"]);

    expect(stays).toEqual(expect.arrayContaining(["tool", "tool-git"]));
    expect(stays).not.toContain("score");
  });

  it("given a picked unit uses tool, when score moves both, then tool cannot stay", () => {
    expect(behind(moved("score", "tool", "tool-git"), ["score", "tool-git"])).toEqual([]);
  });

  it("given tool always releases with score, when only score is picked, then tool goes and what uses it stays", () => {
    const stays = behind(moved("score", "tool", "tool-git"), ["score"], [["score", "tool"]]);

    expect(stays).toContain("tool-git");
    expect(stays).not.toContain("tool");
  });

  it("given a picked unit uses an internal package that moves, when site uses it too, then site still goes along", () => {
    const uses = { ...USES, score: ["assets"] };

    expect(behind(moved("assets", "score", "site"), ["score"], [], uses)).toEqual([]);
  });

  it("given site is picked with an internal package that moves, when tool uses site, then tool stays", () => {
    const stays = behind(moved("assets", "site", "tool"), ["site"], [], {
      ...USES,
      tool: ["site"],
    });

    expect(stays).toContain("tool");
    expect(stays).not.toContain("assets");
  });

  it("given only site uses the internal packages that move, when score is picked, then they wait with site", () => {
    const uses = { ...USES, site: ["assets"], assets: ["icons"], icons: [] };
    const stays = behind(moved("icons", "assets", "site", "score"), ["score"], [], uses);

    expect(stays).toEqual(expect.arrayContaining(["icons", "assets", "site"]));
    expect(stays).not.toContain("score");
  });

  it("given one changeset names score and an internal package, when site uses the package, then site still goes along", () => {
    const plan = moved("assets", "site", "score");
    const [changeset] = plan.changesets;
    changeset?.releases.push({ name: "score", type: "patch" });

    expect(behind(plan, ["score"])).toEqual([]);
  });

  it("given an internal package no unit uses, when score is picked, then it moves with the release", () => {
    const uses = { ...USES, notes: [] };

    expect(behind(moved("notes", "score", "tool"), ["score"], [], uses)).not.toContain("notes");
  });

  it("given nothing unpicked moves, when the release is planned, then nothing is left behind", () => {
    expect(behind(moved("score"), ["score"])).toEqual([]);
  });
});
