import 'server-only';
import { createServerSupabase } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import { localDateString } from '@/lib/dates/tz';
import { lineAmount } from '@/lib/requisitions/compute';
import {
  isCashbookCategory,
  mapExpenseCategory,
  type BudgetCategory,
  type CashAccount,
  type CashbookCategory,
} from './constants';
import {
  splitPayout,
  type BudgetRow,
  type CashFlow,
  type FleetContract,
  type FleetMotorcycle,
  type FundInfo,
  type RiderContractInfo,
  type ScheduledRow,
} from './compute';

/*
 * Loading the business report (D-058). Everything is read through the
 * signed-in user's session, so RLS decides what a page can see; every table
 * read here has a staff SELECT policy (checked 2026-12-02).
 *
 * Fleet-scale reads are paginated (D-033) and every query error throws — a
 * report built on a silently truncated page is worse than no report.
 */

type Db = Awaited<ReturnType<typeof createServerSupabase>>;

/** The instant the EAT calendar day AFTER `date` begins. */
function endOfDayUtc(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00+03:00`) + 86_400_000).toISOString();
}

function check<T>(res: { data: T | null; error: { message: string } | null }, label: string): T {
  if (res.error) throw new Error(`${label} failed: ${res.error.message}`);
  return (res.data ?? ([] as unknown)) as T;
}

/* ------------------------------------------------------------------------ *
 * Funds
 * ------------------------------------------------------------------------ */

export async function listFunds(db?: Db): Promise<FundInfo[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = check(
    await supabase.from('funds').select('id, code, name, source_type, is_active').order('code'),
    'funds',
  ) as { id: string; code: string; name: string; source_type: string; is_active: boolean }[];
  return rows.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    sourceType: f.source_type,
    isActive: f.is_active,
  }));
}

/* ------------------------------------------------------------------------ *
 * The cash flow stream
 * ------------------------------------------------------------------------ */

/**
 * Every recorded money movement dated on or before `to`, from all six
 * sources, each exactly once. History back to the beginning is needed for
 * opening balances; the volume is small (hundreds of rows a month).
 */
export async function loadCashFlows(to: string, db?: Db): Promise<CashFlow[]> {
  const supabase = db ?? (await createServerSupabase());
  const end = endOfDayUtc(to);
  const funds = await listFunds(supabase);
  const collectionsFund = funds.find((f) => f.sourceType === 'collections' && f.isActive)?.id ?? null;

  const [cashbook, payments, motoExpenses, deptExpenses, requisitions, returns] = await Promise.all([
    fetchAllPages<{
      id: string;
      entry_date: string;
      direction: string;
      category: string;
      amount: number;
      fund_id: string | null;
      account: string;
      reference: string | null;
      motorcycle_id: string | null;
      contract_id: string | null;
      payee: string | null;
      description: string;
    }>(
      (a, b) =>
        supabase
          .from('cashbook_entries')
          .select(
            'id, entry_date, direction, category, amount, fund_id, account, reference, motorcycle_id, contract_id, payee, description',
          )
          .is('voided_at', null)
          .lte('entry_date', to)
          .order('entry_date')
          .order('id')
          .range(a, b),
      { label: 'cashbook' },
    ),
    fetchAllPages<{
      id: string;
      amount: number;
      method: string;
      completed_at: string | null;
      contract_id: string | null;
      riders: { first_name: string; last_name: string } | null;
    }>(
      (a, b) =>
        supabase
          .from('payments')
          .select('id, amount, method, completed_at, contract_id, riders(first_name, last_name)')
          .eq('status', 'completed')
          .lt('completed_at', end)
          .order('completed_at')
          .order('id')
          .range(a, b) as unknown as PromiseLike<{
          data:
            | {
                id: string;
                amount: number;
                method: string;
                completed_at: string | null;
                contract_id: string | null;
                riders: { first_name: string; last_name: string } | null;
              }[]
            | null;
          error: { message: string } | null;
        }>,
      { label: 'business payments' },
    ),
    fetchAllPages<{
      id: string;
      motorcycle_id: string;
      expense_date: string;
      category: string;
      amount: number;
      note: string | null;
    }>(
      (a, b) =>
        supabase
          .from('motorcycle_expenses')
          .select('id, motorcycle_id, expense_date, category, amount, note')
          .lte('expense_date', to)
          .order('expense_date')
          .order('id')
          .range(a, b),
      { label: 'business motorcycle expenses' },
    ),
    // Only spend NOT tied to a purchase request: a request-linked expense is
    // the retirement of money the payout below already counted.
    fetchAllPages<{
      id: string;
      expense_date: string;
      category: string;
      amount: number;
      description: string;
      reference: string | null;
      supplier: string | null;
    }>(
      (a, b) =>
        supabase
          .from('department_expenses')
          .select('id, expense_date, category, amount, description, reference, supplier')
          .is('requisition_id', null)
          .lte('expense_date', to)
          .order('expense_date')
          .order('id')
          .range(a, b),
      { label: 'business department expenses' },
    ),
    fetchAllPages<{
      id: string;
      requisition_number: string;
      title: string;
      requisition_type: string | null;
      payment_marked_at: string | null;
      requisition_items: { category: string; quantity: number; unit_price: number }[];
    }>(
      (a, b) =>
        supabase
          .from('purchase_requisitions')
          .select(
            'id, requisition_number, title, requisition_type, payment_marked_at, requisition_items(category, quantity, unit_price)',
          )
          .eq('payment_status', 'paid')
          .lt('payment_marked_at', end)
          .order('payment_marked_at')
          .order('id')
          .range(a, b) as unknown as PromiseLike<{
          data:
            | {
                id: string;
                requisition_number: string;
                title: string;
                requisition_type: string | null;
                payment_marked_at: string | null;
                requisition_items: { category: string; quantity: number; unit_price: number }[];
              }[]
            | null;
          error: { message: string } | null;
        }>,
      { label: 'business requisition payouts' },
    ),
    fetchAllPages<{
      id: string;
      returned_amount: number;
      decided_at: string | null;
      description: string;
      purchase_requisitions: { requisition_number: string } | null;
    }>(
      (a, b) =>
        supabase
          .from('requisition_retirements')
          .select('id, returned_amount, decided_at, description, purchase_requisitions(requisition_number)')
          .eq('status', 'approved')
          .gt('returned_amount', 0)
          .lt('decided_at', end)
          .order('decided_at')
          .order('id')
          .range(a, b) as unknown as PromiseLike<{
          data:
            | {
                id: string;
                returned_amount: number;
                decided_at: string | null;
                description: string;
                purchase_requisitions: { requisition_number: string } | null;
              }[]
            | null;
          error: { message: string } | null;
        }>,
      { label: 'business requisition returns' },
    ),
  ]);

  const flows: CashFlow[] = [];

  for (const c of cashbook) {
    if (c.direction !== 'in' && c.direction !== 'out') continue;
    if (!isCashbookCategory(c.direction, c.category)) continue; // the DB refuses these; belt and braces
    flows.push({
      id: c.id,
      date: c.entry_date,
      direction: c.direction,
      category: c.category as CashbookCategory,
      amount: c.amount,
      fundId: c.fund_id,
      account: c.account as CashAccount,
      source: 'cashbook',
      reference: c.reference,
      description: c.payee ? `${c.description} — ${c.payee}` : c.description,
      motorcycleId: c.motorcycle_id,
      contractId: c.contract_id,
    });
  }

  for (const p of payments) {
    if (!p.completed_at) continue;
    flows.push({
      id: p.id,
      // The EAT day: a payment settled at 01:00 EAT belongs to that day, not
      // to the previous UTC one.
      date: localDateString(new Date(p.completed_at)),
      direction: 'in',
      category: 'rider_collections',
      amount: p.amount,
      fundId: collectionsFund,
      account: p.method === 'cash' ? 'cash' : 'mobile_wallet',
      source: 'rider_payment',
      reference: null,
      description: p.riders ? `${p.riders.first_name} ${p.riders.last_name}` : 'Rider payment',
      contractId: p.contract_id,
    });
  }

  for (const e of motoExpenses) {
    flows.push({
      id: e.id,
      date: e.expense_date,
      direction: 'out',
      category: mapExpenseCategory(e.category),
      amount: e.amount,
      fundId: null,
      account: null,
      source: 'motorcycle_expense',
      reference: null,
      description: e.note ?? e.category,
      motorcycleId: e.motorcycle_id,
    });
  }

  for (const e of deptExpenses) {
    flows.push({
      id: e.id,
      date: e.expense_date,
      direction: 'out',
      category: mapExpenseCategory(e.category),
      amount: e.amount,
      fundId: null,
      account: null,
      source: 'department_expense',
      reference: e.reference,
      description: e.supplier ? `${e.description} — ${e.supplier}` : e.description,
    });
  }

  for (const r of requisitions) {
    if (!r.payment_marked_at) continue;
    const parts = splitPayout({
      requisitionType: r.requisition_type ?? 'general',
      lines: (r.requisition_items ?? []).map((i) => ({
        category: i.category,
        amount: lineAmount({ quantity: i.quantity, unitPrice: i.unit_price }),
      })),
      mapCategory: mapExpenseCategory,
    });
    parts.forEach((part, i) =>
      flows.push({
        id: parts.length > 1 ? `${r.id}:${i}` : r.id,
        date: localDateString(new Date(r.payment_marked_at as string)),
        direction: 'out',
        category: part.category,
        amount: part.amount,
        fundId: null,
        account: null,
        source: 'requisition_payout',
        reference: r.requisition_number,
        description: r.title,
      }),
    );
  }

  for (const r of returns) {
    if (!r.decided_at) continue;
    flows.push({
      id: r.id,
      date: localDateString(new Date(r.decided_at)),
      direction: 'in',
      category: 'requisition_returns',
      amount: r.returned_amount,
      fundId: null,
      account: null,
      source: 'requisition_return',
      reference: r.purchase_requisitions?.requisition_number ?? null,
      description: r.description,
    });
  }

  return flows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/* ------------------------------------------------------------------------ *
 * Budgets, closes, the rider calendar
 * ------------------------------------------------------------------------ */

export async function loadBudgets(from: string, to: string, db?: Db): Promise<BudgetRow[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = check(
    await supabase
      .from('category_budgets')
      .select('month, category, amount')
      .gte('month', `${from.slice(0, 7)}-01`)
      .lte('month', to)
      .order('month'),
    'budgets',
  ) as { month: string; category: string; amount: number }[];
  return rows.map((r) => ({ month: r.month, category: r.category as BudgetCategory, amount: r.amount }));
}

export type BudgetDetail = BudgetRow & { note: string | null };

export async function loadBudgetDetails(month: string, db?: Db): Promise<BudgetDetail[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = check(
    await supabase.from('category_budgets').select('month, category, amount, note').eq('month', month),
    'budget details',
  ) as { month: string; category: string; amount: number; note: string | null }[];
  return rows.map((r) => ({
    month: r.month,
    category: r.category as BudgetCategory,
    amount: r.amount,
    note: r.note,
  }));
}

export type MonthCloseRow = {
  id: string;
  month: string;
  bankBalance: number | null;
  walletBalance: number | null;
  cashOnHand: number | null;
  notes: string | null;
  nextAction: string | null;
  actionOwner: string | null;
  actionDue: string | null;
  preparedByName: string | null;
  preparedAt: string | null;
  signedOffByName: string | null;
  signedOffAt: string | null;
  signedClosingCash: number | null;
};

export async function loadMonthCloses(from: string, to: string, db?: Db): Promise<MonthCloseRow[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = check(
    await supabase
      .from('month_closes')
      .select(
        'id, month, bank_balance, wallet_balance, cash_on_hand, notes, next_action, action_owner, action_due, prepared_by, prepared_at, signed_off_by, signed_off_at, signed_closing_cash',
      )
      .gte('month', `${from.slice(0, 7)}-01`)
      .lte('month', to)
      .order('month'),
    'month closes',
  ) as {
    id: string;
    month: string;
    bank_balance: number | null;
    wallet_balance: number | null;
    cash_on_hand: number | null;
    notes: string | null;
    next_action: string | null;
    action_owner: string | null;
    action_due: string | null;
    prepared_by: string | null;
    prepared_at: string | null;
    signed_off_by: string | null;
    signed_off_at: string | null;
    signed_closing_cash: number | null;
  }[];
  const names = await staffNames(
    supabase,
    rows.flatMap((r) => [r.prepared_by, r.signed_off_by]).filter((v): v is string => Boolean(v)),
  );
  // bigint columns arrive as numbers below 2^53 — far beyond any TZS balance.
  const num = (v: number | string | null) => (v === null ? null : Number(v));
  return rows.map((r) => ({
    id: r.id,
    month: r.month,
    bankBalance: num(r.bank_balance),
    walletBalance: num(r.wallet_balance),
    cashOnHand: num(r.cash_on_hand),
    notes: r.notes,
    nextAction: r.next_action,
    actionOwner: r.action_owner,
    actionDue: r.action_due,
    preparedByName: r.prepared_by ? (names.get(r.prepared_by) ?? 'Staff') : null,
    preparedAt: r.prepared_at,
    signedOffByName: r.signed_off_by ? (names.get(r.signed_off_by) ?? 'Owner') : null,
    signedOffAt: r.signed_off_at,
    signedClosingCash: num(r.signed_closing_cash),
  }));
}

async function staffNames(supabase: Db, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = check(
    await supabase.from('profiles').select('id, full_name, email').in('id', unique),
    'staff names',
  ) as { id: string; full_name: string | null; email: string | null }[];
  return new Map(rows.map((p) => [p.id, p.full_name || p.email || 'Staff']));
}

/**
 * Every rider instalment a rider actually owes, due on or before `to`:
 * cancelled, postponed (replaced by a new day) and exempted (waived) days are
 * left out. Paid days stay in — they were owed, and paying them is what the
 * collections column records.
 */
export async function loadScheduled(to: string, db?: Db, from?: string): Promise<ScheduledRow[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = await fetchAllPages<{ contract_id: string; due_date: string; amount_due: number }>(
    (a, b) => {
      let q = supabase
        .from('payment_obligations')
        .select('contract_id, due_date, amount_due')
        .in('status', ['scheduled', 'due', 'overdue', 'paid', 'paid_in_advance'])
        .lte('due_date', to);
      // A caller that needs only one window (the dashboard card: this month)
      // says so, instead of paging through the whole history every load.
      if (from) q = q.gte('due_date', from);
      return q.order('due_date').order('id').range(a, b);
    },
    { label: 'business scheduled instalments' },
  );
  return rows.map((r) => ({ contractId: r.contract_id, dueDate: r.due_date, amount: r.amount_due }));
}

/* ------------------------------------------------------------------------ *
 * Contracts, riders, motorcycles
 * ------------------------------------------------------------------------ */

type ContractRaw = {
  id: string;
  contract_number: string;
  rider_id: string;
  motorcycle_id: string | null;
  status: string;
  start_date: string | null;
  end_date: string | null;
  daily_rate: number | null;
  installment_amount: number | null;
};

async function loadPeople(supabase: Db) {
  const [contracts, riders, motorcycles, funds] = await Promise.all([
    fetchAllPages<ContractRaw>(
      (a, b) =>
        supabase
          .from('contracts')
          .select('id, contract_number, rider_id, motorcycle_id, status, start_date, end_date, daily_rate, installment_amount')
          .order('contract_number')
          .range(a, b),
      { label: 'business contracts' },
    ),
    fetchAllPages<{ id: string; first_name: string; last_name: string; rider_number: string }>(
      (a, b) =>
        supabase.from('riders').select('id, first_name, last_name, rider_number').order('id').range(a, b),
      { label: 'business riders' },
    ),
    fetchAllPages<{
      id: string;
      motorcycle_number: string | null;
      registration_number: string | null;
      make: string | null;
      model: string | null;
      status: string;
      purchase_date: string | null;
      purchase_cost: number | null;
      purchase_fund_id: string | null;
    }>(
      (a, b) =>
        supabase
          .from('motorcycles')
          .select(
            'id, motorcycle_number, registration_number, make, model, status, purchase_date, purchase_cost, purchase_fund_id',
          )
          .order('id')
          .range(a, b),
      { label: 'business motorcycles' },
    ),
    listFunds(supabase),
  ]);
  return { contracts, riders, motorcycles, funds };
}

const motoLabel = (m: { motorcycle_number: string | null; registration_number: string | null } | undefined) =>
  m ? (m.motorcycle_number ?? m.registration_number ?? '—') : '—';

export async function loadRiderContracts(db?: Db): Promise<RiderContractInfo[]> {
  const supabase = db ?? (await createServerSupabase());
  const { contracts, riders, motorcycles } = await loadPeople(supabase);
  const riderById = new Map(riders.map((r) => [r.id, r]));
  const motoById = new Map(motorcycles.map((m) => [m.id, m]));
  return contracts.map((c) => {
    const r = riderById.get(c.rider_id);
    return {
      id: c.id,
      contractNumber: c.contract_number,
      riderName: r ? `${r.first_name} ${r.last_name}` : '—',
      riderNumber: r?.rider_number ?? '—',
      motorcycleLabel: motoLabel(c.motorcycle_id ? motoById.get(c.motorcycle_id) : undefined),
      status: c.status,
    };
  });
}

export type FleetData = {
  motorcycles: FleetMotorcycle[];
  contracts: FleetContract[];
  contractTotals: Map<string, number>;
  purchaseCash: Map<string, number>;
  /** For the purchase-details form. */
  motorcycleOptions: { id: string; label: string }[];
  funds: FundInfo[];
};

export async function loadFleet(db?: Db): Promise<FleetData> {
  const supabase = db ?? (await createServerSupabase());
  const { contracts, riders, motorcycles, funds } = await loadPeople(supabase);
  const [lease, assignments, purchaseLines] = await Promise.all([
    fetchAllPages<{ contract_id: string; amount_due: number }>(
      (a, b) =>
        supabase
          .from('payment_obligations')
          .select('contract_id, amount_due')
          .eq('kind', 'lease')
          .in('status', ['scheduled', 'due', 'overdue', 'paid', 'paid_in_advance'])
          .order('id')
          .range(a, b),
      { label: 'fleet contract totals' },
    ),
    fetchAllPages<{ rider_id: string; motorcycle_id: string; start_date: string }>(
      (a, b) =>
        supabase
          .from('motorcycle_assignments')
          .select('rider_id, motorcycle_id, start_date')
          .order('start_date')
          .order('id')
          .range(a, b),
      { label: 'fleet assignments' },
    ),
    fetchAllPages<{ motorcycle_id: string; amount: number }>(
      (a, b) =>
        supabase
          .from('cashbook_entries')
          .select('motorcycle_id, amount')
          .eq('category', 'motorcycle_purchase')
          .is('voided_at', null)
          .not('motorcycle_id', 'is', null)
          .order('id')
          .range(a, b),
      { label: 'fleet purchase cash' },
    ),
  ]);

  const contractTotals = new Map<string, number>();
  for (const o of lease) contractTotals.set(o.contract_id, (contractTotals.get(o.contract_id) ?? 0) + o.amount_due);
  const purchaseCash = new Map<string, number>();
  for (const l of purchaseLines) purchaseCash.set(l.motorcycle_id, (purchaseCash.get(l.motorcycle_id) ?? 0) + l.amount);

  // Handover = the first time this rider took this machine (the performance
  // report's rule), else the contract start.
  const firstAssignment = new Map<string, string>();
  for (const a of assignments) {
    const key = `${a.rider_id}:${a.motorcycle_id}`;
    if (!firstAssignment.has(key)) firstAssignment.set(key, a.start_date);
  }

  const riderById = new Map(riders.map((r) => [r.id, r]));
  const fundCode = new Map(funds.map((f) => [f.id, f.code]));

  return {
    motorcycles: motorcycles.map((m) => ({
      id: m.id,
      code: motoLabel(m),
      plate: m.registration_number,
      makeModel: [m.make, m.model].filter(Boolean).join(' ') || '—',
      status: m.status,
      purchaseDate: m.purchase_date,
      purchaseCost: m.purchase_cost,
      purchaseFundCode: m.purchase_fund_id ? (fundCode.get(m.purchase_fund_id) ?? null) : null,
    })),
    contracts: contracts.map((c) => {
      const r = riderById.get(c.rider_id);
      return {
        id: c.id,
        contractNumber: c.contract_number,
        motorcycleId: c.motorcycle_id,
        riderName: r ? `${r.first_name} ${r.last_name}` : '—',
        riderNumber: r?.rider_number ?? '—',
        startDate: c.start_date,
        endDate: c.end_date,
        dailyRate: c.daily_rate,
        status: c.status,
        handoverDate:
          (c.motorcycle_id ? firstAssignment.get(`${c.rider_id}:${c.motorcycle_id}`) : undefined) ??
          c.start_date,
      };
    }),
    contractTotals,
    purchaseCash,
    motorcycleOptions: motorcycles
      .map((m) => ({ id: m.id, label: `${motoLabel(m)}${m.registration_number && m.motorcycle_number ? ` · ${m.registration_number}` : ''}` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    funds,
  };
}

/* ------------------------------------------------------------------------ *
 * The cashbook register (including void lines, for the audit trail)
 * ------------------------------------------------------------------------ */

export type CashbookLine = {
  id: string;
  date: string;
  direction: 'in' | 'out';
  category: CashbookCategory;
  amount: number;
  fundCode: string | null;
  account: CashAccount;
  reference: string | null;
  bikeOrContract: string | null;
  payee: string | null;
  description: string;
  createdById: string | null;
  createdByName: string | null;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
};

export async function loadCashbookLines(from: string, to: string, db?: Db): Promise<CashbookLine[]> {
  const supabase = db ?? (await createServerSupabase());
  const [rows, funds, motorcycles, contracts] = await Promise.all([
    fetchAllPages<{
      id: string;
      entry_date: string;
      direction: string;
      category: string;
      amount: number;
      fund_id: string | null;
      account: string;
      reference: string | null;
      motorcycle_id: string | null;
      contract_id: string | null;
      payee: string | null;
      description: string;
      created_by: string | null;
      voided_at: string | null;
      voided_by: string | null;
      void_reason: string | null;
    }>(
      (a, b) =>
        supabase
          .from('cashbook_entries')
          .select(
            'id, entry_date, direction, category, amount, fund_id, account, reference, motorcycle_id, contract_id, payee, description, created_by, voided_at, voided_by, void_reason',
          )
          .gte('entry_date', from)
          .lte('entry_date', to)
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(a, b),
      { label: 'cashbook lines' },
    ),
    listFunds(supabase),
    supabase.from('motorcycles').select('id, motorcycle_number, registration_number'),
    supabase.from('contracts').select('id, contract_number'),
  ]);
  const motoRows = check(motorcycles, 'cashbook motorcycles') as {
    id: string;
    motorcycle_number: string | null;
    registration_number: string | null;
  }[];
  const contractRows = check(contracts, 'cashbook contracts') as { id: string; contract_number: string }[];
  const fundCode = new Map(funds.map((f) => [f.id, f.code]));
  const motoById = new Map(motoRows.map((m) => [m.id, motoLabel(m)]));
  const contractById = new Map(contractRows.map((c) => [c.id, c.contract_number]));
  const names = await staffNames(
    supabase,
    rows.flatMap((r) => [r.created_by, r.voided_by]).filter((v): v is string => Boolean(v)),
  );
  return rows.map((r) => ({
    id: r.id,
    date: r.entry_date,
    direction: r.direction === 'in' ? 'in' : 'out',
    category: r.category as CashbookCategory,
    amount: r.amount,
    fundCode: r.fund_id ? (fundCode.get(r.fund_id) ?? null) : null,
    account: r.account as CashAccount,
    reference: r.reference,
    bikeOrContract:
      [r.motorcycle_id ? motoById.get(r.motorcycle_id) : null, r.contract_id ? contractById.get(r.contract_id) : null]
        .filter(Boolean)
        .join(' · ') || null,
    payee: r.payee,
    description: r.description,
    createdById: r.created_by,
    createdByName: r.created_by ? (names.get(r.created_by) ?? 'Staff') : null,
    voidedAt: r.voided_at,
    voidedByName: r.voided_by ? (names.get(r.voided_by) ?? 'Staff') : null,
    voidReason: r.void_reason,
  }));
}

/** Which fund paid for each machine — the Funds view's "what it funded". */
export async function loadMotorcycleFunds(db?: Db): Promise<{ code: string; purchaseFundId: string | null }[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = check(
    await supabase
      .from('motorcycles')
      .select('motorcycle_number, registration_number, purchase_fund_id')
      .not('purchase_fund_id', 'is', null),
    'motorcycle funds',
  ) as { motorcycle_number: string | null; registration_number: string | null; purchase_fund_id: string | null }[];
  return rows.map((m) => ({ code: motoLabel(m), purchaseFundId: m.purchase_fund_id }));
}

/** Contract choices for the cashbook form. */
export async function listContractOptions(db?: Db): Promise<{ id: string; label: string }[]> {
  const supabase = db ?? (await createServerSupabase());
  const contracts = await loadRiderContracts(supabase);
  return contracts
    .map((c) => ({ id: c.id, label: `${c.contractNumber} · ${c.riderName}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The month's close row, if one exists. */
export async function loadMonthClose(month: string, db?: Db): Promise<MonthCloseRow | null> {
  return (await loadMonthCloses(month, month, db))[0] ?? null;
}

/** Motorcycle choices (with purchase details) for the cashbook and fleet forms. */
export async function listMotorcycleOptions(db?: Db): Promise<
  { id: string; label: string; purchaseDate: string | null; purchaseCost: number | null; fundId: string | null }[]
> {
  const supabase = db ?? (await createServerSupabase());
  const rows = await fetchAllPages<{
    id: string;
    motorcycle_number: string | null;
    registration_number: string | null;
    purchase_date: string | null;
    purchase_cost: number | null;
    purchase_fund_id: string | null;
  }>(
    (a, b) =>
      supabase
        .from('motorcycles')
        .select('id, motorcycle_number, registration_number, purchase_date, purchase_cost, purchase_fund_id')
        .order('id')
        .range(a, b),
    { label: 'motorcycle options' },
  );
  return rows
    .map((m) => ({
      id: m.id,
      label: `${motoLabel(m)}${m.registration_number && m.motorcycle_number ? ` · ${m.registration_number}` : ''}`,
      purchaseDate: m.purchase_date,
      purchaseCost: m.purchase_cost,
      fundId: m.purchase_fund_id,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Budget lines with their notes for a range of months (the Budget sheet). */
export async function loadBudgetDetailsRange(from: string, to: string, db?: Db): Promise<BudgetDetail[]> {
  const supabase = db ?? (await createServerSupabase());
  const rows = check(
    await supabase
      .from('category_budgets')
      .select('month, category, amount, note')
      .gte('month', `${from.slice(0, 7)}-01`)
      .lte('month', to)
      .order('month')
      .order('category'),
    'budget range',
  ) as { month: string; category: string; amount: number; note: string | null }[];
  return rows.map((r) => ({ month: r.month, category: r.category as BudgetCategory, amount: r.amount, note: r.note }));
}
