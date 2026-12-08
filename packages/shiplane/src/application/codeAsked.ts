/** A command stopped because the account wants a one-time code: nothing was published. */
export class CodeAsked extends Error {
  constructor(command: string, given: boolean) {
    super(
      given
        ? `${command} refused the --otp code, so nothing was published`
        : `${command} wants a one-time code, so nothing was published`,
    );
    this.name = "CodeAsked";
  }
}

/** What to run instead: the same command with a fresh code, which lasts about 30 seconds. */
export const withCode = (command: string) => [
  "Run it again with a fresh code from your authenticator app (it lasts about 30 seconds):",
  `${command} --otp <code>`,
];
