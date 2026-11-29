import { ContactType, Tab } from "@/data/profile";
import { iconForValue } from "@/lib/icon-match";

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

const TAB_FOR_ICON: Record<string, string> = {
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
  tabId: string;
  hint: string;
}

function tabOrFirst(tabs: Tab[], wanted: string): string {
  return tabs.some((tab) => tab.id === wanted) ? wanted : (tabs[0]?.id ?? "business");
}

/** Suggest a card from pasted text. No network requests. */
export function suggestCard(raw: string, tabs: Tab[]): CardSuggestion | null {
  const value = raw.trim();
  if (!value) return null;

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return {
      type: "email",
      value,
      label: "Email",
      icon: "email",
      tabId: tabOrFirst(tabs, "business"),
      hint: "Email me",
    };
  }

  const compact = value.replace(/[^\d+]/g, "");
  const digits = compact.replace(/\D/g, "");
  if (!/[a-z]/i.test(value) && digits.length >= 7 && digits.length <= 15 && !value.includes("http")) {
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
