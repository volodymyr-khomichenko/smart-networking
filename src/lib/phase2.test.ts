import { describe, expect, it } from "vitest";
import { profile as demoProfile } from "@/data/profile";
import {
  blankProfile,
  createProfile,
  matchingContacts,
  qrQueue,
  recentContacts,
  rememberRecent,
  renameProfile,
} from "@/lib/profile-edits";
import { suggestCard } from "@/lib/suggest";

const book = {
  activeId: "default",
  profiles: [{ id: "default", label: "Default", isDefault: true, profile: demoProfile }],
};

describe("phase 2", () => {
  it("searches every category and can be cleared by an empty query", () => {
    const personal = demoProfile.contacts.find((contact) => contact.modes.includes("personal"));
    expect(personal).toBeTruthy();
    const found = matchingContacts(demoProfile.contacts, "business", personal!.label);
    expect(found.some((contact) => contact.id === personal!.id)).toBe(true);
    const onTab = matchingContacts(demoProfile.contacts, "business", "");
    expect(onTab.every((contact) => contact.modes.includes("business"))).toBe(true);
  });

  it("suggests a platform, icon, and tab from a pasted link", () => {
    const suggestion = suggestCard("linkedin.com/in/ada", demoProfile.tabs);
    expect(suggestion?.label).toBe("LinkedIn");
    expect(suggestion?.icon).toBe("linkedin");
    expect(suggestion?.type).toBe("url");
    expect(suggestion?.tabId).toBe("business");
    expect(suggestion?.hint).toContain("linkedin.com");
    expect(suggestCard("ada@example.com", demoProfile.tabs)?.type).toBe("email");
  });

  it("uses the chosen type for suggestions and validates phone-shaped input before inferring it", () => {
    expect(suggestCard("+1 202 555 0142", demoProfile.tabs)).toMatchObject({
      type: "phone", icon: "phone", label: "Phone", tabId: "personal",
    });
    expect(suggestCard("192.168.0.10", demoProfile.tabs)?.type).toBe("url");
    expect(suggestCard("linkedin.com/in/ada", demoProfile.tabs, "email")).toMatchObject({
      type: "email", icon: "email", label: "Email", tabId: "business",
    });
    expect(suggestCard("https://user@example.com", demoProfile.tabs)?.type).toBe("url");
  });

  it("searches titles, descriptions and addresses across categories while excluding archives", () => {
    const contacts = [
      { ...demoProfile.contacts[0], archived: true },
      demoProfile.contacts[1],
    ];
    expect(matchingContacts(contacts, "hobby", "  SOCIAL PROFILE  ")).toEqual([contacts[1]]);
    expect(matchingContacts(contacts, "business", "example.com/Instagram")).toEqual([contacts[1]]);
    expect(matchingContacts(contacts, "all", "linkedin")).toEqual([]);
    expect(matchingContacts(contacts, "business", "   ")).toEqual([]);
  });

  it("shows unique recent shortcuts without favorites, missing cards or archived cards", () => {
    const [linkedin, instagram, email] = demoProfile.contacts;
    const profile = {
      ...demoProfile,
      contacts: [linkedin, instagram, { ...email, archived: true }],
      recentIds: [linkedin.id, email.id, "deleted", instagram.id, instagram.id],
    };
    expect(recentContacts(profile, [linkedin])).toEqual([instagram]);
    expect(recentContacts(profile, []).map((item) => item.id)).toEqual([linkedin.id, instagram.id]);
    expect(profile.recentIds).toEqual([linkedin.id, email.id, "deleted", instagram.id, instagram.id]);
    expect(recentContacts(demoProfile, [])).toEqual([]);
  });

  it("keeps five unique recent cards, newest first", () => {
    const ids = ["a", "b", "a", "c", "d", "e", "f"].reduce<string[]>(
      (list, id) => rememberRecent(list, id),
      []
    );
    expect(ids).toEqual(["f", "e", "d", "c", "a"]);
  });

  it("creates an empty profile, duplicates the current one, and renames it", () => {
    const empty = createProfile(book, "Talk", demoProfile, "p-empty", "empty");
    expect(empty?.profiles[1].profile.contacts).toEqual([]);
    expect(empty?.profiles[1].profile.tabs).toEqual(demoProfile.tabs);
    const copy = createProfile(book, "Talk", demoProfile, "p-copy", "duplicate");
    expect(copy?.profiles[1].profile.contacts).toHaveLength(demoProfile.contacts.length);
    const renamed = renameProfile(copy!, "p-copy", "Stage");
    expect(renamed?.profiles[1].label).toBe("Stage");
    expect(blankProfile(demoProfile.tabs).name).toBe("");
  });

  it("queues favorites and keeps the open card when it is not pinned", () => {
    const contacts = demoProfile.contacts.map((contact, index) => ({
      ...contact,
      favorite: index < 2,
    }));
    const queue = qrQueue(contacts, contacts[3].id);
    expect(queue[0].id).toBe(contacts[3].id);
    expect(queue).toHaveLength(3);
    expect(qrQueue(contacts, contacts[0].id)).toHaveLength(2);
  });
});
