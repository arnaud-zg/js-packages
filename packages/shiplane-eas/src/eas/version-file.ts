import fs from "node:fs";
import path from "node:path";
import type { Environment, ReleaseUnit } from "shiplane/plugin";
import { parseJson, z } from "shiplane/plugin";

import type { Options } from "./options";

const VersionsSchema = z.record(z.string(), z.object({ version: z.string() }).loose());

const readJson = (file: string): Record<string, unknown> =>
  z.record(z.string(), z.unknown()).parse(JSON.parse(fs.readFileSync(file, "utf8")));

interface VersionFile {
  root: string;
  unit: ReleaseUnit;
  options: Options;
}

/** The file holding each environment's binary version. */
const versionFileOf = ({ root, unit, options }: VersionFile) =>
  path.join(root, unit.dir, options.versionFile);

/** The binary version an environment carries; the app's own version when the file names none. */
export const binaryVersion = ({
  environment,
  ...file
}: VersionFile & { environment: Environment }) =>
  VersionsSchema.parse(readJson(versionFileOf(file)))[environment]?.version ?? file.unit.version;

interface AtVersion extends VersionFile {
  environment: Environment;
  version: string;
}

const textAt = ({ environment, version, ...file }: AtVersion) => {
  const versions = VersionsSchema.parse(readJson(versionFileOf(file)));
  const moved = { ...versions, [environment]: { ...versions[environment], version } };
  return `${JSON.stringify(moved, null, 2)}\n`;
};

/**
 * Whether a release named a build: its pull request then moved a binary version to the released one.
 * Read at the tag, since main may have moved it again.
 */
export const namesBuild = (text: string | null, version: string) => {
  const parsed = parseJson({ text: text ?? "{}", schema: VersionsSchema });
  return parsed.success && Object.values(parsed.data).some((entry) => entry.version === version);
};

/** The version file as a job needs it, by its path from the root: written for the job only. */
export const versionFileAt = (at: AtVersion): Record<string, string> => ({
  [path.posix.join(at.unit.dir, at.options.versionFile)]: textAt(at),
});

/** Reads the app as if an environment's binary had this version; the file is put back after. */
export const withBinaryVersion = async <T>(at: AtVersion, read: () => Promise<T>): Promise<T> => {
  if (binaryVersion(at) === at.version) return read();
  const file = versionFileOf(at);
  const original = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, textAt(at));
  try {
    return await read();
  } finally {
    fs.writeFileSync(file, original);
  }
};

/** Moves an environment's binary version; returns the file it wrote, relative to the root. */
export const setBinaryVersion = (at: AtVersion) => {
  const written = versionFileOf(at);
  fs.writeFileSync(written, textAt(at));
  return path.relative(at.root, written);
};

/** The binary version of an environment a version file's text names, or nothing when it names none. */
export const versionIn = (text: string | null, environment: Environment): string | undefined => {
  if (!text) return undefined;
  const parsed = parseJson({ text, schema: VersionsSchema });
  return parsed.success ? parsed.data[environment]?.version : undefined;
};
