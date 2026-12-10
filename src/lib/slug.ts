import { AppError } from "@/lib/errors";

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

// The first free slug for `name`: the plain slug, then a few tries with a random suffix.
export async function availableSlug(name: string, fallback: string, isTaken: (slug: string) => Promise<boolean>): Promise<string> {
  const base = slugify(name) || fallback;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${slugSuffix()}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new AppError("CONFLICT", "Couldn't create a unique link. Try a different name.");
}
