// ---------------------------------------------------------------------------
// Card storage.
// Without a login the card stays in this browser (localStorage).
// Sign-in is optional. When the visitor is signed in, the same ProfileBook
// is synced to their account. The install-dismissed flag is never synced.
// ---------------------------------------------------------------------------

import { DEFAULT_TABS, Profile, splitName } from "@/data/profile";
import { validateContactValue } from "@/lib/validate";

const KEY = "smart-networking-profile-v1";
export const BACKUP_KEY = "smart-networking-profile-backup-before-sync";
const DIRTY_KEY = "smart-networking-profile-dirty";
const CLOUD_SEEN_KEY = "smart-networking-cloud-seen-at";
const SYNC_USER_KEY = "smart-networking-sync-user";
const DEFAULT_ID = "default";

export interface SavedProfile {
  id: string;
  label: string;
  isDefault: boolean;
  profile: Profile;
}

export interface ProfileBook {
  activeId: string;
  profiles: SavedProfile[];
}

function normalize(profile: Profile): Profile {
  if (!Array.isArray(profile.tabs) || profile.tabs.length === 0) {
    profile.tabs = JSON.parse(JSON.stringify(DEFAULT_TABS));
  }
  if (typeof profile.firstName !== "string" || typeof profile.lastName !== "string") {
    const split = splitName(profile.name || "");
    if (typeof profile.firstName !== "string") profile.firstName = split.firstName;
    if (typeof profile.lastName !== "string") profile.lastName = split.lastName;
  }
  if (typeof profile.company !== "string") profile.company = "";
  if (typeof profile.photo !== "string" || !profile.photo.startsWith("data:image/")) {
    delete profile.photo;
  }
  const share = profile.share;
  if (
    !share ||
    !Array.isArray(share.fields) ||
    !Array.isArray(share.contactIds)
  ) {
    delete profile.share;
  }
  if (!Array.isArray(profile.contacts)) profile.contacts = [];
  if (!Array.isArray(profile.recentIds)) delete profile.recentIds;
  else profile.recentIds = profile.recentIds.filter((id) => typeof id === "string").slice(0, 5);
  return profile;
}

function freshBook(profile: Profile): ProfileBook {
  return {
    activeId: DEFAULT_ID,
    profiles: [
      { id: DEFAULT_ID, label: "Default", isDefault: true, profile },
    ],
  };
}

function asSlot(raw: unknown, fallbackDefault: boolean): SavedProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const slot = raw as Partial<SavedProfile>;
  if (!slot.profile || typeof slot.profile !== "object") return null;
  const id = typeof slot.id === "string" && slot.id.trim() ? slot.id : DEFAULT_ID;
  const label = typeof slot.label === "string" && slot.label.trim() ? slot.label.trim() : "Profile";
  return {
    id,
    label,
    isDefault: fallbackDefault || slot.isDefault === true || id === DEFAULT_ID,
    profile: normalize(slot.profile as Profile),
  };
}

export function bookToStored(book: ProfileBook) {
  return { version: 2 as const, activeId: book.activeId, profiles: book.profiles };
}

export function parseStoredBook(data: unknown): ProfileBook | null {
  if (!data || typeof data !== "object") return null;
  const stored = data as {
    version?: number;
    activeId?: string;
    profiles?: unknown;
    profile?: Profile;
  };

  if (stored.version === 2 && Array.isArray(stored.profiles)) {
    const profiles = stored.profiles
      .map((slot) => asSlot(slot, false))
      .filter((slot): slot is SavedProfile => slot !== null);
    if (profiles.length === 0) return null;
    const defaults = profiles.filter((slot) => slot.isDefault);
    const defaultSlot = defaults[0] ?? profiles[0];
    const previousDefaultId = defaultSlot.id;
    defaultSlot.isDefault = true;
    defaultSlot.id = DEFAULT_ID;
    for (const slot of profiles) {
      if (slot !== defaultSlot) slot.isDefault = false;
    }
    const wanted = stored.activeId === previousDefaultId ? DEFAULT_ID : stored.activeId;
    const activeId = profiles.some((slot) => slot.id === wanted) ? wanted! : DEFAULT_ID;
    return { activeId, profiles };
  }

  if (stored.profile) {
    return freshBook(normalize(stored.profile));
  }
  return null;
}

export function loadProfileBook(): ProfileBook | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return parseStoredBook(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function storeProfileBook(book: ProfileBook): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(bookToStored(book)));
    return true;
  } catch {
    return false;
  }
}

export function markDirty(): void {
  try {
    localStorage.setItem(DIRTY_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearDirty(): void {
  try {
    localStorage.removeItem(DIRTY_KEY);
  } catch {
    /* ignore */
  }
}

export function isDirty(): boolean {
  try {
    return localStorage.getItem(DIRTY_KEY) === "1";
  } catch {
    return false;
  }
}

export function cloudSeenAt(): string | null {
  try {
    return localStorage.getItem(CLOUD_SEEN_KEY);
  } catch {
    return null;
  }
}

export function rememberCloudSeen(at: string | null): void {
  try {
    if (at) localStorage.setItem(CLOUD_SEEN_KEY, at);
  } catch {
    /* ignore */
  }
}

export function clearCloudSeen(): void {
  try {
    localStorage.removeItem(CLOUD_SEEN_KEY);
  } catch {
    /* ignore */
  }
}

export function syncUserId(): string | null {
  try {
    return localStorage.getItem(SYNC_USER_KEY);
  } catch {
    return null;
  }
}

export function rememberSyncUser(userId: string): void {
  try {
    localStorage.setItem(SYNC_USER_KEY, userId);
  } catch {
    /* ignore */
  }
}

function userBookKey(userId: string): string {
  return `smart-networking-book-user-${userId}`;
}

export function stashBookForUser(userId: string, book: ProfileBook): boolean {
  try {
    localStorage.setItem(userBookKey(userId), JSON.stringify(bookToStored(book)));
    return true;
  } catch {
    return false;
  }
}

export function loadStashedBook(userId: string): ProfileBook | null {
  try {
    const raw = localStorage.getItem(userBookKey(userId));
    if (!raw) return null;
    return parseStoredBook(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function hasBackupBook(): boolean {
  try {
    return localStorage.getItem(BACKUP_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadBackupBook(): ProfileBook | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    return parseStoredBook(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function clearBackupBook(): void {
  try {
    localStorage.removeItem(BACKUP_KEY);
  } catch {
    /* ignore */
  }
}

export function saveBackupBook(book: ProfileBook): boolean {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(bookToStored(book)));
    return true;
  } catch {
    return false;
  }
}

export function loadStoredProfile(): Profile | null {
  return loadProfileBook()?.profiles.find((slot) => slot.id === loadProfileBook()?.activeId)?.profile ?? null;
}

export function storeProfile(profile: Profile): void {
  const book = loadProfileBook() ?? freshBook(profile);
  const active = book.profiles.find((slot) => slot.id === book.activeId) ?? book.profiles[0];
  active.profile = profile;
  storeProfileBook(book);
}

export function clearStoredProfile(): boolean {
  try {
    localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

export function profileToFile(profile: Profile): string {
  return JSON.stringify({ version: 1, profile }, null, 2);
}

export function bookToFile(book: ProfileBook): string {
  return JSON.stringify(bookToStored(book), null, 2);
}

function scrubProfile(profile: Profile): { profile: Profile; error: string | null } {
  const contacts = [];
  for (const contact of profile.contacts) {
    if (contact.type === "vcard") {
      contacts.push(contact);
      continue;
    }
    if (!contact.value.trim()) {
      return {
        profile,
        error: `${contact.label || "A card"} is missing its link.`,
      };
    }
    const checked = validateContactValue(contact.type, contact.value);
    if (checked.error) {
      return { profile, error: `${contact.label || "A card"}: ${checked.error}` };
    }
    contacts.push({ ...contact, value: checked.value });
  }
  return { profile: { ...profile, contacts }, error: null };
}

export type ImportParse =
  | { ok: true; kind: "profile"; profile: Profile }
  | { ok: true; kind: "book"; book: ProfileBook }
  | { ok: false; error: string };

/** Accepts a version-2 book, a version-1 card, or a bare profile. */
export function parseImport(raw: string): ImportParse {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "That file is not a Smart Networking card." };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, error: "That file is not a Smart Networking card." };
  }
  const record = data as { version?: number; profiles?: unknown };

  if (record.version === 2 && Array.isArray(record.profiles)) {
    const book = parseStoredBook(data);
    if (!book) return { ok: false, error: "That file is not a full profile backup." };
    const profiles = [];
    for (const slot of book.profiles) {
      const scrubbed = scrubProfile(slot.profile);
      if (scrubbed.error) return { ok: false, error: scrubbed.error };
      profiles.push({ ...slot, profile: scrubbed.profile });
    }
    return { ok: true, kind: "book", book: { ...book, profiles } };
  }

  const profile = parseImportedProfile(raw);
  if (!profile) return { ok: false, error: "That file is not a Smart Networking card." };
  const scrubbed = scrubProfile(profile);
  if (scrubbed.error) return { ok: false, error: scrubbed.error };
  return { ok: true, kind: "profile", profile: scrubbed.profile };
}

/** Accepts the export file, or a bare profile object. Returns null if the shape is wrong. */
export function parseImportedProfile(raw: string): Profile | null {
  try {
    const data = JSON.parse(raw);
    const profile = (data && data.profile) || data;
    if (!profile || typeof profile !== "object") return null;
    if (typeof profile.name !== "string" || !Array.isArray(profile.contacts)) return null;
    return normalize(profile as Profile);
  } catch {
    return null;
  }
}
