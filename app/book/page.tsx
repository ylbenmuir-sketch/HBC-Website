import type { Metadata } from "next";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import PageSchema from "@/components/PageSchema";
import { BOOKING_CENTERS, bookingPath } from "@/lib/booking";
import { formattedAddress, getLocation } from "@/lib/locations";
import { hubTrail, pageMetadata } from "@/lib/pages";

/** /book — pick a center; each has its own request page (lib/booking.ts). */
export const metadata: Metadata = pageMetadata("/book");

export default function BookPage() {
  const trail = hubTrail("/book");
  return (
    <div className="desk-compact book-page">
      <PageSchema path="/book" breadcrumb={trail} />
      <Breadcrumbs trail={trail} />
      <section className="page-hero center compact">
        <div className="wrap rv above-fold">
          <h1>Book your next visit</h1>
          <p className="book-sub">Which center would you like to come to?</p>
        </div>
      </section>
      <section className="sec sec-form">
        <div className="wrap form-solo">
          <div className="book-centers">
            {BOOKING_CENTERS.map(({ slug, name }) => {
              const location = getLocation(slug);
              const address = location ? formattedAddress(location) : null;
              return (
                <Link key={slug} className="book-center" href={bookingPath(slug)}>
                  <span className="book-center-name">{name}</span>
                  {address && <span className="book-center-address">{address}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
