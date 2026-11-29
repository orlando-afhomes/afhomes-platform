/**
 * The Help Center opens Google Forms. Only Google Forms links are accepted, so a
 * misconfigured environment value can never become an open redirect or a foreign page.
 */
const GOOGLE_FORMS_HOSTS = new Set(["docs.google.com", "forms.gle"]);

export function parseGoogleFormsUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!GOOGLE_FORMS_HOSTS.has(url.hostname.toLowerCase())) return null;
  // docs.google.com hosts many products; a form link always lives under /forms/.
  if (url.hostname.toLowerCase() === "docs.google.com" && !url.pathname.startsWith("/forms/")) return null;
  return url.toString();
}
