import { PhoneIcon, MessageCircleIcon } from 'lucide-react';
import { formatDateTime } from '@/lib/dates/format';
import type { WebsiteLead } from '@/lib/leads/queries';
import { LeadContactedButton } from './LeadContactedButton';

/*
 * Website leads as a list (client feedback 2026-11-30): who left a number on
 * /about-us, what they want, and one tap to call or WhatsApp them back.
 */
export const LEAD_KIND_LABELS: Record<WebsiteLead['kind'], string> = {
  rider: 'Wants to ride · Dereva',
  system: 'Wants the system · Mfumo',
};

export function LeadsList({ leads }: { leads: WebsiteLead[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {leads.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="font-semibold">
              {l.fullName}{' '}
              <span
                className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                  l.kind === 'system' ? 'bg-blue-50 text-[color:var(--color-advance)]' : 'bg-surface text-primary-dark'
                }`}
              >
                {LEAD_KIND_LABELS[l.kind]}
              </span>
            </p>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{l.phone}</span> · {formatDateTime(l.createdAt)}
              {l.status === 'contacted' && l.contactedAt ? ` · contacted ${formatDateTime(l.contactedAt)}` : ''}
            </p>
            {l.message && <p className="mt-0.5 text-sm">“{l.message}”</p>}
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`tel:${l.phone}`}
              aria-label={`Call ${l.fullName}`}
              className="flex size-9 items-center justify-center rounded-(--radius-card) border border-border bg-white text-primary-dark hover:bg-surface"
            >
              <PhoneIcon className="size-4" />
            </a>
            <a
              href={`https://wa.me/${l.phone.replace(/^\+/, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`WhatsApp ${l.fullName}`}
              className="flex size-9 items-center justify-center rounded-(--radius-card) border border-border bg-white text-primary-dark hover:bg-surface"
            >
              <MessageCircleIcon className="size-4" />
            </a>
            <LeadContactedButton leadId={l.id} contacted={l.status === 'contacted'} />
          </div>
        </li>
      ))}
    </ul>
  );
}
