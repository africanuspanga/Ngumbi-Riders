import { z } from 'zod';
import { tryNormalizePhone } from '@/lib/auth/phone';

/*
 * A lead left on the public /about-us page (client feedback 2026-11-30):
 * a driver who wants to work with Ng'umbi Riders, or a business that wants
 * this system for its own fleet. Pure, so the rules are tested.
 *
 * `website` is a honeypot: the field is hidden from people, so anything typed
 * into it came from a bot, and the endpoint accepts it silently and drops it.
 */
export const LEAD_KINDS = ['rider', 'system'] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

export const leadSchema = z.object({
  kind: z.enum(LEAD_KINDS),
  fullName: z.string().trim().min(2, 'name').max(120, 'name'),
  phone: z
    .string()
    .trim()
    .refine((v) => tryNormalizePhone(v) !== null, 'phone'),
  message: z.string().trim().max(500, 'message').optional().default(''),
  website: z.string().optional().default(''),
});

export type LeadInput = z.input<typeof leadSchema>;

export const OWNER_CONTACT_PHONE = '+255753522155';
export const OWNER_CONTACT_DISPLAY = '+255 753 522 155';
