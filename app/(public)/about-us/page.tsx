import Link from 'next/link';
import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { LeadForm } from '@/components/public/LeadForm';
import { OWNER_CONTACT_DISPLAY, OWNER_CONTACT_PHONE } from '@/lib/leads/validation';

/*
 * /about-us (client request 2026-11-30, by phone). One clean, mobile-first
 * page that does three jobs:
 *   1. says what Ng'umbi Riders is;
 *   2. presents the motorcycle ledger behind it as something other fleet
 *      owners can get — they call or WhatsApp Mr. Ng'umbi;
 *   3. lets a driver who wants to work with the business leave a name and
 *      number (saved for the owner's dashboard), and says that every job
 *      opening will be announced here — with a pointer to CV Chap Chap.
 * Same visual language as the landing page: no images beyond the logo, no
 * extra fonts — it is opened on low-cost Android over mobile data.
 */

export async function generateMetadata() {
  const t = await getTranslations('about');
  return { title: t('metaTitle') };
}

const CV_CHAP_CHAP_URL = 'https://www.cvchapchap.com';

export default async function AboutUsPage() {
  const t = await getTranslations('about');
  const c = await getTranslations('common');
  const whatsappHref = `https://wa.me/${OWNER_CONTACT_PHONE.replace(/^\+/, '')}?text=${encodeURIComponent(t('whatsappText'))}`;
  const features = [t('feature1'), t('feature2'), t('feature3'), t('feature4')];

  return (
    <main className="min-h-dvh bg-background">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 pt-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label={t('home')}>
          <Image src="/icons/icon-192.png" alt="" width={36} height={36} priority className="rounded-lg" />
          <span className="text-base font-semibold tracking-tight text-primary-dark">{c('appName')}</span>
        </Link>
        <LanguageSwitcher />
      </header>

      <section className="mx-auto flex max-w-2xl flex-col gap-4 px-5 pb-10 pt-10">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{t('eyebrow')}</p>
        <h1 className="text-[1.9rem] font-semibold leading-[1.1] tracking-[-0.03em] text-[#0e2316] sm:text-4xl">
          {t('headline')}
        </h1>
        <p className="text-base leading-relaxed text-muted-foreground">{t('lede')}</p>
      </section>

      {/* The system — and how to get it. */}
      <section className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-2xl flex-col gap-5 px-5 py-10">
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-[#0e2316]">{t('systemTitle')}</h2>
            <p className="leading-relaxed text-muted-foreground">{t('systemBody')}</p>
          </div>
          <ul className="flex flex-col gap-2.5">
            {features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-[0.95rem]">
                <CheckIcon />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-2xl bg-[#0e2316] p-5 text-white shadow-[0_20px_40px_-24px_rgba(14,35,22,0.6)]">
            <h3 className="text-lg font-semibold">{t('systemCtaTitle')}</h3>
            <p className="mt-1 text-sm leading-relaxed text-white/75">{t('systemCtaBody')}</p>
            <p className="mt-3 font-mono text-lg tracking-wide text-[#5fd08b]">{OWNER_CONTACT_DISPLAY}</p>
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <a
                href={`tel:${OWNER_CONTACT_PHONE}`}
                className="btn flex min-h-12 flex-1 items-center justify-center rounded-(--radius-card) bg-[#5fd08b] px-5 font-semibold text-[#0e2316] hover:bg-[#7ddba2]"
              >
                {t('call')}
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn flex min-h-12 flex-1 items-center justify-center rounded-(--radius-card) border border-white/25 px-5 font-semibold text-white hover:bg-white/10"
              >
                {t('whatsapp')}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Drivers leave a number. */}
      <section className="mx-auto flex max-w-2xl flex-col gap-4 px-5 py-10" id="kazi">
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold tracking-tight text-[#0e2316]">{t('workTitle')}</h2>
          <p className="leading-relaxed text-muted-foreground">{t('workBody')}</p>
        </div>
        <div className="rounded-(--radius-card) border border-border bg-white p-4 sm:p-5">
          <LeadForm
            labels={{
              name: t('formName'),
              phone: t('formPhone'),
              phoneHint: t('formPhoneHint'),
              kind: t('formKind'),
              kindRider: t('formKindRider'),
              kindSystem: t('formKindSystem'),
              message: t('formMessage'),
              submit: t('formSubmit'),
              sending: t('formSending'),
              success: t('formSuccess'),
              errorName: t('formErrorName'),
              errorPhone: t('formErrorPhone'),
              errorRate: t('formErrorRate'),
              errorGeneric: t('formErrorGeneric'),
            }}
          />
        </div>
      </section>

      {/* Jobs. */}
      <section className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-2xl flex-col gap-2 px-5 py-10">
          <h2 className="text-xl font-semibold tracking-tight text-[#0e2316]">{t('jobsTitle')}</h2>
          <p className="leading-relaxed">{t('jobsBody')}</p>
          <p className="leading-relaxed text-muted-foreground">
            {t.rich('jobsCv', {
              link: (chunks) => (
                <a
                  href={CV_CHAP_CHAP_URL}
                  target="_blank"
                  rel="noopener"
                  className="font-semibold text-primary underline underline-offset-2"
                >
                  {chunks}
                </a>
              ),
            })}
          </p>
        </div>
      </section>

      <section className="mx-auto flex max-w-2xl flex-col gap-3 px-5 py-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#0e2316]">{t('applyTitle')}</h2>
        <p className="leading-relaxed text-muted-foreground">{t('applyBody')}</p>
        <Link
          href="/apply"
          className="btn flex min-h-12 items-center justify-center rounded-(--radius-card) bg-primary px-6 font-semibold text-white hover:bg-primary-hover sm:self-start"
        >
          {t('apply')}
        </Link>
      </section>

      <footer className="mx-auto flex max-w-2xl items-center justify-between px-5 pb-8 text-sm text-muted-foreground">
        <Link href="/" className="underline-offset-2 hover:underline">
          ← {t('home')}
        </Link>
        <span>GEAFA Engineering Solutions LTD</span>
      </footer>
    </main>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className="mt-0.5 size-5 shrink-0 text-primary"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
