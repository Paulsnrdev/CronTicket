// "auto" follows the visitor's device; light and dark let the organizer match their own site.
export const EMBED_THEMES = ["auto", "light", "dark"] as const;
export type EmbedTheme = (typeof EMBED_THEMES)[number];

export function readTheme(value: unknown): EmbedTheme {
  return EMBED_THEMES.find((theme) => theme === value) ?? "auto";
}

// An embed URL that keeps the theme across pages.
export function embedUrl(path: string, theme: EmbedTheme, params: Record<string, string> = {}): string {
  const search = new URLSearchParams(theme === "auto" ? params : { ...params, theme });
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
