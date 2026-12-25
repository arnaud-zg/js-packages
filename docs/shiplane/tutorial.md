[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · **🚀 Tutorial** · [🛠️ How-to](./how-to.md) ·
[📖 Reference](./reference.md) · [🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🚀 Tutorial

**Release your first package.**

You will set shiplane up in a pnpm workspace, then release one npm package to your users, and see
how to test it first. The output below comes from a run on a small workspace with one package.

```mermaid
flowchart LR
    A["Install"] --> B["setup"]
    B --> C["changeset"]
    C --> D["status"]
    D --> E["shiplane"]
    E --> F["add a test step"]
```

**Before you start:** a pnpm workspace on GitHub, with `gh` and `npm` signed in.

## 1. Install

```sh
pnpm add -D shiplane @shiplane/git @shiplane/github \
  @shiplane/changesets @shiplane/npm
```

## 2. Let it find what ships

```sh
pnpm shiplane setup --yes
```

```text
  Flow
  ✓ git             .git
  ✓ GitHub          remote github.com/acme/toolkit
  ✓ GitHub Actions  .github/workflows/ci.yml
  ✓ Changesets      .changeset/config.json

  Apps
  ✓ packages/toolkit  Published package → npm   proof: package.json, public, exports

  Rehearsal  · nothing is pushed, published or deployed
  + shiplane.config.ts
  + packages/toolkit/shiplane.unit.yml

  ✓ Ready. Add a changeset, merge, and run shiplane
```

It wrote `shiplane.config.ts`, and a `shiplane.unit.yml` next to the package. Without `--yes`, it
asks what it can't tell. Commit both files.

## 3. Queue a change

```sh
pnpm changeset
```

Pick your package, `minor`, and write one line its users understand. Merge it to `main`.

## 4. See where things stand

```sh
pnpm shiplane status
```

```text
Release path: production (users)

           production
  toolkit  1.2.0  ✓     1.3.0 waiting

Next: pnpm shiplane
```

Your users have `1.2.0`, and `1.3.0` waits. There is one step: packages go straight to your users
unless you say otherwise.

## 5. Release

```sh
pnpm shiplane
```

```text
◇  What do you want to release, and where?
│  packages/ toolkit → production
◆  Release toolkit 1.3.0 to production? Type "production":
```

Press space to tick `toolkit`, pick its step with the arrows and Enter, then Enter again to confirm:
nothing is picked for you. Then type `production`. Shiplane opens the release PR: merge it. It then
tags `toolkit@1.3.0`, publishes its notes, and publishes the package to npm.

## 6. Test it first, next time

Add one line to `shiplane.config.ts`:

```ts
releasePath: [{ name: "next", optional: true }, "production"],
```

From now on, you can try a version before everyone gets it:

```sh
pnpm shiplane --to next          # 1.4.0-next.0, installed with npm i my-lib@next
pnpm shiplane --to production    # 1.4.0, for everyone
```

🎉 That is the whole flow. An app adds one command, `pnpm shiplane promote`: it takes the version
you tested to your users.

**Next:** [choose your release path](./how-to-release-path.md) ·
[add an app](./how-to-apps.md#add-an-app) · [try a branch](./how-to-try.md)
