import { hiringTestRowIds, parseCommuteMeansKey } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { type EmployeeImportClient, toEmployeeProposal } from './employee-import';
import { employeeImportProposalSchema } from './employee-proposal';
import {
  cnps,
  comanFire,
  comanFirePeriodic,
  comanFront,
  comanPeriodic,
  existingPop,
  moraru,
  moraruUpload,
  otherPhoto,
  pagesOf,
  popFront,
  positions,
  rusuFront,
  today,
  tomaFront,
  tomaPeriodic,
  trainedAndTested,
  workplaces,
} from './test/sheets';
import { page, row } from './testing';

const client: EmployeeImportClient = {
  jobPositions: positions,
  workplaces,
  employees: [existingPop],
};

const propose = (overrides: Partial<EmployeeImportClient> = {}) =>
  toEmployeeProposal({
    pages: pagesOf(
      comanFront,
      comanPeriodic,
      comanFire,
      tomaFront,
      tomaPeriodic,
      rusuFront,
      popFront,
      otherPhoto
    ),
    client: { ...client, ...overrides },
    today,
  });

const personNamed = (proposal: ReturnType<typeof propose>, lastName: string) =>
  proposal.people.find((person) => person.fields.lastName.options[0]?.value === lastName)!;

const rowsOf = (proposal: ReturnType<typeof propose>, personId: string) =>
  proposal.pages.filter((page) => page.personId === personId).flatMap((page) => page.rows);

describe('toEmployeeProposal', () => {
  it('groups the pages into people and lists the photograph it could not place', () => {
    const proposal = propose();

    expect(proposal.people.map((person) => person.pageIds)).toEqual([
      ['page-1', 'page-2', 'page-3'],
      ['page-4', 'page-5'],
      ['page-6'],
      ['page-7'],
    ]);
    expect(proposal.pages.map((page) => page.placement)).toEqual([
      'new_person',
      'placed_by_order',
      'name',
      'new_person',
      'near_name',
      'new_person',
      'new_person',
      'unplaced',
    ]);
    expect(proposal.pages[7]).toMatchObject({ personId: null, kind: 'other', rows: [] });
  });

  it('proposes a husband and wife as two people, each with one birth date and one CNP', () => {
    const proposal = toEmployeeProposal({ pages: moraruUpload(), client, today });

    expect(proposal.people).toHaveLength(2);
    const [husband, wife] = proposal.people;
    expect(husband!.fields.birthDate.options.map((option) => option.value)).toEqual(['1958-04-12']);
    expect(husband!.fields.cnp.options.map((option) => option.value)).toEqual([moraru.husbandCnp]);
    expect(wife!.fields.birthDate.options.map((option) => option.value)).toEqual(['1983-09-23']);
    expect(wife!.fields.cnp.options.map((option) => option.value)).toEqual([moraru.wifeCnp]);
    expect(proposal.pages[7]).toMatchObject({
      personId: wife!.id,
      placement: 'placed_by_job_title',
    });
  });

  it('reads the personal fields with the page each comes from', () => {
    const coman = personNamed(propose(), 'Coman');

    expect(coman.fields.cnp.options).toEqual([{ value: cnps.coman, pageIds: ['page-1'] }]);
    expect(coman.fields.lastName.options).toEqual([
      { value: 'Coman', pageIds: ['page-1', 'page-3'] },
    ]);
    expect(coman.fields.bloodGroup.options[0]!.value).toBe('A(II)');
    expect(coman.fields.rhFactor.options[0]!.value).toBe('+');
    expect(coman.fields.hiredAt.options[0]!.value).toBe('2021-01-18');
    expect(coman.existing).toBeNull();
    expect(coman.flags).toEqual([{ code: 'no_contact' }]);
    expect(coman.proposedIncluded).toBe(true);
  });

  it('gives a choice where the pages disagree, the name most pages give first', () => {
    const toma = personNamed(propose(), 'Toma');

    expect(toma.fields.lastName.options.map((option) => option.value)).toEqual(['Toma', 'Tomma']);
    expect(toma.fields.firstName.options).toHaveLength(2);
  });

  it('marks the rows: month only, unsigned, an unusual duration', () => {
    const proposal = propose();
    const rows = rowsOf(proposal, personNamed(proposal, 'Coman').id);
    const periodic = rows.filter((row) => row.domain === 'ssm' && row.phase === 'periodic');

    expect(periodic.map((row) => row.heldOn)).toEqual([
      '2024-07-15',
      '2025-01-01',
      '2025-07-14',
      '2026-07-01',
    ]);
    expect(periodic[0]!.flags).toEqual(['unusual_duration']);
    expect(periodic[1]).toMatchObject({
      material: null,
      trainerJobTitle: null,
      fromThemes: [],
      flags: ['month_only'],
      proposedIncluded: true,
    });
    expect(periodic[2]).toMatchObject({ flags: ['unsigned'], proposedIncluded: false });
    expect(periodic[3]!.flags).toEqual(['month_only']);
  });

  it('fills nothing a row does not write: no trainer, function, material or duration', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        comanFront,
        page({
          pageKind: 'ssm_periodic',
          trainings: [
            row({
              heldOn: '2022-04-11',
              trainerName: null,
              trainerJobTitle: null,
              material: null,
              durationMinutes: null,
            }),
          ],
        })
      ),
      client,
      today,
    });

    expect(proposal.pages[1]!.rows[0]).toMatchObject({
      trainerName: null,
      trainerJobTitle: null,
      material: null,
      durationMinutes: null,
      fromThemes: [],
      flags: [],
    });
  });

  it('keeps a page’s handover with its day, never as a training, and a person’s days once', () => {
    const handover = { date: '03.10.22', text: '03.10.22 Preluare CD Safety Core SRL' };
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        comanFront,
        page({
          pageKind: 'ssm_periodic',
          person: { lastName: 'Coman', firstName: 'Daniela' },
          trainings: [row({ heldOn: '2022-04-11' })],
          handovers: [handover, { date: '2099-01-01', text: 'Preluare' }],
        }),
        page({
          pageKind: 'su_periodic',
          person: { lastName: 'Coman', firstName: 'Daniela' },
          trainings: [row({ domain: 'su', heldOn: '2023-05-10' })],
          handovers: [{ date: '2022-10-03', text: 'Preluare CD Safety Core SRL' }],
        })
      ),
      client,
      today,
    });

    expect(proposal.pages[1]!.handovers).toEqual([
      { date: '2022-10-03', text: '03.10.22 Preluare CD Safety Core SRL' },
      { date: null, text: 'Preluare' },
    ]);
    expect(proposal.pages[1]!.rows).toHaveLength(1);
    expect(proposal.pages[2]!.handovers).toEqual([
      { date: '2022-10-03', text: 'Preluare CD Safety Core SRL' },
    ]);
  });

  it('reads a page and a proposal kept before the handover was asked as having none', () => {
    const withoutHandovers = <T>(value: T): T =>
      JSON.parse(JSON.stringify(value, (key, each) => (key === 'handovers' ? undefined : each)));
    const proposal = toEmployeeProposal({
      pages: pagesOf(withoutHandovers(comanFront)),
      client,
      today,
    });

    expect(proposal.pages[0]!.handovers).toEqual([]);
    expect(
      employeeImportProposalSchema.parse(withoutHandovers(proposal)).pages[0]!.handovers
    ).toEqual([]);
  });

  it('takes a verifier’s signature on a hiring block for the paper hiring test', () => {
    const proposal = propose();
    const rows = rowsOf(proposal, personNamed(proposal, 'Coman').id);
    const ssm = rows.find((row) => row.domain === 'ssm' && row.phase === 'introductory_general')!;
    const su = rows.find((row) => row.domain === 'su' && row.phase === 'workplace')!;

    expect(ssm.test).toEqual({
      test: 'hiring',
      takenOn: '2021-01-18',
      examinerName: 'Mureșan Ioana',
      examinerJobTitle: 'Administrator',
      verified: true,
      inApp: false,
    });
    expect(su.test).toMatchObject({ examinerName: 'Barbu Ionuț', verified: true });
    expect(hiringTestRowIds(rows)).toEqual(new Set([ssm.id, su.id]));
  });

  it('keeps the verifier box on a page it could not place, for the member to move', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_sheet_front',
          trainings: [row({ phase: 'introductory_general', verifierSignature: 'present' })],
        }),
        comanFront
      ),
      client,
      today,
    });

    expect(proposal.pages[0]!.placement).toBe('unplaced');
    expect(proposal.pages[0]!.rows[0]!.test).toMatchObject({ test: 'hiring', verified: true });
  });

  it('keeps a supplementary reason only when it is one of the row’s domain', () => {
    const supplementary = (domain: 'ssm' | 'su') =>
      row({ domain, phase: 'supplementary', supplementaryReason: 'special_works' });
    const proposal = toEmployeeProposal({
      pages: pagesOf(page({ trainings: [supplementary('ssm'), supplementary('su')] }), comanFront),
      client,
      today,
    });
    expect(proposal.pages[0]!.rows.map((each) => each.supplementaryReason)).toEqual([
      'special_works',
      null,
    ]);
  });

  it('puts the admission on the workplace row of its sheet', () => {
    const proposal = propose();
    const rows = rowsOf(proposal, personNamed(proposal, 'Coman').id);

    expect(
      rows.find((row) => row.domain === 'ssm' && row.phase === 'workplace')!.admission
    ).toEqual({
      admittedOn: '2021-01-20',
      admittedByName: 'Mureșan Ioana',
      admittedByJobTitle: 'Administrator',
    });
    expect(rows.find((row) => row.phase === 'introductory_general')!.admission).toBeNull();
  });

  it('turns the fire-safety annual test row into a paper result, not a training', () => {
    const proposal = propose();
    const annual = rowsOf(proposal, personNamed(proposal, 'Coman').id).find((row) => row.testOnly)!;

    expect(annual.test).toEqual({
      test: 'annual',
      takenOn: '2026-03-12',
      examinerName: 'Barbu Ionuț',
      examinerJobTitle: 'Cadru tehnic PSI',
      verified: true,
      inApp: false,
    });
  });

  it('reads a periodic row that also records the annual test as the training and its test', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(comanFront, comanFirePeriodic),
      client,
      today,
    });
    const [periodic] = proposal.pages[1]!.rows;

    expect(periodic).toMatchObject({
      domain: 'su',
      phase: 'periodic',
      heldOn: '2025-06-10',
      durationMinutes: 120,
      testOnly: false,
      flags: [],
      proposedIncluded: true,
    });
    expect(periodic!.test).toEqual({
      test: 'annual',
      takenOn: '2025-06-10',
      examinerName: 'Barbu Ionuț',
      examinerJobTitle: 'Cadru tehnic PSI',
      verified: true,
      inApp: false,
    });
  });

  it('tells a row of the test alone from one that also records a training', () => {
    const rows = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'su_periodic',
          person: { lastName: 'Coman', firstName: 'Daniela' },
          trainings: [
            trainedAndTested({
              heldOn: '2024-06-10',
              material: 'Verificarea anuală a cunoștințelor PSI – admis',
            }),
            trainedAndTested({ heldOn: '2025-06-10', material: null, durationMinutes: null }),
            trainedAndTested({ heldOn: '2026-06-10', material: null }),
            trainedAndTested({ heldOn: '2026-07-10', durationMinutes: null }),
          ],
        })
      ),
      client,
      today,
    }).pages[0]!.rows;

    expect(rows.map((each) => [each.testOnly, each.test?.test])).toEqual([
      [true, 'annual'],
      [true, 'annual'],
      [true, 'annual'],
      [false, 'annual'],
    ]);
  });

  it('takes no annual test from a hiring row whose material says it was tested', () => {
    const [workplace] = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'su_sheet_front',
          person: { lastName: 'Coman', firstName: 'Daniela' },
          trainings: [
            trainedAndTested({
              phase: 'workplace',
              material: 'Instruire la locul de muncă, testare',
            }),
          ],
        })
      ),
      client,
      today,
    }).pages[0]!.rows;

    expect(workplace).toMatchObject({ phase: 'workplace', testOnly: false });
    expect(workplace!.test?.test).toBe('hiring');
  });

  it('keeps a test worded any way as the test alone, and a material that cites what was taught as a training', () => {
    const testAlone = [
      'Testare scrisă',
      'Test final',
      'Verificare lucrători',
      'Testare cunoștințe în domeniul PSI',
      'Testare periodică',
      null,
    ];
    const taught = ['Prezentarea planului de evacuare; testare', 'L 307/2006; Testare'];
    const rows = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'su_periodic',
          person: { lastName: 'Coman', firstName: 'Daniela' },
          trainings: [...testAlone, ...taught].map((material, index) =>
            trainedAndTested({ material, heldOn: `2025-0${index + 1}-10` })
          ),
        })
      ),
      client,
      today,
    }).pages[0]!.rows;

    expect(rows.map((each) => each.testOnly)).toEqual([
      ...testAlone.map(() => true),
      ...taught.map(() => false),
    ]);
  });

  it('marks a later row of the test alone on a day whose training row records it as repeated', () => {
    const rows = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'su_periodic',
          person: { lastName: 'Coman', firstName: 'Daniela' },
          trainings: [trainedAndTested(), trainedAndTested({ material: 'Testare anuală' })],
        })
      ),
      client,
      today,
    }).pages[0]!.rows;

    expect(rows.map((each) => [each.testOnly, each.flags])).toEqual([
      [false, []],
      [true, ['repeated']],
    ]);
  });

  it('takes the hire date from the SSM sheet, never asking it again for the SU sheet’s', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'su_sheet_front',
          person: { lastName: 'Coman', firstName: 'Daniela', cnp: cnps.coman },
          fields: { hiredAt: '17.03.2022' },
        }),
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Coman', firstName: 'Daniela', cnp: cnps.coman },
          fields: { hiredAt: '15.03.2022' },
        })
      ),
      client,
      today,
    });

    expect(proposal.people[0]!.fields.hiredAt.options).toEqual([
      { value: '2022-03-15', pageIds: ['page-2'] },
    ]);
  });

  it('takes the hire date from the SU sheet when no other page gives one', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Coman', firstName: 'Daniela', cnp: cnps.coman },
        }),
        page({
          pageKind: 'su_sheet_front',
          person: { lastName: 'Coman', firstName: 'Daniela', cnp: cnps.coman },
          fields: { hiredAt: '2022-03' },
        })
      ),
      client,
      today,
    });

    expect(proposal.people[0]!.fields.hiredAt.options).toEqual([
      { value: '2022-03-01', pageIds: ['page-2'] },
    ]);
    expect(proposal.people[0]!.flags).toContainEqual({ code: 'month_only', field: 'hiredAt' });
  });

  it('proposes an unverified hiring test unticked', () => {
    const proposal = propose();
    const rows = rowsOf(proposal, personNamed(proposal, 'Toma').id);

    expect(rows.find((row) => row.phase === 'introductory_general')!.test).toMatchObject({
      verified: false,
    });
  });

  it('matches titles to posts by group: near, none, and the existing employee keeps theirs', () => {
    const proposal = propose();

    expect(
      proposal.jobTitles.map(({ title, match, personIds }) => ({ title, match, personIds }))
    ).toEqual([
      { title: 'Patiseră', match: 'near', personIds: [personNamed(proposal, 'Coman').id] },
      { title: 'Vânzătoare', match: 'near', personIds: [personNamed(proposal, 'Toma').id] },
      { title: 'Contabil', match: 'none', personIds: [personNamed(proposal, 'Rusu').id] },
    ]);
    expect(personNamed(proposal, 'Pop').jobTitleId).toBeNull();
    expect(proposal.clientHasPositions).toBe(true);
  });

  it('asks the workplace once per text, never at a client with one', () => {
    const proposal = propose();

    expect(
      proposal.workplaces.map(({ text, match, proposedId }) => ({ text, match, proposedId }))
    ).toEqual([
      { text: 'Sediu', match: 'exact', proposedId: workplaces[0]!.id },
      { text: 'Magazin Centru', match: 'exact', proposedId: workplaces[1]!.id },
      { text: '', match: 'none', proposedId: null },
    ]);
    expect(personNamed(proposal, 'Pop').workplaceId).toBeNull();
    expect(propose({ workplaces: [workplaces[0]!] }).workplaces).toEqual([]);
  });

  it('offers the corrected CNP and proposes a leaver unticked', () => {
    const rusu = personNamed(propose(), 'Rusu');

    expect(rusu.cnpCorrection).toBe(cnps.rusu);
    expect(rusu.flags.map((flag) => flag.code)).toEqual([
      'invalid_cnp',
      'cnp_correction',
      'leaver',
      'no_contact',
    ]);
    expect(rusu.proposedIncluded).toBe(false);
    expect(rusu.fields.bloodGroup.options[0]!.value).toBe('0(I)');
    expect(rusu.fields.rhFactor.options[0]!.value).toBe('-');
  });

  it('writes a post and a workplace in sentence case, a job title from a capital, an acronym kept', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Ionescu', firstName: 'Mihai' },
          fields: {
            jobTitle: 'SUDOR',
            workplace: 'ATELIER, BENEFICIARI',
            qualification: 'lăcătuș',
          },
          admission: { admittedOn: '2026-06-05', admittedByJobTitle: 'conducător loc muncă' },
          trainings: [
            row({ phase: 'introductory_general', heldOn: '2026-06-05', trainerJobTitle: 'SEPP' }),
            row({ phase: 'workplace', heldOn: '2026-06-05', trainerJobTitle: 'șef echipă' }),
          ],
        })
      ),
      client,
      today,
    });
    const [person] = proposal.people;
    const [general, workplace] = proposal.pages[0]!.rows;

    expect(person!.fields.jobTitle.options[0]!.value).toBe('Sudor');
    expect(person!.fields.workplace.options[0]!.value).toBe('Atelier, beneficiari');
    expect(person!.fields.qualification.options[0]!.value).toBe('Lăcătuș');
    expect(proposal.jobTitles.map((group) => group.title)).toEqual(['Sudor']);
    expect(general!.trainerJobTitle).toBe('SEPP');
    expect(workplace).toMatchObject({
      trainerJobTitle: 'Șef echipă',
      admission: { admittedByJobTitle: 'Conducător loc muncă' },
    });
  });

  it('keeps a trade acronym in capitals inside a job title written in capitals', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Ionescu', firstName: 'Mihai' },
          fields: { jobTitle: 'RESPONSABIL RSVTI' },
        })
      ),
      client,
      today,
    });
    expect(proposal.people[0]!.fields.jobTitle.options[0]!.value).toBe('Responsabil RSVTI');
  });

  it('takes one address written in another order for the same, but not another flat', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: {
            homeAddress: 'Loc. Dumbrăvița, jud. Timiș, str. Florilor, nr. 12, bl. 3, ap. 5',
          },
        }),
        page({
          pageKind: 'commute_declaration',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: { homeAddress: 'Str. Florilor, nr. 12, bl. 3, ap. 5, Dumbrăvița, Timis' },
        }),
        page({
          pageKind: 'su_sheet_front',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: { homeAddress: 'Str. Florilor, nr. 12, bl. 5, ap. 3, Dumbrăvița, Timiș' },
        })
      ),
      client,
      today,
    });

    expect(proposal.people[0]!.fields.homeAddress.options).toEqual([
      {
        value: 'Loc. Dumbrăvița, jud. Timiș, str. Florilor, nr. 12, bl. 3, ap. 5',
        pageIds: ['page-1', 'page-2'],
      },
      { value: 'Str. Florilor, nr. 12, bl. 5, ap. 3, Dumbrăvița, Timiș', pageIds: ['page-3'] },
    ]);
  });

  it('takes one address written with and without its county once, the fuller one kept', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'commute_declaration',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: { homeAddress: 'Cluj-Napoca, str. Horea nr. 12' },
        }),
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: { homeAddress: 'Mun. Cluj-Napoca, jud. Cluj, str. Horea, nr. 12' },
        })
      ),
      client,
      today,
    });

    expect(proposal.people[0]!.fields.homeAddress.options).toEqual([
      {
        value: 'Mun. Cluj-Napoca, jud. Cluj, str. Horea, nr. 12',
        pageIds: ['page-2', 'page-1'],
      },
    ]);
  });

  it('proposes a residence a page writes apart from the domicile, never the domicile again', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'commute_declaration',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: {
            homeAddress: 'Mun. Lugoj, jud. Timiș, str. Horea, nr. 12',
            residenceAddress: 'Timișoara, str. Florilor nr. 5',
          },
        }),
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: {
            homeAddress: 'Lugoj, str. Horea nr. 12',
            residenceAddress: 'Str. Horea, nr. 12, Lugoj',
          },
        })
      ),
      client,
      today,
    });

    expect(proposal.people[0]!.fields.residenceAddress.options).toEqual([
      { value: 'Timișoara, str. Florilor nr. 5', pageIds: ['page-1'] },
    ]);
  });

  it('proposes the means of transport of each page as one value, and the app’s beside them', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'commute_declaration',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: {
            commuteRoute: 'Autobuz 33: Piața Unirii - poarta fabricii',
            commuteMeans: ['public_transport', 'on_foot'],
            commuteMeansOther: null,
          },
        }),
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: { commuteMeans: ['on_foot', 'public_transport'] },
        }),
        page({
          pageKind: 'ssm_periodic',
          person: { lastName: 'Marin', firstName: 'Ioana' },
          fields: { commuteMeans: [], commuteMeansOther: 'Motocicletă' },
        })
      ),
      client,
      today,
    });

    const options = proposal.people[0]!.fields.commuteMeans.options;
    expect(options.map((option) => parseCommuteMeansKey(option.value))).toEqual([
      { means: ['on_foot', 'public_transport'], other: null },
      { means: [], other: 'Motocicletă' },
    ]);
    expect(options[0]!.pageIds).toEqual(['page-1', 'page-2']);
  });

  it('reads a page read before the means were asked for as one that names none', () => {
    const old = page({ pageKind: 'commute_declaration', person: { lastName: 'Marin' } });
    const fields = old.fields as Partial<typeof old.fields>;
    delete fields.commuteMeans;
    delete fields.commuteMeansOther;

    const proposal = toEmployeeProposal({ pages: pagesOf(old), client, today });

    expect(proposal.people[0]!.fields.commuteMeans).toEqual({ options: [] });
  });

  it('reads a proposal stored before the residence was read as one without it', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(page({ pageKind: 'ssm_sheet_front', person: { lastName: 'Marin' } })),
      client,
      today,
    });
    const stored = structuredClone(proposal) as unknown as {
      people: { fields: Record<string, unknown> }[];
    };
    delete stored.people[0]!.fields.residenceAddress;

    expect(employeeImportProposalSchema.parse(stored).people[0]!.fields.residenceAddress).toEqual({
      options: [],
    });
  });

  it('groups a name written surname last with the same person, matched once', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_sheet_front',
          person: { lastName: 'Pop', firstName: 'Elena' },
          fields: { birthDate: '1990-07-20' },
        }),
        page({
          pageKind: 'su_sheet_front',
          person: { lastName: 'Elena', firstName: 'Pop' },
          fields: { birthDate: '1990-07-20' },
        })
      ),
      client,
      today,
    });

    expect(proposal.people).toHaveLength(1);
    expect(proposal.people[0]!.existing).toEqual({
      employeeId: existingPop.id,
      matchedBy: 'name_birth_date',
    });
  });

  it('flags a former employee, and a rehire when the sheet’s hire date is after they left', () => {
    const former = { ...existingPop, terminatedAt: '2018-12-31' };
    const propose = (hiredAt: string) =>
      toEmployeeProposal({
        pages: pagesOf(page({ ...popFront, fields: { ...popFront.fields, hiredAt } })),
        client: { ...client, employees: [former] },
        today,
      }).people[0]!;

    expect(propose('2015-04-03').flags).toEqual([
      { code: 'former_employee', detail: '2018-12-31' },
    ]);
    expect(propose('2024-02-01').flags).toEqual([
      { code: 'former_employee', detail: '2018-12-31' },
      { code: 'rehire', field: 'hiredAt', detail: '2018-12-31' },
    ]);
  });

  it('proposes the employee of the same name for a page with no CNP and no birth date', () => {
    const proposal = toEmployeeProposal({
      pages: pagesOf(
        page({
          pageKind: 'ssm_periodic',
          person: { lastName: 'Pop', firstName: 'Elena' },
          trainings: [row({ heldOn: '2026-01-12' })],
        })
      ),
      client,
      today,
    });

    expect(proposal.people[0]!.existing).toEqual({
      employeeId: existingPop.id,
      matchedBy: 'name_only',
    });
  });

  it('completes an existing employee: the app’s values beside the sheet’s, its trainings hidden', () => {
    const proposal = propose();
    const pop = personNamed(proposal, 'Pop');
    const rows = rowsOf(proposal, pop.id);

    expect(pop.existing).toEqual({ employeeId: existingPop.id, matchedBy: 'cnp' });
    expect(pop.fields.homeAddress).toEqual({
      options: [{ value: 'Str. Fabricii nr. 21, Sibiu', pageIds: ['page-7'] }],
      app: 'Str. Viitorului nr. 3, Sibiu',
    });
    expect(pop.fields.bloodGroup.app).toBeNull();
    expect(pop.rowsInApp).toBe(1);
    expect(rows[0]).toMatchObject({ flags: ['in_app'], proposedIncluded: false });
    expect(rows[0]!.test).toMatchObject({ verified: false });
    expect(pop.flags).toEqual([]);
  });
});
