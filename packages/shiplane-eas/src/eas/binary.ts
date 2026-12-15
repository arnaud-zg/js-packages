import type { DecideContext, Environment } from "shiplane/plugin";

import type { EasInput } from "./options";
import { PLATFORMS } from "./analyse";
import { clientFor } from "./client";
import { withBinaryVersion } from "./version-file";

/** The binary an update can reach, or why none can take this code. */
export type Reach = { binary: string } | { binary: null; why: "no-build" | "native-changed" };

/**
 * The version both stores' last builds carry on an environment, when this code still runs on their
 * native layer. EAS says it, not the version file: that one only moves once users get a version.
 */
export const updatable = async ({
  context,
  input: { unit, options },
  environment,
}: {
  context: DecideContext;
  input: EasInput;
  environment: Environment;
}): Promise<Reach> => {
  const client = clientFor({ context, unit });
  const builds = await Promise.all(
    PLATFORMS.map(
      async (platform) => (await client.channelBuilds({ platform, environment })).shipped,
    ),
  );
  const [first] = builds;
  if (!first || builds.includes(null)) return { binary: null, why: "no-build" };
  const binary = first.appVersion;
  if (!binary || builds.some((build) => build?.appVersion !== binary)) {
    return { binary: null, why: "native-changed" };
  }
  // The version is part of the fingerprint: it is compared at the one the binaries carry.
  const local = await withBinaryVersion(
    { root: context.root, unit, options, environment, version: binary },
    () =>
      Promise.all(PLATFORMS.map((platform) => client.localFingerprint({ platform, environment }))),
  );
  return builds.every((build, index) => build?.fingerprint === local[index])
    ? { binary }
    : { binary: null, why: "native-changed" };
};
