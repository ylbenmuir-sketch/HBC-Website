// Unit tests for the HBC platform connection (lib/inquiry-intake.ts), in
// both of its states (Ben, 2026-10-15): switched OFF — INQUIRY_API_BASE /
// INQUIRY_INTAKE_SECRET unset, the way it ships until the HBC app is
// finished — and switched back ON. fetch is stubbed; nothing leaves the
// process. Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// lib/ imports are extensionless; the hook appends ".ts" for local specifiers
// (the same trick as lib/email.test.mjs). inquiry-intake.ts imports
// lib/contact-method.ts since 2026-10-19.
registerHooks({
  resolve(spec, ctx, next) {
    const local = !ctx.parentURL?.includes("/node_modules/");
    if (local && spec.startsWith(".") && !/\.(ts|tsx|js|mjs|cjs|json)$/.test(spec)) {
      return next(`${spec}.ts`, ctx);
    }
    return next(spec, ctx);
  },
});

const I = await import("./inquiry-intake.ts");

async function withEnv(env, fn) {
  const saved = { base: process.env.INQUIRY_API_BASE, secret: process.env.INQUIRY_INTAKE_SECRET };
  const realFetch = globalThis.fetch;
  const realInfo = console.info;
  const realError = console.error;
  const calls = [];
  const logs = { info: [], error: [] };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ received: true }), { status: 201 });
  };
  console.info = (m) => logs.info.push(m);
  console.error = (m) => logs.error.push(m);
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return { result: await fn(), calls, logs };
  } finally {
    globalThis.fetch = realFetch;
    console.info = realInfo;
    console.error = realError;
    for (const [k, v] of [["INQUIRY_API_BASE", saved.base], ["INQUIRY_INTAKE_SECRET", saved.secret]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const ROW_ID = "3f6c1d2e-8a4b-4c1d-9e2f-0a1b2c3d4e5f";
const stepOne = {
  helpingWho: null, concerns: [], firstName: "Sarah Mitchell", phone: "6155550134",
  email: "sarah@example.test", preferredCenter: "Nashville", bestTime: "Any time",
  note: null, website: "", smsConsent: false,
  externalId: ROW_ID, sourceForm: "form", sourcePage: "/contact",
};
const pageTwo = {
  ...stepOne, helpingWho: "My child", concerns: ["Sleep", "Focus & ADHD"],
  note: "Bedtime is hard.", referredBy: "Dr. Patel", update: true,
};

test("OFF (variables unset): skipped cleanly — no request, no error, one quiet line at most", async () => {
  const off = { INQUIRY_API_BASE: undefined, INQUIRY_INTAKE_SECRET: undefined };
  const { result, calls, logs } = await withEnv(off, async () => [
    await I.forwardInquiry(stepOne),
    await I.forwardInquiry(pageTwo),
    await I.forwardInquiry(stepOne),
  ]);
  assert.deepEqual(result, Array(3).fill({ ok: false, reason: "unconfigured" }));
  assert.equal(calls.length, 0, "nothing is sent anywhere");
  assert.equal(logs.error.length, 0, "not an error — it is off on purpose");
  assert.ok(logs.info.length <= 1, "said once per server instance, not once per lead");
  // Half-set is still off.
  const half = await withEnv({ INQUIRY_API_BASE: "https://platform.test", INQUIRY_INTAKE_SECRET: undefined }, () => I.forwardInquiry(stepOne));
  assert.deepEqual(half.result, { ok: false, reason: "unconfigured" });
  assert.equal(half.calls.length, 0);
});

test("ON (variables set): step one and page two both post — the SAME request by id, page two as its details", async () => {
  const on = { INQUIRY_API_BASE: "https://platform.test/", INQUIRY_INTAKE_SECRET: "s3cret" };
  const { result, calls } = await withEnv(on, async () => [await I.forwardInquiry(stepOne), await I.forwardInquiry(pageTwo)]);
  assert.deepEqual(result, [{ ok: true }, { ok: true }]);
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.url, "https://platform.test/api/public/inquiries");
    assert.equal(c.headers["x-hbc-inquiry-secret"], "s3cret");
  }
  // Step one: the who-for stand-in and its flag line, the no-consent line.
  const [one, two] = calls.map((c) => c.body);
  assert.equal(one.whoFor, I.WHO_FOR_STAND_IN);
  assert.ok(one.message.startsWith(I.WHO_FOR_NOT_GIVEN_LINE));
  assert.ok(one.message.includes(I.NO_TEXT_CONSENT_LINE));
  assert.equal(one.revision, "initial");
  assert.equal(one.externalId, ROW_ID);
  assert.equal(one.sourceForm, "Contact form");
  assert.equal(one.sourcePage, "/contact");
  assert.equal(one.firstName, "Sarah Mitchell");
  assert.equal(one.preferredCenter, "Nashville");
  assert.equal(one.website, "");
  // Page two: the same id, marked as details — one inquiry on the platform,
  // never a second card — the answers mapped to the contract's tokens.
  assert.equal(two.revision, "details");
  assert.equal(two.externalId, ROW_ID);
  assert.ok(!two.message.includes("UPDATE"));
  assert.equal(two.whoFor, "my_child");
  assert.deepEqual(two.concerns, ["sleep", "focus_adhd"]);
  assert.ok(two.message.includes("Referred by: Dr. Patel"));
  assert.ok(two.message.endsWith("Bedtime is hard."));
  assert.ok(!two.message.includes(I.WHO_FOR_NOT_GIVEN_LINE));
});

test("an EMAIL-ONLY lead is forwarded (no phone key); neither phone nor email is not an inquiry", async () => {
  const on = { INQUIRY_API_BASE: "https://platform.test", INQUIRY_INTAKE_SECRET: "s3cret" };
  const { result, calls } = await withEnv(on, async () => [
    await I.forwardInquiry({ ...stepOne, phone: null }),
    await I.forwardInquiry({ ...stepOne, phone: null, email: null }),
  ]);
  assert.deepEqual(result, [{ ok: true }, { ok: false, reason: "unmappable" }]);
  assert.equal(calls.length, 1);
  assert.ok(!("phone" in calls[0].body));
  assert.equal(calls[0].body.email, "sarah@example.test");
});

test("an unsaved row sends no externalId; an id that is not an opaque token is never sent; an unknown source sends no form label", async () => {
  const on = { INQUIRY_API_BASE: "https://platform.test", INQUIRY_INTAKE_SECRET: "s3cret" };
  const { calls } = await withEnv(on, async () => [
    await I.forwardInquiry({ ...stepOne, externalId: null }),
    await I.forwardInquiry({ ...stepOne, externalId: "someone typed this" }),
    await I.forwardInquiry({ ...stepOne, sourceForm: "elsewhere", sourcePage: null }),
  ]);
  assert.ok(!("externalId" in calls[0].body));
  assert.ok(!("externalId" in calls[1].body));
  assert.ok(!("sourceForm" in calls[2].body));
  assert.ok(!("sourcePage" in calls[2].body));
});

test("the platform being down or refusing never throws; only 'not just now' answers are worth one more try", async () => {
  const on = { INQUIRY_API_BASE: "https://platform.test", INQUIRY_INTAKE_SECRET: "s3cret" };
  const saved = { base: process.env.INQUIRY_API_BASE, secret: process.env.INQUIRY_INTAKE_SECRET };
  const realFetch = globalThis.fetch;
  const realError = console.error;
  console.error = () => {};
  Object.assign(process.env, on);
  try {
    const answers = [];
    for (const answer of [503, 429, 400, 401, "throw"]) {
      globalThis.fetch = async () => {
        if (answer === "throw") throw new TypeError("fetch failed");
        return new Response(JSON.stringify({ error: "x" }), { status: answer });
      };
      answers.push(await I.forwardInquiry(stepOne));
    }
    assert.deepEqual(answers.map((a) => a.reason), ["unavailable", "unavailable", "refused", "refused", "unreachable"]);
    assert.deepEqual(answers.map((a) => I.isRetryable(a)), [true, true, false, false, true]);
    assert.equal(I.isRetryable({ ok: true }), false);
    assert.equal(I.isRetryable({ ok: false, reason: "unconfigured" }), false);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
    for (const [k, v] of [["INQUIRY_API_BASE", saved.base], ["INQUIRY_INTAKE_SECRET", saved.secret]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("the 'OK to text me' box goes as textConsent: ticked → true, not ticked → false; the NO line stays for staff", async () => {
  const on = { INQUIRY_API_BASE: "https://platform.test", INQUIRY_INTAKE_SECRET: "s3cret" };
  // Invented visitor; nothing here is a real person.
  const lead = { ...stepOne, firstName: "Wren Callaway", phone: "6155550188", email: "wren@example.test" };
  const { result, calls } = await withEnv(on, async () => [
    await I.forwardInquiry({ ...lead, smsConsent: true }),
    await I.forwardInquiry({ ...lead, smsConsent: false }),
    await I.forwardInquiry({ ...lead, smsConsent: true, helpingWho: "Myself", update: true }),
    await I.forwardInquiry({ ...lead, smsConsent: false, helpingWho: "Myself", update: true }),
  ]);
  assert.deepEqual(result, Array(4).fill({ ok: true }));
  const [ticked, unticked, tickedTwo, untickedTwo] = calls.map((c) => c.body);

  // Ticked: an explicit true, and no "no texts" line.
  assert.equal(ticked.textConsent, true);
  assert.ok(!ticked.message?.includes("[Texts:"));
  // Not ticked: an explicit false (sent, not left out), and the line staff read on the card.
  assert.ok("textConsent" in unticked);
  assert.equal(unticked.textConsent, false);
  assert.ok(unticked.message.includes(I.NO_TEXT_CONSENT_LINE));
  // Page two carries the same answer as page one.
  assert.equal(tickedTwo.textConsent, true);
  assert.ok(!tickedTwo.message?.includes("[Texts:"));
  assert.equal(untickedTwo.textConsent, false);
  assert.ok(untickedTwo.message.includes(I.NO_TEXT_CONSENT_LINE));
});
