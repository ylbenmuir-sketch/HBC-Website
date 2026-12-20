/**
 * /book/visit — a returning client books their own next LENS visit from the
 * personal 14-day link HBCStaff texts them (Ben, 2026-12-19). The page is the
 * browser side only: it reads the link's token, asks HBCStaff's API for that
 * client's open times, and posts the one they pick. Nothing is saved on this
 * site, no route of ours is called, and no email or text is sent from here.
 *
 * ── FIRM RULE (Ben, 2026-12-16; repeated 2026-12-19) ───────────────────────
 * New clients can NEVER self-book online. /book/visit is strictly for
 * returning LENS clients who received a personal 14-day link from HBCStaff.
 * The token is the only way in, HBCStaff decides who gets one, and a visitor
 * without one sees phone numbers and the request pages (/book), never a
 * schedule. Nothing on this page may ever offer a first visit, an intake or
 * a brain map.
 *
 * The token is a credential:
 *   - It goes to HBCStaff's API and nowhere else: not GA, not Meta (the page
 *     is under /book, a META_BLOCKED_PATHS prefix), not the tap log, not a
 *     console line, not a route of ours.
 *   - `takeVisitToken` lifts it out of the address bar before any measurement
 *     tag can read the page address, so GA's page view is /book/visit alone.
 *     components/Analytics.tsx calls it ahead of turning GA on, and the page
 *     calls it again; whichever runs first does the work.
 *   - It is kept for the tab (sessionStorage) so a reload still works, and
 *     dropped once HBCStaff says the link is no good.
 *
 * Import-free on purpose: the page (a client component), the GA tag and the
 * tests all read this one definition.
 */

export const SELF_BOOKING_PATH = "/book/visit";

/** HBCStaff's API. The variable is optional and only for pointing a test
 *  build somewhere else; production uses the default. */
export const SELF_BOOKING_API_BASE = (process.env.NEXT_PUBLIC_HBC_API_URL || "https://hbc-api.fly.dev").replace(/\/+$/, "");
export const SELF_BOOKING_ENDPOINT = `${SELF_BOOKING_API_BASE}/api/self-booking`;

const TOKEN_STORE_KEY = "hbc-visit-link";
const TOKEN_MAX = 512;

/** The `t` of a query string: trimmed, or null when missing, empty or absurd. */
export function tokenFromSearch(search: unknown): string | null {
  if (typeof search !== "string") return null;
  let t: string | null;
  try {
    t = new URLSearchParams(search).get("t");
  } catch {
    return null;
  }
  t = t?.trim() ?? "";
  return t.length > 0 && t.length <= TOKEN_MAX ? t : null;
}

/** The address with every query parameter and fragment gone. */
export function withoutQuery(href: unknown): string {
  return typeof href === "string" ? href.split(/[?#]/)[0] : "";
}

type TokenWindow = {
  location: { pathname: string; search: string };
  history: { state: unknown; replaceState: (state: unknown, unused: string, url: string) => void };
  sessionStorage: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void };
};

let heldToken: string | null = null;

/**
 * The visitor's token, with the address bar left clean. On /book/visit only:
 * a `t` in the address is remembered (in memory and for the tab) and the
 * whole query string is then removed from the address, so nothing that reads
 * `location` afterwards can see it. With no `t` in the address, the one
 * remembered for this tab is returned. Safe to call any number of times, and
 * a no-op anywhere else on the site.
 */
export function takeVisitToken(win: TokenWindow | undefined = typeof window === "undefined" ? undefined : (window as unknown as TokenWindow)): string | null {
  if (!win || win.location.pathname.replace(/\/+$/, "") !== SELF_BOOKING_PATH) return null;
  const fromUrl = tokenFromSearch(win.location.search);
  if (fromUrl) {
    heldToken = fromUrl;
    try {
      win.sessionStorage.setItem(TOKEN_STORE_KEY, fromUrl);
    } catch {
      // Private mode or storage off: the token still works until a reload.
    }
  }
  if (win.location.search) {
    try {
      win.history.replaceState(win.history.state, "", SELF_BOOKING_PATH);
    } catch {
      // Nothing to do; the page still works.
    }
  }
  if (heldToken) return heldToken;
  try {
    const stored = win.sessionStorage.getItem(TOKEN_STORE_KEY);
    heldToken = stored && stored.length <= TOKEN_MAX ? stored : null;
  } catch {
    heldToken = null;
  }
  return heldToken;
}

/** HBCStaff said the link is no good: stop remembering it. */
export function forgetVisitToken(win: TokenWindow | undefined = typeof window === "undefined" ? undefined : (window as unknown as TokenWindow)): void {
  heldToken = null;
  try {
    win?.sessionStorage.removeItem(TOKEN_STORE_KEY);
  } catch {
    // ignore
  }
}

// ── What the API answers ────────────────────────────────────────────────────

export type Slot = { startsAt: string; endsAt: string; date: string; time: string };
export type Clinic = { name: string; address: string | null; phone: string | null; timezone: string };
export type Details = { clientName: string; practitionerName: string; clinic: Clinic };

/** The refusals the page has a screen for. */
export const REFUSALS = ["self_booking_off", "not_eligible", "invalid_link", "already_booked", "rate_limited"] as const;
export type Refusal = (typeof REFUSALS)[number];

export type Outcome =
  | { kind: "ready"; details: Details; slots: Slot[] }
  | { kind: "no_slots"; details: Details | null }
  | { kind: "booked"; details: Details; visit: Slot }
  | { kind: "slot_taken" }
  | { kind: "refused"; code: Refusal }
  /** No answer, or one this page does not understand. */
  | { kind: "failed" };

const text = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
};
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

function readSlot(v: unknown): Slot | null {
  const s = obj(v);
  const startsAt = typeof s.startsAt === "string" ? s.startsAt : "";
  const endsAt = typeof s.endsAt === "string" ? s.endsAt : "";
  const date = typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : "";
  const time = text(s.time, 20);
  if (!startsAt || !date || !time || Number.isNaN(Date.parse(startsAt))) return null;
  // startsAt is kept exactly as sent: the booking post must copy it unchanged.
  return { startsAt, endsAt, date, time };
}

function readDetails(body: Record<string, unknown>): Details | null {
  const clinic = obj(body.clinic);
  const clinicName = text(clinic.name);
  const clientName = text(obj(body.client).firstName, 60);
  const practitionerName = text(obj(body.practitioner).firstName, 60);
  if (!clinicName || !clientName || !practitionerName) return null;
  return {
    clientName,
    practitionerName,
    clinic: {
      name: clinicName,
      address: text(clinic.address, 300),
      phone: text(clinic.phone, 40),
      timezone: text(clinic.timezone, 60) ?? "America/Chicago",
    },
  };
}

/**
 * One HTTP answer → what the page shows. The `code` decides, with the status
 * as a fallback for a refusal that arrives without a body we can read (a
 * proxy's 429, say). A refusal's `error` sentence is not used: every screen
 * has its own wording.
 */
export function readOutcome(status: number, body: unknown): Outcome {
  const b = obj(body);
  const code = typeof b.code === "string" ? b.code : "";
  if (status === 200 && (code === "ok" || code === "no_slots")) {
    const details = readDetails(b);
    const slots = (Array.isArray(b.slots) ? b.slots : []).map(readSlot).filter((s): s is Slot => s !== null);
    if (code === "no_slots" || slots.length === 0) return { kind: "no_slots", details };
    if (!details) return { kind: "failed" };
    slots.sort((x, y) => Date.parse(x.startsAt) - Date.parse(y.startsAt));
    return { kind: "ready", details, slots };
  }
  if (status === 201 && code === "booked") {
    const details = readDetails(b);
    const visit = readSlot(b.visit);
    return details && visit ? { kind: "booked", details, visit } : { kind: "failed" };
  }
  if (code === "slot_taken") return { kind: "slot_taken" };
  // A bad request is, to the client, a link that does not work (the page
  // only ever sends the token and a time HBCStaff itself listed).
  if (code === "bad_request" || code === "invalid_link" || (!code && (status === 400 || status === 404))) {
    return { kind: "refused", code: "invalid_link" };
  }
  if ((REFUSALS as readonly string[]).includes(code)) return { kind: "refused", code: code as Refusal };
  if (status === 429) return { kind: "refused", code: "rate_limited" };
  return { kind: "failed" };
}

// ── Showing it ──────────────────────────────────────────────────────────────

export type Day = { date: string; weekday: string; weekdayLong: string; monthDay: string; long: string; slots: Slot[] };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * "2027-01-05" → its labels. Arithmetic on the calendar date itself, never
 * through the visitor's own time zone: the API's `date` is already the
 * clinic's local day, and a phone set to another zone must show the same one.
 */
export function dayLabels(date: string): Omit<Day, "slots"> {
  const [y, m, d] = date.split("-").map(Number);
  const weekdayLong = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
  const month = MONTHS[m - 1] ?? "";
  return {
    date,
    weekday: weekdayLong.slice(0, 3),
    weekdayLong,
    monthDay: `${month.slice(0, 3)} ${d}`,
    long: `${weekdayLong}, ${month} ${d}`,
  };
}

/** The open times, one group per clinic-local day, in order. */
export function groupByDay(slots: Slot[]): Day[] {
  const days = new Map<string, Slot[]>();
  for (const slot of slots) days.set(slot.date, [...(days.get(slot.date) ?? []), slot]);
  return [...days.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([date, list]) => ({ ...dayLabels(date), slots: list }));
}

/** "CT" for the centers' own zone; any other zone is named as the API names it. */
export function zoneLabel(timezone: string): string {
  return timezone === "America/Chicago" ? "CT" : timezone;
}

/** Whole minutes between the two instants, or 30 (a LENS visit) when unreadable. */
export function visitMinutes(slot: Slot | undefined): number {
  const ms = slot ? Date.parse(slot.endsAt) - Date.parse(slot.startsAt) : NaN;
  const minutes = Math.round(ms / 60_000);
  return Number.isFinite(minutes) && minutes > 0 && minutes <= 240 ? minutes : 30;
}

/** A phone number as the API sent it → a link. US numbers get the site's "(615) 331-8762" shape. */
export function phoneLink(raw: string | null | undefined): { display: string; tel: string } | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length === 10) return { display: `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`, tel: `+1${ten}` };
  return digits.length >= 7 ? { display: raw, tel: raw.trim().startsWith("+") ? `+${digits}` : digits } : null;
}

// ── Add to Calendar ─────────────────────────────────────────────────────────

/** 20270105T160000Z */
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
/** RFC 5545 text: escape \ ; , and newlines. */
const escText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** Fold at 75 octets, never inside a character. */
function fold(line: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let rest = line;
  while (bytes(rest) > 75) {
    let n = Math.min(75, rest.length);
    while (bytes(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n));
    rest = ` ${rest.slice(n)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/**
 * The booked visit as a calendar file, made in the browser (a route of ours
 * would put the visit in a URL and a log). Times are the API's own instants
 * in UTC, which every calendar shows in the reader's zone. It names the
 * practitioner and the center, not the client.
 */
export function visitIcs(details: Details, visit: Slot, now: Date = new Date()): string {
  const start = new Date(visit.startsAt);
  const endMs = Date.parse(visit.endsAt);
  const end = new Date(Number.isNaN(endMs) || endMs <= start.getTime() ? start.getTime() + 30 * 60_000 : endMs);
  const phone = phoneLink(details.clinic.phone);
  const description = [`LENS Neurofeedback with ${details.practitionerName} at ${details.clinic.name}.`, phone && `Need to reschedule? Call ${phone.display}.`]
    .filter(Boolean)
    .join("\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Harmonized Brain Centers//Visit//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:hbc-visit-${stamp(start)}@harmonizedbraincenterstn.com`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escText(`LENS Neurofeedback with ${details.practitionerName}`)}`,
    `LOCATION:${escText([details.clinic.name, details.clinic.address].filter(Boolean).join(", "))}`,
    `DESCRIPTION:${escText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** The file as a link target: works as a download and opens the calendar sheet on an iPhone. */
export function icsHref(ics: string): string {
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}
