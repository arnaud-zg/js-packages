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

/** ` (+8 more)`, or nothing for a release on its own. */
export const othersOf = ({ members }: ReleaseFamily) =>
  members.length === 0 ? "" : ` (+${members.length} more)`;
