import { stripVTControlCharacters, styleText } from "node:util";

import type { Shell } from "../ports/shell.port";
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

/** Text kept whole in a workflow command: its `%`, line breaks and, in a property, `:` and `,`. */
const escapeCommand = (text: string, property = false) => {
  const escaped = stripVTControlCharacters(text)
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A");
  return property ? escaped.replaceAll(":", "%3A").replaceAll(",", "%2C") : escaped;
};

/** On a runner's run page, above the logs: why it stopped, or what it left. Nothing elsewhere. */
export const onRunPage = (
  { shell, output }: { shell: Pick<Shell, "env">; output: Output },
  level: "error" | "warning" | "notice",
  { title, lines }: { title: string; lines: readonly string[] },
) => {
  if (!shell.env("GITHUB_STEP_SUMMARY")) return;
  output.line(`::${level} title=${escapeCommand(title, true)}::${escapeCommand(lines.join("\n"))}`);
};

/**
 * A failure, said with what to run next, on the run page too; the caller returns false so nothing
 * else runs.
 */
export const fail = (
  context: ReleaseContext,
  title: string,
  detail: string,
  commands: string[] = [],
) => {
  const { output, progress } = context;
  progress.say("worried", `${paint(["bold", "red"], `✗ ${title}:`)} ${detail}`);
  commands.forEach((command) => output.line(`    ${paint("cyan", command)}`));
  if (!context.options.ci) return;
  const next = commands.length > 0 ? [`Next: ${commands.join(", then ")}`] : [];
  onRunPage(context, "error", { title, lines: [detail, ...next] });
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
