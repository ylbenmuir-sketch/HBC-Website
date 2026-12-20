// Unit tests for lib/self-booking.ts (/book/visit; Ben, 2026-12-19): the
// token leaves the address bar and is never part of what GA or Meta can read,
// every API answer maps to the right screen, and days are the clinic's own.
// Invented names only.
// Run: npm test   (plain `node --test`; Node strips the types from the .ts)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    const local = !ctx.parentURL?.includes("/node_modules/");
    if (local && spec.startsWith(".") && !/\.(ts|tsx|js|mjs|cjs|json)$/.test(spec)) return next(`${spec}.ts`, ctx);
    return next(spec, ctx);
  },
});

const S = await import("./self-booking.ts");
const { metaBlockedPath, metaAllowedPath } = await import("./meta.ts");
const { ASSISTANT_SUPPRESSED_ROUTES, MOBILE_BAR_SUPPRESSED_ROUTES } = await import("./site-config.ts");
const { cleanPath } = await import("./analytics.ts");

const clinic = { name: "Harmonized Brain Centers Nashville", address: "100 Example Way, Nashville, TN 37000", phone: "615-555-0100", timezone: "America/Chicago" };
const people = { client: { firstName: "Wren" }, practitioner: { firstName: "Avery" }, clinic };
const slot = (startsAt, date, time) => ({ startsAt, endsAt: new Date(Date.parse(startsAt) + 30 * 60_000).toISOString(), date, time });
const slots = [
  slot("2027-01-06T15:00:00.000Z", "2027-01-06", "9:00 AM"),
  slot("2027-01-05T16:00:00.000Z", "2027-01-05", "10:00 AM"),
  slot("2027-01-05T16:30:00.000Z", "2027-01-05", "10:30 AM"),
];

function fakeWindow(pathname, search, stored = {}) {
  const store = { ...stored };
  const win = {
    location: { pathname, search },
    history: {
      state: { kept: true },
      replaced: [],
      replaceState(state, _unused, url) {
        this.replaced.push({ state, url });
        win.location.search = "";
        win.location.pathname = url;
      },
    },
    sessionStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => void (store[k] = v),
      removeItem: (k) => void delete store[k],
    },
    store,
  };
  return win;
}

test("the API base defaults to HBCStaff's production API", () => {
  assert.equal(S.SELF_BOOKING_ENDPOINT, "https://hbc-api.fly.dev/api/self-booking");
});

test("tokenFromSearch: the t parameter, trimmed; nothing for a missing, empty or absurd one", () => {
  assert.equal(S.tokenFromSearch("?t=abc.DEF-123"), "abc.DEF-123");
  assert.equal(S.tokenFromSearch("?utm_source=sms&t=%20abc%20"), "abc");
  for (const bad of ["", "?", "?t=", "?t=%20", "?x=1", `?t=${"a".repeat(513)}`, null, 5]) assert.equal(S.tokenFromSearch(bad), null, String(bad));
});

test("takeVisitToken: the token leaves the address bar and is kept for the tab", () => {
  const win = fakeWindow("/book/visit", "?t=tok-one&utm_source=sms");
  assert.equal(S.takeVisitToken(win), "tok-one");
  assert.deepEqual(win.history.replaced, [{ state: { kept: true }, url: "/book/visit" }]);
  assert.equal(win.location.search, "");
  // Called again (the GA tag and the page both call it): same token, no second rewrite.
  assert.equal(S.takeVisitToken(win), "tok-one");
  assert.equal(win.history.replaced.length, 1);
  // A reload in the same tab: nothing in the address, the tab still has it.
  S.forgetVisitToken(fakeWindow("/book/visit", ""));
  assert.equal(S.takeVisitToken(fakeWindow("/book/visit", "", win.store)), "tok-one");
  // HBCStaff says the link is no good: forgotten everywhere.
  S.forgetVisitToken(win);
  assert.equal(S.takeVisitToken(fakeWindow("/book/visit", "", win.store)), null);
});

test("takeVisitToken: a newer link in the address wins over the remembered one", () => {
  const first = fakeWindow("/book/visit", "?t=old");
  S.takeVisitToken(first);
  const second = fakeWindow("/book/visit", "?t=new", first.store);
  assert.equal(S.takeVisitToken(second), "new");
  S.forgetVisitToken(second);
});

test("takeVisitToken: no token, no API call to make; and a no-op off /book/visit", () => {
  const bare = fakeWindow("/book/visit", "");
  assert.equal(S.takeVisitToken(bare), null);
  assert.equal(bare.history.replaced.length, 0);
  // A query with no token is still cleared from the address.
  const other = fakeWindow("/book/visit", "?x=1");
  assert.equal(S.takeVisitToken(other), null);
  assert.equal(other.history.replaced.length, 1);
  for (const path of ["/", "/book", "/book/nashville", "/contact"]) {
    const win = fakeWindow(path, "?t=tok");
    assert.equal(S.takeVisitToken(win), null, path);
    assert.equal(win.history.replaced.length, 0, path);
    assert.deepEqual(win.store, {}, path);
  }
  assert.equal(S.takeVisitToken(undefined), null);
});

test("what GA can read never holds the token", () => {
  assert.equal(cleanPath("/book/visit?t=secret"), "/book/visit");
  assert.equal(S.withoutQuery("https://harmonizedbraincenterstn.com/book/visit?t=secret#x"), "https://harmonizedbraincenterstn.com/book/visit");
  // The GA tag clears the address before it is switched on.
  const tag = readFileSync(new URL("../components/Analytics.tsx", import.meta.url), "utf8");
  assert.ok(tag.indexOf("takeVisitToken();") > 0 && tag.indexOf("takeVisitToken();") < tag.indexOf("setActive(analyticsActive())"));
});

test("/book/visit is blocked for Meta and has no assistant or phone action bar", () => {
  assert.equal(metaBlockedPath(S.SELF_BOOKING_PATH), true);
  assert.equal(metaAllowedPath(S.SELF_BOOKING_PATH), false);
  for (const list of [ASSISTANT_SUPPRESSED_ROUTES, MOBILE_BAR_SUPPRESSED_ROUTES]) {
    assert.ok(list.some((p) => S.SELF_BOOKING_PATH.startsWith(`${p}/`)));
  }
});

test("/book/visit is hidden: not a registered page (so not in the sitemap), noindex, linked from nowhere", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  assert.equal(read("./pages.ts").includes("/book/visit"), false);
  assert.match(read("../app/book/visit/page.tsx"), /robots: \{ index: false, follow: false/);
  assert.match(read("../next.config.ts"), /source: "\/book\/visit",\s+headers: \[\s+\{ key: "X-Robots-Tag", value: "noindex, nofollow" \}/);
  for (const p of ["../components/Header.tsx", "../components/Footer.tsx", "../components/SlimFooter.tsx", "../components/BookingForm.tsx", "../app/book/page.tsx", "./nav.ts"]) {
    let source = "";
    try {
      source = read(p);
    } catch {
      continue;
    }
    assert.equal(source.includes("/book/visit"), false, p);
  }
});

test("200 ok: ready, slots in time order, startsAt untouched", () => {
  const out = S.readOutcome(200, { code: "ok", ...people, slots });
  assert.equal(out.kind, "ready");
  assert.deepEqual(out.slots.map((s) => s.startsAt), ["2027-01-05T16:00:00.000Z", "2027-01-05T16:30:00.000Z", "2027-01-06T15:00:00.000Z"]);
  assert.deepEqual(out.details, { clientName: "Wren", practitionerName: "Avery", clinic });
});

test("200 no_slots, and an ok with nothing usable in it: no open times", () => {
  assert.deepEqual(S.readOutcome(200, { code: "no_slots", ...people, slots: [] }), { kind: "no_slots", details: { clientName: "Wren", practitionerName: "Avery", clinic } });
  assert.equal(S.readOutcome(200, { code: "ok", ...people, slots: [] }).kind, "no_slots");
  assert.equal(S.readOutcome(200, { code: "ok", ...people, slots: [{ startsAt: "nonsense", date: "2027-01-05", time: "10:00 AM" }] }).kind, "no_slots");
});

test("a null address and phone are fine", () => {
  const out = S.readOutcome(200, { code: "ok", ...people, clinic: { ...clinic, address: null, phone: null }, slots });
  assert.equal(out.kind, "ready");
  assert.equal(out.details.clinic.address, null);
  assert.equal(out.details.clinic.phone, null);
});

test("201 booked", () => {
  const visit = slots[1];
  assert.deepEqual(S.readOutcome(201, { code: "booked", ...people, visit }), { kind: "booked", details: { clientName: "Wren", practitionerName: "Avery", clinic }, visit });
  assert.equal(S.readOutcome(201, { code: "booked", ...people }).kind, "failed");
});

test("every refusal has its screen", () => {
  const refused = (status, code) => S.readOutcome(status, { code, error: "A safe sentence." });
  assert.deepEqual(refused(403, "self_booking_off"), { kind: "refused", code: "self_booking_off" });
  assert.deepEqual(refused(403, "not_eligible"), { kind: "refused", code: "not_eligible" });
  assert.deepEqual(refused(404, "invalid_link"), { kind: "refused", code: "invalid_link" });
  assert.deepEqual(refused(400, "bad_request"), { kind: "refused", code: "invalid_link" });
  assert.deepEqual(refused(409, "already_booked"), { kind: "refused", code: "already_booked" });
  assert.deepEqual(refused(409, "slot_taken"), { kind: "slot_taken" });
  assert.deepEqual(refused(429, "rate_limited"), { kind: "refused", code: "rate_limited" });
  // A refusal with no readable body falls back on the status.
  assert.deepEqual(S.readOutcome(429, null), { kind: "refused", code: "rate_limited" });
  assert.deepEqual(S.readOutcome(404, "<html>"), { kind: "refused", code: "invalid_link" });
});

test("anything else is the retry screen", () => {
  for (const [status, body] of [[500, null], [502, "<html>"], [200, null], [200, { code: "surprise" }], [403, {}]]) {
    assert.deepEqual(S.readOutcome(status, body), { kind: "failed" }, `${status}`);
  }
});

test("days are the clinic's calendar days, whatever zone the phone is in", () => {
  assert.deepEqual(S.dayLabels("2027-01-05"), { date: "2027-01-05", weekday: "Tue", weekdayLong: "Tuesday", monthDay: "Jan 5", long: "Tuesday, January 5" });
  assert.equal(S.dayLabels("2028-02-29").long, "Tuesday, February 29");
  const days = S.groupByDay(S.readOutcome(200, { code: "ok", ...people, slots }).slots);
  assert.deepEqual(days.map((d) => [d.date, d.slots.map((s) => s.time)]), [["2027-01-05", ["10:00 AM", "10:30 AM"]], ["2027-01-06", ["9:00 AM"]]]);
});

test("zone label, visit length and phone links", () => {
  assert.equal(S.zoneLabel("America/Chicago"), "CT");
  assert.equal(S.zoneLabel("America/Denver"), "America/Denver");
  assert.equal(S.visitMinutes(slots[0]), 30);
  assert.equal(S.visitMinutes({ ...slots[0], endsAt: "" }), 30);
  assert.equal(S.visitMinutes(undefined), 30);
  assert.deepEqual(S.phoneLink("615-555-0100"), { display: "(615) 555-0100", tel: "+16155550100" });
  assert.deepEqual(S.phoneLink("+1 (615) 555-0100"), { display: "(615) 555-0100", tel: "+16155550100" });
  assert.equal(S.phoneLink(null), null);
  assert.equal(S.phoneLink("call us"), null);
});

test("the calendar file: UTC instants, the practitioner and the center, never the client", () => {
  const details = S.readOutcome(200, { code: "ok", ...people, slots }).details;
  const ics = S.visitIcs(details, slots[1], new Date("2026-12-19T12:00:00Z"));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nDTSTART:20270105T160000Z\r\n/);
  assert.match(ics, /\r\nDTEND:20270105T163000Z\r\n/);
  assert.match(ics, /\r\nSUMMARY:LENS Neurofeedback with Avery\r\n/);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /LOCATION:Harmonized Brain Centers Nashville\\, 100 Example Way\\, Nashville\\, TN 37000/);
  assert.match(unfolded, /Need to reschedule\? Call \(615\) 555-0100\./);
  assert.equal(ics.includes("Wren"), false);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.match(S.icsHref(ics), /^data:text\/calendar;charset=utf-8,BEGIN%3AVCALENDAR/);
});
