// The kit a plugin tests with: a fake world at the ports, and the contract every quest keeps.
import { describe, expect, it } from "vitest";

import type { Subject } from "../domain/subject";
import type { Quest, QuestContext } from "../ports/quest.port";
import type { RoundBranch, Tag, VersionControl } from "../ports/version-control.port";
import { noVersionControl } from "../adapters/version-control/no-version-control";

export const sampleSubject = (overrides: Partial<Subject> = {}): Subject => ({
  id: "sample",
  names: ["sample"],
  version: "0.1.0",
  dirs: ["packages/sample"],
  ...overrides,
});

export type Routes = Record<string, unknown>;

/**
 * A repository with no git: `tags` answers those starting with the prefix, oldest first. Anything
 * left out throws, as when a game names no version control.
 */
export const fakeVersionControl = ({
  tags,
  remoteUrl,
  commitMessage = noVersionControl.commitMessage,
  changes,
  currentBranch,
  pushBranch,
}: {
  tags?: Tag[];
  remoteUrl?: string;
  commitMessage?: VersionControl["commitMessage"];
  /** The uncommitted work it answers, asked each time. */
  changes?: () => string;
  currentBranch?: string;
  /** Told each branch pushed. */
  pushBranch?: (change: RoundBranch) => void;
} = {}) =>
  ({
    tags: (prefix: string) =>
      tags
        ? Promise.resolve(
            tags
              .filter((tag) => tag.name.startsWith(prefix))
              .sort((a, b) => a.date.getTime() - b.date.getTime()),
          )
        : noVersionControl.tags(prefix),
    remoteUrl: () =>
      remoteUrl === undefined ? noVersionControl.remoteUrl() : Promise.resolve(remoteUrl),
    commitMessage,
    // Left out, a method is missing, as in a version control that only reads.
    ...(changes && { changes: () => Promise.resolve(changes()) }),
    ...(currentBranch !== undefined && { currentBranch: () => Promise.resolve(currentBranch) }),
    ...(pushBranch && {
      pushBranch: (change: RoundBranch) => Promise.resolve(pushBranch(change)),
    }),
  }) satisfies VersionControl;

/**
 * A world with no network and no shell: `fetch` answers the URL that starts with a route's key
 * with its JSON (a 404 when none does), and `run` answers `command args…` the same way.
 */
export const fakeContext = ({
  now = new Date("2026-12-08T12:00:00Z"),
  cwd = "/repo",
  env = {},
  fetch = {},
  run = {},
  versionControl = noVersionControl,
}: {
  now?: Date;
  cwd?: string;
  env?: Record<string, string>;
  fetch?: Routes;
  run?: Record<string, string>;
  versionControl?: VersionControl;
} = {}): QuestContext => ({
  now,
  cwd,
  env,
  fetch: (input) => {
    const url = input instanceof Request ? input.url : String(input);
    const key = Object.keys(fetch).find((route) => url.startsWith(route));
    const json = { status: 200, headers: { "content-type": "application/json" } };
    return Promise.resolve(
      key === undefined
        ? new Response("not found", { status: 404 })
        : new Response(JSON.stringify(fetch[key]), json),
    );
  },
  run: (command, args) => {
    const line = [command, ...args].join(" ");
    const answer = Object.entries(run).find(([route]) => line.startsWith(route))?.[1];
    return answer === undefined
      ? Promise.reject(new Error(`${line}: not faked`))
      : Promise.resolve(answer);
  },
  versionControl,
});

/** What every quest keeps: an answer of met and evidence, and the same answer for the same world. */
export const questContract = (
  name: string,
  quest: () => Quest,
  world: { subject: Subject; context: QuestContext },
) =>
  describe(`${name}, as any quest`, () => {
    it("answers whether it is met, with evidence a person can read", async () => {
      const answer = await quest().check(world.subject, world.context);
      expect(typeof answer.met).toBe("boolean");
      expect(answer.evidence.trim()).not.toBe("");
      expect(answer.evidence).not.toContain("\n");
    });

    it("gives the same answer twice for the same world", async () => {
      const first = await quest().check(world.subject, world.context);
      expect(await quest().check(world.subject, world.context)).toEqual(first);
    });
  });
