import { canAccessAdminDashboard, canManageEnrollments } from "@shared/roles";
import { getAttemptUserId } from "./mockDb";

type Viewer = { id: number; role: string };

/** Whether this person may open the file at `path`, given relative to its folder. */
type Rule = (viewer: Viewer, path: string[]) => boolean | Promise<boolean>;

/** A recording is named after its attempt: `<attempt>-<question>-<random>.<extension>`. */
const RECORDING = /^(\d+)-\d+-[\w-]+\.(?:m4a|ogg|webm)$/;

const paymentScreenshots: Rule = viewer => canManageEnrollments(viewer.role);

/** The student who made the recording, and the people who can mark it. */
const speaking: Rule = async (viewer, [file, ...deeper]) => {
  // The same people as `adminProcedure`, which guards the marking screens.
  if (canAccessAdminDashboard(viewer.role)) return true;
  // The owner comes from the file name, which the server chose. An answer's saved
  // address is sent by the browser, so it cannot prove whose recording it is.
  const attemptId = deeper.length ? undefined : RECORDING.exec(file ?? "")?.[1];
  return (
    !!attemptId && (await getAttemptUserId(Number(attemptId))) === viewer.id
  );
};

/** Upload folders that are not public. A web server in front of the app must not serve them itself. */
const PRIVATE_FOLDERS = new Map<string, Rule>([
  ["payment-screenshots", paymentScreenshots],
  ["speaking", speaking],
]);

export function privateUploadRule(folder: string) {
  // Some disks ignore capital letters, so "Speaking" would open the same files.
  return PRIVATE_FOLDERS.get(folder.toLowerCase());
}
