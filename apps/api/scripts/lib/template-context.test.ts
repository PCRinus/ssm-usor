import { readFileSync } from 'node:fs';

import {
  documentSetTypeKeys,
  documentTypeKeys,
  fireDecisionNumber,
  fireSafetyDocumentNumbers,
  fireSafetyDocumentTypeKeys,
  fireSafetyMissingDocumentData,
  isDatedDocumentType,
  occupationalSafetyDocumentNumbers,
  trainingSheetTypeKeys,
} from '@ssm-usor/contracts';
import {
  documentText,
  fiamTypeKeys,
  projectReadData,
  renderAnnex,
  renderDocument,
  renderTemplate,
  signingTypeKeys,
  type TemplateSet,
  testSheetTypeKey,
  workAccidentTypeKeys,
} from '@ssm-usor/document-engine';
import { dutiesAcknowledgementTypeKey } from '@ssm-usor/document-engine/ssm-duties';
import {
  belongsToSet,
  manifestEntries,
  templatesUrl,
} from '@ssm-usor/document-engine/template-store';
import { workerRiskFactorSheetTypeKey } from '@ssm-usor/document-engine/worker-risk-factor-sheets';
import { describe, expect, it } from 'vitest';

import type { Json } from '../../src/database';
import { ApiError } from '../../src/lib/errors';
import { merge } from '../../src/lib/templates';
import {
  buildDocumentContext,
  buildPartialDocumentContext,
  documentData,
  type DocumentFacts,
  documentGapConcerns,
  documentGapRefuses,
  missingDocumentData,
} from '../../src/modules/documents/context';
import { facts, workshopId } from '../../src/modules/documents/context.fixture';
import {
  buildFireSafetyContext,
  buildPartialFireSafetyContext,
  type FireSafetyContext,
  fireSafetyDocumentData,
  fireSafetyGapConcerns,
  fireSafetyGapRefuses,
  missingFireSafetyData,
} from '../../src/modules/documents/fire-safety';
import { snapshotPaths } from '../../src/modules/documents/gaps';
import { annexesData } from '../../src/modules/documents/snapshot';

const fireData = (context: Partial<FireSafetyContext>, typeKey: string) =>
  fireSafetyDocumentData(context, typeKey, fireDecisionNumber(typeKey, facts.firstDecisionNumber));
const decidedContext = (source: DocumentFacts) => ({
  ...buildFireSafetyContext(source),
  decisionNumber: facts.firstDecisionNumber,
});

// Lives with the scripts because it reads the repository's files, which the Worker's own
// code cannot: the templates, merged with the context the API builds.

const entries = manifestEntries();
// The individual training sheets (ADR 021) and the documents of an accident case (ADR 050) are
// registered with the set's templates and never merged with a client's context.
const setTemplates = (set: TemplateSet) => ({
  templates: entries.filter((entry) => entry.set === set && belongsToSet(entry)),
});
const manifest = setTemplates('ssm');

const refusedFor = (merging: () => unknown) => {
  try {
    merging();
    return [];
  } catch (error) {
    if (error instanceof ApiError && error.reason === 'missing_document_data') {
      return error.missing;
    }
    throw error;
  }
};

describe('the per-employee templates', () => {
  const perEmployee = entries.filter((entry) => entry.perEmployee).map((entry) => entry.typeKey);

  it("are the two individual training sheets, the signing agreement, the test sheet, the acknowledgement of duties and the worker's risk-factor sheet", () => {
    expect(perEmployee).toEqual([
      trainingSheetTypeKeys.ssm,
      signingTypeKeys.agreement,
      testSheetTypeKey,
      dutiesAcknowledgementTypeKey,
      workerRiskFactorSheetTypeKey,
      trainingSheetTypeKeys.su,
    ]);
  });

  it('are never part of a set', () => {
    const inSets = new Set<string>(Object.values(documentSetTypeKeys).flat());
    expect(perEmployee.filter((typeKey) => inSets.has(typeKey))).toEqual([]);
  });
});

describe('the documents of an accident case', () => {
  const perCase = entries.filter((entry) => entry.perCase).map((entry) => entry.typeKey);

  it("are the engine's case templates, never part of a set", () => {
    expect(perCase).toEqual([
      ...Object.values(workAccidentTypeKeys),
      ...Object.values(fiamTypeKeys),
    ]);
    const inSets = new Set<string>(Object.values(documentSetTypeKeys).flat());
    expect(perCase.filter((typeKey) => inSets.has(typeKey))).toEqual([]);
  });
});

describe('the built-in templates', () => {
  it('are the document types of the contracts, in the same order', () => {
    expect(manifest.templates.map((entry) => entry.typeKey)).toEqual([...documentTypeKeys]);
  });

  it('are numbered as the contracts number them', () => {
    expect(
      Object.fromEntries(manifest.templates.map((entry) => [entry.typeKey, entry.number]))
    ).toEqual(occupationalSafetyDocumentNumbers);
  });

  const reversed: typeof facts = {
    ...facts,
    branding: false,
    workplaces: [],
    client: { ...facts.client, administrativeTrainingIntervalMonths: null },
    jobPositions: facts.jobPositions
      .filter((position) => position.staffCategory === 'execution')
      .map((position) => ({
        ...position,
        workZone: position.workZone ? null : 'Atelier',
        needsProtectiveEquipment: false,
        equipment: [],
        needsInstructions: true,
        instructions: [],
      })),
    riskEvaluations: facts.riskEvaluations.map((evaluation) => ({
      ...evaluation,
      factors: evaluation.factors.map((factor) => ({
        ...factor,
        gravityClass: 1,
        probabilityClass: 1,
        measures: [],
      })),
    })),
    currentEmployeeCount: 12,
    riskZones: { state: 'none', zones: [] },
    responsiblePersons: [
      ...facts.responsiblePersons,
      {
        employeeId: null,
        fullName: 'Mihai POPESCU',
        jobTitle: 'Sudor',
        roles: ['workers_representative', 'imminent_danger'],
        currentEmployee: true,
        workplaceId: null,
      },
    ],
  };

  // The engine throws on a placeholder without a value, and on a section name the data does
  // not have, so this proves the context covers everything the templates ask for.
  it.each(
    manifest.templates.flatMap((entry) => [
      [entry.typeKey, 'the fixture', entry.file, facts] as const,
      [
        entry.typeKey,
        'every condition reversed',
        entry.file,
        // Without a workplace there is no document 14 to render.
        entry.typeKey === 'risk_factor_sheets'
          ? { ...reversed, workplaces: facts.workplaces }
          : reversed,
      ] as const,
    ])
  )(
    '%s renders from %s with nothing missing',
    (typeKey, _, file, variant) => {
      const context = buildDocumentContext(variant);
      const output = renderDocument(
        readFileSync(new URL(file, templatesUrl)),
        documentData(context, typeKey as (typeof documentTypeKeys)[number])
      );
      const text = documentText(output);
      expect(text).not.toContain('{{');
      expect(text).toContain('PIPETECH');
      expect(text.includes('Document generat cu SSM Ușor')).toBe(variant.branding);
    },
    30_000
  );
});

describe('a document generated again while the set lacks data', () => {
  const withGaps: [string, DocumentFacts][] = [
    [
      'what the clients of the first bulk regeneration lacked',
      {
        ...facts,
        client: { ...facts.client, trainingDayTo: null },
        responsiblePersons: facts.responsiblePersons.map((person) => ({
          ...person,
          roles: person.roles.filter((role) => role !== 'workplace_manager'),
        })),
        jobPositions: facts.jobPositions.map((position) => ({
          ...position,
          needsProtectiveEquipment: null,
          needsInstructions: null,
        })),
        riskEvaluations: facts.riskEvaluations.map((evaluation) => ({
          ...evaluation,
          factors: evaluation.kind === 'other' ? evaluation.factors : [],
        })),
      },
    ],
    [
      'everything about the provider, the client and its people',
      {
        ...facts,
        organization: {
          ...facts.organization,
          legalName: null,
          representativeName: null,
          representativeRole: null,
        },
        specialist: null,
        client: { ...facts.client, representativeName: null, representativeRole: null },
        responsiblePersons: [],
        currentEmployeeCount: 12,
        ownInstructions: null,
      },
    ],
    [
      'a position',
      {
        ...facts,
        jobPositions: [],
        riskEvaluations: facts.riskEvaluations.filter(
          (evaluation) => evaluation.kind !== 'job_position'
        ),
      },
    ],
    [
      'the sensitive groups, neither evaluated nor declared absent',
      {
        ...facts,
        client: { ...facts.client, sensitiveGroupsState: 'undecided' },
        riskEvaluations: facts.riskEvaluations.filter(
          (evaluation) => evaluation.kind !== 'sensitive_groups'
        ),
      },
    ],
    [
      "the workers' representatives",
      {
        ...facts,
        currentEmployeeCount: 60,
        responsiblePersons: [
          ...facts.responsiblePersons,
          {
            employeeId: null,
            fullName: 'Florin Cristian TALOȘ',
            jobTitle: 'Administrator',
            roles: ['workers_representative'],
            currentEmployee: true,
            workplaceId: null,
          },
        ],
      },
    ],
    [
      'measures and their plan',
      {
        ...facts,
        riskEvaluations: facts.riskEvaluations.map((evaluation) => ({
          ...evaluation,
          factors: evaluation.factors.map((factor) =>
            evaluation.kind === 'sensitive_groups'
              ? { ...factor, gravityClass: 7, probabilityClass: 6, measures: [] }
              : { ...factor, deadline: null }
          ),
        })),
      },
    ],
    [
      'the risk zones, neither listed nor declared absent',
      { ...facts, riskZones: { state: 'undecided', zones: [] } },
    ],
    [
      'the measures of a zone whose factors were deleted',
      {
        ...facts,
        riskZones: {
          state: 'listed',
          zones: [{ ...facts.riskZones.zones[0]!, measures: null, factors: [] }],
        },
      },
    ],
    [
      'the answers behind the risk-factor sheets',
      { ...facts, riskSheets: { answers: {}, workplacesOf: {}, workplaces: {} } },
    ],
  ];

  it('covers every gap of the occupational safety set', () => {
    const gaps = new Set(
      withGaps.flatMap(([, variant]) =>
        manifest.templates.flatMap((entry) => missingDocumentData(variant, entry.typeKey))
      )
    );
    expect([...gaps].sort()).toEqual(
      [
        'provider.legalName',
        'provider.representativeName',
        'provider.representativeRole',
        'specialist.name',
        'specialist.professionalTitle',
        'client.representativeName',
        'client.representativeRole',
        'client.trainingSchedule',
        'responsible.workplace_manager',
        'responsible.first_aid',
        'responsible.risk_evaluation_team',
        'responsible.imminent_danger',
        'responsible.workers_representative',
        'responsible.workers_representatives_count',
        'responsible.workers_representative_is_legal_representative',
        'positions.any',
        'positions.equipment',
        'positions.instructions',
        'positions.risk_evaluation',
        'risk_evaluations.sensitive_groups',
        'risk_evaluations.measures',
        'risk_evaluations.plan',
        'documents.own_instructions',
        'risk_zones.decided',
        'risk_zones.measures',
        'risk_factor_sheets.positions',
        'risk_factor_sheets.workplaces',
      ].sort()
    );
  });

  // The paths a template printed from the whole context are what its projected snapshot keeps, so
  // a refusal here is also what marks its draft as changed.
  const printedPaths = new Map<string, string[]>();
  const printedBy = (typeKey: string, template: Buffer) => {
    const known = printedPaths.get(typeKey);
    if (known) return known;
    const data = documentData(buildDocumentContext(facts), typeKey);
    const { reads } = renderTemplate(template, data);
    const paths = snapshotPaths(projectReadData(data, reads));
    printedPaths.set(typeKey, paths);
    return paths;
  };
  it.each(
    manifest.templates.flatMap((entry) =>
      withGaps.map(([label, variant]) => [entry.typeKey, label, entry.file, variant] as const)
    )
  )(
    '%s is refused for exactly the gaps it prints, lacking %s',
    (typeKey, _, file, variant) => {
      const template = readFileSync(new URL(file, templatesUrl));
      const paths = printedBy(typeKey, template);
      const missing = missingDocumentData(variant, typeKey);
      expect(
        refusedFor(() =>
          merge(
            template,
            documentData(buildPartialDocumentContext(variant, typeKey), typeKey),
            typeKey,
            {
              printedGaps: (absentPaths) =>
                missing.filter((code) => documentGapRefuses(code, absentPaths, variant)),
            }
          )
        )
      ).toEqual(missing.filter((code) => documentGapConcerns(code, paths, variant)));
    },
    30_000
  );

  it('leaves the cover of the decisions to be generated again', () => {
    const [, lacking] = withGaps[0]!;
    const entry = manifest.templates.find((template) => template.typeKey === 'cover_decisions')!;
    const text = documentText(
      merge(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildPartialDocumentContext(lacking, 'cover_decisions'), 'cover_decisions'),
        'cover_decisions'
      ).bytes
    );
    expect(text).toContain('PIPETECH');
    expect(text).toContain('S.C. SERVICIU EXTERN DEMO S.R.L.');
  }, 30_000);
});

describe('the training themes', () => {
  it('print a block per position, with its trainer, its modules and a row per session', () => {
    const entry = manifest.templates.find((template) => template.typeKey === 'training_themes')!;
    const text = documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(facts), 'training_themes')
      )
    );
    expect(text).toContain(
      'Florin Cristian TALOȘ și Ioana PETRE – conducătorii locurilor\u00a0de\u00a0muncă'
    );
    expect(text).toContain('S.C. SERVICIU EXTERN DEMO S.R.L. – Dan MARIN');
    expect(text).toContain(
      'I.P.S.S.M. Art.\u00a01\u00a0–\u00a0290; I.P.S.S.M. Activități de birou, Art.\u00a01\u00a0–\u00a012; I.P.S.S.M. Sudură oxiacetilenică, Art.\u00a01\u00a0–\u00a031;'
    );
    expect(text).toContain('I.P.S.S.M. Activități de birou; I.P.S.S.M. Sudură oxiacetilenică');
    expect(text).not.toMatch(/Testare\.$/m);
    expect(text).toContain('I.P.S.S.M. Art.\u00a0236\u00a0–\u00a0290;');
  }, 30_000);
});

describe('the record of risk zones', () => {
  const entry = manifest.templates.find((template) => template.typeKey === 'risk_zones_record')!;
  const textFor = (variant: DocumentFacts) =>
    documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(variant), 'risk_zones_record')
      )
    );

  it('prints a row per zone, with its place, risks and measures, and what art. 106 asks', () => {
    const text = textFor(facts);
    expect(text).toContain('Temei legal: art. 13 lit. k) din Legea 319/2006');
    expect(text).toContain('Tabloul electric general');
    expect(text).toContain('Sediu social');
    expect(text).toContain('parter, camera tehnică de lângă intrare');
    expect(text).toContain('echipament (nivel de risc 4)');
    expect(text).toContain('Depozitul de substanțe de curățenie');
    expect(text).toContain('Aerisirea zilnică a încăperii.');
    expect(text).toContain('se aduc la cunoștința tuturor lucrătorilor');
    expect(text).not.toContain('nu au fost identificate zone');
  }, 30_000);

  it('says in one sentence that the client has none', () => {
    const text = textFor({ ...facts, riskZones: { state: 'none', zones: [] } });
    expect(text).toContain(
      'În urma evaluării riscurilor nu au fost identificate zone cu risc ridicat și specific.'
    );
    expect(text).not.toContain('Nr. crt.');
    expect(text).not.toContain('se aduc la cunoștința tuturor lucrătorilor');
  }, 30_000);
});

describe('the SSM duties of the posts', () => {
  const entry = manifest.templates.find((template) => template.typeKey === 'ssm_duties')!;
  const textFor = (variant: DocumentFacts) =>
    documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(variant), 'ssm_duties')
      )
    );

  it('prints an annex per post, with its own duties and the roles its employees hold', () => {
    const text = textFor(facts);
    expect(text).toContain('Anexa 1 – Contabil');
    expect(text).toContain('ANEXA 2 LA FIȘA POSTULUI: Sudor');
    expect(text).toContain('Anexa 2. I.P.S.S.M. Sudură oxiacetilenică;');
    expect(text).toContain('Tabloul electric general (Sediu social');
    expect(text).toContain('care pentru acest post se face la 2 luni');
    expect(text).toContain('Conducător al locului de muncă: Ioana PETRE');
    expect(text).toContain('conform deciziei nr. 8 SSM din 19.01.2026: Ioana PETRE');
    expect(text).not.toContain('Reprezentant al lucrătorilor');
    expect(text.match(/Lucrător desemnat să aplice măsurile de prim ajutor/g)).toHaveLength(1);
  }, 30_000);

  it('prints an annex for a post without employees, with no role block', () => {
    const [accountant, welder] = facts.jobPositions;
    const text = textFor({
      ...facts,
      jobPositions: [accountant!, { ...welder!, currentEmployees: [], currentEmployeeCount: 0 }],
    });
    expect(text).toContain('ANEXA 2 LA FIȘA POSTULUI: Sudor');
    expect(text).not.toContain('Atribuțiile rolurilor');
  }, 30_000);
});

const annexBody = {
  blocks: [
    { kind: 'heading' as const, text: 'Înainte de începerea lucrului' },
    { kind: 'article' as const, paragraphs: ['Se verifică locul de muncă.'] },
  ],
};

describe('the annexes', () => {
  it('merge from what the own instructions snapshot, one per annexed module', () => {
    const entry = manifest.templates.find((template) => template.typeKey === 'own_instructions')!;
    const { snapshot } = merge(
      readFileSync(new URL(entry.file, templatesUrl)),
      documentData(buildDocumentContext(facts), 'own_instructions'),
      'own_instructions'
    );
    const pages = annexesData(snapshot as Json).map(({ data }) =>
      documentText(renderAnnex('ssm', annexBody, data))
    );
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('ANEXA 1');
    expect(pages[0]).toContain('I.P.S.S.M. Activități de birou');
    expect(pages[1]).toContain('I.P.S.S.M. Sudură oxiacetilenică');
    for (const text of pages) {
      expect(text).not.toContain('{{');
      expect(text).toContain('PIPETECH');
      expect(text).toMatch(/versiunea din \d{2}\.\d{2}\.\d{4}/);
    }
  }, 30_000);

  it('merge from what the fire-safety own instructions snapshot, its modules only', () => {
    const { snapshot } = merge(
      readFileSync(new URL('fire/2.1_fire_own_instructions.docx', templatesUrl)),
      { ...buildFireSafetyContext(facts) },
      'fire_own_instructions'
    );
    const pages = annexesData(snapshot as Json).map(({ data }) =>
      documentText(renderAnnex('su', annexBody, data))
    );
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain('ANEXA 1');
    expect(pages[0]).toContain('la Instrucțiunile proprii în domeniul situațiilor de urgență');
    expect(pages[0]).toContain('I.P.S.U. Lucrul cu foc deschis');
    expect(pages[0]).toContain('versiunea din 11.10.2026');
    expect(pages[0]).not.toContain('{{');
  }, 30_000);
});

describe('the risk assessment and the prevention plan', () => {
  const render = (typeKey: string, variant: DocumentFacts) => {
    const entry = manifest.templates.find((template) => template.typeKey === typeKey)!;
    return documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(variant), typeKey)
      )
    );
  };
  const declaration =
    'S.C. PIPETECH S.R.L. declară că nu are lucrători din grupurile sensibile la riscuri specifice (femei gravide, lăuze sau care alăptează, tineri, persoane cu dizabilități), astfel că';
  const declared: DocumentFacts = {
    ...facts,
    client: { ...facts.client, sensitiveGroupsState: 'none' },
    riskEvaluations: facts.riskEvaluations.filter(
      (evaluation) => evaluation.kind !== 'sensitive_groups'
    ),
  };

  it.each(['risk_assessment', 'prevention_plan'])(
    '%s prints the declaration of a client without workers from the sensitive groups, and nothing of it otherwise',
    (typeKey) => {
      const text = render(typeKey, declared);
      expect(text).toContain(declaration);
      expect(text).not.toMatch(/GRUPURI SENSIBILE|Grupuri sensibile la riscuri specifice \(/);
      const evaluated = render(typeKey, facts);
      expect(evaluated).not.toContain('declară că nu are lucrători');
      expect(evaluated).toMatch(/GRUPURI SENSIBILE LA RISCURI SPECIFICE/i);
    },
    30_000
  );
});

describe('the decisions', () => {
  const render = (typeKey: string) => {
    const entry = manifest.templates.find((template) => template.typeKey === typeKey)!;
    return documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(facts), typeKey)
      )
    );
  };
  const managers =
    'Florin Cristian TALOȘ, având funcția de Administrator, și Ioana PETRE, având funcția de Șef de echipă';

  it('name every workplace manager once as those who train the execution staff', () => {
    const text = render('decision_training');
    expect(text).toContain(
      `Personalul de conducere al locurilor de muncă – ${managers} – va efectua instruirea la locul de muncă și instruirea periodică pentru personalul de execuție din cadrul S.C. PIPETECH S.R.L.`
    );
    expect(text).toContain('durata instruirii periodice va fi de 2\u00a0ore;');
  }, 30_000);

  it('let the workplace managers take on the imminent danger duties when they are the ones designated', () => {
    const text = render('decision_imminent_danger');
    expect(text).toContain(
      `conducerea locurilor de muncă din cadrul S.C. PIPETECH S.R.L. – ${managers} – își asumă, în calitate de personal desemnat, următoarele atribuții:`
    );
    expect(text).not.toContain('desemnează pe');
  }, 30_000);
});

describe('decision 1.4', () => {
  const person = (
    fullName: string,
    jobTitle: string,
    roles: (typeof facts)['responsiblePersons'][number]['roles']
  ) => ({ employeeId: null, fullName, jobTitle, roles, currentEmployee: true, workplaceId: null });
  const roza = 'Roza URSU, având funcția de Director general';
  const ion = 'Ion MARIN, având funcția de Șef atelier';
  const article2 = (...responsiblePersons: (typeof facts)['responsiblePersons']) =>
    renderWith('decision_imminent_danger', {
      ...facts,
      responsiblePersons: [
        ...responsiblePersons,
        person('Dan RUS', 'Magaziner', ['first_aid', 'risk_evaluation_team']),
      ],
    });
  const lead = 'conducerea locurilor de muncă din cadrul S.C. PIPETECH S.R.L. – ';

  it.each([
    [
      'the one manager designated',
      [person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger'])],
      `${lead}${roza} – își asumă, în calitate de personal desemnat, următoarele atribuții:`,
    ],
    [
      'two managers who are the two designated',
      [
        person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
        person('Ion MARIN', 'Șef atelier', ['workplace_manager', 'imminent_danger']),
      ],
      `${lead}${roza}, și ${ion} – își asumă, în calitate de personal desemnat, următoarele atribuții:`,
    ],
    [
      'a manager designated beside someone else',
      [
        person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
        person('Ion MARIN', 'Șef atelier', ['imminent_danger']),
      ],
      `${lead}${roza} – își asumă rolul de personal desemnat și desemnează pe ${ion}, cu următoarele atribuții:`,
    ],
    [
      'a manager designated beside two others',
      [
        person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
        person('Ion MARIN', 'Șef atelier', ['imminent_danger']),
        person('Ana POP', 'Contabil', ['imminent_danger']),
      ],
      `${lead}${roza} – își asumă rolul de personal desemnat și desemnează pe ${ion}, și Ana POP, având funcția de Contabil, cu următoarele atribuții:`,
    ],
    [
      'a manager who designates someone else',
      [
        person('Roza URSU', 'Director general', ['workplace_manager']),
        person('Ion MARIN', 'Șef atelier', ['imminent_danger']),
      ],
      `${lead}${roza} – desemnează pe ${ion}, cu următoarele atribuții:`,
    ],
    [
      'two managers who designate someone else',
      [
        person('Roza URSU', 'Director general', ['workplace_manager']),
        person('Ion MARIN', 'Șef atelier', ['workplace_manager']),
        person('Ana POP', 'Contabil', ['imminent_danger']),
      ],
      `${lead}${roza}, și ${ion} – desemnează pe Ana POP, având funcția de Contabil, cu următoarele atribuții:`,
    ],
    [
      'a manager designated beside someone else while another manager is not',
      [
        person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
        person('Ion MARIN', 'Șef atelier', ['workplace_manager']),
        person('Ana POP', 'Contabil', ['imminent_danger']),
      ],
      `${lead}${roza}, și ${ion} – desemnează pe Ana POP, având funcția de Contabil, alături de Roza URSU, care își asumă rolul de personal desemnat, cu următoarele atribuții:`,
    ],
    [
      'two managers designated beside two others while a third manager is not',
      [
        person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
        person('Ion MARIN', 'Șef atelier', ['workplace_manager', 'imminent_danger']),
        person('Dan POP', 'Șef sală', ['workplace_manager']),
        person('Ana POP', 'Contabil', ['imminent_danger']),
        person('Eva DAN', 'Casier', ['imminent_danger']),
      ],
      `${lead}${roza}, ${ion}, și Dan POP, având funcția de Șef sală – desemnează pe Ana POP, având funcția de Contabil, și Eva DAN, având funcția de Casier, alături de Roza URSU și Ion MARIN, care își asumă rolul de personal desemnat, cu următoarele atribuții:`,
    ],
    [
      'a manager designated while another manager is not, and nobody else',
      [
        person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
        person('Ion MARIN', 'Șef atelier', ['workplace_manager']),
      ],
      `${lead}${roza}, și ${ion} – stabilește ca Roza URSU să își asume, în calitate de personal desemnat, următoarele atribuții:`,
    ],
  ])(
    'words Art. 2 for %s',
    (_, responsiblePersons, sentence) => {
      const text = article2(...responsiblePersons);
      expect(text.replace(/\s+/g, ' ')).toContain(sentence);
      expect(text).toContain('Personalul desemnat va primi');
    },
    30_000
  );

  it('lists everyone designated in the record, the managers among them', () => {
    const text = article2(
      person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
      person('Ion MARIN', 'Șef atelier', ['imminent_danger'])
    );
    const record = text.slice(text.indexOf('PROCES-VERBAL'));
    expect(record).toContain('Roza URSU');
    expect(record).toContain('Ion MARIN');
  }, 30_000);

  it('lists only the people designated in the record when a manager is not', () => {
    const text = article2(
      person('Roza URSU', 'Director general', ['workplace_manager', 'imminent_danger']),
      person('Ion MARIN', 'Șef atelier', ['workplace_manager']),
      person('Ana POP', 'Contabil', ['imminent_danger'])
    );
    const record = text.slice(text.indexOf('PROCES-VERBAL'));
    expect(record).toContain('Roza URSU');
    expect(record).toContain('Ana POP');
    expect(record).not.toContain('Ion MARIN');
  }, 30_000);
});

const renderWith = (typeKey: (typeof documentTypeKeys)[number], variant: typeof facts) => {
  const entry = manifest.templates.find((template) => template.typeKey === typeKey)!;
  return documentText(
    renderDocument(
      readFileSync(new URL(entry.file, templatesUrl)),
      documentData(buildDocumentContext(variant), typeKey)
    )
  );
};

describe('the employer briefing', () => {
  it.each([
    [60, '1 oră'],
    [90, '1 oră și 30 de minute'],
  ])(
    'prints the periodic training duration of %i minutes as decision 1.1 does',
    (minutes, duration) => {
      const variant = { ...facts, client: { ...facts.client, periodicTrainingMinutes: minutes } };
      expect(renderWith('employer_briefing', variant)).toContain(
        `Instruirea periodică durează ${duration} și are periodicitatea stabilită prin programul de instruire-testare și prin instrucțiunile proprii ale unității.`
      );
      expect(renderWith('decision_training', variant)).toContain(
        `durata instruirii periodice va fi de ${duration};`
      );
    },
    30_000
  );
});

describe('the protective equipment list', () => {
  const handover =
    'Observații: La predarea echipamentului individual de protecție se va completa procesul-verbal de predare-primire.';

  it('prints a section per equipped position, and names the others after them', () => {
    const text = renderWith('protective_equipment_list', facts);
    expect(text).toContain('Necesarul de E.I.P. pe posturi de lucru');
    expect(text).not.toContain('de mai sus');
    expect(text).toMatch(
      /\nPentru postul de lucru Contabil nu este necesară dotarea cu echipament individual de protecție\.\nObservații:/
    );
    expect(text.indexOf('Pentru postul de lucru Contabil')).toBeGreaterThan(
      text.lastIndexOf('Sortiment E.I.P. necesar de acordat')
    );
    expect(text).toContain(handover);
  }, 30_000);

  it('names every position where none is equipped, with no note on handing equipment over', () => {
    const text = renderWith('protective_equipment_list', {
      ...facts,
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        needsProtectiveEquipment: false,
        equipment: [],
      })),
    });
    expect(text).not.toContain('Necesarul de E.I.P. pe posturi de lucru');
    expect(text).toMatch(
      /dispozițiile din prezenta hotărâre\.\nPentru posturile de lucru Contabil și Sudor nu este necesară dotarea cu echipament individual de protecție\./
    );
    expect(text.match(/nu este necesară dotarea/g)).toHaveLength(1);
    expect(text).not.toContain('Observații:');
  }, 30_000);
});

describe('the employer briefing', () => {
  it('names decision 1.5 as how the representatives are designated, when the pack has it', () => {
    const without = renderWith('employer_briefing', facts);
    expect(without).toContain(
      'Numărul de reprezentanți ai lucrătorilor cu răspunderi specifice în domeniul securității și sănătății în muncă pentru S.C. PIPETECH S.R.L. nu este stabilit, deoarece unitatea are sub 10 lucrători (H.G. 1425/2006 – art. 53 alin. (2)).'
    );
    expect(without).not.toContain('sunt desemnați prin decizia internă');

    const withDecision = renderWith('employer_briefing', {
      ...facts,
      workersRepresentativeDecisionGenerated: true,
    });
    expect(withDecision).toContain(
      'Reprezentanții lucrătorilor cu răspunderi specifice în domeniul securității și sănătății în muncă pentru S.C. PIPETECH S.R.L. sunt desemnați prin decizia internă privind reprezentanții lucrătorilor.'
    );
    expect(withDecision).not.toContain('nu este stabilit, deoarece');
  }, 30_000);

  it('says when the committee is needed, without deciding it for the client', () => {
    const text = renderWith('employer_briefing', facts);
    expect(text).toContain(
      'Comitetul de securitate și sănătate în muncă se constituie în unitățile care au cel puțin 50 de lucrători, precum și în cazul activităților care se desfășoară temporar, cu o durată mai mare de 3 luni.'
    );
    expect(text).not.toContain('NU este necesar să se constituie un Comitet');
  }, 30_000);
});

describe('the general training material', () => {
  it("prints the evaluations' unacceptable factors as the unit's own risks", () => {
    const entry = manifest.templates.find(
      (template) => template.typeKey === 'general_training_material'
    )!;
    const text = documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(facts), 'general_training_material')
      )
    );
    expect(text).not.toContain('DE COMPLETAT');
    expect(text).toContain(
      'Electrocutare prin atingere indirectă, la defectarea împământării unui echipament.'
    );
    expect(text).toContain('– Măsurarea anuală a rezistenței prizei de pământ (buletin PRAM).');
    expect(text).not.toContain('nu a identificat în unitate factori de risc');
  }, 30_000);

  it('says so, instead of a table with only its head, where nothing is unacceptable', () => {
    const entry = manifest.templates.find(
      (template) => template.typeKey === 'general_training_material'
    )!;
    const acceptable = {
      ...facts,
      riskEvaluations: facts.riskEvaluations.map((evaluation) => ({
        ...evaluation,
        factors: evaluation.factors.map((factor) => ({
          ...factor,
          gravityClass: 1,
          probabilityClass: 1,
        })),
      })),
    };
    const text = documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(buildDocumentContext(acceptable), 'general_training_material')
      )
    );
    expect(text).toContain(
      'Evaluarea riscurilor nu a identificat în unitate factori de risc în domeniul inacceptabil'
    );
    expect(text).not.toContain('Riscul existent / Forma de manifestare a factorului de risc');
  }, 30_000);
});

describe('the prevention plan', () => {
  it('prints a table per evaluation with a row per factor that has measures, or says there are none', () => {
    const entry = manifest.templates.find((template) => template.typeKey === 'prevention_plan')!;
    const variant = {
      ...facts,
      riskEvaluations: [
        ...facts.riskEvaluations,
        {
          id: 'e0e0e0e0-0000-4000-8000-000000000009',
          kind: 'other' as const,
          jobPositionId: null,
          name: 'Vizitatori',
          meansOfProduction: null,
          workEnvironment: null,
          exposure: '1 h / zi',
          workTask: 'Așteptare în spațiul de primire.',
          exposedPersons: 'Variabil',
          factors: [
            {
              component: 'work_environment' as const,
              group: 'Factori de risc fizic',
              description: 'Cădere la același nivel pe pardoseala umedă.',
              gravityClass: 2,
              probabilityClass: 2,
              measures: [],
              actions: null,
              deadline: null,
              responsiblePerson: null,
              observations: null,
            },
          ],
        },
      ],
    };
    const context = buildDocumentContext(variant);
    const text = documentText(
      renderDocument(
        readFileSync(new URL(entry.file, templatesUrl)),
        documentData(context, 'prevention_plan')
      )
    );
    for (const evaluation of context.riskAssessment.evaluations) {
      expect(text).toContain(
        evaluation.workZone
          ? `${evaluation.title} – locul de muncă: ${evaluation.workZone}`
          : evaluation.title
      );
      for (const row of evaluation.plan) {
        expect(text).toContain(`${row.code}. ${row.description}`);
        expect(text).toContain(row.responsiblePerson);
      }
    }
    expect(text.match(/Riscuri evaluate/g)).toHaveLength(3);
    expect(text).toContain(
      'Nu au fost stabilite măsuri de prevenire și protecție: niciun factor de risc evaluat nu depășește nivelul de risc\u00a03.'
    );
  }, 30_000);
});

describe('the risk assessment', () => {
  const render = (variant: typeof facts) => {
    const entry = manifest.templates.find((template) => template.typeKey === 'risk_assessment')!;
    const context = buildDocumentContext(variant);
    return {
      context,
      text: documentText(
        renderDocument(
          readFileSync(new URL(entry.file, templatesUrl)),
          documentData(context, 'risk_assessment')
        )
      ),
    };
  };

  it("prints the unit, a subchapter per evaluation with its sheet and measures, and the unit's level", () => {
    const { context, text } = render(facts);
    expect(text).toContain(
      'Activitatea principală (clasa CAEN): 2562 – Fabricarea articolelor de feronerie'
    );
    expect(text).toContain(
      'Sediu social și puncte de lucru:\n– Sediu social: București, Sector 1, Calea Victoriei 122A\n– Punct de lucru „Atelier Ghiroda”: Ghiroda, județul Timiș, Str. Industriilor 4'
    );
    for (const evaluation of context.riskAssessment.evaluations) {
      expect(text).toContain(
        `Subcapitolul V.${evaluation.roman}. Evaluarea riscurilor de accidentare și îmbolnăvire profesională pentru ${evaluation.subject}`
      );
      expect(text).toContain(`este egal cu ${evaluation.globalLevel}, ${evaluation.verdict}.`);
      for (const row of evaluation.sheet) expect(text).toContain(`${row.code}. ${row.description}`);
    }
    expect(text).toContain(`Nrg = ${context.riskAssessment.globalLevel}`);
    expect(text).toContain(
      'pentru 2 posturi de lucru și grupurile sensibile la riscuri specifice din cadrul S.C. PIPETECH S.R.L.'
    );
    expect(text).toContain(
      'Conducerea locurilor de muncă: Florin Cristian TALOȘ, Administrator; Ioana PETRE, Șef de echipă'
    );
    for (const evaluation of context.riskAssessment.evaluations) {
      for (const row of evaluation.plan) {
        expect(text).toContain(
          `${row.code}. ${row.description}\n${row.level}\n${row.measures.split('\n')[0]}`
        );
      }
    }
    expect(text).not.toContain('Niciunul dintre factorii de risc identificați nu depășește');
  }, 30_000);

  it("says so where an evaluation has nothing unacceptable, and names the workers' representatives", () => {
    const { text } = render({
      ...facts,
      responsiblePersons: [
        ...facts.responsiblePersons,
        {
          employeeId: null,
          fullName: 'Mihai POPESCU',
          jobTitle: 'Sudor',
          roles: ['workers_representative'],
          currentEmployee: true,
          workplaceId: null,
        },
      ],
      riskEvaluations: [
        ...facts.riskEvaluations,
        {
          id: 'e0e0e0e0-0000-4000-8000-000000000009',
          kind: 'other',
          jobPositionId: null,
          name: 'Vizitatori',
          meansOfProduction: null,
          workEnvironment: 'Spațiul de primire a clienților.',
          exposure: '1 h / zi',
          workTask: 'Așteptare în spațiul de primire.',
          exposedPersons: 'Variabil',
          factors: [
            {
              component: 'work_environment',
              group: 'Factori de risc fizic',
              description: 'Cădere la același nivel pe pardoseala umedă.',
              gravityClass: 2,
              probabilityClass: 2,
              measures: [],
              actions: null,
              deadline: null,
              responsiblePerson: null,
              observations: null,
            },
          ],
        },
      ],
    });
    expect(text).toContain('profesională pentru vizitatori');
    expect(text).toContain(
      'Nu au fost stabilite măsuri de prevenire: niciun factor de risc identificat nu depășește nivelul de risc\u00a03.'
    );
    expect(text).toContain('Nu au fost identificați factori de risc proprii executantului.');
    expect(text).toContain(
      'Reprezentant al lucrătorilor cu răspunderi specifice în domeniul securității și sănătății lucrătorilor: Mihai POPESCU, Sudor.'
    );
  }, 30_000);
});

describe('the fire-safety templates', () => {
  const fireUrl = new URL('fire/', templatesUrl);
  const fireManifest = setTemplates('fire');

  it('are the fire-safety document types of the contracts, in the same order', () => {
    expect(fireManifest.templates.map((entry) => entry.typeKey)).toEqual([
      ...fireSafetyDocumentTypeKeys,
    ]);
  });

  it('are numbered as the contracts number them', () => {
    expect(
      Object.fromEntries(fireManifest.templates.map((entry) => [entry.typeKey, entry.number]))
    ).toEqual(fireSafetyDocumentNumbers);
  });

  // Nothing optional: no authorization, no smoking place, no contractor, no specific measures, no
  // installation, no other equipment, and every responsible person tied to the workshop, so the
  // office has no manager of its own.
  const fewest: DocumentFacts = {
    ...facts,
    branding: false,
    organization: { ...facts.organization, fireSafetyAuthorization: null, phone: null },
    client: {
      ...facts.client,
      tradeRegisterNumber: null,
      countyCode: null,
      locality: null,
      addressLine: null,
      contactName: null,
      contactPhone: null,
      contactEmail: null,
    },
    workplaces: facts.workplaces.map((workplace) => ({ ...workplace, specificMeasures: null })),
    responsiblePersons: facts.responsiblePersons.map((person) => ({
      ...person,
      workplaceId: workshopId,
    })),
    fireSafety: {
      card: {
        ...facts.fireSafety.card!,
        smokingPlace: null,
        wasteContractor: null,
        wasteCollectors: null,
        hasThirdParties: false,
      },
      equipment: facts.fireSafety.equipment.filter((unit) => unit.kind === 'extinguisher'),
      installations: [],
      maintenanceItems: [],
      buildings: [],
      generatedFromTenEmployees: [],
      documents: [],
      periodRecords: { 20262: { trainings: [], passes: [] } },
      substances: { state: 'none', entries: [] },
    },
  };

  const datedFor = (typeKey: string, variant: DocumentFacts): DocumentFacts => ({
    ...variant,
    period: isDatedDocumentType(typeKey) ? 20262 : null,
  });

  it.each(
    fireManifest.templates.flatMap((entry) => [
      [entry.typeKey, 'the fixture', entry.file, facts] as const,
      [entry.typeKey, 'the fewest facts', entry.file, fewest] as const,
    ])
  )(
    '%s renders from %s with nothing missing',
    (typeKey, _, file, variant) => {
      const data = fireData(buildFireSafetyContext(datedFor(typeKey, variant)), typeKey);
      const text = documentText(renderDocument(readFileSync(new URL(file, fireUrl)), data));
      expect(text).not.toContain('{{');
      expect(text).toContain('PIPETECH');
      expect(text.includes('Document generat cu SSM Ușor')).toBe(variant.branding);
    },
    30_000
  );

  it('print only names the fire-safety context holds, so no other set can change a draft', () => {
    for (const entry of fireManifest.templates) {
      const data = fireData(buildFireSafetyContext(datedFor(entry.typeKey, facts)), entry.typeKey);
      const names = Object.keys(data);
      const { snapshot } = merge(readFileSync(new URL(entry.file, fireUrl)), data, entry.typeKey);
      expect(names).toEqual(expect.arrayContaining(Object.keys(snapshot as object)));
    }
  }, 30_000);

  it('number the decisions by their places in the binder, from the first number', () => {
    const numbers: Record<string, string> = {
      fire_decision_organization: '5 SU',
      fire_decision_training: '6 SU',
      fire_decision_open_fire: '7 SU',
      fire_decision_smoking: '8 SU',
      fire_decision_technician: '9 SU',
      fire_decision_instructions: '10 SU',
      fire_decision_waste: '11 SU',
      fire_decision_seasons: '12 SU',
      fire_decision_control: '13 SU',
    };
    for (const [typeKey, number] of Object.entries(numbers)) {
      const entry = fireManifest.templates.find((each) => each.typeKey === typeKey)!;
      const text = documentText(
        renderDocument(
          readFileSync(new URL(entry.file, fireUrl)),
          fireData(buildFireSafetyContext(facts), typeKey)
        )
      );
      expect(text).toContain(`Nr. ${number} din 19.01.2026`);
    }
  });

  it('list decisions 8 and 9, and cite decision 9, only from ten employees, and the installation register from ten or with installations', () => {
    const file = (typeKey: string) =>
      readFileSync(
        new URL(fireManifest.templates.find((each) => each.typeKey === typeKey)!.file, fireUrl)
      );
    const printed = (
      currentEmployeeCount: number,
      installations: DocumentFacts['fireSafety']['installations'] = []
    ) => {
      const data = {
        ...decidedContext({
          ...facts,
          currentEmployeeCount,
          fireSafety: { ...facts.fireSafety, installations },
        }),
      };
      return {
        decisions: documentText(renderDocument(file('fire_cover_decisions'), data)).match(
          /^\d\. /gm
        ),
        registers: documentText(renderDocument(file('fire_cover_registers'), data)).match(
          /^\d\. /gm
        ),
        instructions: documentText(renderDocument(file('fire_decision_instructions'), data)),
      };
    };
    const small = printed(9);
    expect(small.decisions).toHaveLength(7);
    expect(small.registers).toHaveLength(8);
    expect(small.instructions).toContain('a) executarea controalelor interne;');
    const large = printed(10);
    expect(large.decisions).toHaveLength(9);
    expect(large.registers).toHaveLength(9);
    expect(large.instructions).toContain(
      'a) executarea controalelor interne conform planificării din decizia privind controlul propriu;'
    );
    const smallWithHydrants = printed(9, facts.fireSafety.installations);
    expect(smallWithHydrants.decisions).toHaveLength(7);
    expect(smallWithHydrants.registers).toHaveLength(9);
  });

  it('print the workplaces, their means and their people', () => {
    const file = (typeKey: string) =>
      readFileSync(
        new URL(fireManifest.templates.find((each) => each.typeKey === typeKey)!.file, fireUrl)
      );
    const data = { ...decidedContext(facts) };
    const means = documentText(renderDocument(file('fire_means_list'), data));
    expect(means).toContain('Stingător P50 – Pulbere, 50\u00a0kg, carosabil');
    expect(means).toContain('Ladă cu nisip');
    expect(means).toContain('Lista dotării cu accesorii pentru trecerea apei');
    const sheet = documentText(renderDocument(file('fire_workplace_organization'), data));
    expect(sheet).toContain('Locul de muncă: Atelier Ghiroda (atelier de sudură)');
    expect(sheet).toContain('– stingătoare: Ioana PETRE și Florin Cristian TALOȘ;');
    expect(sheet).toContain('– hidranți interiori: Florin Cristian TALOȘ;');
    const seasons = documentText(renderDocument(file('fire_decision_seasons'), data));
    expect(seasons).toContain('Sediul social (birouri);\nAtelier Ghiroda (atelier de sudură).');
    const training = documentText(renderDocument(file('fire_decision_training'), data));
    expect(training).toContain(
      'personalul administrativ (Contabil) va fi instruit o dată la 6 luni, respectiv în lunile februarie și august, între zilele 2 și 7 ale lunii;'
    );
  });

  it('print the dangerous substances with their gaps, or the declaration that there are none', () => {
    const file = readFileSync(
      new URL(
        fireManifest.templates.find((each) => each.typeKey === 'fire_substances_list')!.file,
        fireUrl
      )
    );
    const listed = documentText(renderDocument(file, { ...decidedContext(facts) }));
    expect(listed).toContain('Substanța 1');
    expect(listed).toContain('Propan');
    expect(listed).toContain('Diluant pentru vopsele');
    expect(listed).toContain('Pulbere, CO₂; răcirea buteliilor cu apă pulverizată');
    expect(listed.match(/DE COMPLETAT/g)).toHaveLength(6);
    const none = documentText(renderDocument(file, { ...decidedContext(fewest) }));
    expect(none).toContain('declară că în activitatea sa nu utilizează substanțe periculoase.');
    expect(none).not.toContain('Substanța 1');
  });

  it('fill the site sheet from the client, its buildings, the inventory and the decisions, and mark the rest to fill in', () => {
    const file = readFileSync(
      new URL(
        fireManifest.templates.find((each) => each.typeKey === 'fire_site_sheet')!.file,
        fireUrl
      )
    );
    const text = documentText(
      renderDocument(file, { ...decidedContext({ ...facts, currentEmployeeCount: 12 }) })
    );
    expect(text).toContain('FIȘA OBIECTIVULUI');
    expect(text).toContain('Număr de înregistrare din registrul comerțului\nJ35/1234/2008\n');
    expect(text).toContain(
      '1.2.1. Clădirea 1: Sediul social, București, Sector 1, Calea Victoriei 122A'
    );
    expect(text).toContain(
      '1.2.2. Clădirea 2: Atelier Ghiroda, Ghiroda, județul Timiș, Str. Industriilor 4'
    );
    expect(text).toContain(
      'Stabilitatea la foc\nDE COMPLETAT(din proiect sau din alte documente tehnice'
    );
    expect(text).toContain('Substanța 2: Diluant pentru vopsele');
    expect(text).toContain('Serviciu privat pentru situații de urgență\nnu este cazul');
    expect(text).not.toContain('Operatorul nu are clădiri proprii');
    const fewer = documentText(renderDocument(file, { ...decidedContext(fewest) }));
    expect(fewer).toContain('declară că în activitatea sa nu utilizează substanțe periculoase');
    expect(fewer).toContain('Coordonatele operatorului economic/instituției – adresa\nBucurești');
  });

  it('schedule the checks of every workplace from its extinguishers, installations and free rows', () => {
    const file = readFileSync(
      new URL(
        fireManifest.templates.find((each) => each.typeKey === 'fire_maintenance_schedules')!.file,
        fireUrl
      )
    );
    const text = documentText(renderDocument(file, { ...decidedContext(facts) }));
    expect(text).toContain('Atelier Ghiroda (atelier de sudură)');
    expect(text).toContain('Sediul social (birouri)');
    expect(text).toContain('Verificarea prin cântărire a stingătoarelor cu CO₂ sau agent curat');
    expect(text).toContain('următorul service: 15.01.2027 și 12.03.2027');
    expect(text).toContain('următoarea verificare: 12.09.2026');
    expect(text).toContain('Instalația de utilizare a gazelor naturale');
    const fewer = documentText(renderDocument(file, { ...decidedContext(fewest) }));
    expect(fewer).toContain('conform instrucțiunilor producătorului');
    expect(fewer).not.toContain('Instalația de utilizare a gazelor naturale');
  });

  it('print the smoking rule, the technician appointed and the controls of the client', () => {
    const file = (typeKey: string) =>
      readFileSync(
        new URL(fireManifest.templates.find((each) => each.typeKey === typeKey)!.file, fireUrl)
      );
    const data = { ...decidedContext(facts) };
    const fewestData = { ...decidedContext(fewest) };
    expect(documentText(renderDocument(file('fire_decision_smoking'), data))).toContain(
      'în exteriorul clădirilor, în curtea interioară, lângă poarta de acces auto, marcate cu indicatorul „LOC PENTRU FUMAT”'
    );
    expect(documentText(renderDocument(file('fire_workplace_organization'), fewestData))).toContain(
      '– fumatul este permis numai în exteriorul clădirilor, în locurile amenajate și marcate „LOC PENTRU FUMAT”, conform deciziei privind fumatul;'
    );
    const technician = documentText(renderDocument(file('fire_decision_technician'), data));
    expect(technician).toContain(
      'prin autorizația nr. 12 din 15.09.2026, ISU Timiș, pentru îndeplinirea atribuțiilor'
    );
    expect(technician).toContain(
      'de Radu STAN, cadru tehnic cu atribuții în domeniul apărării împotriva incendiilor, titular al certificatului CT 1234/2024'
    );
    expect(
      documentText(renderDocument(file('fire_decision_technician'), fewestData))
    ).not.toContain('autorizația');
    expect(documentText(renderDocument(file('fire_decision_control'), data))).toContain(
      'Stingătoarele cu CO₂ sau agent curat, prin cântărire'
    );
    const noGas = {
      ...decidedContext({
        ...facts,
        fireSafety: {
          ...facts.fireSafety,
          equipment: facts.fireSafety.equipment.filter((unit) => unit.agent !== 'co2'),
        },
      }),
    };
    expect(documentText(renderDocument(file('fire_decision_control'), noGas))).not.toContain(
      'cântărire'
    );
    const thirdParties = 'la persoanele juridice care desfășoară activități în spațiile';
    expect(documentText(renderDocument(file('fire_decision_control'), data))).toContain(
      thirdParties
    );
    expect(documentText(renderDocument(file('fire_decision_control'), fewestData))).not.toContain(
      thirdParties
    );
  });

  it('post the instructions of each workplace with its own means, the schedule and first aid', () => {
    const file = readFileSync(
      new URL(
        fireManifest.templates.find((each) => each.typeKey === 'fire_decision_instructions')!.file,
        fireUrl
      )
    );
    const text = documentText(renderDocument(file, { ...decidedContext(facts) }));
    expect(text.match(/^INSTRUCȚIUNI DE APĂRARE ÎMPOTRIVA INCENDIILOR$/gm)).toHaveLength(
      facts.workplaces.length
    );
    expect(text).toContain('Locul de muncă: Atelier Ghiroda (atelier de sudură)');
    expect(text).toContain('Stingător tip P50 – Pulbere, 50\u00a0kg, carosabil: 1 buc.;');
    expect(text).toContain('Ladă cu nisip: 1 buc.');
    expect(text).toContain('redate în decizia privind cadrul tehnic PSI.');
    expect(text).toContain('conform deciziei privind fumatul:');
    expect(text.match(/^Conduita salvatorului cuprinde, în această ordine:$/gm)).toHaveLength(
      facts.workplaces.length
    );
  });

  it('give the training themes a block per staff category with its trainers and sessions', () => {
    const file = readFileSync(
      new URL(
        fireManifest.templates.find((each) => each.typeKey === 'fire_training_themes')!.file,
        fireUrl
      )
    );
    const text = documentText(renderDocument(file, { ...decidedContext(facts) }));
    expect(text).toContain('Funcția: Personal administrativ (Contabil)');
    expect(text).toContain('Funcția: Personal de execuție (Sudor)');
    expect(text).toContain(
      'Cine efectuează instruirea: Florin Cristian TALOȘ și Ioana PETRE (Atelier Ghiroda) – conducătorii locurilor de muncă sau, după caz, S.C. SERVICIU EXTERN DEMO S.R.L. – Radu STAN (cadru tehnic PSI)'
    );
    expect(text).toMatch(/^NOIEMBRIE\nIPSU art\.\u00a0215–257; .+; testare\.\n120 min$/m);
    expect(text).toMatch(
      /^FEBRUARIE\nIPSU art\.\u00a01–73; I\.P\.S\.U\. Lucrul cu foc deschis, art\.\u00a01–7; instrucțiunile de apărare împotriva incendiilor afișate/m
    );
  });

  const fireGaps: [string, DocumentFacts][] = [
    [
      'everything of the second stage',
      {
        ...facts,
        responsiblePersons: [],
        jobPositions: [],
        workplaces: facts.workplaces.map((workplace) => ({ ...workplace, activity: null })),
        fireSafety: {
          card: null,
          equipment: [],
          installations: [],
          maintenanceItems: [],
          buildings: [],
          generatedFromTenEmployees: [],
          documents: [],
          periodRecords: {},
          substances: { state: 'undecided', entries: [] },
        },
      },
    ],
    [
      'the provider, its technician and the client',
      {
        ...facts,
        organization: {
          ...facts.organization,
          legalName: null,
          fireSafetyTechnicianName: null,
          fireSafetyTechnicianCertificate: null,
        },
        client: { ...facts.client, representativeName: null, representativeRole: null },
      },
    ],
    [
      'a position deciding about the fire-safety modules',
      {
        ...facts,
        jobPositions: facts.jobPositions.map((position, index) =>
          index === 0 ? { ...position, needsFireInstructions: null } : position
        ),
      },
    ],
    ['a generated IPSU', { ...facts, fireOwnInstructions: null }],
  ];

  it('cover every gap of the fire-safety set', () => {
    expect(
      fireGaps
        .flatMap(([, variant]) => missingFireSafetyData(variant, 'fire_training_themes'))
        .sort()
    ).toEqual([...fireSafetyMissingDocumentData].sort());
  });

  // As for the occupational safety set: the paths a template printed from the whole context are
  // what its projected snapshot keeps, so a refusal here is also what marks its draft as changed.
  const printedPaths = new Map<string, string[]>();
  const printedBy = (typeKey: string, template: Buffer) => {
    const known = printedPaths.get(typeKey);
    if (known) return known;
    const data = fireData(buildFireSafetyContext(datedFor(typeKey, facts)), typeKey);
    const { reads } = renderTemplate(template, data);
    const paths = snapshotPaths(projectReadData(data, reads));
    printedPaths.set(typeKey, paths);
    return paths;
  };
  it.each(
    fireManifest.templates.flatMap((entry) =>
      fireGaps.map(([label, variant]) => [entry.typeKey, label, entry.file, variant] as const)
    )
  )(
    '%s is generated again or refused for exactly the gaps it prints, lacking %s',
    (typeKey, _, file, variant) => {
      const template = readFileSync(new URL(file, fireUrl));
      const paths = printedBy(typeKey, template);
      const dated = datedFor(typeKey, variant);
      const missing = missingFireSafetyData(variant, typeKey);
      expect(
        refusedFor(() =>
          merge(
            template,
            fireData(buildPartialFireSafetyContext(dated, typeKey), typeKey),
            typeKey,
            {
              printedGaps: (absentPaths) =>
                missing.filter((code) => fireSafetyGapRefuses(code, absentPaths, dated)),
            }
          )
        )
      ).toEqual(missing.filter((code) => fireSafetyGapConcerns(code, paths, dated)));
    },
    30_000
  );

  const refusedTypes = (variant: DocumentFacts) =>
    Object.fromEntries(
      fireManifest.templates.flatMap((entry) => {
        const dated = datedFor(entry.typeKey, variant);
        const missing = missingFireSafetyData(variant, entry.typeKey);
        const refused = refusedFor(() =>
          merge(
            readFileSync(new URL(entry.file, fireUrl)),
            fireData(buildPartialFireSafetyContext(dated, entry.typeKey), entry.typeKey),
            entry.typeKey,
            {
              printedGaps: (absentPaths) =>
                missing.filter((code) => fireSafetyGapRefuses(code, absentPaths, dated)),
            }
          )
        );
        return refused?.length ? [[entry.typeKey, refused]] : [];
      })
    );
  const refusing = (typeKeys: readonly string[], code: string) =>
    Object.fromEntries(typeKeys.map((typeKey) => [typeKey, [code]]));

  it('refuse only the documents that print extinguishers, schedules, site sheet, report or gas checks while a workplace has no extinguisher', () => {
    const withoutExtinguisher = {
      ...facts,
      fireSafety: {
        ...facts.fireSafety,
        equipment: facts.fireSafety.equipment.filter(
          (unit) => unit.workplaceId !== workshopId || unit.kind !== 'extinguisher'
        ),
      },
    };
    expect(missingFireSafetyData(withoutExtinguisher)).toEqual(['fire.equipment']);
    expect(refusedTypes(withoutExtinguisher)).toEqual(
      refusing(
        [
          'fire_decision_instructions',
          'fire_decision_control',
          'fire_means_list',
          'fire_workplace_organization',
          'fire_maintenance_schedules',
          'fire_extinguisher_register',
          'fire_site_sheet',
          'fire_annual_report',
        ],
        'fire.equipment'
      )
    );
  }, 60_000);

  it('refuse every document that prints workplaces without a listed workplace', () => {
    const noneListed = {
      ...facts,
      workplaces: facts.workplaces.map((workplace) => ({ ...workplace, officeHasActivity: false })),
    };
    expect(missingFireSafetyData(noneListed)).toEqual(['fire.workplaces']);
    expect(refusedTypes(noneListed)).toEqual(
      refusing(
        [
          'fire_decision_organization',
          'fire_decision_training',
          'fire_decision_instructions',
          'fire_decision_seasons',
          'fire_decision_control',
          'fire_training_themes',
          'fire_training_schedule',
          'fire_means_list',
          'fire_workplace_organization',
          'fire_maintenance_schedules',
          'fire_extinguisher_register',
          'fire_drills',
          'fire_control_report',
          'fire_outside_staff_training',
          'fire_site_sheet',
          'fire_annual_report',
        ],
        'fire.workplaces'
      )
    );
  }, 60_000);

  it('refuse only the posted sheet and instructions decision while a workplace lacks its assembly point', () => {
    const incomplete = {
      ...facts,
      workplaces: [facts.workplaces[0]!, { ...facts.workplaces[1]!, assemblyPoint: null }],
    };
    expect(missingFireSafetyData(incomplete)).toEqual(['fire.workplaces']);
    expect(refusedTypes(incomplete)).toEqual(
      refusing(['fire_decision_instructions', 'fire_workplace_organization'], 'fire.workplaces')
    );
  }, 60_000);

  it('report on the half-year asked from the set and the inventory, the rest left to fill in', () => {
    const report = fireManifest.templates.find((entry) => entry.typeKey === 'fire_annual_report')!;
    const text = documentText(
      renderDocument(readFileSync(new URL(report.file, fireUrl)), {
        ...decidedContext({ ...facts, currentEmployeeCount: 12, period: 20252 }),
      })
    );
    expect(text).toContain('pe semestrul II 2025');
    expect(text).not.toContain('Deciziile conducerii privind apărarea împotriva incendiilor:');
    expect(text).toContain(
      'Decizii întocmite după perioada analizată:\n– Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a05\u00a0SU din 19.01.2026;'
    );
    expect(text).toMatch(
      /Instruirea periodică se planifică prin decizia privind instruirea, nr\.\u00a06\u00a0SU din [\d.]+, întocmită după perioada analizată\./
    );
    expect(text).not.toContain('Instruirea periodică planificată');
    expect(text).toContain('2.1. Sediul social, București, Sector 1, Calea Victoriei 122A');
    expect(text).toContain('2.2. Atelier Ghiroda, Ghiroda, județul Timiș, Str. Industriilor 4');
    expect(text).toContain(
      'Lista mijloacelor de apărare împotriva incendiilor\nîn curs de întocmire, rev.\u00a01'
    );
    expect(text).toContain('7. Concluzii și măsuri propuse pentru anul 2026');
    expect(text.match(/DE COMPLETAT/g)).toHaveLength(11);
  }, 30_000);

  it('leave the registers cover to be generated again without the second stage data', () => {
    const [, lacking] = fireGaps[0]!;
    const cover = fireManifest.templates.find((entry) => entry.typeKey === 'fire_cover_registers')!;
    const text = documentText(
      merge(
        readFileSync(new URL(cover.file, fireUrl)),
        { ...buildPartialFireSafetyContext(lacking) },
        'fire_cover_registers'
      ).bytes
    );
    expect(text).toContain('PIPETECH');
    expect(text).toContain('Radu STAN');
  }, 30_000);

  it('name the fire-safety technician on the cover, not the legal representative', () => {
    const cover = fireManifest.templates.find((entry) => entry.typeKey === 'fire_cover_registers')!;
    const text = documentText(
      renderDocument(readFileSync(new URL(cover.file, fireUrl)), {
        ...decidedContext(facts),
      })
    );
    expect(text).toContain('Radu STAN');
    expect(text).toContain('Cadru tehnic PSI al S.C. SERVICIU EXTERN DEMO S.R.L.');
  });
});
