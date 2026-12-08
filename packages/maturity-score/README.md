# 🏆 maturity-score

**The maturity game: each package, family or service climbs levels by meeting quests, and a badge
shows its level and its next quest.** You choose the levels and the quests; a quest is a plugin, so
the core knows no npm and no GitHub.

```
🥚 Egg  ▰▰▱ 2/3 · next: Calm API
```

```mermaid
flowchart LR
  S["subjects<br/>workspacePackages()"] --> P["play"]
  Q["quests<br/>one plugin each"] --> P
  P --> B["badges<br/>&lt;id&gt;.svg"]
  P --> L["leaderboard<br/>README.md"]
  P --> V["save.json<br/>last answers"]
```

Private for now: this repository [plays it on its own packages](../../maturity.config.ts) on every
release.

## Play

```ts
// maturity.config.ts, at the repository root
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

export default defineGame({
  subjects: workspacePackages({ families: { shiplane: ["shiplane", "@shiplane/*"] } }),
  levels: [
    { name: "Egg", icon: "🥚" },
    {
      name: "Hatchling",
      icon: "🐣",
      hint: "release 1.0.0",
      quests: { "Well explained": listed(["my-lib"]) },
    },
    { name: "Ready to fly", icon: "🦅", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
```

```sh
maturity                # plays a round: prints the board, writes maturity/
maturity --message      # the same, but prints only a commit message: "chore: maturity (my-lib reached Hatchling 🐣)"
```

A subject stands on the highest level whose quests, and every quest below, are all met. Its XP
counts the quests met toward the next level. A quest that throws keeps its last answer from
`save.json`, flagged ⚠️: a failed check never changes a level.

## Run it

### Locally

```sh
pnpm build
GH_TOKEN=$(gh auth token) pnpm maturity   # the token lifts GitHub's limit of 60 requests an hour
```

It prints the board and writes `maturity/`: add the folder to `.gitignore`, the action publishes it.

### In GitHub Actions

`.github/actions/maturity` plays a round and publishes `maturity/` to its own branch, so the default
branch only changes through pull requests. It knows no release tool: add it after any release step,
or on a schedule.

```yaml
permissions:
  contents: write # pushes the maturity branch
steps:
  - uses: actions/checkout@v5
    with: { fetch-depth: 0 } # the release tags Calm API reads
  - run: pnpm install --frozen-lockfile && pnpm build
  - uses: ./packages/maturity-score/.github/actions/maturity # from another repo: arnaud-zg/js-packages/packages/maturity-score/.github/actions/maturity@<sha>
    continue-on-error: true # a failed round never fails the release
```

| Input     | Default                  | Means                                           |
| --------- | ------------------------ | ----------------------------------------------- |
| `branch`  | `maturity`               | where the leaderboard, badges and save file go  |
| `command` | `pnpm --silent maturity` | how to run `maturity` in your repository        |
| `token`   | `github.token`           | reads issues and commits, and pushes the branch |

Show a badge from the branch, linked to the leaderboard:

```md
[![maturity](https://raw.githubusercontent.com/<owner>/<repo>/maturity/<id>.svg)](https://github.com/<owner>/<repo>/blob/maturity/README.md)
```

## What plugs in

| Port       | Answers                        | Built in                                  | Plugins                                         |
| ---------- | ------------------------------ | ----------------------------------------- | ----------------------------------------------- |
| `subjects` | what is scored                 | `workspacePackages({ families, ignore })` | any `() => Promise<Subject[]>`                  |
| quests     | one question about one subject | `version({ atLeast })`, `listed([names])` | `@maturity-score/changesets`, `/npm`, `/github` |
| `outputs`  | where the board is shown       | `badgeSvg()`, `leaderboard()`             | any `(board, { write }) => Promise<void>`       |

A `Subject` is `{ id, names, version?, dirs? }`: a family's first name is its lead. Nothing needs a
folder, so a list of services is a subject source too.

## Write a quest

A plugin imports only `maturity-score/plugin`, and checks itself with `maturity-score/testing`:

```ts
import { defineQuest, z } from "maturity-score/plugin";

export const onCall = defineQuest({
  options: z.object({ team: z.string().describe("Who answers the pager") }),
  check: async (subject, { team }, { fetch }) => {
    const ok = (await fetch(`https://pager.example/${team}/${subject.id}`)).ok;
    return ok
      ? { met: true, evidence: `${team} on call` }
      : { met: false, evidence: `no rota for ${team}` };
  },
});
```

```ts
import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";

questContract("onCall", () => onCall({ team: "core" }), {
  subject: sampleSubject(),
  context: fakeContext({ fetch: { "https://pager.example/core/": {} } }),
});
```

- **`check` reads, never writes.** It gets `now`, `cwd`, `env`, `fetch` and `run` from the core, so
  a test hands it fakes.
- **Throw when you cannot tell**: the core keeps the last answer.
- **Evidence is one line a person acts on**: "1 more release (2 in 3 months)", not "false".
- Wrong options fail when the config loads, with what to fix.
