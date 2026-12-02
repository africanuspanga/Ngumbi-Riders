import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { serverEnv, clientEnv } from '@/lib/env';
import { fetchAllPages, chunkIds } from '@/lib/supabase/fetch-all';
import { localDateString } from '@/lib/dates/tz';
import { shouldAutoComplete } from '@/lib/contracts/status';
import { computeObligationTransitions, type TransitionObligation } from '@/lib/obligations/transitions';
import { notifyRider, notifyOwner, createNotification } from '@/lib/notifications/service';
import { planLateReminders, ownerWarningDigest, type LateRiderInput } from '@/lib/reminders/late-payment';
import { enqueueSms, isMobishastraConfigured, processOutbox } from '@/lib/messaging/outbox';
import { getPaymentStatus } from '@/lib/snippe/client';
import { settlePaymentCompleted, markPaymentFailed, expireStalePayment } from '@/lib/payments/settle';
import { recomputeRiskForRider } from '@/lib/risk/recompute';
import { planPostponements } from '@/lib/loans/lease-pause';
import { postponePausedDays } from '@/lib/contracts/pause';
import { sweepCompletedPhoneLoans } from '@/lib/loans/settle';
import { computeOwnerKpis, type KpiObligation } from '@/lib/dashboard/kpis';
import { composeDailySummaryHtml } from '@/lib/resend/summary';
import { sendEmail } from '@/lib/resend/client';

/*
 * Scheduled-job task bodies (spec §27), shared by the per-job cron routes and
 * the single daily dispatcher (/api/cron/daily — Vercel Hobby allows only
 * daily cron invocations). Every task is idempotent and returns the counts
 * that runJob() records in system_job_runs.
 */
export type CronTask = () => Promise<Record<string, number>>;

/** Deadline processor (spec §11.4): scheduled→due and unpaid→overdue. */
export const obligationStatusTask: CronTask = async () => {
  const admin = createAdminClient();
  const today = localDateString();
  const nowMs = Date.now();

  // Transitions only ever touch obligations whose due date has arrived —
  // without the due_date filter this query pulls the ENTIRE future calendar.
  // Paginated with a stable order: PostgREST's server-side row cap (1000)
  // silently truncates ANY single select regardless of .limit(), which is how
  // this job "succeeded" nightly while transitioning nothing (D-033).
  const rows = await fetchAllPages<{
    id: string;
    contract_id: string;
    rider_id: string;
    due_date: string;
    due_at: string;
    status: string;
  }>(
    (from, to) =>
      admin
        .from('payment_obligations')
        .select('id, contract_id, rider_id, due_date, due_at, status')
        .in('status', ['scheduled', 'due'])
        .lte('due_date', today)
        .order('due_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    { label: 'obligation-status select' },
  );

  // A PAUSED contract's days never fall due (D-055): contractPauseTask runs
  // first and moves them, and this keeps any day it could not move (a payment
  // in flight, say) from being announced to the rider as a debt tonight.
  const { data: pausedRows, error: pausedErr } = await admin
    .from('contracts')
    .select('id')
    .eq('status', 'paused');
  if (pausedErr) throw new Error(`paused contracts read failed: ${pausedErr.message}`);
  const paused = new Set(((pausedRows ?? []) as { id: string }[]).map((c) => c.id));

  const obligations: TransitionObligation[] = rows
    .filter((o) => !paused.has(o.contract_id))
    .map((o) => ({
    id: o.id,
    dueDate: o.due_date,
    dueAtUtcMs: Date.parse(o.due_at),
    status: o.status,
  }));
  const { toDue: toDueCandidates, toOverdue: toOverdueCandidates } =
    computeObligationTransitions(obligations, nowMs, today);
  const byId = new Map(rows.map((o) => [o.id, o]));

  // Status predicates guard against the select→update race: a payment can
  // settle an obligation between our read and this write, and a blanket
  // update would flip a PAID obligation back to due/overdue. Updates are
  // CHUNKED (an .in() with ~1000 ids builds a querystring upstream proxies
  // reject outright) and every chunk's error THROWS — a failed update must
  // fail the run, never read as "0 rows updated".
  const toDue: string[] = [];
  const toOverdue: string[] = [];
  for (const ids of chunkIds(toDueCandidates)) {
    const { data: updated, error } = await admin
      .from('payment_obligations')
      .update({ status: 'due' })
      .in('id', ids)
      .eq('status', 'scheduled')
      .select('id');
    if (error) throw new Error(`toDue update failed: ${error.message}`);
    for (const o of (updated ?? []) as { id: string }[]) toDue.push(o.id);
  }
  for (const ids of chunkIds(toOverdueCandidates)) {
    const { data: updated, error } = await admin
      .from('payment_obligations')
      .update({ status: 'overdue' })
      .in('id', ids)
      .in('status', ['scheduled', 'due'])
      .select('id');
    if (error) throw new Error(`toOverdue update failed: ${error.message}`);
    for (const o of (updated ?? []) as { id: string }[]) toOverdue.push(o.id);
  }

  // Rider reminders (deduped so repeated runs don't spam). Best-effort: the
  // status flips above are already committed, so a notify failure mid-loop
  // must not abort the job — the remaining riders would never be notified
  // (re-runs re-select zero updated rows). Only RECENT transitions notify:
  // backdated contracts can flip months of history in one run (the pilot's
  // backlog was ~1,150 rows) and a notification per ancient obligation would
  // bury every rider's inbox — old rows flip silently.
  const recentCutoff = localDateString(new Date(nowMs - 2 * 86_400_000));
  const isRecent = (id: string) => (byId.get(id)?.due_date ?? '') >= recentCutoff;
  let notifyErrors = 0;
  for (const id of toDue.filter(isRecent)) {
    try {
      await notifyRider(byId.get(id)!.rider_id, {
        type: 'payment_due',
        title: 'Malipo ya leo',
        body: 'Kumbuka kulipa malipo ya leo kabla ya muda.',
        deepLink: '/rider/pay',
        dedupeKey: `payment_due:${id}`,
      });
    } catch {
      notifyErrors++;
    }
  }
  for (const id of toOverdue.filter(isRecent)) {
    try {
      await notifyRider(byId.get(id)!.rider_id, {
        type: 'payment_overdue',
        title: 'Una deni',
        body: 'Malipo yako yamechelewa. Tafadhali lipa haraka.',
        deepLink: '/rider/pay',
        dedupeKey: `payment_overdue:${id}:${today}`,
      });
    } catch {
      notifyErrors++;
    }
  }

  // Owner overdue digest (once per day).
  if (toOverdue.length > 0) {
    await notifyOwner({
      type: 'owner_overdue_digest',
      title: 'Waendeshaji wenye madeni',
      body: `${toOverdue.length} obligation(s) became overdue today.`,
      deepLink: '/owner',
      dedupeKey: `owner_overdue_digest:${today}`,
    });
  }

  return { due: toDue.length, overdue: toOverdue.length, notifyErrors };
};

/**
 * Automatic contract completion (build spec #8). A lease whose term has ended
 * must stop reading as "Active" without the owner touching it — the client
 * reported Daud's finished contract still showing as running.
 *
 * Server-side by design: this runs nightly whether or not anyone opens a page.
 * The UI additionally DERIVES the ended state (lib/contracts/status.ts), so a
 * contract reads correctly even between the end date and this job's next run.
 *
 * Only `active` contracts are touched. Paused ones are excluded: the owner
 * suspended them deliberately and must decide how they end. Money is never
 * touched — a contract that ends with unpaid obligations keeps them, and is
 * shown as "Contract Ended — Outstanding Balance" rather than settled.
 */
export const contractCompletionTask: CronTask = async () => {
  const admin = createAdminClient();
  const today = localDateString();

  let due = await fetchAllPages<{ id: string; rider_id: string; contract_number: string; end_date: string }>(
    (from, to) =>
      admin
        .from('contracts')
        .select('id, rider_id, contract_number, end_date')
        .eq('status', 'active')
        .not('end_date', 'is', null)
        .lt('end_date', today)
        .order('end_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    { label: 'contract-completion select' },
  );
  if (due.length === 0) {
    return { completed: 0, endedOwing: 0, notifyErrors: 0, awaitingReview: 0 };
  }

  /*
   * STAND DOWN where a completion request is open (client feedback #6).
   *
   * "When a rider finishes a contract, the rider should not be marked complete
   *  automatically without review." A contract whose end date has passed AND
   *  which has a live end-of-contract request belongs to that chain, not to
   *  this job: flipping it to 'completed' here would race the Director's
   *  sign-off and, worse, make the contract look finished before anybody had
   *  approved it or the motorcycle had changed hands.
   *
   * The automatic sweep still runs for every OTHER contract, which is the case
   * it was built for in 0025: a term that simply ran out with nothing to hand
   * over. Those still show "Contract Ended — Outstanding Balance" when money is
   * owed, because that status is derived from the ledger, not stored.
   */
  const underReview = new Set<string>();
  for (const ids of chunkIds(due.map((c) => c.id))) {
    const { data, error } = await admin
      .from('contract_completion_requests')
      .select('contract_id')
      .in('contract_id', ids)
      .not('status', 'in', '(completed,rejected)');
    // A failed read must not read as "no requests open" — that would let this
    // job complete exactly the contracts it is supposed to leave alone.
    if (error) throw new Error(`contract-completion review check failed: ${error.message}`);
    for (const r of (data ?? []) as { contract_id: string }[]) underReview.add(r.contract_id);
  }

  const awaitingReview = underReview.size;
  due = due.filter((c) => !underReview.has(c.id));
  if (due.length === 0) return { completed: 0, endedOwing: 0, notifyErrors: 0, awaitingReview };

  // Which of them still owe money, and how much? Chunked: an .in() with
  // hundreds of ids builds a querystring upstream proxies reject (D-033).
  const owedBy = new Map<string, { count: number; value: number }>();
  for (const ids of chunkIds(due.map((c) => c.id))) {
    const rows = await fetchAllPages<{ id: string; contract_id: string; amount_due: number }>(
      (from, to) =>
        admin
          .from('payment_obligations')
          .select('id, contract_id, amount_due')
          .in('contract_id', ids)
          .in('status', ['scheduled', 'due', 'overdue'])
          .order('contract_id', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { label: 'contract-completion arrears' },
    );
    for (const r of rows) {
      const o = owedBy.get(r.contract_id) ?? { count: 0, value: 0 };
      o.count += 1;
      o.value += r.amount_due;
      owedBy.set(r.contract_id, o);
    }
  }

  /*
   * ONLY a contract with nothing left to pay is completed (client report
   * 2026-11-30). A term that ran out unpaid used to be closed here as
   * "completed" — and since the rider app only takes payments against an
   * ACTIVE contract, the rider could then no longer pay what they owed. Those
   * contracts now stay active (they read "Contract Ended — Outstanding
   * Balance", derived), keep their late-payment reminders, and are completed by
   * this same job the night after their last unpaid day is cleared.
   */
  const completable = due.filter((c) =>
    shouldAutoComplete({
      status: 'active',
      endDate: c.end_date,
      outstandingCount: owedBy.get(c.id)?.count ?? 0,
      today,
    }),
  );
  const endedOwing = due.filter((c) => (owedBy.get(c.id)?.count ?? 0) > 0);

  // Conditional on status='active' so a contract terminated between the read
  // and this write is not resurrected as merely "completed".
  const completed: string[] = [];
  for (const ids of chunkIds(completable.map((c) => c.id))) {
    const { data: updated, error } = await admin
      .from('contracts')
      .update({ status: 'completed' })
      .in('id', ids)
      .eq('status', 'active')
      .select('id');
    if (error) throw new Error(`contract completion update failed: ${error.message}`);
    for (const c of (updated ?? []) as { id: string }[]) completed.push(c.id);
  }

  // Best-effort notifications: the status flips are already committed, so one
  // failure must not skip the rest (the obligation-status job's lesson).
  const byId = new Map(due.map((c) => [c.id, c]));
  let notifyErrors = 0;
  for (const id of completed) {
    const c = byId.get(id)!;
    try {
      await notifyRider(c.rider_id, {
        type: 'contract_completed',
        title: 'Mkataba umekamilika',
        body: 'Hongera! Umekamilisha mkataba wako.',
        deepLink: '/rider',
        dedupeKey: `contract_completed:${id}`,
      });
    } catch {
      notifyErrors++;
    }
  }

  // Ended but still owing: told ONCE per contract (the dedupe key), not every
  // night the contract stays open.
  for (const c of endedOwing) {
    const owed = owedBy.get(c.id)!;
    try {
      await notifyRider(c.rider_id, {
        type: 'contract_ended_outstanding',
        title: 'Muda wa mkataba umeisha — bado una deni',
        body: `Muda wa mkataba wako umeisha lakini bado unadaiwa siku ${owed.count} (TZS ${owed.value.toLocaleString('en-US')}). Endelea kulipa ili kukamilisha mkataba wako.`,
        deepLink: '/rider/pay',
        dedupeKey: `contract_ended_outstanding:${c.id}`,
      });
      await notifyOwner({
        type: 'contract_ended_outstanding',
        title: `${c.contract_number}: muda umeisha, bado anadaiwa`,
        body: `${c.contract_number} reached its end date on ${c.end_date} with ${owed.count} unpaid day(s) (TZS ${owed.value.toLocaleString('en-US')}). It stays open so the rider can keep paying, and completes automatically once paid.`,
        deepLink: `/owner/contracts/${c.id}`,
        dedupeKey: `contract_ended_outstanding:${c.id}`,
      });
    } catch {
      notifyErrors++;
    }
  }

  if (completed.length > 0) {
    try {
      await notifyOwner({
        type: 'contracts_completed',
        title: 'Mikataba imekamilika',
        body: `${completed.length} contract(s) reached their end date fully paid and are now complete.`,
        deepLink: '/owner/contracts',
        dedupeKey: `contracts_completed:${today}`,
      });
    } catch {
      notifyErrors++;
    }
  }

  return {
    completed: completed.length,
    endedOwing: endedOwing.length,
    notifyErrors,
    awaitingReview,
  };
};

/** Pending Snippe reconciliation (spec §12.5): resolves missed webhooks. */
export const reconcilePendingTask: CronTask = async () => {
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - 30 * 60_000).toISOString(); // > 30 min old

  const { data, error } = await admin
    .from('payments')
    .select('id, rider_id, amount, snippe_reference, created_at')
    .eq('status', 'pending')
    .not('snippe_reference', 'is', null)
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) throw new Error(`reconcile select failed: ${error.message}`);

  let settled = 0;
  let failed = 0;
  let unresolved = 0;
  let expired = 0;

  // A payment the provider never resolves used to stay 'pending' FOREVER, and
  // the one-attempt-per-rider guard then refused every later attempt — one
  // rider was locked out of paying for a month after mistyping their number.
  // Anything older than this is dead weight and is expired locally (after the
  // provider has been asked, so a real completion is never discarded).
  const ABANDON_AFTER_MS = 6 * 60 * 60_000;

  for (const p of (data ?? []) as { id: string; rider_id: string; amount: number; snippe_reference: string; created_at: string }[]) {
    const status = await getPaymentStatus(p.snippe_reference);
    if (!status.ok) {
      unresolved++;
      continue;
    }
    if (status.data.status === 'completed') {
      // Same amount guard as the webhook path: never settle a payment whose
      // provider amount disagrees with the local row.
      if (status.data.amountValue !== p.amount) {
        unresolved++;
        continue;
      }
      const r = await settlePaymentCompleted(p.id, p.rider_id, new Date().toISOString());
      if (r.ok) settled++;
      else unresolved++;
    } else if (['failed', 'expired', 'voided'].includes(status.data.status)) {
      const mapped = status.data.status === 'failed' ? 'failed' : status.data.status === 'expired' ? 'expired' : 'cancelled';
      await markPaymentFailed(p.id, p.rider_id, mapped);
      failed++;
    } else if (Date.now() - Date.parse(p.created_at) > ABANDON_AFTER_MS) {
      // Still "pending" at the provider hours later = the payer never
      // confirmed (often a mistyped number). Free the rider and their days.
      if (await expireStalePayment(p.id)) expired++;
      else unresolved++;
    } else {
      unresolved++;
    }
  }
  return { settled, failed, unresolved, expired };
};

/** Release expired reservations / fail stale created payments (spec §12.5). */
export const reservationCleanupTask: CronTask = async () => {
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const staleCutoff = new Date(Date.now() - 60 * 60_000).toISOString();

  // First fail stale 'created' payments that never reached the provider, so
  // their reservations become releasable below.
  const { data: failed, error: failErr } = await admin
    .from('payments')
    .update({ status: 'failed' })
    .eq('status', 'created')
    .lt('created_at', staleCutoff)
    .select('id');
  if (failErr) throw new Error(`stale-created update failed: ${failErr.message}`);

  // Release expired reservations ONLY for payments in a terminal state. A
  // still-pending payment keeps its reservations: they are the record of
  // which obligations it covers, and freeing them early would let another
  // payment settle the same obligations while the first can still complete.
  const expired = await fetchAllPages<{ id: string; payments: { status: string } }>(
    (from, to) =>
      admin
        .from('payment_reservations')
        .select('id, payments!inner(status)')
        .eq('is_active', true)
        .lt('expires_at', now)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: { id: string; payments: { status: string } }[] | null;
        error: { message: string } | null;
      }>,
    { label: 'reservation-cleanup select' },
  );
  const terminal = new Set(['failed', 'expired', 'cancelled', 'completed', 'reversed']);
  const releasable = expired.filter((r) => terminal.has(r.payments.status)).map((r) => r.id);
  let released = 0;
  for (const ids of chunkIds(releasable)) {
    const { data: rel, error } = await admin
      .from('payment_reservations')
      .update({ is_active: false })
      .in('id', ids)
      .select('id');
    if (error) throw new Error(`reservation release failed: ${error.message}`);
    released += (rel ?? []).length;
  }

  return { reservationsReleased: released, paymentsFailed: (failed ?? []).length };
};

/** Message outbox delivery (spec §27). */
export const outboxTask: CronTask = async () => processOutbox();

/** Daily risk recalculation for active riders (spec §20). */
export const riskRecalcTask: CronTask = async () => {
  const admin = createAdminClient();
  const riders = await fetchAllPages<{ id: string }>(
    (from, to) =>
      admin.from('riders').select('id').eq('status', 'active').order('id', { ascending: true }).range(from, to),
    { label: 'risk-recalc riders' },
  );
  let count = 0;
  for (const r of riders) {
    await recomputeRiskForRider(r.id);
    count++;
  }
  return { riders: count };
};

/** Data-quality checks (spec §32). */
export const dataQualityTask: CronTask = async () => {
  const admin = createAdminClient();

  // Every set here is cross-referenced against the others, so ALL of them must
  // be COMPLETE — a capped/arbitrary subset produces false alerts (an
  // allocation outside the fetched window reads as "settled without
  // allocation") and hides real corruption. Paginated with stable order.
  const allocations = await fetchAllPages<{ payment_id: string; obligation_id: string; amount: number }>(
    (from, to) =>
      admin
        .from('payment_allocations')
        .select('payment_id, obligation_id, amount')
        .order('payment_id', { ascending: true })
        .order('obligation_id', { ascending: true })
        .range(from, to),
    { label: 'data-quality allocations' },
  );

  // 1. Completed payments whose allocations don't sum to the amount.
  const completed = await fetchAllPages<{ id: string; amount: number }>(
    (from, to) =>
      admin.from('payments').select('id, amount').eq('status', 'completed').order('id', { ascending: true }).range(from, to),
    { label: 'data-quality completed payments' },
  );
  const sumByPayment = new Map<string, number>();
  for (const a of allocations) sumByPayment.set(a.payment_id, (sumByPayment.get(a.payment_id) ?? 0) + a.amount);
  let allocationMismatch = 0;
  for (const p of completed) {
    if ((sumByPayment.get(p.id) ?? 0) !== p.amount) allocationMismatch++;
  }

  // 2. Active assignments whose motorcycle isn't marked assigned.
  const activeAssignments = await fetchAllPages<{ motorcycle_id: string; motorcycles: { status: string } | null }>(
    (from, to) =>
      admin
        .from('motorcycle_assignments')
        .select('motorcycle_id, motorcycles(status)')
        .eq('is_active', true)
        .order('motorcycle_id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: { motorcycle_id: string; motorcycles: { status: string } | null }[] | null;
        error: { message: string } | null;
      }>,
    { label: 'data-quality assignments' },
  );
  let orphanedAssignments = 0;
  for (const a of activeAssignments) {
    if (a.motorcycles?.status !== 'assigned') orphanedAssignments++;
  }

  // 3. Settled obligations with no allocation.
  const settled = await fetchAllPages<{ id: string }>(
    (from, to) =>
      admin
        .from('payment_obligations')
        .select('id')
        .in('status', ['paid', 'paid_in_advance'])
        .order('id', { ascending: true })
        .range(from, to),
    { label: 'data-quality settled obligations' },
  );
  const allocatedObligationIds = new Set(allocations.map((a) => a.obligation_id));
  let settledWithoutAllocation = 0;
  for (const o of settled) {
    if (!allocatedObligationIds.has(o.id)) settledWithoutAllocation++;
  }

  const counts = { allocationMismatch, orphanedAssignments, settledWithoutAllocation };
  const total = allocationMismatch + orphanedAssignments + settledWithoutAllocation;
  if (total > 0) {
    await notifyOwner({
      type: 'data_quality_alert',
      title: 'Data quality issues detected',
      body: `Mismatched allocations: ${allocationMismatch}, orphaned assignments: ${orphanedAssignments}, settled w/o allocation: ${settledWithoutAllocation}.`,
      deepLink: '/owner/system',
      dedupeKey: `data_quality:${localDateString()}`,
    });
  }
  return counts;
};

/** Daily owner summary via Resend (spec §18.1). Idempotent per date. */
export const dailySummaryTask: CronTask = async (): Promise<Record<string, number>> => {
  const admin = createAdminClient();
  // The dispatcher fires at 00:00 EAT — the day worth summarizing is the one
  // that just ENDED. Using the minute-old new day would permanently report
  // zero collections (and the idempotency row would lock that in all day).
  const summaryDate = localDateString(new Date(Date.now() - 86_400_000));
  const dayStartUtc = new Date(`${summaryDate}T00:00:00+03:00`).toISOString();
  const dayEndUtc = new Date(Date.parse(`${summaryDate}T00:00:00+03:00`) + 86_400_000).toISOString();

  // Only rows the KPI math actually uses: still-unpaid history (arrears) and
  // everything due on the summary day — NOT all paid history. Paginated: the
  // unpaid backlog alone can exceed the 1000-row PostgREST cap (it did in the
  // pilot), and a capped fetch silently skews every number in the email.
  const [obsRows, { data: pays, error: paysErr }, pendingRes, appsRes] = await Promise.all([
    fetchAllPages<{ rider_id: string; due_date: string; amount_due: number; status: string }>(
      (from, to) =>
        admin
          .from('payment_obligations')
          .select('rider_id, due_date, amount_due, status')
          .lte('due_date', summaryDate)
          .or(`status.in.(scheduled,due,overdue),due_date.eq.${summaryDate}`)
          .order('due_date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { label: 'daily-summary obligations' },
    ),
    admin.from('payments').select('amount, status, method').eq('status', 'completed').gte('completed_at', dayStartUtc).lt('completed_at', dayEndUtc),
    admin.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    admin
      .from('rider_applications')
      .select('id', { count: 'exact', head: true })
      .in('status', ['submitted', 'under_review', 'interview', 'verification']),
  ]);
  if (paysErr) throw new Error(`daily-summary payments failed: ${paysErr.message}`);

  const obligations: KpiObligation[] = obsRows.map((o) => ({
    riderId: o.rider_id,
    dueDate: o.due_date,
    amountDue: o.amount_due,
    status: o.status,
  }));
  const paymentsToday = ((pays ?? []) as { amount: number; status: string; method: string }[]).map((p) => ({
    amount: p.amount,
    status: p.status,
    method: p.method,
    completedDate: summaryDate,
  }));
  const kpis = computeOwnerKpis(obligations, paymentsToday, summaryDate);
  const cashToday = paymentsToday.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amount, 0);
  const mobileToday = paymentsToday.filter((p) => p.method === 'mobile_money').reduce((s, p) => s + p.amount, 0);

  const metrics = {
    date: summaryDate,
    expectedToday: kpis.expectedToday,
    settledToday: kpis.settledToday,
    collectedToday: kpis.collectedToday,
    cashToday,
    mobileToday,
    outstandingToday: kpis.outstandingToday,
    collectionRate: kpis.collectionRate,
    totalArrears: kpis.totalArrears,
    paidRiders: kpis.paidRiders,
    unpaidRiders: kpis.unpaidRiders,
    pendingPayments: (pendingRes as { count: number | null }).count ?? 0,
    applicationsAwaiting: (appsRes as { count: number | null }).count ?? 0,
    appUrl: clientEnv.NEXT_PUBLIC_APP_URL,
  };

  // Idempotency: insert-or-skip on the date. Any non-duplicate insert error
  // must abort — sending the email without a summary row means every retry
  // in that state would re-send it.
  const { error: insErr } = await admin
    .from('daily_summaries')
    .insert({ summary_date: summaryDate, metrics, idempotency_key: `daily:${summaryDate}` });
  if (insErr) {
    if (insErr.code !== '23505' && !/duplicate key/i.test(insErr.message)) {
      throw new Error(`summary_insert_failed: ${insErr.message}`);
    }
    const { data: existing } = await admin.from('daily_summaries').select('email_sent_at').eq('summary_date', summaryDate).maybeSingle();
    if ((existing as { email_sent_at: string | null } | null)?.email_sent_at) {
      return { emailed: 0, skipped: 1 };
    }
  }

  const to = serverEnv().OWNER_SUMMARY_EMAIL;
  if (!to) return { emailed: 0, no_recipient: 1 };
  const res = await sendEmail({ to, subject: `Ng'umbi Riders — Daily Summary ${summaryDate}`, html: composeDailySummaryHtml(metrics) });
  if (res.ok) {
    await admin.from('daily_summaries').update({ email_sent_at: new Date().toISOString() }).eq('summary_date', summaryDate);
    return { emailed: 1 };
  }
  if (res.error === 'not_configured') return { emailed: 0, not_configured: 1 };
  // The email IS this job's deliverable — a send failure must surface as a
  // failed run in system_job_runs, not a green "success" with error: 1.
  throw new Error(`summary_email_failed: ${res.error}`);
};

/*
 * PHONE-LOAN LEASE PAUSE (client feedback 2026-09-11 #13).
 *
 * "Motorcycle collections pause. Phone-loan collections start. When the phone
 *  loan is fully completed, motorcycle collections resume automatically."
 *
 * This is the pause, applied ONE DAY AT A TIME as the days actually arrive.
 *
 * Why not move the whole block of days at activation? Because the resume date
 * is not knowable then. A rider may repay early, or an instalment may be
 * waived; if 90 days had already been re-dated to the end of the calendar,
 * every one of them would have to be dragged back, and dragging money around
 * is how ledgers break. Handling one day per night means an early repayment
 * needs no unwinding at all — the pause flag clears and the next morning's day
 * is simply not postponed.
 *
 * WHAT IS NEVER TOUCHED:
 *   • arrears. Only 'scheduled' days move. A day the rider had already failed
 *     to pay stays overdue, because postponing it would forgive a real debt.
 *   • phone instalments. They are the whole point of the pause.
 *   • a day reserved by an in-flight mobile payment (the DB refuses it too).
 *
 * Ordering matters: this runs BEFORE obligation-status in the daily
 * dispatcher, so a day that is about to be postponed is never first flipped to
 * 'due' and announced to the rider as owing.
 */
export const phoneLoanLeasePauseTask: CronTask = async () => {
  const admin = createAdminClient();
  const today = localDateString();
  const counts = { pausedContracts: 0, daysPostponed: 0, failures: 0, loansCompleted: 0 };

  // Loans that finished by means other than a settlement — a waived or
  // cancelled final instalment settles nothing, so nothing in the payment path
  // fires. Swept first so a contract whose loan is already finished does not
  // have another day postponed tonight.
  counts.loansCompleted = (await sweepCompletedPhoneLoans()).length;

  const { data: pausedRows, error: pausedErr } = await admin
    .from('contracts')
    .select(
      'id, contract_number, schedule_type, selected_weekdays, payment_deadline_time, lease_paused_for_loan_id',
    )
    .not('lease_paused_for_loan_id', 'is', null)
    .eq('status', 'active');
  // Never swallow a failed read in a money path (D-033): an empty result would
  // read as "no contracts are paused" and quietly let every lease day fall due.
  if (pausedErr) throw new Error(`lease-pause contracts read failed: ${pausedErr.message}`);

  type PausedContract = {
    id: string;
    contract_number: string;
    schedule_type: string;
    selected_weekdays: number[] | null;
    payment_deadline_time: string;
    lease_paused_for_loan_id: string;
  };

  for (const contract of (pausedRows ?? []) as unknown as PausedContract[]) {
    counts.pausedContracts++;

    // Lease days that have ARRIVED and are still merely scheduled. Anything
    // later stays where it is — there is no point re-dating days the rider may
    // never reach.
    const { data: dueRows, error: dueErr } = await admin
      .from('payment_obligations')
      .select('id, due_date')
      .eq('contract_id', contract.id)
      .eq('kind', 'lease')
      .eq('status', 'scheduled')
      .lte('due_date', today)
      .order('due_date', { ascending: true });
    if (dueErr) {
      counts.failures++;
      continue;
    }
    const arriving = (dueRows ?? []) as { id: string; due_date: string }[];
    if (arriving.length === 0) continue;

    // Every date this contract already uses, so a replacement cannot collide
    // with an existing obligation (0007 allows one per contract per date).
    const existing = await fetchAllPages<{ due_date: string }>(
      (from, to) =>
        admin
          .from('payment_obligations')
          .select('due_date')
          .eq('contract_id', contract.id)
          .order('due_date', { ascending: true })
          .range(from, to),
      { label: 'lease-pause existing dates' },
    );
    const taken = new Set(existing.map((o) => o.due_date));
    const lastDate = existing.length ? existing[existing.length - 1]!.due_date : today;

    const plan = planPostponements(
      arriving.map((o) => o.id),
      lastDate,
      { scheduleType: contract.schedule_type, selectedWeekdays: contract.selected_weekdays },
      taken,
    );

    const deadline = (contract.payment_deadline_time ?? '18:00').slice(0, 5);
    for (const step of plan) {
      const { error } = await admin.rpc('postpone_lease_day_for_loan', {
        p_obligation_id: step.obligationId,
        p_loan_id: contract.lease_paused_for_loan_id,
        p_new_date: step.newDate,
        p_due_at: new Date(`${step.newDate}T${deadline}:00+03:00`).toISOString(),
        p_local_due_time: `${deadline}:00`,
      });
      if (error) {
        // Per-day best effort: one obligation that cannot move (reserved by an
        // in-flight payment, say) must not stop the rest of the fleet.
        counts.failures++;
        continue;
      }
      counts.daysPostponed++;
    }
  }

  return counts;
};

/**
 * Owner-paused contracts (client feedback 2026-10-29, D-055): every lease day
 * that arrives while a contract is paused is postponed to the end of its
 * calendar, so a paused rider's debt stops growing. Runs BEFORE the status
 * sweep for the same reason the phone-loan pause does.
 */
export const contractPauseTask: CronTask = async () => {
  const admin = createAdminClient();
  const { data, error } = await admin.from('contracts').select('id').eq('status', 'paused');
  if (error) throw new Error(`paused contracts read failed: ${error.message}`);
  const counts = { pausedContracts: 0, daysPostponed: 0, failures: 0 };
  for (const { id } of (data ?? []) as { id: string }[]) {
    counts.pausedContracts++;
    try {
      const r = await postponePausedDays(admin, id);
      counts.daysPostponed += r.postponed;
      counts.failures += r.failures;
    } catch (e) {
      console.error('[cron] contract pause failed:', id, (e as Error).message);
      counts.failures++;
    }
  }
  return counts;
};

/**
 * Late-payment SMS reminders + the owner's morning summary (client request
 * 2026-10-23). Runs at 08:00 EAT from /api/cron/morning — never from the
 * midnight dispatcher, so nobody's phone buzzes at 00:05.
 *
 * The rules (2 days → "hujalipa", 7 days → "itapelekea kuvunja mkataba", once
 * per stage per oldest unpaid day) live in lib/reminders/late-payment.ts.
 *
 * Does NOTHING until SMS is configured. Reminders are time-sensitive: queuing
 * them while the gateway is unreachable would deliver "you owe 2 days" a week
 * later to a rider who has since paid. Instead the first run after SMS goes
 * live sends what is true that morning.
 */
export const latePaymentSmsTask: CronTask = async (): Promise<Record<string, number>> => {
  if (!isMobishastraConfigured()) return { smsNotConfigured: 1 };

  const admin = createAdminClient();
  const today = localDateString();

  // Only riders who are actively leasing: an active contract and an active
  // rider. A paused contract was suspended by the owner on purpose.
  const contracts = await fetchAllPages<{ id: string; rider_id: string; schedule_type: string }>(
    (from, to) =>
      admin
        .from('contracts')
        .select('id, rider_id, schedule_type')
        .eq('status', 'active')
        .order('id', { ascending: true })
        .range(from, to),
    { label: 'late-sms contracts' },
  );
  const contractIds = contracts.map((c) => c.id);
  const cadenceByRider = new Map(contracts.map((c) => [c.rider_id, c.schedule_type]));

  const owed = new Map<string, { oldestId: string; oldestDate: string; amount: number; count: number }>();
  for (const ids of chunkIds(contractIds)) {
    const rows = await fetchAllPages<{ id: string; rider_id: string; due_date: string; amount_due: number }>(
      (from, to) =>
        admin
          .from('payment_obligations')
          .select('id, rider_id, due_date, amount_due')
          .in('contract_id', ids)
          .in('status', ['due', 'overdue'])
          .lt('due_date', today)
          .order('due_date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { label: 'late-sms obligations' },
    );
    for (const o of rows) {
      const cur = owed.get(o.rider_id);
      if (!cur) {
        owed.set(o.rider_id, { oldestId: o.id, oldestDate: o.due_date, amount: o.amount_due, count: 1 });
      } else {
        cur.amount += o.amount_due;
        cur.count += 1;
        if (o.due_date < cur.oldestDate) {
          cur.oldestDate = o.due_date;
          cur.oldestId = o.id;
        }
      }
    }
  }

  const riderIds = [...owed.keys()];
  const riders: LateRiderInput[] = [];
  for (const ids of chunkIds(riderIds)) {
    const { data, error } = await admin
      .from('riders')
      .select('id, profile_id, first_name, last_name, phone, status')
      .in('id', ids)
      .eq('status', 'active');
    if (error) throw new Error(`late-sms riders failed: ${error.message}`);
    for (const r of (data ?? []) as {
      id: string;
      profile_id: string | null;
      first_name: string;
      last_name: string;
      phone: string | null;
    }[]) {
      const o = owed.get(r.id)!;
      riders.push({
        riderId: r.id,
        profileId: r.profile_id,
        firstName: r.first_name,
        fullName: `${r.first_name} ${r.last_name}`.trim(),
        phone: r.phone,
        oldestObligationId: o.oldestId,
        oldestDueDate: o.oldestDate,
        owedAmount: o.amount,
        owedCount: o.count,
        cadence: cadenceByRider.get(r.id) ?? null,
      });
    }
  }

  const plan = planLateReminders(riders, today);
  let sent2d = 0;
  let sent7d = 0;
  let smsFailed = 0;
  let noPhone = 0;
  const warnedToday: typeof plan = [];

  for (const r of plan) {
    if (!r.phone || !r.profileId) {
      noPhone++;
      continue;
    }
    try {
      // The in-app row IS the dedupe: only a NEW row sends the SMS, so a
      // re-run of this job (or a retry) never texts a rider twice.
      const fresh = await createNotification({
        profileId: r.profileId,
        type: r.stage === 'warn_7d' ? 'contract_termination_warning' : 'payment_late',
        title: r.stage === 'warn_7d' ? 'Onyo: mkataba hatarini' : 'Hujalipa',
        body: r.text,
        deepLink: '/rider/pay',
        dedupeKey: r.dedupeKey,
      });
      if (!fresh) continue;
      const res = await enqueueSms({ recipient: r.phone, text: r.text, subject: r.stage });
      if (!res.sent) smsFailed++;
      if (r.stage === 'warn_7d') {
        sent7d++;
        warnedToday.push(r);
      } else {
        sent2d++;
      }
    } catch {
      smsFailed++;
    }
  }

  // --- the owner's morning summary: one SMS a day ------------------------
  const yesterday = localDateString(new Date(Date.now() - 86_400_000));
  const collected = await fetchAllPages<{ amount: number }>(
    (from, to) =>
      admin
        .from('payments')
        .select('amount')
        .eq('status', 'completed')
        .gte('completed_at', `${yesterday}T00:00:00+03:00`)
        .lt('completed_at', `${today}T00:00:00+03:00`)
        .order('id', { ascending: true })
        .range(from, to),
    { label: 'late-sms collections' },
  );
  const collectedTotal = collected.reduce((sum, p) => sum + p.amount, 0);
  const owing = riders.filter((r) => r.owedAmount > 0);
  const owingTotal = owing.reduce((sum, r) => sum + r.owedAmount, 0);
  const sevenPlus = plan.filter((r) => r.stage === 'warn_7d').length;
  const fmt = (n: number) => `TZS ${n.toLocaleString('en-US')}`;

  const summary =
    `Ng'umbi Riders muhtasari ${today.split('-').reverse().join('/')}: ` +
    `Makusanyo jana ${fmt(collectedTotal)} (malipo ${collected.length}). ` +
    `Wanaodaiwa ${owing.length}, jumla ${fmt(owingTotal)}. Wamechelewa siku 7+: ${sevenPlus}.`;
  const digest = ownerWarningDigest(warnedToday);
  await notifyOwner({
    type: 'owner_morning_summary',
    title: 'Muhtasari wa asubuhi',
    body: digest ? `${summary}\n${digest}` : summary,
    deepLink: '/owner',
    dedupeKey: `owner_morning_summary:${today}`,
    sms: summary,
  });
  if (digest) {
    await notifyOwner({
      type: 'late_warning_digest',
      title: 'Waendeshaji wameonywa',
      body: digest,
      deepLink: '/owner/payments',
      dedupeKey: `late_warning_digest:${today}`,
      sms: digest,
    });
  }

  return { sent2d, sent7d, smsFailed, noPhone, ridersOwing: owing.length };
};

/** Morning (08:00 EAT) tasks: anything that texts people. */
export const MORNING_TASKS: [name: string, task: CronTask][] = [
  ['late-payment-sms', latePaymentSmsTask],
];

/**
 * All tasks in daily-dispatch order (midnight EAT): flip statuses for the new
 * day first, resolve pending payments, then clean up, score risk, check data
 * quality, send the summary and flush the outbox.
 */
export const DAILY_TASKS: [name: string, task: CronTask][] = [
  // BEFORE the status sweep: a lease day that is about to be postponed for a
  // phone loan must never first be flipped to 'due' and announced to the rider
  // as money they owe tonight (client feedback #13).
  ['phone-loan-lease-pause', phoneLoanLeasePauseTask],
  ['contract-pause', contractPauseTask],
  ['obligation-status', obligationStatusTask],
  // Completion runs right after the status sweep: a lease that ended yesterday
  // should be marked complete before the dashboard and summary are computed.
  ['contract-completion', contractCompletionTask],
  ['reconcile-pending', reconcilePendingTask],
  ['reservation-cleanup', reservationCleanupTask],
  ['risk-recalc', riskRecalcTask],
  ['data-quality', dataQualityTask],
  ['daily-summary', dailySummaryTask],
  ['outbox', outboxTask],
];
