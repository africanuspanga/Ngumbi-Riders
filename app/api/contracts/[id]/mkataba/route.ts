import { NextResponse } from 'next/server';
import { checkPermission } from '@/lib/auth/session';
import { getMkatabaData } from '@/lib/contracts/mkataba-queries';
import { renderMkatabaPdf } from '@/lib/contracts/mkataba-pdf';
import { writeAudit } from '@/lib/audit/audit';

/*
 * The Swahili agreement for one contract (client feedback 2026-11-30, D-056),
 * filled from the system in the layout of the client's paper contract.
 *
 * It prints the rider's and guarantor's identity numbers, so it is gated on
 * 'pii.reveal' (owner only) and every print is audited, like the reveal button
 * on the rider page. Generated per request, never cached or stored.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await checkPermission('pii.reveal');
  if (!actor || actor.role !== 'owner') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const { id } = await params;
  const data = await getMkatabaData(id);
  if (!data) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const pdf = await renderMkatabaPdf(data);
  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'contract.agreement_printed',
    entityType: 'contract',
    entityId: id,
    metadata: {
      contractNumber: data.contractNumber,
      identityPrinted: Boolean(data.rider.identityNumber),
      idCardPrinted: Boolean(data.idCard.image),
      guarantors: data.guarantors.length,
    },
  });

  const safeName = data.rider.name.replace(/[^A-Z0-9]+/gi, ' ').trim().replace(/\s+/g, ' ');
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="MKATABA-${safeName}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
