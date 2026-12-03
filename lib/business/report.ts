import 'server-only';
import { createServerSupabase } from '@/lib/supabase/server';
import { localDateString } from '@/lib/dates/tz';
import {
  addMonths,
  annualStatement,
  budgetFor,
  closeReconciliation,
  fundRows,
  monthPeriod,
  riderReview,
  scheduledIn,
  statementFor,
  unfundedCashbook,
  yearPeriod,
  type AnnualStatement,
  type CashFlow,
  type CloseReconciliation,
  type FundInfo,
  type FundRow,
  type Period,
  type BudgetRow,
  type RiderContractInfo,
  type RiderReview,
  type ScheduledRow,
  type Statement,
} from './compute';
import {
  listFunds,
  loadBudgets,
  loadCashFlows,
  loadMonthCloses,
  loadMotorcycleFunds,
  loadRiderContracts,
  loadScheduled,
  type MonthCloseRow,
} from './queries';

/*
 * One business report for one month (D-058): the Monthly statement, the year
 * it sits in, funds, the rider review and the month close — assembled in ONE
 * place so the page and the downloaded workbook are the same numbers.
 */

export type BusinessReport = {
  year: number;
  month: number;
  period: Period;
  today: string;
  monthly: Statement;
  annual: AnnualStatement;
  funds: FundInfo[];
  fundsMonth: FundRow[];
  fundsYear: FundRow[];
  riders: RiderReview;
  /** Rider collections in the month that the per-contract review does not explain. */
  collectionsNotInReview: number;
  unfunded: { in: number; out: number };
  close: MonthCloseRow | null;
  closes: MonthCloseRow[];
  closeRecon: CloseReconciliation;
  /** Every flow in the month, for the "what the system added" list. */
  monthFlows: CashFlow[];
  /** The rows everything above was computed from — for the workbook export. */
  raw: {
    flows: CashFlow[];
    scheduled: ScheduledRow[];
    contracts: RiderContractInfo[];
    budgets: BudgetRow[];
  };
};

/** Parse ?year=&month=, defaulting to the current EAT month. */
export function parseReportMonth(sp: Record<string, string | undefined>): { year: number; month: number } {
  const today = localDateString();
  const y = Number(sp.year);
  const m = Number(sp.month);
  return {
    year: Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : Number(today.slice(0, 4)),
    month: Number.isInteger(m) && m >= 1 && m <= 12 ? m : Number(today.slice(5, 7)),
  };
}

export async function getBusinessReport(year: number, month: number): Promise<BusinessReport> {
  const supabase = await createServerSupabase();
  const period = monthPeriod(year, month);
  const yp = yearPeriod(year);

  const [flows, scheduled, budgets, closes, funds, contracts, motorcycles] = await Promise.all([
    loadCashFlows(yp.to, supabase),
    loadScheduled(yp.to, supabase),
    loadBudgets(yp.from, yp.to, supabase),
    loadMonthCloses(yp.from, yp.to, supabase),
    listFunds(supabase),
    loadRiderContracts(supabase),
    loadMotorcycleFunds(supabase),
  ]);

  const monthly = statementFor({
    flows,
    period,
    budget: budgetFor(budgets, period),
    scheduledInstalments: scheduledIn(scheduled, period),
  });
  const annual = annualStatement({ year, flows, budgets, scheduled });

  const collections = flows
    .filter((f) => f.source === 'rider_payment' && f.contractId)
    .map((f) => ({ contractId: f.contractId as string, date: f.date, amount: f.amount }));
  const riders = riderReview({ contracts, scheduled, collections, period });

  const close = closes.find((c) => c.month === period.from) ?? null;

  return {
    year,
    month,
    period,
    today: localDateString(),
    monthly,
    annual,
    funds,
    fundsMonth: fundRows({ funds, flows, period, motorcycles }),
    fundsYear: fundRows({ funds, flows, period: yp, motorcycles }),
    riders,
    collectionsNotInReview: monthly.actual.rider_collections - riders.totals.collected,
    unfunded: unfundedCashbook(flows, period),
    close,
    closes,
    closeRecon: closeReconciliation(close, monthly.closingCash),
    monthFlows: flows.filter((f) => f.date >= period.from && f.date <= period.to),
    raw: { flows, scheduled, contracts, budgets },
  };
}

/** Just the computed closing cash for a month — what a sign-off attests to. */
export async function computedClosingCash(year: number, month: number): Promise<number> {
  const supabase = await createServerSupabase();
  const period = monthPeriod(year, month);
  const flows = await loadCashFlows(period.to, supabase);
  return statementFor({ flows, period, budget: {}, scheduledInstalments: 0 }).closingCash;
}

export type BusinessSummary = {
  year: number;
  month: number;
  statement: Statement;
  /** The month before this one — the close the owner should be signing now. */
  previousMonth: string;
  previousClose: MonthCloseRow | null;
};

/**
 * The owner dashboard's "business this month" card: one month's statement,
 * without the year, funds or rider review the full report carries.
 */
export async function getBusinessSummary(): Promise<BusinessSummary> {
  const supabase = await createServerSupabase();
  const today = localDateString();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const period = monthPeriod(year, month);
  const previousMonth = addMonths(period.from, -1);
  const [flows, scheduled, budgets, closes] = await Promise.all([
    loadCashFlows(period.to, supabase),
    // The card shows this month only (scheduledIn(…, period) below), so read
    // only this month's instalments — not every day since the first contract.
    loadScheduled(period.to, supabase, period.from),
    loadBudgets(period.from, period.to, supabase),
    loadMonthCloses(previousMonth, previousMonth, supabase),
  ]);
  return {
    year,
    month,
    statement: statementFor({
      flows,
      period,
      budget: budgetFor(budgets, period),
      scheduledInstalments: scheduledIn(scheduled, period),
    }),
    previousMonth,
    previousClose: closes[0] ?? null,
  };
}
