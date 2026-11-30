import { z } from 'zod';
import { tryNormalizePhone } from '@/lib/auth/phone';

/*
 * A rider's guarantor, entered by the owner (client feedback 2026-11-30).
 *
 * Guarantors used to arrive ONLY through the public application form, and every
 * real rider was entered by hand — so no rider had one, and the performance
 * report and printed agreement both ask for one. Pure, so the rules are tested.
 *
 * The NIDA number is optional and is ENCRYPTED before storage (the same
 * AES-256-GCM as the rider's own). Digits only are stored; the agreement prints
 * them in the card's 8-5-5-2 grouping.
 */
export const guarantorSchema = z.object({
  fullName: z.string().trim().min(2, 'name').max(120, 'name'),
  phone: z
    .string()
    .trim()
    .refine((v) => tryNormalizePhone(v) !== null, 'phone'),
  relationship: z.string().trim().max(60).optional().default(''),
  residence: z.string().trim().max(200).optional().default(''),
  nidaNumber: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((v) => v === '' || /^\d{20}$/.test(v.replace(/[\s-]/g, '')), 'nida'),
});

export type GuarantorInput = z.input<typeof guarantorSchema>;

/** 20 NIDA digits as printed on the card: 19930202-59318-00004-24. */
export function formatNida(value: string): string {
  const d = value.replace(/\D/g, '');
  if (d.length !== 20) return value;
  return `${d.slice(0, 8)}-${d.slice(8, 13)}-${d.slice(13, 18)}-${d.slice(18)}`;
}
