[🏠 Home](../../README.md) · [📚 Docs](../README.md) · Contributing: **🛠️ How-to** ·
[📖 Reference](./reference.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to guides

- [Run this repo's own tests](#run-this-repos-own-tests)
- [Release a new version](#release-a-new-version)
- [Publish from GitHub Actions](#publish-from-github-actions)
- [Make a package stable](#make-a-package-stable)
- [Move a mature package to its own repo](#move-a-mature-package-to-its-own-repo)
- [See where each package stands](#see-where-each-package-stands)
- [Keep a package findable](#keep-a-package-findable)

## Run this repo's own tests

```sh
pnpm install
pnpm verify
```

Or scope to one package:

```sh
pnpm --filter agent-context-budget test
```

## Release a new version

Uses [shiplane](../../packages/shiplane/README.md), with
[Changesets](https://github.com/changesets/changesets) for the versions. Nobody pushes to `main`
directly, including for version bumps: everything lands through a merged PR.

**1. Add a changeset, in your feature/fix PR**

This repo writes its changelog itself (`changesetsVersioning()`), so you pick the bump from the PR
title:

```sh
pnpm changeset --minor shiplane -m "What users can now do."   # feat
pnpm changeset --patch @shiplane/fly -m "What now works."     # fix, perf, …
```

A breaking change (`!`) is `--minor` below `1.0.0`, and its message starts with `Breaking:`, so the
[maturity game](./reference.md#the-maturity-game) sees it. Before merging,
`pnpm changeset status --verbose` lists the version each package gets. See
[Choose how versions are bumped](../shiplane/how-to-versions.md#choose-how-versions-are-bumped).

Each merged PR carries its own changeset; they pile up on `main` until step 2 cuts a release. Commit
the generated `.changeset/*.md` file and merge the PR as usual.

**2. Ship a test version, when the change deserves one**

```sh
git checkout main && git pull
pnpm release             # builds, then asks what to release, and where
pnpm release promote     # the next step
```

The path is `nightly → alpha → beta → rc → production`, where every step but the last is optional.
Shiplane suggests the one your last release used. A patch can go straight to `production`.

**3. Release to users**

```sh
pnpm release promote
```

Type `production`. It opens the release PR, with the versions bumped and each `CHANGELOG.md`
written, then merges it: typing `production` is the review. The same run then tags each package,
publishes it to npm and writes its GitHub Release. It needs `gh` and `npm` signed in.
`pnpm shiplane status` shows where everything is at any time.

Packages are
[staged](../../packages/shiplane-npm/README.md#%EF%B8%8F-staged-publishing-recommended): approve
each one with 2FA on npmjs.com (Staged Packages) to make it public.

One-time setup: **Settings → Branches** → require a PR before merging into `main`, so steps 1 and 2
are the only way in. (Needs the repo to be public, or GitHub Pro, for a private repo.)

Packages version independently, not in lockstep: a fix to one package doesn't force a version bump
on another. Each starts at `0.1.0`: usable, not yet stable, expect breaking changes signaled by a
`0.x` minor bump until `1.0.0`. See
[Explanation § Versioning policy](./explanation.md#versioning-policy) for why.

## Publish from GitHub Actions

`pnpm release` and `pnpm shiplane try` ask: GitHub Actions or this machine. Or start the
[Ship workflow](../../.github/workflows/ship.yml) yourself, with **dry-run** to only look:

```sh
gh workflow run ship.yml --ref main -f destination=npm/production -f dry-run=true
```

To release a new test version with no laptop, start it on `main` and name the packages. The run
makes the version and its tag, then publishes it:

```sh
gh workflow run ship.yml --ref main -f destination=npm/rc -f units="shiplane shiplane-git"
```

The destination is also the GitHub Environment, so each run shows under **Deployments**:

| Destination                                      | Runs on          | npm gets                                                     |
| ------------------------------------------------ | ---------------- | ------------------------------------------------------------ |
| `npm/try`                                        | Any branch       | `0.6.0-<branch>.<sha>` under the branch's tag                |
| `npm/nightly`, `npm/alpha`, `npm/beta`, `npm/rc` | `main`, or a tag | `0.6.0-<step>.<n>` under that tag                            |
| `npm/production`                                 | `main`           | The released versions, staged: approve each one on npmjs.com |

When npm refuses a staged version, run `pnpm release` again from `main`: it publishes the tagged
code, then approve it.

**One-time setup, per package**, from your own terminal (npm asks for 2FA; accept skipping it for a
few minutes). A package must already be on npm. Add a new one to this list:

```sh
for p in \
  shiplane \
  @shiplane/changesets \
  @shiplane/cloudflare-pages \
  @shiplane/eas \
  @shiplane/fly \
  @shiplane/git \
  @shiplane/github \
  @shiplane/github-pages \
  @shiplane/npm \
  agent-context-budget \
  expo-native-guard \
  expo-pnpm-catalog \
  vite-workspace-resolver
do
  echo "== $p"
  npx -y npm@^11.21.0 trust github "$p" --file ship.yml \
    --repo arnaud-zg/js-packages --allow-publish --allow-stage-publish -y \
    || echo "FAILED: $p"
  sleep 2
done
```

No environment: one entry serves every destination. `--allow-publish` is for test versions and
tries, `--allow-stage-publish` for `production`. `FAILED`, or a run stopping with
`Not signed in: npm trust for …` or `ENEEDAUTH`:
[npm does not trust the workflow](../../packages/shiplane-npm/README.md#-npm-does-not-trust-the-workflow).

## Make a package stable

When its [maturity badge](./reference.md#the-maturity-game) reaches 🟢 Ready to adopt:

1. Open an issue with its row of the leaderboard, and decide there.
2. Add the changeset and release it:

```sh
pnpm changeset --major <pkg> -m "Stable: breaking changes are now major versions."
```

## Move a mature package to its own repo

When a package's [maturity badge](./reference.md#the-maturity-game) reaches 🛡️ Battle-tested, and it
needs its own issues, roadmap and maintainers:

1. Open an issue with its row of the leaderboard, and decide there.
2. Create the new repo, keeping the package's git history and npm name.
3. Update `homepage` and `repository` in its `package.json`, publish from the new repo, and transfer
   its open issues.
4. Here, remove the package, leave a link to the new home in the root README and
   `packages/<dir>/README.md`, and run `pnpm sync-issues`.

## See where each package stands

The [leaderboard](https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md)
changes only through its own pull request, never with a release. The
[Refresh maturity scores workflow](../../.github/workflows/maturity-score.yml) opens one on Sunday
morning when a quest was met or lost, or updates the one still open. Merge it by hand. To refresh it
now, run that workflow by hand:

```sh
gh workflow run maturity-score.yml
```

Or from your machine, on an up-to-date `main` with a clean working tree:

```sh
pnpm maturity-score:pr
```

It builds the packages, plays a round, commits `.maturity-score/` alone on
`chore/maturity-score-<date>-<time>`, opens a PR into `main`, and switches back. Merge that PR by
hand. When no quest was met or lost, it opens none; when a round's PR is still open, it updates it.

To play a round with what you changed, without a PR:

```sh
pnpm build
pnpm maturity-score
```

It prints each package's level and next quest, and writes `.maturity-score/`; leave it out of a
feature PR. Used by other repos needs `gh` signed in: without it, the quest keeps its last answer.

## Keep a package findable

When you add a package or change what one does, check it against the
[Findability rules](./reference.md#findability-rules), then:

```sh
pnpm changeset --patch <pkg> -m "Clearer npm description and keywords."
# after the release, check what npm shows:
npm view <pkg> description keywords
```

For a new ecosystem, add a repo topic: `gh repo edit arnaud-zg/js-packages --add-topic <topic>`.

## Example

[`maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts) in
maturity-score's examples is a game like this repository's own, with a built-in quest, a plugin and
a custom one; maturity-score's `src/__tests__/examples.integration.test.ts` plays it.
