import type { Metadata } from "next";
import Breadcrumbs from "@/components/Breadcrumbs";
import CenterFacts from "@/components/CenterFacts";
import FinalCTA from "@/components/FinalCTA";
import LimitLine from "@/components/LimitLine";
import PageSchema from "@/components/PageSchema";
import PhotoFrame from "@/components/PhotoFrame";
import { Btn, TalkCta } from "@/components/Buttons";
import { LENS_IS } from "@/lib/lens";
import { getLocation, locationPhone } from "@/lib/locations";
import { hubTrail, pageMetadata } from "@/lib/pages";
import { localBusinessRef, localBusinessSchema } from "@/lib/schema";
import {
  BRAIN_MAP_NAME,
  BRAIN_MAP_POINTS,
  BRAIN_MAP_PRICE,
  FIRST_VISIT_DURATION,
} from "@/lib/site-config";

/**
 * /neurofeedback-nashville — the landing page for `neurofeedback nashville`
 * (Ben, 2026-12-07).
 *
 * Built only from facts the site already states, and read from where they
 * live rather than retyped:
 *   - what LENS is: the Nashville record's own LENS paragraph
 *     (lib/locations.ts) and the approved LENS_IS list (lib/lens.ts, also on
 *     /how-lens-works), then a handoff to /lens-neurofeedback and
 *     /how-lens-works for the rest;
 *   - address, phone, hours, parking: CenterFacts on the Nashville record —
 *     the same gated helpers /locations/nashville and its LocalBusiness use;
 *   - the free 10-minute call (homepage hero) and the first-visit price
 *     (BRAIN_MAP_PRICE).
 * No stats, outcomes, reviews, credentials or other prices.
 *
 * Structured data: the Nashville LocalBusiness node, the same one
 * /locations/nashville emits (same @id), with the page `about` it. Not
 * MedicalClinic: the site is a wellness practice and lib/schema.ts keeps
 * every node off the medical types for that reason (SEO-AUDIT.md §2.5).
 *
 * Tracking: nothing new. Call/Text carry the existing `local_page` link
 * location; Get Started is the shared TalkCta and FinalCTA.
 */

const PATH = "/neurofeedback-nashville";

// Title, description and the page's content date live in lib/pages.ts.
export const metadata: Metadata = pageMetadata(PATH);

const nashville = getLocation("nashville")!;

export default function NeurofeedbackNashvillePage() {
  const trail = hubTrail(PATH);
  const phone = locationPhone(nashville);
  // /contact with Nashville preselected — the href /locations/nashville and
  // CenterFacts already use, so the lead routes to this center.
  const contactHref = `/contact?center=${nashville.slug}`;
  // The record's LENS paragraph — the first of its intro paragraphs.
  const lensParagraph = nashville.intro?.paragraphs[0];

  return (
    <>
      <PageSchema
        path={PATH}
        breadcrumb={trail}
        about={localBusinessRef(nashville)}
        nodes={[localBusinessSchema(nashville)]}
      />
      <Breadcrumbs trail={trail} />

      <section className="page-hero">
        <div className="wrap split" style={{ alignItems: "center" }}>
          <div className="rv">
            <div className="eyebrow">{nashville.hero.eyebrow}</div>
            <h1>
              Neurofeedback in Nashville:{" "}
              <em className="sage">LENS, passive and brief.</em>
            </h1>
            <p className="sub">
              LENS neurofeedback at our Thompson Lane center, just off I-24.
              There is nothing to concentrate on and nothing to practice
              between visits.
            </p>
            <div className="hero-ctas" style={{ marginTop: 34 }} data-link-location="local_page">
              <TalkCta href={contactHref} />
              {phone && (
                <>
                  <Btn href={`tel:${phone.tel}`} variant="ghost">
                    Call {phone.display}
                  </Btn>
                  <Btn href={`sms:${phone.tel}`} variant="ghost" external>
                    Text {phone.display}
                  </Btn>
                </>
              )}
            </div>
            <p className="micro">
              Free 10-minute call &middot; First visit {BRAIN_MAP_PRICE}
            </p>
          </div>
          {nashville.image && (
            <div className="rv">
              <PhotoFrame
                src={nashville.image.src}
                alt={`The ${nashville.name} center`}
                position={nashville.image.position}
                height={480}
                sizes="(max-width: 1060px) 100vw, 47vw"
                priority
              />
            </div>
          )}
        </div>
      </section>

      <section className="sec">
        <div className="wrap" style={{ maxWidth: 880 }}>
          <div className="sec-head rv">
            <div className="eyebrow">The short version</div>
            <h2>What LENS neurofeedback is.</h2>
          </div>
          <div className="rv">
            {lensParagraph && <p style={{ marginBottom: 18 }}>{lensParagraph}</p>}
            <ul className="goals-list" style={{ columnCount: 1 }}>
              {LENS_IS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <LimitLine />
            <div className="hero-ctas" style={{ marginTop: 26 }}>
              <Btn href="/lens-neurofeedback" variant="ghost" arrow>
                More about LENS neurofeedback
              </Btn>
              <Btn href="/how-lens-works" variant="ghost" arrow>
                How a session works
              </Btn>
            </div>
          </div>
        </div>
      </section>

      <section className="sec sec-ivory2">
        <div className="wrap" style={{ maxWidth: 940 }}>
          <div className="sec-head rv">
            <div className="eyebrow">How to start</div>
            <h2>Two steps, and the first one is free.</h2>
          </div>
          <div className="lens-seq rv" style={{ borderTop: "1px solid var(--line)" }}>
            <div className="row">
              <div className="n">1</div>
              <div>
                <h3>A free 10-minute call</h3>
                <p>
                  Tell us what&rsquo;s going on &mdash; what you&rsquo;ve tried,
                  and what you&rsquo;re hoping changes. Nothing is booked on
                  that call unless you want it to be.
                </p>
              </div>
            </div>
            <div className="row">
              <div className="n">2</div>
              <div>
                <h3>Your first visit &mdash; {BRAIN_MAP_NAME}</h3>
                <p>
                  Plan for {FIRST_VISIT_DURATION}. It&rsquo;s {BRAIN_MAP_PRICE},
                  and includes the full conversation, a {BRAIN_MAP_POINTS}-point
                  recording of brain activity, your map explained point by
                  point, and a written plan you keep.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap" style={{ maxWidth: 880 }}>
          <div className="sec-head rv">
            <div className="eyebrow">Where we are</div>
            <h2>Where to find us in Nashville.</h2>
          </div>
          <div className="rv">
            <CenterFacts location={nashville} linkLocation="local_page" />
          </div>
        </div>
      </section>

      <FinalCTA heading="Start with a free 10-minute call." href={contactHref} />
    </>
  );
}
