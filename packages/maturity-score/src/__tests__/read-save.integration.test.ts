import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import type { Quest } from "../ports/quest.port";
import { listed } from "../adapters/quests/listed.quest";
import { saveFile } from "../adapters/save/save-file.store";
import { defineGame } from "../application/define-game";
import { play } from "../application/play";
import { parseSave, subjectsMeeting } from "../save";
import { fakeContext } from "../testing/public";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "maturity-"));
});

const round = (popular: Quest) =>
  play(
    defineGame({
      subjects: () => Promise.resolve(["tidy", "known", "new"].map((id) => ({ id, names: [id] }))),
      levels: [
        { name: "Egg", icon: "🥚" },
        {
          name: "Hatchling",
          icon: "🐣",
          quests: { "Well explained": listed(["tidy"]), Popular: popular },
        },
      ],
    }),
    { context: fakeContext(), save: saveFile(folder), write: () => Promise.resolve() },
  );
const popular: Quest = {
  check: ({ id }) => Promise.resolve({ met: id === "known", evidence: "downloads" }),
};
const offline: Quest = { check: () => Promise.reject(new Error("rate limited")) };
const written = async (): Promise<unknown> =>
  JSON.parse(await readFile(path.join(folder, "save.json"), "utf8"));

describe("reading the save of a round", () => {
  it("reads back all that the round wrote", async () => {
    await round(popular);
    await round(offline);

    const json = await written();

    expect(parseSave(json)).toEqual(json);
  });

  it("names the subjects that meet any of the quests asked for", async () => {
    await round(popular);
    const save = parseSave(await written());

    expect(subjectsMeeting(save, { anyOf: ["Popular"] })).toEqual(["known"]);
    expect(subjectsMeeting(save, { anyOf: ["Well explained", "Popular"] }).sort()).toEqual([
      "known",
      "tidy",
    ]);
    expect(subjectsMeeting(save, { anyOf: ["No such quest"] })).toEqual([]);
    expect(subjectsMeeting(save, { anyOf: [] })).toEqual([]);
  });

  it("given a quest that could not be checked, then its kept answer does not count", async () => {
    await round(popular);
    await round(offline);
    const save = parseSave(await written());

    expect(save.subjects.known?.results.Popular).toMatchObject({ met: true, stale: true });
    expect(subjectsMeeting(save, { anyOf: ["Popular"] })).toEqual([]);
  });

  it("given a save with fields of a later version, then it still reads", async () => {
    await round(popular);
    const json = await written();

    expect(parseSave({ ...Object(json), season: 2 })).toEqual(json);
  });

  it("given something else, then it says what is wrong and where", () => {
    expect(() => parseSave({ playedAt: "2026-12-08", subjects: { tidy: {} } })).toThrow(
      /Not a maturity-score save:[\s\S]*subjects\.tidy\.level/,
    );
    expect(() => parseSave(undefined)).toThrow("Not a maturity-score save");
  });
});
