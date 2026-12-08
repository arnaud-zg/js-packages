/** A command stopped because the account wants a one-time code: nothing was published. */
export class CodeAsked extends Error {
  constructor(command: string) {
    super(`${command} wants a one-time code, so nothing was published`);
    this.name = "CodeAsked";
  }
}
