# 📏 agent-context-budget

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22.12.0-339933?logo=node.js&logoColor=white" alt="Node >=22.12.0">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/agent-context-budget/README.md"><code>agent-context-budget</code></a></td><td><a href="https://www.npmjs.com/package/agent-context-budget"><img src="https://img.shields.io/npm/v/agent-context-budget.svg?label=npm" alt="agent-context-budget npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=agent-context-budget"><img src="https://img.shields.io/npm/dm/agent-context-budget.svg?label=downloads" alt="agent-context-budget npm downloads"></a></td><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/agent-context-budget.svg" alt="agent-context-budget maturity"></a></td></tr>
</table>

</div>

**Keep your agent's context files lean: CLAUDE.md, AGENTS.md and the docs they pull in are scored
against a token budget that shows where to cut.** They load on every agent session, so every extra
token is a recurring tax.

```mermaid
flowchart LR
    ROOT["CLAUDE.md"] --> CHECK["context-budget check"]
    REFS["Referenced docs"] --> CHECK
    SUB["Subdirectory CLAUDE.md files"] --> CHECK
    CHECK --> REPORT["Health bar per file, Pareto breakdown, similarity report"]
    CHECK --> EXIT["Exit 0, 1 or 2"]
```

## ⚡ Install

```sh
npm install --save-dev agent-context-budget
npx agent-context-budget check
```

It installs the `context-budget` command; `npx agent-context-budget` runs it without installing.

```text
$ npx agent-context-budget check

=== CLAUDE.md Token Budget ===

Root (always loaded):
  ✓ CLAUDE.md                     146 tokens  ░░░░░░░░░░  4%  GOOD

=== Health Summary ===
  Root:       146 / 3,500 tokens  ░░░░░░░░░░  4%  GOOD

✓ All files within budget.
```

## ⚙️ Usage

```sh
npx agent-context-budget check
npx agent-context-budget check --json
npx agent-context-budget check --explain CLAUDE.md
```

File discovery is relative to the current working directory, so run it from the directory containing
the root context file.

`check` analyzes the root context file, every file it references (matched via
`root.referencePattern`), and every `CLAUDE.md` found one level under the configured `subdir.dirs`.

```
Usage: context-budget check [options]

Options:
  --json             output machine-readable JSON instead of the human-readable report
  --explain <path>   print a detailed breakdown for a single file
```

Exit codes: `0` all files within budget, `1` a hard-failing file exceeded its threshold, `2`
advisory-only findings (noise, redundancy, orphans, dead refs, near-duplicate files) with nothing
over budget.

## 📋 Options

Reads `./agent-context-budget.config.json` if present, deep-merged over the built-in defaults, so a
partial override only needs the fields it changes:

```json
{
  "root": { "threshold": 4000 },
  "subdir": { "dirs": ["apps", "packages", "tooling"] }
}
```

| Field                     | Default                                   | Meaning                                                                   |
| ------------------------- | ----------------------------------------- | ------------------------------------------------------------------------- |
| `charsPerToken`           | `4`                                       | Reserved for future use; the calibrated estimator does not read this      |
| `root.file`               | `"CLAUDE.md"`                             | The always-loaded root context file                                       |
| `root.referencePattern`   | `` `(\\.planning/codebase/[^`]+\\.md)` `` | Regex matching on-demand reference docs linked from the root file         |
| `root.threshold`          | `3500`                                    | Token budget for the root file (hard-fails the check when exceeded)       |
| `references.threshold`    | `2000`                                    | Token budget for each referenced doc                                      |
| `references.failOnExceed` | `false`                                   | Whether exceeding a reference doc's budget is a hard failure              |
| `subdir.dirs`             | `["apps", "packages"]`                    | Top-level directories scanned one level deep for `CLAUDE.md`              |
| `subdir.threshold`        | `1500`                                    | Token budget for each subdirectory `CLAUDE.md`                            |
| `subdir.failOnExceed`     | `false`                                   | Whether exceeding a subdirectory budget is a hard failure                 |
| `health.goodBelow`        | `0.6`                                     | Ratio-of-budget below which a file is "good" (must be below normalBelow)  |
| `health.normalBelow`      | `0.85`                                    | Ratio-of-budget below which a file is "normal" (above is "warning"/"bad") |
| `planningDir`             | `".planning/codebase"`                    | Directory scanned for orphaned reference docs not linked from `root.file` |

Source: `src/config.ts`.

## 🧰 Programmatic use

```ts
import { analyzeFile, estimateTokens, findSimilarFiles, loadConfig } from "agent-context-budget";

const config = loadConfig();
const content = "# My CLAUDE.md\n...";

const tokens = estimateTokens(content);
const result = analyzeFile(content, { threshold: config.root.threshold });

const pairs = findSimilarFiles([
  { path: "a.md", content: "..." },
  { path: "b.md", content: "..." },
]);
```

## 🔁 Run it on every commit

Point a pre-commit hook at your context files so a bloated CLAUDE.md never lands. With
[Lefthook](https://github.com/evilmartians/lefthook):

```yaml
pre-commit:
  commands:
    agent-context-budget:
      glob: ["CLAUDE.md", "AGENTS.md", ".planning/codebase/*.md"]
      run: npx agent-context-budget check
```

Exit code `2` means advisory findings only; treat it as a pass if you only want to block on budgets:
`npx agent-context-budget check || [ $? -eq 2 ]`.

## 📚 Documentation

| If you want to…                  | Read                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch     | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/agent-context-budget/tutorial.md)       |
| get a specific task done         | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/agent-context-budget/how-to.md)    |
| look up a command, field or rule | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/agent-context-budget/reference.md)     |
| understand why it works this way | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/agent-context-budget/explanation.md) |
| see what changed in each release | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/agent-context-budget/CHANGELOG.md) |
