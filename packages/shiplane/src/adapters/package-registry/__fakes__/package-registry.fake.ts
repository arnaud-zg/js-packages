import { z } from "zod";

import type { Environment } from "../../../domain/environment";
import type { DeliveryAdapter } from "../../../ports/adapter.port";
import type {
  DecideContext,
  Decision,
  Job,
  JobInput,
  Progress,
  Requirement,
} from "../../../ports/delivery.port";
import type { PackageRegistryPort } from "../../../ports/package-registry.port";

const PackageSettings = z.object({
  tag: z.string().default("latest").describe("The dist-tag a release moves"),
});

/** What a module asked of it. */
export interface Asked {
  stage: "jobs" | "decide";
  tag: string;
  environment: Environment;
}

/** A package registry held in memory: seed what is published, a version not there yet publishes. */
export class PackageRegistryFake implements PackageRegistryPort {
  readonly capability = "package-registry";

  /** `<package>@<version>` already published. */
  private published = new Set<string>();
  /** `<package>@<version>` uploaded, waiting for a person's approval. */
  private staged = new Set<string>();
  private needs: Requirement[] = [];
  /** Whether a publish is recorded as a deploy, as a real registry's is. */
  private recorded = false;
  /** Whether main moved past the tags: a publish then asks for a checkout, as npm's does. */
  private movedPast = false;
  readonly received: Asked[] = [];

  seed({
    published = [],
    staged = [],
    requirements = [],
    recorded = false,
    movedPast = false,
  }: {
    published?: string[];
    staged?: string[];
    requirements?: Requirement[];
    recorded?: boolean;
    movedPast?: boolean;
  }) {
    this.published = new Set(published);
    this.staged = new Set(staged);
    this.needs = requirements;
    this.recorded = recorded;
    this.movedPast = movedPast;
    return this;
  }

  describe = ({ unit, options }: JobInput<Record<string, unknown>>) =>
    `${unit.packageName} (fake, ${PackageSettings.parse(options).tag})`;

  jobs = ({ unit, tag, environment, options }: JobInput<Record<string, unknown>>): Job[] => {
    this.received.push({ stage: "jobs", tag, environment });
    return [
      {
        label: `publish ${unit.packageName}@${unit.version} under ${PackageSettings.parse(options).tag} (fake)`,
        local: [
          {
            command: "echo",
            args: ["publish", unit.packageName, unit.version],
            asksForCode: { says: "EOTP", readsFrom: "NPM_CONFIG_OTP" },
          },
        ],
        needsBuild: true,
        ...(this.recorded ? { record: true } : {}),
      },
    ];
  };

  decide = (_context: DecideContext, input: JobInput<Record<string, unknown>>) => {
    const { unit, tag, environment } = input;
    this.received.push({ stage: "decide", tag, environment });
    const decision: Decision = this.published.has(`${unit.packageName}@${unit.version}`)
      ? { action: "none", status: `${unit.packageName}@${unit.version} is published` }
      : {
          action: "ship",
          kind: "publish",
          jobs: this.jobs(input),
          ...(this.movedPast ? { fromTag: true } : {}),
        };
    return Promise.resolve(decision);
  };

  publishedName = ({ unit }: JobInput<Record<string, unknown>>) => unit.packageName;

  /** Every `<version>` published of the unit's package, as the registry lists them. */
  publishedVersions = (_context: DecideContext, { unit }: JobInput<Record<string, unknown>>) =>
    Promise.resolve(
      [...this.published].flatMap((entry) => {
        const at = entry.lastIndexOf("@");
        return entry.slice(0, at) === unit.packageName ? [entry.slice(at + 1)] : [];
      }),
    );

  /** The job that removes a tag: an echo the shell records, the otp passed along. */
  untagJob = ({ unit }: JobInput<Record<string, unknown>>, tag: string, otp?: string): Job => ({
    label: `remove the ${tag} tag from ${unit.packageName}`,
    local: [
      {
        command: "echo",
        args: ["untag", unit.packageName, tag, ...(otp ? [`otp=${otp}`] : [])],
      },
    ],
  });

  /** Records a publish, as a test version's jobs would: the next numbering reads it. */
  publish(packageAt: string) {
    this.published.add(packageAt);
  }

  live = (_context: DecideContext, { unit }: JobInput<Record<string, unknown>>) =>
    Promise.resolve(this.published.has(`${unit.packageName}@${unit.version}`));

  progress = async (context: DecideContext, input: JobInput<Record<string, unknown>>) => {
    const held = this.staged.has(`${input.unit.packageName}@${input.unit.version}`);
    const progress: Progress = (await this.live(context, input))
      ? "deployed"
      : held
        ? "running"
        : "absent";
    return progress;
  };

  requirements = () => this.needs;
}

/** The Fake as a config holds an adapter; `.fake` is what a test seeds and reads. */
export const packageRegistryFake = (
  fake = new PackageRegistryFake(),
): DeliveryAdapter<PackageRegistryPort> & { fake: PackageRegistryFake } => ({
  name: "fake",
  capability: "package-registry",
  settings: PackageSettings,
  typicalMinutes: 1,
  requirements: () => fake.requirements(),
  create: () => fake,
  fake,
});
