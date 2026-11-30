import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrinterIcon } from 'lucide-react';
import { requireOwner } from '@/lib/auth/session';
import { getContractPerformanceReport } from '@/lib/contracts/performance-queries';
import { PerformanceReportView } from '@/components/contracts/PerformanceReportView';
import { formatDate } from '@/lib/dates/format';
import { formatTZS } from '@/lib/money/format';

export const metadata = { title: 'Rider performance report' };

/** Rider performance report for one contract (client request 2026-10-23). */
export default async function OwnerContractPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ terminated?: string }>;
}) {
  await requireOwner();
  const { id } = await params;
  const { terminated } = await searchParams;
  const report = await getContractPerformanceReport(id);
  if (!report) notFound();
  // Arrived straight from the Terminate button (D-056): say what happened.
  const justTerminated = terminated === '1' && report.status === 'terminated';

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/owner/contracts/${id}`} className="text-sm font-medium text-muted-foreground">
            ← Contract {report.contractNumber}
          </Link>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
            Performance report · {report.rider.name}
          </h1>
        </div>
        <a
          href={`/api/contracts/${id}/performance-report`}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-2 rounded-(--radius-card) bg-primary px-4 py-2.5 font-semibold text-white hover:bg-primary-hover"
        >
          <PrinterIcon className="size-4" /> Print / download PDF
        </a>
      </header>
      {justTerminated && (
        <p
          role="status"
          className="rounded-(--radius-card) border border-overdue/40 bg-overdue/5 px-4 py-3 text-sm"
        >
          <strong>Contract terminated as of {formatDate(report.terminatedOn)}.</strong> Nothing is
          charged from that day on. Owed at termination:{' '}
          <strong>{formatTZS(report.performance.outstandingValue)}</strong>. Print this report for the
          file below.
        </p>
      )}
      <PerformanceReportView report={report} riderHref={`/owner/riders/${report.rider.id}`} />
    </div>
  );
}
