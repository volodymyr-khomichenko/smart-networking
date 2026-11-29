import { describe, expect, it, beforeEach } from "vitest";
import { buildVCard, profile as demoProfile, qrValueFor } from "@/data/profile";
import { createProfile, saveContact, setArchived } from "@/lib/profile-edits";
import { cloudWritePlan, decideSync, guardAccountSwitch } from "@/lib/sync-decision";
import { validateContactValue } from "@/lib/validate";
import {
  bookToFile,
  loadBackupBook,
  loadProfileBook,
  loadStashedBook,
  parseImport,
  profileToFile,
  saveBackupBook,
  stashBookForUser,
  storeProfileBook,
} from "@/lib/storage";

function memoryStorage() {
  const store = new Map<string, string>();
  let fail = false;
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (fail) throw new Error("quota");
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, "localStorage", { value: localStorage, configurable: true });
  return {
    store,
    setFail(next: boolean) {
      fail = next;
    },
  };
}

const book = {
  activeId: "default",
  profiles: [{ id: "default", label: "Default", isDefault: true, profile: demoProfile }],
};

describe("profiles and cards", () => {
  it("creates a profile by copying the source cards", () => {
    const next = createProfile(book, "Conference", demoProfile, "p-1");
    expect(next?.activeId).toBe("p-1");
    expect(next?.profiles).toHaveLength(2);
    expect(next?.profiles[1].profile.contacts).toEqual(demoProfile.contacts);
    expect(next?.profiles[0].isDefault).toBe(true);
    expect(createProfile(book, "   ", demoProfile)).toBeNull();
  });

  it("adds, edits, and archives a link", () => {
    const added = saveContact(
      demoProfile,
      {
        id: "site",
        label: "Site",
        hint: "khomichenko.com",
        type: "url",
        modes: ["business"],
        value: "https://khomichenko.com/",
      },
      false
    );
    expect(added.contacts[0].id).toBe("site");
    const edited = saveContact(
      added,
      { ...added.contacts[0], label: "Website" },
      true
    );
    expect(edited.contacts[0].label).toBe("Website");
    expect(edited.contacts).toHaveLength(added.contacts.length);
    const archived = setArchived(edited, "site", true);
    expect(archived.contacts[0].archived).toBe(true);
    expect(setArchived(archived, "site", false).contacts[0].archived).toBe(false);
  });
});

describe("qr and vcard", () => {
  const emailCard = {
    id: "mail",
    label: "Email",
    hint: "Email me",
    type: "email" as const,
    modes: ["business" as const],
    value: "ada@example.com",
  };

  it("builds a link, a mailto, a tel, and a vcard", () => {
    const link = demoProfile.contacts.find((item) => item.type === "url");
    expect(link && qrValueFor(link, demoProfile)).toBe(link?.value);
    expect(qrValueFor(emailCard, demoProfile)).toBe("mailto:ada@example.com");
    expect(
      qrValueFor(
        { id: "phone", label: "Phone", hint: "", type: "phone", modes: ["business"], value: "+1 555 123 4567" },
        demoProfile
      )
    ).toBe("tel:+15551234567");
    const withEmail = { ...demoProfile, contacts: [emailCard, ...demoProfile.contacts] };
    const card = qrValueFor(
      { id: "save-contact", label: "Share", hint: "", type: "vcard", modes: ["business"], value: "" },
      withEmail
    );
    expect(card.startsWith("BEGIN:VCARD")).toBe(true);
    expect(card).toContain("FN:Volodymyr Khomichenko");
    expect(card).toContain("EMAIL;TYPE=INTERNET:ada@example.com");
  });

  it("keeps an archived email out of the vcard", () => {
    const hidden = {
      ...demoProfile,
      contacts: [{ ...emailCard, archived: true }],
    };
    expect(buildVCard(hidden)).not.toContain("EMAIL");
  });
});

describe("validation", () => {
  it("normalizes links and rejects unsafe schemes", () => {
    expect(validateContactValue("url", "khomichenko.com").value).toBe("https://khomichenko.com/");
    expect(validateContactValue("url", "javascript:alert(1)").error).toMatch(/http and https/);
    expect(validateContactValue("url", "data:text/html,hi").error).toMatch(/http and https/);
    expect(validateContactValue("email", "Ada@Example.com").value).toBe("ada@example.com");
    expect(validateContactValue("email", "not-an-email").error).toMatch(/email/);
    expect(validateContactValue("phone", "+380 67 123 4567").error).toBeNull();
    expect(validateContactValue("phone", "123").error).toMatch(/phone/);
    expect(validateContactValue("phone", "+38067abc").error).toMatch(/digits/);
    expect(validateContactValue("phone", "call me 1234567").error).toMatch(/digits/);
  });
});

describe("import, export, and storage", () => {
  beforeEach(() => {
    memoryStorage();
  });

  it("round-trips one profile and a whole book", () => {
    const one = parseImport(profileToFile(demoProfile));
    expect(one.ok && one.kind).toBe("profile");
    const all = parseImport(bookToFile(book));
    expect(all.ok && all.kind).toBe("book");
    if (all.ok && all.kind === "book") expect(all.book.profiles).toHaveLength(1);
  });

  it("rejects a dangerous link and keeps the current card untouched", () => {
    const bad = parseImport(
      JSON.stringify({
        version: 1,
        profile: {
          ...demoProfile,
          contacts: [
            {
              id: "bad",
              label: "Bad",
              hint: "",
              type: "url",
              modes: ["business"],
              value: "javascript:alert(1)",
            },
          ],
        },
      })
    );
    expect(bad.ok).toBe(false);
  });

  it("saves a backup and reports a failed local save", () => {
    const disk = memoryStorage();
    expect(saveBackupBook(book)).toBe(true);
    expect(loadBackupBook()?.activeId).toBe("default");
    expect(storeProfileBook(book)).toBe(true);
    expect(loadProfileBook()?.profiles[0].label).toBe("Default");
    disk.setFail(true);
    expect(storeProfileBook(book)).toBe(false);
    expect(saveBackupBook(book)).toBe(false);
  });

  it("keeps stashed cards separated by account", () => {
    const disk = memoryStorage();
    stashBookForUser("user-a", book);
    expect(loadStashedBook("user-a")?.activeId).toBe("default");
    expect(loadStashedBook("user-b")).toBeNull();
    expect(stashBookForUser("user-a", book)).toBe(true);
    disk.setFail(true);
    expect(stashBookForUser("user-c", book)).toBe(false);
  });
});

describe("sync decisions", () => {
  it("does not upload over a cloud row this device has not seen", () => {
    expect(
      decideSync({
        hasCloud: true,
        dirty: true,
        same: false,
        seenAt: null,
        cloudUpdatedAt: "2026-11-29T10:00:00Z",
      })
    ).toBe("conflict");
    expect(
      decideSync({
        hasCloud: true,
        dirty: true,
        same: false,
        seenAt: "2026-11-29T10:00:00Z",
        cloudUpdatedAt: "2026-11-29T10:00:00Z",
      })
    ).toBe("upload");
    expect(
      decideSync({
        hasCloud: true,
        dirty: false,
        same: false,
        seenAt: "2026-11-29T09:00:00Z",
        cloudUpdatedAt: "2026-11-29T10:00:00Z",
      })
    ).toBe("use-cloud");
    expect(
      decideSync({
        hasCloud: false,
        dirty: true,
        same: false,
        seenAt: null,
        cloudUpdatedAt: null,
      })
    ).toBe("upload");
    expect(cloudWritePlan("2026-11-29T10:00:00Z", false)).toBe("update-if-match");
    expect(cloudWritePlan(null, false)).toBe("insert");
    expect(cloudWritePlan("2026-11-29T10:00:00Z", true)).toBe("overwrite");
    expect(
      guardAccountSwitch({
        previousUserId: "user-a",
        nextUserId: "user-b",
        hasLocal: true,
        stashOk: false,
      })
    ).toBe("backup-failed");
    expect(
      guardAccountSwitch({
        previousUserId: "user-a",
        nextUserId: "user-a",
        hasLocal: true,
        stashOk: false,
      })
    ).toBe("continue");
  });
});
