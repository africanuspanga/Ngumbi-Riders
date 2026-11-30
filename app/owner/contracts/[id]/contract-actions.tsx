'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { SignaturePad } from '@/components/forms/SignaturePad';
import {
  addDrawnSignature,
  uploadPhysicalCopy,
  activateContract,
  contractLifecycle,
  generateContractPdf,
  getContractDocumentUrl,
  reactivateContract,
  extendContractTerm,
} from '@/lib/contracts/actions';
import type { ContractDocument } from '@/lib/contracts/queries';
import { formatLocalDateTime } from '@/lib/dates/tz';

/** Open a URL in a way that reliably triggers a download/preview on mobile. */
function openUrl(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function ContractDocuments({
  contractId,
  documents,
}: {
  contractId: string;
  documents: ContractDocument[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function generate() {
    setMsg(null);
    start(async () => {
      try {
        const res = await generateContractPdf(contractId);
        if (res.ok) {
          if (res.data?.url) openUrl(res.data.url);
          setMsg('PDF generated — the download should start now.');
          router.refresh();
        } else {
          setMsg('Could not generate the PDF. Please try again.');
        }
      } catch {
        setMsg('Could not generate the PDF — network error. Please try again.');
      }
    });
  }

  function download(documentId: string) {
    setMsg(null);
    setBusyId(documentId);
    start(async () => {
      try {
        const res = await getContractDocumentUrl(documentId);
        if (res.ok && res.data) openUrl(res.data.url);
        else setMsg('Could not open this document. Please try again.');
      } catch {
        setMsg('Could not open this document — network error.');
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {documents.length > 0 && (
        <ul className="flex flex-col gap-2">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center justify-between gap-3 rounded-(--radius-card) border border-border bg-surface px-3 py-2"
            >
              <span className="text-sm text-foreground">
                {doc.is_signed ? 'Signed copy' : 'Contract PDF'} · v{doc.version}
                <span className="block text-xs text-muted-foreground">
                  {formatLocalDateTime(new Date(doc.created_at))}
                </span>
              </span>
              <button
                type="button"
                onClick={() => download(doc.id)}
                disabled={pending}
                className="shrink-0 rounded-(--radius-card) bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
              >
                {busyId === doc.id ? 'Opening…' : 'Download'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={generate}
        className="self-start rounded-(--radius-card) border border-border bg-white px-3 py-2 text-sm font-semibold text-primary-dark hover:bg-surface disabled:opacity-60"
      >
        {pending && busyId === null
          ? 'Generating…'
          : documents.length > 0
            ? 'Regenerate contract PDF'
            : 'Generate contract PDF'}
      </button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}

export function SignatureCapture({
  contractId,
  role,
  defaultName,
}: {
  contractId: string;
  role: 'owner' | 'rider';
  defaultName: string;
}) {
  const router = useRouter();
  const [sig, setSig] = useState('');
  const [name, setName] = useState(defaultName);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (!sig) {
      setError('Please sign first.');
      return;
    }
    setError(null);
    start(async () => {
      const res = await addDrawnSignature(contractId, role, sig, name);
      if (res.ok) {
        setSig('');
        router.refresh();
      } else setError('Could not save signature.');
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        className="input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={role === 'owner' ? 'Owner name' : 'Rider name'}
      />
      <SignaturePad value={sig} onChange={setSig} clearLabel="Clear" />
      {error && <p className="text-xs text-overdue">{error}</p>}
      <button
        type="button"
        onClick={save}
        disabled={pending}
        className="self-start rounded-(--radius-card) bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
      >
        {pending ? 'Saving…' : `Save ${role} signature`}
      </button>
    </div>
  );
}

export function PhysicalUpload({ contractId }: { contractId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    start(async () => {
      const fd = new FormData();
      fd.append('contractId', contractId);
      fd.append('file', file);
      const res = await uploadPhysicalCopy(fd);
      if (res.ok) router.refresh();
      else setError('Upload failed.');
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        type="file"
        accept=".pdf,.jpg,.jpeg,.png"
        onChange={onChange}
        disabled={pending}
        className="block w-full text-sm text-muted-foreground file:mr-3 file:min-h-11 file:rounded-(--radius-card) file:border-0 file:bg-surface file:px-4 file:py-2 file:font-semibold file:text-primary-dark"
      />
      {error && <p className="text-xs text-overdue">{error}</p>}
    </div>
  );
}

export function ActivateButton({ contractId }: { contractId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  function activate() {
    setError(null);
    start(async () => {
      const res = await activateContract(contractId);
      if (res.ok && res.data) {
        setDone(res.data.generated);
        router.refresh();
      } else {
        setError(
          !res.ok && res.error === 'signatures_required'
            ? 'Owner and rider signatures (or a signed physical copy) are required first.'
            : 'Activation failed.',
        );
      }
    });
  }

  if (done !== null) {
    return (
      <p className="text-sm font-semibold text-[color:var(--color-paid)]">
        Activated — {done} obligations generated.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={activate}
        disabled={pending}
        className="rounded-(--radius-card) bg-primary px-4 py-3 font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
      >
        {pending ? 'Activating…' : 'Activate & generate obligations'}
      </button>
      {error && <p className="text-xs text-overdue">{error}</p>}
    </div>
  );
}

const LIFECYCLE_ERRORS: Record<string, string> = {
  motorcycle_reassigned:
    'The motorcycle was given to another rider while this contract was paused. Choose a free motorcycle on the Edit page, then resume.',
  rider_has_other_motorcycle:
    'This rider already holds another motorcycle. Release it, or put that motorcycle on this contract from the Edit page, then resume.',
  motorcycle_unavailable:
    'The motorcycle is inactive or has been transferred. Choose another motorcycle on the Edit page, then resume.',
  invalid_status: 'The contract is no longer in a state that allows this. Reload the page.',
  invalid_date: 'Choose a valid termination date.',
  effective_in_future: 'The termination date cannot be in the future.',
  effective_before_start: 'The termination date cannot be before the contract started.',
  effective_before_last_paid:
    'The rider has already paid for days on or after that date. Choose a day after the last paid day.',
  obligation_reserved:
    'A mobile payment from this rider is still being processed. Wait a few minutes for it to finish, then terminate.',
  cancel_failed: 'The status changed but the future payment days could not be cancelled — reload and retry.',
};

export function LifecycleButtons({
  contractId,
  status,
  terminateMin,
  terminateMax,
}: {
  contractId: string;
  status: string;
  /** Earliest day the contract may be terminated as of (D-056). */
  terminateMin: string | null;
  /** Today — a termination is never dated in the future. */
  terminateMax: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Ending a contract is not undone by a second click, so it asks first —
  // inline, never a browser dialog (those block the page).
  const [confirming, setConfirming] = useState<'complete_early' | 'terminate' | 'pause' | null>(null);
  const [effectiveDate, setEffectiveDate] = useState(terminateMax);

  type Key = 'pause' | 'resume' | 'complete_early' | 'terminate';
  const actions: { key: Key; label: string }[] = [];
  if (status === 'active') {
    actions.push({ key: 'pause', label: 'Pause' }, { key: 'complete_early', label: 'Complete early' }, { key: 'terminate', label: 'Terminate' });
  } else if (status === 'paused') {
    actions.push({ key: 'resume', label: 'Resume' }, { key: 'terminate', label: 'Terminate' });
  }
  if (actions.length === 0) return null;

  function run(key: Key, label: string) {
    start(async () => {
      setError(null);
      try {
        const res = await contractLifecycle(
          contractId,
          key,
          key === 'terminate' ? { effectiveDate } : undefined,
        );
        if (!res.ok) {
          setError(
            LIFECYCLE_ERRORS[res.error] ?? `Could not ${label.toLowerCase()} this contract (${res.error}).`,
          );
          return;
        }
        setConfirming(null);
        // "When I terminate a contract I want its report" — go straight there.
        if (key === 'terminate') {
          router.push(`/owner/contracts/${contractId}/performance?terminated=1`);
          return;
        }
        router.refresh();
      } catch {
        setError(`Could not ${label.toLowerCase()} this contract — network error. Reload and check the contract status before retrying.`);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            disabled={pending}
            onClick={() =>
              a.key === 'terminate' || a.key === 'complete_early' || a.key === 'pause'
                ? setConfirming(a.key)
                : run(a.key, a.label)
            }
            className="rounded-(--radius-card) border border-border bg-white px-3 py-2 text-sm font-semibold text-primary-dark hover:bg-surface disabled:opacity-60"
          >
            {a.label}
          </button>
        ))}
      </div>
      {confirming && (
        <div className="flex flex-col gap-2 rounded-(--radius-card) border border-overdue/40 bg-overdue/5 p-3 text-sm">
          <p>
            {confirming === 'pause'
              ? 'Pause this contract? The motorcycle is released so it can be given to another rider, and from today no payment days fall due — each paused day is moved to the end of the contract, so nothing is forgiven. Days already missed stay owed. To resume later the motorcycle must be free again (or swap it on the edit page first).'
              : confirming === 'terminate'
              ? 'Terminate this contract? Debt stops on the termination date: every unpaid payment day from that date on is cancelled, days before it stay owed, and payments already made are untouched. The motorcycle is released so it can be leased to another rider, and the performance report opens next.'
              : 'Complete this contract early? Future payment days are cancelled. If ownership does not transfer to the rider, the motorcycle is released back to the fleet.'}
          </p>
          {confirming === 'terminate' && (
            <label className="flex flex-col gap-1">
              <span className="font-medium">
                Termination date{' '}
                <span className="font-normal text-muted-foreground">
                  — the day the contract ended; no charges from this day on
                </span>
              </span>
              <input
                type="date"
                className="input max-w-48"
                min={terminateMin ?? undefined}
                max={terminateMax}
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
              {terminateMin && (
                <span className="text-xs text-muted-foreground">
                  Earliest allowed: {terminateMin.split('-').reverse().join('/')} (the day after the
                  last paid day, or the start of the contract).
                </span>
              )}
            </label>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(
                  confirming,
                  confirming === 'terminate' ? 'Terminate' : confirming === 'pause' ? 'Pause' : 'Complete early',
                )
              }
              className="rounded-(--radius-card) bg-overdue px-3 py-2 font-semibold text-white disabled:opacity-60"
            >
              {pending
                ? 'Working…'
                : confirming === 'terminate'
                  ? 'Yes, terminate'
                  : confirming === 'pause'
                    ? 'Yes, pause'
                    : 'Yes, complete early'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(null)}
              className="rounded-(--radius-card) border border-border bg-white px-3 py-2 font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-overdue">
          {error}
        </p>
      )}
    </div>
  );
}

/*
 * Reactivate a terminated / completed contract (client feedback 2026-09-05).
 *
 * The client's report: "I tried terminating a contract and later activating it
 * again, but the system does not allow the contract to return to Active. This
 * is very important because the rider cannot make payments."
 *
 * Reactivation restores the status AND the obligations termination cancelled —
 * flipping only the status would leave the rider with an empty calendar and
 * still nothing to pay. If the term has already passed, a new end date is
 * required, otherwise the nightly completion job would close it again tonight.
 */
const REACTIVATE_ERRORS: Record<string, string> = {
  invalid_status: 'This contract is not in a state that can be reactivated — reload the page.',
  term_expired:
    'The contract term has already ended. Enter a new end date to extend it as part of reactivating.',
  missing_dates: 'This contract has no start or end date — edit it first.',
  invalid_date: 'That end date is not valid.',
  not_an_extension: 'The new end date must be after the current one.',
  restore_failed: 'The status changed but the payment days could not be restored — retry.',
  update_failed: 'The contract could not be updated. Reload and try again.',
  motorcycle_reassigned:
    'This motorcycle has been leased to another rider since the contract ended. Edit the contract to give it a different motorcycle first.',
  rider_has_other_motorcycle:
    'This rider already holds another motorcycle. Release it, or edit the contract to use that motorcycle.',
  motorcycle_unavailable: 'The motorcycle is inactive or has been transferred, so the contract cannot use it.',
};

export function ReactivateButton({
  contractId,
  currentEndDate,
  termExpired,
}: {
  contractId: string;
  currentEndDate: string | null;
  termExpired: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [newEndDate, setNewEndDate] = useState('');
  const [open, setOpen] = useState(false);

  function run() {
    setError(null);
    start(async () => {
      try {
        const res = await reactivateContract(contractId, {
          newEndDate: newEndDate || null,
        });
        if (res.ok) {
          router.refresh();
          setOpen(false);
        } else {
          setError(REACTIVATE_ERRORS[res.error] ?? `Could not reactivate this contract (${res.error}).`);
        }
      } catch {
        setError('Network error — reload the contract before retrying.');
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start rounded-(--radius-card) bg-primary px-4 py-3 font-semibold text-white hover:bg-primary-hover"
      >
        Reactivate contract
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Reactivating puts the contract back to <strong>Active</strong> and restores the payment days
        that were cancelled when it ended. Payments already made are untouched.
      </p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">
          New end date{' '}
          <span className="text-muted-foreground font-normal">
            {termExpired ? '(required — the current term has ended)' : '(optional — leave blank to keep the current end date)'}
          </span>
        </span>
        <input
          type="date"
          className="input"
          min={currentEndDate ?? undefined}
          value={newEndDate}
          onChange={(e) => setNewEndDate(e.target.value)}
        />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-overdue">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="min-h-11 rounded-(--radius-card) bg-primary px-4 font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {pending ? 'Reactivating…' : 'Confirm reactivation'}
        </button>
        <button
          type="button"
          onClick={() => { setOpen(false); setError(null); }}
          className="min-h-11 rounded-(--radius-card) border border-border px-4 font-semibold"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Extend a live contract's term and generate the extra obligations. */
export function ExtendTermButton({
  contractId,
  currentEndDate,
}: {
  contractId: string;
  currentEndDate: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [newEndDate, setNewEndDate] = useState('');

  function run() {
    if (!newEndDate) {
      setError('Choose the new end date.');
      return;
    }
    setError(null);
    setNote(null);
    start(async () => {
      try {
        const res = await extendContractTerm(contractId, newEndDate);
        if (res.ok && res.data) {
          setNote(`Extended to ${res.data.endDate} — ${res.data.generated} extra payment day(s) generated.`);
          setNewEndDate('');
          router.refresh();
        } else if (!res.ok) {
          setError(REACTIVATE_ERRORS[res.error] ?? `Could not extend the contract (${res.error}).`);
        }
      } catch {
        setError('Network error — reload the contract before retrying.');
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Extend to</span>
          <input
            type="date"
            className="input"
            min={currentEndDate ?? undefined}
            value={newEndDate}
            onChange={(e) => setNewEndDate(e.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="min-h-11 rounded-(--radius-card) border border-border bg-white px-4 font-semibold text-primary-dark hover:bg-surface disabled:opacity-60"
        >
          {pending ? 'Extending…' : 'Extend term'}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Adds payment days after the current end date using this contract&rsquo;s own schedule and
        instalment. Existing days are never changed.
      </p>
      {note && <p className="text-sm font-medium text-[color:var(--color-paid)]">{note}</p>}
      {error && <p role="alert" className="text-sm font-medium text-overdue">{error}</p>}
    </div>
  );
}
