"use client";

import { Button, Field } from "@/ui/controls";

const two = (number: number) => String(number).padStart(2, "0");
const upTo = (last: number) => Array.from({ length: last }, (_, at) => two(at + 1));
const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" });

/** A saved reading date in the reader's own order, such as 2026, Feb 2026 or Feb 18, 2026. */
export function shownDate(date: string): string {
  const [year, month, day] = date.split("-");
  if (!month) return year!;
  const at = new Date(`${year}-${month}-${day ?? "01"}T00:00:00Z`);
  return inUtc({ year: "numeric", month: "short", ...(day && { day: "numeric" }) }).format(at);
}

/** Until the year is whole, February keeps its 29th. */
const lastDay = (year: string, month: string) =>
  new Date(Date.UTC(year.length === 4 ? Number(year) : 2024, Number(month), 0)).getUTCDate();

interface ReadingDateProps {
  legend: string;
  /** As much as the reader knows: 2026, 2026-02 or 2026-02-18. While they type, the year may be missing. */
  value: string;
  onChange: (value: string) => void;
  "aria-describedby"?: string;
}

/** A date in three parts, where the year alone is enough. */
export function ReadingDate({ legend, value, onChange, ...props }: ReadingDateProps) {
  const [year = "", month = "", day = ""] = value.split("-");
  const say = (nextYear: string, nextMonth: string, nextDay: string) => {
    const isReal = nextMonth !== "" && Number(nextDay) <= lastDay(nextYear, nextMonth);
    onChange([nextYear, nextMonth, isReal ? nextDay : ""].join("-").replace(/-+$/, ""));
  };
  const today = () => {
    const now = new Date();
    say(String(now.getFullYear()), two(now.getMonth() + 1), two(now.getDate()));
  };
  return (
    <fieldset className="reading-date" {...props}>
      <legend>{legend}</legend>
      <div className="reading-date-parts">
        <Field label="Year">
          {(control) => (
            <input
              {...control}
              inputMode="numeric"
              pattern="[0-9]{4}"
              title="Use four digits, such as 2024."
              autoComplete="off"
              required={month !== ""}
              value={year}
              onChange={(event) => say(event.target.value.replace(/\D/g, "").slice(0, 4), month, day)}
            />
          )}
        </Field>
        <Field label="Month">
          {(control) => (
            <select {...control} value={month} onChange={(event) => say(year, event.target.value, day)}>
              <option value="">–</option>
              {upTo(12).map((name) => (
                <option key={name} value={name}>
                  {inUtc({ month: "short" }).format(new Date(`2024-${name}-01T00:00:00Z`))}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Day">
          {(control) => (
            <select
              {...control}
              disabled={!month}
              value={day}
              onChange={(event) => say(year, month, event.target.value)}
            >
              <option value="">–</option>
              {upTo(month ? lastDay(year, month) : 0).map((name) => (
                <option key={name} value={name}>
                  {Number(name)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Button kind="quiet" onClick={today}>
          Today
        </Button>
      </div>
    </fieldset>
  );
}
