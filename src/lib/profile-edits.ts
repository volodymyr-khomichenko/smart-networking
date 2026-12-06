import { Contact, DEFAULT_TABS, ModeId, Profile, Tab } from "@/data/profile";
import { ProfileBook } from "@/lib/storage";

export function saveContact(profile: Profile, contact: Contact, editing: boolean): Profile {
  if (editing) {
    return {
      ...profile,
      contacts: profile.contacts.map((item) => (item.id === contact.id ? contact : item)),
    };
  }
  return { ...profile, contacts: [contact, ...profile.contacts] };
}

export function setArchived(profile: Profile, id: string, archived: boolean): Profile {
  return {
    ...profile,
    contacts: profile.contacts.map((item) => (item.id === id ? { ...item, archived } : item)),
  };
}

export function blankProfile(tabs: Tab[]): Profile {
  return {
    name: "",
    firstName: "",
    lastName: "",
    company: "",
    title: "",
    bio: "",
    initials: "",
    tabs: JSON.parse(JSON.stringify(tabs)) as Tab[],
    contacts: [],
  };
}

export type ProfileDetails = Pick<Profile, "firstName" | "lastName" | "title" | "company" | "photo">;

export function createPersonalProfile(
  details: ProfileDetails,
  book: ProfileBook | null
): ProfileBook | null {
  const firstName = details.firstName.trim();
  const lastName = details.lastName.trim();
  const name = [firstName, lastName].filter(Boolean).join(" ");
  if (!name) return null;

  const profile: Profile = {
    ...blankProfile(DEFAULT_TABS),
    firstName,
    lastName,
    name,
    initials: [firstName, lastName].map((part) => Array.from(part)[0] ?? "").join("").toUpperCase(),
    title: details.title.trim(),
    company: details.company.trim(),
    ...(details.photo ? { photo: details.photo } : {}),
  };
  const id = book ? `p-${crypto.randomUUID?.() ?? Date.now()}` : "default";
  return {
    activeId: id,
    profiles: [...(book?.profiles ?? []), { id, label: name, isDefault: !book, profile }],
  };
}

export function createProfile(
  book: ProfileBook,
  label: string,
  source: Profile,
  id = `p-${Date.now()}`,
  mode: "duplicate" | "empty" = "duplicate"
): ProfileBook | null {
  const name = label.trim();
  if (!name) return null;
  return {
    activeId: id,
    profiles: [
      ...book.profiles,
      {
        id,
        label: name,
        isDefault: false,
        profile:
          mode === "empty"
            ? blankProfile(source.tabs)
            : (JSON.parse(JSON.stringify(source)) as Profile),
      },
    ],
  };
}

export function renameProfile(book: ProfileBook, id: string, label: string): ProfileBook | null {
  const name = label.trim();
  if (!name || !book.profiles.some((slot) => slot.id === id)) return null;
  return {
    ...book,
    profiles: book.profiles.map((slot) => (slot.id === id ? { ...slot, label: name } : slot)),
  };
}

export function rememberRecent(ids: string[] | undefined, id: string): string[] {
  return [id, ...(ids ?? []).filter((item) => item !== id)].slice(0, 5);
}

export function recentContacts(profile: Profile, pinned: Contact[]): Contact[] {
  const pinnedIds = new Set(pinned.map((contact) => contact.id));
  const available = new Map(
    profile.contacts
      .filter((contact) => !contact.archived && !pinnedIds.has(contact.id))
      .map((contact) => [contact.id, contact])
  );
  return [...new Set(profile.recentIds)].flatMap((id) => {
    const contact = available.get(id);
    return contact ? [contact] : [];
  }).slice(0, 5);
}

/** A search looks through every category. An empty search stays on the active tab. */
export function matchingContacts(contacts: Contact[], mode: string, query: string): Contact[] {
  const q = query.trim().toLowerCase();
  return contacts.filter((contact) => {
    if (contact.archived) return false;
    if (!q && mode !== "all" && !contact.modes.includes(mode as ModeId)) return false;
    if (!q) return true;
    return `${contact.label} ${contact.hint} ${contact.value}`.toLowerCase().includes(q);
  });
}

/** Favorites, with the open card kept in the list so it can be swiped away from. */
export function qrQueue(contacts: Contact[], currentId: string): Contact[] {
  const pinned = contacts.filter((contact) => contact.favorite && !contact.archived).slice(0, 5);
  const current = contacts.find((contact) => contact.id === currentId && !contact.archived);
  if (!current) return pinned;
  if (pinned.some((contact) => contact.id === currentId)) return pinned;
  return [current, ...pinned];
}
