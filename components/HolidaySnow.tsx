"use client";

import type { CSSProperties } from "react";
import { useHolidaySeason } from "@/lib/holiday";

/**
 * The homepage hero's snowfall (Ben, 2026-12-01: a subtle, calm Christmas
 * touch, homepage only; a little brighter 2026-12-02). CSS only — no canvas,
 * no animation library, no JS timer. The markup is empty spans; globals.css
 * (`.holiday-snow`) does the rest, and `prefers-reduced-motion: reduce`
 * removes every layer entirely.
 *
 * The main layer (`variant="photo"`, 30 flakes) sits inside `.hero-media`,
 * over the photo; on a phone `.hero-media` is the whole hero, and the layer
 * sits above the navy scrim and below the copy. On a desktop a second layer
 * (`variant="cream"`, 6 flakes) spans the hero section behind the copy, in a
 * soft off-white with a faint shadow so it shows on the ivory.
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

// 30 flakes in the photo frame (Sheri via Ben, 2026-12-02: "slightly more
// prominent, still not overbearing"). Against the first set: sizes 2.5–6px
// (the largest 1.5× the old 4px), opacity 1.5× (0.53–0.9, the top end held
// at 0.9 rather than 0.98), the same 16–26s falls. Hand-set so neighbours
// differ in size and speed.
const FLAKES: Flake[] = [
  { x: 2, s: 4, o: 0.83, d: 19, t: 3, w: 14 },
  { x: 5, s: 3, o: 0.68, d: 24, t: 15, w: 10 },
  { x: 8.5, s: 6, o: 0.9, d: 17, t: 9, w: 18 },
  { x: 12, s: 2.5, o: 0.6, d: 22, t: 1, w: 12 },
  { x: 15, s: 4, o: 0.75, d: 20, t: 12, w: 16 },
  { x: 18.5, s: 2.5, o: 0.53, d: 26, t: 20, w: 8 },
  { x: 22, s: 5, o: 0.83, d: 18, t: 6, w: 15 },
  { x: 25, s: 2.5, o: 0.6, d: 23, t: 17, w: 11 },
  { x: 28.5, s: 5, o: 0.83, d: 16, t: 4, w: 19 },
  { x: 32, s: 3, o: 0.68, d: 25, t: 11, w: 9 },
  { x: 35, s: 4, o: 0.83, d: 21, t: 19, w: 14 },
  { x: 38.5, s: 3, o: 0.68, d: 19, t: 8, w: 13 },
  { x: 42, s: 6, o: 0.9, d: 17, t: 14, w: 17 },
  { x: 45, s: 2.5, o: 0.6, d: 24, t: 2, w: 10 },
  { x: 48.5, s: 4, o: 0.75, d: 20, t: 16, w: 15 },
  { x: 52, s: 2.5, o: 0.53, d: 22, t: 7, w: 12 },
  { x: 55, s: 5, o: 0.83, d: 18, t: 13, w: 18 },
  { x: 58.5, s: 2.5, o: 0.6, d: 26, t: 22, w: 9 },
  { x: 62, s: 5, o: 0.83, d: 21, t: 5, w: 14 },
  { x: 65, s: 3, o: 0.68, d: 23, t: 18, w: 11 },
  { x: 68.5, s: 4, o: 0.83, d: 16, t: 10, w: 16 },
  { x: 72, s: 3, o: 0.68, d: 25, t: 21, w: 10 },
  { x: 75, s: 6, o: 0.9, d: 19, t: 0.5, w: 13 },
  { x: 78.5, s: 2.5, o: 0.6, d: 22, t: 14.5, w: 17 },
  { x: 82, s: 4, o: 0.75, d: 17, t: 7.5, w: 12 },
  { x: 85, s: 2.5, o: 0.53, d: 24, t: 23, w: 15 },
  { x: 88.5, s: 5, o: 0.83, d: 20, t: 2.5, w: 9 },
  { x: 92, s: 2.5, o: 0.6, d: 26, t: 16.5, w: 18 },
  { x: 95, s: 6, o: 0.9, d: 18, t: 11.5, w: 11 },
  { x: 98, s: 3, o: 0.68, d: 21, t: 5.5, w: 14 },
];

// A few flakes over the cream text column, desktop only (≥1061px, where the
// copy and the photo sit side by side). Soft off-white with a faint shadow
// (globals.css `.holiday-snow-cream`) so they read on ivory; behind the text,
// never over it. x is % of the whole hero, kept to the copy's half.
const CREAM_FLAKES: Flake[] = [
  { x: 4, s: 5, o: 0.85, d: 24, t: 6, w: 14 },
  { x: 13, s: 4, o: 0.8, d: 26, t: 17, w: 11 },
  { x: 22, s: 6, o: 0.9, d: 22, t: 2, w: 16 },
  { x: 31, s: 4, o: 0.8, d: 25, t: 12, w: 10 },
  { x: 40, s: 5, o: 0.85, d: 23, t: 20, w: 15 },
  { x: 48, s: 4, o: 0.8, d: 26, t: 9, w: 12 },
];

export default function HolidaySnow({
  variant = "photo",
}: {
  /** "photo": in `.hero-media` (every width). "cream": across the hero
   *  section, behind the copy, desktop only. */
  variant?: "photo" | "cream";
} = {}) {
  if (!useHolidaySeason()) return null;
  const flakes = variant === "cream" ? CREAM_FLAKES : FLAKES;
  return (
    <span
      className={variant === "cream" ? "holiday-snow holiday-snow-cream" : "holiday-snow"}
      aria-hidden="true"
    >
      {flakes.map((f, i) => (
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
