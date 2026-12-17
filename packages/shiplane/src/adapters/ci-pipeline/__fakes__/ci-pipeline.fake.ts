import type { CiMinutes } from "../../../domain/budget";
import type { ServiceAdapter } from "../../../ports/adapter.port";
import type {
  CiPipelinePort,
  MinutesBlocked,
  MinutesFree,
  PipelineRun,
  RunDetail,
  RunJob,
  RunState,
} from "../../../ports/ci-pipeline.port";
import type { Deploy } from "../../../ports/code-host.port";

interface PipelineState {
  workflowRuns: Record<string, Deploy[]>;
  minutes: CiMinutes | MinutesFree | MinutesBlocked | null;
  measured: Record<string, number[]>;
  /** Whether each run a dispatch starts shows up to watch; true unless seeded. */
  showsRuns: boolean;
  /** Where each run is, by id; succeeded unless seeded. */
  outcomes: Record<string, RunState>;
  /** Each run's jobs, by id; one job, `ship`, in the run's own state unless seeded. */
  jobs: Record<string, RunJob[]>;
  /** The log of each failed run's failed steps, by id; none unless seeded. */
  logs: Record<string, string[]>;
  /** The page of the run this process is part of; none unless seeded. */
  runUrl?: string;
}

export interface Dispatched {
  type: "dispatch";
  workflow: string;
  ref: string;
  inputs: Record<string, string>;
}

/** A CI pipeline held in memory: seed its runs and minutes, read back what was dispatched. */
export class CiPipelineFake implements CiPipelinePort {
  private state: PipelineState = {
    workflowRuns: {},
    minutes: null,
    measured: {},
    showsRuns: true,
    outcomes: {},
    jobs: {},
    logs: {},
  };

  readonly received: Dispatched[] = [];
  /** The runs whose state was read, by id, each once, in the order first read. */
  readonly watched: string[] = [];
  /** The runs whose page was opened, by id. */
  readonly opened: string[] = [];

  constructor(readonly shipWorkflow = "ship.yml") {}

  // Names no provider: what the core says comes from the port, whatever the pipeline.
  readonly label = "Fake CI";
  readonly runsLine = "fake-ci runs";
  offers = (content: string, environment: string) => content.split(" ").includes(environment);
  workflowFile = (workflow: string) => `ci/${workflow}`;
  dispatchLine = (workflow: string, ref: string, inputs: Record<string, string>) =>
    [
      `fake-ci run ${workflow} --ref ${ref}`,
      ...Object.entries(inputs).map(([key, value]) => `-f ${key}=${value}`),
    ].join(" ");

  seed(state: Partial<PipelineState>) {
    this.state = { ...this.state, ...state };
    return this;
  }

  workflowRuns = (workflow: string) => Promise.resolve(this.state.workflowRuns[workflow] ?? []);

  dispatch = (workflow: string, ref: string, inputs: Record<string, string>) => {
    this.received.push({ type: "dispatch", workflow, ref, inputs });
    return Promise.resolve();
  };

  /** Each dispatch starts run `run-<n>`, titled after its inputs; the clock is not read. */
  startedRuns = (workflow: string): Promise<PipelineRun[]> =>
    Promise.resolve(
      this.state.showsRuns
        ? this.received.flatMap((dispatched, index) =>
            dispatched.workflow === workflow
              ? [
                  {
                    id: `run-${index + 1}`,
                    title: `Ship ${dispatched.inputs.units ?? ""} to ${dispatched.inputs.destination ?? ""}`,
                    url: `https://ci.example/runs/${index + 1}`,
                  },
                ]
              : [],
          )
        : [],
    );

  runAt = (url: string): PipelineRun | undefined => {
    const id = /\/runs\/(\d+)$/.exec(url)?.[1];
    return id === undefined ? undefined : { id: `run-${id}`, title: `run ${id}`, url };
  };

  runDetail = (run: PipelineRun): Promise<RunDetail> => {
    if (!this.watched.includes(run.id)) this.watched.push(run.id);
    const state = this.state.outcomes[run.id] ?? "succeeded";
    // A cancelled run's job stopped where it was: its step never ran on.
    const step = state === "cancelled" ? "skipped" : state;
    const jobs = this.state.jobs[run.id] ?? [
      { name: "ship", state: step, steps: [{ name: "Ship", state: step }] },
    ];
    return Promise.resolve({ state, jobs });
  };

  failedLog = (run: PipelineRun) => Promise.resolve(this.state.logs[run.id] ?? []);

  cancelRun = (run: PipelineRun) => {
    this.state.outcomes[run.id] = "cancelled";
    return Promise.resolve();
  };

  openRun = (run: PipelineRun) => {
    this.opened.push(run.id);
    return Promise.resolve();
  };

  watchLine = (run: PipelineRun) => `fake-ci watch ${run.id}`;

  runUrl = () => this.state.runUrl;

  minutes = () => Promise.resolve(this.state.minutes);
  measuredMinutes = (workflow: string) => Promise.resolve(this.state.measured[workflow] ?? []);
}

/** The Fake as a config holds an adapter; `.fake` is what a test seeds and reads. */
export const ciPipelineFake = (
  fake = new CiPipelineFake(),
): ServiceAdapter<CiPipelinePort> & { fake: CiPipelineFake } => ({
  name: "fake",
  create: () => fake,
  fake,
});
