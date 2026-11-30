import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { decryptPII } from '@/lib/security/crypto';
import { riderImageForPdf, type PdfImage } from '@/lib/riders/images';
import { formatNida } from '@/lib/riders/guarantor-validation';
import { readAgreementDetails, type AgreementDetails } from './mkataba';

/*
 * Everything the Swahili agreement prints (D-056), in one read.
 *
 * This DECRYPTS identity numbers — the rider's NIN (or licence / voter ID) and
 * the guarantor's NIN — because the paper contract carries them. The caller
 * must therefore hold 'pii.reveal' (owner only) and audit the print, exactly
 * like the deliberate reveal on the rider page.
 */

export type MkatabaData = {
  contractNumber: string;
  rider: {
    name: string;
    phone: string | null;
    identityType: string | null;
    /** The decrypted identity number, formatted; null when none is on file. */
    identityNumber: string | null;
  };
  idCard: { image: PdfImage | null; onFile: boolean };
  motorcycle: {
    make: string | null;
    model: string | null;
    registration: string | null;
    chassisNumber: string | null;
    engineNumber: string | null;
    colour: string | null;
  } | null;
  handoverDate: string | null;
  startDate: string | null;
  endDate: string | null;
  installmentAmount: number;
  scheduleType: string;
  selectedWeekdays: number[];
  dueDayOfMonth: number | null;
  paymentDeadlineTime: string | null;
  ownershipTransfers: boolean;
  guarantors: {
    name: string;
    phone: string | null;
    relationship: string | null;
    residence: string | null;
    nidaNumber: string | null;
  }[];
  details: AgreementDetails;
};

function safeDecrypt(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    return decryptPII(payload);
  } catch {
    return null;
  }
}

export async function getMkatabaData(contractId: string): Promise<MkatabaData | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('contracts')
    .select(
      'contract_number, rider_id, motorcycle_id, start_date, end_date, installment_amount, schedule_type, ' +
        'selected_weekdays, due_day_of_month, payment_deadline_time, ownership_transfers, agreement_details, ' +
        'riders(first_name, middle_name, last_name, phone), ' +
        'motorcycles(make, model, registration_number, chassis_number, engine_number, colour)',
    )
    .eq('id', contractId)
    .maybeSingle();
  if (error) throw new Error(`agreement contract read failed: ${error.message}`);
  if (!data) return null;
  const c = data as unknown as {
    contract_number: string;
    rider_id: string;
    motorcycle_id: string | null;
    start_date: string | null;
    end_date: string | null;
    installment_amount: number;
    schedule_type: string;
    selected_weekdays: number[] | null;
    due_day_of_month: number | null;
    payment_deadline_time: string | null;
    ownership_transfers: boolean;
    agreement_details: unknown;
    riders: { first_name: string; middle_name: string | null; last_name: string; phone: string | null } | null;
    motorcycles: {
      make: string | null;
      model: string | null;
      registration_number: string | null;
      chassis_number: string | null;
      engine_number: string | null;
      colour: string | null;
    } | null;
  };

  const [privRes, guarantorRes, assignmentRes, idCard] = await Promise.all([
    admin
      .from('rider_private_data')
      .select('identity_type, nida_number_encrypted, driving_licence_encrypted, voter_id_encrypted')
      .eq('rider_id', c.rider_id)
      .maybeSingle(),
    admin
      .from('guarantors')
      .select('full_name, phone, relationship, residential_address, nida_number_encrypted')
      .eq('rider_id', c.rider_id)
      .order('created_at', { ascending: true })
      .limit(2),
    c.motorcycle_id
      ? admin
          .from('motorcycle_assignments')
          .select('start_date')
          .eq('rider_id', c.rider_id)
          .eq('motorcycle_id', c.motorcycle_id)
          .order('start_date', { ascending: true })
          .limit(1)
      : Promise.resolve({ data: [], error: null }),
    riderImageForPdf(c.rider_id, 'id_card'),
  ]);
  if (privRes.error) throw new Error(`agreement identity read failed: ${privRes.error.message}`);
  if (guarantorRes.error) throw new Error(`agreement guarantor read failed: ${guarantorRes.error.message}`);
  if (assignmentRes.error) throw new Error(`agreement assignment read failed: ${assignmentRes.error.message}`);

  const priv = privRes.data as {
    identity_type: string | null;
    nida_number_encrypted: string | null;
    driving_licence_encrypted: string | null;
    voter_id_encrypted: string | null;
  } | null;
  // The number that matches the identity type, else whichever is on file.
  const nida = safeDecrypt(priv?.nida_number_encrypted);
  const licence = safeDecrypt(priv?.driving_licence_encrypted);
  const voter = safeDecrypt(priv?.voter_id_encrypted);
  let identityType = priv?.identity_type ?? null;
  let identityNumber: string | null = null;
  if (identityType === 'driving_licence' && licence) identityNumber = licence;
  else if (identityType === 'voter_id' && voter) identityNumber = voter;
  else if (nida) {
    identityType = 'nida';
    identityNumber = formatNida(nida);
  } else if (licence) {
    identityType = 'driving_licence';
    identityNumber = licence;
  } else if (voter) {
    identityType = 'voter_id';
    identityNumber = voter;
  }

  const r = c.riders;
  const name = r ? [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' ').toUpperCase() : 'DEREVA';

  return {
    contractNumber: c.contract_number,
    rider: { name, phone: r?.phone ?? null, identityType, identityNumber },
    idCard,
    motorcycle: c.motorcycles
      ? {
          make: c.motorcycles.make,
          model: c.motorcycles.model,
          registration: c.motorcycles.registration_number,
          chassisNumber: c.motorcycles.chassis_number,
          engineNumber: c.motorcycles.engine_number,
          colour: c.motorcycles.colour,
        }
      : null,
    handoverDate: ((assignmentRes.data ?? []) as { start_date: string }[])[0]?.start_date ?? c.start_date,
    startDate: c.start_date,
    endDate: c.end_date,
    installmentAmount: c.installment_amount,
    scheduleType: c.schedule_type,
    selectedWeekdays: c.selected_weekdays ?? [],
    dueDayOfMonth: c.due_day_of_month,
    paymentDeadlineTime: c.payment_deadline_time,
    ownershipTransfers: c.ownership_transfers,
    guarantors: (
      (guarantorRes.data ?? []) as {
        full_name: string;
        phone: string | null;
        relationship: string | null;
        residential_address: string | null;
        nida_number_encrypted: string | null;
      }[]
    ).map((g) => {
      const n = safeDecrypt(g.nida_number_encrypted);
      return {
        name: g.full_name.toUpperCase(),
        phone: g.phone,
        relationship: g.relationship,
        residence: g.residential_address,
        nidaNumber: n ? formatNida(n) : null,
      };
    }),
    details: readAgreementDetails(c.agreement_details),
  };
}

/**
 * What the agreement will print as BLANK lines, without decrypting anything —
 * shown beside the download button so the owner can complete the record
 * first. Also returns the saved witnesses/condition for the form.
 */
export async function getAgreementReadiness(contractId: string): Promise<{
  details: AgreementDetails;
  missing: string[];
  riderId: string | null;
  motorcycleId: string | null;
} | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('contracts')
    .select(
      'rider_id, motorcycle_id, agreement_details, ' +
        'motorcycles(registration_number, chassis_number, engine_number, colour, make)',
    )
    .eq('id', contractId)
    .maybeSingle();
  if (error) throw new Error(`agreement readiness read failed: ${error.message}`);
  if (!data) return null;
  const c = data as unknown as {
    rider_id: string;
    motorcycle_id: string | null;
    agreement_details: unknown;
    motorcycles: {
      registration_number: string | null;
      chassis_number: string | null;
      engine_number: string | null;
      colour: string | null;
      make: string | null;
    } | null;
  };
  const [priv, guarantors] = await Promise.all([
    admin
      .from('rider_private_data')
      .select('nida_number_encrypted, driving_licence_encrypted, voter_id_encrypted')
      .eq('rider_id', c.rider_id)
      .maybeSingle(),
    admin.from('guarantors').select('id', { count: 'exact', head: true }).eq('rider_id', c.rider_id),
  ]);
  const p = priv.data as {
    nida_number_encrypted: string | null;
    driving_licence_encrypted: string | null;
    voter_id_encrypted: string | null;
  } | null;

  const details = readAgreementDetails(c.agreement_details);
  const missing: string[] = [];
  const m = c.motorcycles;
  if (!m) missing.push('motorcycle');
  else {
    if (!m.make) missing.push('motorcycle make');
    if (!m.registration_number) missing.push('registration number');
    if (!m.chassis_number) missing.push('chassis number');
    if (!m.engine_number) missing.push('engine number');
    if (!m.colour) missing.push('colour');
  }
  if (!p?.nida_number_encrypted && !p?.driving_licence_encrypted && !p?.voter_id_encrypted) {
    missing.push("rider's ID number");
  }
  if (!guarantors.count) missing.push('guarantor');
  if (details.driverWitnesses.length === 0) missing.push("driver's witnesses");

  return { details, missing, riderId: c.rider_id, motorcycleId: c.motorcycle_id };
}
