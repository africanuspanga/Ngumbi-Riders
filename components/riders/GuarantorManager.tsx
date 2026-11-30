'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveGuarantor, removeGuarantor } from '@/lib/riders/guarantors';

/*
 * Add / correct / remove a rider's guarantors (client feedback 2026-11-30).
 * The performance report and the printed agreement both carry the guarantor;
 * before this, a guarantor could only arrive through the online application,
 * so no hand-entered rider had one.
 */

export type GuarantorRow = {
  id: string;
  fullName: string;
  phone: string;
  relationship: string | null;
  address: string | null;
};

const ERRORS: Record<string, string> = {
  name: 'Enter the guarantor’s full name.',
  phone: 'Enter a valid Tanzanian phone number (e.g. 0712 345 678).',
  nida: 'A NIDA number has 20 digits (e.g. 19930202-59318-00004-24).',
  forbidden: 'Only the owner can change guarantors.',
  not_found: 'That record no longer exists — reload the page.',
  save_failed: 'Could not save. Please try again.',
};

type Draft = { fullName: string; phone: string; relationship: string; residence: string; nidaNumber: string };
const EMPTY: Draft = { fullName: '', phone: '', relationship: '', residence: '', nidaNumber: '' };

export function GuarantorManager({ riderId, guarantors }: { riderId: string; guarantors: GuarantorRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  function open(g?: GuarantorRow) {
    setError(null);
    setConfirmRemove(null);
    if (g) {
      setEditing(g.id);
      setDraft({
        fullName: g.fullName,
        phone: g.phone,
        relationship: g.relationship ?? '',
        residence: g.address ?? '',
        nidaNumber: '',
      });
    } else {
      setEditing('new');
      setDraft(EMPTY);
    }
  }

  function save() {
    setError(null);
    start(async () => {
      try {
        const res = await saveGuarantor(riderId, draft, editing && editing !== 'new' ? editing : undefined);
        if (!res.ok) {
          setError(ERRORS[res.error] ?? ERRORS.save_failed!);
          return;
        }
        setEditing(null);
        router.refresh();
      } catch {
        setError('Network error — please try again.');
      }
    });
  }

  function remove(id: string) {
    setError(null);
    start(async () => {
      try {
        const res = await removeGuarantor(riderId, id);
        if (!res.ok) {
          setError(ERRORS[res.error] ?? ERRORS.save_failed!);
          return;
        }
        setConfirmRemove(null);
        router.refresh();
      } catch {
        setError('Network error — please try again.');
      }
    });
  }

  const field = (key: keyof Draft, label: string, hint?: string, type = 'text') => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">
        {label}
        {hint && <span className="font-normal text-muted-foreground"> {hint}</span>}
      </span>
      <input
        type={type}
        className="input"
        value={draft[key]}
        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-3">
      {guarantors.length === 0 && editing === null && (
        <p className="text-sm text-muted-foreground">
          No guarantor recorded. The performance report and the printed agreement show the guarantor —
          add one here.
        </p>
      )}

      {guarantors.length > 0 && (
        <ul className="flex flex-col gap-2">
          {guarantors.map((g) => (
            <li
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius-card) border border-border px-3 py-2 text-sm"
            >
              <span>
                <span className="font-semibold">{g.fullName}</span>
                <span className="block text-muted-foreground">
                  {[g.phone, g.relationship, g.address].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => open(g)}
                  className="rounded-(--radius-card) border border-border bg-white px-3 py-1.5 font-semibold text-primary-dark hover:bg-surface disabled:opacity-60"
                >
                  Edit
                </button>
                {confirmRemove === g.id ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => remove(g.id)}
                    className="rounded-(--radius-card) bg-overdue px-3 py-1.5 font-semibold text-white disabled:opacity-60"
                  >
                    {pending ? 'Removing…' : 'Yes, remove'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setConfirmRemove(g.id)}
                    className="rounded-(--radius-card) border border-border bg-white px-3 py-1.5 font-semibold text-overdue hover:bg-surface disabled:opacity-60"
                  >
                    Remove
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {editing !== null ? (
        <div className="flex flex-col gap-3 rounded-(--radius-card) border border-border bg-surface p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {field('fullName', 'Full name')}
            {field('phone', 'Phone', undefined, 'tel')}
            {field('relationship', 'Relationship', '(e.g. ndugu wa karibu, rafiki)')}
            {field('residence', 'Residence', '(mkazi wa…)')}
            {field(
              'nidaNumber',
              'NIDA number',
              editing === 'new' ? '(optional)' : '(leave blank to keep the one on file)',
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-overdue">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={save}
              className="min-h-11 rounded-(--radius-card) bg-primary px-4 font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              {pending ? 'Saving…' : 'Save guarantor'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setEditing(null)}
              className="min-h-11 rounded-(--radius-card) border border-border bg-white px-4 font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {error && (
            <p role="alert" className="text-sm font-medium text-overdue">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={() => open()}
            className="self-start rounded-(--radius-card) border border-border bg-white px-3 py-2 text-sm font-semibold text-primary-dark hover:bg-surface"
          >
            + Add guarantor
          </button>
        </>
      )}
    </div>
  );
}
