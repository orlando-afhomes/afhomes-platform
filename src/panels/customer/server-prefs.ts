import "server-only";
import { cookies, headers } from "next/headers";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { LANGUAGE_COOKIE, pickLanguage, pickTextSize, SIZE_COOKIE, type TextSize } from "./prefs";

export async function readPrefs(): Promise<{ language: PortalLanguage; size: TextSize }> {
  const [jar, sent] = await Promise.all([cookies(), headers()]);
  return {
    language: pickLanguage(jar.get(LANGUAGE_COOKIE)?.value, sent.get("accept-language")),
    size: pickTextSize(jar.get(SIZE_COOKIE)?.value),
  };
}
