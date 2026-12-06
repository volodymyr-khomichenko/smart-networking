"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  recentContacts,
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
  const [qr, setQr] = useState<{ contact: Contact; start: Contact } | null>(null);
  const active = qr?.contact ?? null;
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
  const searchRef = useRef<HTMLInputElement>(null);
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
    setQr(null);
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

  const pinned = useMemo(
    () =>
      profile.contacts
        .filter((c) => c.favorite && !c.archived)
        .slice(0, MAX_FAVORITES),
    [profile.contacts]
  );
  const recent = useMemo(() => recentContacts(profile, pinned), [profile, pinned]);
  const searching = query.trim().length > 0;
  const clearSearch = () => {
    setQuery("");
    searchRef.current?.focus();
  };

  const closeQuickAdd = useCallback(() => {
    setAdding(false);
    setEditingCard(null);
  }, []);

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
    const remember = (target: Profile) => {
      if (!target.contacts.some((item) => item.id === contact.id && item.value === contact.value && !item.archived)) {
        return target;
      }
      const recentIds = rememberRecent(target.recentIds, contact.id);
      return recentIds.join() === (target.recentIds ?? []).join() ? target : { ...target, recentIds };
    };
    if (demo) {
      setDemo((shown) => shown && remember(shown));
      return;
    }
    const latest = bookRef.current;
    if (!latest || userIdRef.current !== (user?.id ?? null)) return;
    const slot = latest.profiles.find((item) => item.id === current?.id);
    if (!slot) return;
    const updated = remember(slot.profile);
    if (updated === slot.profile) return;
    write({
      ...latest,
      profiles: latest.profiles.map((item) => item.id === slot.id ? { ...item, profile: updated } : item),
    });
  };

  const showContact = (contact: Contact) => {
    setQr({ contact, start: contact });
    markUsed(contact);
  };

  const switchQrContact = (contact: Contact) => {
    setQr((shown) => shown && { ...shown, contact });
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
    if (!editingCard) {
      setMode("all");
      setQuery("");
    }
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

  // Keep listening for Android's install event even while the hint is hidden.
  const withInstallHint = (content: ReactNode) => (
    <>
      {content}
      <InstallHint
        visible={!!current && profile.contacts.length > 0 && !creating && !demo &&
          lookupStatus !== "switching" && !searching && !menuOpen &&
          !editing && !active && !adding && !editingCard && !copying}
      />
    </>
  );

  if (creating) {
    return withInstallHint(
      <CreateProfileForm onCreate={finishCreation} onBack={() => setCreating(false)} />
    );
  }

  if (lookupStatus === "switching" || (!demo && !current)) {
    if (lookupStatus === "ready") {
      return withInstallHint(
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
    return withInstallHint(
      <main className="safe-inline safe-screen mx-auto max-w-md text-center text-sm text-ink-soft">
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

  return withInstallHint(
    <main className="safe-inline mx-auto min-h-dvh w-full max-w-md pb-[calc(6rem+var(--safe-bottom))] pt-[calc(1.5rem+var(--safe-top))]">
      {demo ? (
        <section aria-label="Demonstration profile" className="surface mb-4 border-l-4 border-l-lanyard px-4 py-3">
          <p className="font-display text-sm font-semibold text-ink">Demo profile</p>
          <p className="mt-1 text-xs text-ink-soft">Alex Morgan and these links are fictional examples.</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="button button-primary"
            >
              Create My Profile
            </button>
            <button
              type="button"
              onClick={() => {
                closeLayers();
                setDemo(null);
              }}
              className="button text-lanyard underline underline-offset-2"
            >
              {current ? "Back to my profile" : "Back to welcome"}
            </button>
          </div>
        </section>
      ) : book && current && (
        <div
          ref={menuRef}
          className="relative mb-4"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !menuOpen) return;
            setMenuOpen(false);
            setRenamingId(null);
            menuRef.current?.querySelector("button")?.focus();
          }}
        >
          <button
            type="button"
            aria-controls={menuOpen ? "profile-menu" : undefined}
            aria-expanded={menuOpen}
            aria-label="Profile"
            aria-describedby="active-profile-label"
            onClick={() => {
              setMenuOpen((open) => !open);
              setDrafting(false);
              setDraftName("");
            }}
            className="button button-secondary w-full justify-between text-left"
          >
            <span id="active-profile-label" className="min-w-0 truncate">{current.label}</span>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-soft">
              <path d="M7 10l5 5 5-5H7z" />
            </svg>
          </button>
          {menuOpen && (
            <div
              id="profile-menu"
              role="group"
              aria-label="Profiles"
              className="surface absolute z-30 mt-1 max-h-[65dvh] w-full overflow-y-auto"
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
                          event.stopPropagation();
                          setRenamingId(null);
                        }
                      }}
                      className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-base font-semibold text-ink"
                    />
                  ) : (
                  <button
                    type="button"
                    aria-current={slot.id === current.id ? "true" : undefined}
                    onClick={() => {
                      switchProfile(slot.id);
                      setMenuOpen(false);
                      setDrafting(false);
                      setRenamingId(null);
                      menuRef.current?.querySelector("button")?.focus();
                    }}
                    className={`min-h-11 min-w-0 flex-1 truncate px-3 text-left text-sm font-semibold ${
                      slot.id === current.id ? "text-lanyard" : "text-ink"
                    }`}
                  >
                    {slot.label}
                  </button>
                  )}
                  {renamingId === slot.id ? (
                    <button
                      type="button"
                      onClick={commitRename}
                      disabled={!renameValue.trim()}
                      className="min-h-11 shrink-0 px-3 text-xs font-semibold text-lanyard disabled:opacity-50"
                    >
                      Save name
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Rename ${slot.label}`}
                      onClick={() => {
                        setRenamingId(slot.id);
                        setRenameValue(slot.label);
                        setDrafting(false);
                      }}
                      className="min-h-11 shrink-0 px-2 text-xs font-semibold text-ink-soft underline decoration-line underline-offset-2 hover:text-lanyard"
                    >
                      Rename
                    </button>
                  )}
                  {!slot.isDefault && (
                    <button
                      type="button"
                      aria-label={`Delete ${slot.label}`}
                      onClick={() => deleteProfile(slot.id)}
                      className="min-h-11 shrink-0 px-3 text-xs font-semibold text-ink-soft underline decoration-line underline-offset-2 hover:text-lanyard"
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
                    className="field"
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => commitDraft("empty")}
                      className="button button-secondary flex-1"
                    >
                      Empty profile
                    </button>
                    <button
                      type="button"
                      onClick={() => commitDraft("duplicate")}
                      className="button button-primary flex-1"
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
                  className="min-h-11 w-full border-t border-line px-3 text-left text-sm font-semibold text-lanyard"
                >
                  Create new profile
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {!demo && saveError ? (
        <p role="alert" className="surface mb-4 border-danger px-3 py-2 text-center text-sm text-danger">
          {saveError}
        </p>
      ) : null}
      {!demo && user ? (
        <div
          className={`mb-4 rounded-xl border px-3 py-2 text-center text-xs font-semibold ${
            syncStatus === "error" || syncStatus === "conflict"
              ? "border-danger text-danger"
              : "border-line text-ink-soft"
          }`}
        >
          <p role="status">{syncStatus === "conflict"
            ? "This device and the cloud both changed. Choose which copy to keep."
            : syncStatus === "error"
              ? "Not synced. Will retry when you're back online."
              : syncStatus === "syncing"
                ? "Syncing…"
                : "Synced"}</p>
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
        onSaveContact={() => showContact(saveContactCard())}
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
        <section className="surface mt-4 p-5 text-center">
          <h2 className="font-display text-lg font-semibold">No links yet</h2>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="button button-primary mt-3 w-full"
          >
            Add Your First Link
          </button>
        </section>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-2 rounded-md border border-control-line bg-card px-3 focus-within:border-lanyard">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  clearSearch();
                }
              }}
              placeholder="Find a link"
              aria-label="Find a link"
              aria-controls="profile-links"
              className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-base text-ink placeholder:text-ink-soft sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={clearSearch} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-lanyard">
                Clear
              </button>
            )}
          </div>

          {!searching && (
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
                        className="min-h-11 min-w-0 max-w-full truncate rounded-full border border-line bg-card px-3 text-sm font-semibold text-ink"
                      >
                        {contact.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <ModeSwitcher modes={tabList} active={mode} onChange={setMode} />
            </>
          )}

          <h2 className="mt-6 mb-3 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            {searching ? "Search results" : "Tap a card to show its QR code"}
          </h2>
          {searching && (
            <span role="status" className="sr-only">
              {visibleContacts.length} {visibleContacts.length === 1 ? "link" : "links"} found
            </span>
          )}

          <div
            id="profile-links"
            role={searching ? undefined : "tabpanel"}
            aria-labelledby={searching ? undefined : `category-${mode}`}
            className="space-y-3"
          >
            {visibleContacts.map((contact) => (
              <ContactCard
                key={contact.id}
                contact={contact}
                onSelect={showContact}
                onToggleFavorite={handleToggleFavorite}
                onArchive={handleArchive}
                onEdit={(item) => {
                  if (item.type === "vcard") setEditing(true);
                  else setEditingCard(item);
                }}
                onUsed={markUsed}
              />
            ))}
            {visibleContacts.length === 0 && (
              <p className="surface px-4 py-6 text-center text-sm text-ink-soft">
                {searching ? "No links match." : mode === "all" ? "No active links." : "No links in this category."}
              </p>
            )}
          </div>

          {!searching && <ArchivedSection contacts={archivedContacts} onRestore={handleRestore} />}
        </>
      )}

      <footer className="mt-10 text-center text-xs text-ink-soft">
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
            href="/privacy"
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
      </footer>

      {(adding || editingCard) && (
        <QuickAdd
          key={editingCard?.id ?? "new"}
          editContact={editingCard}
          tabs={profile.tabs}
          onSubmit={handleQuickSubmit}
          onClose={closeQuickAdd}
        />
      )}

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

      {qr && (
        <QRModal
          contact={qr.contact}
          profile={profile}
          queue={qrQueue(
            qr.start.type === "vcard" && !profile.contacts.some((contact) => contact.id === qr.start.id)
              ? [qr.start, ...profile.contacts]
              : profile.contacts,
            qr.start.id
          )}
          onClose={() => setQr(null)}
          onUpdate={persist}
          onSwitch={switchQrContact}
          onUsed={() => markUsed(qr.contact)}
        />
      )}
    </main>
  );
}
