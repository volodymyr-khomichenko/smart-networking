import { ContactType, ModeId, Tab } from "@/data/profile";
import { iconForValue } from "@/lib/icon-match";
import { validateContactValue } from "@/lib/validate";

const NAMES: Record<string, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  spotify: "Spotify",
  "apple-podcasts": "Apple Podcasts",
  x: "X",
  facebook: "Facebook",
  github: "GitHub",
  medium: "Medium",
  substack: "Substack",
  amazon: "Amazon",
  goodreads: "Goodreads",
  producthunt: "Product Hunt",
  pinterest: "Pinterest",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  threads: "Threads",
  calendly: "Calendly",
  hackernoon: "HackerNoon",
  telegram: "Telegram",
  email: "Email",
  phone: "Phone",
  link: "Link",
};

const TAB_FOR_ICON: Record<string, ModeId> = {
  linkedin: "business",
  calendly: "business",
  github: "business",
  medium: "business",
  substack: "business",
  producthunt: "business",
  hackernoon: "business",
  email: "business",
  instagram: "personal",
  tiktok: "personal",
  facebook: "personal",
  threads: "personal",
  x: "personal",
  telegram: "personal",
  phone: "personal",
  youtube: "hobby",
  spotify: "hobby",
  goodreads: "hobby",
  pinterest: "hobby",
  "apple-podcasts": "hobby",
};

export interface CardSuggestion {
  type: Extract<ContactType, "url" | "email" | "phone">;
  value: string;
  label: string;
  icon: string;
  tabId: ModeId;
  hint: string;
}

function tabOrFirst(tabs: Tab[], wanted: ModeId): ModeId {
  return tabs.some((tab) => tab.id === wanted) ? wanted : (tabs[0]?.id ?? "business");
}

/** Suggest a card from pasted text. No network requests. */
export function suggestCard(
  raw: string,
  tabs: Tab[],
  preferredType?: CardSuggestion["type"]
): CardSuggestion | null {
  const value = raw.trim();
  if (!value) return null;

  if (preferredType === "email" || (!preferredType && !value.includes("://") && !validateContactValue("email", value).error)) {
    return {
      type: "email",
      value,
      label: "Email",
      icon: "email",
      tabId: tabOrFirst(tabs, "business"),
      hint: "Email me",
    };
  }

  const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(value);
  if (preferredType === "phone" || (!preferredType && !ipv4 && !validateContactValue("phone", value).error)) {
    return {
      type: "phone",
      value,
      label: "Phone",
      icon: "phone",
      tabId: tabOrFirst(tabs, "personal"),
      hint: "Call or text me",
    };
  }

  const icon = iconForValue(value.startsWith("http") ? value : `https://${value}`);
  let hint = "Link";
  try {
    const host = new URL(value.startsWith("http") ? value : `https://${value}`).hostname.replace(/^www\./, "");
    hint = host;
  } catch {
    hint = value.replace(/^https?:\/\//, "");
  }
  return {
    type: "url",
    value,
    label: NAMES[icon] ?? "Link",
    icon,
    tabId: tabOrFirst(tabs, TAB_FOR_ICON[icon] ?? "business"),
    hint,
  };
}
