/** What a person names: a unit, or one exact version of it. */
export interface NamedVersion {
  unit: string;
  version?: string;
}

const VERSION = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;

/** `site`, or `site@1.2.0`; a unit's own name may hold an `@`. */
export const namedVersion = (text: string): NamedVersion => {
  const at = text.lastIndexOf("@");
  const version = text.slice(at + 1);
  return at > 0 && VERSION.test(version) ? { unit: text.slice(0, at), version } : { unit: text };
};
