// Which database scripts/live-sample.ts may touch.
export const LIVE_PROJECT = "afhomes-platform";
/** The disposable test emulator from firebase.test.json, used to rehearse. */
export const REHEARSAL_HOST = "127.0.0.1:9596";

export type LiveTarget = { live: boolean; project: string; apply: boolean; remove: boolean };

/** No --project means the rehearsal emulator; the live database has to be named in full. */
export function liveTarget(args: readonly string[]): LiveTarget {
  let project: string | undefined;
  let apply = false;
  let remove = false;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--apply") apply = true;
    else if (args[index] === "--remove") remove = true;
    else if (args[index] === "--project") project = args[(index += 1)] ?? "";
    else throw new Error(`Unsupported argument: ${args[index]}.`);
  }
  if (project !== undefined && project !== LIVE_PROJECT) throw new Error(`Only --project ${LIVE_PROJECT} is allowed.`);
  return { live: project === LIVE_PROJECT, project: project ?? "demo-afhomes", apply, remove };
}
