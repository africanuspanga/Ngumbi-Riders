import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { checkPermission } from '@/lib/auth/session';
import { getBusinessReport, parseReportMonth } from '@/lib/business/report';
import { listMotorcycleOptions, loadBudgetDetailsRange, loadFleet } from '@/lib/business/queries';
import {
  fleetRows,
  monthPeriod,
  riderReview,
  variance,
  type Statement,
} from '@/lib/business/compute';
import {
  ACCOUNT_LABELS,
  BUDGET_CATEGORIES,
  CAPITAL_OUT_CATEGORIES,
  CATEGORY_LABELS,
  FLOW_SOURCE_LABELS,
  FUND_SOURCE_LABELS,
  MONTH_NAMES,
  OPERATING_COST_CATEGORIES,
  RIDER_ACTION_LABELS,
  type BudgetCategory,
  type FlowCategory,
  type FundSourceType,
} from '@/lib/business/constants';

/*
 * The business report as an Excel workbook (client request 2026-12-02,
 * D-058), laid out like the workbook the owner was given: Monthly, Annual,
 * Funds, Cashbook, Budget, Riders, Fleet, Month Close — plus a Notes sheet
 * saying where each figure comes from.
 *
 * Values, not formulas: every number is computed by lib/business/compute.ts,
 * the same code the screen uses, so the file and the page cannot disagree.
 * The Cashbook sheet lists EVERY flow of the year from every source (with a
 * Source column), so any figure on Monthly can be traced back to its rows.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const MONEY = '#,##0;(#,##0);"-"';
const GREEN = 'FF1F5F3F';

type Cell = string | number | null;

function sheet(wb: ExcelJS.Workbook, name: string, title: string, subtitle: string) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.getCell('A1').value = title;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: GREEN } };
  ws.getCell('A2').value = subtitle;
  ws.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
  return ws;
}

function header(ws: ExcelJS.Worksheet, row: number, labels: string[]) {
  const r = ws.getRow(row);
  labels.forEach((l, i) => {
    const c = r.getCell(i + 1);
    c.value = l;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
  r.height = 30;
}

function put(ws: ExcelJS.Worksheet, row: number, values: Cell[], opts: { bold?: boolean; moneyFrom?: number; fill?: string } = {}) {
  const r = ws.getRow(row);
  values.forEach((v, i) => {
    const c = r.getCell(i + 1);
    c.value = v;
    if (typeof v === 'number' && i + 1 >= (opts.moneyFrom ?? 2)) c.numFmt = MONEY;
    if (opts.bold) c.font = { bold: true };
    if (opts.fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.fill } };
  });
}

function widths(ws: ExcelJS.Worksheet, w: number[]) {
  w.forEach((width, i) => (ws.getColumn(i + 1).width = width));
}

/** The Monthly / Annual statement rows, shared by both sheets. */
function statementRows(): { label: string; pick: (s: Statement) => number | null; bold?: boolean; head?: boolean; budget?: BudgetCategory | 'operating'; ratio?: boolean }[] {
  const cat = (c: FlowCategory) => ({ label: CATEGORY_LABELS[c], pick: (s: Statement) => s.actual[c] });
  const spend = (c: BudgetCategory) => ({ ...cat(c), budget: c });
  const none = () => null;
  return [
    { label: 'Money in', pick: none, head: true },
    cat('owner_capital'),
    cat('investor_capital'),
    cat('loan_proceeds'),
    cat('rider_collections'),
    cat('other_income'),
    cat('requisition_returns'),
    { label: 'Operating cash received', pick: (s) => s.operatingReceived, bold: true },
    { label: 'Operating costs', pick: none, head: true },
    ...OPERATING_COST_CATEGORIES.map(spend),
    { label: 'Operating cash paid', pick: (s) => s.operatingPaid, bold: true, budget: 'operating' as const },
    { label: 'Operating cash surplus', pick: (s) => s.operatingSurplus, bold: true },
    { label: 'Assets, debt and drawings', pick: none, head: true },
    ...CAPITAL_OUT_CATEGORIES.map(spend),
    { label: 'Net transfers between funds', pick: (s) => s.netTransfers },
    { label: 'Opening balance entered this period', pick: (s) => s.openingPosted },
    { label: 'Recorded before the opening balance (not in cash)', pick: (s) => -s.excludedBeforeStart },
    { label: 'Net cash movement', pick: (s) => s.netMovement - s.excludedBeforeStart, bold: true },
    { label: 'Opening cash', pick: (s) => s.openingCash },
    { label: 'Closing cash', pick: (s) => s.closingCash, bold: true },
    { label: 'Collection rate', pick: none, head: true },
    { label: 'Scheduled instalments', pick: (s) => s.scheduledInstalments },
    { label: 'Collections ÷ instalments', pick: (s) => s.collectionRatio, ratio: true },
    { label: 'Total cash paid (excl. transfers)', pick: (s) => s.totalPaid },
  ];
}

export async function GET(request: Request) {
  const actor = await checkPermission('reports.export');
  if (!actor) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const sp = Object.fromEntries(new URL(request.url).searchParams.entries());
  const { year, month } = parseReportMonth(sp);
  const r = await getBusinessReport(year, month);
  const [fleet, budgetLines, motorcycleOptions] = await Promise.all([
    loadFleet(),
    loadBudgetDetailsRange(`${year}-01-01`, `${year}-12-31`),
    listMotorcycleOptions(),
  ]);

  const mm = String(month).padStart(2, '0');
  const monthName = `${MONTH_NAMES[month - 1]} ${year}`;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Ng'umbi Riders";
  wb.created = new Date();

  /* ---------------------------------------------------------------- Monthly */
  {
    const ws = sheet(wb, 'Monthly', `Monthly business report (TZS) — ${monthName}`, `Generated ${r.today}. Cash basis: money is counted on the day it moved.`);
    header(ws, 4, ['Line', 'Actual', 'Budget', 'Over / (under)', '', 'Month-end reconciliation', 'Amount (TZS)']);
    const s = r.monthly;
    let row = 5;
    for (const l of statementRows()) {
      if (l.head) {
        put(ws, row, [l.label], { bold: true, fill: 'FFEEF3EF' });
      } else if (l.ratio) {
        put(ws, row, [l.label, l.pick(s)]);
        ws.getCell(row, 2).numFmt = '0.0%';
      } else {
        let budget: number | null = null;
        let over: number | null = null;
        if (l.budget === 'operating') {
          const all = OPERATING_COST_CATEGORIES.every((c) => s.budget[c] !== undefined);
          budget = all ? OPERATING_COST_CATEGORIES.reduce((t, c) => t + (s.budget[c] ?? 0), 0) : null;
          over = budget === null ? null : s.operatingPaid - budget;
        } else if (l.budget) {
          budget = s.budget[l.budget] ?? null;
          over = variance(s, l.budget);
        }
        put(ws, row, [l.label, l.pick(s), budget, over], { bold: l.bold });
      }
      row += 1;
    }
    const checks: [string, Cell][] = [
      ['Bank + wallet + cash counted', r.closeRecon.counted],
      ['Difference (counted minus closing cash)', r.closeRecon.difference],
      ['Rider arrears at month end', r.riders.totals.closingArrears],
      ['Rider credits (paid ahead)', r.riders.totals.closingCredit],
      ['Collections missing from rider review', r.collectionsNotInReview],
      ['Cash in without a fund code', r.unfunded.in],
      ['Cash out without a fund code', r.unfunded.out],
      ['Transfers in less transfers out', s.netTransfers],
      ['Spending categories without a budget', s.budgetMissing],
      ['Month close', r.close?.signedOffAt ? `Signed off by ${r.close.signedOffByName}` : r.close?.preparedAt ? 'Counted, not signed off' : 'Not closed'],
      ['Balances start on', s.cashStart ?? 'No opening balance entered — all recorded history'],
    ];
    checks.forEach(([label, value], i) => {
      ws.getCell(5 + i, 6).value = label;
      const c = ws.getCell(5 + i, 7);
      c.value = value;
      if (typeof value === 'number' && label !== 'Spending categories without a budget') c.numFmt = MONEY;
    });
    widths(ws, [44, 16, 16, 16, 3, 40, 22]);
  }

  /* ----------------------------------------------------------------- Annual */
  {
    const ws = sheet(wb, 'Annual', `Annual business report (TZS) — ${year}`, 'Closing cash in the Full year column is the year-end balance.');
    header(ws, 4, ['Line', ...MONTH_NAMES.map((m) => m.slice(0, 3)), 'Full year']);
    const cols = [...r.annual.months, r.annual.total];
    let row = 5;
    for (const l of statementRows()) {
      if (l.head) {
        put(ws, row, [l.label], { bold: true, fill: 'FFEEF3EF' });
      } else {
        put(ws, row, [l.label, ...cols.map((s) => l.pick(s))], { bold: l.bold });
        if (l.ratio) for (let i = 2; i <= 14; i++) ws.getCell(row, i).numFmt = '0.0%';
      }
      row += 1;
    }
    put(ws, row, ['Budget set (all categories)', ...cols.map((s) => {
      const v = BUDGET_CATEGORIES.map((c) => s.budget[c]).filter((x): x is number => x !== undefined);
      return v.length ? v.reduce((t, x) => t + x, 0) : null;
    })]);
    widths(ws, [44, ...Array(13).fill(14)]);
  }

  /* ------------------------------------------------------------------ Funds */
  {
    const ws = sheet(wb, 'Funds', 'Funding and allocation (TZS)', 'Rider payments are credited to the collections fund; expenses and purchase requests carry no fund.');
    const heads = ['Fund code', 'Fund / source', 'Opening cash', 'Opening balance entered', 'Owner capital', 'Investor capital', 'Loan proceeds', 'Rider collections', 'Other income', 'Transfers in', 'Motorcycles & phones', 'Office rent', 'Staff house rent', 'Salaries', 'Other cash paid', 'Transfers out', 'Closing cash', 'Motorcycles funded'];
    let row = 4;
    for (const [label, rows] of [[monthName, r.fundsMonth], [`Year ${year}`, r.fundsYear]] as const) {
      put(ws, row, [`Period: ${label}`], { bold: true });
      row += 1;
      header(ws, row, heads);
      row += 1;
      for (const x of rows) {
        put(
          ws,
          row,
          [
            x.code,
            `${x.name}${x.sourceType ? ` (${FUND_SOURCE_LABELS[x.sourceType as FundSourceType] ?? x.sourceType})` : ''}`,
            x.opening, x.openingPosted, x.ownerCapital, x.investorCapital, x.loanProceeds, x.riderCollections,
            x.otherIncome, x.transfersIn, x.motorcycles, x.officeRent, x.staffHouseRent, x.salaries, x.otherPaid,
            x.transfersOut, x.closing, x.motorcyclesFunded.join(', '),
          ],
          { moneyFrom: 3 },
        );
        row += 1;
      }
      row += 1;
    }
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 5 }];
    widths(ws, [12, 36, ...Array(15).fill(14), 30]);
  }

  /* --------------------------------------------------------------- Cashbook */
  {
    const ws = sheet(wb, 'Cashbook', `Cashbook (TZS) — every recorded flow, ${year}`, 'Manual lines plus everything the system records elsewhere. Voided lines are left out.');
    header(ws, 4, ['Date', 'Fund code', 'Category', 'Bank / wallet / cash', 'Receipt / reference', 'Bike / contract', 'Cash in', 'Cash out', 'Payee / purpose', 'Source']);
    const fundCode = new Map(r.funds.map((f) => [f.id, f.code]));
    const motoLabel = new Map(motorcycleOptions.map((m) => [m.id, m.label]));
    const contractNo = new Map(r.raw.contracts.map((c) => [c.id, c.contractNumber]));
    const yearFlows = r.raw.flows.filter((f) => f.date >= `${year}-01-01` && f.date <= `${year}-12-31`);
    let row = 5;
    for (const f of yearFlows) {
      const bike = [f.motorcycleId ? motoLabel.get(f.motorcycleId) : null, f.contractId ? contractNo.get(f.contractId) : null]
        .filter(Boolean)
        .join(' · ');
      put(
        ws,
        row,
        [
          f.date,
          f.fundId ? (fundCode.get(f.fundId) ?? '') : '',
          CATEGORY_LABELS[f.category],
          f.account ? ACCOUNT_LABELS[f.account] : '',
          f.reference ?? '',
          bike,
          f.direction === 'in' ? f.amount : null,
          f.direction === 'out' ? f.amount : null,
          f.description,
          FLOW_SOURCE_LABELS[f.source],
        ],
        { moneyFrom: 7 },
      );
      row += 1;
    }
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, row - 1), column: 10 } };
    widths(ws, [12, 10, 30, 14, 18, 24, 14, 14, 44, 24]);
  }

  /* ----------------------------------------------------------------- Budget */
  {
    const ws = sheet(wb, 'Budget', `Monthly budget (TZS) — ${year}`, 'Planned spending per category. A category with no row has no budget (not a budget of zero).');
    header(ws, 4, ['Month', 'Category', 'Budget (TZS)', 'Basis / notes']);
    let row = 5;
    for (const b of budgetLines) {
      put(ws, row, [b.month, CATEGORY_LABELS[b.category], b.amount, b.note ?? ''], { moneyFrom: 3 });
      row += 1;
    }
    widths(ws, [12, 32, 16, 50]);
  }

  /* ----------------------------------------------------------------- Riders */
  {
    const ws = sheet(wb, 'Riders', `Rider payment review (TZS) — ${year}`, 'One row per contract per month. Opening = balance carried in: owed (+) or paid ahead (−).');
    header(ws, 4, ['Month', 'Contract ID', 'Rider / bike', 'Opening due (+) / credit (−)', 'Scheduled this month', 'Cash collected', 'Closing arrears', 'Closing credit', 'Action']);
    const collections = r.raw.flows
      .filter((f) => f.source === 'rider_payment' && f.contractId)
      .map((f) => ({ contractId: f.contractId as string, date: f.date, amount: f.amount }));
    const lastMonth = year < Number(r.today.slice(0, 4)) ? 12 : year > Number(r.today.slice(0, 4)) ? 0 : Number(r.today.slice(5, 7));
    let row = 5;
    for (let m = 1; m <= lastMonth; m++) {
      const review = riderReview({ contracts: r.raw.contracts, scheduled: r.raw.scheduled, collections, period: monthPeriod(year, m) });
      for (const x of review.rows) {
        put(
          ws,
          row,
          [
            `${year}-${String(m).padStart(2, '0')}`,
            x.contractNumber,
            `${x.riderName} (${x.riderNumber}) · ${x.motorcycleLabel}`,
            x.opening,
            x.scheduled,
            x.collected,
            x.closingArrears,
            x.closingCredit,
            RIDER_ACTION_LABELS[x.action],
          ],
          { moneyFrom: 4 },
        );
        row += 1;
      }
    }
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, row - 1), column: 9 } };
    widths(ws, [10, 14, 40, 18, 16, 16, 16, 16, 14]);
  }

  /* ------------------------------------------------------------------ Fleet */
  {
    const ws = sheet(wb, 'Fleet', 'Motorcycle and contract register (TZS)', 'One row per contract; a motorcycle that never had one still has a row.');
    header(ws, 4, ['Bike code', 'Plate', 'Make / model', 'Contract ID', 'Rider name / ID', 'Purchase date', 'Purchase cost', 'Purchase cash in cashbook', 'Paid from fund', 'Start date', 'End date', 'Daily rate', 'Contract total', 'Status', 'Handover date', 'Agreement reference']);
    let row = 5;
    for (const x of fleetRows(fleet)) {
      put(
        ws,
        row,
        [
          x.code, x.plate ?? '', x.makeModel, x.contractNumber ?? '', x.riderName ? `${x.riderName} (${x.riderNumber})` : '',
          x.purchaseDate ?? '', x.purchaseCost, x.purchaseCashRecorded || null, x.purchaseFundCode ?? '',
          x.startDate ?? '', x.endDate ?? '', x.dailyRate, x.contractTotal, x.status, x.handoverDate ?? '',
          x.contractNumber ?? '',
        ],
        { moneyFrom: 7 },
      );
      row += 1;
    }
    widths(ws, [22, 12, 18, 14, 30, 12, 14, 16, 10, 12, 12, 12, 14, 12, 12, 16]);
  }

  /* ------------------------------------------------------------ Month Close */
  {
    const ws = sheet(wb, 'Month Close', `Month-end sign-off (TZS) — ${year}`, 'Counted balances against the computed closing cash.');
    header(ws, 4, ['Report month', 'Bank balance', 'Wallet balance', 'Cash on hand', 'Counted total', 'Closing cash (computed)', 'Difference', 'Reviewed by', 'Signed off', 'Notes / next action', 'Action owner', 'Action due date']);
    let row = 5;
    for (let m = 1; m <= 12; m++) {
      const key = `${year}-${String(m).padStart(2, '0')}-01`;
      const c = r.closes.find((x) => x.month === key);
      if (!c) continue;
      const counted = c.bankBalance !== null && c.walletBalance !== null && c.cashOnHand !== null ? c.bankBalance + c.walletBalance + c.cashOnHand : null;
      const closing = r.annual.months[m - 1]?.closingCash ?? null;
      put(
        ws,
        row,
        [
          key, c.bankBalance, c.walletBalance, c.cashOnHand, counted, closing,
          counted === null || closing === null ? null : counted - closing,
          c.signedOffByName ?? c.preparedByName ?? '',
          c.signedOffAt ? c.signedOffAt.slice(0, 10) : '',
          [c.notes, c.nextAction].filter(Boolean).join(' — '),
          c.actionOwner ?? '',
          c.actionDue ?? '',
        ],
      );
      row += 1;
    }
    widths(ws, [12, 14, 14, 14, 14, 18, 14, 22, 12, 50, 18, 14]);
  }

  /* ------------------------------------------------------------------ Notes */
  {
    const ws = wb.addWorksheet('Notes');
    const lines = [
      'How this workbook is built',
      '',
      'Every figure comes from the system. Nothing in this file is typed by hand, so it cannot drift from the screen.',
      'Rider collections = completed rider payments (cash and mobile money), on the East Africa day they settled.',
      'Expenses = motorcycle expenses + department expenses not tied to a purchase request.',
      'Purchase requests count on the day they were marked PAID, split by their lines. A motorcycle or phone request counts whole under that purpose.',
      'Spend accounted for at retirement is the same money as the request payout, so it is not counted again. Cash handed back at retirement is shown as income.',
      'Capital, loans, rent, salaries, loan repayments, owner drawings and fund transfers come from the cashbook.',
      'Balances start at the earliest "Opening cash" cashbook line; flows before it are shown as activity but left out of cash.',
      'Scheduled instalments = rider payment days due in the period (cancelled, postponed and waived days excluded).',
      'Collections ÷ instalments can exceed 100%: cash collected includes arrears and advance payments.',
    ];
    lines.forEach((l, i) => {
      ws.getCell(i + 1, 1).value = l;
      if (i === 0) ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: GREEN } };
    });
    ws.getColumn(1).width = 130;
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="ngumbi-business-report-${year}-${mm}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
