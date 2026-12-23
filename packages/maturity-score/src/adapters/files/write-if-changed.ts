import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** Writes `file`, its folders too, unless it holds `content` already. */
export const writeIfChanged = async (file: string, content: string): Promise<void> => {
  const before = await readFile(file, "utf8").catch(() => undefined);
  if (before === content) return;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
};
