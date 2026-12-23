[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · **💡
Explanation**

# 💡 Explanation

Each package always shows the one thing to do next, like a video game level with its next quest,
instead of a score of 73/100 that says nothing. Levels and quests are yours to choose, and each
quest is a yes or no backed by one line of evidence. The core decides only the level: npm, GitHub
and Changesets are quest plugins, so a project can score services instead of packages by swapping
one part.

## Why a game

A score of 73/100 says nothing about what to do next. A level and its next quest do:
`🥚 Egg ▰▰▱ 2/3 · next: Calm API` names the one thing still open. Each quest is a yes or no with one
line of evidence a person acts on, such as `1 more release (2 in 3 months)`. How this repository
plays it: [the maturity game](../contributing/reference.md#the-maturity-game).

## Why each level is a promise to the user

The people who read a badge are about to depend on what it scores. They do not need to know how busy
its maintainer is: they need to know what they risk. So a level works best when it says what it lets
them do ("try it", "build on it", "rely on it"), and each quest proves one part of that promise with
a yes or no.

Which promises and which proofs is the project's call, never the core's: a library, a service and a
set of docs are trusted for different reasons. That is why the core ships only `version` and
`listed`, every other quest is a plugin or the project's own, and a config names them all. A quest
earns its place when it is honest for that reader: it can be met, it is not met by default, and only
real progress meets it.
[Choose quests your users care about](./how-to.md#choose-quests-your-users-care-about) shows how to
pick them.

## Why a level needs every level below it

Levels are steps on a ladder, not a pile of points. A package at 0.3.0 that you already call well
explained is still an Egg until it reaches 1.0.0: the badge says the next thing to do, and that is
the lowest step still open. Counting quests out of order would let a package look ready while its
first step is missing. The board of
[the README example](../../packages/maturity-score/README.md#see-it-on-four-packages) shows this
case next to three others.

## Why ports and adapters

```mermaid
flowchart LR
  S["subjects"] --> P["play"]
  Q["quests"] --> P
  P --> O["outputs"]
```

The core decides levels; it knows no npm, no GitHub and no Changesets. Each of those is a quest
plugin, so a repository that scores services instead of packages swaps the subject source and keeps
the rest. A quest gets `now`, `cwd`, `env`, `fetch` and `run` from the core, never from the world,
so a test hands it fakes.

## Why a failed check keeps its last answer

A rate limit or a network error says nothing about a package. Letting it drop a level would make the
badge flicker on every outage, so the round keeps the last answer and marks it ⚠️.

## Why a round is its own pull request

A round changes the badges and the save file, so it needs a commit. Its own pull request keeps it
apart from releases: a release never waits for the GitHub quests, and a round never waits for a
release. The pull request holds `.maturity-score/` alone, so its review is the board alone, and
nothing pushes to the default branch.

[Refreshed by themselves](./how-to.md#refresh-the-badges-by-themselves), rounds still go through a
pull request, merged by a person unless you choose otherwise. Merged by the workflow, it still shows
what changed, reverts in one click, and waits for a person where the branch is protected, when a
direct push would be refused.
