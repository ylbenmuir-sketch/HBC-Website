/**
 * The contact form's step-one checks (components/ContactForm.tsx), as plain
 * functions so they can be tested without a browser.
 *
 * The rule is unchanged from 2026-10-26: a name, a phone OR an email, and a
 * center. The email field sits in step one right after the phone, labeled
 * "Email (optional, so we can send details)" (Ben, 2026-12-01): blank is fine
 * when there is a phone; typed, it has to look like an address. The route
 * (app/api/consultation/route.ts) holds a typed email to the same check.
 */
import type { Step1ErrorReason } from "./analytics";
import { isUsPhone, looksLikeEmail } from "./lead-options";

/** Step one's email: blank is no problem; typed, it must look like an address. */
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
  if (!tel && !mail) return { reason: "missing_contact", field: "phone" };
  // A real US number: in-service area code, dialable exchange (the spam
  // guard, 2026-11-08 — the route holds it to the same check).
  if (tel && !isUsPhone(tel)) return { reason: "bad_phone", field: "phone" };
  const bad = emailProblem(mail);
  if (bad) return { reason: bad, field: "email" };
  if (!input.center) return { reason: "missing_center", field: "center" };
  return null;
}
