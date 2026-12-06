"use client";

import { useState } from "react";
import { FormField, formFields, Profile } from "@/data/profile";
import { copyText } from "@/lib/clipboard";
import { useDialog } from "@/components/useDialog";

interface CopySheetProps {
  profile: Profile;
  onClose: () => void;
  onEdit?: () => void;
}

export default function CopySheet({ profile, onClose, onEdit }: CopySheetProps) {
  const fields = formFields(profile);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");

  const dialogRef = useDialog();

  const copyField = async (field: FormField) => {
    if (!field.value) return;
    if (!await copyText(field.value)) {
      setCopiedId(null);
      setCopyError(`Couldn't copy ${field.label}.`);
      return;
    }
    setCopyError("");
    setCopiedId(field.id);
    window.setTimeout(() => setCopiedId((id) => (id === field.id ? null : id)), 1600);
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Copy for forms"
      className="dialog-viewport z-50 overflow-y-auto bg-paper outline-none"
      onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}
    >
      <div className="safe-inline safe-screen mx-auto w-full max-w-md">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">Copy for forms</h2>
          <button
            type="button"
            onClick={onClose}
            className="button button-secondary"
          >
            Close
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Select a field to copy it.
        </p>
        {copyError && <p role="status" className="mt-2 text-sm text-ink-soft">{copyError}</p>}

        <div className="mt-5 space-y-2">
          {fields.map((field) => {
            const copied = copiedId === field.id;
            const empty = field.value.length === 0;
            return (
              <div
                key={field.id}
                className="surface flex items-center gap-3 px-4 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => copyField(field)}
                  disabled={empty}
                  className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard disabled:cursor-default"
                >
                  <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                    {field.label}
                  </span>
                  <span
                    className={`mt-0.5 block text-base leading-snug [overflow-wrap:anywhere] ${
                      empty ? "text-ink-soft" : "text-ink"
                    }`}
                  >
                    {empty ? "Not set yet" : field.value}
                  </span>
                </button>
                {empty ? onEdit && (
                  <button
                    type="button"
                    onClick={onEdit}
                    className="button button-secondary shrink-0"
                  >
                    Add
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => copyField(field)}
                    aria-label={copied ? `${field.label} copied` : `Copy ${field.label}`}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard ${
                      copied
                        ? "bg-lanyard-soft text-lanyard"
                        : "text-ink-soft hover:bg-lanyard-soft hover:text-lanyard"
                    }`}
                  >
                    {copied ? (
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
                        <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
                      </svg>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
