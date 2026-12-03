'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabase } from '@/lib/supabase/server';
import { getSessionProfile } from '@/lib/auth/session';

export type ActionResult = { ok: boolean };

/*
 * Anyone may mark their OWN notifications read. RLS enforces that for riders
 * and accountants, but NOT for the owner (notifications_owner_all), so the
 * recipient filter is explicit: before it, the owner's "mark all read" also
 * marked every rider's unread notifications as read (2026-12-03).
 */
export async function markNotificationRead(id: string): Promise<ActionResult> {
  const me = (await getSessionProfile())?.userId;
  if (!me) return { ok: false };
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('recipient_profile_id', me);
  if (error) return { ok: false };
  revalidatePath('/rider/notifications');
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const me = (await getSessionProfile())?.userId;
  if (!me) return { ok: false };
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_profile_id', me)
    .is('read_at', null);
  if (error) return { ok: false };
  revalidatePath('/rider/notifications');
  return { ok: true };
}
