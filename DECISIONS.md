# Engineering Decisions & Assumptions

Records assumptions and resolved ambiguities instead of silently changing
business rules (spec §36.18). Newest first.

---

## D-059 · RLS helpers run once per query; functions live beside the database (2026-12-03)

The owner reported the system had become "much heavier and slower". It was
us, not his connection. Live `pg_stat_statements`: reads of
`payment_obligations` (4,281 rows) averaged 0.7–1.7 s and peaked at 7.6 s; the
header bell's unread count averaged 131 ms on every back-office page.

1. **Per-row RLS (migration 0043).** Every policy called its helper bare
   (`using (is_owner())`). The helpers are SECURITY DEFINER, which Postgres
   never inlines, so each ran once PER ROW, and the planner put the owner's
   check last: `is_accountant() OR rider_id = current_rider_id() OR
   is_owner()`. 0037 had made `is_owner()` also call `staff_session_ok()`.
   ~0.43 ms per row. 0043 restates all 113 policies (108 public + 5 storage,
   read back from `pg_policies`, not retyped) with each call wrapped —
   `(select public.is_owner())` — which Postgres evaluates once per statement.
   Measured under real RLS, rolled back: 1,251 → 8 ms (dashboard instalments),
   1,992 → 7 ms (rider directory), 158 → 2 ms (bell), 326 → 4 ms (a rider's
   own calendar). Visibility proved identical before/after for owner, owner
   without the SMS code, accountant, rider and anon across all 68 tables.
   `tests/unit/rls-policies.test.ts` fails any later migration that writes a
   bare helper call in a policy.
2. **Why "the last few days".** Build #8 (0042) put the business summary on
   the dashboard, and it paged through every instalment since the first
   contract (2,858 rows, three sequential requests of ~1.5 s each) on every
   load. It now reads only the current month (`loadScheduled(to, db, from)`).
3. **Functions ran in Washington (iad1); the database is in Frankfurt.** Every
   Supabase round trip crossed the Atlantic. `vercel.json` now pins
   `regions: ["fra1"]` — beside the database, and nearer Tanzania.
4. **One session check per request.** Layout, page and loaders each called
   `getSessionProfile()` — three sequential round trips apiece. It is now
   memoised with React `cache()` (per request only) and its profile, staff-code
   and rider lookups run in parallel.
5. **Notifications are the recipient's own.** The owner's policy is
   `notifications_owner_all`, so unfiltered reads showed him every rider's
   notifications (bell: 467 rider + 86 his = "99+"), and his "mark all read"
   marked every rider's notifications read. All reads and mark-read actions
   now filter `recipient_profile_id` to the signed-in user.

## D-058 · The business report: one stream of cash, a cashbook for the rest, month close (2026-12-02)

Migration 0042. The owner was handed an Excel workbook (Funds, Cashbook,
Budget, Riders, Fleet, Monthly, Annual, Month Close) and asked for it inside
the system, on the dashboard and as a download. `/owner/business` (and
`/accountant/business`), a "Business this month" card on `/owner`, and
`/api/business/export` (XLSX with the workbook's sheets plus Notes).

- **Six ledgers, one stream, each row once** (`lib/business/queries.ts`
  `loadCashFlows`): cashbook lines; completed rider payments (IN, the
  collections fund, on their EAT day); motorcycle expenses; department
  expenses NOT tied to a purchase request; purchase requests on the day they
  were marked PAID, split by line category (a motorcycle/phone request is
  filed whole); cash handed back at retirement (IN). A department expense
  written at retirement is the same money as the payout, so it is left out
  (rule 17). Verified on live data: 2026 spend in the export = paid requests
  7,559,000 + motorcycle expenses 254,000 = 7,813,000; the 70,000 retirement
  expense is not counted twice; collections = all 122 payments.
- **The cashbook holds only money no other ledger records** — capital, loans,
  rent, salaries, loan repayments, drawings, bikes bought outside a request,
  fund transfers. `rider_collections` is deliberately NOT a cashbook category
  (CHECK constraint), so a rider payment cannot be typed in twice.
- **Cash basis.** Money counts on the day it moved, not when approved or owed.
- **Balances start at the earliest "Opening cash" line** — derived, not a
  setting. Rent, salaries and capital were never entered, so a balance over
  all history is fiction; until the owner enters an opening balance the page
  says so in a banner. Flows before the opening date are still shown as
  activity and reported as "recorded before the opening balance".
- **Rider review is derived, never typed**: per contract per month, opening
  = (owed before the month) − (paid before it); closing = opening + scheduled
  − collected; arrears/credit split. Scheduled excludes cancelled, postponed
  and exempted days.
- **Integrity in the database**: cashbook lines are never edited or deleted,
  only voided (who/when/why); a signed-off month refuses new and voided
  lines for everyone until the owner reopens it; a signed-off close is frozen
  except for the reopen, which is audited BEFORE unlocking (the D-045 rule).
  The closing cash the owner signs is computed server-side and stored with
  the sign-off (`signed_closing_cash`) — an attestation, so stored (rule 13);
  a payment that lands later shows as "changed since sign-off".
- **Roles**: accountant may record cashbook lines, void lines THEY entered
  and count month-end balances (`cashbook.record`, `cashbook.void`,
  `month_close.prepare`); funds (`funds.write`), budgets (`budgets.write`),
  the purchase register (`motorcycles.write`) and sign-off/reopen
  (`month_close.signoff`) are the Director's. Writes revoked from
  `authenticated` on all four tables; staff SELECT only.
- **Motorcycle purchase register** (`motorcycles.purchase_date`,
  `purchase_cost`, `purchase_fund_id`) is an asset fact, not a cash line; the
  Fleet sheet shows it beside any cashbook purchase cash tied to the bike.
- Dry run: 21 guard assertions + a negative control, rollback-only, before
  applying live.

## D-057 · A frequency change may fold the UNPAID days into the new plan (2026-12-02)

Migration 0041. JACOB (NGR-C-0003) and CHARLES (NGR-C-0005) were switched
daily → monthly with D-055's reschedule, which by design re-cut only FUTURE
scheduled days. The unpaid days between their last payment (30/10) and the
switch stayed behind as ~20 overdue 10,000 "days" beside the new 300,000
months: the rider app asked each for ~500,000, "Lipa mwezi 1" cost 10,000,
and the 7-day SMS threatened termination — while both owed one month.

- `reschedule_contract_obligations` gained `p_include_arrears` (scope = every
  unsettled lease day, any date) and `p_first_date` (fold-in only; never
  before the oldest unpaid day). Every 0039 guard kept: exact scope, no
  reservations, money conserved to the shilling, positive amounts. A new
  instalment dated today or earlier is written due/overdue so app, SMS and
  dashboard agree immediately. The 11-arg function was dropped, not
  overloaded (PostgREST cannot pick between overloads).
- Settled days are never touched (rule 20). The edit page offers the fold-in
  (on by default when there are unpaid days) and previews "owed today after
  the change".
- Applied live to both contracts via `scripts/reschedule-contract.ts`
  (dry-run default, `--apply` required), first month 01/12/2026: each now owes
  300,000, paid history unchanged, audited.
- Also fixed: progress and the "utamaliza" date are computed from MONEY, not
  day counts (a monthly contract has few, large days); "Madeni" counts say
  "mwezi/miezi/wiki" for those cadences; "Lipa mwezi N" presets are offered
  only for whole periods; late SMS wording for monthly/weekly riders; failed
  attempts are folded away on the rider's payments list.
- The system-generated Swahili agreement carries a tiled, faint "GEAFA"
  watermark on every page (client request, same day).

## D-056 · Ended-but-owing stays open; termination takes a date; the Swahili agreement (2026-11-30)

Migration 0040. Client feedback 2026-11-30 (WhatsApp + a phone call):

- **A term that runs out unpaid is not "completed".** The nightly
  `contract-completion` job used to complete every active contract past its
  end date and only *label* the debt (derived "Contract Ended — Outstanding
  Balance"). Real harm: the rider app takes payments only against an ACTIVE
  contract, so LEANHARD (320,000), ELISHA (620,000) and GIVEN (280,000) could
  no longer pay at all. Now `shouldAutoComplete` requires zero outstanding
  days; an owing contract stays active (still reads "Ended — Outstanding",
  keeps its late-payment SMS) and is completed the night after its last
  unpaid day clears. Rider + owner are told once per contract. The three
  contracts were reopened after deploy (audited).
- **Termination takes an effective date.** "Stop counting debt from the day
  the contract was terminated." The owner picks the day the contract ended
  (today by default, may be backdated, never in the future, never before the
  start, never on/before a day already paid for — a day paid AHEAD has never
  blocked termination). `terminate_contract_as_of` does the status change and
  the cancellation of every unpaid day from that date in ONE transaction
  (they used to be two app writes, the second unchecked), refuses while an
  in-flight mobile payment holds a day (0018 guard), and stores
  `contracts.terminated_on` — a human choice, so it is stored (rule 13); the
  performance report uses it as its cutoff, falling back to the audit trail
  for older terminations. Terminate then opens the report.
- **Performance report** gained what the owner listed: handover date (first
  assignment), guarantors, photo (rider record, else the original
  application), full motorcycle identity, "deni lake" (owed now) beside "deni
  kwa ujumla" (every unpaid day left, which equals owed-at-termination once
  terminated), and cash RECEIVED per month by payment date beside the days
  cleared. Reachable from the rider page.
- **Guarantors are owner-editable** on the rider page (NIDA encrypted, never
  echoed). convert-to-rider now links the application's guarantor; 0040
  backfilled the two converted riders (3 guarantors). No hand-entered rider
  had one before.
- **The Swahili agreement** (`/api/contracts/[id]/mkataba`) reproduces the
  client's GEAFA paper contract, filled from the system: amount in figures and
  Swahili words ("10,000/= (Elfu kumi)"), Swahili dates and clock time, term
  measured from the printed dates, cadence per schedule, ID number + ID card
  image when uploaded (JPEG/PNG; else "on file" / blank line), guarantor
  block, witnesses (owner side defaults to Johari G. Ng'umbi + Daud
  Ambakisye Mwakatika; driver side typed per contract), condition at handover.
  It decrypts identity numbers, so it is `pii.reveal` (owner only) and every
  print is audited. Generated per request, never stored. Hyphenation is
  disabled in react-pdf (it split "JACK-SON").
- **/about-us + website leads.** A public, mobile-first page: what the
  business is, the ledger as a product other fleet owners can get (call /
  WhatsApp +255 753 522 155), a "leave your number" form for drivers, and the
  line that all job openings will be announced on the site, with "CV yako"
  linking to www.cvchapchap.com. Leads go to `website_leads` (service-role
  writes only, rate-limited 5/h/IP, honeypot) and appear on the owner
  dashboard and `/owner/leads`. No SMS, by the owner's choice.
- **Not changed:** staff SMS sign-in codes. The owner said he no longer gets
  codes; the switch is on and codes deliver (Daudi used one on 30/11). The
  owner simply has not signed in since 30/10 — a verified session lasts until
  sign-out. Left as is, per the owner.

## D-055 · A pause frees the motorcycle and stops the debt; live contracts can change frequency (2026-10-30)

Migration 0039. Three client reports (2026-10-29):

- **Pause.** Pausing used to flip `contracts.status` only. Now it records
  `paused_from`, releases the motorcycle (D-050's helper), and **postpones**
  every lease day that falls inside the pause to the end of the calendar, the
  same way the phone-loan pause does (D-043): nothing forgiven, nothing
  invented, the lease runs longer. Days missed BEFORE the pause stay owed (the
  DB function refuses to move them). Moving happens at pause time for days
  that have already arrived, then nightly (`contract-pause`, before the status
  sweep). The status sweep also skips paused contracts. A paused contract no
  longer counts as holding its motorcycle, so the bike can go under a new
  contract. **Resume** reclaims the motorcycle and refuses if it has been
  leased since; the owner swaps the motorcycle on the edit page, then resumes.
- **Rider status → contract.** Suspending, deactivating or terminating a
  RIDER now pauses their active contract (the owner did exactly this for VIKTA
  MZOVELA and the debt kept growing). It does not terminate it: ending the
  lease stays a deliberate act on the contract page (D-050). Re-activating the
  rider does not auto-resume.
- **Frequency change** (`rescheduleContract`, `lib/contracts/reschedule.ts`):
  daily ⇄ selected weekdays ⇄ weekly ⇄ monthly on an active/paused contract.
  Only future, still-scheduled lease days are re-cut; today, arrears, settled
  days and phone-loan instalments never move. The sum owed on the re-cut days
  is conserved exactly (N full instalments + a smaller last one). Existing days
  that land on a chosen date are kept and re-priced (no unique-date
  collisions); dates held by untouched rows are skipped. One transaction
  (`reschedule_contract_obligations`) re-checks the scope and refuses unless
  the money balances.

## D-054 · Design pass 1: fix the system, not the pages (2026-10-24)

The owner asked for an international-standard redesign, keeping the green.
The review found the inconsistency was mostly SYSTEMIC, so pass 1 fixes the
system and every page inherits it:

- **485 controls had no corner radius.** `rounded-[--radius-card]` is v3
  syntax; Tailwind v4 compiles it to an invalid declaration that browsers
  drop. Rewritten to `rounded-(--radius-card)`; guarded by
  `tests/unit/tailwind-v4-syntax.test.ts` in `npm run verify`.
- **`.input` was unlayered**, so it beat every utility — the search icon sat
  on the placeholder text. Now in `@layer components`.
- **One workspace treatment** (`.workspace` in `components/app-shell.tsx`,
  rules in `app/globals.css`, deliberately unlayered so pages cannot drift):
  one h1, one table header (eight variants before), row hover, nowrap amounts,
  14px buttons and desktop controls, panel shadow, styled file pickers. Rider
  PWA and public pages are untouched by it.
- **Money is not monospace.** Amounts use tabular numerals; Geist Mono (now
  actually loaded, instead of the OS fallback) is for identifiers only.
- State colours darkened to pass WCAG AA as text (amber was 2.2:1).
- The green "owed now" / red "remaining" convention is KEPT — the client asked
  for it (D-035) — although green usually reads as "good".
- **Pass 2 (same day):** dashboard reordered by what the Director acts on
  (chase list → debt → balance → loans); a real public landing page (the
  lease-to-own offer, four real steps, and a CSS "payment strip" that echoes
  the owner's 30-day ribbon — no images or extra fonts for low-cost phones);
  sign-in and apply pages share its header; custom select chevron; rider app
  fully Swahili (dates via `formatLongDateSw`, statement `lang="sw"`) and the
  statement is a list on phones, with a negative balance shown as "paid ahead".
  Reviewed with a temporary demo rider (`demo:seed` → screenshots →
  `demo:cleanup`, verified 0 rows left).

## D-053 · Staff sign-in needs an SMS code, enforced in RLS (2026-10-24)

Owner and accountants now sign in in two steps: password, then a 6-digit code
texted (via the D-052 relay) to the phone on their auth user.

- **Enforced by the database, not the login page.** The anon key is public, so
  anyone with a password can get a JWT from Supabase Auth directly and skip our
  route. `is_owner()`/`is_accountant()` (and so `is_staff()`) now also require
  `staff_session_ok()`: the JWT's `session_id` must be in
  `staff_verified_sessions`, which only the code step (service role) writes.
  `getSessionProfile()` treats an unverified staff session as signed out.
- **Step 1 creates no session**: the password is checked on a throwaway
  client and that session is revoked. Step 2 mints the cookie session with an
  admin-generated one-time login (generateLink — sends nothing), so the
  password is never held between steps.
- Codes: CSPRNG, HMAC(pepper, challenge id : code) stored, 5 min TTL, 5 wrong
  guesses burn the challenge, 60 s resend cooldown, 3 sends per challenge,
  5 challenges per account per 15 min, plus the existing IP lockout.
- **Kill switch `app_settings.staff_otp_required`, shipped OFF** so applying
  0037 before the deploy changes nothing. Turned on only after the deploy and
  after every accountant has a phone. It is also the break-glass if SMS dies —
  flipped via the Management API only (an unverified session is not the owner,
  so cannot switch the code off).
- The accountant's phone lives on the auth user, not `profiles` (staff-wide
  readable since 0026). The owner sets it at `/owner/staff`; changing it
  forgets that accountant's verified sessions.
- Not covered: rows a staff member reads through their OWN-row policies
  (own profile, own notifications, own staff profile) remain readable to an
  unverified session. Business data is not.
- **Amended same day (0038):** the code's destination is `staff_otp_phones`,
  not the auth user's phone. Accountant DAUDI is also rider DAUD on the same
  number, and Supabase allows a phone on one auth user only. The auth phone
  stays an optional login identifier; `staffPhone()` reads the table first.
- Found on the way: `auth.admin.signOut(userId, …)` in `lib/staff/actions.ts`
  is a no-op — it takes a JWT, not a user id. Deactivation still works because
  `is_active` gates every check.

## D-052 · SMS goes through a relay on the whitelisted VPS (2026-10-23)

Mobishastra accepts API calls only from whitelisted IPs; Vercel has no fixed
egress IP, which is why no SMS ever left production (the outbox held three
messages at `not_configured` since September). The mikenova-group project had
already solved this on the same VPS (164.92.205.5) with a relay.

- Ng'umbi runs its **own** relay (`ngumbi-sms`, localhost:8089, sender
  **GEAFA**), reached at `https://sms.mikenovagroup.co.tz/ngumbi/send` through
  routes added to the existing nginx site. A separate service, not a change to
  HAKIKI's, so neither project can break the other. Same DRIFTMARK account and
  credit balance.
- Requests are **HMAC-signed over timestamp + raw body** with a 5-minute window
  (stronger than HAKIKI's static header: a captured request cannot be
  replayed). Only `255[67]…` numbers, ≤50 per call.
- Success is confirmed only from the gateway body (`000` / "Send Successful");
  "No More Credits" contains no error word (`lib/mobishastra/codes.ts`).
- Text is folded to GSM-7 before sending: one curly apostrophe (as in
  "Ng’umbi") switches a whole SMS to Unicode, 70 chars instead of 160.
- SMS is now sent **immediately** when queued (`enqueueSms`); the nightly
  outbox run only retries failures.

## D-051 · Late-payment reminders: once per stage per oldest unpaid day (2026-10-23)

2 days behind → "Hujalipa - unadaiwa malipo ya siku N"; 7 days → "Kama
hujalipa, hii itapelekea kuvunja mkataba". Lateness is the age of the OLDEST
unpaid obligation. Each stage is sent once per that obligation (the in-app
notification's dedupe key gates the SMS), so nobody is texted daily for the
same debt; paying the oldest day starts a new cycle. A rider already 7+ days
behind gets only the warning. Runs at **08:00 EAT** (`/api/cron/morning`),
never from the midnight dispatcher, and does nothing while SMS is unconfigured
— a reminder queued for days would reach a rider who has since paid. The
owner gets one morning summary SMS (yesterday's collections, who owes, who
was warned).

## D-050 · Ending a contract frees its motorcycle; reactivating reclaims it (2026-10-23)

Termination closes the rider's assignment and sets the motorcycle
`available`. Early completion does so only when ownership does NOT transfer;
the nightly auto-completion does not (that motorcycle may be leaving through
the ownership-transfer chain, D-044). A locked (transferred) motorcycle, or one
another live contract names, is never freed. Reactivation re-assigns the same
motorcycle and REFUSES if it has been leased to someone else since. Rider
deactivation alone does not free a motorcycle under a live contract — the
contract must be terminated, which is the deliberate act.

## D-049 · Retirement is itemised entries the Director verifies (2026-10-23)

Migration 0036. Released money is accounted for in one or more entries
(spent + cash returned + receipts); the owner verifies or rejects each.
Unretired / partially / fully retired, outstanding, retired % and aging are
DERIVED from verified entries (`lib/requisitions/retirement.ts`), never
stored. Cash returned can never exceed what is outstanding; overspend is
allowed and reported. Requests retired the old one-click way (0033) read as
fully retired. Aging buckets: 0–7 days (the retirement period), 8–14, 15–30,
30+.

## D-048 · Every back-office user may OPEN any requisition; only actions are scoped (2026-10-23)

The accountant's request page 404'd for any request the viewer had not
written, while the dashboard, departments and reports linked every request
there. Staff already hold SELECT on all requisitions under RLS, so hiding the
page protected nothing. The page now always renders; edit/submit/withdraw stay
with the author and are re-checked server-side. A colleague's DRAFT stays out
of the list. A source scanner (`lib/dev/dead-links.ts`, in `npm run verify`)
now fails CI on any literal link to a page that does not exist — it found
`/accountant/contracts/[id]` and `/accountant/motorcycles/[id]`.

## D-047 · A Base UI menu part outside its group is a click-time crash (2026-09-22)

Client feedback: "when the admin clicks the 'JN' profile initials, the
application crashes instead of opening the profile."

`DropdownMenuLabel` is Base UI's `Menu.GroupLabel`, which calls
`useMenuGroupRootContext()` and THROWS without a `<Menu.Group>` ancestor.
`components/nav-user.tsx` rendered it directly inside the popup. A menu popup
is only mounted when its trigger is clicked, so the back office rendered
perfectly until somebody clicked the avatar, and then every page went to the
error boundary.

Every existing gate was blind to it for the same reason each time: `npm run
build` never opens a menu, `npm run test:smoke` requests pages without clicking
anything, and vitest here is node-only so no component is ever rendered. The
defect was, however, plain in the source.

`lib/dev/menu-structure.ts` + `tests/unit/menu-structure.test.ts` now scan for
it inside `npm run verify`, in the same spirit as the RSC boundary scanner
(D-033 / rule 16). The general rule this records: **a component library part
that requires context from a parent part is a runtime crash waiting on a user
gesture, and a page-level smoke test cannot see it.** When a part's docs name a
required parent, that requirement belongs in the verify gate.

---

## D-046 · A live contract's PRICE can be corrected; its DATES cannot (2026-09-22)

Client feedback: Alfred Francis Msangi's contract was entered as TZS 10,000 per
WEEK when the agreed daily rate of TZS 10,000 makes the week TZS 70,000, and he
could not pay. `updateContract` refused every price edit after activation, so
the only remedies were to terminate and re-issue (discarding the rider's
payment history to fix a typo) or to leave it wrong.

Rule 6 (financial records are immutable) bites in exactly one place, and the
correction is split there:

1. **Unsettled days are a forecast, not a record.** `scheduled`, `due` and
   `overdue` obligations are re-priced in place. Their DUE DATES are never
   touched, so arrears keep their clock — an overdue day stays overdue from the
   same date, at the corrected price.
2. **Settled days are history and are never touched.** Where the old price
   under-collected on them, the difference is recovered by ADDING payment days
   at the corrected price — new obligations, never rewritten ones.
3. **Exempted, postponed and cancelled days are in neither half.** An exemption
   is money the owner chose not to collect, a postponement has already moved
   its money to a replacement obligation, and a cancelled day is not owed.
   Pricing any of them into the shortfall would bill a rider for a day the
   business had already forgiven.
4. **An overpayment is reported, never auto-corrected.** If the corrected price
   is LOWER than what settled days collected, no days are added and the owner
   is told: this system deliberately keeps no rider credit balance (it would be
   a second source of truth for what a rider owes).
5. **Whole days only.** The ledger bills whole obligations, so a shortfall too
   small for one more day is surfaced as `unrecovered` rather than rounded away.
6. **A reason is mandatory** and audited — "who changed the price of a live
   contract, and why" must be answerable from `audit_logs` alone.

Re-DATING a live contract remains closed. Moving a due date moves what a rider
already missed, which is a different and unsafe operation; the term and schedule
therefore stay pre-activation-only, and `extendContractTerm` adds days at the end.

`lib/contracts/reprice.ts` is pure and split in two so the owner's screen can
preview the correction from four totals while the server plans it from the rows
— the same reason `term.ts` exists, so the confirmed number and the written
number cannot disagree.

Applied live to NGR-C-0012 on 2026-09-22 (owner-approved): 15 unpaid weeks
150,000 → 1,050,000, 7 settled weeks untouched at 70,000, 420,000 shortfall
recovered as 6 extra weekly days, end date 05/01/2027 → 14/02/2027, contract
total 1,540,000 = 22 × 70,000.

---

## D-045 · A locked record is amended, never edited (2026-09-11)

Client feedback #10: "after completion and final print, contract and
registration details should become locked; any change should require a special
amendment process, not normal editing."

`contracts.locked_at` and `motorcycles.locked_at` (migration `0034`) are that
line, set by the completion sign-off. While non-null, triggers refuse any change
to the contract's terms or the motorcycle's registration identity — plate,
chassis, engine and internal code — while still allowing bookkeeping columns to
move.

The amendment is deliberately NOT an owner override flag. `unlockContractForAmendment`
demands a reason, writes the audit row BEFORE unlocking, and leaves the reason on
the row. The whole difference between amending a completed contract and quietly
editing one is that an amendment leaves a trace, so the trace is the mechanism.

Unlocking does not reverse the completion, reissue the certificate or undo the
ownership transfer: those record things that happened.

---

## D-044 · The end-of-contract chain is a table of statuses, not a flag (2026-09-11)

Client feedback #6. Twelve statuses (`contract_completion_status`, migration
`0034`) because each one names a different person's desk, and the chain crosses
three roles plus an outside process — the registration transfer — that takes
days. The statuses ARE the handover protocol; a pair of booleans would make
"where is this request?" a question you answer by reading code.

Two invariants are enforced in the DATABASE as well as in
`lib/completion/machine.ts`, because the client asked for a control and a
control that lives only in application code is an assumption:

1. the Director cannot approve completion unless `finance_cleared` is true;
2. a request cannot reach `completed` without an approval, a sign-off, AND a
   live re-check that the rider owes nothing.

Point 2's re-check matters: finance clears a balance that was true when they
looked, and days accrue. The outstanding figure is recomputed from the ledger at
the clearance, again at the approval, and a third time inside the trigger at
sign-off — the last point at which a mistake is still cheap.
`finance_outstanding_snapshot` is kept as EVIDENCE of what was decided and is
never read back as the current balance.

`contractCompletionTask` now stands down for any contract with an open request,
so the nightly sweep cannot race the Director's sign-off.

---

## D-043 · A phone loan pauses the lease by POSTPONING days, one at a time (2026-09-11)

Client feedback #13: "motorcycle collections pause… when the phone loan is fully
completed, motorcycle collections resume automatically."

Nothing is written off. A lease day falling during the pause is postponed — the
original obligation kept in history as `postponed`, an identical replacement
created after the end of the calendar — exactly as an approved postponement has
worked since `0015`. One day out, one day in, same amount, so the contract total
cannot drift and every derived figure follows on its own.

Three consequences that make this the safe design:

* **Arrears are not paused.** Only `scheduled` days move. A day the rider had
  already failed to pay stays overdue; pausing it would forgive a real debt.
* **Days move ONE AT A TIME, as they fall due**, from `phoneLoanLeasePauseTask`
  — which runs BEFORE the status sweep, so a day about to be postponed is never
  first announced to the rider as owing. An early repayment therefore needs no
  unwinding: the flag clears and the next morning's day is simply not postponed.
  There is no projected resume date anywhere that could turn out to be wrong.
* **Resumption is immediate, not nightly.** `completePhoneLoansFor` runs from
  every settlement path — webhook, status poll, reconcile cron, confirmed cash —
  so the lease resumes in the same breath as the final instalment. The nightly
  sweep is only a backstop for a loan closed by waiver rather than payment.

Phone instalments remain ordinary obligations carrying `kind='phone_loan'`
(0026). That is what stops a phone loan corrupting a motorcycle balance: there
is one ledger, and it was already whole.

---

## D-042 · Three orthogonal axes on a requisition, not one longer enum (2026-09-11)

Client feedback #14 lists nine "statuses". They are not nine values of one
thing; they are three independent facts, and migration `0033` keeps them apart
for the reason D-039 gave when it refused to fold payment into status:

    status            what the Director decided      (0028)
    payment_status    whether the money moved        (0029)
    retirement_status whether it has been accounted  (0033)

One enum carrying all three makes `approved` ambiguous and silently breaks every
existing `status = 'approved'` check. `requisitionFullStageLabel()` derives the
single sentence a human reads. Only `under_review` is genuinely a new DECISION
state, so only it was added to the enum — in its own migration (`0032`), because
Postgres refuses to use a new label in the transaction that created it (the
0024/0025 split).

`retired_amount` is stored SEPARATELY from the approved total and never
overwrites it: a purchase that came in under or over budget reports the variance
while the Director's authorisation stays exactly as they signed it (spec rule 6).

---

## D-041 · Requisitions are excluded from the cashflow net balance (2026-09-11)

Client feedback #4 asks for a period statement of "income received, expenses
made, requisitions made, net balance". `net` is income minus RECORDED EXPENSES,
and requisitions are reported alongside without entering it.

Putting them in the expense column would be wrong twice: an approved requisition
is an AUTHORISATION, not a cost — the money may not have moved, or may come back
unspent — and when it IS spent the accountant retires it into a department
expense, which is already in the net. Counting both double-counts every purchase,
and the error compounds monthly.

`commitmentsOutstanding` (approved − paid) is the figure the Director actually
wants from requisitions: authorised money that has not yet left. The report page
says all of this in a box, because a reader who does not know it will assume the
opposite.

---

## D-040 · Two expense ledgers, one department total (2026-09-11)

Client feedback #2 adds department budgets. `motorcycle_expenses` is NOT
migrated or absorbed into the new `department_expenses`: it has live history, a
per-motorcycle meaning, and it feeds the cash-operating-margin report — and
rewriting money history to fit a new shape is what spec rule 6 forbids.

Instead it gains a nullable `department_id`, and a department's spend is defined
as `sum(department_expenses for D) + sum(motorcycle_expenses tagged D)`. Every
row lives in exactly one table, so no expense can be counted twice however it is
tagged.

Nothing derived is stored (D-034 rule 3): there is no `spent` and no `remaining`
column. A budget row holds only what a human allocated; the rest is computed on
read by `lib/departments/compute.ts`. A budget is also a PERIOD, not a year
field — expenses match it by DATE, so nobody has to keep a "Q1" label spelled
the same way in two places.

Expenses with no department are surfaced separately by `untagged()` rather than
folded into "Other": the Director needs to see how much of the books is
unclassified.

---

## D-039 · Approving a purchase and paying for it are separate acts (2026-09-06)

Migration `0029` adds a payment stage — unpaid / processing / paid — that only
exists on an APPROVED requisition. Four things follow, and they are the reason
this is not simply two more values on `requisition_status`:

1. **It is a separate enum, not more statuses.** A request is approved OR
   rejected; separately, an approved one is unpaid, processing or paid. Folding
   them together would make "approved" ambiguous and force every existing
   status check to be re-read.
2. **It is a separate permission.** `requisitions.pay` is NOT held by the
   accountant, who holds `requisitions.write` and neither `decide` nor `pay`.
   They may raise a request and watch its progress; declaring that the business
   has paid a supplier is the Director's statement.
3. **It is NOT ledger money.** Marking a purchase paid creates no payment,
   obligation, allocation or receipt. `payments` remains rider collections
   only, and no report may add a requisition to it.
4. **The 0028 freeze had to be narrowed, not removed.** Payment happens by
   definition after approval, so on an approved row the payment columns may
   change and nothing else. That is enforced by stripping those columns from
   both row images with `to_jsonb(...) - 'col'` and comparing the remainder —
   written that way round so a column added by a LATER migration is protected
   automatically, where an explicit list of frozen columns would silently fail
   to cover it.

The ladder allows one step back (processing → unpaid, paid → processing) but
never paid → unpaid: this is an operational marker a human sets by hand, so a
mis-tap must be correctable, but erasing the fact that a payment was ever
recorded is not a correction. Every change is stamped with who made it and
audited.

---

## D-038 · A page that builds has not been tested (2026-09-06)

Three outages in one day all reached the owner through the same gap: `npm run
build` does not execute a dynamic page, and the vitest suite is node-only and
renders nothing. Both gates passed while `/owner` and
`/owner/payments/approvals` threw on every single request.

Two gates now close it, and they are deliberately different in kind:

* **Static** — `tests/unit/rsc-boundary.test.ts` runs in `npm run verify`, so
  it is in CI and costs nothing. It can only see boundary violations, but it
  sees ALL of them, always.
* **Live** — `npm run test:smoke` requests every page as every role against a
  running server. It sees everything a real user would hit — bad data, a null
  deref, an unprovisioned column — but needs a server and a database, so it is
  opt-in and run before a release.

Neither replaces the other, and the smoke suite states which roles it did NOT
cover rather than implying a clean run means everything works.

---

## D-037 · Only components cross the client/server boundary (2026-09-06)

A `'use client'` module's exports reach the server as client references, not
values. Two rules, now enforced by `lib/dev/rsc-boundary.ts`:

1. A server module may not import a **non-component binding** — a helper, a
   hook, a constant — from a client module. `formatClockDate()` crashed
   `/owner`; `RIDER_VIEW_COOKIE` silently made the rider directory's saved
   card/table preference never apply, because the server received a throwing
   function stub instead of the string.
2. A server module may not pass a **function** as a prop to a client component.
   `editHref={(r) => …}` crashed both approvals pages.

Shared values live in `lib/` and both sides import them. Props are strings and
ids; the client builds the function. The scanner's definition of "component" is
**PascalCase without underscores** — a plain uppercase-first test would classify
`RIDER_VIEW_COOKIE` as a component and miss the bug entirely.

---

## D-036 · The person who asks to spend is never the person who authorises it (2026-09-05)

Purchase requisitions (migration `0028`). The accountant raises a request to
buy motorcycles, spare parts, fuel or anything else; the Managing Director
approves or rejects it. Five decisions bind from here:

1. **`requisitions.decide` is owner-only, by construction.** The accountant
   holds `requisitions.write` and NOT `requisitions.decide`, so they cannot
   approve their own request — the separation is in the permission matrix
   (`lib/auth/roles.ts`, unit-tested), not in which button the UI renders.

2. **A requisition is NOT ledger money.** It authorises a purchase; it never
   creates a payment, an obligation or an allocation, and it does not touch
   the rider payment tables at all. What it borrows from them is the
   discipline: integer TZS, writes only through the service role after a
   server-side permission check, and a decided record that cannot be altered.

3. **No stored total.** A line's amount is `quantity × unit_price` and the
   requisition total is the sum of its lines, both computed on read
   (`lib/requisitions/compute.ts`). There is no `total_amount` column, so an
   approved figure can never drift from the lines that produced it — D-034
   rule 3 applied to procurement.

4. **A decided request is frozen in the DATABASE, not just the app.** Triggers
   in 0028 refuse any update to an approved/rejected/cancelled requisition,
   refuse to delete anything past draft, and refuse to add or change lines and
   documents unless the parent is still a draft. Without that, an accountant
   could add a line to an already-approved request and the Director's approval
   would silently cover money they never saw (spec rule 6).

5. **Numbering is max-based, per month.** `REQ/YYYY/MM/NNNN` from the highest
   number issued that month. A DRAFT can be deleted by its author, which is
   exactly the failure mode that broke `count(*)+1` rider numbering after the
   demo accounts were removed (see `lib/riders/numbering.ts`).

Adaptations of the client's reference form to this business: **currency is TZS
only** (spec rule 11), **GIF is not accepted** because the magic-byte sniffer
every upload is validated with does not recognise it, and the per-file cap is
**4 MiB not 10 MB** because Vercel rejects a larger body with an opaque 413
(D-030). Departments, item categories, units and budget covers use this
project's words — motorcycles, spare parts, fuel, phones, rider collections.

---

## D-035 · Cash needs a decision, not a record; and derived money keeps being derived (2026-09-05)

The second client-feedback build (migration `0026`). Six decisions bind from
here:

1. **An accountant's cash entry is a REQUEST, not a payment.** Nothing is
   written to `payments` while it is pending — a payment row that "doesn't
   count yet" is the half-recorded-money failure mode this codebase has already
   been bitten by. `cash_payment_requests` holds the intent; the Director's
   confirmation is what creates the `payments` row and calls
   `record_completed_payment`. Rejection leaves no money behind, and the
   selection is RE-VALIDATED at confirmation time because the world may have
   moved since the request was raised.
2. **"Edit the amount" means "edit which days it covers."** Accounting is
   whole-obligation, so the amount is always recomputed from the selected days.
   There is no free-text amount field anywhere, and there never should be.
3. **Who received the cash is a stored fact** (`payments.received_by`),
   separate from who typed it in (`created_by`). With two accountants those are
   not the same question. Staff can read each other's profile names (and only
   staff rows) so the answer renders for both roles.
4. **The daily rate is the agreed number; every other instalment is derived.**
   `contracts.daily_rate` × 7 = weekly, × 30 = monthly. A month is priced as a
   flat 30 days on purpose — a rider must be able to memorise one figure —
   while the calendar arithmetic for WHEN a payment is due stays exact.
5. **A term can be denominated in payment days.** With custom weekdays the
   contract runs until every payment day has fallen, not until a calendar date
   passes. `lib/obligations/payment-days.ts` is the single tested implementation
   and `lib/contracts/term.ts` is the ONE resolver both the builder preview and
   the server call — a preview that can disagree with what is saved is a bug
   waiting to be reported as a money error.
6. **The expected completion date is computed from the ledger, never stored**
   (extending D-034 rule 3). `computeContractProgress` derives outstanding-now
   (green), remaining-to-finish (red) and a pace-based completion date; it
   refuses to print a date at all rather than extrapolating an absurd one.

Also settled (migration `0027`, found while verifying `0026`): **TRUNCATE is
part of the money write-lock.** 0016 revoked INSERT/UPDATE/DELETE on the money
tables but not TRUNCATE, and Supabase grants it by default — so every
`authenticated` user, every rider included, held the one privilege that ignores
RLS and could erase the whole ledger in a single statement. No route in this app
issues TRUNCATE and PostgREST exposes no verb for it, so there was no known
reachable exploit; "not currently reachable" is not a boundary. Revoked on all
money, signed-record and audit tables.

Also settled: a phone loan is an ordinary obligation with a `kind`, not a
parallel ledger — so it inherits settlement, receipts, oldest-first allocation
and every guard for free, and "pay for the phone first" needs no special casing.
And a stuck `pending` mobile payment now EXPIRES: the one-attempt-per-rider
guard must never be able to lock a rider out of paying (it did, for a month).

---

## D-034 · Roles get a permission matrix + live probe; derived money state is never stored (2026-07-29)

The client-feedback build added the **accountant** role (migrations 0024/0025),
the first real RBAC in this codebase. Four decisions were taken and now bind:

1. **Permission model, not role checks scattered in pages.** `lib/auth/roles.ts`
   is a pure, unit-tested role→permission table imported by both server and
   client. Every privileged server action and route handler calls
   `requirePermission()` / `checkPermission()`; layouts call
   `requireOwner()` / `requireAccountant()`; RLS remains decisive. A hidden
   button is explicitly NOT access control.
2. **A new role ships with a live RBAC probe.** The accountant was verified
   against the real database with 31 assertions: readable finance tables,
   blocked sensitive tables (`rider_private_data`, `guarantors`,
   `rider_applications`, `application_documents`, `payment_events`,
   `audit_logs`, `login_attempts`, `import_batches`, `system_job_runs`),
   no self-promotion, no direct `payments` INSERT, and instant loss of access
   on deactivation. Without such a probe a role is an assumption.
3. **Revocation is checked inside the RLS helper, not only at login.**
   `profiles.is_active` is tested within `is_accountant()`, so deactivating an
   accountant takes effect on the next QUERY rather than at token expiry.
   The OWNER is deliberately exempt — locking the sole owner out would be
   unrecoverable from inside the app.
4. **Derived money state is computed, never persisted.** The client asked for a
   "contract completed" status. `contract_status` keeps only the lifecycle the
   owner drove; **"Contract Ended — Outstanding Balance" is derived at read
   time** from the obligation ledger (`lib/contracts/status.ts`). Storing it
   would create a second source of truth for money that goes stale the moment a
   payment settles — the D-033 defect class. The nightly job therefore only
   moves `active → completed` and asserts nothing about the balance. Corollary:
   the derived status is also correct *between* the end date and the next cron
   run, so a not-yet-fired job never shows a wrong answer.

Two supporting rules from the same build: reference data encoded into
identifiers (the Tanzania geo dataset behind motorcycle codes) is **append-only**
— rows store region/district as text, so a rename orphans them; and
**`npm run build` is part of the done-gate**, because `'use server'` files may
export only async functions and that constraint is invisible to typecheck, lint
and tests alike (the second build-only defect after the `proxyConfig` matcher).

---

## D-033 · PostgREST's row cap and swallowed errors are treated as a bug CLASS (review 2026-07-18)
A full production-readiness audit found the obligation-status cron had
transitioned NOTHING for days while reporting success nightly: PostgREST caps
every select at `db-max-rows` (1000) regardless of the client's `.limit()` — so
`.limit(10000)` silently returned the 1000 oldest rows and today's obligations
were never selected — while the `toOverdue` update's ~1000-id `.in()` filter
built a querystring larger than upstream proxies accept (the request FAILS, and
the code read `{ data }` without `error`, so a failed update counted as "0 rows
updated"). Three systemic rules now apply: (1) any query whose result set grows
with fleet × days goes through `lib/supabase/fetch-all.ts` (stable-order
`.range()` pagination that THROWS on error) or aggregates in SQL; (2) bulk
`.in(id, …)` mutations are chunked (~150 ids); (3) destructuring `{ data }`
without checking `error` in a job/money path is a review-blocking defect — a
failed request must never be indistinguishable from an empty result. The same
audit fixed two more silent-severity classes: an export misname (`proxyConfig`
vs `config`) that Next ignored without warning, and RHF's kept-after-unmount
values turning conditional fields into invisible validation errors (now
`z.preprocess('' → undefined)` + an onInvalid form-level message). Full findings
in `Docs/SAAS_PLAN.md` §17; migration `0023` carries the DB-side hardenings
(contracts DELETE revoked + FK RESTRICT, signed-document immutability trigger,
schedule-shape checks).

## D-032 · Monthly + weekly instalments reuse the schedule-agnostic money path (migration 0022)
Spec #8/#13. The obligation calendar is still computed in the tested TS engine
(`lib/obligations/schedule.ts`) and committed by the schedule-type-agnostic
`activate_contract_and_generate_obligations`; `record_completed_payment` settles
per-obligation regardless of cadence, so **no money function changed** — a
monthly obligation is just an obligation whose amount is the month's instalment,
and one obligation = one month, so the existing cash flow already gives "select
rider → month → record". Migration 0022 is additive only: two new
`schedule_type` labels (`weekly`, `monthly`) and a nullable
`contracts.due_day_of_month`. **Weekly** = one obligation per week on an
owner-chosen weekday (default = the start weekday), stored as a one-element
`selected_weekdays` array. **Monthly** = exactly `duration_months` obligations on
the owner-set `due_day_of_month`; the first falls on the *first occurrence of the
due day within the lease* (this month if the due day hasn't passed on the start
date, else next month), and `31` means "last day of month" (clamped per month).
Owner decisions captured 2026-07-17 (memory `monthly-instalment-due-day-decision`
+ this session's two confirmations). The monthly money path was proven live with
a rollback-only settlement dry-run (obligation → `paid_in_advance`, payment →
`completed`, receipt issued) — the DB-level test the settlement bug
([D-031]/0019) lacked.

## D-031 · Settlement is self-defending at the DB chokepoint (migration 0018)
The 2026-07-10 deep-dive found that nothing enforced "an obligation being
settled must still be outstanding and owned by this payment": a cash payment
could settle obligations reserved by an in-flight mobile payment (stranding the
rider's mobile money on `allocation_mismatch` forever), and a late
`payment.completed` could flip an owner-waived (`exempted`) or `postponed`
obligation back to `paid`. Migration 0018 makes `record_completed_payment`
verify payment status ∈ (created,pending), obligation status ∈
(scheduled,due,overdue), rider match, and no active reservation by another
payment; the exemption functions gained rider-match + reservation guards and
`exemptions_self_insert` now pins the inserted shape (a rider could previously
file an exemption against ANOTHER rider's obligation and the owner's approval
would corrupt the victim's ledger). The webhook maps invariant violations to a
200 + audit row + owner notification (`payment_issue`) instead of a retry loop,
and matches payments by `metadata.payment_id` as a fallback when the reference
was never stored. Reversal events are flagged to the owner (un-settlement flow
is still a follow-up).

## D-030 · /apply uploads one document per request (Vercel body cap)
Vercel caps request bodies at ~4.5 MB, so the original single multipart POST of
payload + 13 documents could never succeed in production with real phone
photos. The submit endpoint now accepts the text payload + drawn signature
only and returns a stateless 2-hour HMAC upload token
(`lib/applications/upload-token`, signed with `AUTH_PIN_PEPPER`); the client
then posts each document individually to `/api/applications/documents`
(rate-limited by the pre-existing `upload_sign` policy, scope/doc-type
allowlisted, magic-byte-scanned, idempotent for retries). `MAX_FILE_BYTES`
dropped 10 MiB → 4 MiB to fit the per-request cap. A submission abandoned
mid-upload leaves an application with partial documents — visible to the owner
in review, strictly better than the old all-or-nothing failure.

## D-029 · Go-live DB ops run through the Management API, not `db push`
The hosted project's Postgres password is unknown locally (a reset was not
authorized during the 2026-07-09 go-live session), so migrations were applied
via the Management API SQL endpoint (`POST /v1/projects/{ref}/database/query`,
authenticated with the `sbp_` access token, `check_function_bodies = off` like
the CLI). Applied versions were recorded in
`supabase_migrations.schema_migrations`, so a future `supabase db push` (once a
DB password exists) sees 0001–0016 as already applied. `DATABASE_URL` stays
unset in `.env.local`; nothing in seed/tests needs it.

## D-028 · Hardening: money tables are write-locked; CSP added
Migration 0016 revokes direct INSERT/UPDATE/DELETE on the financial tables (and
audit/login/signed-doc tables) from anon/authenticated, so money mutates only
through the controlled SECURITY DEFINER functions + the service role (§22.3).
This required routing contract-terminate's obligation-cancel through the admin
client. A Content-Security-Policy (plus HSTS/frame-deny/nosniff) is now set on
every response; it uses `unsafe-inline`/`unsafe-eval` for Next's hydration
bootstrap — nonce-based CSP is a tracked follow-up (see SECURITY_REVIEW.md).
`FORCE ROW LEVEL SECURITY` was reviewed and deferred (definer/service roles
bypass RLS regardless; the write-revoke is the higher-value control). Data-quality
checks run as a daily cron alerting the owner; `/owner/system` + `/owner/audit`
surface health and the audit trail.

## D-027 · Reports: pure aggregation + thin export layer
Every report number is produced by a pure function in `lib/reports/compute`
(collections, arrears, performance, contract progress, cash-operating-margin),
unit-tested to the §19.2 definitions, and fed by server queries. Exports are a
thin serialization layer: CSV (`lib/reports/csv`, RFC-4180 escaping) and XLSX
(exceljs) share the same table shape, so adding a report or format is small. The
report centre page is the print-friendly view. Cash operating margin is labelled
"collected revenue − recorded expenses" (not full accounting profit) per §3.6.
Remaining §19.1 report views (rider/motorcycle statements, reconciliation) and
PDF export reuse these functions — tracked follow-ups.

## D-026 · Jobs are cron endpoints; integrations no-op until configured
Scheduled work (spec §27) runs as CRON_SECRET-guarded route handlers scheduled by
`vercel.json` (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`), each
wrapped by `runJob` which records a `system_job_runs` row and is idempotent. The
obligation status processor's transition logic is pure and unit-tested. Every
external integration degrades gracefully: Resend, web-push and SMS/WhatsApp all
return `not_configured` / `skipped` until their keys/providers are set, so the
app runs end-to-end before any of them exist (SMS/WhatsApp stay off per §36.16).
In-app notifications are the source of truth; push is supplementary. The service
worker is network-first and never caches sensitive data (§26.2). Also fixed a
latent bug: the owner-dashboard KPI query cast snake_case rows to the camelCase
KPI shape — now mapped, so live KPIs aren't silently zero.

## D-025 · Exemptions preserve history; risk is explainable and pure
Exemption decisions never mutate obligations directly. `apply_exemption_waiver`
marks the obligation `exempted` (keeping its due_date); `apply_postponement`
marks the original `postponed` (kept for history) and inserts a NEW scheduled
obligation at the new date, with a unique-per-date conflict guard — so paid and
past obligations are never rewritten (§3.4, §16.2). Both are SECURITY DEFINER +
owner-guarded, called with the owner JWT. Risk scoring (`lib/risk/scoring`) is a
transparent rule engine returning a level PLUS the reasons, unit-tested;
thresholds are parameterised for owner tuning, and a manual override always wins.
Manual override currently isn't "sticky" against a later recompute (owner runs
whichever they intend) — a `risk_manual` flag is a small follow-up.

## D-024 · Dashboards: KPI math is pure and unit-tested to the spec definitions
All dashboard numbers are computed by pure functions (`lib/dashboard/kpis`,
`lib/dashboard/rider`) so §14.1's exact definitions are pinned by tests — in
particular "collected today" (completed payment transactions received today) is
kept distinct from "settled for today" (today's obligations already paid), which
the spec explicitly forbids merging. Rider payment state (paid/due/overdue) is
derived only from obligation status, never optimistic. Owner KPI queries bound
the obligation scan to `due_date <= today`; a materialized rollup can replace it
if the dataset ever grows (not a concern at <100 riders).

## D-023 · Payments: webhook is truth, settlement is atomic + idempotent
The Snippe webhook (`/api/webhooks/snippe`) is the ONLY thing that completes a
payment — browser callbacks never do (§12.1). It verifies HMAC-SHA256 over the
RAW body (`{timestamp}.{body}`), rejects timestamps >5 min old, and dedupes on
the unique `provider_event_id`/`payload_hash` so a replayed event is a no-op.
Settlement runs through `record_completed_payment` (migration 0014, SECURITY
DEFINER, service-role only): it allocates whole obligations, enforces
`sum(allocations) = payment.amount`, writes the receipt, and releases
reservations — all atomically and idempotently. The rider NEVER supplies the
amount: the initiate route recomputes it from the oldest-N outstanding
obligations (`selectOldest`) and reserves them (partial-unique index → one active
pending attempt per obligation, §12.5). Cash payments (owner-only) reuse the same
settlement function. Snippe idempotency keys are ≤30 chars (guide constraint).

## D-022 · Contract engine: TS computes the schedule, DB commits atomically
The obligation schedule is generated by the pure, unit-tested TS engine
(`lib/obligations/schedule`) — single source of truth — and passed as JSON to
`activate_contract_and_generate_obligations`, which inserts the obligations and
flips the contract to `active` in ONE transaction. This avoids reimplementing
date/timezone logic in plpgsql while keeping activation atomic (a contract can
never be active without its calendar). Tanzania is EAT (UTC+3, no DST), so due
timestamps are built with an explicit `+03:00` offset — exact and host-tz
independent. Lifecycle terminate/complete-early cancel only FUTURE unpaid
obligations; paid history is preserved (§3.4). PDF via `@react-pdf/renderer`
(server-external), stored with a SHA-256 hash; signed docs are never overwritten.

## D-021 · SECURITY DEFINER functions live in `public`, guarded by is_owner()
Spec §22.3 prefers a non-exposed schema, but PostgREST/`supabase.rpc` only
exposes `public`. So the activation function is in `public` with execute revoked
from `anon`, granted to `authenticated`, and an internal `is_owner()` guard. It
MUST be called with the owner's JWT (the request-scoped server client), not the
service role (which has no `auth.uid()` and would fail the guard); SECURITY
DEFINER lets it bypass RLS for the inserts.

## D-020 · Phase 3: assignment writes, import framework, bulk temp PINs
Assignment invariants (one active per rider/motorcycle) are enforced by DB
partial-unique indexes; the assign/release/transfer actions do ordered close→open
writes so those indexes are never violated (a SECURITY DEFINER
`private.transfer_motorcycle` for full atomicity is a tracked follow-up, §22.3).
The import wizard is a small registry (`lib/imports/definitions`): each type owns
template columns, a normalizing zod row schema, and a duplicate field. Validation
+ in-batch dedupe are pure/tested; DB dedupe + persistence live in the actions.
Dry-run persists an `import_batches` row + the original file + `import_rows`
without touching live tables; commit re-validates from stored raw and inserts.
Bulk-imported and manually-created riders each get a per-row **temporary PIN**
(mustChangePin); the owner gets a one-time downloadable PIN list. Phase 3 needed
no new migrations — all tables already exist from Phase 1. Owner UI is English;
rider screens stay Swahili-first.

## D-019 · Owner review pipeline: status machine, deliberate reveal, convert
Application review transitions are governed by a pure, unit-tested state machine
(`lib/applications/status`) so illegal jumps (e.g. submitted→approved) are
impossible. NIDA/licence stay ciphertext in list/detail and are only decrypted by
an explicit **Reveal** action that is audited (`application.secrets_revealed`,
§25.1). Documents open via 60-second signed URLs (§24). **Convert-to-rider**
(§8.6) creates the auth user with a server-generated one-time temp PIN
(mustChangePin), copies address + encrypted PII to `rider_private_data`, links
`converted_rider_id`, and audits — the temp PIN is shown to the owner exactly
once. Rider number `NGR-R-0001` is allocated by count (race-tolerant; unique
constraint guards). Owner UI is English (owner is a single known user); rider
screens remain Swahili-first.

## D-018 · Bilingual form: validation messages are i18n keys, not strings
The application form is fully translated (`apply` namespace, sw + en). To keep
validation localized too, the shared zod schema now emits stable message KEYS
(`phone`, `nida`, `age`, …) instead of hardcoded Swahili; the form maps them via
`apply.errors.*` with a generic fallback for un-keyed built-ins. Language is
chosen with a cookie-based `LanguageSwitcher` (no locale in the URL — keeps rider
links clean), present on apply/landing/login. Supersedes D-015's "Swahili-inline"
note. Verified both languages render server-side.

## D-017 · Submission hardening: magic-byte scan + generic durable rate limiter
Uploaded files are re-checked server-side against their real leading bytes
(`lib/applications/file-signature`) so a spoofed MIME type/extension cannot get a
file stored (§8.6, §24). Public submission is throttled by a generic durable
limiter (`lib/security/rate-limit` + `rate_limit_events`, migration 0012) with
named policies (5 application submits/hour per IP); the window math is pure and
unit tested. The limiter fails open on DB read errors so a transient issue never
blocks a legitimate applicant.

## D-016 · Application submission endpoint is DB-ready, not yet live
`/api/applications` fully validates, encrypts PII, inserts the application +
guarantors, and uploads documents via the service-role client — but it only runs
once Supabase creds are configured. The per-year reference sequence is computed
by counting applications in the year (race-tolerant; the unique `reference`
constraint + a 3-try retry protect against collisions). Submission **rate
limiting** and a deep file **magic-byte scan** are tracked follow-ups (the
endpoint is the wire-up point when creds land).

## D-015 · Application form: Swahili-inline strings + react-hook-form
The 9-step wizard uses `react-hook-form` + `@hookform/resolvers/zod` (the
spec-recommended stack for complex forms, §1.3) with per-step `trigger()`
validation and sessionStorage draft autosave (§8.6). Strings are inline Swahili
(the form is Swahili-first, §6.2); an English i18n pass is a follow-up. zod v4
works with resolvers v3.10 for our schemas.

## D-014 · NIDA/licence encrypted with AES-256-GCM; duplicate detection by phone
Sensitive identifiers are stored as versioned AES-256-GCM ciphertext
(`v1.<iv>.<tag>.<ct>`, `lib/security/crypto`, key = `PII_ENCRYPTION_KEY`).
Because a random IV makes ciphertext non-searchable, duplicate detection
currently keys on the **plaintext phone** (never silently blocks — flags for the
owner, §8.6). A deterministic **blind index** (HMAC) column for NIDA/licence
equality search is a tracked follow-up before Phase 3 conversion.

## D-013 · `.env.local` placeholders committed? No
`.env.local` holds dummy values so `npm run build`/tests run without real
secrets. It is gitignored and never committed. Only `.env.example` (no secrets)
is committed.

## D-012 · RLS tests are opt-in and skip without a database
`tests/integration/rls/isolation.test.ts` requires a live Supabase. It runs only
when `RLS_TEST_ENABLED=1` and real (non-localhost-dummy) env is present;
otherwise it skips so `npm run test` stays green in CI without a database. This
build machine has no Docker, so `supabase start` cannot run locally — the suite
is authored and ready to execute the moment credentials/DB are supplied.

## D-011 · `server-only` guard vs. Node test/seed execution
Privileged modules (`admin.ts`, `pin-derive.ts`, `provision.ts`, `rate-limit.ts`,
`session.ts`, `audit.ts`) import `server-only` to fail the build if pulled into a
client bundle. Because that package throws under plain Node, Vitest aliases it to
an empty stub, and `npm run seed` runs with `--conditions=react-server`. The
production guarantee is unchanged; only test/script execution is unblocked.

## D-010 · Supabase typing is a structural placeholder for now
**RESOLVED 2026-07-09 (go-live):** `lib/supabase/types.gen.ts` is now generated
from the live database (`supabase gen types typescript --linked`) and re-exported
as `Database`/`Json` from `lib/supabase/types.ts`; the `<Database>` generic is
back on all three client factories. Regenerate after every migration. The
hand-maintained enum unions remain the app-layer source of truth.

Original decision: `lib/supabase/types.ts` exported precise **enum unions** but
a generic structural `Database` type, because the placeholder made supabase-js
infer `never` for inserts when used as the client generic. Business-rule safety
does not depend on these types — it is enforced by DB constraints, RLS and
server validation.

## D-009 · Owner-only notes moved off the `riders` table
RLS is row-level, not column-level, and a rider may read their own `riders` row.
To honour "owner notes visible only to owner" (§9.1) without views or column
grants (which cannot distinguish owner from rider — both are the `authenticated`
role), `owner_notes` lives in the owner-only `rider_private_data` table. A
rider's own row therefore contains no owner-only fields.

## D-008 · Rider phone sign-in uses phone + server-derived password
Per §7.2 we call `signInWithPassword({ phone, password })`. Rider auth users are
created via the Admin API with `phone_confirm: true`, so **no SMS/OTP** is
required and the SMS provider stays disabled. The password is the keyed HMAC
`HMAC_SHA256(AUTH_PIN_PEPPER, canonicalPhone + ':' + pin)`; the raw PIN never
leaves the server and is never stored.

## D-007 · Canonical phone stored with leading `+` on `riders.phone`
Both login and change-PIN derive the password from `riders.phone` (or the
normalized input), guaranteeing the exact same canonical string feeds Supabase
and the HMAC. Constraint: `^\+255[67][0-9]{8}$`.

## D-006 · Lockout persists the full 30 minutes
The lockout detector finds any run of 5 failures spanning ≤15 min and locks for
30 min from the most recent failure in that run (not merely "5 failures in the
last 15 min", which would unlock after ~15 min). The DB lookback is 45 min
(30 + 15) so an active lock is always observable. See `lib/auth/lockout.ts`.

## D-005 · Rate limiting is DB-backed, keyed by phone AND IP
Attempts are recorded in `login_attempts` (never the PIN) and evaluated per
phone and per IP so one IP cannot brute-force across many phones. At <100 riders
the small read/insert race is acceptable; a SECURITY DEFINER atomic variant can
replace it later if needed.

## D-004 · Owner login is a server route too
Although the owner uses Supabase email/password, login goes through
`/api/auth/owner-login` for a uniform rate-limit + audit path and to verify
`role = 'owner'` before granting the owner area.

## D-003 · Money stored as integer TZS
TZS has no routinely used minor unit; amounts are integer shillings. No floats
for money anywhere (`lib/money`, `amount > 0` CHECKs).

## D-002 · Next.js 16 `proxy.ts` replaces `middleware.ts`
Session refresh + coarse `/rider` `/owner` gating live in the root `proxy.ts`
(`proxy()` / `proxyConfig`). RLS remains the decisive authorization boundary; the
proxy is convenience only.

## D-001 · Foundational tables created for all phases now
Phase 1 creates every table in spec §22.1 (38 tables) with full RLS, even for
later-phase features, so the RLS matrix is complete and later phases add
functions/columns via new migrations rather than reworking the schema.
