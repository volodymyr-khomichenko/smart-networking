"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Contact, Profile, qrValueFor, shareSelection, ShareField, ShareSelection } from "@/data/profile";
import { shareCardValue } from "@/lib/card";
import { copyText } from "@/lib/clipboard";

interface QRModalProps {
  contact: Contact;
  profile: Profile;
  queue?: Contact[];
  onClose: () => void;
  onUpdate?: (profile: Profile) => void;
  onSwitch?: (contact: Contact) => void;
  onUsed?: () => void;
}

function Corner({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute h-7 w-7 border-lanyard ${className}`}
    />
  );
}


export default function QRModal({
  contact,
  profile,
  queue = [],
  onClose,
  onUpdate,
  onSwitch,
  onUsed,
}: QRModalProps) {
  const plain = qrValueFor(contact, profile);
  const [vCard, setVCard] = useState<{ profile: Profile; value: string } | null>(null);
  const [feedback, setFeedback] = useState<{ id: string; text: string; copied: boolean } | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [editingShare, setEditingShare] = useState(false);
  const [full, setFull] = useState(false);
  const isCard = contact.type === "vcard";
  const value = isCard && vCard?.profile === profile ? vCard.value : plain;
  const branded = value.length <= 320;
  const switchable = queue.length > 1;
  const startX = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isCard) return;
    let live = true;
    shareCardValue(profile).then((next) => {
      if (live) setVCard({ profile, value: next });
    });
    return () => {
      live = false;
    };
  }, [isCard, profile]);

  useEffect(() => {
    if (!full || !("wakeLock" in navigator)) return;
    let released = false;
    let lock: { release: () => Promise<void> } | null = null;
    const request = () => {
      const wakeLock = (navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      }).wakeLock;
      wakeLock
        ?.request("screen")
        .then((next) => {
          if (released) void next.release();
          else lock = next;
        })
        .catch(() => {
          /* the browser can refuse the lock; the QR still works */
        });
    };
    request();
    const onVisible = () => {
      if (document.visibilityState === "visible") request();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, [full]);

  const stepQueue = (direction: 1 | -1) => {
    if (!onSwitch || queue.length < 2) return;
    const index = Math.max(0, queue.findIndex((item) => item.id === contact.id));
    const next = queue[(index + direction + queue.length) % queue.length];
    if (next && next.id !== contact.id) onSwitch(next);
  };

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setCanShare(typeof navigator.share === "function");
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true });
  }, [editingShare, full]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      if (editingShare) setEditingShare(false);
      else if (full) setFull(false);
      else onClose();
    } else if (!editingShare && switchable && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      stepQueue(event.key === "ArrowLeft" ? -1 : 1);
    }
  };

  const reportFeedback = (text: string, copied = false) => {
    const message = { id: contact.id, text, copied };
    setFeedback(message);
    window.setTimeout(() => setFeedback((current) => current === message ? null : current), 2500);
  };

  const copyValue = async () => {
    const copied = await copyText(contact.value);
    reportFeedback(copied ? "Copied" : "Couldn't copy this link.", copied);
    if (copied) onUsed?.();
  };

  const shareValue = async () => {
    try {
      await navigator.share({ title: contact.label, url: contact.value });
      onUsed?.();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        reportFeedback("Couldn't share this link.");
      }
    }
  };

  const showActions =
    contact.type === "url" ||
    contact.type === "email" ||
    contact.type === "phone";
  const canShareThis = canShare && contact.type === "url";
  const currentFeedback = feedback?.id === contact.id ? feedback : null;
  const copied = currentFeedback?.copied ?? false;
  const selected = shareSelection(profile);

  const setShare = (share: ShareSelection) => {
    onUpdate?.({ ...profile, share });
  };

  const toggleField = (field: ShareField) => {
    const fields = selected.fields.includes(field)
      ? selected.fields.filter((item) => item !== field)
      : [...selected.fields, field];
    setShare({ ...selected, fields });
  };

  const toggleContact = (id: string) => {
    const contactIds = selected.contactIds.includes(id)
      ? selected.contactIds.filter((item) => item !== id)
      : [...selected.contactIds, id];
    setShare({ ...selected, contactIds });
  };

  const shareRows: { field: ShareField; label: string; value: string }[] = [
    { field: "name", label: "Name", value: profile.name },
    { field: "title", label: "Title", value: profile.title },
    { field: "company", label: "Company", value: profile.company },
    { field: "note", label: "Short note", value: profile.bio.trim().slice(0, 100) },
  ];
  if (profile.photo) {
    shareRows.push({ field: "photo", label: "Photo", value: "Your photo" });
  }
  const linkRows = profile.contacts.filter(
    (item) => !item.archived && item.type !== "vcard" && item.value.trim()
  );
  const included = [
    ...shareRows.filter((row) => selected.fields.includes(row.field) && row.value.trim()).map((row) => row.label),
    ...linkRows.filter((item) => selected.contactIds.includes(item.id)).map((item) => item.label),
  ];

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`QR code for ${contact.label}`}
      className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-card px-4 py-6 outline-none"
      onClick={onClose}
      onKeyDown={onKeyDown}
    >
      <div
        className={`my-auto flex w-full flex-col items-center ${full ? "max-w-lg" : "max-w-sm"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-display text-lg font-semibold">{contact.label}</p>
        <p className="mt-1 text-center text-sm text-ink-soft">
          {editingShare
            ? "Choose what this QR sends"
            : contact.type === "vcard"
            ? "Scan to save my contact"
            : contact.type === "phone"
              ? "Scan to call or save the number"
              : "Scan with your phone camera"}
        </p>

        {editingShare ? (
          <div className="mt-6 w-full">
            {shareRows.map((row) => (
              <label key={row.field} className="flex items-start gap-3 border-b border-line py-3">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-lanyard"
                  checked={selected.fields.includes(row.field)}
                  onChange={() => toggleField(row.field)}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{row.label}</span>
                  <span className="block truncate text-xs text-ink-soft">
                    {row.value.trim() || "Empty"}
                  </span>
                </span>
              </label>
            ))}
            {linkRows.map((item) => (
              <label key={item.id} className="flex items-start gap-3 border-b border-line py-3">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-lanyard"
                  checked={selected.contactIds.includes(item.id)}
                  onChange={() => toggleContact(item.id)}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{item.label}</span>
                  <span className="block truncate text-xs text-ink-soft">{item.value}</span>
                </span>
              </label>
            ))}
            <button
              type="button"
              onClick={() => setEditingShare(false)}
              className="mt-6 w-full rounded-xl bg-ink px-6 py-3.5 font-display text-base font-semibold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div
              className="relative mt-6 w-fit max-w-full touch-pan-y bg-white p-4"
              onPointerDown={(event) => { startX.current = event.clientX; }}
              onPointerCancel={() => { startX.current = null; }}
              onPointerUp={(event) => {
                if (startX.current === null) return;
                const delta = event.clientX - startX.current;
                startX.current = null;
                if (delta <= -48) stepQueue(1);
                else if (delta >= 48) stepQueue(-1);
              }}
            >
              <Corner className="left-0 top-0 border-l-4 border-t-4 rounded-tl-lg" />
              <Corner className="right-0 top-0 border-r-4 border-t-4 rounded-tr-lg" />
              <Corner className="bottom-0 left-0 border-b-4 border-l-4 rounded-bl-lg" />
              <Corner className="bottom-0 right-0 border-b-4 border-r-4 rounded-br-lg" />
              <QRCodeSVG
                value={value}
                size={full ? 440 : 260}
                level={branded ? "H" : "M"}
                boostLevel={false}
                marginSize={4}
                bgColor="#ffffff"
                fgColor="#14161a"
                className="h-auto max-w-full"
                style={full ? { width: "clamp(144px, min(calc(100vw - 80px), calc(100dvh - 190px)), 440px)" } : undefined}
                imageSettings={branded ? {
                  src: "/icon-512.png",
                  height: full ? 60 : 44,
                  width: full ? 60 : 44,
                  excavate: true,
                } : undefined}
              />
            </div>

            {(!full || switchable) && (
              <div className="mt-2 flex w-full items-center justify-center gap-3">
                {switchable && (
                  <button
                    type="button"
                    aria-label="Previous QR code"
                    onClick={() => stepQueue(-1)}
                    className="h-11 w-11 rounded-full border border-line text-xl text-ink hover:border-lanyard"
                  >
                    ‹
                  </button>
                )}
                {!full && (
                  <button
                    type="button"
                    onClick={() => setFull(true)}
                    className="min-h-11 rounded-lg px-3 text-sm font-semibold text-lanyard underline decoration-line underline-offset-2"
                  >
                    Full screen
                  </button>
                )}
                {switchable && (
                  <button
                    type="button"
                    aria-label="Next QR code"
                    onClick={() => stepQueue(1)}
                    className="h-11 w-11 rounded-full border border-line text-xl text-ink hover:border-lanyard"
                  >
                    ›
                  </button>
                )}
              </div>
            )}

            {showActions && !full && (
              <>
                <div className="mt-4 flex max-w-full items-center gap-1 rounded-lg border border-line py-1 pl-3 pr-1">
                  <a
                    href={value}
                    target={contact.type === "url" ? "_blank" : undefined}
                    rel={contact.type === "url" ? "noopener noreferrer" : undefined}
                    aria-label={`Open ${contact.label}`}
                    className="min-w-0 truncate py-1.5 text-xs text-ink-soft underline decoration-line underline-offset-2 transition-colors hover:text-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
                  >
                    {contact.value}
                  </a>
                  <button
                    type="button"
                    onClick={copyValue}
                    aria-label={`Copy ${contact.label}`}
                    title={copied ? "Copied!" : "Copy"}
                    className={`shrink-0 rounded-md p-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard ${
                      copied
                        ? "text-lanyard"
                        : "text-ink-soft hover:bg-lanyard-soft hover:text-lanyard"
                    }`}
                  >
                    {copied ? (
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
                        <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
                      </svg>
                    )}
                  </button>
                </div>

                {canShareThis && (
                  <button
                    type="button"
                    onClick={shareValue}
                    className="mt-3 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-lanyard transition-colors hover:bg-lanyard-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
                      <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z" />
                    </svg>
                    Share link
                  </button>
                )}
              </>
            )}

            {currentFeedback && !full && (
              <p role="status" className="mt-2 text-sm text-ink-soft">{currentFeedback.text}</p>
            )}

            {isCard && !full && (
              <div className="mt-4 w-full text-center">
                <p className="text-xs leading-relaxed text-ink-soft">
                  {included.length ? included.join(" · ") : "Nothing selected"}
                </p>
                {!branded && (
                  <p className="mt-1 text-xs text-ink-soft">
                    Too long for the logo. The code still scans.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setEditingShare(true)}
                  className="mt-3 text-sm font-semibold text-lanyard underline decoration-line underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
                >
                  Edit shared data
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={full ? () => setFull(false) : onClose}
              className="mt-8 w-full rounded-xl bg-ink px-6 py-3.5 font-display text-base font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard"
            >
              {full ? "Back" : "Close"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
