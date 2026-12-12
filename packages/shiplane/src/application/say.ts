import { styleText } from "node:util";

import type { Output } from "../ports/terminal.port";
import type { ConfigProblem } from "./config/problem";
import type { ReleaseContext } from "./context";

type Style = Parameters<typeof styleText>[0];

export const paint = (style: Style, text: string) => styleText(style, text);

/** Config problems as `file:line  message`, each hint on the line below. */
export const sayProblems = (output: Output, problems: readonly ConfigProblem[]) => {
  problems.forEach(({ file, line, message, hint }) => {
    const where = line === undefined ? file : `${file}:${line}`;
    output.line(`${paint("red", "✗")}  ${paint("bold", where)}  ${message}`);
    if (hint) output.line(`   ${paint("dim", hint)}`);
  });
};

/** What a failure says, whatever was thrown. */
export const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A failure, said with what to run next; the caller returns false so nothing else runs. */
export const fail = (
  { output, progress }: ReleaseContext,
  title: string,
  detail: string,
  commands: string[] = [],
) => {
  progress.say("worried", `${paint(["bold", "red"], `✗ ${title}:`)} ${detail}`);
  commands.forEach((command) => output.line(`    ${paint("cyan", command)}`));
};

/** What a person calls the code host: its own label, else `the code host`. */
export const hostLabel = ({ services }: ReleaseContext) =>
  services.codeHost.label ?? "the code host";

/** Yes without asking under --yes; without a terminal, no. */
export const confirm = async (
  { prompter, options, output }: ReleaseContext,
  question: string,
  initial = false,
) => {
  if (options.yes) return true;
  if (!prompter.interactive) {
    output.line(paint("yellow", "Not a terminal: pass --yes to run it."));
    return false;
  }
  return prompter.confirm(question, initial);
};

/** `api`, `api and admin`, `api, admin and landing`. */
export const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.slice(-1).join("")}`;

/** The keys a screen offers, each the same way: `d see the diff   o open it on GitHub`. */
export const keyHints = (hints: readonly { key: string; label: string }[]) =>
  hints.map(({ key, label }) => `${paint("cyan", key)} ${paint("dim", label)}`).join("   ");

/** `text` as a link to `url` where the terminal shows links; the text alone elsewhere. */
export const link = (text: string, url: string | undefined) =>
  url ? `\u001B]8;;${url}\u0007${text}\u001B]8;;\u0007` : text;
