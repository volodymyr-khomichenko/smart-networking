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
