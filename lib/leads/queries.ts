import 'server-only';

import { createServerSupabase } from '@/lib/supabase/server';
import type { LeadKind } from './validation';

/*
 * Website leads for the owner (client feedback 2026-11-30). Read with the
 * owner's own session, so RLS (`website_leads_owner_read`, is_owner()) is the
 * decisive check — an accountant's session reads nothing.
 */
export type WebsiteLead = {
  id: string;
  kind: LeadKind;
  fullName: string;
  phone: string;
  message: string | null;
  status: 'new' | 'contacted';
  createdAt: string;
  contactedAt: string | null;
};

export async function listWebsiteLeads(opts: {
  status?: 'new' | 'contacted';
  limit?: number;
} = {}): Promise<WebsiteLead[]> {
  const supabase = await createServerSupabase();
  let q = supabase
    .from('website_leads')
    .select('id, kind, full_name, phone, message, status, created_at, contacted_at')
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 200);
  if (opts.status) q = q.eq('status', opts.status);
  const { data, error } = await q;
  if (error) throw new Error(`website leads read failed: ${error.message}`);
  return ((data ?? []) as {
    id: string;
    kind: string;
    full_name: string;
    phone: string;
    message: string | null;
    status: string;
    created_at: string;
    contacted_at: string | null;
  }[]).map((r) => ({
    id: r.id,
    kind: r.kind === 'system' ? 'system' : 'rider',
    fullName: r.full_name,
    phone: r.phone,
    message: r.message,
    status: r.status === 'contacted' ? 'contacted' : 'new',
    createdAt: r.created_at,
    contactedAt: r.contacted_at,
  }));
}

/** How many leads nobody has called yet. */
export async function countNewWebsiteLeads(): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await supabase
    .from('website_leads')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'new');
  if (error) throw new Error(`website leads count failed: ${error.message}`);
  return count ?? 0;
}
