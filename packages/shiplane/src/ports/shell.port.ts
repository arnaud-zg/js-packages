export interface RunOptions {
  cwd?: string;
  env?: Record<string, string>;
  input?: string;
  /**
   * Kept from the terminal's Ctrl-C, so a person can be asked first: only `interrupt` stops it. It
   * reads no keyboard input.
   */
  shielded?: boolean;
  /** Also handed what it writes to stderr, which still shows; its stderr is then not a terminal. */
  errors?: (text: string) => void;
  /** Its output stays off the terminal: `errors` is handed all of it, stdout too. */
  quiet?: boolean;
}

export interface ShellResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Every vendor tool this CLI drives (git, gh, eas, flyctl, wrangler) goes through here. */
export interface Shell {
  /** Runs and captures its output; a non-zero exit is a result, never an error. */
  capture: (command: string, args: readonly string[], options?: RunOptions) => Promise<ShellResult>;
  /** Runs in the person's terminal with its output shown; resolves with the exit status. */
  attach: (command: string, args: readonly string[], options?: RunOptions) => Promise<number>;
  /** A variable of this process's environment, such as a token a command needs. */
  env: (name: string) => string | undefined;
  /** Stops every shielded command still running, as Ctrl-C would have; none when unset. */
  interrupt?: () => void;
  /** Puts a folder first on this process's PATH, so the commands run after it find a tool there. */
  prependPath?: (dir: string) => void;
}

/** What a failure means, and the command that fixes it or shows more. */
export interface FailureHint {
  why: string;
  run?: string;
}

/** A command that exited non-zero, carrying all it printed so a failure can show why. */
export class CommandFailed extends Error {
  readonly output: string;
  /** What it means and what to run, when the command's own words say. */
  readonly hint: FailureHint | undefined;

  constructor(message: string, output: string, hint?: FailureHint) {
    super(message);
    this.name = "CommandFailed";
    this.output = output;
    this.hint = hint;
  }
}
