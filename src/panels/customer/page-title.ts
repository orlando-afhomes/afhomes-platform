import "server-only";
import type { Metadata } from "next";
import { portalTranslate, type PortalTextKey } from "@/modules/customer-portal/text";
import { readPrefs } from "./server-prefs";

/** The browser tab and page change announcement in the member's language. It never carries a member's name. */
export const pageTitle = (key: PortalTextKey) => async (): Promise<Metadata> => ({ title: portalTranslate((await readPrefs()).language)(key) });
