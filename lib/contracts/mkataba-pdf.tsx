import 'server-only';

import { Document, Page, Text, View, Image, StyleSheet, Font, renderToBuffer } from '@react-pdf/renderer';
import {
  AGREEMENT_COMPANY,
  amountInSwahiliWords,
  colourSw,
  identityLabelSw,
  shillings,
  swahiliCadence,
  swahiliClock,
  swahiliDate,
  swahiliTerm,
  type Witness,
} from './mkataba';
import type { MkatabaData } from './mkataba-queries';

/*
 * The Swahili agreement, laid out as the client's own paper contract
 * (09. MKATABA-JACKSON FESTO MAGOHA.pdf): four pages — A. the handover,
 * B. the guarantor and (i) the rules, C. terms + the driver's confirmation,
 * D. witnesses + E. legal verification. The fixed wording is the client's,
 * with spelling slips corrected; every fact comes from the system. Signatures,
 * dates of signing and the company stamp are left blank to be completed by
 * hand. Generated per request, never stored.
 */

// react-pdf hyphenates long words by default, which split "JACK-SON" across
// two lines on the first render. Names and identity numbers on a legal
// document must never break, so words wrap whole. (Process-wide in
// react-pdf; no other document here wants hyphenation either.)
Font.registerHyphenationCallback((word) => [word]);

const INK = '#111111';
const BLANK = '……………………………………';
const LONG_BLANK = '…………………………………………………………………………………………';

const s = StyleSheet.create({
  page: { paddingTop: 56, paddingBottom: 56, paddingHorizontal: 64, fontSize: 11, lineHeight: 1.6, color: INK, fontFamily: 'Helvetica' },
  ref: { position: 'absolute', top: 24, right: 40, fontSize: 7.5, color: '#666666' },
  title: { fontSize: 12.5, fontFamily: 'Helvetica-Bold', textAlign: 'center', textDecoration: 'underline', marginBottom: 2 },
  heading: { fontFamily: 'Helvetica-Bold', marginTop: 10, marginBottom: 4 },
  para: { marginBottom: 6 },
  indent: { marginLeft: 22 },
  bold: { fontFamily: 'Helvetica-Bold' },
  item: { marginBottom: 3 },
  idImage: { width: 330, maxHeight: 220, objectFit: 'contain', marginTop: 8, alignSelf: 'center' },
  idNote: { marginTop: 8, fontSize: 9, color: '#555555', textAlign: 'center' },
  table: { borderWidth: 0.75, borderColor: INK, marginTop: 6, marginBottom: 10 },
  tr: { flexDirection: 'row', borderTopWidth: 0.75, borderTopColor: INK, minHeight: 24 },
  trFirst: { flexDirection: 'row', minHeight: 24 },
  td: { paddingHorizontal: 5, paddingVertical: 4, borderLeftWidth: 0.75, borderLeftColor: INK },
  tdFirst: { paddingHorizontal: 5, paddingVertical: 4 },
  caption: { textAlign: 'center', fontFamily: 'Helvetica-Bold', paddingVertical: 3 },
  signLine: { marginTop: 10 },
});

/*
 * The GEAFA watermark (client request 2026-12-02): the company name, small and
 * many times over, across the whole background of every page — so a page torn
 * out of the agreement still says whose it is — without making a single word of
 * the contract harder to read.
 *
 * - Very light grey at low opacity, so text stays black-on-white legible and a
 *   photocopy does not turn it into a grey wash.
 * - Drawn FIRST on each page, so everything else (text, tables, the ID card
 *   image) paints over it.
 * - `fixed`, so a page that wraps onto a second sheet carries it too.
 * - Every mark is placed with top/left offsets: react-pdf 4.5.1 drew nothing
 *   for a bottom-anchored absolute element (see the requisition PDF footer), but
 *   top/left placement is what the contract-number label above already uses.
 * - The marks are a staggered grid (alternate rows shifted half a step), the
 *   usual security-paper pattern; the slant keeps them from lining up with the
 *   text baselines.
 */
const WATERMARK_TEXT = 'GEAFA';
const A4 = { width: 595.28, height: 841.89 };
const WM_STEP_X = 104;
const WM_STEP_Y = 62;
const WATERMARK_MARKS: { top: number; left: number }[] = (() => {
  const marks: { top: number; left: number }[] = [];
  for (let row = 0, y = -10; y < A4.height; row++, y += WM_STEP_Y) {
    const offset = row % 2 === 0 ? -20 : WM_STEP_X / 2 - 20;
    for (let x = offset; x < A4.width; x += WM_STEP_X) marks.push({ top: y, left: x });
  }
  return marks;
})();
const wm = StyleSheet.create({
  mark: {
    position: 'absolute',
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 1.5,
    color: '#9AA39C',
    opacity: 0.16,
    transform: 'rotate(-28deg)',
  },
});

function Watermark() {
  return (
    <>
      {WATERMARK_MARKS.map((m, i) => (
        <Text key={i} fixed style={[wm.mark, { top: m.top, left: m.left }]}>
          {WATERMARK_TEXT}
        </Text>
      ))}
    </>
  );
}

function Row({ cells, widths, first, bold }: { cells: string[]; widths: number[]; first?: boolean; bold?: boolean }) {
  return (
    <View style={first ? s.trFirst : s.tr} wrap={false}>
      {cells.map((c, i) => (
        <Text key={i} style={[i === 0 ? s.tdFirst : s.td, { flex: widths[i] }, bold ? s.bold : {}]}>
          {c}
        </Text>
      ))}
    </View>
  );
}

function WitnessTable({ caption, witnesses }: { caption: string; witnesses: Witness[] }) {
  const rows = witnesses.length > 0 ? witnesses : [{ name: '', phone: '' }, { name: '', phone: '' }];
  const widths = [0.7, 3, 2, 1.6, 1.6];
  return (
    <View style={s.table}>
      <Text style={s.caption}>{caption}</Text>
      <Row cells={['S/No', 'JINA', 'SIMU', 'TAREHE', 'SAHIHI']} widths={widths} bold />
      {rows.map((w, i) => (
        <Row key={i} cells={[String(i + 1), w.name.toUpperCase(), w.phone, '', '']} widths={widths} />
      ))}
    </View>
  );
}

export async function renderMkatabaPdf(d: MkatabaData): Promise<Buffer> {
  const company = AGREEMENT_COMPANY;
  const cadence = swahiliCadence({
    scheduleType: d.scheduleType,
    selectedWeekdays: d.selectedWeekdays,
    dueDayOfMonth: d.dueDayOfMonth,
  });
  const clock = swahiliClock(d.paymentDeadlineTime);
  const m = d.motorcycle;
  const makeModel = m
    ? `${(m.make ?? '').toUpperCase()}${m.model ? ` (${m.model.toUpperCase()})` : ''}`.trim() || BLANK
    : BLANK;
  const condition =
    d.details.condition === 'new' ? 'ikiwa mpya na nzima, haina tatizo lolote' : 'ikiwa nzima, haina tatizo lolote';
  const ending = d.ownershipTransfers
    ? 'ambapo pikipiki itakuwa ni mali yangu.'
    : `na baada ya hapo nitairudisha pikipiki kwa ${company.shortName}.`;
  const guarantors = d.guarantors.length > 0 ? d.guarantors : [null];

  const doc = (
    <Document title={`Mkataba ${d.contractNumber} — ${d.rider.name}`} author={company.name}>
      {/* ---- A. the handover ---------------------------------------------- */}
      <Page size="A4" style={s.page}>
        <Watermark />
        <Text style={s.ref} fixed>
          Mkataba Na. {d.contractNumber}
        </Text>
        <Text style={s.title}>MKATABA WA KUKABIDHIANA PIKIPIKI KWA AJILI YA</Text>
        <Text style={[s.title, { marginBottom: 12 }]}>KUFANYIA BIASHARA.</Text>

        <Text style={[s.para, s.indent]}>
          <Text style={s.bold}>A. </Text>
          Mkataba huu unafanyika baina ya {company.shortName} ambaye ni mkazi wa {company.residence}{' '}
          ni mmiliki wa pikipiki na Ndugu <Text style={s.bold}>{d.rider.name}</Text> ambaye ni dereva.
        </Text>

        <Text style={s.para}>
          Mimi <Text style={s.bold}>{d.rider.name}</Text> nimekabidhiwa pikipiki aina{' '}
          <Text style={s.bold}>{makeModel}</Text> yenye namba ya usajili{' '}
          <Text style={s.bold}>{m?.registration ?? BLANK}</Text>
        </Text>
        <Text style={s.item}>
          Chasis namba: <Text style={s.bold}>{m?.chassisNumber ?? BLANK}</Text>
        </Text>
        <Text style={s.item}>
          Engine namba: <Text style={s.bold}>{m?.engineNumber ?? BLANK}</Text>
        </Text>
        <Text style={[s.item, { marginBottom: 8 }]}>
          Rangi: <Text style={s.bold}>{colourSw(m?.colour)}</Text>
        </Text>

        <Text style={s.para}>
          Nimekabidhiwa <Text style={s.bold}>{swahiliDate(d.handoverDate)}</Text> {condition}.
        </Text>

        <Text style={s.para}>
          Nitaitumia kwa biashara na ninaahidi kuleta kiasi cha{' '}
          <Text style={s.bold}>
            Tsh {shillings(d.installmentAmount)} ({amountInSwahiliWords(d.installmentAmount)})
          </Text>{' '}
          {cadence.every} mpaka nitakapokamilisha mkataba wangu{' '}
          <Text style={s.bold}>{swahiliDate(d.endDate)}</Text>, ndani ya{' '}
          {swahiliTerm(d.startDate, d.endDate)}, {ending}
        </Text>

        <Text style={s.signLine}>
          Saini {BLANK}  Simu namba <Text style={s.bold}>{d.rider.phone ?? BLANK}</Text>
        </Text>
        <Text style={s.item}>
          {identityLabelSw(d.rider.identityType)} <Text style={s.bold}>{d.rider.identityNumber ?? LONG_BLANK}</Text>
        </Text>

        {d.idCard.image ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image is a PDF primitive; it has no alt attribute
          <Image style={s.idImage} src={d.idCard.image} />
        ) : d.idCard.onFile ? (
          <Text style={s.idNote}>(Nakala ya kitambulisho imehifadhiwa kwenye mfumo.)</Text>
        ) : null}
      </Page>

      {/* ---- B. guarantor + (i) rules ------------------------------------- */}
      <Page size="A4" style={s.page}>
        <Watermark />
        <Text style={s.ref} fixed>
          Mkataba Na. {d.contractNumber}
        </Text>
        <Text style={[s.heading, s.indent]}>B.  UTHIBITISHO WA MDHAMINI.</Text>
        {guarantors.map((g, i) => (
          <View key={i} style={{ marginBottom: 10 }} wrap={false}>
            <Text style={s.para}>
              Mimi <Text style={s.bold}>{g?.name ?? BLANK}</Text> Mkazi wa{' '}
              <Text style={s.bold}>{g?.residence?.toUpperCase() ?? BLANK}</Text>, nimesoma na kuutambua mkataba
              huu wa makabidhiano ya pikipiki na ninakubali kumdhamini ndugu{' '}
              <Text style={s.bold}>{d.rider.name}</Text> ambaye ni {g?.relationship ?? BLANK} kwangu, na
              kumsaidia kulinda makubaliano haya.
            </Text>
            <Text style={s.item}>
              Saini {BLANK}  Simu namba <Text style={s.bold}>{g?.phone ?? BLANK}</Text>
            </Text>
            <Text style={s.item}>
              NIN namba <Text style={s.bold}>{g?.nidaNumber ?? LONG_BLANK}</Text>
            </Text>
          </View>
        ))}

        <Text style={s.heading}>(i). VITU VYA KANUNI ZA KUZINGATIA.</Text>
        <Text style={s.item}>1. Kumiliki leseni yangu binafsi siku zote za kazi.</Text>
        <Text style={s.item}>2. Umakini katika uendeshaji wangu.</Text>
        <Text style={s.item}>
          3. Kutogawa pikipiki kwa mtu yeyote bila taarifa kwa boss/Mwakilishi wa {company.name}.
        </Text>
        <Text style={s.item}>
          4. Kukabidhi mahesabu {cadence.handIn} ifikapo {clock}.
        </Text>
        <Text style={s.item}>
          5. Matunzo ya chombo pamoja na kumwaga oil ni juu yangu, yatakayofanyika kufuata maelekezo ya kitabu
          cha pikipiki.
        </Text>
        <Text style={s.item}>
          6. Kuitunza pikipiki katika hali ya usafi. Hakuna kutoboa exhaust wala maboresho yasiyo ya msingi
          katika pikipiki.
        </Text>
        <Text style={s.item}>
          7. Kutunza risiti za malipo na kusaini fomu ya mahesabu kila mwisho wa mwezi, kutopitiliza siku ya
          kuleta mahesabu ya wiki/siku.
        </Text>
      </Page>

      {/* ---- C. terms, driver's confirmation ------------------------------ */}
      <Page size="A4" style={s.page}>
        <Watermark />
        <Text style={s.ref} fixed>
          Mkataba Na. {d.contractNumber}
        </Text>
        <Text style={s.heading}>C (ii). KANUNI NA MASHARTI KWA MADEREVA</Text>
        <Text style={s.item}>1. Dereva anatakiwa kutumia pikipiki kwa shughuli halali za biashara pekee.</Text>
        <Text style={s.item}>
          2. Pikipiki ni mali ya {company.name} hadi malipo yote yatakapokamilika.
        </Text>
        <Text style={s.item}>
          3. Dereva anatakiwa kuwa mwaminifu na kufanya kazi kwa bidii, bila kutumia pikipiki vibaya.
        </Text>
        <Text style={s.item}>4. Lazima kuvaa helmet na kuhakikisha abiria naye anavaa helmet.</Text>
        <Text style={s.item}>5. Kufanya ukaguzi wa mafuta, breki, na taa kila siku kabla ya kazi.</Text>
        <Text style={s.item}>6. Kutoa heshima kwa wateja, kuwa na lugha nzuri na nidhamu kazini.</Text>
        <Text style={s.item}>7. Kutoa taarifa kwa uongozi endapo kutatokea ajali au hitilafu yoyote.</Text>
        <Text style={s.item}>8. Kutoendesha pikipiki akiwa amelewa au akiwa amechoka sana.</Text>
        <Text style={s.item}>9. Malipo ya makubaliano lazima yafanywe kwa wakati ulioainishwa.</Text>
        <Text style={s.item}>
          10. Ukiukaji wa kanuni unaweza kusababisha kusimamishwa au kuvunjiwa mkataba.
        </Text>

        <Text style={s.heading}>C (iii). UTHIBITISHO WA DEREVA.</Text>
        <Text style={s.para}>
          Mimi niliyesaini hapa chini, ninathibitisha kuwa nimeelewa na kukubali kufuata kanuni na masharti ya
          uendeshaji wa pikipiki chini ya {company.name}.
        </Text>
        <View style={s.table}>
          <Row first cells={['Jina Kamili la Dereva', d.rider.name]} widths={[1, 1]} />
          <Row cells={['Namba ya Kitambulisho (NIDA / Leseni)', d.rider.identityNumber ?? '']} widths={[1, 1]} />
          <Row cells={['Sahihi ya Dereva', '']} widths={[1, 1]} />
          <Row cells={['Tarehe', '']} widths={[1, 1]} />
          <Row cells={['Sahihi ya Meneja / Mwakilishi wa Kampuni', '']} widths={[1, 1]} />
        </View>

        <Text style={[s.heading, s.indent]}>C.  KUTOZINGATIA KANUNI ZILIZOTAJWA JUU, MKATABA UTASITISHWA.</Text>
        <Text style={s.para}>
          NB. Nitakaporudisha/sitisha mkataba wa pikipiki kwa {company.name}, nitarudisha na vifaa vyote
          nilivyokabidhiwa, ikiwa ni pamoja na helmet 2, pikipiki ikiwa safi na koti.
        </Text>
      </Page>

      {/* ---- D. witnesses, E. verification -------------------------------- */}
      <Page size="A4" style={s.page}>
        <Watermark />
        <Text style={s.ref} fixed>
          Mkataba Na. {d.contractNumber}
        </Text>
        <Text style={[s.heading, s.indent]}>D.  MASHAHIDI WA MKATABA</Text>
        <WitnessTable caption="MMILIKI" witnesses={d.details.ownerWitnesses} />
        <Text style={s.item}>Mwakilishi wa kampuni ({company.name})</Text>
        <Text style={s.item}>Jina: {company.representative}</Text>
        <Text style={s.item}>Cheo: {company.representativeTitle}</Text>
        <Text style={[s.item, { marginBottom: 10 }]}>
          Saini: {BLANK}          Muhuri wa kampuni:
        </Text>
        <WitnessTable caption="DEREVA" witnesses={d.details.driverWitnesses} />

        <Text style={[s.heading, s.indent]}>E.  UTHIBITISHO WA SERIKALI/MWANASHERIA</Text>
        <Text style={s.signLine}>Cheo cha anayethibitisha {LONG_BLANK}</Text>
        <Text style={s.signLine}>Jina {LONG_BLANK}</Text>
        <Text style={s.signLine}>Saini {LONG_BLANK}</Text>
        <Text style={s.signLine}>Muhuri na Tarehe {LONG_BLANK}</Text>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}
