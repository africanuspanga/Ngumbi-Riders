'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { rescheduleContract } from '@/lib/contracts/actions';
import { rescheduleMath, addDays } from '@/lib/contracts/reschedule';
import { generateSchedule } from '@/lib/obligations/schedule';
import { instalmentFromDailyRate, explainInstalment } from '@/lib/contracts/pricing';
import { formatTZS } from '@/lib/money/format';
import { formatDate } from '@/lib/dates/format';
import type { ScheduleType } from '@/lib/supabase/types';

/*
 * Change how often a LIVE contract is paid — daily → weekly, daily → monthly
 * and back (client feedback 2026-10-29, D-055).
 *
 * The days still to come are re-cut and — ticked by default whenever the
 * rider has any (D-057) — so are the UNPAID days, so the new cadence starts
 * where the rider's payments stopped instead of leaving a tail of old-cadence
 * days behind (the JACOB / CHARLES report, 2026-12-02). Paid days never move,
 * and the rider owes exactly the same amount before and after — the preview
 * shows that figure, and the database refuses the change if it does not hold.
 */
const ERRORS: Record<string, string> = {
  validation: 'Choose a frequency, a daily rate and a reason of at least 10 characters.',
  unchanged: 'That is already how this contract is paid.',
  locked: 'This contract is locked after completion sign-off. Use the amendment process.',
  not_live: 'Only an active or paused contract can change frequency here.',
  invalid_amount: 'That daily rate does not produce a usable instalment.',
  invalid_cadence: 'Pick the weekday (weekly), the weekdays, or the due day of the month (monthly).',
  nothing_to_reschedule: 'There are no unpaid payment days left to change on this contract.',
  first_date_too_early: 'The first payment cannot be before the oldest unpaid day.',
  invalid_date: 'That first payment date is not a valid date.',
  no_free_dates: 'Could not find free dates for the new schedule. Contact support.',
  obligation_reserved:
    'A payment is in progress against one of these days. Wait for it to finish, then try again.',
  stale: 'A payment landed while you were editing. Reload the page and try again.',
  read_failed: 'The payment calendar could not be read. Reload and try again.',
  reschedule_failed: 'The change could not be saved. Nothing was changed — reload and try again.',
  not_found: 'That contract no longer exists.',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FREQUENCIES: { value: ScheduleType; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'selected_weekdays', label: 'Selected weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];
const PER: Record<ScheduleType, string> = {
  daily: 'day',
  selected_weekdays: 'payment day',
  weekly: 'week',
  monthly: 'month',
};

export function ContractRescheduleForm({
  contractId,
  scheduleType,
  selectedWeekdays,
  dueDayOfMonth,
  currentInstalment,
  currentDailyRate,
  summary,
}: {
  contractId: string;
  scheduleType: ScheduleType;
  selectedWeekdays: number[];
  dueDayOfMonth: number | null;
  currentInstalment: number;
  currentDailyRate: number | null;
  summary: {
    count: number;
    total: number;
    firstDate: string | null;
    lastDate: string | null;
    arrears: { count: number; total: number; oldestDate: string | null };
    today: string;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const [frequency, setFrequency] = useState<ScheduleType>(
    scheduleType === 'daily' ? 'weekly' : 'daily',
  );
  const [weekdays, setWeekdays] = useState<number[]>(
    selectedWeekdays.length ? selectedWeekdays : [1],
  );
  const [dueDay, setDueDay] = useState(String(dueDayOfMonth ?? 1));
  const [dailyRate, setDailyRate] = useState(currentDailyRate ? String(currentDailyRate) : '');
  const [reason, setReason] = useState('');
  const hasArrears = summary.arrears.count > 0;
  const [includeArrears, setIncludeArrears] = useState(hasArrears);
  const [firstDate, setFirstDate] = useState('');

  const rate = Number(dailyRate) || 0;
  const instalment = instalmentFromDailyRate(rate, frequency);
  const pricingHint = explainInstalment(rate, frequency);
  const fold = includeArrears && hasArrears;
  const scopeTotal = summary.total + (fold ? summary.arrears.total : 0);
  const math = instalment > 0 && scopeTotal > 0 ? rescheduleMath(scopeTotal, instalment) : null;
  const firstDateTooEarly =
    fold && !!firstDate && !!summary.arrears.oldestDate && firstDate < summary.arrears.oldestDate;
  const preview = math && !firstDateTooEarly ? previewDates() : null;

  /*
   * The first instalment's date and what the rider would owe today. A preview
   * only — the server re-plans from the full calendar (skipping dates already
   * used) and its answer is what the confirmation shows.
   */
  function previewDates(): { first: string | null; owedToday: number } {
    if (!math) return { first: null, owedToday: 0 };
    const floor = fold && firstDate ? firstDate : addDays(summary.today, 1);
    const days =
      frequency === 'weekly' ? weekdays.slice(0, 1) : frequency === 'selected_weekdays' ? weekdays : [];
    if ((frequency === 'weekly' || frequency === 'selected_weekdays') && days.length === 0) {
      return { first: null, owedToday: 0 };
    }
    let dates: string[] = [];
    try {
      dates = generateSchedule({
        startDate: floor,
        endDate: addDays(floor, 400),
        scheduleType: frequency,
        selectedWeekdays: days,
        dueDayOfMonth: frequency === 'monthly' ? Number(dueDay) || 1 : undefined,
        monthlyCount: frequency === 'monthly' ? math.instalmentCount : undefined,
        deadlineTime: '12:00',
      })
        .slice(0, math.instalmentCount)
        .map((g) => g.dueDate);
    } catch {
      return { first: null, owedToday: 0 };
    }
    const owedToday = dates.reduce(
      (s, d, i) =>
        d <= summary.today ? s + (i === math.instalmentCount - 1 ? math.lastAmount : instalment) : s,
      0,
    );
    return { first: dates[0] ?? null, owedToday };
  }

  function toggleWeekday(d: number) {
    if (frequency === 'weekly') {
      setWeekdays([d]);
      return;
    }
    setWeekdays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  }

  const cadenceReady =
    frequency === 'weekly'
      ? weekdays.length >= 1
      : frequency === 'selected_weekdays'
        ? weekdays.length >= 1
        : frequency === 'monthly'
          ? Number(dueDay) >= 1 && Number(dueDay) <= 31
          : true;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await rescheduleContract(contractId, {
        scheduleType: frequency,
        selectedWeekdays:
          frequency === 'weekly' ? weekdays.slice(0, 1) : frequency === 'selected_weekdays' ? weekdays : [],
        dueDayOfMonth: frequency === 'monthly' ? Number(dueDay) : null,
        dailyRate,
        reason,
        includeArrears: fold,
        firstDate: fold && firstDate ? firstDate : null,
      });
      if (res.ok) {
        const d = res.data!;
        setDone(
          `Done. The rider now pays ${formatTZS(d.instalment)} per ${PER[frequency]}` +
            ` — ${d.instalmentCount} payment(s), first on ${formatDate(d.firstDate)}` +
            (d.lastAmount !== d.instalment ? `, the last one ${formatTZS(d.lastAmount)}` : '') +
            (d.arrearsCount > 0
              ? `. ${d.arrearsCount} unpaid day(s) (${formatTZS(d.arrearsTotal)}) were folded in`
              : '') +
            `. Owed today: ${formatTZS(d.dueNowAfter)}. Contract now ends ${formatDate(d.endDate)}.` +
            ` Still owed in total: ${formatTZS(d.scopeTotal)} (unchanged).`,
        );
        router.refresh();
      } else {
        setError(ERRORS[res.error] ?? `The change failed (${res.error}).`);
      }
    } catch {
      setError('Network error — reload the contract and check it before retrying.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-(--radius-card) border border-border bg-white p-4">
      <div>
        <h2 className="font-semibold text-primary-dark">Change payment frequency</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Switch this contract between daily, weekly and monthly payments. The payment days still
          to come are re-cut — and, if you tick it, the unpaid days too, so the new schedule starts
          where the rider&apos;s payments stopped. Paid days never change, and the rider owes the
          same total before and after.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Figure
          label="Now"
          value={`${FREQUENCIES.find((f) => f.value === scheduleType)?.label ?? scheduleType} · ${formatTZS(currentInstalment)}`}
        />
        <Figure label="Future days" value={`${summary.count} · ${formatTZS(summary.total)}`} />
        <Figure
          label="Unpaid days"
          value={hasArrears ? `${summary.arrears.count} · ${formatTZS(summary.arrears.total)}` : 'None'}
        />
        <Figure label="Last day" value={summary.lastDate ? formatDate(summary.lastDate) : '—'} />
      </dl>

      {done ? (
        <p role="status" className="rounded-(--radius-card) bg-surface p-3 text-sm font-medium text-primary-dark">
          {done}
        </p>
      ) : summary.count === 0 && !hasArrears ? (
        <p className="text-sm text-muted-foreground">
          There are no unpaid payment days left to change on this contract.
        </p>
      ) : !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-12 self-start rounded-(--radius-card) bg-primary px-5 font-semibold text-white hover:bg-primary-hover"
        >
          Change frequency
        </button>
      ) : (
        <>
          <fieldset className="flex flex-col gap-1.5 text-sm">
            <legend className="mb-1.5 font-medium">New frequency</legend>
            <div className="flex flex-wrap gap-2">
              {FREQUENCIES.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={frequency === f.value}
                  onClick={() => {
                    setFrequency(f.value);
                    if (f.value === 'weekly') setWeekdays((w) => w.slice(0, 1).length ? w.slice(0, 1) : [1]);
                  }}
                  className={`min-h-11 rounded-(--radius-card) border px-4 font-semibold ${
                    frequency === f.value
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-white text-primary-dark'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </fieldset>

          {(frequency === 'weekly' || frequency === 'selected_weekdays') && (
            <fieldset className="flex flex-col gap-1.5 text-sm">
              <legend className="mb-1.5 font-medium">
                {frequency === 'weekly' ? 'Pay every' : 'Pay on'}
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w, i) => (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={weekdays.includes(i)}
                    onClick={() => toggleWeekday(i)}
                    className={`min-h-11 min-w-12 rounded-(--radius-card) border px-2 text-sm font-semibold ${
                      weekdays.includes(i)
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-white text-primary-dark'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {frequency === 'monthly' && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">Due day of the month</span>
              <input
                type="number"
                min={1}
                max={31}
                className="input max-w-32"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
              />
              <span className="text-xs text-muted-foreground">31 means the last day of each month.</span>
            </label>
          )}

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Agreed daily rate (TZS)</span>
            <input
              type="number"
              min={1}
              className="input"
              value={dailyRate}
              onChange={(e) => setDailyRate(e.target.value)}
            />
            {pricingHint && <span className="text-xs text-muted-foreground">{pricingHint}</span>}
          </label>

          {hasArrears && (
            <fieldset className="flex flex-col gap-2 rounded-(--radius-card) border border-border p-3 text-sm">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={includeArrears}
                  onChange={(e) => setIncludeArrears(e.target.checked)}
                />
                <span>
                  <span className="font-medium">
                    Include the {summary.arrears.count} unpaid day(s) ({formatTZS(summary.arrears.total)})
                    in the new plan
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Recommended. Otherwise they stay behind at the old rate next to the new
                    payments, and the rider sees two debts at once.
                  </span>
                </span>
              </label>
              {includeArrears && (
                <label className="flex flex-col gap-1.5 pl-6">
                  <span className="font-medium">First payment on or after (optional)</span>
                  <input
                    type="date"
                    className="input max-w-48"
                    value={firstDate}
                    min={summary.arrears.oldestDate ?? undefined}
                    onChange={(e) => setFirstDate(e.target.value)}
                  />
                  <span className="text-xs text-muted-foreground">
                    Empty = the first matching day after today. Pick an earlier date to keep money
                    that is already late due now — never before the oldest unpaid day (
                    {summary.arrears.oldestDate ? formatDate(summary.arrears.oldestDate) : '—'}).
                  </span>
                  {firstDateTooEarly && (
                    <span role="alert" className="text-xs font-medium text-overdue">
                      The first payment cannot be before the oldest unpaid day.
                    </span>
                  )}
                </label>
              )}
            </fieldset>
          )}

          {math && (
            <div className="flex flex-col gap-2 rounded-(--radius-card) bg-surface p-3 text-sm">
              <p className="font-medium text-primary-dark">What this will do</p>
              <p className="text-muted-foreground">
                {fold
                  ? `The ${summary.arrears.count} unpaid and ${summary.count} future payment day(s) `
                  : `The ${summary.count} future payment day(s) `}
                ({formatTZS(scopeTotal)}) become <strong>{math.instalmentCount}</strong> payment(s) of{' '}
                <strong>{formatTZS(instalment)}</strong> per {PER[frequency]}
                {math.lastAmount !== instalment && (
                  <>
                    , with a smaller last payment of <strong>{formatTZS(math.lastAmount)}</strong>
                  </>
                )}
                {preview?.first ? (
                  <>
                    , the first on <strong>{formatDate(preview.first)}</strong>
                  </>
                ) : null}
                . The rider still owes {formatTZS(scopeTotal)} — nothing added, nothing forgiven.
                {fold ? ' Paid days are not changed.' : ' Today, missed days and paid days are not changed.'}
              </p>
              {fold && preview && (
                <p className="font-medium text-primary-dark">
                  Owed today after the change: {formatTZS(preview.owedToday)}
                  {preview.owedToday === 0 && summary.arrears.total > 0 && (
                    <span className="block text-xs font-normal text-overdue">
                      The {formatTZS(summary.arrears.total)} already late will not be due until{' '}
                      {preview.first ? formatDate(preview.first) : 'the first payment'}. Set an
                      earlier first payment date if it should stay due now.
                    </span>
                  )}
                </p>
              )}
            </div>
          )}

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Reason for the change</span>
            <textarea
              className="input min-h-20"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Rider asked to pay weekly from November; agreed with the owner."
            />
            <span className="text-xs text-muted-foreground">
              Recorded in the audit log. At least 10 characters.
            </span>
          </label>

          {error && (
            <p role="alert" className="text-sm font-medium text-overdue">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={busy || !math || !cadenceReady || firstDateTooEarly || reason.trim().length < 10}
              className="min-h-12 rounded-(--radius-card) bg-primary px-5 font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Change frequency'}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={busy}
              className="min-h-12 rounded-(--radius-card) border border-border bg-white px-5 font-semibold"
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-primary-dark">{value}</dd>
    </div>
  );
}
