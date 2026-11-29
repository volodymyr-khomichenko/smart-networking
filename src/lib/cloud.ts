import { createClient } from "@/lib/supabase/client";
import { decideSync } from "@/lib/sync-decision";
import {
  BACKUP_KEY,
  bookToStored,
  clearCloudSeen,
  clearDirty,
  cloudSeenAt,
  isDirty,
  loadProfileBook,
  loadStashedBook,
  parseStoredBook,
  ProfileBook,
  rememberCloudSeen,
  rememberSyncUser,
  stashBookForUser,
  storeProfileBook,
  syncUserId,
} from "@/lib/storage";

const TABLE = "smart_networking_cards";

function sameBook(a: ProfileBook, b: ProfileBook) {
  return JSON.stringify(bookToStored(a)) === JSON.stringify(bookToStored(b));
}

function backupBook(book: ProfileBook) {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(bookToStored(book)));
  } catch {
    /* the chosen copy is still applied */
  }
}

async function upsertRow(userId: string, book: ProfileBook): Promise<string | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from(TABLE)
    .upsert(
      { user_id: userId, data: bookToStored(book) },
      { onConflict: "user_id" }
    )
    .select("updated_at")
    .single();
  if (error) throw error;
  const seen = typeof data?.updated_at === "string" ? data.updated_at : null;
  rememberCloudSeen(seen);
  return seen;
}

export type ReconcileResult = {
  book: ProfileBook | null;
  status: "synced" | "conflict" | "empty-account";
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
  if (switching) {
    const local = loadProfileBook();
    if (local) stashBookForUser(previous, local);
    clearDirty();
    clearCloudSeen();
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  if (switching && !data) {
    const own = loadStashedBook(userId);
    rememberSyncUser(userId);
    if (own) {
      storeProfileBook(own);
      clearDirty();
      return { book: own, status: "synced" };
    }
    return { book: null, status: "empty-account" };
  }

  const local = switching ? null : loadProfileBook();
  const dirty = switching ? false : isDirty();
  const cloud = data ? parseStoredBook(data.data) : null;
  const updatedAt = data && typeof data.updated_at === "string" ? data.updated_at : null;

  if (!data || !cloud) {
    if (local) {
      await upsertRow(userId, local);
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
    await upsertRow(userId, local);
    clearDirty();
    rememberSyncUser(userId);
    return { book: local, status: "synced" };
  }

  if (choice === "conflict" && local) {
    rememberSyncUser(userId);
    return { book: local, status: "conflict" };
  }

  if (local && !sameBook(local, cloud)) backupBook(local);
  storeProfileBook(cloud);
  clearDirty();
  if (updatedAt) rememberCloudSeen(updatedAt);
  rememberSyncUser(userId);
  return { book: cloud, status: "synced" };
}

export async function upsertCloudBook(
  userId: string,
  book: ProfileBook,
  force = false
): Promise<"ok" | "conflict"> {
  const supabase = createClient();
  if (!force) {
    const seen = cloudSeenAt();
    if (seen) {
      const { data, error } = await supabase
        .from(TABLE)
        .select("updated_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      if (data && typeof data.updated_at === "string" && data.updated_at !== seen) {
        return "conflict";
      }
    }
  } else {
    const { data, error } = await supabase
      .from(TABLE)
      .select("data")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    const cloud = data ? parseStoredBook(data.data) : null;
    if (cloud && !sameBook(book, cloud)) backupBook(cloud);
  }
  await upsertRow(userId, book);
  return "ok";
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
  if (local && !sameBook(local, cloud)) backupBook(local);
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
  if (local) backupBook(local);
  storeProfileBook(cloud);
  clearDirty();
  rememberCloudSeen(data.updated_at);
  return cloud;
}
