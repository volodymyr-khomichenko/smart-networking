/** Guess a brand icon from a URL or email so quick-added cards look right. */
export function iconForValue(value: string): string {
  const v = value.toLowerCase();
  if (v.includes("@") && !v.startsWith("http")) return "email";
  const rules: [string, string][] = [
    ["t.me/", "telegram"],
    ["telegram.me", "telegram"],
    ["linkedin.com", "linkedin"],
    ["instagram.com", "instagram"],
    ["tiktok.com", "tiktok"],
    ["youtu", "youtube"],
    ["spotify.com", "spotify"],
    ["podcasts.apple", "apple-podcasts"],
    ["x.com", "x"],
    ["twitter.com", "x"],
    ["facebook.com", "facebook"],
    ["fb.com", "facebook"],
    ["github.com", "github"],
    ["medium.com", "medium"],
    ["substack", "substack"],
    ["amazon.", "amazon"],
    ["goodreads.com", "goodreads"],
    ["producthunt.com", "producthunt"],
    ["pinterest.", "pinterest"],
    ["bsky.app", "bluesky"],
    ["mastodon", "mastodon"],
    ["threads.", "threads"],
    ["calendly.com", "calendly"],
    ["hackernoon.com", "hackernoon"],
  ];
  for (const [needle, icon] of rules) {
    if (v.includes(needle)) return icon;
  }
  return "link";
}
