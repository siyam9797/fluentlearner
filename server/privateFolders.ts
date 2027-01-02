/** Upload folders that need a sign-in. Who may open each one is in server/uploadAccess.ts. */
export const PRIVATE_FOLDERS = ["payment-screenshots", "speaking"] as const;

export type PrivateFolder = (typeof PRIVATE_FOLDERS)[number];

/** The private folder called `name`, or undefined when it is a public one. */
export function privateFolder(name: string): PrivateFolder | undefined {
  // Some disks ignore capital letters, so "Speaking" would open the same files.
  return PRIVATE_FOLDERS.find(folder => folder === name.toLowerCase());
}

/**
 * The permissions a new upload is saved with. A private file can be read only by the
 * account that runs the app, whichever account that is; other files keep the default.
 */
export function uploadMode(key: string) {
  return privateFolder(key.split("/")[0]) ? 0o600 : 0o666;
}
