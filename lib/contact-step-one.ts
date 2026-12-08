/**
 * The contact form's step-one checks (components/ContactForm.tsx), as plain
 * functions so they can be tested without a browser.
 *
 * The rule (Ben, 2026-12-07): a name, a phone AND an email, and a center —
 * all required. (From 2026-10-26 until then a phone OR an email did.) The
 * phone has to be a real US number and the email has to look like an
 * address. The route (app/api/consultation/route.ts) holds the same rule.
 */
import type { Step1ErrorReason } from "./analytics";
import { isUsPhone, looksLikeEmail } from "./lead-options";

/** Whether a TYPED email looks like an address. Blank is the required-field
 *  check's business (stepOneProblem), not this one's. */
export function emailProblem(email: string): "bad_email" | null {
  const mail = email.trim();
  if (!mail) return null;
  return looksLikeEmail(mail) ? null : "bad_email";
}

export type StepOneInput = {
  name: string;
  phone: string;
  email: string;
  center: string | null;
};

/** The field a problem points at: "center" is whichever center control the variant shows. */
export type StepOneField = "first-name" | "phone" | "email" | "center";

/**
 * The first thing wrong with step one, in the order the form has always
 * checked it (name, a way to reach them, the phone, the email, the center),
 * or null when it can be sent.
 */
export function stepOneProblem(input: StepOneInput): { reason: Step1ErrorReason; field: StepOneField } | null {
  const name = input.name.trim();
  const tel = input.phone.trim();
  const mail = input.email.trim();
  if (!name) return { reason: "missing_name", field: "first-name" };
  // Both, since 2026-12-07 — the field names which one is missing.
  if (!tel) return { reason: "missing_contact", field: "phone" };
  // A real US number: in-service area code, dialable exchange (the spam
  // guard, 2026-11-08 — the route holds it to the same check).
  if (!isUsPhone(tel)) return { reason: "bad_phone", field: "phone" };
  if (!mail) return { reason: "missing_contact", field: "email" };
  const bad = emailProblem(mail);
  if (bad) return { reason: bad, field: "email" };
  if (!input.center) return { reason: "missing_center", field: "center" };
  return null;
}
