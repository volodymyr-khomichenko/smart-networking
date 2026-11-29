import { Contact, Profile } from "@/data/profile";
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

export function createProfile(
  book: ProfileBook,
  label: string,
  source: Profile,
  id = `p-${Date.now()}`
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
        profile: JSON.parse(JSON.stringify(source)) as Profile,
      },
    ],
  };
}
