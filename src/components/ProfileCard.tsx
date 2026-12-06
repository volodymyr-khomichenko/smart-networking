"use client";

import { useRef, useState } from "react";
import { Profile } from "@/data/profile";
import { readProfilePhoto } from "@/lib/card";

interface ProfileCardProps {
  profile: Profile;
  onEdit?: () => void;
  onAdd?: () => void;
  onCopy?: () => void;
  onSaveContact?: () => void;
  onPhoto?: (photo: string) => void;
}

export default function ProfileCard({
  profile,
  onEdit,
  onAdd,
  onCopy,
  onSaveContact,
  onPhoto,
}: ProfileCardProps) {
  const photoRef = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState("");
  const avatarClass = "flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-lanyard-soft text-lanyard text-xl font-semibold";
  const avatar = profile.photo ? (
    <img src={profile.photo} alt="" className="h-full w-full object-cover" />
  ) : profile.initials;
  return (
    <section
      aria-label="Profile"
      className="surface relative p-4 sm:p-5"
    >
      {(onEdit || onAdd) && (
        <div className="mb-4 flex items-center justify-end gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label="Edit profile"
              className="button button-secondary"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5">
                <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
              </svg>
              Edit
            </button>
          )}
          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              aria-label="Add a card"
              title="Add a card"
              className="button button-primary w-11 px-0"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
                <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
              </svg>
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        {onPhoto ? (
          <div className="relative h-14 w-14 shrink-0">
            <button
              type="button"
              onClick={() => photoRef.current?.click()}
              aria-label={profile.photo ? "Change photo" : "Add photo"}
              className={`${avatarClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lanyard`}
            >
              {avatar}
            </button>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-lanyard"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3">
                <path d="M9 3 7.2 5H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2h-3.2L15 3H9zm3 12.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4z" />
              </svg>
            </span>
            <input
              ref={photoRef}
              type="file"
              accept="image/jpeg,image/png,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                readProfilePhoto(file)
                  .then((photo) => {
                    setPhotoError("");
                    onPhoto(photo);
                  })
                  .catch(() => setPhotoError("Use a JPEG or PNG under 1 MB."));
              }}
            />
          </div>
        ) : <div aria-hidden="true" className={`${avatarClass} shrink-0`}>{avatar}</div>}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">
            {profile.name}
          </h1>
          {profile.title && <p className="text-sm font-medium text-ink-soft [overflow-wrap:anywhere]">{profile.title}</p>}
          {profile.company ? (
            <p className="text-sm text-ink-soft [overflow-wrap:anywhere]">{profile.company}</p>
          ) : null}
        </div>
      </div>
      {photoError ? (
        <p role="alert" className="mt-2 text-xs text-danger">{photoError}</p>
      ) : null}

      {profile.bio && <p className="mt-3 text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">{profile.bio}</p>}

      {(onSaveContact || onCopy) && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {onSaveContact && (
            <button
              type="button"
              onClick={onSaveContact}
              aria-label="Share contact"
              className="button button-primary px-2"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
              </svg>
              Share contact
            </button>
          )}
          {onCopy && (
            <button
              type="button"
              onClick={onCopy}
              aria-label="Copy for forms"
              className="button button-secondary px-2"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
                <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
              </svg>
              Copy for forms
            </button>
          )}
        </div>
      )}
    </section>
  );
}
