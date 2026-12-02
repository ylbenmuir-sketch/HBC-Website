// Unit tests for lib/contact-step-one.ts — the contact form's step-one checks,
// with the email field in step one, optional (Ben, 2026-12-01): blank lets
// the visitor continue, a bad one is refused, a good one goes through.
// Run: npm test   (plain `node --test`; Node strips the types from the .ts)

import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    const local = !ctx.parentURL?.includes("/node_modules/");
    if (local && spec.startsWith(".") && !/\.(ts|tsx|js|mjs|cjs|json)$/.test(spec)) return next(`${spec}.ts`, ctx);
    return next(spec, ctx);
  },
});

const { emailProblem, stepOneProblem } = await import("./contact-step-one.ts");

const FILLED = { name: "Sarah Smith", phone: "(615) 555-0134", email: "", center: "Nashville" };

test("email: blank (or only spaces) is no problem", () => {
  assert.equal(emailProblem(""), null);
  assert.equal(emailProblem("   "), null);
  assert.equal(stepOneProblem({ ...FILLED, email: "" }), null);
  assert.equal(stepOneProblem({ ...FILLED, email: "  " }), null);
});

test("email: a bad address is refused as bad_email, pointing at the email field", () => {
  for (const bad of ["sarah", "sarah@", "sarah@example", "@example.com", "sarah smith@example.com", "sarah@@example.com"]) {
    assert.equal(emailProblem(bad), "bad_email", bad);
    assert.deepEqual(stepOneProblem({ ...FILLED, email: bad }), { reason: "bad_email", field: "email" }, bad);
  }
});

test("email: a valid address goes through, with or without a phone", () => {
  for (const good of ["sarah@example.com", "  sarah.smith+hbc@mail.example.org  "]) {
    assert.equal(emailProblem(good), null, good);
    assert.equal(stepOneProblem({ ...FILLED, email: good }), null, good);
    // The phone-or-email rule is unchanged: an email alone still reaches us.
    assert.equal(stepOneProblem({ ...FILLED, phone: "", email: good }), null, good);
  }
});

test("step one: the other checks are unchanged, in the same order", () => {
  assert.deepEqual(stepOneProblem({ ...FILLED, name: " " }), { reason: "missing_name", field: "first-name" });
  assert.deepEqual(stepOneProblem({ ...FILLED, phone: "", email: "" }), { reason: "missing_contact", field: "phone" });
  assert.deepEqual(stepOneProblem({ ...FILLED, phone: "991-555-0134" }), { reason: "bad_phone", field: "phone" });
  assert.deepEqual(stepOneProblem({ ...FILLED, center: null }), { reason: "missing_center", field: "center" });
  // A bad phone is reported before a bad email, as before.
  assert.deepEqual(stepOneProblem({ ...FILLED, phone: "991-555-0134", email: "sarah@" }), { reason: "bad_phone", field: "phone" });
  // A bad email is reported before a missing center.
  assert.deepEqual(stepOneProblem({ ...FILLED, email: "sarah@", center: null }), { reason: "bad_email", field: "email" });
});
