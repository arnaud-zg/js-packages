import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ServiceAdapter, Shell, SourceControlPort } from "shiplane/plugin";
import { commandFailed, mustCapture, retrying } from "shiplane/plugin";

import { GIT_TOOL } from "./git-tool";

export interface GitOptions {
  /** The branch releases start from; origin's default branch, main or master, when absent. */
  main?: string;
  /** Run on the files of a commit before it is made, such as a formatter. */
  format?: string[];
  /** How long to wait before each new try of a push the network dropped, in ms. */
  retryDelays?: number[];
}

// The network let go; a rejection or a missing right fails the same way on every try.
const DROPPED =
  /closed by remote host|connection (reset|refused|timed out)|could not resolve host|operation timed out|early eof|rpc failed|remote end hung up|unexpected disconnect|broken pipe|kex_exchange_identification/i;

// Origin answered, and refused: what a token with no right to write gets.
const DENIED = /denied|not granted|returned error: 40[13]|could not read username/i;

// What a release pushes is versions, changelogs and tags of code main already checked. The
// pre-push checks would redo minutes of work with the connection open, until GitHub drops it.
const PUSH = ["push", "--no-verify", "--quiet"];

const gitSource = ({
  root,
  shell,
  options,
}: {
  root: string;
  shell: Shell;
  options: GitOptions;
}): SourceControlPort => {
  const run = (args: string[]) => shell.capture("git", args, { cwd: root });
  const must = async (args: string[]) =>
    (await mustCapture({ shell, command: "git", args, cwd: root })).trim();
  const network = async (args: string[]) => {
    const result = await retrying({
      run: () => run(args),
      retryable: ({ status, stderr }) => status !== 0 && DROPPED.test(stderr),
      delays: options.retryDelays ?? [2_000, 10_000],
    });
    if (result.status !== 0) throw commandFailed({ label: `git ${args[0] ?? ""}`, result });
  };
  const maybe = async (args: string[]) => {
    const result = await run(args);
    return result.status === 0 ? result.stdout.trim() : null;
  };
  // Callers reading at the same time share one fetch: two at once only race for the same refs.
  const fetching = new Map<string, Promise<unknown>>();
  const fetchOnce = (args: string[]) => {
    const key = args.join(" ");
    const running = fetching.get(key);
    if (running) return running;
    const started = run(["fetch", "--quiet", ...args]).finally(() => fetching.delete(key));
    fetching.set(key, started);
    return started;
  };
  const lines = (text: string | null) => (text ?? "").split("\n").filter(Boolean);
  const exists = async (ref: string) =>
    (await maybe(["rev-parse", "--verify", "--quiet", ref])) !== null;
  const detected = async () => {
    // A clone knows origin's default; a repository made with `git init` and a remote may not.
    const head = await maybe(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
    if (head) return head.replace(/^origin\//, "");
    for (const name of ["main", "master"]) {
      if ((await exists(`refs/heads/${name}`)) || (await exists(`refs/remotes/origin/${name}`))) {
        return name;
      }
    }
    return "main";
  };
  // Read once per port: every unit a run looks at asks for it.
  let known: Promise<string> | null = null;
  const defaultBranch = () => (known ??= options.main ? Promise.resolve(options.main) : detected());

  // One folder per repository and ref, so a rerun replaces what a stopped one left.
  const folderOf = (ref: string) =>
    path.join(
      os.tmpdir(),
      "shiplane-checkouts",
      createHash("sha256").update(root).digest("hex").slice(0, 12),
      ref.replace(/[^\w.@-]/g, "-"),
    );
  const removeCheckout = async (folder: string) => {
    await run(["worktree", "remove", "--force", folder]);
    fs.rmSync(folder, { recursive: true, force: true });
    await run(["worktree", "prune"]);
  };

  return {
    defaultBranch,
    checkoutAt: async (ref) => {
      const folder = folderOf(ref);
      await removeCheckout(folder);
      await must(["worktree", "add", "--detach", folder, `${ref}^{commit}`]);
      return { root: folder, remove: () => removeCheckout(folder) };
    },
    position: async () => {
      const main = await defaultBranch();
      // Offline, the last fetched origin/<default> still says whether it moved.
      await fetchOnce(["origin", main]);
      return {
        branch: await must(["rev-parse", "--abbrev-ref", "HEAD"]),
        head: await must(["rev-parse", "HEAD"]),
        originMain: await must(["rev-parse", `origin/${main}`]),
      };
    },
    head: () => must(["rev-parse", "HEAD"]),
    isClean: async () => (await must(["status", "--porcelain", "--untracked-files=no"])) === "",
    tagCommit: (tag) => maybe(["rev-parse", "--verify", "--quiet", `${tag}^{commit}`]),
    versionCommit: async (dir, manifest, version) => {
      const found = await maybe([
        "log",
        "-1",
        "--format=%H%x00%s",
        "-S",
        `"version": "${version}"`,
        "--",
        `${dir}/${manifest}`,
      ]);
      const [sha = "", subject = ""] = (found ?? "").split("\0");
      return sha ? { sha, subject } : null;
    },
    commitsBetween: async (from, to) =>
      (await must(["log", "--format=%x00%s", "--name-only", `${from}..${to}`]))
        .split("\0")
        .filter(Boolean)
        .map((entry) => {
          const [subject = "", ...files] = lines(entry);
          return { subject, files };
        }),
    changedFiles: async () => [
      ...lines(await maybe(["diff", "--name-only"])),
      ...lines(await maybe(["ls-files", "--others", "--exclude-standard"])),
    ],
    diffNames: async (from, to) => lines(await maybe(["diff", "--name-only", from, to])),
    mergeBase: (a, b) => maybe(["merge-base", a, b]),
    pushedHead: async (branch) =>
      (await maybe(["ls-remote", "origin", `refs/heads/${branch}`]))?.split(/\s/)[0] || null,
    fileAt: (ref, file) => maybe(["show", `${ref}:${file}`]),
    tags: async () => {
      // Offline, the tags fetched last still say what is tagged.
      await fetchOnce(["--tags", "origin"]);
      return new Set(lines(await maybe(["tag", "--list"])));
    },
    tagsHere: async () => lines(await maybe(["tag", "--points-at", "HEAD"])),
    ignoredFiles: async (patterns) =>
      lines(
        await maybe([
          "ls-files",
          "--others",
          "--ignored",
          "--exclude-standard",
          "--",
          ...patterns.map((pattern) => `:(glob)${pattern}`),
        ]),
      ),
    createBranch: async (name) => {
      await must(["switch", "--quiet", "-c", name]);
    },
    switchTo: async (branch) => {
      await must(["switch", "--quiet", branch]);
    },
    commit: async (files, title, body, { skipHooks = false } = {}) => {
      const [command, ...args] = options.format ?? [];
      if (command && files.length > 0) {
        await shell.capture(command, [...args, ...files], { cwd: root });
      }
      await must(["add", "--", ...files]);
      await must([
        "commit",
        "--quiet",
        ...(skipHooks ? ["--no-verify"] : []),
        "-m",
        title,
        ...(body ? ["-m", body] : []),
      ]);
    },
    push: async (branch) => {
      await network([...PUSH, "-u", "origin", branch]);
    },
    pull: async () => {
      await network(["pull", "--quiet", "--ff-only"]);
    },
    tag: async (name, sha, message) => {
      // GitHub shows an unsigned tag as Unverified even when the commit it names is signed.
      const signed = (await maybe(["config", "--type=bool", "--get", "commit.gpgsign"])) === "true";
      await must(["tag", signed ? "-s" : "-a", name, sha, "-m", message]);
    },
    pushTags: async (names) => {
      await network([...PUSH, "origin", ...names.map((name) => `refs/tags/${name}`)]);
    },
    mayPushTags: async () => {
      // Origin checks the right to write before it takes anything: nothing is pushed.
      const { status, stderr } = await run([
        ...PUSH,
        "--dry-run",
        "origin",
        "HEAD:refs/tags/shiplane-may-push",
      ]);
      // Any other failure, such as the network's, is the push's own to retry and to say.
      return status === 0 || !DENIED.test(stderr);
    },
    discard: async (files) => {
      await must(["reset", "--quiet", "--hard", "HEAD"]);
      if (files.length > 0) await must(["clean", "--quiet", "--force", "--", ...files]);
    },
    deleteBranch: async (name) => {
      await must(["branch", "--quiet", "-D", name]);
    },
    deleteRemoteBranch: async (branch) => {
      await network([...PUSH, "origin", "--delete", branch]);
    },
    deleteTag: async (name) => {
      await must(["tag", "--delete", name]);
    },
  };
};

export type GitSourceControlAdapter = ServiceAdapter<SourceControlPort>;

/** The repository through the git CLI. */
export const gitSourceControl = (options: GitOptions = {}): GitSourceControlAdapter => ({
  name: "git",
  options,
  requirements: () => [
    { label: "git", check: { command: "git", args: ["--version"] }, tools: [GIT_TOOL] },
  ],
  create: ({ root, shell }) => gitSource({ root, shell, options }),
});
