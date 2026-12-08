export type SeedTarget = {
  project: string;
  host: string;
};

/** Refuses to seed anything but a demo- project on the local emulator. */
export function assertSeedTarget(target: SeedTarget): void {
  if (!target.project.startsWith("demo-")) throw new Error(`Refusing to seed project "${target.project}": only demo- projects are allowed.`);
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(target.host)) throw new Error(`Refusing to seed host "${target.host}": only the local emulator is allowed.`);
}
