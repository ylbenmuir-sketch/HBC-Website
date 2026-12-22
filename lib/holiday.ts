import { useSyncExternalStore } from "react";

/**
 * The holiday touch — the header light string
 * (components/HolidayLights.tsx; Ben, 2026-12-01) — shows from Dec 1
 * through Jan 6, America/Chicago, and at no other time. The hero snowfall
 * that shared this check was removed on 2026-12-22 (Ben).
 *
 * Set this to `false` to turn it off early, everywhere, with one deploy.
 */
export const HOLIDAY_TOUCH_ENABLED = true;

/** The season is read on Nashville's calendar, not the visitor's. */
export const HOLIDAY_TIME_ZONE = "America/Chicago";

const chicagoMonthDay = new Intl.DateTimeFormat("en-US", {
  timeZone: HOLIDAY_TIME_ZONE,
  month: "numeric",
  day: "numeric",
});

/**
 * True from Dec 1 00:00 through Jan 6 23:59:59 in America/Chicago, every
 * year, while `enabled` is on. The one date check for the holiday touch.
 */
export function isHolidaySeason(
  now: Date,
  enabled: boolean = HOLIDAY_TOUCH_ENABLED
): boolean {
  if (!enabled) return false;
  let month = 0;
  let day = 0;
  for (const part of chicagoMonthDay.formatToParts(now)) {
    if (part.type === "month") month = Number(part.value);
    if (part.type === "day") day = Number(part.value);
  }
  return month === 12 || (month === 1 && day <= 6);
}

const noSubscribe = () => () => {};

/**
 * The check, run in the browser. The homepage is prerendered at build time,
 * so a server-side check would freeze whatever the date was at the last
 * deploy; read on the client, the effects come and go with the calendar —
 * on Jan 7 they are gone without a deploy. The server snapshot (and so the
 * first, hydrating render) is always `false`; the lights are absolutely
 * positioned, so appearing a moment later moves nothing.
 */
export function useHolidaySeason(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => isHolidaySeason(new Date()),
    () => false
  );
}
