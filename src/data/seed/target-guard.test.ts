import { describe, expect, it } from "vitest";
import { APPROVED_STAGING_PROJECT, assertSeedTarget, type SeedTarget } from "@/data/seed/target-guard";

const staging: SeedTarget = {
  staging: true, project: APPROVED_STAGING_PROJECT, stagingProject: APPROVED_STAGING_PROJECT, host: "127.0.0.1:9399",
  stagingPassword: "a-long-staging-password", confirmClear: APPROVED_STAGING_PROJECT, dry: false,
};
const local: SeedTarget = { ...staging, staging: false, project: "demo-afhomes", stagingProject: undefined, stagingPassword: undefined, confirmClear: undefined };

describe("seed target guard", () => {
  it("accepts the approved staging project with the typed confirmation", () => {
    expect(() => assertSeedTarget(staging)).not.toThrow();
  });

  it("refuses any other project even when the environment file names it twice", () => {
    expect(() => assertSeedTarget({ ...staging, project: "afhomes-prod", stagingProject: "afhomes-prod", confirmClear: "afhomes-prod" })).toThrow(/limited to/);
    expect(() => assertSeedTarget({ ...staging, stagingProject: "afhomes-prod" })).toThrow(/STAGING_PROJECT_ID/);
  });

  it("needs the separate confirmation before clearing, but not for a dry run", () => {
    expect(() => assertSeedTarget({ ...staging, confirmClear: undefined })).toThrow(/--confirm-clear=afhomes-staging/);
    expect(() => assertSeedTarget({ ...staging, confirmClear: "yes" })).toThrow(/--confirm-clear/);
    expect(() => assertSeedTarget({ ...staging, confirmClear: undefined, dry: true })).not.toThrow();
  });

  it("requires a long staging password", () => {
    expect(() => assertSeedTarget({ ...staging, stagingPassword: "short" })).toThrow(/STAGING_SEED_PASSWORD/);
  });

  it("keeps local seeding to demo projects on the local emulator", () => {
    expect(() => assertSeedTarget(local)).not.toThrow();
    expect(() => assertSeedTarget({ ...local, project: "afhomes-staging" })).toThrow(/demo-/);
    expect(() => assertSeedTarget({ ...local, host: "db.example.com:443" })).toThrow(/local emulator/);
  });
});
