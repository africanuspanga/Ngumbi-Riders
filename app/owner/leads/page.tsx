import Link from 'next/link';
import { requireOwner } from '@/lib/auth/session';
import { listWebsiteLeads } from '@/lib/leads/queries';
import { LeadsList } from '@/components/owner/LeadsList';

export const metadata = { title: 'Website leads' };

/** Everyone who left a number on /about-us (client feedback 2026-11-30). */
export default async function OwnerLeadsPage() {
  await requireOwner();
  const leads = await listWebsiteLeads({ limit: 500 });
  const fresh = leads.filter((l) => l.status === 'new');
  const done = leads.filter((l) => l.status === 'contacted');

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header>
        <Link href="/owner" className="text-sm font-medium text-muted-foreground">
          ← Dashboard
        </Link>
        <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Website leads</h1>
        <p className="text-sm text-muted-foreground">
          People who left their number on the{' '}
          <a href="/about-us" target="_blank" rel="noopener" className="underline">
            About us
          </a>{' '}
          page — drivers who want to work with you, and businesses asking for the system.
        </p>
      </header>

      <section className="rounded-(--radius-card) border border-border bg-white p-4">
        <h2 className="mb-3 font-semibold text-primary-dark">To call back ({fresh.length})</h2>
        {fresh.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody is waiting for a call.</p>
        ) : (
          <LeadsList leads={fresh} />
        )}
      </section>

      {done.length > 0 && (
        <section className="rounded-(--radius-card) border border-border bg-white p-4">
          <h2 className="mb-3 font-semibold text-primary-dark">Contacted ({done.length})</h2>
          <LeadsList leads={done} />
        </section>
      )}
    </div>
  );
}
