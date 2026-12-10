// Event time helpers shared by Convex functions and the Next.js app.
//
// Events store a calendar day (`startDate`, usually "YYYY-MM-DD", sometimes a
// UTC-midnight timestamp) plus wall-clock "HH:MM" times in the event's IANA
// time zone. These helpers turn that into real instants so reminders fire at
// the right moment and calendar files land at the right time. Formatting is
// done by hand so the server (emails) and the browser always agree.

const HOUR_MS = 3_600_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type EventTimeFields = {
  startDate: string | number;
  startDateMs?: number;
  startTime: string;
  endDate: string | number;
  endDateMs?: number;
  endTime: string;
  timezone: string;
};

type Day = { y: number; mo: number; d: number };

export function parseHHMM(value: string): { h: number; m: number } | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return { h, m };
}

function dayOf(date: string | number, fallbackMs?: number): Day | null {
  if (typeof date === "string") {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
    if (iso) return { y: Number(iso[1]), mo: Number(iso[2]) - 1, d: Number(iso[3]) };
    const asNum = Number(date);
    if (date.trim() !== "" && Number.isFinite(asNum)) return dayOf(asNum);
  } else if (Number.isFinite(date)) {
    const dt = new Date(date);
    return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth(), d: dt.getUTCDate() };
  }
  if (fallbackMs !== undefined) return dayOf(fallbackMs);
  return null;
}

/** Offset in ms of `timeZone` from UTC at `instant` (positive east of UTC). */
function zoneOffsetMs(instant: number, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
    return asUtc - Math.floor(instant / 1000) * 1000;
  } catch {
    // Unknown zone or no time zone data: treat as UTC rather than fail.
    return 0;
  }
}

/** The instant a local wall-clock time happens in `timeZone`. */
export function zonedTimeToInstant(day: Day, h: number, m: number, timeZone: string): number {
  const guess = Date.UTC(day.y, day.mo, day.d, h, m);
  let result = guess - zoneOffsetMs(guess, timeZone);
  result = guess - zoneOffsetMs(result, timeZone); // settles daylight-saving edges
  return result;
}

export function eventStartInstant(event: EventTimeFields): number | null {
  const day = dayOf(event.startDate, event.startDateMs);
  if (!day) return null;
  const t = parseHHMM(event.startTime) ?? { h: 9, m: 0 };
  return zonedTimeToInstant(day, t.h, t.m, event.timezone);
}

export function eventEndInstant(event: EventTimeFields): number | null {
  const start = eventStartInstant(event);
  if (start === null) return null;
  const day = dayOf(event.endDate, event.endDateMs);
  const t = parseHHMM(event.endTime);
  if (!day || !t) return start + 2 * HOUR_MS;
  const end = zonedTimeToInstant(day, t.h, t.m, event.timezone);
  return end > start ? end : start + 2 * HOUR_MS;
}

/** "6:00 PM" from "18:00". */
export function formatClock(value: string): string {
  const t = parseHHMM(value);
  if (!t) return value;
  const suffix = t.h >= 12 ? "PM" : "AM";
  const h12 = t.h % 12 === 0 ? 12 : t.h % 12;
  return `${h12}:${String(t.m).padStart(2, "0")} ${suffix}`;
}

/** "Sat, May 16, 2026" for a stored event day. */
export function formatEventDay(date: string | number, fallbackMs?: number): string {
  const day = dayOf(date, fallbackMs);
  if (!day) return String(date);
  const dt = new Date(Date.UTC(day.y, day.mo, day.d));
  return `${WEEKDAYS[dt.getUTCDay()]}, ${MONTHS[day.mo]} ${day.d}, ${day.y}`;
}

const ZONE_LABELS: Record<string, string> = {
  "America/New_York": "Eastern",
  "America/Chicago": "Central",
  "America/Denver": "Mountain",
  "America/Phoenix": "Arizona",
  "America/Los_Angeles": "Pacific",
  "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawaii",
};

/** "Sat, May 16, 2026, 6:00 PM to 9:00 PM Central" */
export function formatEventWhen(event: EventTimeFields): string {
  const startDay = formatEventDay(event.startDate, event.startDateMs);
  const endDay = formatEventDay(event.endDate, event.endDateMs);
  const zone = ZONE_LABELS[event.timezone] ?? event.timezone;
  const times =
    startDay === endDay
      ? `${formatClock(event.startTime)} to ${formatClock(event.endTime)}`
      : `${formatClock(event.startTime)} to ${endDay}, ${formatClock(event.endTime)}`;
  return `${startDay}, ${times} ${zone}`;
}
