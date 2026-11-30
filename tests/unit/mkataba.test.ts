import { describe, expect, it } from 'vitest';
import {
  amountInSwahiliWords,
  colourSw,
  DEFAULT_OWNER_WITNESSES,
  readAgreementDetails,
  shillings,
  swahiliCadence,
  swahiliClock,
  swahiliDate,
  swahiliTerm,
} from '@/lib/contracts/mkataba';
import { formatNida, guarantorSchema } from '@/lib/riders/guarantor-validation';

describe('Swahili agreement text (D-056)', () => {
  it('writes amounts in Swahili words the way the paper contract does', () => {
    expect(amountInSwahiliWords(10_000)).toBe('Elfu kumi'); // the reference contract
    expect(amountInSwahiliWords(70_000)).toBe('Elfu sabini');
    expect(amountInSwahiliWords(300_000)).toBe('Laki tatu');
    expect(amountInSwahiliWords(15_000)).toBe('Elfu kumi na tano');
    expect(amountInSwahiliWords(1_000)).toBe('Elfu moja');
    expect(amountInSwahiliWords(10_500)).toBe('Elfu kumi na mia tano');
    expect(amountInSwahiliWords(250_000)).toBe('Laki mbili na elfu hamsini');
    expect(amountInSwahiliWords(1_540_000)).toBe('Milioni moja, laki tano na elfu arobaini');
    expect(amountInSwahiliWords(2_000_000)).toBe('Milioni mbili');
    expect(amountInSwahiliWords(125)).toBe('Mia moja na ishirini na tano');
    expect(amountInSwahiliWords(21)).toBe('Ishirini na moja');
    expect(amountInSwahiliWords(0)).toBe('Sifuri');
    expect(shillings(10_000)).toBe('10,000/=');
  });

  it('writes dates as "tarehe 13 mwezi 04 mwaka 2026"', () => {
    expect(swahiliDate('2026-04-13')).toBe('tarehe 13 mwezi 04 mwaka 2026');
    expect(swahiliDate('2027-09-05')).toBe('tarehe 5 mwezi 09 mwaka 2027');
    expect(swahiliDate(null)).toContain('……');
  });

  it('converts the payment deadline to Swahili time', () => {
    expect(swahiliClock('19:30:00')).toBe('saa 1 na nusu usiku'); // the reference contract
    expect(swahiliClock('20:00:00')).toBe('saa 2 usiku');
    expect(swahiliClock('18:00')).toBe('saa 12 jioni');
    expect(swahiliClock('07:15')).toBe('saa 1 na robo asubuhi');
    expect(swahiliClock('13:00')).toBe('saa 7 mchana');
    expect(swahiliClock('19:45')).toBe('saa 2 kasoro robo usiku');
    expect(swahiliClock('23:59')).toBe('saa 5 na dakika 59 usiku');
    expect(swahiliClock('00:00')).toBe('saa 6 usiku');
  });

  it('states the term from the printed dates', () => {
    // Jackson's paper contract: 13/04/2026 → 13/09/2027 "ndani ya miezi 17".
    expect(swahiliTerm('2026-04-13', '2027-09-12')).toBe('miezi 17');
    expect(swahiliTerm('2026-11-01', '2026-11-14')).toBe('wiki 2');
    expect(swahiliTerm('2026-11-01', '2026-11-10')).toBe('siku 10');
    expect(swahiliTerm('2026-07-11', '2027-12-23')).toBe('miezi 17 na siku 13');
    expect(swahiliTerm('2026-01-31', '2026-02-27')).toBe('mwezi 1');
    expect(swahiliTerm(null, '2026-01-01')).toBe('muda wa mkataba');
  });

  it('describes every schedule the system supports', () => {
    expect(swahiliCadence({ scheduleType: 'daily', selectedWeekdays: [], dueDayOfMonth: null })).toEqual({
      every: 'kila siku',
      handIn: 'kila siku',
    });
    expect(swahiliCadence({ scheduleType: 'weekly', selectedWeekdays: [0], dueDayOfMonth: null }).every).toBe(
      'kila wiki (siku ya Jumapili)',
    );
    expect(swahiliCadence({ scheduleType: 'monthly', selectedWeekdays: [], dueDayOfMonth: 1 }).handIn).toBe(
      'kila mwezi tarehe 1',
    );
    expect(swahiliCadence({ scheduleType: 'monthly', selectedWeekdays: [], dueDayOfMonth: 31 }).every).toBe(
      'kila mwezi (siku ya mwisho wa mwezi)',
    );
    expect(
      swahiliCadence({ scheduleType: 'selected_weekdays', selectedWeekdays: [1, 2, 5], dueDayOfMonth: null }).every,
    ).toBe('kila siku ya Jumatatu, Jumanne na Ijumaa');
  });

  it('defaults the owner-side witnesses and keeps what the owner typed', () => {
    const empty = readAgreementDetails(null);
    expect(empty.ownerWitnesses).toEqual(DEFAULT_OWNER_WITNESSES);
    expect(empty.driverWitnesses).toEqual([]);
    expect(empty.condition).toBe('new');

    const saved = readAgreementDetails({
      ownerWitnesses: [{ name: 'A', phone: '1' }],
      driverWitnesses: [{ name: 'GIVEN NYADZI', phone: '0765331180' }, { name: '', phone: '' }],
      condition: 'used',
    });
    expect(saved.ownerWitnesses).toEqual([{ name: 'A', phone: '1' }]);
    expect(saved.driverWitnesses).toEqual([{ name: 'GIVEN NYADZI', phone: '0765331180' }]);
    expect(saved.condition).toBe('used');

    expect(readAgreementDetails('garbage').ownerWitnesses).toEqual(DEFAULT_OWNER_WITNESSES);
  });

  it('prints colours in Swahili', () => {
    expect(colourSw('Black')).toBe('Nyeusi');
    expect(colourSw('nyeusi')).toBe('Nyeusi');
    expect(colourSw(null)).toContain('……');
  });
});

describe('guarantor entry', () => {
  it('accepts a guarantor with a Tanzanian phone and an optional 20-digit NIDA', () => {
    expect(guarantorSchema.safeParse({ fullName: 'JUMA AHAZI BANGE', phone: '0618296002' }).success).toBe(true);
    expect(
      guarantorSchema.safeParse({ fullName: 'JUMA', phone: '+255618296002', nidaNumber: '19930202-59318-00004-24' })
        .success,
    ).toBe(true);
  });

  it('rejects a bad phone, a short name or a malformed NIDA', () => {
    expect(guarantorSchema.safeParse({ fullName: 'J', phone: '0618296002' }).success).toBe(false);
    expect(guarantorSchema.safeParse({ fullName: 'JUMA', phone: '12' }).success).toBe(false);
    expect(guarantorSchema.safeParse({ fullName: 'JUMA', phone: '0618296002', nidaNumber: '1234' }).success).toBe(
      false,
    );
  });

  it('formats a NIDA number the way the card prints it', () => {
    expect(formatNida('19930202593180000424')).toBe('19930202-59318-00004-24');
    expect(formatNida('ABC')).toBe('ABC');
  });
});
