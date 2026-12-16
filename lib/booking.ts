/**
 * The booking pages (/book, /book/<center>; Ben, 2026-12-16): a fast "request
 * your next appointment" form per open center. hbcstaff.com's "Send text"
 * button puts the link in front of clients who have drifted off their plan.
 * Nothing here books a time: Practice Better stays the live schedule and the
 * front desk confirms every request.
 *
 * ── FIRM RULE (Ben, 2026-12-16) ────────────────────────────────────────────
 * A new client can never book an intake, a brain map or a first appointment
 * themselves from these pages, now or later. "New to HBC" is a lead, and the
 * front desk calls them. If self-booking with real time slots is ever added,
 * it is for returning clients only.
 *
 * Import-free on purpose: the form (a client component), the route and the
 * tests all read this one definition.
 */

/**
 * The centers with a booking page. Adding Franklin is the one line
 *   { slug: "franklin", name: "Franklin" },
 * — the page, its title, the sitemap, /book and the location page's link all
 * follow. The address and phone come from lib/locations.ts, so do it once
 * that record is the open center's.
 */
export const BOOKING_CENTERS = [
  { slug: "nashville", name: "Nashville" },
  { slug: "murfreesboro", name: "Murfreesboro" },
] as const;

export function bookingCenter(slug: unknown): { slug: string; name: string } | null {
  return BOOKING_CENTERS.find((c) => c.slug === slug) ?? null;
}

export function bookingPath(slug: string): string {
  return `/book/${slug}`;
}

export const BOOKING_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const BOOKING_TIMES = ["Morning", "Midday", "Afternoon"] as const;

export const BOOKING_VISITORS = ["returning", "new"] as const;
export type BookingVisitor = (typeof BOOKING_VISITORS)[number];

/** Field caps, shared by the inputs and the route. */
export const BOOKING_MAX = { name: 49, practitioner: 100, text: 500 } as const;

export type Booking = {
  center: { slug: string; name: string };
  visitor: BookingVisitor;
  lastName: string | null;
  practitioner: string | null;
  days: string[];
  times: string[];
  /** "What brings you in?" — new clients only. */
  reason: string | null;
  /** "Anything we should know?" */
  other: string | null;
};

/** A trimmed one-line answer, cut to its cap, or null. */
function line(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  return value.replace(/\s+/g, " ").trim().slice(0, max) || null;
}

/** Only the listed options, in the listed order, once each. */
function chosen(value: unknown, options: readonly string[]): string[] {
  return Array.isArray(value) ? options.filter((o) => value.includes(o)) : [];
}

/**
 * The booking page's part of a POST to /api/consultation: null when the
 * request did not come from a booking page at all, "invalid" when it says it
 * did but names no center or visitor we know.
 */
export function readBooking(body: Record<string, unknown>): Booking | null | "invalid" {
  if (body.booking_center === undefined) return null;
  const center = bookingCenter(body.booking_center);
  const visitor = BOOKING_VISITORS.find((v) => v === body.booking_visitor);
  if (!center || !visitor) return "invalid";
  // The FIRM RULE above, on the server: a new client's request carries no
  // day, time or practitioner, whatever was posted.
  const returning = visitor === "returning";
  return {
    center,
    visitor,
    lastName: line(body.last_name, BOOKING_MAX.name),
    practitioner: returning ? line(body.booking_practitioner, BOOKING_MAX.practitioner) : null,
    days: returning ? chosen(body.booking_days, BOOKING_DAYS) : [],
    times: returning ? chosen(body.booking_times, BOOKING_TIMES) : [],
    reason: returning ? null : line(body.booking_reason, BOOKING_MAX.text),
    other: line(body.note, BOOKING_MAX.text),
  };
}

/**
 * What the staff email and the hbcstaff inquiry show as the message. A
 * returning client's opens with the words REBOOKING REQUEST, which is how the
 * front desk tells it from a new lead; a new client's carries only what they
 * wrote, like any other lead.
 */
export function bookingNote(b: Booking): string | null {
  const lines =
    b.visitor === "returning"
      ? [
          `REBOOKING REQUEST: current or returning client, ${b.center.name} booking page`,
          b.practitioner && `Usually sees: ${b.practitioner}`,
          b.days.length > 0 && `Preferred days: ${b.days.join(", ")}`,
          b.times.length > 0 && `Preferred time: ${b.times.join(", ")}`,
          b.other && `Anything we should know: ${b.other}`,
        ]
      : [b.reason && `What brings them in: ${b.reason}`, b.other && `Anything we should know: ${b.other}`];
  return lines.filter(Boolean).join("\n") || null;
}
