'use server';

import { revalidatePath } from 'next/cache';
import { checkPermission } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';

/*
 * Mark a website lead as contacted (client feedback 2026-11-30). Owner only:
 * leads are public intake like applications, and the accountant holds no
 * 'applications.write'. Written with the service role after that check —
 * authenticated sessions hold no write grant on `website_leads`.
 */
export async function setLeadContacted(
  leadId: string,
  contacted: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await checkPermission('applications.write');
  if (!actor || actor.role !== 'owner') return { ok: false, error: 'forbidden' };

  const { data, error } = await createAdminClient()
    .from('website_leads')
    .update(
      contacted
        ? { status: 'contacted', contacted_at: new Date().toISOString(), contacted_by: actor.userId }
        : { status: 'new', contacted_at: null, contacted_by: null },
    )
    .eq('id', leadId)
    .select('id');
  if (error) return { ok: false, error: 'save_failed' };
  if (!data || data.length === 0) return { ok: false, error: 'not_found' };

  revalidatePath('/owner');
  revalidatePath('/owner/leads');
  return { ok: true };
}
