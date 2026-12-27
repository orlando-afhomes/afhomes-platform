// Only this email domain marks a person for local sample cleanup. Names are for display.
export const SAMPLE_EMAIL_DOMAIN = "sample.afhomes.test";
export const SAMPLE_PASSWORD = "P@ssword"; // Local demo emulators only.
export const PROTECTED_SUPER_ADMIN_EMAILS = ["orlandodelacruz.afhomes@gmail.com", "claudmarsjimenez.afhomes@gmail.com"] as const;

export const isSampleEmail = (email: string | null | undefined) => email?.trim().toLowerCase().endsWith(`@${SAMPLE_EMAIL_DOMAIN}`) ?? false;
export const isProtectedEmail = (email: string | null | undefined) => PROTECTED_SUPER_ADMIN_EMAILS.some((protectedEmail) => protectedEmail === email?.trim().toLowerCase());

/** Start month of the sample allowance rate periods. The app cannot add a past month, so only the seed creates it. */
export const SAMPLE_ALLOWANCE_START = "2026-01";

/** Role rows that protect an account from sample cleanup. */
export const SUPER_ROLE_WHERE = 'role: { eq: "super_admin" }, status: { eq: "active" }';
