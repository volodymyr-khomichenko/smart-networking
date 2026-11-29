"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Contact,
  Mode,
  Profile,
  profile as demoProfile,
} from "@/data/profile";
import {
  bookToFile,
  clearBackupBook,
  clearDirty,
  clearStoredProfile,
  hasBackupBook,
  isDirty,
  loadBackupBook,
  loadProfileBook,
  markDirty,
  parseImport,
  ProfileBook,
  profileToFile,
  saveBackupBook,
  storeProfileBook,
} from "@/lib/storage";
import { createProfile, matchingContacts, qrQueue, rememberRecent, renameProfile, saveContact, setArchived } from "@/lib/profile-edits";
import {
  deleteCloudBook,
  pullNewerCloud,
  reconcileCloud,
  replaceWithCloud,
  upsertCloudBook,
} from "@/lib/cloud";
import { createClient } from "@/lib/supabase/client";
import { saveContactCard } from "@/lib/card";
import ProfileCard from "@/components/ProfileCard";
import PinnedBar from "@/components/PinnedBar";
import ModeSwitcher from "@/components/ModeSwitcher";
import ContactCard from "@/components/ContactCard";
import ArchivedSection from "@/components/ArchivedSection";
import QRModal from "@/components/QRModal";
import Editor from "@/components/Editor";
import InstallHint from "@/components/InstallHint";
import QuickAdd from "@/components/QuickAdd";
import CopySheet from "@/components/CopySheet";

const MAX_FAVORITES = 5;
const PHOTO_SHARE_READY = "smart-networking-photo-share-ready";

function includePhotoInSavedShare(book: ProfileBook): ProfileBook {
  try {
    if (localStorage.getItem(PHOTO_SHARE_READY) === "1") return book;
    localStorage.setItem(PHOTO_SHARE_READY, "1");
  } catch {
    return book;
  }
  let changed = false;
  const profiles = book.profiles.map((slot) => {
    const share = slot.profile.share;
    if (!slot.profile.photo || !share || share.fields.includes("photo")) return slot;
    changed = true;
    return {
      ...slot,
      profile: {
        ...slot.profile,
        share: { ...share, fields: [...share.fields, "photo" as const] },
      },
    };
  });
  return changed ? { ...book, profiles } : book;
}

function demoBook(): ProfileBook {
  return {
    activeId: "default",
    profiles: [
      {
        id: "default",
        label: "Default",
        isDefault: true,
        profile: demoProfile,
      },
    ],
  };
}

export default function Home() {
  const [book, setBook] = useState<ProfileBook>(demoBook);
  const [isCustom, setIsCustom] = useState(false);
  const [mode, setMode] = useState<Mode["id"]>("all");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Contact | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingCard, setEditingCard] = useState<Contact | null>(null);
  const [copying, setCopying] = useState(false);
  const [importError, setImportError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "synced" | "error" | "conflict">("idle");
  const [saveError, setSaveError] = useState("");
  const [canRestoreBackup, setCanRestoreBackup] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef(book);
  bookRef.current = book;
  const userIdRef = useRef<string | null>(null);
  const cloudReady = useRef(false);
  const syncTimer = useRef<number | null>(null);
  const pendingBook = useRef<ProfileBook | null>(null);
  const reconcileInFlight = useRef(false);
  const syncedFor = useRef<string | null>(null);
  const syncEpoch = useRef(0);
  const runReconcileRef = useRef<(userId: string) => void>(() => {});
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const retryRef = useRef<() => void>(() => {});
  const pullRef = useRef<() => Promise<void>>(async () => {});
  const pulling = useRef(false);
  const conflictRef = useRef(false);

  const cancelSyncTimer = () => {
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = null;
  };

  const pushCloud = async (next: ProfileBook) => {
    const userId = userIdRef.current;
    const epoch = syncEpoch.current;
    if (!userId || !cloudReady.current || conflictRef.current) return;
    setSyncStatus("syncing");
    try {
      const result = await upsertCloudBook(userId, next);
      if (syncEpoch.current !== epoch || userIdRef.current !== userId) return;
      if (result === "conflict") {
        conflictRef.current = true;
        setSyncStatus("conflict");
        setCanRestoreBackup(hasBackupBook());
        return;
      }
      conflictRef.current = false;
      if (pendingBook.current === next) pendingBook.current = null;
      if (!pendingBook.current) clearDirty();
      setSyncStatus(pendingBook.current ? "syncing" : "synced");
    } catch {
      if (syncEpoch.current === epoch) setSyncStatus("error");
    }
  };

  const flushCloudSave = async () => {
    cancelSyncTimer();
    const next = pendingBook.current ?? (isDirty() ? loadProfileBook() : null);
    if (!next) return;
    await pushCloud(next);
  };
  flushRef.current = flushCloudSave;

  const scheduleCloudSave = (next: ProfileBook) => {
    pendingBook.current = next;
    markDirty();
    if (!userIdRef.current) return;
    if (!cloudReady.current) {
      setSyncStatus("error");
      return;
    }
    cancelSyncTimer();
    setSyncStatus("syncing");
    syncTimer.current = window.setTimeout(() => {
      syncTimer.current = null;
      void pushCloud(next);
    }, 1000);
  };

  const runReconcile = (userId: string) => {
    if (reconcileInFlight.current) return;
    if (cloudReady.current && syncedFor.current === userId) return;
    reconcileInFlight.current = true;
    cloudReady.current = false;
    cancelSyncTimer();
    const started = bookRef.current;
    setSyncStatus("syncing");
    reconcileCloud(userId)
      .then((result) => {
        if (userIdRef.current !== userId) return;
        setCanRestoreBackup(hasBackupBook());
        if (result.status === "backup-failed") {
          cloudReady.current = false;
          syncedFor.current = null;
          setSyncStatus("error");
          setSaveError("Couldn't save a backup, so nothing was replaced.");
          return;
        }
        cloudReady.current = true;
        syncedFor.current = userId;
        if (result.status === "conflict") {
          conflictRef.current = true;
          if (result.book && bookRef.current === started) setBook(result.book);
          setSyncStatus("conflict");
          return;
        }
        conflictRef.current = false;
        if (result.status === "empty-account") {
          const fresh = demoBook();
          setBook(fresh);
          storeProfileBook(fresh);
          clearDirty();
          pendingBook.current = null;
          setIsCustom(false);
          setSyncStatus("synced");
          return;
        }
        if (bookRef.current !== started) {
          storeProfileBook(bookRef.current);
          markDirty();
          pendingBook.current = bookRef.current;
          void pushCloud(bookRef.current);
          return;
        }
        if (result.book) {
          setBook(result.book);
          setIsCustom(true);
        }
        setSyncStatus("synced");
      })
      .catch(() => {
        if (userIdRef.current !== userId) return;
        cloudReady.current = false;
        syncedFor.current = null;
        setSyncStatus("error");
      })
      .finally(() => {
        reconcileInFlight.current = false;
      });
  };
  runReconcileRef.current = runReconcile;

  const retrySync = () => {
    const userId = userIdRef.current;
    if (!userId || conflictRef.current) return;
    if (!cloudReady.current) {
      runReconcileRef.current(userId);
      return;
    }
    const next = pendingBook.current ?? (isDirty() ? loadProfileBook() : null);
    if (next) {
      pendingBook.current = next;
      void pushCloud(next);
    }
  };
  retryRef.current = retrySync;

  const pullNewer = async () => {
    const userId = userIdRef.current;
    if (!userId || !cloudReady.current || reconcileInFlight.current || pulling.current) return;
    if (conflictRef.current || isDirty() || pendingBook.current) return;
    pulling.current = true;
    const started = bookRef.current;
    try {
      const next = await pullNewerCloud(userId);
      if (!next || userIdRef.current !== userId) return;
      if (bookRef.current !== started || isDirty() || pendingBook.current) return;
      setBook(next);
      setIsCustom(true);
      setCanRestoreBackup(hasBackupBook());
      setSyncStatus("synced");
    } catch (error) {
      if (error instanceof Error && error.message === "backup") {
        setSaveError("Couldn't save a backup, so the cloud copy was not applied.");
        setSyncStatus("conflict");
        return;
      }
      /* the copy already on this device stays */
    } finally {
      pulling.current = false;
    }
  };
  pullRef.current = pullNewer;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth_error") === "1") {
      setAuthError(true);
      params.delete("auth_error");
      const rest = params.toString();
      window.history.replaceState({}, "", rest ? `/?${rest}` : "/");
    }

    const stored = loadProfileBook();
    if (stored) {
      const ready = includePhotoInSavedShare(stored);
      if (ready !== stored) {
        storeProfileBook(ready);
        markDirty();
      }
      setBook(ready);
      setIsCustom(true);
    }
    setCanRestoreBackup(hasBackupBook());

    let supabase: ReturnType<typeof createClient> | null = null;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    const applyUser = (next: User | null) => {
      setUser(next);
      userIdRef.current = next?.id ?? null;
      if (!next) {
        cloudReady.current = false;
        syncedFor.current = null;
        cancelSyncTimer();
        setSyncStatus("idle");
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.user ?? null;
      applyUser(next);
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && next) {
        runReconcileRef.current(next.id);
      }
    });

    const onPageHide = () => {
      void flushRef.current();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flushRef.current();
      else void pullRef.current();
    };
    const onRetry = () => {
      retryRef.current();
      void pullRef.current();
    };
    const onFocus = () => {
      retryRef.current();
      void pullRef.current();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onRetry);
    window.addEventListener("focus", onFocus);

    return () => {
      sub.subscription.unsubscribe();
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onRetry);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const current =
    book.profiles.find((slot) => slot.id === book.activeId) ?? book.profiles[0];
  const profile = current.profile;

  const write = (next: ProfileBook): boolean => {
    setBook(next);
    const saved = storeProfileBook(next);
    setSaveError(
      saved ? "" : "Couldn't save on this device. Changes may disappear if you reload."
    );
    setIsCustom(true);
    if (saved) scheduleCloudSave(next);
    return saved;
  };

  const closeLayers = () => {
    setActive(null);
    setEditing(false);
    setAdding(false);
    setEditingCard(null);
    setCopying(false);
    setMode("all");
    setQuery("");
  };

  const tabList: Mode[] = useMemo(
    () => [
      { id: "all", label: "All" },
      ...profile.tabs.map((t) => ({ id: t.id, label: t.label })),
    ],
    [profile.tabs]
  );

  const visibleContacts = useMemo(
    () => matchingContacts(profile.contacts, mode, query),
    [profile.contacts, mode, query]
  );

  const archivedContacts = useMemo(
    () => profile.contacts.filter((c) => c.archived),
    [profile.contacts]
  );

  const recent = useMemo(() => {
    const ids = profile.recentIds ?? [];
    return ids
      .map((id) => profile.contacts.find((contact) => contact.id === id && !contact.archived))
      .filter((contact): contact is Contact => !!contact)
      .slice(0, 5);
  }, [profile.contacts, profile.recentIds]);

  const pinned = useMemo(
    () =>
      profile.contacts
        .filter((c) => c.favorite && !c.archived)
        .slice(0, MAX_FAVORITES),
    [profile.contacts]
  );

  const persist = (next: Profile) =>
    write({
      ...book,
      profiles: book.profiles.map((slot) =>
        slot.id === current.id ? { ...slot, profile: next } : slot
      ),
    });

  const switchProfile = (id: string) => {
    if (id === current.id) return;
    write({ ...book, activeId: id });
    closeLayers();
  };

  const commitDraft = (mode: "duplicate" | "empty") => {
    const source = profile;
    const next = createProfile(book, draftName, source, `p-${Date.now()}`, mode);
    if (!next) return;
    write(next);
    setDraftName("");
    setDrafting(false);
    setMenuOpen(false);
    closeLayers();
  };

  const commitRename = () => {
    if (!renamingId) return;
    const next = renameProfile(book, renamingId, renameValue);
    if (!next) return;
    write(next);
    setRenamingId(null);
    setRenameValue("");
  };

  const markUsed = (contact: Contact) => {
    const recentIds = rememberRecent(profile.recentIds, contact.id);
    if (recentIds.join() === (profile.recentIds ?? []).join()) return;
    persist({ ...profile, recentIds });
  };

  const showContact = (contact: Contact) => {
    setActive(contact);
    markUsed(contact);
  };

  const deleteProfile = (id: string) => {
    const slot = book.profiles.find((item) => item.id === id);
    if (!slot || slot.isDefault) return;
    if (!window.confirm("Delete this profile? The default profile stays.")) return;
    const profiles = book.profiles.filter((item) => item.id !== id);
    write({
      activeId: current.id === id ? "default" : current.id,
      profiles,
    });
    setMenuOpen(false);
    setDrafting(false);
    closeLayers();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
        setDrafting(false);
        setDraftName("");
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const patchContact = (id: string, patch: Partial<Contact>) =>
    persist({
      ...profile,
      contacts: profile.contacts.map((c) =>
        c.id === id ? { ...c, ...patch } : c
      ),
    });

  const handleToggleFavorite = (contact: Contact) => {
    const count = profile.contacts.filter(
      (c) => c.favorite && !c.archived
    ).length;
    if (!contact.favorite && count >= MAX_FAVORITES) return;
    patchContact(contact.id, { favorite: !contact.favorite });
  };

  const handleArchive = (contact: Contact) =>
    persist(setArchived(profile, contact.id, true));

  const handleRestore = (contact: Contact) =>
    persist(setArchived(profile, contact.id, false));

  const handleQuickSubmit = (contact: Contact) => {
    persist(saveContact(profile, contact, editingCard !== null));
    if (editingCard) setEditingCard(null);
    else setMode("all");
  };

  const handleSave = (next: Profile) => {
    const saved = persist(next);
    if (saved) setEditing(false);
    return saved;
  };

  const handleReset = () => {
    const demo = JSON.parse(JSON.stringify(demoProfile)) as Profile;
    const onlyDefault = book.profiles.length === 1 && current.isDefault;
    if (onlyDefault) {
      if (userIdRef.current) {
        const ok = window.confirm(
          "Reset to the demo profile? This also resets the synced copy on all your devices."
        );
        if (!ok) return;
        const resetBook = demoBook();
        setBook(resetBook);
        const saved = storeProfileBook(resetBook);
        setSaveError(
          saved ? "" : "Couldn't save on this device. Changes may disappear if you reload."
        );
        setIsCustom(false);
        if (saved) scheduleCloudSave(resetBook);
        void flushRef.current();
      } else {
        clearStoredProfile();
        clearDirty();
        setBook(demoBook());
        setIsCustom(false);
      }
    } else {
      write({
        ...book,
        profiles: book.profiles.map((slot) =>
          slot.id === current.id ? { ...slot, profile: demo } : slot
        ),
      });
    }
    setEditing(false);
    setMode("all");
    setQuery("");
  };

  const handleSignOut = async () => {
    await flushRef.current();
    cancelSyncTimer();
    cloudReady.current = false;
    syncedFor.current = null;
    const supabase = createClient();
    await supabase.auth.signOut();
  };

  const handleDeleteCloud = async () => {
    const userId = userIdRef.current;
    if (!userId) return;
    syncEpoch.current += 1;
    cancelSyncTimer();
    pendingBook.current = null;
    cloudReady.current = false;
    syncedFor.current = null;
    await deleteCloudBook(userId);
    setSyncStatus("idle");
    const supabase = createClient();
    await supabase.auth.signOut();
  };

  const handleRestoreBackup = () => {
    const backup = loadBackupBook();
    if (!backup) return;
    clearBackupBook();
    setCanRestoreBackup(false);
    write(backup);
    setEditing(false);
  };

  const downloadJson = (filename: string, contents: string) => {
    const blob = new Blob([contents], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    downloadJson("smart-networking-card.json", profileToFile(profile));
  };

  const handleExportAll = () => {
    downloadJson("smart-networking-profiles.json", bookToFile(book));
  };

  const importParsed = async (file: File, expected: "profile" | "book") => {
    const parsed = parseImport(await file.text());
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    if (parsed.kind !== expected) {
      setImportError(
        expected === "profile"
          ? "This file contains every profile. Use Import all profiles."
          : "This file is one profile. Use Import card."
      );
      return;
    }
    if (!saveBackupBook(book)) {
      setImportError("Couldn't save a backup, so nothing was imported.");
      return;
    }
    setCanRestoreBackup(true);
    setImportError("");
    if (parsed.kind === "profile") persist(parsed.profile);
    else write(parsed.book);
  };

  const handleImport = (file: File) => {
    void importParsed(file, "profile");
  };

  const handleImportAll = (file: File) => {
    void importParsed(file, "book");
  };

  const keepThisDevice = async () => {
    const userId = userIdRef.current;
    if (!userId) return;
    setSyncStatus("syncing");
    try {
      const result = await upsertCloudBook(userId, bookRef.current, true);
      if (result === "backup-failed") {
        conflictRef.current = true;
        setSaveError("Couldn't save a backup, so the cloud copy was not replaced.");
        setSyncStatus("conflict");
        return;
      }
      if (result !== "ok") {
        conflictRef.current = true;
        setSyncStatus("conflict");
        return;
      }
      conflictRef.current = false;
      pendingBook.current = null;
      clearDirty();
      setCanRestoreBackup(hasBackupBook());
      setSyncStatus("synced");
    } catch {
      setSyncStatus("error");
    }
  };

  const useCloudCopy = async () => {
    const userId = userIdRef.current;
    if (!userId) return;
    setSyncStatus("syncing");
    try {
      const next = await replaceWithCloud(userId);
      conflictRef.current = false;
      pendingBook.current = null;
      if (next) {
        setBook(next);
        setIsCustom(true);
      }
      setCanRestoreBackup(hasBackupBook());
      setSyncStatus("synced");
    } catch (error) {
      if (error instanceof Error && error.message === "backup") {
        setSaveError("Couldn't save a backup, so the cloud copy was not applied.");
        setSyncStatus("conflict");
        return;
      }
      setSyncStatus("error");
    }
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-md px-4 pb-24 pt-6">
      <div ref={menuRef} className="relative mb-4">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={menuOpen}
          aria-label="Profile"
          onClick={() => {
            setMenuOpen((open) => !open);
            setDrafting(false);
            setDraftName("");
          }}
          className="flex w-full items-center justify-between rounded-xl border border-line bg-card px-3 py-2.5 text-left font-display text-sm font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
        >
          <span className="min-w-0 truncate">{current.label}</span>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-soft">
            <path d="M7 10l5 5 5-5H7z" />
          </svg>
        </button>
        {menuOpen && (
          <div
            role="listbox"
            aria-label="Profiles"
            className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-line bg-card shadow-[0_10px_30px_rgba(20,22,26,0.08)]"
          >
            {book.profiles.map((slot) => (
              <div key={slot.id} className="flex items-center border-b border-line last:border-b-0">
                {renamingId === slot.id ? (
                  <input
                    autoFocus
                    aria-label={`Rename ${slot.label}`}
                    value={renameValue}
                    onChange={(event) => setRenameValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        commitRename();
                      } else if (event.key === "Escape") {
                        setRenamingId(null);
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm font-semibold text-ink outline-none"
                  />
                ) : (
                <button
                  type="button"
                  role="option"
                  aria-selected={slot.id === current.id}
                  onClick={() => {
                    switchProfile(slot.id);
                    setMenuOpen(false);
                    setDrafting(false);
                    setRenamingId(null);
                  }}
                  className={`min-w-0 flex-1 px-3 py-2.5 text-left text-sm font-semibold ${
                    slot.id === current.id ? "text-lanyard" : "text-ink"
                  }`}
                >
                  {slot.label}
                </button>
                )}
                <button
                  type="button"
                  aria-label={`Rename ${slot.label}`}
                  onClick={() => {
                    setRenamingId(slot.id);
                    setRenameValue(slot.label);
                    setDrafting(false);
                  }}
                  className="shrink-0 px-2 text-xs font-semibold text-ink-soft underline decoration-line underline-offset-2 hover:text-lanyard"
                >
                  Rename
                </button>
                {!slot.isDefault && (
                  <button
                    type="button"
                    aria-label={`Delete ${slot.label}`}
                    onClick={() => deleteProfile(slot.id)}
                    className="shrink-0 px-3 text-xs font-semibold text-ink-soft underline decoration-line underline-offset-2 hover:text-lanyard"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
            {drafting ? (
              <div className="border-t border-line p-3">
                <input
                  autoFocus
                  aria-label="New profile name"
                  value={draftName}
                  placeholder="Profile name"
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setDrafting(false);
                      setDraftName("");
                    }
                  }}
                  className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-soft"
                />
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => commitDraft("empty")}
                    className="flex-1 rounded-lg border border-line px-2 py-2 text-xs font-semibold text-ink"
                  >
                    Empty profile
                  </button>
                  <button
                    type="button"
                    onClick={() => commitDraft("duplicate")}
                    className="flex-1 rounded-lg bg-ink px-2 py-2 text-xs font-semibold text-white"
                  >
                    Duplicate this profile
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDrafting(true);
                  setDraftName("");
                }}
                className="w-full border-t border-line px-3 py-2.5 text-left text-sm font-semibold text-lanyard"
              >
                Create new profile
              </button>
            )}
          </div>
        )}
      </div>
      {saveError ? (
        <p className="mb-4 rounded-xl border border-red-500 px-3 py-2 text-center text-xs font-semibold text-red-500">
          {saveError}
        </p>
      ) : null}
      {user ? (
        <div
          className={`mb-4 rounded-xl border px-3 py-2 text-center text-xs font-semibold ${
            syncStatus === "error" || syncStatus === "conflict"
              ? "border-red-500 text-red-500"
              : "border-line text-ink-soft"
          }`}
        >
          {syncStatus === "conflict"
            ? "This device and the cloud both changed. Choose which copy to keep."
            : syncStatus === "error"
              ? "Not synced. Will retry when you're back online."
              : syncStatus === "syncing"
                ? "Syncing…"
                : "Synced"}
          {syncStatus === "conflict" ? (
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => void keepThisDevice()}
                className="flex-1 rounded-lg bg-ink px-2 py-2 text-white"
              >
                Keep this device
              </button>
              <button
                type="button"
                onClick={() => void useCloudCopy()}
                className="flex-1 rounded-lg border border-line px-2 py-2 text-ink"
              >
                Use cloud copy
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <ProfileCard
        profile={profile}
        onEdit={() => setEditing(true)}
        onAdd={() => setAdding(true)}
        onCopy={() => setCopying(true)}
        onSaveContact={() => setActive(saveContactCard())}
        onPhoto={(photo) => {
          const share = profile.share;
          persist({
            ...profile,
            photo,
            share:
              share && !share.fields.includes("photo")
                ? { ...share, fields: [...share.fields, "photo"] }
                : share,
          });
        }}
      />

      <PinnedBar contacts={pinned} onSelect={showContact} />

      {recent.length > 0 ? (
        <div className="mt-4">
          <p className="text-center text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            Recent
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {recent.map((contact) => (
              <button
                key={contact.id}
                type="button"
                onClick={() => showContact(contact)}
                className="rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold text-ink"
              >
                {contact.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <ModeSwitcher modes={tabList} active={mode} onChange={setMode} />

      <label className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a link"
          aria-label="Find a link"
          className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="shrink-0 text-xs font-semibold text-ink-soft"
          >
            Clear
          </button>
        ) : null}
      </label>

      <h2 className="mt-6 mb-3 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
        Tap a card to show its QR code
      </h2>

      <div className="space-y-3">
        {visibleContacts.map((contact) => (
          <ContactCard
            key={contact.id}
            contact={contact}
            onSelect={showContact}
            onToggleFavorite={handleToggleFavorite}
            onArchive={handleArchive}
            onEdit={setEditingCard}
            onUsed={markUsed}
          />
        ))}
        {query.trim() && visibleContacts.length === 0 && (
          <p className="rounded-xl border border-line bg-card px-4 py-6 text-center text-sm text-ink-soft">
            No links match.
          </p>
        )}
      </div>

      <ArchivedSection
        contacts={archivedContacts}
        onRestore={handleRestore}
      />

      <footer className="mt-10 text-center text-xs text-ink-soft">
        Smart Networking — one page, all your links
        <span className="block mt-1">
          © {new Date().getFullYear()} Created by{" "}
          <a
            href="https://khomichenko.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-line underline-offset-2 hover:text-lanyard"
          >
            Volodymyr Khomichenko
          </a>
        </span>
        <span className="block mt-1">
          <a
            href="https://khomichenko.com/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-line underline-offset-2 hover:text-lanyard"
          >
            Privacy
          </a>
        </span>
        {authError && !user ? (
          <span className="block mt-1">Couldn't sign in. Open Edit and try again.</span>
        ) : null}
        {user ? (
          <span className="block mt-1">
            {syncStatus === "conflict"
              ? "Sync needs a choice"
              : syncStatus === "error"
                ? "Not synced. Will retry when you're back online."
                : syncStatus === "syncing"
                  ? "Syncing…"
                  : "Synced"}
          </span>
        ) : isCustom ? (
          <span className="block mt-1">Showing your local profile</span>
        ) : null}
      </footer>

      {!editing && !active && !adding && !editingCard && !copying && <InstallHint />}

      <QuickAdd
        open={adding || editingCard !== null}
        editContact={editingCard}
        tabs={profile.tabs}
        onSubmit={handleQuickSubmit}
        onClose={() => {
          setAdding(false);
          setEditingCard(null);
        }}
      />

      {copying && (
        <CopySheet
          profile={profile}
          onClose={() => setCopying(false)}
          onEdit={() => {
            setCopying(false);
            setEditing(true);
          }}
        />
      )}

      {editing && (
        <Editor
          initial={profile}
          isCustom={isCustom}
          onSave={handleSave}
          onReset={handleReset}
          onClose={() => setEditing(false)}
          onExport={handleExport}
          onExportAll={handleExportAll}
          onImport={handleImport}
          onImportAll={handleImportAll}
          importError={importError}
          canRestoreBackup={canRestoreBackup}
          onRestoreBackup={handleRestoreBackup}
          user={user}
          authError={authError}
          onSignOut={handleSignOut}
          onDeleteCloud={handleDeleteCloud}
        />
      )}

      {active && (
        <QRModal
          contact={active}
          profile={profile}
          queue={qrQueue(profile.contacts, active.id)}
          onClose={() => setActive(null)}
          onUpdate={persist}
          onSwitch={showContact}
          onUsed={() => markUsed(active)}
        />
      )}
    </main>
  );
}
