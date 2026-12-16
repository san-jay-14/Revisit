/** A date in the user's own timezone, for example "17 Dec 2026". Empty input shows a dash. */
export function formatDate(iso: string | null, timezone: string): string {
  if (iso === null) return "–";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: timezone }).format(new Date(iso));
}
