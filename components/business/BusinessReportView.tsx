import Link from 'next/link';
import { formatDate, formatDateTime } from '@/lib/dates/format';
import {
  ACCOUNT_LABELS,
  BUDGET_CATEGORIES,
  BUSINESS_VIEWS,
  BUSINESS_VIEW_LABELS,
  CAPITAL_OUT_CATEGORIES,
  CATEGORY_LABELS,
  FLOW_SOURCE_LABELS,
  FUND_SOURCE_LABELS,
  MONTH_NAMES,
  OPERATING_COST_CATEGORIES,
  RIDER_ACTION_LABELS,
  type BudgetCategory,
  type BusinessView,
  type FlowCategory,
  type FundSourceType,
} from '@/lib/business/constants';
import { addMonths, fleetRows, variance, type Statement } from '@/lib/business/compute';
import { money, monthLabel, percent } from '@/lib/business/format';
import { getBusinessReport, type BusinessReport } from '@/lib/business/report';
import {
  listContractOptions,
  listMotorcycleOptions,
  loadBudgetDetails,
  loadCashbookLines,
  loadFleet,
} from '@/lib/business/queries';
import {
  BudgetForm,
  CashbookEntryForm,
  FundActiveToggle,
  MonthCloseForm,
  MotorcyclePurchaseForm,
  NewFundForm,
  SignOffControls,
  VoidLineButton,
} from './BusinessForms';

/*
 * The business report (client request 2026-12-02, D-058): the owner's Excel
 * workbook, rebuilt from the system's own records. Server-rendered; the forms
 * are the only client code. Owner and accountant share this view; what each
 * may CHANGE is decided by the permission flags below and re-checked by every
 * server action.
 */

export type BusinessPermissions = {
  recordCashbook: boolean;
  voidAnyLine: boolean;
  writeFunds: boolean;
  writeBudgets: boolean;
  prepareClose: boolean;
  signOff: boolean;
  writeFleet: boolean;
};

export function parseView(v: string | undefined): BusinessView {
  return (BUSINESS_VIEWS as readonly string[]).includes(v ?? '') ? (v as BusinessView) : 'monthly';
}

export async function BusinessReportView({
  basePath,
  userId,
  permissions,
  view,
  year,
  month,
  fundsPeriod,
}: {
  basePath: string;
  userId: string;
  permissions: BusinessPermissions;
  view: BusinessView;
  year: number;
  month: number;
  fundsPeriod: 'month' | 'year';
}) {
  const report = await getBusinessReport(year, month);
  const href = (v: BusinessView, extra = '') => `${basePath}?view=${v}&year=${year}&month=${month}${extra}`;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-muted-foreground">Business report · TZS</p>
          <h1 className="text-2xl font-bold text-primary-dark">
            {view === 'annual' ? year : `${MONTH_NAMES[month - 1]} ${year}`}
          </h1>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <form method="get" className="flex items-end gap-2">
            <input type="hidden" name="view" value={view} />
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Month
              <select name="month" defaultValue={month} className="input py-1.5 text-sm">
                {MONTH_NAMES.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Year
              <input name="year" type="number" min={2020} max={2100} defaultValue={year} className="input w-24 py-1.5 text-sm" />
            </label>
            <button type="submit" className="min-h-9 rounded-(--radius-card) border border-border bg-white px-3 text-sm font-semibold hover:bg-muted">
              Show
            </button>
          </form>
          <a
            href={`/api/business/export?year=${year}&month=${month}`}
            className="min-h-9 rounded-(--radius-card) bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary-hover"
          >
            Download Excel
          </a>
        </div>
      </header>

      <nav aria-label="Report sections" className="flex gap-1 overflow-x-auto border-b border-border">
        {BUSINESS_VIEWS.map((v) => (
          <Link
            key={v}
            href={href(v)}
            aria-current={v === view ? 'page' : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
              v === view ? 'border-primary text-primary-dark' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {BUSINESS_VIEW_LABELS[v]}
          </Link>
        ))}
      </nav>

      {report.monthly.cashStart === null && (
        <p className="rounded-(--radius-card) border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>No opening balance yet.</strong> Opening and closing cash below count every flow the
          system has recorded since it started, so they will not match the bank. Count what you held in
          the bank, mobile wallet and cash on one date, then record each as an <em>Opening cash</em> line
          on the{' '}
          <Link className="underline" href={href('cashbook')}>
            Cashbook
          </Link>
          . Balances start from that date.
        </p>
      )}

      {view === 'monthly' && <MonthlyView r={report} closeHref={href('close')} />}
      {view === 'annual' && <AnnualView r={report} />}
      {view === 'cashbook' && <CashbookView r={report} userId={userId} permissions={permissions} />}
      {view === 'funds' && (
        <FundsView r={report} permissions={permissions} period={fundsPeriod} monthHref={href('funds')} yearHref={href('funds', '&fperiod=year')} />
      )}
      {view === 'budget' && <BudgetView r={report} permissions={permissions} />}
      {view === 'riders' && <RidersView r={report} />}
      {view === 'fleet' && <FleetView r={report} permissions={permissions} />}
      {view === 'close' && <CloseView r={report} permissions={permissions} basePath={basePath} />}
    </div>
  );
}

/* ------------------------------------------------------------------ shared */

const th = 'px-3 py-2 font-medium';
const td = 'px-3 py-1.5';
const num = 'px-3 py-1.5 text-right font-display tabular-nums';

function Table({ children, min = 640 }: { children: React.ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto rounded-(--radius-card) border border-border bg-white">
      <table className="w-full text-left text-sm" style={{ minWidth: min }}>
        {children}
      </table>
    </div>
  );
}

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold text-primary-dark">{title}</h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {children}
    </section>
  );
}

/* ----------------------------------------------------------------- monthly */

type Line =
  | { kind: 'head'; label: string }
  | { kind: 'line'; label: string; value: number; budget?: number | null; variance?: number | null; indent?: boolean }
  | { kind: 'total'; label: string; value: number; budget?: number | null; variance?: number | null; strong?: boolean }
  | { kind: 'ratio'; label: string; value: number | null };

function budgetTotal(s: Statement, cats: readonly BudgetCategory[]): number | null {
  // The workbook's rule: a budget total appears only when every category in it was set.
  return cats.every((c) => s.budget[c] !== undefined) ? cats.reduce((t, c) => t + (s.budget[c] ?? 0), 0) : null;
}

function statementLines(s: Statement): Line[] {
  const a = s.actual;
  const cat = (c: FlowCategory): Line => ({ kind: 'line', label: CATEGORY_LABELS[c], value: a[c] });
  const spend = (c: BudgetCategory): Line => ({
    kind: 'line',
    label: CATEGORY_LABELS[c],
    value: a[c],
    budget: s.budget[c] ?? null,
    variance: variance(s, c),
  });
  const opBudget = budgetTotal(s, OPERATING_COST_CATEGORIES);
  const lines: Line[] = [
    { kind: 'head', label: 'Money in' },
    cat('owner_capital'),
    cat('investor_capital'),
    cat('loan_proceeds'),
    cat('rider_collections'),
    cat('other_income'),
    cat('requisition_returns'),
    { kind: 'total', label: 'Operating cash received', value: s.operatingReceived },
    { kind: 'head', label: 'Operating costs' },
    ...OPERATING_COST_CATEGORIES.map(spend),
    {
      kind: 'total',
      label: 'Operating cash paid',
      value: s.operatingPaid,
      budget: opBudget,
      variance: opBudget === null ? null : s.operatingPaid - opBudget,
    },
    { kind: 'total', label: 'Operating cash surplus', value: s.operatingSurplus, strong: true },
    { kind: 'head', label: 'Assets, debt and drawings' },
    ...CAPITAL_OUT_CATEGORIES.map(spend),
    { kind: 'line', label: 'Net transfers between funds', value: s.netTransfers },
    { kind: 'line', label: 'Opening balance entered this period', value: s.openingPosted },
  ];
  if (s.excludedBeforeStart !== 0) {
    lines.push({ kind: 'line', label: 'Recorded before the opening balance (not in cash)', value: -s.excludedBeforeStart });
  }
  lines.push(
    { kind: 'total', label: 'Net cash movement', value: s.netMovement - s.excludedBeforeStart, strong: true },
    { kind: 'line', label: 'Opening cash', value: s.openingCash },
    { kind: 'total', label: 'Closing cash', value: s.closingCash, strong: true },
    { kind: 'head', label: 'Collection rate' },
    { kind: 'line', label: 'Scheduled instalments', value: s.scheduledInstalments },
    { kind: 'ratio', label: 'Collections ÷ instalments', value: s.collectionRatio },
  );
  return lines;
}

function StatementTable({ s }: { s: Statement }) {
  return (
    <Table min={560}>
      <thead className="border-b border-border text-muted-foreground">
        <tr>
          <th className={th}>Line</th>
          <th className={`${th} text-right`}>Actual</th>
          <th className={`${th} text-right`}>Budget</th>
          <th className={`${th} text-right`}>Over / (under)</th>
        </tr>
      </thead>
      <tbody>
        {statementLines(s).map((l, i) => {
          if (l.kind === 'head') {
            return (
              <tr key={i} className="bg-muted/50">
                <td colSpan={4} className="eyebrow px-3 py-2 text-muted-foreground">
                  {l.label}
                </td>
              </tr>
            );
          }
          if (l.kind === 'ratio') {
            return (
              <tr key={i} className="border-t border-border">
                <td className={td}>{l.label}</td>
                <td className={num}>{percent(l.value)}</td>
                <td colSpan={2} />
              </tr>
            );
          }
          const strong = l.kind === 'total';
          const over = l.variance ?? null;
          return (
            <tr key={i} className={`border-t border-border ${strong ? 'font-semibold' : ''} ${l.kind === 'total' && l.strong ? 'bg-primary/5' : ''}`}>
              <td className={td}>{l.label}</td>
              <td className={`${num} ${l.value < 0 ? 'text-overdue' : ''}`}>{money(l.value)}</td>
              <td className={`${num} text-muted-foreground`}>{l.budget === undefined ? '' : money(l.budget)}</td>
              <td className={`${num} ${over !== null && over > 0 ? 'text-overdue' : ''}`}>
                {l.variance === undefined ? '' : money(over)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function MonthlyView({ r, closeHref }: { r: BusinessReport; closeHref: string }) {
  const s = r.monthly;
  const checks: { label: string; value: string; warn: boolean; hint?: string }[] = [
    {
      label: 'Bank + wallet + cash counted',
      value: money(r.closeRecon.counted),
      warn: false,
      hint: r.closeRecon.counted === null ? 'Not counted yet (Month close tab)' : undefined,
    },
    {
      label: 'Difference (counted − closing cash)',
      value: money(r.closeRecon.difference),
      warn: (r.closeRecon.difference ?? 0) !== 0,
    },
    { label: 'Rider arrears at month end', value: money(r.riders.totals.closingArrears), warn: r.riders.totals.closingArrears > 0 },
    { label: 'Rider credits (paid ahead)', value: money(r.riders.totals.closingCredit), warn: false },
    {
      label: 'Collections missing from the rider review',
      value: money(r.collectionsNotInReview),
      warn: r.collectionsNotInReview !== 0,
    },
    { label: 'Cash in without a fund code', value: money(r.unfunded.in), warn: r.unfunded.in > 0 },
    { label: 'Cash out without a fund code', value: money(r.unfunded.out), warn: r.unfunded.out > 0 },
    { label: 'Transfers in − transfers out', value: money(s.netTransfers), warn: s.netTransfers !== 0 },
    {
      label: 'Spending categories without a budget',
      value: `${s.budgetMissing} of ${BUDGET_CATEGORIES.length}`,
      warn: s.budgetMissing > 0,
    },
  ];
  const close = r.close;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <StatementTable s={s} />
      <div className="flex flex-col gap-4">
        <div className="rounded-(--radius-card) border border-border bg-white p-4">
          <p className="eyebrow text-muted-foreground">Closing cash</p>
          <p className="font-display text-3xl font-semibold">{money(s.closingCash)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Opening {money(s.openingCash)} · movement {money(s.netMovement - s.excludedBeforeStart)}
          </p>
        </div>
        <div className="rounded-(--radius-card) border border-border bg-white">
          <h2 className="border-b border-border px-4 py-3 font-semibold text-primary-dark">Month-end checks</h2>
          <dl className="divide-y divide-border text-sm">
            {checks.map((c) => (
              <div key={c.label} className="flex items-baseline justify-between gap-3 px-4 py-2">
                <dt>
                  {c.label}
                  {c.hint && <span className="block text-xs text-muted-foreground">{c.hint}</span>}
                </dt>
                <dd className={`font-display tabular-nums ${c.warn ? 'font-semibold text-overdue' : ''}`}>{c.value}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border px-4 py-3 text-sm">
            {close?.signedOffAt ? (
              <>
                Signed off by {close.signedOffByName} on {formatDate(close.signedOffAt)}.
              </>
            ) : close?.preparedAt ? (
              <>Balances counted by {close.preparedByName}; awaiting the owner&rsquo;s sign-off.</>
            ) : (
              <>Not closed yet.</>
            )}{' '}
            <Link className="font-semibold underline" href={closeHref}>
              Month close
            </Link>
          </p>
        </div>
        <SourcesPanel r={r} />
      </div>
    </div>
  );
}

/** Where this month's figures came from — every number traceable to a ledger. */
function SourcesPanel({ r }: { r: BusinessReport }) {
  const by = new Map<string, { count: number; inn: number; out: number }>();
  for (const f of r.monthFlows) {
    const e = by.get(f.source) ?? { count: 0, inn: 0, out: 0 };
    e.count += 1;
    if (f.direction === 'in') e.inn += f.amount;
    else e.out += f.amount;
    by.set(f.source, e);
  }
  if (by.size === 0) return null;
  return (
    <div className="rounded-(--radius-card) border border-border bg-white">
      <h2 className="border-b border-border px-4 py-3 font-semibold text-primary-dark">Where the figures come from</h2>
      <table className="w-full text-sm">
        <tbody>
          {[...by.entries()].map(([source, e]) => (
            <tr key={source} className="border-b border-border last:border-0">
              <td className="px-4 py-2">
                {FLOW_SOURCE_LABELS[source as keyof typeof FLOW_SOURCE_LABELS]}
                <span className="block text-xs text-muted-foreground">{e.count} record{e.count === 1 ? '' : 's'}</span>
              </td>
              <td className="px-4 py-2 text-right font-display tabular-nums">
                {e.inn > 0 && <span className="block text-[color:var(--color-paid)]">+{money(e.inn)}</span>}
                {e.out > 0 && <span className="block">−{money(e.out)}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ annual */

function AnnualView({ r }: { r: BusinessReport }) {
  const cols = [...r.annual.months, r.annual.total];
  const row = (label: string, pick: (s: Statement) => number | null, strong = false, fmt = money) => (
    <tr key={label} className={`border-t border-border ${strong ? 'bg-primary/5 font-semibold' : ''}`}>
      <td className={`${td} sticky left-0 bg-inherit whitespace-nowrap`}>{label}</td>
      {cols.map((s, i) => (
        <td key={i} className={`${num} ${i === 12 ? 'border-l border-border font-semibold' : ''}`}>
          {fmt(pick(s))}
        </td>
      ))}
    </tr>
  );
  const head = (label: string) => (
    <tr key={label} className="bg-muted/50">
      <td colSpan={14} className="eyebrow px-3 py-2 text-muted-foreground">
        {label}
      </td>
    </tr>
  );
  const cat = (c: FlowCategory) => row(CATEGORY_LABELS[c], (s) => s.actual[c]);
  return (
    <Section title={`Annual report ${r.year}`} note="Closing cash in the full-year column is the year-end balance.">
      <Table min={1500}>
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th className={`${th} sticky left-0 bg-white`}>Line</th>
            {MONTH_NAMES.map((m) => (
              <th key={m} className={`${th} text-right`}>
                {m.slice(0, 3)}
              </th>
            ))}
            <th className={`${th} border-l border-border text-right`}>Full year</th>
          </tr>
        </thead>
        <tbody className="bg-white">
          {head('Money in')}
          {cat('owner_capital')}
          {cat('investor_capital')}
          {cat('loan_proceeds')}
          {cat('rider_collections')}
          {cat('other_income')}
          {cat('requisition_returns')}
          {row('Operating cash received', (s) => s.operatingReceived, true)}
          {head('Operating costs')}
          {OPERATING_COST_CATEGORIES.map(cat)}
          {row('Operating cash paid', (s) => s.operatingPaid, true)}
          {row('Operating cash surplus', (s) => s.operatingSurplus, true)}
          {head('Assets, debt and drawings')}
          {CAPITAL_OUT_CATEGORIES.map(cat)}
          {row('Net transfers between funds', (s) => s.netTransfers)}
          {row('Opening balance entered', (s) => s.openingPosted)}
          {row('Net cash movement', (s) => s.netMovement - s.excludedBeforeStart, true)}
          {row('Opening cash', (s) => s.openingCash)}
          {row('Closing cash', (s) => s.closingCash, true)}
          {head('Budget and collections')}
          {row('Budget set (all categories)', (s) => {
            const vals = BUDGET_CATEGORIES.map((c) => s.budget[c]).filter((v): v is number => v !== undefined);
            return vals.length === 0 ? null : vals.reduce((t, v) => t + v, 0);
          })}
          {row('Total cash paid (excl. transfers)', (s) => s.totalPaid)}
          {row('Scheduled instalments', (s) => s.scheduledInstalments)}
          {row('Collections ÷ instalments', (s) => s.collectionRatio, false, percent)}
        </tbody>
      </Table>
    </Section>
  );
}

/* ---------------------------------------------------------------- cashbook */

async function CashbookView({ r, userId, permissions }: { r: BusinessReport; userId: string; permissions: BusinessPermissions }) {
  const [lines, motorcycles, contracts] = await Promise.all([
    loadCashbookLines(r.period.from, r.period.to),
    permissions.recordCashbook ? listMotorcycleOptions() : Promise.resolve([]),
    permissions.recordCashbook ? listContractOptions() : Promise.resolve([]),
  ]);
  const signedOff = Boolean(r.close?.signedOffAt);
  const fundOptions = r.funds.filter((f) => f.isActive).map((f) => ({ id: f.id, label: `${f.code} · ${f.name}` }));
  const elsewhere = r.monthFlows.filter((f) => f.source !== 'cashbook' && f.source !== 'rider_payment');
  const riderPayments = r.monthFlows.filter((f) => f.source === 'rider_payment');

  return (
    <div className="flex flex-col gap-5">
      {signedOff ? (
        <p className="rounded-(--radius-card) border border-border bg-muted/50 px-4 py-3 text-sm">
          This month is signed off, so its cashbook is frozen. The owner can reopen it on the Month close tab.
        </p>
      ) : (
        permissions.recordCashbook && (
          <CashbookEntryForm
            today={r.today}
            funds={fundOptions}
            motorcycles={motorcycles.map((m) => ({ id: m.id, label: m.label }))}
            contracts={contracts}
          />
        )
      )}

      <Section title={`Cashbook lines · ${monthLabel(r.period.from)}`}>
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">No lines entered for this month.</p>
        ) : (
          <Table min={1000}>
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Fund</th>
                <th className={th}>Category</th>
                <th className={th}>Account</th>
                <th className={th}>Reference</th>
                <th className={th}>Bike / contract</th>
                <th className={`${th} text-right`}>Cash in</th>
                <th className={`${th} text-right`}>Cash out</th>
                <th className={th}>Payee / purpose</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const voided = Boolean(l.voidedAt);
                const canVoid =
                  !voided && !signedOff && (permissions.voidAnyLine || (permissions.recordCashbook && l.createdById === userId));
                return (
                  <tr key={l.id} className={`border-t border-border align-top ${voided ? 'text-muted-foreground line-through decoration-1' : ''}`}>
                    <td className={`${td} whitespace-nowrap`}>{formatDate(l.date)}</td>
                    <td className={`${td} font-mono text-xs`}>{l.fundCode ?? '—'}</td>
                    <td className={td}>{CATEGORY_LABELS[l.category]}</td>
                    <td className={td}>{ACCOUNT_LABELS[l.account]}</td>
                    <td className={td}>{l.reference ?? ''}</td>
                    <td className={td}>{l.bikeOrContract ?? ''}</td>
                    <td className={num}>{l.direction === 'in' ? money(l.amount) : ''}</td>
                    <td className={num}>{l.direction === 'out' ? money(l.amount) : ''}</td>
                    <td className={td}>
                      {l.description}
                      {l.payee && <span className="block text-xs">{l.payee}</span>}
                      <span className="block text-xs text-muted-foreground no-underline">
                        by {l.createdByName ?? '—'}
                        {voided && ` · void by ${l.voidedByName}: ${l.voidReason}`}
                      </span>
                    </td>
                    <td className={td}>{canVoid && <VoidLineButton id={l.id} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Section>

      <Section
        title="Also counted this month, from other records"
        note="These are read from their own ledgers. Do not enter them in the cashbook."
      >
        <p className="text-sm">
          Rider payments: <strong>{riderPayments.length}</strong> payment{riderPayments.length === 1 ? '' : 's'},{' '}
          <span className="font-display">{money(riderPayments.reduce((t, f) => t + f.amount, 0))}</span> (fund{' '}
          {r.funds.find((f) => f.sourceType === 'collections' && f.isActive)?.code ?? '—'}).
        </p>
        {elsewhere.length > 0 && (
          <Table min={760}>
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Source</th>
                <th className={th}>Line</th>
                <th className={th}>Reference</th>
                <th className={th}>Description</th>
                <th className={`${th} text-right`}>In</th>
                <th className={`${th} text-right`}>Out</th>
              </tr>
            </thead>
            <tbody>
              {elsewhere.map((f) => (
                <tr key={f.id} className="border-t border-border">
                  <td className={`${td} whitespace-nowrap`}>{formatDate(f.date)}</td>
                  <td className={td}>{FLOW_SOURCE_LABELS[f.source]}</td>
                  <td className={td}>{CATEGORY_LABELS[f.category]}</td>
                  <td className={td}>{f.reference ?? ''}</td>
                  <td className={td}>{f.description}</td>
                  <td className={num}>{f.direction === 'in' ? money(f.amount) : ''}</td>
                  <td className={num}>{f.direction === 'out' ? money(f.amount) : ''}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------- funds */

function FundsView({
  r,
  permissions,
  period,
  monthHref,
  yearHref,
}: {
  r: BusinessReport;
  permissions: BusinessPermissions;
  period: 'month' | 'year';
  monthHref: string;
  yearHref: string;
}) {
  const rows = period === 'year' ? r.fundsYear : r.fundsMonth;
  const active = new Map(r.funds.map((f) => [f.id, f.isActive]));
  const cols: [string, (x: (typeof rows)[number]) => number][] = [
    ['Opening cash', (x) => x.opening],
    ['Opening balance entered', (x) => x.openingPosted],
    ['Owner capital', (x) => x.ownerCapital],
    ['Investor capital', (x) => x.investorCapital],
    ['Loan proceeds', (x) => x.loanProceeds],
    ['Rider collections', (x) => x.riderCollections],
    ['Other income', (x) => x.otherIncome],
    ['Transfers in', (x) => x.transfersIn],
    ['Motorcycles & phones', (x) => x.motorcycles],
    ['Office rent', (x) => x.officeRent],
    ['Staff house rent', (x) => x.staffHouseRent],
    ['Salaries', (x) => x.salaries],
    ['Other cash paid', (x) => x.otherPaid],
    ['Transfers out', (x) => x.transfersOut],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Period:</span>
        <Link href={monthHref} className={period === 'month' ? 'font-semibold underline' : 'underline-offset-2 hover:underline'}>
          {monthLabel(r.period.from)}
        </Link>
        <span>·</span>
        <Link href={yearHref} className={period === 'year' ? 'font-semibold underline' : 'underline-offset-2 hover:underline'}>
          Year {r.year}
        </Link>
      </div>
      <Section
        title="Funding and allocation"
        note="One row per source of money. Rider payments go to the collections fund automatically. Expenses and purchase requests carry no fund, so they appear under No fund code."
      >
        <Table min={1700}>
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className={`${th} sticky left-0 bg-white`}>Fund</th>
              {cols.map(([label]) => (
                <th key={label} className={`${th} text-right`}>
                  {label}
                </th>
              ))}
              <th className={`${th} border-l border-border text-right`}>Closing cash</th>
              {permissions.writeFunds && <th className={th} />}
            </tr>
          </thead>
          <tbody className="bg-white">
            {rows.map((x) => (
              <tr key={x.fundId ?? 'none'} className="border-t border-border align-top">
                <td className={`${td} sticky left-0 bg-white`}>
                  <span className="font-mono text-xs">{x.code}</span> {x.name}
                  {x.sourceType && (
                    <span className="block text-xs text-muted-foreground">
                      {FUND_SOURCE_LABELS[x.sourceType as FundSourceType] ?? x.sourceType}
                      {x.fundId && active.get(x.fundId) === false ? ' · closed' : ''}
                    </span>
                  )}
                  {x.motorcyclesFunded.length > 0 && (
                    <span className="block text-xs text-muted-foreground">Funded: {x.motorcyclesFunded.join(', ')}</span>
                  )}
                </td>
                {cols.map(([label, pick]) => (
                  <td key={label} className={num}>
                    {pick(x) === 0 ? '' : money(pick(x))}
                  </td>
                ))}
                <td className={`${num} border-l border-border font-semibold`}>{money(x.closing)}</td>
                {permissions.writeFunds && (
                  <td className={td}>{x.fundId && <FundActiveToggle id={x.fundId} isActive={active.get(x.fundId) ?? true} />}</td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      </Section>
      {permissions.writeFunds && <NewFundForm />}
    </div>
  );
}

/* ------------------------------------------------------------------ budget */

async function BudgetView({ r, permissions }: { r: BusinessReport; permissions: BusinessPermissions }) {
  const prevMonth = addMonths(r.period.from, -1);
  const [current, previous] = await Promise.all([loadBudgetDetails(r.period.from), loadBudgetDetails(prevMonth)]);
  const s = r.monthly;
  return (
    <div className="flex flex-col gap-5">
      <Section
        title={`Budget · ${monthLabel(r.period.from)}`}
        note="Planned spending per category. Actuals come from the cashbook, the expense ledgers and paid purchase requests."
      >
        {permissions.writeBudgets ? (
          <BudgetForm
            month={r.period.from}
            current={current.map((b) => ({ category: b.category, amount: b.amount, note: b.note }))}
            previous={previous.map((b) => ({ category: b.category, amount: b.amount, note: b.note }))}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Only the Managing Director sets budgets.</p>
        )}
      </Section>
      <Section title="Budget against actual">
        <Table min={560}>
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className={th}>Category</th>
              <th className={`${th} text-right`}>Budget</th>
              <th className={`${th} text-right`}>Actual</th>
              <th className={`${th} text-right`}>Over / (under)</th>
              <th className={th}>Notes</th>
            </tr>
          </thead>
          <tbody>
            {BUDGET_CATEGORIES.map((c) => {
              const v = variance(s, c);
              return (
                <tr key={c} className="border-t border-border">
                  <td className={td}>{CATEGORY_LABELS[c]}</td>
                  <td className={num}>{s.budget[c] === undefined ? 'not set' : money(s.budget[c])}</td>
                  <td className={num}>{money(s.actual[c])}</td>
                  <td className={`${num} ${v !== null && v > 0 ? 'font-semibold text-overdue' : ''}`}>{money(v)}</td>
                  <td className={`${td} text-muted-foreground`}>{current.find((b) => b.category === c)?.note ?? ''}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ riders */

function RidersView({ r }: { r: BusinessReport }) {
  const t = r.riders.totals;
  return (
    <Section
      title={`Rider payment review · ${monthLabel(r.period.from)}`}
      note="One row per contract: the balance carried in, what fell due this month, what the rider paid, and where that leaves them. Derived from the payment calendar and completed payments; nothing here is typed."
    >
      {r.collectionsNotInReview !== 0 && (
        <p className="text-sm font-semibold text-overdue">
          {money(r.collectionsNotInReview)} of this month&rsquo;s collections is not tied to a contract. Check the payments list.
        </p>
      )}
      <Table min={1000}>
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th className={th}>Contract</th>
            <th className={th}>Rider / bike</th>
            <th className={`${th} text-right`}>Opening due (+) / credit (−)</th>
            <th className={`${th} text-right`}>Scheduled</th>
            <th className={`${th} text-right`}>Collected</th>
            <th className={`${th} text-right`}>Closing arrears</th>
            <th className={`${th} text-right`}>Closing credit</th>
            <th className={th}>Action</th>
          </tr>
        </thead>
        <tbody>
          {r.riders.rows.map((x) => (
            <tr key={x.contractId} className="border-t border-border">
              <td className={`${td} font-mono text-xs`}>{x.contractNumber}</td>
              <td className={td}>
                {x.riderName}
                <span className="block text-xs text-muted-foreground">
                  {x.riderNumber} · {x.motorcycleLabel} · {x.status}
                </span>
              </td>
              <td className={num}>{money(x.opening)}</td>
              <td className={num}>{money(x.scheduled)}</td>
              <td className={num}>{money(x.collected)}</td>
              <td className={`${num} ${x.closingArrears > 0 ? 'font-semibold text-overdue' : ''}`}>{x.closingArrears ? money(x.closingArrears) : ''}</td>
              <td className={`${num} text-[color:var(--color-paid)]`}>{x.closingCredit ? money(x.closingCredit) : ''}</td>
              <td className={td}>{RIDER_ACTION_LABELS[x.action]}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-muted/40 font-semibold">
            <td className={td} colSpan={2}>
              Total ({r.riders.rows.length} contracts)
            </td>
            <td className={num}>{money(t.opening)}</td>
            <td className={num}>{money(t.scheduled)}</td>
            <td className={num}>{money(t.collected)}</td>
            <td className={num}>{money(t.closingArrears)}</td>
            <td className={num}>{money(t.closingCredit)}</td>
            <td />
          </tr>
        </tbody>
      </Table>
    </Section>
  );
}

/* ------------------------------------------------------------------- fleet */

async function FleetView({ r, permissions }: { r: BusinessReport; permissions: BusinessPermissions }) {
  const [fleet, options] = await Promise.all([
    loadFleet(),
    permissions.writeFleet ? listMotorcycleOptions() : Promise.resolve([]),
  ]);
  const rows = fleetRows(fleet);
  const missingCost = new Set(rows.filter((x) => x.purchaseCost === null).map((x) => x.motorcycleId)).size;
  return (
    <div className="flex flex-col gap-4">
      {permissions.writeFleet && (
        <MotorcyclePurchaseForm
          motorcycles={options}
          funds={fleet.funds.filter((f) => f.isActive).map((f) => ({ id: f.id, label: `${f.code} · ${f.name}` }))}
          today={r.today}
        />
      )}
      <Section
        title="Motorcycle and contract register"
        note={
          missingCost > 0
            ? `${missingCost} motorcycle${missingCost === 1 ? ' has' : 's have'} no purchase cost recorded yet.`
            : undefined
        }
      >
        <Table min={1500}>
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className={th}>Bike code</th>
              <th className={th}>Plate</th>
              <th className={th}>Contract</th>
              <th className={th}>Rider</th>
              <th className={th}>Purchase date</th>
              <th className={`${th} text-right`}>Purchase cost</th>
              <th className={th}>Fund</th>
              <th className={th}>Start</th>
              <th className={th}>End</th>
              <th className={`${th} text-right`}>Daily rate</th>
              <th className={`${th} text-right`}>Contract total</th>
              <th className={th}>Status</th>
              <th className={th}>Handover</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={`${x.motorcycleId}:${x.contractId ?? 'none'}`} className="border-t border-border">
                <td className={`${td} font-mono text-xs`}>{x.code}</td>
                <td className={td}>{x.plate ?? '—'}</td>
                <td className={`${td} font-mono text-xs`}>{x.contractNumber ?? '—'}</td>
                <td className={td}>{x.riderName ? `${x.riderName} (${x.riderNumber})` : '—'}</td>
                <td className={td}>{formatDate(x.purchaseDate)}</td>
                <td className={num}>
                  {money(x.purchaseCost)}
                  {x.purchaseCashRecorded > 0 && x.purchaseCashRecorded !== x.purchaseCost && (
                    <span className="block text-xs text-muted-foreground">cashbook {money(x.purchaseCashRecorded)}</span>
                  )}
                </td>
                <td className={`${td} font-mono text-xs`}>{x.purchaseFundCode ?? ''}</td>
                <td className={td}>{formatDate(x.startDate)}</td>
                <td className={td}>{formatDate(x.endDate)}</td>
                <td className={num}>{money(x.dailyRate)}</td>
                <td className={num}>{money(x.contractTotal)}</td>
                <td className={td}>{x.status}</td>
                <td className={td}>{formatDate(x.handoverDate)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------- month close */

function CloseView({ r, permissions, basePath }: { r: BusinessReport; permissions: BusinessPermissions; basePath: string }) {
  const close = r.close;
  const signedOff = Boolean(close?.signedOffAt);
  const monthOver = r.period.to < r.today;
  const countsComplete =
    close !== null && close.bankBalance !== null && close.walletBalance !== null && close.cashOnHand !== null;
  const blockedReason = !monthOver
    ? 'The month can be signed off once it has ended.'
    : !countsComplete
      ? 'Count and save the bank, wallet and cash balances first.'
      : null;
  const rec = r.closeRecon;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex flex-col gap-4">
        <Section title={`Month close · ${monthLabel(r.period.from)}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Figure label="Closing cash (computed)" value={money(r.monthly.closingCash)} />
            <Figure label="Counted" value={money(rec.counted)} />
            <Figure
              label="Difference"
              value={money(rec.difference)}
              tone={rec.difference !== null && rec.difference !== 0 ? 'text-overdue' : undefined}
            />
          </div>
          {signedOff && close && (
            <p className="rounded-(--radius-card) border border-[color:var(--color-paid)] bg-[color:var(--color-paid)]/5 px-4 py-3 text-sm">
              Signed off by <strong>{close.signedOffByName}</strong> on {formatDateTime(close.signedOffAt)} against a closing
              cash of <span className="font-display">{money(close.signedClosingCash)}</span>.
              {rec.changedSinceSignOff !== null && rec.changedSinceSignOff !== 0 && (
                <span className="mt-1 block font-semibold text-overdue">
                  Records dated in this month changed after sign-off: closing cash is now {money(r.monthly.closingCash)} (
                  {rec.changedSinceSignOff > 0 ? '+' : ''}
                  {money(rec.changedSinceSignOff)}). A payment or expense was recorded late.
                </span>
              )}
            </p>
          )}
          {permissions.prepareClose ? (
            <MonthCloseForm
              key={`${r.period.from}:${close?.preparedAt ?? ''}:${close?.signedOffAt ?? ''}`}
              month={r.period.from}
              locked={signedOff}
              initial={{
                bankBalance: close?.bankBalance ?? null,
                walletBalance: close?.walletBalance ?? null,
                cashOnHand: close?.cashOnHand ?? null,
                notes: close?.notes ?? null,
                nextAction: close?.nextAction ?? null,
                actionOwner: close?.actionOwner ?? null,
                actionDue: close?.actionDue ?? null,
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">You can view the month close but not change it.</p>
          )}
          {close?.preparedAt && (
            <p className="text-xs text-muted-foreground">
              Last saved by {close.preparedByName} on {formatDateTime(close.preparedAt)}.
            </p>
          )}
          {permissions.signOff && (
            <SignOffControls
              month={r.period.from}
              signedOff={signedOff}
              canSignOff={blockedReason === null}
              blockedReason={blockedReason}
            />
          )}
        </Section>
      </div>
      <Section title={`Sign-off register · ${r.year}`}>
        <Table min={420}>
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className={th}>Month</th>
              <th className={`${th} text-right`}>Counted</th>
              <th className={th}>Reviewed by</th>
              <th className={th}>Action</th>
            </tr>
          </thead>
          <tbody>
            {MONTH_NAMES.map((name, i) => {
              const m = `${r.year}-${String(i + 1).padStart(2, '0')}-01`;
              const c = r.closes.find((x) => x.month === m);
              const counted =
                c && c.bankBalance !== null && c.walletBalance !== null && c.cashOnHand !== null
                  ? c.bankBalance + c.walletBalance + c.cashOnHand
                  : null;
              return (
                <tr key={m} className="border-t border-border">
                  <td className={td}>
                    <Link className="underline-offset-2 hover:underline" href={`${basePath}?view=close&year=${r.year}&month=${i + 1}`}>
                      {name.slice(0, 3)}
                    </Link>
                  </td>
                  <td className={num}>{money(counted)}</td>
                  <td className={td}>
                    {c?.signedOffAt ? `✓ ${c.signedOffByName}` : c?.preparedAt ? 'Counted, not signed' : ''}
                  </td>
                  <td className={`${td} text-xs`}>
                    {c?.nextAction ?? ''}
                    {c?.actionOwner && <span className="block text-muted-foreground">{c.actionOwner}{c.actionDue ? ` · by ${formatDate(c.actionDue)}` : ''}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Section>
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-(--radius-card) border border-border bg-white p-3">
      <p className="eyebrow text-muted-foreground">{label}</p>
      <p className={`font-display text-xl font-semibold ${tone ?? ''}`}>{value}</p>
    </div>
  );
}
