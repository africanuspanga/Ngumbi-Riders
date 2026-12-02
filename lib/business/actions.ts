'use server';

import { revalidatePath } from 'next/cache';
import { checkPermission } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { writeAudit } from '@/lib/audit/audit';
import { localDateString } from '@/lib/dates/tz';
import { monthPeriod } from './compute';
import { computedClosingCash } from './report';
import {
  budgetSaveSchema,
  cashbookEntrySchema,
  fundActiveSchema,
  fundSchema,
  monthCloseSchema,
  monthOnlySchema,
  motorcyclePurchaseSchema,
  reopenSchema,
  voidCashbookSchema,
} from './validation';

/*
 * Business report writes (D-058).
 *
 *   cashbook.record / cashbook.void   owner AND accountant — bookkeeping is
 *                                     finance's job. An accountant may void
 *                                     only a line THEY entered.
 *   funds.write, budgets.write        owner only — where the money comes
 *                                     from and what it may be spent on.
 *   month_close.prepare               owner and accountant count the balances.
 *   month_close.signoff               owner only: sign off, and reopen.
 *
 * The four 0042 tables revoke writes from `authenticated`, so every change
 * goes through here, after the permission check, on the service role. The
 * database still has the last word: a signed-off month refuses new and voided
 * cashbook lines whatever this file thinks.
 */

export type BusinessActionResult = { ok: true } | { ok: false; error: string };

function revalidateBusiness() {
  revalidatePath('/owner/business');
  revalidatePath('/accountant/business');
  revalidatePath('/owner');
}

/** Translate the 0042 guards into something a form can say. */
function dbError(message: string | undefined): string {
  const m = message ?? '';
  if (m.includes('signed off')) return 'month_signed_off';
  if (m.includes('already void')) return 'already_void';
  if (m.includes('signoff_needs_counts')) return 'counts_missing';
  return 'server_error';
}

/* ------------------------------------------------------------------------ *
 * Cashbook
 * ------------------------------------------------------------------------ */

export async function recordCashbookEntry(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('cashbook.record');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = cashbookEntrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };
  const v = parsed.data;
  // Cash is recorded when it moves. A future date would put money in the
  // books that has not moved yet.
  if (v.entryDate > localDateString()) return { ok: false, error: 'future_date' };

  const admin = createAdminClient();
  if (v.fundId) {
    const { data: fund, error } = await admin.from('funds').select('is_active').eq('id', v.fundId).maybeSingle();
    if (error) return { ok: false, error: 'server_error' };
    if (!fund || !fund.is_active) return { ok: false, error: 'fund_inactive' };
  }

  const { data, error } = await admin
    .from('cashbook_entries')
    .insert({
      entry_date: v.entryDate,
      direction: v.direction,
      category: v.category,
      amount: v.amount,
      fund_id: v.fundId,
      account: v.account,
      reference: v.reference,
      motorcycle_id: v.motorcycleId,
      contract_id: v.contractId,
      payee: v.payee,
      description: v.description,
      created_by: actor.userId,
    })
    .select('id')
    .single();
  if (error || !data) return { ok: false, error: dbError(error?.message) };

  await writeAudit({
    actorId: actor.userId,
    actorRole: actor.role === 'owner' ? 'owner' : 'accountant',
    action: 'cashbook.recorded',
    entityType: 'cashbook_entry',
    entityId: data.id,
    metadata: { date: v.entryDate, direction: v.direction, category: v.category, amount: v.amount },
  });
  revalidateBusiness();
  return { ok: true };
}

export async function voidCashbookEntry(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('cashbook.void');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = voidCashbookSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };

  const admin = createAdminClient();
  const { data: line, error: readErr } = await admin
    .from('cashbook_entries')
    .select('id, created_by, voided_at, entry_date, category, amount')
    .eq('id', parsed.data.id)
    .maybeSingle();
  if (readErr) return { ok: false, error: 'server_error' };
  if (!line) return { ok: false, error: 'not_found' };
  if (line.voided_at) return { ok: false, error: 'already_void' };
  if (actor.role !== 'owner' && line.created_by !== actor.userId) return { ok: false, error: 'not_your_line' };

  const { data: updated, error } = await admin
    .from('cashbook_entries')
    .update({ voided_at: new Date().toISOString(), voided_by: actor.userId, void_reason: parsed.data.reason })
    .eq('id', line.id)
    .is('voided_at', null)
    .select('id');
  if (error) return { ok: false, error: dbError(error.message) };
  if (!updated || updated.length === 0) return { ok: false, error: 'already_void' };

  await writeAudit({
    actorId: actor.userId,
    actorRole: actor.role === 'owner' ? 'owner' : 'accountant',
    action: 'cashbook.voided',
    entityType: 'cashbook_entry',
    entityId: line.id,
    metadata: { reason: parsed.data.reason, date: line.entry_date, category: line.category, amount: line.amount },
  });
  revalidateBusiness();
  return { ok: true };
}

/* ------------------------------------------------------------------------ *
 * Funds
 * ------------------------------------------------------------------------ */

export async function createFund(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('funds.write');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = fundSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };
  const v = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('funds')
    .insert({ code: v.code, name: v.name, source_type: v.sourceType, description: v.description, created_by: actor.userId })
    .select('id')
    .single();
  if (error || !data) {
    if (error?.code === '23505') {
      return { ok: false, error: error.message.includes('collections') ? 'collections_exists' : 'code_taken' };
    }
    return { ok: false, error: 'server_error' };
  }
  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'fund.created',
    entityType: 'fund',
    entityId: data.id,
    metadata: { code: v.code, name: v.name, sourceType: v.sourceType },
  });
  revalidateBusiness();
  return { ok: true };
}

export async function setFundActive(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('funds.write');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = fundActiveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'validation' };

  const admin = createAdminClient();
  const { error } = await admin.from('funds').update({ is_active: parsed.data.isActive }).eq('id', parsed.data.id);
  if (error) {
    return { ok: false, error: error.code === '23505' ? 'collections_exists' : 'server_error' };
  }
  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: parsed.data.isActive ? 'fund.activated' : 'fund.deactivated',
    entityType: 'fund',
    entityId: parsed.data.id,
  });
  revalidateBusiness();
  return { ok: true };
}

/* ------------------------------------------------------------------------ *
 * Budgets
 * ------------------------------------------------------------------------ */

export async function saveCategoryBudgets(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('budgets.write');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = budgetSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };
  const { month, entries } = parsed.data;

  const admin = createAdminClient();
  const set = entries.filter((e) => e.amount !== null);
  const cleared = entries.filter((e) => e.amount === null).map((e) => e.category);

  if (set.length > 0) {
    const { error } = await admin.from('category_budgets').upsert(
      set.map((e) => ({
        month,
        category: e.category,
        amount: e.amount as number,
        note: e.note,
        created_by: actor.userId,
        updated_by: actor.userId,
      })),
      { onConflict: 'month,category' },
    );
    if (error) return { ok: false, error: 'server_error' };
  }
  if (cleared.length > 0) {
    const { error } = await admin.from('category_budgets').delete().eq('month', month).in('category', cleared);
    if (error) return { ok: false, error: 'server_error' };
  }

  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'budget.saved',
    entityType: 'category_budget',
    entityId: null,
    metadata: { month, set: set.map((e) => [e.category, e.amount]), cleared },
  });
  revalidateBusiness();
  return { ok: true };
}

/* ------------------------------------------------------------------------ *
 * Month close
 * ------------------------------------------------------------------------ */

export async function saveMonthClose(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('month_close.prepare');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = monthCloseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };
  const v = parsed.data;
  if (v.month > localDateString()) return { ok: false, error: 'future_month' };

  const admin = createAdminClient();
  const { data: existing, error: readErr } = await admin
    .from('month_closes')
    .select('id, signed_off_at')
    .eq('month', v.month)
    .maybeSingle();
  if (readErr) return { ok: false, error: 'server_error' };
  if (existing?.signed_off_at) return { ok: false, error: 'month_signed_off' };

  const values = {
    bank_balance: v.bankBalance,
    wallet_balance: v.walletBalance,
    cash_on_hand: v.cashOnHand,
    notes: v.notes,
    next_action: v.nextAction,
    action_owner: v.actionOwner,
    action_due: v.actionDue,
    prepared_by: actor.userId,
    prepared_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await admin.from('month_closes').update(values).eq('id', existing.id).is('signed_off_at', null)
    : await admin.from('month_closes').insert({ month: v.month, ...values });
  if (error) return { ok: false, error: dbError(error.message) };

  await writeAudit({
    actorId: actor.userId,
    actorRole: actor.role === 'owner' ? 'owner' : 'accountant',
    action: 'month_close.prepared',
    entityType: 'month_close',
    entityId: existing?.id ?? null,
    metadata: { month: v.month, bank: v.bankBalance, wallet: v.walletBalance, cash: v.cashOnHand },
  });
  revalidateBusiness();
  return { ok: true };
}

export async function signOffMonthClose(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('month_close.signoff');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = monthOnlySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'validation' };
  const { month } = parsed.data;
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  // Signing off freezes the month's cashbook, so the month must be over.
  if (monthPeriod(year, mon).to >= localDateString()) return { ok: false, error: 'month_not_over' };

  const admin = createAdminClient();
  const { data: close, error: readErr } = await admin
    .from('month_closes')
    .select('id, signed_off_at, bank_balance, wallet_balance, cash_on_hand')
    .eq('month', month)
    .maybeSingle();
  if (readErr) return { ok: false, error: 'server_error' };
  if (!close) return { ok: false, error: 'counts_missing' };
  if (close.signed_off_at) return { ok: false, error: 'month_signed_off' };
  if (close.bank_balance === null || close.wallet_balance === null || close.cash_on_hand === null) {
    return { ok: false, error: 'counts_missing' };
  }

  // The figure the owner attests to is computed HERE, never sent by the page.
  const closing = await computedClosingCash(year, mon);

  const { data: updated, error } = await admin
    .from('month_closes')
    .update({ signed_off_at: new Date().toISOString(), signed_off_by: actor.userId, signed_closing_cash: closing })
    .eq('id', close.id)
    .is('signed_off_at', null)
    .select('id');
  if (error) return { ok: false, error: dbError(error.message) };
  if (!updated || updated.length === 0) return { ok: false, error: 'month_signed_off' };

  const counted = Number(close.bank_balance) + Number(close.wallet_balance) + Number(close.cash_on_hand);
  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'month_close.signed_off',
    entityType: 'month_close',
    entityId: close.id,
    metadata: { month, closingCash: closing, counted, difference: counted - closing },
  });
  revalidateBusiness();
  return { ok: true };
}

export async function reopenMonthClose(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('month_close.signoff');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = reopenSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };

  const admin = createAdminClient();
  const { data: close, error: readErr } = await admin
    .from('month_closes')
    .select('id, signed_off_at, signed_off_by, signed_closing_cash')
    .eq('month', parsed.data.month)
    .maybeSingle();
  if (readErr) return { ok: false, error: 'server_error' };
  if (!close || !close.signed_off_at) return { ok: false, error: 'not_signed_off' };

  // Audit BEFORE unlocking (the D-045 amendment rule): if the audit write
  // fails, the month stays signed off.
  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'month_close.reopened',
    entityType: 'month_close',
    entityId: close.id,
    metadata: {
      month: parsed.data.month,
      reason: parsed.data.reason,
      previouslySignedAt: close.signed_off_at,
      previouslySignedBy: close.signed_off_by,
      previouslySignedClosingCash: close.signed_closing_cash,
    },
  });
  const { error } = await admin
    .from('month_closes')
    .update({ signed_off_at: null, signed_off_by: null, signed_closing_cash: null })
    .eq('id', close.id);
  if (error) return { ok: false, error: dbError(error.message) };
  revalidateBusiness();
  return { ok: true };
}

/* ------------------------------------------------------------------------ *
 * Fleet — the purchase register
 * ------------------------------------------------------------------------ */

export async function setMotorcyclePurchase(input: unknown): Promise<BusinessActionResult> {
  const actor = await checkPermission('motorcycles.write');
  if (!actor) return { ok: false, error: 'forbidden' };
  const parsed = motorcyclePurchaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'validation' };
  const v = parsed.data;
  if (v.purchaseDate && v.purchaseDate > localDateString()) return { ok: false, error: 'future_date' };

  const admin = createAdminClient();
  const { data: before, error: readErr } = await admin
    .from('motorcycles')
    .select('purchase_date, purchase_cost, purchase_fund_id')
    .eq('id', v.motorcycleId)
    .maybeSingle();
  if (readErr) return { ok: false, error: 'server_error' };
  if (!before) return { ok: false, error: 'not_found' };

  const { error } = await admin
    .from('motorcycles')
    .update({ purchase_date: v.purchaseDate, purchase_cost: v.purchaseCost, purchase_fund_id: v.fundId })
    .eq('id', v.motorcycleId);
  if (error) return { ok: false, error: 'server_error' };

  await writeAudit({
    actorId: actor.userId,
    actorRole: 'owner',
    action: 'motorcycle.purchase_recorded',
    entityType: 'motorcycle',
    entityId: v.motorcycleId,
    metadata: { before, after: { purchase_date: v.purchaseDate, purchase_cost: v.purchaseCost, purchase_fund_id: v.fundId } },
  });
  revalidateBusiness();
  revalidatePath(`/owner/motorcycles/${v.motorcycleId}`);
  return { ok: true };
}
