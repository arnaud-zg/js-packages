[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides: `maturity-score`

- [Play a round after each release](#play-a-round-after-each-release)
- [Play a round locally](#play-a-round-locally)
- [Score a family as one subject](#score-a-family-as-one-subject)
- [Add a quest from a plugin](#add-a-quest-from-a-plugin)
- [Write your own quest](#write-your-own-quest)

## Play a round after each release

Play it in the command that versions the release, so the release PR commits `.maturity-score/` with
the versions. Only a release PR runs that command: a test release never does, and nothing pushes to
the default branch. With shiplane and Changesets, in `package.json`:

```json
"scripts": { "changeset:version": "pnpm maturity-score && changeset version" }
```

and in `shiplane.config.ts`:

```ts
versioning: changesetsVersioning({ version: ["pnpm", "-s", "changeset:version"] }),
```

shiplane gives the command a GitHub token, which the GitHub quests read. Without shiplane, run
`pnpm maturity-score` wherever your release tool bumps versions.

## Play a round locally

```sh
GH_TOKEN=$(gh auth token) pnpm maturity-score   # the token lifts GitHub's limit of 60 requests an hour
```

## Score a family as one subject

A package and its plugins share one version, so they share one level. Name the family; its first
name is the lead, whose version and folder speak for it:

```ts
workspacePackages({
  families: { shiplane: ["shiplane", "@shiplane/*"] },
  ignore: ["@shiplane/integration"],
});
```

## Add a quest from a plugin

Start from the tutorial's
[`examples/maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts),
which a test plays, and add plugin quests to its levels:

```ts
import { changelog } from "@maturity-score/changesets";
import { githubIssues, outsidePeople } from "@maturity-score/github";
import { npmDownloads } from "@maturity-score/npm";

quests: {
  "Calm API": changelog({ outFor: 3, months: 3, minReleases: 3 }),
  "Bug free": githubIssues({ labels: ["bug", "priority: high"], months: 3 }),
  Popular: npmDownloads({ perMonth: 5000, months: 3 }),
  "Has friends": outsidePeople({ min: 5 }),
}
```

## Write your own quest

A quest imports only `maturity-score/plugin`. Its options are a zod schema, checked when the config
loads. [`examples/on-call.quest.ts`](../../packages/maturity-score/examples/on-call.quest.ts), which
a test runs:

```ts
import { defineQuest, z } from "maturity-score/plugin";

export const onCall = defineQuest({
  options: z.object({ team: z.string() }),
  check: async (subject, { team }, { fetch }) =>
    (await fetch(`https://pager.example/${team}/${subject.id}`)).ok
      ? { met: true, evidence: `${team} on call` }
      : { met: false, evidence: `no rota for ${team}` },
});
```

Test it with `questContract` from `maturity-score/testing`, which hands it a fake `fetch`, clock and
shell: see the [package README](../../packages/maturity-score/README.md#write-a-quest).
