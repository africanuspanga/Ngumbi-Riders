'use client';

import { useState } from 'react';

/*
 * "Leave your number" on /about-us (client feedback 2026-11-30). Posts to the
 * rate-limited /api/leads; the owner sees the result on the dashboard. Every
 * visible string arrives as a prop from the server page, which owns the
 * translations — only plain strings cross the client boundary (rule 16).
 */

export type LeadFormLabels = {
  name: string;
  phone: string;
  phoneHint: string;
  kind: string;
  kindRider: string;
  kindSystem: string;
  message: string;
  submit: string;
  sending: string;
  success: string;
  errorName: string;
  errorPhone: string;
  errorRate: string;
  errorGeneric: string;
};

type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'done' } | { kind: 'error'; text: string };

export function LeadForm({ labels }: { labels: LeadFormLabels }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [form, setForm] = useState({ fullName: '', phone: '', kind: 'rider', message: '', website: '' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.fullName.trim().length < 2) {
      setState({ kind: 'error', text: labels.errorName });
      return;
    }
    setState({ kind: 'sending' });
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setState({ kind: 'done' });
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setState({
        kind: 'error',
        text:
          res.status === 429
            ? labels.errorRate
            : body.error === 'phone'
              ? labels.errorPhone
              : body.error === 'name'
                ? labels.errorName
                : labels.errorGeneric,
      });
    } catch {
      setState({ kind: 'error', text: labels.errorGeneric });
    }
  }

  if (state.kind === 'done') {
    return (
      <p role="status" className="rounded-(--radius-card) border border-primary/30 bg-primary/5 px-4 py-3 font-medium text-primary-dark">
        {labels.success}
      </p>
    );
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{labels.name}</span>
        <input className="input" autoComplete="name" value={form.fullName} onChange={set('fullName')} required />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{labels.phone}</span>
        <input
          className="input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={labels.phoneHint}
          value={form.phone}
          onChange={set('phone')}
          required
        />
      </label>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">{labels.kind}</legend>
        {(
          [
            ['rider', labels.kindRider],
            ['system', labels.kindSystem],
          ] as const
        ).map(([value, text]) => (
          <label
            key={value}
            className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-(--radius-card) border px-3 ${
              form.kind === value ? 'border-primary bg-primary/5' : 'border-border bg-white'
            }`}
          >
            <input
              type="radio"
              name="kind"
              value={value}
              checked={form.kind === value}
              onChange={() => setForm((f) => ({ ...f, kind: value }))}
            />
            {text}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{labels.message}</span>
        <textarea className="input min-h-20 py-2" maxLength={500} value={form.message} onChange={set('message')} />
      </label>
      {/* Honeypot: invisible to people, filled only by bots. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
        value={form.website}
        onChange={set('website')}
      />
      {state.kind === 'error' && (
        <p role="alert" className="text-sm font-medium text-overdue">
          {state.text}
        </p>
      )}
      <button
        type="submit"
        disabled={state.kind === 'sending'}
        className="btn flex min-h-12 items-center justify-center rounded-(--radius-card) bg-primary px-6 text-base font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
      >
        {state.kind === 'sending' ? labels.sending : labels.submit}
      </button>
    </form>
  );
}
