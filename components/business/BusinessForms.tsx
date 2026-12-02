'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createFund,
  recordCashbookEntry,
  reopenMonthClose,
  saveCategoryBudgets,
  saveMonthClose,
  setFundActive,
  setMotorcyclePurchase,
  signOffMonthClose,
  voidCashbookEntry,
} from '@/lib/business/actions';
import {
  ACCOUNTS,
  ACCOUNT_LABELS,
  BUDGET_CATEGORIES,
  CASHBOOK_IN_CATEGORIES,
  CASHBOOK_OUT_CATEGORIES,
  CATEGORY_LABELS,
  FUND_SOURCE_LABELS,
  FUND_SOURCE_TYPES,
  type BudgetCategory,
} from '@/lib/business/constants';

/*
 * Business report forms (D-058). One client module so every view that hosts a
 * form stays a server component. Props are plain data only (rule 16): ids,
 * labels and numbers — never a callback.
 *
 * Every form checks its result and says why it failed. These actions fail for
 * real reasons — a signed-off month, a line someone else entered, a permission
 * the viewer does not hold — and a form that silently does nothing is the
 * class of bug the 2026-07-11 sweep hunted down.
 */

const ERRORS: Record<string, string> = {
  forbidden: 'You do not have permission to do that.',
  validation: 'Check the fields and try again.',
  future_date: 'That date is in the future. Record cash on the day it moves.',
  future_month: 'That month has not started yet.',
  fund_inactive: 'That fund has been closed. Choose another or reopen it on the Funds tab.',
  month_signed_off: 'That month is signed off. The owner must reopen it before anything in it changes.',
  month_not_over: 'A month can be signed off only after it has ended.',
  counts_missing: 'Enter and save the bank, wallet and cash balances before signing off.',
  not_signed_off: 'That month is not signed off.',
  already_void: 'That line is already void.',
  not_your_line: 'You can void only lines you entered. Ask the owner to void this one.',
  not_found: 'That record no longer exists. Reload the page.',
  code_taken: 'That fund code is already used. Choose another.',
  collections_exists: 'There is already an active rider-collections fund. Close it first.',
  server_error: 'A server error occurred. Reload the page and try again.',
};

function message(code: string | undefined): string {
  if (!code) return 'That did not work. Reload the page and try again.';
  return ERRORS[code] ?? code;
}

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    success: string,
    after?: () => void,
  ) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fn();
      if (res.ok) {
        setDone(success);
        after?.();
        router.refresh();
      } else {
        setError(message(res.error));
      }
    } catch {
      setError('Network error. Reload the page to see whether it went through.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, done, run };
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Status({ error, done }: { error: string | null; done: string | null }) {
  if (error) {
    return (
      <p role="alert" className="text-sm font-medium text-overdue">
        {error}
      </p>
    );
  }
  if (done) {
    return (
      <p role="status" className="text-sm font-semibold text-[color:var(--color-paid)]">
        {done}
      </p>
    );
  }
  return null;
}

function Button({
  busy,
  disabled,
  onClick,
  children,
  tone = 'primary',
}: {
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  tone?: 'primary' | 'quiet' | 'danger';
}) {
  const cls =
    tone === 'primary'
      ? 'bg-primary text-white hover:bg-primary-hover'
      : tone === 'danger'
        ? 'border border-overdue text-overdue hover:bg-overdue/5'
        : 'border border-border bg-white hover:bg-muted';
  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={onClick}
      className={`min-h-10 self-start rounded-(--radius-card) px-4 py-2 text-sm font-semibold disabled:opacity-60 ${cls}`}
    >
      {busy ? 'Saving…' : children}
    </button>
  );
}

type Option = { id: string; label: string };

/* ------------------------------------------------------------------ cashbook */

export function CashbookEntryForm({
  today,
  funds,
  motorcycles,
  contracts,
}: {
  today: string;
  funds: Option[];
  motorcycles: Option[];
  contracts: Option[];
}) {
  const { busy, error, done, run } = useAction();
  const [direction, setDirection] = useState<'in' | 'out'>('out');
  const [category, setCategory] = useState<string>('office_rent');
  const [entryDate, setEntryDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState<string>('bank');
  const [fundId, setFundId] = useState('');
  const [reference, setReference] = useState('');
  const [motorcycleId, setMotorcycleId] = useState('');
  const [contractId, setContractId] = useState('');
  const [payee, setPayee] = useState('');
  const [description, setDescription] = useState('');

  const categories = direction === 'in' ? CASHBOOK_IN_CATEGORIES : CASHBOOK_OUT_CATEGORIES;

  return (
    <details className="rounded-(--radius-card) border border-border bg-white" open>
      <summary className="cursor-pointer px-4 py-3 font-semibold text-primary-dark">Record a cash line</summary>
      <div className="flex flex-col gap-4 border-t border-border p-4">
        <p className="text-sm text-muted-foreground">
          Only money that is not recorded anywhere else: capital, loans, rent, salaries, drawings,
          motorcycles bought without a purchase request, and transfers between funds. Rider payments,
          motorcycle and department expenses, and paid purchase requests are already counted
          automatically. Entering them here as well would count them twice.
        </p>
        <div className="flex gap-2" role="radiogroup" aria-label="Direction">
          {(['out', 'in'] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={direction === d}
              onClick={() => {
                setDirection(d);
                setCategory(d === 'in' ? 'owner_capital' : 'office_rent');
              }}
              className={`min-h-10 rounded-(--radius-card) border px-4 text-sm font-semibold ${
                direction === d ? 'border-primary bg-primary text-white' : 'border-border bg-white'
              }`}
            >
              {d === 'in' ? 'Cash in' : 'Cash out'}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Date">
            <input type="date" className="input" value={entryDate} max={today} onChange={(e) => setEntryDate(e.target.value)} />
          </Field>
          <Field label="Category">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount (TZS)">
            <input
              className="input font-display"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="e.g. 300000"
            />
          </Field>
          <Field label="Bank / wallet / cash">
            <select className="input" value={account} onChange={(e) => setAccount(e.target.value)}>
              {ACCOUNTS.map((a) => (
                <option key={a} value={a}>
                  {ACCOUNT_LABELS[a]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Fund code"
            hint={category.startsWith('transfer') ? 'Required for a transfer.' : 'Which source this money belongs to.'}
          >
            <select className="input" value={fundId} onChange={(e) => setFundId(e.target.value)}>
              <option value="">No fund</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Receipt / reference (optional)">
            <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label="Motorcycle (optional)">
            <select className="input" value={motorcycleId} onChange={(e) => setMotorcycleId(e.target.value)}>
              <option value="">—</option>
              {motorcycles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Contract (optional)">
            <select className="input" value={contractId} onChange={(e) => setContractId(e.target.value)}>
              <option value="">—</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payee (optional)" hint="Landlord, employee, lender…">
            <input className="input" value={payee} onChange={(e) => setPayee(e.target.value)} />
          </Field>
        </div>
        <Field label="What it was for">
          <input
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Office rent for December"
          />
        </Field>
        <Status error={error} done={done} />
        <Button
          busy={busy}
          disabled={!amount || description.trim().length < 2}
          onClick={() =>
            run(
              () =>
                recordCashbookEntry({
                  entryDate,
                  direction,
                  category,
                  amount,
                  account,
                  fundId,
                  reference,
                  motorcycleId,
                  contractId,
                  payee,
                  description,
                }),
              'Line recorded.',
              () => {
                setAmount('');
                setReference('');
                setPayee('');
                setDescription('');
              },
            )
          }
        >
          Record line
        </Button>
      </div>
    </details>
  );
}

export function VoidLineButton({ id }: { id: string }) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) {
    return (
      <button type="button" className="text-xs font-semibold text-overdue underline" onClick={() => setOpen(true)}>
        Void
      </button>
    );
  }
  return (
    <div className="flex min-w-56 flex-col gap-1.5">
      <input
        className="input text-sm"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Why is this line wrong?"
        aria-label="Reason for voiding"
      />
      <div className="flex gap-2">
        <Button
          busy={busy}
          tone="danger"
          disabled={reason.trim().length < 5}
          onClick={() => run(() => voidCashbookEntry({ id, reason }), 'Voided.')}
        >
          Void line
        </Button>
        <button type="button" className="text-xs underline" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      <Status error={error} done={null} />
    </div>
  );
}

/* --------------------------------------------------------------------- funds */

export function NewFundForm() {
  const { busy, error, done, run } = useAction();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<string>('owner_capital');
  const [description, setDescription] = useState('');
  return (
    <details className="rounded-(--radius-card) border border-border bg-white">
      <summary className="cursor-pointer px-4 py-3 font-semibold text-primary-dark">Add a fund</summary>
      <div className="flex flex-col gap-3 border-t border-border p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Code" hint="Short and unique, e.g. F01, LOAN-CRDB.">
            <input className="input font-mono" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          </Field>
          <Field label="Name">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Owner savings 2026" />
          </Field>
          <Field label="Where the money came from">
            <select className="input" value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
              {FUND_SOURCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FUND_SOURCE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Description (optional)" hint="Lender, terms, what it is ring-fenced for.">
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Status error={error} done={done} />
        <Button
          busy={busy}
          disabled={code.trim().length < 1 || name.trim().length < 2}
          onClick={() =>
            run(() => createFund({ code, name, sourceType, description }), 'Fund added.', () => {
              setCode('');
              setName('');
              setDescription('');
            })
          }
        >
          Add fund
        </Button>
      </div>
    </details>
  );
}

export function FundActiveToggle({ id, isActive }: { id: string; isActive: boolean }) {
  const { busy, error, run } = useAction();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={busy}
        className="text-xs font-semibold underline disabled:opacity-60"
        onClick={() => run(() => setFundActive({ id, isActive: !isActive }), isActive ? 'Closed.' : 'Reopened.')}
      >
        {busy ? '…' : isActive ? 'Close fund' : 'Reopen'}
      </button>
      {error && <span className="text-xs text-overdue">{error}</span>}
    </span>
  );
}

/* -------------------------------------------------------------------- budget */

export function BudgetForm({
  month,
  current,
  previous,
}: {
  month: string;
  current: { category: BudgetCategory; amount: number; note: string | null }[];
  previous: { category: BudgetCategory; amount: number; note: string | null }[];
}) {
  const { busy, error, done, run } = useAction();
  const initial = (rows: typeof current) =>
    Object.fromEntries(
      BUDGET_CATEGORIES.map((c) => {
        const r = rows.find((x) => x.category === c);
        return [c, { amount: r ? String(r.amount) : '', note: r?.note ?? '' }];
      }),
    ) as Record<BudgetCategory, { amount: string; note: string }>;
  const [values, setValues] = useState(() => initial(current));

  const set = (c: BudgetCategory, key: 'amount' | 'note', v: string) =>
    setValues((prev) => ({ ...prev, [c]: { ...prev[c], [key]: v } }));

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-(--radius-card) border border-border bg-white">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Budget (TZS)</th>
              <th className="px-3 py-2 font-medium">Basis / notes</th>
            </tr>
          </thead>
          <tbody>
            {BUDGET_CATEGORIES.map((c) => (
              <tr key={c} className="border-b border-border last:border-0">
                <td className="px-3 py-1.5">{CATEGORY_LABELS[c]}</td>
                <td className="px-3 py-1.5">
                  <input
                    className="input font-display"
                    inputMode="numeric"
                    aria-label={`${CATEGORY_LABELS[c]} budget`}
                    value={values[c].amount}
                    onChange={(e) => set(c, 'amount', e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="not set"
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    className="input"
                    aria-label={`${CATEGORY_LABELS[c]} note`}
                    value={values[c].note}
                    onChange={(e) => set(c, 'note', e.target.value)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Leave a box empty for “no budget”. The report shows that as not set, which is different from a
        budget of zero.
      </p>
      <Status error={error} done={done} />
      <div className="flex flex-wrap gap-2">
        <Button
          busy={busy}
          onClick={() =>
            run(
              () =>
                saveCategoryBudgets({
                  month,
                  entries: BUDGET_CATEGORIES.map((c) => ({
                    category: c,
                    amount: values[c].amount,
                    note: values[c].note,
                  })),
                }),
              'Budget saved.',
            )
          }
        >
          Save budget
        </Button>
        {previous.length > 0 && (
          <Button busy={false} tone="quiet" onClick={() => setValues(initial(previous))}>
            Fill from last month
          </Button>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- month close */

export function MonthCloseForm({
  month,
  initial,
  locked,
}: {
  month: string;
  initial: {
    bankBalance: number | null;
    walletBalance: number | null;
    cashOnHand: number | null;
    notes: string | null;
    nextAction: string | null;
    actionOwner: string | null;
    actionDue: string | null;
  };
  locked: boolean;
}) {
  const { busy, error, done, run } = useAction();
  const str = (n: number | null) => (n === null ? '' : String(n));
  const [bank, setBank] = useState(str(initial.bankBalance));
  const [wallet, setWallet] = useState(str(initial.walletBalance));
  const [cash, setCash] = useState(str(initial.cashOnHand));
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [nextAction, setNextAction] = useState(initial.nextAction ?? '');
  const [actionOwner, setActionOwner] = useState(initial.actionOwner ?? '');
  const [actionDue, setActionDue] = useState(initial.actionDue ?? '');
  const num = (v: string) => v.replace(/[^\d-]/g, '');

  return (
    <fieldset disabled={locked} className="flex flex-col gap-3 disabled:opacity-70">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Bank balance" hint="From the statement on the last day.">
          <input className="input font-display" inputMode="numeric" value={bank} onChange={(e) => setBank(num(e.target.value))} />
        </Field>
        <Field label="Mobile wallet balance">
          <input className="input font-display" inputMode="numeric" value={wallet} onChange={(e) => setWallet(num(e.target.value))} />
        </Field>
        <Field label="Cash on hand" hint="Counted, not calculated.">
          <input className="input font-display" inputMode="numeric" value={cash} onChange={(e) => setCash(num(e.target.value))} />
        </Field>
      </div>
      <Field label="Notes">
        <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Next action">
          <input className="input" value={nextAction} onChange={(e) => setNextAction(e.target.value)} />
        </Field>
        <Field label="Action owner">
          <input className="input" value={actionOwner} onChange={(e) => setActionOwner(e.target.value)} />
        </Field>
        <Field label="Action due date">
          <input type="date" className="input" value={actionDue} onChange={(e) => setActionDue(e.target.value)} />
        </Field>
      </div>
      <Status error={error} done={done} />
      {!locked && (
        <Button
          busy={busy}
          onClick={() =>
            run(
              () =>
                saveMonthClose({
                  month,
                  bankBalance: bank,
                  walletBalance: wallet,
                  cashOnHand: cash,
                  notes,
                  nextAction,
                  actionOwner,
                  actionDue,
                }),
              'Saved.',
            )
          }
        >
          Save month close
        </Button>
      )}
    </fieldset>
  );
}

export function SignOffControls({
  month,
  signedOff,
  canSignOff,
  blockedReason,
}: {
  month: string;
  signedOff: boolean;
  canSignOff: boolean;
  blockedReason: string | null;
}) {
  const { busy, error, done, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');

  if (signedOff) {
    return (
      <div className="flex flex-col gap-2">
        <Field label="Reopen this month" hint="Unfreezes its cashbook. The reason is kept in the audit trail.">
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why it must change" />
        </Field>
        <Status error={error} done={done} />
        <Button
          busy={busy}
          tone="danger"
          disabled={reason.trim().length < 5}
          onClick={() => run(() => reopenMonthClose({ month, reason }), 'Month reopened.')}
        >
          Reopen month
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {blockedReason && <p className="text-sm text-muted-foreground">{blockedReason}</p>}
      {!confirm ? (
        <Button busy={false} disabled={!canSignOff} onClick={() => setConfirm(true)}>
          Sign off this month
        </Button>
      ) : (
        <div className="flex flex-col gap-2 rounded-(--radius-card) border border-border bg-muted/40 p-3">
          <p className="text-sm">
            Signing off freezes this month: no cashbook line can be added or voided in it until you
            reopen it. The closing cash shown is recorded with your sign-off.
          </p>
          <div className="flex gap-2">
            <Button busy={busy} onClick={() => run(() => signOffMonthClose({ month }), 'Signed off.', () => setConfirm(false))}>
              Confirm sign-off
            </Button>
            <Button busy={false} tone="quiet" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      <Status error={error} done={done} />
    </div>
  );
}

/* --------------------------------------------------------------------- fleet */

export function MotorcyclePurchaseForm({
  motorcycles,
  funds,
  today,
}: {
  motorcycles: (Option & { purchaseDate: string | null; purchaseCost: number | null; fundId: string | null })[];
  funds: Option[];
  today: string;
}) {
  const { busy, error, done, run } = useAction();
  const [motorcycleId, setMotorcycleId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [fundId, setFundId] = useState('');

  function pick(id: string) {
    setMotorcycleId(id);
    const m = motorcycles.find((x) => x.id === id);
    setPurchaseDate(m?.purchaseDate ?? '');
    setPurchaseCost(m?.purchaseCost ? String(m.purchaseCost) : '');
    setFundId(m?.fundId ?? '');
  }

  return (
    <details className="rounded-(--radius-card) border border-border bg-white">
      <summary className="cursor-pointer px-4 py-3 font-semibold text-primary-dark">Record what a motorcycle cost</summary>
      <div className="flex flex-col gap-3 border-t border-border p-4">
        <p className="text-sm text-muted-foreground">
          The asset register: what the machine cost and which fund paid. This does not move cash. The
          payment itself is the purchase request or a cashbook line.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Motorcycle">
            <select className="input" value={motorcycleId} onChange={(e) => pick(e.target.value)}>
              <option value="">Choose…</option>
              {motorcycles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Purchase date">
            <input type="date" className="input" max={today} value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
          </Field>
          <Field label="Purchase cost (TZS)">
            <input
              className="input font-display"
              inputMode="numeric"
              value={purchaseCost}
              onChange={(e) => setPurchaseCost(e.target.value.replace(/[^\d]/g, ''))}
            />
          </Field>
          <Field label="Paid from fund">
            <select className="input" value={fundId} onChange={(e) => setFundId(e.target.value)}>
              <option value="">—</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Status error={error} done={done} />
        <Button
          busy={busy}
          disabled={!motorcycleId}
          onClick={() =>
            run(() => setMotorcyclePurchase({ motorcycleId, purchaseDate, purchaseCost, fundId }), 'Saved.')
          }
        >
          Save purchase details
        </Button>
      </div>
    </details>
  );
}
