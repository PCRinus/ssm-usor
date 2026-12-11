import {
  type DocumentSet,
  type EquipmentAllocation,
  fireSafetyDocumentTypeKeys,
  fireSafetyTypeKeysFromTenEmployees,
  periodDays,
  periodYear,
  type ResponsiblePersonRole,
} from '@ssm-usor/contracts';

import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { byRomanianName, romanianDay } from '../../lib/romanian';
import { clientNotFound } from '../clients/lookup';
import { bySortOrder, preventionMeasureFieldColumns } from '../risk-evaluations/evaluation';
import type { DocumentFacts, SsmSetFacts } from './context';
import type { FirePeriodRecords, FireSafetySetFacts } from './fire-safety';
import { loadTestQuestions } from './knowledge-tests';
import type { RiskEvaluationFacts } from './risk-assessment';
import { riskSheetsFacts } from './risk-factor-sheets';
import { loadRiskZones } from './risk-zones-record';
import { snapshotAnnexes } from './snapshot';
import type { CitedDecision, StoredDecision } from './ssm-duties';

// Row-level security scopes every query to the caller's organization. With the secret key
// nothing does but the ids: the client's must already be known to be the preparer's.

type Asked = 'issueDate' | 'firstDecisionNumber' | 'period';

export type SsmStoredFacts = Omit<SsmSetFacts, Asked> & {
  set: 'occupational_safety';
  clientArchived: boolean;
};

export type FireStoredFacts = Omit<FireSafetySetFacts, Asked> & {
  set: 'fire_safety';
  clientArchived: boolean;
};

export type StoredDocumentFacts = SsmStoredFacts | FireStoredFacts;

const moduleVersionsPath =
  'job_position_instructions.instruction_modules.instruction_module_versions';

/**
 * The member who prepares the documents, whoever generates them unless told otherwise, and
 * their organization, named because the secret key the queue consumer reads with has none.
 */
export type Preparer = { userId: string; organizationId: string };

const citedDecisionTypes = [
  'decision_imminent_danger',
  'decision_workers_representative',
] as const satisfies CitedDecision[];

function sharedReads(db: DataClient, clientId: string, preparer: Preparer) {
  return Promise.all([
    db
      .from('clients')
      .select(
        'legal_name, legal_representative_name, legal_representative_role, legal_representative_employee_id, periodic_training_minutes, administrative_training_interval_months, worker_training_interval_months, training_first_month, training_day_from, training_day_to, caen_code, cui, trade_register_number, county_code, locality, address_line, contact_name, contact_phone, contact_email, archived_at, sensitive_groups_state, risk_zones_state'
      )
      .eq('id', clientId)
      .maybeSingle(),
    db
      .from('organizations')
      .select(
        'legal_name, legal_representative_name, legal_representative_role, fire_safety_technician_name, fire_safety_technician_certificate, fire_safety_authorization, risk_evaluator_name, risk_evaluator_title, risk_evaluator_certificate, phone'
      )
      .eq('id', preparer.organizationId)
      .single(),
    db
      .from('client_responsible_persons')
      .select(
        'employee_id, full_name, job_title, roles, workplace_id, employees(status, archived_at)'
      )
      .eq('client_id', clientId)
      .is('archived_at', null)
      // The order people were designated in is the order the decisions list them in.
      .order('created_at')
      .order('id'),
    db
      .from('employees')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', clientId)
      .eq('status', 'active')
      .is('archived_at', null),
    // A document row without a revision is a failed generation, not a generated document. The
    // fire-safety set's whole, which its annual report lists (ADR 020).
    db
      .from('client_documents')
      .select(
        'type_key, title, decision_number, period, document_revisions!inner(revision, status, issued_at, document_generations(issue_date))'
      )
      .eq('client_id', clientId)
      .is('work_accident_case_id', null)
      .in('type_key', [...citedDecisionTypes, ...fireSafetyDocumentTypeKeys]),
    db
      .from('job_positions')
      .select(
        'id, name, staff_category, work_zone, activities, training_interval_months, needs_protective_equipment, needs_instructions, needs_fire_instructions, employees(id, last_name, first_name, workplace_id), job_position_equipment(risk, item, quantity, duration_months, allocation, created_at, id), job_position_instructions(module_id, domain, instruction_modules(title, module_group, instruction_module_versions(id, number, created_at)))'
      )
      .eq('client_id', clientId)
      .is('archived_at', null)
      // Embedded filters narrow the embedded employees to the current ones, not the positions.
      .eq('employees.status', 'active')
      .is('employees.archived_at', null)
      .order('name')
      .order('id')
      .order('created_at', { referencedTable: 'job_position_equipment' })
      .order('id', { referencedTable: 'job_position_equipment' })
      // The current version of each applied module: the newest number, one row.
      .order('number', { referencedTable: moduleVersionsPath, ascending: false })
      .limit(1, { referencedTable: moduleVersionsPath }),
    db
      .from('client_workplaces')
      .select(
        'id, name, is_registered_office, office_has_activity, county_code, locality, address_line, activity, kind, floor_area_m2, extinguisher_norm, assembly_point, combustible_materials, ignition_sources, fire_risk_equipment, specific_measures, sanitary_facilities, other_sanitary_facilities, sufficient_lighting, lighting_kind, room_size_varies, room_length_m, room_width_m, room_height_m'
      )
      .eq('client_id', clientId)
      .is('archived_at', null)
      .order('name')
      .order('id'),
    db
      .from('client_participants')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', clientId)
      .is('revoked_at', null),
    db
      .from('participant_invitations')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', clientId)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString()),
  ]);
}

function occupationalSafetyReads(db: DataClient, clientId: string, preparer: Preparer) {
  return Promise.all([
    db
      .from('organization_members')
      .select('user_id')
      .eq('organization_id', preparer.organizationId)
      .eq('user_id', preparer.userId)
      .maybeSingle(),
    db
      .from('profiles')
      .select('full_name, professional_title')
      .eq('user_id', preparer.userId)
      .maybeSingle(),
    loadOwnInstructions(db, clientId),
    loadRiskEvaluations(db, clientId),
    loadTestQuestions(db, preparer.organizationId, ['test_hiring']),
    loadRiskZones(db, clientId),
    db
      .from('job_position_risk_sheets')
      .select('job_position_id, answers')
      .eq('client_id', clientId),
  ]);
}

function fireSafetyReads(
  db: DataClient,
  clientId: string,
  preparer: Preparer,
  periods: readonly number[]
) {
  return Promise.all([
    loadOwnInstructions(db, clientId, 'fire_own_instructions'),
    db
      .from('client_fire_safety')
      .select(
        'periodic_training_hours, administrative_training_interval_months, worker_training_interval_months, training_first_month, training_day_from, training_day_to, smoking_policy, smoking_place, waste_kinds, waste_contractor, waste_collectors, has_third_parties, substances_state'
      )
      .eq('client_id', clientId)
      .maybeSingle(),
    db
      .from('fire_equipment')
      .select(
        'workplace_id, kind, agent, capacity, wheeled, label, location, manufactured_year, last_service_on, next_service_on, maintainer'
      )
      .eq('client_id', clientId)
      .order('created_at')
      .order('id'),
    db
      .from('fire_installations')
      .select('workplace_id, kind, description, maintainer, last_check_on, next_check_on')
      .eq('client_id', clientId)
      .order('created_at')
      .order('id'),
    db
      .from('fire_substances')
      .select(
        'id, name, classification, quantity, physical_chemical_properties, identification_codes, health_environment_risks, protection_means, intervention_measures, extinguishing_agents, storage_place, handling'
      )
      .eq('client_id', clientId)
      .order('sort_order')
      .order('created_at')
      .order('id'),
    db
      .from('fire_maintenance_items')
      .select('workplace_id, subject, interval_label, checked_by')
      .eq('client_id', clientId)
      .order('sort_order')
      .order('created_at')
      .order('id'),
    db
      .from('fire_buildings')
      .select(
        'workplace_id, year_built, built_area_m2, levels, classification, structure, heating_fuel, gas_use, electrical_maintainer, electrical_last_check_on, water_reserve_m3, notes'
      )
      .eq('client_id', clientId),
    loadTestQuestions(db, preparer.organizationId, ['fire_test_hiring', 'fire_test_annual']),
    loadFirePeriodRecords(db, clientId, periods),
  ]);
}

type SharedReads = Awaited<ReturnType<typeof sharedReads>>;

/** Each as its newest revision prints it, which is what document 13 cites (ADR 046). */
function citedDecisions(
  documents: NonNullable<SharedReads[4]['data']>
): Partial<Record<CitedDecision, StoredDecision>> {
  return Object.fromEntries(
    documents
      .filter((document) => (citedDecisionTypes as readonly string[]).includes(document.type_key))
      .map((document) => {
        const newest = [...document.document_revisions].sort((a, b) => b.revision - a.revision)[0];
        return [
          document.type_key,
          {
            number: document.decision_number,
            issueDate: newest?.document_generations?.issue_date ?? null,
          },
        ];
      })
  );
}

function sharedFactsOf([
  client,
  organization,
  persons,
  headcount,
  conditionalDocuments,
  positions,
  workplaces,
  participants,
  openInvitations,
]: SharedReads) {
  if (client.error) throw fromDatabaseError(client.error, 'document facts: client');
  if (!client.data) throw clientNotFound();
  if (organization.error)
    throw fromDatabaseError(organization.error, 'document facts: organization');
  if (persons.error) throw fromDatabaseError(persons.error, 'document facts: responsible persons');
  if (headcount.error) throw fromDatabaseError(headcount.error, 'document facts: employee count');
  if (conditionalDocuments.error) {
    throw fromDatabaseError(conditionalDocuments.error, 'document facts: conditional documents');
  }
  if (positions.error) throw fromDatabaseError(positions.error, 'document facts: job positions');
  if (workplaces.error) throw fromDatabaseError(workplaces.error, 'document facts: workplaces');
  if (participants.error)
    throw fromDatabaseError(participants.error, 'document facts: participants');
  if (openInvitations.error) {
    throw fromDatabaseError(openInvitations.error, 'document facts: participant invitations');
  }
  const shared = {
    // Every plan carries the line for now; the switch arrives with billing (docs/document-branding.md).
    branding: true,
    clientArchived: client.data.archived_at !== null,
    organization: {
      legalName: organization.data.legal_name,
      representativeName: organization.data.legal_representative_name,
      representativeRole: organization.data.legal_representative_role,
      fireSafetyTechnicianName: organization.data.fire_safety_technician_name,
      fireSafetyTechnicianCertificate: organization.data.fire_safety_technician_certificate,
      fireSafetyAuthorization: organization.data.fire_safety_authorization,
      riskEvaluatorName: organization.data.risk_evaluator_name,
      riskEvaluatorTitle: organization.data.risk_evaluator_title,
      riskEvaluatorCertificate: organization.data.risk_evaluator_certificate,
      phone: organization.data.phone,
    },
    client: {
      legalName: client.data.legal_name,
      representativeName: client.data.legal_representative_name,
      representativeRole: client.data.legal_representative_role,
      representativeEmployeeId: client.data.legal_representative_employee_id,
      periodicTrainingMinutes: client.data.periodic_training_minutes,
      administrativeTrainingIntervalMonths: client.data.administrative_training_interval_months,
      workerTrainingIntervalMonths: client.data.worker_training_interval_months,
      trainingFirstMonth: client.data.training_first_month,
      trainingDayFrom: client.data.training_day_from,
      trainingDayTo: client.data.training_day_to,
      caenCode: client.data.caen_code,
      cui: client.data.cui,
      tradeRegisterNumber: client.data.trade_register_number,
      countyCode: client.data.county_code,
      locality: client.data.locality,
      addressLine: client.data.address_line,
      contactName: client.data.contact_name,
      contactPhone: client.data.contact_phone,
      contactEmail: client.data.contact_email,
      sensitiveGroupsState: client.data.sensitive_groups_state,
    },
    workplaces: workplaces.data.map((workplace) => ({
      id: workplace.id,
      name: workplace.name,
      registeredOffice: workplace.is_registered_office,
      officeHasActivity: workplace.office_has_activity,
      countyCode: workplace.county_code,
      locality: workplace.locality,
      addressLine: workplace.address_line,
      activity: workplace.activity,
      kind: workplace.kind,
      floorAreaM2: workplace.floor_area_m2,
      extinguisherNorm: workplace.extinguisher_norm,
      assemblyPoint: workplace.assembly_point,
      combustibleMaterials: workplace.combustible_materials,
      ignitionSources: workplace.ignition_sources,
      fireRiskEquipment: workplace.fire_risk_equipment,
      specificMeasures: workplace.specific_measures,
    })),
    responsiblePersons: persons.data.map((person) => ({
      employeeId: person.employee_id,
      fullName: person.full_name,
      jobTitle: person.job_title,
      roles: person.roles as ResponsiblePersonRole[],
      workplaceId: person.workplace_id,
      currentEmployee:
        person.employees?.status === 'active' && person.employees.archived_at === null,
    })),
    jobPositions: [...positions.data].sort(byRomanianName).map((position) => ({
      id: position.id,
      name: position.name,
      staffCategory: position.staff_category,
      workZone: position.work_zone,
      activities: position.activities,
      currentEmployeeCount: position.employees.length,
      currentEmployees: position.employees.map((employee) => ({
        employeeId: employee.id,
        fullName: `${employee.first_name} ${employee.last_name}`,
      })),
      trainingIntervalMonths: position.training_interval_months,
      needsProtectiveEquipment: position.needs_protective_equipment,
      needsInstructions: position.needs_instructions,
      needsFireInstructions: position.needs_fire_instructions,
      instructions: position.job_position_instructions.flatMap((applied) => {
        const version = applied.instruction_modules.instruction_module_versions[0];
        // A module row is written before its first version; one caught in between annexes nothing.
        if (!version) return [];
        return [
          {
            moduleId: applied.module_id,
            domain: applied.domain,
            title: applied.instruction_modules.title,
            group: applied.instruction_modules.module_group,
            version: { id: version.id, number: version.number, createdAt: version.created_at },
          },
        ];
      }),
      equipment: position.job_position_equipment.map((entry) => ({
        risk: entry.risk,
        item: entry.item,
        quantity: entry.quantity,
        durationMonths: entry.duration_months,
        allocation: entry.allocation as EquipmentAllocation,
      })),
    })),
    currentEmployeeCount: headcount.count ?? 0,
    hasParticipants: (participants.count ?? 0) + (openInvitations.count ?? 0) > 0,
  };

  return {
    shared,
    riskZonesState: client.data.risk_zones_state,
    generated: new Set(conditionalDocuments.data.map((document) => document.type_key)),
    conditionalDocuments: conditionalDocuments.data,
    jobPositions: positions.data,
    workplaces: workplaces.data,
  };
}

function occupationalSafetyFactsOf(
  {
    shared,
    generated,
    riskZonesState,
    conditionalDocuments,
    jobPositions,
    workplaces,
  }: ReturnType<typeof sharedFactsOf>,
  [
    membership,
    profile,
    ownInstructions,
    riskEvaluations,
    testQuestions,
    riskZones,
    riskSheets,
  ]: Awaited<ReturnType<typeof occupationalSafetyReads>>
): SsmStoredFacts {
  if (membership.error) throw fromDatabaseError(membership.error, 'document facts: membership');
  if (profile.error) throw fromDatabaseError(profile.error, 'document facts: profile');
  if (riskSheets.error) throw fromDatabaseError(riskSheets.error, 'document facts: risk sheets');
  return {
    ...shared,
    set: 'occupational_safety',
    specialist: membership.data
      ? {
          fullName: profile.data?.full_name ?? null,
          professionalTitle: profile.data?.professional_title ?? null,
        }
      : null,
    testQuestions,
    workersRepresentativeDecisionGenerated: generated.has('decision_workers_representative'),
    ownInstructions,
    riskEvaluations,
    riskZones: { state: riskZonesState, zones: riskZones },
    riskSheets: riskSheetsFacts(riskSheets.data, jobPositions, workplaces),
    decisionDocuments: citedDecisions(conditionalDocuments),
  };
}

async function fireSafetyFactsOf(
  db: DataClient,
  clientId: string,
  { shared, generated, conditionalDocuments, workplaces }: ReturnType<typeof sharedFactsOf>,
  [
    fireOwnInstructions,
    fireCard,
    fireEquipment,
    fireInstallations,
    fireSubstances,
    fireMaintenanceItems,
    fireBuildings,
    testQuestions,
    periodRecords,
  ]: Awaited<ReturnType<typeof fireSafetyReads>>
): Promise<FireStoredFacts> {
  if (fireCard.error) throw fromDatabaseError(fireCard.error, 'document facts: fire safety');
  if (fireEquipment.error) {
    throw fromDatabaseError(fireEquipment.error, 'document facts: fire equipment');
  }
  if (fireInstallations.error) {
    throw fromDatabaseError(fireInstallations.error, 'document facts: fire installations');
  }
  if (fireSubstances.error) {
    throw fromDatabaseError(fireSubstances.error, 'document facts: fire substances');
  }
  if (fireMaintenanceItems.error) {
    throw fromDatabaseError(fireMaintenanceItems.error, 'document facts: fire maintenance items');
  }
  if (fireBuildings.error) {
    throw fromDatabaseError(fireBuildings.error, 'document facts: fire buildings');
  }
  const card = fireCard.data;
  const currentEmployeesByWorkplace = await countCurrentEmployeesByWorkplace(
    db,
    clientId,
    workplaces.filter(
      (workplace) => workplace.kind === 'fixed_space' && workplace.office_has_activity
    )
  );
  return {
    ...shared,
    set: 'fire_safety',
    fireSafety: {
      card: card && {
        periodicTrainingHours: card.periodic_training_hours,
        administrativeTrainingIntervalMonths: card.administrative_training_interval_months,
        workerTrainingIntervalMonths: card.worker_training_interval_months,
        trainingFirstMonth: card.training_first_month,
        trainingDayFrom: card.training_day_from,
        trainingDayTo: card.training_day_to,
        smokingPolicy: card.smoking_policy,
        smokingPlace: card.smoking_place,
        wasteKinds: card.waste_kinds,
        wasteContractor: card.waste_contractor,
        wasteCollectors: card.waste_collectors,
        hasThirdParties: card.has_third_parties,
      },
      equipment: fireEquipment.data.map((unit) => ({
        workplaceId: unit.workplace_id,
        kind: unit.kind,
        agent: unit.agent,
        capacity: unit.capacity,
        wheeled: unit.wheeled,
        label: unit.label,
        location: unit.location,
        manufacturedYear: unit.manufactured_year,
        lastServiceOn: unit.last_service_on,
        nextServiceOn: unit.next_service_on,
        maintainer: unit.maintainer,
      })),
      installations: fireInstallations.data.map((installation) => ({
        workplaceId: installation.workplace_id,
        kind: installation.kind,
        description: installation.description,
        maintainer: installation.maintainer,
        lastCheckOn: installation.last_check_on,
        nextCheckOn: installation.next_check_on,
      })),
      maintenanceItems: fireMaintenanceItems.data.map((item) => ({
        workplaceId: item.workplace_id,
        subject: item.subject,
        intervalLabel: item.interval_label,
        checkedBy: item.checked_by,
      })),
      buildings: fireBuildings.data.map((building) => ({
        workplaceId: building.workplace_id,
        yearBuilt: building.year_built,
        builtAreaM2: building.built_area_m2,
        levels: building.levels,
        classification: building.classification,
        structure: building.structure,
        heatingFuel: building.heating_fuel,
        gasUse: building.gas_use,
        electricalMaintainer: building.electrical_maintainer,
        electricalLastCheckOn: building.electrical_last_check_on,
        waterReserveM3: building.water_reserve_m3,
        notes: building.notes,
      })),
      generatedFromTenEmployees: fireSafetyTypeKeysFromTenEmployees.filter((typeKey) =>
        generated.has(typeKey)
      ),
      documents: conditionalDocuments
        .filter((document) => document.type_key.startsWith('fire_'))
        .map((document) => {
          const current = (status: 'draft' | 'issued') => {
            const revision = document.document_revisions.find((each) => each.status === status);
            return revision
              ? {
                  revision: revision.revision,
                  issueDate: revision.document_generations?.issue_date ?? null,
                }
              : null;
          };
          return {
            typeKey: document.type_key,
            title: document.title,
            decisionNumber: document.decision_number,
            period: document.period,
            draft: current('draft'),
            issued: current('issued'),
            issuedRevisions: document.document_revisions.flatMap((revision) =>
              revision.status !== 'draft' && revision.issued_at !== null
                ? [
                    {
                      revision: revision.revision,
                      issueDate: revision.document_generations?.issue_date ?? null,
                      issuedOn: romanianDay(revision.issued_at),
                    },
                  ]
                : []
            ),
          };
        }),
      periodRecords,
      substances: {
        state: card?.substances_state ?? 'undecided',
        entries: fireSubstances.data.map((substance) => ({
          id: substance.id,
          name: substance.name,
          classification: substance.classification,
          quantity: substance.quantity,
          physicalChemicalProperties: substance.physical_chemical_properties,
          identificationCodes: substance.identification_codes,
          healthEnvironmentRisks: substance.health_environment_risks,
          protectionMeans: substance.protection_means,
          interventionMeasures: substance.intervention_measures,
          extinguishingAgents: substance.extinguishing_agents,
          storagePlace: substance.storage_place,
          handling: substance.handling,
        })),
      },
    },
    testQuestions,
    currentEmployeesByWorkplace,
    fireOwnInstructions,
  };
}

/**
 * `periods` are the half-years whose fire-safety records a dated document reads (ADR 020): its
 * own when one is generated or compared, none for every other document.
 */
export async function loadDocumentFacts(
  db: DataClient,
  clientId: string,
  preparer: Preparer,
  set: 'occupational_safety',
  periods?: readonly number[]
): Promise<SsmStoredFacts>;
export async function loadDocumentFacts(
  db: DataClient,
  clientId: string,
  preparer: Preparer,
  set: 'fire_safety',
  periods?: readonly number[]
): Promise<FireStoredFacts>;
export async function loadDocumentFacts(
  db: DataClient,
  clientId: string,
  preparer: Preparer,
  set: DocumentSet,
  periods?: readonly number[]
): Promise<StoredDocumentFacts>;
export async function loadDocumentFacts(
  db: DataClient,
  clientId: string,
  preparer: Preparer,
  set: DocumentSet,
  periods: readonly number[] = []
): Promise<StoredDocumentFacts> {
  if (set === 'fire_safety') {
    const [reads, shared] = await Promise.all([
      fireSafetyReads(db, clientId, preparer, periods),
      sharedReads(db, clientId, preparer),
    ]);
    return fireSafetyFactsOf(db, clientId, sharedFactsOf(shared), reads);
  }
  const [reads, shared] = await Promise.all([
    occupationalSafetyReads(db, clientId, preparer),
    sharedReads(db, clientId, preparer),
  ]);
  return occupationalSafetyFactsOf(sharedFactsOf(shared), reads);
}

export async function loadRiskEvaluations(
  db: DataClient,
  clientId: string
): Promise<RiskEvaluationFacts[]> {
  const { data, error } = await db
    .from('risk_evaluations')
    .select(
      `id, kind, job_position_id, name, means_of_production, work_environment, exposure, work_task, exposed_persons, risk_factors(id, component, factor_group, description, gravity_class, probability_class, actions, deadline, responsible_person, observations, sort_order, prevention_measures(${preventionMeasureFieldColumns}))`
    )
    .eq('client_id', clientId);
  if (error) throw fromDatabaseError(error, 'document facts: risk evaluations');
  return data.map((evaluation) => ({
    id: evaluation.id,
    kind: evaluation.kind,
    jobPositionId: evaluation.job_position_id,
    name: evaluation.name,
    meansOfProduction: evaluation.means_of_production,
    workEnvironment: evaluation.work_environment,
    exposure: evaluation.exposure,
    workTask: evaluation.work_task,
    exposedPersons: evaluation.exposed_persons,
    factors: [...evaluation.risk_factors].sort(bySortOrder).map((factor) => ({
      component: factor.component,
      group: factor.factor_group,
      description: factor.description,
      gravityClass: factor.gravity_class,
      probabilityClass: factor.probability_class,
      measures: [...factor.prevention_measures].sort(bySortOrder).map((measure) => ({
        kind: measure.kind,
        description: measure.description,
      })),
      actions: factor.actions,
      deadline: factor.deadline,
      responsiblePerson: factor.responsible_person,
      observations: factor.observations,
    })),
  }));
}

/**
 * The client's newest own instructions revision of either set, draft or issued, with the modules
 * it annexes at the versions it annexed them (ADR 014). Null while there is none, or when the
 * newest is an uploaded file, which annexes nothing the themes could cite.
 */
export async function loadOwnInstructions(
  db: DataClient,
  clientId: string,
  typeKey: 'own_instructions' | 'fire_own_instructions' = 'own_instructions'
): Promise<DocumentFacts['ownInstructions']> {
  const revision = await db
    .from('document_revisions')
    .select('id, revision, data_snapshot, client_documents!inner(client_id, type_key)')
    .eq('client_documents.client_id', clientId)
    .is('client_documents.work_accident_case_id', null)
    .eq('client_documents.type_key', typeKey)
    .order('revision', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (revision.error) throw fromDatabaseError(revision.error, 'document facts: own instructions');
  const annexes = revision.data ? snapshotAnnexes(revision.data.data_snapshot) : null;
  if (!revision.data || !annexes) return null;
  if (annexes.length === 0) {
    return { revisionId: revision.data.id, revisionNumber: revision.data.revision, annexes: [] };
  }
  const versionIds = annexes.map((annex) => annex.versionId);
  const versions = await db
    .from('instruction_module_versions')
    .select('id, module_id, article_count')
    .in('id', versionIds);
  if (versions.error) {
    throw fromDatabaseError(versions.error, 'document facts: annexed module versions');
  }
  const byId = new Map(versions.data.map((version) => [version.id, version]));
  return {
    revisionId: revision.data.id,
    revisionNumber: revision.data.revision,
    annexes: annexes.flatMap((annex) => {
      const version = byId.get(annex.versionId);
      // Out of reach only for a snapshot naming another organization's module.
      if (!version) return [];
      return [
        {
          moduleId: version.module_id,
          versionId: version.id,
          title: annex.title,
          articleCount: version.article_count,
        },
      ];
    }),
  };
}

async function countCurrentEmployeesByWorkplace(
  db: DataClient,
  clientId: string,
  workplaces: readonly { id: string }[]
) {
  const counts = await Promise.all(
    workplaces.map(async (workplace) => {
      const { count, error } = await db
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .eq('status', 'active')
        .is('archived_at', null)
        .eq('workplace_id', workplace.id);
      if (error) throw fromDatabaseError(error, 'document facts: employees per workplace');
      return [workplace.id, count ?? 0] as const;
    })
  );
  return Object.fromEntries(counts);
}

/**
 * The fire-safety trainings held and the tests passed in each half-year, every row of it. A
 * training nobody attended has no record, so it is not among them.
 */
export async function loadFirePeriodRecords(
  db: DataClient,
  clientId: string,
  periods: readonly number[]
): Promise<Record<number, FirePeriodRecords>> {
  const loaded = await Promise.all(
    [...new Set(periods)].map(async (period) => {
      // From the year's first day for the second half: its report also serves as the annual
      // one from ten employees, which reads the whole year (ADR 020, amended 2026-12-06).
      const first = `${periodYear(period)}-01-01`;
      const last = periodDays(period)[1];
      const [records, results] = await Promise.all([
        everyRow(
          (from, to) =>
            db
              .from('training_records')
              .select('id, employee_id, training_id, trainings!inner(phase, held_on, domain)')
              .eq('client_id', clientId)
              .eq('trainings.domain', 'su')
              .gte('trainings.held_on', first)
              .lte('trainings.held_on', last)
              .order('id')
              .range(from, to),
          'document facts: training records'
        ),
        everyRow(
          (from, to) =>
            db
              .from('test_results')
              .select('id, employee_id, test, taken_on')
              .eq('client_id', clientId)
              .eq('domain', 'su')
              .gte('taken_on', first)
              .lte('taken_on', last)
              .order('id')
              .range(from, to),
          'document facts: test results'
        ),
      ]);
      const trainings = new Map<string, FirePeriodRecords['trainings'][number]>();
      for (const record of records) {
        const training = trainings.get(record.training_id) ?? {
          phase: record.trainings.phase,
          heldOn: record.trainings.held_on,
          employeeIds: [],
        };
        training.employeeIds.push(record.employee_id);
        trainings.set(record.training_id, training);
      }
      const forPeriod: FirePeriodRecords = {
        trainings: [...trainings.values()],
        passes: results.map((result) => ({
          employeeId: result.employee_id,
          test: result.test,
          takenOn: result.taken_on,
        })),
      };
      return [period, forPeriod] as const;
    })
  );
  return Object.fromEntries(loaded);
}
