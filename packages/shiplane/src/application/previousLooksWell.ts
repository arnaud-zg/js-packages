import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import { fail, paint } from "./say";
import { checkout, decideContext, unitTarget } from "./targets";
import { unattended } from "./unattended";

/** How each picked unit does on the environment before, said; when one looks unwell, asks before going on. */
export const previousLooksWell = async (
  context: ReleaseContext,
  scope: ReadonlySet<string>,
  previous: Environment,
) => {
  const { output, release } = context;
  const at = await checkout(context);
  const reads = await context.progress.during(
    `Reading how ${previous} runs what you picked`,
    "thinking",
    () =>
      Promise.all(
        release.units
          .filter(({ name }) => scope.has(name))
          .map(async (unit) => {
            const target = unitTarget(context, { unit, environment: previous, ...at });
            if (!target?.module.health) return [];
            const health = await target.module
              .health(decideContext(context), target.input)
              .catch(() => null);
            return health ? [{ tag: target.tag, ...health }] : [];
          }),
      ),
  );
  const healths = reads.flat();
  if (healths.length === 0) return true;
  output.line();
  healths.forEach(({ tag, ok, summary }) =>
    output.line(
      `  ${ok ? paint("green", "✓") : paint(["bold", "yellow"], "!")} ${tag.padEnd(18)}${paint("dim", summary)}`,
    ),
  );
  output.line();
  const unwell = healths.filter(({ ok }) => !ok);
  if (unwell.length === 0) return true;
  const reasons = unwell.map(({ tag, why }) => `${tag}: ${why ?? "looks unwell"}`);
  // The suggestion is no, so --yes takes no.
  if (unattended(context)) {
    fail(context, `${previous} looks unwell`, `${reasons.join("; ")}. A person decides to go on.`, [
      "pnpm shiplane promote",
    ]);
    return false;
  }
  return context.prompter.confirm(`Promote anyway? ${reasons.join("; ")}.`, false);
};
