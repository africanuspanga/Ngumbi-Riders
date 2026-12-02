import Link from 'next/link';
import { MONTH_NAMES } from '@/lib/business/constants';
import { money, percent } from '@/lib/business/format';
import type { BusinessSummary } from '@/lib/business/report';

/*
 * "Business this month" on the owner dashboard (client request 2026-12-02):
 * the four lines of the Monthly report the Director reads first, the state of
 * the month close, and the way into the full report and its Excel download.
 * Rendered from the same statement as /owner/business — not a second
 * calculation.
 */
export function BusinessSummaryCard({ summary }: { summary: BusinessSummary | null }) {
  if (!summary) {
    return (
      <section className="rounded-(--radius-card) border border-border bg-white px-4 py-3 text-sm text-muted-foreground">
        The business report could not be loaded just now.{' '}
        <Link href="/owner/business" className="font-semibold underline">
          Open it
        </Link>
      </section>
    );
  }
  const s = summary.statement;
  const monthName = `${MONTH_NAMES[summary.month - 1]} ${summary.year}`;
  const query = `year=${summary.year}&month=${summary.month}`;
  const figures = [
    { label: 'Cash received', value: money(s.operatingReceived), note: `collections ${percent(s.collectionRatio)} of instalments` },
    { label: 'Operating costs', value: money(s.operatingPaid), note: `${money(s.capitalOut)} on bikes, debt & drawings` },
    { label: 'Operating surplus', value: money(s.operatingSurplus), tone: s.operatingSurplus < 0 ? 'text-overdue' : undefined },
    {
      label: 'Closing cash',
      value: money(s.closingCash),
      note: s.cashStart ? `since ${s.cashStart}` : 'no opening balance yet',
    },
  ];
  const close = summary.previousClose;
  const prev = summary.previousMonth;
  const prevQuery = `year=${Number(prev.slice(0, 4))}&month=${Number(prev.slice(5, 7))}`;
  return (
    <section className="rounded-(--radius-card) border border-border bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="font-semibold text-primary-dark">Business this month · {monthName}</h2>
        <div className="flex gap-3 text-sm">
          <Link href={`/owner/business?${query}`} className="font-semibold underline">
            Business report
          </Link>
          <a href={`/api/business/export?${query}`} className="underline">
            Download Excel
          </a>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="bg-white px-4 py-3">
            <dt className="eyebrow text-muted-foreground">{f.label}</dt>
            <dd className={`font-display text-xl font-semibold ${f.tone ?? ''}`}>{f.value}</dd>
            {f.note && <dd className="text-xs text-muted-foreground">{f.note}</dd>}
          </div>
        ))}
      </dl>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        {MONTH_NAMES[Number(prev.slice(5, 7)) - 1]} close:{' '}
        {close?.signedOffAt ? (
          `signed off by ${close.signedOffByName}`
        ) : (
          <Link href={`/owner/business?view=close&${prevQuery}`} className="font-semibold text-foreground underline">
            {close?.preparedAt ? 'counted, awaiting your sign-off' : 'not done yet'}
          </Link>
        )}
        {' · '}all figures TZS
      </p>
    </section>
  );
}
