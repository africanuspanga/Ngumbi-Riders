import { requireOwner } from '@/lib/auth/session';
import { can } from '@/lib/auth/roles';
import { parseReportMonth } from '@/lib/business/report';
import { BusinessReportView, parseView } from '@/components/business/BusinessReportView';

export const metadata = { title: 'Business report' };

/**
 * The owner's business report (client request 2026-12-02, D-058): the Excel
 * workbook the owner was given, rebuilt from the system's own records, with
 * the Excel download beside it.
 */
export default async function OwnerBusinessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const profile = await requireOwner();
  const sp = await searchParams;
  const { year, month } = parseReportMonth(sp);
  const role = profile.role;
  return (
    <BusinessReportView
      basePath="/owner/business"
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
