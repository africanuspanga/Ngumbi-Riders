import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireOwner } from '@/lib/auth/session';
import { getContract } from '@/lib/contracts/queries';
import { formatTZS } from '@/lib/money/format';
import { scheduleLabel } from '@/lib/contracts/validation';
import { formatDate } from '@/lib/dates/format';
import { localDateString } from '@/lib/dates/tz';
import {
  deriveContractDisplayStatus,
  CONTRACT_STATUS_LABELS,
  CONTRACT_STATUS_TONE,
} from '@/lib/contracts/status';
import { formatDuration, normalizeDuration } from '@/lib/contracts/duration';
import {
  SignatureCapture,
  PhysicalUpload,
  ActivateButton,
  LifecycleButtons,
  ContractDocuments,
  ReactivateButton,
  ExtendTermButton,
} from './contract-actions';
import { formatLongDate } from '@/lib/dates/format';
import { describePhoneLoan } from '@/lib/loans/phone';
import { ENDED_DISPLAY_STATUSES } from '@/lib/contracts/status';
import { LockNotice } from '@/components/contracts/LockNotice';
import { CompletionStatusChip } from '@/components/completion/CompletionTimeline';
import { listCompletionRequests } from '@/lib/completion/queries';
import { AwardIcon } from 'lucide-react';
import { getTerminationWindow } from '@/lib/contracts/termination-queries';
import { getAgreementReadiness } from '@/lib/contracts/mkataba-queries';
import { AgreementDetailsForm } from '@/components/contracts/AgreementDetailsForm';

export const metadata = { title: 'Contract' };

export default async function ContractDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireOwner();
  const { id } = await params;
  const c = await getContract(id);
  if (!c) notFound();

  // The end-of-contract request for THIS contract, if one exists. Newest first,
  // so a rejected earlier attempt never hides the live one.
  const completion = (await listCompletionRequests({ limit: 50 })).find(
    (r) => r.contractId === c.id,
  );

  const hasOwnerSig = c.signatures.some((s) => s.signer_role === 'owner');
  const hasRiderSig = c.signatures.some((s) => s.signer_role === 'rider');
  const canActivate =
    (c.status === 'draft' || c.status === 'awaiting_signatures' || c.status === 'scheduled') &&
    ((hasOwnerSig && hasRiderSig) || c.hasSignedDocument);
  const preActivation = c.status === 'draft' || c.status === 'awaiting_signatures' || c.status === 'scheduled';

  // Derived status (#8): a term that has ended reads as completed here without
  // waiting for the nightly job, and a finished contract with unpaid days is
  // never shown as settled.
  const outstandingCount = c.obligationStats.outstanding;
  const displayStatus = deriveContractDisplayStatus({
    status: c.status,
    startDate: c.start_date,
    endDate: c.end_date,
    outstandingCount,
    today: localDateString(),
  });
  const agreement = await getAgreementReadiness(c.id);

  // Bounds for the termination date picker (D-056). Only a live contract can
  // be terminated, so the read is skipped for everything else.
  const terminationWindow =
    c.status === 'active' || c.status === 'paused'
      ? await getTerminationWindow(c.id, c.start_date)
      : null;
  const durationLabel = formatDuration(
    normalizeDuration({
      years: c.duration_years,
      months: c.duration_months,
      weeks: c.duration_weeks,
      days: c.duration_days,
    }),
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/owner/contracts" className="text-sm font-medium text-muted-foreground">
          ← Contracts
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-primary-dark">{c.contract_number}</h1>
          <p className="text-sm text-muted-foreground">
            {c.rider_name} ({c.rider_number}) · {c.registration}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Rider performance report — offered on every activated contract,
              and promoted for a terminated one (client request 2026-10-23). */}
          {!preActivation && (
            <Link
              href={`/owner/contracts/${c.id}/performance`}
              className={`flex min-h-9 items-center rounded-(--radius-card) px-3 text-sm font-semibold ${
                c.status === 'terminated'
                  ? 'bg-primary text-white hover:bg-primary-hover'
                  : 'border border-border bg-white text-primary-dark hover:bg-surface'
              }`}
            >
              Performance report
            </Link>
          )}
          {!c.locked_at && (
            <Link
              href={`/owner/contracts/${c.id}/edit`}
              className="flex min-h-9 items-center rounded-(--radius-card) border border-border bg-white px-3 text-sm font-semibold text-primary-dark hover:bg-surface"
            >
              Edit
            </Link>
          )}
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CONTRACT_STATUS_TONE[displayStatus]}`}
          >
            {CONTRACT_STATUS_LABELS[displayStatus]}
          </span>
        </div>
      </header>

      {/* Completion: the locked banner, the request, and the certificate
          (client feedback #6, #7, #10). Rendered above the money so the state
          of the record is the first thing read. */}
      {c.locked_at && (
        <LockNotice
          entity="contract"
          entityId={c.id}
          lockedAt={c.locked_at}
          lockReason={c.lock_reason}
          canAmend
        />
      )}

      {completion && (
        <section className="flex flex-col gap-3 rounded-(--radius-card) border border-border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold text-primary-dark">
              <AwardIcon className="size-4 shrink-0" />
              End-of-contract request
            </h2>
            <CompletionStatusChip status={completion.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {completion.requestNumber} · requested {formatDate(completion.requestedAt)} by{' '}
            {completion.requestedByName}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/owner/completions/${completion.id}`}
              className="text-sm font-semibold text-primary-dark underline"
            >
              Open request
            </Link>
            {completion.certificate && (
              <a
                href={`/api/completions/certificates/${completion.certificate.id}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-(--radius-card) bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-hover"
              >
                Download certificate
              </a>
            )}
            {completion.transferDocuments.map((d) => (
              <a
                key={d.id}
                href={`/api/completions/transfer-documents/${d.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-semibold text-primary underline"
              >
                {d.fileName}
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Money position + expected completion (client feedback 2026-09-05) */}
      {c.obligationStats.total > 0 && (
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-(--radius-card) border border-[color:var(--color-paid)]/40 bg-[color:var(--color-paid)]/5 p-4">
            <p className="text-xs text-muted-foreground">Outstanding now</p>
            <p className="text-xl font-bold tabular-nums text-[color:var(--color-paid)]">
              {formatTZS(c.progress.outstandingNow)}
            </p>
            <p className="text-xs text-muted-foreground">
              {c.progress.outstandingCount} payment(s) due or overdue
            </p>
          </div>
          <div className="rounded-(--radius-card) border border-[color:var(--color-overdue)]/40 bg-[color:var(--color-overdue)]/5 p-4">
            <p className="text-xs text-muted-foreground">Remaining to finish the contract</p>
            <p className="text-xl font-bold tabular-nums text-[color:var(--color-overdue)]">
              {formatTZS(c.progress.totalRemaining)}
            </p>
            <p className="text-xs text-muted-foreground">
              {c.progress.remainingCount} of {c.progress.totalCount} payments left
            </p>
          </div>
          <div className="rounded-(--radius-card) border border-border bg-white p-4">
            <p className="text-xs text-muted-foreground">Expected completion</p>
            <p className="text-base font-semibold">
              {c.progress.projectedEndDate
                ? formatLongDate(c.progress.projectedEndDate)
                : 'Not enough payments yet'}
            </p>
            <p className="text-xs text-muted-foreground">
              {c.progress.projectionBasis === 'pace' && c.progress.daysBehindSchedule > 0
                ? `${c.progress.daysBehindSchedule} day(s) later than scheduled at the current pace`
                : `Scheduled end ${formatDate(c.progress.scheduledEndDate)}`}
            </p>
          </div>
        </section>
      )}

      {displayStatus === 'ended_outstanding' && (
        <p className="rounded-(--radius-card) border border-[color:var(--color-overdue)] bg-red-50 p-3 text-sm font-semibold text-[color:var(--color-overdue)]">
          This contract has reached its end date but {outstandingCount} payment(s) are still unpaid.
          It is not settled
          {c.status === 'active'
            ? ' — it stays open so the rider can keep paying, and completes automatically the night after the last unpaid day is cleared.'
            : '.'}
        </p>
      )}

      <Section title="Terms">
        <Grid>
          <Info label="Installment" value={formatTZS(c.installment_amount)} />
          <Info
            label="Daily rate"
            value={c.daily_rate ? formatTZS(c.daily_rate) : 'not recorded'}
          />
          <Info label="Deadline" value={c.payment_deadline_time} />
          <Info label="Start" value={formatDate(c.start_date)} />
          <Info label="End" value={formatDate(c.end_date)} />
          <Info label="Duration" value={durationLabel} />
          <Info
            label="End date set by"
            value={
              c.end_date_source === 'exact'
                ? 'Exact date'
                : c.end_date_source === 'payment_days'
                  ? `${c.payment_days_target ?? '—'} payment days`
                  : 'Duration'
            }
          />
          {c.lease_start_date && c.lease_start_date !== c.start_date && (
            <Info label="Motorcycle payments start" value={formatDate(c.lease_start_date)} />
          )}
          <Info
            label="Schedule"
            value={scheduleLabel(c.schedule_type, c.selected_weekdays, c.due_day_of_month)}
          />
          <Info label="Ownership transfers" value={c.ownership_transfers ? 'Yes' : 'No'} />
        </Grid>
        {c.special_terms && <Info label="Special terms" value={c.special_terms} />}
      </Section>

      {c.phone_loan && (
        <Section title="Phone loan">
          <p className="text-sm font-semibold text-primary-dark">
            {describePhoneLoan({
              principal: c.phone_loan.principal,
              interestBps: c.phone_loan.interestBps,
              interestAmount: c.phone_loan.interestAmount,
              totalAmount: c.phone_loan.totalAmount,
              termMonths: c.phone_loan.termMonths,
              instalments: [],
            })}
          </p>
          <Grid>
            <Info label="Status" value={c.phone_loan.status} />
            <Info label="Device" value={c.phone_loan.deviceDescription} />
            <Info
              label="Instalments paid"
              value={`${c.phone_loan.paidCount} of ${c.phone_loan.termMonths}`}
            />
            <Info
              label="Still owed on the phone"
              value={formatTZS(c.phone_loan.outstandingAmount)}
            />
          </Grid>
          <p className="text-xs text-muted-foreground">
            Phone instalments are collected before the motorcycle lease starts — they sit at the
            front of the payment calendar, so oldest-first allocation clears them first.
          </p>
        </Section>
      )}

      <Section title="Contract document">
        <ContractDocuments contractId={c.id} documents={c.documents} />
      </Section>

      {/* The client's own Swahili contract, filled from the system (D-056). */}
      {agreement && (
        <Section title="Mkataba · Swahili agreement">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`/api/contracts/${c.id}/mkataba`}
              target="_blank"
              rel="noopener"
              className="rounded-(--radius-card) bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover"
            >
              Download Mkataba (PDF)
            </a>
            <p className="text-xs text-muted-foreground">
              Printed in the GEAFA layout with the rider&rsquo;s ID number and, when one was uploaded,
              the ID card. Signatures and the company stamp are completed by hand.
            </p>
          </div>
          {agreement.missing.length > 0 && (
            <p className="rounded-(--radius-card) border border-[color:var(--color-warning)]/50 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Will print as blank lines: {agreement.missing.join(', ')}.{' '}
              {agreement.motorcycleId && (
                <Link href={`/owner/motorcycles/${agreement.motorcycleId}`} className="font-semibold underline">
                  Motorcycle details
                </Link>
              )}
              {agreement.motorcycleId && agreement.riderId && ' · '}
              {agreement.riderId && (
                <Link href={`/owner/riders/${agreement.riderId}`} className="font-semibold underline">
                  Rider &amp; guarantor
                </Link>
              )}
            </p>
          )}
          <AgreementDetailsForm contractId={c.id} initial={agreement.details} />
        </Section>
      )}

      <Section title="Obligations">
        {c.obligationStats.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            No obligations yet — activate the contract to generate the calendar.
          </p>
        ) : (
          <p className="text-sm text-foreground">
            {c.obligationStats.total} obligations · {c.obligationStats.paid} paid · total value {formatTZS(c.obligationStats.value)}
          </p>
        )}
      </Section>

      {preActivation && (
        <>
          <Section title="Signatures">
            <ul className="flex flex-col gap-1 text-sm">
              {c.signatures.map((s) => (
                <li key={s.id} className="flex justify-between border-b border-border py-1">
                  <span className="capitalize">{s.signer_role}{s.signer_name ? ` · ${s.signer_name}` : ''}</span>
                  <span className="text-muted-foreground">{s.method}</span>
                </li>
              ))}
              {c.hasSignedDocument && <li className="text-muted-foreground">Signed physical copy on file ✓</li>}
              {c.signatures.length === 0 && !c.hasSignedDocument && (
                <li className="text-muted-foreground">No signatures yet.</li>
              )}
            </ul>
          </Section>

          {!hasOwnerSig && (
            <Section title="Owner signature">
              <SignatureCapture contractId={c.id} role="owner" defaultName="" />
            </Section>
          )}
          {!hasRiderSig && (
            <Section title="Rider signature">
              <SignatureCapture contractId={c.id} role="rider" defaultName={c.rider_name} />
            </Section>
          )}

          <Section title="Or upload a signed physical copy">
            <PhysicalUpload contractId={c.id} />
          </Section>

          {canActivate && (
            <Section title="Activate">
              <ActivateButton contractId={c.id} />
            </Section>
          )}
        </>
      )}

      {(c.status === 'active' || c.status === 'paused') && (
        <Section title="Lifecycle">
          <div className="flex flex-col gap-4">
            {c.status === 'paused' && (
              <p className="rounded-(--radius-card) border border-border bg-surface p-3 text-sm">
                Paused{c.paused_from ? ` since ${formatDate(c.paused_from)}` : ''}. The motorcycle is free for other riders and no payment days fall due; each
                paused day is moved to the end of the contract. Days missed before the pause
                stay owed.
              </p>
            )}
            <LifecycleButtons
              contractId={c.id}
              status={c.status}
              terminateMin={terminationWindow?.min ?? null}
              terminateMax={terminationWindow?.max ?? localDateString()}
            />
            <ExtendTermButton contractId={c.id} currentEndDate={c.end_date} />
          </div>
        </Section>
      )}

      {/* A terminated/completed contract can come back — the client's report
          was that a terminated rider could no longer pay at all. */}
      {ENDED_DISPLAY_STATUSES.includes(displayStatus) &&
        c.status !== 'active' &&
        c.status !== 'paused' &&
        c.obligationStats.total > 0 && (
        <Section title="Reactivate">
          <ReactivateButton
            contractId={c.id}
            currentEndDate={c.end_date}
            termExpired={Boolean(c.end_date && c.end_date < localDateString())}
          />
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-(--radius-card) border border-border bg-white p-4">
      <h2 className="font-semibold text-primary-dark">{title}</h2>
      {children}
    </section>
  );
}
function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-2">{children}</div>;
}
function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value || '—'}</span>
    </div>
  );
}
