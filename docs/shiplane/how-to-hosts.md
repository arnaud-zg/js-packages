[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Hosts and plugins** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: hosts and plugins

Ship to a host, swap one, write a plugin, set up the sign-ins. Every option named here is in the
[Reference](./reference.md).

- [Ship a host with no plugin](#ship-a-host-with-no-plugin)
- [Swap a provider](#swap-a-provider)
- [Write a plugin](#write-a-plugin)
- [Comment on what shipped](#comment-on-what-shipped)
- [Set up the sign-ins](#set-up-the-sign-ins)

## Ship a host with no plugin

```ts
modules: [backendService({ name: "custom", serverHosting: shellServerHosting() })],
```

```yaml
module: custom
deploy:
  preview: [npx, my-host, deploy, --env, preview]
  production: [npx, my-host, deploy, --env, production]
  try: [npx, my-host, deploy, --env, try] # optional, for `pnpm shiplane try`
```

## Swap a provider

One argument changes; the apps keep their module and take the new provider's keys:

```ts
modules: [webApp({ staticHosting: netlifyStaticHosting() })],
```

## Write a plugin

```sh
pnpm shiplane adapter new render
```

It writes `release/adapters/render.ts`, its contract test, and its module in the config. To share
it, publish it as a package and name its adapters in its `package.json`, so `setup` offers them:

```json
"shiplane": { "adapters": ["renderServerHosting"] }
```

The API is in [Plugins](./plugins.md#write-a-plugin); `@shiplane/fly` is a small example.

## Comment on what shipped

```ts
features: [releaseComments({ codeHost, sourceControl })],
```

Each PR in a shipped version, and each issue it relates to, gets one comment with the version and
the environment. A unit shipped from this machine is commented on once it shipped; one shipped
through your CI pipeline is commented on by the run, once its deploy succeeded, so a failed deploy
says nothing. Pick its text with `comment`:

```ts
import { releaseCommentPresets } from "@shiplane/github";

releaseComments({ codeHost, sourceControl, comment: releaseCommentPresets.standard });
```

| `comment`                        | A PR reads                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| unset                            | `🚀 Released to **production** in version **0.2.0** (expo-native-guard).`, then its links        |
| `releaseCommentPresets.standard` | `🎉 Released in **expo-native-guard 0.2.0** on **production**`, then its release notes and links |
| `releaseCommentPresets.compact`  | `🎉 Released in **expo-native-guard 0.2.0** on **production**`                                   |
| `{ pr, issue }`                  | Your own text, with `{versions}`, `{environment}`, `{prs}`, `{links}` and `{packages}`           |

An issue reads the `issue` text:
`✅ Shipped in **expo-native-guard 0.2.0** on **production** by #198`.

A package and every `<its name>-*` shipped at the same version read as one:
`**shiplane 0.6.0** (+8 more)`. `{packages}` lists the others, collapsed. `{links}` opens what
shipped: the npm page of a package, the address of a site, an API or an app. Release notes come
first when a single release or a single such family shipped.

### Choose which releases comment

By default only a release to your users comments, and after an earlier step the run says so. To
comment earlier, name every step that should:

```ts
releaseComments({
  codeHost,
  sourceControl,
  // One comment per PR for rc, then a new one at production. No other step.
  commentOnReleasesTo: ["rc", "production"],
});
```

What a PR ships before users have it shares one comment, edited at each step you name, with the
newest on top:

> 🧪 Ready to test in **shiplane 0.6.0-rc.0** (+8 more) on **rc**
>
> | Step     | Version                         | Shipped     |     |
> | -------- | ------------------------------- | ----------- | --- |
> | **rc**   | shiplane 0.6.0-rc.0 (+8 more)   | 15 Dec 2026 | npm |
> | **beta** | shiplane 0.6.0-beta.0 (+8 more) | 10 Dec 2026 | npm |

The release to your users then gets a comment of its own, in the text `comment` picks. `comment`
never changes the test versions' table.

| What it implies               |                                                                         |
| ----------------------------- | ----------------------------------------------------------------------- |
| Who is notified               | Everyone following the PR, at its first test version and at the release |
| A step you leave out          | Comments nowhere, the last one included                                 |
| The next test version, `rc.1` | Comments only on the PRs merged since `rc.0`                            |
| A test version that fails     | Comments nowhere. The next number does not go back to the PRs it held   |
| Issues                        | Only hear at the last step, when you name it                            |
| A step that does not exist    | Is refused when the config loads                                        |

## Set up the sign-ins

| Plugin                    | On this machine                  | In CI                                                                               |
| ------------------------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| shiplane-github           | `gh auth login`                  | `GH_TOKEN`                                                                          |
| shiplane-npm              | `npm login`                      | none: npm trusts your `ship.yml`, see [CI](./how-to-ci.md#ship-from-github-actions) |
| shiplane-fly              | `flyctl auth login`              | `FLY_API_TOKEN`                                                                     |
| shiplane-cloudflare-pages | `npx wrangler login`             | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`                                     |
| shiplane-github-pages     | `git push` access                | `GH_TOKEN`, with `contents: write` and `pages: write`                               |
| shiplane-eas              | `pnpm exec eas login` in the app | `EXPO_TOKEN`                                                                        |

`pnpm shiplane doctor` checks each one and offers its fix; `pnpm shiplane` checks them before it
writes anything.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
wires one adapter per port and ships an API on Fly and a site on Cloudflare Pages;
`packages/shiplane-integration/src/__tests__/examples.e2e.test.ts` runs it.
