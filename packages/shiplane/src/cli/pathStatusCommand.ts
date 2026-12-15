import type { ReleaseContext } from "../application/context";
import type { PathView } from "../application/readUnits";
import { pathTable } from "../application/pathTable";
import { readUnits } from "../application/readUnits";
import { hostLabel, paint } from "../application/say";
import { nextCommand } from "../domain/nextMove";
import { pathLine } from "../domain/releasePath";
import { out } from "./output";

const COMMANDS = { start: "pnpm shiplane", promote: "pnpm shiplane promote" };

/** What a script reads: each unit's next version and what every step runs. */
const asJson = ({ flow, units, unread }: PathView) => ({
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
  ...(unread ? { unread } : {}),
  next: nextCommand(units, flow),
});

/** `shiplane status` on a release path: every unit on every step, then what to run next. */
export const pathStatusCommand = async (context: ReleaseContext, { json }: { json: boolean }) => {
  const view = await readUnits(context, { offline: true });
  if (view === null) return;
  if (json) {
    out(JSON.stringify(asJson(view), null, 2));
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
  const next = nextCommand(view.units, view.flow);
  out(
    `${paint(["bold", "green"], "Next:")} ${next ? COMMANDS[next] : `nothing to release, queue a change with ${context.services.versioning.nextChange}`}`,
  );
};
