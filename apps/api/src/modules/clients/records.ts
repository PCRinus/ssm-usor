import {
  type Client,
  clientConflictReasons,
  type ClientListItem,
  type CreateClientRequest,
  normalizeCui,
  type ServiceContractState,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database } from '../../database';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';

type ClientRow = Database['public']['Tables']['clients']['Row'];

export const clientColumns =
  'id, legal_name, cui, vat_payer, caen_code, trade_register_number, county_code, locality, address_line, legal_representative_name, declared_employee_count, current_employee_count, stage, contact_name, contact_email, contact_phone, promoted_at, created_at, updated_at, archived_at';

// The documentation fields of ADR 005 get their own routes.
export type SelectedClientRow = Pick<
  ClientRow,
  | 'id'
  | 'legal_name'
  | 'cui'
  | 'vat_payer'
  | 'caen_code'
  | 'trade_register_number'
  | 'county_code'
  | 'locality'
  | 'address_line'
  | 'legal_representative_name'
  | 'declared_employee_count'
  | 'stage'
  | 'contact_name'
  | 'contact_email'
  | 'contact_phone'
  | 'promoted_at'
  | 'created_at'
  | 'updated_at'
  | 'archived_at'
  | 'current_employee_count'
>;

export const workColumns =
  'client_since, documentation_issued_count, documentation_total_count, documentation_state, documentation_last_generated_at, fire_safety_issued_count, fire_safety_total_count, fire_safety_state, fire_safety_last_generated_at, training_employee_count, training_untrained_count, training_overdue_count, training_due_count, training_attention_count, next_training_due_on';

// The generated types make every column of a view nullable.
export type WorkRow = Pick<
  Database['public']['Views']['client_list']['Row'],
  | 'client_since'
  | 'documentation_issued_count'
  | 'documentation_total_count'
  | 'documentation_state'
  | 'documentation_last_generated_at'
  | 'fire_safety_issued_count'
  | 'fire_safety_total_count'
  | 'fire_safety_state'
  | 'fire_safety_last_generated_at'
  | 'training_employee_count'
  | 'training_untrained_count'
  | 'training_overdue_count'
  | 'training_due_count'
  | 'training_attention_count'
  | 'next_training_due_on'
>;

export function toClientWork(row: Partial<WorkRow>) {
  return {
    documentation: {
      state: row.documentation_state ?? 'none',
      issuedCount: row.documentation_issued_count ?? 0,
      totalCount: row.documentation_total_count ?? 0,
      lastGeneratedAt: row.documentation_last_generated_at ?? null,
    },
    fireSafetyDocumentation: {
      state: row.fire_safety_state ?? 'none',
      issuedCount: row.fire_safety_issued_count ?? 0,
      totalCount: row.fire_safety_total_count ?? 0,
      lastGeneratedAt: row.fire_safety_last_generated_at ?? null,
    },
    training: {
      employeeCount: row.training_employee_count ?? 0,
      untrainedCount: row.training_untrained_count ?? 0,
      overdueCount: row.training_overdue_count ?? 0,
      dueCount: row.training_due_count ?? 0,
      attentionCount: row.training_attention_count ?? 0,
      nextDueOn: row.next_training_due_on ?? null,
    },
  } satisfies Pick<ClientListItem, 'documentation' | 'fireSafetyDocumentation' | 'training'>;
}

type ContractState = { service_contract_state?: ServiceContractState };

export function toClient(row: SelectedClientRow & ContractState): Client {
  return {
    id: row.id,
    legalName: row.legal_name,
    cui: row.cui,
    vatPayer: row.vat_payer,
    caenCode: row.caen_code,
    tradeRegisterNumber: row.trade_register_number,
    countyCode: row.county_code,
    locality: row.locality,
    addressLine: row.address_line,
    legalRepresentativeName: row.legal_representative_name,
    declaredEmployeeCount: row.declared_employee_count,
    // A computed field, so the generated types cannot tell it is never null.
    currentEmployeeCount: row.current_employee_count ?? 0,
    stage: row.stage,
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    promotedAt: row.promoted_at,
    serviceContractState: row.service_contract_state ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}
// The policies hide leads from a specialist, which would read as an empty list or a missing
// row; this says why instead.
export function requireOwnerForLeads(role: string) {
  if (role !== 'owner') {
    throw new ApiError('forbidden', 'Only an owner of the organization works with leads.');
  }
}
// An archived client keeps its CUI, and the caller cannot see it in the list they came from.
// Neither can a specialist see the lead that holds one: for them the holder is not there.
export async function cuiConflict(db: DataClient, cui: string) {
  const holder = await db.from('clients').select('archived_at, stage').eq('cui', cui).maybeSingle();
  if (holder.error) return fromDatabaseError(holder.error, 'find client by cui');
  if (!holder.data || (holder.data.stage === 'lead' && !holder.data.archived_at)) {
    return ApiError.conflict(
      clientConflictReasons.cuiTakenByLead,
      'A lead of your organization has this CUI.'
    );
  }
  return holder.data.archived_at
    ? ApiError.conflict(
        clientConflictReasons.cuiTakenByArchived,
        'An archived client of your organization has this CUI.'
      )
    : ApiError.conflict(
        clientConflictReasons.cuiTaken,
        'A client with this CUI already exists in your organization.'
      );
}
// Radar's offers (ADR 049) are created here too, so that a lead from Radar is any other lead.
export async function insertClient(c: Context<ApiEnv>, body: CreateClientRequest) {
  const membership = c.get('membership');
  if (body.stage === 'lead') requireOwnerForLeads(membership.role);
  // Validation guarantees a well-formed CUI; the prefix marks VAT registration.
  const { cui, vatPrefix } = normalizeCui(body.cui)!;
  const db = createDataClient(c);
  if (body.stage === 'client' && body.registeredOfficeHasActivity === true) {
    // ADR 041 forbids an inactive registered office without another active workplace, so only an
    // explicit "yes" creates the client and its active office workplace atomically.
    const { data, error } = await db
      .rpc('create_client_with_registered_office', {
        p_legal_name: body.legalName,
        p_cui: cui,
        p_vat_payer: body.vatPayer || vatPrefix,
        p_caen_code: body.caenCode ?? undefined,
        p_trade_register_number: body.tradeRegisterNumber ?? undefined,
        p_county_code: body.countyCode ?? undefined,
        p_locality: body.locality ?? undefined,
        p_address_line: body.addressLine ?? undefined,
        p_legal_representative_name: body.legalRepresentativeName ?? undefined,
        p_legal_representative_role: body.legalRepresentativeRole ?? undefined,
        p_declared_employee_count: body.declaredEmployeeCount ?? undefined,
        p_contact_name: body.contactName ?? undefined,
        p_contact_email: body.contactEmail ?? undefined,
        p_contact_phone: body.contactPhone ?? undefined,
      })
      .single();
    if (error) {
      throw error.code === '23505'
        ? await cuiConflict(db, cui)
        : fromDatabaseError(error, 'create client');
    }
    return toClient({ ...data, county_code: body.countyCode ?? null, current_employee_count: 0 });
  }
  const { data, error } = await db
    .from('clients')
    .insert({
      organization_id: membership.organizationId,
      legal_name: body.legalName,
      cui,
      vat_payer: body.vatPayer || vatPrefix,
      caen_code: body.caenCode ?? null,
      trade_register_number: body.tradeRegisterNumber ?? null,
      county_code: body.countyCode ?? null,
      locality: body.locality ?? null,
      address_line: body.addressLine ?? null,
      legal_representative_name: body.legalRepresentativeName ?? null,
      legal_representative_role: body.legalRepresentativeRole ?? null,
      declared_employee_count: body.declaredEmployeeCount ?? null,
      contact_name: body.contactName ?? null,
      contact_email: body.contactEmail ?? null,
      contact_phone: body.contactPhone ?? null,
      stage: body.stage,
      created_by: c.get('user').id,
    })
    .select(clientColumns)
    .single();
  if (error) {
    throw error.code === '23505'
      ? await cuiConflict(db, cui)
      : fromDatabaseError(error, 'create client');
  }
  return toClient(data);
}
