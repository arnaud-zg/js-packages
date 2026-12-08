import type { Subject } from "../domain/subject";

/** Lists what is scored. */
export type SubjectSource = (context: { cwd: string }) => Promise<Subject[]>;
