import type { Deploy } from "../ports/code-host.port";
import type { Output } from "../ports/terminal.port";
import type { ReleaseContext } from "./context";
import type { Settled } from "./settleDeploys";
import { plural } from "../domain/words";
import { recordedPath } from "./readScope";
import { hostLabel, paint, reasonOf } from "./say";
import { lineOf, settlePath } from "./settleDeploys";

/** The findings a person acts on: a failed ship to offer again, or one only they can tell. */
const ACTED_ON: ReadonlySet<Settled["finding"]> = new Set([
  "failed",
  "refused",
  "absent",
  "unknown",
]);

/** What to run about a record doctor cannot settle, or settles as failed: the ship of its step. */
const nextFor = ({ finding, environment }: Settled) =>
  ACTED_ON.has(finding) ? `  ${paint("dim", `next: shiplane --to ${environment}`)}` : "";

/**
 * The Records section of `shiplane doctor`: every ship left in progress on every destination of the
 * release path, each closed as it turned out when that is sure, the rest said with how long it has
 * waited. Nothing is asked: a record only a person can settle names the command that asks them.
 */
export const doctorRecords = async (context: ReleaseContext, output: Output) => {
  const bar = paint("dim", "│");
  let deploys: Deploy[];
  try {
    deploys = await context.services.codeHost.deployments(recordedPath(context.release));
  } catch (error) {
    output.line(
      `${bar}  ${paint("yellow", "!")} Records  ${paint("dim", `can't read ${hostLabel(context)} deployments: ${reasonOf(error)}`)}`,
    );
    return;
  }
  const lines: string[] = [];
  await settlePath(context, deploys, {
    say: (at, entry) => lines.push(`${lineOf(at, entry)}${nextFor(entry)}`),
  });
  const count =
    lines.length === 0
      ? "none left in progress"
      : `${plural(lines.length, "ship")} left in progress`;
  output.line(`${bar}  Records  ${paint("dim", count)}`);
  lines.forEach((line) => output.line(`${bar}  ${line}`));
};
