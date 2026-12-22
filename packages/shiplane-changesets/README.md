# 🔌 @shiplane/changesets

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-changesets/README.md"><code>@shiplane/changesets</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/changesets"><img src="https://img.shields.io/npm/v/@shiplane/changesets.svg?label=npm" alt="@shiplane/changesets npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/changesets"><img src="https://img.shields.io/npm/dm/@shiplane/changesets.svg?label=downloads" alt="@shiplane/changesets npm downloads"></a></td></tr>
</table>

</div>

**Release from changesets with
[shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md): each
pending changeset becomes a version and a changelog entry on the release PR.** It fills shiplane's
**versioning** port, through the changesets CLI.

```mermaid
flowchart LR
    CS["changeset files"] --> AD["changesetsVersioning"]
    AD --> STATUS["changeset status, what moves"]
    AD --> VERSION["changeset version, on the release PR"]
    VERSION --> OUT["new versions and changelogs"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/changesets @changesets/cli
```

## ⚙️ Configure

Give the adapter to `releaseFlow`. From
[`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { defineRelease, internalTool, releaseFlow } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    // The root script versions, then refreshes the lockfile.
    versioning: changesetsVersioning({ version: ["pnpm", "-s", "changeset:version"] }),
  }),
  modules: [internalTool()],
});
```

## 📋 Options

It fills a flow port, so unit files take no key from it. Its factory takes:

| Option     | Default                                    | Means                                                                |
| ---------- | ------------------------------------------ | -------------------------------------------------------------------- |
| `version`  | `["pnpm", "exec", "changeset", "version"]` | The command that versions the release, or a list of them             |
| `line`     | unset: changesets' own line                | A template for each change, such as `lines.whatsChanged`             |
| `thanks`   | unset: changesets thanks on each line      | A template that thanks contributors once, such as `presets.sentence` |
| `headings` | unset: `Major/Minor/Patch Changes`         | Each bump's section name, such as `headings.impact`                  |

Source: `ChangesetsOptions` in `src/changesets-versioning.adapter.ts`.

## 🪜 Run steps before versioning

`version` also takes a list of commands. They run in order, each with the same GitHub sign-in, and
the first that fails stops the release and names its step:

```yaml
versioning:
  use: changesets
  with:
    version:
      - [pnpm, docs:pin]
      - [pnpm, data:refresh]
      - [pnpm, exec, changeset, version]
```

```text
version step 2 of 3 (pnpm data:refresh) exited with 1
```

Each step is a command of its own, not a shell line, so `&&` is never needed.

## 📝 Shape each change

`line` writes each change of a release the way you want, such as GitHub's "What's Changed":

```ts
import { changesetsVersioning, lines } from "@shiplane/changesets";

changesetsVersioning({ line: lines.whatsChanged });
```

| `line`               | One change becomes                                          |
| -------------------- | ----------------------------------------------------------- |
| `lines.whatsChanged` | `* Exit 1 on a bad config by @octocat in https://…/pull/62` |
| `lines.compact`      | `- Exit 1 on a bad config (https://…/pull/62)`              |
| `"- {summary} {pr}"` | your own: `{summary}`, `{authors}` (`@a and @b`) and `{pr}` |

It needs `@changesets/changelog-github`. A change with no pull request keeps the line changesets
wrote. Source: `src/thanks.ts`.

## 🏷️ Name each section

`headings` renames changesets' `Major Changes`, `Minor Changes` and `Patch Changes`:

```ts
import { changesetsVersioning, headings } from "@shiplane/changesets";

changesetsVersioning({ headings: headings.impact }); // Breaking changes, Features, Fixes
changesetsVersioning({ headings: { patch: "Bug fixes" } }); // your own, bump by bump
```

## 🙏 Thank contributors

A GitHub changelog thanks the author on every line. `thanks` thanks everyone once instead, in the
release's changelog section and so in its release notes. Pick a preset:

```ts
import { changesetsVersioning, presets } from "@shiplane/changesets";

changesetsVersioning({ thanks: presets.sentence });
```

| Preset             | Adds under the changes                                     |
| ------------------ | ---------------------------------------------------------- |
| `presets.sentence` | `🙏 Thanks to @arnaud-zg for this release!`                |
| `presets.list`     | a `### Contributors` heading, then `- @arnaud-zg`          |
| `presets.avatars`  | a `### Contributors` heading, then a row of linked avatars |
| `presets.none`     | nothing: the inline thanks are removed                     |

Or write your own template, or extend a preset. It's always one string:

| Placeholder      | Becomes                                 |
| ---------------- | --------------------------------------- |
| `{changes}`      | the release's changes                   |
| `{contributors}` | `@arnaud-zg`, linked                    |
| `{list}`         | one `- @login` per line                 |
| `{avatars}`      | a 32×32 linked GitHub avatar per person |

| You want the thanks                      | Write                          |
| ---------------------------------------- | ------------------------------ |
| before the changes                       | your text before `{changes}`   |
| under the changes                        | your text, with no `{changes}` |
| as changesets' own `Thanks @x!` per line | leave `thanks` out             |

It reads the thanks `@changesets/changelog-github` writes, only in the section a release just wrote,
and `commitsVersioning()` takes it too. Every preset rendered on a real release:
[How-to](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-versions.md#shape-release-notes).
Source: `src/thanks.ts`.

## 🔁 Release from commits

`commitsVersioning()` takes the same options and needs no changeset written: the commits since each
package's version become the release's changesets, and the changesets CLI does the rest. `feat` is a
minor, a subject marked `!` a major (a minor below 1.0), and anything else a patch.
[How-to](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-versions.md#release-from-commits).
Source: `src/commits-versioning.adapter.ts`.

## ⏫ Force another version

When a person
[picks another version](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-release.md#force-another-version),
shiplane adds a changeset at that level and hands both adapters a `ceiling`: no line ships above it.
A plan puts the files back when it ends; a release consumes them on its branch, and puts them back
if `changeset version` fails.

## 🧪 Example

[`examples/`](./examples/shiplane.config.ts) holds one pending changeset,
[`.changeset/quiet-seeds-wait.md`](./examples/.changeset/quiet-seeds-wait.md):

```md
---
"@acme/scripts": patch
---

The seed script skips rows it already wrote.
```

`pnpm shiplane status` in that repository counts it:

```text
Release path: production (users)

           production
  scripts  ·            1.0.1 waiting

Next: pnpm shiplane
```

What moves is read with `changeset status`, which writes nothing. Changesets held back for a later
release are set aside only while it versions. A GitHub changelog asks GitHub who wrote each change:
`GITHUB_TOKEN` when set, your `gh` sign-in otherwise.

## 🔑 Tools and sign-ins

| Tool                               | Needed for                                       |
| ---------------------------------- | ------------------------------------------------ |
| `@changesets/cli` in the workspace | `changeset status` and `changeset version`       |
| `gh`, signed in                    | A GitHub changelog, when `GITHUB_TOKEN` is unset |

The adapter declares no `requirements`, so `doctor` checks neither. Source:
`src/changesets-versioning.adapter.ts`.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)                    |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)                |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)               |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)                |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-changesets/CHANGELOG.md) |
