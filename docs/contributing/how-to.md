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

**2. Open the release PR, once changesets have piled up on `main`**

```sh
git checkout main && git pull
pnpm release
```

`pnpm release` builds, then runs shiplane. With changesets pending, it opens the release PR:
versions bumped and `CHANGELOG.md` written by `changeset version`. Review the diff and merge it like
any other PR. `pnpm shiplane status` shows what is pending at any time.

**3. Publish, after that PR is merged**

```sh
git checkout main && git pull
npm login           # if you don't already have a session
pnpm release
```

The same command now tags each bumped package, publishes it to npm and writes its GitHub Release
from the `CHANGELOG.md` entry. It needs `gh` and `npm` signed in.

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

`pnpm shiplane test-release` and `pnpm release` ask: GitHub Actions or this machine. Or start the
[Ship workflow](../../.github/workflows/ship.yml) yourself, with **dry-run** to only look:

```sh
gh workflow run ship.yml --ref main -f destination=nightly -f dry-run=true
```

The environment is also the GitHub Environment, so each run shows under **Deployments**:

| Environment                      | Branch | npm gets                                                                           |
| -------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| `snapshot`                       | any    | `0.6.0-<branch>.<sha>` under the branch's tag                                      |
| `nightly`, `alpha`, `beta`, `rc` | `main` | `0.6.0-<channel>.<n>` under that tag                                               |
| `latest`                         | `main` | the merged release PR's versions under `latest`, staged: approve each on npmjs.com |

A test release publishes what the pending changesets release: with none, nothing. When `main` moved
past the release, such as after npm refused a staged version, `latest` publishes it from a fresh
checkout of its tag: start it again from `main`, then approve it.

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

No environment: one entry serves every channel. `--allow-publish` is for test releases,
`--allow-stage-publish` for `latest`. `FAILED`, or a run stopping with
`Not signed in: npm trust for …` or `ENEEDAUTH`:
[npm does not trust the workflow](../../packages/shiplane-npm/README.md#-npm-does-not-trust-the-workflow).

## Make a package stable

When its [maturity badge](./reference.md#the-maturity-game) reaches 🐣 Hatchling:

1. Open an issue with its row of the leaderboard, and decide there.
2. Add the changeset and release it:

```sh
pnpm changeset --major <pkg> -m "Stable: breaking changes are now major versions."
```

## Move a mature package to its own repo

When a package's [maturity badge](./reference.md#the-maturity-game) reaches 🦅 Ready to fly:

1. Open an issue with its row of the leaderboard, and decide there.
2. Create the new repo, keeping the package's git history and npm name.
3. Update `homepage` and `repository` in its `package.json`, publish from the new repo, and transfer
   its open issues.
4. Here, remove the package, leave a link to the new home in the root README and
   `packages/<dir>/README.md`, and run `pnpm sync-issues`.

## See where each package stands

Every release PR refreshes the
[leaderboard](https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md):
`pnpm release` plays a round while it versions, and the PR commits `.maturity-score/`. To play a
round now, with what you changed:

```sh
pnpm build
GH_TOKEN=$(gh auth token) pnpm maturity-score   # the token lifts GitHub's rate limit
```

It prints each package's level and next quest, and writes `.maturity-score/`; leave it out of a
feature PR. To vouch for a package's docs, add its name to `listed([...])` in
`maturity-score.config.ts`.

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
