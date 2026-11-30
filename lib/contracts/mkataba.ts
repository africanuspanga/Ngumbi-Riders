import { z } from 'zod';

/*
 * The printable Swahili agreement — "MKATABA WA KUKABIDHIANA PIKIPIKI KWA
 * AJILI YA KUFANYIA BIASHARA" (client feedback 2026-11-30, D-056).
 *
 * The client's reference is the paper contract the business already signs
 * (JACKSON FESTO MAGOHA, 13/04/2026): GEAFA Engineering Solutions LTD hands a
 * motorcycle to a driver who pays a fixed amount every day/week/month until
 * the motorcycle becomes theirs. The system now fills that document from what
 * it already holds. This module is the PURE part — every sentence that depends
 * on data is built here and unit tested, so the PDF only lays text out.
 */

// ---- the company side ---------------------------------------------------

export const AGREEMENT_COMPANY = {
  name: 'GEAFA ENGINEERING SOLUTIONS LTD',
  shortName: 'GEAFA ENGINEERING SOLUTIONS',
  residence: 'IGWACHANYA',
  representative: 'JOHARI GEORGE NG’UMBI',
  representativeTitle: 'CHIEF ENGINEER',
} as const;

export type Witness = { name: string; phone: string };

/** The owner-side witnesses printed on the client's own contracts. */
export const DEFAULT_OWNER_WITNESSES: Witness[] = [
  { name: 'JOHARI G. NG’UMBI', phone: '0753522155' },
  { name: 'DAUD AMBAKISYE MWAKATIKA', phone: '0657551831' },
];

export type AgreementDetails = {
  ownerWitnesses: Witness[];
  driverWitnesses: Witness[];
  /** The motorcycle's condition when it was handed over. */
  condition: 'new' | 'used';
};

const witnessSchema = z.object({
  name: z.string().trim().max(80),
  phone: z.string().trim().max(20),
});

export const agreementDetailsSchema = z.object({
  ownerWitnesses: z.array(witnessSchema).max(2),
  driverWitnesses: z.array(witnessSchema).max(2),
  condition: z.enum(['new', 'used']),
});

/**
 * What is stored on the contract (`contracts.agreement_details`), with the
 * defaults filled in. Never throws: a malformed value reads as the defaults.
 */
export function readAgreementDetails(raw: unknown): AgreementDetails {
  const parsed = agreementDetailsSchema.partial().safeParse(raw ?? {});
  const v = parsed.success ? parsed.data : {};
  const clean = (list: Witness[] | undefined) =>
    (list ?? []).filter((w) => w.name.trim() !== '' || w.phone.trim() !== '');
  const owner = clean(v.ownerWitnesses);
  return {
    ownerWitnesses: v.ownerWitnesses === undefined ? DEFAULT_OWNER_WITNESSES : owner,
    driverWitnesses: clean(v.driverWitnesses),
    condition: v.condition ?? 'new',
  };
}

// ---- numbers in words ----------------------------------------------------

const ONES = ['', 'moja', 'mbili', 'tatu', 'nne', 'tano', 'sita', 'saba', 'nane', 'tisa'];
const TENS = ['', 'kumi', 'ishirini', 'thelathini', 'arobaini', 'hamsini', 'sitini', 'sabini', 'themanini', 'tisini'];

function below100(n: number): string {
  if (n < 10) return ONES[n]!;
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} na ${ONES[o]}` : TENS[t]!;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return below100(r);
  return r ? `mia ${ONES[h]} na ${below100(r)}` : `mia ${ONES[h]}`;
}

/**
 * A whole TZS amount in Swahili words, the way it is written on a contract:
 * 10,000 → "Elfu kumi", 70,000 → "Elfu sabini", 300,000 → "Laki tatu",
 * 1,540,000 → "Milioni moja, laki tano na elfu arobaini". Uses "laki" for
 * hundreds of thousands, as Tanzanian money is spoken.
 */
export function amountInSwahiliWords(amount: number): string {
  const n = Math.trunc(Math.abs(amount));
  if (n === 0) return 'Sifuri';
  if (n >= 1_000_000_000_000) return n.toLocaleString('en-US');

  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const lakhs = Math.floor((n % 1_000_000) / 100_000);
  const thousands = Math.floor((n % 100_000) / 1_000);
  const rest = n % 1_000;
  if (billions) parts.push(`bilioni ${below1000(billions)}`);
  if (millions) parts.push(`milioni ${below1000(millions)}`);
  if (lakhs) parts.push(`laki ${ONES[lakhs]}`);
  if (thousands) parts.push(`elfu ${below100(thousands)}`);
  if (rest) parts.push(below1000(rest));

  const text =
    parts.length === 1
      ? parts[0]!
      : `${parts.slice(0, -1).join(', ')} na ${parts[parts.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "10,000/=" — the contract's way of writing a shilling figure. */
export function shillings(amount: number): string {
  return `${Math.trunc(amount).toLocaleString('en-US')}/=`;
}

// ---- dates and time ------------------------------------------------------

/** "tarehe 13 mwezi 04 mwaka 2026", from YYYY-MM-DD (split, never tz-shifted). */
export function swahiliDate(iso: string | null | undefined): string {
  if (!iso) return 'tarehe …… mwezi …… mwaka ……';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `tarehe ${Number(d)} mwezi ${m} mwaka ${y}`;
}

/**
 * A 24-hour time as Swahili time: 19:30 → "saa 1 na nusu usiku",
 * 20:00 → "saa 2 usiku", 18:00 → "saa 12 jioni". Swahili hours count from
 * sunrise (06:00 is saa 12, 07:00 is saa 1).
 */
export function swahiliClock(hhmm: string | null | undefined): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!match) return 'saa 1 na nusu usiku';
  let h = Number(match[1]);
  let min = Number(match[2]);
  let suffix = '';
  if (min === 15) suffix = ' na robo';
  else if (min === 30) suffix = ' na nusu';
  else if (min === 45) {
    suffix = ' kasoro robo';
    h = (h + 1) % 24;
    min = 0;
  } else if (min > 0) suffix = ` na dakika ${min}`;
  const swHour = (h + 6) % 12 || 12;
  const period =
    h >= 19 || h < 5 ? 'usiku' : h < 6 ? 'alfajiri' : h < 12 ? 'asubuhi' : h < 16 ? 'mchana' : 'jioni';
  return `saa ${swHour}${suffix} ${period}`;
}

function parseIso(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y!, m!, d!];
}

function addMonthsClamped(iso: string, months: number): string {
  const [y, m, d] = parseIso(iso);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parseIso(a);
  const [by, bm, bd] = parseIso(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/**
 * The term in Swahili, measured from the dates actually printed (so the
 * sentence can never disagree with them): "miezi 17", "wiki 2", "siku 10",
 * "miezi 16 na siku 13". The end date is the last day of the term.
 */
export function swahiliTerm(startIso: string | null, endIso: string | null): string {
  if (!startIso || !endIso || endIso < startIso) return 'muda wa mkataba';
  const [ey, em, ed] = parseIso(endIso);
  const endExclusive = new Date(Date.UTC(ey, em - 1, ed + 1)).toISOString().slice(0, 10);
  let months = 0;
  while (addMonthsClamped(startIso, months + 1) <= endExclusive) months++;
  const days = daysBetween(addMonthsClamped(startIso, months), endExclusive);
  const monthText = months === 1 ? 'mwezi 1' : `miezi ${months}`;
  if (months === 0) return days % 7 === 0 ? `wiki ${days / 7}` : `siku ${days}`;
  if (days === 0) return monthText;
  return `${monthText} na siku ${days}`;
}

// ---- payment cadence -----------------------------------------------------

export const SWAHILI_WEEKDAYS = ['Jumapili', 'Jumatatu', 'Jumanne', 'Jumatano', 'Alhamisi', 'Ijumaa', 'Jumamosi'];

function listSw(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} na ${items[items.length - 1]}`;
}

/**
 * How often the rider pays, as the contract says it.
 *   `every`   — follows the amount: "…10,000/= (Elfu kumi) kila siku"
 *   `handIn`  — rule (i)4: "Kukabidhi mahesabu kila siku ifikapo …"
 */
export function swahiliCadence(input: {
  scheduleType: string;
  selectedWeekdays: number[] | null;
  dueDayOfMonth: number | null;
}): { every: string; handIn: string } {
  const days = (input.selectedWeekdays ?? []).filter((d) => d >= 0 && d <= 6).map((d) => SWAHILI_WEEKDAYS[d]!);
  switch (input.scheduleType) {
    case 'weekly': {
      const day = days[0] ?? SWAHILI_WEEKDAYS[0]!;
      return { every: `kila wiki (siku ya ${day})`, handIn: `kila wiki siku ya ${day}` };
    }
    case 'monthly': {
      const due = input.dueDayOfMonth === 31 ? 'siku ya mwisho wa mwezi' : `tarehe ${input.dueDayOfMonth ?? 1}`;
      return { every: `kila mwezi (${due})`, handIn: `kila mwezi ${due}` };
    }
    case 'selected_weekdays':
      return { every: `kila siku ya ${listSw(days)}`, handIn: `kila siku ya ${listSw(days)}` };
    case 'daily':
    default:
      return { every: 'kila siku', handIn: 'kila siku' };
  }
}

// ---- small text maps -----------------------------------------------------

const COLOURS_SW: Record<string, string> = {
  black: 'Nyeusi',
  white: 'Nyeupe',
  red: 'Nyekundu',
  blue: 'Bluu',
  green: 'Kijani',
  silver: 'Fedha',
  grey: 'Kijivu',
  gray: 'Kijivu',
  yellow: 'Njano',
  orange: 'Machungwa',
  brown: 'Kahawia',
  purple: 'Zambarau',
};

/** An English colour name in Swahili; anything else is printed as typed. */
export function colourSw(colour: string | null | undefined): string {
  const c = (colour ?? '').trim();
  if (!c) return '……………';
  return COLOURS_SW[c.toLowerCase()] ?? c.charAt(0).toUpperCase() + c.slice(1);
}

/** The identity line under the driver's signature. */
export function identityLabelSw(identityType: string | null | undefined): string {
  if (identityType === 'driving_licence') return 'Leseni namba';
  if (identityType === 'voter_id') return 'Kitambulisho cha mpiga kura namba';
  return 'NIN namba';
}
