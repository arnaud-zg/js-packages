import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";

import { secretPrompt } from "../../adapters/terminal/secret-prompt";

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\u001B\[[0-9;?]*[A-Za-z]/g, "");

/** A one-time code asked on a terminal, answered key by key. */
const ask = (options: { optional?: boolean } = {}) => {
  const writes: string[] = [];
  const input = Object.assign(new PassThrough(), { setRawMode: () => input });
  const output = { write: (text: string) => Boolean(writes.push(text)) };
  const answer = secretPrompt("npm one-time code", { input: input as never, output }, options);
  return {
    answer,
    /** The raw text of the last redraw. */
    last: () => writes.at(-1) ?? "",
    /** What the code line shows on the last redraw. */
    shown: () =>
      plain(writes.at(-1) ?? "")
        .split("\n")[2]
        ?.slice(3),
    type: async (keys: string) => {
      input.write(keys);
      await new Promise((done) => setImmediate(done));
    },
  };
};

describe("Feature: typing a one-time code out of sight", () => {
  it("given digits typed one by one, when each lands, then only the newest shows in clear", async () => {
    const { type, shown } = ask();

    await type("3");
    expect(shown()).toBe("3");
    await type("8");
    expect(shown()).toBe("*8");
    await type("9");
    expect(shown()).toBe("**9");
  });

  it("given digits typed, when each lands, then the cursor waits just after them, on the code's line", async () => {
    const { type, last } = ask();

    await type("38");

    expect(last().endsWith("\n\u001B[2A\u001B[6G")).toBe(true);
  });

  it("given a code typed, when Enter is pressed, then every digit shows as * and the code is the answer", async () => {
    const { answer, type, shown } = ask();

    await type("389242\r");

    await expect(answer).resolves.toBe("389242");
    expect(shown()).toBe("******");
  });

  it("given a wrong digit, when Backspace is pressed, then it is gone and the one before shows in clear", async () => {
    const { answer, type, shown } = ask();

    await type("38\u007f");
    expect(shown()).toBe("3");
    await type("9\r");

    await expect(answer).resolves.toBe("39");
  });

  it("given nothing typed, when Enter is pressed, then it keeps waiting for the code", async () => {
    const { answer, type } = ask();
    let settled = false;
    void answer.then(() => (settled = true));

    await type("\r");
    expect(settled).toBe(false);
    await type("123456\r");

    await expect(answer).resolves.toBe("123456");
  });

  it("given an optional secret, when Enter is pressed with nothing typed, then the answer is empty", async () => {
    const { answer, type } = ask({ optional: true });

    await type("\r");

    await expect(answer).resolves.toBe("");
  });

  it("given the question, when Ctrl-C is pressed, then there is no code", async () => {
    const { answer, type } = ask();

    await type("38\u0003");

    await expect(answer).resolves.toBeNull();
  });
});
