import fs from "node:fs";
import path from "node:path";
import type {
  AdapterContext,
  DeliveryAdapter,
  PlatformEnvPort,
  ServerHostingPort,
} from "shiplane/plugin";
import {
  defineServerHosting,
  firstLine,
  isEnvVarName,
  parseJson,
  perEnv,
  z,
} from "shiplane/plugin";

import { FLYCTL_TOOL } from "./flyctl-tool";

const FlyOptions = z.object({
  app: perEnv(z.string()).describe("The Fly app, per environment"),
  config: perEnv(z.string())
    .default("fly.toml")
    .describe("Its fly.toml, relative to the unit's folder"),
  dockerfile: z
    .string()
    .default("Dockerfile")
    .describe("Relative to the unit's folder; the image builds from the repository root"),
  url: perEnv(z.string()).optional().describe("Where it answers, for other units to read"),
  buildSecrets: z
    .array(z.string())
    .default([])
    .describe("Variables its image build reads as secrets, passed by name when set"),
});

// The settings of one environment, as the env check receives them.
const FlyTarget = z.object({ app: z.string(), config: z.string().default("fly.toml") });

// Older flyctl printed `Name`, current prints `name`.
const FlySecrets = z.array(
  z.union([z.object({ name: z.string() }), z.object({ Name: z.string() })]),
);

// flyctl may print a notice before its JSON: read from the first line that opens an array.
const jsonArrayIn = (output: string) => {
  const start = output.search(/^\s*\[/m);
  return start === -1 ? "" : output.slice(start, output.lastIndexOf("]") + 1);
};

/** Keys of a fly.toml's `[env]` block: variables Fly sets next to its secrets. */
const tomlEnvKeys = (toml: string): string[] => {
  const lines = toml.split("\n");
  const start = lines.findIndex((line) => line.trim() === "[env]");
  if (start === -1) return [];
  const block = lines.slice(start + 1);
  const end = block.findIndex((line) => /^\s*\[/.test(line));
  return (end === -1 ? block : block.slice(0, end)).flatMap((line) => {
    const key = /^\s*([A-Z_][A-Z0-9_]*)\s*=/.exec(line)?.[1];
    return key ? [key] : [];
  });
};

const readToml = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

/** Secrets of the Fly app plus its toml's `[env]` keys; values are never read. */
const flyEnv = ({ root, shell }: AdapterContext): PlatformEnvPort => ({
  listNames: async ({ unit, options }) => {
    const { app, config } = FlyTarget.parse(options);
    const args = ["secrets", "list", "-a", app, "--json"];
    const result = await shell.capture("flyctl", args);
    if (result.status !== 0) {
      const reason = firstLine(result.stderr) ?? `exit ${result.status}`;
      throw new Error(`flyctl secrets list -a ${app}: ${reason}`);
    }
    const listed = parseJson({ text: jsonArrayIn(result.stdout), schema: FlySecrets });
    if (!listed.success) {
      throw new Error(`flyctl secrets list -a ${app}: no secrets list in its output`);
    }
    const secrets = listed.data.map((secret) => ("name" in secret ? secret.name : secret.Name));
    const toml = tomlEnvKeys(readToml(path.join(root, unit.dir, config)));
    return new Set([...secrets, ...toml].filter(isEnvVarName));
  },
  // --stage: the next deploy applies them, instead of a restart now.
  setCommand: ({ options, names }) =>
    `flyctl secrets set --stage -a ${FlyTarget.parse(options).app} ${names.map((name) => `${name}=...`).join(" ")}`,
});

/** Any Dockerfile on Fly.io: `flyctl deploy`, from this machine or the ship workflow on CI. */
export type FlyServerHostingAdapter = DeliveryAdapter<ServerHostingPort>;

export const flyServerHosting = (): FlyServerHostingAdapter =>
  defineServerHosting({
    name: "fly",
    settings: FlyOptions,
    env: flyEnv,
    // The ship workflow typechecks before Fly builds the image remotely.
    typicalMinutes: 13,
    describe: ({ options }) => `${options.app} (Fly)`,
    target: ({ options }) => ({
      name: options.app,
      url: options.url ?? `https://${options.app}.fly.dev`,
    }),
    detect: (folder) => {
      const tomls = folder.files.filter((file) => /^fly(-[\w-]+)?\.toml$/.test(file)).sort();
      if (tomls.length === 0) {
        return folder.has("Dockerfile")
          ? { certainty: "possible", reason: "Dockerfile", options: {} }
          : null;
      }
      const appOf = (file: string) => /^app\s*=\s*"([^"]+)"/m.exec(folder.read(file) ?? "")?.[1];
      // One file per environment names them; a lone or unnamed one serves them all.
      const named = tomls.flatMap((file) => {
        const name = /^fly-([\w-]+)\.toml$/.exec(file)?.[1];
        return name ? [{ name, file }] : [];
      });
      const environments = named.map(({ name }) => name);
      if (named.length > 1) {
        return {
          certainty: "found",
          reason: tomls.join(", "),
          environments,
          options: {
            app: Object.fromEntries(named.map(({ name, file }) => [name, appOf(file)])),
            config: Object.fromEntries(named.map(({ name, file }) => [name, file])),
          },
        };
      }
      const options = {
        app: appOf(tomls[0] ?? "fly.toml"),
        ...(tomls[0] === "fly.toml" ? {} : { config: tomls[0] }),
      };
      return { certainty: "found", reason: tomls.join(", "), options };
    },
    questions: (folder, found, repository) =>
      found.app === undefined
        ? [{ key: "app", message: "Fly app?", initial: `${repository}-${folder.name}` }]
        : [],
    passes: (unit) => FlyOptions.shape.buildSecrets.parse(unit.options.buildSecrets),
    requirements: () => [
      {
        label: "flyctl",
        check: { command: "flyctl", args: ["auth", "whoami"] },
        fix: { command: "flyctl", args: ["auth", "login"] },
        install: {
          command: { command: "sh", args: ["-c", "curl -fsSL https://fly.io/install.sh | sh"] },
          path: "$HOME/.fly/bin",
        },
        secrets: ["FLY_API_TOKEN"],
        tools: [FLYCTL_TOOL],
      },
    ],
    jobs: ({ unit, tag, options }) => [
      {
        label: `deploy ${tag} to ${options.app} (Fly)`,
        local: [
          {
            command: "flyctl",
            args: [
              "deploy",
              "--remote-only",
              // Its toml names an app too: two places sharing one file would ship over each other.
              "--app",
              options.app,
              // No --detach: the deploy is recorded as done, so it waits until the machines run it.
              "--config",
              path.posix.join(unit.dir, options.config),
              "--dockerfile",
              path.posix.join(unit.dir, options.dockerfile),
            ],
            secrets: options.buildSecrets.map((name) => ({ flag: "--build-secret", name })),
          },
        ],
        ci: { ref: tag },
        record: true,
      },
    ],
  });
