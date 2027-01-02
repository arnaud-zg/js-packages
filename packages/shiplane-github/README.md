# 🔌 @shiplane/github

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-github/README.md"><code>@shiplane/github</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/github"><img src="https://img.shields.io/npm/v/@shiplane/github.svg?label=npm" alt="@shiplane/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/github"><img src="https://img.shields.io/npm/dm/@shiplane/github.svg?label=downloads" alt="@shiplane/github npm downloads"></a></td></tr>
</table>

</div>

**Run [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md) on
GitHub with one sign-in: the release PR, the ship workflow and comments on what shipped, all through
the `gh` CLI.** Two adapters and a feature:

| Factory                     | Fills            | Does                                                         |
| --------------------------- | ---------------- | ------------------------------------------------------------ |
| `gitHubCodeHost()`          | Code host port   | The release PR, release notes, deploy records, comments      |
| `gitHubActionsCiPipeline()` | CI pipeline port | Dispatches the ship workflow, reads runs and Actions minutes |
| `releaseComments()`         | A feature        | Tells each shipped PR, and each issue it relates to          |

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> FLOW["releaseFlow"]
    CFG --> FEAT["features"]
    FLOW --> CH["gitHubCodeHost()"]
    FLOW --> CI["gitHubActionsCiPipeline()"]
    FEAT --> RC["releaseComments()"]
    CH --> GH["gh CLI"]
    CI --> GH
    RC --> GH
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/github
```

## ⚙️ Configure

From [`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost, releaseComments } from "@shiplane/github";
import { backendService, defineRelease, releaseFlow, shellServerHosting } from "shiplane";

const sourceControl = gitSourceControl();
const codeHost = gitHubCodeHost();

export default defineRelease({
  flow: releaseFlow({
    sourceControl,
    codeHost,
    // A ship through GitHub Actions dispatches deploy.yml with `units` and `destination`.
    ciPipeline: gitHubActionsCiPipeline({ shipWorkflow: "deploy.yml" }),
    versioning: changesetsVersioning(),
  }),
  releasePath: ["preview", "production"],
  modules: [backendService({ serverHosting: shellServerHosting() })],
  // After a ship, each PR in the version and each issue it relates to hears about it.
  features: [releaseComments({ codeHost, sourceControl })],
});
```

## 📋 Options

It fills flow ports, so unit files take no key from it. The factories take:

| Factory                     | Option                | Default    | Means                                                                                  |
| --------------------------- | --------------------- | ---------- | -------------------------------------------------------------------------------------- |
| `gitHubCodeHost()`          |                       |            | No option                                                                              |
| `gitHubActionsCiPipeline()` | `shipWorkflow`        | `ship.yml` | The workflow a ship dispatches, given `units` and `destination`                        |
| `releaseComments()`         | `codeHost`            | required   | Where the PRs and issues live, and the comments go                                     |
| `releaseComments()`         | `sourceControl`       | required   | Where the tags are, to find the version a ship follows                                 |
| `releaseComments()`         | `apps`                | every app  | The apps whose ships comment                                                           |
| `releaseComments()`         | `comment`             | one line   | `releaseCommentPresets.standard`, `.compact`, or `{ pr, issue }`                       |
| `releaseComments()`         | `commentOnReleasesTo` | last step  | The steps whose releases post comments, and no other; issues only hear at the last one |

Source: `src/github-code-host.adapter.ts`, `src/github-actions-ci-pipeline.adapter.ts`,
`ReleaseCommentsOptions` in `src/release-comments.feature.ts`.

## 🧪 Example

`pnpm shiplane --dry-run` in [`examples/`](./examples/shiplane.config.ts) shows the ship through
GitHub Actions dispatching `deploy.yml`:

```text
  api@1.0.0 would ship to preview
  after its release PR merges

  Plan  ·  preview  · nothing runs
  Order  1 api · Latest

  api@1.0.0 → ./deploy.sh
    this machine
      ./deploy.sh
      then record api@1.0.0 on shell/preview, on GitHub
    GitHub Actions
      gh workflow run deploy.yml --ref api@1.0.0 -f units=api -f destination=shell/preview

  Then  once shipped
    no PR or issue told yet: they hear once your users get it
```

On the runner, the workflow runs `shiplane ship` with the same unit files. Each comment carries a
marker, so a version tells a PR once per environment, however many times it ships.

## 🔗 Link a pull request to its issue

`Closes #12` in a pull request's body links it: GitHub closes the issue on merge, and
`releaseComments()` tells the issue once users get the fix. To keep the issue open after the merge,
write a hidden line instead:

```markdown
<!-- Ticket: #12 -->
```

Source: `relatedIssues` in `src/issues.ts`.

## 🔑 Tools and sign-ins

| Tool | Checked with     | Fixed with      | In CI      |
| ---- | ---------------- | --------------- | ---------- |
| `gh` | `gh auth status` | `gh auth login` | `GH_TOKEN` |

Source: `requirements` in both adapters. `pnpm shiplane doctor` runs the check and offers the fix.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)                |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)            |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)           |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)            |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-github/CHANGELOG.md) |
