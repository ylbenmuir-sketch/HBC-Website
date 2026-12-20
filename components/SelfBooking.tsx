"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SELF_BOOKING_ENDPOINT,
  forgetVisitToken,
  groupByDay,
  icsHref,
  phoneLink,
  readOutcome,
  takeVisitToken,
  visitIcs,
  visitMinutes,
  zoneLabel,
  dayLabels,
  type Details,
  type Outcome,
  type Refusal,
  type Slot,
} from "@/lib/self-booking";

/**
 * /book/visit: every screen of the returning client's self-booking page
 * (Ben, 2026-12-19). The rules, and the note on the token, are at the top of
 * lib/self-booking.ts.
 *
 * FIRM RULE: new clients can NEVER self-book online. This page is strictly
 * for returning LENS clients who received a personal 14-day link from
 * HBCStaff. Without that link's token it shows phone numbers and /book, and
 * never asks the API for anything.
 *
 * The browser talks to HBCStaff's API directly: no cookies, no auth header,
 * the token is the only credential. Nothing here reports to GA beyond the
 * page view every page sends, and that page view never carries the token
 * (takeVisitToken clears the address first).
 */

type Phone = { display: string; tel: string };
export type VisitCenter = { name: string; phone: Phone };

type View =
  | { kind: "loading" }
  | { kind: "no_link" }
  | { kind: "ready"; details: Details; slots: Slot[] }
  | { kind: "no_slots"; details: Details | null }
  | { kind: "booked"; details: Details; visit: Slot }
  | { kind: "refused"; code: Refusal; details: Details | null }
  | { kind: "failed" };

type Notice = "slot_taken" | "rate_limited" | "network" | null;

const TIMEOUT_MS = 15_000;

/** One call to the API. Never throws: no answer is the "failed" outcome. */
async function call(init: { token: string; startsAt?: string }): Promise<Outcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const shared: RequestInit = { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal };
  try {
    const res =
      init.startsAt === undefined
        ? await fetch(`${SELF_BOOKING_ENDPOINT}?t=${encodeURIComponent(init.token)}`, shared)
        : await fetch(SELF_BOOKING_ENDPOINT, {
            ...shared,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            // Exactly these two keys; anything extra is a 400. startsAt is the
            // lookup's own string, unchanged.
            body: JSON.stringify({ t: init.token, startsAt: init.startsAt }),
          });
    const body: unknown = await res.json().catch(() => null);
    return readOutcome(res.status, body);
  } catch {
    return { kind: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

const REFUSED_COPY: Record<Refusal, { title: string; body: string; book: boolean; retry?: boolean }> = {
  self_booking_off: {
    title: "Online booking isn’t open yet",
    body: "We’re still getting online booking ready. For now, call us or send a request and our front desk will confirm your time.",
    book: true,
  },
  not_eligible: {
    title: "Please call us to schedule",
    body: "This visit needs to be set up by our front desk. Give us a call and we’ll take care of it.",
    book: false,
  },
  invalid_link: {
    title: "This booking link has expired or isn’t valid",
    body: "Call us, or send a request and our front desk will confirm your time.",
    book: true,
  },
  already_booked: {
    title: "You already have an upcoming visit",
    body: "You already have an upcoming visit booked online. Call us if you need to reschedule.",
    book: false,
  },
  rate_limited: {
    title: "Too many attempts",
    body: "Please wait a moment and try again.",
    book: false,
    retry: true,
  },
};

const NOTICE_COPY: Record<Exclude<Notice, null>, string> = {
  slot_taken: "That time was just taken. Please pick another open time.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
  network: "We couldn’t reach the schedule. Check your connection and try again.",
};

export default function SelfBooking({ centers }: { centers: VisitCenter[] }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [day, setDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<Slot | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const token = useRef<string | null>(null);
  const run = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLDivElement>(null);

  /** A lookup's answer → the screen. `details` is what an earlier answer told us about the clinic. */
  const show = useCallback((outcome: Outcome, details: Details | null) => {
    switch (outcome.kind) {
      case "ready":
        setView({ kind: "ready", details: outcome.details, slots: outcome.slots });
        // Keep the day being looked at when it still has a time.
        setDay((current) => (current && outcome.slots.some((s) => s.date === current) ? current : outcome.slots[0].date));
        break;
      case "no_slots":
        setView({ kind: "no_slots", details: outcome.details ?? details });
        break;
      case "refused":
        if (outcome.code === "invalid_link") forgetVisitToken();
        setView({ kind: "refused", code: outcome.code, details });
        break;
      default:
        // "booked" and "slot_taken" are answers to a booking, never a lookup.
        setView({ kind: "failed" });
    }
  }, []);

  const lookUp = useCallback(async () => {
    const t = token.current;
    if (!t) return setView({ kind: "no_link" });
    const mine = ++run.current;
    setView({ kind: "loading" });
    setPicked(null);
    setNotice(null);
    const outcome = await call({ token: t });
    if (mine === run.current) show(outcome, null);
  }, [show]);

  useEffect(() => {
    // The token leaves the address bar here (or already has: the GA tag
    // calls the same function first). With none, the API is never called.
    token.current = takeVisitToken();
    void lookUp();
    const runs = run;
    return () => {
      // Unmounted: whatever is still in flight is ignored when it lands.
      runs.current++;
    };
  }, [lookUp]);

  // A new screen: back to the top, heading focused so a screen reader says it.
  const kind = view.kind;
  const first = useRef(true);
  useEffect(() => {
    if (kind === "loading") return;
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [kind]);

  useEffect(() => {
    if (picked) summary.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [picked]);

  async function confirm() {
    const t = token.current;
    if (view.kind !== "ready" || !picked || !t || submitting) return;
    const { details, slots } = view;
    setSubmitting(true);
    setNotice(null);
    const outcome = await call({ token: t, startsAt: picked.startsAt });
    if (outcome.kind === "booked") {
      setView(outcome);
    } else if (outcome.kind === "slot_taken") {
      // Say so, take the time off the list, and ask for the list again.
      const taken = picked.startsAt;
      setPicked(null);
      setNotice("slot_taken");
      const fresh = await call({ token: t });
      if (fresh.kind === "failed" || (fresh.kind === "refused" && fresh.code === "rate_limited")) {
        const left = slots.filter((s) => s.startsAt !== taken);
        if (left.length > 0) {
          setView({ kind: "ready", details, slots: left });
          setDay((current) => (current && left.some((s) => s.date === current) ? current : left[0].date));
        } else setView({ kind: "no_slots", details });
      } else show(fresh, details);
    } else if (outcome.kind === "refused" && outcome.code !== "rate_limited") {
      show(outcome, details);
    } else {
      // Too many attempts, or no answer: the choice stays, to try again.
      setNotice(outcome.kind === "refused" ? "rate_limited" : "network");
    }
    setSubmitting(false);
  }

  const days = useMemo(() => (view.kind === "ready" ? groupByDay(view.slots) : []), [view]);

  /** The clinic's own line when the API gave one, else both centers'. */
  const phones = (details: Details | null) => {
    const clinic = phoneLink(details?.clinic.phone);
    const list = clinic ? [{ name: details?.clinic.name ?? "", phone: clinic }] : centers;
    return (
      <ul className="visit-phones" data-link-location="booking_page">
        {list.map(({ name, phone }) => (
          <li key={phone.tel}>
            <span>{name}</span>
            <a href={`tel:${phone.tel}`}>{phone.display}</a>
          </li>
        ))}
      </ul>
    );
  };

  const card = (opts: { title: string; body: string; details: Details | null; book: boolean; retry?: boolean; state: string }) => (
    <section className="visit-solo" data-visit-state={opts.state}>
      <div className="wrap form-solo">
        <div className="visit-card">
          <h1 ref={heading} tabIndex={-1}>
            {opts.title}
          </h1>
          <p>{opts.body}</p>
          {opts.retry && (
            <button type="button" className="btn btn-primary visit-wide" onClick={() => void lookUp()}>
              Try again
            </button>
          )}
          {phones(opts.details)}
          {opts.book && (
            <Link className="btn btn-outline visit-wide" href="/book">
              Request a visit instead
            </Link>
          )}
        </div>
      </div>
    </section>
  );

  if (view.kind === "loading") {
    return (
      <section className="visit-solo" data-visit-state="loading" aria-busy="true">
        <div className="wrap form-solo">
          <p className="visit-sr" role="status">
            Looking up your booking link…
          </p>
          <div className="visit-card visit-skeleton" aria-hidden="true">
            <i className="sk sk-title" />
            <i className="sk sk-line" />
            <div className="sk-row">
              <i className="sk sk-pill" />
              <i className="sk sk-pill" />
              <i className="sk sk-pill" />
              <i className="sk sk-pill" />
            </div>
            <div className="sk-row">
              <i className="sk sk-time" />
              <i className="sk sk-time" />
              <i className="sk sk-time" />
            </div>
          </div>
          <noscript>
            <p className="visit-noscript">
              This page needs JavaScript to show your open times. You can also call us: {centers.map((c) => `${c.name} ${c.phone.display}`).join(", ")}.
            </p>
          </noscript>
        </div>
      </section>
    );
  }

  if (view.kind === "no_link") {
    return card({
      state: "no_link",
      title: "Booking links come from your center",
      body: "Personal booking links are sent to current clients by our front desk. To schedule a visit, call us or send a request online.",
      details: null,
      book: true,
    });
  }

  if (view.kind === "failed") {
    return card({
      state: "failed",
      title: "We couldn’t load your open times",
      body: "Check your connection and try again. You’re also welcome to call us.",
      details: null,
      book: false,
      retry: true,
    });
  }

  if (view.kind === "refused") {
    return card({ state: view.code, details: view.details, ...REFUSED_COPY[view.code] });
  }

  if (view.kind === "no_slots") {
    return card({
      state: "no_slots",
      title: "No open times right now",
      body: view.details
        ? `Hi ${view.details.clientName}. ${view.details.practitionerName} has no open times online at the moment. Call us and we’ll find one, or send a request and our front desk will confirm a time.`
        : "There are no open times online at the moment. Call us and we’ll find one, or send a request and our front desk will confirm a time.",
      details: view.details,
      book: true,
    });
  }

  const { details } = view;
  const zone = zoneLabel(details.clinic.timezone);
  const clinicPhone = phoneLink(details.clinic.phone);

  if (view.kind === "booked") {
    const { visit } = view;
    const when = dayLabels(visit.date);
    return (
      <section className="visit-solo" data-visit-state="booked">
        <div className="wrap form-solo">
          <div className="visit-card">
            <p className="visit-kicker">Visit confirmed</p>
            <h1 ref={heading} tabIndex={-1}>
              You’re booked, {details.clientName}.
            </h1>
            <dl className="visit-details">
              <div>
                <dt>When</dt>
                <dd>
                  {when.long}
                  <br />
                  {visit.time} {zone}
                </dd>
              </div>
              <div>
                <dt>With</dt>
                <dd>{details.practitionerName} · LENS Neurofeedback</dd>
              </div>
              <div>
                <dt>Where</dt>
                <dd>
                  {details.clinic.name}
                  {details.clinic.address && (
                    <>
                      <br />
                      {details.clinic.address}
                    </>
                  )}
                </dd>
              </div>
              {clinicPhone && (
                <div data-link-location="confirmation">
                  <dt>Phone</dt>
                  <dd>
                    <a href={`tel:${clinicPhone.tel}`}>{clinicPhone.display}</a>
                  </dd>
                </div>
              )}
            </dl>
            <a className="btn btn-primary visit-wide" href={icsHref(visitIcs(details, visit))} download="hbc-visit.ics">
              Add to Calendar
            </a>
            <p className="visit-after">No payment is needed online. If you need to change this visit, please call us.</p>
            {!clinicPhone && phones(null)}
          </div>
        </div>
      </section>
    );
  }

  const shown = days.find((d) => d.date === day) ?? days[0];
  const minutes = visitMinutes(picked ?? view.slots[0]);
  const pickedDay = picked ? dayLabels(picked.date) : null;

  return (
    <div data-visit-state="ready">
      <section className="page-hero center compact visit-hero">
        <div className="wrap">
          <h1 ref={heading} tabIndex={-1}>
            Hi {details.clientName} — <span>pick a time with {details.practitionerName}</span>
          </h1>
          <ul className="visit-facts">
            <li>LENS Neurofeedback · {minutes} min</li>
            <li>
              {details.clinic.name}
              {details.clinic.address && <span className="visit-facts-address">{details.clinic.address}</span>}
            </li>
            <li>No payment needed online</li>
          </ul>
        </div>
      </section>

      <section className="sec sec-form">
        <div className="wrap form-solo">
          <div className="visit-card visit-picker">
            <p className="visit-notice" role="status" aria-live="polite" hidden={!notice}>
              {notice ? NOTICE_COPY[notice] : ""}
            </p>

            <h2 id="visit-days">Choose a day</h2>
            <div className="visit-days" role="group" aria-labelledby="visit-days">
              {days.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  className="visit-day"
                  aria-pressed={d.date === shown.date}
                  aria-label={`${d.long}, ${d.slots.length} open ${d.slots.length === 1 ? "time" : "times"}`}
                  onClick={() => {
                    setDay(d.date);
                    setPicked(null);
                  }}
                >
                  <span>{d.weekday}</span>
                  <strong>{d.monthDay}</strong>
                </button>
              ))}
            </div>

            <h2 id="visit-times">
              Open times on {shown.long} <span>({zone})</span>
            </h2>
            <div className="visit-times" role="group" aria-labelledby="visit-times">
              {shown.slots.map((s) => (
                <button
                  key={s.startsAt}
                  type="button"
                  className="visit-time"
                  aria-pressed={picked?.startsAt === s.startsAt}
                  disabled={submitting}
                  onClick={() => {
                    setPicked(s);
                    setNotice(null);
                  }}
                >
                  {s.time}
                </button>
              ))}
            </div>

            {picked && pickedDay && (
              <div className="visit-summary" ref={summary} aria-live="polite">
                <p className="visit-kicker">Your visit</p>
                <p className="visit-summary-when">
                  {pickedDay.long} at {picked.time} {zone}
                </p>
                <p className="visit-summary-what">
                  LENS Neurofeedback with {details.practitionerName} · {minutes} min · {details.clinic.name}
                </p>
                <button type="button" className="btn btn-primary visit-wide" onClick={() => void confirm()} disabled={submitting} aria-busy={submitting}>
                  {submitting ? "Booking…" : "Confirm visit"}
                </button>
              </div>
            )}
          </div>

          {/* A returning client cannot book another practitioner here; they can ask for one. */}
          <div className="visit-other" data-link-location="booking_page">
            <p>Want to see a different practitioner?</p>
            <p className="visit-other-ways">
              {(clinicPhone ? [{ name: "", phone: clinicPhone }] : centers).map((c) => (
                <a key={c.phone.tel} href={`tel:${c.phone.tel}`}>
                  Call {c.name && `${c.name} `}
                  {c.phone.display}
                </a>
              ))}
              <Link href="/book">or request a different practitioner here</Link>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
