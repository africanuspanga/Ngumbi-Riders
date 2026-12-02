/*
 * The business report's vocabulary (client request 2026-12-02, D-058).
 *
 * A plain module — no 'server-only', no 'use client' — so the pages, the
 * client forms, the XLSX export and the tests all read the same words. The
 * category lists mirror the CHECK constraints in migration 0042; a category
 * added here without a migration is refused by the database.
 */

/** Money the owner types into the cashbook as coming IN. */
export const CASHBOOK_IN_CATEGORIES = [
  'opening_cash',
  'owner_capital',
  'investor_capital',
  'loan_proceeds',
  'other_income',
  'transfer_in',
] as const;

/** Money the owner types into the cashbook as going OUT. */
export const CASHBOOK_OUT_CATEGORIES = [
  'office_rent',
  'staff_house_rent',
  'salaries',
  'insurance',
  'latra_registration',
  'repairs',
  'utilities_admin',
  'other_operating',
  'motorcycle_purchase',
  'phone_handsets',
  'loan_principal',
  'loan_interest',
  'owner_drawings',
  'transfer_out',
] as const;

export type CashbookInCategory = (typeof CASHBOOK_IN_CATEGORIES)[number];
export type CashbookOutCategory = (typeof CASHBOOK_OUT_CATEGORIES)[number];
export type CashbookCategory = CashbookInCategory | CashbookOutCategory;

/** Operating costs, in the workbook's order. */
export const OPERATING_COST_CATEGORIES = [
  'office_rent',
  'staff_house_rent',
  'salaries',
  'insurance',
  'latra_registration',
  'repairs',
  'utilities_admin',
  'other_operating',
] as const;
export type OperatingCostCategory = (typeof OPERATING_COST_CATEGORIES)[number];

/** Spending below the operating line: assets bought, debt serviced, drawings. */
export const CAPITAL_OUT_CATEGORIES = [
  'motorcycle_purchase',
  'phone_handsets',
  'loan_principal',
  'loan_interest',
  'owner_drawings',
] as const;
export type CapitalOutCategory = (typeof CAPITAL_OUT_CATEGORIES)[number];

/** Every category a monthly budget may be set for (0042 category_budgets). */
export const BUDGET_CATEGORIES = [...OPERATING_COST_CATEGORIES, ...CAPITAL_OUT_CATEGORIES] as const;
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];

/** Capital and borrowing coming in. */
export const FUNDING_IN_CATEGORIES = ['owner_capital', 'investor_capital', 'loan_proceeds'] as const;

/**
 * Every line a cash flow can land on. Two are never typed by anyone:
 * `rider_collections` comes only from completed rider payments and
 * `requisition_returns` only from the cash a staff member handed back at
 * retirement. Keeping them out of the cashbook is what makes double counting
 * impossible rather than merely discouraged.
 */
export type FlowCategory = CashbookCategory | 'rider_collections' | 'requisition_returns';

export const CATEGORY_LABELS: Record<FlowCategory, string> = {
  opening_cash: 'Opening cash',
  owner_capital: 'Owner capital',
  investor_capital: 'Investor capital',
  loan_proceeds: 'Loan proceeds',
  rider_collections: 'Rider collections',
  other_income: 'Other operating income',
  requisition_returns: 'Unspent requisition cash returned',
  transfer_in: 'Transfer in (from another fund)',
  office_rent: 'Office rent',
  staff_house_rent: 'Staff house rent',
  salaries: 'Salaries',
  insurance: 'Insurance',
  latra_registration: 'LATRA and registration',
  repairs: 'Repairs paid by business',
  utilities_admin: 'Utilities and admin',
  other_operating: 'Other operating costs',
  motorcycle_purchase: 'Motorcycle purchases',
  phone_handsets: 'Phone handsets (phone loans)',
  loan_principal: 'Loan principal repaid',
  loan_interest: 'Loan interest',
  owner_drawings: 'Owner drawings',
  transfer_out: 'Transfer out (to another fund)',
};

export const ACCOUNTS = ['bank', 'mobile_wallet', 'cash'] as const;
export type CashAccount = (typeof ACCOUNTS)[number];
export const ACCOUNT_LABELS: Record<CashAccount, string> = {
  bank: 'Bank',
  mobile_wallet: 'Mobile wallet',
  cash: 'Cash',
};

export const FUND_SOURCE_TYPES = [
  'owner_capital',
  'investor_capital',
  'loan',
  'collections',
  'other',
] as const;
export type FundSourceType = (typeof FUND_SOURCE_TYPES)[number];
export const FUND_SOURCE_LABELS: Record<FundSourceType, string> = {
  owner_capital: 'Owner savings / capital',
  investor_capital: 'Investor',
  loan: 'Loan',
  collections: 'Rider collections',
  other: 'Other',
};

/** Where each recorded flow came from — shown so every figure can be traced. */
export type FlowSource =
  | 'cashbook'
  | 'rider_payment'
  | 'motorcycle_expense'
  | 'department_expense'
  | 'requisition_payout'
  | 'requisition_return';

export const FLOW_SOURCE_LABELS: Record<FlowSource, string> = {
  cashbook: 'Cashbook',
  rider_payment: 'Rider payment',
  motorcycle_expense: 'Motorcycle expense',
  department_expense: 'Department expense',
  requisition_payout: 'Purchase request paid',
  requisition_return: 'Cash returned at retirement',
};

/**
 * The expense ledgers and purchase requests file spend under their own words
 * (lib/expenses/validation.ts, lib/requisitions/constants.ts). This maps each
 * onto a report line. An unknown word lands in "Other operating costs" rather
 * than being dropped — a cost that is shown in the wrong row can be
 * questioned; a cost that is missing cannot.
 */
const EXPENSE_CATEGORY_MAP: Record<string, CashbookOutCategory> = {
  maintenance: 'repairs',
  repair: 'repairs',
  spare_parts: 'repairs',
  service: 'repairs',
  insurance: 'insurance',
  registration: 'latra_registration',
  office: 'utilities_admin',
  motorcycle: 'motorcycle_purchase',
  phone: 'phone_handsets',
  fuel: 'other_operating',
  other: 'other_operating',
};

export function mapExpenseCategory(category: string | null | undefined): CashbookOutCategory {
  return EXPENSE_CATEGORY_MAP[category ?? ''] ?? 'other_operating';
}

export function isCashbookCategory(direction: 'in' | 'out', category: string): boolean {
  return direction === 'in'
    ? (CASHBOOK_IN_CATEGORIES as readonly string[]).includes(category)
    : (CASHBOOK_OUT_CATEGORIES as readonly string[]).includes(category);
}

/** Report tabs, in the workbook's order. */
export const BUSINESS_VIEWS = [
  'monthly',
  'annual',
  'cashbook',
  'funds',
  'budget',
  'riders',
  'fleet',
  'close',
] as const;
export type BusinessView = (typeof BUSINESS_VIEWS)[number];
export const BUSINESS_VIEW_LABELS: Record<BusinessView, string> = {
  monthly: 'Monthly',
  annual: 'Annual',
  cashbook: 'Cashbook',
  funds: 'Funds',
  budget: 'Budget',
  riders: 'Riders',
  fleet: 'Fleet',
  close: 'Month close',
};

export const RIDER_ACTION_LABELS = {
  follow_up: 'Follow up',
  paid_ahead: 'Paid ahead',
  up_to_date: 'Up to date',
} as const;
export type RiderAction = keyof typeof RIDER_ACTION_LABELS;

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
