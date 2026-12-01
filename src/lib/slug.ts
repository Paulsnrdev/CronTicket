const MAX_LENGTH = 60;

// "Lagos Live! Afrobeats" → "lagos-live-afrobeats". Accents are folded (é → e).
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_LENGTH)
    .replace(/-+$/, "");
}

// Short random suffix for when a slug is already taken.
export function slugSuffix(): string {
  return Math.random().toString(36).slice(2, 6);
}
