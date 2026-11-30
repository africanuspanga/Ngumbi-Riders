'use server';

import { revalidatePath } from 'next/cache';
import { checkPermission } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { writeAudit } from '@/lib/audit/audit';
import { agreementDetailsSchema, type AgreementDetails } from './mkataba';

/*
 * Save the facts the Swahili agreement prints that are not contract terms
 * (D-056): the four witnesses and the motorcycle's condition at handover.
 * Not money and not terms, so it may change on a live contract; a completed,
 * LOCKED contract refuses it in the database (0034), as it refuses any edit.
 */
export type ActionResult = { ok: true } | { ok: false; error: string };

export async function saveAgreementDetails(
  contractId: string,
  details: AgreementDetails,
): Promise<ActionResult> {
  const actor = await checkPermission('contracts.write');
  if (!actor || actor.role !== 'owner') return { ok: false, error: 'forbidden' };

  const parsed = agreementDetailsSchema.safeParse(details);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const clean = {
    ownerWitnesses: parsed.data.ownerWitnesses.filter((w) => w.name || w.phone),
    driverWitnesses: parsed.data.driverWitnesses.filter((w) => w.name || w.phone),
    condition: parsed.data.condition,
  };

  const { data, error } = await createAdminClient()
    .from('contracts')
    .update({ agreement_details: clean })
    .eq('id', contractId)
    .select('id');
  if (error) return { ok: false, error: /locked/i.test(error.message) ? 'locked' : 'save_failed' };
  if (!data || data.length === 0) return { ok: false, error: 'not_found' };

  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'contract.agreement_details_saved',
    entityType: 'contract',
    entityId: contractId,
    metadata: clean,
  });
  revalidatePath(`/owner/contracts/${contractId}`);
  return { ok: true };
}
