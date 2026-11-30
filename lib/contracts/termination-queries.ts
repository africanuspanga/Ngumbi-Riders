import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { localDateString } from '@/lib/dates/tz';
import { earliestTerminationDate } from './termination';

/**
 * The window a contract may be terminated in (D-056): from the earliest
 * allowed day up to today. Read after the caller has checked the owner's
 * permission; the database re-checks every rule when the termination runs.
 */
export async function getTerminationWindow(
  contractId: string,
  startDate: string | null,
): Promise<{ min: string | null; max: string; lastPaidBeforeToday: string | null }> {
  const today = localDateString();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('payment_obligations')
    .select('due_date')
    .eq('contract_id', contractId)
    .in('status', ['paid', 'paid_in_advance'])
    .lt('due_date', today)
    .order('due_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`termination window read failed: ${error.message}`);
  const lastPaidBeforeToday = (data as { due_date: string } | null)?.due_date ?? null;
  return {
    min: earliestTerminationDate({ startDate, lastPaidBeforeToday }),
    max: today,
    lastPaidBeforeToday,
  };
}
