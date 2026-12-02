import { describe, expect, it } from 'vitest';
import {
  addMonths,
  annualStatement,
  balanceAt,
  budgetFor,
  cashStartDate,
  closeReconciliation,
  fleetRows,
  fundRows,
  monthPeriod,
  riderReview,
  splitPayout,
  statementFor,
  unfundedCashbook,
  variance,
  type CashFlow,
} from '@/lib/business/compute';
import { BUDGET_CATEGORIES, mapExpenseCategory } from '@/lib/business/constants';

let n = 0;
function flow(p: Partial<CashFlow> & Pick<CashFlow, 'date' | 'direction' | 'category' | 'amount'>): CashFlow {
  n += 1;
  return {
    id: `f${n}`,
    fundId: null,
    account: null,
    source: 'cashbook',
    reference: null,
    description: 'x',
    ...p,
  };
}

const COLLECTIONS = 'fund-collections';
const OWNER = 'fund-owner';

/** A small business: capital in Dec, rent, a bike bought, riders paying. */
function business(): CashFlow[] {
  return [
    // Before the books were opened: recorded rider money from November.
    flow({ date: '2026-11-20', direction: 'in', category: 'rider_collections', amount: 400_000, source: 'rider_payment', fundId: COLLECTIONS, contractId: 'c1' }),
    // The owner opens the books on 1 December with what is actually in hand.
    flow({ date: '2026-12-01', direction: 'in', category: 'opening_cash', amount: 1_000_000, fundId: OWNER, account: 'bank' }),
    flow({ date: '2026-12-02', direction: 'in', category: 'owner_capital', amount: 3_000_000, fundId: OWNER, account: 'bank' }),
    flow({ date: '2026-12-03', direction: 'out', category: 'motorcycle_purchase', amount: 2_900_000, fundId: OWNER, account: 'bank', motorcycleId: 'm1' }),
    flow({ date: '2026-12-05', direction: 'out', category: 'office_rent', amount: 300_000, account: 'cash' }),
    flow({ date: '2026-12-06', direction: 'in', category: 'rider_collections', amount: 300_000, source: 'rider_payment', fundId: COLLECTIONS, contractId: 'c1' }),
    flow({ date: '2026-12-07', direction: 'out', category: 'repairs', amount: 50_000, source: 'motorcycle_expense' }),
    flow({ date: '2026-12-10', direction: 'out', category: 'owner_drawings', amount: 200_000, fundId: OWNER, account: 'cash' }),
    flow({ date: '2027-01-05', direction: 'in', category: 'rider_collections', amount: 300_000, source: 'rider_payment', fundId: COLLECTIONS, contractId: 'c1' }),
  ];
}

describe('calendar helpers', () => {
  it('handles month ends and year rollover', () => {
    expect(monthPeriod(2027, 2)).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(monthPeriod(2028, 2).to).toBe('2028-02-29');
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01');
  });
});

describe('monthly statement', () => {
  it('groups every flow onto its workbook line', () => {
    const s = statementFor({ flows: business(), period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 600_000 });
    expect(s.fundingIn).toBe(3_000_000);
    expect(s.operatingReceived).toBe(300_000);
    expect(s.operatingPaid).toBe(350_000); // rent 300k + repairs 50k
    expect(s.operatingSurplus).toBe(-50_000);
    expect(s.capitalOut).toBe(3_100_000); // bike + drawings
    expect(s.openingPosted).toBe(1_000_000);
    expect(s.netMovement).toBe(3_000_000 - 50_000 - 3_100_000 + 1_000_000);
    expect(s.totalPaid).toBe(3_450_000);
    expect(s.collectionRatio).toBeCloseTo(0.5);
  });

  it('starts balances at the opening-cash line and says what it left out', () => {
    const flows = business();
    expect(cashStartDate(flows)).toBe('2026-12-01');
    const nov = statementFor({ flows, period: monthPeriod(2026, 11), budget: {}, scheduledInstalments: 0 });
    // November happened before the books were opened: shown as activity, not in balances.
    expect(nov.actual.rider_collections).toBe(400_000);
    expect(nov.excludedBeforeStart).toBe(400_000);
    expect(nov.closingCash).toBe(0);

    const dec = statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 0 });
    expect(dec.openingCash).toBe(0);
    expect(dec.closingCash).toBe(1_000_000 + 3_000_000 - 2_900_000 - 300_000 + 300_000 - 50_000 - 200_000);
  });

  it('always satisfies closing = opening + net movement − excluded', () => {
    const flows = business();
    for (const [y, m] of [[2026, 11], [2026, 12], [2027, 1], [2027, 2]] as const) {
      const s = statementFor({ flows, period: monthPeriod(y, m), budget: {}, scheduledInstalments: 0 });
      expect(s.closingCash).toBe(s.openingCash + s.netMovement - s.excludedBeforeStart);
    }
    const dec = statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 0 });
    const jan = statementFor({ flows, period: monthPeriod(2027, 1), budget: {}, scheduledInstalments: 0 });
    expect(jan.openingCash).toBe(dec.closingCash);
  });

  it('runs balances over all history until an opening line exists', () => {
    const flows = business().filter((f) => f.category !== 'opening_cash');
    expect(cashStartDate(flows)).toBeNull();
    expect(balanceAt(flows, '2026-11-30', null)).toBe(400_000);
    const s = statementFor({ flows, period: monthPeriod(2026, 11), budget: {}, scheduledInstalments: 0 });
    expect(s.cashStart).toBeNull();
    expect(s.excludedBeforeStart).toBe(0);
    expect(s.closingCash).toBe(400_000);
  });

  it('reports a budget variance only where a budget was set', () => {
    const budget = budgetFor(
      [
        { month: '2026-12-01', category: 'office_rent', amount: 250_000 },
        { month: '2027-01-01', category: 'office_rent', amount: 999 },
      ],
      monthPeriod(2026, 12),
    );
    const s = statementFor({ flows: business(), period: monthPeriod(2026, 12), budget, scheduledInstalments: 0 });
    expect(variance(s, 'office_rent')).toBe(50_000);
    expect(variance(s, 'salaries')).toBeNull();
    expect(s.budgetMissing).toBe(BUDGET_CATEGORIES.length - 1);
  });

  it('shows a one-sided fund transfer instead of hiding it', () => {
    const flows = [
      flow({ date: '2026-12-01', direction: 'in', category: 'opening_cash', amount: 500, fundId: OWNER }),
      flow({ date: '2026-12-02', direction: 'out', category: 'transfer_out', amount: 100, fundId: OWNER }),
    ];
    const s = statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 0 });
    expect(s.netTransfers).toBe(-100);
    flows.push(flow({ date: '2026-12-02', direction: 'in', category: 'transfer_in', amount: 100, fundId: COLLECTIONS }));
    expect(statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 0 }).netTransfers).toBe(0);
  });

  it('has no ratio when nothing was scheduled, and lets it pass 100%', () => {
    const flows = business();
    expect(statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 0 }).collectionRatio).toBeNull();
    expect(statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 100_000 }).collectionRatio).toBe(3);
  });
});

describe('annual statement', () => {
  it('sums the months and carries the balance across the year', () => {
    const a = annualStatement({
      year: 2026,
      flows: business(),
      budgets: [
        { month: '2026-11-01', category: 'salaries', amount: 100 },
        { month: '2026-12-01', category: 'salaries', amount: 200 },
      ],
      scheduled: [
        { contractId: 'c1', dueDate: '2026-11-30', amount: 300_000 },
        { contractId: 'c1', dueDate: '2026-12-31', amount: 300_000 },
      ],
    });
    expect(a.months).toHaveLength(12);
    expect(a.total.actual.rider_collections).toBe(a.months.reduce((s, m) => s + m.actual.rider_collections, 0));
    expect(a.total.openingCash).toBe(a.months[0]!.openingCash);
    expect(a.total.closingCash).toBe(a.months[11]!.closingCash);
    expect(a.total.budget.salaries).toBe(300);
    expect(a.total.scheduledInstalments).toBe(600_000);
  });
});

describe('funds', () => {
  it('balances each fund and keeps spend without a fund visible', () => {
    const flows = business();
    const rows = fundRows({
      funds: [
        { id: COLLECTIONS, code: 'F00', name: 'Collections', sourceType: 'collections', isActive: true },
        { id: OWNER, code: 'F01', name: 'Owner savings', sourceType: 'owner_capital', isActive: true },
      ],
      flows,
      period: monthPeriod(2026, 12),
      motorcycles: [{ code: 'NGR-M-0001', purchaseFundId: OWNER }],
    });
    const owner = rows.find((r) => r.code === 'F01')!;
    expect(owner.openingPosted).toBe(1_000_000);
    expect(owner.ownerCapital).toBe(3_000_000);
    expect(owner.motorcycles).toBe(2_900_000);
    expect(owner.otherPaid).toBe(200_000); // drawings
    expect(owner.closing).toBe(900_000);
    expect(owner.motorcyclesFunded).toEqual(['NGR-M-0001']);

    // November's collections predate the books: not in any fund balance.
    const collections = rows.find((r) => r.code === 'F00')!;
    expect(collections.opening).toBe(0);
    expect(collections.closing).toBe(300_000);

    const unfunded = rows.find((r) => r.fundId === null)!;
    expect(unfunded.officeRent).toBe(300_000);
    expect(unfunded.otherPaid).toBe(50_000);

    const dec = statementFor({ flows, period: monthPeriod(2026, 12), budget: {}, scheduledInstalments: 0 });
    expect(rows.reduce((s, r) => s + r.closing, 0)).toBe(dec.closingCash);
  });

  it('flags manual lines without a fund', () => {
    expect(unfundedCashbook(business(), monthPeriod(2026, 12))).toEqual({ in: 0, out: 300_000 });
  });
});

describe('rider review', () => {
  const contracts = [
    { id: 'c1', contractNumber: 'NGR-C-0003', riderName: 'Jacob', riderNumber: 'R1', motorcycleLabel: 'M1', status: 'active' },
    { id: 'c2', contractNumber: 'NGR-C-0005', riderName: 'Charles', riderNumber: 'R2', motorcycleLabel: 'M2', status: 'active' },
    { id: 'c3', contractNumber: 'NGR-C-0009', riderName: 'Idle', riderNumber: 'R3', motorcycleLabel: 'M3', status: 'completed' },
  ];

  it('carries the balance and splits it into arrears or credit', () => {
    const r = riderReview({
      contracts,
      scheduled: [
        { contractId: 'c1', dueDate: '2026-11-01', amount: 300_000 },
        { contractId: 'c1', dueDate: '2026-12-01', amount: 300_000 },
        { contractId: 'c2', dueDate: '2026-12-01', amount: 300_000 },
        { contractId: 'c2', dueDate: '2027-01-01', amount: 300_000 },
      ],
      collections: [
        { contractId: 'c1', date: '2026-11-02', amount: 300_000 },
        // Charles pays December AND January in December.
        { contractId: 'c2', date: '2026-12-01', amount: 600_000 },
      ],
      period: monthPeriod(2026, 12),
    });
    const jacob = r.rows.find((x) => x.contractId === 'c1')!;
    expect(jacob).toMatchObject({ opening: 0, scheduled: 300_000, collected: 0, closingArrears: 300_000, action: 'follow_up' });
    const charles = r.rows.find((x) => x.contractId === 'c2')!;
    expect(charles).toMatchObject({ opening: 0, scheduled: 300_000, collected: 600_000, closingCredit: 300_000, action: 'paid_ahead' });
    for (const row of r.rows) expect(row.closing).toBe(row.opening + row.scheduled - row.collected);
    // A contract with nothing owed, due or paid is not a row.
    expect(r.rows.some((x) => x.contractId === 'c3')).toBe(false);
    // Owed first.
    expect(r.rows[0]!.contractId).toBe('c1');
    expect(r.totals.closingArrears).toBe(300_000);
    expect(r.totals.closingCredit).toBe(300_000);
  });

  it('opens January with December’s credit', () => {
    const r = riderReview({
      contracts,
      scheduled: [
        { contractId: 'c2', dueDate: '2026-12-01', amount: 300_000 },
        { contractId: 'c2', dueDate: '2027-01-01', amount: 300_000 },
      ],
      collections: [{ contractId: 'c2', date: '2026-12-01', amount: 600_000 }],
      period: monthPeriod(2027, 1),
    });
    expect(r.rows[0]).toMatchObject({ opening: -300_000, scheduled: 300_000, collected: 0, closing: 0, action: 'up_to_date' });
  });
});

describe('fleet', () => {
  it('gives a row per contract and keeps machines that never had one', () => {
    const rows = fleetRows({
      motorcycles: [
        { id: 'm1', code: 'NGR-B', plate: 'MC 1', makeModel: 'TVS', status: 'assigned', purchaseDate: '2026-06-01', purchaseCost: 2_900_000, purchaseFundCode: 'F01' },
        { id: 'm2', code: 'NGR-A', plate: null, makeModel: 'Boxer', status: 'available', purchaseDate: null, purchaseCost: null, purchaseFundCode: null },
      ],
      contracts: [
        { id: 'c-old', contractNumber: 'C1', motorcycleId: 'm1', riderName: 'Old', riderNumber: 'R0', startDate: '2026-01-01', endDate: '2026-06-01', dailyRate: 10_000, status: 'terminated', handoverDate: '2026-01-01' },
        { id: 'c-new', contractNumber: 'C2', motorcycleId: 'm1', riderName: 'New', riderNumber: 'R1', startDate: '2026-07-01', endDate: '2028-07-01', dailyRate: 10_000, status: 'active', handoverDate: '2026-07-02' },
      ],
      contractTotals: new Map([['c-new', 7_300_000]]),
      purchaseCash: new Map([['m1', 2_900_000]]),
    });
    expect(rows.map((r) => [r.code, r.contractNumber])).toEqual([
      ['NGR-A', null],
      ['NGR-B', 'C2'],
      ['NGR-B', 'C1'],
    ]);
    expect(rows[1]).toMatchObject({ contractTotal: 7_300_000, purchaseCashRecorded: 2_900_000, handoverDate: '2026-07-02' });
    expect(rows[2]!.contractTotal).toBe(0);
    expect(rows[0]!.status).toBe('available');
  });
});

describe('month close', () => {
  it('reconciles only a complete count', () => {
    expect(closeReconciliation(null, 100)).toEqual({ counted: null, difference: null, changedSinceSignOff: null });
    expect(
      closeReconciliation({ bankBalance: 50, walletBalance: null, cashOnHand: 10, signedClosingCash: null }, 100).counted,
    ).toBeNull();
    expect(
      closeReconciliation({ bankBalance: 50, walletBalance: 30, cashOnHand: 10, signedClosingCash: 95 }, 100),
    ).toEqual({ counted: 90, difference: -10, changedSinceSignOff: 5 });
  });
});

describe('purchase request payouts', () => {
  it('files a motorcycle or phone request whole, and splits the rest by line', () => {
    expect(
      splitPayout({
        requisitionType: 'motorcycle',
        lines: [
          { category: 'motorcycle', amount: 2_800_000 },
          { category: 'insurance', amount: 100_000 },
        ],
        mapCategory: mapExpenseCategory,
      }),
    ).toEqual([{ category: 'motorcycle_purchase', amount: 2_900_000 }]);

    const parts = splitPayout({
      requisitionType: 'general',
      lines: [
        { category: 'spare_parts', amount: 40_000 },
        { category: 'repair', amount: 10_000 },
        { category: 'office', amount: 5_000 },
        { category: 'something_new', amount: 1_000 },
      ],
      mapCategory: mapExpenseCategory,
    });
    expect(parts).toEqual([
      { category: 'repairs', amount: 50_000 },
      { category: 'utilities_admin', amount: 5_000 },
      { category: 'other_operating', amount: 1_000 },
    ]);
    expect(parts.reduce((s, p) => s + p.amount, 0)).toBe(56_000);
    expect(splitPayout({ requisitionType: 'general', lines: [], mapCategory: mapExpenseCategory })).toEqual([]);
  });

  it('maps every existing expense word onto a report line', () => {
    expect(mapExpenseCategory('registration')).toBe('latra_registration');
    expect(mapExpenseCategory('fuel')).toBe('other_operating');
    expect(mapExpenseCategory(null)).toBe('other_operating');
  });
});
