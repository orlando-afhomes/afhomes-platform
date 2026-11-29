/** The only hosted project the seed may ever clear. Never read from an environment file. */
export const APPROVED_STAGING_PROJECT = "afhomes-staging";

export type SeedTarget = {
  staging: boolean;
  project: string;
  /** STAGING_PROJECT_ID from the environment file. */
  stagingProject: string | undefined;
  host: string;
  stagingPassword: string | undefined;
  /** Value of --confirm-clear=<project>. Typed by the operator; never part of an npm script. */
  confirmClear: string | undefined;
  dry: boolean;
};

/**
 * Refuses to seed anything but the local emulator or the approved staging project. Staging also needs a
 * separate confirmation, because a seed run clears every pilot table and replaces the seed sign-in accounts.
 */
export function assertSeedTarget(target: SeedTarget): void {
  if (!target.staging) {
    if (!target.project.startsWith("demo-")) throw new Error(`Refusing to seed project "${target.project}": only demo- projects are allowed.`);
    if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(target.host)) throw new Error(`Refusing to seed host "${target.host}": only the local emulator is allowed.`);
    return;
  }
  if (target.project !== APPROVED_STAGING_PROJECT) throw new Error(`Refusing to seed project "${target.project}": staging seeding is limited to "${APPROVED_STAGING_PROJECT}".`);
  if (target.stagingProject !== APPROVED_STAGING_PROJECT) throw new Error(`STAGING_PROJECT_ID must be "${APPROVED_STAGING_PROJECT}" for --staging.`);
  if (!target.stagingPassword || target.stagingPassword.length < 12) throw new Error("Set STAGING_SEED_PASSWORD to at least 12 characters before seeding staging.");
  if (!target.dry && target.confirmClear !== APPROVED_STAGING_PROJECT) {
    throw new Error(`This run clears every pilot table and replaces the seed sign-in accounts in "${APPROVED_STAGING_PROJECT}". Add --confirm-clear=${APPROVED_STAGING_PROJECT} to continue.`);
  }
}
