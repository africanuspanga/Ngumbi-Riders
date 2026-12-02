/*
 * Apply a payment-frequency change from the command line (D-055, D-057).
 *
 * This is the SAME change `rescheduleContract` performs in the app — the same
 * pure planner (`planReschedule`), the same database function
 * (`reschedule_contract_obligations`, 0041) with every guard it carries — for
 * the case the app cannot serve: repairing a LIVE contract before the fix that
 * offers it has been deployed (D-029: no owner session in a shell).
 *
 * Written for JACOB (NGR-C-0003) and CHARLES (NGR-C-0005), 2026-12-02: both
 * were switched daily → monthly with the 0039 rule, which left the unpaid days
 * between their last payment and the switch behind as 10,000 "days" next to
 * the new 300,000 months. Folding those days in, with the first month on
 * 01/12, leaves each owing one month today — the money owed is unchanged.
 *
 * Prints the full plan and writes NOTHING without `--apply`.
 *
 *   npx tsx scripts/reschedule-contract.ts --contract NGR-C-0003 \
 *     --frequency monthly --due-day 1 --daily-rate 10000 \
 *     --include-arrears --first-date 2026-12-01 --reason "..." [--apply]
 */
import { loadEnv } from './load-env';

loadEnv();

const { createAdminClient } = await import('../lib/supabase/admin');
const { planReschedule } = await import('../lib/contracts/reschedule');
const { instalmentFromDailyRate } = await import('../lib/contracts/pricing');
const { localDateString } = await import('../lib/dates/tz');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}
const has = (name: string) => process.argv.includes(`--${name}`);

const contractRef = arg('contract');
const frequency = arg('frequency') as 'daily' | 'selected_weekdays' | 'weekly' | 'monthly' | undefined;
const dueDay = arg('due-day') ? Number(arg('due-day')) : null;
const weekdays = (arg('weekdays') ?? '')
  .split(',')
  .filter(Boolean)
  .map(Number);
const dailyRate = Number(arg('daily-rate'));
const includeArrears = has('include-arrears');
const firstDate = arg('first-date') ?? null;
const reason = arg('reason') ?? '';
const apply = has('apply');

if (
  !contractRef ||
  !frequency ||
  !Number.isInteger(dailyRate) ||
  dailyRate <= 0 ||
  reason.trim().length < 10
) {
  console.error(
    'usage: --contract <NGR-C-xxxx|id> --frequency <daily|weekly|monthly|selected_weekdays> ' +
      '[--due-day N] [--weekdays 1,3] --daily-rate <int> [--include-arrears [--first-date YYYY-MM-DD]] ' +
      '--reason "<why>" [--apply]',
  );
  process.exit(1);
}
if (firstDate && !includeArrears) {
  console.error('--first-date is only accepted with --include-arrears');
  process.exit(1);
}

const admin = createAdminClient();

const byNumber = /^NGR-C-/i.test(contractRef);
const { data: c, error: readErr } = await admin
  .from('contracts')
  .select(
    'id, contract_number, rider_id, status, locked_at, end_date, schedule_type, selected_weekdays, due_day_of_month, installment_amount, daily_rate, payment_deadline_time',
  )
  .eq(byNumber ? 'contract_number' : 'id', contractRef)
  .maybeSingle();
if (readErr) throw new Error(`read failed: ${readErr.message}`);
if (!c) throw new Error('contract not found');
if (c.locked_at) throw new Error('contract is locked');
if (c.status !== 'active' && c.status !== 'paused') throw new Error(`status is ${c.status}`);

const instalment = instalmentFromDailyRate(dailyRate, frequency);
if (!instalment) throw new Error('that daily rate does not produce an instalment');

// The whole calendar, not the first PostgREST page (D-033).
const obligations: { id: string; due_date: string; amount_due: number; status: string; kind: string }[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin
    .from('payment_obligations')
    .select('id, due_date, amount_due, status, kind')
    .eq('contract_id', c.id)
    .order('due_date', { ascending: true })
    .range(from, from + 999);
  if (error) throw new Error(`obligations read failed: ${error.message}`);
  obligations.push(...(data ?? []));
  if ((data ?? []).length < 1000) break;
}

const today = localDateString();
const cadenceWeekdays = frequency === 'weekly' || frequency === 'selected_weekdays' ? weekdays : [];
const dueDayOfMonth = frequency === 'monthly' ? (dueDay ?? 1) : null;

const plan = planReschedule({
  obligations: obligations.map((o) => ({
    id: o.id,
    dueDate: o.due_date,
    amountDue: o.amount_due,
    status: o.status,
    kind: o.kind,
  })),
  today,
  cadence: { scheduleType: frequency, selectedWeekdays: cadenceWeekdays, dueDayOfMonth },
  instalment,
  deadlineTime: String(c.payment_deadline_time).slice(0, 5),
  includeArrears,
  firstDate,
});

const keptDates = new Map(obligations.map((o) => [o.id, o.due_date]));
console.log(
  JSON.stringify(
    {
      contract: c.contract_number,
      today,
      from: { cadence: c.schedule_type, instalment: c.installment_amount, endDate: c.end_date },
      to: { cadence: frequency, dueDayOfMonth, weekdays: cadenceWeekdays, instalment, endDate: plan.endDate },
      includeArrears,
      scope: {
        days: plan.scopeCount,
        total: plan.scopeTotal,
        arrearsFolded: plan.arrearsCount,
        arrearsTotal: plan.arrearsTotal,
      },
      instalments: {
        count: plan.instalmentCount,
        each: plan.instalment,
        last: plan.lastAmount,
        first: plan.firstDate,
        lastDate: plan.lastDate,
        kept: plan.updates.map((u) => `${keptDates.get(u.id)} → ${u.amount}`),
        inserted: plan.inserts.map((i) => `${i.dueDate} → ${i.amount}`),
        cancelled: plan.cancelIds.length,
      },
      owedTodayAfter: plan.dueNowAfter,
      willWrite: apply,
    },
    null,
    2,
  ),
);

if (!apply) {
  console.log('\nDRY RUN — nothing was written. Re-run with --apply to commit.');
  process.exit(0);
}

// The change is the owner's decision; record it as theirs.
const { data: owner, error: ownerErr } = await admin
  .from('profiles')
  .select('id')
  .eq('role', 'owner')
  .limit(1)
  .maybeSingle();
if (ownerErr || !owner) throw new Error('could not find the owner profile');

const { data: result, error: rpcErr } = await admin.rpc('reschedule_contract_obligations', {
  p_contract_id: c.id,
  p_schedule_type: frequency,
  p_selected_weekdays: cadenceWeekdays,
  p_due_day_of_month: dueDayOfMonth as number,
  p_installment_amount: instalment,
  p_daily_rate: dailyRate,
  p_cancel_ids: plan.cancelIds,
  p_updates: plan.updates,
  p_inserts: plan.inserts.map((i) => ({
    due_date: i.dueDate,
    due_at: i.dueAt,
    local_due_time: i.localDueTime,
    amount: i.amount,
  })),
  p_end_date: plan.endDate,
  p_actor: owner.id,
  p_include_arrears: includeArrears,
  p_first_date: firstDate ?? undefined,
});
if (rpcErr) throw new Error(`reschedule failed (nothing written): ${rpcErr.message}`);

const { error: auditErr } = await admin.from('audit_logs').insert({
  actor_id: owner.id,
  actor_role: 'owner',
  action: 'contract.rescheduled',
  entity_type: 'contract',
  entity_id: c.id,
  metadata: {
    reason,
    via: 'scripts/reschedule-contract.ts',
    from: {
      scheduleType: c.schedule_type,
      selectedWeekdays: c.selected_weekdays,
      dueDayOfMonth: c.due_day_of_month,
      instalment: c.installment_amount,
      endDate: c.end_date,
    },
    to: {
      scheduleType: frequency,
      selectedWeekdays: cadenceWeekdays,
      dueDayOfMonth,
      instalment,
      endDate: plan.endDate,
    },
    dailyRate,
    daysRecut: plan.scopeCount,
    totalConserved: plan.scopeTotal,
    instalments: plan.instalmentCount,
    lastAmount: plan.lastAmount,
    includeArrears,
    arrearsFolded: plan.arrearsCount,
    arrearsFoldedTotal: plan.arrearsTotal,
    firstDate: plan.firstDate,
    dueNowAfter: plan.dueNowAfter,
  },
});
if (auditErr) throw new Error(`audit write failed: ${auditErr.message}`);

console.log(JSON.stringify({ applied: true, result, endDate: plan.endDate }, null, 2));
