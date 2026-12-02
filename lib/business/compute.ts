/*
 * The business report, as pure arithmetic (client request 2026-12-02, D-058).
 *
 * Everything on the Monthly, Annual, Funds, Riders, Fleet and Month Close
 * screens — and in the downloaded workbook — is computed here from plain
 * rows, so the screen and the file cannot disagree and every rule is tested
 * without a database.
 *
 * ONE STREAM OF CASH FLOWS
 *
 * The loader (lib/business/queries.ts) turns six ledgers into one list of
 * `CashFlow`s, each exactly once:
 *
 *   cashbook line            as typed (capital, loans, rent, salaries, …)
 *   completed rider payment  IN  · rider_collections · the collections fund
 *   motorcycle expense       OUT · mapped from its category
 *   department expense       OUT · only when NOT tied to a purchase request
 *   purchase request paid    OUT · split by its lines' categories, on the day
 *                                  it was marked paid
 *   cash returned at retirement  IN · requisition_returns
 *
 * A department expense written at retirement is the SAME money as the request
 * payout it accounts for, so it is left out — counting both would double every
 * purchase (rule 17). This is a CASH report: money is counted when it moves,
 * not when it is approved or owed.
 *
 * BALANCES START AT THE OPENING BALANCE
 *
 * Rider payments have been recorded since July 2026; rent, salaries and
 * capital were never typed in. A closing-cash figure summed over all history
 * would be fiction. So balances (opening/closing cash, fund balances) start at
 * the earliest "Opening cash" cashbook line: flows dated before it are left
 * out of balances, and the statement says how much was left out. Until an
 * opening line exists, balances run over every recorded flow and the page
 * says so. The activity lines (what came in, what went out) always show every
 * flow in the period.
 */

import {
  BUDGET_CATEGORIES,
  CAPITAL_OUT_CATEGORIES,
  OPERATING_COST_CATEGORIES,
  type BudgetCategory,
  type CashAccount,
  type FlowCategory,
  type FlowSource,
  type RiderAction,
} from './constants';

export type CashFlow = {
  /** Source row id; a split purchase request gets one flow per category. */
  id: string;
  /** EAT calendar day the money moved, YYYY-MM-DD. */
  date: string;
  direction: 'in' | 'out';
  category: FlowCategory;
  /** Positive integer TZS. */
  amount: number;
  fundId: string | null;
  account: CashAccount | null;
  source: FlowSource;
  reference: string | null;
  description: string;
  motorcycleId?: string | null;
  contractId?: string | null;
};

/** Inclusive calendar range. */
export type Period = { from: string; to: string };

/* ------------------------------------------------------------------------ *
 * Calendar helpers — calendar dates are strings, never timezone-converted.
 * ------------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, '0');

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthPeriod(year: number, month: number): Period {
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`,
  };
}

export function yearPeriod(year: number): Period {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** First day of the month a date falls in. */
export function monthOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Shift a YYYY-MM-01 by whole months. */
export function addMonths(monthStart: string, n: number): string {
  const y = Number(monthStart.slice(0, 4));
  const m = Number(monthStart.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${pad(mm + 1)}-01`;
}

const inPeriod = (date: string, p: Period) => date >= p.from && date <= p.to;
const signed = (f: CashFlow) => (f.direction === 'in' ? f.amount : -f.amount);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/* ------------------------------------------------------------------------ *
 * Balances
 * ------------------------------------------------------------------------ */

/** Where balances begin: the earliest opening-cash line, or null (all history). */
export function cashStartDate(flows: readonly CashFlow[]): string | null {
  let start: string | null = null;
  for (const f of flows) {
    if (f.category === 'opening_cash' && (start === null || f.date < start)) start = f.date;
  }
  return start;
}

function countsInBalance(f: CashFlow, start: string | null): boolean {
  return start === null || f.date >= start;
}

/** Cash held at the START of `date` (everything before it). */
export function balanceBefore(flows: readonly CashFlow[], date: string, start: string | null): number {
  return sum(flows.filter((f) => f.date < date && countsInBalance(f, start)).map(signed));
}

/** Cash held at the END of `date`. */
export function balanceAt(flows: readonly CashFlow[], date: string, start: string | null): number {
  return sum(flows.filter((f) => f.date <= date && countsInBalance(f, start)).map(signed));
}

/* ------------------------------------------------------------------------ *
 * The statement — Monthly, and Annual as a 12-month period
 * ------------------------------------------------------------------------ */

export type Statement = {
  period: Period;
  /** Every flow in the period, by category. */
  actual: Record<FlowCategory, number>;
  /** Planned spend per category for the period; absent = no budget set. */
  budget: Partial<Record<BudgetCategory, number>>;
  /** Budget categories with no figure set for the period. */
  budgetMissing: number;
  fundingIn: number;
  operatingReceived: number;
  operatingPaid: number;
  operatingSurplus: number;
  capitalOut: number;
  /** transfer_in − transfer_out. Zero when both sides of every transfer were entered. */
  netTransfers: number;
  /** Opening-cash lines dated inside the period. */
  openingPosted: number;
  /** funding in + operating surplus − capital out + net transfers + opening posted. */
  netMovement: number;
  /** Net of flows in the period dated before the cash start — not in balances. */
  excludedBeforeStart: number;
  openingCash: number;
  closingCash: number;
  /** Rider instalments falling due in the period (lease and phone loan). */
  scheduledInstalments: number;
  /** Rider collections ÷ scheduled; can exceed 100% (arrears and advances). */
  collectionRatio: number | null;
  /** Everything paid out except transfers. */
  totalPaid: number;
  cashStart: string | null;
};

const ALL_CATEGORIES: FlowCategory[] = [
  'opening_cash', 'owner_capital', 'investor_capital', 'loan_proceeds', 'rider_collections',
  'other_income', 'requisition_returns', 'transfer_in', 'office_rent', 'staff_house_rent',
  'salaries', 'insurance', 'latra_registration', 'repairs', 'utilities_admin', 'other_operating',
  'motorcycle_purchase', 'phone_handsets', 'loan_principal', 'loan_interest', 'owner_drawings',
  'transfer_out',
];

export function emptyActual(): Record<FlowCategory, number> {
  return Object.fromEntries(ALL_CATEGORIES.map((c) => [c, 0])) as Record<FlowCategory, number>;
}

export function statementFor(input: {
  flows: readonly CashFlow[];
  period: Period;
  budget: Partial<Record<BudgetCategory, number>>;
  scheduledInstalments: number;
}): Statement {
  const { flows, period, budget, scheduledInstalments } = input;
  const start = cashStartDate(flows);

  const actual = emptyActual();
  let excludedBeforeStart = 0;
  for (const f of flows) {
    if (!inPeriod(f.date, period)) continue;
    actual[f.category] += f.amount;
    if (!countsInBalance(f, start)) excludedBeforeStart += signed(f);
  }

  const fundingIn = actual.owner_capital + actual.investor_capital + actual.loan_proceeds;
  const operatingReceived = actual.rider_collections + actual.other_income + actual.requisition_returns;
  const operatingPaid = sum(OPERATING_COST_CATEGORIES.map((c) => actual[c]));
  const operatingSurplus = operatingReceived - operatingPaid;
  const capitalOut = sum(CAPITAL_OUT_CATEGORIES.map((c) => actual[c]));
  const netTransfers = actual.transfer_in - actual.transfer_out;
  const openingPosted = actual.opening_cash;
  const netMovement = fundingIn + operatingSurplus - capitalOut + netTransfers + openingPosted;

  const openingCash = balanceBefore(flows, period.from, start);
  const closingCash = balanceAt(flows, period.to, start);

  return {
    period,
    actual,
    budget,
    budgetMissing: BUDGET_CATEGORIES.filter((c) => budget[c] === undefined).length,
    fundingIn,
    operatingReceived,
    operatingPaid,
    operatingSurplus,
    capitalOut,
    netTransfers,
    openingPosted,
    netMovement,
    excludedBeforeStart,
    openingCash,
    closingCash,
    scheduledInstalments,
    collectionRatio: scheduledInstalments > 0 ? actual.rider_collections / scheduledInstalments : null,
    totalPaid: operatingPaid + capitalOut,
    cashStart: start,
  };
}

/** Over / (under) budget. Null when no budget was set — not zero. */
export function variance(statement: Statement, category: BudgetCategory): number | null {
  const b = statement.budget[category];
  return b === undefined ? null : statement.actual[category] - b;
}

export type BudgetRow = { month: string; category: BudgetCategory; amount: number };

/** Budgets for the months a period covers, summed per category. */
export function budgetFor(rows: readonly BudgetRow[], period: Period): Partial<Record<BudgetCategory, number>> {
  const out: Partial<Record<BudgetCategory, number>> = {};
  for (const r of rows) {
    if (r.month < monthOf(period.from) || r.month > period.to) continue;
    out[r.category] = (out[r.category] ?? 0) + r.amount;
  }
  return out;
}

export type ScheduledRow = { contractId: string; dueDate: string; amount: number };

export function scheduledIn(rows: readonly ScheduledRow[], period: Period): number {
  return sum(rows.filter((r) => inPeriod(r.dueDate, period)).map((r) => r.amount));
}

export type AnnualStatement = { year: number; months: Statement[]; total: Statement };

export function annualStatement(input: {
  year: number;
  flows: readonly CashFlow[];
  budgets: readonly BudgetRow[];
  scheduled: readonly ScheduledRow[];
}): AnnualStatement {
  const months = Array.from({ length: 12 }, (_, i) => {
    const period = monthPeriod(input.year, i + 1);
    return statementFor({
      flows: input.flows,
      period,
      budget: budgetFor(input.budgets, period),
      scheduledInstalments: scheduledIn(input.scheduled, period),
    });
  });
  const period = yearPeriod(input.year);
  const total = statementFor({
    flows: input.flows,
    period,
    budget: budgetFor(input.budgets, period),
    scheduledInstalments: scheduledIn(input.scheduled, period),
  });
  return { year: input.year, months, total };
}

/* ------------------------------------------------------------------------ *
 * Funds — where the money came from and what it paid for
 * ------------------------------------------------------------------------ */

export type FundInfo = {
  id: string;
  code: string;
  name: string;
  sourceType: string;
  isActive: boolean;
};

export type FundRow = {
  fundId: string | null;
  code: string;
  name: string;
  sourceType: string | null;
  opening: number;
  openingPosted: number;
  ownerCapital: number;
  investorCapital: number;
  loanProceeds: number;
  riderCollections: number;
  otherIncome: number;
  transfersIn: number;
  motorcycles: number;
  officeRent: number;
  staffHouseRent: number;
  salaries: number;
  otherPaid: number;
  transfersOut: number;
  closing: number;
  /** Motorcycle codes whose purchase was charged to this fund. */
  motorcyclesFunded: string[];
};

export function fundRows(input: {
  funds: readonly FundInfo[];
  flows: readonly CashFlow[];
  period: Period;
  motorcycles: readonly { code: string; purchaseFundId: string | null }[];
}): FundRow[] {
  const start = cashStartDate(input.flows);
  const flows = input.flows.filter((f) => countsInBalance(f, start));

  const row = (fundId: string | null, code: string, name: string, sourceType: string | null): FundRow => {
    const mine = flows.filter((f) => f.fundId === fundId);
    const during = mine.filter((f) => inPeriod(f.date, input.period));
    const by = (...cats: FlowCategory[]) =>
      sum(during.filter((f) => cats.includes(f.category)).map((f) => f.amount));
    const opening = sum(mine.filter((f) => f.date < input.period.from).map(signed));
    const named: FlowCategory[] = [
      'opening_cash', 'owner_capital', 'investor_capital', 'loan_proceeds', 'rider_collections',
      'other_income', 'requisition_returns', 'transfer_in', 'motorcycle_purchase', 'phone_handsets',
      'office_rent', 'staff_house_rent', 'salaries', 'transfer_out',
    ];
    const otherPaid = sum(
      during.filter((f) => f.direction === 'out' && !named.includes(f.category)).map((f) => f.amount),
    );
    return {
      fundId,
      code,
      name,
      sourceType,
      opening,
      openingPosted: by('opening_cash'),
      ownerCapital: by('owner_capital'),
      investorCapital: by('investor_capital'),
      loanProceeds: by('loan_proceeds'),
      riderCollections: by('rider_collections'),
      otherIncome: by('other_income', 'requisition_returns'),
      transfersIn: by('transfer_in'),
      motorcycles: by('motorcycle_purchase', 'phone_handsets'),
      officeRent: by('office_rent'),
      staffHouseRent: by('staff_house_rent'),
      salaries: by('salaries'),
      otherPaid,
      transfersOut: by('transfer_out'),
      closing: opening + sum(during.map(signed)),
      motorcyclesFunded: input.motorcycles
        .filter((m) => m.purchaseFundId !== null && m.purchaseFundId === fundId)
        .map((m) => m.code),
    };
  };

  const rows = input.funds.map((f) => row(f.id, f.code, f.name, f.sourceType));
  // Spend recorded in the other ledgers carries no fund; show it rather than
  // let it vanish from the funds view.
  const unfunded = row(null, '—', 'No fund code', null);
  const hasUnfunded = flows.some((f) => f.fundId === null);
  return hasUnfunded ? [...rows, unfunded] : rows;
}

/* ------------------------------------------------------------------------ *
 * Riders — one row per contract per month
 * ------------------------------------------------------------------------ */

export type RiderContractInfo = {
  id: string;
  contractNumber: string;
  riderName: string;
  riderNumber: string;
  motorcycleLabel: string;
  status: string;
};

export type RiderReviewRow = {
  contractId: string;
  contractNumber: string;
  riderName: string;
  riderNumber: string;
  motorcycleLabel: string;
  status: string;
  /** Owed (+) or paid ahead (−) at the start of the month. */
  opening: number;
  scheduled: number;
  collected: number;
  closing: number;
  closingArrears: number;
  closingCredit: number;
  action: RiderAction;
};

export type RiderReview = {
  rows: RiderReviewRow[];
  totals: {
    opening: number;
    scheduled: number;
    collected: number;
    closingArrears: number;
    closingCredit: number;
  };
};

/**
 * The workbook's rider review, derived instead of typed: the balance carried
 * into the month, plus what fell due, minus what the rider paid.
 *
 * `scheduled` must hold only rows a rider actually owes — no cancelled,
 * postponed (it was replaced by a new row) or exempted (waived) days.
 * `collections` are completed payments by contract on their EAT day.
 */
export function riderReview(input: {
  contracts: readonly RiderContractInfo[];
  scheduled: readonly ScheduledRow[];
  collections: readonly { contractId: string; date: string; amount: number }[];
  period: Period;
}): RiderReview {
  const { period } = input;
  const acc = new Map<string, { before: number; during: number; paidBefore: number; paidDuring: number }>();
  const get = (id: string) => {
    let a = acc.get(id);
    if (!a) {
      a = { before: 0, during: 0, paidBefore: 0, paidDuring: 0 };
      acc.set(id, a);
    }
    return a;
  };
  for (const s of input.scheduled) {
    if (s.dueDate < period.from) get(s.contractId).before += s.amount;
    else if (s.dueDate <= period.to) get(s.contractId).during += s.amount;
  }
  for (const c of input.collections) {
    if (c.date < period.from) get(c.contractId).paidBefore += c.amount;
    else if (c.date <= period.to) get(c.contractId).paidDuring += c.amount;
  }

  const rows: RiderReviewRow[] = [];
  for (const c of input.contracts) {
    const a = acc.get(c.id);
    if (!a) continue;
    const opening = a.before - a.paidBefore;
    if (opening === 0 && a.during === 0 && a.paidDuring === 0) continue;
    const closing = opening + a.during - a.paidDuring;
    rows.push({
      contractId: c.id,
      contractNumber: c.contractNumber,
      riderName: c.riderName,
      riderNumber: c.riderNumber,
      motorcycleLabel: c.motorcycleLabel,
      status: c.status,
      opening,
      scheduled: a.during,
      collected: a.paidDuring,
      closing,
      closingArrears: Math.max(0, closing),
      closingCredit: Math.max(0, -closing),
      action: closing > 0 ? 'follow_up' : closing < 0 ? 'paid_ahead' : 'up_to_date',
    });
  }
  rows.sort((x, y) => y.closingArrears - x.closingArrears || x.contractNumber.localeCompare(y.contractNumber));

  return {
    rows,
    totals: {
      opening: sum(rows.map((r) => r.opening)),
      scheduled: sum(rows.map((r) => r.scheduled)),
      collected: sum(rows.map((r) => r.collected)),
      closingArrears: sum(rows.map((r) => r.closingArrears)),
      closingCredit: sum(rows.map((r) => r.closingCredit)),
    },
  };
}

/* ------------------------------------------------------------------------ *
 * Fleet — the motorcycle and contract register
 * ------------------------------------------------------------------------ */

export type FleetMotorcycle = {
  id: string;
  code: string;
  plate: string | null;
  makeModel: string;
  status: string;
  purchaseDate: string | null;
  purchaseCost: number | null;
  purchaseFundCode: string | null;
};

export type FleetContract = {
  id: string;
  contractNumber: string;
  motorcycleId: string | null;
  riderName: string;
  riderNumber: string;
  startDate: string | null;
  endDate: string | null;
  dailyRate: number | null;
  status: string;
  handoverDate: string | null;
};

export type FleetRow = {
  motorcycleId: string;
  code: string;
  plate: string | null;
  makeModel: string;
  contractId: string | null;
  contractNumber: string | null;
  riderName: string | null;
  riderNumber: string | null;
  purchaseDate: string | null;
  purchaseCost: number | null;
  purchaseFundCode: string | null;
  /** Purchase cash recorded against this machine (cashbook lines tied to it). */
  purchaseCashRecorded: number;
  startDate: string | null;
  endDate: string | null;
  dailyRate: number | null;
  /** What the rider owes over the whole lease: live lease days, never cancelled ones. */
  contractTotal: number | null;
  status: string;
  handoverDate: string | null;
};

/** One row per contract; a machine that never had one still gets a row. */
export function fleetRows(input: {
  motorcycles: readonly FleetMotorcycle[];
  contracts: readonly FleetContract[];
  contractTotals: ReadonlyMap<string, number>;
  purchaseCash: ReadonlyMap<string, number>;
}): FleetRow[] {
  const rows: FleetRow[] = [];
  for (const m of input.motorcycles) {
    const base = {
      motorcycleId: m.id,
      code: m.code,
      plate: m.plate,
      makeModel: m.makeModel,
      purchaseDate: m.purchaseDate,
      purchaseCost: m.purchaseCost,
      purchaseFundCode: m.purchaseFundCode,
      purchaseCashRecorded: input.purchaseCash.get(m.id) ?? 0,
    };
    const mine = input.contracts
      .filter((c) => c.motorcycleId === m.id)
      .sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
    if (mine.length === 0) {
      rows.push({
        ...base,
        contractId: null,
        contractNumber: null,
        riderName: null,
        riderNumber: null,
        startDate: null,
        endDate: null,
        dailyRate: null,
        contractTotal: null,
        status: m.status,
        handoverDate: null,
      });
      continue;
    }
    for (const c of mine) {
      rows.push({
        ...base,
        contractId: c.id,
        contractNumber: c.contractNumber,
        riderName: c.riderName,
        riderNumber: c.riderNumber,
        startDate: c.startDate,
        endDate: c.endDate,
        dailyRate: c.dailyRate,
        contractTotal: input.contractTotals.get(c.id) ?? 0,
        status: c.status,
        handoverDate: c.handoverDate,
      });
    }
  }
  return rows.sort((a, b) => a.code.localeCompare(b.code) || (b.startDate ?? '').localeCompare(a.startDate ?? ''));
}

/* ------------------------------------------------------------------------ *
 * Month close
 * ------------------------------------------------------------------------ */

export type MonthCloseCounts = {
  bankBalance: number | null;
  walletBalance: number | null;
  cashOnHand: number | null;
  signedClosingCash: number | null;
};

export type CloseReconciliation = {
  /** bank + wallet + cash, only when all three were counted. */
  counted: number | null;
  /** counted − computed closing cash. */
  difference: number | null;
  /** live closing cash − the figure the owner signed against. */
  changedSinceSignOff: number | null;
};

export function closeReconciliation(close: MonthCloseCounts | null, closingCash: number): CloseReconciliation {
  if (!close) return { counted: null, difference: null, changedSinceSignOff: null };
  const complete =
    close.bankBalance !== null && close.walletBalance !== null && close.cashOnHand !== null;
  const counted = complete
    ? (close.bankBalance as number) + (close.walletBalance as number) + (close.cashOnHand as number)
    : null;
  return {
    counted,
    difference: counted === null ? null : counted - closingCash,
    changedSinceSignOff:
      close.signedClosingCash === null ? null : closingCash - close.signedClosingCash,
  };
}

/** Manual cashbook lines in the period with no fund — the workbook's warning. */
export function unfundedCashbook(flows: readonly CashFlow[], period: Period): { in: number; out: number } {
  const mine = flows.filter((f) => f.source === 'cashbook' && f.fundId === null && inPeriod(f.date, period));
  return {
    in: sum(mine.filter((f) => f.direction === 'in').map((f) => f.amount)),
    out: sum(mine.filter((f) => f.direction === 'out').map((f) => f.amount)),
  };
}

/* ------------------------------------------------------------------------ *
 * Splitting a purchase request payout by its lines
 * ------------------------------------------------------------------------ */

/**
 * A paid request's money, by report category. A motorcycle or phone request
 * is filed whole under that purpose (its insurance line is part of buying the
 * machine); any other request is split line by line. The parts always sum to
 * the request total — it is the same arithmetic as the request itself.
 */
export function splitPayout(input: {
  requisitionType: string;
  lines: readonly { category: string; amount: number }[];
  mapCategory: (c: string) => FlowCategory;
}): { category: FlowCategory; amount: number }[] {
  const total = sum(input.lines.map((l) => l.amount));
  if (total <= 0) return [];
  if (input.requisitionType === 'motorcycle') return [{ category: 'motorcycle_purchase', amount: total }];
  if (input.requisitionType === 'phone') return [{ category: 'phone_handsets', amount: total }];
  const by = new Map<FlowCategory, number>();
  for (const l of input.lines) {
    if (l.amount <= 0) continue;
    const c = input.mapCategory(l.category);
    by.set(c, (by.get(c) ?? 0) + l.amount);
  }
  return [...by.entries()].map(([category, amount]) => ({ category, amount }));
}
