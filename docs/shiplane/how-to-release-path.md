[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Release path** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: choose your release path

`releasePath` says which steps a release goes through, in order. The last one is where your users
are. Copy the case that looks like yours.

| Your repository                           | Go to                                                             |
| ----------------------------------------- | ----------------------------------------------------------------- |
| Publishes packages, nothing to test first | [Straight to users](#straight-to-users): write nothing            |
| Deploys an app, or wants a test step      | [Test first, then users](#test-first-then-users)                  |
| Has a step you skip at times              | [Let a step be skipped](#let-a-step-be-skipped)                   |
| Publishes nightly, beta and rc versions   | [Publish early versions](#publish-early-versions-of-packages)     |
| Ships apps and packages                   | [Ship apps and packages](#ship-apps-and-packages-together)        |
| Has an app that needs fewer steps         | [Give one kind its own path](#give-one-kind-of-unit-its-own-path) |

The names are yours: `preview`, `staging`, `qa`. The examples leave out `flow`, which never changes
with the path. After a change, `pnpm shiplane status` prints your path back.

## Straight to users

**Packages:** write no `releasePath`. They go to `production`, and npm users get them with
`npm i my-lib`.

```ts
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
Release path: production (users)
```

**Apps:** name the one step.

```ts
releasePath: ["production"],
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

## Test first, then users

```ts
releasePath: ["staging", "production"],
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

```text
Release path: staging → production (users)
```

`pnpm shiplane` ships to `staging`. `pnpm shiplane promote` takes it to `production`.

Then say which app each step uses, in the unit file:

```yaml
# apps/site/shiplane.unit.yml
module: web-app
project:
  staging: acme-site-staging
  production: acme-site
```

**For packages**, the step is also the npm tag testers install from: `npm i my-lib@staging`.

**For a mobile app on EAS**, use two steps at most, with the names of the profiles in `eas.json`.

## Let a step be skipped

A step is required, unless you mark it optional:

```ts
releasePath: [{ name: "testing", optional: true }, "staging", "production"],
modules: [backendService({ serverHosting: flyServerHosting() })],
```

```text
Release path: testing (optional) → staging → production (users)
```

Nobody can skip `staging`. Skipping `testing` takes a person's consent. The last step is never
optional.

## Ask for proof before a step

Give a step `quests`: what a version must meet before it goes there.

```ts
releasePath: [
  { name: "rc", optional: true },
  {
    name: "production",
    quests: { "Had time to break": testedFor({ days: 2, on: "rc" }) },
  },
],
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
  ! my-lib: Had time to break 1 more day on rc
Go to production anyway? my-lib: Had time to break, 1 more day on rc.
```

A person can still go on: the suggested answer is no. `--yes` and CI stop there. `testedFor`, from
`shiplane`, counts from when the step got exactly this code, so a new change starts it again. Any
[`maturity-score` quest](../maturity-score/reference.md#quests) fits, such as
`"Bug free": githubIssues()` from `@maturity-score/github`, and so does
[one of your own](../maturity-score/how-to.md#write-your-own-quest). Quests need
`shiplane.config.ts`: YAML holds none.

## Release to a step from GitHub Actions alone

Give the step `autoRelease`, for when nobody has a laptop at hand, or an agent releases a preview:

```ts
releasePath: [{ name: "preview", autoRelease: true }, "production"],
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

1. Run `pnpm shiplane doctor`: it offers to give `ship.yml` the right to push tags. Merge the
   change.
2. Start the **Ship** workflow on `main`, naming the apps:

```sh
gh workflow run ship.yml --ref main -f units="site admin" -f destination=cloudflare-pages/preview
```

Each app gets its next test version, its tag and its deployment.

To release to users the same way, give the last step `autoRelease` too:

```ts
releasePath: [
  { name: "preview", autoRelease: true },
  { name: "production", autoRelease: true },
],
```

1. Run `pnpm shiplane doctor`: it offers to give `ship.yml` the right to open pull requests. Merge
   the change.
2. On GitHub, in **Settings › Actions › General**, tick **Allow GitHub Actions to create and approve
   pull requests**. `pnpm shiplane doctor` then prints `✓ runs may open the release PR`.
3. Start the workflow with `cloudflare-pages/production`, naming the apps.

The run opens the release PR of the apps named, merges it, tags each version, publishes its release
notes and ships it. **Nobody reviews that PR: starting the run is the yes.** To read it first, start
the run with `dry-run`, or merge the release PR yourself: the run then only tags and ships. It stops
when a required step never ran that code. Without this line, production stays manual. Every rule:
[a step with `autoRelease`](./reference-ci.md#a-step-with-autorelease).

## Publish early versions of packages

Use only the steps a release needs: a patch may go straight to users, a big change may start at
`nightly`. This is how [js-packages](https://github.com/arnaud-zg/js-packages) releases.

```ts
releasePath: [
  { name: "nightly", optional: true },
  { name: "beta", optional: true },
  { name: "rc", optional: true },
  "production",
],
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
Release path: nightly (optional) → beta (optional) → rc (optional) → production (users)
```

| Step         | Version           | Install with           | Use it when                          |
| ------------ | ----------------- | ---------------------- | ------------------------------------ |
| `nightly`    | `1.3.0-nightly.0` | `npm i my-lib@nightly` | Someone wants what is on main today  |
| `beta`       | `1.3.0-beta.0`    | `npm i my-lib@beta`    | The features are done, to be checked |
| `rc`         | `1.3.0-rc.0`      | `npm i my-lib@rc`      | It is ready, unless someone objects  |
| `production` | `1.3.0`           | `npm i my-lib`         | Everyone gets it                     |

## Ship apps and packages together

One path serves both:

```ts
releasePath: ["staging", "production"],
modules: [
  backendService({ serverHosting: flyServerHosting() }),
  publishedPackage({ packageRegistry: npmPackageRegistry() }),
],
```

## Give one kind of unit its own path

Write `releasePath` on the module that needs fewer steps:

```ts
releasePath: ["testing", "preview", "production"],
modules: [
  backendService({ serverHosting: flyServerHosting() }), // all three
  mobileApp({
    mobileDistribution: easMobileDistribution(),
    releasePath: ["preview", "production"], // EAS takes two
  }),
  publishedPackage({
    packageRegistry: npmPackageRegistry(),
    releasePath: ["production"], // straight to users
  }),
],
```

Keep the names and the order of the main path. A unit joins the release at its own first step: here
the packages ship with the promote to `production`.

## In YAML

```yaml
releasePath:
  - { name: testing, optional: true }
  - { name: staging, autoRelease: true }
  - production
modules:
  - use: mobile-app
    releasePath: [staging, production]
    with: { mobileDistribution: eas }
```

## See also

- [Release](./how-to-release.md): what to run once the path is written.
- [Try a branch](./how-to-try.md): ship a branch outside the path.
- [Release path](./reference.md#release-path): every rule.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
ships five kinds of unit through `preview` and `production`. Every config above is run by
`packages/shiplane-integration/src/__tests__/releasePathPage.e2e.test.ts`.
