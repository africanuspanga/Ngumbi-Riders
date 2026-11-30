'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveAgreementDetails } from '@/lib/contracts/agreement-actions';
import type { AgreementDetails, Witness } from '@/lib/contracts/mkataba';

/*
 * The witnesses and handover condition printed on the Swahili agreement
 * (D-056). Owner-side witnesses arrive pre-filled with the two names on the
 * client's own contracts; the driver brings two of their own.
 */

const ERRORS: Record<string, string> = {
  forbidden: 'Only the owner can change the agreement details.',
  invalid: 'Names are limited to 80 characters and phone numbers to 20.',
  locked: 'This contract is completed and locked — use the amendment process to change it.',
  not_found: 'This contract no longer exists — reload the page.',
  save_failed: 'Could not save. Please try again.',
};

function pad(list: Witness[]): Witness[] {
  const out = list.slice(0, 2).map((w) => ({ ...w }));
  while (out.length < 2) out.push({ name: '', phone: '' });
  return out;
}

export function AgreementDetailsForm({
  contractId,
  initial,
}: {
  contractId: string;
  initial: AgreementDetails;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [owner, setOwner] = useState<Witness[]>(pad(initial.ownerWitnesses));
  const [driver, setDriver] = useState<Witness[]>(pad(initial.driverWitnesses));
  const [condition, setCondition] = useState<'new' | 'used'>(initial.condition);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function save() {
    setMsg(null);
    start(async () => {
      try {
        const res = await saveAgreementDetails(contractId, {
          ownerWitnesses: owner,
          driverWitnesses: driver,
          condition,
        });
        if (res.ok) {
          setMsg({ ok: true, text: 'Saved — the next download uses these details.' });
          router.refresh();
        } else {
          setMsg({ ok: false, text: ERRORS[res.error] ?? ERRORS.save_failed! });
        }
      } catch {
        setMsg({ ok: false, text: 'Network error — please try again.' });
      }
    });
  }

  const rows = (
    list: Witness[],
    set: (next: Witness[]) => void,
    label: string,
  ) => (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      {list.map((w, i) => (
        <div key={i} className="grid grid-cols-[1.6fr_1fr] gap-2">
          <input
            className="input"
            placeholder={`Witness ${i + 1} — full name`}
            aria-label={`${label} ${i + 1} name`}
            value={w.name}
            onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
          />
          <input
            className="input"
            type="tel"
            placeholder="Phone"
            aria-label={`${label} ${i + 1} phone`}
            value={w.phone}
            onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))}
          />
        </div>
      ))}
    </fieldset>
  );

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">Motorcycle condition at handover</legend>
        <label className="flex items-center gap-2">
          <input type="radio" checked={condition === 'new'} onChange={() => setCondition('new')} />
          New — <span className="text-muted-foreground">“ikiwa mpya na nzima, haina tatizo lolote”</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={condition === 'used'} onChange={() => setCondition('used')} />
          Used — <span className="text-muted-foreground">“ikiwa nzima, haina tatizo lolote”</span>
        </label>
      </fieldset>
      <div className="grid gap-4 md:grid-cols-2">
        {rows(owner, setOwner, 'Owner-side witnesses (Mmiliki)')}
        {rows(driver, setDriver, 'Driver-side witnesses (Dereva)')}
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`text-sm font-medium ${msg.ok ? 'text-paid' : 'text-overdue'}`}>
          {msg.text}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={pending}
        className="self-start rounded-(--radius-card) border border-border bg-white px-4 py-2 text-sm font-semibold text-primary-dark hover:bg-surface disabled:opacity-60"
      >
        {pending ? 'Saving…' : 'Save agreement details'}
      </button>
    </div>
  );
}
