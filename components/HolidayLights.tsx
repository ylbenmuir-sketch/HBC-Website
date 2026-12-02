"use client";

import { useHolidaySeason } from "@/lib/holiday";

/**
 * A thin string of softly glowing lights along the bottom edge of the site
 * header (Ben, 2026-12-01: a subtle, calm Christmas touch, homepage only).
 * CSS only — globals.css (`.holiday-lights`) draws the wire, the bulbs and
 * the glow; `prefers-reduced-motion: reduce` stops the twinkle and keeps the
 * lights lit and still.
 *
 * It hangs *below* the header's bottom border (`top: 100%`), 16px deep, so
 * it never makes the header taller and never sits over the logo, the nav or
 * the call and text links — at any width. 24 bulbs on a desktop, every
 * other one hidden on a phone (12). Each bulb is a cell with its own sag of
 * wire, so the string stays continuous however many cells are showing.
 *
 * Decoration only: `aria-hidden`, `pointer-events: none` (CSS), no links,
 * nothing that takes part in layout.
 *
 * Seasonal: renders only while `useHolidaySeason()` (lib/holiday.ts) says so
 * — Dec 1 through Jan 6, America/Chicago, and HOLIDAY_TOUCH_ENABLED.
 */
const BULBS = 24;

export default function HolidayLights() {
  if (!useHolidaySeason()) return null;
  return (
    <span className="holiday-lights" aria-hidden="true">
      {Array.from({ length: BULBS }, (_, i) => (
        <span key={i} className="hl-cell">
          <i />
        </span>
      ))}
    </span>
  );
}
