import { z } from 'zod';
import {
  ACCOUNTS,
  BUDGET_CATEGORIES,
  CASHBOOK_IN_CATEGORIES,
  CASHBOOK_OUT_CATEGORIES,
  FUND_SOURCE_TYPES,
  isCashbookCategory,
} from './constants';

/*
 * Business report input schemas (D-058). The server action re-parses every
 * payload with these; the forms send plain values (no react-hook-form here),
 * so numbers are coerced from the strings an <input> hands over.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date');
const monthStart = z.string().regex(/^\d{4}-\d{2}-01$/, 'Use the first day of the month');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const optionalUuid = z
  .union([z.string().uuid(), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

/** Whole TZS, at most 2 billion per line (the integer column's range). */
const amount = z.coerce
  .number({ message: 'Enter an amount' })
  .int('Whole shillings only')
  .positive('Enter an amount above zero')
  .max(2_000_000_000, 'That amount is too large for one line');

/** A counted balance: may be negative (an overdraft), never fractional. */
const balance = z
  .union([z.literal(''), z.null(), z.coerce.number().int('Whole shillings only')])
  .optional()
  .transform((v) => (v === '' || v === null || v === undefined ? null : v));

export const cashbookEntrySchema = z
  .object({
    entryDate: isoDate,
    direction: z.enum(['in', 'out']),
    category: z.enum([...CASHBOOK_IN_CATEGORIES, ...CASHBOOK_OUT_CATEGORIES], {
      message: 'Choose a category',
    }),
    amount,
    fundId: optionalUuid,
    account: z.enum(ACCOUNTS, { message: 'Choose bank, wallet or cash' }),
    reference: optionalText(120),
    motorcycleId: optionalUuid,
    contractId: optionalUuid,
    payee: optionalText(200),
    description: z.string().trim().min(2, 'Say what it was for').max(500),
  })
  .refine((v) => isCashbookCategory(v.direction, v.category), {
    message: 'That category does not belong on this side of the cashbook',
    path: ['category'],
  })
  .refine((v) => !['transfer_in', 'transfer_out'].includes(v.category) || v.fundId !== null, {
    message: 'A transfer moves money between funds — choose the fund',
    path: ['fundId'],
  });
export type CashbookEntryInput = z.infer<typeof cashbookEntrySchema>;

export const voidCashbookSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(5, 'Give the reason (at least 5 characters)').max(500),
});

export const fundSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9_-]{0,15}$/, 'Use up to 16 capitals, digits, - or _'),
  name: z.string().trim().min(2, 'Name the fund').max(120),
  sourceType: z.enum(FUND_SOURCE_TYPES, { message: 'Choose where the money came from' }),
  description: optionalText(1000),
});

export const fundActiveSchema = z.object({ id: z.string().uuid(), isActive: z.boolean() });

export const budgetSaveSchema = z.object({
  month: monthStart,
  entries: z
    .array(
      z.object({
        category: z.enum(BUDGET_CATEGORIES),
        // Blank = no budget for that category (deleted), which the report
        // shows as "not set" rather than as a budget of zero.
        amount: z
          .union([z.literal(''), z.null(), z.coerce.number().int('Whole shillings only').min(0)])
          .optional()
          .transform((v) => (v === '' || v === null || v === undefined ? null : v)),
        note: optionalText(300),
      }),
    )
    .max(BUDGET_CATEGORIES.length),
});

export const monthCloseSchema = z.object({
  month: monthStart,
  bankBalance: balance,
  walletBalance: balance,
  cashOnHand: balance,
  notes: optionalText(2000),
  nextAction: optionalText(500),
  actionOwner: optionalText(120),
  actionDue: z
    .union([isoDate, z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null)),
});

export const monthOnlySchema = z.object({ month: monthStart });

export const reopenSchema = z.object({
  month: monthStart,
  reason: z.string().trim().min(5, 'Give the reason (at least 5 characters)').max(500),
});

export const motorcyclePurchaseSchema = z.object({
  motorcycleId: z.string().uuid('Choose a motorcycle'),
  purchaseDate: z
    .union([isoDate, z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null)),
  purchaseCost: z
    .union([z.literal(''), z.null(), z.coerce.number().int('Whole shillings only').positive()])
    .optional()
    .transform((v) => (v === '' || v === null || v === undefined ? null : v)),
  fundId: optionalUuid,
});
