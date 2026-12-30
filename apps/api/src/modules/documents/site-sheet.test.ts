import { describe, expect, it } from 'vitest';

import type { DocumentFacts } from './context';
import { facts, officeId, workshopId } from './context.fixture';
import { buildFireSafetyContext } from './fire-safety';
import { buildSiteSheet, type SiteSheetRow } from './site-sheet';

const sheetOf = (variant: Partial<DocumentFacts> = {}) =>
  buildFireSafetyContext({ ...facts, currentEmployeeCount: 12, ...variant }).fire.siteSheet;

const valueOf = (rows: SiteSheetRow[], title: string) => {
  const found = rows.find((row) => row.title === title);
  if (!found) throw new Error(`No row ${title}`);
  return found.value;
};
const documentRowsOf = (organization: SiteSheetRow[]) =>
  organization.filter(({ title }) =>
    title.startsWith('Documente specifice de apărare împotriva incendiilor')
  );

const withFire = (fireSafety: Partial<DocumentFacts['fireSafety']>): Partial<DocumentFacts> => ({
  fireSafety: { ...facts.fireSafety, ...fireSafety },
});

const technician =
  'Cadru tehnic cu atribuții în domeniul apărării împotriva incendiilor/Inspector de protecție civilă';

describe('the site sheet', () => {
  it('names the operator, its administrator, its points of work and the technician', () => {
    const { identity } = sheetOf();
    expect(valueOf(identity, 'Denumirea operatorului economic/instituției')).toBe(
      'S.C. PIPETECH S.R.L.'
    );
    expect(valueOf(identity, 'Administrator/Conducător – date de identificare')).toBe(
      'Florin Cristian TALOȘ, administrator'
    );
    expect(valueOf(identity, 'Administrator/Conducător – telefon serviciu')).toBe('0722 111 222');
    expect(valueOf(identity, 'Administrator/Conducător – telefon domiciliu')).toBeNull();
    expect(valueOf(identity, 'Coordonatele operatorului economic/instituției – adresa')).toBe(
      'Timișoara, județul Timiș, Str. Gheorghe Lazăr 24'
    );
    expect(
      valueOf(identity, 'Coordonatele operatorului economic/instituției – telefon, fax, e-mail')
    ).toBe('telefon: 0722 111 222, e-mail: office@pipetech.ro');
    expect(
      valueOf(identity, 'Coordonatele filialelor/sucursalelor/punctelor de lucru (dacă este cazul)')
    ).toBe(
      '– Atelier Ghiroda: Ghiroda, județul Timiș, Str. Industriilor 4\nTelefon, fax, e-mail pentru fiecare: DE COMPLETAT'
    );
    expect(valueOf(identity, 'Număr de înregistrare din registrul comerțului')).toBe(
      'J35/1234/2008'
    );
    expect(valueOf(identity, `${technician} – nume și prenume`)).toBe(
      'Radu STAN, reprezentant al S.C. SERVICIU EXTERN DEMO S.R.L.'
    );
    expect(valueOf(identity, `${technician} – telefon serviciu`)).toBe('0256 123 456');
    expect(
      valueOf(identity, `${technician} – certificat de competență, termen de valabilitate`)
    ).toBe('CT 1234/2024; termen de valabilitate: DE COMPLETAT');
  });

  it('lists no point of work for a client that works only at its registered office', () => {
    const { identity } = sheetOf({
      workplaces: facts.workplaces.filter((workplace) => workplace.registeredOffice),
    });
    expect(
      valueOf(identity, 'Coordonatele filialelor/sucursalelor/punctelor de lucru (dacă este cazul)')
    ).toBe('nu este cazul');
  });

  it("leaves the administrator's phone to fill in when the contact is someone else", () => {
    const { identity } = sheetOf({
      client: { ...facts.client, contactName: 'Ana CONTABIL', tradeRegisterNumber: null },
    });
    expect(valueOf(identity, 'Administrator/Conducător – telefon serviciu')).toBeNull();
    expect(valueOf(identity, 'Număr de înregistrare din registrul comerțului')).toBeNull();
  });

  it('gives each general fact per building, the registered office first, a gap for a building that has none', () => {
    const { general } = sheetOf();
    expect(valueOf(general, 'Anul de construire (punere în funcțiune)')).toBe(
      'Clădirea 1 (Sediul social): DE COMPLETAT\nClădirea 2 (Atelier Ghiroda): 1987'
    );
    expect(valueOf(general, 'Suprafața construită/desfășurată')).toBe(
      'Clădirea 1 (Sediul social): DE COMPLETAT\nClădirea 2 (Atelier Ghiroda): 412,5\u00a0m²'
    );
    expect(
      valueOf(
        general,
        'Clasificare construcție (civilă, de producție, de depozitare, cu funcțiuni mixte)'
      )
    ).toBe('Clădirea 1 (Sediul social): DE COMPLETAT\nClădirea 2 (Atelier Ghiroda): de producție');
    expect(valueOf(general, 'Domeniul de activitate')).toBe(
      'Birouri; Atelier de sudură; cod CAEN 2562'
    );
    expect(valueOf(general, 'Personal angajat')).toBe(
      '12 angajați în total; numărul estimativ pe fiecare clădire: DE COMPLETAT'
    );
    expect(valueOf(general, 'Utilizarea clădirii')).toBeNull();
  });

  describe('counts the employees of each building', () => {
    const headcountOf = (variant: Partial<DocumentFacts>) =>
      valueOf(sheetOf(variant).general, 'Personal angajat');
    const tied = (workshop: number, office: number) => ({
      currentEmployeeCount: workshop + office,
      currentEmployeesByWorkplace: { [workshopId]: workshop, [officeId]: office },
    });

    it('when every employee works at one of them, in the order of the buildings', () => {
      expect(headcountOf(tied(9, 4))).toBe(
        '13 angajați în total; Clădirea 1 (Sediul social) – 4; Clădirea 2 (Atelier Ghiroda) – 9'
      );
      expect(headcountOf(tied(12, 0))).toBe(
        '12 angajați în total; Clădirea 1 (Sediul social) – 0; Clădirea 2 (Atelier Ghiroda) – 12'
      );
    });

    it('leaves the gap while an employee has no workplace', () => {
      expect(
        headcountOf({
          currentEmployeeCount: 6,
          currentEmployeesByWorkplace: facts.currentEmployeesByWorkplace,
        })
      ).toBe('6 angajați în total; numărul estimativ pe fiecare clădire: DE COMPLETAT');
    });

    it('from exact counts, past the thousand rows a request returns', () => {
      expect(headcountOf(tied(1450, 50))).toBe(
        '1.500 de angajați în total; Clădirea 1 (Sediul social) – 50; Clădirea 2 (Atelier Ghiroda) – 1.450'
      );
      expect(
        headcountOf({
          currentEmployeeCount: 1500,
          currentEmployeesByWorkplace: { [workshopId]: 1000 },
        })
      ).toBe('1.500 de angajați în total; numărul estimativ pe fiecare clădire: DE COMPLETAT');
    });

    it('leaves the gap while employees work on a mobile site, which is no building', () => {
      const mobile = { ...facts.workplaces[0]!, kind: 'mobile_site' as const };
      expect(headcountOf({ ...tied(9, 4), workplaces: [mobile, facts.workplaces[1]!] })).toBe(
        '13 angajați în total; numărul estimativ pe fiecare clădire: DE COMPLETAT'
      );
    });

    it('leaves the gap while employees are tied to a registered office where no activity takes place', () => {
      const idleOffice = { ...facts.workplaces[1]!, officeHasActivity: false };
      const sheet = sheetOf({ ...tied(9, 4), workplaces: [facts.workplaces[0]!, idleOffice] });
      expect(sheet.buildings.map((building) => building.name)).toEqual(['Atelier Ghiroda']);
      expect(valueOf(sheet.general, 'Personal angajat')).toBe(
        '13 angajați în total; numărul estimativ pe fiecare clădire: DE COMPLETAT'
      );
      expect(
        valueOf(
          sheetOf({ ...tied(9, 0), workplaces: [facts.workplaces[0]!, idleOffice] }).general,
          'Personal angajat'
        )
      ).toBe('9 angajați în total; Clădirea 1 (Atelier Ghiroda) – 9');
    });
  });

  it('prints one building plainly, and a gap where no building has the fact', () => {
    const { general } = sheetOf({ workplaces: [facts.workplaces[0]!] });
    expect(valueOf(general, 'Anul de construire (punere în funcțiune)')).toBe('1987');
    const empty = sheetOf(withFire({ buildings: [] }));
    expect(valueOf(empty.general, 'Anul de construire (punere în funcțiune)')).toBeNull();
  });

  it('has a building per fixed space, and none for a mobile site, whatever it kept', () => {
    const mobile = { ...facts.workplaces[0]!, kind: 'mobile_site' as const };
    const sheet = sheetOf({ workplaces: [mobile, facts.workplaces[1]!] });
    expect(sheet.buildings.map((building) => building.name)).toEqual(['Sediul social']);
    expect(valueOf(sheet.general, 'Anul de construire (punere în funcțiune)')).toBeNull();
    expect(
      valueOf(
        sheet.identity,
        'Coordonatele filialelor/sucursalelor/punctelor de lucru (dacă este cazul)'
      )
    ).toContain('– Atelier Ghiroda (șantier temporar sau mobil): Ghiroda');

    const sites = sheetOf({ workplaces: [mobile] });
    expect(sites.buildings).toEqual([]);
    expect(sites.noBuildings).toBe(true);
    expect(valueOf(sites.general, 'Suprafața construită/desfășurată')).toBe(
      'nu este cazul: activitatea se desfășoară numai în puncte de lucru temporare sau mobile'
    );
  });

  it("fills a building's technical rows from its block and the inventory, and the rest as gaps", () => {
    const [office, workshop] = sheetOf().buildings;
    expect(workshop!.place).toBe('Atelier Ghiroda, Ghiroda, județul Timiș, Str. Industriilor 4');
    expect(workshop!.constructive.every((row) => row.value === null && row.hint)).toBe(true);
    expect(valueOf(workshop!.technical, 'Sisteme de încălzire')).toBe(
      'combustibil: gaze naturale; întreținerea și ultima verificare: DE COMPLETAT'
    );
    expect(valueOf(workshop!.technical, 'Instalații electrice')).toBe(
      'întreținute de S.C. ELECTRO SERV S.R.L.; ultima verificare: 12.03.2026'
    );
    expect(valueOf(workshop!.technical, 'Instalație de alimentare cu gaze naturale/G.P.L.')).toBe(
      'există; utilizare: încălzire și apă caldă'
    );
    expect(valueOf(workshop!.technical, 'Sisteme și instalații tehnologice')).toBe(
      'Aparate de sudură, polizoare unghiulare'
    );
    expect(valueOf(workshop!.technical, 'Sisteme de detectare a incendiilor')).toBeNull();
    expect(valueOf(workshop!.technical, 'Sisteme de alarmare/avertizare')).toBeNull();
    expect(valueOf(workshop!.technical, 'Hidranți exteriori')).toBe(
      'există; doi hidranți în curte'
    );
    expect(valueOf(workshop!.technical, 'Stingătoare')).toBe(
      'P6 – 2\u00a0buc., P50 carosabil – 1\u00a0buc., G5 – 1\u00a0buc.; verificate de S.C. FOC STOP S.R.L.'
    );
    expect(
      valueOf(
        workshop!.technical,
        'Alimentarea cu apă pentru stingerea incendiilor (rezerva de apă, pompe)'
      )
    ).toBe('nu există o rezervă proprie de apă pentru stingerea incendiilor');
    expect(valueOf(workshop!.technical, 'Alte precizări')).toBe(
      'Hala are o singură ieșire spre curte.'
    );

    expect(valueOf(office!.technical, 'Instalații electrice')).toBeNull();
    expect(valueOf(office!.technical, 'Sisteme de detectare a incendiilor')).toBe(
      'există; firma de service: S.C. ALARM SERVICE S.R.L.; ultima verificare: 12.03.2026'
    );
    expect(valueOf(office!.technical, 'Sisteme de alarmare/avertizare')).toBe(
      'prin instalația de detectare, semnalizare și avertizare la incendiu; tipul avertizării: DE COMPLETAT'
    );
    expect(valueOf(office!.technical, 'Stingătoare')).toBe(
      'SM9 – 1\u00a0buc.; firma atestată care le verifică: DE COMPLETAT'
    );
    expect(office!.technical.some((row) => row.title === 'Alte precizări')).toBe(false);
  });

  it('marks the half of the electrical facts that is missing', () => {
    const [building] = facts.fireSafety.buildings;
    const [, workshop] = sheetOf(
      withFire({ buildings: [{ ...building!, electricalMaintainer: null }] })
    ).buildings;
    expect(valueOf(workshop!.technical, 'Instalații electrice')).toBe(
      'firma care le întreține: DE COMPLETAT; ultima verificare: 12.03.2026'
    );
  });

  it('lists each dangerous substance with its storage and handling, or declares none', () => {
    const { substances } = sheetOf();
    expect(substances.listed).toBe(true);
    expect(substances.entries.map((entry) => entry.name)).toEqual([
      'Propan',
      'Diluant pentru vopsele',
    ]);
    expect(substances.entries[0]!.rows.map((row) => row.value)).toEqual([
      'Propan – Flam. Gas 1, H220; Press. Gas, H280',
      '2 butelii de 11 kg',
      'Cușca metalică ventilată din curte',
      null,
    ]);
    const none = sheetOf(withFire({ substances: { state: 'none', entries: [] } })).substances;
    expect(none).toEqual({ none: true, listed: false, entries: [] });
  });

  it('prints the mark to fill in beside the name, and a gap for the quantity, of a substance not counted yet', () => {
    const fire = buildFireSafetyContext({ ...facts, currentEmployeeCount: 12 }).fire;
    const [propane] = facts.fireSafety.substances.entries;
    const { substances } = buildSiteSheet({
      facts: {
        ...facts,
        fireSafety: {
          ...facts.fireSafety,
          substances: {
            state: 'listed',
            entries: [{ ...propane!, classification: null, quantity: ' ' }],
          },
        },
      },
      workplaces: facts.workplaces,
      registeredOffice: facts.workplaces.find((workplace) => workplace.registeredOffice),
      people: {
        coordinator: fire.coordinator,
        interventionLeader: fire.interventionLeader,
        managerNames: [],
      },
      representativeIsCoordinator: false,
      inSet: () => true,
    });
    expect(substances.entries[0]!.rows.slice(0, 2)).toEqual([
      expect.objectContaining({ value: 'Propan – DE COMPLETAT' }),
      expect.objectContaining({ value: null, hint: 'pentru fiecare substanță' }),
    ]);
  });

  it("states the organization from the decisions, and the control decision's intervals from ten employees", () => {
    const { organization } = sheetOf();
    expect(valueOf(organization, 'Instruirea personalului')).toBe(
      'da, potrivit deciziei privind instruirea în domeniul situațiilor de urgență: personalul administrativ este instruit periodic la 6 luni, câte 2 ore, de cadrul tehnic PSI, Radu STAN, titular al certificatului CT 1234/2024; personalul de execuție este instruit periodic la 3 luni, câte 2 ore, de conducătorii locurilor de muncă (Florin Cristian TALOȘ și Ioana PETRE), cu cadrul tehnic, după caz'
    );
    expect(valueOf(organization, 'Control intern de prevenire')).toMatch(
      /^da, potrivit deciziei privind controlul propriu: coordonatorul privind apărarea împotriva incendiilor, Florin Cristian TALOȘ, și cadrul tehnic – trimestrial/
    );
    expect(valueOf(organization, 'Serviciu privat pentru situații de urgență')).toBe(
      'nu este cazul'
    );
    expect(valueOf(organization, 'Planuri/exerciții de evacuare din clădire')).toBeNull();
    expect(valueOf(organization, 'Afișare instrucțiuni specifice')).toContain(
      'decizia privind instrucțiunile de apărare împotriva incendiilor'
    );
    expect(valueOf(organization, 'Ordinea interioară')).toBe(
      'reglementată prin decizia privind lucrul cu foc deschis, decizia privind fumatul, decizia privind colectarea deșeurilor și decizia privind perioadele caniculare și sezonul rece; asigurarea căilor de acces, de evacuare și de intervenție: DE COMPLETAT'
    );
    const documentRows = documentRowsOf(organization);
    expect(documentRows[0]!.title).toBe('Documente specifice de apărare împotriva incendiilor');
    expect(documentRows.slice(1).every(({ title }) => title.endsWith('(continuare)'))).toBe(true);
    expect(documentRows.every(({ value }) => value!.split('\n').length <= 5)).toBe(true);
    const documents = documentRows.map(({ value }) => value).join('\n');
    expect(documents.split('\n')).toHaveLength(26);
    expect(documents).toContain('– Decizia privind controlul propriu');
    expect(documents).toContain(
      '– Tematica de instruire în domeniul situațiilor de urgență\n– Graficul anual de instruire în domeniul situațiilor de urgență\n'
    );
    expect(documents).toContain('– Test la angajare\n– Test anual\n');
    expect(documents).toContain(
      '– Registru de evidență a controlului stingătoarelor de incendiu\n– Graficul și raportul exercițiilor de intervenție și evacuare\n– Raport de control propriu\n– Proces-verbal de instructaj pentru personalul din afara operatorului economic\n– Raportul de evaluare a capacității de apărare împotriva incendiilor'
    );
    expect(
      valueOf(
        organization,
        'Reglementarea modului de întreținere, verificare, reparare a mijloacelor tehnice de apărare împotriva incendiilor'
      )
    ).toBe(
      '– stingătoarele: S.C. FOC STOP S.R.L.\n– hidranți exteriori: DE COMPLETAT\n– instalație de detectare, semnalizare și avertizare la incendiu: S.C. ALARM SERVICE S.R.L.\n– hidranți interiori: DE COMPLETAT\nVerificările se fac după graficele de întreținere și verificare.'
    );
  });

  describe('has whoever sees a fire call 112, as the own instructions do, and names the coordinator once', () => {
    const alarm = (variant: Partial<DocumentFacts> = {}) =>
      valueOf(sheetOf(variant).organization, 'Organizarea alarmării');
    const [coordinator, leader] = facts.responsiblePersons;
    const leading = {
      responsiblePersons: [
        { ...coordinator!, roles: [...coordinator!.roles, 'fire_intervention_leader' as const] },
        {
          ...leader!,
          roles: leader!.roles.filter((role) => role !== 'fire_intervention_leader'),
        },
      ],
    };
    const notRepresenting = {
      client: { ...facts.client, representativeName: 'Ana VOINEA' },
    };

    it('as the legal representative', () => {
      expect(alarm()).toBe(
        'da, prin decizia privind organizarea apărării împotriva incendiilor și prin instrucțiunile proprii: persoana care observă un incendiu îl anunță imediat la 112 și apoi conducătorul locului de muncă; Florin Cristian TALOȘ, în calitate de administrator și de coordonator privind apărarea împotriva incendiilor, asigură sistemul de observare și de anunțare a incendiului pe plan intern; fișa de organizare a apărării împotriva incendiilor se afișează la fiecare loc de muncă'
      );
      expect(alarm(leading)).toContain(
        'Florin Cristian TALOȘ, în calitate de administrator și de coordonator privind apărarea împotriva incendiilor și de șef al echipei de primă intervenție, asigură'
      );
    });

    it('as an employee the representative designated', () => {
      expect(alarm(notRepresenting)).toContain(
        '; Florin Cristian TALOȘ, coordonatorul privind apărarea împotriva incendiilor, asigură sistemul'
      );
      expect(alarm({ ...notRepresenting, ...leading })).toContain(
        '; Florin Cristian TALOȘ, coordonatorul privind apărarea împotriva incendiilor și șeful echipei de primă intervenție, asigură sistemul'
      );
    });

    it('and gives the call to 112 to nobody by name', () => {
      for (const text of [alarm(), alarm(leading), alarm(notRepresenting)]) {
        expect(text!.match(/112/g)).toHaveLength(1);
        expect(text).not.toContain('PETRE');
      }
    });
  });

  it('has the representative who is also the coordinator control yearly in one role, not beside himself', () => {
    const control = (variant: Partial<DocumentFacts> = {}) =>
      valueOf(sheetOf(variant).organization, 'Control intern de prevenire');
    expect(control()).toMatch(
      /; Florin Cristian TALOȘ, în calitate de administrator și de coordonator privind apărarea împotriva incendiilor, cu cadrul tehnic – anual, în ianuarie$/
    );
    expect(control({ client: { ...facts.client, representativeName: 'Ana VOINEA' } })).toMatch(
      /; conducerea, cu coordonatorul și cadrul tehnic – anual, în ianuarie$/
    );
  });

  it('names the one workplace manager who trains the execution staff in the singular', () => {
    const [administrator, leader] = facts.responsiblePersons;
    const { organization } = sheetOf({
      responsiblePersons: [
        administrator!,
        { ...leader!, roles: leader!.roles.filter((role) => role !== 'workplace_manager') },
      ],
    });
    expect(valueOf(organization, 'Instruirea personalului')).toContain(
      'personalul de execuție este instruit periodic la 3 luni, câte 2 ore, de conducătorul locului de muncă (Florin Cristian TALOȘ), cu cadrul tehnic, după caz'
    );
  });

  it('under ten employees lists only the documents the set holds, the schedules and the register with installations, and the daily and monthly checks', () => {
    const { organization } = sheetOf({ currentEmployeeCount: 4 });
    expect(valueOf(organization, 'Control intern de prevenire')).toBe(
      'da, de persoanele desemnate prin decizia privind organizarea apărării împotriva incendiilor: șefii locurilor de muncă – zilnic sau pe schimb, la locul de muncă pe care îl conduc; coordonatorul privind apărarea împotriva incendiilor, Florin Cristian TALOȘ – lunar, controlul fiecărui stingător de incendiu, iar la cel mult 6 luni, în iunie și decembrie, stingătoarele cu CO₂ sau agent curat, prin cântărire'
    );
    expect(valueOf(organization, 'Ordinea interioară')).not.toContain('sezonul rece');
    const documents = documentRowsOf(organization)
      .map(({ value }) => value)
      .join('\n');
    expect(documents.split('\n')).toHaveLength(24);
    expect(documents).not.toContain('controlul propriu');
    expect(documents).toContain('Graficele de întreținere și verificare');
    expect(documents).toContain('Registru de control pentru instalațiile');
    expect(
      valueOf(
        organization,
        'Reglementarea modului de întreținere, verificare, reparare a mijloacelor tehnice de apărare împotriva incendiilor'
      )
    ).toContain('Verificările se fac după graficele de întreținere și verificare.');

    const withoutInstallations = sheetOf({
      currentEmployeeCount: 4,
      fireSafety: { ...facts.fireSafety, installations: [] },
    }).organization;
    expect(
      documentRowsOf(withoutInstallations)
        .map(({ value }) => value)
        .join('\n')
    ).not.toContain('Registru de control pentru instalațiile');
  });

  it('gives every gap the instruction of the model', () => {
    const sheet = sheetOf();
    const rows = [
      ...sheet.identity,
      ...sheet.general,
      ...sheet.buildings.flatMap((building) => [...building.constructive, ...building.technical]),
      ...sheet.substances.entries.flatMap((entry) => entry.rows),
      ...sheet.organization,
    ];
    expect(rows.filter((row) => row.value === null && !row.hint)).toEqual([]);
  });

  it('prints neither an archived workplace nor its building', () => {
    const sheet = sheetOf({ workplaces: facts.workplaces.filter((each) => each.id === officeId) });
    expect(sheet.buildings.map((building) => building.name)).toEqual(['Sediul social']);
    expect(facts.fireSafety.buildings[0]!.workplaceId).toBe(workshopId);
    expect(valueOf(sheet.general, 'Anul de construire (punere în funcțiune)')).toBeNull();
  });
});
