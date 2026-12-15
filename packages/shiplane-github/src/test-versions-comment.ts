import type { Environment } from "shiplane/plugin";

import type { Release } from "./issues";
import type { ReleaseFamily } from "./release-families";
import { releaseMarker } from "./issues";
import { nameOf, othersOf, releaseFamilies } from "./release-families";

/** The hidden line of the one comment a pull request keeps for its test versions. */
export const TEST_VERSIONS_MARKER = "<!-- shiplane-test-versions -->";

const HEADER = ["| Step | Version | Shipped | |", "| --- | --- | --- | --- |"];
const SHIPPED_MARKER = /^<!-- shiplane-release: .* -->$/;

const dayOf = (date: Date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

const versionCell = (family: ReleaseFamily) => {
  const { lead, members } = family;
  const version = `${nameOf(lead)} ${lead.version}`;
  return members.length === 0
    ? version
    : `<details><summary>${version}${othersOf(family)}</summary>${members.map(nameOf).join("<br>")}</details>`;
};

/** What an earlier comment holds: its table's rows and the hidden lines of the tags it told. */
const keptOf = (previous: string | null) => {
  const lines = (previous ?? "").split("\n").map((line) => line.trim());
  return {
    rows: lines.filter((line) => line.startsWith("| ") && !HEADER.includes(line)),
    markers: lines.filter((line) => SHIPPED_MARKER.test(line)),
  };
};

/**
 * A pull request's one comment on its test versions: the newest on top, then a table of each step it
 * reached, newest first. `previous` is that comment as it stands, whose rows are kept.
 */
export const testVersionsComment = ({
  releases,
  environment,
  previous,
  now,
}: {
  releases: readonly Release[];
  environment: Environment;
  previous: string | null;
  now: Date;
}) => {
  const families = releaseFamilies(releases);
  const newest = families
    .map((family) => `**${nameOf(family.lead)} ${family.lead.version}**${othersOf(family)}`)
    .join(", ");
  const rows = families.map((family) => {
    const { page } = family.lead;
    const link = page ? `[${page.label}](${page.url})` : "";
    return `| **${environment}** | ${versionCell(family)} | ${dayOf(now)} | ${link} |`;
  });
  const kept = keptOf(previous);
  return [
    `🧪 Ready to test in ${newest} on **${environment}**`,
    [...HEADER, ...rows, ...kept.rows].join("\n"),
    [
      TEST_VERSIONS_MARKER,
      ...releases.map(({ tag }) => releaseMarker(tag, environment)),
      ...kept.markers,
    ].join("\n"),
  ].join("\n\n");
};
