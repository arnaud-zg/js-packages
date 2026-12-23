import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { githubPullRequests } from "../pull-requests";

const remoteUrl = "git@github.com:me/packages.git";
let cwd: string;
const file = () => path.join(cwd, ".github/workflows/maturity-score.yml");
const scheduleOf = (remote: string | undefined = remoteUrl, repo?: string) =>
  githubPullRequests({ repo })({ cwd, run: () => Promise.resolve("") }).schedule?.(remote);

beforeEach(async () => {
  cwd = await mkdtemp(path.join(tmpdir(), "maturity-schedule-"));
});

describe("refreshing the badges with a GitHub Actions workflow", () => {
  it.each([
    ["daily", "23 6 * * *"],
    ["weekly", "23 6 * * 0"],
    ["monthly", "23 6 1 * *"],
  ] as const)("given %s, then the workflow it writes runs at %s", async (every, cron) => {
    const said = await (await scheduleOf())?.set(every);

    const written = await readFile(file(), "utf8");
    expect(written).toContain(`- cron: "${cron}" # ${every}`);
    expect(written).toContain("${{ steps.project.outputs.exec }} maturity-score pr");
    expect(said).toContain("https://github.com/me/packages/settings/actions");
    expect((await scheduleOf())?.current).toBe(every);
  });

  it("given a workflow edited since, then only its schedule changes", async () => {
    await (await scheduleOf())?.set("weekly");
    const edited = `${await readFile(file(), "utf8")}      - run: echo mine\n`;
    await writeFile(file(), edited);

    await (await scheduleOf())?.set("monthly");

    expect(await readFile(file(), "utf8")).toBe(
      edited.replace('"23 6 * * 0" # weekly', '"23 6 1 * *" # monthly'),
    );
  });

  it("given a schedule written by hand, then it is told apart from the ones offered", async () => {
    await (await scheduleOf())?.set("weekly");
    await writeFile(file(), (await readFile(file(), "utf8")).replace("23 6 * * 0", "5 4 * * 2"));

    expect((await scheduleOf())?.current).toBe("custom");
  });

  it("given a workflow with no schedule, then it is left alone and says why", async () => {
    await (await scheduleOf())?.set("weekly");
    await writeFile(file(), "on: workflow_dispatch\n");

    await expect((await scheduleOf())?.set("daily")).rejects.toThrow("no `- cron:` line");
    expect(await readFile(file(), "utf8")).toBe("on: workflow_dispatch\n");
  });

  it.each([["git@gitlab.com:me/packages.git"], [""]])(
    "given a remote that is not GitHub (%s), then there is none to offer",
    async (remote) => {
      expect(await scheduleOf(remote)).toBeUndefined();
      expect(existsSync(file())).toBe(false);
    },
  );

  it("given a repo named in the config, then it counts as GitHub whatever the remote", async () => {
    expect(await scheduleOf("http://proxy.local/git/me/packages", "me/packages")).toBeDefined();
  });

  it("leaves the merge to a person unless told otherwise, and changes that line alone later", async () => {
    await (await scheduleOf())?.set("weekly");
    const manual = await readFile(file(), "utf8");
    expect(manual).toContain("AUTO_MERGE: false #");
    expect((await scheduleOf())?.merges).toBe(false);

    await (await scheduleOf())?.set("weekly", true);

    expect(await readFile(file(), "utf8")).toBe(
      manual.replace("AUTO_MERGE: false", "AUTO_MERGE: true"),
    );
    expect((await scheduleOf())?.merges).toBe(true);
  });

  it("given a workflow without that line, then there is no such choice to offer", async () => {
    await (await scheduleOf())?.set("weekly");
    await writeFile(file(), (await readFile(file(), "utf8")).replace(/ *AUTO_MERGE:.*\n/, ""));

    expect((await scheduleOf())?.merges).toBeUndefined();
  });
});
