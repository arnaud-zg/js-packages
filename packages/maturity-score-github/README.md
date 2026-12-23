# 🐙 @maturity-score/github

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/maturity-score.svg" alt="maturity-score maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-github/README.md"><code>@maturity-score/github</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/github"><img src="https://img.shields.io/npm/v/@maturity-score/github.svg?label=npm" alt="@maturity-score/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/github"><img src="https://img.shields.io/npm/dm/@maturity-score/github.svg?label=downloads" alt="@maturity-score/github npm downloads"></a></td></tr>
</table>

</div>

**Three [maturity-score](../maturity-score/README.md) quests read from GitHub: no serious bug open,
outside people who took part, and public repos that depend on the package.** A package is found by
its `pkg: <name>` label, its folders and its name in other repos' `package.json`.

```ts
import { githubIssues, outsidePeople, publicDependents } from "@maturity-score/github";

quests: {
  "No open serious bug": githubIssues({ labels: ["bug", "priority: high"], months: 1 }),
  "Has friends": outsidePeople({ min: 5 }),
  "Used by other repos": publicDependents({ min: 2, excludedOwners: ["me", "my-org"] }),
}
```

| Quest              | Met when                                                                                                                          | Options                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `githubIssues`     | no issue carrying every one of `labels` is open, and none was opened in the last `months`                                         | `labels`, `months`, `packageLabel`   |
| `outsidePeople`    | `min` people opened a `pkg:` issue or wrote a commit in its folders, not the owner, `maintainers` or a bot                        | `min`, `maintainers`, `packageLabel` |
| `publicDependents` | `min` public repos list the lead package as a dependency in a `package.json`, none owned by `excludedOwners` (default: the owner) | `min`, `excludedOwners`              |

All take `repo` (`owner/name`; default `GITHUB_REPOSITORY`, else the remote the game's
`versionControl` reads, such as `git()` from `@maturity-score/git`). They take the token from
`GITHUB_TOKEN`, else `GH_TOKEN`, else `gh auth token`, so locally a signed-in `gh` is enough.
Without a token GitHub allows 60 requests an hour, and `publicDependents` throws, since code search
needs one.

`publicDependents` counts a repo only when the package is under `dependencies`, `devDependencies`,
`peerDependencies` or `optionalDependencies`: a repo that only shares the name never counts, nor a
private repo the token can see. Evidence reads `1 of 2 public repos use it: alice/app`.

## Open the round's pull request

`githubPullRequests()` is where `maturity-score pr` opens its pull request, with the `gh` command
and GitHub's REST API. It takes `repo` too; without it, `gh` reads `GH_REPO`, else the remote. The
pull request holds `.maturity-score/` alone. With it, `maturity-score setup` also offers a workflow
that
[refreshes the badges by themselves](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md#refresh-the-badges-by-themselves).

```ts
import { git } from "@maturity-score/git";
import { githubPullRequests } from "@maturity-score/github";

export default defineGame({
  // subjects, levels, outputs…
  versionControl: git(),
  pullRequests: githubPullRequests(),
});
```

## 📚 Documentation

| If you want to…                    | Read                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| learn the game this quest plays in | 🏆 [maturity-score](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md)      |
| learn by doing, from scratch       | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/tutorial.md)              |
| get a specific task done           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md)           |
| look up a command, field or rule   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/reference.md)            |
| understand why it works this way   | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/explanation.md)        |
| see what changed in each release   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-github/CHANGELOG.md) |
