import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildVCard, profile as demoProfile, qrValueFor } from "@/data/profile";
import { reconcileCloud } from "@/lib/cloud";
import { createPersonalProfile } from "@/lib/profile-edits";
import {
  bookToStored,
  cloudSeenAt,
  loadProfileBook,
  loadStashedBook,
  parseImport,
  profileToFile,
  rememberCloudSeen,
  rememberSyncUser,
  storeProfileBook,
} from "@/lib/storage";

const { readCloud, writeCloud } = vi.hoisted(() => ({
  readCloud: vi.fn(),
  writeCloud: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: readCloud }) }),
      insert: writeCloud,
      update: writeCloud,
    }),
  }),
}));

const details = { firstName: " Sam ", lastName: "", title: "", company: "" };
const founder = {
  ...demoProfile,
  name: "Volodymyr Khomichenko",
  firstName: "Volodymyr",
  lastName: "Khomichenko",
  photo: "data:image/png;base64,portrait",
  share: { fields: ["name" as const], contactIds: ["linkedin"] },
  tabs: [{ id: "business" as const, label: "Work" }],
  contacts: [
    { ...demoProfile.contacts[0], value: "https://example.org/founder" },
    { ...demoProfile.contacts[1], archived: true },
  ],
  recentIds: ["linkedin"],
};
const existingBook = {
  activeId: "conference",
  profiles: [
    { id: "default", label: "Default", isDefault: true, profile: founder },
    { id: "conference", label: "Conference", isDefault: false, profile: { ...founder, title: "Speaker" } },
  ],
};

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  vi.resetAllMocks();
});

describe("first profile", () => {
  it("requires a name and creates a clean, backward-compatible local book", () => {
    expect(loadProfileBook()).toBeNull();
    expect(createPersonalProfile({ ...details, firstName: " " }, null)).toBeNull();
    const book = createPersonalProfile(details, null)!;
    expect(book.activeId).toBe("default");
    expect(book.profiles[0]).toMatchObject({
      isDefault: true,
      label: "Sam",
      profile: { name: "Sam", firstName: "Sam", lastName: "", initials: "S", contacts: [] },
    });
    expect(storeProfileBook(book)).toBe(true);
    expect(loadProfileBook()).toEqual(book);
  });

  it("appends an optional-details profile while keeping all saved profiles intact", () => {
    const book = createPersonalProfile({
      ...details,
      lastName: " Rivera ",
      title: " Designer ",
      company: " Example Company ",
      photo: founder.photo,
    }, existingBook)!;
    expect(book.profiles.slice(0, 2)).toEqual(existingBook.profiles);
    expect(book.profiles[2]).toMatchObject({
      id: book.activeId,
      isDefault: false,
      profile: { name: "Sam Rivera", initials: "SR", title: "Designer", company: "Example Company", photo: founder.photo, contacts: [] },
    });
  });

  it("opens and exports a saved version-1 founder profile with its sharing preferences", () => {
    localStorage.setItem("smart-networking-profile-v1", JSON.stringify({ version: 1, profile: founder }));
    const oldProfile = loadProfileBook()?.profiles[0].profile;
    expect(oldProfile).toEqual(founder);
    expect(parseImport(profileToFile(oldProfile!))).toEqual({ ok: true, kind: "profile", profile: founder });
  });
});

describe("cloud startup", () => {
  it("restores an existing book on a device with no local data without writing to cloud", async () => {
    readCloud.mockResolvedValue({ data: { data: bookToStored(existingBook), updated_at: "2026-12-01" }, error: null });
    expect(await reconcileCloud("returning")).toEqual({ status: "synced", book: existingBook });
    expect(loadProfileBook()).toEqual(existingBook);
    expect(writeCloud).not.toHaveBeenCalled();
  });

  it("keeps a signed-in account with no data empty", async () => {
    rememberCloudSeen("2026-12-01");
    readCloud.mockResolvedValue({ data: null, error: null });
    expect((await reconcileCloud("new")).book).toBeNull();
    expect(loadProfileBook()).toBeNull();
    expect(cloudSeenAt()).toBeNull();
    expect(writeCloud).not.toHaveBeenCalled();
  });

  it("switches to an empty account after stashing every profile from the previous account", async () => {
    storeProfileBook(existingBook);
    rememberSyncUser("returning");
    readCloud.mockResolvedValue({ data: null, error: null });
    expect(await reconcileCloud("new")).toEqual({ status: "empty-account", book: null });
    expect(loadStashedBook("returning")).toEqual(existingBook);
    expect(loadProfileBook()).toBeNull();
    await reconcileCloud("new");
    expect(writeCloud).not.toHaveBeenCalled();
    expect(await reconcileCloud("returning")).toEqual({ status: "synced", book: existingBook });
    expect(loadProfileBook()).toEqual(existingBook);
  });

  it("stashes the latest local edits before clearing the active slot on an account switch", async () => {
    storeProfileBook(existingBook);
    rememberSyncUser("returning");
    let resolveRead!: (value: { data: null; error: null }) => void;
    readCloud.mockReturnValue(new Promise((resolve) => { resolveRead = resolve; }));
    const lookup = reconcileCloud("new");
    const edited = { ...existingBook, activeId: "default" };
    storeProfileBook(edited);
    resolveRead({ data: null, error: null });
    await lookup;
    expect(loadStashedBook("returning")).toEqual(edited);
    expect(loadProfileBook()).toBeNull();
    expect(writeCloud).not.toHaveBeenCalled();
  });
});

it("uses fictional example destinations for demo QR codes and vCards", () => {
  expect(demoProfile.contacts.map((contact) => contact.label)).toEqual(
    ["LinkedIn", "Instagram", "Email", "Phone", "Website", "Calendly"]
  );
  for (const contact of demoProfile.contacts.filter((item) => item.type === "url")) {
    expect(new URL(qrValueFor(contact, demoProfile)).hostname).toBe("example.com");
  }
  const card = buildVCard(demoProfile);
  expect(card).toContain("FN:Alex Morgan");
  expect(card).toContain("EMAIL;TYPE=INTERNET:alex.morgan@example.com");
  expect(card).toContain("TEL;TYPE=CELL:+12025550142");
});
