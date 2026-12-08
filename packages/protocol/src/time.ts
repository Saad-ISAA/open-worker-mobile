/**
 * Parses a server timestamp to epoch milliseconds (NaN when unreadable).
 *
 * Session times come from SQLite's CURRENT_TIMESTAMP: "2026-12-08 17:54:33", which is UTC
 * but carries no zone. JavaScript reads such a string as local time, which shifts every
 * age by the device's UTC offset, so a zone-less value is read as UTC here. Values with
 * a zone ("Z", "+03:00") are read as given.
 */
export function parseServerTime(value: string | null | undefined): number {
  if (!value) return NaN;
  const v = value.trim();
  const naive = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(v);
  return Date.parse(naive ? `${naive[1]}T${naive[2]}Z` : v);
}
