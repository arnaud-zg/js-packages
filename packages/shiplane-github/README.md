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
GitHub with one sign-in: the release PR, the ship workflow, comments on what shipped and the project
board, all through the `gh` CLI.** Two adapters and two features:

| Factory                     | Fills            | Does                                                         |
| --------------------------- | ---------------- | ------------------------------------------------------------ |
| `gitHubCodeHost()`          | Code host port   | The release PR, release notes, deploy records, comments      |
| `gitHubActionsCiPipeline()` | CI pipeline port | Dispatches the ship workflow, reads runs and Actions minutes |
| `releaseComments()`         | A feature        | Tells each shipped PR, and each issue it relates to          |
| `projectBoard()`            | A feature        | Moves each shipped issue on a GitHub project                 |

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> FLOW["releaseFlow"]
    CFG --> FEAT["features"]
    FLOW --> CH["gitHubCodeHost()"]
    FLOW --> CI["gitHubActionsCiPipeline()"]
    FEAT --> RC["releaseComments()"]
    FEAT --> PB["projectBoard()"]
    CH --> GH["gh CLI"]
    CI --> GH
    RC --> GH
    PB --> GH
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
  api@1.0.0-preview.0 would ship to preview

  Plan  ·  preview  · nothing runs
  Order  1 api · Latest

  api@1.0.0-preview.0 → ./deploy.sh
    this machine
      ./deploy.sh
      then record api@1.0.0-preview.0 on shell/preview, on GitHub
    GitHub Actions
      gh workflow run deploy.yml --ref api@1.0.0-preview.0 -f units=api -f destination=shell/preview

  Then  once shipped
    no PR or issue told of a test version: they hear once your users get it
```

On the runner, the workflow runs `shiplane ship` with the same unit files. Each comment carries a
marker, so a version tells a PR once per environment, however many times it ships.

## 🗂️ Move issues on a project board

**A ship moves the issues it carries on a GitHub project, and the board's statuses live in
`shiplane.yml`.** Each status gets a name of your own; `onShip` names the move after each
environment.

**Link each pull request to its issue** with a hidden line in its body:

```markdown
<!-- Ticket: #12 -->
```

`Closes #12` links it too, but GitHub then closes the issue on merge, before it ships, and a closed
issue is never moved.

```mermaid
flowchart LR
    MERGE["PR merged"] --> PREVIEW["ship to preview"]
    PREVIEW -->|"onShip.preview"| REVIEW["🔧 Review"]
    REVIEW -->|"a person"| APPROVED["🛫 Approved"]
    APPROVED --> PROD["promote to production"]
    PROD -->|"onShip.production"| DONE["🏁 Done, closed"]
```

From [`examples/project-board/shiplane.yml`](./examples/project-board/shiplane.yml):

```yaml
flow:
  sourceControl: git
  codeHost: github
  ciPipeline: github-actions
  versioning: changesets
releasePath: [preview, production]
modules:
  - use: backend-service
    with:
      serverHosting: shell
features:
  - use: project-board
    with:
      board: acme/1

      # The statuses onShip names: a name of your own, then its label, color and meaning.
      # The board's other statuses stay as people set them.
      statuses:
        review:
          label: 🔧 Review
          color: pink
          means: On preview, check it works
        approved:
          label: 🛫 Approved
          color: green
          means: Review passed on preview, waiting for the promote
        done:
          label: 🏁 Done
          color: purple
          means: Live, the issue closes

      # After a ship to a step of releasePath, which issues move where
      onShip:
        preview:
          to: review # every open issue the version carries
        production:
          from: approved # only what the review approved
          to: done
          close: true # once every pull request naming it is live
```

`shiplane status` loads it. A step `releasePath` does not name stops every command:

```text
Release path: preview → production (users)

       preview   production
  api  ·         ·            1.0.0 waiting

Next: pnpm shiplane
```

| Key                           | Default  | Means                                                                              |
| ----------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `board`                       | required | The project, as `owner/number`                                                     |
| `statuses.<name>`             | required | The statuses `onShip` names, in progress order: `label`, `color`, `means`          |
| `statuses.<name>.was`         | none     | Its label before a rename, so the option and its issues are kept                   |
| `statuses.<name>.issueStatus` | none     | GitHub's own status its issues get, such as `In review`, set only where it differs |
| `onShip.<environment>`        | none     | `to` a status; `from` some only; `close` once every PR naming it is live           |

| When                                    | Then                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------- |
| a status in the config is missing       | asked at a terminal, created on a CI runner or with `--yes`             |
| the board is still not ready            | the release says so with its fix, ships, and says it again at the end   |
| a status the config does not name       | never touched: people keep the ones they set by hand                    |
| an issue already past the move's status | stays: `statuses` lists them in progress order, a ship never moves back |
| a CI runner without the token           | the board is skipped                                                    |

Packages work the same way: `onShip` names the steps of their path.

```yaml
releasePath:
  - { name: beta, optional: true }
  - production
features:
  - use: project-board
    with:
      board: acme/1
      statuses:
        prerelease: { label: 🧪 Prerelease, color: yellow, means: "On npm as beta: try it" }
        released: { label: ✅ Released, color: green, means: Live, the issue closes }
      onShip:
        beta: { to: prerelease }
        production: { to: released, close: true }
```

On a CI runner, a runner's token cannot write a project, so the board needs the
`SHIPLANE_PROJECT_TOKEN` secret: a classic token with the `project` scope, and `public_repo` to
close issues. Pass it to the ship action as
`SHIPLANE_PROJECT_TOKEN: ${{ secrets.SHIPLANE_PROJECT_TOKEN }}`: only the board's `gh` calls use it.
`shiplane doctor` checks the board at any time and offers to fix it.

Source: `projectBoardOptions` in `src/project-board.options.ts`, `projectBoard` in
`src/project-board.feature.ts`.

## 🔑 Tools and sign-ins

| Tool                          | Checked with                               | Fixed with                         | In CI                    |
| ----------------------------- | ------------------------------------------ | ---------------------------------- | ------------------------ |
| `gh`                          | `gh auth status`                           | `gh auth login`                    | `GH_TOKEN`               |
| `gh` with the `project` scope | `gh project view <number> --owner <owner>` | `gh auth refresh --scopes project` | `SHIPLANE_PROJECT_TOKEN` |

Source: `requirements` in both adapters and in `gitHubProject()`. `pnpm shiplane doctor` runs the
check and offers the fix.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)                |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)            |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)           |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)            |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-github/CHANGELOG.md) |
