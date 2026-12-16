import type { ReleaseContext } from "../application/context";
import type { PathView } from "../application/readUnits";
import type { LiveTry } from "../domain/tries";
import { pathTable } from "../application/pathTable";
import { readUnits } from "../application/readUnits";
import { hostLabel, paint } from "../application/say";
import { readTries } from "../application/tries";
import { nextCommand } from "../domain/nextMove";
import { pathLine } from "../domain/releasePath";
import { byBranch } from "../domain/tries";
import { ago } from "../domain/words";
import { out } from "./output";

const COMMANDS = { start: "pnpm shiplane", promote: "pnpm shiplane promote" };

/** What a script reads: each unit's next version and what every step runs. */
const asJson = ({ flow, units, unread }: PathView, tries: readonly LiveTry[]) => ({
  releasePath: flow.path.map((name) => ({
    name,
    optional: flow.optional?.includes(name) ?? false,
    users: name === flow.users,
  })),
  units: units.map(({ unit, next, latest }) => ({
    unit,
    next,
    steps: Object.fromEntries([...latest].map(([step, run]) => [step, run])),
  })),
  tries,
  ...(unread ? { unread } : {}),
  next: nextCommand(units, flow),
});

/**
 * `shiplane status` on a release path: every unit on every step, then what to run next. A ship left in
 * progress is closed on the way as it turned out, when that is sure; nothing is asked.
 */
export const pathStatusCommand = async (context: ReleaseContext, { json }: { json: boolean }) => {
  const view = await readUnits(context, { settle: "quiet", offline: true });
  if (view === null) return;
  const tries = view.unread ? [] : await readTries(context).catch(() => []);
  if (json) {
    out(JSON.stringify(asJson(view, tries), null, 2));
    return;
  }
  out(`${paint("bold", "Release path:")} ${pathLine(view.flow)}`);
  out();
  if (view.unread) {
    out(
      `  ${paint("yellow", "!")} Can't read ${hostLabel(context)} deployments: what runs where is not shown.`,
    );
    out();
  }
  pathTable(context, view).forEach((line) => out(line));
  out();
  [...byBranch(tries)].forEach(([branch, entries], index) => {
    const names = entries.map(({ unit }) => unit).join(", ");
    const since = ago(new Date(entries[0]?.at ?? ""), context.clock.now());
    out(
      `${index === 0 ? paint("bold", "Tries:") : "      "} ${branch}  ${names}  ${paint("dim", since)}`,
    );
  });
  const next = nextCommand(view.units, view.flow);
  out(
    `${paint(["bold", "green"], "Next:")} ${next ? COMMANDS[next] : `nothing to release, queue a change with ${context.services.versioning.nextChange}`}`,
  );
};
