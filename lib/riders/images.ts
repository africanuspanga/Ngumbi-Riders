import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { sniffFileType } from '@/lib/applications/file-signature';

/*
 * A rider's photo and identity-card image, wherever they were uploaded
 * (client feedback 2026-11-30: the performance report shows "his photo if it
 * was uploaded"; the printed agreement carries the ID card "when we have one").
 *
 * Two places hold them:
 *   1. the rider record — `riders.photo_path` / `rider_documents`, in the
 *      private `rider-documents` bucket (uploaded by the owner);
 *   2. the rider's original online application — `application_documents`, in
 *      the private `application-documents` bucket, linked through
 *      `rider_applications.converted_rider_id`.
 * The rider record wins; the application is the fallback.
 *
 * Read with the service role AFTER the caller checked permission. Nothing here
 * is cached or made public: the screen gets a short-lived signed URL, the PDF
 * gets the bytes.
 */

export type RiderImageKind = 'photo' | 'id_card';

/** react-pdf embeds JPEG and PNG only. */
export type PdfImage = { data: Buffer; format: 'jpg' | 'png' };

type Located = { bucket: 'rider-documents' | 'application-documents'; path: string };

const ID_DOC_TYPES_BY_IDENTITY: Record<string, string[]> = {
  nida: ['nida_front', 'licence', 'voter_id'],
  driving_licence: ['licence', 'nida_front', 'voter_id'],
  voter_id: ['voter_id', 'nida_front', 'licence'],
};

async function locate(riderId: string, kind: RiderImageKind): Promise<Located | null> {
  const admin = createAdminClient();

  if (kind === 'photo') {
    const { data } = await admin.from('riders').select('photo_path').eq('id', riderId).maybeSingle();
    const path = (data as { photo_path: string | null } | null)?.photo_path;
    if (path) return { bucket: 'rider-documents', path };
  }

  const { data: priv } = await admin
    .from('rider_private_data')
    .select('identity_type')
    .eq('rider_id', riderId)
    .maybeSingle();
  const identity = (priv as { identity_type: string | null } | null)?.identity_type ?? 'nida';
  const wanted = kind === 'photo' ? ['photo'] : (ID_DOC_TYPES_BY_IDENTITY[identity] ?? ID_DOC_TYPES_BY_IDENTITY.nida!);

  if (kind === 'id_card') {
    const { data: docs } = await admin
      .from('rider_documents')
      .select('doc_type, storage_path')
      .eq('rider_id', riderId)
      .in('doc_type', wanted);
    const rows = (docs ?? []) as { doc_type: string; storage_path: string }[];
    for (const t of wanted) {
      const hit = rows.find((r) => r.doc_type === t);
      if (hit) return { bucket: 'rider-documents', path: hit.storage_path };
    }
  }

  const { data: apps } = await admin
    .from('rider_applications')
    .select('id')
    .eq('converted_rider_id', riderId)
    .order('created_at', { ascending: false })
    .limit(1);
  const appId = ((apps ?? []) as { id: string }[])[0]?.id;
  if (!appId) return null;
  const { data: appDocs } = await admin
    .from('application_documents')
    .select('doc_type, storage_path, created_at')
    .eq('application_id', appId)
    .in('doc_type', wanted)
    .order('created_at', { ascending: false });
  const rows = (appDocs ?? []) as { doc_type: string; storage_path: string }[];
  for (const t of wanted) {
    const hit = rows.find((r) => r.doc_type === t);
    if (hit) return { bucket: 'application-documents', path: hit.storage_path };
  }
  return null;
}

/** A short-lived signed URL for showing the image on screen, or null. */
export async function riderImageUrl(riderId: string, kind: RiderImageKind): Promise<string | null> {
  const found = await locate(riderId, kind);
  if (!found) return null;
  const { data, error } = await createAdminClient()
    .storage.from(found.bucket)
    .createSignedUrl(found.path, 600);
  if (error || !data) return null;
  return data.signedUrl;
}

/**
 * The image's bytes for a PDF. `unsupported` means an image exists but is not
 * JPEG/PNG (a WebP photo or a PDF scan), so the document can say "on file"
 * rather than pretend there is none.
 */
export async function riderImageForPdf(
  riderId: string,
  kind: RiderImageKind,
): Promise<{ image: PdfImage | null; onFile: boolean }> {
  const found = await locate(riderId, kind);
  if (!found) return { image: null, onFile: false };
  const { data, error } = await createAdminClient().storage.from(found.bucket).download(found.path);
  if (error || !data) return { image: null, onFile: true };
  const bytes = Buffer.from(await data.arrayBuffer());
  const type = sniffFileType(new Uint8Array(bytes.subarray(0, 16)));
  if (type === 'jpeg') return { image: { data: bytes, format: 'jpg' }, onFile: true };
  if (type === 'png') return { image: { data: bytes, format: 'png' }, onFile: true };
  return { image: null, onFile: true };
}
