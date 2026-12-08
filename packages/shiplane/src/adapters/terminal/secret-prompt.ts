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
 * typed, all of them once answered. Resolves with what was typed, or null when cancelled.
 */
export const secretPrompt = (
  message: string,
  { input, output }: SecretTerminal = { input: process.stdin, output: process.stdout },
) =>
  new Promise<string | null>((resolve) => {
    let value = "";
    let drawn = 0;
    const show = (lines: string[]) => {
      output.write(`${up(drawn)}\r${ERASE_BELOW}${lines.join("\n")}\n`);
      drawn = lines.length;
    };
    const bar = styleText("gray", S_BAR);
    const draw = () =>
      show([
        bar,
        `${styleText("cyan", S_STEP_ACTIVE)}  ${message}`,
        `${styleText("cyan", S_BAR)}  ${masked(value, true)}`,
        styleText("cyan", S_BAR_END),
      ]);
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
      if (name === "return" || name === "enter") return finish(true);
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
