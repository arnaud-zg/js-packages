[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Try a branch** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: try a branch

`pnpm shiplane try` ships a temporary version of your branch, so someone can use it before it is
merged. It stays outside your [release path](./how-to-release-path.md): a try can never be promoted.

- [Try a package](#try-a-package)
- [Try a site](#try-a-site)
- [Try an app on a shared place](#try-an-app-on-a-shared-place)
- [Try a mobile app](#try-a-mobile-app)
- [Try several units](#try-several-units)
- [Give each sprint its own address](#give-each-sprint-its-own-address)
- [Remove a try](#remove-a-try)

## Try a package

Commit your work with a changeset, then run it on your branch. There is nothing to set up.

```text
$ pnpm shiplane try
◆  What do you want to try?  my-lib
  ✓ my-lib@1.3.0-feat-login.a1b2c3d is live      npm i my-lib@feat-login
  Posted on PR #51. Temporary: it can't be promoted.
```

There is no release PR and no git tag, and your changesets stay pending. `npm i my-lib` still gives
your users the last release.

## Try a site

Cloudflare Pages and GitHub Pages give each branch its own address. There is nothing to set up.

```text
$ pnpm shiplane try
  ✓ site is live      https://feat-login.acme-site.pages.dev
```

## Try an app on a shared place

Other hosts, such as Fly, need a test place of their own. Create it, then name it `try` next to your
steps, in each value that changes per step:

```yaml
# apps/api/shiplane.unit.yml
module: backend-service
app:
  staging: acme-api-staging
  production: acme-api
  try: acme-api-try
```

It holds one branch at a time. When another one is there, the list says which branch your try
replaces before you pick it, and `--yes` never replaces one.

Give it its own data: shiplane refuses a `try` that is the same place as a step, but it cannot see
which database the app opens.

## Try a mobile app

The branch goes out as an over-the-air update, on an EAS branch of its own. Open it in a build you
already have from your first step. There is nothing to set up.

When its native code changed, an update can't carry it: the app is left out, with that reason.

## Try several units

With several units pending, shiplane lists them with where each one goes. Keep the ones you want, or
name them: `pnpm shiplane try sdk site`. A unit with nowhere to go is left out, with the reason.

## Give each sprint its own address

A long branch name is cut, so two sprints can end up on one address. Name tries after the last part
of the branch, and let a release take down the finished ones:

```ts
releasePath: [{ name: "preview", autoRelease: true }, "production"],
tries: { name: "last-part", removeOn: "preview" },
```

1. Run `pnpm shiplane doctor`: it offers to let `ship.yml` read and comment on pull requests. Merge
   the change.
2. Try the sprint, on its branch or from GitHub:

   ```sh
   gh workflow run ship.yml --ref team/game/sprint-05 -f units=site -f destination=cloudflare-pages/try
   ```

   It is at `https://sprint-05.acme-site.pages.dev`. Try it again after a fix: the address stays.

3. Merge the sprint, then release to `preview`. The same run removes the try.

To try an older version, start the run on its tag: `site@1.2.0-preview.3` goes to
`https://v1-2-0-preview-3.acme-site.pages.dev`. Every rule: [tries](./reference.md#tries).

## Remove a try

With [`removeOn`](#give-each-sprint-its-own-address), a release does it. Without it, once the pull
request of a branch is merged or closed, the next `pnpm shiplane try` offers to remove what it left:

| Host             | Where a try goes               | Removed                                        |
| ---------------- | ------------------------------ | ---------------------------------------------- |
| npm              | The branch's tag               | The tag. The exact version stays installable   |
| Cloudflare Pages | `<branch>.<project>.pages.dev` | Yes. Cloudflare may keep a branch's newest one |
| GitHub Pages     | `<site>/__try/<branch>/`       | Yes                                            |
| Fly              | The place named `try`          | Replaced by the next try                       |
| EAS              | The EAS branch `<branch>`      | No. `eas branch:delete <branch>` does          |

`pnpm shiplane status` lists the tries that are up, except those on EAS.

## Good to know

- `--dry-run` shows where each unit would go and every command, and ships nothing.
- A branch with the name of a step, or `main`, is tried as `try-<name>`.
- Your branch has to be pushed: each try is recorded on its commit. Shiplane offers to push it.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
is a config `try` works with as it stands;
`packages/shiplane-integration/src/__tests__/try.integration.test.ts` tries a package on npm and an
app on Fly.
