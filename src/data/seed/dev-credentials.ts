export type SeedPortal = "admin" | "staff" | "sales";

export type SeedAccount = { email: string; password: string; identityId: string; portal: SeedPortal };

/** The single administrator used by the clean local emulator seed. */
export const CLEAN_SEED_ACCOUNT: SeedAccount = {
  email: "orlandodelacruz@afhomes.com.ph",
  password: "Afhomes@2026",
  identityId: "dev-super-admin",
  portal: "admin",
};
