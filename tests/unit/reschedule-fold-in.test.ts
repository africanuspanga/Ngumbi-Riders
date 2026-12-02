import { describe, expect, it } from 'vitest';
import {
  planReschedule,
  RescheduleError,
  addDays,
  isInRescheduleScope,
  type RescheduleObligation,
} from '@/lib/contracts/reschedule';
import { computeContractProgress } from '@/lib/contracts/completion';
import { computeRiderDashboard } from '@/lib/dashboard/rider';
import { presetOptions } from '@/lib/payments/selection';
import { unpaidCountSw } from '@/lib/payments/labels';
import { reminderText } from '@/lib/reminders/late-payment';

/*
 * D-057 — the JACOB / CHARLES report (2026-12-02). A daily contract switched
 * to monthly with the 0039 rule kept its unpaid days as 10,000 "days" next to
 * the new 300,000 months; the rider app then asked for both at once, priced
 * "Lipa mwezi 1" from a leftover day and read 83% paid when 29% was.
 */

function days(start: string, n: number, status: string, amount = 10_000): RescheduleObligation[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${status}-${addDays(start, i)}`,
    dueDate: addDays(start, i),
    amountDue: amount,
    status,
    kind: 'lease',
  }));
}

/** JACOB's live calendar on 2026-12-02, after the 19/11 switch. */
function jacob(): RescheduleObligation[] {
  const monthly = ['2026-12-01', ...Array.from({ length: 10 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}-01`)];
  return [
    ...days('2026-06-01', 152, 'paid'), // 01/06 → 30/10
    ...days('2026-10-31', 20, 'overdue'), // 31/10 → 19/11, left behind
    ...days('2026-11-20', 335, 'cancelled').filter((o) => !monthly.includes(o.dueDate) && o.dueDate !== '2027-11-01'),
    ...monthly.map((d, i) => ({
      id: `m-${d}`,
      dueDate: d,
      amountDue: 300_000,
      status: i === 0 ? 'overdue' : 'scheduled',
      kind: 'lease',
    })),
    { id: 'm-2027-11-01', dueDate: '2027-11-01', amountDue: 160_000, status: 'scheduled', kind: 'lease' },
  ];
}

const TODAY = '2026-12-02';
const sumPlan = (p: ReturnType<typeof planReschedule>) =>
  p.updates.reduce((s, u) => s + u.amount, 0) + p.inserts.reduce((s, u) => s + u.amount, 0);

describe('planReschedule — folding the unpaid days in', () => {
  it('re-cuts the leftover days with the months, so JACOB owes one month today', () => {
    const plan = planReschedule({
      obligations: jacob(),
      today: TODAY,
      cadence: { scheduleType: 'monthly', dueDayOfMonth: 1 },
      instalment: 300_000,
      deadlineTime: '19:30',
      includeArrears: true,
      firstDate: '2026-12-01',
    });
    expect(plan.scopeTotal).toBe(3_660_000); // nothing added, nothing forgiven
    expect(sumPlan(plan)).toBe(3_660_000);
    expect(plan.instalmentCount).toBe(13);
    expect(plan.lastAmount).toBe(60_000);
    expect(plan.firstDate).toBe('2026-12-01');
    expect(plan.endDate).toBe('2027-12-01');
    expect(plan.dueNowAfter).toBe(300_000);
    expect(plan.cancelIds).toHaveLength(20); // exactly the leftover days
    expect(plan.cancelIds.every((id) => id.startsWith('overdue-'))).toBe(true);
    expect(plan.inserts.map((i) => i.dueDate)).toEqual(['2027-12-01']);
  });

  it('never touches a paid day', () => {
    const plan = planReschedule({
      obligations: jacob(),
      today: TODAY,
      cadence: { scheduleType: 'monthly', dueDayOfMonth: 1 },
      instalment: 300_000,
      deadlineTime: '19:30',
      includeArrears: true,
      firstDate: '2026-12-01',
    });
    const touched = new Set([...plan.cancelIds, ...plan.updates.map((u) => u.id)]);
    expect([...touched].some((id) => id.startsWith('paid-'))).toBe(false);
  });

  it('with no first date, starts on the first cadence date after today', () => {
    const plan = planReschedule({
      obligations: jacob(),
      today: TODAY,
      cadence: { scheduleType: 'monthly', dueDayOfMonth: 1 },
      instalment: 300_000,
      deadlineTime: '19:30',
      includeArrears: true,
    });
    expect(plan.firstDate).toBe('2027-01-01');
    expect(plan.dueNowAfter).toBe(0);
    expect(sumPlan(plan)).toBe(3_660_000);
  });

  it('refuses a first date before the oldest unpaid day', () => {
    expect(() =>
      planReschedule({
        obligations: jacob(),
        today: TODAY,
        cadence: { scheduleType: 'monthly', dueDayOfMonth: 1 },
        instalment: 300_000,
        deadlineTime: '19:30',
        includeArrears: true,
        firstDate: '2026-10-01',
      }),
    ).toThrow(RescheduleError);
  });

  it('without the fold-in, behaves exactly as 0039 did (arrears stay put)', () => {
    const plan = planReschedule({
      obligations: jacob(),
      today: TODAY,
      cadence: { scheduleType: 'weekly', selectedWeekdays: [1] },
      instalment: 70_000,
      deadlineTime: '19:30',
      firstDate: '2026-11-01', // ignored without includeArrears
    });
    expect(plan.arrearsCount).toBe(0);
    expect(plan.scopeTotal).toBe(3_160_000); // future scheduled months only
    expect(plan.firstDate > TODAY).toBe(true);
  });

  it('scope: fold-in takes every unsettled lease day, never a phone-loan day', () => {
    const loan = { id: 'l', dueDate: '2026-11-01', amountDue: 50_000, status: 'overdue', kind: 'phone_loan' };
    expect(isInRescheduleScope(loan, TODAY, true)).toBe(false);
    const late = { id: 'x', dueDate: '2026-11-01', amountDue: 10_000, status: 'overdue', kind: 'lease' };
    expect(isInRescheduleScope(late, TODAY, true)).toBe(true);
    expect(isInRescheduleScope(late, TODAY, false)).toBe(false);
  });
});

describe('progress is measured in money (D-057)', () => {
  const mixed = jacob().map((o) => ({ dueDate: o.dueDate, amountDue: o.amountDue, status: o.status }));

  it('reads 29%, not 83%, for JACOB before the repair', () => {
    expect(computeContractProgress(mixed, TODAY).progressPercent).toBe(29);
    expect(computeRiderDashboard(mixed, TODAY).progressPercent).toBe(29);
  });

  it('never projects a mixed calendar to finish before its last instalment', () => {
    const p = computeContractProgress(mixed, TODAY);
    expect(p.projectedEndDate).not.toBeNull();
    expect(p.projectedEndDate! >= p.scheduledEndDate!).toBe(true);
  });

  it('does not extrapolate a monthly rider who just paid in advance into an early finish', () => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      dueDate: `2027-${String(i + 1).padStart(2, '0')}-01`,
      amountDue: 300_000,
      status: i === 0 ? 'paid' : 'scheduled',
    }));
    const p = computeContractProgress(months, '2027-01-02');
    expect(p.projectedEndDate).toBe('2027-12-01');
    expect(p.daysBehindSchedule).toBe(0);
  });
});

describe('rider pay presets and labels (D-057)', () => {
  const sel = jacob().map((o) => ({ id: o.id, dueDate: o.dueDate, amountDue: o.amountDue, status: o.status }));

  it('never offers "Lipa mwezi 1" priced from a leftover day', () => {
    const options = presetOptions(sel, TODAY, 'monthly', 300_000);
    expect(options.find((o) => o.label === 'Lipa mwezi 1')).toBeUndefined();
    expect(options.some((o) => o.amount === 10_000)).toBe(false);
  });

  it('offers whole months once the calendar is one cadence again', () => {
    const months = Array.from({ length: 4 }, (_, i) => ({
      id: `m${i}`,
      dueDate: `2027-0${i + 1}-01`,
      amountDue: i === 3 ? 60_000 : 300_000,
      status: 'scheduled',
    }));
    const options = presetOptions(months, '2026-12-15', 'monthly', 300_000);
    expect(options.find((o) => o.label === 'Lipa mwezi 1')?.amount).toBe(300_000);
    expect(options.find((o) => o.label === 'Lipa miezi 3')?.amount).toBe(900_000);
  });

  it('accepts the smaller FINAL instalment as a whole month', () => {
    const last = [{ id: 'z', dueDate: '2027-12-01', amountDue: 60_000, status: 'scheduled' }];
    expect(presetOptions(last, '2027-11-15', 'monthly', 300_000).find((o) => o.count === 1)?.amount).toBe(60_000);
  });

  it('says mwezi / wiki / siku by cadence, and claims no unit on a mixed calendar', () => {
    expect(unpaidCountSw(1, 'monthly')).toBe('mwezi 1');
    expect(unpaidCountSw(3, 'monthly')).toBe('miezi 3');
    expect(unpaidCountSw(2, 'weekly')).toBe('wiki 2');
    expect(unpaidCountSw(20, 'daily')).toBe('siku 20');
    expect(unpaidCountSw(21, 'monthly', false)).toBe('malipo 21');
  });

  it('the 2-day SMS does not tell a monthly rider he owes "2 days"', () => {
    const monthly = reminderText('late_2d', { firstName: 'JACOB', owedAmount: 300_000, cadence: 'monthly' }, 2);
    expect(monthly).not.toContain('malipo ya siku');
    expect(monthly).toContain('umechelewa siku 2');
    expect(monthly).toContain('TZS 300,000');
    const daily = reminderText('late_2d', { firstName: 'JUMA', owedAmount: 20_000, cadence: 'daily' }, 2);
    expect(daily).toContain('hujalipa - unadaiwa malipo ya siku 2');
  });
});
