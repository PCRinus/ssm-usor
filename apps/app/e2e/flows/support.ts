import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { expect, type Locator, type Page } from '@playwright/test';
import {
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
  type InstructionBody,
  type PreventionMeasureKind,
  riskLevelTotals,
  riskSheetWorkKindAnswers,
  textHash,
  type WorkSystemComponent,
} from '@ssm-usor/contracts';
import {
  type InstructionsProposal,
  type LibraryEvaluation,
  type RisksProposal,
  toProposal,
} from '@ssm-usor/import';
import { emptyReading } from '@ssm-usor/import/testing';
import {
  captchaToken,
  e2ePassword,
  mailbox,
  refuseLeftovers,
  removeTestRun,
  runAddresses,
  stackClient,
} from '@ssm-usor/spa-runtime/testing/e2e-stack';

import {
  type RiskEvaluationFixture,
  sensitiveGroupsEvaluation,
  workshopEvaluation,
} from '../../../api/src/modules/documents/risk-evaluations.fixture';

// Fixtures are written with the local stack's secret key, the way the seed script does it.
const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);

export const password = e2ePassword;

// `cleanUp` deletes every account with this run's suffix.
const { run, addressOf: addressOfRun, isOfRun } = runAddresses('w', process.env.TEST_WORKER_INDEX);
export const addressOf = addressOfRun;

const created = {
  users: [] as string[],
  organizations: [] as string[],
  templateVersions: [] as { id: string; storagePath: string }[],
  releases: [] as string[],
};

// Unread means published after the account's profile was created, so a release dated in 2000
// is unread for an account backdated before it and for no account another test creates.
export async function createReleaseUnreadOnlyFor(userId: string, headline: string) {
  const backdated = await admin
    .from('profiles')
    .update({ created_at: '2000-01-01T00:00:00Z' })
    .eq('user_id', userId);
  if (backdated.error) throw backdated.error;
  const tag = `2000.01.02.${Date.now() % 1_000_000}`;
  const release = await admin.from('releases').insert({
    tag,
    published_at: '2000-01-02T08:00:00Z',
    headline,
    lead: 'O versiune scrisă de testele de flux.',
    features: [{ title: 'O funcție nouă', text: 'Descrierea ei.', where: null, icon: 'sparkles' }],
    improvements: ['O îmbunătățire.'],
    fixes: [],
    body: `# ${headline}`,
  });
  if (release.error) throw release.error;
  created.releases.push(tag);
  return tag;
}

export async function createAccount(name: string, fullName?: string) {
  const email = addressOf(name);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  created.users.push(data.user.id);
  if (fullName) {
    // Closed, as it would cover a corner of the flow's pages; setup-guide.spec.ts opens it. An
    // account made without a full name has no profile yet, and shows the guide.
    const profile = await admin.from('profiles').insert({
      user_id: data.user.id,
      full_name: fullName,
      setup_guide_closed_at: new Date().toISOString(),
    });
    if (profile.error) throw profile.error;
    await refuseAnalytics(email);
  }
  return { id: data.user.id, email };
}

// Answered as the person: the database lets nobody else write a choice, the secret key included.
async function refuseAnalytics(email: string) {
  const client = stackClient(
    process.env.E2E_SUPABASE_URL!,
    process.env.E2E_SUPABASE_PUBLISHABLE_KEY!
  );
  const signedIn = await client.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken },
  });
  if (signedIn.error) throw signedIn.error;
  for (const purpose of analyticsPurposes) {
    const { error } = await client.rpc('set_analytics_choice', {
      p_application: 'app',
      p_purpose: purpose,
      p_granted: false,
      p_notice_version: currentAnalyticsNoticeVersion,
    });
    if (error) throw error;
  }
}

// What a new account meets on its way into the app.
export async function answerAnalytics(page: Page) {
  const enter = page.getByTestId('analytics-consent-enter');
  await expect(enter).toBeDisabled();
  await page.getByTestId('analytics-consent-analytics-yes').check({ force: true });
  await page.getByTestId('analytics-consent-replay-no').check({ force: true });
  await enter.click();
}

export async function openSetupGuide(userId: string) {
  const opened = await admin
    .from('profiles')
    .update({ setup_guide_closed_at: null })
    .eq('user_id', userId);
  if (opened.error) throw opened.error;
}

export async function setProfessionalTitle(userId: string, title: string) {
  const profile = await admin
    .from('profiles')
    .update({ professional_title: title })
    .eq('user_id', userId);
  if (profile.error) throw profile.error;
}

export async function createOrganization(name: string, ownerId: string) {
  const organization = await admin.from('organizations').insert({ name }).select('id').single();
  if (organization.error) throw organization.error;
  created.organizations.push(organization.data.id);
  const membership = await admin
    .from('organization_members')
    .insert({ user_id: ownerId, organization_id: organization.data.id, role: 'owner' });
  if (membership.error) throw membership.error;
  return organization.data.id;
}

export async function addSpecialist(organizationId: string, userId: string) {
  const membership = await admin
    .from('organization_members')
    .insert({ user_id: userId, organization_id: organizationId, role: 'specialist' });
  if (membership.error) throw membership.error;
}

export async function createLead(organizationId: string, legalName: string, cui: string) {
  const lead = await admin
    .from('clients')
    .insert({ organization_id: organizationId, legal_name: legalName, cui, stage: 'lead' })
    .select('id')
    .single();
  if (lead.error) throw lead.error;
  return lead.data.id as string;
}

export async function subscribeToStart(organizationId: string) {
  const { error } = await admin
    .from('subscriptions')
    .insert({ organization_id: organizationId, plan: 'start', status: 'active' });
  if (error) throw error;
}

// Start at its first step, 250 employees, with `count` active employees of one client and the
// clock started at `overSince`, as the database would have set it then.
export async function overStartStep(
  organizationId: string,
  clientId: string,
  count: number,
  overSince: Date
) {
  await subscribeToStart(organizationId);
  const employees = await admin.from('employees').insert(
    Array.from({ length: count }, (_, index) => ({
      organization_id: organizationId,
      client_id: clientId,
      first_name: `Lucrător ${index + 1}`,
      last_name: 'Pas',
      job_title: 'Operator',
      hired_at: '2024-02-15',
    }))
  );
  if (employees.error) throw employees.error;
  const clock = await admin
    .from('subscriptions')
    .update({ employees_over_step_since: overSince.toISOString() })
    .eq('organization_id', organizationId);
  if (clock.error) throw clock.error;
}

export async function archiveEmployees(clientId: string, count: number) {
  const { data, error } = await admin
    .from('employees')
    .select('id')
    .eq('client_id', clientId)
    .is('archived_at', null)
    .limit(count);
  if (error) throw error;
  const archived = await admin
    .from('employees')
    .update({ archived_at: new Date().toISOString() })
    .in(
      'id',
      data.map((row) => row.id)
    );
  if (archived.error) throw archived.error;
}

// A client company of the organization. Removed with it by `cleanUp`.
export async function createClientCompany(
  organizationId: string,
  legalName: string,
  cui = '1590082'
) {
  const client = await admin
    .from('clients')
    .insert({
      organization_id: organizationId,
      legal_name: legalName,
      cui,
      legal_representative_name: 'Maria Popescu',
    })
    .select('id')
    .single();
  if (client.error) throw client.error;
  return client.data.id as string;
}

// What a service contract prints about the provider, save for the bank account, which one
// flow fills in through the app (ADR 007) and `addBankAccount` sets, and the fire-safety
// technician, which `nameFireSafetyTechnician` adds.
export async function completeProviderDetails(organizationId: string) {
  const organization = await admin
    .from('organizations')
    .update({
      legal_name: 'S.C. SERVICIU EXTERN E2E S.R.L.',
      cui: '1590082',
      trade_register_number: 'J35/535/2022',
      county_code: 'TM',
      locality: 'Timișoara',
      address_line: 'Str. Lungă 5',
      legal_representative_name: 'Ana IONESCU',
      legal_representative_role: 'Administrator',
      phone: '0722 000 111',
      authorization_certificate_number: '17664',
      authorization_certificate_date: '2022-09-30',
      authorization_certificate_issuer: 'Direcția de muncă și protecție socială Timiș',
    })
    .eq('id', organizationId);
  if (organization.error) throw organization.error;
}

export async function addBankAccount(organizationId: string) {
  const organization = await admin
    .from('organizations')
    .update({ iban: 'RO49AAAA1B31007593840000', bank_name: 'Banca Transilvania' })
    .eq('id', organizationId);
  if (organization.error) throw organization.error;
}

// The provider's signer on the fire-safety set (ADR 016), the one fact it asks beyond the
// others', with the certificate decision 5 prints (ADR 019).
export async function nameFireSafetyTechnician(organizationId: string) {
  const organization = await admin
    .from('organizations')
    .update({
      fire_safety_technician_name: 'Radu STAN',
      fire_safety_technician_certificate: 'CT 1234/2024',
    })
    .eq('id', organizationId);
  if (organization.error) throw organization.error;
}

// Everything the documents print, so that generating is not held back (ADR 005).
export async function completeDocumentData(
  organizationId: string,
  userId: string,
  clientId: string,
  clientOverrides: Record<string, unknown> = {}
) {
  const organization = await admin
    .from('organizations')
    .update({
      legal_name: 'S.C. SERVICIU EXTERN E2E S.R.L.',
      legal_representative_name: 'Ana IONESCU',
      legal_representative_role: 'Administrator',
    })
    .eq('id', organizationId);
  if (organization.error) throw organization.error;
  const profile = await admin
    .from('profiles')
    .update({ professional_title: 'Evaluator de risc SSM' })
    .eq('user_id', userId);
  if (profile.error) throw profile.error;
  const client = await admin
    .from('clients')
    .update({
      legal_representative_role: 'Administrator',
      periodic_training_minutes: 120,
      administrative_training_interval_months: 6,
      worker_training_interval_months: 3,
      training_first_month: 2,
      training_day_from: 2,
      training_day_to: 7,
      // Document 9.2 waits for the client's risk zones (ADR 045).
      risk_zones_state: 'none',
      ...clientOverrides,
    })
    .eq('id', clientId);
  if (client.error) throw client.error;
  const person = await admin.from('client_responsible_persons').insert({
    organization_id: organizationId,
    client_id: clientId,
    full_name: 'Maria POPESCU',
    job_title: 'Administrator',
    roles: ['workplace_manager', 'first_aid', 'risk_evaluation_team', 'imminent_danger'],
  });
  if (person.error) throw person.error;
  // The equipment list needs a position, decided about its equipment (ADR 011): one with an
  // entry, so the list has a section to print. The own instructions need it decided about its
  // modules too (ADR 012): one applied, so the document has an annex to merge.
  const moduleId = await createInstructionModule(organizationId, userId, 'Scări metalice');
  await createJobPosition(
    organizationId,
    clientId,
    'Lucrător comercial',
    {
      risk: 'Alunecare, cădere la același nivel',
      item: 'Încălțăminte antiderapantă',
      durationMonths: 12,
    },
    moduleId
  );
  // Generating waits for every post and the sensitive groups to be evaluated (ADR 015).
  await evaluateRisks(organizationId, clientId);
}

// What the fire-safety set prints about the client (ADR 018, ADR 019): its training schedule,
// smoking rule and waste, one workplace with its facts and an extinguisher, and a person in each
// of the set's roles. Its positions decide about the fire-safety modules apart (ADR 012,
// amendment of 2026-10-11): each applies one, so the own instructions have an annex to merge.
export async function completeFireSafetyData(organizationId: string, clientId: string) {
  const base = { organization_id: organizationId, client_id: clientId };
  const positions = await admin
    .from('job_positions')
    .select('id')
    .eq('client_id', clientId)
    .is('archived_at', null)
    .is('needs_fire_instructions', null);
  if (positions.error) throw positions.error;
  if (positions.data.length > 0) {
    const owner = await admin
      .from('organization_members')
      .select('user_id')
      .eq('organization_id', organizationId)
      .limit(1)
      .single();
    if (owner.error) throw owner.error;
    const moduleId = await createInstructionModule(
      organizationId,
      owner.data.user_id,
      'Lucrul cu foc deschis',
      'su'
    );
    const applied = await admin.from('job_position_instructions').insert(
      positions.data.map((position) => ({
        ...base,
        job_position_id: position.id,
        module_id: moduleId,
        domain: 'su',
      }))
    );
    if (applied.error) throw applied.error;
  }
  const workplaceId = await createWorkplace(organizationId, clientId, {
    name: 'Magazin',
    is_registered_office: true,
    activity: 'Gelaterie',
    floor_area_m2: 120,
    extinguisher_norm: 'commercial_200',
    assembly_point: 'Parcarea din fața magazinului',
    combustible_materials: 'Ambalaje din carton și hârtie',
    ignition_sources: 'Instalația electrică',
    fire_risk_equipment: 'Vitrine frigorifice',
  });
  const card = await admin.from('client_fire_safety').insert({
    ...base,
    periodic_training_hours: 2,
    administrative_training_interval_months: 3,
    worker_training_interval_months: 3,
    training_first_month: 2,
    training_day_from: 2,
    training_day_to: 7,
    smoking_policy: 'forbidden_everywhere',
    waste_kinds: ['deșeuri de carton, hârtie, plastic'],
    substances_state: 'none',
  });
  if (card.error) throw card.error;
  const extinguisher = await admin.from('fire_equipment').insert({
    ...base,
    workplace_id: workplaceId,
    kind: 'extinguisher',
    agent: 'powder',
    capacity: 6,
  });
  if (extinguisher.error) throw extinguisher.error;
  const person = await admin.from('client_responsible_persons').insert({
    ...base,
    full_name: 'Ion VLAD',
    job_title: 'Șef magazin',
    roles: ['fire_safety_coordinator', 'fire_intervention_leader'],
  });
  if (person.error) throw person.error;
}

export async function createRiskZone(
  organizationId: string,
  clientId: string,
  zone: { name: string; workplaceId: string; location: string }
) {
  const factor = await admin
    .from('risk_factors')
    .select('id, description')
    .eq('client_id', clientId)
    .order('created_at')
    .limit(1)
    .single();
  if (factor.error) throw factor.error;
  const owner = { organization_id: organizationId, client_id: clientId };
  const created = await admin
    .from('risk_zones')
    .insert({
      ...owner,
      name: zone.name,
      workplace_id: zone.workplaceId,
      location: zone.location,
      measures: 'Accesul numai pentru personalul autorizat.',
    })
    .select('id')
    .single();
  if (created.error) throw created.error;
  const link = await admin
    .from('risk_zone_factors')
    .insert({ ...owner, zone_id: created.data.id, factor_id: factor.data.id });
  if (link.error) throw link.error;
  return { factorDescription: factor.data.description as string };
}

export async function createWorkplace(
  organizationId: string,
  clientId: string,
  values: Record<string, unknown>
) {
  const workplace = await admin
    .from('client_workplaces')
    .insert({ organization_id: organizationId, client_id: clientId, ...values })
    .select('id')
    .single();
  if (workplace.error) throw workplace.error;
  return workplace.data.id as string;
}

export type PositionRisk = {
  description: string;
  level: [gravity: number, probability: number];
  measures?: [PreventionMeasureKind, string][];
};

export async function createEvaluatedPosition(
  organizationId: string,
  clientId: string,
  position: {
    name: string;
    workZone: string | null;
    moduleId: string;
    risks: PositionRisk[];
  }
) {
  const id = await createJobPosition(
    organizationId,
    clientId,
    position.name,
    { risk: 'Arsuri, tăieri', item: 'Mănuși de protecție', durationMonths: 12 },
    position.moduleId
  );
  const placed = await admin
    .from('job_positions')
    .update({ work_zone: position.workZone })
    .eq('id', id);
  if (placed.error) throw placed.error;
  await insertEvaluation(
    { organization_id: organizationId, client_id: clientId },
    { kind: 'job_position', job_position_id: id },
    {
      ...workshopEvaluation,
      factors: position.risks.map((risk) => ({
        component: 'work_environment',
        group: 'Factori de risc fizic',
        description: risk.description,
        gravityClass: risk.level[0],
        probabilityClass: risk.level[1],
        measures: (risk.measures ?? []).map(([kind, description]) => ({ kind, description })),
        actions: null,
        deadline: risk.measures ? 'Permanent' : null,
        responsiblePerson: risk.measures ? 'Administratorul' : null,
        observations: null,
      })),
    }
  );
  return id;
}

// A gap left after the documentation was generated, as a member could leave one.
export async function updateClient(clientId: string, values: Record<string, unknown>) {
  const { error } = await admin.from('clients').update(values).eq('id', clientId);
  if (error) throw error;
}

async function insertEvaluation(
  owner: { organization_id: string; client_id: string },
  evaluation: Record<string, unknown>,
  fixture: RiskEvaluationFixture
) {
  const created = await admin
    .from('risk_evaluations')
    .insert({
      ...owner,
      ...evaluation,
      means_of_production: fixture.meansOfProduction,
      work_environment: fixture.workEnvironment,
      exposure: fixture.exposure,
    })
    .select('id')
    .single();
  if (created.error) throw created.error;
  for (const [index, factor] of fixture.factors.entries()) {
    const saved = await admin
      .from('risk_factors')
      .insert({
        ...owner,
        evaluation_id: created.data.id,
        component: factor.component,
        factor_group: factor.group,
        description: factor.description,
        gravity_class: factor.gravityClass,
        probability_class: factor.probabilityClass,
        actions: factor.actions,
        deadline: factor.deadline,
        responsible_person: factor.responsiblePerson,
        observations: factor.observations,
        sort_order: index,
      })
      .select('id')
      .single();
    if (saved.error) throw saved.error;
    if (factor.measures.length === 0) continue;
    const measures = await admin.from('prevention_measures').insert(
      factor.measures.map((measure, order) => ({
        ...owner,
        factor_id: saved.data.id,
        kind: measure.kind,
        description: measure.description,
        sort_order: order,
      }))
    );
    if (measures.error) throw measures.error;
  }
}

export async function evaluateRisks(organizationId: string, clientId: string) {
  const owner = { organization_id: organizationId, client_id: clientId };
  const positions = await admin
    .from('job_positions')
    .select('id')
    .eq('client_id', clientId)
    .is('archived_at', null);
  if (positions.error) throw positions.error;
  const existing = await admin
    .from('risk_evaluations')
    .select('kind, job_position_id')
    .eq('client_id', clientId);
  if (existing.error) throw existing.error;
  const evaluated = new Set(existing.data.map((row) => row.job_position_id));
  for (const position of positions.data) {
    if (evaluated.has(position.id)) continue;
    await insertEvaluation(
      owner,
      { kind: 'job_position', job_position_id: position.id },
      workshopEvaluation
    );
  }
  if (!existing.data.some((row) => row.kind === 'sensitive_groups')) {
    await insertEvaluation(
      owner,
      {
        kind: 'sensitive_groups',
        work_task: sensitiveGroupsEvaluation.workTask,
        exposed_persons: sensitiveGroupsEvaluation.exposedPersons,
      },
      sensitiveGroupsEvaluation
    );
  }
}

/**
 * The answers document 14 waits for, at a registered office made for a client without workplaces,
 * and the address and phone its header prints where the client has none.
 */
export async function answerRiskSheets(organizationId: string, clientId: string) {
  const owner = { organization_id: organizationId, client_id: clientId };
  const client = await admin
    .from('clients')
    .select('county_code, locality, address_line, contact_phone')
    .eq('id', clientId)
    .single();
  if (client.error) throw client.error;
  const header = {
    ...(!(client.data.county_code && client.data.locality && client.data.address_line) && {
      county_code: 'TM',
      locality: 'Timișoara',
      address_line: 'Str. Lungă 5',
    }),
    ...(!client.data.contact_phone && { contact_phone: '0722 111 222' }),
  };
  if (Object.keys(header).length > 0) {
    const filled = await admin.from('clients').update(header).eq('id', clientId);
    if (filled.error) throw filled.error;
  }
  const positions = await admin
    .from('job_positions')
    .select('id')
    .eq('client_id', clientId)
    .is('archived_at', null);
  if (positions.error) throw positions.error;
  const answers = {
    ...riskSheetWorkKindAnswers.office.answers,
    collectiveProtection: 'nu este cazul',
  };
  const sheets = await admin
    .from('job_position_risk_sheets')
    .upsert(positions.data.map(({ id }) => ({ ...owner, job_position_id: id, answers })));
  if (sheets.error) throw sheets.error;
  const conditions = {
    sanitary_facilities: ['washbasin', 'toilet'],
    sufficient_lighting: true,
    lighting_kind: 'mixed',
    room_size_varies: true,
  };
  const workplaces = await admin
    .from('client_workplaces')
    .update(conditions)
    .eq('client_id', clientId)
    .select('id');
  if (workplaces.error) throw workplaces.error;
  if (workplaces.data.length === 0) {
    await createWorkplace(organizationId, clientId, {
      name: 'Sediul social',
      is_registered_office: true,
      ...conditions,
    });
  }
}

/** A post's sheet as the workshop fixture fills it; its factor count. */
export async function evaluateJobPosition(
  organizationId: string,
  clientId: string,
  jobPositionId: string
) {
  await insertEvaluation(
    { organization_id: organizationId, client_id: clientId },
    { kind: 'job_position', job_position_id: jobPositionId },
    workshopEvaluation
  );
  return workshopEvaluation.factors.length;
}

export type ProfileFactorFixture = {
  component: WorkSystemComponent;
  group: string;
  description: string;
  gravity: number | null;
  probability: number | null;
  measures?: [PreventionMeasureKind, string][];
};

/** An entry of the risk library with its factors, as the import compares the pack with it. */
export async function createEvaluationProfile(
  organizationId: string,
  createdBy: string,
  name: string,
  factors: ProfileFactorFixture[]
): Promise<LibraryEvaluation> {
  const owner = { organization_id: organizationId, created_by: createdBy };
  const totals = riskLevelTotals(
    factors.map((factor) => ({
      gravityClass: factor.gravity!,
      probabilityClass: factor.probability!,
    }))
  );
  const profile = await admin
    .from('evaluation_profiles')
    .insert({
      ...owner,
      name,
      global_risk_level: totals.globalRiskLevel,
      unacceptable_factor_count: totals.unacceptableFactorCount,
    })
    .select('id')
    .single();
  if (profile.error) throw profile.error;
  const written: LibraryEvaluation['factors'][number][] = [];
  for (const [index, factor] of factors.entries()) {
    const saved = await admin
      .from('evaluation_profile_factors')
      .insert({
        ...owner,
        profile_id: profile.data.id,
        component: factor.component,
        factor_group: factor.group,
        description: factor.description,
        gravity_class: factor.gravity!,
        probability_class: factor.probability!,
        sort_order: index,
      })
      .select('id')
      .single();
    if (saved.error) throw saved.error;
    const measures = (factor.measures ?? []).map(([kind, description]) => ({ kind, description }));
    if (measures.length > 0) {
      const inserted = await admin.from('evaluation_profile_measures').insert(
        measures.map((measure, order) => ({
          ...owner,
          factor_id: saved.data.id,
          ...measure,
          sort_order: order,
        }))
      );
      if (inserted.error) throw inserted.error;
    }
    written.push({
      id: saved.data.id,
      component: factor.component,
      description: factor.description,
      gravityClass: factor.gravity!,
      probabilityClass: factor.probability!,
      measures,
    });
  }
  return { id: profile.data.id, name, factors: written };
}

type ModuleFixture = { title: string; group: string; domain: string; body: InstructionBody };

/** The body of the dev seed's module of the domain: "Scări metalice", or "Lucrul cu foc deschis". */
export async function moduleFixture(domain: 'ssm' | 'su') {
  const fixtures = JSON.parse(
    await readFile(
      new URL('../../../api/scripts/fixtures/instruction-modules/modules.json', import.meta.url),
      'utf8'
    )
  ) as ModuleFixture[];
  return fixtures.find((fixture) =>
    domain === 'su' ? fixture.domain === 'su' : fixture.title === 'Scări metalice'
  )!;
}

/** A module of the library, with a body the dev seed uses or its own, as its first version. */
export async function createInstructionModule(
  organizationId: string,
  createdBy: string,
  title: string,
  domain: 'ssm' | 'su' = 'ssm',
  own?: { body: InstructionBody; group: 'work_activity' | 'work_equipment' }
) {
  const fixture = await moduleFixture(domain);
  const body = own?.body ?? fixture.body;
  const module = await admin
    .from('instruction_modules')
    .insert({
      organization_id: organizationId,
      title,
      module_group: own?.group ?? (domain === 'su' ? 'hazardous_work' : 'work_equipment'),
      domain,
      created_by: createdBy,
    })
    .select('id')
    .single();
  if (module.error) throw module.error;
  const version = await admin.from('instruction_module_versions').insert({
    organization_id: organizationId,
    module_id: module.data.id,
    number: 1,
    body,
    text_hash: await textHash(body),
    created_by: createdBy,
  });
  if (version.error) throw version.error;
  return module.data.id;
}

/**
 * A client import ready for review, with its own instructions or its risk evaluations read for the
 * library: the client proposal names `posts`, and each part holds its proposal as the reading
 * would have made it.
 */
export async function createLibraryImport(input: {
  organizationId: string;
  createdBy: string;
  legalName: string;
  cui: string;
  posts: string[];
  clientProposal?: ReturnType<typeof toProposal>;
  proposal?: InstructionsProposal;
  risks?: RisksProposal;
  partStatus?: 'to_review' | 'failed';
  credits?: { start: number; ownInstructions: number; riskEvaluations?: number };
}) {
  const quote = (text: string) => ({
    file: 'Dosar/Decizia de numire.docx',
    quote: text,
    otherCompany: null,
  });
  const clientProposal =
    input.clientProposal ??
    toProposal(
      emptyReading({
        facts: [
          { field: 'client.legalName', value: input.legalName, ...quote(input.legalName) },
          { field: 'client.cui', value: input.cui, ...quote(input.cui) },
          // Posts without a category are execution staff, whose interval would otherwise wait to be confirmed.
          {
            field: 'trainingSchedule.workerTrainingIntervalMonths',
            value: '3 luni',
            ...quote('la 3 luni'),
          },
        ],
        jobPositions: input.posts.map((name) => ({
          name,
          staffCategory: null,
          trainingIntervalMonths: null,
          workZone: null,
          activities: null,
          managementOnly: false,
          instructionOnly: false,
          needsProtectiveEquipment: null,
          ...quote(name),
        })),
      })
    );
  const now = new Date().toISOString();
  const created = await admin
    .from('imports')
    .insert({
      organization_id: input.organizationId,
      kind: 'client',
      status: 'ready',
      into_existing_client: false,
      company_name: input.legalName,
      company_cui: input.cui,
      created_by: input.createdBy,
      started_at: now,
      ready_at: now,
      proposal: JSON.parse(JSON.stringify({ ...clientProposal, registeredCompany: null })),
    })
    .select('id')
    .single();
  if (created.error) throw created.error;
  const importId = created.data.id as string;
  const failed = input.partStatus === 'failed';
  const parts = [
    ...(input.proposal
      ? [
          {
            part: input.proposal.domain === 'su' ? 'instructions_su' : 'instructions_ssm',
            proposal: input.proposal,
            reason:
              'Modelul nu a dat un răspuns pe care să-l putem folosi pentru instrucțiunile proprii.',
          } as const,
        ]
      : []),
    ...(input.risks
      ? [
          {
            part: 'risk_evaluations',
            proposal: input.risks,
            reason:
              'Modelul nu a dat un răspuns pe care să-l putem folosi pentru evaluările de risc.',
          } as const,
        ]
      : []),
  ];
  for (const { part, proposal, reason } of parts) {
    const inserted = await admin.from('import_library_parts').insert({
      import_id: importId,
      organization_id: input.organizationId,
      part,
      status: input.partStatus ?? 'to_review',
      read_at: failed ? null : now,
      proposal: failed ? null : JSON.parse(JSON.stringify(proposal)),
      failed_at: failed ? now : null,
      failure_reason: failed ? reason : null,
    });
    if (inserted.error) throw inserted.error;
  }
  if (input.credits) {
    const entries = await admin.from('credit_entries').insert([
      {
        organization_id: input.organizationId,
        kind: 'import_start',
        credits: -input.credits.start,
        import_id: importId,
        key: `e2e:start:${importId}`,
      },
      {
        organization_id: input.organizationId,
        kind: 'library_part',
        credits: -input.credits.ownInstructions,
        import_id: importId,
        import_part: 'instructions_ssm',
        key: `e2e:library:${importId}`,
      },
      ...(input.credits.riskEvaluations
        ? [
            {
              organization_id: input.organizationId,
              kind: 'library_part' as const,
              credits: -input.credits.riskEvaluations,
              import_id: importId,
              import_part: 'risk_evaluations' as const,
              key: `e2e:risks:${importId}`,
            },
          ]
        : []),
    ]);
    if (entries.error) throw entries.error;
  }
  return importId;
}

export async function jobPositionId(clientId: string, name: string) {
  const position = await admin
    .from('job_positions')
    .select('id')
    .eq('client_id', clientId)
    .eq('name', name)
    .single();
  if (position.error) throw position.error;
  return position.data.id as string;
}

export async function clientOfImport(importId: string) {
  const row = await admin.from('imports').select('client_id').eq('id', importId).single();
  if (row.error) throw row.error;
  return row.data.client_id as string;
}

export async function createJobPosition(
  organizationId: string,
  clientId: string,
  name: string,
  entry?: { risk: string; item: string; durationMonths: number },
  moduleId?: string
) {
  const position = await admin
    .from('job_positions')
    .insert({ organization_id: organizationId, client_id: clientId, name })
    .select('id')
    .single();
  if (position.error) throw position.error;
  if (moduleId) {
    const applied = await admin.from('job_position_instructions').insert({
      organization_id: organizationId,
      client_id: clientId,
      job_position_id: position.data.id,
      module_id: moduleId,
    });
    if (applied.error) throw applied.error;
  }
  if (!entry) return position.data.id;
  const equipment = await admin.from('job_position_equipment').insert({
    organization_id: organizationId,
    client_id: clientId,
    job_position_id: position.data.id,
    risk: entry.risk,
    item: entry.item,
    duration_months: entry.durationMonths,
  });
  if (equipment.error) throw equipment.error;
  return position.data.id;
}

export async function createEmployee(
  organizationId: string,
  clientId: string,
  name: {
    firstName: string;
    lastName: string;
    jobTitle: string;
    employeeNumber?: string;
    workplaceId?: string;
  }
) {
  const employee = await admin.from('employees').insert({
    organization_id: organizationId,
    client_id: clientId,
    first_name: name.firstName,
    last_name: name.lastName,
    job_title: name.jobTitle,
    employee_number: name.employeeNumber ?? null,
    workplace_id: name.workplaceId ?? null,
    hired_at: '2024-02-15',
  });
  if (employee.error) throw employee.error;
}

// A newer version, because a fresh stack has no older one to move the document back to. Until
// `cleanUp`, every document of the type in the stack is behind with this one.
export async function putBehindItsTemplate(clientId: string, typeKey: string) {
  const document = await admin
    .from('client_documents')
    .select('document_revisions(revision, template_version_id)')
    .eq('client_id', clientId)
    .eq('type_key', typeKey)
    .single();
  if (document.error) throw document.error;
  const newest = document.data.document_revisions.sort((a, b) => b.revision - a.revision)[0]!;
  const generatedFrom = await admin
    .from('document_template_versions')
    .select('template_id, version')
    .eq('id', newest.template_version_id)
    .single();
  if (generatedFrom.error) throw generatedFrom.error;
  const latest = await admin
    .from('document_template_versions')
    .select('version, storage_path, sha256')
    .eq('template_id', generatedFrom.data.template_id)
    .order('version', { ascending: false })
    .limit(1)
    .single();
  if (latest.error) throw latest.error;
  const sha256 = createHash('sha256').update(`${latest.data.sha256} ${run}`).digest('hex');
  const storagePath = `built-in/${typeKey}/${sha256}.docx`;
  const copied = await admin.storage
    .from('document-templates')
    .copy(latest.data.storage_path, storagePath);
  if (copied.error) throw copied.error;
  const version = await admin
    .from('document_template_versions')
    .insert({
      template_id: generatedFrom.data.template_id,
      version: latest.data.version + 1,
      storage_path: storagePath,
      sha256,
      kind: 'correction',
      note: 'Versiune adăugată de testele E2E.',
    })
    .select('id')
    .single();
  if (version.error) {
    await admin.storage.from('document-templates').remove([storagePath]);
    throw version.error;
  }
  created.templateVersions.push({ id: version.data.id, storagePath });
  return generatedFrom.data.version;
}

async function sessionOf(email: string, withPassword = password) {
  const client = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password: withPassword,
    options: { captchaToken },
  });
  if (error) throw error;
  return data.session;
}

export async function accessTokenOf(email: string, withPassword = password) {
  return (await sessionOf(email, withPassword)).access_token;
}

export const emailsTo = (to: string, kind: string) => mailbox(process.env.E2E_API_URL!, to, kind);

export async function emailedLink(to: string, kind: string) {
  const email = (await emailsTo(to, kind)).at(-1);
  if (!email) throw new Error(`No ${kind} email was sent to ${to}.`);
  return email.url;
}

export async function cleanUp() {
  const failures = await removeTestRun(admin, {
    organizations: created.organizations,
    users: created.users,
    isOfRun,
  });
  const keptVersions: typeof created.templateVersions = [];
  for (const version of created.templateVersions) {
    const removed = await admin.from('document_template_versions').delete().eq('id', version.id);
    // A test running beside this one generated a document from it, which keeps it in place.
    if (removed.error?.code === '23503') {
      keptVersions.push(version);
      continue;
    }
    if (removed.error) {
      failures.push(`template version ${version.id}: ${removed.error.message}`);
      continue;
    }
    const files = await admin.storage.from('document-templates').remove([version.storagePath]);
    if (files.error) failures.push(`template file ${version.storagePath}: ${files.error.message}`);
  }
  if (created.releases.length > 0) {
    const removed = await admin.from('releases').delete().in('tag', created.releases);
    if (removed.error) failures.push(`releases: ${removed.error.message}`);
  }
  // Spec files share this module in a worker, and each cleans up after itself.
  created.users = [];
  created.organizations = [];
  created.templateVersions = keptVersions;
  created.releases = [];
  refuseLeftovers(failures);
}

const sectionNumbered = (page: Page, number: string) =>
  page.getByTestId('section-number').filter({ hasText: new RegExp(`^${number}$`) });

// Only an open folder renders its rows; `number` is the section's in the binder.
export async function openDocumentSection(page: Page, number: string) {
  const open = page.getByTestId('pack-section');
  if ((await page.getByTestId('pack-layout').getAttribute('data-view')) === 'folder') {
    if ((await open.getByTestId('section-number').textContent()) === number) return;
    await open.getByTestId('pack-all-sections').click();
  }
  await page
    .getByTestId('pack-folder')
    .filter({ has: sectionNumbered(page, number) })
    .click();
  await expect(open.getByTestId('section-number')).toHaveText(number);
}

export async function showDocumentFolders(page: Page) {
  if ((await page.getByTestId('pack-layout').getAttribute('data-view')) === 'folder') {
    await page.getByTestId('pack-all-sections').click();
  }
  await expect(page.getByTestId('pack-folders')).toBeVisible();
}

// A row's text starts with the document's number, so a title is matched on its own link.
export const rowTitled = (rows: Locator, title: RegExp) =>
  rows.filter({ has: rows.page().getByTestId('document-title').filter({ hasText: title }) });

// Which documents a set holds changes often and is pinned by the API's tests; the flows pin the
// exact count once per set and size, in documents.spec.ts and fire-safety-documents.spec.ts.
export async function expectSetGenerated(page: Page) {
  await expect(page.getByText(/^Au fost generate [1-9]\d* (de )?documente\.$/)).toBeVisible({
    timeout: 30_000,
  });
}

// Past the login form, which password.spec.ts and registration.spec.ts test.
export async function signIn(page: Page, email: string, path = '/dashboard') {
  const session = await sessionOf(email);
  const host = new URL(process.env.E2E_SUPABASE_URL!).hostname.split('.')[0];
  await page.addInitScript(
    ({ key, value, once }) => {
      // Only on the next page: on a later one it would undo a sign-out.
      if (sessionStorage.getItem(once)) return;
      sessionStorage.setItem(once, '1');
      localStorage.setItem(key, value);
    },
    { key: `sb-${host}-auth-token`, value: JSON.stringify(session), once: randomUUID() }
  );
  await page.goto(path);
}

export async function openClientSection(page: Page, label: string) {
  const clientPage = page.getByTestId('client-page');
  await expect(clientPage).toBeVisible();
  if ((await clientPage.getAttribute('data-section')) !== 'home') {
    await page.getByTestId('client-fact').click();
    await expect(clientPage).toHaveAttribute('data-section', 'home');
  }
  await page
    .getByRole('link', { name: label, exact: true })
    .and(page.getByTestId('client-section'))
    .click();
}

export async function signInThroughForm(page: Page, email: string, withPassword = password) {
  await page.goto('/autentificare');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(withPassword);
  await page.getByTestId('login-submit').click();
}

export async function signOut(page: Page) {
  await page.getByTestId('account-menu').click();
  await page.getByTestId('account-sign-out').click();
  await expect(page).toHaveURL(/\/autentificare$/);
}

// A PDF link opens in a tab of its own, so there is no download event to wait for: the test
// reads what the link serves.
export async function openedPdf(page: Page, row: Locator) {
  await expect(page.getByRole('menu')).toHaveCount(0);
  await row.getByTestId('document-actions').click();
  const link = page.getByTestId('document-open-pdf');
  await expect(link).toHaveAttribute('href', /\/files\/download\?/);
  await expect(link).toHaveAttribute('target', '_blank');
  const href = (await link.getAttribute('href'))!;
  expect(new URL(href).searchParams.get('disposition')).toBe('inline');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('application/pdf');
  return { disposition: response.headers()['content-disposition']!, body: await response.body() };
}
