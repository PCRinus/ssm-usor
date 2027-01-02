import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { person as personOf, setSamples } from '../../tools/set-samples';
import { renderDocument, templatePlaceholders } from '../render';
import { documentText } from '../text';
import {
  bodyOf,
  documentTextOf,
  fireFiles,
  outsideSetFiles,
  questionsOf,
  read,
  setEntries,
} from './read';

// ADR 016: a set of its own, in its own folder, merged with the shared facts, the technician
// and, from stage 2 (ADR 018), the `fire` object only, keeping its names isolated from the
// occupational safety set.
describe('fire-safety set', () => {
  const manifest = { templates: setEntries('fire') };
  const stageOne = manifest.templates
    .filter((entry) => entry.stage === 1)
    .map((entry) => entry.path);
  // Stage 3 (ADR 019) merges the same names, the technician's certificate and authorization too.
  const stageTwo = manifest.templates
    .filter((entry) => entry.stage! >= 2)
    .map((entry) => entry.path);
  const allowed = [
    'branding',
    'client.legalName',
    'client.representativeName',
    'client.representativeRole',
    'fireSafetyTechnician.name',
    'provider.legalName',
    'installationRegister',
    'installationSheets',
    'extinguisherRegister.rows',
    'extinguisherRegister.blankRows',
  ];
  const data = {
    branding: true,
    client: {
      legalName: 'S.C. CLIENT DEMO S.R.L.',
      representativeName: 'Maria POPESCU',
      representativeRole: 'Administrator',
    },
    provider: { legalName: 'S.C. SERVICIU EXTERN S.R.L.' },
    fireSafetyTechnician: { name: 'Dan MARIN' },
    seasonsDecision: true,
    fromTenEmployees: true,
    hasDetectionOrSprinklers: true,
    hasFireSafetyInstallations: true,
    siteSheetInSet: true,
    hasWaterReserve: true,
    representativeIsCoordinator: false,
    controlDecision: true,
    installationRegister: true,
    extinguisherRegister: {
      rows: [
        { type: 'P6 – Pulbere, 6\u00a0kg, nr. inventar 0012', place: 'Magazin – Laborator' },
        { type: 'G5 – Dioxid de carbon (CO₂), 5\u00a0kg', place: 'Depozit' },
      ],
      blankRows: [{}, {}, {}, {}, {}, {}, {}],
    },
    installationSheets: [
      {
        first: true,
        blank: false,
        number: '1',
        name: 'Hidranți interiori – Unul pe nivel',
        place: 'Magazin',
        maintainer: 'S.C. HIDRANȚI DEMO S.R.L.',
      },
      {
        first: false,
        blank: false,
        number: '2',
        name: 'Instalație de detectare, semnalizare și avertizare la incendiu',
        place: 'Depozit',
        maintainer: '',
      },
    ],
  };
  const technician = {
    name: 'Dan MARIN',
    certificate: 'seria A nr. 1234/2024',
    authorization: 'nr. 12 din 15.09.2026, ISU Timiș',
  };
  const person = personOf('Ion VLAD', 'Șef magazin');
  const workplace = {
    first: true,
    name: 'Magazin',
    activity: 'Gelaterie',
    activityRunOn: 'gelaterie',
    address: 'Timișoara, județul Timiș, Str. Lungă 5',
    areaLabel: '120\u00a0m²',
    normLabel: 'Clădiri comerciale (1 buc./200 m²)',
    assemblyPoint: 'Parcarea din spate',
    combustibleMaterials: 'Cartoane',
    ignitionSources: 'Instalația electrică',
    fireRiskEquipment: 'Vitrine frigorifice',
    specificMeasures: 'Vitrinele se opresc noaptea.',
    specificMeasuresRunOn: 'vitrinele se opresc noaptea.',
    extinguishers: [
      { code: 'P6', agentLabel: 'Pulbere', capacityLabel: '6 kg', wheeled: false, count: 2 },
      { code: 'P50', agentLabel: 'Pulbere', capacityLabel: '50 kg', wheeled: true, count: 1 },
    ],
    extinguisherCount: 3,
    otherEquipment: [{ kindLabel: 'Ladă cu nisip', count: 1 }],
    meansByPlace: [
      { place: 'Laborator', means: 'Stingător P6 – Pulbere, 6\u00a0kg', count: 2 },
      { place: 'Curte', means: 'Ladă cu nisip', count: 1 },
      { place: '—', means: 'Stingător P50 – Pulbere, 50\u00a0kg, carosabil', count: 1 },
    ],
    hasPlaces: true,
    installations: [{ kindLabel: 'Hidranți interiori', description: 'Unul pe nivel' }],
    alarmInstallations: [],
    extinguishingInstallations: [{ kindLabel: 'Hidranți interiori', description: 'Unul pe nivel' }],
    hasEmergencyLighting: false,
    hasInstallations: true,
    hasExteriorHydrants: true,
    hasInteriorHydrants: true,
    manager: person,
    firstIntervention: [{ ...person, roleLabel: 'șef echipă de primă intervenție' }],
    firstInterventionNames: 'Ion VLAD',
    interventionLeaderName: 'Ion VLAD',
    smokingPlace: 'în curtea interioară',
  };
  const fire = {
    representativeRoleRunOn: 'administrator',
    schedule: {
      periodicHours: 2,
      periodicLabel: '2 ore',
      administrativeIntervalMonths: 6,
      administrativeIntervalLabel: '6 luni',
      administrativeMonths: 'lunile februarie și august',
      workerIntervalMonths: 3,
      workerIntervalLabel: '3 luni',
      workerMonths: 'lunile februarie, mai, august și noiembrie',
      firstMonth: 2,
      firstMonthLabel: 'februarie',
      dayFrom: 2,
      dayTo: 7,
    },
    staff: {
      administrative: ['Manager magazin'],
      execution: ['Barman'],
      administrativeText: 'Manager magazin',
      executionText: 'Barman',
    },
    coordinator: person,
    interventionLeader: person,
    workplaceManagers: [{ ...person, workplaceName: null }],
    manyWorkplaceManagers: false,
    designated: [person],
    workplaces: [workplace, { ...workplace, first: false, name: 'Depozit' }],
    hasExteriorHydrants: true,
    hasGasExtinguishers: true,
    hasThirdParties: true,
    smoking: {
      policy: 'designated_places',
      forbiddenEverywhere: false,
      designatedPlaces: true,
      place: 'în curtea interioară',
    },
    waste: {
      kinds: ['deșeuri de carton'],
      contractor: 'S.C. ECO S.R.L.',
      collectors: 'muncitorii necalificați și șeful de șantier',
    },
    annualReport: {
      year: 2026,
      periodTitle: 'semestrul II 2026 (raport\u00a0anual)',
      annual: true,
      covered: 'anul 2026',
      next: 'anul 2027',
      decisions: [
        {
          title: 'Decizia privind organizarea apărării împotriva incendiilor',
          reference: 'nr.\u00a04\u00a0SU din 19.01.2026',
        },
        {
          title: 'Decizia privind instruirea în domeniul situațiilor de urgență',
          reference: 'nr.\u00a05\u00a0SU din 19.01.2026',
        },
      ],
      hasDecisions: true,
      laterDecisions: [],
      hasLaterDecisions: false,
      coordinator: 'Ion VLAD, Șef magazin',
      interventionLeader: 'Ion VLAD, Șef magazin',
      workplaceManagers: 'Ion VLAD',
      staff: [
        { label: 'Personal administrativ', posts: 'Contabil', headcount: '2 angajați' },
        { label: 'Personal de execuție', posts: 'Lucrător comercial', headcount: '10 angajați' },
      ],
      headcount: '12 angajați',
      workplaces: [
        {
          name: 'Magazin',
          place: 'Magazin, Timișoara, Str. Lungă 5',
          rows: [
            {
              what: 'Stingător P6 – pulbere, 6\u00a0kg',
              quantity: '2\u00a0buc.',
              next: '15.01.2027',
            },
            { what: 'Hidranți interiori', quantity: '1 instalație', next: '12.03.2027' },
          ],
        },
        {
          name: 'Depozit',
          place: 'Depozit, Timișoara, Str. Scurtă 2',
          rows: [
            {
              what: 'Stingător G5 – dioxid de carbon (CO₂), 5\u00a0kg',
              quantity: '1\u00a0buc.',
              next: '—',
            },
          ],
        },
      ],
      periodicLabel: '2\u00a0ore',
      training: [
        {
          label: 'Personal administrativ',
          posts: 'Contabil',
          interval: 'la 6 luni',
          months: 'februarie, august',
        },
      ],
      trainingPlanned: true,
      trainingDecisionLater: null,
      yearDecisions: [
        {
          text: 'Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a04\u00a0SU din 19.01.2026',
        },
        {
          text: 'Decizia privind instruirea în domeniul situațiilor de urgență, nr.\u00a05\u00a0SU din 02.06.2026, revizia 2',
        },
      ],
      hasYearDecisions: true,
      noYearDecisions: false,
      trainingRecords: [
        {
          text: 'Potrivit evidenței instruirilor, în anul 2026 s-a efectuat: 1 instructaj periodic, în luna februarie, la care au participat 2 angajați.',
        },
        {
          text: 'În aceeași perioadă, potrivit rezultatelor consemnate, testul anual a fost promovat de 2 angajați.',
        },
      ],
      noTrainingRecords: false,
      controls: [
        {
          who: 'Șefii locurilor de muncă',
          interval: 'zilnic sau pe schimb',
          scope: 'locul de muncă condus',
        },
      ],
      hasControls: true,
      noControls: false,
      controlDecisionLater: null,
      documents: [
        {
          title: 'Decizia privind organizarea apărării împotriva incendiilor',
          state: 'emis, rev.\u00a01 din 19.01.2026',
        },
        { title: 'Fișa obiectivului', state: 'neîntocmit' },
      ],
      missingCount: 1,
      allGenerated: false,
      documentsSummary:
        'Din cele 2 documente cerute operatorului, 1 este emis și 1 nu este întocmit încă.',
    },
    siteSheet: {
      identity: [
        {
          title: 'Denumirea operatorului economic/instituției',
          value: 'S.C. CLIENT DEMO S.R.L.',
          hint: 'denumirea în clar',
        },
        {
          title: 'Administrator/Conducător – telefon domiciliu',
          value: null,
          hint: 'telefonul de domiciliu',
        },
        {
          title: 'Coordonatele filialelor/sucursalelor/punctelor de lucru (dacă este cazul)',
          value: '– Magazin: Timișoara, Str. Lungă 5\n– Depozit: Timișoara, Str. Scurtă 2',
          hint: 'adresa fiecărui punct de lucru',
        },
      ],
      general: [
        {
          title: 'Anul de construire (punere în funcțiune)',
          value: 'Clădirea 1 (Magazin): 1987\nClădirea 2 (Depozit): DE COMPLETAT',
          hint: 'anul punerii în funcțiune',
        },
        { title: 'Utilizarea clădirii', value: null, hint: 'prezența oamenilor în clădire' },
      ],
      buildings: [
        {
          name: 'Magazin',
          place: 'Magazin, Timișoara, Str. Lungă 5',
          constructive: [
            {
              title: 'Compartimente de incendiu',
              value: null,
              hint: 'numărul compartimentelor de incendiu, suprafața și înălțimea fiecăruia',
            },
          ],
          technical: [
            {
              title: 'Hidranți interiori/coloane uscate',
              value: 'există: Unul pe nivel',
              hint: 'dacă există',
            },
            { title: 'Sisteme de detectare a gazelor', value: 'nu există', hint: 'dacă există' },
          ],
        },
        {
          name: 'Depozit',
          place: 'Depozit',
          constructive: [{ title: 'Stabilitatea la foc', value: null, hint: 'din proiect' }],
          technical: [
            { title: 'Stingătoare', value: 'P6 – 2\u00a0buc.', hint: 'pe tipodimensiuni' },
          ],
        },
      ],
      noBuildings: false,
      substances: {
        none: false,
        listed: true,
        entries: [
          {
            name: 'Propan',
            rows: [
              {
                title: 'Cantitatea existentă în unitate',
                value: '2 butelii de 11 kg',
                hint: 'pentru fiecare substanță',
              },
              { title: 'Mod de operare', value: null, hint: 'modul de manipulare și de utilizare' },
            ],
          },
        ],
      },
      organization: [
        {
          title: 'Serviciu privat pentru situații de urgență',
          value: 'nu există; nu este cazul',
          hint: 'dacă există',
        },
        {
          title: 'Planuri/exerciții de evacuare din clădire',
          value: null,
          hint: 'când s-a executat ultima oară exercițiul de evacuare',
        },
      ],
    },
    schedules: [
      {
        name: 'Magazin',
        activity: 'Gelaterie',
        activityRunOn: 'gelaterie',
        hasRows: true,
        empty: false,
        rows: [
          {
            what: 'Controlul fiecărui stingător de incendiu (P6 – 2 buc., G3 – 1 buc.)',
            interval: 'lunar',
            who: 'Ion VLAD, coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz',
            basis: 'OMAI 135/2023 – art. 8',
          },
          {
            what: 'Verificarea prin cântărire a stingătoarelor cu CO₂ sau agent curat (G3 – 1 buc.)',
            interval: 'la cel mult 6 luni, în iunie și decembrie',
            who: 'Ion VLAD, coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz',
            basis: 'OMAI 135/2023 – art. 8 alin. (3)',
          },
          {
            what: 'Instalația de utilizare a gazelor naturale',
            interval: 'anual',
            who: 'Operatorul de distribuție',
            basis: '—',
          },
        ],
      },
      {
        name: 'Depozit',
        activity: 'Depozitare',
        activityRunOn: 'depozitare',
        hasRows: false,
        empty: true,
        rows: [],
      },
    ],
    substances: {
      state: 'listed',
      none: false,
      listed: true,
      entries: [
        {
          name: 'Propan',
          classification: 'Flam. Gas 1, H220; Press. Gas, H280',
          quantity: '2 butelii de 11 kg',
          physicalChemicalProperties: 'DE COMPLETAT',
          identificationCodes: 'CAS 74-98-6, UN 1978',
          healthEnvironmentRisks: 'DE COMPLETAT',
          protectionMeans: 'Mănuși de protecție',
          interventionMeasures: 'DE COMPLETAT',
          extinguishingAgents: 'Pulbere, CO₂',
          storagePlace: 'Cușca metalică din curte',
          handling: 'DE COMPLETAT',
        },
        {
          name: 'Diluant',
          classification: 'Flam. Liq. 2, H225',
          quantity: '5 l',
          physicalChemicalProperties: 'Lichid incolor',
          identificationCodes: 'DE COMPLETAT',
          healthEnvironmentRisks: 'Poate provoca somnolență',
          protectionMeans: 'Mănuși din nitril',
          interventionMeasures: 'Aerisirea încăperii',
          extinguishingAgents: 'Spumă, pulbere',
          storagePlace: 'Dulapul metalic',
          handling: 'Departe de surse de aprindere',
        },
      ],
    },
  };
  // Every condition the other way: no contractor, no manager at a workplace, nothing optional.
  const sparse = {
    ...fire,
    staff: { ...fire.staff, administrative: [], administrativeText: null },
    workplaces: [
      {
        ...workplace,
        specificMeasures: '',
        specificMeasuresRunOn: '',
        otherEquipment: [],
        meansByPlace: [],
        hasPlaces: false,
        installations: [],
        alarmInstallations: [],
        extinguishingInstallations: [],
        hasInstallations: false,
        schedules: [
          {
            name: 'Magazin',
            activity: 'Gelaterie',
            activityRunOn: 'gelaterie',
            hasRows: true,
            empty: false,
            rows: [
              {
                what: 'Controlul fiecărui stingător de incendiu (P6 – 1 buc.)',
                interval: 'lunar',
                who: 'Ion VLAD, coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz',
                basis: 'OMAI 135/2023 – art. 8',
              },
            ],
          },
        ],
        hasExteriorHydrants: false,
        hasInteriorHydrants: false,
        manager: null,
        firstIntervention: [],
      },
    ],
    hasExteriorHydrants: false,
    hasGasExtinguishers: false,
    hasThirdParties: false,
    smoking: {
      policy: 'forbidden_everywhere',
      forbiddenEverywhere: true,
      designatedPlaces: false,
      place: null,
    },
    waste: { kinds: ['deșeuri menajere'], contractor: null, collectors: null },
    substances: { state: 'none', none: true, listed: false, entries: [] },
    annualReport: {
      ...fire.annualReport,
      periodTitle: 'semestrul I 2026',
      annual: false,
      covered: 'semestrul I al anului 2026',
      next: 'semestrul II al anului 2026',
      decisions: [],
      hasDecisions: false,
      laterDecisions: [
        {
          title: 'Decizia privind instruirea în domeniul situațiilor de urgență',
          reference: 'nr.\u00a05\u00a0SU din 06.07.2026',
        },
      ],
      hasLaterDecisions: true,
      trainingPlanned: false,
      trainingDecisionLater: { reference: 'nr.\u00a05\u00a0SU din 06.07.2026' },
      yearDecisions: [],
      hasYearDecisions: false,
      noYearDecisions: true,
      trainingRecords: [],
      noTrainingRecords: true,
      staff: [],
      training: [],
      controls: [],
      hasControls: false,
      noControls: true,
      documents: [],
      missingCount: 0,
      allGenerated: true,
      documentsSummary: 'Toate documentele cerute operatorului sunt în curs de întocmire.',
    },
    siteSheet: {
      ...fire.siteSheet,
      buildings: [],
      noBuildings: true,
      substances: { none: true, listed: false, entries: [] },
    },
  };
  const fireThemes = {
    ownInstructionsRevision: { id: 'r-1', number: 1, versionIds: ['v-1', 'v-2'] },
    workplaceNames: 'Magazin, Depozit',
    manyWorkplaces: true,
    modulesText: null,
    categories: [
      {
        staffCategory: 'technical_administrative',
        label: 'Personal administrativ',
        posts: ['Manager magazin'],
        postsText: 'Manager magazin',
        modules: [],
        workplaceTrainers: { workplaceManagers: null, technician: true },
        periodicTrainers: { workplaceManagers: null, technician: true },
        intervalLabel: '6 luni',
        sessions: [
          { month: 'FEBRUARIE', content: 'IPSU Art. 1 – 130; Afișate', duration: '120 min' },
          {
            month: 'AUGUST',
            content: 'IPSU Art. 131 – 257; Afișate; Testare.',
            duration: '120 min',
          },
        ],
      },
      {
        staffCategory: 'execution',
        label: 'Personal de execuție',
        posts: ['Barman'],
        postsText: 'Barman',
        modules: [{ citation: 'I.P.S.U. Lucrul cu foc deschis, art. 1–7' }],
        workplaceTrainers: {
          workplaceManagers: 'Ion VLAD – conducătorul locului de muncă',
          technician: false,
        },
        periodicTrainers: {
          workplaceManagers: 'Ion VLAD – conducătorul locului de muncă',
          technician: true,
        },
        intervalLabel: '3 luni',
        sessions: [
          { month: 'FEBRUARIE', content: 'IPSU Art. 1 – 76; Afișate', duration: '120 min' },
          {
            month: 'NOIEMBRIE',
            content: 'IPSU Art. 236 – 257; Afișate; Testare.',
            duration: '120 min',
          },
        ],
      },
    ],
  };
  const sparseThemes = { ...fireThemes, categories: fireThemes.categories.slice(1) };
  const fireAnnexes = [
    { number: 1, title: 'Lucrul cu foc deschis', versionId: 'v-1', versionDate: '11.10.2026' },
    { number: 2, title: 'Depozitarea buteliilor', versionId: 'v-2', versionDate: '02.10.2026' },
  ];
  const trainedIn = (months: number[]) =>
    Object.fromEntries(
      ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].map(
        (key, index) => [key, months.includes(index + 1) ? '1–5' : '']
      )
    );
  const fireForms = {
    fireTrainingSchedule: {
      periodicLabel: '2 ore',
      workplaceNames: 'Magazin, Depozit',
      manyWorkplaces: true,
      categories: [
        {
          label: 'Personal administrativ',
          postsText: 'Manager magazin',
          periodicity: 'la 6 luni',
          ...trainedIn([2, 8]),
          trainingManagers: null,
        },
        {
          label: 'Personal de execuție',
          postsText: 'Barman',
          periodicity: 'lunar',
          ...trainedIn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
          trainingManagers: 'Ion VLAD – conducătorul locului de muncă',
        },
      ],
    },
    fireDrills: {
      rows: [
        { workplace: 'Magazin', period: 'Semestrul I' },
        { workplace: 'Depozit', period: 'Semestrul I' },
        { workplace: 'Magazin', period: 'Semestrul II' },
        { workplace: 'Depozit', period: 'Semestrul II' },
      ],
    },
    fireControlReport: {
      workplaces: [
        {
          name: 'Magazin',
          address: 'Timișoara, județul Timiș, Str. Lungă 5',
          installations: 'Hidranți interiori – Unul pe nivel',
        },
        { name: 'Depozit', address: '—', installations: '—' },
      ],
    },
    fireOutsideStaffTraining: {
      places: [{ name: 'Magazin' }, { name: 'Depozit' }],
      managers: [{ name: 'Ion VLAD', jobTitle: 'Șef magazin', jobTitleRunOn: 'șef magazin' }],
    },
  };
  const stageTwoData = {
    ...data,
    decisionNumber: 7,
    issueDate: '19.01.2026',
    fireSafetyTechnician: technician,
    fire,
    annexes: fireAnnexes,
    noAnnexes: false,
    fireThemes,
    ...fireForms,
    officeWithoutActivity: null,
  };

  it.each(fireFiles.filter((name) => name.includes('_decision_')))(
    '%s uses the title’s SU number in the running header and only a page count on page one',
    (name) => {
      const legalName = 'S.C. INSTALAȚII TERMICE ȘI SANITARE BANAT CONSTRUCT S.R.L.';
      const merged = renderDocument(read(name), {
        ...stageTwoData,
        client: { ...stageTwoData.client, legalName },
      });
      const titleNumber = /^Nr\. (\d+ SU) din 19\.01\.2026 privind /m.exec(
        documentText(merged)
      )?.[1];
      expect(titleNumber).toBeDefined();
      const zip = new PizZip(merged);
      expect(documentTextOf(zip.file('word/header1.xml')!.asText())).toBe(
        `Decizia nr. ${titleNumber} din 19.01.2026 · ${legalName}Pag. 1 din 1`
      );
      expect(documentTextOf(zip.file('word/header2.xml')!.asText())).toBe('Pag. 1 din 1');
    }
  );

  it('keeps the dates and a write-in name for an annex without a workplace manager', () => {
    const template = read('fire/1.6_fire_decision_instructions.docx');
    const xml = new PizZip(
      renderDocument(template, {
        ...stageTwoData,
        fire: { ...fire, workplaces: [{ ...workplace, manager: null }] },
      })
    )
      .file('word/document.xml')!
      .asText();
    const matrix = (xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? []).find((table) =>
      documentTextOf(table).startsWith('ÎntocmitVerificatAprobat')
    );
    expect(matrix).toContain('<w:tblBorders>');
    expect(matrix).toContain('<w:trHeight w:val="1417" w:hRule="atLeast"/>');
    const nameRow = matrix!.match(/<w:tr\b[^>]*>.*?<\/w:tr>/gs)![3]!;
    const nameCells = nameRow.match(/<w:tc\b[^>]*>.*?<\/w:tc>/gs)!;
    expect(documentTextOf(nameCells[0]!)).toBe('');
    expect(nameCells.slice(1).map(documentTextOf).every(Boolean)).toBe(true);
    expect(documentTextOf(matrix!)).toMatch(
      /Conducătorul locului de muncă.*semnăturasemnăturasemnătura.*Data întocmirii: 19\.01\.2026Data verificării: 19\.01\.2026Data aprobării: 19\.01\.2026/
    );
  });

  it('are the files of their manifest, named after their numbers and their types', () => {
    expect(manifest.templates.map((entry) => entry.path).sort()).toEqual(
      fireFiles.filter((name) => !outsideSetFiles.includes(name)).sort()
    );
    for (const entry of manifest.templates) {
      expect(entry.file).toBe(`${entry.number}_${entry.typeKey}.docx`);
      expect(entry.typeKey).toMatch(/^fire_[a-z0-9_]{1,54}$/);
      expect(entry.title).toBeTruthy();
      expect([1, 2, 3]).toContain(entry.stage);
    }
    expect(new Set(manifest.templates.map((entry) => entry.typeKey)).size).toBe(
      manifest.templates.length
    );
  });

  const inventoryItemNames = ['type', 'place', 'first', 'blank', 'number', 'name', 'maintainer'];

  it.each(stageOne)(
    '%s asks only for the shared facts, the technician, the inventory and whether the set holds the installation register',
    (name) => {
      expect(
        templatePlaceholders(read(name)).filter(
          (placeholder) =>
            !allowed.includes(placeholder) &&
            !inventoryItemNames.includes(placeholder) &&
            placeholder !== '$last'
        )
      ).toEqual([]);
      expect(documentText(renderDocument(read(name), data))).not.toContain('{{');
    }
  );

  // Inside a loop a name is the item's, so only the dotted ones are held to the list. The forms
  // every client keeps print parts of their own, so that they wait for nothing `fire` waits for.
  const ownParts = [
    'fire.',
    'fireSafetyTechnician.',
    'fireThemes.',
    'workplaceTrainers.',
    'periodicTrainers.',
    'decisionNumber',
    'fireTrainingSchedule.',
    'fireDrills.',
    'fireControlReport.',
    'fireOutsideStaffTraining.',
  ];
  it.each(stageTwo)(
    '%s asks for the shared facts, the `fire` object, the themes and the parts of the forms only',
    (name) => {
      expect(
        templatePlaceholders(read(name)).filter(
          (placeholder) =>
            placeholder.includes('.') &&
            placeholder !== '.' &&
            !allowed.includes(placeholder) &&
            !ownParts.some((part) => placeholder.startsWith(part))
        )
      ).toEqual([]);
    }
  );

  it.each([
    'fire/3.2_fire_training_schedule.docx',
    'fire/6.5_fire_drills.docx',
    'fire/6.6_fire_control_report.docx',
    'fire/6.7_fire_outside_staff_training.docx',
  ])('%s prints nothing of `fire` or of the themes, whose gaps it does not wait for', (name) => {
    expect(
      templatePlaceholders(read(name)).filter(
        (placeholder) => placeholder.startsWith('fire.') || placeholder.startsWith('fireThemes.')
      )
    ).toEqual([]);
  });

  it.each(
    stageTwo.flatMap((name) => [
      [name, 'every fact', fire] as const,
      [name, 'the fewest', sparse] as const,
    ])
  )('%s renders from %s with nothing missing', (name, _, variant) => {
    const text = documentText(
      renderDocument(read(name), {
        ...stageTwoData,
        ...questionsOf(name),
        fireSafetyTechnician:
          variant === sparse ? { ...technician, authorization: null } : technician,
        fire: variant,
        fireThemes: variant === sparse ? sparseThemes : fireThemes,
      })
    );
    expect(text).not.toContain('{{');
    expect(text).toContain('S.C. CLIENT DEMO S.R.L.');
  });

  const decisions = manifest.templates.filter((entry) => entry.title.startsWith('Decizia '));

  it('has each decision print its own number and the subject the other documents cite it by', () => {
    expect(decisions).toHaveLength(9);
    for (const { path, title } of decisions) {
      const text = documentText(renderDocument(read(path), stageTwoData));
      expect(text).toContain(
        `DECIZIA\nNr. 7 SU din 19.01.2026 ${title.replace(/^Decizia /, '')}\nÎn baza`
      );
      expect(text).toContain('nr. 7 SU din 19.01.2026.');
    }
  });

  it('cites a decision by its title and never by its number, which another decision may shift', () => {
    const subjects = decisions.map(({ title }) => title.replace(/^Decizia privind /, ''));
    for (const name of fireFiles) {
      const text = documentText(read(name));
      const others = text.replaceAll(/nr\.\s\{\{decisionNumber\}\} SU/gi, '');
      expect(others, name).not.toMatch(/decizi\S*\s(?:\{\{client\.legalName\}\}\s)?nr\./i);
      expect(others, name).not.toMatch(/nr\.\s\S+\sSU/i);
      expect(templatePlaceholders(read(name)).join(), name).not.toMatch(/decisionNumbers/i);
      for (const [, cited] of text.matchAll(/deciz(?:ia|iei|ie) privind ([^,.;:(){\n]+)/gi)) {
        expect(
          subjects.some((subject) => subject.startsWith(cited!) || cited!.startsWith(subject)),
          `${name}: ${cited}`
        ).toBe(true);
      }
    }
  });

  it('has decision 1 name the coordinator by the title, the administrator approve, and the managers by their count', () => {
    const decision = read('fire/1.1_fire_decision_organization.docx');
    const text = documentText(renderDocument(decision, stageTwoData));
    expect(text).toContain(
      'se numește coordonator privind apărarea împotriva incendiilor Ion VLAD, având funcția de șef magazin'
    );
    expect(text).toContain(
      'Pentru aprobarea actelor de autoritate emise în cadrul S.C. CLIENT DEMO S.R.L., se numește Maria POPESCU, având funcția de administrator în cadrul S.C. CLIENT DEMO S.R.L.;'
    );
    expect(text).toContain('se desemnează ca conducător al locului de muncă: Ion VLAD');
    expect(text).toContain('conform OMAI 163/2007 – art. 149–150, se desemnează:');
    expect(text).toContain('Legii 307/2006 – art. 19 alin. (1) lit. a) și ale OMAI 163/2007');
    expect(text).not.toContain('șef al locului de muncă');
    expect(text).not.toContain('decizie internă');
    expect(text).not.toMatch(/^Personalul aflat la program/m);
    expect(text).toMatch(/S\.R\.L\.\nPentru asigurarea funcționării/);
    expect(
      text.match(/reprezentant al S\.C\. SERVICIU EXTERN S\.R\.L\. \(după caz\)\.$/gm)
    ).toHaveLength(9);
    const many = documentText(
      renderDocument(decision, {
        ...stageTwoData,
        fire: { ...fire, manyWorkplaceManagers: true },
      })
    );
    expect(many).toContain('se desemnează ca conducători ai locurilor de muncă: Ion VLAD');
    const table = new PizZip(renderDocument(decision, stageTwoData))
      .file('word/document.xml')!
      .asText()
      .match(/<w:tbl>[\s\S]*?<\/w:tbl>/g)!
      .at(-1)!;
    expect(table.match(/<w:tr[ >]/g)).toHaveLength(4);
  });

  it('numbers the responsibilities under contracts as an item of decision 1 of its own', () => {
    const xml = new PizZip(read('fire/1.1_fire_decision_organization.docx'))
      .file('word/document.xml')!
      .asText();
    const numbering = (start: string) => {
      const paragraph = (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).find((each) =>
        documentTextOf(each).startsWith(start)
      )!;
      return /<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d+)"\/>/.exec(paragraph)!.slice(1);
    };
    const contracts = numbering('Pentru stabilirea răspunderilor');
    expect(contracts[0]).toBe('0');
    expect(contracts).toEqual(numbering('Pentru analiza evenimentelor'));
  });

  it.each([
    [
      'fire/1.1_fire_decision_organization.docx',
      'lit. a) și ale OMAI 163/2007 – art. 17 lit. a), Maria POPESCU',
      'lit. a) și ale OMAI 163/2007 – art. 20 alin. (2), Maria POPESCU',
    ],
    [
      'fire/1.1_fire_decision_organization.docx',
      'conform OMAI 163/2007 – art. 5 lit. b) și art. 17, se desemnează:',
      'conform OMAI 163/2007 – art. 5 lit. b) și art. 20 alin. (2), se desemnează:',
    ],
    [
      'fire/1.2_fire_decision_training.docx',
      'OMAI 163/2007 – art. 5 lit. b) și art. 17 lit. d), Maria POPESCU',
      'OMAI 163/2007 – art. 5 lit. b) și art. 20 alin. (2) lit. c), Maria POPESCU',
    ],
    [
      'fire/1.3_fire_decision_open_fire.docx',
      'OMAI 163/2007 – art. 5 lit. b), art. 17 lit. c) și art. 97–105, Maria POPESCU',
      'OMAI 163/2007 – art. 5 lit. b), art. 20 alin. (2) lit. b) și art. 97–105, Maria POPESCU',
    ],
    [
      'fire/1.4_fire_decision_smoking.docx',
      'OMAI 163/2007 – art. 5 lit. b), art. 17 lit. c) și art. 106 și ale Legii 349/2002',
      'OMAI 163/2007 – art. 5 lit. b), art. 20 alin. (2) lit. b) și art. 106 și ale Legii 349/2002',
    ],
    [
      'fire/1.5_fire_decision_technician.docx',
      'art. 19 alin. (1) lit. a) și art. 27 și ale OMAI 163/2007 – art. 17 lit. i), Maria POPESCU',
      'art. 19 alin. (1) lit. a) și art. 27, Maria POPESCU',
    ],
    [
      'fire/1.6_fire_decision_instructions.docx',
      'ale OMAI 163/2007 – art. 17 lit. b), art. 23 lit. c) și art. 33–35, Maria POPESCU',
      'ale OMAI 163/2007 – art. 20 alin. (2) lit. a), art. 23 lit. c) și art. 33–35, Maria POPESCU',
    ],
    [
      'fire/1.8_fire_decision_seasons.docx',
      'și ale OMAI 163/2007 – art. 17 lit. j), art. 95',
      'și ale OMAI 163/2007 – art. 95',
    ],
    [
      'fire/1.9_fire_decision_control.docx',
      'art. 5 lit. b), art. 18 lit. r), art. 149',
      'art. 5 lit. b), art. 149',
    ],
    [
      'fire/5.4_fire_maintenance_schedules.docx',
      'în baza prevederilor OMAI 163/2007 – art. 18 lit. q) și ale OMAI 135/2023 – art. 8, art. 9, art. 12 și art. 19.',
      'în baza prevederilor Legii 307/2006 – art. 27 alin. (1) lit. e) și ale OMAI 135/2023 – art. 8, art. 9, art. 12 și art. 19.',
    ],
    [
      'fire/2.1_fire_own_instructions.docx',
      'în conformitate cu art. 17 lit. b) din Normele generale',
      'în conformitate cu art. 20 alin. (2) lit. a) din Normele generale',
    ],
  ])(
    '%s cites OMAI 163/2007 art. 17 or 18 from ten employees, and what applies below',
    (name, fromTen, underTen) => {
      const textAt = (fromTenEmployees: boolean) =>
        documentText(
          renderDocument(read(name), { ...stageTwoData, ...questionsOf(name), fromTenEmployees })
        );
      const [large, small] = [textAt(true), textAt(false)];
      expect(large).toContain(fromTen);
      expect(large).not.toContain(underTen);
      expect(small).toContain(underTen);
      expect(small).not.toContain(fromTen);
    },
    30_000
  );

  it('has decision 1 assign the 24-hour report and the analysis of a failed detection or sprinkler installation only to a client that has one', () => {
    const decision = read('fire/1.1_fire_decision_organization.docx');
    const rendered = (hasDetectionOrSprinklers: boolean) =>
      renderDocument(decision, {
        ...stageTwoData,
        hasDetectionOrSprinklers,
        hasFireSafetyInstallations: hasDetectionOrSprinklers,
      });
    const paragraphs = (source: Uint8Array) =>
      new PizZip(source)
        .file('word/document.xml')!
        .asText()
        .match(/<w:p[ >]/g)!.length;
    const text = documentText(rendered(true));
    expect(text).toMatch(
      /^Pentru asigurarea funcționării .+\n.+\nPentru informarea inspectoratului pentru situații de urgență, în scris și, operativ, prin poșta electronică, cu privire la nefuncționarea instalațiilor de detectare, semnalizare și alarmare la incendiu sau a instalațiilor automate de stingere ale S\.C\. CLIENT DEMO S\.R\.L\., în cel mult 24 de ore de la constatare, conform Legii 307\/2006 – art\. 19 alin\. \(1\) lit\. r¹\), se desemnează Ion VLAD, având funcția de șef magazin în cadrul S\.C\. CLIENT DEMO S\.R\.L\.;\nPentru analiza situațiilor de întrerupere a funcționării instalațiilor .+ conform Legii 307\/2006 – art\. 19 alin\. \(1\) lit\. r⁹\), se desemnează Ion VLAD, .+;\nPentru analiza evenimentelor/m
    );
    const without = documentText(rendered(false));
    expect(without).not.toContain('Pentru informarea inspectoratului');
    expect(without).not.toContain('Pentru analiza situațiilor de întrerupere');
    expect(paragraphs(rendered(true)) - paragraphs(rendered(false))).toBe(2);
  });

  it('has decision 1 assign the analysis of any stopped installation, reported or not', () => {
    const text = documentText(
      renderDocument(read('fire/1.1_fire_decision_organization.docx'), {
        ...stageTwoData,
        hasDetectionOrSprinklers: false,
      })
    );
    expect(text).not.toContain('Pentru informarea inspectoratului');
    expect(text).toContain('Pentru analiza situațiilor de întrerupere');
  });

  it('names one workplace or several, and plans the annexed modules, in the themes and the schedule', () => {
    const [themes, schedule] = ['3.1_fire_training_themes', '3.2_fire_training_schedule'].map(
      (name) => read(`fire/${name}.docx`)
    ) as [Uint8Array, Uint8Array];
    const rendered = (template: Uint8Array, manyWorkplaces: boolean, modulesText: string | null) =>
      documentText(
        renderDocument(template, {
          ...stageTwoData,
          fireThemes: { ...stageTwoData.fireThemes, manyWorkplaces, modulesText },
          fireTrainingSchedule: { ...stageTwoData.fireTrainingSchedule, manyWorkplaces },
        })
      );
    expect(rendered(themes, true, 'I.P.S.U. Scări, art. 1–12')).toMatch(
      /^Locurile de muncă: Magazin, Depozit$[^]*IPSU art\. 105–118; I\.P\.S\.U\. Scări, art\. 1–12\n/m
    );
    const single = rendered(themes, false, null);
    expect(single).toMatch(/^Locul de muncă: Magazin, Depozit$/m);
    expect(single).toContain('IPSU art. 105–118\n');
    expect(rendered(schedule, true, null)).toContain('la locurile de muncă: Magazin, Depozit.');
    expect(rendered(schedule, false, null)).toContain('la locul de muncă: Magazin, Depozit.');
  });

  it('prints the interval of a staff category in decision 2 only when it has posts', () => {
    const decision = 'fire/1.2_fire_decision_training.docx';
    const full = documentText(renderDocument(read(decision), stageTwoData));
    expect(full).toContain(
      'personalul administrativ (Manager magazin) va fi instruit o dată la 6 luni'
    );
    expect(full).toMatch(/^personalul administrativ .+ ale lunii;$/m);
    expect(full).toMatch(
      /^personalul de execuție \(Barman\) va fi instruit o dată la 3 luni, .+ ale lunii\.$/m
    );
    const sparseText = documentText(
      renderDocument(read(decision), { ...stageTwoData, fire: sparse })
    );
    expect(sparseText).not.toContain('personalul administrativ');
    expect(sparseText).toContain('personalul de execuție (Barman) va fi instruit o dată la 3 luni');
  });

  it('names who collects the waste and its contractor, or the workers on duty and the contracted firm', () => {
    const decision = 'fire/1.7_fire_decision_waste.docx';
    expect(documentText(renderDocument(read(decision), stageTwoData))).toContain(
      'De colectarea deșeurilor răspund muncitorii necalificați și șeful de șantier, iar de preluarea și neutralizarea lor, S.C. ECO S.R.L., firmă autorizată în acest domeniu.'
    );
    expect(documentText(renderDocument(read(decision), stageTwoData))).toMatch(
      /^deșeuri de carton\.$/m
    );
    expect(
      documentText(renderDocument(read(decision), { ...stageTwoData, fire: sparse }))
    ).toContain(
      'De colectarea deșeurilor răspund lucrătorii aflați la program din cadrul unității, iar de preluarea și neutralizarea lor, firma contractată, autorizată în acest domeniu.'
    );
  });

  it('prints the exterior-hydrant accessories only for a client with exterior hydrants', () => {
    const list = 'fire/5.1_fire_means_list.docx';
    const accessories = 'Lista dotării cu accesorii pentru trecerea apei';
    const text = documentText(renderDocument(read(list), stageTwoData));
    expect(text).toContain(`${accessories} a hidranților exteriori la nivelul unității`);
    expect(text).toContain('în role de 20\u00a0m');
    expect(
      documentText(renderDocument(read(list), { ...stageTwoData, fire: sparse }))
    ).not.toContain(accessories);
  });

  it('prints a dash for the area and the norm of a mobile site, and its activity as its sector', () => {
    const site = {
      ...fire,
      workplaces: [
        {
          ...workplace,
          name: 'Șantier Dumbrăvița',
          activity: 'Lucrări de construcții',
          activityRunOn: 'lucrări de construcții',
          areaLabel: '—',
          normLabel: '—',
        },
      ],
    };
    const list = documentText(
      renderDocument(read('fire/5.1_fire_means_list.docx'), { ...stageTwoData, fire: site })
    );
    expect(list).toContain('Șantier Dumbrăvița (lucrări de construcții)');
    expect(list).toContain(
      'Aria utilă (minimul orientativ din anexa 6 se raportează la suprafața desfășurată)\n—\nNorma de dotare (OMAI 163/2007, anexa 6)\n—\n'
    );
    expect(list).toContain('Total stingătoare\nbuc.\n3');
    for (const file of ['5.2_fire_workplace_organization', '1.8_fire_decision_seasons']) {
      expect(
        documentText(renderDocument(read(`fire/${file}.docx`), { ...stageTwoData, fire: site }))
      ).toContain('Șantier Dumbrăvița (lucrări de construcții)');
    }
  });

  it('prints the smoking rule of decision 4 and of the posted sheet', () => {
    const decision = 'fire/1.4_fire_decision_smoking.docx';
    const sheet = 'fire/5.2_fire_workplace_organization.docx';
    const placeless = { ...fire, smoking: { ...fire.smoking, place: null } };
    const allowed = documentText(renderDocument(read(decision), stageTwoData));
    expect(allowed).toContain(
      'Fumatul este permis numai în locurile special amenajate în exteriorul clădirilor, în curtea interioară, marcate'
    );
    expect(allowed).toContain('40\u00a0m față de locurile în care există pericol de explozie');
    expect(allowed).toContain(
      '„LOC PENTRU FUMAT” (OMAI 163/2007 – art. 106 alin. (5)). Locurile pentru fumat sunt prevăzute cu scrumiere'
    );
    expect(allowed).not.toContain('atât în interiorul, cât și în exteriorul clădirilor');
    expect(
      documentText(renderDocument(read(decision), { ...stageTwoData, fire: placeless }))
    ).toContain(
      'Fumatul este permis numai în locurile special amenajate în exteriorul clădirilor, marcate'
    );
    const forbidden = documentText(
      renderDocument(read(decision), { ...stageTwoData, fire: sparse })
    );
    expect(forbidden).toContain(
      'Fumatul este interzis în toate spațiile și pe întreaga incintă a S.C. CLIENT DEMO S.R.L., atât în interiorul, cât și în exteriorul clădirilor.'
    );
    expect(forbidden).not.toContain('LOC PENTRU FUMAT');
    expect(documentText(renderDocument(read(sheet), stageTwoData))).toContain(
      '– fumatul este permis numai în exteriorul clădirilor, în locurile amenajate și marcate „LOC PENTRU FUMAT” (în curtea interioară), conform deciziei privind fumatul;'
    );
    expect(documentText(renderDocument(read(sheet), { ...stageTwoData, fire: sparse }))).toContain(
      '– fumatul este interzis în toate spațiile și pe întreaga incintă a unității, conform deciziei privind fumatul;'
    );
    const site = { ...fire, workplaces: [{ ...workplace, smokingPlace: null }] };
    expect(documentText(renderDocument(read(sheet), { ...stageTwoData, fire: site }))).toContain(
      '– fumatul este permis numai în exteriorul clădirilor, în locurile amenajate și marcate „LOC PENTRU FUMAT”, conform deciziei privind fumatul;'
    );
    const instructions = 'fire/1.6_fire_decision_instructions.docx';
    expect(documentText(renderDocument(read(instructions), stageTwoData))).toContain(
      'Fumatul este permis numai în exteriorul clădirilor, în locurile amenajate și marcate „LOC PENTRU FUMAT” (în curtea interioară), conform'
    );
    const siteInstructions = documentText(
      renderDocument(read(instructions), { ...stageTwoData, fire: site })
    );
    expect(siteInstructions).toContain(
      'Fumatul este permis numai în exteriorul clădirilor, în locurile amenajate și marcate „LOC PENTRU FUMAT”, conform'
    );
    expect(siteInstructions).not.toContain('în curtea interioară');
  });

  it('has the waste collected at the end of every shift on the posted sheet', () => {
    const text = documentText(
      renderDocument(read('fire/5.2_fire_workplace_organization.docx'), stageTwoData)
    );
    expect(text).toContain(
      'deșeurile combustibile se colectează ritmic în timpul activității și obligatoriu la terminarea fiecărui schimb de lucru și se depozitează în locuri sigure;'
    );
    expect(text).not.toContain('se colectează zilnic');
  });

  const blocksOf = (docx: Uint8Array) =>
    [
      ...new PizZip(docx)
        .file('word/document.xml')!
        .asText()
        .matchAll(/<w:tr\b[^>]*>.*?<\/w:tr>|<w:p\b[^>]*>(?:(?!<\/w:p>).)*<\/w:p>/gs),
    ].map(([xml]) => ({
      row: xml.startsWith('<w:tr'),
      text: [...xml.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(([, text]) => text).join(''),
      kept: /<w:keepNext(?: w:val="true")?\/>/.test(xml),
      unsplit: xml.includes('<w:cantSplit/>'),
    }));
  const keptBefore = (docx: Uint8Array, text: string) => {
    const blocks = blocksOf(docx);
    return blocks[blocks.findIndex((block) => block.text.startsWith(text)) - 1]!;
  };

  it('keeps the date and the signatures, the legends and the last rubrics with the rows before them', () => {
    const schedules = renderDocument(
      read('fire/5.4_fire_maintenance_schedules.docx'),
      stageTwoData
    );
    expect(keptBefore(schedules, 'Data:')).toMatchObject({ kept: true });
    expect(blocksOf(schedules).filter((block) => block.row && !block.kept)).not.toEqual([]);

    const substances = renderDocument(read('fire/5.3_fire_substances_list.docx'), stageTwoData);
    expect(keptBefore(substances, 'Data:')).toMatchObject({
      row: true,
      kept: true,
      unsplit: true,
      text: expect.stringMatching(/^Modul de manipulare/),
    });

    const register = blocksOf(
      renderDocument(read('fire/6.4_fire_extinguisher_register.docx'), stageTwoData)
    );
    const legend = register.findIndex((block) => block.text.startsWith('a)'));
    expect(register.slice(legend, legend + 7).every((block) => block.kept)).toBe(true);
    expect(register[legend + 7]).toMatchObject({ kept: false });
    expect(register[legend - 1]).toMatchObject({ row: false, kept: true });
    expect(register[legend - 2]).toMatchObject({ row: true, kept: true });
    const firstUnit = register.findIndex((block) => block.text.includes('Magazin – Laborator'));
    expect(register[firstUnit]).toMatchObject({ kept: true, unsplit: true });
    expect(register[firstUnit + 1]).toMatchObject({ kept: false, unsplit: true });
    expect(
      register.slice(legend - 6, legend - 1).map(({ kept, unsplit }) => [kept, unsplit])
    ).toEqual([
      [false, true],
      [true, true],
      [true, true],
      [true, true],
      [true, true],
    ]);

    expect(
      blocksOf(renderDocument(read('fire/6.3_fire_installation_register.docx'), data)).find(
        (block) => block.text.startsWith('Personal responsabil')
      )
    ).toMatchObject({ kept: true });

    const outside = blocksOf(
      renderDocument(read('fire/6.7_fire_outside_staff_training.docx'), stageTwoData)
    );
    const signed = outside.findIndex((block) => block.text.startsWith('Am efectuat instructajul'));
    expect(outside.slice(signed - 4, signed).map(({ text, kept }) => [text, kept])).toEqual([
      ['7.', true],
      ['8.', true],
      ['9.', true],
      ['10.', true],
    ]);
    expect(outside[signed - 5]).toMatchObject({ text: '6.', kept: false });

    const report = renderDocument(read('fire/7.2_fire_annual_report.docx'), stageTwoData);
    expect(keptBefore(report, 'Data:')).toMatchObject({ row: true, kept: true });
    expect(keptBefore(report, 'Măsuri propuse')).toMatchObject({ row: true, kept: true });
    expect(keptBefore(report, fire.annualReport.documentsSummary)).toMatchObject({
      row: true,
      kept: true,
    });
  });

  it('separates the findings rubric from the preceding equipment grid in 7.2', () => {
    const blocks = blocksOf(renderDocument(read('fire/7.2_fire_annual_report.docx'), stageTwoData));
    const means = blocks.filter(
      (block) => block.row && /buc\.|instalație|^Calitatea/.test(block.text)
    );
    expect(means.length).toBeGreaterThan(2);
    expect(means.every((block) => block.unsplit)).toBe(true);
    const quality = blocks.findIndex((block) => block.text.startsWith('Calitatea'));
    expect(blocks[quality - 1]).toMatchObject({ row: false, text: '', kept: true });
    expect(blocks[quality - 2]).toMatchObject({ row: true, kept: true });
  });

  it('appoints the technician with the certificate, and the authorization only when it is set', () => {
    const decision = 'fire/1.5_fire_decision_technician.docx';
    const text = documentText(renderDocument(read(decision), stageTwoData));
    expect(text).toContain(
      'de Dan MARIN, cadru tehnic cu atribuții în domeniul apărării împotriva incendiilor, titular al certificatului seria A nr. 1234/2024'
    );
    expect(text).toContain(
      'prin autorizația nr. 12 din 15.09.2026, ISU Timiș, pentru îndeplinirea atribuțiilor'
    );
    expect(text).toContain('(Preluare din Legea 307/2006 – art. 27 alin. (1))');
    for (const letter of 'abcdefghijklm')
      expect(text).toMatch(new RegExp(`^${letter}\\) \\S`, 'm'));
    const unauthorized = documentText(
      renderDocument(read(decision), {
        ...stageTwoData,
        fireSafetyTechnician: { ...technician, authorization: null },
      })
    );
    expect(unauthorized).not.toContain('autorizația');
    expect(unauthorized).not.toContain('Art. 12²');
  });

  it('weighs the gas extinguishers in decision 9 only for a client that has some', () => {
    const decision = 'fire/1.9_fire_decision_control.docx';
    const weighing = 'Stingătoarele cu CO₂ sau agent curat, prin cântărire';
    const text = documentText(renderDocument(read(decision), stageTwoData));
    expect(text).toContain(weighing);
    expect(text).toContain('verificarea prin cântărire a stingătoarelor cu CO₂ sau agent curat');
    const without = documentText(renderDocument(read(decision), { ...stageTwoData, fire: sparse }));
    expect(without).not.toContain(weighing);
    expect(without).not.toContain('cântărire');
    for (const month of ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'])
      expect(without).toMatch(new RegExp(`^${month}$`, 'm'));
  });

  it('controls the persons working on the premises in decision 9 only for a client that has some, its letters running on', () => {
    const decision = 'fire/1.9_fire_decision_control.docx';
    const item =
      'b) coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic – trimestrial, în lunile martie, iunie, septembrie și decembrie, la persoanele fizice și juridice care desfășoară activități în perimetrul S.C. CLIENT DEMO S.R.L., privind respectarea obligațiilor contractuale din domeniul apărării împotriva incendiilor și a normelor specifice de apărare împotriva incendiilor (OMAI 163/2007 – art. 149 alin. (3));';
    const row =
      /^Coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic\nTRIMESTRIAL\nLa persoanele fizice și juridice care desfășoară activități în perimetru\n–\n–\nX\n–\n–\nX\n–\n–\nX\n–\n–\nX$/m;
    const letters = (text: string) =>
      text
        .slice(
          text.indexOf('Periodicitatea planificării controalelor:'),
          text.indexOf('Controlul efectuat se finalizează')
        )
        .match(/^[a-z]\) /gm);
    const text = documentText(renderDocument(read(decision), stageTwoData));
    expect(text).toContain(item);
    expect(text).toMatch(row);
    expect(text).toMatch(
      /^c\) coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic/m
    );
    expect(text).toMatch(/^f\) Maria POPESCU, în calitate de administrator/m);
    expect(letters(text)).toEqual(['a) ', 'b) ', 'c) ', 'd) ', 'e) ', 'f) ']);
    const without = documentText(renderDocument(read(decision), { ...stageTwoData, fire: sparse }));
    expect(without).not.toContain('persoanele fizice și juridice');
    expect(without).toMatch(
      /^b\) coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic/m
    );
    expect(without).toMatch(/^e\) Maria POPESCU, în calitate de administrator/m);
    expect(letters(without)).toEqual(['a) ', 'b) ', 'c) ', 'd) ', 'e) ']);
  });

  it('names the representative once in decision 9 when they are also the coordinator', () => {
    const decision = 'fire/1.9_fire_decision_control.docx';
    const text = documentText(renderDocument(read(decision), stageTwoData));
    expect(text).toContain(
      'f) Maria POPESCU, în calitate de administrator, împreună cu coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic – anual'
    );
    expect(text).toMatch(
      /^Administrator, cu coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic\nANUAL$/m
    );
    const same = documentText(
      renderDocument(read(decision), { ...stageTwoData, representativeIsCoordinator: true })
    );
    expect(same).toContain(
      'f) Maria POPESCU, în calitate de administrator și de coordonator privind apărarea împotriva incendiilor, împreună cu cadrul tehnic – anual'
    );
    expect(same).toMatch(
      /^Administrator \(coordonator privind apărarea împotriva incendiilor\), cu cadrul tehnic\nANUAL$/m
    );
    expect(same).not.toContain('împreună cu coordonatorul');
  });

  it('lists in decision 9 only the papers the control and the analysis leave', () => {
    const text = documentText(
      renderDocument(read('fire/1.9_fire_decision_control.docx'), stageTwoData)
    );
    const papers = text.slice(
      text.indexOf('se consemnează în următoarele documente:'),
      text.indexOf('De ducerea la îndeplinire')
    );
    expect(papers.match(/^[a-z]\) /gm)).toEqual(['a) ', 'b) ', 'c) ', 'd) ', 'e) ']);
    expect(text).not.toContain('sinteza lunară');
    expect(text).toContain('se aprobă printr-o hotărâre');
  });

  it('has decision 8 check the water reserve only where there is one, and the heating before the cold season', () => {
    const decision = 'fire/1.8_fire_decision_seasons.docx';
    const text = documentText(renderDocument(read(decision), stageTwoData));
    expect(text).toMatch(/^Rezervele de apă pentru incendiu se verifică zilnic de către Ion VLAD/m);
    expect(text).toMatch(/^\(1\) Înaintea sezonului rece, instalațiile și sistemele de încălzire/m);
    expect(text).toContain('(stingătoarele pe bază de apă sau cu spumă) și a gurilor hidranților');
    expect(text).toMatch(
      /^Prezenta decizie se aduce la cunoștința tuturor salariaților S\.C\. CLIENT DEMO S\.R\.L\./m
    );
    expect(text.match(/^\(\d\) /gm)).toEqual(['(1) ', '(2) ', '(3) ', '(4) ', '(5) ', '(6) ']);
    for (const gone of ['spumă chimică', 'hidrogen', 'apă recirculată'])
      expect(text).not.toContain(gone);
    const without = documentText(
      renderDocument(read(decision), { ...stageTwoData, fire: sparse, hasWaterReserve: false })
    );
    expect(without).not.toContain('Rezervele de apă');
    expect(without).toContain('(stingătoarele pe bază de apă sau cu spumă).');
  });

  it('presents in decision 6 the site sheet, the register, the hydrants and the alarm only where the client has them', () => {
    const decision = 'fire/1.6_fire_decision_instructions.docx';
    const alarm = {
      kindLabel: 'Instalație de detectare, semnalizare și avertizare la incendiu',
      description: '',
    };
    const render = (overrides: Record<string, unknown>, workplaceOverrides = {}) =>
      documentText(
        renderDocument(read(decision), {
          ...stageTwoData,
          ...overrides,
          fire: {
            ...stageTwoData.fire,
            workplaces: stageTwoData.fire.workplaces.map((each) => ({
              ...each,
              ...workplaceOverrides,
            })),
          },
        })
      );
    const full = render({}, { alarmInstallations: [alarm], hasEmergencyLighting: true });
    expect(full).toContain('prezentarea fișei obiectivului');
    expect(full).toContain('completarea registrului de control al instalațiilor;');
    expect(full).toContain(', a hidranților interiori și a dispozitivelor de alarmare;');
    expect(full).toContain(
      'sau prin acționarea celui mai apropiat buton de alarmare, unde există și se poate ajunge la el fără pericol,'
    );
    expect(full).toContain('și menținerea în funcțiune a iluminatului de siguranță;');
    expect(full).toContain(
      '(centrala și butoanele de semnalizare a incendiilor, stația de pompe de incendiu, hidranții de incendiu, stingătoarele,'
    );
    expect(full).toContain(
      'de iluminat, de forță și de iluminat de siguranță și sursele de rezervă destinate'
    );
    const hydrantsOnly = render({});
    expect(hydrantsOnly).toContain(' și a hidranților interiori;');
    expect(hydrantsOnly).not.toContain('dispozitivelor de alarmare');
    expect(hydrantsOnly).not.toContain('buton de alarmare');
    expect(hydrantsOnly).not.toContain('iluminatului de siguranță');
    const bare = render(
      { siteSheetInSet: false, installationRegister: false },
      { hasInteriorHydrants: false, hasExteriorHydrants: false, hasInstallations: false }
    );
    expect(bare).not.toContain('fișei obiectivului');
    expect(bare).not.toContain('registrului de control al instalațiilor');
    expect(bare).not.toContain('hidranților interiori');
    expect(bare).toContain(
      'punctele de comandă ale acestora (stingătoarele, posturile telefonice etc.);'
    );
    expect(bare).toContain('întrerupătoarele instalațiilor electrice de iluminat și de forță.');
    expect(bare).toMatch(/prin viu grai, iar incendiul se anunță la numărul unic de urgență 112/);
    expect(render({ installationRegister: false })).not.toContain(
      'registrului de control al instalațiilor'
    );
  });

  it.each([
    ['fire/1.2_fire_decision_training.docx', 'OMAI 712/2005 – art. 17¹'],
    ['fire/1.3_fire_decision_open_fire.docx', 'Legea 307/2006 – art. 19 alin. (1) lit. r¹⁶)'],
    ['fire/1.5_fire_decision_technician.docx', 'lit. r¹³) și r¹⁴)'],
  ])('%s prints the superscript of %s', (name, citation) => {
    expect(
      documentText(renderDocument(read(name), stageTwoData)).replaceAll('\u00a0', ' ')
    ).toContain(citation);
  });

  it('posts the instructions of every workplace on pages of their own, its means said alike twice', () => {
    const decision = 'fire/1.6_fire_decision_instructions.docx';
    const merged = renderDocument(read(decision), stageTwoData);
    const xml = new PizZip(merged).file('word/document.xml')!.asText();
    expect(xml.match(/<w:br w:type="page"\/>/g)).toHaveLength(2);
    const text = documentText(merged);
    expect(text.match(/^INSTRUCȚIUNI DE APĂRARE ÎMPOTRIVA INCENDIILOR$/gm)).toHaveLength(2);
    expect(text).toContain('ANEXA\nla Decizia nr. 7 SU din 19.01.2026');
    expect(text).toMatch(
      /^Locul de muncă: Depozit \(gelaterie\)\nAdresa: Timișoara, județul Timiș, Str. Lungă 5$/m
    );
    expect(text).toContain('Stingător tip P50 – Pulbere, 50 kg, carosabil: 1 buc.;');
    expect(text).toMatch(/^P50\nPulbere\n50 kg, carosabil\n1$/m);
    expect(text).toMatch(/^Total\n3$/m);
    expect(text).toContain(
      'personalul de execuție la 3 luni, respectiv în lunile februarie, mai, august și noiembrie, conform deciziei privind instruirea în domeniul situațiilor de urgență;'
    );
    expect(text).toContain('redate în decizia privind cadrul tehnic PSI.');
    expect(text).toContain('(Preluare din Legea 307/2006 – art. 19 alin. (1))');
    expect(text).toMatch(/^r¹⁶\)/m);
    expect(text).toContain(
      'Fumatul este permis numai în exteriorul clădirilor, în locurile amenajate și marcate „LOC PENTRU FUMAT” (în curtea interioară), conform'
    );
    expect(text.match(/^Conduita salvatorului cuprinde, în această ordine:$/gm)).toHaveLength(2);
    expect(text).not.toContain('50-60');
    const sparseText = documentText(
      renderDocument(read(decision), { ...stageTwoData, fire: sparse })
    );
    expect(sparseText).toContain(
      'Fumatul este interzis în toate spațiile și pe întreaga incintă a S.C. CLIENT DEMO S.R.L., conform deciziei privind fumatul.'
    );
    expect(sparseText).not.toContain('LOC PENTRU FUMAT');
    expect(sparseText).not.toContain('Măsuri specifice locului de muncă');
  });

  it('says in one line that no activity takes place at the registered office, with its address', () => {
    const list = read('fire/5.1_fire_means_list.docx');
    const line =
      'La sediul social, Cluj-Napoca, județul Cluj, Str. Florilor 3, nu se desfășoară activitate.';
    const text = documentText(
      renderDocument(list, {
        ...stageTwoData,
        officeWithoutActivity: { address: 'Cluj-Napoca, județul Cluj, Str. Florilor 3' },
      })
    );
    expect(text).toMatch(new RegExp(`^${line}$`, 'm'));
    expect(text.indexOf(line)).toBeLessThan(text.indexOf('NUMĂR ORIENTATIV DE STINGĂTOARE'));
    expect(text.indexOf(line)).toBeGreaterThan(text.lastIndexOf('Total stingătoare'));
    const without = documentText(renderDocument(list, stageTwoData));
    expect(without).not.toContain('nu se desfășoară activitate');
    expect(without).not.toMatch(/\n\n\n/);
  });

  it('shows where the means of a workplace stand only where some unit says it', () => {
    for (const [file, lead, row] of [
      [
        'fire/5.1_fire_means_list.docx',
        'Amplasarea mijloacelor de primă intervenție:',
        /^Laborator\nStingător P6 – Pulbere, 6\u00a0kg\nbuc\.\n2$/m,
      ],
      [
        'fire/1.6_fire_decision_instructions.docx',
        'Mijloacele de primă intervenție sunt amplasate astfel:',
        /^1\.\nLaborator\nStingător P6 – Pulbere, 6\u00a0kg\n2$/m,
      ],
    ] as const) {
      const text = documentText(renderDocument(read(file), stageTwoData));
      expect(text.split(lead)).toHaveLength(3);
      expect(text).toMatch(row);
      expect(text).toMatch(/^—\nStingător P50 – Pulbere, 50\u00a0kg, carosabil\n(buc\.\n)?1$/m);
      const without = documentText(renderDocument(read(file), { ...stageTwoData, fire: sparse }));
      expect(without).not.toContain(lead);
    }
  });

  it('lists every extinguisher in its register, then the blank rows', () => {
    const register = renderDocument(read('fire/6.4_fire_extinguisher_register.docx'), data);
    const text = documentText(register);
    expect(text).toMatch(/^P6 – Pulbere, 6\u00a0kg, nr\. inventar 0012\nMagazin – Laborator$/m);
    expect(text).toMatch(/^G5 – Dioxid de carbon \(CO₂\), 5\u00a0kg\nDepozit$/m);
    const grid = new PizZip(register)
      .file('word/document.xml')!
      .asText()
      .match(/<w:tbl>[\s\S]*?<\/w:tbl>/g)!
      .at(-2)!;
    expect(grid.match(/<w:tr[ >]/g)).toHaveLength(2 + 2 + 7);
    expect(grid.match(/<w:tblHeader\/>/g)).toHaveLength(2);
  });

  it('gives every installation a sheet and a table of events of its own, the note once', () => {
    const register = renderDocument(read('fire/6.3_fire_installation_register.docx'), data);
    const text = documentText(register);
    expect(text.match(/^REGISTRU DE CONTROL$/gm)).toHaveLength(2);
    expect(text.match(/^Date evenimente$/gm)).toHaveLength(2);
    expect(text).toContain(
      'Date evenimente\nFișa nr. 1 – Hidranți interiori – Unul pe nivel – Magazin'
    );
    expect(text.match(/^Notă$/gm)).toHaveLength(1);
    expect(text).toMatch(/^Nr\. crt\. \(fișă\)\n2$/m);
    expect(text).toMatch(/^Denumirea instalației\nHidranți interiori – Unul pe nivel$/m);
    expect(text).toMatch(
      /^Caracteristici principale \(loc amplasare, zone protejate, componente etc\.\)\nMagazin$/m
    );
    expect(text).toMatch(
      /^Persoana fizică\/juridică ce execută verificarea, întreținerea, repararea\nS\.C\. HIDRANȚI DEMO S\.R\.L\.$/m
    );
    const xml = new PizZip(register).file('word/document.xml')!.asText();
    expect(xml.match(/<w:br w:type="page"\/>/g)).toHaveLength(3);
    expect(text).not.toContain('nu are înregistrată nicio instalație');
  });

  it('says a unit has no installation and leaves one sheet blank for the first', () => {
    const text = documentText(
      renderDocument(read('fire/6.3_fire_installation_register.docx'), {
        ...data,
        installationSheets: [
          { first: true, blank: true, number: '', name: '', place: '', maintainer: '' },
        ],
      })
    );
    expect(text).toContain(
      'Unitatea nu are înregistrată nicio instalație de detectare, semnalizare, alarmare, alertare, limitare sau stingere a incendiilor. Pentru fiecare instalație de acest fel pusă în funcțiune se completează o fișă ca cea de mai jos.'
    );
    expect(text.match(/^REGISTRU DE CONTROL$/gm)).toHaveLength(1);
    expect(text).toMatch(/^Nr\. crt\. \(fișă\)\nDenumirea instalației\nProducător/m);
  });

  it('records the evacuation exercises with the intervention ones, their conclusions attached', () => {
    expect(documentText(renderDocument(read('fire/6.1_fire_registers.docx'), data))).toContain(
      'EVIDENȚA EXERCIȚIILOR DE INTERVENȚIE\nefectuate la S.C. CLIENT DEMO S.R.L.\n(se înscriu și exercițiile de evacuare; concluziile rezultate din fiecare exercițiu se anexează)'
    );
  });

  it('cites the control decision for the internal controls only while the set holds it', () => {
    const decision = read('fire/1.6_fire_decision_instructions.docx');
    expect(documentText(renderDocument(decision, stageTwoData))).toContain(
      'a) executarea controalelor interne conform planificării din decizia privind controlul propriu;'
    );
    const without = documentText(
      renderDocument(decision, { ...stageTwoData, controlDecision: false })
    );
    expect(without).toContain('a) executarea controalelor interne;');
    expect(without).not.toContain('decizia privind controlul propriu');
  });

  // The engine repeats a list's paragraphs under one numbering: a counted list would count on
  // from one workplace to the next.
  it('counts no list in the posted instructions, which repeat per workplace', () => {
    const zip = new PizZip(read('fire/1.6_fire_decision_instructions.docx'));
    const xml = zip.file('word/document.xml')!.asText();
    const numbering = zip.file('word/numbering.xml')!.asText();
    const firstLevelFormat = (numId: string) => {
      const num = new RegExp(`<w:num w:numId="${numId}"[^>]*>[\\s\\S]*?</w:num>`).exec(
        numbering
      )![0];
      const override = /<w:lvlOverride w:ilvl="0">[\s\S]*?<w:numFmt w:val="(\w+)"/.exec(num)?.[1];
      if (override) return override;
      const abstractId = /<w:abstractNumId w:val="(\d+)"/.exec(num)![1];
      const abstract = new RegExp(
        `<w:abstractNum [^>]*w:abstractNumId="${abstractId}"[\\s\\S]*?</w:abstractNum>`
      ).exec(numbering)![0];
      return /<w:lvl w:ilvl="0"[\s\S]*?<w:numFmt w:val="(\w+)"/.exec(abstract)![1];
    };
    const posted = xml.slice(xml.indexOf('INSTRUCȚIUNI DE APĂRARE ÎMPOTRIVA INCENDIILOR'));
    const numIds = new Set(
      [...posted.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((match) => match[1]!)
    );
    numIds.delete('0');
    expect(numIds.size).toBeGreaterThan(0);
    expect([...numIds].map(firstLevelFormat).filter((format) => format !== 'bullet')).toEqual([]);
  });

  it('lists each dangerous substance in a table with every field, the empty ones to fill in', () => {
    const list = documentText(
      renderDocument(read('fire/5.3_fire_substances_list.docx'), stageTwoData)
    );
    expect(list).toContain('LISTA SUBSTANȚELOR PERICULOASE');
    expect(list).toContain(
      'Lista substanțelor periculoase utilizate în cadrul S.C. CLIENT DEMO S.R.L., întocmită în baza prevederilor Legii 307/2006 – art. 19 alin. (1) lit. f) și ale OMAI 163/2007 – art. 18 lit. p). Lista se actualizează permanent, ori de câte ori se schimbă substanțele utilizate sau cantitățile lor, și se transmite inspectoratului pentru situații de urgență.'
    );
    expect(list).toContain('Substanța 1: Propan');
    expect(list).toContain('Substanța 2: Diluant');
    expect(list).not.toContain('Câmp');
    expect(list).toContain('Proprietăți fizico-chimice(secțiunea 9 a fișei cu date de securitate)');
    expect(list).toContain('Flam. Gas 1, H220; Press. Gas, H280');
    expect(list).toContain('Cușca metalică din curte');
    expect(list.match(/DE COMPLETAT/g)).toHaveLength(5);
    expect(list).not.toContain('nu utilizează substanțe periculoase');
    expect(list).toContain('Data: 19.01.2026');
    expect(list).toContain('Cadru tehnic PSI al S.C. SERVICIU EXTERN S.R.L.');
    expect(list).toContain('Administrator al S.C. CLIENT DEMO S.R.L.');
  });

  it('declares in one paragraph that a client uses no dangerous substances, with no table', () => {
    const declared = renderDocument(read('fire/5.3_fire_substances_list.docx'), {
      ...stageTwoData,
      fire: sparse,
    });
    const text = documentText(declared);
    expect(text).toContain(
      'S.C. CLIENT DEMO S.R.L. declară că în activitatea sa nu utilizează substanțe periculoase.'
    );
    expect(text).not.toContain('Substanța 1');
    expect(text).not.toContain('DE COMPLETAT');
    expect(text).toContain('Maria POPESCU');
    expect(
      new PizZip(declared)
        .file('word/document.xml')!
        .asText()
        .match(/<w:tbl>/g)
    ).toHaveLength(1);
  });

  it("follows the site sheet row by row, a gap printing the mark and the model's instruction", () => {
    const file = read('fire/7.1_fire_site_sheet.docx');
    const text = documentText(renderDocument(file, stageTwoData));
    expect(text).toContain('FIȘA OBIECTIVULUI\n(OPERATORUL ECONOMIC/INSTITUȚIA)');
    expect(text).toContain(
      'Fișa obiectivului S.C. CLIENT DEMO S.R.L., întocmită în baza prevederilor OMAI 163/2007 – art. 18 lit. b) și art. 19, după modelul în vigoare al fișei obiectivului.'
    );
    expect(text).toContain(
      'Un exemplar din fișa obiectivului se trimite la inspectoratul județean/al municipiului București pentru situații de urgență.'
    );
    expect(text).toContain('Denumirea operatorului economic/instituției\nS.C. CLIENT DEMO S.R.L.');
    expect(text).toContain(
      'Administrator/Conducător – telefon domiciliu\nDE COMPLETAT(telefonul de domiciliu)'
    );
    expect(text).toContain(
      '– Magazin: Timișoara, Str. Lungă 5\n– Depozit: Timișoara, Str. Scurtă 2'
    );
    expect(text).toContain(
      '1. Date generale privind apărarea împotriva incendiilor și protecția civilă\n1.1. Aspecte generale'
    );
    expect(text).toContain('Clădirea 2 (Depozit): DE COMPLETAT');
    expect(text).toContain(
      '1.2.1. Clădirea 1: Magazin, Timișoara, Str. Lungă 5\nDate constructive'
    );
    expect(text).toContain(
      'Date tehnice\nHidranți interiori/coloane uscate\nexistă: Unul pe nivel'
    );
    expect(text).toContain(
      '1.2.2. Clădirea 2: Depozit\nDate constructive\nStabilitatea la foc\nDE COMPLETAT'
    );
    expect(text).toContain('Substanța 1: Propan');
    expect(text).toContain('Mod de operare\nDE COMPLETAT(modul de manipulare și de utilizare)');
    expect(text).toContain(
      '3. Organizarea apărării împotriva incendiilor/activității de protecție civilă'
    );
    expect(text).toContain('Serviciu privat pentru situații de urgență\nnu există; nu este cazul');
    expect(text).not.toContain('nu utilizează substanțe periculoase');
    expect(text).not.toContain('Fișa nu cuprinde clădiri');
    expect(text).toContain('Data: 19.01.2026');
    expect(text).toContain('Cadru tehnic PSI al S.C. SERVICIU EXTERN S.R.L.');
    expect(text).toContain('Administrator/Conducător');
    expect(text).toContain('Administrator al S.C. CLIENT DEMO S.R.L.');
    expect(text).toContain('semnătura\nMaria POPESCU');
    const xml = new PizZip(renderDocument(file, stageTwoData)).file('word/document.xml')!.asText();
    expect(xml.match(/<w:tbl>/g)).toHaveLength(7);

    const sparseText = documentText(
      renderDocument(file, { ...stageTwoData, fire: { ...fire, siteSheet: sparse.siteSheet } })
    );
    expect(sparseText).toContain(
      'Fișa nu cuprinde clădiri: activitatea se desfășoară numai în puncte de lucru temporare sau mobile, enumerate mai sus.'
    );
    expect(sparseText).toContain(
      'S.C. CLIENT DEMO S.R.L. declară că în activitatea sa nu utilizează substanțe periculoase.'
    );
    expect(sparseText).not.toContain('Date constructive');
    expect(sparseText).not.toContain('Substanța 1');
  });

  it('reports on the half-year from what the app holds, each section of art. 152 left to fill in', () => {
    const file = read('fire/7.2_fire_annual_report.docx');
    const rendered = renderDocument(file, stageTwoData);
    const text = documentText(rendered);
    expect(text).toContain(
      'RAPORTUL DE EVALUARE A CAPACITĂȚII DE APĂRARE ÎMPOTRIVA INCENDIILOR\npe semestrul II 2026 (raport\u00a0anual)'
    );
    expect(text).toContain(
      'Raport întocmit pentru S.C. CLIENT DEMO S.R.L. în baza prevederilor Legii 307/2006 – art. 27 alin. (1) lit. j) și ale OMAI 163/2007 – art. 18 lit. c), art. 151 și art. 152, pentru analiza de către conducere a activității de apărare împotriva incendiilor din anul 2026. Raportul pe semestrul al II-lea ține loc și de raportul anual de evaluare a nivelului de apărare împotriva incendiilor, de aceea cuprinde întregul an.'
    );
    expect(new PizZip(rendered).file('word/header1.xml')!.asText()).toContain(
      'Raportul de evaluare a capacității de apărare împotriva incendiilor – semestrul II 2026 (raport\u00a0anual)'
    );
    expect(text).not.toMatch(/ciornă|negenerat/);
    expect(text).toContain(
      '– Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a04\u00a0SU din 19.01.2026;'
    );
    expect(text).toContain(
      '– Decizia privind instruirea în domeniul situațiilor de urgență, nr.\u00a05\u00a0SU din 19.01.2026.'
    );
    expect(text).toContain(
      'Cadrul tehnic PSI\nDan MARIN, certificat seria A nr. 1234/2024, reprezentant al S.C. SERVICIU EXTERN S.R.L.'
    );
    expect(text).toContain('2.1. Magazin, Timișoara, Str. Lungă 5');
    expect(text).toContain('2.2. Depozit, Timișoara, Str. Scurtă 2');
    expect(text).toContain('Hidranți interiori\n1 instalație\n12.03.2027');
    expect(text).toContain('Personal administrativ\nContabil\nla 6 luni\nfebruarie, august');
    expect(text).toContain('Controalele planificate prin decizia privind controlul propriu:');
    expect(text).toContain(
      'Incendii și alte evenimente produse în anul 2026\nDE COMPLETAT(data, locul, cauza și urmările'
    );
    expect(text).toContain('Fișa obiectivului\nneîntocmit');
    expect(text).toContain(
      'Din cele 2 documente cerute operatorului, 1 este emis și 1 nu este întocmit încă.'
    );
    expect(text).toContain(
      'Instruirea periodică planificată prin decizia privind instruirea, câte 2\u00a0ore pe ședință, în perioada analizată:'
    );
    expect(text).toContain('Persoanele cu atribuții și numărul angajaților, la data raportului:');
    expect(text).toContain('Mijloacele tehnice din dotare, la data raportului:');
    expect(text).toContain(
      '6. Starea documentelor de apărare împotriva incendiilor, la data raportului'
    );
    expect(text).not.toContain('întocmite după perioada analizată');
    expect(text).toContain('7. Concluzii și măsuri propuse pentru anul 2027');
    expect(text).toContain('Data: 19.01.2026');
    expect(text).toContain('Aprobat');
    expect(text).toContain('Administrator al S.C. CLIENT DEMO S.R.L.');
    expect(text).toContain('semnătura\nMaria POPESCU');
    expect(text).not.toContain('Documentația nu cuprinde o decizie privind controlul propriu');
    expect(text).toContain(
      'Modificări în organizare și implementarea noilor prevederi legale\nDeciziile emise în anul 2026:\n– Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a04\u00a0SU din 19.01.2026;\n– Decizia privind instruirea în domeniul situațiilor de urgență, nr.\u00a05\u00a0SU din 02.06.2026, revizia 2.\nDE COMPLETAT(noile prevederi legale aplicate și stadiul îndeplinirii măsurilor stabilite la analiza anterioară)'
    );
    expect(text).toContain(
      'Instruirile efectuate și rezultatele testării\nPotrivit evidenței instruirilor, în anul 2026 s-a efectuat: 1 instructaj periodic, în luna februarie, la care au participat 2 angajați.\nÎn aceeași perioadă, potrivit rezultatelor consemnate, testul anual a fost promovat de 2 angajați.\n4. Controlul propriu'
    );
    expect(text.split('DE COMPLETAT')).toHaveLength(11);

    const sparseText = documentText(
      renderDocument(file, {
        ...stageTwoData,
        fire: { ...fire, annualReport: sparse.annualReport },
      })
    );
    expect(sparseText).toContain(
      'Raport întocmit pentru S.C. CLIENT DEMO S.R.L. în baza prevederilor Legii 307/2006 – art. 27 alin. (1) lit. j) și ale OMAI 163/2007 – art. 151 și art. 152, pentru analiza de către conducere a activității de apărare împotriva incendiilor din semestrul I al anului 2026.\n1. Organizarea apărării împotriva incendiilor în semestrul I al anului 2026'
    );
    expect(sparseText).toContain(
      '7. Concluzii și măsuri propuse pentru semestrul II al anului 2026'
    );
    expect(sparseText).toContain(
      'Documentația nu cuprinde o decizie privind controlul propriu; controlul se face de persoanele desemnate prin decizia privind organizarea apărării împotriva incendiilor.'
    );
    expect(sparseText).toContain(
      'Toate documentele cerute operatorului sunt în curs de întocmire.'
    );
    expect(sparseText).not.toContain(
      'Deciziile conducerii privind apărarea împotriva incendiilor:'
    );
    expect(sparseText).toContain(
      'Decizii întocmite după perioada analizată:\n– Decizia privind instruirea în domeniul situațiilor de urgență, nr.\u00a05\u00a0SU din 06.07.2026.'
    );
    expect(sparseText).not.toContain('Instruirea periodică planificată');
    expect(sparseText).toContain(
      'Instruirea periodică se planifică prin decizia privind instruirea, nr.\u00a05\u00a0SU din 06.07.2026, întocmită după perioada analizată.'
    );
    expect(sparseText).toContain(
      'Modificări în organizare și implementarea noilor prevederi legale\nDE COMPLETAT(deciziile emise sau modificate în perioada analizată, noile prevederi legale aplicate și stadiul îndeplinirii măsurilor stabilite la analiza anterioară)'
    );
    expect(sparseText).toContain(
      'Instruirile efectuate și rezultatele testării\nDE COMPLETAT(instructajele introductive generale, specifice locului de muncă și periodice efectuate, numărul participanților și rezultatele testării)'
    );
    expect(sparseText).not.toContain('Potrivit evidenței instruirilor');
    expect(sparseText.split('DE COMPLETAT')).toHaveLength(12);
    expect(sparseText).not.toContain('Controalele planificate');

    const controlLaterText = documentText(
      renderDocument(file, {
        ...stageTwoData,
        fire: {
          ...fire,
          annualReport: {
            ...fire.annualReport,
            controls: [],
            hasControls: false,
            noControls: false,
            controlDecisionLater: { reference: 'nr.\u00a012\u00a0SU din 05.01.2027' },
          },
        },
      })
    );
    expect(controlLaterText).toContain(
      'Controalele se planifică prin decizia privind controlul propriu, nr.\u00a012\u00a0SU din 05.01.2027, întocmită după perioada analizată.'
    );
    expect(controlLaterText).not.toContain('Controalele planificate');
    expect(controlLaterText).not.toContain('Documentația nu cuprinde');
  });

  it('schedules the checks of each workplace in one table, or says there is nothing to schedule', () => {
    const rendered = renderDocument(read('fire/5.4_fire_maintenance_schedules.docx'), stageTwoData);
    const text = documentText(rendered);
    expect(text).toContain('GRAFICELE DE ÎNTREȚINERE ȘI VERIFICARE');
    expect(text).toContain(
      'Graficele de întreținere și verificare a mijloacelor tehnice de apărare împotriva incendiilor din dotarea S.C. CLIENT DEMO S.R.L., întocmite în baza prevederilor OMAI 163/2007 – art. 18 lit. q) și ale OMAI 135/2023 – art. 8, art. 9, art. 12 și art. 19'
    );
    expect(text).toContain('Magazin (gelaterie)');
    expect(text).toContain('Ce se verifică\nPeriodicitatea\nCine efectuează\nTemei / observații');
    expect(text).toContain('la cel mult 6 luni, în iunie și decembrie');
    expect(text).toContain(
      'Instalația de utilizare a gazelor naturale\nanual\nOperatorul de distribuție\n—'
    );
    expect(text).toContain('Depozit (depozitare)');
    expect(text).toContain(
      'La acest loc de muncă nu există mijloace sau instalații de apărare împotriva incendiilor care să necesite întreținere ori verificare periodică.'
    );
    expect(text).toContain('Data: 19.01.2026');
    expect(text).toContain('Cadru tehnic PSI al S.C. SERVICIU EXTERN S.R.L.');
    expect(text).toContain('Administrator al S.C. CLIENT DEMO S.R.L.');
    const xml = new PizZip(rendered).file('word/document.xml')!.asText();
    expect(xml.match(/<w:tbl>/g)).toHaveLength(2);
    expect(xml.match(/<w:tblHeader\/>/g)).toHaveLength(2);
  });

  it('gives every workplace a page of its own on the posted sheet', () => {
    const sheet = renderDocument(read('fire/5.2_fire_workplace_organization.docx'), stageTwoData);
    const xml = new PizZip(sheet).file('word/document.xml')!.asText();
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(2);
    expect(documentText(sheet).match(/ORGANIZAREA APĂRĂRII ÎMPOTRIVA INCENDIILOR/g)).toHaveLength(
      2
    );
  });

  it('puts the alarm installations under alarm and the extinguishing ones under limiting and extinguishing', () => {
    const sheet = 'fire/5.2_fire_workplace_organization.docx';
    const equipped = {
      ...fire,
      workplaces: [
        {
          ...workplace,
          alarmInstallations: [
            {
              kindLabel: 'Instalație de detectare și alarmare la incendiu',
              description: 'Centrală',
            },
          ],
          hasEmergencyLighting: true,
        },
      ],
    };
    const text = documentText(renderDocument(read(sheet), { ...stageTwoData, fire: equipped }));
    expect(text).toContain(
      '1. Mijloace de alarmare/alertare\nTelefon 112 – serviciul profesionist pentru situații de urgență\nInstalație de detectare și alarmare la incendiu – Centrală\nConducătorul locului de muncă: Ion VLAD, șef magazin'
    );
    expect(text).toContain(
      '2. Instalații și dispozitive de limitare și stingere a incendiilor\nHidranți interiori – Unul pe nivel\nStingător P6 – Pulbere, 6 kg: 2 buc.\nStingător P50 – Pulbere, 50 kg, carosabil: 1 buc.\nLadă cu nisip: 1 buc.\n3. Mijloace de protecție a salariaților\nDE COMPLETAT\n4.'
    );
    expect(text).toContain(
      'Loc de adunare: Parcarea din spate\nCăile de evacuare au iluminat de siguranță.'
    );
    expect(text).toContain('declanșare/oprire instalații: Ion VLAD.');
    const bare = documentText(renderDocument(read(sheet), { ...stageTwoData, fire: sparse }));
    expect(bare).toContain('declanșare/oprire instalații: Ion VLAD.');
    expect(bare).toContain(
      '2. Instalații și dispozitive de limitare și stingere a incendiilor\nStingător P6 – Pulbere, 6 kg: 2 buc.\nStingător P50 – Pulbere, 50 kg, carosabil: 1 buc.\n3. Mijloace de protecție a salariaților\nNu este cazul\n4.'
    );
    expect(bare).not.toContain('iluminat de siguranță');
  });

  it('marks an unset specific measure with a dash on the posted sheet', () => {
    const sheet = 'fire/5.2_fire_workplace_organization.docx';
    expect(documentText(renderDocument(read(sheet), stageTwoData))).toMatch(
      /^5\. Măsuri specifice\nVitrinele se opresc noaptea\.$/m
    );
    expect(documentText(renderDocument(read(sheet), { ...stageTwoData, fire: sparse }))).toMatch(
      /^5\. Măsuri specifice\n—$/m
    );
  });

  it.each(fireFiles)('%s keeps no author, company or title of the original', (name) => {
    const zip = new PizZip(read(name));
    const core = zip.file('docProps/core.xml')?.asText() ?? '';
    for (const tag of ['dc:creator', 'cp:lastModifiedBy', 'dc:title']) {
      expect(new RegExp(`<${tag}>[^<]+</${tag}>`).test(core), tag).toBe(false);
    }
    expect(zip.file('docProps/app.xml')?.asText() ?? '').not.toMatch(/<(Company|Manager)>[^<]/);
  });

  it.each([
    'fire/6.0_fire_cover_registers.docx',
    'fire/1.0_fire_cover_decisions.docx',
    'fire/2.0_fire_cover_own_instructions.docx',
    'fire/3.0_fire_cover_training_themes.docx',
    'fire/4.0_fire_cover_tests.docx',
  ])('%s uses full-width text and has the technician sign for the provider', (name) => {
    const template = read(name);
    const zip = new PizZip(template);
    for (const part of ['document', 'styles']) {
      expect(zip.file(`word/${part}.xml`)!.asText()).not.toMatch(/<w:w[\s/>]/);
    }
    const text = documentText(renderDocument(template, data));
    expect(text).toContain('Cadru tehnic PSI al S.C. SERVICIU EXTERN S.R.L.');
    expect(text).toContain('semnătura\nDan MARIN');
    expect(text).toContain('Administrator al S.C. CLIENT DEMO S.R.L.');
    expect(text).toContain('semnătura\nMaria POPESCU');
  });

  it('names the own instructions themselves in the motto above their cover title', () => {
    const text = documentText(
      renderDocument(read('fire/2.0_fire_cover_own_instructions.docx'), data)
    );
    expect(text).toContain(
      'Prezentele instrucțiuni proprii în domeniul situațiilor de urgență sunt obligatorii'
    );
    expect(text).toContain('și se aplică la toate locurile de muncă.\nINSTRUCȚIUNI PROPRII');
  });

  it('lists the decisions the set holds on their cover, the two required from ten employees last', () => {
    const cover = (seasonsDecision: boolean, controlDecision: boolean) =>
      documentText(
        renderDocument(read('fire/1.0_fire_cover_decisions.docx'), {
          ...data,
          seasonsDecision,
          controlDecision,
        })
      ).match(/^\d\. .*$/gm);
    const nine = cover(true, true)!;
    expect(nine.map((item) => item.slice(0, 2))).toEqual([
      '1.',
      '2.',
      '3.',
      '4.',
      '5.',
      '6.',
      '7.',
      '8.',
      '9.',
    ]);
    expect(nine[4]).toMatch(/^5\. Modul de îndeplinire a atribuțiilor de cadru tehnic/);
    expect(nine[7]).toMatch(/^8\. Modul de reglementare a lucrărilor în timpul sezonului rece/);
    expect(nine[8]).toMatch(/^9\. Controlul propriu/);
    expect(nine.every((item) => item.endsWith('.'))).toBe(true);
    expect(cover(false, false)).toEqual(nine.slice(0, 7));
    expect(cover(false, true)).toEqual([...nine.slice(0, 7), nine[8]!.replace(/^9\./, '8.')]);
    expect(cover(true, false)).toEqual(nine.slice(0, 8));
  });

  it('lists the installation register on the cover of the registers only while the set holds it', () => {
    const cover = (installationRegister: boolean) =>
      documentText(
        renderDocument(read('fire/6.0_fire_cover_registers.docx'), {
          ...data,
          installationRegister,
        })
      ).match(/^\d\. .*$/gm);
    expect(cover(true)).toHaveLength(9);
    expect(cover(true)![4]).toMatch(/^5\. Registru de control pentru instalațiile/);
    expect(cover(false)).toEqual([
      ...cover(true)!.slice(0, 4),
      '5. Registru de evidență a controlului stingătoarelor de incendiu;',
      '6. Graficul și raportul exercițiilor de intervenție și evacuare;',
      '7. Raport de control propriu;',
      '8. Proces-verbal de instructaj pentru personalul din afara operatorului economic.',
    ]);
  });

  it('names the annual training schedule on the cover of the themes', () => {
    expect(documentText(read('fire/3.0_fire_cover_training_themes.docx'))).toContain(
      'Tematica este însoțită de graficul anual de instruire, cu zilele instructajului periodic.'
    );
  });

  it('lists the fire-safety modules its positions apply as annexes, in the contents and in chapter XXIV', () => {
    const own = read('fire/2.1_fire_own_instructions.docx');
    const text = documentText(renderDocument(own, stageTwoData));
    const chapter = text.slice(
      text.lastIndexOf('Capitolul XXIV.'),
      text.lastIndexOf('Bibliografie')
    );
    expect(chapter.split('\n').filter(Boolean)).toEqual([
      'Capitolul XXIV. Instrucțiuni proprii în domeniul situațiilor de urgență specifice activităților și echipamentelor de muncă din cadrul S.C. CLIENT DEMO S.R.L.',
      'Instrucțiunile specifice posturilor de lucru, întocmite pe activități și echipamente de muncă, sunt anexate prezentelor instrucțiuni proprii și fac parte din ele. Fiecare post de lucru le aplică pe cele care îl privesc.',
      'Anexa 1. I.P.S.U. Lucrul cu foc deschis (versiunea din 11.10.2026)',
      'Anexa 2. I.P.S.U. Depozitarea buteliilor (versiunea din 02.10.2026)',
    ]);
    expect(text).toMatch(
      /^Capitolul XXIII\. Dispoziții finale\nCapitolul XXIV\. Instrucțiuni proprii .*S\.C\. CLIENT DEMO S\.R\.L\.\nBibliografie\nAnexa 1\. I\.P\.S\.U\. Lucrul cu foc deschis\nAnexa 2\. I\.P\.S\.U\. Depozitarea buteliilor$/m
    );

    const none = documentText(
      renderDocument(own, { ...stageTwoData, annexes: [], noAnnexes: true })
    );
    expect(
      none
        .slice(none.lastIndexOf('Capitolul XXIV.'), none.lastIndexOf('Bibliografie'))
        .split('\n')
        .filter(Boolean)
        .slice(1)
    ).toEqual([
      'Niciun post de lucru nu necesită instrucțiuni specifice dincolo de prevederile comune de mai sus.',
    ]);
    expect(none).not.toMatch(/^Anexa \d/m);
  });

  it('keeps the general chapters of the own instructions, its contents without page numbers', () => {
    const text = documentText(
      renderDocument(read('fire/2.1_fire_own_instructions.docx'), stageTwoData)
    );
    // Each chapter twice: its row in the contents, then its title.
    expect(text.match(/^Capitolul [IVX]+\. /gm)).toHaveLength(48);
    expect(text.match(/^Capitolul XXII\. Stingătoarele de incendiu$/gm)).toHaveLength(2);
    expect(text).toContain('(Preluare din OMAI 135/2023 – Anexa 1)');
    expect(text).toContain('(Preluare din OMAI 712/2005 – art. 21) Instructajul periodic');
    expect(text).toContain('pe o durată de cel puțin două ore');
    expect(text).toContain(
      'testul de verificare a cunoștințelor privind situațiile de urgență la angajare'
    );
    expect(text).toContain(
      'testul anual de verificare a cunoștințelor privind situațiile de urgență'
    );
    expect(text).toContain('lucrările prevăzute la art. 36 din OMAI 712/2005');
    expect(text).toContain('prevăzut la art. 101 din OMAI 163/2007');
    expect(text).toContain(
      'Prezentele instrucțiuni proprii în domeniul situațiilor de urgență sunt obligatorii și se aplică la toate locurile de muncă'
    );
    for (const gone of [
      'compartimentelor de muncă',
      'riscuri de accidentare',
      'formației de intervenție',
      'oțetul și sifonul',
      'copiii în firide',
      'buc./300 mp',
      '60 minute',
      'TLMSU',
      'cazărmi',
      '0-ZERO',
      '50-60',
      'haloni',
      'Tehnici de securitate la incendiu',
      'spumă chimică',
      'funcționează prin răsturnare',
      'tip S',
    ]) {
      expect(text).not.toContain(gone);
    }
  });

  it('has whoever sees a fire call 112, and no one sent into smoke, a burning car or a live junction box', () => {
    const text = documentText(
      renderDocument(read('fire/2.1_fire_own_instructions.docx'), stageTwoData)
    );
    expect(text).toContain('Apoi sună imediat la 112, dintr-un loc sigur');
    expect(text).toContain(
      'pompierii se anunță imediat la numărul unic de urgență 112 de persoana care a observat incendiul'
    );
    expect(text).toContain('nu deschideți ușa sau ferestrele acestei încăperi');
    expect(text).toContain('nu aruncați apă peste carburantul aprins');
    expect(text).toContain('se predau pentru reîncărcare unei persoane atestate');
    for (const gone of [
      'la solicitarea șefului echipei de primă intervenție sau a conducerii se vor anunța',
      'pătrunderea în interior se face',
      'deschideți ferestrele pentru evacuarea fumului',
      'desfaceți capacul dozei',
      'împingeți mașina',
      'chiar cu apă aruncată cu găleata',
      'apă, sifon',
      'neofalină, petrosin',
      'neofalină, petrol',
      'lămpile cu petrol',
      'tip G',
      'tip P',
      'stingătorul P',
      'pulbere (P)',
      'tip IP și IPY',
      'recuperate și repuse în funcțiune',
      'se înfășoară cu un cearșaf',
    ]) {
      expect(text).not.toContain(gone);
    }
  });

  it.each([
    '2.1_general_training_material.docx',
    '3.1_own_instructions.docx',
    'fire/1.6_fire_decision_instructions.docx',
    'fire/2.1_fire_own_instructions.docx',
  ])('%s gives no advice on fire that could hurt whoever follows it', (file) => {
    const text = documentText(read(file));
    for (const gone of [
      'cu mâna înfășurată',
      'prelată udă',
      'prelată umedă',
      'pătrunderea în interior',
      'pătrundeți prin deschiderea forțată',
      'deschideți ferestrele pentru evacuarea fumului',
      'aplicați-vă pe față',
      'desfaceți capacul dozei',
      'scoaterea siguranței',
      'scoaterea legăturilor de la baterie',
      'împingeți mașina',
      'apă aruncată cu găleata',
      'dezbrăcați-le imediat',
      'o pătură, o haină sau',
      'o pătură sau cu o haină',
      'Salvați persoanele aflate în pericol',
    ]) {
      expect(text).not.toContain(gone);
    }
  });

  it('quotes no commerce rules of OMAI 187/2010 and no client service to every client of the own instructions', () => {
    const text = documentText(
      renderDocument(read('fire/2.1_fire_own_instructions.docx'), stageTwoData)
    );
    expect(text).not.toContain('Preluare din OMAI 187/2010');
    for (const gone of ['spațiile pentru comerț', 'servirea clienților', 'recepție marfă']) {
      expect(text).not.toContain(gone);
    }
    expect(text).toContain(
      'Controlul propriu al respectării normelor de apărare împotriva incendiilor este obligatoriu și se organizează potrivit art. 237 din prezentele instrucțiuni.'
    );
    expect(text).not.toMatch(/prezentul ordin|prezentele norme generale|prezentele dispoziții/);
  });

  it('quotes OMAI 163/2007 art. 17 in the own instructions from ten employees and art. 20 below', () => {
    const textAt = (fromTenEmployees: boolean) =>
      documentText(
        renderDocument(read('fire/2.1_fire_own_instructions.docx'), {
          ...stageTwoData,
          fromTenEmployees,
        })
      );
    const [large, small] = [textAt(true), textAt(false)];
    const fromTen = '(Preluare din OMAI 163/2007 – art. 17)\nActele de autoritate';
    const underTen = '(Preluare din OMAI 163/2007 – art. 20 alin. (2) și (3))';
    expect(large).toContain(fromTen);
    expect(large).toContain(
      'j) măsuri speciale de apărare împotriva incendiilor pentru perioadele caniculare sau secetoase.'
    );
    expect(large).not.toContain(underTen);
    expect(small).toContain(underTen);
    expect(small).not.toContain(fromTen);
    expect(large).not.toContain('fromTenEmployees');
  }, 30_000);

  it('gives every staff category with posts a block of the workplace and the periodic training', () => {
    const themes = 'fire/3.1_fire_training_themes.docx';
    const text = documentText(
      renderDocument(read(themes), { ...stageTwoData, workplaceManagers: [{ name: 'Ion VLAD' }] })
    );
    expect(text).not.toContain('[object Object]');
    expect(text).toContain('Periodicitate: la 6 luni');
    expect(text).toContain('Periodicitate: la 3 luni');
    expect(text).toContain(
      'Cine efectuează instruirea: S.C. SERVICIU EXTERN S.R.L. – Dan MARIN (cadru tehnic PSI)'
    );
    expect(text.match(/^Funcția: Personal administrativ \(Manager magazin\)$/gm)).toHaveLength(2);
    expect(text).toContain(
      'Cine efectuează instruirea: Ion VLAD – conducătorul locului de muncă\n'
    );
    expect(text).toContain(
      'Cine efectuează instruirea: Ion VLAD – conducătorul locului de muncă sau, după caz, S.C. SERVICIU EXTERN S.R.L. – Dan MARIN (cadru tehnic PSI)'
    );
    expect(text).toContain('Decizia privind instrucțiunile de apărare împotriva incendiilor');
    expect(text).toMatch(/^NOIEMBRIE\nIPSU Art. 236 – 257; Afișate; Testare.\n120 min$/m);
    expect(text).toContain(
      'Conținutul materialului de instruire: IPSU art. 105–130, 140–149, 215–235; I.P.S.U. Lucrul cu foc deschis, art. 1–7; instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă; organizarea'
    );
    expect(text).toContain(
      'Conținutul materialului de instruire: IPSU art. 105–130, 140–149, 215–235; instrucțiunile de apărare împotriva incendiilor afișate'
    );
    expect(text).not.toMatch(/OMAI 106\/2007|OMAI 187\/2010/);
    const headsAndStaff = documentText(
      renderDocument(read(themes), {
        ...stageTwoData,
        fireThemes: {
          ...fireThemes,
          categories: [
            {
              ...fireThemes.categories[0]!,
              workplaceTrainers: {
                workplaceManagers: 'Ion VLAD – conducătorul locului de muncă',
                technician: true,
              },
            },
          ],
        },
      })
    );
    expect(headsAndStaff).toContain(
      'Cine efectuează instruirea: Ion VLAD – conducătorul locului de muncă; pentru conducătorii locurilor de muncă și reprezentantul legal, S.C. SERVICIU EXTERN S.R.L. – Dan MARIN (cadru tehnic PSI)\n'
    );
    const sparseText = documentText(
      renderDocument(read(themes), { ...stageTwoData, fire: sparse, fireThemes: sparseThemes })
    );
    expect(sparseText).not.toContain('Personal administrativ');
    expect(sparseText.match(/^Funcția: Personal de execuție \(Barman\)$/gm)).toHaveLength(2);
  });

  it("names the workplaces in every chapter of the themes, and keeps each plan's last rows with its total", () => {
    const themes = 'fire/3.1_fire_training_themes.docx';
    const text = documentText(renderDocument(read(themes), stageTwoData));
    expect(text.match(/^Locurile de muncă: Magazin, Depozit$/gm)).toHaveLength(5);
    expect(text).not.toContain('--');
    const plans = (bodyOf(themes).match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? []).filter((table) =>
      table.includes('TIMP TOTAL DE INSTRUIRE')
    );
    expect(plans).toHaveLength(2);
    for (const plan of plans) {
      const rows = plan.match(/<w:tr>[\s\S]*?<\/w:tr>/g)!;
      for (const row of rows.slice(-3, -1)) {
        expect(row).not.toMatch(/<w:keepNext w:val="false"\/>/);
        expect(row).toContain('<w:keepNext/>');
      }
    }
  });

  it('aligns the merged periodic prose at the top left and centres the month and duration', () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const docx = renderDocument(read('fire/3.1_fire_training_themes.docx'), data);
    const xml = new PizZip(docx).file('word/document.xml')!.asText();
    const tables = xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? [];
    const periodic = tables.filter((table) => documentTextOf(table).startsWith('Luna'));
    expect(periodic).toHaveLength(data.fireThemes.categories.length);
    for (const table of periodic) {
      const rows = table.match(/<w:tr>[\s\S]*?<\/w:tr>/g)!;
      for (const row of rows.slice(1)) {
        const [month, content, duration] = row.match(/<w:tc>[\s\S]*?<\/w:tc>/g)!;
        expect(content).toContain('<w:jc w:val="left"/>');
        expect(content).toContain('<w:vAlign w:val="top"/>');
        expect(month).toContain('<w:jc w:val="center"/>');
        expect(duration).toContain('<w:jc w:val="center"/>');
      }
    }
  });

  // OMAI 712/2005 art. 13 and 18 ask eight hours of training, which the breaks are not.
  it('counts eight hours of training in each plan, its breaks without minutes', () => {
    const text = documentText(read('fire/3.1_fire_training_themes.docx'));
    const plans = text.split('TIMP TOTAL DE INSTRUIRE').slice(0, -1);
    expect(plans).toHaveLength(2);
    for (const plan of plans) {
      const rows = plan.slice(plan.lastIndexOf('Durata'));
      const minutes = [...rows.matchAll(/^(\d+) min$/gm)].map(([, value]) => Number(value));
      expect(minutes.reduce((sum, value) => sum + value, 0)).toBe(480);
      expect(rows).toContain('PAUZA');
      expect(rows).not.toMatch(/^PAUZA\n\d+ min$/m);
    }
    expect(text).toMatch(/^TIMP TOTAL DE INSTRUIRE\n480 min$/m);
  });

  it('lists the two tests on their cover', () => {
    const text = documentText(read('fire/4.0_fire_cover_tests.docx'));
    expect(text).toMatch(/^1\. Test de verificare a cunoștințelor la angajare/m);
    expect(text).toMatch(/^2\. Test anual de verificare a cunoștințelor\.$/m);
    expect(text).not.toMatch(/periodic/i);
  });

  // Annex 2 answers a) to g) yes or no; h) is the mass found by weighing.
  it('prints the checks of OMAI 135/2023 annex 2, each answered yes or no but the mass', () => {
    const text = documentText(read('fire/6.4_fire_extinguisher_register.docx'));
    expect(text.match(/^DA$/gm)).toHaveLength(7);
    expect(text.match(/^NU$/gm)).toHaveLength(7);
    expect(text).toMatch(/^kg$/m);
    for (const letter of 'abcdefgh') expect(text).toMatch(new RegExp(`^${letter}\\)`, 'm'));
  });

  it('prints the fifteen measures of the permit and who signs it', () => {
    const text = documentText(read('fire/6.2_fire_work_permit.docx'));
    for (let item = 1; item <= 15; item++) expect(text).toMatch(new RegExp(`^${item}\\. `, 'm'));
    for (const signer of [
      'Emitentul',
      'Șeful sectorului în care se execută lucrările',
      'Executanții lucrărilor cu foc',
      'Serviciul public voluntar/privat pentru situații de urgență',
    ]) {
      expect(text).toContain(signer);
    }
  });

  it('schedules the periodic training of each staff category by month, its trainers named as in the themes', () => {
    const rendered = renderDocument(read('fire/3.2_fire_training_schedule.docx'), stageTwoData);
    const text = documentText(rendered);
    expect(text).toContain(
      'Anexă la decizia privind instruirea în domeniul situațiilor de urgență'
    );
    expect(text).toContain('la locurile de muncă: Magazin, Depozit');
    const rows = (
      new PizZip(rendered)
        .file('word/document.xml')!
        .asText()
        .match(/<w:tr>[\s\S]*?<\/w:tr>/g) ?? []
    ).map((row) => (row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map(documentTextOf));
    const technician = 'S.C. SERVICIU EXTERN S.R.L. – Dan MARIN (cadru tehnic PSI)';
    expect(rows.filter((cells) => cells.length === 16).slice(1)).toEqual([
      [
        '1.',
        'Personal administrativ' + 'Manager magazin',
        'la 6 luni',
        ...['', '1–\u20605', '', '', '', '', '', '1–\u20605', '', '', '', ''],
        technician,
      ],
      [
        '2.',
        'Personal de execuție' + 'Barman',
        'lunar',
        ...Array<string>(12).fill('1–\u20605'),
        `Ion VLAD – conducătorul locului de muncă sau, după caz, ${technician}`,
      ],
    ]);
    const withRootManagers = documentText(
      renderDocument(read('fire/3.2_fire_training_schedule.docx'), {
        ...stageTwoData,
        workplaceManagers: [{ name: 'Ion VLAD' }],
      })
    );
    expect(withRootManagers).not.toContain('[object Object]');
  });

  it('plans a drill each half-year at every workplace, and reports on each under the seven headings of art. 147', () => {
    const drills = (fromTenEmployees: boolean) =>
      documentText(
        renderDocument(read('fire/6.5_fire_drills.docx'), { ...stageTwoData, fromTenEmployees })
      );
    const text = drills(true);
    expect(text).toMatch(/^1\.\nMagazin\nSemestrul I$/m);
    expect(text).toMatch(/^4\.\nDepozit\nSemestrul II$/m);
    for (const letter of 'abcdefg') expect(text).toMatch(new RegExp(`^${letter}\\) `, 'm'));
    expect(text).toContain(
      'b) mențiuni privind cunoașterea și capacitatea de punere în aplicare a sarcinilor ce revin personalului de la locul de muncă în caz de incendiu'
    );
    expect(text).toContain('art. 18 lit. l) și m)');
    expect(drills(false)).not.toContain('art. 18');
  });

  it('fills the own control report with the workplaces, citing decision 9 only while the set holds it', () => {
    const report = (controlDecision: boolean, fromTenEmployees: boolean) =>
      documentText(
        renderDocument(read('fire/6.6_fire_control_report.docx'), {
          ...stageTwoData,
          controlDecision,
          fromTenEmployees,
        })
      );
    const text = report(true, true);
    expect(text).toContain(
      '1.\nMagazin\nTimișoara, județul Timiș, Str. Lungă 5\nHidranți interiori – Unul pe nivel\n2.\nDepozit\n—\n—\nb)'
    );
    expect(text).toContain(
      'art. 18 lit. r) și art. 149 alin. (2) și alin. (4), potrivit deciziei privind controlul propriu'
    );
    const smaller = report(false, false);
    expect(smaller).not.toContain('Decizia');
    expect(smaller).not.toContain('Deciziei');
    expect(smaller).not.toContain('art. 18');
    for (const heading of [
      'a) construcțiile și instalațiile care au fost cuprinse în control',
      'b) constatările rezultate din teren',
      'c) propuneri de măsuri și acțiuni de înlăturare a deficiențelor și de îmbunătățire a activității',
    ]) {
      expect(text).toContain(heading);
    }
  });

  it('records the training of outside staff by the categories of art. 40 and the matters of art. 43', () => {
    const text = documentText(
      renderDocument(read('fire/6.7_fire_outside_staff_training.docx'), stageTwoData)
    );
    for (const letter of 'abcde') expect(text).toMatch(new RegExp(`^${letter}\\) `, 'm'));
    expect(text).toContain('e) vizitatori în grup de minimum 5 persoane');
    expect(text).toContain('instruite sumar (în maximum 15 minute)');
    expect(text).toContain(
      'deciziei privind instruirea în domeniul situațiilor de urgență, pentru'
    );
    expect(text).toMatch(/^10\.$/m);
    expect(text).toContain(
      'Locul din incintă în care se desfășoară activitatea\nSe marchează cu X\nMagazin\nDepozit\n'
    );
    expect(text).toContain(
      'Instructajul a fost efectuat de\nSe marchează cu X\nDan MARIN, cadru tehnic cu atribuții în domeniul apărării împotriva incendiilor\nIon VLAD, șef magazin (conducător al locului de muncă)\nAltă persoană (numele și funcția):'
    );
  });

  describe('in the house layout', () => {
    const paragraphsOf = (name: string) =>
      bodyOf(name).match(/<w:p\b(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g) ?? [];
    const spoken = (paragraph: string) =>
      [...paragraph.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>|<w:tab\/>/g)]
        .map((match) => match[1] ?? '⇥')
        .join('');

    it("bolds the letters of the training themes cover's list, a tab after each", () => {
      const items = paragraphsOf('fire/3.0_fire_cover_training_themes.docx').filter((paragraph) =>
        /^[a-z]\)⇥/.test(spoken(paragraph))
      );
      expect(items.length).toBeGreaterThan(3);
      for (const item of items) {
        expect(item).toMatch(/<w:ind w:hanging="360" w:left="720"\/>/);
        expect(item.match(/<w:r>[\s\S]*?<\/w:r>/)![0]).toContain('<w:b/>');
      }
    });

    it("sets decision 2's kinds of training as bold lead-ins, no longer underlined", () => {
      const kinds = [
        'Instructajul introductiv general:',
        'Instructajul specific locului de muncă:',
        'Instructajul periodic:',
        'Instructajul pe schimb:',
        'Instructajul special pentru lucrări periculoase:',
      ];
      const leadIns = paragraphsOf('fire/1.2_fire_decision_training.docx').filter((paragraph) =>
        kinds.includes(spoken(paragraph).trim())
      );
      expect(leadIns).toHaveLength(kinds.length);
      for (const leadIn of leadIns) {
        expect(leadIn).not.toMatch(/<w:u w:val="(?!none)/);
        expect(leadIn).toContain('<w:keepNext/>');
        for (const run of leadIn.match(/<w:r>[\s\S]*?<\/w:r>/g)!) expect(run).toContain('<w:b/>');
      }
    });

    it("hangs the installation register's numbered notes from their numbers", () => {
      const notes = paragraphsOf('fire/6.3_fire_installation_register.docx').filter((paragraph) =>
        /^\d\.⇥/.test(spoken(paragraph))
      );
      expect(notes.length).toBeGreaterThan(0);
      for (const note of notes) expect(note).toContain('<w:ind w:left="360" w:hanging="360"/>');
      const caption = paragraphsOf('fire/6.3_fire_installation_register.docx').find((paragraph) =>
        spoken(paragraph).includes('Semnătura –')
      )!;
      expect(spoken(caption)).toBe('– Semnătura –');
    });

    it("hangs the workplace organization's rubric from its numbers in their cells", () => {
      const rubric = paragraphsOf('fire/5.2_fire_workplace_organization.docx').filter((paragraph) =>
        /^\d+\.⇥/.test(spoken(paragraph))
      );
      expect(rubric.length).toBeGreaterThan(2);
      for (const item of rubric) expect(item).toContain('<w:ind w:left="227" w:hanging="227"/>');
    });

    it("marks the site sheet's merged values for the merge to hang their dash lines", () => {
      const name = 'fire/7.1_fire_site_sheet.docx';
      const styles = new PizZip(read(name)).file('word/styles.xml')!.asText();
      expect(styles).toMatch(
        /w:styleId="DashLines"[^>]*>[\s\S]*?<w:basedOn w:val="TableContents"\/>/
      );
      const marked = paragraphsOf(name).filter((paragraph) =>
        paragraph.includes('<w:pStyle w:val="DashLines"/>')
      );
      expect(marked.length).toBeGreaterThan(0);
      for (const paragraph of marked) expect(spoken(paragraph)).toContain('{{value}}');

      const merged = new PizZip(renderDocument(read(name), stageTwoData))
        .file('word/document.xml')!
        .asText();
      const value = [...merged.matchAll(/<w:tc\b[^>]*>.*?<\/w:tc>/gs)]
        .map(([cell]) => cell)
        .find((cell) => documentTextOf(cell).startsWith('–Magazin: Timișoara, Str. Lungă 5'));
      const lines = [...value!.matchAll(/<w:p\b[^>]*>.*?<\/w:p>/gs)].map(([line]) => spoken(line));
      expect(lines).toEqual([
        '–⇥Magazin: Timișoara, Str. Lungă 5',
        '–⇥Depozit: Timișoara, Str. Scurtă 2',
      ]);
    });
  });
});
