"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Contact, Tab } from "@/data/profile";
import { BRAND_ICON_PATHS, BrandIcon } from "@/components/icons";
import { validateContactValue } from "@/lib/validate";
import { suggestCard, type CardSuggestion } from "@/lib/suggest";

interface QuickAddProps {
  editContact: Contact | null;
  tabs: Tab[];
  onSubmit: (contact: Contact) => void;
  onClose: () => void;
}

type QuickType = CardSuggestion["type"];
type CardDetails = Partial<Omit<CardSuggestion, "value">>;

const inputCls =
  "w-full rounded-lg border border-line bg-card px-3 py-2.5 text-base outline-none transition-colors focus:border-lanyard";
const labelCls = "mb-1 block text-xs font-semibold text-ink-soft";
const ICON_OPTIONS = Object.keys(BRAND_ICON_PATHS);

const TYPE_META: Record<
  QuickType,
  { label: string; placeholder: string; inputMode: "url" | "email" | "tel"; defaultIcon: string }
> = {
  url: { label: "Link", placeholder: "https://…", inputMode: "url", defaultIcon: "link" },
  email: { label: "Email", placeholder: "you@example.com", inputMode: "email", defaultIcon: "email" },
  phone: { label: "Phone", placeholder: "+1 555 123 4567", inputMode: "tel", defaultIcon: "phone" },
};

export default function QuickAdd({ editContact, tabs, onSubmit, onClose }: QuickAddProps) {
  const [value, setValue] = useState(editContact?.value ?? "");
  const [details, setDetails] = useState<CardDetails>(() => editContact ? {
    label: editContact.label,
    type: editContact.type === "vcard" ? "url" : editContact.type,
    hint: editContact.hint,
    tabId: editContact.modes[0],
    icon: editContact.icon ?? editContact.id,
  } : {});
  const [error, setError] = useState("");
  const isEdit = editContact !== null;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const suggestion = suggestCard(value, tabs, details.type);
  const type = details.type ?? suggestion?.type ?? "url";
  const meta = TYPE_META[type];
  const label = details.label ?? suggestion?.label ?? "";
  const hint = details.hint ?? suggestion?.hint ?? "";
  const tabId = details.tabId ?? suggestion?.tabId ?? tabs[0]?.id ?? "business";
  const tabLabel = tabs.find((tab) => tab.id === tabId)?.label;
  const icon = details.icon ?? suggestion?.icon ?? meta.defaultIcon;
  const summaryLabel = label || suggestion?.label;
  const summaryDetails = [meta.label !== summaryLabel && meta.label, tabLabel].filter(Boolean).join(" · ");
  const canSave = label.trim().length > 0 && value.trim().length > 0;

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) return;
    const checked = validateContactValue(type, value);
    if (checked.error) {
      setError(checked.error);
      return;
    }
    const extraModes = editContact?.modes.slice(1) ?? [];
    onSubmit({
      id: editContact?.id ?? `custom-${Date.now()}`,
      label: label.trim(),
      hint: hint.trim(),
      type,
      icon,
      favorite: editContact?.favorite,
      archived: editContact?.archived,
      modes: editContact && editContact.modes[0] === tabId
        ? editContact.modes
        : [tabId, ...extraModes.filter((mode) => mode !== tabId)],
      value: checked.value,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit card" : "Add a card"}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center"
      onClick={onClose}
    >
      <form
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-card p-5 sm:rounded-2xl sm:border sm:border-line"
        onClick={(event) => event.stopPropagation()}
        onSubmit={save}
      >
        <h2 className="font-display text-lg font-semibold">{isEdit ? "Edit card" : "Add a card"}</h2>
        <div className="mt-4">
          <label htmlFor="qa-value" className={labelCls}>
            {isEdit || details.type ? meta.label : "Link, email, or phone"}
          </label>
          <input
            id="qa-value"
            className={inputCls}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError("");
            }}
            placeholder={meta.placeholder}
            inputMode={meta.inputMode}
            autoFocus={!isEdit}
            aria-invalid={!!error}
            aria-describedby={error ? "qa-error" : undefined}
          />
          {error && <p id="qa-error" role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
        </div>

        {!isEdit && suggestion && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-paper px-3 py-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lanyard-soft text-lanyard">
              <BrandIcon id={icon} className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{summaryLabel}</p>
              {summaryDetails && <p className="text-xs text-ink-soft">{summaryDetails}</p>}
            </div>
          </div>
        )}

        <details open={isEdit || undefined} className="mt-3">
          <summary className="cursor-pointer py-2 text-sm font-semibold text-lanyard">
            Card details
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className="col-span-2 min-w-0">
              <span className={labelCls}>Name</span>
              <input
                className={inputCls}
                value={label}
                onChange={(event) => setDetails({ ...details, label: event.target.value })}
              />
            </label>
            <label className="min-w-0">
              <span className={labelCls}>Type</span>
              <select
                className={inputCls}
                value={type}
                onChange={(event) => {
                  setDetails({ ...details, type: event.target.value as QuickType });
                  setError("");
                }}
              >
                {(Object.keys(TYPE_META) as QuickType[]).map((item) => (
                  <option key={item} value={item}>{TYPE_META[item].label}</option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              <span className={labelCls}>Category</span>
              <select
                className={inputCls}
                value={tabId}
                onChange={(event) => setDetails({ ...details, tabId: event.target.value as Tab["id"] })}
              >
                {tabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
              </select>
            </label>
            <label className="min-w-0">
              <span className={labelCls}>Icon</span>
              <select
                className={inputCls}
                value={icon}
                onChange={(event) => setDetails({ ...details, icon: event.target.value })}
              >
                {!ICON_OPTIONS.includes(icon) && <option value={icon}>Current icon</option>}
                {ICON_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="col-span-2 min-w-0">
              <span className={labelCls}>Description (optional)</span>
              <input
                className={inputCls}
                value={hint}
                onChange={(event) => setDetails({ ...details, hint: event.target.value })}
              />
            </label>
          </div>
        </details>

        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-line px-4 py-3 font-display text-sm font-semibold text-ink-soft hover:border-ink hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="flex-[2] rounded-xl bg-lanyard px-4 py-3 font-display text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
          >
            {isEdit ? "Save" : "Add card"}
          </button>
        </div>
      </form>
    </div>
  );
}
