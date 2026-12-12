import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { styleText } from "node:util";
import type { CANCEL_SYMBOL, Option } from "@clack/prompts";
import { confirm, isCancel, multiselect, select, text } from "@clack/prompts";

import type { Display } from "../../domain/display";
import type { Choice, Clock, Output, Prompter } from "../../ports/terminal.port";
import { fitWidth } from "./fit-width";
import { liveLine } from "./live-line";
import { secretPrompt } from "./secret-prompt";
import { paintMascot } from "./terminal-progress.adapter";
import { treePrompt } from "./tree-prompt";

export const terminalOutput: Output = {
  line: (line = "") => liveLine.above(line),
};

/** Whether this process runs inside a GitHub Actions job. */

export const onGitHubActions = () => process.env.GITHUB_ACTIONS === "true";

export const systemClock: Clock = {
  now: () => new Date(),
  sleep: async (ms) => {
    await sleep(ms);
  },
};

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

/** A spinner, or the mascot waiting, on one line until a listed key is pressed or `ms` pass. Ctrl-C ends the process. */
const waitForKey = (display: Display, label: string, ms: number, keys: readonly string[]) =>
  new Promise<string | null>((resolve) => {
    const startedAt = Date.now();
    let frame = 0;
    const draw = () => {
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      const tick = frame++;
      const glyph = display.mascot
        ? paintMascot(display.mascot, {
            mood: "waiting",
            tick: display.motion ? Math.floor(tick / 5) : 0,
            label,
          })
        : styleText("cyan", FRAMES[tick % FRAMES.length] ?? "");
      process.stdout.write(`\r  ${glyph} ${label} ${styleText("dim", `${seconds}s`)}`);
    };
    const timer = setInterval(draw, 80);
    const finish = (key: string | null) => {
      clearInterval(timer);
      clearTimeout(timeout);
      process.stdin.off("keypress", onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\r\u001B[2K");
      resolve(key);
    };
    const onKey = (_text: string, key: { name?: string; ctrl?: boolean } | undefined) => {
      if (key?.ctrl && key.name === "c") {
        finish(null);
        process.stdout.write(
          `${styleText("dim", "  Stopped waiting. release picks up right here.")}\n`,
        );
        process.exit(130);
      }
      if (key?.name && keys.includes(key.name)) finish(key.name);
    };
    const timeout = setTimeout(() => finish(null), ms);
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("keypress", onKey);
  });

/** How often a live block is drawn again, so its times move. */
const REDRAW_MS = 1_000;

/**
 * Lines drawn in place until `until` settles or a listed key is pressed, then taken away. Ctrl-C is
 * `ctrl-c` when listed; otherwise it ends the process, as everywhere else.
 */
const followLive = (
  lines: () => readonly string[],
  until: Promise<unknown>,
  keys: readonly string[],
) =>
  new Promise<string | null>((resolve) => {
    let drawn = 0;
    // Back to the first line drawn, then clear everything below it.
    const erase = () => {
      if (drawn > 0) process.stdout.write(`\u001B[${drawn}F\u001B[0J`);
      drawn = 0;
    };
    const draw = () => {
      // A line wider than the terminal wraps onto more rows than were counted: cut to its width.
      const columns = process.stdout.columns;
      const now = lines().map((line) => (columns > 0 ? fitWidth(line, columns) : line));
      erase();
      process.stdout.write(now.map((line) => `${line}\n`).join(""));
      drawn = now.length;
    };
    let done = false;
    const finish = (key: string | null) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      process.stdin.off("keypress", onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      erase();
      resolve(key);
    };
    const onKey = (_text: string, key: { name?: string; ctrl?: boolean } | undefined) => {
      const name = key?.ctrl && key.name === "c" ? "ctrl-c" : key?.name;
      if (name && keys.includes(name)) finish(name);
      else if (name === "ctrl-c") {
        finish(null);
        process.exit(130);
      }
    };
    draw();
    const timer = setInterval(draw, REDRAW_MS);
    until.then(
      () => finish(null),
      () => finish(null),
    );
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("keypress", onKey);
  });

// clack types an option per primitive value; a Choice has the same fields.
const asOptions = <Value extends string>(choices: Choice<Value>[]) =>
  choices as unknown as Option<Value>[];

const orNull = <Value>(answer: Value | typeof CANCEL_SYMBOL): Value | null =>
  isCancel(answer) ? null : answer;

const NO_MASCOT: Display = { verbose: false, mascot: null, motion: false };

/** Questions through @clack/prompts, each owning the terminal; without one, every answer is no. */
export const terminalPrompter = (display: Display = NO_MASCOT): Prompter => {
  const interactive = Boolean(process.stdin.isTTY);
  const hold = <T>(work: () => Promise<T>) => liveLine.hold(work);
  return {
    interactive,
    confirm: (question, initial = false) =>
      hold(
        async () =>
          interactive &&
          orNull(await confirm({ message: question, initialValue: initial })) === true,
      ),
    typed: (question, word) =>
      hold(async () => {
        if (!interactive) return false;
        const prompt = createInterface({ input: process.stdin, output: process.stdout });
        // Ctrl-C while typing answers no, instead of leaving the question waiting.
        const cancel = new AbortController();
        prompt.once("SIGINT", () => cancel.abort());
        try {
          const answer = await prompt.question(`${styleText("bold", question)} `, {
            signal: cancel.signal,
          });
          return answer.trim() === word;
        } catch {
          return false;
        } finally {
          prompt.close();
        }
      }),
    select: (message, choices, initial) =>
      hold(async () =>
        interactive
          ? orNull(await select({ message, options: asOptions(choices), initialValue: initial }))
          : null,
      ),
    multiselect: (message, choices, initial) =>
      hold(async () =>
        interactive
          ? orNull(
              await multiselect({
                message,
                options: asOptions(choices),
                initialValues: initial,
                required: false,
              }),
            )
          : null,
      ),
    multiselectGroups: (message, groups, initial) =>
      hold(async () => (interactive ? treePrompt({ message, groups, initial }) : null)),
    text: (message, initial) =>
      hold(async () =>
        interactive ? orNull(await text({ message, initialValue: initial })) : null,
      ),
    secret: (message, options) =>
      hold(async () => (interactive ? secretPrompt(message, undefined, options) : null)),
    waitForKey: (label, ms, keys) =>
      hold(async () => {
        if (interactive) return waitForKey(display, label, ms, keys);
        await sleep(ms);
        return null;
      }),
    follow: (lines, until, keys) =>
      hold(async () => {
        if (interactive && process.stdout.isTTY) return followLive(lines, until, keys);
        await until.catch(() => undefined);
        return null;
      }),
  };
};
