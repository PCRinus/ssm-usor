import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';

import { ssmAnnexData } from '../../tools/annex-samples';
import { knowledgeTestData, knowledgeTestTemplates } from '../../tools/knowledge-test-samples';
import { person, setSamples } from '../../tools/set-samples';
import { renderAnnex } from '../annex';
import { renderDocument } from '../render';
import { convert, converter } from '../test/converter';
import { wordsMissingFromPdf } from '../test/pdf-words';
import { read } from './read';

type Line = { page: number; top: number; left: number; size: number; text: string };

async function linesOf(pdf: Uint8Array) {
  const loading = getDocument({ data: pdf.slice(), useSystemFonts: false });
  const document = await loading.promise;
  const lines: Line[] = [];
  try {
    for (let page = 1; page <= document.numPages; page += 1) {
      const view = await document.getPage(page);
      const height = view.getViewport({ scale: 1 }).height;
      for (const item of (await view.getTextContent()).items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const size = Math.hypot(item.transform[2]!, item.transform[3]!);
        // The top of the line's em box, as pymupdf measured the covers.
        lines.push({
          page,
          top: height - item.transform[5]! - size * 0.905,
          left: item.transform[4]!,
          size,
          text: item.str,
        });
      }
    }
  } finally {
    await loading.destroy();
  }
  return { lines, pages: document.numPages };
}

/** Per page a signed list stands on, the numbers of its body rows there. */
function signedRows(lines: Line[]) {
  const headers = lines.filter((line) => /^Semnătura\b/.test(line.text.trim()));
  return headers.map((header) => {
    const number = lines
      .filter((line) => line.page === header.page && line.text.trim() === 'Nr.')
      .sort((a, b) => Math.abs(a.top - header.top) - Math.abs(b.top - header.top))[0]!;
    const next = headers.find((each) => each.page === header.page && each.top > header.top);
    return {
      page: header.page,
      rows: lines
        .filter(
          (line) =>
            line.page === header.page &&
            /^\d+\.$/.test(line.text.trim()) &&
            Math.abs(line.left - number.left) < 12 &&
            line.top > header.top + 15 &&
            line.top < (next?.top ?? Infinity)
        )
        .sort((a, b) => a.top - b.top)
        .map((line) => Number.parseInt(line.text)),
    };
  });
}

const covers = [
  '1.0_cover_decisions.docx',
  '2.0_cover_general_training_material.docx',
  '3.0_cover_own_instructions.docx',
  '4.0_cover_training_themes.docx',
  '5.0_cover_tests.docx',
  '7.0_cover_event_registers.docx',
  '11.0_cover_employer_briefing.docx',
];
const coverTitleTop = 217.8;
const coverHandoverTop = 470;
const fireDomain = 'ÎN DOMENIUL SITUAȚIILOR DE URGENȚĂ';
const sharedHandoverTops = [coverHandoverTop, coverHandoverTop] as const;
const fireCovers = [
  ['1.0_fire_cover_decisions.docx', ['DECIZIILE INTERNE', fireDomain], [coverHandoverTop, 473.8]],
  [
    '2.0_fire_cover_own_instructions.docx',
    ['INSTRUCȚIUNI PROPRII', fireDomain],
    sharedHandoverTops,
  ],
  [
    '3.0_fire_cover_training_themes.docx',
    [
      'TEMATICA DE INSTRUIRE PENTRU TOATE FAZELE',
      'DE INSTRUIRE ȘI PROGRAMUL DE INSTRUIRE-TESTARE',
      'LA NIVELUL UNITĂȚII',
      fireDomain,
    ],
    [493.95, 526.15],
  ],
  [
    '4.0_fire_cover_tests.docx',
    ['TESTE DE VERIFICARE A CUNOȘTINȚELOR', fireDomain],
    sharedHandoverTops,
  ],
  ['6.0_fire_cover_registers.docx', ['REGISTRELE DE EVIDENȚĂ', fireDomain], sharedHandoverTops],
] as const;
const longName =
  'S.C. ÎNTREPRINDEREA DE CONSTRUCȚII, INSTALAȚII TERMICE, SANITARE ȘI ELECTRICE PENTRU INDUSTRIE ȘI AGRICULTURĂ BANAT-CRIȘANA S.R.L.';
const withClient = (data: Record<string, unknown>, legalName: string) => ({
  ...data,
  client: { ...(data.client as object), legalName },
});

describe.skipIf(!converter)('the converted pages of the occupational safety set', () => {
  it.each(covers)(
    '%s opens its title at 217.8 pt and its hand-over block at 470 pt, on one page even for a long name',
    async (name) => {
      for (const { data } of setSamples) {
        for (const legalName of [undefined, longName]) {
          const merged = legalName ? withClient(data, legalName) : data;
          const { lines, pages } = await linesOf(await convert(renderDocument(read(name), merged)));
          expect(pages).toBe(1);
          const title = lines.find((line) => Math.round(line.size) === 16)!;
          const handover = lines.find((line) => line.text.startsWith('PERSOANE IMPLICATE'))!;
          expect(title.top).toBeCloseTo(coverTitleTop, 0);
          if (!legalName) expect(handover.top).toBeCloseTo(coverHandoverTop, 0);
        }
      }
    },
    120_000
  );

  // A table's row numbers hang their text too, but stand closer to the margin than the first tier.
  const tierStep = 18;
  async function listTiers(docx: Uint8Array) {
    const { lines } = await linesOf(await convert(docx));
    const rows = new Map<string, Line[]>();
    for (const line of lines) {
      const key = `${line.page}:${Math.round(line.top)}`;
      rows.set(key, [...(rows.get(key) ?? []), line]);
    }
    const tiers = new Set<number>();
    for (const row of rows.values()) {
      const [label, text] = row.sort((a, b) => a.left - b.left);
      if (!label || !text || !/^(\d{1,2}\.|[a-z]\)|–)$/.test(label.text.trim())) continue;
      const hang = text.left - label.left;
      if (hang < tierStep - 1 || hang > 24 || label.left < 70.87 + tierStep - 1) continue;
      tiers.add(Math.round(((label.left - 70.87) / tierStep) * 10) / 10);
    }
    return [...tiers].sort((a, b) => a - b);
  }

  it.each([
    ['1.1_decision_training.docx', [1, 2, 3]],
    ['11.1_employer_briefing.docx', [1, 2, 3]],
    ['12_control_regulation.docx', [1, 2]],
  ])(
    '%s steps each list tier 6.35 mm in from the one before, numbers, letters and dashes alike',
    async (name, tiers) => {
      expect(await listTiers(renderDocument(read(name), setSamples[0]!.data))).toEqual(tiers);
    },
    120_000
  );

  it('steps the tiers of an annex as the common part does', async () => {
    const annex = renderAnnex(
      'ssm',
      {
        blocks: [
          {
            kind: 'article',
            paragraphs: [
              'Instruirea cuprinde:',
              '1. Instruirea introductiv-generală:',
              'a) se face pentru:',
              '– lucrătorii nou angajați;',
              '– lucrătorii detașați.',
            ],
          },
        ],
      },
      ssmAnnexData
    );
    expect(await listTiers(annex)).toEqual([1, 2, 3]);
  }, 60_000);

  it('keeps the four registers on four pages for a client name of 130 characters', async () => {
    const { data } = setSamples.at(-1)!;
    const docx = renderDocument(read('7.1_event_registers.docx'), withClient(data, longName));
    expect((await linesOf(await convert(docx))).pages).toBe(4);
  }, 60_000);
});

describe.skipIf(!converter)('the converted fire-safety covers', () => {
  it.each(fireCovers)(
    '%s prints its title lines and hand-over block on one page, even for a long name',
    async (name, titleLines, [sampleTop, stressTop]) => {
      for (const { data } of setSamples) {
        const cases = [
          { merged: data, handoverTop: sampleTop },
          { merged: withClient(data, longName), handoverTop: stressTop },
        ];
        for (const { merged, handoverTop } of cases) {
          const docx = renderDocument(read(`fire/${name}`), merged);
          const pdf = await convert(docx);
          const { lines, pages } = await linesOf(pdf);
          expect(pages).toBe(1);
          const title = lines.filter((line) => Math.round(line.size) === 16);
          expect(title.map(({ text }) => text)).toEqual(titleLines);
          expect(title[0]!.top).toBeCloseTo(coverTitleTop, 0);
          if (name === '2.0_fire_cover_own_instructions.docx') {
            expect(
              lines
                .filter(({ top }) => top < title[0]!.top)
                .slice(-2)
                .map(({ text }) => text)
            ).toEqual([
              'Prezentele instrucțiuni proprii în domeniul situațiilor de urgență sunt obligatorii',
              'și se aplică la toate locurile de muncă.',
            ]);
          }
          if (name === '3.0_fire_cover_training_themes.docx') {
            const closing = lines.findIndex(({ text }) =>
              text.startsWith('Tematica este însoțită')
            );
            const previousLine = lines[closing - 1]!;
            const lineHeight = 11.5;
            expect(lines[closing]!.top - previousLine.top - lineHeight).toBeCloseTo(6, 0);
          }
          expect(lines.find(({ text }) => text === 'pentru')?.top).toBeGreaterThan(
            title.at(-1)!.top
          );
          expect(lines.find(({ text }) => text.startsWith('PERSOANE IMPLICATE'))!.top).toBeCloseTo(
            handoverTop,
            0
          );
          expect(await wordsMissingFromPdf(docx, pdf)).toEqual([]);
        }
      }
    },
    120_000
  );

  it.each([
    ['1.0_fire_cover_decisions.docx', 'seasonsDecision', 7, 25],
    ['6.0_fire_cover_registers.docx', 'installationRegister', 4, 13.5],
  ] as const)(
    '%s closes up numbering and spacing when %s is off',
    async (name, flag, preceding, rowStep) => {
      for (const { data } of setSamples) {
        for (const enabled of [true, false]) {
          const docx = renderDocument(read(`fire/${name}`), { ...data, [flag]: enabled });
          const { lines, pages } = await linesOf(await convert(docx));
          expect(pages).toBe(1);
          expect(lines.find(({ text }) => text.startsWith('PERSOANE IMPLICATE'))!.top).toBeCloseTo(
            coverHandoverTop,
            0
          );
          const numbered = lines.flatMap(({ text, top }) => {
            const number = /^(\d)\.(?: |$)/.exec(text)?.[1];
            return number ? [{ number: Number(number), top }] : [];
          });
          expect(numbered.map(({ number }) => number)).toEqual(
            Array.from({ length: enabled ? 9 : 8 }, (_, index) => index + 1)
          );
          expect(numbered[preceding]!.top - numbered[preceding - 1]!.top).toBeCloseTo(rowStep, 0);
        }
      }
    },
    120_000
  );
});

describe.skipIf(!converter)('the converted fire-safety decisions', () => {
  it('keeps the open-fire citation with its preceding words and Art. 17 with its signature', async () => {
    const { data } = setSamples[1]!;
    const docx = renderDocument(
      read('fire/1.3_fire_decision_open_fire.docx'),
      withClient(data, 'Test SU – Logistic Depo Nord SRL')
    );
    const { lines } = await linesOf(await convert(docx));
    const article = lines.find(({ text }) => text === 'Art. 17.')!;
    const superscript = lines.find(({ text, size }) => text === '16' && size < article.size)!;
    const citation = lines
      .filter(({ page, top }) => page === superscript.page && Math.abs(top - superscript.top) < 0.5)
      .map(({ text }) => text)
      .join(' ');
    expect(citation).toContain('securitate la incendiu (Legea 307/2006');
    expect(lines.find(({ text }) => text === 'semnătura și ștampila')?.page).toBe(article.page);
  }, 60_000);

  it.each(['1.5_fire_decision_technician.docx', '1.6_fire_decision_instructions.docx'])(
    '%s keeps short acknowledgements whole and the last signer with both write-in rows',
    async (name) => {
      for (const count of [0, 1, 3, 9, 26, 60]) {
        const { data } = setSamples[count > 1 ? 1 : 0]!;
        const designated = Array.from({ length: count }, (_, index) =>
          person(`Vasile POPESCU ${index + 1}`, 'Conducător antrepriză construcții-montaj')
        );
        const docx = renderDocument(read(`fire/${name}`), {
          ...data,
          fire: { ...data.fire, designated },
        });
        const pdf = await convert(docx);
        const { lines } = await linesOf(pdf);
        const parts = signedRows(lines);
        expect(parts.flatMap(({ rows }) => rows)).toEqual(
          Array.from({ length: count + 2 }, (_, index) => index + 1)
        );
        const first = parts[0]!;
        for (const lead of ['PROCES-VERBAL DE LUARE DE CUNOȘTINȚĂ', 'Prin semnătura din tabelul']) {
          expect(lines.find(({ text }) => text.startsWith(lead))?.page).toBe(first.page);
        }
        expect(first.rows.length).toBeGreaterThanOrEqual(2);
        expect(parts.at(-1)!.rows.length).toBeGreaterThanOrEqual(count === 0 ? 2 : 3);
        if (count < 4) expect(parts).toHaveLength(1);
        expect(await wordsMissingFromPdf(docx, pdf)).toEqual([]);
      }
    },
    120_000
  );

  it('keeps the end of each workplace annex together through all three signing dates', async () => {
    const { data } = setSamples[1]!;
    const docx = renderDocument(read('fire/1.6_fire_decision_instructions.docx'), data);
    const pdf = await convert(docx);
    const { lines } = await linesOf(pdf);
    const closingPages = lines
      .filter(({ text }) => text === 'XVI. Cadrul tehnic')
      .map(({ page }) => page);
    expect(closingPages).toHaveLength(data.fire.workplaces.length);
    for (const closingPage of closingPages) {
      const closing = lines.filter(({ page }) => page === closingPage);
      for (const start of [
        'Orice persoană electrocutată',
        'XV. Locul de adunare',
        'Locul de adunare a personalului evacuat',
        'Întocmit',
        'Verificat',
        'Aprobat',
        'Data întocmirii',
        'Data verificării',
        'Data aprobării',
      ]) {
        expect(
          closing.some(({ text }) => text.startsWith(start)),
          start
        ).toBe(true);
      }
    }
    expect(await wordsMissingFromPdf(docx, pdf)).toEqual([]);
  }, 60_000);
});

describe.skipIf(!converter)('the converted fire-safety signing blocks', () => {
  it('keeps the means reference and its notes together on the signing page', async () => {
    for (const { data } of setSamples) {
      const docx = renderDocument(read('fire/5.1_fire_means_list.docx'), data);
      const pdf = await convert(docx);
      const { lines, pages } = await linesOf(pdf);
      for (const label of [
        'NUMĂR ORIENTATIV DE STINGĂTOARE',
        '1. Clădiri administrative:',
        '2. Clădiri comerciale:',
        '3. Clădiri de locuit',
        '4. Clădiri civile cu funcțiuni mixte',
        '5. Alte amenajări:',
        '*) Performanța',
        'Notă: Tipul și numărul',
        'semnătura și ștampila',
      ]) {
        expect(lines.find(({ text }) => text.startsWith(label))?.page, label).toBe(pages);
      }
      expect(await wordsMissingFromPdf(docx, pdf)).toEqual([]);
    }
  }, 60_000);

  it('repeats the substance name on the page with its final rubric and signatures', async () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const docx = renderDocument(read('fire/5.3_fire_substances_list.docx'), data);
    const pdf = await convert(docx);
    const { lines, pages } = await linesOf(pdf);
    const last = data.fire.substances.entries.at(-1)!;
    const substance = lines.filter(({ text }) => text.startsWith(`Substanța 2: ${last.name}`));
    expect(substance.map(({ page }) => page)).toEqual([pages - 1, pages]);
    for (const label of ['Modul de manipulare', 'Data:', 'semnătura și ștampila']) {
      expect(
        lines.some(({ page, text }) => page === pages && text.startsWith(label)),
        label
      ).toBe(true);
    }
    expect(await wordsMissingFromPdf(docx, pdf)).toEqual([]);
  }, 60_000);

  it('fits a compact four-row schedule with its signing block', async () => {
    const { data } = setSamples[0]!;
    const schedule = data.fire.schedules[0]!;
    const docx = renderDocument(read('fire/5.4_fire_maintenance_schedules.docx'), {
      ...data,
      fire: { ...data.fire, schedules: [{ ...schedule, rows: schedule.rows.slice(0, 4) }] },
    });
    const pdf = await convert(docx);
    const { lines, pages } = await linesOf(pdf);
    expect(pages).toBe(1);
    expect(lines.filter(({ text }) => text === 'Periodicitatea')).toHaveLength(1);
    expect(lines.filter(({ text }) => text === 'semnătura și ștampila')).toHaveLength(2);
    expect(await wordsMissingFromPdf(docx, pdf)).toEqual([]);
  }, 60_000);

  it('prints the long trainer column and keeps both signing spaces together', async () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const range = '29–31';
    const docx = renderDocument(read('fire/3.2_fire_training_schedule.docx'), {
      ...data,
      fireTrainingSchedule: {
        ...data.fireTrainingSchedule,
        categories: data.fireTrainingSchedule.categories.map((row) => ({ ...row, feb: range })),
      },
    });
    const { lines, pages } = await linesOf(await convert(docx));
    expect(pages).toBe(1);
    const ranges = lines
      .map((_, index) =>
        [1, 2, 3, 4]
          .map((size) => lines.slice(index, index + size))
          .find(
            (parts) =>
              parts
                .map(({ text }) => text)
                .join('')
                .replaceAll('\u2060', '') === range
          )
      )
      .filter((parts) => parts !== undefined);
    expect(ranges).toHaveLength(2);
    for (const parts of ranges) {
      for (const part of parts) expect(part.top).toBeCloseTo(parts[0]!.top);
    }
    expect(lines.some(({ text }) => text.startsWith('Instructajul se consemnează'))).toBe(true);
    expect(lines.some(({ text }) => text.startsWith('Data: '))).toBe(true);
    const lastMonth = lines.find(({ text }) => text === 'XII')!;
    const trainerColumn = lines
      .filter(({ page, left, top }) => page === 1 && left > lastMonth.left && top > lastMonth.top)
      .map(({ text }) => text.trim())
      .join(' ');
    expect(trainerColumn).toContain('conducătorii locurilor de muncă');

    const signatures = lines.filter(({ text }) => ['Întocmit', 'Aprobat'].includes(text.trim()));
    expect(signatures.map(({ text }) => text.trim()).sort()).toEqual(['Aprobat', 'Întocmit']);
    expect(signatures[0]!.page).toBe(signatures[1]!.page);
    expect(signatures[0]!.top).toBeCloseTo(signatures[1]!.top);
    for (const name of [data.fireSafetyTechnician.name, data.client.representativeName]) {
      expect(
        lines.some(
          (line) =>
            line.text.includes(name) &&
            line.page === signatures[0]!.page &&
            line.top > signatures[0]!.top
        )
      ).toBe(true);
    }
  }, 60_000);

  it('keeps the site sheet signatures on the page with the end of the organization table', async () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const docx = renderDocument(read('fire/7.1_fire_site_sheet.docx'), data);
    const { lines, pages } = await linesOf(await convert(docx));
    const lastPage = lines.filter(({ page }) => page === pages);
    expect(lastPage.some(({ text }) => text.includes('Evidența incendiilor'))).toBe(true);
    expect(lastPage.filter(({ text }) => text === 'semnătura și ștampila')).toHaveLength(2);
  }, 60_000);

  it('breaks the site sheet’s slashed rubric after a slash, never inside personalului', async () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const docx = renderDocument(read('fire/7.1_fire_site_sheet.docx'), data);
    const { lines } = await linesOf(await convert(docx));
    const texts = lines.map(({ text }) => text.replaceAll('\u200b', ''));
    expect(texts.some((text) => /(?:^|\/)personalului din/u.test(text))).toBe(true);
    expect(texts.filter((text) => text.startsWith('ului'))).toEqual([]);
  }, 60_000);
});

describe.skipIf(!converter)('the converted fire-safety training plans and tests', () => {
  it('keeps eight teaching rows and their pauses on the introductory continuation', async () => {
    for (const { data } of setSamples) {
      const docx = renderDocument(read('fire/3.1_fire_training_themes.docx'), data);
      const { lines } = await linesOf(await convert(docx));
      const lessonRows = (onPage: number) =>
        lines.filter(({ page, text }) => page === onPage && /^(?:\d+\.|PAUZA)$/.test(text.trim()));
      expect(lessonRows(1).at(-1)?.text.trim()).toBe('10.');
      const continuation = lessonRows(2).map(({ text }) => text.trim());
      expect(continuation).toEqual([
        '11.',
        'PAUZA',
        '12.',
        '13.',
        '14.',
        '15.',
        '16.',
        'PAUZA',
        '17.',
        'PAUZA',
        '18.',
      ]);
      expect(lines.some(({ page, text }) => page === 2 && text === 'TIMP TOTAL DE INSTRUIRE')).toBe(
        true
      );
    }
  }, 60_000);

  it.each(['TASU', 'TPSU'] as const)(
    '%s identifies the examiner copy on every page of that copy',
    async (code) => {
      const { data } = setSamples.find(({ label }) => label === 'long')!;
      const docx = renderDocument(read(knowledgeTestTemplates[code]), {
        ...data,
        ...knowledgeTestData(code, 12),
      });
      const { lines, pages } = await linesOf(await convert(docx));
      const banner = lines.find(({ text }) => text === 'SPECIMEN CU RĂSPUNSURILE CORECTE')!;
      const markers = lines.filter(({ text }) => text === 'Specimen cu răspunsurile corecte');
      expect(banner.page).toBeLessThan(pages);
      expect(markers.map(({ page }) => page)).toEqual(
        Array.from({ length: pages - banner.page + 1 }, (_, index) => banner.page + index)
      );
      expect(markers[0]!.top).toBeLessThan(banner.top);
    },
    60_000
  );
});

describe.skipIf(!converter)('the converted fire-safety forms', () => {
  it('starts the second permit page at measure 7 and keeps the signatures on it', async () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const docx = renderDocument(read('fire/6.2_fire_work_permit.docx'), data);
    const { lines, pages } = await linesOf(await convert(docx));
    expect(pages).toBe(2);
    expect(lines.find(({ text }) => text.startsWith('6. Respectarea'))?.page).toBe(1);
    const continuation = lines.filter(({ page }) => page === 2).sort((a, b) => a.top - b.top);
    expect(continuation[0]!.text).toMatch(/^Permis de lucru cu foc nr\./);
    expect(continuation.some(({ text }) => text.startsWith('7. În zona de lucru'))).toBe(true);
    expect(continuation.some(({ text }) => text.startsWith('Responsabili'))).toBe(true);
  }, 60_000);

  it('centres one-line drill rows vertically and aligns wrapped rows at the top', async () => {
    const { data } = setSamples.find(({ label }) => label === 'short')!;
    const docx = renderDocument(read('fire/6.5_fire_drills.docx'), {
      ...data,
      fireDrills: {
        rows: [
          { workplace: 'Magazin Casa Bună', period: 'Semestrul I' },
          {
            workplace: 'Depozit cu zonă de încărcare și descărcare a mărfii',
            period: 'Semestrul II',
          },
        ],
      },
    });
    const { lines } = await linesOf(await convert(docx));
    const header = lines.find(({ text }) => text === 'Perioada')!;
    const short = lines.find(({ text }) => text === 'Semestrul I')!;
    const wrapped = lines.find(({ text }) => text === 'Semestrul II')!;
    const workplace = lines.find(({ text }) => text.startsWith('Depozit cu zonă'))!;
    expect(short.top - header.top).toBeGreaterThan(25);
    expect(wrapped.top).toBeCloseTo(workplace.top, 0);
  }, 60_000);
});

describe.skipIf(!converter)('the lists the occupational safety set has signed by hand', () => {
  const listOf: Record<string, string> = {
    '1.1_decision_training.docx': 'workplaceManagers',
    '1.2_decision_risk_evaluation_team.docx': 'evaluationTeam',
    '1.3_decision_first_aid.docx': 'firstAiders',
    '1.4_decision_imminent_danger.docx': 'imminentDanger',
    '1.5_decision_workers_representative.docx': 'workersRepresentatives',
  };
  const reviewedName =
    'Test Pachet Revizie Confecții Metalice și Vopsitorie Industrială Ștefănescu-Țăranu S.R.L.';
  const names = [
    person('Ștefănescu-Țăranu Alexandru-Bogdan', 'Șef de echipă'),
    person('Ionescu-Brâncoveanu Mihai-Răzvan', 'Inginer tehnolog'),
    person('Mihai POPESCU', 'Operator montaj linii automate'),
    person('Elena DUMITRU', 'Conducător antrepriză construcții-montaj'),
    person('Ana POP', 'Contabil'),
  ];
  const team = (count: number) =>
    Array.from({ length: count }, (_, index) => {
      const each = names[index % names.length]!;
      return index < names.length ? each : { ...each, name: `${each.name} ${index + 1}` };
    });
  const withTeam = (sample: 'short' | 'long', count: number) => {
    const { data } = setSamples.find(({ label }) => label === sample)!;
    const people = team(count);
    return {
      ...data,
      client:
        sample === 'long'
          ? {
              ...data.client,
              legalName: reviewedName,
              representativeName: 'Gheorghița-Alexandra Țăranu-Ștefănescu',
            }
          : data.client,
      workplaceManagers: people,
      firstAiders: people,
      evaluationTeam: people,
      imminentDanger: people,
      workersRepresentatives: people,
    };
  };

  async function expectNoRowAlone(docx: Uint8Array, rowCount: number) {
    const parts = signedRows((await linesOf(await convert(docx))).lines);
    expect(parts.length).toBeGreaterThan(0);
    for (const [index, { page, rows }] of parts.entries()) {
      expect(rows.length).toBeGreaterThan(0);
      const next = parts[index + 1];
      if (next?.page === page + 1 && next.rows[0] === rows.at(-1)! + 1) {
        expect(rows.length).toBeGreaterThanOrEqual(2);
        expect(next.rows.length).toBeGreaterThanOrEqual(2);
      }
    }
    const lists: number[][] = [];
    for (const { rows } of parts) {
      if (rows[0] === 1) lists.push([...rows]);
      else lists.at(-1)!.push(...rows);
    }
    for (const list of lists)
      expect(list).toEqual(Array.from({ length: rowCount }, (_, index) => index + 1));
    return new Set(parts.map(({ page }) => page)).size;
  }

  it.each(Object.keys(listOf))(
    '%s never leaves one row of the list alone at a page break, for a short and a long client',
    async (name) => {
      for (const { data } of setSamples) {
        const people = (data as Record<string, unknown>)[listOf[name]!] as unknown[];
        await expectNoRowAlone(renderDocument(read(name), data), people.length + 2);
      }
      await expectNoRowAlone(renderDocument(read(name), withTeam('long', 2)), 4);
    },
    120_000
  );

  it.each([
    ['1.1_decision_training.docx', 'short', 8],
    ['1.1_decision_training.docx', 'long', 20],
    ['1.2_decision_risk_evaluation_team.docx', 'short', 12],
    ['1.2_decision_risk_evaluation_team.docx', 'long', 18],
    ['1.2_decision_risk_evaluation_team.docx', 'long', 26],
    ['1.3_decision_first_aid.docx', 'short', 12],
    ['1.4_decision_imminent_danger.docx', 'short', 12],
    ['1.5_decision_workers_representative.docx', 'long', 5],
  ] as const)(
    "%s breaks a %s client's list of %i people with two rows at least on each side",
    async (name, sample, count) => {
      const pages = await expectNoRowAlone(
        renderDocument(read(name), withTeam(sample, count)),
        count + 2
      );
      expect(pages).toBeGreaterThan(1);
    },
    60_000
  );
});
