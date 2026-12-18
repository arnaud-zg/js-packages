import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import { publicDependents } from "../public-dependents.quest";

const SEARCH = "https://api.github.com/search/code";
const subject = sampleSubject({ id: "shiplane", names: ["shiplane", "@shiplane/npm"] });
const file = (repo: string) => `https://api.github.com/repos/${repo}/contents/package.json`;
const hit = (repo: string, isPrivate = false) => ({
  url: file(repo),
  repository: { full_name: repo, private: isPrivate, owner: { login: repo.split("/")[0] } },
});
const manifest = (json: object) => ({
  content: Buffer.from(JSON.stringify(json)).toString("base64"),
});
const github = (hits: ReturnType<typeof hit>[], files: Record<string, object>) =>
  fakeContext({
    env: { GITHUB_REPOSITORY: "me/packages", GITHUB_TOKEN: "t" },
    fetch: {
      [SEARCH]: { items: hits },
      ...Object.fromEntries(
        Object.entries(files).map(([repo, json]) => [file(repo), manifest(json)]),
      ),
    },
  });

describe("Used by other repos, read from GitHub code search", () => {
  it("given 2 outside public repos that depend on it, then it is met and names them", async () => {
    const context = github([hit("alice/app"), hit("bob/site")], {
      "alice/app": { dependencies: { shiplane: "^0.5.0" } },
      "bob/site": { devDependencies: { shiplane: "^0.5.0" } },
    });

    expect(await publicDependents().check(subject, context)).toEqual({
      met: true,
      evidence: "2 public repos use it: alice/app, bob/site",
    });
  });

  it("given excludedOwners, private repos and look-alike names, then none count", async () => {
    const context = github(
      [hit("me/tool"), hit("my-org/app"), hit("carol/secret", true), hit("dave/shiplane")],
      {
        "me/tool": { dependencies: { shiplane: "^0.5.0" } },
        "my-org/app": { dependencies: { shiplane: "^0.5.0" } },
        "carol/secret": { dependencies: { shiplane: "^0.5.0" } },
        "dave/shiplane": { name: "shiplane" },
      },
    );

    expect(
      await publicDependents({ excludedOwners: ["me", "My-Org"] }).check(subject, context),
    ).toEqual({
      met: false,
      evidence: "0 of 2 public repos use it",
    });
  });

  it("given no excludedOwners, then only the repository's owner is left out", async () => {
    const context = github([hit("me/tool"), hit("my-org/app")], {
      "me/tool": { dependencies: { shiplane: "^0.5.0" } },
      "my-org/app": { dependencies: { shiplane: "^0.5.0" } },
    });

    expect(await publicDependents().check(subject, context)).toEqual({
      met: false,
      evidence: "1 of 2 public repos use it: my-org/app",
    });
  });

  it("given excludedOwners without the repository's owner, then the owner's repos count", async () => {
    const context = github([hit("me/tool"), hit("my-org/app")], {
      "me/tool": { dependencies: { shiplane: "^0.5.0" } },
      "my-org/app": { dependencies: { shiplane: "^0.5.0" } },
    });

    expect(await publicDependents({ excludedOwners: ["my-org"] }).check(subject, context)).toEqual({
      met: false,
      evidence: "1 of 2 public repos use it: me/tool",
    });
  });

  it("given no token set and gh signed in, then it searches with gh's token", async () => {
    let authorization: string | null = null;
    const context = fakeContext({
      env: { GITHUB_REPOSITORY: "me/packages" },
      run: { "gh auth token": "gho_signed_in\n" },
    });
    context.fetch = (input, init) => {
      authorization = new Headers(init?.headers).get("authorization");
      return Promise.resolve(Response.json({ items: [] }));
    };

    await publicDependents().check(subject, context);

    expect(authorization).toBe("Bearer gho_signed_in");
  });

  it("given no token set and gh signed out, then it throws so the last answer is kept", async () => {
    await expect(publicDependents().check(subject, fakeContext())).rejects.toThrow(
      "GitHub code search needs a token: run `gh auth login` or set GITHUB_TOKEN",
    );
  });
});

questContract("publicDependents", () => publicDependents(), { subject, context: github([], {}) });
