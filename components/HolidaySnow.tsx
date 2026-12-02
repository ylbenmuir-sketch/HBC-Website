"use client";

import type { CSSProperties } from "react";
import { useHolidaySeason } from "@/lib/holiday";

/**
 * The homepage hero's snowfall (Ben, 2026-12-01: a subtle, calm Christmas
 * touch, homepage only). CSS only — no canvas, no animation library, no JS
 * timer. The markup is 20 empty spans; globals.css (`.holiday-snow`) does the
 * rest, and `prefers-reduced-motion: reduce` removes the layer entirely.
 *
 * It sits inside `.hero-media`, over the photo: on a desktop the hero copy
 * stands on ivory, where a white flake would not show, so the snow falls in
 * the photo's frame like snow past a window. On a phone `.hero-media` is the
 * whole hero, and the layer sits above the navy scrim and below the copy.
 *
 * Every value is fixed here rather than random, so the server and the client
 * render the same markup and nothing changes between builds. Each flake is a
 * full-height column (`.flake`) that moves by `transform` only — compositor
 * work, no layout, no layout shift — with the dot at its foot (`.flake i`)
 * swaying sideways on a second, independent transform. Negative delays start
 * every flake part-way through its fall, so the first frame is already a
 * scattered snowfall rather than a burst from the top edge.
 *
 * `aria-hidden` and `pointer-events: none` (CSS): it is decoration, never
 * read out and never in the way of a tap.
 *
 * Seasonal: renders only while `useHolidaySeason()` (lib/holiday.ts) says so
 * — Dec 1 through Jan 6, America/Chicago, and HOLIDAY_TOUCH_ENABLED.
 */

type Flake = {
  /** left edge, % of the frame */
  x: number;
  /** dot diameter, px */
  s: number;
  /** opacity */
  o: number;
  /** seconds for one fall */
  d: number;
  /** seconds already elapsed at load (applied as a negative delay) */
  t: number;
  /** sideways sway, px */
  w: number;
};

// 20 flakes: x spread across the frame, sizes 2–4px, opacity 0.35–0.65,
// falls of 16–26s. Hand-set so neighbours differ in size and speed.
const FLAKES: Flake[] = [
  { x: 4, s: 3, o: 0.55, d: 19, t: 3, w: 14 },
  { x: 9, s: 2, o: 0.4, d: 24, t: 15, w: 10 },
  { x: 14, s: 4, o: 0.6, d: 17, t: 9, w: 18 },
  { x: 19, s: 2.5, o: 0.45, d: 22, t: 1, w: 12 },
  { x: 24, s: 3, o: 0.5, d: 20, t: 12, w: 16 },
  { x: 30, s: 2, o: 0.35, d: 26, t: 20, w: 8 },
  { x: 35, s: 3.5, o: 0.55, d: 18, t: 6, w: 15 },
  { x: 40, s: 2.5, o: 0.45, d: 23, t: 17, w: 11 },
  { x: 45, s: 4, o: 0.65, d: 16, t: 4, w: 19 },
  { x: 51, s: 2, o: 0.4, d: 25, t: 11, w: 9 },
  { x: 56, s: 3, o: 0.5, d: 21, t: 19, w: 14 },
  { x: 61, s: 2.5, o: 0.45, d: 19, t: 8, w: 13 },
  { x: 66, s: 3.5, o: 0.6, d: 17, t: 14, w: 17 },
  { x: 71, s: 2, o: 0.35, d: 24, t: 2, w: 10 },
  { x: 76, s: 3, o: 0.55, d: 20, t: 16, w: 15 },
  { x: 81, s: 2.5, o: 0.45, d: 22, t: 7, w: 12 },
  { x: 86, s: 4, o: 0.6, d: 18, t: 13, w: 18 },
  { x: 90, s: 2, o: 0.4, d: 26, t: 22, w: 9 },
  { x: 94, s: 3, o: 0.5, d: 21, t: 5, w: 14 },
  { x: 98, s: 2.5, o: 0.45, d: 23, t: 18, w: 11 },
];

export default function HolidaySnow() {
  if (!useHolidaySeason()) return null;
  return (
    <span className="holiday-snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="flake"
          style={
            {
              left: `${f.x}%`,
              "--snow-s": `${f.s}px`,
              "--snow-o": f.o,
              "--snow-d": `${f.d}s`,
              "--snow-t": `-${f.t}s`,
              "--snow-w": `${f.w}px`,
            } as CSSProperties
          }
        >
          <i />
        </span>
      ))}
    </span>
  );
}
