import path from "node:path";
import type {
  DecideContext,
  Decision,
  DeliveryAdapter,
  Explanation,
  Job,
  JobInput,
  PackageRegistryPort,
  Progress,
  RegistryFacts,
  RegistryShip,
  Resolved,
} from "shiplane/plugin";
import {
  definePackageRegistry,
  onlyVersionFiles,
  parseJson,
  perEnv,
  previousOf,
  registryDecision,
  z,
} from "shiplane/plugin";

import { PNPM_TOOL } from "./pnpm-tool";
import {
  githubRepository,
  npmTrusts,
  onGitHubActions,
  trustCommand,
  trustRequirement,
} from "./trusted-publishing";

const NpmOptions = z.object({
  publishAs: z
    .string()
    .optional()
    .describe("The name it publishes under, when its workspace name is not a valid npm name"),
  access: z.enum(["public", "restricted"]).default("public").describe("Who can install it"),
  tag: perEnv(z.string())
    .default("latest")
    .describe(
      "The npm tag users install from, moved by the last step; a step before it has a tag of its own name",
    ),
});

export interface NpmPackageRegistryOptions {
  /** Upload each release for a person to approve with 2FA on npm, instead of publishing it at once. */
  staged?: boolean;
}

/** The npm that stages: the one a Node release ships with may be too old. */
const STAGING_NPM = ["--yes", "npm@^11.15.0", "stage"];
const TARBALL = ".shiplane-stage.tgz";
const PUBLISH_SCRIPT = "prepublishOnly";
// npm's writes read a one-time code from NPM_CONFIG_OTP, and say EOTP when they want one.
const CODE_ASKED = { says: "EOTP", readsFrom: "NPM_CONFIG_OTP" };

type Options = Resolved<z.output<typeof NpmOptions>>;

/** What npm's refusals mean for a publish of `name`, most specific first, and what to run. */
const publishRefusals = (name: string): Explanation[] => [
  {
    says: "Two-factor authentication or granular access token",
    why: "npm wants two-factor for this publish, and this sign-in cannot give it. Sign in again, in the browser:",
    run: "npm login",
  },
  {
    says: "E403",
    why: `npm refused to publish ${name}: this account is not one of its owners, or another package holds the name. Its owners:`,
    run: `npm owner ls ${name}`,
  },
  {
    says: "E404",
    why: `npm answered not found: the scope of ${name} is not one this account can publish to, or the sign-in expired. Who npm sees:`,
    run: "npm whoami",
  },
];

const ManifestSchema = z.object({
  private: z.boolean().optional(),
  bin: z.unknown().optional(),
  exports: z.unknown().optional(),
  main: z.unknown().optional(),
});

/** The dist-tag this ship moves: a test version's own, or the one the config names. */
const tagOf = ({ distTag, options }: JobInput<Options>) => distTag ?? options.tag;

const nameOf = ({ unit, options }: JobInput<Options>) => options.publishAs ?? unit.packageName;

const pageOf = (input: JobInput<Options>) =>
  `https://www.npmjs.com/package/${nameOf(input)}/v/${input.unit.version}`;

const published = async (context: DecideContext, name: string, version: string) => {
  const result = await context.shell.capture("npm", ["view", `${name}@${version}`, "version"]);
  return result.status === 0 && result.stdout.trim() === version;
};

/** `npm view <args> --json`, parsed; null when npm failed or a notice took the JSON's place. */
const npmView = async <Schema extends z.ZodType>(
  context: DecideContext,
  args: string[],
  schema: Schema,
): Promise<z.output<Schema> | null> => {
  const result = await context.shell.capture("npm", ["view", ...args, "--json"]);
  if (result.status !== 0) return null;
  const parsed = parseJson({ text: result.stdout || "{}", schema });
  return parsed.success ? parsed.data : null;
};

const DistTags = z.record(z.string(), z.string());

/** The package's dist-tags, or none when npm failed or a notice took the JSON's place. */
const distTags = async (context: DecideContext, name: string) =>
  (await npmView(context, [name, "dist-tags"], DistTags)) ?? {};

/** Removes one dist-tag; the version stays installable by its number. */
const untagJob = (input: JobInput<Options>, tag: string, otp?: string): Job => ({
  label: `remove the ${tag} tag from ${nameOf(input)}`,
  local: [
    {
      command: "npm",
      args: ["dist-tag", "rm", nameOf(input), tag, ...(otp ? [`--otp=${otp}`] : [])],
      explains: [
        {
          says: "EOTP",
          why: "npm asks for a one-time code to remove a tag. With yours:",
          run: `npm dist-tag rm ${nameOf(input)} ${tag} --otp=<code>`,
        },
      ],
    },
  ],
});

/**
 * Signed in, or on GitHub Actions, where npm trusted publishing mints a token at the publish, so
 * `npm whoami` fails there whatever the rights: the trust check stands in for it.
 */
const signInCheck = () => ({
  command: "npm",
  args: [onGitHubActions() ? "--version" : "whoami"],
});

/** When npm took each version, plus `created` and `modified`: unpublished versions stay listed. */
const Times = z.record(z.string(), z.string());
const NOT_VERSIONS = new Set(["created", "modified"]);

/**
 * Every version npm ever took of the package, unpublished ones included: npm never takes a number
 * twice. None when it is not published yet or npm failed.
 */
const publishedVersions = async (context: DecideContext, input: JobInput<Options>) => {
  const times = (await npmView(context, [nameOf(input), "time"], Times)) ?? {};
  return Object.keys(times).filter((key) => !NOT_VERSIONS.has(key));
};

const StagedVersions = z.array(z.object({ version: z.string() }));

/**
 * The versions npm holds staged for the package; null when npm cannot list them, as on a runner
 * signed in by OIDC, or when a notice took the JSON's place.
 */
const stagedVersions = async (
  context: DecideContext,
  input: JobInput<Options>,
): Promise<string[] | null> => {
  const result = await context.shell.capture("npx", [
    ...STAGING_NPM,
    "list",
    nameOf(input),
    "--json",
  ]);
  if (result.status !== 0) return null;
  const parsed = parseJson({ text: result.stdout, schema: StagedVersions });
  return parsed.success ? parsed.data.map(({ version }) => version) : null;
};

/**
 * Whether the version waits for approval. False when npm cannot say: npm then refuses a second
 * upload of the version itself.
 */
const waitsForApproval = async (context: DecideContext, input: JobInput<Options>) =>
  (await stagedVersions(context, input))?.includes(input.unit.version) ?? false;

/** Packed by pnpm, which resolves `workspace:` and `catalog:`, then staged by npm. */
const stageCommands = ({ unit, options }: JobInput<Options>) => [
  // pnpm publish runs this script; pnpm pack and a tarball's publish do not.
  { command: "pnpm", args: ["run", "--if-present", PUBLISH_SCRIPT], cwd: unit.dir },
  { command: "pnpm", args: ["pack", "--out", TARBALL], cwd: unit.dir },
  {
    command: "npx",
    args: [
      ...STAGING_NPM,
      "publish",
      `./${TARBALL}`,
      "--access",
      options.access,
      "--tag",
      options.tag,
    ],
    cwd: unit.dir,
  },
];

/** Upload the version, public once a person approves it; renamed for the registry and back after. */
const stageJob = (input: JobInput<Options>): Job => {
  const { unit, options } = input;
  const name = nameOf(input);
  const rename = (to: string) => ({
    command: "npm",
    args: ["pkg", "set", `name=${to}`],
    cwd: unit.dir,
  });
  return {
    label: `stage ${name}@${unit.version} under ${options.tag}, public once approved on npmjs.com`,
    local: [...(options.publishAs ? [rename(options.publishAs)] : []), ...stageCommands(input)],
    needsBuild: true,
    // Recorded as in progress until npm shows it, once a person approved it.
    record: true,
    awaitsApproval: `approve ${name}@${unit.version} on npmjs.com to publish it under ${options.tag}`,
    cleanup: [
      { command: "rm", args: ["-f", TARBALL], cwd: unit.dir },
      ...(options.publishAs ? [rename(unit.packageName)] : []),
    ],
  };
};

/**
 * Publish the version under the environment's tag, or a branch's own, renamed for the
 * registry and back after.
 */
const publishJob = (input: JobInput<Options>): Job => {
  const { unit, options } = input;
  const name = nameOf(input);
  const distTag = input.distTag ?? options.tag;
  const rename = (to: string) => ({
    command: "npm",
    args: ["pkg", "set", `name=${to}`],
    cwd: unit.dir,
  });
  return {
    label: `publish ${name}@${unit.version} under ${distTag}`,
    // Built and packed first: the publish itself takes seconds, inside one one-time code.
    before: [
      ...(options.publishAs ? [rename(options.publishAs)] : []),
      // pnpm publish runs this script; pnpm pack and a tarball's publish do not.
      { command: "pnpm", args: ["run", "--if-present", PUBLISH_SCRIPT], cwd: unit.dir },
      { command: "pnpm", args: ["pack", "--out", TARBALL], cwd: unit.dir },
    ],
    local: [
      {
        command: "npm",
        args: ["publish", `./${TARBALL}`, "--access", options.access, "--tag", distTag],
        cwd: unit.dir,
        asksForCode: CODE_ASKED,
        // A rerun of the same version: npm already holds it.
        alreadyDone: "cannot publish over",
        explains: publishRefusals(name),
      },
    ],
    needsBuild: true,
    // Live under its tag once this runs: the code host records it.
    record: true,
    cleanup: [
      { command: "rm", args: ["-f", TARBALL], cwd: unit.dir },
      ...(options.publishAs ? [rename(unit.packageName)] : []),
    ],
  };
};

const moveTagJob = (input: JobInput<Options>): Job => ({
  label: `move ${tagOf(input)} to ${nameOf(input)}@${input.unit.version}`,
  local: [
    {
      command: "npm",
      args: ["dist-tag", "add", `${nameOf(input)}@${input.unit.version}`, tagOf(input)],
      asksForCode: CODE_ASKED,
    },
  ],
  record: true,
});

/** Each fact the decision may read, each read at most once and only when it is asked for. */
const registryFacts = (context: DecideContext, input: JobInput<Options>): RegistryFacts => {
  const { unit, tag } = input;
  const name = nameOf(input);
  const tagged = context.sourceControl.tagCommit(tag);
  return {
    tagged: async () => (await tagged) !== null,
    published: () => published(context, name, unit.version),
    // npm publishes this checkout: it has to be the code the tag named.
    sinceTagOnlyVersionFiles: async () =>
      onlyVersionFiles(
        await context.sourceControl.diffNames((await tagged) ?? tag, input.commit),
        context.versionFiles,
      ),
    onDistTag: async () => (await distTags(context, name))[tagOf(input)] === unit.version,
  };
};

/**
 * On GitHub Actions, npm publishes only for a workflow it trusts, and it trusts one only for a
 * package it already has. Not trusted: it ships from a person's machine this time.
 */
const fromMachine = async (
  context: DecideContext,
  input: JobInput<Options>,
): Promise<Decision | null> => {
  const name = nameOf(input);
  const cwd = path.join(context.root, input.unit.dir);
  if (await npmTrusts(context.shell, { name, cwd })) return null;
  const workflow = context.ciPipeline.shipWorkflow;
  const firstRelease = (await publishedVersions(context, input)).length === 0;
  // A machine's first release sets up trust itself; a package npm already has needs it by hand.
  const { command, args } = trustCommand(name);
  return {
    action: "none",
    status: firstRelease
      ? `first release: npm trusts ${workflow} only for a package it already has`
      : `npm does not trust ${workflow} for it: once, run ${[command, ...args].join(" ")}`,
    fromMachine: true,
  };
};

/**
 * From a machine, a package npm never had: once it is out, npm trusts the ship workflow for it,
 * so the next release ships from the CI pipeline. None when the repository is not on GitHub.
 */
const trustJob = async (context: DecideContext, input: JobInput<Options>): Promise<Job[]> => {
  if ((await publishedVersions(context, input)).length > 0) return [];
  const remote = await context.shell.capture("git", ["remote", "get-url", "origin"]);
  const repository = githubRepository(remote.stdout);
  if (remote.status !== 0 || !repository) return [];
  const file = path.basename(context.ciPipeline.shipWorkflow);
  return [
    {
      label: `let ${file} publish ${nameOf(input)} from now on`,
      local: [trustCommand(nameOf(input), { file, repository })],
    },
  ];
};

const decide = async (
  context: DecideContext,
  input: JobInput<Options>,
  stages: boolean,
): Promise<Decision> => {
  // A branch's version has no tag to read; npm itself refuses one it already holds.
  if (input.trying !== undefined) {
    return { action: "ship", kind: "publish", jobs: [publishJob(input)] };
  }
  // Only what users get waits for a person: a test version publishes at once.
  const staged = stages && input.distTag === undefined;
  const { environment } = input;
  const ship = await registryDecision({
    environment,
    flow: input.flow,
    facts: registryFacts(context, input),
  });
  const releases = ship === "publish" || ship === "moved-past";
  if (staged && releases && (await waitsForApproval(context, input))) {
    return { action: "none", status: "staged on npm: approve it on npmjs.com" };
  }
  if (releases && onGitHubActions()) {
    const waits = await fromMachine(context, input);
    if (waits) return waits;
  }
  const trust = releases && !onGitHubActions() ? await trustJob(context, input) : [];
  const releaseJob = staged ? stageJob : publishJob;
  const decisions: Record<RegistryShip, () => Decision> = {
    "not-released": () => ({ action: "none", status: "not released yet" }),
    "not-on-previous": () => ({
      action: "none",
      status: `not on npm yet: ship it to ${previousOf(input.flow, environment)} first`,
    }),
    // npm gets the code the tag named, from a fresh checkout of it, not main's newer code.
    "moved-past": () => ({
      action: "ship",
      kind: "publish",
      jobs: [releaseJob(input), ...trust],
      fromTag: true,
    }),
    publish: () => ({ action: "ship", kind: "publish", jobs: [releaseJob(input), ...trust] }),
    "on-tag": () => ({ action: "none", status: `on npm under ${tagOf(input)}` }),
    "move-tag": () => ({ action: "ship", kind: "publish", jobs: [moveTagJob(input)] }),
  };
  return decisions[ship]();
};

const live = async (context: DecideContext, input: JobInput<Options>) => {
  const name = nameOf(input);
  if (!(await published(context, name, input.unit.version))) return false;
  return (await distTags(context, name))[tagOf(input)] === input.unit.version;
};

/**
 * Where a release stands on npm: out, staged for a person to approve, gone for sure (refused, or
 * never staged), or unknown when npm cannot list what it holds staged.
 */
const progress = async (
  context: DecideContext,
  input: JobInput<Options>,
  stages: boolean,
): Promise<Progress> => {
  if (!stages) return (await live(context, input)) ? "deployed" : "absent";
  // Approving publishes under the tag it was staged with: out, even once a later version took the tag.
  if (await published(context, nameOf(input), input.unit.version)) return "deployed";
  const staged = await stagedVersions(context, input);
  if (staged === null) return "unknown";
  if (staged.includes(input.unit.version)) return "running";
  // Approved between the two reads, it is neither staged nor seen published yet: asked once more.
  return (await published(context, nameOf(input), input.unit.version)) ? "deployed" : "absent";
};

/**
 * A package on npm. The last step publishes under `latest`, a step before it under its
 * own name, and a branch under the branch's. With `staged`, a release waits on npm for a person's
 * approval; a test version still publishes at once.
 */
export type NpmPackageRegistryAdapter = DeliveryAdapter<PackageRegistryPort>;

export const npmPackageRegistry = (
  options: NpmPackageRegistryOptions = {},
): NpmPackageRegistryAdapter => {
  const { staged = false } = options;
  const releaseJob = staged ? stageJob : publishJob;
  const adapter = definePackageRegistry({
    name: "npm",
    settings: NpmOptions,
    describe: (input) => `${nameOf(input)} on npm (${tagOf(input)})`,
    target: (input) => ({ name: nameOf(input), url: pageOf(input) }),
    publishedName: nameOf,
    page: (input) => ({
      label: "npm",
      url: pageOf(input),
    }),
    publishedVersions,
    untagJob,
    jobs: (input) => (input.distTag ? [publishJob(input)] : [releaseJob(input), moveTagJob(input)]),
    decide: (context, input) => decide(context, input, staged),
    live,
    progress: (context, input) => progress(context, input, staged),
    detect: (folder) => {
      const manifest = ManifestSchema.safeParse(JSON.parse(folder.read("package.json") ?? "{}"));
      if (!manifest.success || manifest.data.private) return null;
      const entry = (["bin", "exports", "main"] as const).find(
        (key) => manifest.data[key] !== undefined,
      );
      return entry
        ? { certainty: "found", reason: `package.json, public, ${entry}`, options: {} }
        : null;
    },
    requirements: (unit) => [
      {
        label: "npm",
        check: signInCheck(),
        fix: { command: "npm", args: ["login"] },
        tools: [PNPM_TOOL],
        // A runner stages with a short-lived OIDC token, no secret.
        ...(staged ? { permissions: { "id-token": "write" as const } } : {}),
      },
      ...trustRequirement({
        name: NpmOptions.shape.publishAs.parse(unit.options.publishAs) ?? unit.packageName,
        dir: unit.dir,
      }),
    ],
  });
  return { ...adapter, options };
};
