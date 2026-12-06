import { createClient } from "@/lib/supabase/client";
import { cloudWritePlan, decideSync, guardAccountSwitch } from "@/lib/sync-decision";
import {
  bookToStored,
  clearCloudSeen,
  clearDirty,
  clearStoredProfile,
  cloudSeenAt,
  isDirty,
  loadProfileBook,
  loadStashedBook,
  parseStoredBook,
  ProfileBook,
  rememberCloudSeen,
  rememberSyncUser,
  saveBackupBook,
  stashBookForUser,
  storeProfileBook,
  syncUserId,
} from "@/lib/storage";

const TABLE = "smart_networking_cards";

function sameBook(a: ProfileBook, b: ProfileBook) {
  return JSON.stringify(bookToStored(a)) === JSON.stringify(bookToStored(b));
}

function isUniqueViolation(error: { code?: string; message?: string }) {
  return error.code === "23505" || /duplicate key/i.test(error.message ?? "");
}

/**
 * Insert, conditional update, or an explicit overwrite.
 * The version check and the write are the same database statement.
 */
async function writeCloud(
  userId: string,
  book: ProfileBook,
  seen: string | null,
  force: boolean
): Promise<"ok" | "conflict"> {
  const supabase = createClient();
  const plan = cloudWritePlan(seen, force);
  const payload = { data: bookToStored(book), updated_at: new Date().toISOString() };

  if (plan === "insert") {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({ user_id: userId, ...payload })
      .select("updated_at")
      .maybeSingle();
    if (error) {
      if (isUniqueViolation(error)) return "conflict";
      throw error;
    }
    rememberCloudSeen(typeof data?.updated_at === "string" ? data.updated_at : null);
    return "ok";
  }

  let query = supabase.from(TABLE).update(payload).eq("user_id", userId);
  if (plan === "update-if-match" && seen) query = query.eq("updated_at", seen);
  const { data, error } = await query.select("updated_at").maybeSingle();
  if (error) throw error;
  if (!data || typeof data.updated_at !== "string") return "conflict";
  rememberCloudSeen(data.updated_at);
  return "ok";
}

export type ReconcileResult = {
  book: ProfileBook | null;
  status: "synced" | "conflict" | "empty-account" | "backup-failed";
};

/**
 * On sign-in: upload a local book when the cloud is empty,
 * or when the local book has edits that never reached the cloud
 * and the cloud row has not changed since this device last saw it.
 * A cloud row that moved while this device also has edits is a conflict.
 * Switching Google accounts never uploads the previous account's card.
 */
export async function reconcileCloud(userId: string): Promise<ReconcileResult> {
  const previous = syncUserId();
  const switching = !!previous && previous !== userId;
  const current = loadProfileBook();
  if (
    guardAccountSwitch({
      previousUserId: previous,
      nextUserId: userId,
      hasLocal: !!current,
      stashOk: !switching || !current || stashBookForUser(previous!, current),
    }) === "backup-failed"
  ) {
    return { book: current, status: "backup-failed" };
  }
  const supabase = createClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  const latest = loadProfileBook();
  if (switching && latest && (!current || !sameBook(current, latest)) && !stashBookForUser(previous!, latest)) {
    return { book: latest, status: "backup-failed" };
  }
  if (switching && !data) {
    const own = loadStashedBook(userId);
    // The previous account's book was stashed above. Leave the active slot empty
    // for a new account so it cannot pick up the previous account's profile.
    const saved = own ? storeProfileBook(own) : clearStoredProfile();
    if (!saved) return { book: latest, status: "backup-failed" };
    clearDirty();
    clearCloudSeen();
    rememberSyncUser(userId);
    if (own) return { book: own, status: "synced" };
    return { book: null, status: "empty-account" };
  }

  const local = switching ? null : latest;
  const dirty = switching ? false : isDirty();
  const cloud = data ? parseStoredBook(data.data) : null;
  const updatedAt = data && typeof data.updated_at === "string" ? data.updated_at : null;

  if (data && !cloud && !local) throw new Error("Unreadable cloud profile");

  if (!data || !cloud) {
    if (!data) clearCloudSeen();
    if (local) {
      const wrote = await writeCloud(userId, local, null, false);
      if (wrote === "conflict") {
        rememberSyncUser(userId);
        return { book: local, status: "conflict" };
      }
      clearDirty();
    }
    rememberSyncUser(userId);
    return { book: local, status: "synced" };
  }

  const choice = decideSync({
    hasCloud: true,
    dirty,
    same: !!local && sameBook(local, cloud),
    seenAt: cloudSeenAt(),
    cloudUpdatedAt: updatedAt,
  });

  if (choice === "upload" && local) {
    const wrote = await writeCloud(userId, local, updatedAt, false);
    if (wrote === "conflict") {
      rememberSyncUser(userId);
      return { book: local, status: "conflict" };
    }
    clearDirty();
    rememberSyncUser(userId);
    return { book: local, status: "synced" };
  }

  if (choice === "conflict" && local) {
    rememberSyncUser(userId);
    return { book: local, status: "conflict" };
  }

  if (local && !sameBook(local, cloud) && !saveBackupBook(local)) {
    return { book: local, status: "backup-failed" };
  }
  const saved = storeProfileBook(cloud);
  if (switching && !saved) return { book: latest, status: "backup-failed" };
  clearDirty();
  if (switching) clearCloudSeen();
  if (updatedAt) rememberCloudSeen(updatedAt);
  rememberSyncUser(userId);
  return { book: cloud, status: "synced" };
}

export async function upsertCloudBook(
  userId: string,
  book: ProfileBook,
  force = false
): Promise<"ok" | "conflict" | "backup-failed"> {
  const supabase = createClient();
  const seen = cloudSeenAt();
  if (force) {
    const { data, error } = await supabase
      .from(TABLE)
      .select("data")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    const cloud = data ? parseStoredBook(data.data) : null;
    if (cloud && !sameBook(book, cloud) && !saveBackupBook(cloud)) return "backup-failed";
    if (!data) return writeCloud(userId, book, null, false);
    return writeCloud(userId, book, seen, true);
  }
  return writeCloud(userId, book, seen, false);
}

export async function replaceWithCloud(userId: string): Promise<ProfileBook | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const cloud = parseStoredBook(data.data);
  if (!cloud) return null;
  const local = loadProfileBook();
  if (local && !sameBook(local, cloud) && !saveBackupBook(local)) {
    throw new Error("backup");
  }
  storeProfileBook(cloud);
  clearDirty();
  if (typeof data.updated_at === "string") rememberCloudSeen(data.updated_at);
  return cloud;
}

export async function deleteCloudBook(userId: string) {
  const supabase = createClient();
  const { error } = await supabase.from(TABLE).delete().eq("user_id", userId);
  if (error) throw error;
  clearCloudSeen();
}

/**
 * When this device has no unsent edits, take a newer cloud copy.
 * Returns the book that replaced the local one, or null when nothing changed.
 * Throws when the local copy would be replaced and a backup cannot be saved.
 */
export async function pullNewerCloud(userId: string): Promise<ProfileBook | null> {
  if (isDirty()) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data || typeof data.updated_at !== "string") return null;
  if (data.updated_at === cloudSeenAt()) return null;
  if (isDirty()) return null;

  const cloud = parseStoredBook(data.data);
  if (!cloud) return null;
  const local = loadProfileBook();
  if (local && sameBook(local, cloud)) {
    rememberCloudSeen(data.updated_at);
    return null;
  }
  if (isDirty()) return null;
  if (local && !saveBackupBook(local)) throw new Error("backup");
  storeProfileBook(cloud);
  clearDirty();
  rememberCloudSeen(data.updated_at);
  return cloud;
}
