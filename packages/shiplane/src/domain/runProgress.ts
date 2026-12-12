import type { RunJob, StepState } from "../ports/ci-pipeline.port";

const ENDED: readonly StepState[] = ["succeeded", "failed", "skipped"];

/** `job › step`, or the job alone when it names no step. */
const at = (job: RunJob, state: StepState) => {
  const step = job.steps.find((each) => each.state === state);
  return step ? `${job.name} › ${step.name}` : job.name;
};

/**
 * How far a run is, from its jobs: the steps ended of all, the job and step going now, and the one
 * that failed. A job with no steps listed counts as one step.
 */
export const runProgress = (jobs: readonly RunJob[]) => {
  const steps = jobs.flatMap((job) =>
    job.steps.length > 0 ? job.steps : [{ name: job.name, state: job.state }],
  );
  const going = jobs.find(({ state }) => state === "running");
  const failed = jobs.find(({ state }) => state === "failed");
  return {
    done: steps.filter(({ state }) => ENDED.includes(state)).length,
    total: steps.length,
    now: going ? at(going, "running") : undefined,
    failedAt: failed ? at(failed, "failed") : undefined,
  };
};

/** `2m05s`: minutes, then seconds on two digits. */
export const elapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
};
