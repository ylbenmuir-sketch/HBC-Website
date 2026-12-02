/**
 * A thin string of softly glowing lights along the bottom edge of the site
 * header (Ben, 2026-12-01: a subtle, calm Christmas touch, homepage only).
 * CSS only — globals.css (`.holiday-lights`) draws the wire, the bulbs and
 * the glow; `prefers-reduced-motion: reduce` stops the twinkle and keeps the
 * lights lit and still.
 *
 * It hangs *below* the header's bottom border (`top: 100%`), 14px deep, so
 * it never makes the header taller and never sits over the logo, the nav or
 * the call and text links — at any width. 24 bulbs on a desktop, every
 * other one hidden on a phone (12). Each bulb is a cell with its own sag of
 * wire, so the string stays continuous however many cells are showing.
 *
 * Decoration only: `aria-hidden`, `pointer-events: none` (CSS), no links,
 * nothing that takes part in layout.
 */
const BULBS = 24;

export default function HolidayLights() {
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
