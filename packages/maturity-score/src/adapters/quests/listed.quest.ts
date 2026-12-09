import type { Quest } from "../../ports/quest.port";

/**
 * A person's yes, kept in the config: met when the subject's id or one of its names is listed.
 * `listed(["expo-native-guard"])`.
 */
export const listed = (names: readonly string[] = []): Quest => ({
  check: (subject) =>
    Promise.resolve(
      [subject.id, ...subject.names].some((name) => names.includes(name))
        ? { met: true, evidence: "listed by the maintainer" }
        : { met: false, evidence: "your call: list it in maturity-score.config.ts" },
    ),
});
