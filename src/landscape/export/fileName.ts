import { localDateTime } from "../../impact/report";

/** architecture-<env>-<yyyy-mm-dd>.<ext>, the date local to timeZone, env reduced to safe characters. */
export function exportFileName(env: string, ext: string, at: Date, timeZone: string): string {
  const safe = env.replace(/[^A-Za-z0-9._-]/g, "-");
  return `architecture-${safe}-${localDateTime(at, timeZone).date}.${ext}`;
}
