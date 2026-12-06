"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { readProfilePhoto } from "@/lib/card";
import type { ProfileDetails } from "@/lib/profile-edits";

const panelClass =
  "w-full rounded-2xl border border-line bg-card p-6 shadow-[0_10px_30px_rgba(20,22,26,0.08)]";
const primaryClass =
  "w-full rounded-xl bg-lanyard px-4 py-3 font-display text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard disabled:opacity-60";
const secondaryClass =
  "w-full rounded-xl border border-line bg-card px-4 py-3 font-display text-sm font-semibold text-ink hover:border-lanyard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard";

export function Welcome({
  onCreate,
  onExplore,
  children,
}: {
  onCreate: () => void;
  onExplore: () => void;
  children?: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md items-center px-4 py-8">
      <section className={panelClass}>
        <img src="/icon-192.png" alt="" width={48} height={48} className="rounded-xl" />
        <p className="mt-5 font-display text-sm font-semibold text-lanyard">Smart Networking</p>
        <h1 className="mt-2 font-display text-4xl font-semibold leading-tight tracking-tight">
          All Your Links. Ready to Share.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          Keep your social profiles, contact details and favorite links in one place. Share anything instantly with a QR code.
        </p>
        <div className="mt-6 grid gap-2">
          <button type="button" className={primaryClass} onClick={onCreate}>Create My Profile</button>
          <button type="button" className={secondaryClass} onClick={onExplore}>Explore Demo</button>
        </div>
        {children}
      </section>
    </main>
  );
}

const inputClass =
  "mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2.5 text-base font-normal text-ink outline-none focus:border-lanyard";

export function CreateProfileForm({
  onCreate,
  onBack,
}: {
  onCreate: (details: ProfileDetails) => string | void;
  onBack: () => void;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const firstName = String(data.get("firstName") ?? "").trim();
    const lastName = String(data.get("lastName") ?? "").trim();
    if (!firstName && !lastName) {
      setError("Enter your name.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const file = data.get("photo");
      let photo: string | undefined;
      if (file instanceof File && file.name) {
        try {
          photo = await readProfilePhoto(file);
        } catch {
          const input = form.elements.namedItem("photo");
          if (input instanceof HTMLInputElement) input.value = "";
          setError("Choose a JPEG or PNG photo under 1 MB, or continue without a photo.");
          return;
        }
      }
      setError(onCreate({
        firstName,
        lastName,
        title: String(data.get("title") ?? ""),
        company: String(data.get("company") ?? ""),
        photo,
      }) ?? "");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <section className={panelClass}>
        <button type="button" onClick={onBack} disabled={saving} className="text-sm font-semibold text-lanyard">
          Back
        </button>
        <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight">Create My Profile</h1>
        <p className="mt-1 text-sm text-ink-soft">Only your name is required.</p>
        <form onSubmit={submit} className="mt-5">
          <fieldset disabled={saving} className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="min-w-0 text-sm font-semibold">
                First name
                <input name="firstName" autoComplete="given-name" className={inputClass} />
              </label>
              <label className="min-w-0 text-sm font-semibold">
                Last name
                <input name="lastName" autoComplete="family-name" className={inputClass} />
              </label>
            </div>
            <label className="text-sm font-semibold">
              Job title <span className="font-normal text-ink-soft">(optional)</span>
              <input name="title" autoComplete="organization-title" className={inputClass} />
            </label>
            <label className="text-sm font-semibold">
              Company <span className="font-normal text-ink-soft">(optional)</span>
              <input name="company" autoComplete="organization" className={inputClass} />
            </label>
            <label className="text-sm font-semibold">
              Profile photo <span className="font-normal text-ink-soft">(optional)</span>
              <input
                type="file"
                name="photo"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm font-normal file:mr-2 file:font-semibold file:text-lanyard"
              />
            </label>
          </fieldset>
          {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={saving} className={`mt-5 ${primaryClass}`}>
            {saving ? "Creating…" : "Create My Profile"}
          </button>
        </form>
      </section>
    </main>
  );
}
