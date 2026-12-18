import type { Requirement } from "shiplane/plugin";

const NPMJS = "https://registry.npmjs.org";
const DOCS =
  "https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-npm/README.md#-npm-does-not-trust-the-workflow";

/**
 * Asks npm for the package's publish token, as `npm publish` does, and drops it: exits 1 when npm
 * refuses it, an npm token or not. npm's own publish says `ENEEDAUTH` and no more. Passes when npm
 * cannot say, or when the package publishes to another registry.
 */
const SCRIPT = `
const { readFileSync } = require("node:fs");
const [, name, registry] = process.argv;
const elsewhere = () => {
  try {
    const { publishConfig } = JSON.parse(readFileSync("package.json", "utf8"));
    const own = publishConfig && publishConfig.registry;
    return Boolean(own) && !/^https?:\\/\\/registry\\.npmjs\\.(org|com)\\/?$/.test(own);
  } catch {
    return false;
  }
};
const post = async () => {
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set("audience", "npm:registry.npmjs.org");
  const asked = await fetch(url, {
    headers: { authorization: "Bearer " + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
  });
  if (!asked.ok) return 0;
  const { value } = await asked.json();
  const path = "/-/npm/v1/oidc/token/exchange/package/" + name.replace("/", "%2f");
  const answer = await fetch(registry + path, {
    method: "POST",
    headers: { authorization: "Bearer " + value },
  });
  return answer.status;
};
const main = async () => {
  if (elsewhere()) return;
  const status = await post().catch(() => 0);
  if ([400, 401, 403, 404].includes(status)) process.exitCode = 1;
};
main();
`;

/** The workflow file and repository of this run, as npm reads them from its OIDC token. */
const thisRun = () => {
  const { GITHUB_WORKFLOW_REF: ref = "", GITHUB_REPOSITORY: repository = "" } = process.env;
  const file = /\.github\/workflows\/([^@]+)@/.exec(ref)?.[1] ?? "ship.yml";
  return { file, repository };
};

/** On GitHub Actions, npm trusted publishing is the only way in: an npm token is not supported. */
export const onGitHubActions = () => process.env.GITHUB_ACTIONS === "true";

const NO_TOKEN =
  "On GitHub Actions, shiplane publishes to npm only with npm trusted publishing: an npm token is not supported.";

/**
 * On GitHub Actions: the job mints OIDC tokens, and npm trusts this workflow to publish the
 * package. None anywhere else.
 */
export const trustRequirement = (
  { name, dir }: { name: string; dir: string },
  registry = NPMJS,
): Requirement[] => {
  const { file, repository } = thisRun();
  if (!onGitHubActions()) return [];
  if (!process.env.ACTIONS_ID_TOKEN_REQUEST_URL || !repository) {
    return [
      {
        label: "npm trusted publishing",
        check: {
          command: "node",
          args: ["-e", "process.exitCode = process.env.ACTIONS_ID_TOKEN_REQUEST_URL ? 0 : 1"],
        },
        help: `${NO_TOKEN} Give the job \`permissions: id-token: write\`, then make npm trust the workflow: ${DOCS}`,
        permissions: { "id-token": "write" },
      },
    ];
  }
  return [
    {
      label: `npm trust for ${name}`,
      check: { command: "node", args: ["-e", SCRIPT, name, registry], cwd: dir },
      help:
        `${NO_TOKEN} npm does not let ${file} of ${repository} publish these packages. On your own machine, ` +
        `signed in to npm with 2FA, run each line below, then run the workflow again. ` +
        `Already set up? Compare with npm trust list <package>: ${DOCS}`,
      fix: trustCommand(name),
    },
  ];
};

/** The npm that sets up trust: the one a Node release ships with may be too old. */
const TRUST_NPM = ["--yes", "npm@^11.21.0", "trust"];

/** Makes npm trust this run's workflow to publish and stage `name`. */
const trustCommand = (name: string) => {
  const { file, repository } = thisRun();
  return {
    command: "npx",
    args: [
      ...TRUST_NPM,
      "github",
      name,
      "--file",
      file,
      "--repo",
      repository,
      "--allow-publish",
      "--allow-stage-publish",
      "--yes",
    ],
  };
};

interface Capture {
  capture: (
    command: string,
    args: readonly string[],
    options?: { cwd?: string },
  ) => Promise<{ status: number }>;
}

/**
 * On GitHub Actions, whether npm lets this workflow publish `name`: asked as `npm publish` asks,
 * before anything is written. True off GitHub Actions, and when npm cannot say.
 */
export const npmTrusts = async (
  shell: Capture,
  { name, cwd }: { name: string; cwd: string },
  registry = NPMJS,
) => {
  if (!onGitHubActions() || !process.env.ACTIONS_ID_TOKEN_REQUEST_URL) return true;
  return (await shell.capture("node", ["-e", SCRIPT, name, registry], { cwd })).status === 0;
};

const line = ({ command, args }: { command: string; args: readonly string[] }) =>
  [command, ...args].join(" ");

/**
 * What a person runs once on their own machine so this workflow can publish `name`: a first
 * release is published from there, since npm trusts a workflow only for a package it already has.
 */
export const trustSteps = ({
  name,
  dir,
  firstRelease,
  access,
}: {
  name: string;
  /** The package's folder, relative to the repository root. */
  dir: string;
  firstRelease: boolean;
  access: string;
}): string[] => [
  "npm login",
  ...(firstRelease
    ? [
        `pnpm --filter ./${dir} run --if-present build`,
        `pnpm --filter ./${dir} publish --access ${access} --no-git-checks`,
      ]
    : []),
  line(trustCommand(name)),
  line({ command: "npx", args: [...TRUST_NPM, "list", name] }),
  "then run the workflow again",
];
