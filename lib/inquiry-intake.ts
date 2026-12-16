// Inquiry intake — website → platform.
//
// The second destination for a contact-form submission. The first is the
// Supabase row + the "go look" email in lib/lead-notification.ts, and that
// path is UNCHANGED: Ben is running both in parallel for a few weeks, so
// nothing here may weaken or replace it. This POST is *in addition*.
//
// ── AN ADDED COPY, NEVER A REPLACEMENT (Ben, 2026-12-07) ──────────────────
// The staff email keeps arriving exactly as it does: same address, same
// content, same timing. Nothing in this file is read by, awaited by, or able
// to change the email path — forwardInquiry never throws, and its outcome is
// only logged. If the platform is down or refuses, the email still goes and
// the visitor still sees success.
//
// One request is ONE inquiry on the platform. Every post carries the saved
// row's id as `externalId`; the platform files that id once, so a retry or a
// second delivery adds nothing. The form's second page goes as
// `revision: "details"` and lands on the inquiry already filed.
//
// Wire contract: hbc-platform/context/reference/inquiry-intake-contract.md
// (platform side: backend/api/src/routes/inquiries-public.ts). The two files
// change together — if a field name here stops matching that document, the
// platform answers 400 and the front desk stops seeing inquiries.
//
// ── THE SECRET ────────────────────────────────────────────────────────────
// INQUIRY_INTAKE_SECRET is read here, in a Node route handler, and travels no
// further than the outbound request header. It has NO NEXT_PUBLIC_ prefix, is
// never returned to the browser, never logged, and never committed. Ben sets
// its value in Vercel; it must match the value set on the platform API. That
// is the whole reason the browser posts to /api/consultation instead of
// posting to the platform directly.
//
// ── THE PHI WALL ──────────────────────────────────────────────────────────
// What a visitor submits is health information about a real person, usually a
// child. Nothing from the body reaches a log line, a URL, or a third party.
// Every console call below prints shape only — an outcome, a status code, a
// count. The platform's own error bodies are safe to log verbatim because the
// contract guarantees they name fields and never echo values.

import { contactMethodLabel } from "./contact-method";

/** The visitor is waiting on this request. A hung platform must not hold the
 *  form open — the Supabase row is already committed by the time we get here,
 *  so giving up costs nothing but this one delivery. */
const INTAKE_TIMEOUT_MS = 5000;

const INTAKE_PATH = "/api/public/inquiries";

/** Site label → governed token (contract §JSON body). The site's copy is free
 *  to change; these three tokens are not. */
const WHO_FOR_TOKENS: Record<string, string> = {
  "My child": "my_child",
  Myself: "myself",
  "Someone else": "someone_else",
};

/** Site label → governed concern token (contract §Concern tokens). The
 *  platform refuses an unknown token outright, so anything not on this list is
 *  dropped from the forward rather than being allowed to 400 the whole
 *  submission — the full set is still on the Supabase row either way. */
const CONCERN_TOKENS: Record<string, string> = {
  "Focus & ADHD": "focus_adhd",
  "Anxiety & stress": "anxiety_stress",
  Sleep: "sleep",
  "Emotional regulation": "emotional_regulation",
  "School struggles": "school_struggles",
  "Brain fog": "brain_fog",
  "Something else": "something_else",
};

/** Both required fields the assistant can legitimately arrive without: a typed
 *  conversation lets a visitor skip or decline either question, but the
 *  contract requires a non-empty string for both. These say "she didn't say"
 *  in words the front desk can read, rather than inventing an answer. */
const CENTER_UNSPECIFIED = "Not sure yet";
const TIME_UNSPECIFIED = "Not specified";

/**
 * ── WHO-FOR, WHEN IT HAS NOT BEEN ASKED YET ──────────────────────────────
 * The contact form saves and forwards the lead at its first step, before it
 * asks who the call is for (components/ContactForm.tsx). The contract's
 * `whoFor` is a strict three-value enum with no "not given" member and an
 * unknown value is a 400 — nothing stored — so a form lead cannot wait on
 * that answer and cannot send the honest token either. Ben's call
 * (2026-10-13): forward on step one anyway and flag the field. So the
 * forward carries this stand-in token and the first line of `message` says,
 * in words, that who-for was not given and will be asked on the call. The
 * honest fix is platform-side — a `not_given` member on INQUIRY_WHO_FOR
 * (additions are allowed there) — and the day it exists this constant is
 * the only thing to change.
 *
 * `someone_else` rather than `myself`: a card that says "someone else"
 * prompts the desk to ask; one that says "myself" presumes.
 */
export const WHO_FOR_STAND_IN = "someone_else";
export const WHO_FOR_NOT_GIVEN_LINE =
  "[Who the call is for: NOT GIVEN on the form — asked after the callback is saved. Confirm on the call.]";

/**
 * ── STEP TWO IS THE SAME INQUIRY, SENT AGAIN ─────────────────────────────
 * What the visitor adds in the form's optional second step is posted with
 * `revision: "details"` and the same `externalId`. The platform records it
 * on the inquiry already filed — one card, never two (contract §One request,
 * one inquiry; 2026-12-07). Until then this was a second, labelled card.
 */
export const REVISION_INITIAL = "initial";
export const REVISION_DETAILS = "details";

/** Which form sent it — the labels the Follow-ups screen shows. */
const SOURCE_FORM_LABELS: Record<string, string> = {
  form: "Contact form",
  chat: "Website assistant",
  giveaway: "10-year giveaway form",
  // A returning client's request from /book/<center> (2026-12-16). A new
  // client's from the same page is an ordinary "Contact form" lead.
  rebooking: "Booking page: returning client",
};

/** The contract's shape for `externalId`: an opaque token, nothing typed. */
const EXTERNAL_ID_RE = /^[A-Za-z0-9_-]{8,100}$/;

/**
 * ── TEXT CONSENT ─────────────────────────────────────────────────────────
 * The form's "OK to text me" box goes as `textConsent`, always, as a plain
 * true or false (platform 0160, 2026-12-08: an optional boolean; only `true`
 * records consent). The front desk can text from the platform, so a lead who
 * did NOT agree also keeps this line ahead of her own words — staff read it
 * on the inquiry card, and the platform treats it as a "no" that always wins.
 */
export const NO_TEXT_CONSENT_LINE =
  "[Texts: NO consent to text this number. Call or email only.]";

export type InquiryForward = {
  /** Null when the form has not asked yet — see WHO_FOR_STAND_IN. */
  helpingWho: string | null;
  concerns: string[];
  /** The contract's key. Carries the whole name as the form collected it
   *  (first and last, one field) — the platform stores it; nothing here
   *  splits it. */
  firstName: string;
  /** Null when she gave an email and no number — the form takes either, and
   *  so does the contract (one of the two is required). */
  phone: string | null;
  email: string | null;
  preferredCenter: string | null;
  bestTime: string | null;
  /** "Best way to reach you" (call/text/email, lib/consultation.ts); rides in
   *  `message` as a labelled first line. Absent for the chat. */
  contactMethod?: string | null;
  note: string | null;
  /** "Who referred you?" (form step two). The contract has no field for it,
   *  so it rides in the message as a labelled line — ahead of her note, so
   *  the 2,000-character cap can only ever cut the note. */
  referredBy?: string | null;
  /** "How did you hear about us?" (form step two, lib/lead-options.ts) —
   *  a labelled line, like the referral. */
  heardAbout?: string | null;
  /** The honeypot, verbatim. Humans leave it empty; the platform stores a
   *  non-empty one flagged as spam and still answers 201, so a bot learns
   *  nothing from the response. Never used to reject anything here. */
  website: string | null;
  /** True when this is the form's second step re-posting an inquiry already
   *  filed — see UPDATE_LINE. */
  update?: boolean;
  /** Whether she ticked "OK to text me" — sent as `textConsent`; see
   *  NO_TEXT_CONSENT_LINE. */
  smsConsent: boolean;
  /** The saved row's id (consultation_requests.id). The platform files one
   *  inquiry per id, so sending again can never make a second one. Null only
   *  when the row could not be saved (the rescue path). */
  externalId?: string | null;
  /** "form" · "chat" · "giveaway" (the row's `source`), or "rebooking". */
  sourceForm?: string | null;
  /** The page the form was on (the row's `source_page`). */
  sourcePage?: string | null;
};

export type InquiryForwardResult =
  | { ok: true }
  | { ok: false; reason: "unconfigured" | "unmappable" | "refused" | "unavailable" | "unreachable" };

/** A failure worth one more try: the platform did not answer, or answered
 *  that it could not take the request just now. A 4xx refusal is not — the
 *  same body would be refused again. Safe to repeat: see `externalId`. */
export function isRetryable(result: InquiryForwardResult): boolean {
  return !result.ok && (result.reason === "unavailable" || result.reason === "unreachable");
}

function cap(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

/**
 * Build the wire body. Returns null only when the submission cannot satisfy
 * the contract's required fields at all (a guide signup, a `helping_who`
 * that is given but outside the governed three, or neither a phone nor an
 * email) — those are not inquiries and must not be sent. A missing `helping_who` is not that case: it is the
 * form's first step, and it forwards with the stand-in (see above).
 */
function buildBody(input: InquiryForward): Record<string, unknown> | null {
  const whoFor = input.helpingWho === null ? WHO_FOR_STAND_IN : WHO_FOR_TOKENS[input.helpingWho];
  if (!whoFor) return null;

  const firstName = input.firstName.trim();
  const phone = input.phone?.trim() ?? "";
  const email = input.email?.trim() ?? "";
  if (!firstName || (!phone && !email)) return null;

  // Map, drop unknowns, de-duplicate — the contract refuses both an unknown
  // token and a repeat, and caps the array at the size of the governed list.
  const concerns = [
    ...new Set(
      input.concerns
        .map((label) => CONCERN_TOKENS[label])
        .filter((token): token is string => Boolean(token))
    ),
  ];

  const body: Record<string, unknown> = {
    whoFor,
    firstName: cap(firstName, 100),
    preferredCenter: cap(input.preferredCenter?.trim() || CENTER_UNSPECIFIED, 100),
    bestTimeToCall: cap(input.bestTime?.trim() || TIME_UNSPECIFIED, 100),
    concerns,
    // Present-and-empty is the honest human signal; the key is always sent.
    website: input.website ?? "",
  };

  // Optional keys are omitted rather than sent null — the schema is .strict()
  // and types these as string-or-absent. One of phone / email is always here.
  if (phone) body.phone = cap(phone, 40);
  if (email) body.email = cap(email, 200);

  // Which request this is, and where it came from.
  const externalId = input.externalId?.trim();
  if (externalId && EXTERNAL_ID_RE.test(externalId)) body.externalId = externalId;
  body.revision = input.update ? REVISION_DETAILS : REVISION_INITIAL;
  const sourceForm = input.sourceForm ? SOURCE_FORM_LABELS[input.sourceForm] : undefined;
  if (sourceForm) body.sourceForm = sourceForm;
  const sourcePage = input.sourcePage?.trim();
  if (sourcePage) body.sourcePage = cap(sourcePage, 200);

  // Ticked → true, not ticked → false. Sent on both revisions, so page two
  // says the same thing page one did.
  body.textConsent = input.smsConsent === true;

  // The flag lines come first, then her words. Capped as a whole at the
  // contract's limit; the lines are short enough that her note is what gets
  // cut, and only in the last few dozen characters of a 2,000-character one.
  const message = [
    input.helpingWho === null ? WHO_FOR_NOT_GIVEN_LINE : null,
    input.smsConsent ? null : NO_TEXT_CONSENT_LINE,
    contactMethodLabel(input.contactMethod) ? `Best way to reach them: ${contactMethodLabel(input.contactMethod)}` : null,
    input.referredBy?.trim() ? `Referred by: ${input.referredBy.trim()}` : null,
    input.heardAbout?.trim() ? `Heard about us: ${input.heardAbout.trim()}` : null,
    input.note?.trim() || null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n\n");
  if (message) body.message = cap(message, 2000);

  return body;
}

/** The "off" line is logged once per server instance, not once per lead. */
let loggedUnconfigured = false;

/**
 * Deliver one inquiry to the platform. NEVER throws and never rejects: every
 * caller runs after the Supabase row is committed, so the visitor's submission
 * is already safe and the response she sees must not depend on this.
 */
export async function forwardInquiry(
  input: InquiryForward
): Promise<InquiryForwardResult> {
  const secret = process.env.INQUIRY_INTAKE_SECRET;
  const apiBase = process.env.INQUIRY_API_BASE;

  if (!secret || !apiBase) {
    // Switched OFF on purpose (Ben, 2026-10-15): the two variables stay
    // unset until the HBC app is finished. Skip cleanly — no effect on the
    // lead, the emails or the visitor — and say so once per server
    // instance, quietly, rather than as an error on every lead. Setting both
    // variables again turns delivery back on with no other change.
    if (!loggedUnconfigured) {
      loggedUnconfigured = true;
      const missing = [
        !apiBase ? "INQUIRY_API_BASE" : null,
        !secret ? "INQUIRY_INTAKE_SECRET" : null,
      ]
        .filter(Boolean)
        .join(" and ");
      console.info(`[destination: platform] off — ${missing} not set; skipping.`);
    }
    return { ok: false, reason: "unconfigured" };
  }

  const body = buildBody(input);
  if (!body) {
    console.error(
      "[destination: platform] NOT forwarded — submission has no contract-valid " +
        "shape (who-we're-helping outside the governed three, or missing a name or any way to reach them)."
    );
    return { ok: false, reason: "unmappable" };
  }

  const url = `${apiBase.replace(/\/+$/, "")}${INTAKE_PATH}`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Server-side only. This header is the whole authentication.
        "x-hbc-inquiry-secret": secret,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(INTAKE_TIMEOUT_MS),
    });

    if (response.ok) return { ok: true };

    // Safe to log verbatim: the contract guarantees these bodies name a field
    // and a rule, never a submitted value.
    const detail = await response.text().catch(() => "");
    console.error(
      `[destination: platform] refused: ${response.status} ${cap(detail, 200)}`
    );
    // 5xx and 429 are "not just now"; anything else would be refused again.
    return { ok: false, reason: response.status >= 500 || response.status === 429 ? "unavailable" : "refused" };
  } catch (error) {
    // Timeout, DNS, TLS, connection refused. Shape only — an error from fetch
    // can carry the URL, and the URL is ours, but nothing from the body.
    const name = error instanceof Error ? error.name : "unknown";
    console.error(
      `[destination: platform] unreachable (${name}) — timeout, DNS, TLS, or ` +
        "connection refused. The other destinations are unaffected."
    );
    return { ok: false, reason: "unreachable" };
  }
}
