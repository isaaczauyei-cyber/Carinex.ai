export const REF_STORAGE_KEY = "carinex_ref";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Only lowercase letters, numbers, dash and underscore, up to 32 characters.
export function cleanRefCode(value: string | null | undefined): string | null {
  const code = (value || "").trim().toLowerCase();
  return /^[a-z0-9_-]{1,32}$/.test(code) ? code : null;
}

// The code from this link, or one saved in the last 30 days. Browser only.
export function readReferralCode(): string | null {
  try {
    const fromUrl = cleanRefCode(new URLSearchParams(window.location.search).get("ref"));
    if (fromUrl) return fromUrl;
    const saved = JSON.parse(window.localStorage.getItem(REF_STORAGE_KEY) || "null");
    if (saved && typeof saved.savedAt === "number" && Date.now() - saved.savedAt < THIRTY_DAYS_MS) return cleanRefCode(saved.code);
  } catch {
    // ignore
  }
  return null;
}
