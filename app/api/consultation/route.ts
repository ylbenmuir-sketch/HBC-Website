import { NextResponse, after } from "next/server";
import {
  CENTER_UNSPECIFIED,
  HELPING_OPTIONS,
  concernList,
  isContactMethod,
  str,
  supabaseAdmin,
} from "@/lib/consultation";
import {
  sendGuideNotification,
  sendLeadNotification,
  sendVisitorConfirmation,
  type LeadDetails,
  type SendResult,
} from "@/lib/lead-notification";
import { shouldEmailVisitor, visitorReplyTo } from "@/lib/email/format";
import { visitorContent } from "@/lib/email/visitor-content";
import { GUIDE_TITLE } from "@/lib/site-config";
import { notificationSubject, routeLead, type LeadSource, type Recipients } from "@/lib/lead-routing";
import { forwardInquiry, isRetryable } from "@/lib/inquiry-intake";
import { sendConfirmationText } from "@/lib/sms-confirmation";
import { PHONE_DISPLAY } from "@/lib/site-config";
import { CONSENT_TEXT_MAX } from "@/lib/sms-consent";
import { capitalizeName } from "@/lib/name-case";
import { RELEASE_JOB, holdEnv, holdMs, shouldHold } from "@/lib/held-notification";
import { supabaseHeldStore } from "@/lib/held-notification-store";
import { sweepDue } from "@/lib/release-job";
import { giveawayClosed } from "@/lib/giveaway/engine";
import { checkGiftCode, checkOffer, giftCenterFor, giftCodeRefusalMessage, offerRefusalMessage, redeemGift } from "@/lib/giveaway/offers";
import { CALL_ME_TEXT } from "@/lib/call-consent";
import { isUsPhone, looksLikeEmail } from "@/lib/lead-options";
import {
  checkFormRateLimit,
  checkFormToken,
  formClientKey,
  guardEnforced,
  isInternalSubmit,
} from "@/lib/form-guard";
import { AD_FIELDS, UTM_FIELDS, cleanClickId, cleanHook, cleanUtm, isLeadSource } from "@/lib/attribution";
import { metaContext, sendMetaEvent } from "@/lib/meta-capi";
import { isMetaEventId } from "@/lib/meta";
import { bookingNote, readBooking } from "@/lib/booking";
import { SITE_URL } from "@/lib/site-config";

export const runtime = "nodejs";

/**
 * Two row shapes, one table (see the migrations):
 *   consultation — the contact form or the chat; someone is expecting a call.
 *   guide        — the "Not ready to call?" capture; an email address only.
 */
const SUBMISSION_TYPES = new Set(["consultation", "guide"]);

/**
 * Which channel the request arrived through (phase-8-chatbot.md §5). The site
 * assistant reuses this route rather than getting one of its own, so `source`
 * is the whole of what distinguishes the two. Absent means the form, which is
 * what every caller before the assistant existed was.
 */
const SUBMISSION_SOURCES = new Set(["form", "chat", "giveaway"]);

/**
 * Whether the visitor is ready to book. Absent means "book" — every caller
 * today. "more_info" routes to LEADS_MORE_INFO (lib/lead-routing.ts); no page
 * sends it yet, so adding a "just want more information" path to a form is
 * this one key and nothing else.
 */
const SUBMISSION_INTENTS = new Set(["book", "more_info"]);

type Payload = {
  type?: unknown;
  source?: unknown;
  /** The 10-year giveaway offer code (source "giveaway" only). */
  offer_code?: unknown;
  intent?: unknown;
  helping_who?: unknown;
  concerns?: unknown;
  first_name?: unknown;
  phone?: unknown;
  email?: unknown;
  preferred_center?: unknown;
  best_time?: unknown;
  /** "Best way to reach you": call, text or email (lib/contact-method.ts).
   *  Required on the form (it enforces that), never sent by the chat. */
  contact_method?: unknown;
  note?: unknown;
  /** "Who referred you?" — optional, on the form's first step. */
  referred_by?: unknown;
  source_page?: unknown;
  /** True only when she ticked the box (form) or said yes (chat). */
  sms_consent?: unknown;
  /** The consent wording exactly as it was shown to her, ticked or not. */
  sms_consent_text?: unknown;
  /** The 10-year giveaway path's call-me box (lib/call-consent.ts; fix list
   *  rev 2, P0-8): true only when ticked, with a number to call. */
  call_me?: unknown;
  /** Its wording, exactly as shown; must equal CALL_ME_TEXT. */
  call_me_text?: unknown;
  /** The honeypot (see the read in the handler) — hidden from real visitors. */
  website?: unknown;
  /** The page token the form's script fetched (lib/form-guard.ts). */
  form_token?: unknown;
  /** Where the visit started (lib/attribution.ts, 2026-11-09): the first
   *  page's utm tags, cleaned, and "instagram" when it was. About the link. */
  utm_source?: unknown;
  utm_medium?: unknown;
  utm_campaign?: unknown;
  utm_content?: unknown;
  lead_source?: unknown;
  /** Migration 0022 (2026-11-11): /start's headline code (`h`). */
  hook?: unknown;
  /** Migration 0020 (2026-11-09): utm_term and the ad click ids. */
  utm_term?: unknown;
  fbclid?: unknown;
  gclid?: unknown;
  /** When the visit landed (ms) — only for Meta's fbc, never saved. */
  landed_at?: unknown;
  /** The Meta Lead's dedup id and the page it was sent from (lib/meta-capi.ts). Never saved. */
  meta_event_id?: unknown;
  meta_page?: unknown;
  /** A booking page (/book/<center>, 2026-12-16) — read by lib/booking.ts → readBooking. */
  booking_center?: unknown;
  booking_visitor?: unknown;
  booking_practitioner?: unknown;
  booking_days?: unknown;
  booking_times?: unknown;
  booking_reason?: unknown;
  /** Booking pages only: the contact form's one name field is first_name. */
  last_name?: unknown;
};

/** The attribution columns (migration 0019), in one place for the retry. */
const ATTRIBUTION_COLUMNS = [...UTM_FIELDS, "lead_source"] as const;

/* ------------------------------------------------------------------ */
/* The destinations                                                    */
/* ------------------------------------------------------------------ */
/**
 * In order, and the order is the guarantee (Ben, 2026-10-14):
 *
 *   1. supabase — the row of record, written FIRST. Nothing is emailed or
 *                 texted before this has answered.
 *   2. email    — the lead itself, to the inbox lib/lead-routing.ts names.
 *                 A contact-form lead's is HELD instead (Ben, 2026-10-15)
 *                 and sent once, with page two in it, when she saves or
 *                 skips page two or after two minutes — but only while
 *                 the release job is demonstrably running; otherwise it
 *                 goes here as before (lib/held-notification.ts).
 *      platform — the inquiry on the front desk's Follow-ups screen.
 *                 These two run side by side.
 *   3. the row is stamped with where the email went (notify_* columns, and
 *      the delivered Message-ID the page-two update threads under), so
 *      every lead can be audited against its route later.
 *   4. the visitor's confirmation email (lib/email/format.ts →
 *      shouldEmailVisitor) and the confirmation text (only with consent),
 *      side by side, only on a saved row. Each is written down on the row
 *      and neither can change what the visitor is told.
 *
 * What the visitor is told follows the row alone. Saved → success, whatever
 * the email or the text did; their failures are logged against the row's id
 * and stamped on it. NOT saved → a clear error with the phone number, never
 * a success: the record does not exist. The email is still sent in that
 * case, marked as the only copy, so the lead is not lost while she decides
 * whether to call.
 *
 * Each function below NEVER throws. Log lines carry the route, the row id
 * and the error — never a submitted value: what a visitor types here is
 * health information about a real person, usually a child.
 */

/** PostgREST's "no such column" for one named column: PGRST204 (schema
 *  cache) or Postgres 42703 (undefined column), naming it. */
function isMissingColumn(error: { code?: string; message?: string }, column: string): boolean {
  return (
    (error.code === "PGRST204" || error.code === "42703") &&
    typeof error.message === "string" &&
    error.message.includes(column)
  );
}

/** The row of record. Owns its own config check — a missing env var is this
 *  destination failing, not the request failing. Resolves to the new row's id,
 *  or null when nothing was saved. */
async function saveRow(values: Record<string, unknown>): Promise<string | null> {
  const supabase = supabaseAdmin();
  if (!supabase) {
    console.error(
      "[destination: supabase] NOT saved — SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set."
    );
    return null;
  }
  try {
    let { data, error } = await supabase
      .from("consultation_requests")
      .insert(values)
      .select("id")
      .single();
    // The newest column (contact_method, migration 0011) may not exist yet:
    // PostgREST refuses the whole insert with PGRST204 ("Could not find the
    // 'contact_method' column"). The lead must not be the thing lost, so the
    // insert is retried once without it and the log says what to apply.
    // An email-only lead before migration 0012: the 0004 shape check still
    // requires a phone. The lead must not be lost, so it is saved with an
    // empty phone (not null — the check reads NOT NULL) and the log says what
    // to apply. Nothing downstream treats "" as a number.
    if (
      error &&
      error.code === "23514" &&
      typeof error.message === "string" &&
      error.message.includes("consultation_requests_shape_check") &&
      values.phone == null &&
      values.email
    ) {
      console.error(
        "[destination: supabase] email-only lead refused by the old shape check — migration 0012 is not applied; saving with an empty phone."
      );
      ({ data, error } = await supabase
        .from("consultation_requests")
        .insert({ ...values, phone: "" })
        .select("id")
        .single());
    }
    // The call-me columns (migration 0014) may not exist yet either: the
    // lead is saved without them and the log says what to apply.
    if (error && "call_consent" in values && (isMissingColumn(error, "call_consent") || isMissingColumn(error, "call_consent_text") || isMissingColumn(error, "call_consent_at"))) {
      console.error("[destination: supabase] call_consent columns missing — migration 0014 is not applied; saving the lead without them.");
      const { call_consent: _a, call_consent_text: _b, call_consent_at: _c, ...rest } = values;
      void _a;
      void _b;
      void _c;
      values = rest;
      ({ data, error } = await supabase.from("consultation_requests").insert(values).select("id").single());
    }
    // hook (migration 0022, 2026-11-11) may not exist yet: the lead is
    // saved without it and the log says what to apply.
    // Checked again after the 0020/0019 retries below: the database names
    // one missing column at a time, in no promised order.
    const withoutHook = async () => {
      if (!(error && "hook" in values && isMissingColumn(error, "hook"))) return;
      console.error("[destination: supabase] hook column missing — migration 0022 is not applied; saving the lead without it.");
      values = Object.fromEntries(Object.entries(values).filter(([k]) => k !== "hook"));
      ({ data, error } = await supabase.from("consultation_requests").insert(values).select("id").single());
    };
    await withoutHook();
    // utm_term / fbclid / gclid (migration 0020, 2026-11-09) may not exist
    // yet: the lead is saved without them and the log says what to apply.
    if (error && AD_FIELDS.some((c) => c in values && isMissingColumn(error!, c))) {
      console.error("[destination: supabase] utm_term/fbclid/gclid columns missing — migration 0020 is not applied; saving the lead without them.");
      values = Object.fromEntries(Object.entries(values).filter(([k]) => !(AD_FIELDS as readonly string[]).includes(k)));
      ({ data, error } = await supabase.from("consultation_requests").insert(values).select("id").single());
    }
    // The attribution columns (migration 0019, 2026-11-09) may not exist
    // yet: the lead is saved without them (and without 0020's, which come
    // after) and the log says what to apply.
    if (error && ATTRIBUTION_COLUMNS.some((c) => c in values && isMissingColumn(error!, c))) {
      console.error("[destination: supabase] utm_*/lead_source columns missing — migration 0019 is not applied; saving the lead without them.");
      values = Object.fromEntries(Object.entries(values).filter(([k]) => !([...ATTRIBUTION_COLUMNS, ...AD_FIELDS] as readonly string[]).includes(k)));
      ({ data, error } = await supabase.from("consultation_requests").insert(values).select("id").single());
    }
    await withoutHook();
    if (error && "giveaway_code" in values && isMissingColumn(error, "giveaway_code")) {
      console.error("[destination: supabase] giveaway_code column missing — migration 0017 is not applied; saving the lead without it.");
      const { giveaway_code: _gc, ...rest } = values;
      void _gc;
      values = rest;
      ({ data, error } = await supabase.from("consultation_requests").insert(values).select("id").single());
    }
    if (error && "giveaway_channel" in values && isMissingColumn(error, "giveaway_channel")) {
      console.error("[destination: supabase] giveaway_channel column missing — migration 0016 is not applied; saving the lead without it.");
      const { giveaway_channel: _g, ...rest } = values;
      void _g;
      values = rest;
      ({ data, error } = await supabase.from("consultation_requests").insert(values).select("id").single());
    }
    if (error && "contact_method" in values && isMissingColumn(error, "contact_method")) {
      console.error(
        "[destination: supabase] contact_method column missing — migration 0011 is not applied; saving the lead without it."
      );
      const { contact_method: _dropped, ...rest } = values;
      void _dropped;
      ({ data, error } = await supabase.from("consultation_requests").insert(rest).select("id").single());
    }
    if (error) {
      // `message` and `code` only — deliberately NOT `details` or `hint`,
      // which are where Postgres puts the offending value ("Key (email)=(…)").
      // A network failure (paused project, DNS, TLS) surfaces here too, as
      // "TypeError: fetch failed".
      console.error(
        `[destination: supabase] insert failed: ${error.message}${
          error.code ? ` (code ${error.code})` : ""
        }`
      );
      return null;
    }
    return typeof data?.id === "string" ? data.id : null;
  } catch (err) {
    // createClient throws on a malformed URL; fetch can reject outright.
    console.error(
      `[destination: supabase] insert threw: ${
        err instanceof Error ? `${err.name}: ${err.message}` : "unknown error"
      }`
    );
    return null;
  }
}

/**
 * The office notification (lib/lead-notification.ts), already routed. A
 * consultation carries the lead in the body; a guide signup carries the
 * address. Separate messages, because a guide signup is not a callback and
 * must not read like one.
 *
 * The guide itself is not sent from here. The visitor gets it in the success
 * state of components/GuideCta.tsx — static files, so delivery has no provider
 * to fail and no key to be missing.
 */
async function notifyOffice(
  guide: { email: string; sourcePage: string | null; rowId: string | null } | null,
  lead: LeadDetails | null,
  recipients: Recipients,
  subject: string
): Promise<SendResult & { rfcMessageId: string | null }> {
  const leadId = (guide ?? lead)?.rowId ?? "NOT-SAVED";
  let result: SendResult & { rfcMessageId: string | null };
  try {
    result = guide
      ? { ...(await sendGuideNotification({ ...guide, guideTitle: GUIDE_TITLE }, recipients, subject)), rfcMessageId: null }
      : lead
        ? await sendLeadNotification(lead, recipients, subject)
        : { status: "not_configured", messageId: null, error: "nothing to send", rfcMessageId: null };
  } catch (err) {
    result = {
      status: "failed",
      messageId: null,
      error: `threw: ${err instanceof Error ? err.name : "unknown error"}`,
      rfcMessageId: null,
    };
  }
  const where = `route=${recipients.route} env=${recipients.envVar ?? "none"} lead=${leadId}`;
  if (result.status === "sent") {
    console.log(`[destination: email] sent ${where} resend_id=${result.messageId ?? "?"}`);
  } else {
    console.error(`[destination: email] NOT sent (${result.status}) ${where} error="${result.error}"`);
  }
  return result;
}

/**
 * Step 2a: hold a form lead's staff notification instead of sending it
 * (lib/held-notification.ts). True only when the hold was decided AND
 * written; false means "send it now", and the log says why. Never throws.
 */
async function holdNotification(
  rowId: string,
  lead: LeadDetails,
  recipients: Recipients
): Promise<boolean> {
  if (lead.source !== "form") return false;
  const cronSecretSet = Boolean(process.env.CRON_SECRET?.trim());
  const env = holdEnv();
  // The heartbeat is read only when it could matter.
  const heartbeat = cronSecretSet && !lead.honeypotFilled
    ? await supabaseHeldStore.heartbeat(`${RELEASE_JOB}:${env}`)
    : null;
  const now = new Date();
  const decision = shouldHold({
    type: "consultation",
    source: lead.source,
    saved: true,
    honeypotFilled: lead.honeypotFilled,
    cronSecretSet,
    heartbeat,
    now,
  });
  if (!decision.hold) {
    console.log(`[held notification] not held lead=${rowId} — ${decision.reason}; sending at step one`);
    return false;
  }
  const ok = await supabaseHeldStore.hold(rowId, {
    until: new Date(now.getTime() + holdMs()),
    env,
    recipients,
  });
  if (ok) console.log(`[held notification] held lead=${rowId} env=${env} for ${Math.round(holdMs() / 1000)} s`);
  else console.error(`[held notification] hold failed lead=${rowId} — sending at step one`);
  return ok;
}

/**
 * Step 3: stamp the row with where its notification went. A separate update
 * rather than part of the insert, so these audit columns can never be the
 * reason a lead fails to save. A failure here is logged and nothing more.
 */
async function recordRouting(
  rowId: string,
  recipients: Recipients,
  result: SendResult & { rfcMessageId: string | null }
): Promise<void> {
  const supabase = supabaseAdmin();
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from("consultation_requests")
      .update({
        notify_route: recipients.route,
        notify_env: recipients.envVar,
        notify_to: recipients.to,
        notify_cc: recipients.cc,
        notify_status: result.status,
        notify_message_id: result.messageId,
        notify_error: result.error,
        notify_rfc_message_id: result.rfcMessageId,
      })
      .eq("id", rowId);
    if (error) {
      console.error(
        `[routing record] lead=${rowId} not stamped: ${error.message}${
          error.code ? ` (code ${error.code})` : ""
        }`
      );
    }
  } catch (err) {
    console.error(
      `[routing record] lead=${rowId} not stamped: ${
        err instanceof Error ? `${err.name}: ${err.message}` : "unknown error"
      }`
    );
  }
}

/**
 * The visitor's "We got your request" email, written down on her row like
 * the notification. Never throws; a failure is logged and stored, and the
 * response she gets does not change.
 */
async function confirmToVisitor(
  rowId: string,
  email: string,
  name: string | null,
  recipients: Recipients
): Promise<void> {
  let result: SendResult;
  try {
    result = await sendVisitorConfirmation({
      to: email,
      replyTo: visitorReplyTo(recipients),
      content: visitorContent(name, recipients.route),
    });
  } catch (err) {
    result = { status: "failed", messageId: null, error: `threw: ${err instanceof Error ? err.name : "unknown error"}` };
  }
  if (result.status === "sent") {
    console.log(`[destination: visitor email] sent lead=${rowId} resend_id=${result.messageId ?? "?"}`);
  } else {
    console.error(`[destination: visitor email] NOT sent (${result.status}) lead=${rowId} error="${result.error}"`);
  }
  const supabase = supabaseAdmin();
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from("consultation_requests")
      .update({
        confirm_email_status: result.status,
        confirm_email_message_id: result.messageId,
        confirm_email_error: result.error,
      })
      .eq("id", rowId);
    if (error) console.error(`[visitor email record] lead=${rowId} not stamped: ${error.message}`);
  } catch (err) {
    console.error(`[visitor email record] lead=${rowId} not stamped: ${err instanceof Error ? err.name : "unknown error"}`);
  }
}

/* ------------------------------------------------------------------ */
/* Two encodings, one handler                                          */
/* ------------------------------------------------------------------ */
/**
 * The form posts JSON from its submit handler. Without JavaScript — or when
 * the bundle never attached that handler — the browser posts the same fields
 * form-encoded to the form's `action`, which is this route
 * (components/ContactForm.tsx, "No JavaScript"). That post is answered with
 * a redirect to a page, never JSON: /contact/sent on a saved row,
 * /contact/not-sent otherwise. Every refusal, either encoding, is logged
 * with its status and message (never a submitted value), so a rejected
 * person is always visible server-side.
 */
function isFormEncoded(request: Request): boolean {
  const type = request.headers.get("content-type")?.toLowerCase() ?? "";
  return type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data");
}

async function formPayload(request: Request): Promise<Payload> {
  const form = await request.formData();
  const field = (name: string): string | undefined => {
    const value = form.get(name);
    return typeof value === "string" ? value : undefined;
  };
  const consent = field("sms_consent");
  return {
    first_name: field("first_name"),
    phone: field("phone"),
    email: field("email"),
    preferred_center: field("preferred_center") || undefined,
    referred_by: field("referred_by"),
    note: field("note"),
    website: field("website") ?? "",
    // Never present on a real no-JavaScript post: the token is fetched by
    // the form's script. Read so a script that copies one in is still
    // checked like any other request.
    form_token: field("form_token"),
    source_page: field("source_page"),
    sms_consent_text: field("sms_consent_text"),
    // A ticked checkbox posts "on"; an unticked one posts nothing.
    sms_consent: consent === "on" || consent === "true",
    // The 10-year giveaway path (P0-9): its booking fields reach the route
    // without JavaScript too.
    source: field("source") || undefined,
    offer_code: field("offer_code") || undefined,
    call_me: field("call_me") === "on" || field("call_me") === "true",
    call_me_text: field("call_me_text"),
    // A booking page's fields (2026-12-16).
    booking_center: field("booking_center"),
    booking_visitor: field("booking_visitor"),
    booking_practitioner: field("booking_practitioner"),
    booking_days: form.getAll("booking_days"),
    booking_times: form.getAll("booking_times"),
    booking_reason: field("booking_reason"),
    last_name: field("last_name"),
  };
}

function reply(
  htmlForm: boolean,
  request: Request,
  body: { ok?: boolean; id?: string | null; error?: string; retry?: string },
  init: { status: number; headers?: Record<string, string> }
): NextResponse {
  if (init.status >= 400) {
    console.warn(`[submission] refused ${init.status}${htmlForm ? " (html form post)" : ""}: ${body.error ?? "no message"}`);
  }
  if (!htmlForm) return NextResponse.json(body, init);
  return NextResponse.redirect(new URL(init.status < 300 ? "/contact/sent" : "/contact/not-sent", request.url), 303);
}

/**
 * POST — a new request. For the contact form this is **step one** (Ben,
 * 2026-10-26): a name (first and last, one field), a phone or an email, the center, and optionally
 * who referred them and a one-line note. The row is saved and the lead email
 * started here (held for step two — lib/held-notification.ts), before the
 * form shows anything else; the optional second step (who it's for,
 * concerns, best time, best way to reach them, text consent, how they heard
 * about us) PATCHes the row whose id this returns. The chat sends everything in one POST, with
 * `helping_who` already answered.
 */
export async function POST(request: Request) {
  const htmlForm = isFormEncoded(request);

  // ── 0. The spam guard (Ben, 2026-11-08; lib/form-guard.ts) ─────────────
  // Before anything is saved, emailed or texted. The assistant's in-process
  // submit is exempt (its own rate limit; it never crosses the network).
  // Every refusal is logged with its reason and country — never a value.
  const internal = isInternalSubmit(request);
  const enforce = !internal && guardEnforced();
  const refuseSpam = (reason: string, status: number, error: string, extra: { retry?: string; headers?: Record<string, string> } = {}) => {
    console.warn(
      `[spam guard] refused reason=${reason}${htmlForm ? " (html form post)" : ""} country=${request.headers.get("x-vercel-ip-country") ?? "?"}`
    );
    return reply(htmlForm, request, { error, ...(extra.retry ? { retry: extra.retry } : {}) }, { status, headers: extra.headers });
  };
  const couldNotSend = `We couldn't send your request just now. Please refresh the page and try again — or call us at ${PHONE_DISPLAY}.`;

  if (enforce) {
    const rate = checkFormRateLimit(formClientKey(request));
    if (!rate.allowed) {
      return refuseSpam("rate_limit", 429, `Too many requests from this connection. Please try again later — or call us at ${PHONE_DISPLAY}.`, {
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      });
    }
  }

  let body: Payload;
  try {
    body = htmlForm ? await formPayload(request) : await request.json();
  } catch {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }

  // The honeypot: a field real visitors never see (components/ContactForm.tsx)
  // and so always send empty. Filled means a script filled every input it
  // found — refused, never saved, nothing sent. (Until 2026-11-08 it only
  // flagged the lead; the flood did not fill it, but the rule stands.)
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return refuseSpam("honeypot", 400, couldNotSend);
  }

  if (enforce) {
    const token = checkFormToken(body.form_token);
    if (!token.ok) {
      // 403 with retry "form_token": the form's script fetches a fresh token
      // and tries once more (lib/form-token-client.ts). A script without
      // one gets the same answer and nothing else.
      return refuseSpam(`token_${token.reason}`, 403, couldNotSend, { retry: "form_token" });
    }
  }

  const type = str(body.type, 20) ?? "consultation";
  if (!SUBMISSION_TYPES.has(type)) {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }
  const isGuide = type === "guide";

  const requestedSource = str(body.source, 20) ?? "form";
  // The giveaway path's no-JavaScript post always says "giveaway"; with the
  // code box left empty it is an ordinary request, not a refusal (P0-9).
  const source = requestedSource === "giveaway" && !str(body.offer_code, 20) ? "form" : requestedSource;
  if (!SUBMISSION_SOURCES.has(source)) {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }

  const intent = str(body.intent, 20) ?? "book";
  if (!SUBMISSION_INTENTS.has(intent)) {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }

  // A booking page's request (/book/<center>; Ben, 2026-12-16). It is an
  // ordinary form lead on the same path, except: a returning client's is
  // labeled a rebooking (the note, and the platform's "which form" label);
  // the staff email is never held, because there is no page two to wait for;
  // and the visitor gets no automatic email or text.
  //
  // FIRM RULE: a new client can never book an intake, a brain map or a first
  // appointment from these pages, now or later. Theirs is a normal new lead,
  // not labeled, and the front desk calls them. Any self-booking added here
  // is for `visitor === "returning"` only.
  const booking = readBooking(body);
  if (booking === "invalid" || (booking && (isGuide || source !== "form"))) {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }

  // A 10-year giveaway booking (GIVEAWAY-PLAN.md §4): the code must be one we
  // issued, unredeemed, inside the offer window. Refused codes say why, so
  // the visitor can fix the code or book without it. The offer row is
  // stamped after the lead saves (step 1b below).
  const offerCode = source === "giveaway" ? str(body.offer_code, 20)?.toUpperCase() ?? null : null;
  // A prize's Brain Map gift certificate (GIFT-MON … GIFT-SAT — Ben,
  // 2026-11-03): one code per day, for tracking only; no offer row, no
  // redemption. The lead email shows the code; staff handle the rest.
  const giftCert = offerCode ? checkGiftCode(offerCode) : null;
  if (giftCert && !giftCert.ok) {
    return reply(htmlForm, request, { error: giftCodeRefusalMessage(giftCert.reason) }, { status: 400 });
  }
  const offer = offerCode && !giftCert ? await checkOffer(offerCode) : null;
  if (source === "giveaway" && !giftCert && (!offer || !offer.ok)) {
    return reply(htmlForm, request, { error: offerRefusalMessage(offer && !offer.ok ? offer.reason : giveawayClosed() ? "closed" : "unknown") }, { status: 400 });
  }

  // The form and the chat both send first and last in one field under this
  // key — the column is older than the field — and every consumer stores it
  // whole; only the greetings use the first word (lib/first-name.ts).
  // Capitalized here, once, so the row, the email, the subject, the platform
  // and the text all carry "Ben Muir" for "ben muir" (lib/name-case.ts).
  // The booking pages ask for the two separately and need both; they are
  // joined here, so everything after reads one whole name as before.
  const givenName = str(body.first_name, 100);
  const rawName = booking ? (givenName && booking.lastName ? str(`${givenName} ${booking.lastName}`, 100) : null) : givenName;
  const firstName = rawName ? capitalizeName(rawName) : null;
  const phone = str(body.phone, 40);
  const helpingWho = str(body.helping_who, 40);
  const email = str(body.email, 200);

  if (email && !looksLikeEmail(email)) {
    return reply(htmlForm, request, 
      { error: "That email address doesn't look right." },
      { status: 400 }
    );
  }

  if (isGuide) {
    // A guide signup is only ever an address — nothing else is collected.
    if (!email) {
      return reply(htmlForm, request, 
        { error: "Please add an email address to get the guide." },
        { status: 400 }
      );
    }
  } else if (!firstName || !phone || !email) {
    // A name, a phone AND an email — all three, from the form, a giveaway
    // booking through it, and the assistant (Ben, 2026-12-07). From
    // 2026-10-26 until then the form took a phone OR an email. The form's
    // own check (lib/contact-step-one.ts) says which field is missing; this
    // is the same rule for anything that reaches the route without it.
    return reply(htmlForm, request, 
      { error: "Please add your name, phone number and email so we can reach you." },
      { status: 400 }
    );
  }

  // A typed phone must be a real US number (lib/lead-options.ts → isUsPhone):
  // the flood's numbers had area codes like 991. Held to the form: the assistant's own flow
  // reads the number, and a giveaway booking needs an issued offer code and
  // comes through the same form, which checks the number before sending.
  if (source === "form" && !isGuide && phone && !isUsPhone(phone)) {
    return reply(htmlForm, request,
      { error: "That phone number doesn't look like a U.S. number — please check it." },
      { status: 400 }
    );
  }

  // Optional on a consultation (the form asks it in step two), but when it is
  // sent it has to be one of the three the row and the platform understand.
  if (helpingWho && !HELPING_OPTIONS.has(helpingWho)) {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }

  const concerns = concernList(body.concerns);
  // The nearer center from the entrant's ZIP stands in when a giveaway
  // booking did not choose one (decision 9).
  const chosenCenter = booking ? booking.center.name : str(body.preferred_center, 60);
  // The redemption is recorded against the chosen center, else the nearer
  // one by ZIP (Concierge included — Ben, 2026-11-03).
  const giftCenter = offer?.ok ? giftCenterFor(chosenCenter, offer.nearestCenter) : null;
  const preferredCenter = isGuide
    ? null
    : offer?.ok && (!chosenCenter || chosenCenter === CENTER_UNSPECIFIED) && offer.nearestCenter
      ? offer.nearestCenter
      : (chosenCenter ?? CENTER_UNSPECIFIED);
  const bestTime = str(body.best_time, 40);
  const note = booking ? bookingNote(booking) : str(body.note, 2000);
  const referredBy = isGuide ? null : str(body.referred_by, 200);
  const sourcePage = str(body.source_page, 200);

  // "Best way to reach you" (lib/contact-method.ts). The form requires it
  // and sends one of three values; the chat never sends the key. Anything
  // else is a malformed request, not a lead.
  if (body.contact_method !== undefined && body.contact_method !== null && !isContactMethod(body.contact_method)) {
    return reply(htmlForm, request, { error: "Invalid request." }, { status: 400 });
  }
  const contactMethod = !isGuide && isContactMethod(body.contact_method) ? body.contact_method : null;

  // Text-message consent (lib/sms-consent.ts). Opt-in, never assumed: only
  // a literal `true` that arrives WITH the wording she was shown counts, so
  // an old cached form, a script, or a guide signup is a no. The wording is
  // stored whether or not she ticked it — what she was offered is part of
  // the record — and the time is the server's, at the moment the request
  // that carried her answer arrived, never a time the browser sent.
  const smsConsentText = isGuide ? null : str(body.sms_consent_text, CONSENT_TEXT_MAX);
  // And only with a number to text: a tick beside an empty phone field is no.
  const smsConsent = !isGuide && body.sms_consent === true && smsConsentText !== null && phone !== null;
  // The giveaway path's call-me box: the exact words or nothing; a yes needs a phone.
  const callMeText = !isGuide && body.call_me_text === CALL_ME_TEXT ? CALL_ME_TEXT : null;
  const callMe = callMeText !== null && body.call_me === true && phone !== null;

  // Where the visit started (lib/attribution.ts; migration 0019). Cleaned
  // the way the giveaway cleans its tags; lead_source only from the fixed
  // list. Only keys with a value are written, so saveRow's retry can drop
  // them whole and an untagged visit's row carries none.
  const attribution: Record<string, string> = {};
  for (const field of UTM_FIELDS) {
    const v = cleanUtm(body[field]);
    if (v) attribution[field] = v;
  }
  if (isLeadSource(body.lead_source)) attribution.lead_source = body.lead_source;
  // Migration 0020: utm_term cleaned like the others; the click ids keep their case.
  const utmTerm = cleanUtm(body.utm_term);
  if (utmTerm) attribution.utm_term = utmTerm;
  // Migration 0022: /start's headline code — a letter and a digit or two, or nothing.
  const hook = cleanHook(body.hook);
  if (hook) attribution.hook = hook;
  for (const field of ["fbclid", "gclid"] as const) {
    const v = cleanClickId(body[field]);
    if (v) attribution[field] = v;
  }

  // The honeypot, read raw rather than through str(): empty is the normal
  // human answer, and str() maps empty to null. A filled one was refused at
  // the top (step 0), so this is "" for every request that gets here; the
  // flagging below stays as a second line should that check ever move.
  const honeypot = typeof body.website === "string" ? body.website : "";

  // Guide signups carry nothing but an address; the rest stays null rather than
  // being filled with empty strings.
  const row = {
    type,
    source,
    helping_who: isGuide ? null : helpingWho,
    concerns: isGuide ? [] : concerns,
    first_name: isGuide ? null : firstName,
    phone: isGuide ? null : phone,
    email,
    preferred_center: preferredCenter,
    best_time: isGuide ? null : bestTime,
    // Only when answered: the key's absence is what lets saveRow's retry
    // leave the column out, and a guide/chat row never carries it.
    ...(contactMethod ? { contact_method: contactMethod } : {}),
    note: isGuide ? null : note,
    // Only when given: referred_by (0007) is a step-one answer now too.
    ...(referredBy ? { referred_by: referredBy } : {}),
    source_page: sourcePage,
    sms_consent: smsConsent,
    sms_consent_text: smsConsentText,
    sms_consent_at: smsConsent ? new Date().toISOString() : null,
    // The giveaway path's call-me box (migration 0014): only when the path
    // offered it — the wording is stored ticked or not, the time only on a
    // yes, and a yes needs a number to call. saveRow drops these three if
    // 0014 is not applied yet.
    ...(callMeText
      ? { call_consent: callMe, call_consent_text: callMeText, call_consent_at: callMe ? new Date().toISOString() : null }
      : {}),
    // A giveaway booking carries the entrant's first-touch channel (P1-6,
    // migration 0016; saveRow drops it if 0016 is not applied yet).
    ...(offer?.ok && (offer.person as { channel?: string | null }).channel ? { giveaway_channel: (offer.person as { channel?: string | null }).channel } : {}),
    // The code itself, for staff (migration 0017; saveRow drops it if 0017 is not applied yet).
    ...(offerCode && source === "giveaway" ? { giveaway_code: offerCode } : {}),
    // The visit's first touch (migration 0019; saveRow drops it if 0019 is not applied yet).
    ...(isGuide ? {} : attribution),
  };

  // Every consultation is forwarded here, at the lead. A form lead has no
  // who-for yet — the form asks in step two — and goes with the stand-in
  // token and a flag line (lib/inquiry-intake.ts); step two re-posts it as a
  // labelled update. A guide signup is not an inquiry at all. Built as a
  // value so the two required fields narrow.
  // A name and a way to reach them. Every new lead has both a phone and an
  // email now (required above); the platform takes either.
  const inquiry =
    !isGuide && firstName && (phone || email)
      ? {
          helpingWho,
          concerns,
          firstName,
          phone,
          email,
          preferredCenter,
          bestTime,
          contactMethod,
          note,
          referredBy,
          website: honeypot,
          smsConsent,
          sourceForm: booking?.visitor === "returning" ? "rebooking" : source,
          sourcePage,
        }
      : null;

  // ── 1. The row of record, before anything is sent ─────────────────────
  // Awaited, like everything below: a serverless runtime may kill the
  // process the moment the response is returned, which would silently drop
  // whichever delivery had not finished.
  const savedRowId = await saveRow(row);

  // ── 1b. A giveaway booking stamps its offer code as redeemed ────────────
  // One transaction (migration 0015's function, no cap): first booking wins.
  if (offer?.ok) {
    const gift = await redeemGift(offer.offer, { consultationRequestId: savedRowId, center: giftCenter });
    if (gift.outcome !== "redeemed") console.error(`[consultation] offer ${offer.offer.id} not redeemed: ${gift.outcome} (lead ${savedRowId ?? "unsaved"})`);
  }

  // ── 2. Route, then email and platform side by side ─────────────────────
  // Sent whether or not the row saved: when it did not, the email is the
  // rescue copy (it says so at the top) and the visitor is told to call.
  const recipients = routeLead({
    type: isGuide ? "guide" : "consultation",
    source: source as LeadSource,
    intent: intent as "book" | "more_info",
    preferredCenter,
  });
  const subject = notificationSubject({
    route: recipients.route,
    source: source as LeadSource,
    preferredCenter,
    name: firstName,
    email,
  });

  const lead: LeadDetails | null = isGuide
    ? null
    : {
        source: source as LeadDetails["source"],
        intent: intent as LeadDetails["intent"],
        rowId: savedRowId,
        helpingWho,
        concerns,
        firstName,
        phone,
        email,
        preferredCenter,
        bestTime,
        contactMethod,
        note,
        referredBy,
        sourcePage,
        smsConsent,
        honeypotFilled: honeypot.trim().length > 0,
        giveawayCode: source === "giveaway" ? offerCode : null,
      };

  // The platform copy starts first and is never waited on by the hold
  // decision below: holding the staff email must not delay or change it.
  // It carries the saved row's id, so the platform files this request once
  // however many times it is delivered — which is what makes the one retry
  // below safe. The retry runs AFTER the response (never delaying the
  // visitor) and touches nothing but the platform: no email is re-sent.
  const platformCopy = inquiry ? { ...inquiry, externalId: savedRowId } : null;
  const forwarding = platformCopy
    ? forwardInquiry(platformCopy).then((r) => {
        if (isRetryable(r)) after(() => forwardInquiry(platformCopy).then(() => undefined));
        return r.ok;
      })
    : Promise.resolve(false);

  // ── 2a. A form lead's staff email is HELD, not sent (Ben, 2026-10-15) ──
  // It goes once, when she saves page two or skips it, or after two minutes
  // (lib/held-notification.ts). Held only while the release job is
  // demonstrably running; otherwise sent right here, as before.
  // (A booking page has no page two, so its email goes now.)
  const held = savedRowId !== null && lead !== null && !booking ? await holdNotification(savedRowId, lead, recipients) : false;

  const [notified, forwarded] = await Promise.all([
    held
      ? null
      : notifyOffice(
          isGuide && email ? { email, sourcePage, rowId: savedRowId } : null,
          lead,
          recipients,
          subject
        ),
    forwarding,
  ]);

  // ── Not saved: say so, with the number ─────────────────────────────────
  // Never a success the record cannot back up. Whatever else went out is
  // named in the log so the lead can be found. (Never held: there is no row.)
  if (savedRowId === null) {
    console.error(
      `[submission] Supabase row NOT saved — visitor shown the error. Rescue copies: email ${
        notified?.status === "sent" ? `sent (resend_id=${notified.messageId ?? "?"}, route=${recipients.route})` : `NOT sent (${notified?.error ?? "not attempted"})`
      }${inquiry ? `, platform ${forwarded ? "accepted" : "NOT accepted"}` : ""}. Check the Supabase project (paused?).`
    );
    return reply(htmlForm, request, 
      {
        error: `We couldn't send your request just now. Please try again in a moment — or call us at ${PHONE_DISPLAY} and we'll take it down over the phone.`,
      },
      { status: 502 }
    );
  }

  // ── 3. Stamp the row with where the email went ─────────────────────────
  // (A held lead's route was stamped by the hold itself.)
  if (notified) await recordRouting(savedRowId, recipients, notified);

  // ── 4. Tell her it landed ──────────────────────────────────────────────
  // By email whenever she gave an address (never for a guide download), and
  // by text only if she agreed to texts — without consent there is no text
  // at all. Last, after the row exists: both say "we got your request",
  // which is only true once the record does. Side by side, awaited (a
  // serverless runtime may stop the moment the response returns), and
  // neither can change the response. A booking page sends neither (Ben,
  // 2026-12-16): the front desk answers those by hand.
  if (email && !isGuide && honeypot.trim().length > 0) {
    console.warn(`[destination: visitor email] skipped lead=${savedRowId} — spam trap filled; the office copy is flagged instead`);
  }
  if (!booking) await Promise.all([
    email &&
    shouldEmailVisitor({
      type: isGuide ? "guide" : "consultation",
      intent: intent as "book" | "more_info",
      email,
      saved: true,
      honeypotFilled: honeypot.trim().length > 0,
    })
      ? confirmToVisitor(savedRowId, email, firstName, recipients)
      : null,
    lead && firstName && phone && smsConsent
      ? sendConfirmationText({
          name: firstName,
          phone,
          preferredCenter,
          honeypot,
          leadId: savedRowId,
        })
      : null,
  ]);

  // Anything overdue for this deployment goes out after this answers — a
  // second chance should a cron tick run late. Never delays the response.
  after(sweepDue);

  // ── 5. Meta's Lead, server copy (lib/meta-capi.ts; Ben, 2026-11-09) ────
  // Every saved consultation — form, chat, giveaway booking — exactly where
  // the browser fires GA's submit_lead_form. Same event_id as the browser's
  // fbq Lead (the form makes it; the chat route makes it for the chat; a
  // no-JavaScript post gets a fresh one). After the response, so it can
  // never delay or fail the request. IP, user agent, _fbc/_fbp only — no
  // email, no phone, nothing she typed.
  if (!isGuide) {
    const metaEventId = isMetaEventId(body.meta_event_id) ? body.meta_event_id : crypto.randomUUID();
    const metaCtx = metaContext(request.headers, { fbclid: attribution.fbclid, landedAt: body.landed_at });
    const metaPage = typeof body.meta_page === "string" ? body.meta_page.slice(0, 500) : sourcePage;
    after(() => sendMetaEvent({ eventName: "Lead", eventId: metaEventId, page: metaPage, ctx: metaCtx, origin: SITE_URL }));
  }

  // The id is what the form's second step needs, and nothing else: an
  // unguessable uuid v4 that names one row and can change three columns of it.
  return reply(htmlForm, request, { ok: true, id: savedRowId }, { status: 201 });
}
