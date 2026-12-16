import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BookingForm from "@/components/BookingForm";
import Breadcrumbs from "@/components/Breadcrumbs";
import PageSchema from "@/components/PageSchema";
import { BOOKING_CENTERS, bookingCenter, bookingPath } from "@/lib/booking";
import { formattedAddress, formattedHours, getLocation, locationPhone } from "@/lib/locations";
import { getStaticPage, pageMetadata } from "@/lib/pages";

/**
 * /book/nashville, /book/murfreesboro — one page per center in
 * BOOKING_CENTERS (lib/booking.ts), where the rules and the FIRM RULE about
 * new clients are written down. The address, hours and phone are the
 * location page's own (lib/locations.ts).
 */
export function generateStaticParams() {
  return BOOKING_CENTERS.map(({ slug }) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return bookingCenter(slug) ? pageMetadata(bookingPath(slug)) : {};
}

export default async function BookCenterPage({ params }: Props) {
  const { slug } = await params;
  const center = bookingCenter(slug);
  const location = getLocation(slug);
  if (!center || !location) notFound();
  const path = bookingPath(slug);
  const trail = [
    { label: "Home", href: "/" },
    { label: getStaticPage("/book").crumb, href: "/book" },
    { label: getStaticPage(path).crumb },
  ];
  return (
    <div className="desk-compact book-page">
      <PageSchema path={path} breadcrumb={trail} />
      <Breadcrumbs trail={trail} />
      <BookingForm
        center={{ slug: center.slug, name: center.name }}
        address={formattedAddress(location)}
        hours={formattedHours(location)}
        phone={locationPhone(location)}
      />
    </div>
  );
}
