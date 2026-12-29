import type { Release } from "./config/loadRelease";
import type { ReleaseContext } from "./context";
import type { SetupContext } from "./setupContext";
import { mergesReleasePr } from "../domain/environment";
import { hostLabel, paint, reasonOf } from "./say";

/**
 * Whether the code host lets a run open the release PR, asked only when a run opens one. Without
 * this, a person learns it from a run that already installed and built. On a laptop only: a run's own
 * token may not read the setting. What cannot be read is said, and stops nothing.
 */
export const doctorRunPrs = async (
  { root, shell, files, output }: SetupContext,
  release: Release,
  compose: (release: Release) => ReleaseContext,
): Promise<boolean> => {
  if (shell.env("GITHUB_ACTIONS") === "true" || shell.env("CI") === "true") return true;
  if (!mergesReleasePr(release.appFlow, release.flow.approval)) return true;
  const ci = release.flow.ciPipeline.create({ root, shell });
  const file = ci.workflowFile?.(ci.shipWorkflow);
  const workflow = file ? files.read(file) : null;
  // No workflow yet: its own check says so.
  if (!workflow) return true;
  const context = compose(release);
  const { codeHost } = context.services;
  if (!codeHost.toLetRunsOpenPrs) return true;
  const bar = `${paint("dim", "│")}  `;
  try {
    const todo = await codeHost.toLetRunsOpenPrs(workflow);
    output.line(
      todo === null
        ? `${bar}${paint("green", "✓")} runs may open the release PR`
        : `${bar}${paint("red", "✗")} runs may not open the release PR  ${paint("dim", `fix: ${todo}`)}`,
    );
    return todo === null;
  } catch (error) {
    output.line(
      `${bar}${paint("yellow", "!")} ${paint("dim", `can't tell if ${hostLabel(context)} lets runs open the release PR: ${reasonOf(error)}`)}`,
    );
    return true;
  }
};
