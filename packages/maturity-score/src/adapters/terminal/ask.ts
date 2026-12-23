import { createInterface } from "node:readline/promises";

/** Whether a person is there to answer: never in a script or on CI. */
export const canAsk = () =>
  process.stdin.isTTY === true && process.stdout.isTTY === true && !process.env.CI;

/** Asks in the terminal. Leaving with Ctrl+C or Ctrl+D is a no. */
export const askInTerminal = async (question: string): Promise<string> => {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await Promise.race([
      terminal.question(question),
      new Promise<string>((resolve) => terminal.once("close", () => resolve("no"))),
    ]);
  } finally {
    terminal.close();
  }
};
