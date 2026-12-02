import { requireAccountant } from '@/lib/auth/session';
import { can } from '@/lib/auth/roles';
import { parseReportMonth } from '@/lib/business/report';
import { BusinessReportView, parseView } from '@/components/business/BusinessReportView';

export const metadata = { title: 'Business report' };

/**
 * The business report for finance staff (D-058): the same report as the
 * owner's. An accountant records cashbook lines, voids their own mistakes and
 * counts the month-end balances; funds, budgets, the purchase register and the
 * sign-off stay with the Managing Director (each action re-checks this).
 */
export default async function AccountantBusinessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const profile = await requireAccountant();
  const sp = await searchParams;
  const { year, month } = parseReportMonth(sp);
  const role = profile.role;
  return (
    <BusinessReportView
      basePath="/accountant/business"
      userId={profile.userId}
      permissions={{
        recordCashbook: can(role, 'cashbook.record'),
        voidAnyLine: role === 'owner',
        writeFunds: can(role, 'funds.write'),
        writeBudgets: can(role, 'budgets.write'),
        prepareClose: can(role, 'month_close.prepare'),
        signOff: can(role, 'month_close.signoff'),
        writeFleet: can(role, 'motorcycles.write'),
      }}
      view={parseView(sp.view)}
      year={year}
      month={month}
      fundsPeriod={sp.fperiod === 'year' ? 'year' : 'month'}
    />
  );
}
