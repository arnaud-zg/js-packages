import {
  fakeContext,
  fakeVersionControl,
  questContract,
  sampleSubject,
} from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import { repoOf, resolveRepo } from "../github";
import { githubIssues } from "../github-issues.quest";
import { outsidePeople } from "../outside-people.quest";

const REPO = "https://api.github.com/repos/arnaud-zg/js-packages";
const subject = sampleSubject({
  id: "shiplane",
  names: ["shiplane", "@shiplane/npm"],
  dirs: ["packages/shiplane", "packages/shiplane-npm"],
});
const env = { GITHUB_REPOSITORY: "arnaud-zg/js-packages", GITHUB_TOKEN: "t" };
const label = (name: string) => ({ name });
const bug = (number: number, state: string, created_at: string, pkg = "pkg: @shiplane/npm") => ({
  number,
  state,
  created_at,
  labels: [label("bug"), label("priority: high"), label(pkg)],
});
const bugs = (...issues: unknown[]) =>
  fakeContext({
    env,
    fetch: { [`${REPO}/issues?state=all&labels=bug%2Cpriority%3A%20high`]: issues },
  });

describe("Bug free, read from GitHub issues", () => {
  it("given no serious bug for any of the family's packages, then it is met", async () => {
    const answer = await githubIssues().check(
      subject,
      bugs(bug(3, "open", "2026-12-01T00:00:00Z", "pkg: other")),
    );

    expect(answer).toEqual({ met: true, evidence: "no serious bug in 3 months" });
  });

  it("given a serious bug open on a plugin of the family, then it names it", async () => {
    const answer = await githubIssues().check(
      subject,
      bugs(bug(12, "open", "2026-01-01T00:00:00Z")),
    );

    expect(answer).toEqual({ met: false, evidence: "#12 is open" });
  });

  it("given one closed but opened last month, then it is not met yet", async () => {
    const answer = await githubIssues().check(
      subject,
      bugs(bug(14, "closed", "2026-11-20T00:00:00Z")),
    );

    expect(answer).toEqual({ met: false, evidence: "#14 opened 2026-11-20" });
  });
});

const people = (issues: unknown[], commits: unknown[]) =>
  fakeContext({
    env,
    fetch: {
      [`${REPO}/issues?state=all&labels=pkg%3A%20shiplane&`]: issues,
      [`${REPO}/issues?state=all&labels=pkg%3A%20%40shiplane%2Fnpm`]: [],
      [`${REPO}/commits?path=packages%2Fshiplane&`]: commits,
      [`${REPO}/commits?path=packages%2Fshiplane-npm`]: [],
    },
  });

describe("asking GitHub during one round", () => {
  it("asks for the same list once, however many subjects need it", async () => {
    const context = bugs();
    let calls = 0;
    const counted = {
      ...context,
      fetch: (...args: Parameters<typeof fetch>) => {
        calls += 1;
        return context.fetch(...args);
      },
    };

    await githubIssues().check(subject, counted);
    await githubIssues().check(sampleSubject({ id: "tidy", names: ["tidy"] }), counted);

    expect(calls).toBe(1);
  });
});

describe("Has friends, read from GitHub issues and commits", () => {
  it("counts outside people once, never the owner or a bot", async () => {
    const answer = await outsidePeople().check(
      subject,
      people(
        [
          { user: { login: "alice" } },
          { user: { login: "arnaud-zg" } },
          { user: { login: "renovate[bot]", type: "Bot" } },
        ],
        [{ author: { login: "alice" } }, { author: { login: "bob" } }, { author: null }],
      ),
    );

    expect(answer).toEqual({ met: false, evidence: "2 of 5 outside people: alice, bob" });
  });

  it("given enough outside people, then it is met", async () => {
    const answer = await outsidePeople({ min: 2 }).check(
      subject,
      people([{ user: { login: "alice" } }], [{ author: { login: "bob" } }]),
    );

    expect(answer).toEqual({ met: true, evidence: "2 outside people: alice, bob" });
  });
});

describe("finding the repository", () => {
  it("reads owner/name from an ssh or https remote", () => {
    expect(repoOf("git@github.com:arnaud-zg/js-packages.git\n")).toBe("arnaud-zg/js-packages");
    expect(repoOf("https://github.com/arnaud-zg/js-packages")).toBe("arnaud-zg/js-packages");
  });

  it("given no repo nor GITHUB_REPOSITORY, then it reads the remote from version control", async () => {
    const context = fakeContext({
      versionControl: fakeVersionControl({ remoteUrl: "git@github.com:me/packages.git" }),
    });

    expect(await resolveRepo(undefined, context)).toBe("me/packages");
  });
});

questContract("githubIssues", () => githubIssues(), { subject, context: bugs() });
questContract("outsidePeople", () => outsidePeople(), { subject, context: people([], []) });
