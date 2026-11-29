import { ContactType } from "@/data/profile";

const BLOCKED_SCHEME = /^(javascript|data|vbscript|file|blob):/i;

export interface CheckedValue {
  value: string;
  error: string | null;
}

function withScheme(raw: string): string {
  const value = raw.trim();
  if (value.startsWith("//")) return `https:${value}`;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return `https://${value}`;
}

/** One check for Quick Add, the editor, and import. */
export function validateContactValue(type: ContactType, raw: string): CheckedValue {
  const trimmed = raw.trim();
  if (!trimmed) return { value: "", error: "Enter a value." };

  if (type === "email") {
    const email = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { value: trimmed, error: "Enter a valid email." };
    }
    return { value: email, error: null };
  }

  if (type === "phone") {
    if (/[^\d\s()+.-]/.test(trimmed)) {
      return { value: trimmed, error: "Use digits, spaces, and + ( ) - only." };
    }
    const compact = trimmed.replace(/[^\d+]/g, "");
    const digits = compact.replace(/\D/g, "");
    const pluses = compact.split("+").length - 1;
    if (digits.length < 7 || digits.length > 15 || pluses > 1 || (pluses === 1 && !compact.startsWith("+"))) {
      return { value: trimmed, error: "Enter a valid phone number." };
    }
    return { value: trimmed.replace(/\s+/g, " "), error: null };
  }

  if (type === "url") {
    if (BLOCKED_SCHEME.test(trimmed)) {
      return { value: trimmed, error: "Only http and https links are allowed." };
    }
    let parsed: URL;
    try {
      parsed = new URL(withScheme(trimmed));
    } catch {
      return { value: trimmed, error: "Enter a valid link." };
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { value: trimmed, error: "Only http and https links are allowed." };
    }
    if (!parsed.hostname || (parsed.hostname !== "localhost" && !parsed.hostname.includes("."))) {
      return { value: trimmed, error: "Enter a valid link." };
    }
    return { value: parsed.href, error: null };
  }

  return { value: trimmed, error: null };
}
