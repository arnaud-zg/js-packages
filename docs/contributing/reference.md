[🏠 Home](../../README.md) · [📚 Docs](../README.md) · Contributing: [🛠️ How-to](./how-to.md) · **📖
Reference** · [💡 Explanation](./explanation.md)

# 📖 Reference

## Package layout

```
packages/
  expo-native-guard/        src/index.ts (barrel)
  expo-pnpm-catalog/        src/index.ts (programmatic API), src/cli.ts (bin entry point)
  vite-workspace-resolver/  src/index.ts (Vite plugin)
  agent-context-budget/     src/index.ts (programmatic API), src/cli.ts (bin entry point)
  shiplane/                 src/cli.ts (bin entry point), the release core
  shiplane-<host>/          one plugin per host: changesets, cloudflare-pages, eas, fly, git, github, github-pages, npm
  shiplane-integration/     private: tests across several plugins
  maturity-score/           the maturity game, src/cli.ts (the `maturity-score` command)
  maturity-score-<source>/  one plugin per source of quests: changesets, github, npm
  starlight-importer/       docs into Starlight, src/cli.ts (the `starlight-importer` command)
  starlight-importer-<src>/ one source of docs: github, plus site/, the Starlight check of these docs
.maturity-score/                  the leaderboard, badges and save file, written on each release PR
docs/                       this documentation
```

Every package `tsconfig` extends `@arnaud-zg/configs`, then the root `tsconfig.base.json`, which
turns `noUncheckedIndexedAccess` back on: an indexed read stays `T | undefined`, so guards on it
keep checking a real case.

Each package's `dist/` (gitignored) is what its `package.json` `exports` actually resolve to. Every
package builds through `tsdown`, from `tsdown.library.mjs` at the root: the shared
`@arnaud-zg/configs/tsdown` build, minified. The output stays ES modules with `sideEffects: false`,
so a bundler still drops what a consumer does not import; functions and classes keep their names;
source maps map back to the source. `expo-pnpm-catalog` and `agent-context-budget` build CommonJS
(`format: ["cjs"]`) and keep their hand-written `exports` and `bin` (`exports: false`), since their
`dist/cli.js` isn't part of the `exports` map `tsdown` would generate.

## Scripts (for contributors to this repo)

| Script (from repo root)        | Runs                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `pnpm lint`                    | `eslint .`                                                                                 |
| `pnpm lint:md`                 | `remark . --frail --quiet`                                                                 |
| `pnpm format` / `format:check` | `prettier --write .` / `prettier --check .`                                                |
| `pnpm typecheck`               | `tsc` (or the package's typecheck config) in every package                                 |
| `pnpm test`                    | `vitest run` in every package                                                              |
| `pnpm test:mutate`             | Stryker mutation testing, one package at a time; fails under 70%, by hand only             |
| `pnpm build`                   | builds every package with `tsdown`, minified                                               |
| `pnpm verify`                  | typecheck, lint, lint:md, format:check, test, build, docs:check                            |
| `pnpm docs:dev`                | the docs as a local website that follows every save                                        |
| `pnpm docs:check`              | builds the docs as a Starlight site; fails on a broken link or `#anchor`                   |
| `pnpm changeset`               | records a pending version bump, see [How-to](./how-to.md#release-a-new-version)            |
| `pnpm release`                 | builds the release tools, then `shiplane`, see [How-to](./how-to.md#release-a-new-version) |
| `pnpm shiplane status`         | what each package would release next                                                       |
| `pnpm maturity-score`          | plays a round of [the maturity game](#the-maturity-game), after `pnpm build`               |

## The maturity game

Every package plays a game of three levels. It stands on the highest level whose quests are all met,
and its badge shows the next quest. Every release PR plays a round and commits the
[leaderboard](https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md) and the
badges in `.maturity-score/`; `pnpm maturity-score` plays one locally.

```mermaid
flowchart LR
  E["🥚 Egg<br/>0.x"] -->|3 quests| H["🐣 Hatchling<br/>release 1.0.0"] -->|3 quests| F["🦅 Ready to fly<br/>open the move-out issue"]
```

| Level           | What to do                                                                            |
| --------------- | ------------------------------------------------------------------------------------- |
| 🥚 Egg          | Work on the next quest                                                                |
| 🐣 Hatchling    | Release `1.0.0`, see [How-to](./how-to.md#make-a-package-stable)                      |
| 🦅 Ready to fly | Discuss its own repo, see [How-to](./how-to.md#move-a-mature-package-to-its-own-repo) |

A badge reads `🥚 Egg ▰▰▱ 2/3 · next: Calm API`: the level, the quests met toward the next one, and
the first quest still open. The level opens each decision; the maintainer makes it. Why a game: see
[Explanation](./explanation.md#why-the-maturity-score-is-a-game).

### Quests

The quests and their thresholds are set in `maturity-score.config.ts`, at the repository root.

| Level           | Quest          | Met when                                                                                     | Read from                                              |
| --------------- | -------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 🐣 Hatchling    | Calm API       | Out for 3 months, with 3 releases or more in the last 3 months, none of them breaking        | release tags and `CHANGELOG.md`                        |
| 🐣 Hatchling    | Bug free       | No serious bug open, and none opened in the last 3 months                                    | issues labelled `bug`, `priority: high`, `pkg: <name>` |
| 🐣 Hatchling    | Well explained | The maintainer lists it: every public export documented, the first example works when pasted | `listed([...])` in `maturity-score.config.ts`          |
| 🦅 Ready to fly | Grown up       | Released `1.0.0` or later                                                                    | `package.json`                                         |
| 🦅 Ready to fly | Popular        | 5,000 npm downloads a month, 3 months in a row                                               | the npm downloads API                                  |
| 🦅 Ready to fly | Has friends    | 5 people other than the maintainer or a bot opened an issue or wrote a merged commit         | GitHub issues and commits                              |

- **A serious bug** loses data, blocks a release or has no workaround: label it `bug` and
  `priority: high`.
- **A breaking change** starts its changeset with `Breaking:`, so Calm API can see it. After
  `1.0.0`, a major release is breaking too.
- **A family is one player**: `shiplane` and its `@shiplane/*` plugins (and `maturity-score` with
  `@maturity-score/*`, `starlight-importer` with `@starlight-importer/*`) share one version, so they
  share one level. Its lead package speaks for its releases and downloads; any member's issues and
  commits count.
- **A quest that cannot be checked** (no network, a rate limit) keeps its last answer, marked ⚠️ on
  the leaderboard: a failed check never changes a level.

After `1.0.0`, two majors within 6 months mean it hatched too early.

## Findability rules

For every published package. Why: see
[Explanation](./explanation.md#why-every-package-is-written-to-be-found).

| Where                         | Rule                                                                                                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description`                 | One plain sentence, under 160 characters: what it does and the tool it works with. No error messages                                                                                                                                                  |
| `keywords`                    | 3 to 7 tags with a big community (`expo`, `vite`, `monorepo`, `claude-code`...). Plugins: `shiplane` + the host's tags                                                                                                                                |
| `homepage`, `repository`      | The package's README on GitHub, and `directory: packages/<dir>`                                                                                                                                                                                       |
| README, header                | `# <emoji> <name>`, then one centred block: the License, TypeScript, ESM and Node badges, then a Library / Version / Downloads table. The main package lists its whole family, a plugin the main package and itself. No other picture, no stats chart |
| README, lead                  | Root README: two lines in the centred block, the promise in bold, then one plain line of proof. Package README: one bold sentence under the header, the promise, a colon, the proof                                                                   |
| README, top                   | The problem in the reader's words, then one picture of the result (screenshot, diagram or terminal output)                                                                                                                                            |
| README, "Fixes" section       | The exact error text, when the package fixes one                                                                                                                                                                                                      |
| README, first code example    | Complete, `import` line included                                                                                                                                                                                                                      |
| README, end                   | `## 📚 Documentation` is the last section: an "If you want to… / Read" table linking the docs, then `📜 Changelog`                                                                                                                                    |
| Root README and `docs/README` | One symptom line per top-level package, linking to its README. Details stay in the package README                                                                                                                                                     |

A private package needs no search work, but still a README: what it is for, how to run it, and when
to add to it.

## Link rules

A reader goes from one page to the next without landing on a folder listing.

| Link                     | Rule                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| To a doc or a package    | A specific `.md` file (`docs/<pkg>/how-to.md`, `packages/<pkg>/README.md`), never its folder      |
| Package README to docs   | One link per page: `📚 Guides: 🚀 Tutorial · 🛠️ How-to · 📖 Reference · 💡 Explanation`           |
| In a published README    | An absolute `https://github.com/arnaud-zg/js-packages/blob/main/...` URL, so it also works on npm |
| Top of every `docs` page | The nav bar: 🏠 Home, 📚 Docs, then every sibling page of that package                            |
| To an example            | The file to read first (`examples/shiplane.config.ts`), not the `examples/` folder                |

## Docs on the website

The docs are also served at `arnaud-zg.github.io/js-packages/`.
[`starlight-importer`](../../packages/starlight-importer/README.md) copies them for Starlight,
through its [GitHub source](../../packages/starlight-importer-github/README.md); the files here stay
as they are, written for GitHub. `pnpm docs:check` holds every rule below.

| What                              | Rule                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| Main heading                      | One `# Title` per page, after the nav bar: it becomes the page title                         |
| First paragraph after the title   | Plain prose: it becomes the page summary in search results. A table or a list there has none |
| Links between docs and READMEs    | Relative, to the `.md` file: the site turns them into its own addresses                      |
| `#anchor`                         | Must match a heading of the target page                                                      |
| Links to anything else            | Relative is fine: the site points them at GitHub                                             |
| A new docs folder                 | Listed in `doc-compass.json`, or the site never sees it                                      |
| A plugin package (`<pkg>-<name>`) | Its README becomes the page `<pkg>/plugins/<name>/`, unless the package is private           |

## Example

[`maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts) in
maturity-score's examples is a game like this repository's own, with a built-in quest, a plugin and
a custom one; maturity-score's `src/__tests__/examples.integration.test.ts` plays it.
