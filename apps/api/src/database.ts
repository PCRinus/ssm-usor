import type {
  BloodGroup,
  ClientDocumentJobAction,
  ClientDocumentJobItemReason,
  ClientFileType,
  CountyCode,
  DocumentSet,
  DutiesAcknowledgementState,
  DutiesAcknowledgementStatus,
  ImportFileType,
  LegalActStatus,
  LegalChangeOutcome,
  LegalChangeResolution,
  LegalCheckRunStatus,
  LightingKind,
  OrganizationExportKind,
  ParticipantChannel,
  PortalAccessState,
  PortalLanguage,
  RadarSignalKind,
  RegenerationItemStatus,
  RhFactor,
  SanitaryFacility,
  SignatureListItem,
  SigningAgreementParty,
  SigningAgreementState,
  StatementSigningParty,
  TemplateVersionKind,
  TrainingSignatureState,
  TrainingStatus,
} from '@ssm-usor/contracts';

import type { Database as GeneratedDatabase } from './database.types';

export type { Json } from './database.types';

type Generated = GeneratedDatabase['public'];

// The generator types a text column as `string` even when a check constraint, a domain or the
// view's own definition allows only some values. List only what the database itself enforces,
// and change it together with the constraint.
type TableColumns = {
  client_document_job_items: {
    reason: ClientDocumentJobItemReason;
    status: RegenerationItemStatus;
  };
  client_document_jobs: { action: ClientDocumentJobAction; document_set: DocumentSet };
  client_files: { mime_type: ClientFileType };
  client_participants: { language: PortalLanguage };
  client_workplaces: {
    county_code: CountyCode;
    lighting_kind: LightingKind;
    sanitary_facilities: SanitaryFacility[];
  };
  clients: { county_code: CountyCode };
  document_template_versions: { kind: TemplateVersionKind };
  employee_duty_acknowledgements: { state: DutiesAcknowledgementState };
  employee_signing_agreements: { state: SigningAgreementState };
  employees: { blood_group: BloodGroup; rh_factor: RhFactor };
  import_files: { mime_type: ImportFileType };
  legal_acts: { portal_status: LegalActStatus };
  legal_changes: { outcome: LegalChangeOutcome; resolution: LegalChangeResolution };
  legal_check_runs: { status: LegalCheckRunStatus };
  organization_exports: { kinds: OrganizationExportKind[] };
  organizations: { county_code: CountyCode };
  participant_invitations: { channel: ParticipantChannel };
  radar_settings: { county_codes: CountyCode[]; disabled_kinds: RadarSignalKind[] };
  regeneration_job_items: { status: RegenerationItemStatus };
  signing_session_items: {
    agreement_party: SigningAgreementParty;
    statement_party: StatementSigningParty;
  };
  signing_sessions: { channel: ParticipantChannel };
  work_accident_cases: { outside_county_code: CountyCode };
  work_accident_statements: { notified_channel: ParticipantChannel };
};

type ViewColumns = {
  client_list: { county_code: CountyCode };
  client_workplace_list: {
    county_code: CountyCode;
    lighting_kind: LightingKind;
    sanitary_facilities: SanitaryFacility[];
  };
  documents_behind: { newest_kind: TemplateVersionKind };
  employee_duty_acknowledgement_states: { state: DutiesAcknowledgementStatus };
  employee_list: {
    duties_acknowledgement_state: DutiesAcknowledgementStatus;
    portal_channel: ParticipantChannel;
    portal_language: PortalLanguage;
    portal_state: PortalAccessState;
  };
  employee_training_status: {
    ssm_interval_source: NonNullable<TrainingStatus['intervalSource']>;
    su_interval_source: NonNullable<TrainingStatus['intervalSource']>;
  };
  lead_list: { county_code: CountyCode };
  signature_list: {
    kind: SignatureListItem['kind'];
    slots: Generated['Enums']['signer_slot'][];
  };
  training_list: { signature_state: TrainingSignatureState };
};

type CreditPeriodArgument =
  'p_allowance' | 'p_previous_allowance' | 'p_previous_end' | 'p_previous_start';

// The generator never types an argument as nullable, though these functions read null as a value of
// its own. Leaving out an argument without a default makes PostgREST look for another function.
type NullableArguments = {
  charge_credits: CreditPeriodArgument | 'p_import_file_id' | 'p_import_id' | 'p_page';
  charge_statement_id_read: CreditPeriodArgument;
  claim_sms_send: 'p_allowance' | 'p_extra_cents';
  create_participant_invitation: 'p_employee_id' | 'p_full_name';
  credit_balance: CreditPeriodArgument;
  grant_credits: Exclude<CreditPeriodArgument, 'p_allowance'>;
  issue_client_document_revision: 'p_expected_edited_at' | 'p_expected_generation_id';
  record_client_document_job_item: 'p_detail' | 'p_reason';
  record_import_usage: 'p_import_file_id';
  record_regeneration_item: 'p_detail';
  save_work_accident: 'p_case_id' | 'p_expected_updated_at';
  save_work_accident_step: 'p_completed_at' | 'p_extended_due_on' | 'p_note' | 'p_victim_id';
};

type Narrowed<Row, Columns> = {
  [Name in keyof Row]: Name extends keyof Columns
    ? Columns[Name] | Extract<Row[Name], null | undefined>
    : Row[Name];
};

type NarrowedRelations<Relations, Columns> = {
  [Name in keyof Relations]: Name extends keyof Columns
    ? {
        [Shape in keyof Relations[Name]]: Shape extends 'Row' | 'Insert' | 'Update'
          ? Narrowed<Relations[Name][Shape], Columns[Name]>
          : Relations[Name][Shape];
      }
    : Relations[Name];
};

type Functions = {
  [Name in keyof Generated['Functions']]: Name extends keyof NullableArguments
    ? {
        Args: {
          [Argument in keyof Generated['Functions'][Name]['Args']]:
            | Generated['Functions'][Name]['Args'][Argument]
            | (Argument extends NullableArguments[Name] ? null : never);
        };
        Returns: Generated['Functions'][Name]['Returns'];
      }
    : Generated['Functions'][Name];
};

export type Database = Omit<GeneratedDatabase, 'public'> & {
  public: Omit<Generated, 'Tables' | 'Views' | 'Functions'> & {
    Tables: NarrowedRelations<Generated['Tables'], TableColumns>;
    Views: NarrowedRelations<Generated['Views'], ViewColumns>;
    Functions: Functions;
  };
};

export type Tables<Name extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][Name]['Row'];
