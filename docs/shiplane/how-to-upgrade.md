[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Upgrade to 0.6.0** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: upgrade to 0.6.0

After this, your users get the exact version that was tested, even when someone merged since.

- [From 0.5.2](#from-052)
- [From a 0.6.0 release candidate](#from-a-060-release-candidate)
- [What changes in your commands](#what-changes-in-your-commands)

## From 0.5.2

1. Update `shiplane` and every `@shiplane/*` package to the same version.
2. Only if you deploy apps, add your steps to the config, with the names your unit files already
   use:

   ```ts
   releasePath: ["preview", "production"],
   ```

3. Run `pnpm shiplane doctor`. It offers each fix, `ship.yml` included. If it replaces a workflow
   you wrote, copy your own changes over.
4. Run `pnpm shiplane --dry-run`. It shows everything and ships nothing.
5. Release one low-risk app first.

With packages only, skip step 2: they go straight to your users.

| You use                                      | Also do this                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| EAS                                          | Give `eas.json` a profile and a channel per step, and keep two steps at most |
| Cloudflare Pages with `checkEnvBeforeDeploy` | Add `secretsIn`, the Cloudflare environment that holds the secrets           |
| npm from GitHub Actions with a token         | Set up trusted publishing: the run prints the command                        |
| An adapter of your own                       | It receives the steps as `flow`: see [Plugins](./plugins.md)                 |

## From a 0.6.0 release candidate

Your config stays valid, unless it holds `flow.autoMerge`: remove it. If it was `true`, give
`autoRelease: true` to the first required step instead. What a step means changed:

| Before                                        | Now                                                               |
| --------------------------------------------- | ----------------------------------------------------------------- |
| A required step got `1.3.0-staging.0`         | It gets `1.3.0`, and your users get that same tag                 |
| A merge after staging blocked production      | It waits for the next version                                     |
| An optional step could be promoted            | It is a temporary test: release from `main` instead               |
| `autoRelease` stopped a run when `main` moved | A run ships the tag that is ready                                 |
| `autoRelease` only counted on GitHub Actions  | It also merges the release PR you start from your laptop          |
| Release notes came with the tag               | They come with the ship to users, and cover versions they skipped |

In the middle of a release? Run its first step once more. Then run `pnpm shiplane doctor` to update
`ship.yml`. Old test tags stay and are ignored.

## What changes in your commands

| Before                 | Now                                                       |
| ---------------------- | --------------------------------------------------------- |
| `shiplane plan`        | `shiplane --dry-run`                                      |
| `--channel`            | `--to`. `shiplane ship` still takes `--channel`           |
| `--via github`         | `--via ci`                                                |
| `shiplane init`, `add` | `shiplane setup`. Both still run                          |
| `--yes` in a script    | Also name the step with `--to` when your path has several |
| Go back to a version   | `shiplane promote site@1.2.0`                             |
