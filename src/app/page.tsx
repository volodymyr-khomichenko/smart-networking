"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Contact,
  DEFAULT_TABS,
  Mode,
  Profile,
  profile as demoProfile,
} from "@/data/profile";
import {
  bookToFile,
  clearBackupBook,
  clearDirty,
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
  syncUserId,
} from "@/lib/storage";
import {
  blankProfile,
  createPersonalProfile,
  createProfile,
  matchingContacts,
  type ProfileDetails,
  qrQueue,
  rememberRecent,
  renameProfile,
  saveContact,
  setArchived,
} from "@/lib/profile-edits";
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
import AccountBar from "@/components/AccountBar";
import { CreateProfileForm, Welcome } from "@/components/Onboarding";

const MAX_FAVORITES = 5;
const EMPTY_PROFILE = blankProfile(DEFAULT_TABS);
const CLOUD_ENABLED = !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export default function Home() {
  const [book, setBook] = useState<ProfileBook | null>(null);
  const [demo, setDemo] = useState<Profile | null>(null);
  const [creating, setCreating] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<"loading" | "switching" | "ready" | "unavailable">("loading");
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
  const checkSessionRef = useRef<() => void>(() => {});
  const pulling = useRef(false);
  const conflictRef = useRef(false);

  const applyBook = (next: ProfileBook | null) => {
    bookRef.current = next;
    setBook(next);
  };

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
    const previousUserId = syncUserId();
    const switching = !!previousUserId && previousUserId !== userId;
    setLookupStatus(switching ? "switching" : "loading");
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
          setLookupStatus("unavailable");
          return;
        }
        cloudReady.current = true;
        syncedFor.current = userId;
        setLookupStatus("ready");
        if (result.status === "conflict") {
          conflictRef.current = true;
          if (result.book && bookRef.current === started) applyBook(result.book);
          setSyncStatus("conflict");
          return;
        }
        conflictRef.current = false;
        if (switching) {
          applyBook(result.book);
          pendingBook.current = null;
          closeLayers();
        } else if (bookRef.current && bookRef.current !== started) {
          storeProfileBook(bookRef.current);
          markDirty();
          pendingBook.current = bookRef.current;
          void pushCloud(bookRef.current);
          return;
        } else {
          applyBook(result.book);
        }
        setSyncStatus("synced");
      })
      .catch(() => {
        if (userIdRef.current !== userId) return;
        cloudReady.current = false;
        syncedFor.current = null;
        setSyncStatus("error");
        setLookupStatus("unavailable");
      })
      .finally(() => {
        reconcileInFlight.current = false;
        const nextUserId = userIdRef.current;
        if (nextUserId && nextUserId !== userId) runReconcileRef.current(nextUserId);
      });
  };
  runReconcileRef.current = runReconcile;

  const retrySync = () => {
    const userId = userIdRef.current;
    if (!userId) {
      if (lookupStatus === "unavailable") checkSessionRef.current();
      return;
    }
    if (!cloudReady.current) {
      runReconcileRef.current(userId);
      return;
    }
    if (conflictRef.current) return;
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
      applyBook(next);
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

    applyBook(loadProfileBook());
    setCanRestoreBackup(hasBackupBook());

    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      setLookupStatus("ready");
      return;
    }

    let disposed = false;
    let checkingSession = false;
    let authVersion = 0;
    const applyUser = (next: User | null) => {
      setUser(next);
      if (userIdRef.current !== (next?.id ?? null)) {
        syncEpoch.current += 1;
        cloudReady.current = false;
        syncedFor.current = null;
        conflictRef.current = false;
        pendingBook.current = null;
        cancelSyncTimer();
      }
      userIdRef.current = next?.id ?? null;
      if (next) runReconcileRef.current(next.id);
      else {
        setLookupStatus("ready");
        setSyncStatus("idle");
      }
    };

    const checkSession = async () => {
      if (disposed || checkingSession) return;
      checkingSession = true;
      const version = authVersion;
      setLookupStatus("loading");
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!disposed && version === authVersion) applyUser(data.session?.user ?? null);
      } catch {
        if (!disposed && version === authVersion) setLookupStatus("unavailable");
      } finally {
        checkingSession = false;
      }
    };
    checkSessionRef.current = checkSession;

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "TOKEN_REFRESHED") return;
      const version = ++authVersion;
      // Start reconciliation after Supabase's auth callback has returned.
      window.setTimeout(() => {
        if (!disposed && version === authVersion) applyUser(session?.user ?? null);
      }, 0);
    });
    void checkSession();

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
      disposed = true;
      sub.subscription.unsubscribe();
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onRetry);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const current = book?.profiles.find((slot) => slot.id === book.activeId) ?? book?.profiles[0];
  const profile = demo ?? current?.profile ?? EMPTY_PROFILE;

  const write = (next: ProfileBook): boolean => {
    applyBook(next);
    const saved = storeProfileBook(next);
    setSaveError(
      saved ? "" : "Couldn't save on this device. Changes may disappear if you reload."
    );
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

  const persist = (next: Profile): boolean => {
    if (demo) {
      setDemo((shown) => shown ? next : shown);
      return true;
    }
    if (!book || !current) return false;
    return write({
      ...book,
      profiles: book.profiles.map((slot) =>
        slot.id === current.id ? { ...slot, profile: next } : slot
      ),
    });
  };

  const switchProfile = (id: string) => {
    if (!book || id === current?.id) return;
    write({ ...book, activeId: id });
    closeLayers();
  };

  const commitDraft = (mode: "duplicate" | "empty") => {
    if (!book) return;
    const next = createProfile(book, draftName, profile, `p-${Date.now()}`, mode);
    if (!next) return;
    write(next);
    setDraftName("");
    setDrafting(false);
    setMenuOpen(false);
    closeLayers();
  };

  const commitRename = () => {
    if (!book || !renamingId) return;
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
    if (!book || !current) return;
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

  const exploreDemo = () => {
    closeLayers();
    setDemo(demoProfile);
  };

  const finishCreation = (details: ProfileDetails) => {
    if (lookupStatus !== "ready" || (userIdRef.current && !cloudReady.current)) {
      return "Wait for your profile check to finish, then try again.";
    }
    const next = createPersonalProfile(details, bookRef.current ?? loadProfileBook());
    if (!next) return "Enter your name.";
    if (!storeProfileBook(next)) return "Couldn't save your profile on this device. Try again.";
    setSaveError("");
    applyBook(next);
    scheduleCloudSave(next);
    setCreating(false);
    setDemo(null);
    closeLayers();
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
    if (book) downloadJson("smart-networking-profiles.json", bookToFile(book));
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
    if (!book || !saveBackupBook(book)) {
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
    const currentBook = bookRef.current;
    if (!userId || !currentBook) return;
    setSyncStatus("syncing");
    try {
      const result = await upsertCloudBook(userId, currentBook, true);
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
      if (next) applyBook(next);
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

  if (creating) {
    return <CreateProfileForm onCreate={finishCreation} onBack={() => setCreating(false)} />;
  }

  if (lookupStatus === "switching" || (!demo && !current)) {
    if (lookupStatus === "ready") {
      return (
        <Welcome onCreate={() => setCreating(true)} onExplore={exploreDemo}>
          {CLOUD_ENABLED && (
            <details className="mt-5 text-center" open={authError || undefined}>
              <summary className="cursor-pointer text-xs font-semibold text-ink-soft">
                {user ? "Cloud account" : "Already have a synced profile?"}
              </summary>
              <AccountBar user={user} authError={authError} onSignOut={handleSignOut} onDeleteCloud={handleDeleteCloud} />
            </details>
          )}
        </Welcome>
      );
    }
    return (
      <main className="mx-auto max-w-md px-4 py-12 text-center text-sm text-ink-soft">
        {lookupStatus === "loading" || lookupStatus === "switching" ? (
          <p role="status">Checking for your profile…</p>
        ) : (
          <>
            <p role="alert">Couldn't check for your saved profile. Check your connection and try again.</p>
            <button type="button" onClick={retrySync} className="mt-4 font-semibold text-lanyard underline">
              Try again
            </button>
          </>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-md px-4 pb-24 pt-6">
      {demo ? (
        <section aria-label="Demonstration profile" className="mb-4 rounded-xl border border-line bg-lanyard-soft px-4 py-3">
          <p className="font-display text-sm font-semibold text-ink">Demo profile</p>
          <p className="mt-1 text-xs text-ink-soft">Alex Morgan and these links are fictional examples.</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-lg bg-lanyard px-3 py-2 text-sm font-semibold text-white"
            >
              Create My Profile
            </button>
            <button
              type="button"
              onClick={() => {
                closeLayers();
                setDemo(null);
              }}
              className="text-sm font-semibold text-lanyard underline underline-offset-2"
            >
              {current ? "Back to my profile" : "Back to welcome"}
            </button>
          </div>
        </section>
      ) : book && current && (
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
      )}
      {!demo && saveError ? (
        <p className="mb-4 rounded-xl border border-red-500 px-3 py-2 text-center text-xs font-semibold text-red-500">
          {saveError}
        </p>
      ) : null}
      {!demo && user ? (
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
        onEdit={demo ? undefined : () => setEditing(true)}
        onAdd={!demo && profile.contacts.length > 0 ? () => setAdding(true) : undefined}
        onCopy={() => setCopying(true)}
        onSaveContact={() => setActive(saveContactCard())}
        onPhoto={demo ? undefined : (photo) => {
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

      {profile.contacts.length === 0 ? (
        <section className="mt-4 rounded-xl border border-line bg-card px-4 py-6 text-center">
          <h2 className="font-display text-lg font-semibold">No links yet</h2>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="mt-3 w-full rounded-xl bg-lanyard px-4 py-3 font-display text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
          >
            Add Your First Link
          </button>
        </section>
      ) : (
        <>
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
        </>
      )}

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
        {!demo && authError && !user ? (
          <span className="block mt-1">Couldn't sign in. Open Edit and try again.</span>
        ) : null}
        {!demo && user ? (
          <span className="block mt-1">
            {syncStatus === "conflict"
              ? "Sync needs a choice"
              : syncStatus === "error"
                ? "Not synced. Will retry when you're back online."
                : syncStatus === "syncing"
                  ? "Syncing…"
                  : "Synced"}
          </span>
        ) : !demo && book ? (
          <span className="block mt-1">Showing your local profile</span>
        ) : null}
      </footer>

      {!demo && !editing && !active && !adding && !editingCard && !copying && <InstallHint />}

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
          onEdit={demo ? undefined : () => {
            setCopying(false);
            setEditing(true);
          }}
        />
      )}

      {!demo && editing && (
        <Editor
          initial={profile}
          onSave={handleSave}
          onExploreDemo={exploreDemo}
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
