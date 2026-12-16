// Unit tests for the booking pages' rules (lib/booking.ts). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingNote, readBooking } from "./booking.ts";

const base = { booking_center: "nashville", first_name: "Test", last_name: "Person" };
const schedule = { booking_practitioner: " Sam ", booking_days: ["Wed", "Mon", "Sun"], booking_times: ["Morning"] };

test("a request with no booking_center is not a booking", () => {
  assert.equal(readBooking({ first_name: "Test", booking_visitor: "returning" }), null);
});

test("an unknown center or visitor is refused", () => {
  assert.equal(readBooking({ ...base, booking_center: "franklin", booking_visitor: "new" }), "invalid");
  assert.equal(readBooking(base), "invalid");
  assert.equal(readBooking({ ...base, booking_visitor: "intake" }), "invalid");
});

test("returning: the message opens with the rebooking label and lists what was asked for", () => {
  const b = readBooking({ ...base, ...schedule, booking_visitor: "returning", note: "After 4\nif possible" });
  assert.equal(
    bookingNote(b),
    [
      "REBOOKING REQUEST: current or returning client, Nashville booking page",
      "Usually sees: Sam",
      "Preferred days: Mon, Wed",
      "Preferred time: Morning",
      "Anything we should know: After 4 if possible",
    ].join("\n")
  );
});

test("FIRM RULE: new to HBC is an unlabeled lead with no scheduling, whatever was posted", () => {
  const b = readBooking({ ...base, ...schedule, booking_visitor: "new", booking_reason: "Trouble sleeping" });
  assert.deepEqual([b.practitioner, b.days, b.times], [null, [], []]);
  assert.equal(bookingNote(b), "What brings them in: Trouble sleeping");
  assert.equal(bookingNote(readBooking({ ...base, booking_visitor: "new" })), null);
});
