/*
 * The termination date (client feedback 2026-11-30, D-056).
 *
 * "When I terminate a contract, the system must stop counting the rider's debt
 *  from the day the contract was terminated."
 *
 * The owner states the day the contract ENDED, which may be earlier than the
 * day they press the button (a rider who walked away three weeks ago). Every
 * unpaid payment day from that date on is cancelled; days before it stay owed;
 * settled days are never touched.
 *
 * The rules below are the same ones `terminate_contract_as_of` (migration
 * 0040) enforces in the database. They live here too so the page can bound the
 * date picker and the action can explain a refusal in words — the database
 * stays the decisive check.
 *
 * Pure: dates are YYYY-MM-DD strings in Africa/Dar_es_Salaam, compared
 * textually (never converted through a timezone, which would shift them).
 */

export type TerminationDateError =
  | 'invalid_date'
  | 'effective_in_future'
  | 'effective_before_start'
  | 'effective_before_last_paid';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/**
 * The earliest day a contract may be terminated as of: its start, and never on
 * or before a day the rider already paid for (among days that fell due before
 * today — a day paid AHEAD has never blocked termination).
 */
export function earliestTerminationDate(input: {
  startDate: string | null;
  /** Latest due date of a SETTLED obligation that fell due before today. */
  lastPaidBeforeToday: string | null;
}): string | null {
  const afterPaid = input.lastPaidBeforeToday ? addDays(input.lastPaidBeforeToday, 1) : null;
  if (input.startDate && afterPaid) return input.startDate > afterPaid ? input.startDate : afterPaid;
  return input.startDate ?? afterPaid;
}

export function checkTerminationDate(input: {
  effective: string;
  today: string;
  startDate: string | null;
  lastPaidBeforeToday: string | null;
}): TerminationDateError | null {
  if (!isIsoDate(input.effective)) return 'invalid_date';
  if (input.effective > input.today) return 'effective_in_future';
  if (input.startDate && input.effective < input.startDate) return 'effective_before_start';
  if (input.lastPaidBeforeToday && input.effective <= input.lastPaidBeforeToday) {
    return 'effective_before_last_paid';
  }
  return null;
}

/** Map a `terminate_contract_as_of` exception message to an action error code. */
export function terminationErrorFromDb(message: string): string {
  for (const code of [
    'effective_before_last_paid',
    'effective_before_start',
    'effective_in_future',
    'invalid_effective_date',
    'obligation_reserved',
    'invalid_status',
    'not_found',
  ]) {
    if (message.includes(code)) return code === 'invalid_effective_date' ? 'invalid_date' : code;
  }
  return 'update_failed';
}
