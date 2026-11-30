'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setLeadContacted } from '@/lib/leads/actions';

/** Tick a website lead off once somebody has called them back. */
export function LeadContactedButton({ leadId, contacted }: { leadId: string; contacted: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);

  function toggle() {
    setError(false);
    start(async () => {
      try {
        const res = await setLeadContacted(leadId, !contacted);
        if (!res.ok) setError(true);
        else router.refresh();
      } catch {
        setError(true);
      }
    });
  }

  return (
    <span className="flex flex-col items-end gap-0.5">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className={`min-h-9 rounded-(--radius-card) px-3 text-sm font-semibold disabled:opacity-60 ${
          contacted
            ? 'border border-border bg-white text-muted-foreground hover:bg-surface'
            : 'bg-primary text-white hover:bg-primary-hover'
        }`}
      >
        {pending ? '…' : contacted ? 'Undo' : 'Mark contacted'}
      </button>
      {error && <span className="text-xs text-overdue">Could not save</span>}
    </span>
  );
}
