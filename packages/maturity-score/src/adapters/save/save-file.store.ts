import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Save, SaveStore } from "../../ports/save.port";
import { writeIfChanged } from "../files/write-if-changed";

/** The save file, `<folder>/save.json`: one file for every subject, kept in git. */
export const saveFile = (folder: string): SaveStore => {
  const file = path.join(folder, "save.json");
  return {
    read: async () => {
      try {
        return JSON.parse(await readFile(file, "utf8")) as Save;
      } catch {
        return undefined;
      }
    },
    write: (save) => writeIfChanged(file, `${JSON.stringify(save, null, 2)}\n`),
  };
};
