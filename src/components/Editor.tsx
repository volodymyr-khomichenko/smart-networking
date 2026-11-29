"use client";


import { useMemo, useRef, useState } from "react";
import {
  Contact,
  ContactType,
  ModeId,
  Profile,
  splitName,
  Tab,
} from "@/data/profile";
import { BRAND_ICON_PATHS, BrandIcon } from "@/components/icons";
import AccountBar from "@/components/AccountBar";
import { validateContactValue } from "@/lib/validate";
import type { User } from "@supabase/supabase-js";

interface EditorProps {
  initial: Profile;
  isCustom: boolean;
  onSave: (profile: Profile) => boolean;
  onReset: () => void;
  onClose: () => void;
  onExport?: () => void;
  onExportAll?: () => void;
  onImport?: (file: File) => void;
  onImportAll?: (file: File) => void;
  importError?: string;
  canRestoreBackup?: boolean;
  onRestoreBackup?: () => void;
  user: User | null;
  authError: boolean;
  onSignOut: () => Promise<void>;
  onDeleteCloud: () => Promise<void>;
}

function clone(p: Profile): Profile {
  return JSON.parse(JSON.stringify(p));
}

/** Tap a filled field — the text gets selected, so typing replaces it. */
const selectOnFocus = (
  e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>
) => e.currentTarget.select();

const inputCls =
  "w-full rounded-lg border border-line bg-card px-3 py-2.5 text-base outline-none transition-colors focus:border-lanyard placeholder:text-ink-soft/60";
const labelCls =
  "mb-1 block text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft";

const ICON_OPTIONS = Object.keys(BRAND_ICON_PATHS);
const MAX_FAVORITES = 5;

export default function Editor({
  initial,
  isCustom,
  onSave,
  onReset,
  onClose,
  onExport,
  onExportAll,
  onImport,
  onImportAll,
  importError,
  canRestoreBackup,
  onRestoreBackup,
  user,
  authError,
  onSignOut,
  onDeleteCloud,
}: EditorProps) {
  const [draft, setDraft] = useState<Profile>(() => {
    const base = clone(initial);
    if (!isCustom) {
      // First-time edit of the demo: fields start empty, demo shows as placeholder
      base.name = "";
      base.firstName = "";
      base.lastName = "";
      base.company = "";
      base.title = "";
      base.bio = "";
      base.initials = "";
    }
    return base;
  });

  const favoritesCount = useMemo(
    () => draft.contacts.filter((c) => c.favorite).length,
    [draft.contacts]
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const allFileRef = useRef<HTMLInputElement>(null);
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const setField = (
    field: "name" | "title" | "bio" | "initials" | "company",
    value: string
  ) => setDraft((d) => ({ ...d, [field]: value }));

  const setFirstName = (value: string) =>
    setDraft((d) => ({
      ...d,
      firstName: value,
      name: [value.trim(), d.lastName.trim()].filter(Boolean).join(" "),
    }));

  const setLastName = (value: string) =>
    setDraft((d) => ({
      ...d,
      lastName: value,
      name: [d.firstName.trim(), value.trim()].filter(Boolean).join(" "),
    }));

  const setFullName = (value: string) => {
    const split = splitName(value);
    setDraft((d) => ({
      ...d,
      name: value,
      firstName: split.firstName,
      lastName: split.lastName,
    }));
  };

  const setTabLabel = (id: Tab["id"], label: string) =>
    setDraft((d) => ({
      ...d,
      tabs: d.tabs.map((t) => (t.id === id ? { ...t, label } : t)),
    }));

  const setContact = (idx: number, patch: Partial<Contact>) =>
    setDraft((d) => {
      const contacts = [...d.contacts];
      contacts[idx] = { ...contacts[idx], ...patch };
      return { ...d, contacts };
    });

  const removeContact = (idx: number) =>
    setDraft((d) => ({
      ...d,
      contacts: d.contacts.filter((_, i) => i !== idx),
    }));

  const addContact = () =>
    setDraft((d) => ({
      ...d,
      contacts: [
        ...d.contacts,
        {
          id: `custom-${Date.now()}`,
          label: "",
          hint: "",
          type: "url" as ContactType,
          icon: "link",
          modes: ["business" as ModeId],
          value: "",
        },
      ],
    }));

  const toggleFavorite = (idx: number) =>
    setDraft((d) => {
      const contacts = [...d.contacts];
      const c = contacts[idx];
      if (!c.favorite && favoritesCount >= MAX_FAVORITES) return d;
      contacts[idx] = { ...c, favorite: !c.favorite };
      return { ...d, contacts };
    });

  const handleSave = () => {
    const typedName = draft.name.trim();
    const name = typedName || initial.name;
    const split = splitName(name);
    const firstName = draft.firstName.trim() || split.firstName;
    const lastName = draft.lastName.trim() || split.lastName;
    const nextErrors: Record<string, string> = {};
    const contacts: Profile["contacts"] = [];
    for (const card of draft.contacts) {
      const hasText = card.label.trim() || card.value.trim();
      if (!hasText && card.type !== "vcard") continue;
      if (card.type !== "vcard" && !card.label.trim()) {
        nextErrors[card.id] = "Add a name.";
        contacts.push(card);
        continue;
      }
      let value = card.value.trim();
      if (card.type !== "vcard") {
        const checked = validateContactValue(card.type, card.value);
        if (checked.error) nextErrors[card.id] = checked.error;
        else value = checked.value;
      }
      contacts.push({
        ...card,
        label: card.label.trim(),
        hint: card.hint.trim(),
        value,
        modes: card.modes.length ? card.modes : ["business" as ModeId],
      });
    }
    setCardErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError("Fix the highlighted cards before saving.");
      return;
    }
    const cleaned: Profile = {
      ...draft,
      firstName,
      lastName,
      name: typedName || [firstName, lastName].filter(Boolean).join(" ") || initial.name,
      company: draft.company.trim(),
      title: draft.title.trim(),
      bio: draft.bio.trim(),
      initials: (draft.initials.trim() || initial.initials || "SN")
        .slice(0, 3)
        .toUpperCase(),
      tabs: draft.tabs.map((t) => ({
        ...t,
        label: t.label.trim() || t.id,
      })),
      contacts,
    };
    setFormError("");
    if (!onSave(cleaned)) {
      setFormError("Couldn't save on this device.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit profile"
      className="fixed inset-0 z-50 overflow-y-auto bg-paper"
    >
      <div className="mx-auto w-full max-w-md px-4 pb-32 pt-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">Edit profile</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line bg-card px-3 py-2 text-xs font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink"
          >
            Cancel
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-soft">
          Your changes stay on this device. Sign in with Google if you want
          them synced across devices. Grey text is just a hint: start typing
          your own details right over it.
        </p>

        {/* Profile fields */}
        <section className="mt-5 rounded-2xl border border-line bg-card p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ed-first" className={labelCls}>
                First name
              </label>
              <input
                id="ed-first"
                className={inputCls}
                value={draft.firstName}
                onChange={(e) => setFirstName(e.target.value)}
                onFocus={selectOnFocus}
                placeholder={initial.firstName}
                autoComplete="given-name"
              />
            </div>
            <div>
              <label htmlFor="ed-last" className={labelCls}>
                Last name
              </label>
              <input
                id="ed-last"
                className={inputCls}
                value={draft.lastName}
                onChange={(e) => setLastName(e.target.value)}
                onFocus={selectOnFocus}
                placeholder={initial.lastName}
                autoComplete="family-name"
              />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_5.5rem] gap-3">
            <div>
              <label htmlFor="ed-name" className={labelCls}>
                Full name
              </label>
              <input
                id="ed-name"
                className={inputCls}
                value={draft.name}
                onChange={(e) => setFullName(e.target.value)}
                onFocus={selectOnFocus}
                placeholder={initial.name}
                autoComplete="name"
              />
            </div>
            <div>
              <label htmlFor="ed-initials" className={labelCls}>
                Initials
              </label>
              <input
                id="ed-initials"
                className={inputCls}
                value={draft.initials}
                maxLength={3}
                onChange={(e) => setField("initials", e.target.value)}
                onFocus={selectOnFocus}
                placeholder={initial.initials}
              />
            </div>
          </div>
          <div className="mt-3">
            <label htmlFor="ed-title" className={labelCls}>
              Title
            </label>
            <input
              id="ed-title"
              className={inputCls}
              value={draft.title}
              onChange={(e) => setField("title", e.target.value)}
              onFocus={selectOnFocus}
              placeholder={initial.title}
              autoComplete="organization-title"
            />
          </div>
          <div className="mt-3">
            <label htmlFor="ed-company" className={labelCls}>
              Company
            </label>
            <input
              id="ed-company"
              className={inputCls}
              value={draft.company}
              onChange={(e) => setField("company", e.target.value)}
              onFocus={selectOnFocus}
              placeholder={initial.company || "Company"}
              autoComplete="organization"
            />
          </div>
          <div className="mt-3">
            <label htmlFor="ed-bio" className={labelCls}>
              Bio
            </label>
            <textarea
              id="ed-bio"
              rows={3}
              className={`${inputCls} resize-none`}
              value={draft.bio}
              onChange={(e) => setField("bio", e.target.value)}
              onFocus={selectOnFocus}
              placeholder={initial.bio}
            />
          </div>
        </section>

        {/* Tab names */}
        <h3 className="mt-6 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Tab names
        </h3>
        <section className="mt-2 grid grid-cols-3 gap-2 rounded-2xl border border-line bg-card p-4">
          {draft.tabs.map((t) => (
            <input
              key={t.id}
              aria-label={`Tab name for ${t.id}`}
              className={inputCls}
              value={t.label}
              onChange={(e) => setTabLabel(t.id, e.target.value)}
              onFocus={selectOnFocus}
            />
          ))}
        </section>

        {/* Cards */}
        <div className="mt-6 flex items-center justify-between">
          <h3 className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            Cards ({draft.contacts.length})
          </h3>
          <span className="text-[0.7rem] text-ink-soft">
            ★ pinned {favoritesCount}/{MAX_FAVORITES}
          </span>
        </div>

        <div className="mt-2 space-y-3">
          {draft.contacts.map((c, idx) => (
            <section
              key={c.id}
              className="rounded-2xl border border-line bg-card p-4"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-ink">
                  <BrandIcon id={c.icon ?? c.id} className="h-4 w-4" />
                </span>
                <input
                  aria-label="Card name"
                  className={inputCls}
                  value={c.label}
                  onChange={(e) => setContact(idx, { label: e.target.value })}
                  onFocus={selectOnFocus}
                  placeholder="Card name"
                />
                <button
                  type="button"
                  onClick={() => toggleFavorite(idx)}
                  aria-pressed={c.favorite ?? false}
                  aria-label={c.favorite ? "Unpin" : "Pin to top"}
                  className={`shrink-0 rounded-lg p-2 transition-colors ${
                    c.favorite
                      ? "text-lanyard hover:bg-lanyard-soft"
                      : "text-line hover:bg-paper hover:text-ink-soft"
                  }`}
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
                    <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => removeContact(idx)}
                  aria-label={`Remove ${c.label || "card"}`}
                  className="shrink-0 rounded-lg p-2 text-ink-soft transition-colors hover:bg-paper hover:text-red-500"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
                    <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                  </svg>
                </button>
              </div>

              {c.type !== "vcard" && (
                <input
                  aria-label="Link or email"
                  className={`${inputCls} mt-2`}
                  value={c.value}
                  onChange={(e) => setContact(idx, { value: e.target.value })}
                  onFocus={selectOnFocus}
                  placeholder={
                    c.type === "email"
                      ? "you@example.com"
                      : c.type === "phone"
                        ? "+1 555 123 4567"
                        : "https://…"
                  }
                  inputMode={
                    c.type === "email"
                      ? "email"
                      : c.type === "phone"
                        ? "tel"
                        : "url"
                  }
                />
              )}
              {cardErrors[c.id] ? (
                <p className="mt-2 text-xs text-red-500">{cardErrors[c.id]}</p>
              ) : null}
              <input
                aria-label="Short description"
                className={`${inputCls} mt-2`}
                value={c.hint}
                onChange={(e) => setContact(idx, { hint: e.target.value })}
                onFocus={selectOnFocus}
                placeholder="Short description (shown under the name)"
              />

              <div className="mt-2 grid grid-cols-2 gap-2">
                <select
                  aria-label="Tab"
                  className={inputCls}
                  value={c.modes[0] ?? "business"}
                  onChange={(e) =>
                    setContact(idx, { modes: [e.target.value as ModeId] })
                  }
                >
                  {draft.tabs.map((t) => (
                    <option key={t.id} value={t.id}>
                      Tab: {t.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Icon"
                  className={inputCls}
                  value={c.icon ?? c.id}
                  onChange={(e) => setContact(idx, { icon: e.target.value })}
                >
                  {ICON_OPTIONS.map((i) => (
                    <option key={i} value={i}>
                      Icon: {i}
                    </option>
                  ))}
                </select>
              </div>
            </section>
          ))}
        </div>

        <button
          type="button"
          onClick={addContact}
          className="mt-3 w-full rounded-xl border border-dashed border-line bg-card px-4 py-3 font-display text-sm font-semibold text-ink-soft transition-colors hover:border-lanyard hover:text-lanyard"
        >
          + Add card
        </button>

        {isCustom && (
          <button
            type="button"
            onClick={onReset}
            className="mt-6 w-full rounded-xl px-4 py-3 text-xs font-semibold text-ink-soft underline decoration-line underline-offset-4 transition-colors hover:text-red-500"
          >
            Reset to the demo profile
          </button>
        )}

        <section className="mt-8">
          <h3 className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            Settings
          </h3>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm font-semibold text-ink-soft">
            {onExport && (
              <button
                type="button"
                onClick={onExport}
                className="underline decoration-line underline-offset-2 hover:text-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
              >
                Export card
              </button>
            )}
            {onExportAll && (
              <button
                type="button"
                onClick={onExportAll}
                className="underline decoration-line underline-offset-2 hover:text-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
              >
                Export all profiles
              </button>
            )}
            {onImport && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="underline decoration-line underline-offset-2 hover:text-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
              >
                Import card
              </button>
            )}
            {onImportAll && (
              <button
                type="button"
                onClick={() => allFileRef.current?.click()}
                className="underline decoration-line underline-offset-2 hover:text-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
              >
                Import all profiles
              </button>
            )}
            {canRestoreBackup && onRestoreBackup && (
              <button
                type="button"
                onClick={onRestoreBackup}
                className="underline decoration-line underline-offset-2 hover:text-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
              >
                Restore backup
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onImport) onImport(file);
                e.target.value = "";
              }}
            />
            <input
              ref={allFileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onImportAll) onImportAll(file);
                e.target.value = "";
              }}
            />
          </div>
          {importError ? (
            <p className="mt-2 text-xs text-red-500">{importError}</p>
          ) : null}
          <AccountBar
            user={user}
            authError={authError}
            onSignOut={onSignOut}
            onDeleteCloud={onDeleteCloud}
          />
        </section>
      </div>

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-card">
        <div className="mx-auto flex w-full max-w-md gap-3 px-4 py-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-line px-4 py-3 font-display text-sm font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-[2] rounded-xl bg-lanyard px-4 py-3 font-display text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Save
          </button>
        </div>
        {formError ? (
          <p className="mx-auto w-full max-w-md px-4 pb-3 text-center text-xs text-red-500">{formError}</p>
        ) : null}
      </div>
    </div>
  );
}
