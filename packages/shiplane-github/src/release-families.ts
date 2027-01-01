import type { Release } from "./issues";

/** Releases one name stands for: a lead, and what shipped with it at the same version. */
export interface ReleaseFamily {
  lead: Release;
  members: readonly Release[];
}

const leads = (root: Release, release: Release) =>
  release.version === root.version && release.unit.startsWith(`${root.unit}-`);

/**
 * Each family under its root, such as `shiplane` for every `shiplane-*` at its version, as a release
 * PR's title names it. A release no other one leads is a family of its own.
 */
export const releaseFamilies = (releases: readonly Release[]): ReleaseFamily[] =>
  releases
    .filter((release) => !releases.some((root) => leads(root, release)))
    .map((lead) => ({ lead, members: releases.filter((release) => leads(lead, release)) }));

export const nameOf = ({ name, unit }: Release) => name ?? unit;

/** What shipped with a lead, one per line, each linked to its page when it has one. In HTML: it goes in a `<details>`. */
export const membersOf = (
  { members }: ReleaseFamily,
  textOf: (release: Release) => string = nameOf,
) =>
  members
    .map((member) =>
      member.page ? `<a href="${member.page.url}">${textOf(member)}</a>` : textOf(member),
    )
    .join("<br>");

/** Where to open what shipped: the page's own label for one family, each lead's name for several. */
export const pageLinks = (families: readonly ReleaseFamily[]) =>
  families.flatMap(({ lead }) =>
    lead.page
      ? [`[${families.length === 1 ? lead.page.label : nameOf(lead)}](${lead.page.url})`]
      : [],
  );

/** ` (+8 more)`, or nothing for a release on its own. */
export const othersOf = ({ members }: ReleaseFamily) =>
  members.length === 0 ? "" : ` (+${members.length} more)`;
