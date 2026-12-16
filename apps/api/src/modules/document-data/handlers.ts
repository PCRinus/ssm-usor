import type { RouteHandler } from '@hono/zod-openapi';
import {
  brandingNotInPlanReason,
  type ClientDocumentDetails,
  isLegalRepresentative,
  normalizeCui,
  normalizeIban,
  offeredTrainingInterval,
  type OrganizationAuthorizations,
  type OrganizationCompanyDetails,
  type PortalAccessState,
  type ResponsiblePerson,
  responsiblePersonConflictReasons,
  type ResponsiblePersonRequest,
  type StaffCategory,
  type UpdateClientDocumentDetailsRequest,
  type Workplace,
  workplaceConflictReasons,
  type WorkplaceRequest,
} from '@ssm-usor/contracts';

import type { Database } from '../../database.types';
import { printsBranding } from '../../lib/branding';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { sentColumns } from '../../lib/partial-update';
import { clientNotFound, requireClient, requireWritableClient } from '../clients/lookup';
import type {
  archiveResponsiblePersonRoute,
  archiveWorkplaceRoute,
  createResponsiblePersonRoute,
  createWorkplaceRoute,
  getClientDocumentDetailsRoute,
  getDocumentBrandingRoute,
  getOrganizationAuthorizationsRoute,
  getOrganizationCompanyDetailsRoute,
  listResponsiblePersonsRoute,
  listWorkplacesRoute,
  updateClientDocumentDetailsRoute,
  updateDocumentBrandingRoute,
  updateOrganizationAuthorizationsRoute,
  updateOrganizationCompanyDetailsRoute,
  updateResponsiblePersonRoute,
  updateWorkplaceRoute,
} from './routes';
import {
  officeWithoutActivity,
  refuseWorkplaceOfAnotherClient,
  workplaceNotOfClient,
} from './workplaces';

type Tables = Database['public']['Tables'];

const companyDetailsColumns =
  'legal_name, cui, vat_payer, trade_register_number, trade_register_date, county_code, locality, address_line, postal_code, phone, email, legal_representative_name, legal_representative_role, iban, bank_name';

type CompanyDetailsRow = Pick<
  Tables['organizations']['Row'],
  | 'legal_name'
  | 'cui'
  | 'vat_payer'
  | 'trade_register_number'
  | 'trade_register_date'
  | 'county_code'
  | 'locality'
  | 'address_line'
  | 'postal_code'
  | 'phone'
  | 'email'
  | 'legal_representative_name'
  | 'legal_representative_role'
  | 'iban'
  | 'bank_name'
>;

function toCompanyDetails(row: CompanyDetailsRow): OrganizationCompanyDetails {
  return {
    legalName: row.legal_name,
    cui: row.cui,
    vatPayer: row.vat_payer,
    tradeRegisterNumber: row.trade_register_number,
    tradeRegisterDate: row.trade_register_date,
    // The database constrains county codes to the shared list.
    countyCode: row.county_code as OrganizationCompanyDetails['countyCode'],
    locality: row.locality,
    addressLine: row.address_line,
    postalCode: row.postal_code,
    phone: row.phone,
    email: row.email,
    legalRepresentativeName: row.legal_representative_name,
    legalRepresentativeRole: row.legal_representative_role,
    iban: row.iban,
    bankName: row.bank_name,
  };
}

export const getOrganizationCompanyDetails: RouteHandler<
  typeof getOrganizationCompanyDetailsRoute,
  ApiEnv
> = async (c) => {
  // Row-level security shows a member exactly one organization: their own.
  const { data, error } = await createDataClient(c)
    .from('organizations')
    .select(companyDetailsColumns)
    .single();
  if (error) throw fromDatabaseError(error, 'organization company details');
  return c.json({ companyDetails: toCompanyDetails(data) }, 200);
};

export const updateOrganizationCompanyDetails: RouteHandler<
  typeof updateOrganizationCompanyDetailsRoute,
  ApiEnv
> = async (c) => {
  const body = c.req.valid('json');
  const { data, error } = await createDataClient(c)
    .from('organizations')
    .update({
      legal_name: body.legalName ?? null,
      // Validation guarantees a well-formed CUI.
      cui: body.cui ? (normalizeCui(body.cui)?.cui ?? null) : null,
      vat_payer: body.vatPayer,
      trade_register_number: body.tradeRegisterNumber ?? null,
      trade_register_date: body.tradeRegisterDate ?? null,
      county_code: body.countyCode ?? null,
      locality: body.locality ?? null,
      address_line: body.addressLine ?? null,
      postal_code: body.postalCode ?? null,
      phone: body.phone ?? null,
      email: body.email ?? null,
      legal_representative_name: body.legalRepresentativeName ?? null,
      legal_representative_role: body.legalRepresentativeRole ?? null,
      iban: body.iban ? normalizeIban(body.iban) : null,
      bank_name: body.bankName ?? null,
    })
    .eq('id', c.get('membership').organizationId)
    .select(companyDetailsColumns)
    .single();
  if (error) throw fromDatabaseError(error, 'update organization company details');
  return c.json({ companyDetails: toCompanyDetails(data) }, 200);
};

const authorizationsColumns =
  'authorization_certificate_number, authorization_certificate_date, authorization_certificate_issuer, fire_safety_technician_name, fire_safety_technician_certificate, fire_safety_authorization, risk_evaluator_name, risk_evaluator_title, risk_evaluator_certificate, head_of_service_name, head_of_service_user_id';

type AuthorizationsRow = Pick<
  Tables['organizations']['Row'],
  | 'authorization_certificate_number'
  | 'authorization_certificate_date'
  | 'authorization_certificate_issuer'
  | 'fire_safety_technician_name'
  | 'fire_safety_technician_certificate'
  | 'fire_safety_authorization'
  | 'risk_evaluator_name'
  | 'risk_evaluator_title'
  | 'risk_evaluator_certificate'
  | 'head_of_service_name'
  | 'head_of_service_user_id'
>;

function toAuthorizations(row: AuthorizationsRow): OrganizationAuthorizations {
  return {
    authorizationCertificateNumber: row.authorization_certificate_number,
    authorizationCertificateDate: row.authorization_certificate_date,
    authorizationCertificateIssuer: row.authorization_certificate_issuer,
    fireSafetyTechnicianName: row.fire_safety_technician_name,
    fireSafetyTechnicianCertificate: row.fire_safety_technician_certificate,
    fireSafetyAuthorization: row.fire_safety_authorization,
    riskEvaluatorName: row.risk_evaluator_name,
    riskEvaluatorTitle: row.risk_evaluator_title,
    riskEvaluatorCertificate: row.risk_evaluator_certificate,
    headOfServiceName: row.head_of_service_name,
    headOfServiceUserId: row.head_of_service_user_id,
  };
}

export const getOrganizationAuthorizations: RouteHandler<
  typeof getOrganizationAuthorizationsRoute,
  ApiEnv
> = async (c) => {
  const { data, error } = await createDataClient(c)
    .from('organizations')
    .select(authorizationsColumns)
    .single();
  if (error) throw fromDatabaseError(error, 'organization authorizations');
  return c.json({ authorizations: toAuthorizations(data) }, 200);
};

export const updateOrganizationAuthorizations: RouteHandler<
  typeof updateOrganizationAuthorizationsRoute,
  ApiEnv
> = async (c) => {
  const body = c.req.valid('json');
  const { data, error } = await createDataClient(c)
    .from('organizations')
    .update({
      authorization_certificate_number: body.authorizationCertificateNumber ?? null,
      authorization_certificate_date: body.authorizationCertificateDate ?? null,
      authorization_certificate_issuer: body.authorizationCertificateIssuer ?? null,
      fire_safety_technician_name: body.fireSafetyTechnicianName ?? null,
      fire_safety_technician_certificate: body.fireSafetyTechnicianCertificate ?? null,
      fire_safety_authorization: body.fireSafetyAuthorization ?? null,
      risk_evaluator_name: body.riskEvaluatorName ?? null,
      risk_evaluator_title: body.riskEvaluatorTitle ?? null,
      risk_evaluator_certificate: body.riskEvaluatorCertificate ?? null,
      head_of_service_name: body.headOfServiceName ?? null,
      head_of_service_user_id: body.headOfServiceUserId ?? null,
    })
    .eq('id', c.get('membership').organizationId)
    .select(authorizationsColumns)
    .single();
  if (error) throw fromDatabaseError(error, 'update organization authorizations');
  return c.json({ authorizations: toAuthorizations(data) }, 200);
};

const documentDetailsColumns =
  'legal_representative_name, legal_representative_role, legal_representative_employee_id, legal_representative_employee:employees!clients_legal_representative_employee_of_client(id, last_name, first_name, job_title), periodic_training_minutes, administrative_training_interval_months, administrative_training_not_applicable, worker_training_interval_months, worker_training_not_applicable, training_first_month, training_day_from, training_day_to';

type DocumentDetailsRow = Pick<
  Tables['clients']['Row'],
  | 'legal_representative_name'
  | 'legal_representative_role'
  | 'legal_representative_employee_id'
  | 'periodic_training_minutes'
  | 'administrative_training_interval_months'
  | 'administrative_training_not_applicable'
  | 'worker_training_interval_months'
  | 'worker_training_not_applicable'
  | 'training_first_month'
  | 'training_day_from'
  | 'training_day_to'
> & {
  legal_representative_employee: Pick<
    Tables['employees']['Row'],
    'id' | 'last_name' | 'first_name' | 'job_title'
  > | null;
};

function toDocumentDetails(row: DocumentDetailsRow): ClientDocumentDetails {
  const employee = row.legal_representative_employee;
  return {
    legalRepresentativeName: row.legal_representative_name,
    legalRepresentativeRole: row.legal_representative_role,
    legalRepresentativeEmployeeId: row.legal_representative_employee_id,
    legalRepresentativeEmployee: employee && {
      id: employee.id,
      lastName: employee.last_name,
      firstName: employee.first_name,
      jobTitle: employee.job_title,
    },
    periodicTrainingMinutes: row.periodic_training_minutes,
    administrativeTrainingIntervalMonths: row.administrative_training_interval_months,
    administrativeTrainingNotApplicable: row.administrative_training_not_applicable,
    workerTrainingIntervalMonths: row.worker_training_interval_months,
    workerTrainingNotApplicable: row.worker_training_not_applicable,
    trainingFirstMonth: row.training_first_month,
    trainingDayFrom: row.training_day_from,
    trainingDayTo: row.training_day_to,
  };
}

async function readBranding(db: DataClient, organizationId: string) {
  const [organization, plan] = await Promise.all([
    db.from('organizations').select('prints_branding').eq('id', organizationId).single(),
    db.rpc('current_organization_has_offers'),
  ]);
  if (organization.error) throw fromDatabaseError(organization.error, 'document branding');
  if (plan.error) throw fromDatabaseError(plan.error, 'document branding plan');
  return { showsBranding: printsBranding(organization.data), canHideBranding: plan.data };
}

export const getDocumentBranding: RouteHandler<typeof getDocumentBrandingRoute, ApiEnv> = async (
  c
) => c.json(await readBranding(createDataClient(c), c.get('membership').organizationId), 200);

export const updateDocumentBranding: RouteHandler<
  typeof updateDocumentBrandingRoute,
  ApiEnv
> = async (c) => {
  const { showsBranding } = c.req.valid('json');
  const { organizationId } = c.get('membership');
  const db = createDataClient(c);
  const { canHideBranding } = await readBranding(db, organizationId);
  if (!canHideBranding) {
    throw new ApiError(
      'forbidden',
      'Documents without the SSM Ușor line are part of the Profesional plan.',
      undefined,
      brandingNotInPlanReason
    );
  }
  const { error } = await db
    .from('organizations')
    .update({ documents_show_branding: showsBranding })
    .eq('id', organizationId)
    .select('id')
    .single();
  if (error) throw fromDatabaseError(error, 'update document branding');
  return c.json({ showsBranding, canHideBranding }, 200);
};

export const getClientDocumentDetails: RouteHandler<
  typeof getClientDocumentDetailsRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const { data, error } = await createDataClient(c)
    .from('clients')
    .select(documentDetailsColumns)
    .eq('id', clientId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'client document details');
  if (!data) throw clientNotFound();
  return c.json({ documentDetails: toDocumentDetails(data) }, 200);
};

export const updateClientDocumentDetails: RouteHandler<
  typeof updateClientDocumentDetailsRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  await refuseEmployeeOfAnotherClient(db, clientId, body.legalRepresentativeEmployeeId);
  refuseIntervalOutsideList(body);
  const { data, error } = await db
    .from('clients')
    .update(
      sentColumns({
        legal_representative_name: body.legalRepresentativeName,
        legal_representative_role: body.legalRepresentativeRole,
        legal_representative_employee_id: body.legalRepresentativeEmployeeId,
        periodic_training_minutes: body.periodicTrainingMinutes,
        administrative_training_interval_months: body.administrativeTrainingIntervalMonths,
        administrative_training_not_applicable: body.administrativeTrainingNotApplicable,
        worker_training_interval_months: body.workerTrainingIntervalMonths,
        worker_training_not_applicable: body.workerTrainingNotApplicable,
        training_first_month: body.trainingFirstMonth,
        training_day_from: body.trainingDayFrom,
        training_day_to: body.trainingDayTo,
      })
    )
    .eq('id', clientId)
    .select(documentDetailsColumns)
    .maybeSingle();
  if (error?.code === '23503') throw employeeNotOfClient();
  if (error) throw fromDatabaseError(error, 'update client document details');
  if (!data) throw clientNotFound();
  return c.json({ documentDetails: toDocumentDetails(data) }, 200);
};

const intervalFields = {
  execution: 'workerTrainingIntervalMonths',
  technical_administrative: 'administrativeTrainingIntervalMonths',
} as const satisfies Record<StaffCategory, keyof UpdateClientDocumentDetailsRequest>;

// The database takes any month up to a category's longest, so the list is checked here.
function refuseIntervalOutsideList(body: UpdateClientDocumentDetailsRequest) {
  const outside = (
    Object.entries(intervalFields) as [StaffCategory, (typeof intervalFields)[StaffCategory]][]
  ).filter(([category, field]) => {
    const months = body[field];
    return months != null && !offeredTrainingInterval('ssm', category, months);
  });
  if (outside.length === 0) return;
  const message = 'Pick a training interval from the list.';
  throw new ApiError(
    'validation_error',
    message,
    outside.map(([, field]) => ({ path: field, message }))
  );
}

const employeeNotOfClient = () => {
  const message = 'This employee is not a current employee of this client.';
  return new ApiError('validation_error', message, [
    { path: 'legalRepresentativeEmployeeId', message },
  ]);
};

// The foreign key alone would take an archived employee, who is on no list the picker shows.
async function refuseEmployeeOfAnotherClient(
  db: DataClient,
  clientId: string,
  employeeId: string | null | undefined
) {
  if (!employeeId) return;
  const { data, error } = await db
    .from('employees')
    .select('id')
    .eq('id', employeeId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find employee');
  if (!data) throw employeeNotOfClient();
}

const workplaceColumns =
  'id, client_id, name, is_registered_office, office_has_activity, county_code, locality, address_line, activity, kind, floor_area_m2, extinguisher_norm, assembly_point, combustible_materials, ignition_sources, fire_risk_equipment, specific_measures, sanitary_facilities, other_sanitary_facilities, sufficient_lighting, lighting_kind, room_size_varies, room_length_m, room_width_m, room_height_m, created_at, updated_at';

type WorkplaceRow = Pick<
  Tables['client_workplaces']['Row'],
  | 'id'
  | 'client_id'
  | 'name'
  | 'is_registered_office'
  | 'office_has_activity'
  | 'county_code'
  | 'locality'
  | 'address_line'
  | 'activity'
  | 'kind'
  | 'floor_area_m2'
  | 'extinguisher_norm'
  | 'assembly_point'
  | 'combustible_materials'
  | 'ignition_sources'
  | 'fire_risk_equipment'
  | 'specific_measures'
  | 'sanitary_facilities'
  | 'other_sanitary_facilities'
  | 'sufficient_lighting'
  | 'lighting_kind'
  | 'room_size_varies'
  | 'room_length_m'
  | 'room_width_m'
  | 'room_height_m'
  | 'created_at'
  | 'updated_at'
>;

function toWorkplace(row: WorkplaceRow): Workplace {
  return {
    id: row.id,
    clientId: row.client_id,
    name: row.name,
    isRegisteredOffice: row.is_registered_office,
    officeHasActivity: row.office_has_activity,
    countyCode: row.county_code as Workplace['countyCode'],
    locality: row.locality,
    addressLine: row.address_line,
    activity: row.activity,
    kind: row.kind,
    floorAreaM2: row.floor_area_m2,
    extinguisherNorm: row.extinguisher_norm,
    assemblyPoint: row.assembly_point,
    combustibleMaterials: row.combustible_materials,
    ignitionSources: row.ignition_sources,
    fireRiskEquipment: row.fire_risk_equipment,
    specificMeasures: row.specific_measures,
    sanitaryFacilities: row.sanitary_facilities as Workplace['sanitaryFacilities'],
    otherSanitaryFacilities: row.other_sanitary_facilities,
    sufficientLighting: row.sufficient_lighting,
    lightingKind: row.lighting_kind as Workplace['lightingKind'],
    roomSizeVaries: row.room_size_varies,
    roomLengthM: row.room_length_m,
    roomWidthM: row.room_width_m,
    roomHeightM: row.room_height_m,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

const workplaceFields = (body: WorkplaceRequest) => ({
  name: body.name,
  is_registered_office: body.isRegisteredOffice,
  office_has_activity: body.officeHasActivity,
  county_code: body.countyCode ?? null,
  locality: body.locality ?? null,
  address_line: body.addressLine ?? null,
  activity: body.activity ?? null,
  kind: body.kind,
  floor_area_m2: body.floorAreaM2 ?? null,
  extinguisher_norm: body.extinguisherNorm ?? null,
  assembly_point: body.assemblyPoint ?? null,
  combustible_materials: body.combustibleMaterials ?? null,
  ignition_sources: body.ignitionSources ?? null,
  fire_risk_equipment: body.fireRiskEquipment ?? null,
  specific_measures: body.specificMeasures ?? null,
  ...sentColumns({
    sanitary_facilities: body.sanitaryFacilities,
    other_sanitary_facilities: body.otherSanitaryFacilities,
    sufficient_lighting: body.sufficientLighting,
    lighting_kind: body.lightingKind,
    room_size_varies: body.roomSizeVaries,
    room_length_m: body.roomLengthM,
    room_width_m: body.roomWidthM,
    room_height_m: body.roomHeightM,
  }),
});

const noSuchWorkplace = () =>
  new ApiError('not_found', 'This workplace does not exist under this client.');

const secondRegisteredOffice = () =>
  new ApiError('conflict', 'This client already has a registered office.');

const officeNeedsWorkplace = () =>
  ApiError.conflict(
    workplaceConflictReasons.officeNeedsWorkplace,
    'A registered office with no activity needs another active workplace of the client.'
  );

function workplaceError(error: { code: string }, context: string) {
  if (error.code === '23505') return secondRegisteredOffice();
  if (error.code === 'WPL01') return officeNeedsWorkplace();
  return fromDatabaseError(error as Parameters<typeof fromDatabaseError>[0], context);
}

// The database refuses an office with no activity and no other workplace too, but only at the
// commit; asking first answers with the reason, and counts the employees it has no rule for.
async function refuseOfficeWithoutActivity(
  db: DataClient,
  clientId: string,
  body: WorkplaceRequest,
  workplaceId?: string
) {
  if (body.officeHasActivity) return;
  let others = db
    .from('client_workplaces')
    .select('id')
    .eq('client_id', clientId)
    .eq('is_registered_office', false)
    .is('archived_at', null)
    .limit(1);
  if (workplaceId) others = others.neq('id', workplaceId);
  const { data, error } = await others;
  if (error) throw fromDatabaseError(error, 'find workplaces');
  if (data.length === 0) throw officeNeedsWorkplace();
  if (!workplaceId) return;
  const employees = await db
    .from('employees')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', clientId)
    .eq('workplace_id', workplaceId)
    .eq('status', 'active')
    .is('archived_at', null);
  if (employees.error) throw fromDatabaseError(employees.error, 'count employees');
  const employeeCount = employees.count ?? 0;
  if (employeeCount > 0) {
    throw new ApiError(
      'conflict',
      `Current employees work at this registered office: ${employeeCount}.`,
      undefined,
      workplaceConflictReasons.officeHasEmployees,
      undefined,
      { employeeCount }
    );
  }
}

// Views type every column as nullable; these come from not-null columns of the table.
type WorkplaceListRow = {
  [Column in keyof WorkplaceRow | 'current_employee_count']: Column extends keyof WorkplaceRow
    ? WorkplaceRow[Column]
    : number;
};

export const listWorkplaces: RouteHandler<typeof listWorkplacesRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const db = createDataClient(c);
  await requireClient(db, clientId);
  const [workplaces, unassigned] = await Promise.all([
    db
      .from('client_workplace_list')
      .select(`${workplaceColumns}, current_employee_count`)
      .eq('client_id', clientId)
      .is('archived_at', null)
      .order('is_registered_office', { ascending: false })
      .order('name')
      .order('id')
      .returns<WorkplaceListRow[]>(),
    db
      .from('employees')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', clientId)
      .is('workplace_id', null)
      .eq('status', 'active')
      .is('archived_at', null),
  ]);
  if (workplaces.error) throw fromDatabaseError(workplaces.error, 'list workplaces');
  if (unassigned.error) throw fromDatabaseError(unassigned.error, 'count unassigned employees');
  return c.json(
    {
      items: workplaces.data.map((row) => ({
        ...toWorkplace(row),
        currentEmployeeCount: row.current_employee_count,
      })),
      unassignedEmployeeCount: unassigned.count ?? 0,
    },
    200
  );
};

export const createWorkplace: RouteHandler<typeof createWorkplaceRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId);
  await refuseOfficeWithoutActivity(db, clientId, body);
  const { data, error } = await db
    .from('client_workplaces')
    .insert({
      organization_id: c.get('membership').organizationId,
      client_id: clientId,
      ...workplaceFields(body),
      created_by: c.get('user').id,
    })
    .select(workplaceColumns)
    .single();
  if (error) throw workplaceError(error, 'create workplace');
  return c.json({ workplace: toWorkplace(data) }, 201);
};

export const updateWorkplace: RouteHandler<typeof updateWorkplaceRoute, ApiEnv> = async (c) => {
  const { clientId, workplaceId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  await refuseOfficeWithoutActivity(db, clientId, body, workplaceId);
  const { data, error } = await db
    .from('client_workplaces')
    .update(workplaceFields(body))
    .eq('id', workplaceId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .select(workplaceColumns)
    .maybeSingle();
  if (error) throw workplaceError(error, 'update workplace');
  if (!data) throw noSuchWorkplace();
  return c.json({ workplace: toWorkplace(data) }, 200);
};

export const archiveWorkplace: RouteHandler<typeof archiveWorkplaceRoute, ApiEnv> = async (c) => {
  const { clientId, workplaceId } = c.req.valid('param');
  const db = createDataClient(c);
  const active = await db
    .from('client_workplaces')
    .select('id, is_registered_office, office_has_activity')
    .eq('client_id', clientId)
    .is('archived_at', null);
  if (active.error) throw fromDatabaseError(active.error, 'list workplaces');
  const officeWithoutActivity = active.data.some(
    (workplace) => workplace.is_registered_office && !workplace.office_has_activity
  );
  const pointsLeft = active.data.filter(
    (workplace) => !workplace.is_registered_office && workplace.id !== workplaceId
  );
  if (
    officeWithoutActivity &&
    pointsLeft.length === 0 &&
    active.data.some((workplace) => workplace.id === workplaceId && !workplace.is_registered_office)
  ) {
    throw officeNeedsWorkplace();
  }
  const { data, error } = await db
    .from('client_workplaces')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', workplaceId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .select('id')
    .maybeSingle();
  if (error) throw workplaceError(error, 'archive workplace');
  if (!data) throw noSuchWorkplace();
  return c.body(null, 204);
};

const responsiblePersonColumns =
  'id, client_id, employee_id, workplace_id, full_name, job_title, roles, created_at, updated_at, employees(job_title, status, archived_at)';

type ResponsiblePersonRow = Pick<
  Tables['client_responsible_persons']['Row'],
  | 'id'
  | 'client_id'
  | 'employee_id'
  | 'workplace_id'
  | 'full_name'
  | 'job_title'
  | 'roles'
  | 'created_at'
  | 'updated_at'
> & {
  employees: Pick<Tables['employees']['Row'], 'job_title' | 'status' | 'archived_at'> | null;
};

function toResponsiblePerson(row: ResponsiblePersonRow): ResponsiblePerson {
  return {
    id: row.id,
    clientId: row.client_id,
    employeeId: row.employee_id,
    fullName: row.full_name,
    jobTitle: row.job_title,
    employeeJobTitle: row.employees?.job_title ?? null,
    currentEmployee: row.employees?.status === 'active' && row.employees.archived_at === null,
    roles: row.roles,
    workplaceId: row.workplace_id,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

// A representative who is not an employee is refused by the schema; this catches one who is.
async function refuseLegalRepresentative(
  db: DataClient,
  clientId: string,
  person: ResponsiblePersonRequest
) {
  if (!person.roles.includes('workers_representative')) return;
  const { data, error } = await db
    .from('clients')
    .select('legal_representative_name, legal_representative_employee_id')
    .eq('id', clientId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'client legal representative');
  if (!data) throw clientNotFound();
  const legalRepresentative = {
    employeeId: data.legal_representative_employee_id,
    fullName: data.legal_representative_name,
  };
  if (
    isLegalRepresentative(
      { employeeId: person.employeeId ?? null, fullName: person.fullName },
      legalRepresentative
    )
  ) {
    throw ApiError.conflict(
      responsiblePersonConflictReasons.workersRepresentativeIsLegalRepresentative,
      `${person.fullName} is the client's legal representative and cannot also represent the workers.`
    );
  }
}

const noSuchResponsiblePerson = () =>
  new ApiError('not_found', 'This responsible person does not exist under this client.');

function responsiblePersonError(error: { code: string; message?: string }, context: string) {
  if (error.code === '23505') {
    return new ApiError('conflict', 'This employee is already a responsible person.');
  }
  if (error.code === '23503' && error.message?.includes('workplace_of_client')) {
    return workplaceNotOfClient();
  }
  if (error.code === '23503') {
    const message = 'This employee does not belong to this client.';
    return new ApiError('validation_error', message, [{ path: 'employeeId', message }]);
  }
  return fromDatabaseError(error as Parameters<typeof fromDatabaseError>[0], context);
}

export const listResponsiblePersons: RouteHandler<
  typeof listResponsiblePersonsRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const db = createDataClient(c);
  await requireClient(db, clientId);
  const { data, error } = await db
    .from('client_responsible_persons')
    .select(responsiblePersonColumns)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .order('full_name')
    .order('id');
  if (error) throw fromDatabaseError(error, 'list responsible persons');
  const employeeIds = [
    ...new Set(data.flatMap((row) => (row.employee_id ? [row.employee_id] : []))),
  ];
  const standings = new Map<string, PortalAccessState>();
  if (employeeIds.length > 0) {
    const portal = await db
      .from('employee_list')
      .select('id, portal_state')
      .eq('client_id', clientId)
      .in('id', employeeIds);
    if (portal.error) throw fromDatabaseError(portal.error, 'read portal standings');
    for (const row of portal.data) {
      if (row.id) standings.set(row.id, (row.portal_state ?? 'none') as PortalAccessState);
    }
  }
  return c.json(
    {
      items: data.map((row) => ({
        ...toResponsiblePerson(row),
        portal: row.employee_id ? (standings.get(row.employee_id) ?? 'none') : null,
      })),
    },
    200
  );
};

export const createResponsiblePerson: RouteHandler<
  typeof createResponsiblePersonRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId);
  await refuseLegalRepresentative(db, clientId, body);
  await refuseWorkplaceOfAnotherClient(db, clientId, body.workplaceId, { withActivity: true });
  const { data, error } = await db
    .from('client_responsible_persons')
    .insert({
      organization_id: c.get('membership').organizationId,
      client_id: clientId,
      employee_id: body.employeeId ?? null,
      workplace_id: body.workplaceId ?? null,
      full_name: body.fullName,
      job_title: body.jobTitle,
      roles: body.roles,
      created_by: c.get('user').id,
    })
    .select(responsiblePersonColumns)
    .single();
  if (error) throw responsiblePersonError(error, 'create responsible person');
  return c.json({ responsiblePerson: toResponsiblePerson(data) }, 201);
};

export const updateResponsiblePerson: RouteHandler<
  typeof updateResponsiblePersonRoute,
  ApiEnv
> = async (c) => {
  const { clientId, responsiblePersonId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  await refuseLegalRepresentative(db, clientId, body);
  const workplace = await refuseWorkplaceOfAnotherClient(db, clientId, body.workplaceId);
  if (workplace && !workplace.office_has_activity) {
    // A tie made before the office was answered "no" is kept, so editing the person's other
    // fields is not refused; the SU set reads it as a tie to no workplace (ADR 041).
    const current = await db
      .from('client_responsible_persons')
      .select('workplace_id')
      .eq('id', responsiblePersonId)
      .eq('client_id', clientId)
      .is('archived_at', null)
      .maybeSingle();
    if (current.error) throw fromDatabaseError(current.error, 'find responsible person');
    if (!current.data) throw noSuchResponsiblePerson();
    if (current.data.workplace_id !== workplace.id) throw officeWithoutActivity();
  }
  const { data, error } = await db
    .from('client_responsible_persons')
    .update({
      employee_id: body.employeeId ?? null,
      workplace_id: body.workplaceId ?? null,
      full_name: body.fullName,
      job_title: body.jobTitle,
      roles: body.roles,
    })
    .eq('id', responsiblePersonId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .select(responsiblePersonColumns)
    .maybeSingle();
  if (error) throw responsiblePersonError(error, 'update responsible person');
  if (!data) throw noSuchResponsiblePerson();
  return c.json({ responsiblePerson: toResponsiblePerson(data) }, 200);
};

export const archiveResponsiblePerson: RouteHandler<
  typeof archiveResponsiblePersonRoute,
  ApiEnv
> = async (c) => {
  const { clientId, responsiblePersonId } = c.req.valid('param');
  const { data, error } = await createDataClient(c)
    .from('client_responsible_persons')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', responsiblePersonId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .select('id')
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'archive responsible person');
  if (!data) throw noSuchResponsiblePerson();
  return c.body(null, 204);
};
