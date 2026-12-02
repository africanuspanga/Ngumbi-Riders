# SESSION HANDOVER — pick up here

> **Read this first, then `CLAUDE.md`.** This is the "where we are / what to do
> next" note written at the end of the **2026-07-17** session so a fresh session
> (with no chat memory) can continue safely. The product source of truth is
> still `Docs/NGUMBI_RIDERS_BUILD_SPEC.md`; the deep orientation guide is
> `Docs/HANDOVER.md`. This file tracks the live execution state.

Everything below is **committed on `main`** and the working tree is clean.
DB migrations `0019`–`0025` are **applied to the live database** and recorded
in `supabase_migrations.schema_migrations`.

> **2026-12-02 — BUILD #8 (migrations `0041` + `0042`, APPLIED LIVE).**
> JACOB/CHARLES monthly balances fixed (reschedule folds unpaid days into the
> new plan, D-057); GEAFA watermark on the Swahili agreement; the **business
> report** (`/owner/business`, dashboard card, XLSX export; cashbook, funds,
> budgets, month close — D-058). **Next for the owner:** enter opening bank /
> wallet / cash balances on the Cashbook tab, set monthly budgets, add
> purchase cost/date per motorcycle on the Fleet tab, and sign off November.

> **2026-09-05 — CLIENT-FEEDBACK BUILD #2 (migrations `0026`+`0027`, APPLIED
> LIVE).** Nine client-reported items shipped in one pass; code committed and
> verified (376 unit tests, typecheck, lint, `npm run build`), migrations
> applied to the live DB and recorded in `schema_migrations`, and
> `lib/supabase/types.gen.ts` regenerated from the live schema.
> **`0027` closes a pre-existing hole found while verifying `0026`: every
> `authenticated` user — every RIDER — held TRUNCATE on `payments`,
> `payment_obligations`, `payment_allocations`, `receipts` and `audit_logs`.**
> 0016 revoked INSERT/UPDATE/DELETE but not TRUNCATE, which ignores RLS
> entirely. Now revoked on all money/audit/signed tables.
> **▶ Deploy to Vercel is the remaining step.**
>
> What shipped: **(1)** live date/time top-right of the dashboard + a two-colour
> stacked bar (green = owed now, red = remaining to finish);
> **(2)** per-rider payment history showing method AND who received cash;
> **(3)** bank-style statements with a running balance (owner / accountant /
> rider) + CSV/XLSX export;
> **(4)** the payments area is now a rider DIRECTORY, not one long list;
> **(5)** accountant cash entries become REQUESTS the Director confirms, edits
> or rejects — the rider is notified (in-app now, SMS when Mobishastra creds
> land) only on confirmation;
> **(6)** stuck `pending` payments now expire instead of locking a rider out of
> paying (the reported month-long lockout);
> **(7)** expected completion date computed from the payments actually made,
> shown as "Monday, 25 June 2030";
> **(8)** phone loans (principal + 50%, ≤3 months, collected before the lease
> starts; the application now asks "motorcycle only, or motorcycle + phone?");
> **(9)** contract editing, reactivation of a terminated contract, weekly =
> daily × 7 / monthly = daily × 30, and custom-weekday terms that extend until
> every payment day has fallen. See D-035.

> **2026-07-29 — CLIENT-FEEDBACK BUILD (migrations `0024`+`0025`, applied
> live; D-034).** Nine client-requested changes shipped in one pass:
> **(1)** bulk payment-plan generator (start+end+amount+frequency → whole
> schedule, rows individually excludable/re-datable/re-priceable, stored as
> `contracts.payment_plan` and replayed at activation);
> **(2)** rider directory with search / 8 sorts / 7+ filters / card+table views
> (preference in a cookie, read server-side);
> **(3)** full rider profile + private-bucket profile pictures, one shape for
> owner / accountant / rider;
> **(4)** the **accountant role** — permission matrix, `requirePermission()`
> everywhere, RLS via `is_accountant()`/`is_staff()`, owner-managed at
> `/owner/staff`, area at `/accountant/*`;
> **(5)** DD/MM/YYYY everywhere via `lib/dates/format.ts`;
> **(6)** all **31** Tanzania regions (the 5 Zanzibar ones were missing
> entirely) + 11 absent districts;
> **(7)** motorcycle → rider location inheritance with a `location_source`
> provenance flag (the real bug: `ManualRiderForm` never had dropdowns);
> **(8)** automatic contract completion (nightly job + DERIVED
> "Contract Ended — Outstanding Balance"); backfill closed Daud's `NGR-C-0011`;
> **(9)** flexible durations (years/months/weeks/days or an exact end date).
>
> Verified: **308 unit tests**, typecheck, lint, `npm run build`, a **31/31
> live RBAC probe**, and a **rollback-only money dry run** proving per-row plan
> amounts reach `payment_obligations`. Transferable lessons in
> `Docs/SAAS_PLAN.md` §18.

> **2026-07-18 — PRODUCTION-READINESS REVIEW DONE (commit `cd9341b`).** A
> 9-lens full-codebase audit fixed 30+ bugs. Highlights: the obligation-status
> cron was silently transitioning NOTHING (PostgREST 1000-row cap + oversized
> `.in()` updates + swallowed errors — statuses now backfilled live: 1,160
> overdue / 9 due); disabled riders could still log in (now gated at
> login/layout/money-path + auth ban, and the 4 demo/test riders with public
> PINs were DELETED from the live DB, audited); owner KPIs/reports/daily
> summary were computed from capped row subsets (all paginated via the new
> `lib/supabase/fetch-all.ts`); `proxy.ts` matcher was silently ignored
> (`proxyConfig`→`config`); contract deletion could cascade-erase an
> obligation calendar (0023: revoke + FK RESTRICT + signed-doc immutability
> trigger + schedule-shape checks); monthly riders' pay presets were
> day-denominated ("Lipa siku 7" = 7 months — now cadence-aware); the
> motorcycle import wizard still used the pre-0021 shape (rewritten);
> + ~20 more (see D-033 and `SAAS_PLAN.md` §17). Verified: 215 unit tests,
> build ✅. **The live site still runs the OLD build — deploy to Vercel is the
> top remaining action.**

---

## 0. The one thing you must know

The user (Africanus, africanuspanga@gmail.com) is fixing/extending a **LIVE**
single-business fleet-payment app (Ng'umbi Riders, www.ngumbi.co.tz). Treat all
money paths as production. **Commit convention: author is Africanus ONLY — never
add a `Co-Authored-By: Claude` trailer** (see memory `no-claude-commit-coauthor`).
Commit each finished, tested chunk. Live money mutations are gated by a safety
classifier and require explicit user go-ahead — do not hand-edit payments.

---

## 1. What was fixed/built on 2026-07-17 (7 commits)

1. **CRITICAL: settlement had never worked.** `record_completed_payment` (behind
   every Snippe webhook, status-poll, reconcile cron AND cash payment) threw on
   every call → **0 payments ever settled, 0 receipts ever generated** since
   go-live. Two DB bugs: a `CASE`→enum cast (no implicit text→`obligation_status`
   cast) and `gen_random_bytes` unreachable (pgcrypto lives in the `extensions`
   schema, off the function's `search_path`). Fixed in **migration `0019`**
   (cast branches to `::public.obligation_status`, qualify
   `extensions.gen_random_bytes`). This was the root cause of BOTH "Snippe paid
   but owner dashboard didn't update" (#1) AND the broken cash page (#12).
   Verified by a rollback dry-run. **The fix is DB-only, so it is already live.**
2. **Rider card colours (#2)** — logic was already correct (`overdue`→red,
   `due`→orange, else green); the "always orange" was a *symptom* of settlement
   never completing. Green label clarified to "up to date".
3. **Applicant onboarding (#3/#4/#5), migration `0020`:** identity type
   (NIDA / Driving Licence / Voter ID), **driving licence never mandatory**,
   docs conditional per type; **exactly ONE guarantor** (was two) + guarantor
   confirmation SMS; region/district **dependent dropdowns** from
   `lib/geo/tanzania.ts` (server rejects a district not in the chosen region).
4. **Owner notification on new application (#6)** — in-app + optional SMS.
5. **SMS provider = Mobishastra** (`lib/mobishastra/client.ts`) wired into the
   delivery outbox (`lib/messaging/outbox.ts`). Disabled-safe until creds land.
6. **Motorcycle fields + auto code (#16/#7), migration `0021`:** registration
   number **optional** (add/correct later on the detail page);
   chassis/engine/colour/make/model mandatory (chassis+engine unique); code
   auto-generated `NGR-{REGION}-{DIST}-M-{SEQ4}` (e.g. `NGR-DSM-KIN-M-0001`),
   `XXX` fallback, per-region-district sequence. Code is now the primary id.

Verification at handover: `npm run verify` → **189 unit tests pass**, typecheck
✅, lint ✅ (1 benign React-Compiler `watch()` warning), `npm run build` ✅.

---

## 2. Things the OWNER must do (not code)

1. **Deploy to Vercel — now the single most important action.** The DB fixes
   (`0019`–`0023`) are live, but ALL committed code since go-live (the 30+
   review fixes, monthly/weekly schedules, onboarding rework, SMS,
   notifications, motorcycle form) only reaches www.ngumbi.co.tz on deploy.
   Add these env vars in Vercel for SMS: `MOBISHASTRA_USER`,
   `MOBISHASTRA_PASSWORD`, `MOBISHASTRA_SENDER_ID`, `OWNER_NOTIFY_PHONE`
   (see `.env.example`).
2. **Change the owner password** (`npm run owner:password`) — the seed default
   is public in the repo. (The demo riders are already deleted.)
3. **Reconcile pilot money in-app** (owner chose to do this themselves): the
   pending mobile payment `16c05398` self-heals via the reconcile-pending cron;
   re-record JACOB's **300,000** cash on the now-fixed `/owner/payments/cash`;
   credit LEANHARD's **10,000** overpayment. A stuck pending payment can now be
   cancelled from `/owner/reconciliation` (new). Details in memory
   `settlement-never-worked-fixed-0019`.

---

## 3. Where to continue (priority order)

The user is working through the 21-item spec in their **priority order**
(spec §21). Do ONE tested chunk per pass; commit each.

- **✅ DONE #8/#13 monthly + weekly instalments (migration `0022`, applied
  live).** `schedule_type` gained `weekly` + `monthly`; `contracts` gained a
  nullable `due_day_of_month`. The obligation/settlement engine was NOT
  touched — it's schedule-agnostic, so a monthly obligation is just an
  obligation whose amount is the month's instalment and **one obligation = one
  month**, meaning the existing cash page already does "select rider → month →
  record". Weekly = one obligation/week on an owner-chosen weekday (default =
  start weekday). Monthly = exactly `duration_months` obligations on the
  owner-set due day; first payment on the first occurrence of that day within
  the lease; `31` = last day of month (see [D-032] + memory
  `monthly-instalment-due-day-decision`). Verified: `npm run verify` (204 unit
  tests, +16 schedule), `npm run build`, AND a live rollback-only settlement
  **dry-run** proving a monthly obligation settles → `paid_in_advance` +
  receipt (the DB-level money test 0019 lacked). Throwaway Management-API SQL
  helper for such dry-runs: `/tmp/ngr-sql.mjs`.
- **✅ DONE #10 accountant role + RBAC/RLS (2026-07-29, migrations 0024/0025).**
  Permission matrix in `lib/auth/roles.ts`, `requirePermission()` in every
  privileged action, RLS via `is_accountant()`/`is_staff()`, owner management at
  `/owner/staff`, accountant area at `/accountant/*`. Verified live 31/31.
  This **unblocks #11** motorcycle procurement (owner approve → accountant
  invoice → owner pays + proof → accountant receipt → contract-ready), which
  still needs a `motorcycle_requests`-style concept.
- **✅ DONE #15 duration units** — years/months/weeks/days or an exact end date
  (`lib/contracts/duration.ts`). `duration_months` is now the months COMPONENT.
- **#9/#18** contract PDF storage/download + template (a sample contract PDF is
  at `/Users/admin/Downloads/09. MKATABA-JACKSON FESTO MAGOHA.pdf`).
- **#14** phone financing (repayment phases), **#15** duration units
  (months/weeks/days), **#17** PWA install polish, **#19** data import.

---

## 4. How to work on this repo (mechanics)

- **Verify before committing:** `npm run verify` (typecheck + lint + test).
  `npm run build` for UI changes.
- **No local Postgres / Docker.** DB work goes through the **Supabase Management
  API SQL endpoint** using `SUPABASE_ACCESS_TOKEN` from `.env.local` (D-029):
  `POST https://api.supabase.com/v1/projects/rdofxxxdrqnhtewwzous/database/query`
  with body `{"query":"..."}`. A throwaway helper pattern that worked well:
  a small node script reading the token from `.env.local` and POSTing the SQL
  (used this session for diagnosis, applying migrations, and SAFE rollback
  dry-runs of money functions — wrap a `PERFORM fn(...)` in a `DO $$ ... RAISE
  EXCEPTION 'dryrun' $$;` block so nothing commits).
- **Migrations:** append-only, never edit an applied one. After applying live,
  regenerate types:
  `SUPABASE_ACCESS_TOKEN=... npx supabase gen types typescript --project-id
  rdofxxxdrqnhtewwzous > lib/supabase/types.gen.ts` (0019 was DB-only; 0020/0021
  needed a type regen).
- **Secrets** are in `.env.local` (gitignored): Supabase service-role key,
  `SUPABASE_ACCESS_TOKEN` (Management API), Snippe key + webhook secret, VAPID,
  PII key, PIN pepper. Snippe status API works read-only for reconciliation.
- **RLS is the boundary; money mutates only via SECURITY DEFINER functions +
  the service-role admin client.** Migration 0016 revokes direct money writes;
  `record_completed_payment` is the settlement entry point.

---

## 5. File map for what was touched this session

```
supabase/migrations/0019_fix_settlement_enum_cast.sql        # settlement fix
supabase/migrations/0020_identity_type_and_single_guarantor.sql
supabase/migrations/0021_motorcycle_fields_and_codes.sql
lib/geo/tanzania.ts                # 26 regions/districts + stable codes (#5/#7)
lib/mobishastra/client.ts          # SMS adapter (GET sendurlcomma.aspx)
lib/messaging/outbox.ts            # SMS branch + enqueueSms
lib/validation/application.ts      # identity type, 1 guarantor, region/district
app/(public)/apply/ApplicationForm.tsx   # reworked wizard (8 steps)
app/api/applications/route.ts      # identity storage, guarantor SMS, owner notify
lib/motorcycles/{code,validation,actions,queries}.ts     # #16/#7
app/owner/motorcycles/**           # form, list, detail, RegistrationForm
messages/sw.json · messages/en.json      # apply namespace (sw/en at parity)
tests/unit/{tanzania-geo,mobishastra,application-onboarding,motorcycle-code}.test.ts
```

Persistent context lives in the memory files (loaded each session via
`MEMORY.md`): `settlement-never-worked-fixed-0019`,
`monthly-instalment-due-day-decision`, `ngumbi-production-site-live`,
`no-claude-commit-coauthor`, `permission-policy-dependency-upgrades`.
