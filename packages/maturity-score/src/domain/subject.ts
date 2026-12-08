// What is scored: a package, a family of packages, a repo, a service. Nothing here knows which.

export interface Subject {
  /** Unique, used as a file name: `shiplane`, `expo-native-guard`. */
  id: string;
  /** Every name the subject goes by. The first is its lead: a family's main package. */
  names: string[];
  /** Its current version, when it has one. */
  version?: string;
  /** Its folders, from the repository root, when it has any. The first is its lead's. */
  dirs?: string[];
}
