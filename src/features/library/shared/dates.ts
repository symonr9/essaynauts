const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" });

export const monthName = (month: string) =>
  inUtc({ month: "short" }).format(new Date(`2024-${month}-01T00:00:00Z`));

/** A date the reader gave, in their own order, such as 2026, Feb 2026 or Feb 18, 2026. */
export function shownDate(date: string): string {
  const [year, month, day] = date.split("-");
  if (!month) return year!;
  const at = new Date(`${year}-${month}-${day ?? "01"}T00:00:00Z`);
  return inUtc({ year: "numeric", month: "short", ...(day && { day: "numeric" }) }).format(at);
}

/** The reader's day of a moment the app recorded, in the same style. */
export const shownDay = (at: string) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });
