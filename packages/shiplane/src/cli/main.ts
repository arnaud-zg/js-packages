import { parseArgs } from "node:util";
import { z } from "zod";

import type { ReleaseContext } from "../application/context";
import type { SetupContext } from "../application/setupContext";
import type { ContextIo } from "./compose";
import { tsConfig } from "../adapters/config/ts-config.adapter";
import { YAML_CONFIG_FILES } from "../adapters/config/yaml-config.adapter";
import { nodeFiles } from "../adapters/files/node-files.adapter";
import { addUnit, removeUnit } from "../application/addUnit";
import { atStep } from "../application/atStep";
import { writeConfigSchema } from "../application/configSchemaFile";
import { atDestination } from "../application/destinations";
import { docsFor } from "../application/docsFor";
import { doctor } from "../application/doctor";
import { doctorCi } from "../application/doctorCi";
import { initRelease } from "../application/initRelease";
import { migrate } from "../application/migrate";
import { newAdapter } from "../application/newAdapter";
import { openReleasePr } from "../application/openReleasePr";
import { pickScope } from "../application/pickScope";
import { prepareRelease } from "../application/prepareRelease";
import { promoteRelease, startRelease } from "../application/releaseOnPath";
import { paint, reasonOf } from "../application/say";
import { RecordsUnreadable } from "../application/settleDeploys";
import { setup } from "../application/setup";
import { CONFIG_FILE, refreshEditorSchema } from "../application/setupFiles";
import { planTagged, shipTagged } from "../application/shipStep";
import { missingTags, tagRelease } from "../application/tagRelease";
import { entry, flowOf } from "../application/targets";
import { tryBranch } from "../application/tryBranch";
import { releaseStepOf } from "../domain/environment";
import { composeContext, composeSetup, loadReleaseFrom, loadReleaseOnDisk } from "./compose";
import { findRoot } from "./findRoot";
import { out, printProblems } from "./output";
import { pathStatusCommand } from "./pathStatusCommand";
import { schemaCatalog } from "./plugins";
import { pluginsCommand } from "./pluginsCommand";

const PITCH = `${paint("bold", "shiplane")}: ships what is new, then takes it step by step to your users.`;

/** What `shiplane help` shows: the commands a person runs day to day, and where the rest are. */
const SHORT_HELP = `${PITCH}

  shiplane                        pick what to ship, and the step of your release path it goes to
  shiplane promote                take a released version to its next step, up to your users
  shiplane try                    ship a temporary version of your branch, outside the path
  shiplane status                 what each step runs, and what to run next
  shiplane setup                  set up releases, or add an app
  shiplane doctor                 check the config, tools and sign-ins, offer each fix

  shiplane help all               every command and flag
`;

const HELP = `${PITCH}

  shiplane                        pick what to ship, and the step of your release path it goes to
  shiplane promote [unit...]      take a released version to its next step, up to your users;
                                  site@1.2.0 names one, to pick it or to go back to it
  shiplane try [unit...]          ship a temporary version of your branch, outside the path;
                                  it offers to remove those of merged branches
  shiplane status [--json]        what each step runs, and what to run next

  shiplane version                open the release PR for what is pending
  shiplane tag                    tag merged versions; release notes go out with the ship to users
  shiplane ship [unit...]         ship what this commit is tagged for, as a runner does:
                                  --channel <provider>/<step>, or <provider>/try
  shiplane plugins [--json]       the flow, the modules in release order and who uses each, the features

  shiplane setup [--yes]          set up, check, or add an app: asks only what it can't tell, rehearses, then writes
                                  --environments a,b names the steps of the release path, unasked
                                  --format yaml writes shiplane.yml instead of shiplane.config.ts
                                  (shiplane init and shiplane add are now setup; both still run for now)
  shiplane remove <unit>          stop shipping a unit; it stays versioned
  shiplane doctor                 check the config, tools and sign-ins, offer each fix
  shiplane doctor --ci [unit...]  on a runner: units, --channel, tools (installed when missing), secrets
  shiplane adapter new <name>     scaffold a server hosting adapter, its contract test and its module
  shiplane docs <name>            every key a module's or an adapter's unit files take
  shiplane migrate                write shiplane.yml from shiplane.config.ts, the same release, and remove the TS
  shiplane schema                 the editor schema of shiplane.yml, with the plugins installed and your own adapters
  shiplane help [all]             the main commands; all: this, every command and flag

  --to <step>                     the step to ship to, over the one suggested
  --only                          release what you pick or name alone, not what is linked to it:
                                  the changes of the packages it uses stay out of their changelogs
  --dry-run                       show every command it would run, run none
  --yes                           take the suggestion: never skips a step, never ships to users
  --via ci|local                  ship through the CI pipeline (such as GitHub Actions) or this machine, without asking
  --watch / --no-watch            follow the runs a ship starts on the CI pipeline until they end, or never;
                                  followed in a terminal when unset, Enter to stop
  --otp <code>                    the one-time code, when your npm account asks for one
  --verbose / --no-verbose        say each thing it reads and runs, with a progress bar (on by default)
  --mascot / --no-mascot          the mascot beside it, still in CI or under NO_MOTION=1 (on by default)
                                  Both defaults live in shiplane.config.ts: display: { verbose, mascot }
`;

/** Commands from before the release path, and what to run instead. */
const REPLACED: Readonly<Record<string, string>> = {
  "test-release": "shiplane try for a branch, or a step of releasePath with shiplane --to <step>",
  branch: "shiplane try",
  "prune-snapshots": "shiplane try, which offers to remove what merged branches left",
  plan: "shiplane --dry-run, or shiplane promote --dry-run",
};

/** --via ci|local; the older --via github still means the CI pipeline, said once. */
const viaFlag = (value: string | undefined) => {
  if (value === undefined) return undefined;
  if (value === "github") {
    out(paint("dim", "--via github is now --via ci: the flow's CI pipeline"));
    return "ci" as const;
  }
  return z.enum(["ci", "local"]).parse(value);
};

const parse = (argv: string[]) =>
  parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      verbose: { type: "boolean" },
      mascot: { type: "boolean" },
      "dry-run": { type: "boolean", default: false },
      only: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      channel: { type: "string" },
      to: { type: "string" },
      via: { type: "string" },
      watch: { type: "boolean" },
      blank: { type: "boolean", default: false },
      ci: { type: "boolean", default: false },
      otp: { type: "string" },
      format: { type: "string" },
      environments: { type: "string" },
    },
  });

/** The arguments read, or why they cannot be, in one line. */
const readArgs = (argv: string[]) => {
  try {
    return parse(argv);
  } catch (error) {
    return reasonOf(error).split(". ")[0] ?? "";
  }
};

/** The CLI as a person runs it, from its arguments and folder; resolves to its exit code. */
export const runCli = async (argv: string[], cwd: string, io: ContextIo = {}): Promise<number> => {
  if (argv.includes("--help") || argv.includes("-h")) {
    out(SHORT_HELP);
    return 0;
  }
  const parsed = readArgs(argv);
  if (typeof parsed === "string") {
    out(`${paint("red", "✗")}  ${parsed}`);
    out(SHORT_HELP);
    return 1;
  }
  const { values, positionals } = parsed;

  const [command = "next", ...units] = positionals;
  const via = viaFlag(values.via);
  const dryRun = values["dry-run"];
  const onPath = { via, dryRun, ...(values.to === undefined ? {} : { to: values.to }) };

  const commands: Record<string, (context: ReleaseContext) => Promise<boolean | void>> = {
    next: (context) => startRelease(context, onPath),
    promote: (context) => promoteRelease(context, { ...onPath, units }),
    try: (context) => tryBranch(context, { units, via, dryRun }),
    status: (context) => pathStatusCommand(context, { json: values.json }),
    version: async (given) => {
      // Changesets are used where the version is made: the first required step.
      const context = atStep(given, releaseStepOf(flowOf(given)));
      const picked = await pickScope(context, entry(context));
      if (!picked || picked.scope.size === 0) return true;
      return (await openReleasePr(context, await prepareRelease(context, picked.scope))) !== null;
    },
    tag: async (context) => tagRelease(context, await missingTags(context)),
    // A workflow from before --to passes its destination as --channel.
    ship: (context) => {
      const named = values.to ?? values.channel ?? entry(context);
      const at = atDestination(context.release, named);
      const names = units.length > 0 ? units : (at?.units ?? []);
      const step = at?.environment ?? named;
      return dryRun
        ? planTagged(context, step, { names, asked: units.length > 0 })
        : shipTagged(context, step, { names, asked: units.length > 0, via });
    },
    plugins: (context) => Promise.resolve(pluginsCommand(context.release, { json: values.json })),
  };

  const [first = ""] = units;
  // A shiplane.yml setup or migrate wrote gets its editor schema too: autocomplete works at once.
  const withSchema = async (context: SetupContext, done: boolean) =>
    done && YAML_CONFIG_FILES.some((file) => context.files.exists(file))
      ? writeConfigSchema(context, await schemaCatalog(context.root, io.aliases))
      : done;
  const setupCommands: Record<
    string,
    (context: Awaited<ReturnType<typeof composeSetup>>) => Promise<boolean>
  > = {
    setup: (context) => {
      if (values.format !== undefined && values.format !== "ts" && values.format !== "yaml") {
        out(
          `${paint("red", "✗")}  --format is ts (shiplane.config.ts, the default) or yaml (shiplane.yml)`,
        );
        return Promise.resolve(false);
      }
      const format = values.format === "yaml" ? "yaml" : "ts";
      return setup(context, { yes: values.yes, format }).then((done) => withSchema(context, done));
    },
    init: (context) => {
      if (values.blank) return initRelease(context, { yes: values.yes, blank: true });
      out(paint("dim", "init is now shiplane setup"));
      return setup(context, { yes: values.yes });
    },
    add: (context) => {
      out(paint("dim", "add is now shiplane setup: run it again to add an app"));
      return addUnit(context, first);
    },
    remove: (context) => removeUnit(context, first),
    doctor: (context) =>
      values.ci
        ? doctorCi(context, { units, channel: values.channel ?? "" })
        : doctor(context, { yes: values.yes }),
    adapter: (context) => {
      if (first === "new" && units[1]) return newAdapter(context, units[1]);
      out(`${paint("red", "✗")}  shiplane adapter new <name>`);
      return Promise.resolve(false);
    },
    docs: (context) => docsFor(context, first),
    migrate: async (context) => {
      const ts = tsConfig({ aliases: io.aliases });
      const tsFile = ts.find(context.root);
      const done = await migrate(context, {
        tsFile,
        declared: () => (tsFile ? ts.read(tsFile) : Promise.resolve(undefined)),
        catalog: await schemaCatalog(context.root, io.aliases),
        load: (from) => loadReleaseFrom(context.root, from, { aliases: io.aliases }),
      });
      return withSchema(context, done);
    },
    schema: async (context) =>
      writeConfigSchema(context, await schemaCatalog(context.root, io.aliases)),
  };

  const root = findRoot(cwd);
  const files = io.setup?.files ?? nodeFiles(root);
  const firstRun =
    command === "next" && ![CONFIG_FILE, ...YAML_CONFIG_FILES].some((file) => files.exists(file));
  const run = commands[command];
  const setUp = setupCommands[firstRun ? "setup" : command];
  if (setUp) {
    const load = () => loadReleaseOnDisk(root, { aliases: io.aliases });
    const named = values.environments
      ? { environments: values.environments.split(",").map((name) => name.trim()) }
      : {};
    return (await setUp(await composeSetup(root, { load, ...named, ...io.setup }))) ? 0 : 1;
  }
  if (command === "help") {
    out(first === "all" ? HELP : SHORT_HELP);
    return 0;
  }
  const instead = REPLACED[command];
  if (instead) {
    out(`${paint("red", "✗")}  shiplane ${command} is gone: run ${instead}`);
    return 1;
  }
  if (!run) {
    out(`${paint("red", "✗")}  no command "${command}"`);
    out(HELP);
    return 1;
  }
  const release = await loadReleaseOnDisk(root, { aliases: io.aliases });
  if (release.problems.length > 0) {
    printProblems(release.problems);
    return 2;
  }
  if (values.channel !== undefined && command !== "ship") {
    out(
      `${paint("red", "✗")}  --channel is now --to: shiplane ${command === "next" ? "" : `${command} `}--to ${values.channel}`,
    );
    return 1;
  }
  const { path } = flowOf({ release });
  const named = command === "ship" ? (values.to ?? values.channel) : values.to;
  if (named !== undefined && !path.includes(named) && !atDestination(release, named)) {
    out(`${paint("red", "✗")}  no step "${named}" on the release path: ${path.join(", ")}`);
    return 1;
  }
  (release.renames ?? []).forEach(({ from, to }) =>
    out(`${paint("yellow", "!")}  rename ${from} to ${to}: the old name still works for now`),
  );
  refreshEditorSchema(nodeFiles(release.root), release);
  const context = composeContext(
    release,
    {
      yes: values.yes,
      ...(values.watch === undefined ? {} : { watch: values.watch }),
      only: values.only,
      ...(values.otp === undefined ? {} : { otp: values.otp }),
      display: { verbose: values.verbose, mascot: values.mascot },
    },
    io,
  );
  try {
    return (await run(context)) === false ? 1 : 0;
  } catch (error) {
    // Said in one line, as any refusal: what runs where is unknown, so nothing shipped.
    if (!(error instanceof RecordsUnreadable)) throw error;
    out(`${paint("red", "✗")}  ${error.message}`);
    return 1;
  }
};
