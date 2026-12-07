# Query-to-Page Map — harmonizedbraincenterstn.com

Built from: GSC 16-month export (Aug 2026) + GBP Performance, both locations (Mar–Aug 2026).
**Updated Oct 2026** with three months of Search Console from the live WordPress site — the
measured figures in the map below replace the earlier estimates; see *Measured, Oct 2026*.
Purpose: define which page owns which query cluster before the Next.js rebuild locks routes.

---

## Rules

1. **One cluster, one page.** If two pages target the same cluster, neither wins.
2. **Every page has one primary target and a named supporting set.** If a page has no primary target, it doesn't need to exist.
3. **Head terms are unclaimed.** Current site targets long-tail modality language; the actual demand is on generic category words.
4. **Prices and stats interpolate from `lib/site-config.ts`.** No figures written into copy.
5. **"Support," not "treatment."** No diagnostic or outcome claims.
6. **Strengthen the page that exists before minting a URL that doesn't.** A cluster whose intent an existing page already serves is assigned to that page and the page is rewritten to earn it. See the note below.

---

## Decision: the local clusters live on `/locations/[slug]/`

This map originally routed the two local clusters to new `/neurofeedback-nashville/` and `/neurofeedback-murfreesboro/` pages. **Those pages are not being built.** The clusters are assigned to `/locations/nashville/` and `/locations/murfreesboro/`, which have been rewritten to hold them.

**Update, 2026-12-07 (Ben):** `/neurofeedback-nashville` is now built, at Ben's request, as a short landing page for the exact query. It reads every fact from `lib/locations.ts` / `lib/site-config.ts` (no second copy of the address or hours), carries the same Nashville `LocalBusiness` node, and links to `/locations/nashville`. Its title ("Neurofeedback in Nashville, TN") differs from the location page's ("LENS Neurofeedback in Nashville, TN"). The rule-1 risk below still applies: watch Search Console for the two URLs trading places on `neurofeedback nashville`. `/neurofeedback-murfreesboro` is still not built.

The reasoning, recorded so it isn't relitigated:

- **The location pages already carry every local signal a new URL would have to earn from zero** — a confirmed street address and ZIP, per-center opening hours, `geo`, `hasMap`, `areaServed`, `LocalBusiness` JSON-LD, breadcrumbs, and inbound links from the header, footer, `/locations`, and `/lens-neurofeedback`. A `/neurofeedback-nashville/` page starts with none of it and would need the same address and hours copied onto it — two sources for one fact, which is the drift this codebase is built to prevent.
- **Two pages per city is rule 1 violated on purpose.** `/neurofeedback-nashville/` and `/locations/nashville/` answer the same question for the same visitor. Whichever Google picked, the other would dilute it.
- **What the location pages actually lacked was content, not a URL.** Before the rewrite the H1 was "A quiet place to get your bearings back," and the words "LENS" and "neurofeedback" appeared zero times in body copy. That is a copy problem, and copy is cheaper to fix than authority is to rebuild.

**What the rewrite changed** (both pages, Aug 2026): H1s carrying the service and the city; a body section defining LENS and naming who comes to each center, linking out to `/lens-neurofeedback` and `/how-lens-works` rather than restating them; Ben's verified client-community lists (16 towns Nashville, 10 Murfreesboro) replacing guessed ones; real directions copy; Nashville's Saturday hours given their own hero fact and planning row.

**What still needs to be true:** the two pages must not converge. They differ today on H1 axis, schedule (Nashville's Saturday vs. Murfreesboro's three clinic days), catchment (Davidson plus Williamson/Sumner/Wilson vs. Rutherford plus Bedford/Cannon/Coffee), access copy, photo-led vs. text-led space section, and cross-link direction. Any future edit that makes one page's section a copy of the other's with the town swapped undoes the reason this decision was safe.

---

## Decision: the concussion cluster lives on `/concerns/concussion/`

This map originally routed the concussion/TBI cluster to a new `/concussion-recovery/` page. **That page is not being built.** The cluster is assigned to `/concerns/concussion/`, built as the ninth concern page.

Rule 6, applied the same way the location clusters were:

- **It is a concern, and the site already has a concern pattern that ranks.** `/concerns/[slug]` carries breadcrumbs, FAQ-eligible structure, the guide CTA, the free-call CTA, cross-links from the header, footer, `/what-we-help-with`, the homepage and `/adults`, and eight sibling pages of internal link equity. `/concussion-recovery/` starts with none of it.
- **`/concussion-recovery/` names an outcome we are not allowed to claim.** The URL itself would assert that LENS is part of a recovery from a brain injury. That is the one thing this page's copy may never say, and a slug is not a place to put a caveat. `/concerns/concussion` names the topic and claims nothing.
- **Two pages here would be rule 1 violated twice over.** `/concussion-recovery/` and `/concerns/concussion/` answer the same query for the same visitor.

**Primary target moved** from `concussion therapy` to `post concussion symptoms`. "Therapy" is treatment intent for an injury, which is traffic this practice cannot serve and should not rank for — the same reasoning as `adhd testing` under **Do not target**. The recoverable demand in this cluster is the *post*-clearance query: someone who has been checked, been cleared, and is still not right. That is what the page is about, and it is the only half of the cluster the copy can honestly answer.

**What is deliberately not on the page:** no sport, league, team or athlete is named — "professional athletes" is the ceiling on that claim and the page is already at it. No recovery, healing or speed-of-recovery claim appears anywhere, in copy or in metadata. And the page opens with a block telling a recently injured visitor to see a doctor instead of us, above its own CTAs; the site assistant carries the same rule as a check that fires before retrieval (`head-injury` in `lib/chat/safety.ts`). Ranking for acute-injury queries is not the goal, and the page is built to hand those visitors on rather than convert them.

---

## The map

| Cluster | Page | Primary target | Supporting terms | Demand signal | Status |
|---|---|---|---|---|---|
| LENS modality | `/lens-neurofeedback/` | `lens therapy` | lens therapy near me, lens neurofeedback, lens treatment, low energy neurofeedback system, what is lens therapy | **lens therapy / lens treatment: 1,101 impr, 13 clicks, pos 32** · lens neurofeedback: 1,479 impr, 2 clicks, pos 51 · `/what-is-lens/` is the live site's #2 page: 3,712 impr, 47 clicks (3 mo, Oct 2026) · 999 GBP searches | **Built** — the redirect target for `/what-is-lens/` and `/lens-therapy/`; see the terminology decision below |
| Category generic | `/` (homepage) | `neurofeedback therapy` | neurofeedback, neurotherapy, biofeedback therapy, biofeedback | **neurofeedback (without LENS): 1,656 impr, 1 click, pos 44** (3 mo, Oct 2026) · 551 + 351 + 139 + 101 GBP searches | Titled for the head term; body says "neurofeedback" twice (SEO-AUDIT-3 §2.2) |
| Nashville local | `/locations/nashville/` | `neurofeedback nashville` | lens therapy nashville, biofeedback nashville, brain mapping nashville, neurofeedback near me | 2,930 impr pos 10.2 · 193 GBP | **Rewritten** — see decision above |
| Murfreesboro local | `/locations/murfreesboro/` | `neurofeedback murfreesboro` | lens therapy murfreesboro, neurofeedback rutherford county, smyrna / christiana / la vergne | 325 impr **pos 3.5, 0 clicks** | **Rewritten** — see decision above |
| Brain mapping | `/brain-map/` | `brain mapping therapy` | brain map, qeeg, eeg, qeeg nashville, brain mapping near me | brain mapping / qEEG / EEG: 432 impr, pos 22 (3 mo, Oct 2026) · 22 GBP | **Built, Oct 2026** — the homepage section and the /how-lens-works four-site passage moved to it; "a recording that guides a plan", never a test |
| ADHD / focus | `/concerns/focus-adhd/` | `adhd help without medication` | neurofeedback for adhd, adhd focus support nashville, non-medication adhd support | ADHD: 169 impr (3 mo, Oct 2026) | Built; `/add-adhd/` redirects here |
| Anxiety | `/concerns/anxiety/` | `neurofeedback for anxiety` | anxiety help nashville, drug-free anxiety support, calm nervous system | anxiety / stress: 337 impr (3 mo, Oct 2026) | Built; `/stressanxiety/` redirects here |
| Sleep | `/concerns/sleep/` | `neurofeedback for sleep` | can't sleep racing thoughts, insomnia help nashville | sleep: 63 impr (3 mo, Oct 2026) | Built; `/sleepproblems/` redirects here |
| Mood | `/concerns/depression/` | `low mood` (title: "Low Mood, Depression & LENS Neurofeedback") | neurofeedback for depression, lost motivation, feeling stuck | depression / mood: **387 impr, pos 27** (3 mo, Oct 2026) | **Built, Oct 2026 — Ben's decision**, superseding the "not being built" decision below (left as written). 988 ahead of the headline; "alongside antidepressants and therapy", never instead; no outcome language; the second conjunction title after migraines |
| Concussion / TBI | `/concerns/concussion/` | `post concussion symptoms` | post-concussion support, post concussion syndrome nashville, tbi support middle tennessee, still not right after concussion | concussion / TBI: 238 impr (3 mo, Oct 2026) | **Built** — see decision above |
| Peak performance | `/concerns/performance/` | `neurofeedback for musicians` · `neurofeedback for executives` · `neurofeedback for athletes` (was `neurofeedback for high performers`) | neurofeedback for high performers, peak performance neurofeedback, neurofeedback Nashville musicians, performance anxiety musicians Nashville, neurofeedback for founders / CEOs, executive brain fog, decision fatigue, athlete focus / composure neurofeedback, creative block, performance decline, can't focus like I used to | `/peakperformance/` legacy cluster | **Built, Sept 2026**; "Who we work with" cards + title/meta naming musicians, executives and athletes added 2026-10-15 (Ben) — see decision below |
| Migraines | `/concerns/migraines/` | `post concussion headaches` | migraines after concussion, chronic migraine support nashville, tried everything for migraines | migraine: 47 impr (3 mo, Oct 2026) · `/migrainesandpain/` legacy cluster | **Built, Sept 2026** — see decision below |
| Children | `/for-children/` | `neurofeedback for children` | neurofeedback for kids, help for my child's focus, child emotional regulation | **157 impr, 0 clicks** — near-zero surface | **Missing — P1** |
| Cost / access | `/pricing/` | `neurofeedback cost` | how much does neurofeedback cost, is neurofeedback covered by insurance, hsa fsa | Present in tail, no page | **Missing — P2** |
| Trust / safety | `/is-lens-safe/` | `is neurofeedback safe` | is lens therapy legit, lens therapy reviews, lens neurofeedback side effects, can neurofeedback be dangerous, does neurofeedback work | **skepticism cluster: 489 impr, pos 34, 0 clicks** (3 mo, Oct 2026) | **Built, Oct 2026** — answers with disclosure, not claims: the signal, what people report, what the site refuses to claim, links out to both Google listings (never republished, no rating markup) |
| Comparison | `/compare/` | `neurofeedback vs [alternative]` | amen clinic tennessee, exomind nashville, lens vs traditional neurofeedback | exomind 26 · amen clinic + vanderbilt + christiana in tail | **Missing — P3.** `lens vs traditional neurofeedback` is held by the article `/resources/lens-vs-traditional-neurofeedback/` (written 2026-10-15) until `/compare/` exists; `/compare/` should link to it rather than restate it |
| Vibroacoustic | `/vibroacoustic-therapy/` | (retain only) | — | 3,446 impr — **purchase intent, not clinical** | Keep, do not expand |
| Celebrity / social proof | `/trisha-yearwood/` | (retain) | — | Best CTR on site, pos 2.7 | Keep as-is |

---

## Priority order

**P0 — before launch**
1. `/lens-neurofeedback/` — largest single recoverable cluster on the site
2. ~~`/neurofeedback-nashville/` and `/neurofeedback-murfreesboro/`~~ **Done, as rewrites of `/locations/nashville/` and `/locations/murfreesboro/`** rather than as new URLs — see the decision above
3. Homepage retarget to `neurofeedback therapy` as primary

**P1 — first 30 days post-launch**
4. `/concerns/focus-adhd/` full rewrite
5. `/concerns/anxiety/` full rewrite
6. `/for-children/` new

**P2 — 30–90 days**
7. `/concerns/sleep/` rewrite (`/mood/` is unassigned — see the decision below) (~~`/concussion-recovery/`~~ — shipped early as `/concerns/concussion/`; see the decision above)
8. `/pricing/`, `/is-lens-safe/`

**P3 — opportunistic**
9. `/compare/`

---

## Do not target

- **`adhd testing`, `adhd assessment`, `adhd evaluation`, `adhd diagnosis`** — HBC does not diagnose. The Brain Map is not an ADHD assessment. Ranking for these produces unqualified leads and a scope-of-practice exposure. Target help/support intent instead.
- **`vibroacoustic chair`, `acoustic chair`, `vibro chair`** — purchase intent for furniture. Currently the site's #2 click driver and commercially near-worthless.
- **`concussion treatment`, `concussion therapy`, `tbi treatment`, `head injury treatment`** — treatment intent for a medical injury. HBC does not treat concussion or brain injury and the copy may not imply it, so ranking here produces exactly the visitor `/concerns/concussion/` is built to send to a doctor. Target the post-clearance half of the cluster instead.
- **`depression treatment`, `depression therapy`, `depression cure`** — treatment intent for a psychiatric condition, the migraine reasoning verbatim. `/concerns/depression/` (built Oct 2026, Ben's decision — the scope question was answered yes) targets the low-mood / lost-motivation / stuckness half of the cluster and `neurofeedback for depression` as the discovery term; it never says LENS treats depression and never positions it as an alternative to antidepressants or therapy. The Aug 2026 note that held this cluster unpursued is superseded.
- **`migraine treatment`, `migraine relief`, `migraine cure`, `headache treatment`** —
  **added Sept 2026, with the `/concerns/migraines/` build.** Treatment intent for a
  neurological condition, the concussion reasoning verbatim: HBC does not treat
  migraines and the page never says otherwise, so ranking here produces exactly the
  visitor the page is built to hand to a doctor. The page targets the who-comes-in
  half of the cluster — post-concussion headaches, tried-everything, already under
  care — and its metaTitle deliberately breaks the "Neurofeedback for X" pattern
  ("Migraines & LENS Neurofeedback") because "for migraines" is itself a claim.
- **`pandas treatment`** — appeared in the tail. Verify HBC treats this before creating any surface for it.

---

## Decision: the concern clusters live on `/concerns/[slug]/`, and `/mood/` is not being built

This map routed the three concern clusters to new `/adhd-focus/`, `/anxiety/`
and `/sleep/` pages, and the mood cluster to `/mood/`. **None of those pages
exist and none is being built.** Rule 6, for the third time, after the location
clusters and the concussion cluster:

- **The concern pages already carry every signal a new URL would have to earn
  from zero** — breadcrumbs, FAQ-eligible structure, the guide CTA, the
  free-call CTA, inbound links from the header, footer, `/what-we-help-with`,
  the homepage, `/adults` and `/lens-neurofeedback`, and eight sibling pages of
  internal link equity. `/anxiety/` starts with none of it.
- **Two pages per concern is rule 1 violated on purpose.** `/anxiety/` and
  `/concerns/anxiety/` answer the same question for the same visitor.
- **All three already hold their head term.** `metaTitle` on each is
  "Neurofeedback for Anxiety & Stress", "…for ADHD & Focus", "…for Sleep". The
  head-term work the new URLs were for is done, on the pages that exist.

**`/mood/` is a different case and is not resolved by the above.** There is no
mood or depression concern page, and one is not being created by redirect —
a destination is not a decision to offer a service. So the cluster is
**unassigned**: `neurofeedback for depression` is targeted by nothing, and its
3,472 impressions are deliberately not pursued until somebody decides whether
this practice serves that concern at all. That is a scope-of-practice question,
not an SEO one. Until it is answered, treat `depression treatment`,
`depression therapy` and `neurofeedback for depression` the way **Do not
target** treats the concussion terms.

---

## Decision: `/concerns/performance/` and `/concerns/migraines/` — built, Sept 2026

Both approved by Ben, September 2026, as the tenth and eleventh concerns. The
standing answers, recorded here the way the earlier decisions were:

**`/concerns/performance/`** is the destination for the `/peakperformance/`
and `/self-development/` legacy URLs. The slug is `performance`, not
`peak-performance` — the `/concussion-recovery/` reasoning applies: a URL that
names an outcome asserts it, and a slug is not a place to put a caveat. The
page is written as a **decline story, not an optimization story** (Ben's
call): the audience is executives, founders, and professional musicians who
used to operate at a level they can't reach now, and nothing on the page
promises enhancement above baseline. "Peak performance" is the query, not the
promise — it appears in the metaDescription, in a decline frame, and nowhere
else.

**`/concerns/migraines/`** is the destination for the `/migrainesandpain/`
and `/migraines-and-fibromyalgia/` legacy URLs. SEO-AUDIT-2 §2.6 said "do not
invent a concern page for it" — that guidance is **superseded by Ben's
decision** to build the page (annotated there, not deleted), and the page is
built under the strictest rules on the site: it never says LENS helps,
relieves, reduces, or treats migraines, in any hedged form; it describes who
comes in, never what happens to them; medical care leads the page above its
own CTAs (the concussion ordering, via `medicalFirst`); and the site
assistant carries a matching pre-retrieval stop (`headache` in
`lib/chat/safety.ts`) that shipped in the same commit as the page — an acute
or worst-ever headache reaches fixed doctor-first copy, never a passage. The
primary target is the post-concussion half of the cluster, which is the
strongest and most honest angle; the treatment half is in **Do not target**.

---

## Redirects required at launch

301 permanent, unless noted. **Every destination below was checked against the
routes the build actually emits** — the previous version of this table pointed
four of its six entries at URLs that do not exist, which would have thrown away
the inherited surface on day one rather than carrying it over.

| Legacy | Destination | Route exists? |
|---|---|---|
| `/add-adhd/` | `/concerns/focus-adhd/` | ✅ |
| `/stressanxiety/` | `/concerns/anxiety/` | ✅ |
| `/stress/` | `/concerns/stress-resilience/` | ✅ — was `/concerns/anxiety/` until Oct 2026, a default from before the page existed; Ben's list (Oct 13 2026) moved it |
| `/sleepproblems/` | `/concerns/sleep/` | ✅ |
| `/concussion-and-tbi/` | `/concerns/concussion/` | ✅ |
| `/depression/` | `/concerns/depression/` | ✅ — the hub until Oct 2026 (approved, Ben, Aug 2026, when no page offered the answer); the page exists now and the redirect follows it |
| `/vibro-acoustic-chair/` | **410 Gone** | n/a — **approved, Ben, Aug 2026** |
| `/trisha-yearwood/` | `/stories/` | ✅ — **approved, Ben, Aug 2026** |
| `/peakperformance/` | `/concerns/performance/` | ✅ — **approved, Ben, Sept 2026** |
| `/self-development/` | `/concerns/performance/` | ✅ — direct, no chain through `/peakperformance/` — **approved, Ben, Sept 2026** |
| `/migrainesandpain/` | `/concerns/migraines/` | ✅ — **approved, Ben, Sept 2026** |
| `/migraines-and-fibromyalgia/` | `/concerns/migraines/` | ✅ — direct, no chain through `/migrainesandpain/` — **approved, Ben, Sept 2026** |
| `/contact/` | `/contact` | ✅ — the trailing-slash catch-all (308), one hop |
| `/phoneschedule/`, `/new-client-intake-form/`, `/refer-a-friend/` | `/contact/` | ✅ — the old site's booking/intake pages (`/refer-a-friend/` is the P6 default) |
| `/contact-us/`, `/schedule/`, `/book/`, `/free-consultation/` | `/contact/` | ✅ — **Ben, Oct 14 2026.** Never pages on the old site (404 there); guessed URLs people and directories type |
| `/contactus/`, `/contact_us/` | `/contact/` | ✅ — **Ben, Oct 26 2026.** Real 404s in the production logs since launch (Oct 18) |
| `/get-started/`, `/contact-us-2/`, `/appointment/`, `/appointments/`, `/book-now/`, `/book-a-consultation/`, `/schedule-appointment/`, `/request-appointment/`, `/consultation/`, `/free-call/` | `/contact/` | ✅ — **Ben, Oct 26 2026.** Guessed booking URLs for referral sources and provider offices; none was a page on the old site (Wayback page sitemaps 2023/2024 list only `/contact/` and `/new-client-intake-form/`) |

### The three decisions, and the reasoning behind each

All three were proposed with the table rewrite and **approved by Ben in
August 2026**. Recorded here rather than in a commit message because each one
is a standing answer to a question that will be asked again the first time
somebody reads the traffic numbers and wonders why nothing is chasing them.

**`/depression/` → `/what-we-help-with/`. Approved.** The hub names all nine
concerns, and in doing so says that none of them is depression care — which is
the honest thing this redirect can say. The two rejected alternatives, and why:

- *A concern page* (emotional-regulation was the nearest) would imply a service
  the practice does not offer. A redirect destination is read as an answer, and
  that answer would have been wrong.
- *A 410* throws away real equity from 3,472 impressions for a page whose
  visitors may well be served by something on the hub. If the scope question
  above is ever answered "we don't serve this at all", switch to 410 **then** —
  as a decision, not as a default.

**`/vibro-acoustic-chair/` → 410 Gone. Approved.** The map's "retain
`/vibroacoustic-therapy/`" cannot be honoured by a redirect table: no such page
exists or is planned, and "retain" means building one. So the choice was
between retiring the URL and pointing it somewhere.

410 rather than 404, and rather than `/`. The traffic is furniture shopping —
the map's own note calls it "purchase intent, not clinical" and "commercially
near-worthless" — so the clicks are worth nothing to this practice even though
the URL is the site's #2 click driver. A 410 says *deliberately gone* where a
404 says *possibly a mistake*, and Google drops it faster. Pointing it at `/`
would answer a furniture query with a wellness homepage, which is a bounce with
extra steps. **Consequence to accept: the "Keep, do not expand" row in the map
above now describes a page nobody is building, and the impressions go with it.**

**`/trisha-yearwood/` → `/stories/`. Approved.** The map says this URL keeps
its own — best CTR on the site, position 2.7, real equity — and keeping it
means building a page. That page's content is gated behind
`FEATURE_CELEBRITY`, which does not open until name, likeness, image, quote,
Grammy credit and commercial-use permissions are all on file. Shipping a URL
that ranks for a living person's name before those exist is precisely what that
gate is for, and the equity is not worth doing it a day early.

`/stories/` carries the client quotes, claims nothing about anybody, and is the
closest honest answer to what that visitor came for. **Revisit the day the
permissions land:** at that point the right move is a real page at the original
URL and this line comes out.

### The legacy posts (Ben, Oct 13 2026)

The old site's post sitemap holds 56 URLs: 22 with a real slug and 34
WordPress numeric auto-slugs (`/6105-2/` … `/6340-2/`). Ben supplied the list
with a destination per row; it is in `next.config.ts` and proved by
`npm run check:redirects` against a built server (every row, both slash
forms, one hop, destination answers 200). The 34 numeric slugs answer 410
by pattern, as before. Two rows differ from Ben's list and are marked.

| Legacy post | Destination |
|---|---|
| `/5-ways-neurofeedback-reduces-stress-and-anxiety/` | `/concerns/anxiety/` |
| `/why-choose-lens-neurofeedback-for-anxiety-relief-in-nashville-and-murfreesboro/` | `/concerns/anxiety/` |
| `/suffering-from-anxiety-depression/` | `/concerns/anxiety/` |
| `/types-of-adhd/` | `/concerns/focus-adhd/` |
| `/boost-focus-and-productivity-with-lens-neurofeedback-in-nashville-and-murfreesboro/` | `/concerns/focus-adhd/` |
| `/how-lens-neurofeedback-helps-manage-add-adhd-in-nashville-and-murfreesboro/` | `/concerns/focus-adhd/` |
| `/adhdadd-cant-be-cured-but-it-can-be-controlled/` | `/concerns/focus-adhd/` |
| `/how-lens-neurofeedback-supports-better-sleep-in-nashville-and-murfreesboro/` | `/concerns/sleep/` |
| `/overcoming-depression-with-lens-neurofeedback-in-nashville-and-murfreesboro/` | `/concerns/depression/` |
| `/last-non-drug-treatment-pmt-menopause-depression/` | `/concerns/depression/` — **changed** from Ben's `/adults/`: the post is about depression, and a destination is read as an answer; `/adults/` is a menu of concerns that never names menopause |
| `/achieving-peak-performance-with-lens/` | `/concerns/performance/` |
| `/concussion-do-you-know-the-symptoms/` | `/concerns/concussion/` |
| `/10-ways-to-look-forward-to-monday-mornings/` | `/concerns/stress-resilience/` |
| `/suffering-migraines-non-drug-treatment-can-help/` | `/concerns/migraines/` |
| `/traditional-neurofeedback-vs-lens-neurofeedback-why-lens-stands-out/` | `/resources/lens-vs-traditional-neurofeedback/` — the exact subject; moved 2026-10-15 when the article was written (it pointed at `/lens-neurofeedback/` while the article was placeholder text) |
| `/new-nashville-lens-neurofeedback-90-success-rate-adhd-anxiety-depression/` | `/lens-neurofeedback/` |
| `/how-low-energy-neurofeedback-works-a-simple-explanation/` | `/how-lens-works/` |
| `/chemical-vs-brainwaves-two-paths-to-brain-health/` | `/resources/lens-and-medication/` |
| `/is-america-addicted-to-prescription-drugs/` | `/resources/lens-and-medication/` |
| `/sheri-rowney-being-interviewed-by-don-miller/` | `/about/founder/` |
| `/children-adhd-alternative-drugs/` | `/children-families/` |
| `/positive-outcomes-from-vibro-acoustic-therapy-research/` | **410 Gone** — with `/vibro-acoustic-chair/`, same reasoning |

The 410 rows now answer in one hop with the trailing slash too: the
trailing-slash catch-all steps around them (`GONE_PATTERN` in
`next.config.ts`), where before it was a 308 and then the 410.

---

## Baseline to measure against

Recorded Aug 2026, pre-rebuild:

- Non-branded CTR: **0.5%**
- Branded share of clicks: **77%** (web) vs **~18%** (GBP Nashville)
- Queries with zero clicks: **909 of 1,000**
- GBP Nashville: 11,116 views → 671 calls + 1,084 website clicks
- GBP Murfreesboro: 2,869 views → 179 calls + 219 website clicks

Re-pull at 90 days post-launch. The number that matters is non-branded clicks, not total clicks.

**Re-measured Oct 2026, three months of GSC, still the WordPress site:**

- Clicks: **230**, of which **207 branded** (90%)
- Non-branded CTR: **0.31%** (was 0.5% on the 16-month window)
- Mobile average position **11.5**; desktop **36**
- `/what-is-lens/` is the #2 page: 3,712 impressions, 47 clicks

---

## Measured, Oct 2026 — three months of Search Console, live WordPress site

Pulled by Ben, October 2026. These are the figures the map above now carries;
the earlier column held a 16-month export (Aug 2026), which is a different
window and not directly comparable. Both are kept here so the next person can
see which is which.

| Cluster | Oct 2026 (3 mo) | Aug 2026 (16 mo, for comparison) |
|---|---|---|
| "lens therapy" / "lens treatment" | 1,101 impr, 13 clicks, pos 32 | part of the 10,900+ LENS cluster, pos 13.9–17.1 |
| "lens neurofeedback" | 1,479 impr, 2 clicks, pos 51 | part of the same cluster |
| "neurofeedback" without LENS | 1,656 impr, 1 click, pos 44 | not broken out |
| Skepticism (legit / reviews / side effects / dangerous / does it work) | 489 impr, pos 34, 0 clicks | "present in tail" |
| Brain mapping / qEEG / EEG | 432 impr, pos 22 | 819 impr, pos 8.2 |
| Depression / mood | 387 impr, pos 27 | 3,472 impr, 1 click, pos 49.1 |
| Anxiety / stress | 337 impr | 7,017 impr, pos 50.1 |
| Concussion / TBI | 238 impr | 3,331 impr |
| ADHD | 169 impr | 6,277 impr, pos 58.8 |
| Sleep | 63 impr | 2,702 impr, pos 60.2 |
| Migraine | 47 impr | — |

Two things the three-month window says that the sixteen-month one did not:

- **The modality terms are where the clicks are.** 13 of the 23 non-branded
  clicks on the whole site came from "lens therapy" / "lens treatment", at
  position 32. Nothing else non-branded earned more than two.
- **Mobile ranks three times better than desktop** (11.5 vs 36). Whatever the
  rebuild does to mobile LCP and layout is being measured where the rankings
  already are.

---

## Decision: "neurofeedback" is the discovery term; "LENS therapy" is the conversion term. Both, not either.

Recorded Oct 2026, from the measured data above, so the next copy edit does
not trade one for the other:

- **"Neurofeedback" is the word people discover the category with** — 1,656
  impressions on the bare term, plus the "neurofeedback for X" shape every
  concern cluster takes. It belongs in the **H1 or first paragraph** of every
  page that targets a category query, and then once or twice more in the body,
  naturally. SEO-AUDIT-3 §2.2 found it in zero of the eleven concern pages'
  bodies; the Oct 2026 batch put it there.
- **"LENS therapy" is the phrase that converts** — the only non-branded query
  earning clicks in volume, and the phrase on the live site's second most
  valuable URL. It must survive in body copy wherever it already appears, and
  the destination of the `/what-is-lens/` and `/lens-therapy/` redirects
  (`/lens-neurofeedback`) must keep saying "LENS therapy" in its body. That
  page holds the phrase as a *question it answers* ("Is LENS therapy, or
  medical treatment?"), never as a self-description — which is the form that
  lets the page rank for the phrase and the FAQ answer "LENS is offered as a
  wellness service, not medical treatment" stay true on the same site.
- **The homepage title keeps "Neurofeedback Therapy"** (Ben, Oct 2026): it is
  the head term and describes the modality, not the practice. The FAQ answer
  was reworded away from the flat "Neither." so the two no longer contradict.

Neither word replaces the other. A rewrite that drops "LENS" for the category
word gives up the clicks; one that drops "neurofeedback" for the brand word
gives up the discovery. The rule is both.
