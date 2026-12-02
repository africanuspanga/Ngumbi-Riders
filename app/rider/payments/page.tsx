import Link from 'next/link';
import { requireRider } from '@/lib/auth/session';
import { listRiderPayments, type PaymentListItem } from '@/lib/payments/queries';
import { PAYMENT_STATUS_LABELS_SW as STATUS_LABEL } from '@/lib/payments/labels';
import { formatTZS } from '@/lib/money/format';
import { formatDate } from '@/lib/dates/format';

export const metadata = { title: 'Malipo' };

const TONE: Record<string, string> = {
  completed: 'text-[color:var(--color-paid)]',
  pending: 'text-[color:var(--color-warning)]',
  failed: 'text-[color:var(--color-overdue)]',
  expired: 'text-muted-foreground',
  cancelled: 'text-muted-foreground',
};

/** Attempts that never moved money. */
const NO_MONEY = new Set(['failed', 'expired', 'cancelled']);

export default async function RiderPaymentsPage() {
  await requireRider();
  const payments = await listRiderPayments();
  const real = payments.filter((p) => !NO_MONEY.has(p.status));
  const attempts = payments.filter((p) => NO_MONEY.has(p.status));

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-primary-dark">Malipo yangu</h1>
        <Link
          href="/rider/statement"
          className="rounded-(--radius-card) border border-border bg-white px-3 py-2 text-sm font-semibold text-primary-dark"
        >
          Taarifa kamili
        </Link>
      </header>
      {payments.length === 0 ? (
        <p className="text-muted-foreground">Bado hujafanya malipo.</p>
      ) : (
        <>
          {real.length > 0 ? (
            <PaymentList items={real} />
          ) : (
            <p className="text-muted-foreground">Bado hakuna malipo yaliyokamilika.</p>
          )}
          {/* Attempts that moved no money, folded away and greyed: a failed
              320,000 beside a completed 320,000 on the same day read as two
              payments (JACOB, 2026-12-02). Kept visible on demand — a rider
              asking "what happened to my attempt?" must still find it. */}
          {attempts.length > 0 && (
            <details className="rounded-(--radius-card) border border-border bg-white">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-muted-foreground">
                Majaribio ambayo hayakufanikiwa ({attempts.length})
              </summary>
              <div className="border-t border-border opacity-70">
                <PaymentList items={attempts} bare />
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function PaymentList({ items, bare = false }: { items: PaymentListItem[]; bare?: boolean }) {
  return (
    <ul
      className={`flex flex-col divide-y divide-border ${bare ? '' : 'rounded-(--radius-card) border border-border bg-white'}`}
    >
      {items.map((p) => (
        <li key={p.id}>
          <Link href={`/rider/payments/${p.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-surface">
            <div className="flex flex-col">
              <span className="font-semibold">{formatTZS(p.amount)}</span>
              <span className="text-xs text-muted-foreground">
                {formatDate(p.completed_at ?? p.created_at)} · {p.method === 'cash' ? 'Taslimu' : 'Pesa za simu'}
              </span>
            </div>
            <span className={`text-sm font-semibold ${TONE[p.status] ?? 'text-muted-foreground'}`}>
              {STATUS_LABEL[p.status] ?? p.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
