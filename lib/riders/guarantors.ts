'use server';

import { revalidatePath } from 'next/cache';
import { checkPermission } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhone } from '@/lib/auth/phone';
import { encryptPII } from '@/lib/security/crypto';
import { writeAudit } from '@/lib/audit/audit';
import { guarantorSchema, type GuarantorInput } from './guarantor-validation';

/*
 * Owner-managed guarantors (client feedback 2026-11-30). Owner-only via
 * 'riders.write' (the accountant does not hold it), written through the
 * service role after that check. Identity numbers are encrypted and never
 * echoed back.
 */

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function saveGuarantor(
  riderId: string,
  input: GuarantorInput,
  guarantorId?: string,
): Promise<ActionResult> {
  const actor = await checkPermission('riders.write');
  if (!actor || actor.role !== 'owner') return { ok: false, error: 'forbidden' };

  const parsed = guarantorSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid' };
  const g = parsed.data;

  const admin = createAdminClient();
  const { data: rider } = await admin.from('riders').select('id').eq('id', riderId).maybeSingle();
  if (!rider) return { ok: false, error: 'not_found' };

  const row: {
    full_name: string;
    phone: string;
    relationship: string | null;
    residential_address: string | null;
    nida_number_encrypted?: string;
  } = {
    full_name: g.fullName,
    phone: normalizePhone(g.phone),
    relationship: g.relationship || null,
    residential_address: g.residence || null,
  };
  // A blank NIDA box on an edit keeps the number on file — it is never shown,
  // so the owner cannot see what they would be erasing.
  const nida = g.nidaNumber.replace(/[\s-]/g, '');
  if (nida) row.nida_number_encrypted = encryptPII(nida);

  if (guarantorId) {
    const { data, error } = await admin
      .from('guarantors')
      .update(row)
      .eq('id', guarantorId)
      .eq('rider_id', riderId)
      .select('id');
    if (error) return { ok: false, error: 'save_failed' };
    if (!data || data.length === 0) return { ok: false, error: 'not_found' };
  } else {
    const { error } = await admin.from('guarantors').insert({ ...row, rider_id: riderId });
    if (error) return { ok: false, error: 'save_failed' };
  }

  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: guarantorId ? 'guarantor.updated' : 'guarantor.added',
    entityType: 'rider',
    entityId: riderId,
    metadata: { guarantorId: guarantorId ?? null, name: g.fullName, nidaChanged: Boolean(nida) },
  });
  revalidatePath(`/owner/riders/${riderId}`);
  return { ok: true };
}

/**
 * Remove a guarantor from a rider. One that came from the rider's online
 * application is UNLINKED (the application keeps its record); one the owner
 * typed in is deleted.
 */
export async function removeGuarantor(riderId: string, guarantorId: string): Promise<ActionResult> {
  const actor = await checkPermission('riders.write');
  if (!actor || actor.role !== 'owner') return { ok: false, error: 'forbidden' };

  const admin = createAdminClient();
  const { data } = await admin
    .from('guarantors')
    .select('id, application_id, full_name')
    .eq('id', guarantorId)
    .eq('rider_id', riderId)
    .maybeSingle();
  const g = data as { id: string; application_id: string | null; full_name: string } | null;
  if (!g) return { ok: false, error: 'not_found' };

  const { error } = g.application_id
    ? await admin.from('guarantors').update({ rider_id: null }).eq('id', guarantorId)
    : await admin.from('guarantors').delete().eq('id', guarantorId);
  if (error) return { ok: false, error: 'save_failed' };

  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'guarantor.removed',
    entityType: 'rider',
    entityId: riderId,
    metadata: { guarantorId, name: g.full_name, fromApplication: Boolean(g.application_id) },
  });
  revalidatePath(`/owner/riders/${riderId}`);
  return { ok: true };
}
