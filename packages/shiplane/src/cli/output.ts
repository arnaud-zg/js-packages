import type { ConfigProblem } from "../application/config/problem";
import { sayProblems } from "../application/say";

export const out = (line = "") => process.stdout.write(`${line}\n`);

/** Problems as `file:line  message`, each hint on the line below. */
export const printProblems = (problems: readonly ConfigProblem[]) =>
  sayProblems({ line: out }, problems);
