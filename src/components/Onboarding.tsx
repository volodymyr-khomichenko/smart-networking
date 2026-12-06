"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { readProfilePhoto } from "@/lib/card";
import type { ProfileDetails } from "@/lib/profile-edits";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, TAGLINE } from "@/lib/site";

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
    <main className="safe-inline safe-screen mx-auto flex min-h-dvh w-full max-w-md items-center">
      <section className="surface w-full p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" width={44} height={44} className="rounded-lg" />
          <p className="text-base font-semibold text-ink">{PRODUCT_NAME}</p>
        </div>
        <h1 className="mt-5 max-w-xs text-balance text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          {TAGLINE}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-ink-soft">
          {PRODUCT_DESCRIPTION}
        </p>
        <div className="mt-6 grid gap-2">
          <button type="button" className="button button-primary w-full" onClick={onCreate}>Create My Profile</button>
          <button type="button" className="button button-secondary w-full" onClick={onExplore}>Explore Demo</button>
        </div>
        {children}
      </section>
    </main>
  );
}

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
    <main className="safe-inline safe-screen mx-auto w-full max-w-md">
      <section className="surface w-full p-5 sm:p-7">
        <button type="button" onClick={onBack} disabled={saving} className="button -ml-3 text-lanyard">
          Back
        </button>
        <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight">Create My Profile</h1>
        <p className="mt-1 text-sm text-ink-soft">Only your name is required.</p>
        <form onSubmit={submit} className="mt-5">
          <fieldset disabled={saving} className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="min-w-0 text-sm font-semibold">
                First name
                <input name="firstName" autoComplete="given-name" className="field mt-1" />
              </label>
              <label className="min-w-0 text-sm font-semibold">
                Last name
                <input name="lastName" autoComplete="family-name" className="field mt-1" />
              </label>
            </div>
            <label className="text-sm font-semibold">
              Job title <span className="font-normal text-ink-soft">(optional)</span>
              <input name="title" autoComplete="organization-title" className="field mt-1" />
            </label>
            <label className="text-sm font-semibold">
              Company <span className="font-normal text-ink-soft">(optional)</span>
              <input name="company" autoComplete="organization" className="field mt-1" />
            </label>
            <label className="text-sm font-semibold">
              Profile photo <span className="font-normal text-ink-soft">(optional)</span>
              <input
                type="file"
                name="photo"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                className="field mt-1 text-sm font-normal file:mr-2 file:font-semibold file:text-lanyard"
              />
            </label>
          </fieldset>
          {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
          <button type="submit" disabled={saving} className="button button-primary mt-5 w-full">
            {saving ? "Creating…" : "Create My Profile"}
          </button>
        </form>
      </section>
    </main>
  );
}
