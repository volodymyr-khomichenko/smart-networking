export type SyncChoice = "upload" | "use-cloud" | "conflict" | "unchanged";

/**
 * Local unsynced edits win only when the cloud row has not moved
 * since this device last read or wrote it. Otherwise the user chooses.
 */
export function decideSync(input: {
  hasCloud: boolean;
  dirty: boolean;
  same: boolean;
  seenAt: string | null;
  cloudUpdatedAt: string | null;
}): SyncChoice {
  if (!input.hasCloud) return "upload";
  if (input.same) return "unchanged";
  if (!input.dirty) return "use-cloud";
  if (input.seenAt && input.cloudUpdatedAt === input.seenAt) return "upload";
  return "conflict";
}

/** One database statement. Never read the version and write it later. */
export function cloudWritePlan(
  seenAt: string | null,
  force: boolean
): "insert" | "update-if-match" | "overwrite" {
  if (force) return "overwrite";
  if (seenAt) return "update-if-match";
  return "insert";
}

/** A different Google account is opened only after the current card is stashed. */
export function guardAccountSwitch(input: {
  previousUserId: string | null;
  nextUserId: string;
  hasLocal: boolean;
  stashOk: boolean;
}): "continue" | "backup-failed" {
  const switching = !!input.previousUserId && input.previousUserId !== input.nextUserId;
  if (switching && input.hasLocal && !input.stashOk) return "backup-failed";
  return "continue";
}
