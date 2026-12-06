export type ContactType = "url" | "email" | "phone" | "vcard";

export type ModeId = "business" | "personal" | "hobby";

export interface Mode {
  id: ModeId | "all";
  label: string;
}

export interface Tab {
  id: ModeId;
  label: string;
}

/** Default tab names; each profile stores its own editable copy. */
export const DEFAULT_TABS: Tab[] = [
  { id: "business", label: "Business" },
  { id: "personal", label: "Personal" },
  { id: "hobby", label: "Hobby" },
];

export interface Contact {
  id: string;
  label: string;
  /** Short line shown under the label on the card */
  hint: string;
  type: ContactType;
  /** Icon id from src/components/icons.tsx; defaults to the contact id */
  icon?: string;
  /** Pinned above the tabs (up to 5 cards) */
  favorite?: boolean;
  /** Archived cards are hidden from the main list (see "Archived cards" at the bottom) */
  archived?: boolean;
  /** Which profile modes this card belongs to */
  modes: ModeId[];
  /**
   * For "url":   full link, e.g. https://linkedin.com/in/you
   * For "email": plain address, e.g. you@example.com
   * For "phone": phone number, e.g. +380 12 345 6789
   * For "vcard": leave empty — the vCard is generated from the profile below
   */
  value: string;
}

export interface Profile {
  name: string;
  /** Given name — copied on its own into a conference form. */
  firstName: string;
  /** Family name — copied on its own. */
  lastName: string;
  /** Organization. */
  company: string;
  title: string;
  bio: string;
  /** Shown in the avatar circle when no photo is set, e.g. "AM" */
  initials: string;
  /** Portrait uploaded on this device and stored as a data URL. */
  photo?: string;
  /**
   * What this profile puts in the share QR.
   * Absent means the usual default: name, title, company, note, plus the first email, phone and website.
   */
  share?: ShareSelection;
  /** Editable tab names for the card list */
  tabs: Tab[];
  contacts: Contact[];
  /** Last opened, copied, or shared cards on this profile. Newest first, at most 5. */
  recentIds?: string[];
}

export const profile: Profile = {
  name: "Alex Morgan",
  firstName: "Alex",
  lastName: "Morgan",
  company: "Example Company",
  title: "Marketing Manager",
  bio: "Connecting with people and sharing what matters.",
  initials: "AM",
  tabs: DEFAULT_TABS.map((tab) => ({ ...tab })),
  contacts: [
    {
      id: "linkedin",
      favorite: true,
      label: "LinkedIn",
      hint: "Example professional profile",
      type: "url",
      modes: ["business"],
      value: "https://example.com/linkedin",
    },
    {
      id: "instagram",
      label: "Instagram",
      hint: "Example social profile",
      type: "url",
      modes: ["personal"],
      value: "https://example.com/instagram",
    },
    {
      id: "email",
      label: "Email",
      hint: "Example email address",
      type: "email",
      modes: ["business"],
      value: "alex.morgan@example.com",
    },
    {
      id: "phone",
      label: "Phone",
      hint: "Example phone number",
      type: "phone",
      modes: ["personal"],
      value: "+1 202 555 0142",
    },
    {
      id: "website",
      favorite: true,
      label: "Website",
      hint: "Example personal website",
      type: "url",
      modes: ["hobby"],
      value: "https://example.com/",
    },
    {
      id: "calendly",
      label: "Calendly",
      hint: "Example booking link",
      type: "url",
      modes: ["business"],
      value: "https://example.com/calendly",
    },
  ],
};

/** First token is the given name; the rest is the family name. */
export function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export interface FormField {
  id: string;
  label: string;
  value: string;
}

/**
 * One row per thing a conference form usually asks for.
 * Tap a row to copy just that value. Every filled email, phone, and
 * messenger already on the card is listed — nothing is invented here.
 */
const MESSENGERS: { name: string; test: RegExp }[] = [
  { name: "Telegram", test: /telegram|t\.me\/|telegram\.me/ },
  { name: "Viber", test: /viber/ },
  { name: "WhatsApp", test: /whatsapp|wa\.me/ },
  { name: "Signal", test: /\bsignal\b|signal\.me/ },
  { name: "Skype", test: /skype/ },
  { name: "Discord", test: /discord/ },
  { name: "Messenger", test: /\bmessenger\b|m\.me\// },
  { name: "WeChat", test: /wechat|weixin/ },
  { name: "LINE", test: /\bline\b|line\.me/ },
];

function contactBlob(c: Contact): string {
  return `${c.id} ${c.icon ?? ""} ${c.label} ${c.value}`.toLowerCase();
}

function messengerName(c: Contact): string | null {
  const blob = contactBlob(c);
  return MESSENGERS.find((m) => m.test.test(blob))?.name ?? null;
}

function isFilled(c: Contact): boolean {
  return !c.archived && c.type !== "vcard" && c.value.trim().length > 0;
}

/** "Email — Work" when the card name adds something; otherwise just "Email". */
function fieldLabel(kind: string, cardLabel: string): string {
  const card = cardLabel.trim();
  if (!card || card.toLowerCase() === kind.toLowerCase()) return kind;
  if (card.toLowerCase().includes(kind.toLowerCase())) return card;
  return `${kind} — ${card}`;
}

function numberDuplicates(rows: FormField[]): FormField[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.label, (totals.get(row.label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const total = totals.get(row.label) ?? 1;
    if (total < 2) return row;
    const n = (seen.get(row.label) ?? 0) + 1;
    seen.set(row.label, n);
    return { ...row, label: `${row.label} ${n}` };
  });
}

export function formFields(p: Profile): FormField[] {
  const rows: FormField[] = [
    { id: "first", label: "First name", value: p.firstName.trim() },
    { id: "last", label: "Last name", value: p.lastName.trim() },
    { id: "full", label: "Full name", value: p.name.trim() },
    { id: "title", label: "Title", value: p.title.trim() },
    { id: "company", label: "Company", value: p.company.trim() },
    { id: "bio", label: "Short description", value: p.bio.trim() },
  ];

  const filled = p.contacts.filter(isFilled);
  const emails = filled.filter((c) => c.type === "email");
  const messengers = filled.filter((c) => c.type !== "email" && messengerName(c));
  const messengerIds = new Set(messengers.map((c) => c.id));
  const phones = filled.filter((c) => c.type === "phone" && !messengerIds.has(c.id));

  const contactRows: FormField[] = [
    ...emails.map((c) => ({
      id: c.id,
      label: fieldLabel("Email", c.label),
      value: c.value.trim(),
    })),
    ...phones.map((c) => ({
      id: c.id,
      label: fieldLabel("Phone", c.label),
      value: c.value.trim(),
    })),
    ...messengers.map((c) => ({
      id: c.id,
      label: fieldLabel(messengerName(c) ?? "Messenger", c.label),
      value: c.value.trim(),
    })),
  ];
  rows.push(...numberDuplicates(contactRows));

  const site = p.contacts.find((c) => c.id === "website" && isFilled(c));
  const linkedin = p.contacts.find((c) => c.id === "linkedin" && isFilled(c));
  if (site) rows.push({ id: "website", label: "Website", value: site.value.trim() });
  if (linkedin) rows.push({ id: "linkedin", label: "LinkedIn", value: linkedin.value.trim() });
  return rows;
}

export type ShareField = "name" | "title" | "company" | "note" | "photo";

export interface ShareSelection {
  fields: ShareField[];
  contactIds: string[];
}

const SHARE_FIELDS: ShareField[] = ["name", "title", "company", "note", "photo"];

/** The selection used when a profile has never chosen. */
export function defaultShare(p: Profile): ShareSelection {
  const email = p.contacts.find((c) => c.type === "email" && !c.archived && c.value.trim());
  const phone = p.contacts.find((c) => c.type === "phone" && !c.archived && c.value.trim());
  const site = p.contacts.find((c) => c.id === "website" && !c.archived && c.value.trim());
  return {
    fields: ["name", "title", "company", "note", "photo"],
    contactIds: [email, phone, site].flatMap((c) => (c ? [c.id] : [])),
  };
}

export function shareSelection(p: Profile): ShareSelection {
  const saved = p.share;
  if (!saved || !Array.isArray(saved.fields) || !Array.isArray(saved.contactIds)) {
    return defaultShare(p);
  }
  return {
    fields: saved.fields.filter((field): field is ShareField => SHARE_FIELDS.includes(field)),
    contactIds: saved.contactIds.filter((id) => typeof id === "string"),
  };
}

function esc(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function fold(line: string): string {
  if (line.length <= 75) return line;
  let out = line.slice(0, 75);
  let index = 75;
  while (index < line.length) {
    out += "\r\n " + line.slice(index, index + 74);
    index += 74;
  }
  return out;
}

/**
 * Builds a short vCard 3.0 on the device.
 * Phone cameras offer "Add to contacts" after scanning, with no network.
 * Email and phone are included only when those cards already exist and are not archived.
 * photoBase64 is a small JPEG, already checked to keep the code scannable.
 */
export function buildVCard(p: Profile, photoBase64?: string): string {
  const selected = shareSelection(p);
  const chosen = new Set(selected.contactIds);
  const lines = ["BEGIN:VCARD", "VERSION:3.0"];
  if (selected.fields.includes("name")) {
    lines.push(`N:${esc(p.lastName)};${esc(p.firstName)};;;`);
    lines.push(`FN:${esc(p.name)}`);
  }
  if (selected.fields.includes("company") && p.company.trim()) {
    lines.push(`ORG:${esc(p.company.trim())}`);
  }
  if (selected.fields.includes("title") && p.title.trim()) {
    lines.push(`TITLE:${esc(p.title.trim())}`);
  }
  for (const contact of p.contacts) {
    if (!chosen.has(contact.id) || contact.archived || !contact.value.trim()) continue;
    if (contact.type === "email") lines.push(`EMAIL;TYPE=INTERNET:${contact.value.trim()}`);
    else if (contact.type === "phone") {
      lines.push(`TEL;TYPE=CELL:${contact.value.replace(/[^\d+]/g, "")}`);
    } else if (contact.type === "url") lines.push(`URL:${contact.value.trim()}`);
  }
  const note = p.bio.trim().slice(0, 100);
  if (selected.fields.includes("note") && note) lines.push(`NOTE:${esc(note)}`);
  if (selected.fields.includes("photo") && photoBase64) {
    lines.push(fold(`PHOTO;ENCODING=b;TYPE=JPEG:${photoBase64}`));
  }
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

/** Resolves the string that goes inside the QR code for a given contact. */
export function qrValueFor(contact: Contact, p: Profile): string {
  switch (contact.type) {
    case "email":
      return `mailto:${contact.value}`;
    case "phone":
      // tel: URIs are safest without spaces or dashes
      return `tel:${contact.value.replace(/[\s\-()]/g, "")}`;
    case "vcard":
      return buildVCard(p);
    default:
      return contact.value;
  }
}
