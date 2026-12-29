import {
  currentPrivacyNoticeVersion,
  documentSetTypeKeys,
  type ItmReport,
  type ItmReportListResponse,
  nearestWorkAccidentDeadline,
  nextWorkAccidentStep,
  type RadarListResponse,
  suggestWorkAccidentRoute,
  workAccidentStepStates,
} from '@ssm-usor/contracts';

export const FIXED_NOW_ISO = '2026-12-10T07:15:00.000Z';
const FIXED_NOW = new Date(FIXED_NOW_ISO);

export const IDS = {
  userId: '10000000-0000-4000-8000-000000000001',
  orgId: '10000000-0000-4000-8000-000000000002',
  clientId: '20000000-0000-4000-8000-000000000001',
  otherClientId: '20000000-0000-4000-8000-000000000002',
  thirdClientId: '20000000-0000-4000-8000-000000000003',
  workplaceId: '30000000-0000-4000-8000-000000000001',
  workplaceShopId: '30000000-0000-4000-8000-000000000002',
  importId: '40000000-0000-4000-8000-000000000001',
  empImportId: '40000000-0000-4000-8000-000000000002',
  caseId: '50000000-0000-4000-8000-000000000001',
  victimId: '50000000-0000-4000-8000-000000000002',
  changeId: '60000000-0000-4000-8000-000000000001',
  participantId: '70000000-0000-4000-8000-000000000001',
  statementId: '70000000-0000-4000-8000-000000000002',
  employeeId: '80000000-0000-4000-8000-000000000001',
};

export function buildMeResponse() {
  return {
    user: { id: IDS.userId, email: 'andreea@popescu-preventie.ro' },
    profile: {
      fullName: 'Andreea Popescu',
      professionalTitle: 'Inspector SSM · Cadru tehnic PSI',
      termsVersion: '2026-11',
      termsAcceptedAt: '2026-11-15T09:00:00.000Z',
    },
    membership: {
      organization: { id: IDS.orgId, name: 'Popescu Prevenție SRL' },
      role: 'owner',
    },
    impersonation: null,
    subscription: {
      plan: 'profesional',
      planChosen: true,
      step: 500,
      status: 'active',
      trialEndsAt: null,
      accessUntil: null,
      access: 'full',
      deletesAt: null,
    },
    smsThisMonth: {
      used: 34,
      included: 100,
      allowance: 100,
      granted: 0,
      overage: 0,
      extrasOn: false,
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2027-01-01T00:00:00.000Z',
      state: 'ok',
    },
    creditsThisMonth: {
      used: 215,
      included: 1250,
      allowance: 1250,
      granted: 0,
      shortfall: 0,
      left: 1035,
      giftLeft: 4200,
      extra: 0,
      extraLeft: 0,
      extrasOn: false,
      period: 'month',
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2027-01-01T00:00:00.000Z',
      state: 'ok',
    },
    employeesOverStep: null,
    features: { offers: true, radar: true },
  };
}

export function buildDashboardSummary() {
  const months = [
    ['2026-01', 64],
    ['2026-02', 87],
    ['2026-03', 105],
    ['2026-04', 147],
    ['2026-05', 178],
    ['2026-06', 233],
    ['2026-07', 268],
    ['2026-08', 290],
    ['2026-09', 342],
    ['2026-10', 371],
    ['2026-11', 396],
    ['2026-12', 412],
  ] as const;
  return {
    todo: {
      mySignatures: 9,
      draftsToIssue: 6,
      clientsMissingData: 3,
      documentsBehind: 5,
      employeeSignatures: { pending: 27, oldestIssuedAt: '2026-12-02T07:30:00.000Z' },
      testsPending: 14,
      workAccidents: [
        {
          caseId: IDS.caseId,
          clientId: IDS.clientId,
          clientName: 'Brutăria Spicul Auriu SRL',
          step: 'dossier_to_itm',
          dueOn: '2026-12-10',
          dueAt: null,
          overdue: false,
        },
      ],
    },
    trainings: {
      ssm: { overdue: 18, due: 41, untrained: 24, current: 329, total: 412 },
      su: { overdue: 23, due: 36, untrained: 38, current: 315, total: 412 },
    },
    nextDue: { on: '2026-12-15', employees: 6 },
    portfolio: {
      activeClients: 18,
      employees: 412,
      employeesAtMonthEnds: months.map(([month, employees]) => ({ month, employees })),
    },
    contracts: { receivedToConfirm: 2, endingWithin60Days: 1 },
  };
}

export function buildClientDetail() {
  return {
    client: {
      id: IDS.clientId,
      organizationId: IDS.orgId,
      stage: 'client',
      legalName: 'Brutăria Spicul Auriu SRL',
      cui: '31458207',
      vatPayer: true,
      caenCode: '1071',
      caenDescription:
        'Fabricarea pâinii; fabricarea prăjiturilor și a produselor proaspete de patiserie',
      tradeRegisterNumber: 'J32/412/2013',
      countyCode: 'SB',
      locality: 'Sibiu',
      addressLine: 'Str. Morilor nr. 14',
      legalRepresentativeName: 'Ioana Mureșan',
      legalRepresentativeRole: 'Administrator',
      contactName: 'Ioana Mureșan',
      contactEmail: 'contact@spiculauriu.ro',
      contactPhone: '0269 214 377',
      declaredEmployeeCount: 39,
      currentEmployeeCount: 39,
      archivedAt: null,
      createdAt: '2026-09-12T08:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z',
      becameClientAt: '2026-09-12T08:00:00.000Z',
    },
    canDelete: false,
  };
}

export function buildClientOverview() {
  return {
    overview: {
      currentEmployeeCount: 39,
      training: {
        employeeCount: 39,
        untrainedCount: 1,
        overdueCount: 2,
        dueCount: 4,
        attentionCount: 3,
        nextDueOn: '2026-12-18',
      },
      lastTrainingHeldOn: '2026-11-28',
      workAccidents: {
        openCount: 1,
        nearest: {
          step: 'dossier_to_itm',
          dueOn: '2026-12-10',
          dueAt: null,
          overdue: false,
        },
      },
      pendingSignatureCount: 4,
      documentation: {
        occupationalSafety: {
          state: 'in_progress',
          issuedCount: 19,
          totalCount: 23,
          missingDataCount: 0,
          waitingDataCount: 0,
          behindCount: 1,
        },
        fireSafety: {
          state: 'issued',
          issuedCount: 18,
          totalCount: 18,
          missingDataCount: 0,
          waitingDataCount: 0,
          behindCount: 0,
        },
      },
      missingData: {},
      fireChecks: {
        overdue: {
          equipmentCount: 2,
          installationCount: 0,
          since: '2026-11-30',
          workplaceName: 'Laborator Sibiu',
        },
        nextOn: '2027-02-15',
      },
      riskZoneSuggestionCount: 2,
      fileCount: 16,
      contract: { state: 'signed', endingWithin60Days: false },
      import: null,
    },
  };
}

export function buildClientDocuments() {
  const keys = documentSetTypeKeys.occupational_safety;
  const draftKeys = new Set([
    'decision_first_aid',
    'decision_imminent_danger',
    'risk_zones_register',
    'duties_annexes',
  ]);
  const behindKeys = new Set(['general_training_material']);

  const items = keys.map((typeKey, idx) => {
    const id = `90000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
    const revId = `91000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
    const isDraft = draftKeys.has(typeKey);
    const rev = {
      id: revId,
      revision: 1,
      status: isDraft ? 'draft' : 'issued',
      issueDate: '2026-11-18',
      dataChanged: false,
      editedAt: null,
      issuedAt: isDraft ? null : '2026-11-18T11:20:00.000Z',
      hasPdf: !isDraft,
      hasSignedCopy: false,
      receivedCopy: null,
      annexes:
        typeKey === 'own_instructions'
          ? [
              { number: 1, title: 'IPSSM Brutar' },
              { number: 2, title: 'IPSSM Patiser' },
              { number: 3, title: 'IPSSM Manipulare mase' },
            ]
          : [],
      createdAt: '2026-11-18T10:00:00.000Z',
    };
    return {
      id,
      clientId: IDS.clientId,
      typeKey,
      title: typeKey,
      period: null,
      decisionNumber: typeKey.startsWith('decision_') ? idx + 1 : null,
      editable: true,
      draft: isDraft ? rev : null,
      issued: isDraft ? null : rev,
    };
  });

  const behindItems = items
    .filter((item) => behindKeys.has(item.typeKey))
    .map((item) => ({
      typeKey: item.typeKey,
      set: 'occupational_safety',
      title: '2.1 Material de instruire introductiv-generală',
      reason: 'legislation',
      latestVersion: 4,
      note: 'Art. 36 alin. (2) din O.U.G. 195/2002 modificat prin Legea 207/2026',
      pendingVersions: [
        {
          version: 4,
          kind: 'legal',
          note: 'Art. 36 alin. (2) din O.U.G. 195/2002 modificat prin Legea 207/2026',
        },
      ],
      runningJobId: null,
      clients: [
        {
          documentId: item.id,
          clientId: IDS.clientId,
          clientName: 'Brutăria Spicul Auriu SRL',
          currentVersion: 3,
          state: 'issued',
          draftEdited: false,
          instructionChanges: [],
        },
      ],
    }));

  return {
    documents: {
      items,
      notApplicable: [],
      lastGeneration: { issueDate: '2026-11-18' },
      firstDecisionNumber: 1,
    },
    behind: { items: behindItems },
  };
}

export function buildImportReviewDetail() {
  const src = (file: string, quote: string) => [{ file, quote }];
  const one = <T extends string | number>(
    value: T,
    file = 'dosar-ssm-spicul-auriu.zip/Decizie 1.docx'
  ) => ({
    options: [{ value, sources: src(file, String(value)), otherCompanyName: null }],
  });
  const files = Array.from({ length: 14 }, (_, idx) => ({
    id: `41000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    uploadPath: `dosar-ssm-spicul-auriu.zip/Document_${idx + 1}.docx`,
    fileName: `Document_${idx + 1}.docx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: 42000,
    state: 'read',
    documentKind: idx < 5 ? 'decision' : idx < 10 ? 'instruction' : 'risk_evaluation',
    reason: null,
    companyName: null,
    companyCui: null,
    pageCount: 3,
    isScan: false,
    hasDerived: false,
  }));

  return {
    import: {
      id: IDS.importId,
      kind: 'client',
      status: 'ready',
      client: null,
      intoExistingClient: false,
      companyName: 'Brutăria Spicul Auriu SRL',
      companyCui: '31458207',
      sourceImportId: null,
      failureReason: null,
      fileCount: 14,
      createdBy: { id: IDS.userId, fullName: 'Andreea Popescu' },
      createdAt: '2026-12-09T09:00:00.000Z',
      startedAt: '2026-12-09T09:00:20.000Z',
      readyAt: '2026-12-09T09:02:10.000Z',
      failedAt: null,
      confirmedAt: null,
      abandonedAt: null,
      expiresAt: '2026-12-23T09:02:10.000Z',
      people: null,
      uninvited: null,
      progress: { files: 14, prepared: 14, scans: 0, scansRead: 0 },
      libraryParts: [
        { kind: 'instructions', total: 4, pending: 1 },
        { kind: 'risk_evaluations', total: 4, pending: 0 },
      ],
      version: 2,
      files,
      otherCompanies: [{ name: 'Lactate Câmpia SRL', count: 2 }],
      registeredCompany: {
        cui: '31458207',
        legalName: 'BRUTARIA SPICUL AURIU S.R.L.',
        tradeRegisterNumber: 'J32/412/2013',
        caenCode: '1071',
        countyCode: 'SB',
        locality: 'Sibiu',
        addressLine: 'Str. Morilor nr. 14',
        vatPayer: true,
        inactive: false,
      },
      changes: null,
      blockers: [
        {
          code: 'choice_required',
          path: 'client.legalRepresentativeName',
          section: 'identity',
          text: 'Alege reprezentantul legal',
        },
      ],
      proposalDroppedAt: null,
      usage: undefined,
      credits: null,
      employees: null,
      proposal: {
        client: {
          legalName: one('Brutăria Spicul Auriu SRL'),
          cui: one('31458207'),
          tradeRegisterNumber: one('J32/412/2013'),
          caenCode: one('1071'),
          countyCode: one('SB'),
          locality: one('Sibiu'),
          addressLine: one('Str. Morilor nr. 14'),
          legalRepresentativeName: {
            options: [
              {
                value: 'Ioana Mureșan',
                sources: src('dosar-ssm-spicul-auriu.zip/Decizie 1.docx', 'Ioana Mureșan'),
                otherCompanyName: null,
              },
              {
                value: 'Dorin Mureșan',
                sources: src('dosar-ssm-spicul-auriu.zip/Contract 2024.pdf', 'Dorin Mureșan'),
                otherCompanyName: null,
              },
            ],
          },
          legalRepresentativeRole: one('Administrator'),
          contactName: one('Ioana Mureșan'),
          contactPhone: one('0269 214 377'),
          contactEmail: one('contact@spiculauriu.ro'),
        },
        trainingSchedule: {
          periodicTrainingMinutes: one(120),
          administrativeTrainingIntervalMonths: one(12),
          workerTrainingIntervalMonths: one(6),
          trainingFirstMonth: one(2),
          trainingDayFrom: one(1),
          trainingDayTo: one(10),
        },
        fireSafety: {
          periodicTrainingHours: one(2),
          administrativeTrainingIntervalMonths: one(12),
          workerTrainingIntervalMonths: one(6),
          smokingPolicy: one('designated_places'),
          smokingPlace: one('Curte interioară'),
          wasteContractor: one('Salubris Sibiu SA'),
        },
        workplaces: [
          {
            id: 'wp-1',
            sources: src('dosar-ssm-spicul-auriu.zip/Decizie 1.docx', 'Str. Morilor nr. 14'),
            otherCompanyName: null,
            name: 'Sediu și laborator panificație',
            countyCode: 'SB',
            locality: 'Sibiu',
            addressLine: 'Str. Morilor nr. 14',
            isRegisteredOffice: true,
            activity: 'Panificație și patiserie',
            rooms: ['Secția panificație', 'Laborator patiserie', 'Depozit făină', 'Birou'],
          },
          {
            id: 'wp-2',
            sources: src('dosar-ssm-spicul-auriu.zip/Decizie 1.docx', 'Piața Cibin'),
            otherCompanyName: null,
            name: 'Magazin desfacere Piața Cibin',
            countyCode: 'SB',
            locality: 'Sibiu',
            addressLine: 'Piața Cibin nr. 6',
            isRegisteredOffice: false,
            activity: 'Comerț produse de panificație',
            rooms: ['Sală vânzare', 'Spațiu depozitare'],
          },
        ],
        jobPositions: [
          {
            id: 'jp-1',
            sources: src('dosar-ssm-spicul-auriu.zip/Tematica.docx', 'Brutar'),
            otherCompanyName: null,
            name: 'Brutar',
            staffCategory: 'execution',
            trainingIntervalMonths: 6,
            workZone: 'Secția panificație',
            activities: 'Frământare, dospire și coacere la cuptor',
            managementOnly: false,
            instructionOnly: false,
          },
          {
            id: 'jp-2',
            sources: src('dosar-ssm-spicul-auriu.zip/Tematica.docx', 'Patiser'),
            otherCompanyName: null,
            name: 'Patiser',
            staffCategory: 'execution',
            trainingIntervalMonths: 6,
            workZone: 'Laborator patiserie',
            activities: 'Preparare produse de patiserie și cofetărie',
            managementOnly: false,
            instructionOnly: false,
          },
          {
            id: 'jp-3',
            sources: src('dosar-ssm-spicul-auriu.zip/Tematica.docx', 'Ajutor brutar'),
            otherCompanyName: null,
            name: 'Ajutor brutar',
            staffCategory: 'execution',
            trainingIntervalMonths: 6,
            workZone: 'Secția panificație',
            activities: 'Pregătire materii prime și ambalare',
            managementOnly: false,
            instructionOnly: false,
          },
          {
            id: 'jp-4',
            sources: src('dosar-ssm-spicul-auriu.zip/Tematica.docx', 'Vânzător'),
            otherCompanyName: null,
            name: 'Vânzător',
            staffCategory: 'execution',
            trainingIntervalMonths: 6,
            workZone: 'Magazin desfacere',
            activities: 'Deservire clienți și gestiune casă',
            managementOnly: false,
            instructionOnly: false,
          },
          {
            id: 'jp-5',
            sources: src('dosar-ssm-spicul-auriu.zip/Fise.docx', 'Stivuitorist'),
            otherCompanyName: 'Lactate Câmpia SRL',
            name: 'Stivuitorist',
            staffCategory: 'execution',
            trainingIntervalMonths: null,
            workZone: null,
            activities: 'Manipulare paleți',
            managementOnly: false,
            instructionOnly: false,
          },
        ],
        responsiblePersons: [
          {
            id: 'rp-1',
            sources: src('dosar-ssm-spicul-auriu.zip/Decizie 1.docx', 'Ioana Mureșan'),
            otherCompanyName: null,
            fullName: 'Ioana Mureșan',
            jobTitle: 'Administrator',
            roles: ['workplace_manager', 'fire_coordinator'],
            workplace: { name: 'Sediu și laborator panificație', id: 'wp-1' },
          },
          {
            id: 'rp-2',
            sources: src('dosar-ssm-spicul-auriu.zip/Decizie 4.docx', 'Badea Ion'),
            otherCompanyName: null,
            fullName: 'Badea Ion',
            jobTitle: 'Brutar',
            roles: ['first_aid', 'workers_representative'],
            workplace: { name: 'Sediu și laborator panificație', id: 'wp-1' },
          },
        ],
        fireEquipment: [
          {
            id: 'fe-1',
            sources: src('dosar-ssm-spicul-auriu.zip/Mijloace PSI.docx', '6 stingătoare P6'),
            otherCompanyName: null,
            workplace: { name: 'Sediu și laborator panificație', id: 'wp-1' },
            room: 'Secția panificație',
            kind: 'extinguisher',
            agent: 'powder',
            capacity: 6,
            wheeled: false,
            count: 6,
          },
        ],
        fireInstallations: [],
        protectiveEquipment: [
          {
            id: 'pe-1',
            sources: src('dosar-ssm-spicul-auriu.zip/EIP.docx', 'Mănuși termorezistente'),
            otherCompanyName: null,
            jobPosition: { name: 'Brutar', id: 'jp-1' },
            risk: 'Arsuri termice la cuptor',
            item: 'Mănuși termorezistente',
            quantity: 2,
            durationMonths: 12,
            allocation: 'personal_inventory',
          },
        ],
        substances: [],
        employees: [],
        notes: [],
        flags: [],
      },
    },
  };
}

export function buildEmployeesList() {
  const rows = [
    {
      id: IDS.employeeId,
      lastName: 'Badea',
      firstName: 'Ion',
      employeeNumber: '5',
      jobTitle: 'Brutar',
      hiredAt: '2019-06-18',
      ssm: { state: 'current', dueOn: '2027-06-18', lastPeriodicOn: '2026-12-01' },
      su: { state: 'current', dueOn: '2027-06-18', lastPeriodicOn: '2026-12-01' },
      testSsm: 'passed',
      testSu: 'passed',
      sigPending: 0,
    },
    {
      id: '80000000-0000-4000-8000-000000000002',
      lastName: 'Coman',
      firstName: 'Daniela',
      employeeNumber: '12',
      jobTitle: 'Patiser',
      hiredAt: '2021-01-18',
      ssm: { state: 'current', dueOn: '2027-02-20', lastPeriodicOn: '2026-08-20' },
      su: { state: 'current', dueOn: '2027-02-20', lastPeriodicOn: '2026-08-20' },
      testSsm: 'passed',
      testSu: 'passed',
      sigPending: 0,
    },
    {
      id: '80000000-0000-4000-8000-000000000003',
      lastName: 'Dinu',
      firstName: 'Cosmin',
      employeeNumber: '41',
      jobTitle: 'Ajutor brutar',
      hiredAt: '2023-04-01',
      ssm: { state: 'current', dueOn: '2027-04-01', lastPeriodicOn: '2026-10-01' },
      su: { state: 'current', dueOn: '2027-04-01', lastPeriodicOn: '2026-10-01' },
      testSsm: 'passed',
      testSu: 'passed',
      sigPending: 1,
    },
    {
      id: '80000000-0000-4000-8000-000000000004',
      lastName: 'Dobre',
      firstName: 'Cristian',
      employeeNumber: '37',
      jobTitle: 'Patiser',
      hiredAt: '2023-07-04',
      ssm: { state: 'due', dueOn: '2026-12-22', lastPeriodicOn: '2026-06-22' },
      su: { state: 'due', dueOn: '2026-12-22', lastPeriodicOn: '2026-06-22' },
      testSsm: 'passed',
      testSu: 'unverified',
      sigPending: 0,
    },
    {
      id: '80000000-0000-4000-8000-000000000005',
      lastName: 'Ene',
      firstName: 'Bogdan',
      employeeNumber: '29',
      jobTitle: 'Brutar',
      hiredAt: '2023-02-15',
      ssm: { state: 'current', dueOn: '2027-03-02', lastPeriodicOn: '2026-09-02' },
      su: { state: 'current', dueOn: '2027-03-02', lastPeriodicOn: '2026-09-02' },
      testSsm: 'passed',
      testSu: 'passed',
      sigPending: 0,
    },
    {
      id: '80000000-0000-4000-8000-000000000006',
      lastName: 'Florea',
      firstName: 'Ionuț',
      employeeNumber: '55',
      jobTitle: 'Ajutor brutar',
      hiredAt: '2025-03-03',
      ssm: { state: 'current', dueOn: '2027-03-03', lastPeriodicOn: '2026-09-03' },
      su: { state: 'current', dueOn: '2027-03-03', lastPeriodicOn: '2026-09-03' },
      testSsm: 'passed',
      testSu: 'passed',
      sigPending: 0,
    },
  ];

  return {
    items: rows.map((r) => ({
      id: r.id,
      clientId: IDS.clientId,
      lastName: r.lastName,
      firstName: r.firstName,
      employeeNumber: r.employeeNumber,
      email: null,
      phone: null,
      jobTitle: r.jobTitle,
      hiredAt: r.hiredAt,
      status: 'active',
      terminatedAt: null,
      workplace: { id: IDS.workplaceId, name: 'Sediu și laborator' },
      createdAt: '2026-12-10T07:00:00.000Z',
      updatedAt: '2026-12-10T07:00:00.000Z',
      training: {
        ssm: { ...r.ssm, intervalMonths: 6, intervalSource: 'client' },
        su: { ...r.su, intervalMonths: 6, intervalSource: 'client' },
      },
      tests: {
        ssm: { state: r.testSsm, awaitingTest: null, lastPassedOn: r.hiredAt, dueOn: null },
        su: {
          state: r.testSu,
          awaitingTest: null,
          lastPassedOn: r.testSu === 'passed' ? r.hiredAt : null,
          dueOn: null,
        },
      },
      jobPosition: { id: 'jp-1', name: r.jobTitle, archived: false },
      signaturesPending: r.sigPending,
      dutiesAcknowledgement: { state: 'signed', signedOn: '2026-11-20' },
      portal: { access: 'none', hasContact: false },
    })),
    page: 1,
    pageSize: 25,
    total: 39,
    unfilteredTotal: 39,
  };
}

export function buildConfirmedEmployeeImport() {
  return {
    items: [
      {
        id: IDS.empImportId,
        kind: 'employees',
        status: 'confirmed',
        client: { id: IDS.clientId, name: 'Brutăria Spicul Auriu SRL' },
        intoExistingClient: true,
        companyName: 'Brutăria Spicul Auriu SRL',
        companyCui: '31458207',
        sourceImportId: null,
        failureReason: null,
        fileCount: 117,
        createdBy: { id: IDS.userId, fullName: 'Andreea Popescu' },
        createdAt: '2026-12-10T06:40:00.000Z',
        startedAt: '2026-12-10T06:41:00.000Z',
        readyAt: '2026-12-10T06:46:00.000Z',
        failedAt: null,
        confirmedAt: '2026-12-10T07:05:00.000Z',
        abandonedAt: null,
        expiresAt: null,
        people: { total: 39, confirmed: 39, trainings: 554 },
        uninvited: 39,
        libraryParts: [],
      },
    ],
  };
}

export function buildSignaturesList() {
  return {
    items: [
      {
        id: 'sig-row-1',
        kind: 'training',
        client: { id: IDS.clientId, name: 'Brutăria Spicul Auriu SRL' },
        domain: 'ssm',
        phase: 'periodic',
        test: null,
        day: '2026-12-08',
        slots: ['verifier'],
        issuedAt: '2026-12-08T09:10:00.000Z',
        signatures: 4,
        workers: [
          {
            employee: { id: 'e1', lastName: 'Badea', firstName: 'Ion' },
            agreement: { state: 'signed_electronically', signedAt: '2026-10-01T08:00:00Z' },
            requests: [{ id: 'req-1', slot: 'verifier', issuedAt: '2026-12-08T09:10:00.000Z' }],
          },
          {
            employee: { id: 'e2', lastName: 'Coman', firstName: 'Daniela' },
            agreement: { state: 'signed_electronically', signedAt: '2026-10-01T08:00:00Z' },
            requests: [{ id: 'req-2', slot: 'verifier', issuedAt: '2026-12-08T09:10:00.000Z' }],
          },
          {
            employee: { id: 'e3', lastName: 'Ene', firstName: 'Bogdan' },
            agreement: { state: 'signed_electronically', signedAt: '2026-10-01T08:00:00Z' },
            requests: [{ id: 'req-3', slot: 'verifier', issuedAt: '2026-12-08T09:10:00.000Z' }],
          },
          {
            employee: { id: 'e4', lastName: 'Florea', firstName: 'Ionuț' },
            agreement: { state: 'signed_electronically', signedAt: '2026-10-01T08:00:00Z' },
            requests: [{ id: 'req-4', slot: 'verifier', issuedAt: '2026-12-08T09:10:00.000Z' }],
          },
        ],
      },
      {
        id: 'sig-row-2',
        kind: 'training',
        client: { id: IDS.otherClientId, name: 'Atelier Nord SRL' },
        domain: 'su',
        phase: 'workplace',
        test: null,
        day: '2026-12-07',
        slots: ['trainer', 'admitter'],
        issuedAt: '2026-12-07T14:20:00.000Z',
        signatures: 2,
        workers: [
          {
            employee: { id: 'e5', lastName: 'Lăcătușu', firstName: 'Vasile' },
            agreement: { state: 'signed_electronically', signedAt: '2026-09-12T08:00:00Z' },
            requests: [
              { id: 'req-5', slot: 'trainer', issuedAt: '2026-12-07T14:20:00.000Z' },
              { id: 'req-6', slot: 'admitter', issuedAt: '2026-12-07T14:20:00.000Z' },
            ],
          },
        ],
      },
      {
        id: 'sig-row-3',
        kind: 'test_sheet',
        client: { id: IDS.otherClientId, name: 'Atelier Nord SRL' },
        domain: 'ssm',
        phase: null,
        test: 'hiring',
        day: '2026-12-07',
        slots: ['examiner'],
        issuedAt: '2026-12-07T11:00:00.000Z',
        signatures: 1,
        workers: [
          {
            employee: { id: 'e5', lastName: 'Lăcătușu', firstName: 'Vasile' },
            agreement: { state: 'signed_electronically', signedAt: '2026-09-12T08:00:00Z' },
            requests: [{ id: 'req-7', slot: 'examiner', issuedAt: '2026-12-07T11:00:00.000Z' }],
          },
        ],
      },
      {
        id: 'sig-row-4',
        kind: 'training',
        client: { id: IDS.thirdClientId, name: 'Veloce Cafe SRL' },
        domain: 'ssm',
        phase: 'periodic',
        test: null,
        day: '2026-12-04',
        slots: ['verifier'],
        issuedAt: '2026-12-04T10:15:00.000Z',
        signatures: 2,
        workers: [
          {
            employee: { id: 'e6', lastName: 'Popescu', firstName: 'Ion' },
            agreement: { state: 'signed_electronically', signedAt: '2026-09-01T08:00:00Z' },
            requests: [{ id: 'req-8', slot: 'verifier', issuedAt: '2026-12-04T10:15:00.000Z' }],
          },
          {
            employee: { id: 'e7', lastName: 'Ionescu', firstName: 'Ana' },
            agreement: { state: 'signed_electronically', signedAt: '2026-09-01T08:00:00Z' },
            requests: [{ id: 'req-9', slot: 'verifier', issuedAt: '2026-12-04T10:15:00.000Z' }],
          },
        ],
      },
    ],
    page: 1,
    pageSize: 25,
    total: 4,
    unfilteredTotal: 4,
    signatures: 9,
    unfilteredSignatures: 9,
  };
}

export function buildRiskLibrary() {
  const items = [
    {
      id: 'rp-1',
      name: 'Sudor electric și oxiacetilenic',
      globalRiskLevel: 3.64,
      factorCount: 24,
      unacceptableFactorCount: 5,
      sheetCount: 4,
      clientCount: 3,
      updatedAt: '2026-12-04T10:00:00.000Z',
    },
    {
      id: 'rp-2',
      name: 'Șofer distribuție marfă',
      globalRiskLevel: 3.41,
      factorCount: 19,
      unacceptableFactorCount: 3,
      sheetCount: 9,
      clientCount: 7,
      updatedAt: '2026-11-29T14:30:00.000Z',
    },
    {
      id: 'rp-3',
      name: 'Brutar · coacere și panificație',
      globalRiskLevel: 3.22,
      factorCount: 17,
      unacceptableFactorCount: 2,
      sheetCount: 6,
      clientCount: 4,
      updatedAt: '2026-12-02T09:15:00.000Z',
    },
    {
      id: 'rp-4',
      name: 'Lucrător în atelier mecanic',
      globalRiskLevel: 3.36,
      factorCount: 21,
      unacceptableFactorCount: 4,
      sheetCount: 5,
      clientCount: 4,
      updatedAt: '2026-11-21T16:00:00.000Z',
    },
    {
      id: 'rp-5',
      name: 'Patiser · laborator',
      globalRiskLevel: 2.94,
      factorCount: 14,
      unacceptableFactorCount: 1,
      sheetCount: 5,
      clientCount: 3,
      updatedAt: '2026-11-18T11:20:00.000Z',
    },
    {
      id: 'rp-6',
      name: 'Lucrător comercial · vânzător',
      globalRiskLevel: 2.71,
      factorCount: 12,
      unacceptableFactorCount: 0,
      sheetCount: 14,
      clientCount: 11,
      updatedAt: '2026-11-15T08:45:00.000Z',
    },
    {
      id: 'rp-7',
      name: 'Lucrător de birou (T.E.S.A.)',
      globalRiskLevel: 2.58,
      factorCount: 11,
      unacceptableFactorCount: 0,
      sheetCount: 18,
      clientCount: 16,
      updatedAt: '2026-12-01T13:10:00.000Z',
    },
  ].map((item) => ({
    ...item,
    archivedAt: null,
    inUse: item.sheetCount > 0,
    createdAt: '2026-10-10T09:00:00.000Z',
  }));

  return { items, page: 1, pageSize: 25, total: items.length, unfilteredTotal: items.length };
}

export function buildLegislationActs() {
  const acts = [
    {
      id: 'act-1',
      name: 'Legea nr. 319/2006',
      subject: 'Legea securității și sănătății în muncă',
      portalId: 73772,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2026-11-10',
      lastConsolidatedOn: '2026-11-10',
      lastAmendingAct: 'Legea nr. 207/2026',
      domains: ['ssm'],
      citedIn: { documents: 19, quotes: 46 },
      openChange: null,
    },
    {
      id: 'act-2',
      name: 'H.G. nr. 1425/2006',
      subject: 'Normele metodologice de aplicare a Legii nr. 319/2006',
      portalId: 76335,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2026-09-01',
      lastConsolidatedOn: '2026-09-01',
      lastAmendingAct: 'H.G. nr. 259/2022',
      domains: ['ssm'],
      citedIn: { documents: 16, quotes: 39 },
      openChange: null,
    },
    {
      id: 'act-3',
      name: 'Legea nr. 307/2006',
      subject: 'Privind apărarea împotriva incendiilor (republicată)',
      portalId: 215814,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2026-08-14',
      lastConsolidatedOn: '2026-08-14',
      lastAmendingAct: 'Legea nr. 142/2026',
      domains: ['su'],
      citedIn: { documents: 15, quotes: 31 },
      openChange: null,
    },
    {
      id: 'act-4',
      name: 'O.M.A.I. nr. 163/2007',
      subject: 'Normele generale de apărare împotriva incendiilor',
      portalId: 80622,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2025-05-20',
      lastConsolidatedOn: '2025-05-20',
      lastAmendingAct: null,
      domains: ['su'],
      citedIn: { documents: 14, quotes: 28 },
      openChange: null,
    },
    {
      id: 'act-5',
      name: 'O.M.A.I. nr. 712/2005',
      subject: 'Dispoziții generale privind instruirea salariaților în domeniul SU',
      portalId: 63201,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2024-03-10',
      lastConsolidatedOn: '2024-03-10',
      lastAmendingAct: null,
      domains: ['su'],
      citedIn: { documents: 7, quotes: 18 },
      openChange: null,
    },
    {
      id: 'act-6',
      name: 'O.U.G. nr. 195/2002',
      subject: 'Privind circulația pe drumurile publice (republicată)',
      portalId: 74028,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2026-11-06',
      lastConsolidatedOn: '2026-11-06',
      lastAmendingAct: 'Legea nr. 207/2026',
      domains: ['ssm'],
      citedIn: { documents: 2, quotes: 4 },
      openChange: null,
    },
    {
      id: 'act-7',
      name: 'H.G. nr. 355/2007',
      subject: 'Privind supravegherea sănătății lucrătorilor',
      portalId: 82210,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2023-01-19',
      lastConsolidatedOn: '2023-01-19',
      lastAmendingAct: null,
      domains: ['ssm'],
      citedIn: { documents: 6, quotes: 11 },
      openChange: null,
    },
    {
      id: 'act-8',
      name: 'H.G. nr. 971/2006',
      subject: 'Cerințele minime pentru semnalizarea de securitate și/sau sănătate',
      portalId: 74910,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2015-06-01',
      lastConsolidatedOn: '2015-06-01',
      lastAmendingAct: null,
      domains: ['ssm', 'su'],
      citedIn: { documents: 4, quotes: 9 },
      openChange: null,
    },
    {
      id: 'act-9',
      name: 'H.G. nr. 1048/2006',
      subject: 'Utilizarea echipamentelor individuale de protecție la locul de muncă',
      portalId: 75012,
      portalStatus: 'in_force',
      verifiedConsolidatedOn: '2022-01-11',
      lastConsolidatedOn: '2022-01-11',
      lastAmendingAct: null,
      domains: ['ssm'],
      citedIn: { documents: 5, quotes: 8 },
      openChange: null,
    },
  ].map((a) => ({
    ...a,
    lastCheckedAt: '2026-12-10T01:12:00.000Z',
    checkedByHandOn: null,
  }));

  return {
    acts: { items: acts },
    latestRun: {
      run: {
        id: 'run-1',
        startedAt: '2026-12-10T01:10:00.000Z',
        finishedAt: '2026-12-10T01:12:14.000Z',
        status: 'succeeded',
        actsChecked: 64,
        changesFound: 0,
        actsSkipped: 0,
        errors: null,
      },
    },
    behindSummary: {
      counts: { occupational_safety: 3, fire_safety: 2 },
      running: [],
    },
  };
}

export function buildLegislationChangeDetail() {
  return {
    change: {
      id: IDS.changeId,
      act: {
        id: 'act-6',
        name: 'O.U.G. nr. 195/2002',
        portalId: 74028,
        subject: 'Privind circulația pe drumurile publice (republicată)',
      },
      seenAt: '2026-11-08T01:14:00.000Z',
      consolidatedOn: '2026-11-06',
      amendingAct: 'Legea nr. 207/2026',
      resolution: 'template_version',
      resolvedAt: '2026-11-12T10:30:00.000Z',
      resolvedByNote:
        'Art. 36 alin. (2) a fost actualizat cu obligația purtării centurii și pe locurile din spate în microbuzele de transport persoane.',
      outcome: 'quote_differs',
      comparedWith: '2025-12-01',
      assessedAt: '2026-11-08T01:16:00.000Z',
      amendingActs: [{ name: 'Legea nr. 207/2026', adoptedOn: '2026-11-03', portalId: 291405 }],
      amendedUnits: [
        {
          unit: 'Art. 36 alin. (2)',
          operation: 'modified',
          date: '2026-11-06',
          amendingAct: 'Legea nr. 207/2026',
        },
      ],
      passages: [
        {
          id: 'pas-1',
          templateFile: 'general_training_material',
          document: {
            typeKey: 'general_training_material',
            title: 'Material de instruire introductiv-generală',
          },
          citationForm: 'quote',
          locator: 'Capitolul IV · Circulația pe drumurile publice',
          unit: 'Art. 36 alin. (2)',
          status: 'changed',
          oldText:
            'Conducătorii și ocupanții locurilor din autovehicule prevăzute cu centuri de siguranță sunt obligați să le poarte în timpul circulației pe drumurile publice.',
          newText:
            'Conducătorii și ocupanții tuturor locurilor din autovehicule, inclusiv ai microbuzelor de transport persoane prevăzute cu centuri de siguranță omologate, sunt obligați să le poarte pe toată durata deplasării pe drumurile publice.',
          hunks: [
            {
              before: 'Conducătorii și ocupanții ',
              old: 'locurilor din autovehicule prevăzute cu centuri de siguranță',
              new: 'tuturor locurilor din autovehicule, inclusiv ai microbuzelor de transport persoane prevăzute cu centuri de siguranță omologate,',
              after: ' sunt obligați să le poarte ',
            },
            {
              before: 'sunt obligați să le poarte ',
              old: 'în timpul circulației',
              new: 'pe toată durata deplasării',
              after: ' pe drumurile publice.',
            },
          ],
        },
      ],
      updatedDocuments: [
        {
          typeKey: 'general_training_material',
          title: 'Material de instruire introductiv-generală',
          set: 'occupational_safety',
          version: 4,
          note: 'Actualizare Art. 36 alin. (2) din O.U.G. nr. 195/2002 (Legea nr. 207/2026)',
          registeredAt: '2026-11-12T10:30:00.000Z',
        },
      ],
      citedBy: [
        {
          typeKey: 'general_training_material',
          title: 'Material de instruire introductiv-generală',
          set: 'occupational_safety',
        },
      ],
      behind: {
        documents: 3,
        clients: 3,
        types: [
          {
            typeKey: 'general_training_material',
            title: 'Material de instruire introductiv-generală',
            set: 'occupational_safety',
            count: 3,
          },
        ],
      },
    },
  };
}

export function buildWorkAccidentCase() {
  const victims = [
    {
      id: IDS.victimId,
      person: { type: 'employee' as const, employeeId: IDS.employeeId },
      displayName: 'Badea Ion',
      consequence: 'temporary_incapacity' as const,
      incapacityPeriods: [
        {
          startedOn: '2026-12-03',
          endedOn: '2026-12-14',
          outcome: null,
        },
      ],
      registration: { type: 'client' as const },
      workerFacts: {
        corCode: '751201',
        citizenship: 'română',
        firstEmploymentOn: '2014-05-10',
        occupationStartedOn: '2019-06-18',
        maritalStatus: 'married' as const,
        childrenInCare: 2,
        minorChildrenInCare: 2,
        otherDependants: 0,
      },
      workerFactsOverride: {},
    },
  ];

  const suggestedRoute = suggestWorkAccidentRoute('accident', victims);
  const base = {
    id: IDS.caseId,
    clientId: IDS.clientId,
    kind: 'accident' as const,
    start: 'event' as const,
    occurredAt: '2026-12-03T06:40:00.000Z',
    place: {
      type: 'client_workplace' as const,
      workplaceId: IDS.workplaceId,
      name: 'Sediu și laborator panificație',
      countyCode: 'SB' as const,
      archived: false,
    },
    exactPlace: 'Secția panificație · lângă cuptorul rotativ nr. 2',
    description:
      'La scoaterea căruciorului de tăvi din cuptorul rotativ, roata din față a blocat pe pragul de trecere, iar lucrătorul a suferit o entorsă la glezna dreaptă.',
    suggestedRoute,
    route: suggestedRoute,
    routeOverride: null,
    ending: 'none' as const,
    hoursWorked: 2,
    shiftsWorked: 1,
    unitCaen: '1071',
    ownershipForm: 'private' as const,
    sceneChanged: false,
    minorStatementsTaken: false,
    minorDossierRequested: false,
    missingPersonCourtRuled: false,
    closedAt: null,
    deletingAt: null,
    availableEndings: [],
    triggers: {
      investigationEndedOn: null,
      dossierReturnedOn: null,
      itmApprovalReceivedOn: null,
      itmReportReceivedOn: null,
    },
    sendings: [
      {
        id: 'snd-1',
        step: 'communication' as const,
        victimId: null,
        sentOn: '2026-12-03',
        recipient: 'ITM Sibiu',
        channel: 'online_form' as const,
        registrationNumber: 'SB-4821/03.12.2026',
        answer: null,
        answerNote: null,
        evidenceFileIds: [],
        documentRevisionIds: [],
        createdAt: '2026-12-03T08:15:00.000Z',
      },
    ],
    files: [
      {
        id: 'ev-1',
        purpose: 'medical_certificate' as const,
        dossierSection: 'g' as const,
        title: 'Certificat de concediu medical CCMAB 1849203',
        fileName: 'certificat-medical-badea-ion.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 248100,
        state: 'kept' as const,
        uploadedAt: '2026-12-03T10:10:00.000Z',
      },
      {
        id: 'ev-2',
        purpose: 'scene_photo' as const,
        dossierSection: 'c' as const,
        title: 'Fotografii loc eveniment · cuptor nr. 2',
        fileName: 'poza-cuptor-2.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 842000,
        state: 'kept' as const,
        uploadedAt: '2026-12-03T09:05:00.000Z',
      },
    ],
    commission: [
      {
        id: 'cm-1',
        role: 'chair' as const,
        person: { type: 'member' as const, userId: IDS.userId },
        fullName: 'Andreea Popescu',
        jobTitle: 'Inspector SSM',
      },
      {
        id: 'cm-2',
        role: 'member' as const,
        person: { type: 'other' as const },
        fullName: 'Ioana Mureșan',
        jobTitle: 'Administrator',
      },
    ],
    commissionWarnings: [],
    statements: [
      {
        id: 'st-1',
        role: 'victim' as const,
        state: 'filed' as const,
        declarant: {
          type: 'employee' as const,
          employeeId: IDS.employeeId,
          fullName: 'Badea Ion',
          jobTitle: 'Brutar',
        },
        channel: 'portal' as const,
        requestedAt: '2026-12-04T08:00:00.000Z',
        signedAt: '2026-12-04T11:20:00.000Z',
        filedAt: '2026-12-05T09:00:00.000Z',
      },
      {
        id: 'st-2',
        role: 'witness' as const,
        state: 'signed' as const,
        declarant: {
          type: 'employee' as const,
          employeeId: '80000000-0000-4000-8000-000000000002',
          fullName: 'Coman Daniela',
          jobTitle: 'Patiser',
        },
        channel: 'portal' as const,
        requestedAt: '2026-12-04T08:05:00.000Z',
        signedAt: '2026-12-06T14:40:00.000Z',
        filedAt: null,
      },
    ],
    createdBy: { id: IDS.userId, fullName: 'Andreea Popescu' },
    createdAt: '2026-12-03T07:30:00.000Z',
    updatedAt: '2026-12-09T14:00:00.000Z',
    victims,
  };

  const records = [
    {
      step: 'communication' as const,
      victimId: null,
      completedAt: '2026-12-03T08:15:00.000Z',
      note: null,
      extendedDueOn: null,
    },
    {
      step: 'commission_decision' as const,
      victimId: null,
      completedAt: '2026-12-03T11:00:00.000Z',
      note: null,
      extendedDueOn: null,
    },
    {
      step: 'scene_note' as const,
      victimId: null,
      completedAt: '2026-12-03T12:30:00.000Z',
      note: null,
      extendedDueOn: null,
    },
  ];

  const steps = workAccidentStepStates(base, records, FIXED_NOW);
  const fullCase = {
    ...base,
    steps,
    nextStep: nextWorkAccidentStep(steps),
    nearestDeadline: nearestWorkAccidentDeadline(steps),
  };

  return {
    caseResponse: { case: fullCase },
    documentsResponse: {
      documents: [],
      dossierIndex: { status: 'not_built', entries: [] },
      dossierItems: [],
      missingDossierItems: [],
    },
    fiamResponse: {
      victimId: IDS.victimId,
      route: suggestedRoute,
      itmReport: null,
      incapacityOutcome: 'ongoing',
      derived: { citizenship: 'română', citizenshipSource: 'worker_facts' },
      gaps: { worker: [], case: [], fiam: [] },
      answers: {},
      caseAnswers: {},
      ready: false,
    },
    statementsResponse: {
      canFile: true,
      candidates: [],
      statements: [
        {
          id: 'st-1',
          role: 'victim',
          state: 'in_dossier',
          declarantName: 'Badea Ion',
          employeeId: IDS.employeeId,
          agreement: 'ready',
          declarantJobTitle: 'Brutar',
          outsideEmployerName: null,
          victimId: IDS.victimId,
          requestedAt: '2026-12-04T08:00:00.000Z',
          notifiedAt: '2026-12-04T08:00:05.000Z',
          notifiedChannel: 'sms',
          notifiedAddressHint: '0742 ••• 115',
          signedAt: '2026-12-04T11:20:00.000Z',
          filedAt: '2026-12-05T09:00:00.000Z',
          filedByName: 'Andreea Popescu',
          voidedAt: null,
          voidedReason: null,
          files: ['signed', 'typed_copy'],
          correctionReportedAt: null,
        },
        {
          id: 'st-2',
          role: 'witness',
          state: 'signed',
          declarantName: 'Coman Daniela',
          employeeId: '80000000-0000-4000-8000-000000000002',
          agreement: 'ready',
          declarantJobTitle: 'Patiser',
          outsideEmployerName: null,
          victimId: null,
          requestedAt: '2026-12-04T08:05:00.000Z',
          notifiedAt: '2026-12-04T08:05:04.000Z',
          notifiedChannel: 'sms',
          notifiedAddressHint: '0742 ••• 318',
          signedAt: '2026-12-06T14:40:00.000Z',
          filedAt: null,
          filedByName: null,
          voidedAt: null,
          voidedReason: null,
          files: ['signed', 'typed_copy'],
          correctionReportedAt: null,
        },
      ],
    },
  };
}

export function buildPortalFixtures() {
  const me = {
    participations: [
      {
        participantId: IDS.participantId,
        organizationName: 'Popescu Prevenție SRL',
        clientId: IDS.clientId,
        clientName: 'Brutăria Spicul Auriu SRL',
        kind: 'employee',
        employeeId: IDS.employeeId,
        fullName: 'Badea Ion',
        noticeVersion: currentPrivacyNoticeVersion,
        language: 'ro',
      },
    ],
  };

  const training = {
    ssm: {
      state: 'current',
      dueOn: '2027-06-01',
      lastPeriodicOn: '2026-12-01',
      intervalMonths: 6,
      intervalSource: 'client',
    },
    su: {
      state: 'current',
      dueOn: '2027-06-01',
      lastPeriodicOn: '2026-12-01',
      intervalMonths: 6,
      intervalSource: 'client',
    },
  };

  const employeeData = {
    employee: {
      lastName: 'Badea',
      firstName: 'Ion',
      employeeNumber: '5',
      contractTitle: 'Brutar',
      position: 'Brutar',
      workplace: 'Secția panificație',
      hiredAt: '2019-06-18',
      homeAddress: 'Sibiu, Str. Semaforului nr. 18, ap. 4',
      residenceAddress: null,
      birthDate: '1988-04-12',
      birthPlace: 'Sibiu',
      bloodGroup: 'A(II)',
      rhFactor: '+',
      qualification: 'Brutar-patiser',
      education: 'Liceu',
      authorizations: null,
      commuteRoute: 'Str. Semaforului – Calea Dumbrăvii – Str. Morilor',
      commuteMeans: ['public_transport'],
      commuteMeansOther: null,
      commuteMinutes: 20,
    },
    training,
    client: { name: 'Brutăria Spicul Auriu SRL' },
    provider: { name: 'Popescu Prevenție SRL', phone: '0722 418 900' },
  };

  const trainingRecords = {
    items: [
      {
        id: 'tr-1',
        domain: 'ssm',
        phase: 'periodic',
        heldOn: '2026-12-01',
        durationMinutes: 120,
        material: 'Instrucțiuni proprii pentru lucrul la cuptoarele de panificație și malaxoare.',
        trainer: { name: 'Ioana Mureșan', jobTitle: 'Administrator' },
        verifier: { name: 'Andreea Popescu', jobTitle: 'Inspector SSM' },
        supplementaryReason: null,
        source: 'app',
        occupation: 'Brutar',
        admission: null,
        slots: [
          {
            slot: 'trainee',
            state: 'signed',
            signedAt: '2026-12-01T10:15:00.000Z',
            signerName: 'Badea Ion',
            signerJobTitle: 'Brutar',
          },
        ],
      },
      {
        id: 'tr-2',
        domain: 'su',
        phase: 'periodic',
        heldOn: '2026-12-01',
        durationMinutes: 60,
        material:
          'Prevenirea și stingerea incendiilor în secția de panificație; folosirea stingătoarelor P6.',
        trainer: { name: 'Andreea Popescu', jobTitle: 'Cadru tehnic PSI' },
        verifier: null,
        supplementaryReason: null,
        source: 'app',
        occupation: 'Brutar',
        admission: null,
        slots: [
          {
            slot: 'trainee',
            state: 'signed',
            signedAt: '2026-12-01T10:16:00.000Z',
            signerName: 'Badea Ion',
            signerJobTitle: 'Brutar',
          },
        ],
      },
    ],
    training,
  };

  const sheets = {
    ssm: { ready: true, missing: [], stored: true, sequences: [1], versions: {} },
    su: { ready: true, missing: [], stored: true, sequences: [1], versions: {} },
  };

  const signatureRequests = {
    items: [
      {
        id: 'psr-1',
        kind: 'training',
        label: 'Instruire periodică SSM',
        slot: 'trainee',
        issuedAt: '2026-12-08T09:00:00.000Z',
        signerName: 'Badea Ion',
        employee: { id: IDS.employeeId, lastName: 'Badea', firstName: 'Ion' },
        record: {
          id: 'tr-sign-1',
          employee: { id: IDS.employeeId, lastName: 'Badea', firstName: 'Ion' },
          domain: 'ssm',
          phase: 'periodic',
          heldOn: '2026-12-08',
          durationMinutes: 90,
          material:
            'Instrucțiuni proprii pentru utilizarea cuptorului rotativ și a malaxorului de aluat.',
          trainer: { name: 'Andreea Popescu', jobTitle: 'Inspector SSM' },
          verifier: null,
          supplementaryReason: null,
          occupation: 'Brutar',
          admission: null,
        },
        testSheet: null,
        agreement: { state: 'generated', signedAt: null },
      },
      {
        id: 'psr-2',
        kind: 'training',
        label: 'Instruire periodică SU',
        slot: 'trainee',
        issuedAt: '2026-12-08T09:05:00.000Z',
        signerName: 'Badea Ion',
        employee: { id: IDS.employeeId, lastName: 'Badea', firstName: 'Ion' },
        record: {
          id: 'tr-sign-2',
          employee: { id: IDS.employeeId, lastName: 'Badea', firstName: 'Ion' },
          domain: 'su',
          phase: 'periodic',
          heldOn: '2026-12-08',
          durationMinutes: 60,
          material:
            'Prevenirea și stingerea incendiilor în secția de panificație; folosirea stingătoarelor.',
          trainer: { name: 'Andreea Popescu', jobTitle: 'Cadru tehnic PSI' },
          verifier: null,
          supplementaryReason: null,
          occupation: 'Brutar',
          admission: null,
        },
        testSheet: null,
        agreement: { state: 'generated', signedAt: null },
      },
    ],
  };

  const agreementState = {
    agreement: {
      id: 'agr-1',
      state: 'generated',
      employeeId: IDS.employeeId,
      employeeName: 'Badea Ion',
      employeeSignedAt: null,
      employerSignedAt: null,
      version: 2,
      needsResign: false,
    },
    unavailable: null,
  };

  const tests = {
    ssm: {
      status: {
        state: 'pending',
        awaitingTest: 'hiring',
        lastPassedOn: null,
        dueOn: null,
      },
      results: [],
      attempts: [],
      inProgress: {
        id: 'attempt-1',
        domain: 'ssm',
        test: 'hiring',
        startedAt: '2026-12-10T07:10:00.000Z',
        total: 10,
        questions: [
          {
            questionId: 'q-1',
            text: 'Ce înseamnă un indicator de securitate de formă rotundă, cu margine și bandă diagonală roșii și pictogramă neagră pe fond alb?',
            options: [
              { text: 'O obligație, de exemplu purtarea unui echipament de protecție' },
              { text: 'O interdicție: ceea ce arată pictograma nu este permis' },
              { text: 'O cale de evacuare sau un loc de prim ajutor' },
            ],
            chosen: [],
          },
          ...Array.from({ length: 9 }, (_, i) => ({
            questionId: `q-${i + 2}`,
            text: `Întrebarea ${i + 2}`,
            options: [{ text: 'Varianta A' }, { text: 'Varianta B' }, { text: 'Varianta C' }],
            chosen: [],
          })),
        ],
      },
    },
    su: {
      status: { state: 'passed', awaitingTest: null, lastPassedOn: '2026-11-12', dueOn: null },
      results: [],
      attempts: [],
      inProgress: null,
    },
  };

  const statementDetail = {
    statement: {
      id: IDS.statementId,
      role: 'witness',
      state: 'requested',
      occurredAt: '2026-12-03T06:40:00.000Z',
      requestedAt: '2026-12-04T08:00:00.000Z',
      requestedByName: 'Andreea Popescu',
      signedAt: null,
      clientName: 'Brutăria Spicul Auriu SRL',
      event: {
        occurredAt: '2026-12-03T06:40:00.000Z',
        place: 'Secția panificație, Str. Morilor nr. 14, Sibiu',
        involved: ['Badea Ion'],
      },
      declarant: {
        lastName: 'Coman',
        firstName: 'Daniela',
        cnp: null,
        birthDate: '1991-06-22',
        birthPlace: 'Sibiu',
        homeAddress: 'Sibiu, Str. Calea Cisnădiei nr. 28, ap. 6',
        profession: 'Patiser',
        employer: 'Brutăria Spicul Auriu SRL',
        employedSince: '2021-01-18',
        jobTitle: 'Patiser',
        workplace: 'Laborator patiserie',
      },
      draft: {
        parentOneFirstName: 'Gheorghe',
        parentTwoFirstName: 'Elena',
        idDocumentType: 'ci',
        idDocumentSeries: 'SB',
        idDocumentNumber: '842910',
        idDocumentIssuer: 'SPCLEP Sibiu',
        idDocumentIssuedOn: '2022-07-14',
        missingWorkerFields: {},
        declaredDetails: {
          birthCounty: 'Sibiu',
          domicile: {
            county: 'Sibiu',
            locality: 'Sibiu',
            sector: null,
            street: 'Calea Cisnădiei',
            number: '28',
            block: null,
            entrance: null,
            floor: '2',
            apartment: '6',
          },
          notApplicable: [],
        },
        statementText:
          'În jurul orei 08:40 mă aflam lângă masa de lucru din laborator. Am văzut când roata căruciorului de tăvi s-a blocat în pragul de la cuptorul nr. 2, iar colegul Badea Ion a călcat strâmb și a cerut ajutor.',
      },
      idPhotoUploaded: false,
      idReadsRemaining: 5,
      correctionReportedAt: null,
      signing: { channel: 'sms', addressHint: '0742 ••• 318', blocked: null },
    },
  };

  const accidentDocuments = {
    items: [
      {
        caseId: IDS.caseId,
        occurredAt: '2026-12-03T06:40:00.000Z',
        documents: [
          {
            id: 'ad-1',
            kind: 'statement',
            statementNumber: null,
          },
        ],
      },
    ],
  };

  const studyCard = {
    explanations: [
      'Indicatoarele de interdicție au formă rotundă, margine și bandă diagonală roșii și pictogramă neagră pe fond alb.',
    ],
    materialAvailable: true,
    materialIssuedOn: '2026-11-18',
  };

  return {
    me,
    employeeData,
    trainingRecords,
    sheets,
    signatureRequests,
    agreementState,
    tests,
    studyCard,
    statementDetail,
    accidentDocuments,
  };
}

export function buildRadar(): RadarListResponse {
  const firms = [
    [
      'Atelierul de Stejar SRL',
      'Cluj-Napoca',
      3,
      '3100',
      'atelier',
      '0742 ••• 816',
      46.792,
      23.611,
    ],
    ['Pâinea din Deal SRL', 'Florești', 8, '1071', null, '0264 ••• 327', 46.746, 23.49],
    ['Fir de In SRL', 'Baciu', 6, '1392', 'firdein', null, 46.8, 23.528],
    ['Nord Instal Grup SRL', 'Cluj-Napoca', 4, '4322', 'instal', '0728 ••• 459', 46.754, 23.639],
    ['Livadă și Livadă SRL', 'Feleacu', 7, '0124', null, null, 46.713, 23.617],
    ['Ceramica de Someș SRL', 'Cluj-Napoca', 5, '2341', null, null, 46.774, 23.658],
    ['Brutăria din Apuseni SRL', 'Cluj-Napoca', 4, '1071', null, null, 46.748, 23.548],
    ['Atelierul de Pânză SRL', 'Cluj-Napoca', 6, '1392', null, null, 46.818, 23.565],
    ['Lemn și Formă SRL', 'Cluj-Napoca', 7, '3100', null, null, 46.794, 23.671],
  ] as const;
  const items = firms.map(
    ([name, locality, distanceKm, caenCode, email, phone, lat, lon], index) => {
      const registeredOn = `2026-12-0${9 - index}`;
      return {
        cui: String(59000120 + index),
        name,
        locality,
        distanceKm,
        legalForm: 'SRL',
        countyCode: 'CJ',
        addressLine: null,
        position: { lat, lon, precision: 'exact' },
        contacts: {
          phone,
          phoneSource: phone ? 'onrc' : null,
          phoneShared: false,
          email: email && `${email}@example.com`,
          emailSource: email ? 'onrc' : null,
          website: null,
          websiteSource: null,
        },
        signals: [
          {
            kind: 'firma_noua',
            source: 'onrc',
            sourceUrl: null,
            strength: 2,
            happenedOn: registeredOn,
            facts: { registeredOn, caenCode },
          },
        ],
        latestSignalOn: registeredOn,
        isNew: index < 2,
        existing: null,
        dismissedAt: null,
      } satisfies RadarListResponse['items'][number];
    }
  );
  return {
    items,
    page: 1,
    pageSize: 25,
    total: items.length,
    points: items.map(({ cui, position, signals }) => ({
      cui,
      ...position,
      kind: signals[0]!.kind,
    })),
    settings: { countyCodes: ['CJ'], office: { lat: 46.77, lon: 23.59 }, disabledKinds: [] },
    newSince: '2026-12-07T12:00:00Z',
  };
}

const itmClients = [
  [
    '20000000-0000-4000-8000-000000000001',
    'Brutăria Spicul Auriu SRL',
    '1071',
    14,
    14,
    10,
    5,
    2,
    '15.03.2025',
  ],
  [
    '20000000-0000-4000-8000-000000000002',
    'Atelier Nord SRL',
    '2562',
    23,
    21,
    12,
    6,
    0,
    '02.09.2024',
  ],
  ['20000000-0000-4000-8000-000000000003', 'Veloce Cafe SRL', '5630', 8, 8, 4, 2, 0, '11.01.2026'],
  [
    '20000000-0000-4000-8000-000000000004',
    'Lactate Câmpia SRL',
    '1051',
    41,
    38,
    16,
    8,
    3,
    '20.05.2025',
  ],
  [
    '20000000-0000-4000-8000-000000000005',
    'Transcarpatic Logistic SA',
    '4941',
    67,
    59,
    22,
    11,
    3,
    '07.10.2023',
  ],
  [
    '20000000-0000-4000-8000-000000000006',
    'Clinica Dentară Zâmbet SRL',
    '8623',
    11,
    11,
    6,
    3,
    0,
    '18.02.2025',
  ],
  [
    '20000000-0000-4000-8000-000000000007',
    'Ferma Valea Someșului SRL',
    '0150',
    19,
    17,
    8,
    4,
    0,
    '01.04.2025',
  ],
] as const;

const itmAccidentClient = 'Transcarpatic Logistic SA';
const itmEndedClient = 'Ferma Valea Someșului SRL';

const itmHolder = { accountId: IDS.userId, name: 'Andreea Popescu' };
const itmHead = { accountId: '10000000-0000-4000-8000-000000000003', name: 'Mihai Rusu' };

function itmCell<Value extends string | number | null>(value: Value, source: string | null) {
  return { value, computed: value, source, overridden: false };
}

const itmNoEvent = 'niciun eveniment în semestru';

const itmTyped = { value: null, computed: null, source: null, overridden: false };

const itmCount = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export function buildItmReportList(): ItmReportListResponse {
  return {
    items: [
      { semester: { year: 2026, half: 2 }, deadline: '2027-01-15', state: 'draft', sentOn: null },
      {
        semester: { year: 2026, half: 1 },
        deadline: '2026-07-15',
        state: 'sent',
        sentOn: '2026-07-09',
      },
    ],
  };
}

export function buildItmReport(variant: 'draft' | 'signing'): { report: ItmReport } {
  const rows = itmClients.map(
    ([clientId, name, caen, employees, participants, hours, trainings, documents, since]) => {
      const accident = name === itmAccidentClient;
      const points = [...(documents ? [1, 2] : []), 7, ...(accident ? [22, 23] : [])];
      const seen = [
        documents && itmCount(documents, 'document emis', 'documente emise'),
        itmCount(trainings, 'instruire', 'instruiri'),
        accident && itmCount(3, 'etapă de accident încheiată', 'etape de accident încheiate'),
      ].filter(Boolean);
      return {
        clientId,
        included: true,
        includedComputed: true,
        inclusionSource:
          name === itmEndedClient ? `contract ${since} – 30.11.2026` : `contract din ${since}`,
        cells: {
          activities: itmCell(
            `Art. 15 alin. (1) pct. ${points.join(', ')} din H.G. 1425/2006`,
            seen.join(', ')
          ),
          beneficiary: itmCell(name, 'denumirea clientului'),
          caen: itmCell(caen, 'codul CAEN al clientului'),
          employees: itmCell(employees, 'lucrători la 31 decembrie'),
          participants: itmCell(participants, 'lucrători instruiți sau testați SSM în semestru'),
          eventsYes: itmCell(accident ? 1 : 0, 'suma coloanelor 8–12'),
          eventsNo: itmCell(0, 'X când coloana 6 e 0'),
          minorAccidents: itmCell(0, itmNoEvent),
          workAccidents: itmCell(accident ? 1 : 0, accident ? '1 dosar în semestru' : itmNoEvent),
          commuteAccidents: itmCell(0, itmNoEvent),
          dangerousIncidents: itmCell(0, itmNoEvent),
          occupationalDiseases: itmTyped,
          cause: itmCell(
            accident ? 'Alunecare la descărcarea mărfii' : null,
            accident ? 'cauzele alese în FIAM' : 'niciun accident al clientului în semestru'
          ),
          people: itmCell(
            'Andreea Popescu, Mihai Rusu',
            'membrii care au instruit sau au emis documente'
          ),
          hours: itmCell(hours, `${itmCount(trainings, 'instruire', 'instruiri')}, ${hours} h`),
          controls: itmTyped,
          remarks: itmTyped,
        },
      };
    }
  );
  const ro = new Intl.Collator('ro');
  rows.sort((a, b) => ro.compare(a.cells.beneficiary.value, b.cells.beneficiary.value));
  const report: ItmReport = {
    semester: { year: 2026, half: 2 },
    format: 'standard',
    defaultFormat: 'standard',
    offeredFormats: ['standard'],
    deadline: '2027-01-15',
    state: 'draft',
    sentOn: null,
    registrationNumber: null,
    frozenAt: null,
    signing: null,
    voidedSigning: null,
    reportNumber: '3',
    reportDate: '2027-01-08',
    header: {
      organizationName: 'Popescu Prevenție SRL',
      countyCode: 'CJ',
      locality: 'Cluj-Napoca',
      addressLine: 'Str. Observatorului nr. 34',
      postalCode: '400363',
      phone: '0722 418 900',
      email: 'andreea@popescu-preventie.ro',
      cui: 'RO38214765',
      tradeRegisterNumber: 'J12/2841/2017',
      tradeRegisterDate: '2017-09-14',
      authorizationCertificateNumber: '418',
      authorizationCertificateDate: '2018-02-20',
      legalRepresentativeName: 'Andreea Popescu',
      legalRepresentativeRole: 'administrator',
      headOfServiceName: 'Mihai Rusu',
      missing: [],
    },
    rows,
    totals: {
      // The standard model marks col. 6 and 7 with an X per row; it has no total for them.
      eventsYes: null,
      eventsNo: null,
      minorAccidents: 0,
      workAccidents: 1,
      commuteAccidents: 0,
      dangerousIncidents: 0,
      occupationalDiseases: 0,
      people: 2,
      hours: itmClients.reduce((sum, client) => sum + client[5], 0),
    },
  };
  if (variant === 'signing') {
    report.frozenAt = '2027-01-08T09:05:00.000Z';
    report.signing = {
      round: 1,
      startedAt: '2027-01-08T09:05:00.000Z',
      complete: false,
      slots: [
        {
          slot: 'legal_representative',
          state: 'signed',
          signer: itmHolder,
          signedAt: '2027-01-08T09:12:00.000Z',
        },
        { slot: 'head_of_service', state: 'pending', signer: itmHead, signedAt: null },
      ],
    };
  }
  return { report };
}
