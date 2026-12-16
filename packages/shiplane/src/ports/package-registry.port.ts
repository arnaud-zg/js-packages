import type { DecideContext, Decision, Delivery, Job, JobInput, Progress } from "./delivery.port";

/** A page where people get a shipped version, such as its npm page. */
export interface ReleasePage {
  /** What a link to it reads, such as `npm`. */
  label: string;
  url: string;
}

/** Publishes a package and points a dist-tag at it: npm today. */
export interface PackageRegistryPort<Options = Record<string, unknown>> extends Delivery<Options> {
  readonly capability: "package-registry";
  /** Publish, move a tag, or nothing: the registry, not GitHub Deployments, knows what is out. */
  decide(context: DecideContext, input: JobInput<Options>): Promise<Decision>;
  /** The name it publishes the app under, when a rename it is told differs from the workspace name. */
  publishedName?(input: JobInput<Options>): string;
  /** Where people get this version, such as its npm page. */
  page?(input: JobInput<Options>): ReleasePage;
  /**
   * Every version of the package the registry ever took, unpublished ones included, so a
   * step never takes a number the registry refuses.
   */
  publishedVersions?(context: DecideContext, input: JobInput<Options>): Promise<string[]>;
  /** The job that removes one dist-tag; `otp` is the one-time code a two-factor account asks for. */
  untagJob?(input: JobInput<Options>, tag: string, otp?: string): Job;
  /** The version is out on the environment: published, and its dist-tag points at it. */
  live(context: DecideContext, input: JobInput<Options>): Promise<boolean>;
  /**
   * Where an upload stands: `running` while it waits for its approval, `absent` once the registry is
   * sure it no longer holds it, `unknown` when it cannot list what it holds. `live` alone says when unset.
   */
  progress?(context: DecideContext, input: JobInput<Options>): Promise<Progress>;
}
