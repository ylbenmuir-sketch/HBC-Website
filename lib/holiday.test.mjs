// Unit test for lib/holiday.ts — the holiday touch shows Dec 1 through Jan 6
// on America/Chicago's calendar, and never while the constant is off.
// Run: npm test   (plain `node --test`; Node strips the types from the .ts)

import { test } from "node:test";
import assert from "node:assert/strict";
import { isHolidaySeason } from "./holiday.ts";

// Chicago is UTC-6 in Dec/Jan (CST), so local midnight is 06:00Z.
const at = (iso) => new Date(iso);

test("off on Nov 30, Chicago, even when it is already Dec 1 in UTC", () => {
  assert.equal(isHolidaySeason(at("2026-11-30T23:59:59-06:00")), false);
  assert.equal(isHolidaySeason(at("2026-12-01T05:59:59Z")), false);
});

test("on from Dec 1 00:00 Chicago", () => {
  assert.equal(isHolidaySeason(at("2026-12-01T00:00:00-06:00")), true);
  assert.equal(isHolidaySeason(at("2026-12-01T06:00:00Z")), true);
});

test("on through December and the turn of the year", () => {
  assert.equal(isHolidaySeason(at("2026-12-25T12:00:00-06:00")), true);
  assert.equal(isHolidaySeason(at("2026-12-31T23:59:59-06:00")), true);
  assert.equal(isHolidaySeason(at("2027-01-01T00:00:00-06:00")), true);
});

test("on through Jan 6 23:59:59 Chicago, off from Jan 7", () => {
  assert.equal(isHolidaySeason(at("2027-01-06T23:59:59-06:00")), true);
  // Already Jan 7 in UTC, still Jan 6 in Chicago.
  assert.equal(isHolidaySeason(at("2027-01-07T05:00:00Z")), true);
  assert.equal(isHolidaySeason(at("2027-01-07T00:00:00-06:00")), false);
  assert.equal(isHolidaySeason(at("2027-02-14T12:00:00-06:00")), false);
});

test("off the rest of the year", () => {
  for (const iso of ["2027-03-01", "2027-07-04", "2027-11-15", "2027-11-30"]) {
    assert.equal(isHolidaySeason(at(`${iso}T12:00:00-06:00`)), false, iso);
  }
});

test("the constant turns it off inside the season", () => {
  assert.equal(isHolidaySeason(at("2026-12-25T12:00:00-06:00"), false), false);
});
