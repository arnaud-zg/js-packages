import { emitKeypressEvents } from "node:readline";
import { styleText } from "node:util";
import type { ReadStream, WriteStream } from "node:tty";
import { S_BAR, S_BAR_END, S_STEP_ACTIVE, S_STEP_CANCEL, S_STEP_SUBMIT } from "@clack/prompts";

/** What a secret shows: a `*` per character, the last one in clear while typing. */
export const masked = (value: string, typing: boolean) => {
  const characters = [...value];
  const hidden = "*".repeat(characters.length);
  return typing && characters.length > 0 ? `${hidden.slice(1)}${characters.at(-1)}` : hidden;
};

const ERASE_BELOW = "\u001B[J";
const up = (count: number) => (count > 0 ? `\u001B[${count}A` : "");
/** Moves the cursor to that column, counted from 1. */
const column = (at: number) => `\u001B[${at}G`;

interface Key {
  name?: string;
  ctrl?: boolean;
  meta?: boolean;
  sequence?: string;
}

export interface SecretTerminal {
  input: NodeJS.ReadableStream & Pick<ReadStream, "setRawMode">;
  output: Pick<WriteStream, "write">;
}

/**
 * Asks for a secret such as a one-time code, each character shown as `*` once the next one is
 * typed, all of them once answered. Enter waits for something typed, unless `optional`. Resolves
 * with what was typed, or null when cancelled.
 */
export const secretPrompt = (
  message: string,
  { input, output }: SecretTerminal = { input: process.stdin, output: process.stdout },
  { optional = false }: { optional?: boolean } = {},
) =>
  new Promise<string | null>((resolve) => {
    let value = "";
    /** How far below the first line the cursor is. */
    let row = 0;
    /** Draws the lines, then puts the cursor on the given one, at that column, or below them all. */
    const show = (lines: string[], cursor?: { line: number; at: number }) => {
      const back = cursor ? `${up(lines.length - cursor.line)}${column(cursor.at)}` : "";
      output.write(`${up(row)}\r${ERASE_BELOW}${lines.join("\n")}\n${back}`);
      row = cursor ? cursor.line : lines.length;
    };
    const bar = styleText("gray", S_BAR);
    // The cursor waits just after the code, as in a text field: `│  ` is 3 columns wide.
    const draw = () =>
      show(
        [
          bar,
          `${styleText("cyan", S_STEP_ACTIVE)}  ${message}`,
          `${styleText("cyan", S_BAR)}  ${masked(value, true)}`,
          styleText("cyan", S_BAR_END),
        ],
        { line: 2, at: 4 + [...value].length },
      );
    const finish = (answered: boolean) => {
      input.off("keypress", onKey);
      input.setRawMode(false);
      input.pause();
      show(
        answered
          ? [
              bar,
              `${styleText("green", S_STEP_SUBMIT)}  ${message}`,
              `${bar}  ${masked(value, false)}`,
            ]
          : [bar, `${styleText("red", S_STEP_CANCEL)}  ${message}`, bar],
      );
      resolve(answered ? value : null);
    };
    const onKey = (text: string | undefined, { name = "", ctrl = false, meta = false }: Key) => {
      if (name === "escape" || (ctrl && name === "c")) return finish(false);
      if (name === "return" || name === "enter")
        return optional || value ? finish(true) : undefined;
      if (name === "backspace") value = [...value].slice(0, -1).join("");
      else if (!ctrl && !meta && text && text >= " ") value += text;
      else return;
      draw();
    };
    emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    input.on("keypress", onKey);
    draw();
  });
