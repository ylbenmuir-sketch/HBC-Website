"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { consultationSaved, trackLeadSaved } from "@/lib/analytics";
import { attributionForSubmit } from "@/lib/attribution";
import { BOOKING_DAYS, BOOKING_MAX, BOOKING_TIMES, type BookingVisitor } from "@/lib/booking";
import { postWithFormToken, prefetchFormToken } from "@/lib/form-token-client";
import { isUsPhone, looksLikeEmail } from "@/lib/lead-options";
import { capitalizeName } from "@/lib/name-case";
import { PHONE_DISPLAY, PHONE_TEL } from "@/lib/site-config";
import { FORM_CONSENT_LABEL, FORM_CONSENT_PARTS, FORM_CONSENT_TEXT } from "@/lib/sms-consent";
import { Btn } from "./Buttons";
import ScannerText from "./ScannerText";

/**
 * The booking page's heading, form and thank-you (/book/<center>; Ben,
 * 2026-12-16). One component, because "I am new to HBC" changes the heading
 * as well as the fields.
 *
 * It posts to /api/consultation, the contact form's own route: the same
 * spam guard, saved row, staff email and hbcstaff copy. What differs is
 * decided there from `booking_center` / `booking_visitor` (lib/booking.ts):
 * a returning client's request is labeled a rebooking, a new client's is an
 * ordinary lead, and neither gets an automatic email or text.
 *
 * The texting consent is the contact form's: the same constants, the same
 * markup and styles, unticked, last before the button, always in the HTML.
 */

type Props = {
  center: { slug: string; name: string };
  address: string | null;
  hours: string[];
  phone: { display: string; tel: string } | null;
};

const VISITORS: Array<{ value: BookingVisitor; label: string }> = [
  { value: "returning", label: "A current or returning client" },
  { value: "new", label: "New to HBC" },
];

const OPTIONAL = <span className="book-optional">(optional)</span>;

/** The required fields, in the order they are on the page. */
const REQUIRED = ["book-first-name", "book-last-name", "book-phone", "book-email"] as const;
type RequiredField = (typeof REQUIRED)[number];
type Errors = Partial<Record<RequiredField, string>>;

/** Native checkboxes drawn as the site's chips: big targets, keyboard and
 *  screen-reader behavior for free. */
function ChipBoxes({
  legend,
  name,
  options,
  value,
  onChange,
  children,
}: {
  legend: string;
  name: string;
  options: readonly string[];
  value: string[];
  onChange: (next: string[]) => void;
  children?: React.ReactNode;
}) {
  return (
    <fieldset className="book-set">
      <legend>
        {legend} {OPTIONAL}
      </legend>
      {children}
      <div className="book-chips">
        {options.map((option) => (
          <label key={option} className="book-chip">
            <input
              type="checkbox"
              name={name}
              value={option}
              checked={value.includes(option)}
              onChange={(e) => onChange(e.target.checked ? [...value, option] : value.filter((v) => v !== option))}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function BookingForm({ center, address, hours, phone }: Props) {
  const pathname = usePathname();
  const line = phone ?? { display: PHONE_DISPLAY, tel: PHONE_TEL };

  const [visitor, setVisitor] = useState<BookingVisitor>("returning");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [tel, setTel] = useState("");
  const [email, setEmail] = useState("");
  const [practitioner, setPractitioner] = useState("");
  const [days, setDays] = useState<string[]>([]);
  const [times, setTimes] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);
  /** The honeypot: real visitors never see it (components/ContactForm.tsx). */
  const [website, setWebsite] = useState("");

  const [status, setStatus] = useState<"idle" | "submitting" | "done">("idle");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const thanks = useRef<HTMLHeadingElement>(null);

  // FIRM RULE (Ben, 2026-12-16): a new client can never book an intake, a
  // brain map or a first appointment from this page, now or later. "New to
  // HBC" is a call-back request and nothing more: no practitioner, no days,
  // no times, and the front desk calls them. If self-booking with real time
  // slots is ever added, it goes on the returning side of this branch only.
  const returning = visitor === "returning";

  // The spam guard's page token, fetched early so it is old enough to send.
  useEffect(() => {
    prefetchFormToken();
  }, []);

  useEffect(() => {
    if (status !== "done") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    thanks.current?.focus({ preventScroll: true });
  }, [status]);

  const clearError = (field: RequiredField) =>
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "submitting") return;
    const found: Errors = {};
    if (!first.trim()) found["book-first-name"] = "Please add your first name.";
    if (!last.trim()) found["book-last-name"] = "Please add your last name.";
    if (!tel.trim()) found["book-phone"] = "Please add your mobile phone number.";
    else if (!isUsPhone(tel)) found["book-phone"] = "That phone number doesn’t look right. Please check it.";
    if (!email.trim()) found["book-email"] = "Please add your email address.";
    else if (!looksLikeEmail(email.trim())) found["book-email"] = "Please check your email address.";
    setErrors(found);
    setFailure("");
    const firstBad = REQUIRED.find((field) => found[field]);
    if (firstBad) {
      document.getElementById(firstBad)?.focus();
      return;
    }

    setStatus("submitting");
    const couldNotSend = `We couldn’t send your request. Please try again, or call us at ${line.display}.`;
    try {
      let storage: Storage | null = null;
      try {
        storage = window.sessionStorage;
      } catch {
        storage = null;
      }
      const res = await postWithFormToken("/api/consultation", {
        ...attributionForSubmit(window.location.search, document.referrer, storage),
        booking_center: center.slug,
        booking_visitor: visitor,
        first_name: first,
        last_name: last,
        phone: tel.trim(),
        email: email.trim(),
        ...(returning
          ? { booking_practitioner: practitioner, booking_days: days, booking_times: times }
          : { booking_reason: reason }),
        note: other,
        website,
        source_page: pathname,
        sms_consent: smsConsent,
        sms_consent_text: FORM_CONSENT_TEXT,
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; id?: string | null; error?: string } | null;
      if (!res.ok) {
        // The route's messages carry the main line; this page gives its own.
        setFailure(data?.error?.replaceAll(PHONE_DISPLAY, line.display) ?? couldNotSend);
        setStatus("idle");
        return;
      }
      // The contact form's lead events, labeled booking_page. They do not say
      // whether the visitor is a client: GA is never told that. Meta gets
      // nothing from these pages at all (lib/meta.ts → META_BLOCKED_PATHS).
      if (consultationSaved(res.ok, data)) {
        trackLeadSaved({ source: "booking_page", center: center.name, pagePath: pathname });
      }
      setStatus("done");
    } catch {
      setFailure(couldNotSend);
      setStatus("idle");
    }
  }

  if (status === "done") {
    return (
      <section className="book-thanks">
        <div className="wrap form-solo">
          <div className="form-card">
            <h1 ref={thanks} tabIndex={-1}>
              Thanks, {capitalizeName(first)}.
            </h1>
            <p data-link-location="confirmation">
              {returning
                ? "Our front desk will text or call you within one business day to confirm your time. Need it sooner?"
                : "Our front desk will call you within one business day to schedule your first visit. Need us sooner?"}{" "}
              Call <a href={`tel:${line.tel}`}>{line.display}</a>.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const required = (
    id: RequiredField,
    label: string,
    value: string,
    set: (v: string) => void,
    props: React.InputHTMLAttributes<HTMLInputElement>
  ) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        value={value}
        onChange={(e) => {
          set(e.target.value);
          clearError(id);
        }}
        aria-invalid={errors[id] ? true : undefined}
        aria-describedby={errors[id] ? `${id}-error` : undefined}
        required
      />
      {errors[id] && (
        <p id={`${id}-error`} className="field-error">
          {errors[id]}
        </p>
      )}
    </div>
  );

  return (
    <>
      <section className="page-hero center compact book-hero">
        <div className="wrap rv above-fold">
          <div aria-live="polite">
            <h1>
              {returning ? `Book your next visit at our ${center.name} center` : "Request a call to schedule your first visit"}
            </h1>
            <p className="book-sub">
              {returning
                ? "Tell us what works for you. Our front desk will confirm your time."
                : "Our front desk will call you to set up your brain map and answer your questions."}
            </p>
          </div>
          {address && <p className="book-address">{address}</p>}
          <div className="book-ways" data-link-location="booking_page">
            <Btn href={`tel:${line.tel}`} variant="ghost">
              Call {line.display}
            </Btn>
            <Btn href={`sms:${line.tel}`} variant="ghost" external>
              Text {line.display}
            </Btn>
          </div>
        </div>
      </section>

      <section className="sec sec-form">
        <div className="wrap form-solo">
          {/* A real form with an action, like the contact form: without the
              script the post is refused by the spam guard and lands on
              /contact/not-sent, never a GET with the answers in the URL. */}
          <form
            className="form form-compact form-card book-form rv above-fold"
            action="/api/consultation"
            method="post"
            onSubmit={submit}
            onFocus={prefetchFormToken}
            aria-label={returning ? "Request your next visit" : "Request a call"}
            noValidate
          >
            <input type="hidden" name="booking_center" value={center.slug} />
            <input type="hidden" name="source_page" value={pathname} />
            <input type="hidden" name="sms_consent_text" value={FORM_CONSENT_TEXT} />

            <fieldset className="book-set">
              <legend>I am</legend>
              <div className="book-chips book-chips-who">
                {VISITORS.map((v) => (
                  <label key={v.value} className="book-chip">
                    <input
                      type="radio"
                      name="booking_visitor"
                      value={v.value}
                      checked={visitor === v.value}
                      onChange={() => setVisitor(v.value)}
                    />
                    <span>{v.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="book-two">
              {required("book-first-name", "First name", first, setFirst, {
                name: "first_name",
                autoComplete: "given-name",
                autoCapitalize: "words",
                maxLength: BOOKING_MAX.name,
              })}
              {required("book-last-name", "Last name", last, setLast, {
                name: "last_name",
                autoComplete: "family-name",
                autoCapitalize: "words",
                maxLength: BOOKING_MAX.name,
              })}
            </div>
            <div className="book-two book-two-contact">
              {required("book-phone", "Mobile phone", tel, setTel, {
                name: "phone",
                type: "tel",
                inputMode: "tel",
                autoComplete: "tel",
                maxLength: 40,
              })}
              {required("book-email", "Email", email, setEmail, {
                name: "email",
                type: "email",
                inputMode: "email",
                autoComplete: "email",
                autoCapitalize: "off",
                maxLength: 200,
              })}
            </div>

            {/* The FIRM RULE's branch (see `returning` above): scheduling
                preferences are for returning clients only. */}
            {returning ? (
              <>
                <label htmlFor="book-practitioner">Who do you usually see? {OPTIONAL}</label>
                <input
                  id="book-practitioner"
                  name="booking_practitioner"
                  autoComplete="off"
                  maxLength={BOOKING_MAX.practitioner}
                  value={practitioner}
                  onChange={(e) => setPractitioner(e.target.value)}
                />
                <ChipBoxes legend="Preferred days" name="booking_days" options={BOOKING_DAYS} value={days} onChange={setDays}>
                  {hours.length > 0 && <p className="book-hours">We&rsquo;re open {hours.join(" · ")}</p>}
                </ChipBoxes>
                <ChipBoxes legend="Preferred time" name="booking_times" options={BOOKING_TIMES} value={times} onChange={setTimes} />
              </>
            ) : (
              <>
                <label htmlFor="book-reason">What brings you in? {OPTIONAL}</label>
                <input
                  id="book-reason"
                  name="booking_reason"
                  autoComplete="off"
                  maxLength={BOOKING_MAX.text}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </>
            )}

            <label htmlFor="book-other">Anything we should know? {OPTIONAL}</label>
            <input
              id="book-other"
              name="note"
              autoComplete="off"
              maxLength={BOOKING_MAX.text}
              value={other}
              onChange={(e) => setOther(e.target.value)}
            />

            <div className={`sms-consent${tel.trim() ? "" : " sms-consent-idle"}`}>
              <input
                id="book-sms-consent"
                name="sms_consent"
                type="checkbox"
                checked={smsConsent}
                onChange={(e) => setSmsConsent(e.target.checked)}
                aria-describedby="book-sms-consent-note"
              />
              <label htmlFor="book-sms-consent">{FORM_CONSENT_LABEL}</label>
              <p className="sms-consent-note" id="book-sms-consent-note">
                {FORM_CONSENT_PARTS.map((part, i) =>
                  typeof part === "string" ? (
                    <ScannerText key={i} text={part} />
                  ) : (
                    <a key={i} href={part.href} target="_blank" rel="noopener">
                      {part.label}
                    </a>
                  )
                )}
              </p>
            </div>

            <div className="book-trap" aria-hidden="true">
              <label htmlFor="book-website">Website</label>
              <input
                id="book-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            {failure && (
              <p role="alert" className="field-error">
                {failure}
              </p>
            )}
            <button className="btn btn-primary" type="submit" disabled={status === "submitting"}>
              {status === "submitting" ? "Sending…" : returning ? "Request My Visit" : "Request My Call"}
            </button>
          </form>
        </div>
      </section>
    </>
  );
}
