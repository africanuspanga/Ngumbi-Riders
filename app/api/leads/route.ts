import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhone } from '@/lib/auth/phone';
import { getClientIp } from '@/lib/security/request';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { leadSchema } from '@/lib/leads/validation';

/*
 * Public endpoint behind the /about-us form (client feedback 2026-11-30).
 * Rate-limited per IP, validated server-side, written with the service role
 * into `website_leads` (migration 0040) — anon holds no write grant there.
 * The owner sees the leads on the dashboard; nothing is sent anywhere else.
 */
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const limit = await enforceRateLimit('lead_submit', ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'validation' }, { status: 422 });
  }
  const lead = parsed.data;
  // Honeypot filled: answer like a success so the bot learns nothing.
  if (lead.website.trim() !== '') return NextResponse.json({ ok: true });

  const { error } = await createAdminClient().from('website_leads').insert({
    kind: lead.kind,
    full_name: lead.fullName,
    phone: normalizePhone(lead.phone),
    message: lead.message || null,
    ip,
  });
  if (error) {
    console.error('[leads] insert failed:', error.message);
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
