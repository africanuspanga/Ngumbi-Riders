import { describe, expect, it } from 'vitest';
import {
  checkTerminationDate,
  earliestTerminationDate,
  isIsoDate,
  terminationErrorFromDb,
} from '@/lib/contracts/termination';

const TODAY = '2026-11-30';

describe('termination date (D-056)', () => {
  it('accepts today and any earlier day after the last paid day', () => {
    const base = { today: TODAY, startDate: '2026-04-13', lastPaidBeforeToday: '2026-10-18' };
    expect(checkTerminationDate({ ...base, effective: TODAY })).toBeNull();
    // VIKTA's real case: stopped riding on 19/10, last paid day 18/10.
    expect(checkTerminationDate({ ...base, effective: '2026-10-19' })).toBeNull();
  });

  it('refuses a future date — the rider is still riding for those days', () => {
    expect(
      checkTerminationDate({ effective: '2026-12-01', today: TODAY, startDate: null, lastPaidBeforeToday: null }),
    ).toBe('effective_in_future');
  });

  it('refuses a date before the contract started', () => {
    expect(
      checkTerminationDate({ effective: '2026-04-12', today: TODAY, startDate: '2026-04-13', lastPaidBeforeToday: null }),
    ).toBe('effective_before_start');
  });

  it('refuses ending the contract on or before a day the rider already paid for', () => {
    const base = { today: TODAY, startDate: '2026-04-13', lastPaidBeforeToday: '2026-10-18' };
    expect(checkTerminationDate({ ...base, effective: '2026-10-18' })).toBe('effective_before_last_paid');
    expect(checkTerminationDate({ ...base, effective: '2026-09-01' })).toBe('effective_before_last_paid');
  });

  it('rejects malformed and impossible dates', () => {
    expect(checkTerminationDate({ effective: '2026-02-30', today: TODAY, startDate: null, lastPaidBeforeToday: null })).toBe('invalid_date');
    expect(checkTerminationDate({ effective: '30/11/2026', today: TODAY, startDate: null, lastPaidBeforeToday: null })).toBe('invalid_date');
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
  });

  it('computes the earliest allowed date for the date picker', () => {
    expect(earliestTerminationDate({ startDate: '2026-04-13', lastPaidBeforeToday: '2026-10-18' })).toBe('2026-10-19');
    expect(earliestTerminationDate({ startDate: '2026-04-13', lastPaidBeforeToday: null })).toBe('2026-04-13');
    // Month and year rollover.
    expect(earliestTerminationDate({ startDate: '2025-01-01', lastPaidBeforeToday: '2025-12-31' })).toBe('2026-01-01');
    expect(earliestTerminationDate({ startDate: null, lastPaidBeforeToday: null })).toBeNull();
  });

  it('maps database refusals to action error codes', () => {
    expect(terminationErrorFromDb('effective_before_last_paid: 2026-10-18')).toBe('effective_before_last_paid');
    expect(terminationErrorFromDb('obligation_reserved')).toBe('obligation_reserved');
    expect(terminationErrorFromDb('invalid_effective_date')).toBe('invalid_date');
    expect(terminationErrorFromDb('something else')).toBe('update_failed');
  });
});
