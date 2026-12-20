import type { Metadata } from "next";
import SelfBooking, { type VisitCenter } from "@/components/SelfBooking";
import { BOOKING_CENTERS } from "@/lib/booking";
import { getLocation, locationPhone } from "@/lib/locations";
import { PHONE_DISPLAY, PHONE_TEL } from "@/lib/site-config";

/**
 * /book/visit — a returning client picks and books their own next LENS visit
 * (Ben, 2026-12-19). lib/self-booking.ts holds the rules; the screens are
 * components/SelfBooking.tsx.
 *
 * ── FIRM RULE ──────────────────────────────────────────────────────────────
 * New clients can NEVER self-book online. /book/visit is strictly for
 * returning LENS clients who received a personal 14-day link from HBCStaff.
 *
 * Hidden on purpose:
 *   - noindex, nofollow here and by header (next.config.ts);
 *   - not in lib/pages.ts, so not in the sitemap, and it has no JSON-LD and
 *     no breadcrumb;
 *   - linked from nowhere: no menu, no footer, no page. The only way in is
 *     the link HBCStaff texts. It is not disallowed in robots.txt either,
 *     which would only publish the address (the /review reasoning).
 *   - Meta gets nothing ("/book" is a META_BLOCKED_PATHS prefix), and the
 *     assistant and the phone action bar stay off it (lib/site-config.ts).
 *   - GA sees a page view for /book/visit and never the link's token.
 *
 * A static page: the token is read in the browser, so no request for a
 * client's times ever passes through this site's server.
 */
export const metadata: Metadata = {
  title: "Book your visit",
  description: "Pick a time for your next LENS visit.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function BookVisitPage() {
  // Both centers' own lines, for every screen the API cannot name a clinic on.
  const centers: VisitCenter[] = BOOKING_CENTERS.map(({ slug, name }) => {
    const location = getLocation(slug);
    return { name, phone: (location && locationPhone(location)) ?? { display: PHONE_DISPLAY, tel: PHONE_TEL } };
  });
  return (
    <div className="desk-compact book-page visit-page">
      <SelfBooking centers={centers} />
    </div>
  );
}
