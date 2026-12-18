[🏠 Home](../../README.md) · [📚 Docs](../README.md) · Contributing: [🛠️ How-to](./how-to.md) ·
[📖 Reference](./reference.md) · **💡 Explanation**

# 💡 Explanation

Every package here gets a working toolchain and a release process on its first day, so a new idea
costs a folder, not a new repository. The packages share tooling, never code: installing one never
pulls in another, and each releases on its own. A package that grows its own users moves to its own
repository once its API is stable; this page says why, and when.

## Why independent packages share one repo

Every package here is a small, focused tool with no shared runtime between them: installing one
never pulls in another, and each publishes and versions independently. A monorepo buys one set of
dev tooling (lint, format, release process, CI) instead of duplicating it per package; nothing about
any package's own code depends on the others existing.

## Why this repo is an incubator

A new idea should not need a new repo. Here it gets a toolchain and a release process from day one,
so it can be tried, published and dropped cheaply. Some packages stay small for good, and that is
fine: this repo is a good home for them.

A package that grows needs what a shared repo cannot give it: its own issue tracker, roadmap,
release notes, stars and maintainers. From there this repo is too small for it, and moving it out is
the successful end of the incubation.

A package must hatch before it moves out: a stable API comes first. The
[maturity game](./reference.md#the-maturity-game) then says when to have that conversation. It is a
hint: the level starts the discussion, the maintainer decides.

## Versioning policy

Each package versions independently through [Changesets](https://github.com/changesets/changesets),
not in lockstep: a fix to one package never forces a version bump on another. Each starts at
`0.1.0`: usable, not yet stable, expect breaking changes signaled by a `0.x` minor bump until
`1.0.0`, see [When a package is stable](#when-a-package-is-stable).

A new feature is a minor bump too, even when it breaks nothing: below `1.0.0` a minor means "new" or
"breaking", and the changelog says which; a patch only ever means "fixed". Changesets never picks
the bump, so the one who writes the changeset applies this rule.

## When a package is stable

`1.0.0` says the API can be relied on, not that the package is popular: a small package can be
stable and stay here. So the 🟢 Ready to adopt quests check what a user meets on day one (an example
that runs, a declared runtime, no surprise breaks, no known serious bug), and only the 🛡️
Battle-tested quests check use. An abandoned API never breaks either, which is why No surprise
breaks needs a release in its 3 months.

Use is read the way a user would trust it. Downloads a month follow releases more than people: each
release brings about 300 from mirrors and crawlers, so Used every day takes the middle day of the
last 30, where a spike counts for one day at most. Outside issue authors never came (every issue
here was the maintainer's), so Used by other repos counts public repos, outside the maintainer's own
accounts, that list the package as a dependency.

Moving out already changes the repo, the issues and the links. A stable API means users do not face
breaking changes at the same time.

## Why the maturity score is a game

The score it replaced added 8 points, where traction only counted once stability was full: a package
with 4 and 3 scored 4, and nobody could tell why without the rule. It was counted by hand from five
sites, so nobody counted it.

A game shows one thing: the level, and the next quest. Levels never skip, so a package that gains
users first still shows its next stability quest, which is the next thing to do.
`pnpm maturity-score` reads every quest on each release, so the badge is never older than the last
version.

The game itself knows no npm and no GitHub: a quest is an adapter, so another repo can score
services or repos with the same levels. How: the
[maturity-score README](../../packages/maturity-score/README.md).

## Why every package is written to be found

Nobody promotes these packages: people find them through npm search, web search or an AI assistant.

- **npm search** ranks on the name, `description` and `keywords`, then the README.
- **Web search** matches what people type, often the exact error, so the README quotes it.
- **AI assistants** recommend what they can describe and quote: a plain description and a first
  example that works when pasted.
- **npm shows the published `package.json`**, so a metadata change needs a release to show.
