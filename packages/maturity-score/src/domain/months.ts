// Calendar months, in UTC, so a quest reads the same window wherever it runs.

/** The first day of the month `months` before `date`'s month. */
export const monthStart = (date: Date, months = 0): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1));

/** The same day `months` earlier (or later, when negative), clamped to the month's end. */
export const monthsBefore = (date: Date, months: number): Date => {
  const target = monthStart(date, months);
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(date.getUTCDate(), last)),
  );
};
