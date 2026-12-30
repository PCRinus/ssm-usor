export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      agreement_signatures: {
        Row: {
          address: string;
          certificate_serial: string;
          channel: string;
          client_id: string;
          client_ip: unknown;
          code_sent_at: string;
          code_verified_at: string;
          created_at: string;
          digest_after: string;
          digest_before: string;
          employee_id: string;
          id: string;
          organization_id: string;
          party: string;
          signed_at: string;
          signer_account_id: string;
          signer_name: string;
          signing_session_id: string;
          storage_path: string;
          text_version: number;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          certificate_serial: string;
          channel: string;
          client_id: string;
          client_ip?: unknown;
          code_sent_at: string;
          code_verified_at: string;
          created_at?: string;
          digest_after: string;
          digest_before: string;
          employee_id: string;
          id?: string;
          organization_id: string;
          party: string;
          signed_at?: string;
          signer_account_id: string;
          signer_name: string;
          signing_session_id: string;
          storage_path: string;
          text_version?: number;
          user_agent?: string | null;
        };
        Update: {
          address?: string;
          certificate_serial?: string;
          channel?: string;
          client_id?: string;
          client_ip?: unknown;
          code_sent_at?: string;
          code_verified_at?: string;
          created_at?: string;
          digest_after?: string;
          digest_before?: string;
          employee_id?: string;
          id?: string;
          organization_id?: string;
          party?: string;
          signed_at?: string;
          signer_account_id?: string;
          signer_name?: string;
          signing_session_id?: string;
          storage_path?: string;
          text_version?: number;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'agreement_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'agreement_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'agreement_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'agreement_signatures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employee_signing_agreements';
            referencedColumns: ['employee_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'agreement_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'agreement_signatures_signing_session_id_fkey';
            columns: ['signing_session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_reading_runs: {
        Row: {
          cost_usd: number;
          created_at: string;
          fallback_alerted_day: string | null;
          fallback_from: string | null;
          fallback_reason: string | null;
          http_status: number | null;
          id: string;
          kind: string;
          model: string | null;
          organization_id: string | null;
          outcome: string;
          reading_key: string | null;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          cost_usd?: number;
          created_at?: string;
          fallback_alerted_day?: string | null;
          fallback_from?: string | null;
          fallback_reason?: string | null;
          http_status?: number | null;
          id?: string;
          kind: string;
          model?: string | null;
          organization_id?: string | null;
          outcome: string;
          reading_key?: string | null;
          reason?: string | null;
        };
        Update: {
          cost_usd?: number;
          created_at?: string;
          fallback_alerted_day?: string | null;
          fallback_from?: string | null;
          fallback_reason?: string | null;
          http_status?: number | null;
          id?: string;
          kind?: string;
          model?: string | null;
          organization_id?: string | null;
          outcome?: string;
          reading_key?: string | null;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_reading_runs_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'ai_reading_runs_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      analytics_choices: {
        Row: {
          account_id: string;
          application: Database['public']['Enums']['analytics_application'];
          chosen_at: string;
          granted: boolean;
          id: number;
          notice_version: string;
          purpose: Database['public']['Enums']['analytics_purpose'];
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          application: Database['public']['Enums']['analytics_application'];
          chosen_at?: string;
          granted: boolean;
          id?: never;
          notice_version: string;
          purpose: Database['public']['Enums']['analytics_purpose'];
        };
        Update: {
          account_id?: string;
          application?: Database['public']['Enums']['analytics_application'];
          chosen_at?: string;
          granted?: boolean;
          id?: never;
          notice_version?: string;
          purpose?: Database['public']['Enums']['analytics_purpose'];
        };
        Relationships: [];
      };
      auth_limit_hours: {
        Row: {
          alerted: boolean;
          events: number;
          hour: string;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          alerted?: boolean;
          events?: number;
          hour: string;
          kind: string;
        };
        Update: {
          alerted?: boolean;
          events?: number;
          hour?: string;
          kind?: string;
        };
        Relationships: [];
      };
      billing_invoices: {
        Row: {
          amount_cents: number;
          created_at: string;
          currency: string;
          issued_at: string | null;
          kind: Database['public']['Enums']['billing_document_kind'];
          oblio_link: string | null;
          oblio_number: string | null;
          oblio_series: string | null;
          organization_id: string;
          pdf_path: string | null;
          storno_of: string | null;
          stripe_account: string;
          stripe_invoice_id: string;
          subtotal_cents: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          currency: string;
          issued_at?: string | null;
          kind: Database['public']['Enums']['billing_document_kind'];
          oblio_link?: string | null;
          oblio_number?: string | null;
          oblio_series?: string | null;
          organization_id: string;
          pdf_path?: string | null;
          storno_of?: string | null;
          stripe_account: string;
          stripe_invoice_id: string;
          subtotal_cents?: number | null;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          currency?: string;
          issued_at?: string | null;
          kind?: Database['public']['Enums']['billing_document_kind'];
          oblio_link?: string | null;
          oblio_number?: string | null;
          oblio_series?: string | null;
          organization_id?: string;
          pdf_path?: string | null;
          storno_of?: string | null;
          stripe_account?: string;
          stripe_invoice_id?: string;
          subtotal_cents?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'billing_invoices_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'billing_invoices_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'billing_invoices_storno_of_fkey';
            columns: ['storno_of'];
            isOneToOne: false;
            referencedRelation: 'billing_invoices';
            referencedColumns: ['stripe_invoice_id'];
          },
        ];
      };
      client_document_job_items: {
        Row: {
          attempt_count: number;
          detail: string | null;
          document_id: string;
          expected_edited_at: string | null;
          expected_generation_id: string | null;
          expected_revision_id: string | null;
          job_id: string;
          missing: string[] | null;
          position: number;
          reason: string | null;
          status: string;
          title: string;
          type_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempt_count?: number;
          detail?: string | null;
          document_id: string;
          expected_edited_at?: string | null;
          expected_generation_id?: string | null;
          expected_revision_id?: string | null;
          job_id: string;
          missing?: string[] | null;
          position: number;
          reason?: string | null;
          status?: string;
          title: string;
          type_key: string;
          updated_at?: string;
        };
        Update: {
          attempt_count?: number;
          detail?: string | null;
          document_id?: string;
          expected_edited_at?: string | null;
          expected_generation_id?: string | null;
          expected_revision_id?: string | null;
          job_id?: string;
          missing?: string[] | null;
          position?: number;
          reason?: string | null;
          status?: string;
          title?: string;
          type_key?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'client_document_job_items_document_id_fkey';
            columns: ['document_id'];
            isOneToOne: false;
            referencedRelation: 'client_documents';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_document_job_items_document_id_fkey';
            columns: ['document_id'];
            isOneToOne: false;
            referencedRelation: 'documents_behind';
            referencedColumns: ['document_id'];
          },
          {
            foreignKeyName: 'client_document_job_items_document_id_fkey';
            columns: ['document_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['document_id'];
          },
          {
            foreignKeyName: 'client_document_job_items_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'client_document_jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      client_document_jobs: {
        Row: {
          action: string;
          client_id: string;
          created_by: string | null;
          document_set: string;
          done_count: number;
          failed_count: number;
          finished_at: string | null;
          id: string;
          lease_holder: string | null;
          lease_until: string | null;
          organization_id: string;
          requested_at: string;
          requested_by: string | null;
          section_id: string | null;
          skipped_count: number;
          total_count: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          client_id: string;
          created_by?: string | null;
          document_set: string;
          done_count?: number;
          failed_count?: number;
          finished_at?: string | null;
          id?: string;
          lease_holder?: string | null;
          lease_until?: string | null;
          organization_id: string;
          requested_at?: string;
          requested_by?: string | null;
          section_id?: string | null;
          skipped_count?: number;
          total_count: number;
        };
        Update: {
          action?: string;
          client_id?: string;
          created_by?: string | null;
          document_set?: string;
          done_count?: number;
          failed_count?: number;
          finished_at?: string | null;
          id?: string;
          lease_holder?: string | null;
          lease_until?: string | null;
          organization_id?: string;
          requested_at?: string;
          requested_by?: string | null;
          section_id?: string | null;
          skipped_count?: number;
          total_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'client_document_jobs_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_document_jobs_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_document_jobs_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_document_jobs_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_document_jobs_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_document_jobs_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      client_documents: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          decision_number: number | null;
          document_group: Database['public']['Enums']['document_group'];
          id: string;
          organization_id: string;
          owners_only: boolean;
          period: number | null;
          title: string;
          type_key: string;
          work_accident_case_id: string | null;
          work_accident_statement_id: string | null;
          work_accident_victim_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          decision_number?: number | null;
          document_group?: Database['public']['Enums']['document_group'];
          id?: string;
          organization_id: string;
          owners_only?: boolean;
          period?: number | null;
          title: string;
          type_key: string;
          work_accident_case_id?: string | null;
          work_accident_statement_id?: string | null;
          work_accident_victim_id?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          decision_number?: number | null;
          document_group?: Database['public']['Enums']['document_group'];
          id?: string;
          organization_id?: string;
          owners_only?: boolean;
          period?: number | null;
          title?: string;
          type_key?: string;
          work_accident_case_id?: string | null;
          work_accident_statement_id?: string | null;
          work_accident_victim_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_documents_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_documents_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_documents_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_work_accident_case';
            columns: ['work_accident_case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_documents_work_accident_statement';
            columns: ['work_accident_statement_id', 'work_accident_case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_statements';
            referencedColumns: ['id', 'case_id'];
          },
          {
            foreignKeyName: 'client_documents_work_accident_victim';
            columns: ['work_accident_victim_id', 'work_accident_case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_victims';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      client_evacuation_plans: {
        Row: {
          client_id: string;
          created_at: string;
          id: string;
          level_title: string;
          organization_id: string;
          paper_format: string;
          pdf_path: string;
          posting_points: number;
          scene: NonNullable<Json>;
          updated_at: string;
          version: number;
          workplace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          id: string;
          level_title?: never;
          organization_id: string;
          paper_format?: never;
          pdf_path: string;
          posting_points?: never;
          scene: NonNullable<Json>;
          updated_at?: string;
          version?: number;
          workplace_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          id?: string;
          level_title?: never;
          organization_id?: string;
          paper_format?: never;
          pdf_path?: string;
          posting_points?: never;
          scene?: NonNullable<Json>;
          updated_at?: string;
          version?: number;
          workplace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'evacuation_plan_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'evacuation_plan_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'evacuation_plan_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'evacuation_plan_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      client_files: {
        Row: {
          client_id: string;
          created_at: string;
          employee_id: string | null;
          id: string;
          import_file_id: string | null;
          import_id: string | null;
          import_page: number | null;
          import_path: string | null;
          mime_type: string;
          name: string;
          note: string | null;
          organization_id: string;
          original_file_name: string;
          owners_only: boolean;
          sha256: string;
          size_bytes: number;
          storage_path: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          employee_id?: string | null;
          id?: string;
          import_file_id?: string | null;
          import_id?: string | null;
          import_page?: number | null;
          import_path?: string | null;
          mime_type: string;
          name: string;
          note?: string | null;
          organization_id: string;
          original_file_name: string;
          owners_only?: boolean;
          sha256: string;
          size_bytes: number;
          storage_path?: never;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          employee_id?: string | null;
          id?: string;
          import_file_id?: string | null;
          import_id?: string | null;
          import_page?: number | null;
          import_path?: string | null;
          mime_type?: string;
          name?: string;
          note?: string | null;
          organization_id?: string;
          original_file_name?: string;
          owners_only?: boolean;
          sha256?: string;
          size_bytes?: number;
          storage_path?: never;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'client_files_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_files_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_files_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_files_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_files_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_files_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_files_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_files_import_file_id_fkey';
            columns: ['import_file_id', 'import_id'];
            isOneToOne: false;
            referencedRelation: 'import_files';
            referencedColumns: ['id', 'import_id'];
          },
          {
            foreignKeyName: 'client_files_import_in_organization';
            columns: ['import_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'imports';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_files_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_files_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      client_fire_safety: {
        Row: {
          administrative_training_interval_months: number | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          has_third_parties: boolean;
          organization_id: string;
          periodic_training_hours: number | null;
          smoking_place: string | null;
          smoking_policy: Database['public']['Enums']['fire_smoking_policy'] | null;
          substances_state: Database['public']['Enums']['fire_substances_state'];
          training_day_from: number | null;
          training_day_to: number | null;
          training_first_month: number | null;
          updated_at: string;
          waste_collectors: string | null;
          waste_contractor: string | null;
          waste_kinds: string[];
          worker_training_interval_months: number | null;
        };
        ComputedFields: never;
        Insert: {
          administrative_training_interval_months?: number | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          has_third_parties?: boolean;
          organization_id: string;
          periodic_training_hours?: number | null;
          smoking_place?: string | null;
          smoking_policy?: Database['public']['Enums']['fire_smoking_policy'] | null;
          substances_state?: Database['public']['Enums']['fire_substances_state'];
          training_day_from?: number | null;
          training_day_to?: number | null;
          training_first_month?: number | null;
          updated_at?: string;
          waste_collectors?: string | null;
          waste_contractor?: string | null;
          waste_kinds?: string[];
          worker_training_interval_months?: number | null;
        };
        Update: {
          administrative_training_interval_months?: number | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          has_third_parties?: boolean;
          organization_id?: string;
          periodic_training_hours?: number | null;
          smoking_place?: string | null;
          smoking_policy?: Database['public']['Enums']['fire_smoking_policy'] | null;
          substances_state?: Database['public']['Enums']['fire_substances_state'];
          training_day_from?: number | null;
          training_day_to?: number | null;
          training_first_month?: number | null;
          updated_at?: string;
          waste_collectors?: string | null;
          waste_contractor?: string | null;
          waste_kinds?: string[];
          worker_training_interval_months?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'client_fire_safety_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_fire_safety_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_fire_safety_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_fire_safety_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      client_owner_notes: {
        Row: {
          body: string;
          client_id: string;
          created_at: string;
          organization_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          client_id: string;
          created_at?: string;
          organization_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          body?: string;
          client_id?: string;
          created_at?: string;
          organization_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'client_owner_notes_client_fkey';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_owner_notes_client_fkey';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_owner_notes_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_owner_notes_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      client_participants: {
        Row: {
          client_id: string;
          created_at: string;
          employee_id: string | null;
          full_name: string | null;
          id: string;
          kind: Database['public']['Enums']['participant_kind'];
          language: string | null;
          notice_shown_at: string | null;
          notice_version: string | null;
          organization_id: string;
          revoked_at: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          employee_id?: string | null;
          full_name?: string | null;
          id?: string;
          kind: Database['public']['Enums']['participant_kind'];
          language?: string | null;
          notice_shown_at?: string | null;
          notice_version?: string | null;
          organization_id: string;
          revoked_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          employee_id?: string | null;
          full_name?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['participant_kind'];
          language?: string | null;
          notice_shown_at?: string | null;
          notice_version?: string | null;
          organization_id?: string;
          revoked_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'client_participants_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_participants_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_participants_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_participants_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_participants_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_participants_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_participants_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_participants_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_participants_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_participants_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_participants_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_participants_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_participants_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      client_responsible_persons: {
        Row: {
          archived_at: string | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          employee_id: string | null;
          full_name: string;
          id: string;
          job_title: string;
          organization_id: string;
          roles: Database['public']['Enums']['responsible_person_role'][];
          updated_at: string;
          workplace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string | null;
          full_name: string;
          id?: string;
          job_title: string;
          organization_id: string;
          roles: Database['public']['Enums']['responsible_person_role'][];
          updated_at?: string;
          workplace_id?: string | null;
        };
        Update: {
          archived_at?: string | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string | null;
          full_name?: string;
          id?: string;
          job_title?: string;
          organization_id?: string;
          roles?: Database['public']['Enums']['responsible_person_role'][];
          updated_at?: string;
          workplace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'client_responsible_persons_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'client_responsible_persons_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      client_workplaces: {
        Row: {
          activity: string | null;
          address_line: string | null;
          archived_at: string | null;
          assembly_point: string | null;
          client_id: string;
          combustible_materials: string | null;
          county_code: string | null;
          created_at: string;
          created_by: string | null;
          extinguisher_norm: Database['public']['Enums']['fire_extinguisher_norm'] | null;
          fire_risk_equipment: string | null;
          floor_area_m2: number | null;
          id: string;
          ignition_sources: string | null;
          is_registered_office: boolean;
          kind: Database['public']['Enums']['workplace_kind'];
          lighting_kind: string | null;
          locality: string | null;
          name: string;
          office_has_activity: boolean;
          organization_id: string;
          other_sanitary_facilities: string | null;
          room_height_m: number | null;
          room_length_m: number | null;
          room_size_varies: boolean | null;
          room_width_m: number | null;
          sanitary_facilities: string[] | null;
          specific_measures: string | null;
          sufficient_lighting: boolean | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          activity?: string | null;
          address_line?: string | null;
          archived_at?: string | null;
          assembly_point?: string | null;
          client_id: string;
          combustible_materials?: string | null;
          county_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          extinguisher_norm?: Database['public']['Enums']['fire_extinguisher_norm'] | null;
          fire_risk_equipment?: string | null;
          floor_area_m2?: number | null;
          id?: string;
          ignition_sources?: string | null;
          is_registered_office?: boolean;
          kind?: Database['public']['Enums']['workplace_kind'];
          lighting_kind?: string | null;
          locality?: string | null;
          name: string;
          office_has_activity?: boolean;
          organization_id: string;
          other_sanitary_facilities?: string | null;
          room_height_m?: number | null;
          room_length_m?: number | null;
          room_size_varies?: boolean | null;
          room_width_m?: number | null;
          sanitary_facilities?: string[] | null;
          specific_measures?: string | null;
          sufficient_lighting?: boolean | null;
          updated_at?: string;
        };
        Update: {
          activity?: string | null;
          address_line?: string | null;
          archived_at?: string | null;
          assembly_point?: string | null;
          client_id?: string;
          combustible_materials?: string | null;
          county_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          extinguisher_norm?: Database['public']['Enums']['fire_extinguisher_norm'] | null;
          fire_risk_equipment?: string | null;
          floor_area_m2?: number | null;
          id?: string;
          ignition_sources?: string | null;
          is_registered_office?: boolean;
          kind?: Database['public']['Enums']['workplace_kind'];
          lighting_kind?: string | null;
          locality?: string | null;
          name?: string;
          office_has_activity?: boolean;
          organization_id?: string;
          other_sanitary_facilities?: string | null;
          room_height_m?: number | null;
          room_length_m?: number | null;
          room_size_varies?: boolean | null;
          room_width_m?: number | null;
          sanitary_facilities?: string[] | null;
          specific_measures?: string | null;
          sufficient_lighting?: boolean | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_workplaces_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_workplaces_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      clients: {
        Row: {
          address_line: string | null;
          administrative_training_interval_months: number | null;
          administrative_training_not_applicable: boolean;
          archived_at: string | null;
          caen_code: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          county_code: string | null;
          created_at: string;
          created_by: string | null;
          cui: string;
          declared_employee_count: number | null;
          id: string;
          legal_name: string;
          legal_representative_employee_id: string | null;
          legal_representative_name: string | null;
          legal_representative_role: string | null;
          locality: string | null;
          organization_id: string;
          periodic_training_minutes: number | null;
          promoted_at: string | null;
          promoted_by: string | null;
          risk_zones_state: Database['public']['Enums']['risk_zones_state'];
          sensitive_groups_state: Database['public']['Enums']['sensitive_groups_state'];
          stage: Database['public']['Enums']['client_stage'];
          trade_register_number: string | null;
          training_day_from: number | null;
          training_day_to: number | null;
          training_first_month: number | null;
          updated_at: string;
          vat_payer: boolean;
          worker_training_interval_months: number | null;
          worker_training_not_applicable: boolean;
          client_search_name: string | null;
          client_search_text: string | null;
          current_employee_count: number | null;
        };
        ComputedFields: 'client_search_name' | 'client_search_text' | 'current_employee_count';
        Insert: {
          address_line?: string | null;
          administrative_training_interval_months?: number | null;
          administrative_training_not_applicable?: boolean;
          archived_at?: string | null;
          caen_code?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          county_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          cui: string;
          declared_employee_count?: number | null;
          id?: string;
          legal_name: string;
          legal_representative_employee_id?: string | null;
          legal_representative_name?: string | null;
          legal_representative_role?: string | null;
          locality?: string | null;
          organization_id: string;
          periodic_training_minutes?: number | null;
          promoted_at?: string | null;
          promoted_by?: string | null;
          risk_zones_state?: Database['public']['Enums']['risk_zones_state'];
          sensitive_groups_state?: Database['public']['Enums']['sensitive_groups_state'];
          stage?: Database['public']['Enums']['client_stage'];
          trade_register_number?: string | null;
          training_day_from?: number | null;
          training_day_to?: number | null;
          training_first_month?: number | null;
          updated_at?: string;
          vat_payer?: boolean;
          worker_training_interval_months?: number | null;
          worker_training_not_applicable?: boolean;
        };
        Update: {
          address_line?: string | null;
          administrative_training_interval_months?: number | null;
          administrative_training_not_applicable?: boolean;
          archived_at?: string | null;
          caen_code?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          county_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          cui?: string;
          declared_employee_count?: number | null;
          id?: string;
          legal_name?: string;
          legal_representative_employee_id?: string | null;
          legal_representative_name?: string | null;
          legal_representative_role?: string | null;
          locality?: string | null;
          organization_id?: string;
          periodic_training_minutes?: number | null;
          promoted_at?: string | null;
          promoted_by?: string | null;
          risk_zones_state?: Database['public']['Enums']['risk_zones_state'];
          sensitive_groups_state?: Database['public']['Enums']['sensitive_groups_state'];
          stage?: Database['public']['Enums']['client_stage'];
          trade_register_number?: string | null;
          training_day_from?: number | null;
          training_day_to?: number | null;
          training_first_month?: number | null;
          updated_at?: string;
          vat_payer?: boolean;
          worker_training_interval_months?: number | null;
          worker_training_not_applicable?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'clients_legal_representative_employee_of_client';
            columns: ['legal_representative_employee_id', 'id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'clients_legal_representative_employee_of_client';
            columns: ['legal_representative_employee_id', 'id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'clients_legal_representative_employee_of_client';
            columns: ['legal_representative_employee_id', 'id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'clients_legal_representative_employee_of_client';
            columns: ['legal_representative_employee_id', 'id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'clients_legal_representative_employee_of_client';
            columns: ['legal_representative_employee_id', 'id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'clients_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'clients_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      credit_entries: {
        Row: {
          actor: string | null;
          created_at: string;
          credits: number;
          extra_credits: number;
          gift_credits: number;
          id: number;
          id_read_statement_id: string | null;
          import_file_id: string | null;
          import_id: string | null;
          import_part: Database['public']['Enums']['import_library_part'] | null;
          key: string | null;
          kind: Database['public']['Enums']['credit_entry_kind'];
          organization_id: string;
          page: number | null;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          created_at?: string;
          credits: number;
          extra_credits?: number;
          gift_credits?: number;
          id?: never;
          id_read_statement_id?: string | null;
          import_file_id?: string | null;
          import_id?: string | null;
          import_part?: Database['public']['Enums']['import_library_part'] | null;
          key?: string | null;
          kind: Database['public']['Enums']['credit_entry_kind'];
          organization_id: string;
          page?: number | null;
          reason?: string | null;
        };
        Update: {
          actor?: string | null;
          created_at?: string;
          credits?: number;
          extra_credits?: number;
          gift_credits?: number;
          id?: never;
          id_read_statement_id?: string | null;
          import_file_id?: string | null;
          import_id?: string | null;
          import_part?: Database['public']['Enums']['import_library_part'] | null;
          key?: string | null;
          kind?: Database['public']['Enums']['credit_entry_kind'];
          organization_id?: string;
          page?: number | null;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_entries_id_read_statement_id_fkey';
            columns: ['id_read_statement_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_statements';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'credit_entries_import_file_id_fkey';
            columns: ['import_file_id'];
            isOneToOne: false;
            referencedRelation: 'import_files';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'credit_entries_import_id_fkey';
            columns: ['import_id'];
            isOneToOne: false;
            referencedRelation: 'imports';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'credit_entries_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'credit_entries_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      credit_extra_blocks: {
        Row: {
          created_at: string;
          id: string;
          number: number;
          organization_id: string;
          period_end: string;
          period_start: string;
          reported_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          number: number;
          organization_id: string;
          period_end: string;
          period_start: string;
          reported_at?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          number?: number;
          organization_id?: string;
          period_end?: string;
          period_start?: string;
          reported_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_extra_blocks_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'credit_extra_blocks_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      credit_periods: {
        Row: {
          allowance: number;
          created_at: string;
          organization_id: string;
          period_end: string;
          period_start: string;
          shortfall: number;
        };
        ComputedFields: never;
        Insert: {
          allowance: number;
          created_at?: string;
          organization_id: string;
          period_end: string;
          period_start: string;
          shortfall?: number;
        };
        Update: {
          allowance?: number;
          created_at?: string;
          organization_id?: string;
          period_end?: string;
          period_start?: string;
          shortfall?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_periods_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'credit_periods_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      document_generations: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          document_group: Database['public']['Enums']['document_group'];
          first_decision_number: number | null;
          id: string;
          issue_date: string;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          document_group?: Database['public']['Enums']['document_group'];
          first_decision_number?: number | null;
          id?: string;
          issue_date: string;
          organization_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          document_group?: Database['public']['Enums']['document_group'];
          first_decision_number?: number | null;
          id?: string;
          issue_date?: string;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'document_generations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_generations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_generations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'document_generations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_generations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_generations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_generations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'document_generations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      document_revisions: {
        Row: {
          created_at: string;
          created_by: string | null;
          data_snapshot: Json | null;
          document_id: string;
          docx_path: string | null;
          docx_sha256: string | null;
          duty_fingerprints: Json | null;
          edited_at: string | null;
          edited_by: string | null;
          generation_id: string | null;
          id: string;
          issued_at: string | null;
          issued_by: string | null;
          organization_id: string;
          pdf_path: string | null;
          pdf_sha256: string | null;
          revision: number;
          status: Database['public']['Enums']['document_revision_status'];
          superseded_at: string | null;
          template_version_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          data_snapshot?: Json | null;
          document_id: string;
          docx_path?: string | null;
          docx_sha256?: string | null;
          duty_fingerprints?: Json | null;
          edited_at?: string | null;
          edited_by?: string | null;
          generation_id?: string | null;
          id?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          organization_id: string;
          pdf_path?: string | null;
          pdf_sha256?: string | null;
          revision: number;
          status?: Database['public']['Enums']['document_revision_status'];
          superseded_at?: string | null;
          template_version_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          data_snapshot?: Json | null;
          document_id?: string;
          docx_path?: string | null;
          docx_sha256?: string | null;
          duty_fingerprints?: Json | null;
          edited_at?: string | null;
          edited_by?: string | null;
          generation_id?: string | null;
          id?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          organization_id?: string;
          pdf_path?: string | null;
          pdf_sha256?: string | null;
          revision?: number;
          status?: Database['public']['Enums']['document_revision_status'];
          superseded_at?: string | null;
          template_version_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'document_revisions_document_in_organization';
            columns: ['document_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'client_documents';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_revisions_document_in_organization';
            columns: ['document_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'documents_behind';
            referencedColumns: ['document_id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_revisions_generation_in_organization';
            columns: ['generation_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'document_generations';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_revisions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'document_revisions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_revisions_template_version_id_fkey';
            columns: ['template_version_id'];
            isOneToOne: false;
            referencedRelation: 'document_template_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_revisions_template_version_id_fkey';
            columns: ['template_version_id'];
            isOneToOne: false;
            referencedRelation: 'documents_behind';
            referencedColumns: ['newest_version_id'];
          },
        ];
      };
      document_signed_copies: {
        Row: {
          confirmed_at: string | null;
          confirmed_by: string | null;
          document_id: string;
          organization_id: string;
          revision_id: string;
          sha256: string;
          source: string;
          storage_path: string;
          uploaded_at: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          document_id: string;
          organization_id: string;
          revision_id: string;
          sha256: string;
          source?: string;
          storage_path: string;
          uploaded_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          document_id?: string;
          organization_id?: string;
          revision_id?: string;
          sha256?: string;
          source?: string;
          storage_path?: string;
          uploaded_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'document_signed_copies_document_fkey';
            columns: ['document_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'client_documents';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_signed_copies_document_fkey';
            columns: ['document_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'documents_behind';
            referencedColumns: ['document_id', 'organization_id'];
          },
          {
            foreignKeyName: 'document_signed_copies_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'document_signed_copies_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_signed_copies_revision_id_fkey';
            columns: ['revision_id'];
            isOneToOne: true;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_signed_copies_revision_id_fkey';
            columns: ['revision_id'];
            isOneToOne: true;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['revision_id'];
          },
        ];
      };
      document_template_versions: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          note: string | null;
          resolves_legal_change_id: string | null;
          sha256: string;
          storage_path: string;
          template_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          note?: string | null;
          resolves_legal_change_id?: string | null;
          sha256: string;
          storage_path: string;
          template_id: string;
          version: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          resolves_legal_change_id?: string | null;
          sha256?: string;
          storage_path?: string;
          template_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'document_template_versions_resolves_legal_change_id_fkey';
            columns: ['resolves_legal_change_id'];
            isOneToOne: false;
            referencedRelation: 'legal_changes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_template_versions_template_id_fkey';
            columns: ['template_id'];
            isOneToOne: false;
            referencedRelation: 'document_templates';
            referencedColumns: ['id'];
          },
        ];
      };
      document_templates: {
        Row: {
          created_at: string;
          id: string;
          organization_id: string | null;
          title: string;
          type_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          organization_id?: string | null;
          title: string;
          type_key: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          organization_id?: string | null;
          title?: string;
          type_key?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'document_templates_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'document_templates_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_duty_acknowledgements: {
        Row: {
          annex_fingerprint: string;
          annex_number: number;
          client_file_id: string | null;
          client_id: string;
          employee_id: string;
          id: string;
          job_position_id: string;
          organization_id: string;
          position_name: string;
          recorded_at: string;
          recorded_by: string | null;
          revision_id: string;
          roles: NonNullable<Json>;
          signed_at: string;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          annex_fingerprint: string;
          annex_number: number;
          client_file_id?: string | null;
          client_id: string;
          employee_id: string;
          id?: string;
          job_position_id: string;
          organization_id: string;
          position_name: string;
          recorded_at?: string;
          recorded_by?: string | null;
          revision_id: string;
          roles?: NonNullable<Json>;
          signed_at: string;
          state?: string;
        };
        Update: {
          annex_fingerprint?: string;
          annex_number?: number;
          client_file_id?: string | null;
          client_id?: string;
          employee_id?: string;
          id?: string;
          job_position_id?: string;
          organization_id?: string;
          position_name?: string;
          recorded_at?: string;
          recorded_by?: string | null;
          revision_id?: string;
          roles?: NonNullable<Json>;
          signed_at?: string;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'employee_duty_acknowledgements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_revision_in_organization';
            columns: ['revision_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_duty_acknowledgements_scan_of_client';
            columns: ['client_file_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_files';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      employee_signing_agreement_renewals: {
        Row: {
          client_id: string;
          created_at: string;
          employee_id: string;
          employee_signed_at: string;
          organization_id: string;
          storage_path: string;
          text_version: number;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          employee_id: string;
          employee_signed_at: string;
          organization_id: string;
          storage_path: string;
          text_version: number;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          employee_id?: string;
          employee_signed_at?: string;
          organization_id?: string;
          storage_path?: string;
          text_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'employee_signing_agreement_renewals_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: true;
            referencedRelation: 'employee_signing_agreements';
            referencedColumns: ['employee_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_renewals_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_signing_agreement_versions: {
        Row: {
          client_file_id: string | null;
          client_id: string;
          employee_id: string;
          employee_signed_at: string | null;
          employer_signed_at: string | null;
          generated_at: string;
          id: string;
          marked_by: string | null;
          organization_id: string;
          signed_at: string | null;
          state: string;
          storage_path: string | null;
          superseded_at: string;
          text_version: number;
        };
        ComputedFields: never;
        Insert: {
          client_file_id?: string | null;
          client_id: string;
          employee_id: string;
          employee_signed_at?: string | null;
          employer_signed_at?: string | null;
          generated_at: string;
          id?: string;
          marked_by?: string | null;
          organization_id: string;
          signed_at?: string | null;
          state: string;
          storage_path?: string | null;
          superseded_at?: string;
          text_version: number;
        };
        Update: {
          client_file_id?: string | null;
          client_id?: string;
          employee_id?: string;
          employee_signed_at?: string | null;
          employer_signed_at?: string | null;
          generated_at?: string;
          id?: string;
          marked_by?: string | null;
          organization_id?: string;
          signed_at?: string | null;
          state?: string;
          storage_path?: string | null;
          superseded_at?: string;
          text_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'employee_signing_agreement_versions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreement_versions_scan_of_client';
            columns: ['client_file_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_files';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      employee_signing_agreements: {
        Row: {
          client_file_id: string | null;
          client_id: string;
          created_at: string;
          employee_id: string;
          employee_signed_at: string | null;
          employer_signed_at: string | null;
          generated_at: string;
          marked_by: string | null;
          organization_id: string;
          signed_at: string | null;
          state: string;
          storage_path: string | null;
          text_version: number;
          updated_at: string;
          withdrawal_file_id: string | null;
          withdrawal_requested_on: string | null;
          withdrawn_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_file_id?: string | null;
          client_id: string;
          created_at?: string;
          employee_id: string;
          employee_signed_at?: string | null;
          employer_signed_at?: string | null;
          generated_at?: string;
          marked_by?: string | null;
          organization_id: string;
          signed_at?: string | null;
          state?: string;
          storage_path?: string | null;
          text_version?: number;
          updated_at?: string;
          withdrawal_file_id?: string | null;
          withdrawal_requested_on?: string | null;
          withdrawn_at?: string | null;
        };
        Update: {
          client_file_id?: string | null;
          client_id?: string;
          created_at?: string;
          employee_id?: string;
          employee_signed_at?: string | null;
          employer_signed_at?: string | null;
          generated_at?: string;
          marked_by?: string | null;
          organization_id?: string;
          signed_at?: string | null;
          state?: string;
          storage_path?: string | null;
          text_version?: number;
          updated_at?: string;
          withdrawal_file_id?: string | null;
          withdrawal_requested_on?: string | null;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'employee_signing_agreements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_scan_of_client';
            columns: ['client_file_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_files';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employee_signing_agreements_withdrawal_request_of_client';
            columns: ['withdrawal_file_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_files';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      employees: {
        Row: {
          archived_at: string | null;
          authorizations: string | null;
          birth_date: string | null;
          birth_place: string | null;
          blood_group: string | null;
          children_in_care: number | null;
          citizenship: string | null;
          client_id: string;
          cnp: string | null;
          commute_means: string[];
          commute_means_other: string | null;
          commute_minutes: number | null;
          commute_route: string | null;
          contract_number: string | null;
          cor_code: string | null;
          created_at: string;
          created_by: string | null;
          education: string | null;
          email: string | null;
          employee_number: string | null;
          first_employment_on: string | null;
          first_name: string;
          hired_at: string;
          home_address: string | null;
          id: string;
          job_position_id: string;
          job_title: string;
          last_name: string;
          marital_status: Database['public']['Enums']['worker_marital_status'] | null;
          minor_children_in_care: number | null;
          notes: string | null;
          occupation_started_on: string | null;
          organization_id: string;
          other_dependants: number | null;
          phone: string | null;
          qualification: string | null;
          residence_address: string | null;
          rh_factor: string | null;
          status: Database['public']['Enums']['employee_status'];
          terminated_at: string | null;
          updated_at: string;
          workplace_id: string | null;
          employee_client_search_name: string | null;
          employee_search_name: string | null;
          test_status: {
            client_id: string;
            employee_id: string;
            organization_id: string;
            ssm_awaiting_test: Database['public']['Enums']['knowledge_test'] | null;
            ssm_hiring_trained_on: string | null;
            ssm_last_passed_on: string | null;
            ssm_state: Database['public']['Enums']['test_state'] | null;
            su_awaiting_test: Database['public']['Enums']['knowledge_test'] | null;
            su_due_on: string | null;
            su_hiring_trained_on: string | null;
            su_last_passed_on: string | null;
            su_state: Database['public']['Enums']['test_state'] | null;
          } | null;
          training_status: {
            client_id: string;
            employee_id: string;
            organization_id: string;
            ssm_due_on: string | null;
            ssm_has_hiring_training: boolean | null;
            ssm_interval_months: number | null;
            ssm_interval_source: string | null;
            ssm_last_periodic_on: string | null;
            ssm_state: Database['public']['Enums']['training_state'] | null;
            ssm_workplace_trained_on: string | null;
            su_due_on: string | null;
            su_has_hiring_training: boolean | null;
            su_interval_months: number | null;
            su_interval_source: string | null;
            su_last_periodic_on: string | null;
            su_state: Database['public']['Enums']['training_state'] | null;
            su_workplace_trained_on: string | null;
          } | null;
        };
        ComputedFields:
          | 'employee_client_search_name'
          | 'employee_search_name'
          | 'test_status'
          | 'training_status';
        Insert: {
          archived_at?: string | null;
          authorizations?: string | null;
          birth_date?: string | null;
          birth_place?: string | null;
          blood_group?: string | null;
          children_in_care?: number | null;
          citizenship?: string | null;
          client_id: string;
          cnp?: string | null;
          commute_means?: string[];
          commute_means_other?: string | null;
          commute_minutes?: number | null;
          commute_route?: string | null;
          contract_number?: string | null;
          cor_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          education?: string | null;
          email?: string | null;
          employee_number?: string | null;
          first_employment_on?: string | null;
          first_name: string;
          hired_at: string;
          home_address?: string | null;
          id?: string;
          job_position_id: string;
          job_title: string;
          last_name: string;
          marital_status?: Database['public']['Enums']['worker_marital_status'] | null;
          minor_children_in_care?: number | null;
          notes?: string | null;
          occupation_started_on?: string | null;
          organization_id: string;
          other_dependants?: number | null;
          phone?: string | null;
          qualification?: string | null;
          residence_address?: string | null;
          rh_factor?: string | null;
          status?: Database['public']['Enums']['employee_status'];
          terminated_at?: string | null;
          updated_at?: string;
          workplace_id?: string | null;
        };
        Update: {
          archived_at?: string | null;
          authorizations?: string | null;
          birth_date?: string | null;
          birth_place?: string | null;
          blood_group?: string | null;
          children_in_care?: number | null;
          citizenship?: string | null;
          client_id?: string;
          cnp?: string | null;
          commute_means?: string[];
          commute_means_other?: string | null;
          commute_minutes?: number | null;
          commute_route?: string | null;
          contract_number?: string | null;
          cor_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          education?: string | null;
          email?: string | null;
          employee_number?: string | null;
          first_employment_on?: string | null;
          first_name?: string;
          hired_at?: string;
          home_address?: string | null;
          id?: string;
          job_position_id?: string;
          job_title?: string;
          last_name?: string;
          marital_status?: Database['public']['Enums']['worker_marital_status'] | null;
          minor_children_in_care?: number | null;
          notes?: string | null;
          occupation_started_on?: string | null;
          organization_id?: string;
          other_dependants?: number | null;
          phone?: string | null;
          qualification?: string | null;
          residence_address?: string | null;
          rh_factor?: string | null;
          status?: Database['public']['Enums']['employee_status'];
          terminated_at?: string | null;
          updated_at?: string;
          workplace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_job_position_in_client';
            columns: ['job_position_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'job_positions';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employees_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      evaluation_profile_factors: {
        Row: {
          actions: string | null;
          component: Database['public']['Enums']['work_system_component'];
          created_at: string;
          created_by: string | null;
          deadline: string | null;
          description: string;
          factor_group: string;
          gravity_class: number;
          id: string;
          observations: string | null;
          organization_id: string;
          probability_class: number;
          profile_id: string;
          responsible_person: string | null;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actions?: string | null;
          component: Database['public']['Enums']['work_system_component'];
          created_at?: string;
          created_by?: string | null;
          deadline?: string | null;
          description: string;
          factor_group: string;
          gravity_class: number;
          id?: string;
          observations?: string | null;
          organization_id: string;
          probability_class: number;
          profile_id: string;
          responsible_person?: string | null;
          sort_order: number;
          updated_at?: string;
        };
        Update: {
          actions?: string | null;
          component?: Database['public']['Enums']['work_system_component'];
          created_at?: string;
          created_by?: string | null;
          deadline?: string | null;
          description?: string;
          factor_group?: string;
          gravity_class?: number;
          id?: string;
          observations?: string | null;
          organization_id?: string;
          probability_class?: number;
          profile_id?: string;
          responsible_person?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'evaluation_profile_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'evaluation_profile_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evaluation_profile_factors_profile_in_organization';
            columns: ['profile_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'evaluation_profile_list';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'evaluation_profile_factors_profile_in_organization';
            columns: ['profile_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'evaluation_profiles';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      evaluation_profile_measures: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          factor_id: string;
          id: string;
          kind: Database['public']['Enums']['prevention_measure_kind'];
          organization_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description: string;
          factor_id: string;
          id?: string;
          kind: Database['public']['Enums']['prevention_measure_kind'];
          organization_id: string;
          sort_order: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          factor_id?: string;
          id?: string;
          kind?: Database['public']['Enums']['prevention_measure_kind'];
          organization_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'evaluation_profile_measures_factor_in_organization';
            columns: ['factor_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'evaluation_profile_factors';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'evaluation_profile_measures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'evaluation_profile_measures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      evaluation_profiles: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          exposure: string | null;
          global_risk_level: number | null;
          id: string;
          means_of_production: string | null;
          name: string;
          organization_id: string;
          unacceptable_factor_count: number;
          updated_at: string;
          work_environment: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          exposure?: string | null;
          global_risk_level?: number | null;
          id?: string;
          means_of_production?: string | null;
          name: string;
          organization_id: string;
          unacceptable_factor_count?: number;
          updated_at?: string;
          work_environment?: string | null;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          exposure?: string | null;
          global_risk_level?: number | null;
          id?: string;
          means_of_production?: string | null;
          name?: string;
          organization_id?: string;
          unacceptable_factor_count?: number;
          updated_at?: string;
          work_environment?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'evaluation_profiles_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'evaluation_profiles_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      fire_buildings: {
        Row: {
          built_area_m2: number | null;
          classification: Database['public']['Enums']['fire_building_classification'] | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          electrical_last_check_on: string | null;
          electrical_maintainer: string | null;
          gas_use: string | null;
          heating_fuel: string | null;
          id: string;
          levels: string | null;
          notes: string | null;
          organization_id: string;
          structure: string | null;
          updated_at: string;
          water_reserve_m3: number | null;
          workplace_id: string;
          year_built: number | null;
        };
        ComputedFields: never;
        Insert: {
          built_area_m2?: number | null;
          classification?: Database['public']['Enums']['fire_building_classification'] | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          electrical_last_check_on?: string | null;
          electrical_maintainer?: string | null;
          gas_use?: string | null;
          heating_fuel?: string | null;
          id?: string;
          levels?: string | null;
          notes?: string | null;
          organization_id: string;
          structure?: string | null;
          updated_at?: string;
          water_reserve_m3?: number | null;
          workplace_id: string;
          year_built?: number | null;
        };
        Update: {
          built_area_m2?: number | null;
          classification?: Database['public']['Enums']['fire_building_classification'] | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          electrical_last_check_on?: string | null;
          electrical_maintainer?: string | null;
          gas_use?: string | null;
          heating_fuel?: string | null;
          id?: string;
          levels?: string | null;
          notes?: string | null;
          organization_id?: string;
          structure?: string | null;
          updated_at?: string;
          water_reserve_m3?: number | null;
          workplace_id?: string;
          year_built?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'fire_buildings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_buildings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_buildings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'fire_buildings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_buildings_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_buildings_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_buildings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'fire_buildings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_buildings_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'fire_buildings_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      fire_equipment: {
        Row: {
          agent: Database['public']['Enums']['fire_extinguishing_agent'] | null;
          capacity: number | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: Database['public']['Enums']['fire_equipment_kind'];
          label: string | null;
          last_service_on: string | null;
          location: string | null;
          maintainer: string | null;
          manufactured_year: number | null;
          next_service_on: string | null;
          organization_id: string;
          updated_at: string;
          wheeled: boolean;
          workplace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent?: Database['public']['Enums']['fire_extinguishing_agent'] | null;
          capacity?: number | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind: Database['public']['Enums']['fire_equipment_kind'];
          label?: string | null;
          last_service_on?: string | null;
          location?: string | null;
          maintainer?: string | null;
          manufactured_year?: number | null;
          next_service_on?: string | null;
          organization_id: string;
          updated_at?: string;
          wheeled?: boolean;
          workplace_id: string;
        };
        Update: {
          agent?: Database['public']['Enums']['fire_extinguishing_agent'] | null;
          capacity?: number | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['fire_equipment_kind'];
          label?: string | null;
          last_service_on?: string | null;
          location?: string | null;
          maintainer?: string | null;
          manufactured_year?: number | null;
          next_service_on?: string | null;
          organization_id?: string;
          updated_at?: string;
          wheeled?: boolean;
          workplace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fire_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'fire_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_equipment_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_equipment_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_equipment_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'fire_equipment_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_equipment_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'fire_equipment_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      fire_installations: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          kind: Database['public']['Enums']['fire_installation_kind'];
          last_check_on: string | null;
          maintainer: string | null;
          next_check_on: string | null;
          organization_id: string;
          updated_at: string;
          workplace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          kind: Database['public']['Enums']['fire_installation_kind'];
          last_check_on?: string | null;
          maintainer?: string | null;
          next_check_on?: string | null;
          organization_id: string;
          updated_at?: string;
          workplace_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['fire_installation_kind'];
          last_check_on?: string | null;
          maintainer?: string | null;
          next_check_on?: string | null;
          organization_id?: string;
          updated_at?: string;
          workplace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fire_installations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_installations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_installations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'fire_installations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_installations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_installations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_installations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'fire_installations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_installations_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'fire_installations_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      fire_maintenance_items: {
        Row: {
          checked_by: string;
          client_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          interval_label: string;
          organization_id: string;
          sort_order: number;
          subject: string;
          updated_at: string;
          workplace_id: string;
        };
        ComputedFields: never;
        Insert: {
          checked_by: string;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          interval_label: string;
          organization_id: string;
          sort_order?: number;
          subject: string;
          updated_at?: string;
          workplace_id: string;
        };
        Update: {
          checked_by?: string;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          interval_label?: string;
          organization_id?: string;
          sort_order?: number;
          subject?: string;
          updated_at?: string;
          workplace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fire_maintenance_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'fire_maintenance_items_workplace_of_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      fire_substances: {
        Row: {
          classification: string | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          extinguishing_agents: string | null;
          handling: string | null;
          health_environment_risks: string | null;
          id: string;
          identification_codes: string | null;
          intervention_measures: string | null;
          name: string;
          organization_id: string;
          physical_chemical_properties: string | null;
          protection_means: string | null;
          quantity: string | null;
          sort_order: number;
          storage_place: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          classification?: string | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          extinguishing_agents?: string | null;
          handling?: string | null;
          health_environment_risks?: string | null;
          id?: string;
          identification_codes?: string | null;
          intervention_measures?: string | null;
          name: string;
          organization_id: string;
          physical_chemical_properties?: string | null;
          protection_means?: string | null;
          quantity?: string | null;
          sort_order?: number;
          storage_place?: string | null;
          updated_at?: string;
        };
        Update: {
          classification?: string | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          extinguishing_agents?: string | null;
          handling?: string | null;
          health_environment_risks?: string | null;
          id?: string;
          identification_codes?: string | null;
          intervention_measures?: string | null;
          name?: string;
          organization_id?: string;
          physical_chemical_properties?: string | null;
          protection_means?: string | null;
          quantity?: string | null;
          sort_order?: number;
          storage_place?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fire_substances_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_substances_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_substances_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'fire_substances_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fire_substances_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_substances_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'fire_substances_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'fire_substances_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      impersonations: {
        Row: {
          admin_user_id: string;
          ended_at: string | null;
          expires_at: string;
          id: string;
          reason: string | null;
          started_at: string;
          target_user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_user_id: string;
          ended_at?: string | null;
          expires_at?: string;
          id?: string;
          reason?: string | null;
          started_at?: string;
          target_user_id: string;
        };
        Update: {
          admin_user_id?: string;
          ended_at?: string | null;
          expires_at?: string;
          id?: string;
          reason?: string | null;
          started_at?: string;
          target_user_id?: string;
        };
        Relationships: [];
      };
      import_copies: {
        Row: {
          completed_at: string | null;
          expires_at: string;
          id: string;
          import_id: string;
          organization_id: string;
          part: Database['public']['Enums']['import_library_part'] | null;
          removed_at: string | null;
          written_at: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          expires_at: string;
          id?: string;
          import_id: string;
          organization_id: string;
          part?: Database['public']['Enums']['import_library_part'] | null;
          removed_at?: string | null;
          written_at?: string;
        };
        Update: {
          completed_at?: string | null;
          expires_at?: string;
          id?: string;
          import_id?: string;
          organization_id?: string;
          part?: Database['public']['Enums']['import_library_part'] | null;
          removed_at?: string | null;
          written_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'import_copies_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'import_copies_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      import_files: {
        Row: {
          cached_input_tokens: number;
          client_file_id: string | null;
          company_cui: string | null;
          company_name: string | null;
          cost_usd: number;
          created_at: string;
          declared_pages: number | null;
          derived_path: string | null;
          derived_sha256: string | null;
          derived_size_bytes: number | null;
          document_domain: Database['public']['Enums']['instruction_domain'] | null;
          document_kind: string | null;
          id: string;
          import_id: string;
          input_tokens: number;
          is_scan: boolean | null;
          mime_type: string;
          organization_id: string;
          original_file_name: string;
          output_tokens: number;
          page_count: number | null;
          reason: string | null;
          sha256: string;
          size_bytes: number;
          source_file_id: string | null;
          state: Database['public']['Enums']['import_file_state'];
          storage_path: string;
          text_path: string | null;
          updated_at: string;
          upload_path: string;
        };
        ComputedFields: never;
        Insert: {
          cached_input_tokens?: number;
          client_file_id?: string | null;
          company_cui?: string | null;
          company_name?: string | null;
          cost_usd?: number;
          created_at?: string;
          declared_pages?: number | null;
          derived_path?: string | null;
          derived_sha256?: string | null;
          derived_size_bytes?: number | null;
          document_domain?: Database['public']['Enums']['instruction_domain'] | null;
          document_kind?: string | null;
          id?: string;
          import_id: string;
          input_tokens?: number;
          is_scan?: boolean | null;
          mime_type: string;
          organization_id: string;
          original_file_name: string;
          output_tokens?: number;
          page_count?: number | null;
          reason?: string | null;
          sha256: string;
          size_bytes: number;
          source_file_id?: string | null;
          state?: Database['public']['Enums']['import_file_state'];
          storage_path?: never;
          text_path?: string | null;
          updated_at?: string;
          upload_path: string;
        };
        Update: {
          cached_input_tokens?: number;
          client_file_id?: string | null;
          company_cui?: string | null;
          company_name?: string | null;
          cost_usd?: number;
          created_at?: string;
          declared_pages?: number | null;
          derived_path?: string | null;
          derived_sha256?: string | null;
          derived_size_bytes?: number | null;
          document_domain?: Database['public']['Enums']['instruction_domain'] | null;
          document_kind?: string | null;
          id?: string;
          import_id?: string;
          input_tokens?: number;
          is_scan?: boolean | null;
          mime_type?: string;
          organization_id?: string;
          original_file_name?: string;
          output_tokens?: number;
          page_count?: number | null;
          reason?: string | null;
          sha256?: string;
          size_bytes?: number;
          source_file_id?: string | null;
          state?: Database['public']['Enums']['import_file_state'];
          storage_path?: never;
          text_path?: string | null;
          updated_at?: string;
          upload_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'import_files_client_file_id_fkey';
            columns: ['client_file_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'client_files';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'import_files_import_in_organization';
            columns: ['import_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'imports';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'import_files_source_file_in_organization';
            columns: ['source_file_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'import_files';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      import_library_parts: {
        Row: {
          attempt: number;
          cached_input_tokens: number;
          changes: Json | null;
          confirmed_at: string | null;
          confirmed_by: string | null;
          cost_usd: number;
          created_at: string;
          failed_at: string | null;
          failure_reason: string | null;
          import_id: string;
          input_tokens: number;
          organization_id: string;
          output_tokens: number;
          part: Database['public']['Enums']['import_library_part'];
          proposal: Json | null;
          proposal_dropped_at: string | null;
          quality: Json | null;
          read_at: string | null;
          reading_flags: Json | null;
          reading_version: Json | null;
          reported_at: string | null;
          reported_by: string | null;
          status: Database['public']['Enums']['import_library_part_status'];
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          attempt?: number;
          cached_input_tokens?: number;
          changes?: Json | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          cost_usd?: number;
          created_at?: string;
          failed_at?: string | null;
          failure_reason?: string | null;
          import_id: string;
          input_tokens?: number;
          organization_id: string;
          output_tokens?: number;
          part: Database['public']['Enums']['import_library_part'];
          proposal?: Json | null;
          proposal_dropped_at?: string | null;
          quality?: Json | null;
          read_at?: string | null;
          reading_flags?: Json | null;
          reading_version?: Json | null;
          reported_at?: string | null;
          reported_by?: string | null;
          status?: Database['public']['Enums']['import_library_part_status'];
          updated_at?: string;
          version?: number;
        };
        Update: {
          attempt?: number;
          cached_input_tokens?: number;
          changes?: Json | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          cost_usd?: number;
          created_at?: string;
          failed_at?: string | null;
          failure_reason?: string | null;
          import_id?: string;
          input_tokens?: number;
          organization_id?: string;
          output_tokens?: number;
          part?: Database['public']['Enums']['import_library_part'];
          proposal?: Json | null;
          proposal_dropped_at?: string | null;
          quality?: Json | null;
          read_at?: string | null;
          reading_flags?: Json | null;
          reading_version?: Json | null;
          reported_at?: string | null;
          reported_by?: string | null;
          status?: Database['public']['Enums']['import_library_part_status'];
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'import_library_parts_import_in_organization';
            columns: ['import_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'imports';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      import_page_images: {
        Row: {
          created_at: string;
          import_file_id: string;
          page: number;
          sha256: string;
          size_bytes: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          import_file_id: string;
          page: number;
          sha256: string;
          size_bytes: number;
        };
        Update: {
          created_at?: string;
          import_file_id?: string;
          page?: number;
          sha256?: string;
          size_bytes?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'import_page_images_import_file_id_fkey';
            columns: ['import_file_id'];
            isOneToOne: false;
            referencedRelation: 'import_files';
            referencedColumns: ['id'];
          },
        ];
      };
      imports: {
        Row: {
          abandoned_at: string | null;
          cached_input_tokens: number;
          changes: Json | null;
          client_id: string | null;
          company_cui: string | null;
          company_name: string | null;
          confirmed_at: string | null;
          confirmed_by: string | null;
          cost_usd: number;
          created_at: string;
          created_by: string | null;
          expensive_alerted_at: string | null;
          failed_at: string | null;
          failure_reason: string | null;
          files_copied_at: string | null;
          id: string;
          input_tokens: number;
          into_existing_client: boolean;
          kind: Database['public']['Enums']['import_kind'];
          objects_removed_at: string | null;
          organization_id: string;
          output_tokens: number;
          proposal: Json | null;
          proposal_dropped_at: string | null;
          quality: Json | null;
          read_characters: number | null;
          reading_flags: Json | null;
          reading_version: Json | null;
          ready_at: string | null;
          reported_at: string | null;
          reported_by: string | null;
          source_import_id: string | null;
          started_at: string | null;
          status: Database['public']['Enums']['import_status'];
          updated_at: string;
          usage_by_step: NonNullable<Json>;
          version: number;
          closed_at: string | null;
        };
        ComputedFields: 'closed_at';
        Insert: {
          abandoned_at?: string | null;
          cached_input_tokens?: number;
          changes?: Json | null;
          client_id?: string | null;
          company_cui?: string | null;
          company_name?: string | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          cost_usd?: number;
          created_at?: string;
          created_by?: string | null;
          expensive_alerted_at?: string | null;
          failed_at?: string | null;
          failure_reason?: string | null;
          files_copied_at?: string | null;
          id?: string;
          input_tokens?: number;
          into_existing_client: boolean;
          kind: Database['public']['Enums']['import_kind'];
          objects_removed_at?: string | null;
          organization_id: string;
          output_tokens?: number;
          proposal?: Json | null;
          proposal_dropped_at?: string | null;
          quality?: Json | null;
          read_characters?: number | null;
          reading_flags?: Json | null;
          reading_version?: Json | null;
          ready_at?: string | null;
          reported_at?: string | null;
          reported_by?: string | null;
          source_import_id?: string | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['import_status'];
          updated_at?: string;
          usage_by_step?: NonNullable<Json>;
          version?: number;
        };
        Update: {
          abandoned_at?: string | null;
          cached_input_tokens?: number;
          changes?: Json | null;
          client_id?: string | null;
          company_cui?: string | null;
          company_name?: string | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          cost_usd?: number;
          created_at?: string;
          created_by?: string | null;
          expensive_alerted_at?: string | null;
          failed_at?: string | null;
          failure_reason?: string | null;
          files_copied_at?: string | null;
          id?: string;
          input_tokens?: number;
          into_existing_client?: boolean;
          kind?: Database['public']['Enums']['import_kind'];
          objects_removed_at?: string | null;
          organization_id?: string;
          output_tokens?: number;
          proposal?: Json | null;
          proposal_dropped_at?: string | null;
          quality?: Json | null;
          read_characters?: number | null;
          reading_flags?: Json | null;
          reading_version?: Json | null;
          ready_at?: string | null;
          reported_at?: string | null;
          reported_by?: string | null;
          source_import_id?: string | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['import_status'];
          updated_at?: string;
          usage_by_step?: NonNullable<Json>;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'imports_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'imports_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'imports_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'imports_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'imports_source_import_in_organization';
            columns: ['source_import_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'imports';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      instruction_module_versions: {
        Row: {
          article_count: number;
          body: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          id: string;
          module_id: string;
          number: number;
          organization_id: string;
          text_hash: string;
        };
        ComputedFields: never;
        Insert: {
          article_count?: never;
          body: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          module_id: string;
          number: number;
          organization_id: string;
          text_hash: string;
        };
        Update: {
          article_count?: never;
          body?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          module_id?: string;
          number?: number;
          organization_id?: string;
          text_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'instruction_module_versions_module_in_organization';
            columns: ['module_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'instruction_module_list';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'instruction_module_versions_module_in_organization';
            columns: ['module_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'instruction_modules';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'instruction_module_versions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'instruction_module_versions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      instruction_modules: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          domain: Database['public']['Enums']['instruction_domain'];
          id: string;
          module_group: Database['public']['Enums']['instruction_module_group'];
          organization_id: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['instruction_domain'];
          id?: string;
          module_group: Database['public']['Enums']['instruction_module_group'];
          organization_id: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['instruction_domain'];
          id?: string;
          module_group?: Database['public']['Enums']['instruction_module_group'];
          organization_id?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'instruction_modules_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'instruction_modules_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      itm_report_signatures: {
        Row: {
          address: string;
          certificate_serial: string;
          channel: string;
          client_ip: unknown;
          code_sent_at: string;
          code_verified_at: string;
          created_at: string;
          digest_after: string;
          digest_before: string;
          id: string;
          itm_report_signing_id: string;
          organization_id: string;
          request_id: string;
          signed_at: string;
          signer_account_id: string;
          signer_job_title: string | null;
          signer_name: string;
          signing_session_id: string;
          slot: Database['public']['Enums']['signer_slot'];
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          certificate_serial: string;
          channel: string;
          client_ip?: unknown;
          code_sent_at: string;
          code_verified_at: string;
          created_at?: string;
          digest_after: string;
          digest_before: string;
          id?: string;
          itm_report_signing_id: string;
          organization_id: string;
          request_id: string;
          signed_at?: string;
          signer_account_id: string;
          signer_job_title?: string | null;
          signer_name: string;
          signing_session_id: string;
          slot: Database['public']['Enums']['signer_slot'];
          user_agent?: string | null;
        };
        Update: {
          address?: string;
          certificate_serial?: string;
          channel?: string;
          client_ip?: unknown;
          code_sent_at?: string;
          code_verified_at?: string;
          created_at?: string;
          digest_after?: string;
          digest_before?: string;
          id?: string;
          itm_report_signing_id?: string;
          organization_id?: string;
          request_id?: string;
          signed_at?: string;
          signer_account_id?: string;
          signer_job_title?: string | null;
          signer_name?: string;
          signing_session_id?: string;
          slot?: Database['public']['Enums']['signer_slot'];
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'itm_report_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'itm_report_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'itm_report_signatures_request_of_slot';
            columns: ['request_id', 'itm_report_signing_id', 'slot'];
            isOneToOne: false;
            referencedRelation: 'signature_requests';
            referencedColumns: ['id', 'itm_report_signing_id', 'slot'];
          },
          {
            foreignKeyName: 'itm_report_signatures_signing_in_organization';
            columns: ['itm_report_signing_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'itm_report_signings';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'itm_report_signatures_signing_session_id_fkey';
            columns: ['signing_session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      itm_report_signings: {
        Row: {
          certified_at: string | null;
          created_at: string;
          digest: string;
          half: number;
          id: string;
          itm_report_id: string;
          organization_id: string;
          round: number;
          started_at: string;
          started_by: string | null;
          storage_path: string;
          updated_at: string;
          version: number;
          void_reason: string | null;
          voided_at: string | null;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          certified_at?: string | null;
          created_at?: string;
          digest: string;
          half: number;
          id?: string;
          itm_report_id: string;
          organization_id: string;
          round: number;
          started_at?: string;
          started_by?: string | null;
          storage_path: string;
          updated_at?: string;
          version?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          year: number;
        };
        Update: {
          certified_at?: string | null;
          created_at?: string;
          digest?: string;
          half?: number;
          id?: string;
          itm_report_id?: string;
          organization_id?: string;
          round?: number;
          started_at?: string;
          started_by?: string | null;
          storage_path?: string;
          updated_at?: string;
          version?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'itm_report_signings_of_report';
            columns: ['itm_report_id', 'organization_id', 'year', 'half'];
            isOneToOne: false;
            referencedRelation: 'itm_reports';
            referencedColumns: ['id', 'organization_id', 'year', 'half'];
          },
          {
            foreignKeyName: 'itm_report_signings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'itm_report_signings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      itm_reports: {
        Row: {
          created_at: string;
          created_by: string | null;
          format: Database['public']['Enums']['itm_report_format'] | null;
          frozen: Json | null;
          frozen_at: string | null;
          half: number;
          id: string;
          itm_registration_number: string | null;
          organization_id: string;
          overrides: NonNullable<Json>;
          report_date: string | null;
          report_number: string | null;
          sent_on: string | null;
          updated_at: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          format?: Database['public']['Enums']['itm_report_format'] | null;
          frozen?: Json | null;
          frozen_at?: string | null;
          half: number;
          id?: string;
          itm_registration_number?: string | null;
          organization_id: string;
          overrides?: NonNullable<Json>;
          report_date?: string | null;
          report_number?: string | null;
          sent_on?: string | null;
          updated_at?: string;
          year: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          format?: Database['public']['Enums']['itm_report_format'] | null;
          frozen?: Json | null;
          frozen_at?: string | null;
          half?: number;
          id?: string;
          itm_registration_number?: string | null;
          organization_id?: string;
          overrides?: NonNullable<Json>;
          report_date?: string | null;
          report_number?: string | null;
          sent_on?: string | null;
          updated_at?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'itm_reports_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'itm_reports_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      job_position_equipment: {
        Row: {
          allocation: Database['public']['Enums']['equipment_allocation'];
          client_id: string;
          created_at: string;
          created_by: string | null;
          duration_months: number | null;
          id: string;
          item: string;
          job_position_id: string;
          organization_id: string;
          quantity: number;
          risk: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          allocation?: Database['public']['Enums']['equipment_allocation'];
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          duration_months?: number | null;
          id?: string;
          item: string;
          job_position_id: string;
          organization_id: string;
          quantity?: number;
          risk: string;
          updated_at?: string;
        };
        Update: {
          allocation?: Database['public']['Enums']['equipment_allocation'];
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          duration_months?: number | null;
          id?: string;
          item?: string;
          job_position_id?: string;
          organization_id?: string;
          quantity?: number;
          risk?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_position_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'job_position_equipment_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_equipment_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_equipment_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_equipment_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'job_position_equipment_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_equipment_position_in_client';
            columns: ['job_position_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'job_positions';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      job_position_instructions: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          domain: Database['public']['Enums']['instruction_domain'];
          id: string;
          job_position_id: string;
          module_id: string;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['instruction_domain'];
          id?: string;
          job_position_id: string;
          module_id: string;
          organization_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['instruction_domain'];
          id?: string;
          job_position_id?: string;
          module_id?: string;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_position_instructions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_instructions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_instructions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'job_position_instructions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_instructions_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_instructions_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_instructions_module_in_organization';
            columns: ['module_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'instruction_module_list';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_instructions_module_in_organization';
            columns: ['module_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'instruction_modules';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_instructions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'job_position_instructions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_instructions_position_in_client';
            columns: ['job_position_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'job_positions';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      job_position_risk_sheets: {
        Row: {
          answers: NonNullable<Json>;
          client_id: string;
          created_at: string;
          dismissed_suggestions: string[];
          job_position_id: string;
          organization_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answers: NonNullable<Json>;
          client_id: string;
          created_at?: string;
          dismissed_suggestions?: string[];
          job_position_id: string;
          organization_id: string;
          updated_at?: string;
        };
        Update: {
          answers?: NonNullable<Json>;
          client_id?: string;
          created_at?: string;
          dismissed_suggestions?: string[];
          job_position_id?: string;
          organization_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_position_risk_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_position_risk_sheets_position_in_client';
            columns: ['job_position_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'job_positions';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      job_positions: {
        Row: {
          activities: string | null;
          archived_at: string | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          needs_fire_instructions: boolean | null;
          needs_instructions: boolean | null;
          needs_protective_equipment: boolean | null;
          organization_id: string;
          staff_category: Database['public']['Enums']['staff_category'];
          training_interval_months: number | null;
          updated_at: string;
          work_zone: string | null;
        };
        ComputedFields: never;
        Insert: {
          activities?: string | null;
          archived_at?: string | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          needs_fire_instructions?: boolean | null;
          needs_instructions?: boolean | null;
          needs_protective_equipment?: boolean | null;
          organization_id: string;
          staff_category?: Database['public']['Enums']['staff_category'];
          training_interval_months?: number | null;
          updated_at?: string;
          work_zone?: string | null;
        };
        Update: {
          activities?: string | null;
          archived_at?: string | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          needs_fire_instructions?: boolean | null;
          needs_instructions?: boolean | null;
          needs_protective_equipment?: boolean | null;
          organization_id?: string;
          staff_category?: Database['public']['Enums']['staff_category'];
          training_interval_months?: number | null;
          updated_at?: string;
          work_zone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'job_positions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_positions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_positions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'job_positions_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_positions_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_positions_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'job_positions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'job_positions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      legal_acts: {
        Row: {
          anchors_consolidated_on: string | null;
          anchors_read_at: string | null;
          article_anchors: Json | null;
          checked_by_hand_on: string | null;
          created_at: string;
          id: string;
          last_amending_act: string | null;
          last_checked_at: string | null;
          last_consolidated_on: string | null;
          name: string;
          portal_id: number | null;
          portal_status: string | null;
          updated_at: string;
          verified_consolidated_on: string | null;
        };
        ComputedFields: never;
        Insert: {
          anchors_consolidated_on?: string | null;
          anchors_read_at?: string | null;
          article_anchors?: Json | null;
          checked_by_hand_on?: string | null;
          created_at?: string;
          id: string;
          last_amending_act?: string | null;
          last_checked_at?: string | null;
          last_consolidated_on?: string | null;
          name: string;
          portal_id?: number | null;
          portal_status?: string | null;
          updated_at?: string;
          verified_consolidated_on?: string | null;
        };
        Update: {
          anchors_consolidated_on?: string | null;
          anchors_read_at?: string | null;
          article_anchors?: Json | null;
          checked_by_hand_on?: string | null;
          created_at?: string;
          id?: string;
          last_amending_act?: string | null;
          last_checked_at?: string | null;
          last_consolidated_on?: string | null;
          name?: string;
          portal_id?: number | null;
          portal_status?: string | null;
          updated_at?: string;
          verified_consolidated_on?: string | null;
        };
        Relationships: [];
      };
      legal_change_passages: {
        Row: {
          article: string | null;
          change_id: string;
          citation_form: string;
          hunks: NonNullable<Json>;
          id: string;
          locator: string | null;
          manifest: string;
          new_text: string | null;
          old_text: string | null;
          paragraph: number;
          status: string;
          template_file: string;
          type_key: string | null;
          unit_label: string;
        };
        ComputedFields: never;
        Insert: {
          article?: string | null;
          change_id: string;
          citation_form: string;
          hunks?: NonNullable<Json>;
          id?: string;
          locator?: string | null;
          manifest: string;
          new_text?: string | null;
          old_text?: string | null;
          paragraph: number;
          status: string;
          template_file: string;
          type_key?: string | null;
          unit_label: string;
        };
        Update: {
          article?: string | null;
          change_id?: string;
          citation_form?: string;
          hunks?: NonNullable<Json>;
          id?: string;
          locator?: string | null;
          manifest?: string;
          new_text?: string | null;
          old_text?: string | null;
          paragraph?: number;
          status?: string;
          template_file?: string;
          type_key?: string | null;
          unit_label?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'legal_change_passages_change_id_fkey';
            columns: ['change_id'];
            isOneToOne: false;
            referencedRelation: 'legal_changes';
            referencedColumns: ['id'];
          },
        ];
      };
      legal_changes: {
        Row: {
          act_id: string;
          amended_units: Json | null;
          amending_act: string | null;
          amending_acts: Json | null;
          assessed_at: string | null;
          compared_with: string | null;
          consolidated_on: string;
          id: string;
          outcome: string | null;
          resolution: string;
          resolved_at: string | null;
          resolved_by_note: string | null;
          review: Json | null;
          seen_at: string;
        };
        ComputedFields: never;
        Insert: {
          act_id: string;
          amended_units?: Json | null;
          amending_act?: string | null;
          amending_acts?: Json | null;
          assessed_at?: string | null;
          compared_with?: string | null;
          consolidated_on: string;
          id?: string;
          outcome?: string | null;
          resolution?: string;
          resolved_at?: string | null;
          resolved_by_note?: string | null;
          review?: Json | null;
          seen_at?: string;
        };
        Update: {
          act_id?: string;
          amended_units?: Json | null;
          amending_act?: string | null;
          amending_acts?: Json | null;
          assessed_at?: string | null;
          compared_with?: string | null;
          consolidated_on?: string;
          id?: string;
          outcome?: string | null;
          resolution?: string;
          resolved_at?: string | null;
          resolved_by_note?: string | null;
          review?: Json | null;
          seen_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'legal_changes_act_id_fkey';
            columns: ['act_id'];
            isOneToOne: false;
            referencedRelation: 'legal_acts';
            referencedColumns: ['id'];
          },
        ];
      };
      legal_check_runs: {
        Row: {
          acts_checked: number;
          acts_skipped: number;
          changes_found: number;
          errors: Json | null;
          finished_at: string | null;
          id: string;
          started_at: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          acts_checked?: number;
          acts_skipped?: number;
          changes_found?: number;
          errors?: Json | null;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status?: string;
        };
        Update: {
          acts_checked?: number;
          acts_skipped?: number;
          changes_found?: number;
          errors?: Json | null;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      mfa_recovery_attempts: {
        Row: {
          attempted_at: string;
          id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempted_at?: string;
          id?: never;
          user_id: string;
        };
        Update: {
          attempted_at?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      mfa_recovery_codes: {
        Row: {
          code_hash: string;
          created_at: string;
          id: string;
          used_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          id?: string;
          used_at?: string | null;
          user_id: string;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          id?: string;
          used_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      mfa_resets: {
        Row: {
          admin_user_id: string;
          created_at: string;
          factors_removed: number;
          id: string;
          reason: string;
          target_user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_user_id: string;
          created_at?: string;
          factors_removed: number;
          id?: string;
          reason: string;
          target_user_id: string;
        };
        Update: {
          admin_user_id?: string;
          created_at?: string;
          factors_removed?: number;
          id?: string;
          reason?: string;
          target_user_id?: string;
        };
        Relationships: [];
      };
      organization_export_parts: {
        Row: {
          attempt_id: string | null;
          chunks: NonNullable<Json>;
          client_id: string | null;
          created_at: string;
          entries: NonNullable<Json>;
          export_id: string;
          folder_name: string | null;
          id: string;
          omissions: NonNullable<Json>;
          organization_id: string;
          part_order: number;
          slice_kind: Database['public']['Enums']['organization_export_slice_kind'];
          state: Database['public']['Enums']['organization_export_part_state'];
        };
        ComputedFields: never;
        Insert: {
          attempt_id?: string | null;
          chunks?: NonNullable<Json>;
          client_id?: string | null;
          created_at?: string;
          entries?: NonNullable<Json>;
          export_id: string;
          folder_name?: string | null;
          id?: string;
          omissions?: NonNullable<Json>;
          organization_id: string;
          part_order: number;
          slice_kind: Database['public']['Enums']['organization_export_slice_kind'];
          state?: Database['public']['Enums']['organization_export_part_state'];
        };
        Update: {
          attempt_id?: string | null;
          chunks?: NonNullable<Json>;
          client_id?: string | null;
          created_at?: string;
          entries?: NonNullable<Json>;
          export_id?: string;
          folder_name?: string | null;
          id?: string;
          omissions?: NonNullable<Json>;
          organization_id?: string;
          part_order?: number;
          slice_kind?: Database['public']['Enums']['organization_export_slice_kind'];
          state?: Database['public']['Enums']['organization_export_part_state'];
        };
        Relationships: [
          {
            foreignKeyName: 'organization_export_parts_export';
            columns: ['export_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'organization_exports';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      organization_exports: {
        Row: {
          cuprins: string | null;
          expires_at: string | null;
          failed_at: string | null;
          file_deleted_at: string | null;
          id: string;
          include_archived: boolean;
          join_lease_heartbeat_at: string | null;
          join_lease_holder: string | null;
          join_started_at: string | null;
          kinds: string[];
          last_progressed_at: string;
          organization_id: string;
          ready_at: string | null;
          requested_at: string;
          requested_by: string | null;
          size_bytes: number | null;
          state: Database['public']['Enums']['organization_export_state'];
          storage_path: string | null;
          swept_at: string | null;
          upload_url: string | null;
          watchdog_resent_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          cuprins?: string | null;
          expires_at?: string | null;
          failed_at?: string | null;
          file_deleted_at?: string | null;
          id?: string;
          include_archived?: boolean;
          join_lease_heartbeat_at?: string | null;
          join_lease_holder?: string | null;
          join_started_at?: string | null;
          kinds: string[];
          last_progressed_at?: string;
          organization_id: string;
          ready_at?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          size_bytes?: number | null;
          state?: Database['public']['Enums']['organization_export_state'];
          storage_path?: string | null;
          swept_at?: string | null;
          upload_url?: string | null;
          watchdog_resent_at?: string | null;
        };
        Update: {
          cuprins?: string | null;
          expires_at?: string | null;
          failed_at?: string | null;
          file_deleted_at?: string | null;
          id?: string;
          include_archived?: boolean;
          join_lease_heartbeat_at?: string | null;
          join_lease_holder?: string | null;
          join_started_at?: string | null;
          kinds?: string[];
          last_progressed_at?: string;
          organization_id?: string;
          ready_at?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          size_bytes?: number | null;
          state?: Database['public']['Enums']['organization_export_state'];
          storage_path?: string | null;
          swept_at?: string | null;
          upload_url?: string | null;
          watchdog_resent_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_exports_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'organization_exports_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organization_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          organization_id: string;
          revoked_at: string | null;
          role: Database['public']['Enums']['organization_role'];
          sent_at: string | null;
          token_hash: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          organization_id: string;
          revoked_at?: string | null;
          role?: Database['public']['Enums']['organization_role'];
          sent_at?: string | null;
          token_hash?: string | null;
          updated_at?: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          organization_id?: string;
          revoked_at?: string | null;
          role?: Database['public']['Enums']['organization_role'];
          sent_at?: string | null;
          token_hash?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_invitations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'organization_invitations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organization_members: {
        Row: {
          created_at: string;
          organization_id: string;
          role: Database['public']['Enums']['organization_role'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          organization_id: string;
          role?: Database['public']['Enums']['organization_role'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          organization_id?: string;
          role?: Database['public']['Enums']['organization_role'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_members_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'organization_members_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organizations: {
        Row: {
          address_line: string | null;
          authorization_certificate_date: string | null;
          authorization_certificate_issuer: string | null;
          authorization_certificate_number: string | null;
          bank_name: string | null;
          county_code: string | null;
          created_at: string;
          cui: string | null;
          documents_show_branding: boolean;
          email: string | null;
          fire_safety_authorization: string | null;
          fire_safety_technician_certificate: string | null;
          fire_safety_technician_name: string | null;
          head_of_service_name: string | null;
          head_of_service_user_id: string | null;
          iban: string | null;
          id: string;
          legal_name: string | null;
          legal_representative_name: string | null;
          legal_representative_role: string | null;
          locality: string | null;
          name: string;
          phone: string | null;
          postal_code: string | null;
          risk_evaluator_certificate: string | null;
          risk_evaluator_name: string | null;
          risk_evaluator_title: string | null;
          special_clauses_accepted_at: string | null;
          terms_accepted_at: string | null;
          terms_accepted_by: string | null;
          terms_version: string | null;
          trade_register_date: string | null;
          trade_register_number: string | null;
          updated_at: string;
          vat_payer: boolean;
          prints_branding: boolean | null;
        };
        ComputedFields: 'prints_branding';
        Insert: {
          address_line?: string | null;
          authorization_certificate_date?: string | null;
          authorization_certificate_issuer?: string | null;
          authorization_certificate_number?: string | null;
          bank_name?: string | null;
          county_code?: string | null;
          created_at?: string;
          cui?: string | null;
          documents_show_branding?: boolean;
          email?: string | null;
          fire_safety_authorization?: string | null;
          fire_safety_technician_certificate?: string | null;
          fire_safety_technician_name?: string | null;
          head_of_service_name?: string | null;
          head_of_service_user_id?: string | null;
          iban?: string | null;
          id?: string;
          legal_name?: string | null;
          legal_representative_name?: string | null;
          legal_representative_role?: string | null;
          locality?: string | null;
          name: string;
          phone?: string | null;
          postal_code?: string | null;
          risk_evaluator_certificate?: string | null;
          risk_evaluator_name?: string | null;
          risk_evaluator_title?: string | null;
          special_clauses_accepted_at?: string | null;
          terms_accepted_at?: string | null;
          terms_accepted_by?: string | null;
          terms_version?: string | null;
          trade_register_date?: string | null;
          trade_register_number?: string | null;
          updated_at?: string;
          vat_payer?: boolean;
        };
        Update: {
          address_line?: string | null;
          authorization_certificate_date?: string | null;
          authorization_certificate_issuer?: string | null;
          authorization_certificate_number?: string | null;
          bank_name?: string | null;
          county_code?: string | null;
          created_at?: string;
          cui?: string | null;
          documents_show_branding?: boolean;
          email?: string | null;
          fire_safety_authorization?: string | null;
          fire_safety_technician_certificate?: string | null;
          fire_safety_technician_name?: string | null;
          head_of_service_name?: string | null;
          head_of_service_user_id?: string | null;
          iban?: string | null;
          id?: string;
          legal_name?: string | null;
          legal_representative_name?: string | null;
          legal_representative_role?: string | null;
          locality?: string | null;
          name?: string;
          phone?: string | null;
          postal_code?: string | null;
          risk_evaluator_certificate?: string | null;
          risk_evaluator_name?: string | null;
          risk_evaluator_title?: string | null;
          special_clauses_accepted_at?: string | null;
          terms_accepted_at?: string | null;
          terms_accepted_by?: string | null;
          terms_version?: string | null;
          trade_register_date?: string | null;
          trade_register_number?: string | null;
          updated_at?: string;
          vat_payer?: boolean;
        };
        Relationships: [];
      };
      participant_invitations: {
        Row: {
          accepted_at: string | null;
          address: string;
          channel: string;
          client_id: string;
          created_at: string;
          employee_id: string | null;
          expires_at: string;
          full_name: string | null;
          id: string;
          invited_by: string | null;
          kind: Database['public']['Enums']['participant_kind'];
          last_sent_at: string;
          organization_id: string;
          participant_id: string | null;
          revoked_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          address: string;
          channel: string;
          client_id: string;
          created_at?: string;
          employee_id?: string | null;
          expires_at?: string;
          full_name?: string | null;
          id?: string;
          invited_by?: string | null;
          kind: Database['public']['Enums']['participant_kind'];
          last_sent_at?: string;
          organization_id: string;
          participant_id?: string | null;
          revoked_at?: string | null;
          updated_at?: string;
        };
        Update: {
          accepted_at?: string | null;
          address?: string;
          channel?: string;
          client_id?: string;
          created_at?: string;
          employee_id?: string | null;
          expires_at?: string;
          full_name?: string | null;
          id?: string;
          invited_by?: string | null;
          kind?: Database['public']['Enums']['participant_kind'];
          last_sent_at?: string;
          organization_id?: string;
          participant_id?: string | null;
          revoked_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'participant_invitations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'participant_invitations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'participant_invitations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'participant_invitations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'participant_invitations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'participant_invitations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'participant_invitations_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'participant_invitations_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'participant_invitations_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'participant_invitations_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'participant_invitations_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'participant_invitations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'participant_invitations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'participant_invitations_participant_id_fkey';
            columns: ['participant_id'];
            isOneToOne: false;
            referencedRelation: 'client_participants';
            referencedColumns: ['id'];
          },
        ];
      };
      prevention_measures: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          description: string;
          factor_id: string;
          id: string;
          kind: Database['public']['Enums']['prevention_measure_kind'];
          organization_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          factor_id: string;
          id?: string;
          kind: Database['public']['Enums']['prevention_measure_kind'];
          organization_id: string;
          sort_order: number;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          factor_id?: string;
          id?: string;
          kind?: Database['public']['Enums']['prevention_measure_kind'];
          organization_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'prevention_measures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prevention_measures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prevention_measures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'prevention_measures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prevention_measures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'prevention_measures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'prevention_measures_factor_in_client';
            columns: ['factor_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'risk_factors';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'prevention_measures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'prevention_measures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string;
          professional_title: string | null;
          releases_acknowledged_through: string | null;
          setup_guide_closed_at: string | null;
          setup_guide_finished_at: string | null;
          terms_accepted_at: string | null;
          terms_version: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name: string;
          professional_title?: string | null;
          releases_acknowledged_through?: string | null;
          setup_guide_closed_at?: string | null;
          setup_guide_finished_at?: string | null;
          terms_accepted_at?: string | null;
          terms_version?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          professional_title?: string | null;
          releases_acknowledged_through?: string | null;
          setup_guide_closed_at?: string | null;
          setup_guide_finished_at?: string | null;
          terms_accepted_at?: string | null;
          terms_version?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_releases_acknowledged_through_fkey';
            columns: ['releases_acknowledged_through'];
            isOneToOne: false;
            referencedRelation: 'release_list';
            referencedColumns: ['tag'];
          },
          {
            foreignKeyName: 'profiles_releases_acknowledged_through_fkey';
            columns: ['releases_acknowledged_through'];
            isOneToOne: false;
            referencedRelation: 'releases';
            referencedColumns: ['tag'];
          },
        ];
      };
      radar_dismissals: {
        Row: {
          cui: string;
          dismissed_at: string;
          dismissed_by: string | null;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          cui: string;
          dismissed_at?: string;
          dismissed_by?: string | null;
          organization_id: string;
        };
        Update: {
          cui?: string;
          dismissed_at?: string;
          dismissed_by?: string | null;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'radar_dismissals_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'radar_dismissals_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      radar_localities: {
        Row: {
          county_code: string;
          lat: number;
          lon: number;
          name: string;
          name_key: string;
        };
        ComputedFields: never;
        Insert: {
          county_code: string;
          lat: number;
          lon: number;
          name: string;
          name_key: string;
        };
        Update: {
          county_code?: string;
          lat?: number;
          lon?: number;
          name?: string;
          name_key?: string;
        };
        Relationships: [];
      };
      radar_organizations: {
        Row: {
          address_line: string | null;
          caen_code: string | null;
          county_code: string;
          cui: string;
          email: string | null;
          email_source: string | null;
          lat: number | null;
          legal_form: string | null;
          locality: string;
          lon: number | null;
          name: string;
          phone: string | null;
          phone_source: string | null;
          position_precision: string | null;
          updated_at: string;
          website: string | null;
          website_source: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_line?: string | null;
          caen_code?: string | null;
          county_code: string;
          cui: string;
          email?: string | null;
          email_source?: string | null;
          lat?: number | null;
          legal_form?: string | null;
          locality: string;
          lon?: number | null;
          name: string;
          phone?: string | null;
          phone_source?: string | null;
          position_precision?: string | null;
          updated_at?: string;
          website?: string | null;
          website_source?: string | null;
        };
        Update: {
          address_line?: string | null;
          caen_code?: string | null;
          county_code?: string;
          cui?: string;
          email?: string | null;
          email_source?: string | null;
          lat?: number | null;
          legal_form?: string | null;
          locality?: string;
          lon?: number | null;
          name?: string;
          phone?: string | null;
          phone_source?: string | null;
          position_precision?: string | null;
          updated_at?: string;
          website?: string | null;
          website_source?: string | null;
        };
        Relationships: [];
      };
      radar_settings: {
        Row: {
          county_codes: string[] | null;
          disabled_kinds: string[];
          last_visit_at: string | null;
          office_lat: number | null;
          office_lon: number | null;
          organization_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          county_codes?: string[] | null;
          disabled_kinds?: string[];
          last_visit_at?: string | null;
          office_lat?: number | null;
          office_lon?: number | null;
          organization_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          county_codes?: string[] | null;
          disabled_kinds?: string[];
          last_visit_at?: string | null;
          office_lat?: number | null;
          office_lon?: number | null;
          organization_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'radar_settings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: true;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'radar_settings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      radar_signals: {
        Row: {
          cui: string;
          expires_on: string;
          facts: NonNullable<Json>;
          first_seen_at: string;
          happened_on: string;
          id: string;
          kind: string;
          last_seen_at: string;
          source: string;
          source_ref: string;
          source_url: string | null;
          strength: number;
        };
        ComputedFields: never;
        Insert: {
          cui: string;
          expires_on: string;
          facts: NonNullable<Json>;
          first_seen_at?: string;
          happened_on: string;
          id?: string;
          kind: string;
          last_seen_at?: string;
          source: string;
          source_ref: string;
          source_url?: string | null;
          strength?: number;
        };
        Update: {
          cui?: string;
          expires_on?: string;
          facts?: NonNullable<Json>;
          first_seen_at?: string;
          happened_on?: string;
          id?: string;
          kind?: string;
          last_seen_at?: string;
          source?: string;
          source_ref?: string;
          source_url?: string | null;
          strength?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'radar_signals_cui_fkey';
            columns: ['cui'];
            isOneToOne: false;
            referencedRelation: 'radar_organizations';
            referencedColumns: ['cui'];
          },
        ];
      };
      regeneration_job_items: {
        Row: {
          client_id: string;
          detail: string | null;
          job_id: string;
          missing: string[] | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          detail?: string | null;
          job_id: string;
          missing?: string[] | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          client_id?: string;
          detail?: string | null;
          job_id?: string;
          missing?: string[] | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'regeneration_job_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'regeneration_job_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'regeneration_job_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'regeneration_job_items_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'regeneration_job_items_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'regeneration_jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      regeneration_jobs: {
        Row: {
          done_count: number;
          failed_count: number;
          finished_at: string | null;
          id: string;
          organization_id: string;
          requested_at: string;
          requested_by: string | null;
          skipped_count: number;
          total_count: number;
          type_key: string;
        };
        ComputedFields: never;
        Insert: {
          done_count?: number;
          failed_count?: number;
          finished_at?: string | null;
          id?: string;
          organization_id: string;
          requested_at?: string;
          requested_by?: string | null;
          skipped_count?: number;
          total_count: number;
          type_key: string;
        };
        Update: {
          done_count?: number;
          failed_count?: number;
          finished_at?: string | null;
          id?: string;
          organization_id?: string;
          requested_at?: string;
          requested_by?: string | null;
          skipped_count?: number;
          total_count?: number;
          type_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'regeneration_jobs_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'regeneration_jobs_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      releases: {
        Row: {
          body: string;
          created_at: string;
          features: NonNullable<Json>;
          fixes: string[];
          headline: string;
          improvements: string[];
          lead: string | null;
          published_at: string;
          tag: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          features?: NonNullable<Json>;
          fixes?: string[];
          headline: string;
          improvements?: string[];
          lead?: string | null;
          published_at: string;
          tag: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          features?: NonNullable<Json>;
          fixes?: string[];
          headline?: string;
          improvements?: string[];
          lead?: string | null;
          published_at?: string;
          tag?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      risk_evaluations: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          exposed_persons: string | null;
          exposure: string;
          id: string;
          job_position_id: string | null;
          kind: Database['public']['Enums']['risk_evaluation_kind'];
          means_of_production: string | null;
          name: string | null;
          organization_id: string;
          updated_at: string;
          work_environment: string | null;
          work_task: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          exposed_persons?: string | null;
          exposure?: string;
          id?: string;
          job_position_id?: string | null;
          kind: Database['public']['Enums']['risk_evaluation_kind'];
          means_of_production?: string | null;
          name?: string | null;
          organization_id: string;
          updated_at?: string;
          work_environment?: string | null;
          work_task?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          exposed_persons?: string | null;
          exposure?: string;
          id?: string;
          job_position_id?: string | null;
          kind?: Database['public']['Enums']['risk_evaluation_kind'];
          means_of_production?: string | null;
          name?: string | null;
          organization_id?: string;
          updated_at?: string;
          work_environment?: string | null;
          work_task?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'risk_evaluations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_evaluations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_evaluations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'risk_evaluations_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_evaluations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_evaluations_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_evaluations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'risk_evaluations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_evaluations_position_in_client';
            columns: ['job_position_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'job_positions';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      risk_factors: {
        Row: {
          actions: string | null;
          client_id: string;
          component: Database['public']['Enums']['work_system_component'];
          created_at: string;
          created_by: string | null;
          deadline: string | null;
          description: string;
          evaluation_id: string;
          factor_group: string;
          gravity_class: number;
          id: string;
          observations: string | null;
          organization_id: string;
          probability_class: number;
          responsible_person: string | null;
          sort_order: number;
          source_profile_factor_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actions?: string | null;
          client_id: string;
          component: Database['public']['Enums']['work_system_component'];
          created_at?: string;
          created_by?: string | null;
          deadline?: string | null;
          description: string;
          evaluation_id: string;
          factor_group: string;
          gravity_class: number;
          id?: string;
          observations?: string | null;
          organization_id: string;
          probability_class: number;
          responsible_person?: string | null;
          sort_order: number;
          source_profile_factor_id?: string | null;
          updated_at?: string;
        };
        Update: {
          actions?: string | null;
          client_id?: string;
          component?: Database['public']['Enums']['work_system_component'];
          created_at?: string;
          created_by?: string | null;
          deadline?: string | null;
          description?: string;
          evaluation_id?: string;
          factor_group?: string;
          gravity_class?: number;
          id?: string;
          observations?: string | null;
          organization_id?: string;
          probability_class?: number;
          responsible_person?: string | null;
          sort_order?: number;
          source_profile_factor_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'risk_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'risk_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_factors_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_factors_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_factors_evaluation_in_client';
            columns: ['evaluation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'risk_evaluations';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'risk_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'risk_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_factors_source_profile_factor_in_organization';
            columns: ['source_profile_factor_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'evaluation_profile_factors';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      risk_zone_factors: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          factor_id: string;
          organization_id: string;
          zone_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          factor_id: string;
          organization_id: string;
          zone_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          factor_id?: string;
          organization_id?: string;
          zone_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'risk_zone_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_factor_in_client';
            columns: ['factor_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'risk_factors';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_factors_zone_in_client';
            columns: ['zone_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'risk_zones';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      risk_zone_ignored_factors: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          factor_id: string;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          factor_id: string;
          organization_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          factor_id?: string;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'risk_zone_ignored_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_factor_in_client';
            columns: ['factor_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'risk_factors';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'risk_zone_ignored_factors_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      risk_zones: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          location: string | null;
          measures: string | null;
          name: string;
          organization_id: string;
          updated_at: string;
          workplace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          location?: string | null;
          measures?: string | null;
          name: string;
          organization_id: string;
          updated_at?: string;
          workplace_id?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          location?: string | null;
          measures?: string | null;
          name?: string;
          organization_id?: string;
          updated_at?: string;
          workplace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'risk_zones_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zones_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zones_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'risk_zones_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zones_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_zones_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'risk_zones_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'risk_zones_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_zones_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'risk_zones_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      service_contract_sends: {
        Row: {
          document_id: string;
          id: string;
          note: string | null;
          organization_id: string;
          provider_message_id: string | null;
          return_expires_at: string | null;
          return_uploads: number;
          revision_id: string;
          sent_at: string;
          sent_by: string | null;
          sent_to: string;
          token_hash: string | null;
        };
        ComputedFields: never;
        Insert: {
          document_id: string;
          id?: string;
          note?: string | null;
          organization_id: string;
          provider_message_id?: string | null;
          return_expires_at?: string | null;
          return_uploads?: number;
          revision_id: string;
          sent_at?: string;
          sent_by?: string | null;
          sent_to: string;
          token_hash?: string | null;
        };
        Update: {
          document_id?: string;
          id?: string;
          note?: string | null;
          organization_id?: string;
          provider_message_id?: string | null;
          return_expires_at?: string | null;
          return_uploads?: number;
          revision_id?: string;
          sent_at?: string;
          sent_by?: string | null;
          sent_to?: string;
          token_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'service_contract_sends_document_fkey';
            columns: ['document_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'client_documents';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'service_contract_sends_document_fkey';
            columns: ['document_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'documents_behind';
            referencedColumns: ['document_id', 'organization_id'];
          },
          {
            foreignKeyName: 'service_contract_sends_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'service_contract_sends_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'service_contract_sends_revision_of_document';
            columns: ['revision_id', 'document_id'];
            isOneToOne: false;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id', 'document_id'];
          },
        ];
      };
      service_contracts: {
        Row: {
          client_id: string;
          contract_date: string;
          contract_number: number;
          created_at: string;
          created_by: string | null;
          duration_months: number;
          id: string;
          organization_id: string;
          renews_automatically: boolean;
          start_date: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          contract_date: string;
          contract_number: number;
          created_at?: string;
          created_by?: string | null;
          duration_months: number;
          id?: string;
          organization_id: string;
          renews_automatically?: boolean;
          start_date: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          client_id?: string;
          contract_date?: string;
          contract_number?: number;
          created_at?: string;
          created_by?: string | null;
          duration_months?: number;
          id?: string;
          organization_id?: string;
          renews_automatically?: boolean;
          start_date?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'service_contracts_client_fkey';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'service_contracts_client_fkey';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'service_contracts_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'service_contracts_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      setup_step_skips: {
        Row: {
          skipped_at: string;
          step: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          skipped_at?: string;
          step: string;
          user_id: string;
        };
        Update: {
          skipped_at?: string;
          step?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      signature_requests: {
        Row: {
          client_id: string | null;
          created_at: string;
          id: string;
          issued_at: string;
          issued_by: string | null;
          itm_report_signing_id: string | null;
          notified_at: string | null;
          organization_id: string;
          signer_account_id: string | null;
          signing_session_id: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          state: string;
          test_sheet_id: string | null;
          training_record_id: string | null;
          updated_at: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id?: string | null;
          created_at?: string;
          id?: string;
          issued_at?: string;
          issued_by?: string | null;
          itm_report_signing_id?: string | null;
          notified_at?: string | null;
          organization_id: string;
          signer_account_id?: string | null;
          signing_session_id?: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          state?: string;
          test_sheet_id?: string | null;
          training_record_id?: string | null;
          updated_at?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          client_id?: string | null;
          created_at?: string;
          id?: string;
          issued_at?: string;
          issued_by?: string | null;
          itm_report_signing_id?: string | null;
          notified_at?: string | null;
          organization_id?: string;
          signer_account_id?: string | null;
          signing_session_id?: string | null;
          slot?: Database['public']['Enums']['signer_slot'];
          state?: string;
          test_sheet_id?: string | null;
          training_record_id?: string | null;
          updated_at?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'signature_requests_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signature_requests_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signature_requests_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'signature_requests_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signature_requests_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'signature_requests_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'signature_requests_itm_report_signing_in_organization';
            columns: ['itm_report_signing_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'itm_report_signings';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'signature_requests_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'signature_requests_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signature_requests_record_of_client';
            columns: ['training_record_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'training_records';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'signature_requests_sheet_of_client';
            columns: ['test_sheet_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'test_sheets';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'signature_requests_signing_session_id_fkey';
            columns: ['signing_session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      signed_sheet_rows: {
        Row: {
          client_id: string;
          created_at: string;
          filled_at: string;
          filled_digest: string | null;
          id: string;
          printed_as_text: boolean;
          row_key: string;
          signed_sheet_id: string;
          test_result_id: string | null;
          training_record_id: string | null;
          void_noted_at: string | null;
          voided_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          filled_at?: string;
          filled_digest?: string | null;
          id?: string;
          printed_as_text?: boolean;
          row_key: string;
          signed_sheet_id: string;
          test_result_id?: string | null;
          training_record_id?: string | null;
          void_noted_at?: string | null;
          voided_at?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          filled_at?: string;
          filled_digest?: string | null;
          id?: string;
          printed_as_text?: boolean;
          row_key?: string;
          signed_sheet_id?: string;
          test_result_id?: string | null;
          training_record_id?: string | null;
          void_noted_at?: string | null;
          voided_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'signed_sheet_rows_record_of_client';
            columns: ['training_record_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'training_records';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheet_rows_result_of_client';
            columns: ['test_result_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'test_results';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheet_rows_sheet_of_client';
            columns: ['signed_sheet_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'signed_sheets';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      signed_sheets: {
        Row: {
          certified_at: string | null;
          client_id: string;
          created_at: string;
          digest: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          form_version: number;
          id: string;
          organization_id: string;
          row_capacity: number;
          rows_used: number;
          sequence: number;
          storage_path: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          certified_at?: string | null;
          client_id: string;
          created_at?: string;
          digest: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          form_version?: number;
          id?: string;
          organization_id: string;
          row_capacity: number;
          rows_used?: number;
          sequence?: number;
          storage_path: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          certified_at?: string | null;
          client_id?: string;
          created_at?: string;
          digest?: string;
          domain?: Database['public']['Enums']['training_domain'];
          employee_id?: string;
          form_version?: number;
          id?: string;
          organization_id?: string;
          row_capacity?: number;
          rows_used?: number;
          sequence?: number;
          storage_path?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'signed_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signed_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signed_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'signed_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signed_sheets_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'signed_sheets_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'signed_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'signed_sheets_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'signed_sheets_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      signing_identities: {
        Row: {
          account_id: string;
          certificate_pem: string;
          certificate_serial: string;
          created_at: string;
          id: string;
          key_version: number;
          not_after: string;
          not_before: string;
          private_key_encrypted: string;
          subject_name: string;
          superseded_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          certificate_pem: string;
          certificate_serial: string;
          created_at?: string;
          id?: string;
          key_version?: number;
          not_after: string;
          not_before: string;
          private_key_encrypted: string;
          subject_name: string;
          superseded_at?: string | null;
        };
        Update: {
          account_id?: string;
          certificate_pem?: string;
          certificate_serial?: string;
          created_at?: string;
          id?: string;
          key_version?: number;
          not_after?: string;
          not_before?: string;
          private_key_encrypted?: string;
          subject_name?: string;
          superseded_at?: string | null;
        };
        Relationships: [];
      };
      signing_session_items: {
        Row: {
          agreement_digest: string | null;
          agreement_employee_id: string | null;
          agreement_party: string | null;
          created_at: string;
          id: string;
          position: number;
          request_id: string | null;
          session_id: string;
          statement_digest: string | null;
          statement_id: string | null;
          statement_party: string | null;
        };
        ComputedFields: never;
        Insert: {
          agreement_digest?: string | null;
          agreement_employee_id?: string | null;
          agreement_party?: string | null;
          created_at?: string;
          id?: string;
          position: number;
          request_id?: string | null;
          session_id: string;
          statement_digest?: string | null;
          statement_id?: string | null;
          statement_party?: string | null;
        };
        Update: {
          agreement_digest?: string | null;
          agreement_employee_id?: string | null;
          agreement_party?: string | null;
          created_at?: string;
          id?: string;
          position?: number;
          request_id?: string | null;
          session_id?: string;
          statement_digest?: string | null;
          statement_id?: string | null;
          statement_party?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'signing_session_items_agreement_employee_id_fkey';
            columns: ['agreement_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id'];
          },
          {
            foreignKeyName: 'signing_session_items_agreement_employee_id_fkey';
            columns: ['agreement_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signing_session_items_agreement_employee_id_fkey';
            columns: ['agreement_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id'];
          },
          {
            foreignKeyName: 'signing_session_items_agreement_employee_id_fkey';
            columns: ['agreement_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id'];
          },
          {
            foreignKeyName: 'signing_session_items_agreement_employee_id_fkey';
            columns: ['agreement_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signing_session_items_request_id_fkey';
            columns: ['request_id'];
            isOneToOne: false;
            referencedRelation: 'signature_requests';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signing_session_items_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'signing_session_items_statement_id_fkey';
            columns: ['statement_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_statements';
            referencedColumns: ['id'];
          },
        ];
      };
      signing_sessions: {
        Row: {
          account_id: string;
          address: string;
          attempts: number;
          channel: string;
          client_ip: unknown;
          code_hash: string;
          code_sent_at: string;
          created_at: string;
          expires_at: string;
          id: string;
          participant_id: string | null;
          place: string;
          user_agent: string | null;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          address: string;
          attempts?: number;
          channel: string;
          client_ip?: unknown;
          code_hash: string;
          code_sent_at?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          participant_id?: string | null;
          place: string;
          user_agent?: string | null;
          verified_at?: string | null;
        };
        Update: {
          account_id?: string;
          address?: string;
          attempts?: number;
          channel?: string;
          client_ip?: unknown;
          code_hash?: string;
          code_sent_at?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          participant_id?: string | null;
          place?: string;
          user_agent?: string | null;
          verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'signing_sessions_participant_id_fkey';
            columns: ['participant_id'];
            isOneToOne: false;
            referencedRelation: 'client_participants';
            referencedColumns: ['id'];
          },
        ];
      };
      sms_code_grants: {
        Row: {
          actor: string;
          codes: number;
          created_at: string;
          id: number;
          organization_id: string;
          period_end: string;
          period_start: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          codes: number;
          created_at?: string;
          id?: never;
          organization_id: string;
          period_end: string;
          period_start: string;
          reason: string;
        };
        Update: {
          actor?: string;
          codes?: number;
          created_at?: string;
          id?: never;
          organization_id?: string;
          period_end?: string;
          period_start?: string;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'sms_code_grants_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'sms_code_grants_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      sms_sends: {
        Row: {
          counted: boolean;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['sms_kind'];
          organization_id: string;
          overage: boolean;
          period_end: string;
          period_start: string;
          provider_id: string | null;
          reported_at: string | null;
          sent_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          counted: boolean;
          created_at?: string;
          id?: string;
          kind: Database['public']['Enums']['sms_kind'];
          organization_id: string;
          overage?: boolean;
          period_end: string;
          period_start: string;
          provider_id?: string | null;
          reported_at?: string | null;
          sent_at?: string | null;
        };
        Update: {
          counted?: boolean;
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['sms_kind'];
          organization_id?: string;
          overage?: boolean;
          period_end?: string;
          period_start?: string;
          provider_id?: string | null;
          reported_at?: string | null;
          sent_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sms_sends_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'sms_sends_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      stripe_events: {
        Row: {
          alerted_at: string | null;
          attempted_at: string | null;
          attempts: number;
          error: string | null;
          given_up_at: string | null;
          id: string;
          processed_at: string | null;
          received_at: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          alerted_at?: string | null;
          attempted_at?: string | null;
          attempts?: number;
          error?: string | null;
          given_up_at?: string | null;
          id: string;
          processed_at?: string | null;
          received_at?: string;
          type: string;
        };
        Update: {
          alerted_at?: string | null;
          attempted_at?: string | null;
          attempts?: number;
          error?: string | null;
          given_up_at?: string | null;
          id?: string;
          processed_at?: string | null;
          received_at?: string;
          type?: string;
        };
        Relationships: [];
      };
      subscription_changes: {
        Row: {
          change: string;
          changed_at: string;
          details: NonNullable<Json>;
          id: number;
          organization_id: string;
          reason: string | null;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          change: string;
          changed_at?: string;
          details?: NonNullable<Json>;
          id?: never;
          organization_id: string;
          reason?: string | null;
          source: string;
        };
        Update: {
          change?: string;
          changed_at?: string;
          details?: NonNullable<Json>;
          id?: never;
          organization_id?: string;
          reason?: string | null;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscription_changes_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'subscription_changes_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      subscriptions: {
        Row: {
          access_until: string | null;
          billing_anchor_at: string | null;
          billing_interval: Database['public']['Enums']['billing_interval'] | null;
          created_at: string;
          current_period_end: string | null;
          employee_step: number | null;
          employees_over_step_since: string | null;
          first_paid_at: string | null;
          invoice_email: string | null;
          organization_id: string;
          plan: Database['public']['Enums']['subscription_plan'];
          price_version: string | null;
          status: Database['public']['Enums']['subscription_status'];
          stripe_account: string | null;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          tester_allowances: boolean;
          trial_ends_at: string | null;
          updated_at: string;
          employees_over_step_limit: number | null;
        };
        ComputedFields: 'employees_over_step_limit';
        Insert: {
          access_until?: string | null;
          billing_anchor_at?: string | null;
          billing_interval?: Database['public']['Enums']['billing_interval'] | null;
          created_at?: string;
          current_period_end?: string | null;
          employee_step?: number | null;
          employees_over_step_since?: string | null;
          first_paid_at?: string | null;
          invoice_email?: string | null;
          organization_id: string;
          plan: Database['public']['Enums']['subscription_plan'];
          price_version?: string | null;
          status: Database['public']['Enums']['subscription_status'];
          stripe_account?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          tester_allowances?: boolean;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Update: {
          access_until?: string | null;
          billing_anchor_at?: string | null;
          billing_interval?: Database['public']['Enums']['billing_interval'] | null;
          created_at?: string;
          current_period_end?: string | null;
          employee_step?: number | null;
          employees_over_step_since?: string | null;
          first_paid_at?: string | null;
          invoice_email?: string | null;
          organization_id?: string;
          plan?: Database['public']['Enums']['subscription_plan'];
          price_version?: string | null;
          status?: Database['public']['Enums']['subscription_status'];
          stripe_account?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          tester_allowances?: boolean;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: true;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'subscriptions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      template_version_legal_changes: {
        Row: {
          legal_change_id: string;
          template_version_id: string;
        };
        ComputedFields: never;
        Insert: {
          legal_change_id: string;
          template_version_id: string;
        };
        Update: {
          legal_change_id?: string;
          template_version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'template_version_legal_changes_legal_change_id_fkey';
            columns: ['legal_change_id'];
            isOneToOne: false;
            referencedRelation: 'legal_changes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'template_version_legal_changes_template_version_id_fkey';
            columns: ['template_version_id'];
            isOneToOne: false;
            referencedRelation: 'document_template_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'template_version_legal_changes_template_version_id_fkey';
            columns: ['template_version_id'];
            isOneToOne: false;
            referencedRelation: 'documents_behind';
            referencedColumns: ['newest_version_id'];
          },
        ];
      };
      test_attempt_keys: {
        Row: {
          attempt_id: string;
          created_at: string;
          key: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          attempt_id: string;
          created_at?: string;
          key: NonNullable<Json>;
        };
        Update: {
          attempt_id?: string;
          created_at?: string;
          key?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'test_attempt_keys_attempt_id_fkey';
            columns: ['attempt_id'];
            isOneToOne: true;
            referencedRelation: 'test_attempts';
            referencedColumns: ['id'];
          },
        ];
      };
      test_attempts: {
        Row: {
          client_address: unknown;
          client_id: string;
          created_at: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          finished_at: string | null;
          id: string;
          language: string;
          material_revision_id: string | null;
          organization_id: string;
          participant_id: string;
          passed: boolean | null;
          questions: NonNullable<Json>;
          score: number | null;
          started_at: string;
          test: Database['public']['Enums']['knowledge_test'];
          total: number;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_address?: unknown;
          client_id: string;
          created_at?: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          finished_at?: string | null;
          id?: string;
          language?: string;
          material_revision_id?: string | null;
          organization_id: string;
          participant_id: string;
          passed?: boolean | null;
          questions: NonNullable<Json>;
          score?: number | null;
          started_at?: string;
          test: Database['public']['Enums']['knowledge_test'];
          total: number;
          user_agent?: string | null;
        };
        Update: {
          client_address?: unknown;
          client_id?: string;
          created_at?: string;
          domain?: Database['public']['Enums']['training_domain'];
          employee_id?: string;
          finished_at?: string | null;
          id?: string;
          language?: string;
          material_revision_id?: string | null;
          organization_id?: string;
          participant_id?: string;
          passed?: boolean | null;
          questions?: NonNullable<Json>;
          score?: number | null;
          started_at?: string;
          test?: Database['public']['Enums']['knowledge_test'];
          total?: number;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'test_attempts_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_attempts_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_attempts_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'test_attempts_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_attempts_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_attempts_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_attempts_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_attempts_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_attempts_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_attempts_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_attempts_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_attempts_material_revision_in_organization';
            columns: ['material_revision_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_attempts_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'test_attempts_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_attempts_participant_of_client';
            columns: ['participant_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_participants';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      test_question_hides: {
        Row: {
          created_at: string;
          created_by: string | null;
          organization_id: string;
          question_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          organization_id: string;
          question_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          organization_id?: string;
          question_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'test_question_hides_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'test_question_hides_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_question_hides_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: false;
            referencedRelation: 'test_questions';
            referencedColumns: ['id'];
          },
        ];
      };
      test_questions: {
        Row: {
          citation: string | null;
          created_at: string;
          created_by: string | null;
          domain: Database['public']['Enums']['training_domain'];
          explanation: string | null;
          id: string;
          options: NonNullable<Json>;
          organization_id: string | null;
          position: number;
          replaces_question_id: string | null;
          test: Database['public']['Enums']['knowledge_test'];
          text: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          citation?: string | null;
          created_at?: string;
          created_by?: string | null;
          domain: Database['public']['Enums']['training_domain'];
          explanation?: string | null;
          id?: string;
          options: NonNullable<Json>;
          organization_id?: string | null;
          position: number;
          replaces_question_id?: string | null;
          test: Database['public']['Enums']['knowledge_test'];
          text: string;
          updated_at?: string;
        };
        Update: {
          citation?: string | null;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['training_domain'];
          explanation?: string | null;
          id?: string;
          options?: NonNullable<Json>;
          organization_id?: string | null;
          position?: number;
          replaces_question_id?: string | null;
          test?: Database['public']['Enums']['knowledge_test'];
          text?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'test_questions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'test_questions_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_questions_replaces_question_id_fkey';
            columns: ['replaces_question_id'];
            isOneToOne: false;
            referencedRelation: 'test_questions';
            referencedColumns: ['id'];
          },
        ];
      };
      test_results: {
        Row: {
          attempt_id: string | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          examiner_job_title: string | null;
          examiner_name: string | null;
          grade: string;
          id: string;
          material: string;
          organization_id: string;
          source: Database['public']['Enums']['test_result_source'];
          taken_on: string;
          test: Database['public']['Enums']['knowledge_test'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempt_id?: string | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          examiner_job_title?: string | null;
          examiner_name?: string | null;
          grade?: string;
          id?: string;
          material: string;
          organization_id: string;
          source: Database['public']['Enums']['test_result_source'];
          taken_on: string;
          test: Database['public']['Enums']['knowledge_test'];
          updated_at?: string;
        };
        Update: {
          attempt_id?: string | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['training_domain'];
          employee_id?: string;
          examiner_job_title?: string | null;
          examiner_name?: string | null;
          grade?: string;
          id?: string;
          material?: string;
          organization_id?: string;
          source?: Database['public']['Enums']['test_result_source'];
          taken_on?: string;
          test?: Database['public']['Enums']['knowledge_test'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'test_results_attempt_of_employee';
            columns: ['attempt_id', 'employee_id', 'domain', 'test'];
            isOneToOne: false;
            referencedRelation: 'test_attempts';
            referencedColumns: ['id', 'employee_id', 'domain', 'test'];
          },
          {
            foreignKeyName: 'test_results_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_results_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_results_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'test_results_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_results_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_results_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_results_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_results_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_results_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_results_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_results_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_results_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'test_results_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      test_sheet_signatures: {
        Row: {
          address: string | null;
          certificate_serial: string | null;
          channel: string | null;
          client_id: string;
          client_ip: unknown;
          code_sent_at: string | null;
          code_verified_at: string | null;
          created_at: string;
          digest_after: string | null;
          digest_before: string | null;
          id: string;
          marked_by: string | null;
          method: string;
          organization_id: string;
          request_id: string;
          signed_at: string;
          signer_account_id: string | null;
          signer_job_title: string | null;
          signer_name: string;
          signing_session_id: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          test_sheet_id: string;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          certificate_serial?: string | null;
          channel?: string | null;
          client_id: string;
          client_ip?: unknown;
          code_sent_at?: string | null;
          code_verified_at?: string | null;
          created_at?: string;
          digest_after?: string | null;
          digest_before?: string | null;
          id?: string;
          marked_by?: string | null;
          method: string;
          organization_id: string;
          request_id: string;
          signed_at?: string;
          signer_account_id?: string | null;
          signer_job_title?: string | null;
          signer_name: string;
          signing_session_id?: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          test_sheet_id: string;
          user_agent?: string | null;
        };
        Update: {
          address?: string | null;
          certificate_serial?: string | null;
          channel?: string | null;
          client_id?: string;
          client_ip?: unknown;
          code_sent_at?: string | null;
          code_verified_at?: string | null;
          created_at?: string;
          digest_after?: string | null;
          digest_before?: string | null;
          id?: string;
          marked_by?: string | null;
          method?: string;
          organization_id?: string;
          request_id?: string;
          signed_at?: string;
          signer_account_id?: string | null;
          signer_job_title?: string | null;
          signer_name?: string;
          signing_session_id?: string | null;
          slot?: Database['public']['Enums']['signer_slot'];
          test_sheet_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'test_sheet_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_request_of_slot';
            columns: ['request_id', 'test_sheet_id', 'slot'];
            isOneToOne: false;
            referencedRelation: 'signature_requests';
            referencedColumns: ['id', 'test_sheet_id', 'slot'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_sheet_of_client';
            columns: ['test_sheet_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'test_sheets';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_sheet_signatures_signing_session_id_fkey';
            columns: ['signing_session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      test_sheets: {
        Row: {
          certified_at: string | null;
          client_id: string;
          created_at: string;
          digest: string;
          employee_id: string;
          generated_at: string;
          id: string;
          organization_id: string;
          storage_path: string;
          test_result_id: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          certified_at?: string | null;
          client_id: string;
          created_at?: string;
          digest: string;
          employee_id: string;
          generated_at?: string;
          id?: string;
          organization_id: string;
          storage_path: string;
          test_result_id: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          certified_at?: string | null;
          client_id?: string;
          created_at?: string;
          digest?: string;
          employee_id?: string;
          generated_at?: string;
          id?: string;
          organization_id?: string;
          storage_path?: string;
          test_result_id?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'test_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'test_sheets_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheets_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_sheets_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'test_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'test_sheets_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'test_sheets_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'test_sheets_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'test_sheets_result_of_client';
            columns: ['test_result_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'test_results';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      training_records: {
        Row: {
          admitted_by_job_title: string | null;
          admitted_by_name: string | null;
          admitted_on: string | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          employee_id: string;
          id: string;
          occupation: string;
          organization_id: string;
          phase: Database['public']['Enums']['training_phase'];
          training_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admitted_by_job_title?: string | null;
          admitted_by_name?: string | null;
          admitted_on?: string | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          employee_id: string;
          id?: string;
          occupation: string;
          organization_id: string;
          phase: Database['public']['Enums']['training_phase'];
          training_id: string;
          updated_at?: string;
        };
        Update: {
          admitted_by_job_title?: string | null;
          admitted_by_name?: string | null;
          admitted_on?: string | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string;
          id?: string;
          occupation?: string;
          organization_id?: string;
          phase?: Database['public']['Enums']['training_phase'];
          training_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'training_records_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_records_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_records_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'training_records_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_records_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'training_records_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'training_records_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'training_records_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'training_records_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'training_records_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'training_records_employee_of_client';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'training_records_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'training_records_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_records_training_of_client';
            columns: ['training_id', 'client_id', 'phase'];
            isOneToOne: false;
            referencedRelation: 'training_list';
            referencedColumns: ['id', 'client_id', 'phase'];
          },
          {
            foreignKeyName: 'training_records_training_of_client';
            columns: ['training_id', 'client_id', 'phase'];
            isOneToOne: false;
            referencedRelation: 'trainings';
            referencedColumns: ['id', 'client_id', 'phase'];
          },
        ];
      };
      training_signatures: {
        Row: {
          address: string | null;
          certificate_serial: string | null;
          channel: string | null;
          client_id: string;
          client_ip: unknown;
          code_sent_at: string | null;
          code_verified_at: string | null;
          created_at: string;
          digest_after: string | null;
          digest_before: string | null;
          id: string;
          marked_by: string | null;
          method: string;
          organization_id: string;
          request_id: string;
          signed_at: string;
          signer_account_id: string | null;
          signer_job_title: string | null;
          signer_name: string;
          signing_session_id: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          training_record_id: string;
          user_agent: string | null;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          certificate_serial?: string | null;
          channel?: string | null;
          client_id: string;
          client_ip?: unknown;
          code_sent_at?: string | null;
          code_verified_at?: string | null;
          created_at?: string;
          digest_after?: string | null;
          digest_before?: string | null;
          id?: string;
          marked_by?: string | null;
          method: string;
          organization_id: string;
          request_id: string;
          signed_at?: string;
          signer_account_id?: string | null;
          signer_job_title?: string | null;
          signer_name: string;
          signing_session_id?: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          training_record_id: string;
          user_agent?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          address?: string | null;
          certificate_serial?: string | null;
          channel?: string | null;
          client_id?: string;
          client_ip?: unknown;
          code_sent_at?: string | null;
          code_verified_at?: string | null;
          created_at?: string;
          digest_after?: string | null;
          digest_before?: string | null;
          id?: string;
          marked_by?: string | null;
          method?: string;
          organization_id?: string;
          request_id?: string;
          signed_at?: string;
          signer_account_id?: string | null;
          signer_job_title?: string | null;
          signer_name?: string;
          signing_session_id?: string | null;
          slot?: Database['public']['Enums']['signer_slot'];
          training_record_id?: string;
          user_agent?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'training_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'training_signatures_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_signatures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'training_signatures_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'training_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'training_signatures_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'training_signatures_record_of_client';
            columns: ['training_record_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'training_records';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'training_signatures_request_of_slot';
            columns: ['request_id', 'training_record_id', 'slot'];
            isOneToOne: false;
            referencedRelation: 'signature_requests';
            referencedColumns: ['id', 'training_record_id', 'slot'];
          },
          {
            foreignKeyName: 'training_signatures_signing_session_id_fkey';
            columns: ['signing_session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      trainings: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          domain: Database['public']['Enums']['training_domain'];
          duration_minutes: number | null;
          held_on: string;
          id: string;
          material: string | null;
          notes: string | null;
          organization_id: string;
          phase: Database['public']['Enums']['training_phase'];
          source: Database['public']['Enums']['training_source'];
          supplementary_reason: Database['public']['Enums']['supplementary_training_reason'] | null;
          themes_revision_id: string | null;
          trainer_job_title: string | null;
          trainer_name: string | null;
          updated_at: string;
          verifier_job_title: string | null;
          verifier_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          domain: Database['public']['Enums']['training_domain'];
          duration_minutes?: number | null;
          held_on: string;
          id?: string;
          material?: string | null;
          notes?: string | null;
          organization_id: string;
          phase: Database['public']['Enums']['training_phase'];
          source?: Database['public']['Enums']['training_source'];
          supplementary_reason?:
            Database['public']['Enums']['supplementary_training_reason'] | null;
          themes_revision_id?: string | null;
          trainer_job_title?: string | null;
          trainer_name?: string | null;
          updated_at?: string;
          verifier_job_title?: string | null;
          verifier_name?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          domain?: Database['public']['Enums']['training_domain'];
          duration_minutes?: number | null;
          held_on?: string;
          id?: string;
          material?: string | null;
          notes?: string | null;
          organization_id?: string;
          phase?: Database['public']['Enums']['training_phase'];
          source?: Database['public']['Enums']['training_source'];
          supplementary_reason?:
            Database['public']['Enums']['supplementary_training_reason'] | null;
          themes_revision_id?: string | null;
          trainer_job_title?: string | null;
          trainer_name?: string | null;
          updated_at?: string;
          verifier_job_title?: string | null;
          verifier_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'trainings_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'trainings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'trainings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_themes_revision_in_organization';
            columns: ['themes_revision_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
      usage_extras: {
        Row: {
          ceiling_cents: number;
          kind: Database['public']['Enums']['usage_extra_kind'];
          organization_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ceiling_cents: number;
          kind: Database['public']['Enums']['usage_extra_kind'];
          organization_id: string;
          updated_at?: string;
        };
        Update: {
          ceiling_cents?: number;
          kind?: Database['public']['Enums']['usage_extra_kind'];
          organization_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'usage_extras_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'usage_extras_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      usage_notices: {
        Row: {
          kind: string;
          organization_id: string;
          period_start: string;
          sent_at: string;
        };
        ComputedFields: never;
        Insert: {
          kind: string;
          organization_id: string;
          period_start: string;
          sent_at?: string;
        };
        Update: {
          kind?: string;
          organization_id?: string;
          period_start?: string;
          sent_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'usage_notices_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'usage_notices_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      waitlist_subscribers: {
        Row: {
          confirmation_sent_at: string | null;
          confirmation_token_hash: string;
          confirmed_at: string | null;
          consent_version: string;
          created_at: string;
          email: string;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          confirmation_sent_at?: string | null;
          confirmation_token_hash: string;
          confirmed_at?: string | null;
          consent_version: string;
          created_at?: string;
          email: string;
          id?: string;
          updated_at?: string;
        };
        Update: {
          confirmation_sent_at?: string | null;
          confirmation_token_hash?: string;
          confirmed_at?: string | null;
          consent_version?: string;
          created_at?: string;
          email?: string;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      work_accident_cases: {
        Row: {
          client_id: string;
          closed_at: string | null;
          communication_completed_at: string | null;
          created_at: string;
          created_by: string | null;
          deleting_at: string | null;
          description: string;
          dossier_returned_on: string | null;
          ending: Database['public']['Enums']['work_accident_ending'];
          exact_place: string | null;
          fiam_answers: NonNullable<Json>;
          hours_worked: number | null;
          id: string;
          investigation_ended_on: string | null;
          itm_approval_received_on: string | null;
          itm_followup_at: string | null;
          itm_report_received_on: string | null;
          kind: Database['public']['Enums']['work_accident_kind'];
          last_closed_at: string | null;
          minor_dossier_requested: boolean;
          minor_statements_taken: boolean;
          missing_person_court_ruled: boolean;
          occurred_at: string;
          organization_id: string;
          outside_address: string | null;
          outside_company_name: string | null;
          outside_county_code: string | null;
          ownership_form: string | null;
          route_override: Database['public']['Enums']['work_accident_route'] | null;
          scene_changed: boolean;
          shifts_worked: number | null;
          start: Database['public']['Enums']['work_accident_start'];
          suggested_route: Database['public']['Enums']['work_accident_route'];
          unit_caen: string | null;
          updated_at: string;
          workplace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          closed_at?: string | null;
          communication_completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          deleting_at?: string | null;
          description: string;
          dossier_returned_on?: string | null;
          ending?: Database['public']['Enums']['work_accident_ending'];
          exact_place?: string | null;
          fiam_answers?: NonNullable<Json>;
          hours_worked?: number | null;
          id?: string;
          investigation_ended_on?: string | null;
          itm_approval_received_on?: string | null;
          itm_followup_at?: string | null;
          itm_report_received_on?: string | null;
          kind: Database['public']['Enums']['work_accident_kind'];
          last_closed_at?: string | null;
          minor_dossier_requested?: boolean;
          minor_statements_taken?: boolean;
          missing_person_court_ruled?: boolean;
          occurred_at: string;
          organization_id: string;
          outside_address?: string | null;
          outside_company_name?: string | null;
          outside_county_code?: string | null;
          ownership_form?: string | null;
          route_override?: Database['public']['Enums']['work_accident_route'] | null;
          scene_changed?: boolean;
          shifts_worked?: number | null;
          start: Database['public']['Enums']['work_accident_start'];
          suggested_route: Database['public']['Enums']['work_accident_route'];
          unit_caen?: string | null;
          updated_at?: string;
          workplace_id?: string | null;
        };
        Update: {
          client_id?: string;
          closed_at?: string | null;
          communication_completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          deleting_at?: string | null;
          description?: string;
          dossier_returned_on?: string | null;
          ending?: Database['public']['Enums']['work_accident_ending'];
          exact_place?: string | null;
          fiam_answers?: NonNullable<Json>;
          hours_worked?: number | null;
          id?: string;
          investigation_ended_on?: string | null;
          itm_approval_received_on?: string | null;
          itm_followup_at?: string | null;
          itm_report_received_on?: string | null;
          kind?: Database['public']['Enums']['work_accident_kind'];
          last_closed_at?: string | null;
          minor_dossier_requested?: boolean;
          minor_statements_taken?: boolean;
          missing_person_court_ruled?: boolean;
          occurred_at?: string;
          organization_id?: string;
          outside_address?: string | null;
          outside_company_name?: string | null;
          outside_county_code?: string | null;
          ownership_form?: string | null;
          route_override?: Database['public']['Enums']['work_accident_route'] | null;
          scene_changed?: boolean;
          shifts_worked?: number | null;
          start?: Database['public']['Enums']['work_accident_start'];
          suggested_route?: Database['public']['Enums']['work_accident_route'];
          unit_caen?: string | null;
          updated_at?: string;
          workplace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_cases_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_cases_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_cases_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_cases_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      work_accident_commission_members: {
        Row: {
          case_id: string;
          client_id: string;
          id: string;
          job_title: string | null;
          name: string | null;
          organization_id: string;
          role: Database['public']['Enums']['work_accident_commission_role'];
          sort_order: number;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          id?: string;
          job_title?: string | null;
          name?: string | null;
          organization_id: string;
          role: Database['public']['Enums']['work_accident_commission_role'];
          sort_order: number;
          user_id?: string | null;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          id?: string;
          job_title?: string | null;
          name?: string | null;
          organization_id?: string;
          role?: Database['public']['Enums']['work_accident_commission_role'];
          sort_order?: number;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_commission_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
        ];
      };
      work_accident_evidence_files: {
        Row: {
          case_id: string;
          client_id: string;
          created_at: string;
          deleting_at: string | null;
          dossier_section: string | null;
          explanation: string;
          id: string;
          locked_at: string | null;
          mime_type: string;
          organization_id: string;
          original_file_name: string;
          purpose: string | null;
          ready_at: string | null;
          replaces_id: string | null;
          report_number: string | null;
          report_received_on: string | null;
          sha256: string;
          size_bytes: number;
          storage_path: string | null;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          created_at?: string;
          deleting_at?: string | null;
          dossier_section?: string | null;
          explanation: string;
          id?: string;
          locked_at?: string | null;
          mime_type: string;
          organization_id: string;
          original_file_name: string;
          purpose?: string | null;
          ready_at?: string | null;
          replaces_id?: string | null;
          report_number?: string | null;
          report_received_on?: string | null;
          sha256: string;
          size_bytes: number;
          storage_path?: never;
          uploaded_by?: string | null;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          created_at?: string;
          deleting_at?: string | null;
          dossier_section?: string | null;
          explanation?: string;
          id?: string;
          locked_at?: string | null;
          mime_type?: string;
          organization_id?: string;
          original_file_name?: string;
          purpose?: string | null;
          ready_at?: string | null;
          replaces_id?: string | null;
          report_number?: string | null;
          report_received_on?: string | null;
          sha256?: string;
          size_bytes?: number;
          storage_path?: never;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_evidence_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_evidence_replaces';
            columns: ['replaces_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_evidence_files';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_incapacity_periods: {
        Row: {
          case_id: string;
          client_id: string;
          ended_on: string | null;
          id: string;
          organization_id: string;
          outcome: Database['public']['Enums']['work_accident_incapacity_outcome'] | null;
          started_on: string;
          victim_id: string;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          ended_on?: string | null;
          id?: string;
          organization_id: string;
          outcome?: Database['public']['Enums']['work_accident_incapacity_outcome'] | null;
          started_on: string;
          victim_id: string;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          ended_on?: string | null;
          id?: string;
          organization_id?: string;
          outcome?: Database['public']['Enums']['work_accident_incapacity_outcome'] | null;
          started_on?: string;
          victim_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_periods_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_periods_victim';
            columns: ['victim_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_victims';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_register_followups: {
        Row: {
          case_id: string;
          previous_consequence: Database['public']['Enums']['work_accident_consequence'];
          previous_fiam_answers: NonNullable<Json>;
          previous_periods: NonNullable<Json>;
          previous_worker_facts_override: NonNullable<Json>;
          started_at: string;
          victim_id: string;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          previous_consequence: Database['public']['Enums']['work_accident_consequence'];
          previous_fiam_answers: NonNullable<Json>;
          previous_periods: NonNullable<Json>;
          previous_worker_facts_override: NonNullable<Json>;
          started_at: string;
          victim_id: string;
        };
        Update: {
          case_id?: string;
          previous_consequence?: Database['public']['Enums']['work_accident_consequence'];
          previous_fiam_answers?: NonNullable<Json>;
          previous_periods?: NonNullable<Json>;
          previous_worker_facts_override?: NonNullable<Json>;
          started_at?: string;
          victim_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_register_followups_victim';
            columns: ['victim_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_victims';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_sending_documents: {
        Row: {
          case_id: string;
          client_id: string;
          id: string;
          organization_id: string;
          revision_id: string;
          sending_id: string;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          id?: string;
          organization_id: string;
          revision_id: string;
          sending_id: string;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          id?: string;
          organization_id?: string;
          revision_id?: string;
          sending_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_sending_documents_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_sending_documents_revision_id_fkey';
            columns: ['revision_id'];
            isOneToOne: false;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_accident_sending_documents_revision_id_fkey';
            columns: ['revision_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['revision_id'];
          },
          {
            foreignKeyName: 'work_accident_sending_documents_sending';
            columns: ['sending_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_sendings';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_sending_files: {
        Row: {
          case_id: string;
          client_id: string;
          evidence_file_id: string;
          id: string;
          organization_id: string;
          sending_id: string;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          evidence_file_id: string;
          id?: string;
          organization_id: string;
          sending_id: string;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          evidence_file_id?: string;
          id?: string;
          organization_id?: string;
          sending_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_sending_files_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_sending_files_evidence';
            columns: ['evidence_file_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_evidence_files';
            referencedColumns: ['id', 'case_id'];
          },
          {
            foreignKeyName: 'work_accident_sending_files_sending';
            columns: ['sending_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_sendings';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_sendings: {
        Row: {
          answer: Database['public']['Enums']['work_accident_sending_answer'] | null;
          answer_note: string | null;
          case_id: string;
          channel: Database['public']['Enums']['work_accident_sending_channel'];
          client_id: string;
          created_at: string;
          id: string;
          organization_id: string;
          recipient: string;
          registration_number: string | null;
          sent_on: string;
          step: Database['public']['Enums']['work_accident_step_key'];
          victim_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          answer?: Database['public']['Enums']['work_accident_sending_answer'] | null;
          answer_note?: string | null;
          case_id: string;
          channel: Database['public']['Enums']['work_accident_sending_channel'];
          client_id: string;
          created_at?: string;
          id?: string;
          organization_id: string;
          recipient: string;
          registration_number?: string | null;
          sent_on: string;
          step: Database['public']['Enums']['work_accident_step_key'];
          victim_id?: string | null;
        };
        Update: {
          answer?: Database['public']['Enums']['work_accident_sending_answer'] | null;
          answer_note?: string | null;
          case_id?: string;
          channel?: Database['public']['Enums']['work_accident_sending_channel'];
          client_id?: string;
          created_at?: string;
          id?: string;
          organization_id?: string;
          recipient?: string;
          registration_number?: string | null;
          sent_on?: string;
          step?: Database['public']['Enums']['work_accident_step_key'];
          victim_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_sendings_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_sendings_victim';
            columns: ['victim_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_victims';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_statement_signatures: {
        Row: {
          address: string;
          attested_original_digest: string | null;
          attested_original_path: string | null;
          case_id: string;
          certificate_serial: string;
          channel: string;
          client_id: string;
          client_ip: unknown;
          code_sent_at: string;
          code_verified_at: string;
          created_at: string;
          digest_after: string;
          digest_before: string;
          document: string;
          id: string;
          organization_id: string;
          party: string;
          printed_data: NonNullable<Json>;
          signed_at: string;
          signer_account_id: string;
          signer_name: string;
          signing_session_id: string;
          statement_id: string;
          storage_path: string;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          attested_original_digest?: string | null;
          attested_original_path?: string | null;
          case_id: string;
          certificate_serial: string;
          channel: string;
          client_id: string;
          client_ip?: unknown;
          code_sent_at: string;
          code_verified_at: string;
          created_at?: string;
          digest_after: string;
          digest_before: string;
          document: string;
          id?: string;
          organization_id: string;
          party: string;
          printed_data: NonNullable<Json>;
          signed_at?: string;
          signer_account_id: string;
          signer_name: string;
          signing_session_id: string;
          statement_id: string;
          storage_path: string;
          user_agent?: string | null;
        };
        Update: {
          address?: string;
          attested_original_digest?: string | null;
          attested_original_path?: string | null;
          case_id?: string;
          certificate_serial?: string;
          channel?: string;
          client_id?: string;
          client_ip?: unknown;
          code_sent_at?: string;
          code_verified_at?: string;
          created_at?: string;
          digest_after?: string;
          digest_before?: string;
          document?: string;
          id?: string;
          organization_id?: string;
          party?: string;
          printed_data?: NonNullable<Json>;
          signed_at?: string;
          signer_account_id?: string;
          signer_name?: string;
          signing_session_id?: string;
          statement_id?: string;
          storage_path?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_statement_signatures_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_statement_signatures_signing_session_id_fkey';
            columns: ['signing_session_id'];
            isOneToOne: false;
            referencedRelation: 'signing_sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_accident_statement_signatures_statement';
            columns: ['statement_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_statements';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_statements: {
        Row: {
          case_id: string;
          client_id: string;
          correction_note: string | null;
          correction_reported_at: string | null;
          declared_details: NonNullable<Json>;
          employee_id: string | null;
          filed_at: string | null;
          filed_by: string | null;
          form: string | null;
          id: string;
          id_document_issued_on: string | null;
          id_document_issuer: string | null;
          id_document_number: string | null;
          id_document_series: string | null;
          id_document_type: Database['public']['Enums']['work_accident_id_document_type'] | null;
          id_photo_deleted_at: string | null;
          id_photo_path: string | null;
          missing_worker_fields: Json | null;
          notified_at: string | null;
          notified_channel: string | null;
          organization_id: string;
          outside_employer_name: string | null;
          outside_name: string | null;
          page_count: number | null;
          paper_original_path: string | null;
          paper_received_at: string | null;
          parent_one_first_name: string | null;
          parent_two_first_name: string | null;
          requested_at: string;
          requested_by: string | null;
          role: Database['public']['Enums']['work_accident_statement_role'];
          signature_evidence_path: string | null;
          signed_at: string | null;
          signed_pdf_path: string | null;
          state: Database['public']['Enums']['work_accident_statement_state'];
          statement_text: string | null;
          storage_prefix: string | null;
          typed_copy_path: string | null;
          victim_id: string | null;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          correction_note?: string | null;
          correction_reported_at?: string | null;
          declared_details?: NonNullable<Json>;
          employee_id?: string | null;
          filed_at?: string | null;
          filed_by?: string | null;
          form?: string | null;
          id?: string;
          id_document_issued_on?: string | null;
          id_document_issuer?: string | null;
          id_document_number?: string | null;
          id_document_series?: string | null;
          id_document_type?: Database['public']['Enums']['work_accident_id_document_type'] | null;
          id_photo_deleted_at?: string | null;
          id_photo_path?: string | null;
          missing_worker_fields?: Json | null;
          notified_at?: string | null;
          notified_channel?: string | null;
          organization_id: string;
          outside_employer_name?: string | null;
          outside_name?: string | null;
          page_count?: number | null;
          paper_original_path?: string | null;
          paper_received_at?: string | null;
          parent_one_first_name?: string | null;
          parent_two_first_name?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          role: Database['public']['Enums']['work_accident_statement_role'];
          signature_evidence_path?: string | null;
          signed_at?: string | null;
          signed_pdf_path?: string | null;
          state?: Database['public']['Enums']['work_accident_statement_state'];
          statement_text?: string | null;
          storage_prefix?: never;
          typed_copy_path?: string | null;
          victim_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          correction_note?: string | null;
          correction_reported_at?: string | null;
          declared_details?: NonNullable<Json>;
          employee_id?: string | null;
          filed_at?: string | null;
          filed_by?: string | null;
          form?: string | null;
          id?: string;
          id_document_issued_on?: string | null;
          id_document_issuer?: string | null;
          id_document_number?: string | null;
          id_document_series?: string | null;
          id_document_type?: Database['public']['Enums']['work_accident_id_document_type'] | null;
          id_photo_deleted_at?: string | null;
          id_photo_path?: string | null;
          missing_worker_fields?: Json | null;
          notified_at?: string | null;
          notified_channel?: string | null;
          organization_id?: string;
          outside_employer_name?: string | null;
          outside_name?: string | null;
          page_count?: number | null;
          paper_original_path?: string | null;
          paper_received_at?: string | null;
          parent_one_first_name?: string | null;
          parent_two_first_name?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          role?: Database['public']['Enums']['work_accident_statement_role'];
          signature_evidence_path?: string | null;
          signed_at?: string | null;
          signed_pdf_path?: string | null;
          state?: Database['public']['Enums']['work_accident_statement_state'];
          statement_text?: string | null;
          storage_prefix?: never;
          typed_copy_path?: string | null;
          victim_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_statements_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_statements_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_statements_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_statements_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_statements_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_statements_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_statements_victim';
            columns: ['victim_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_victims';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_steps: {
        Row: {
          case_id: string;
          client_id: string;
          completed_at: string | null;
          extended_due_on: string | null;
          id: string;
          note: string | null;
          organization_id: string;
          step: Database['public']['Enums']['work_accident_step_key'];
          victim_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          completed_at?: string | null;
          extended_due_on?: string | null;
          id?: string;
          note?: string | null;
          organization_id: string;
          step: Database['public']['Enums']['work_accident_step_key'];
          victim_id?: string | null;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          completed_at?: string | null;
          extended_due_on?: string | null;
          id?: string;
          note?: string | null;
          organization_id?: string;
          step?: Database['public']['Enums']['work_accident_step_key'];
          victim_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_steps_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_steps_victim';
            columns: ['victim_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_victims';
            referencedColumns: ['id', 'case_id'];
          },
        ];
      };
      work_accident_victims: {
        Row: {
          case_id: string;
          client_id: string;
          consequence: Database['public']['Enums']['work_accident_consequence'];
          created_at: string;
          employee_id: string | null;
          fiam_answers: NonNullable<Json>;
          id: string;
          organization_id: string;
          outside_cnp: string | null;
          outside_employer_name: string | null;
          outside_name: string | null;
          registering_employer_name: string | null;
          worker_facts_override: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          client_id: string;
          consequence: Database['public']['Enums']['work_accident_consequence'];
          created_at?: string;
          employee_id?: string | null;
          fiam_answers?: NonNullable<Json>;
          id?: string;
          organization_id: string;
          outside_cnp?: string | null;
          outside_employer_name?: string | null;
          outside_name?: string | null;
          registering_employer_name?: string | null;
          worker_facts_override?: NonNullable<Json>;
        };
        Update: {
          case_id?: string;
          client_id?: string;
          consequence?: Database['public']['Enums']['work_accident_consequence'];
          created_at?: string;
          employee_id?: string | null;
          fiam_answers?: NonNullable<Json>;
          id?: string;
          organization_id?: string;
          outside_cnp?: string | null;
          outside_employer_name?: string | null;
          outside_name?: string | null;
          registering_employer_name?: string | null;
          worker_facts_override?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'work_accident_victims_case';
            columns: ['case_id', 'client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'work_accident_cases';
            referencedColumns: ['id', 'client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'work_accident_victims_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_duty_acknowledgement_states';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_victims_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_victims_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_test_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_victims_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employee_training_status';
            referencedColumns: ['employee_id', 'client_id'];
          },
          {
            foreignKeyName: 'work_accident_victims_employee';
            columns: ['employee_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
    };
    Views: {
      client_list: {
        Row: {
          address_line: string | null;
          archived_at: string | null;
          caen_code: string | null;
          client_since: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          contract_ending_within_60_days: boolean | null;
          county_code: string | null;
          created_at: string;
          cui: string;
          current_employee_count: number | null;
          declared_employee_count: number | null;
          documentation_generated_type_keys: string[] | null;
          documentation_issued_count: number | null;
          documentation_last_generated_at: string | null;
          documentation_state: Database['public']['Enums']['documentation_state'] | null;
          documentation_total_count: number | null;
          documents_behind: boolean | null;
          fire_safety_generated_type_keys: string[] | null;
          fire_safety_issued_count: number | null;
          fire_safety_last_generated_at: string | null;
          fire_safety_state: Database['public']['Enums']['documentation_state'] | null;
          fire_safety_total_count: number | null;
          id: string;
          legal_name: string;
          legal_representative_name: string | null;
          locality: string | null;
          missing_basic_data: boolean | null;
          next_training_due_on: string | null;
          promoted_at: string | null;
          search_text: string | null;
          signatures_pending_count: number | null;
          stage: Database['public']['Enums']['client_stage'];
          tests_pending_count: number | null;
          trade_register_number: string | null;
          training_attention_count: number | null;
          training_due_count: number | null;
          training_employee_count: number | null;
          training_flagged_count: number | null;
          training_overdue_count: number | null;
          training_rank: number | null;
          training_untrained_count: number | null;
          updated_at: string;
          vat_payer: boolean;
        };
        ComputedFields: never;
        Relationships: [];
      };
      client_workplace_list: {
        Row: {
          activity: string | null;
          address_line: string | null;
          archived_at: string | null;
          assembly_point: string | null;
          client_id: string;
          combustible_materials: string | null;
          county_code: string | null;
          created_at: string;
          current_employee_count: number | null;
          extinguisher_norm: Database['public']['Enums']['fire_extinguisher_norm'] | null;
          fire_risk_equipment: string | null;
          floor_area_m2: number | null;
          id: string;
          ignition_sources: string | null;
          is_registered_office: boolean;
          kind: Database['public']['Enums']['workplace_kind'];
          lighting_kind: string | null;
          locality: string | null;
          name: string;
          office_has_activity: boolean;
          organization_id: string;
          other_sanitary_facilities: string | null;
          room_height_m: number | null;
          room_length_m: number | null;
          room_size_varies: boolean | null;
          room_width_m: number | null;
          sanitary_facilities: string[] | null;
          specific_measures: string | null;
          sufficient_lighting: boolean | null;
          updated_at: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_workplaces_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_workplaces_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_workplaces_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      clients_missing_basic_data: {
        Row: {
          client_id: string;
          client_name: string;
          missing: string[] | null;
          organization_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'clients_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'clients_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      dashboard_summary: {
        Row: {
          active_clients: number | null;
          clients_missing_data: number | null;
          contracts_ending_within_60_days: number | null;
          contracts_received_to_confirm: number | null;
          documents_behind: number | null;
          drafts_to_issue: number | null;
          employee_signatures_oldest_issued_at: string | null;
          employee_signatures_pending: number | null;
          employees: number | null;
          next_due_count: number | null;
          next_due_on: string | null;
          organization_id: string;
          ssm_current: number | null;
          ssm_due: number | null;
          ssm_overdue: number | null;
          ssm_untrained: number | null;
          su_current: number | null;
          su_due: number | null;
          su_overdue: number | null;
          su_untrained: number | null;
          tests_pending: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      documents_behind: {
        Row: {
          behind_template: boolean | null;
          client_id: string;
          client_name: string;
          document_id: string;
          edited_draft: boolean | null;
          instruction_changes: Json | null;
          newest_kind: string;
          newest_note: string | null;
          newest_version: number;
          newest_version_id: string;
          organization_id: string;
          revision_issue_date: string | null;
          revision_status: Database['public']['Enums']['document_revision_status'];
          revision_version: number;
          template_title: string;
          type_key: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'client_documents_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'client_documents_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_documents_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'client_documents_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'client_documents_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_duty_acknowledgement_states: {
        Row: {
          annex_changed: boolean | null;
          annex_fingerprint: string | null;
          annex_number: number | null;
          client_id: string;
          document_id: string | null;
          employee_id: string;
          issue_date: string | null;
          organization_id: string;
          position_name: string | null;
          record_id: string | null;
          revision_id: string | null;
          roles: Json | null;
          roles_changed: boolean | null;
          state: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_list: {
        Row: {
          archived_at: string | null;
          client_archived_at: string | null;
          client_id: string;
          client_name: string;
          client_stage: Database['public']['Enums']['client_stage'];
          created_at: string;
          duties_acknowledgement_state: string | null;
          email: string | null;
          employee_number: string | null;
          first_name: string;
          hired_at: string;
          id: string;
          job_position_id: string;
          job_position_name: string;
          job_title: string;
          last_name: string;
          organization_id: string;
          phone: string | null;
          portal_address: string | null;
          portal_administrator: boolean | null;
          portal_channel: string | null;
          portal_expires_at: string | null;
          portal_invitation_id: string | null;
          portal_language: string | null;
          portal_participant_id: string | null;
          portal_rank: number | null;
          portal_revoked_at: string | null;
          portal_since: string | null;
          portal_state: string | null;
          search_name: string | null;
          signatures_pending_count: number | null;
          ssm_test_state: Database['public']['Enums']['test_state'] | null;
          ssm_training_due_on: string | null;
          ssm_training_rank: number | null;
          ssm_training_state: Database['public']['Enums']['training_state'] | null;
          status: Database['public']['Enums']['employee_status'];
          su_test_state: Database['public']['Enums']['test_state'] | null;
          su_training_due_on: string | null;
          su_training_rank: number | null;
          su_training_state: Database['public']['Enums']['training_state'] | null;
          terminated_at: string | null;
          updated_at: string;
          workplace_id: string | null;
          workplace_name: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_job_position_in_client';
            columns: ['job_position_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'job_positions';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplace_list';
            referencedColumns: ['id', 'client_id'];
          },
          {
            foreignKeyName: 'employees_workplace_in_client';
            columns: ['workplace_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'client_workplaces';
            referencedColumns: ['id', 'client_id'];
          },
        ];
      };
      employee_test_status: {
        Row: {
          client_id: string;
          employee_id: string;
          organization_id: string;
          ssm_awaiting_test: Database['public']['Enums']['knowledge_test'] | null;
          ssm_hiring_trained_on: string | null;
          ssm_last_passed_on: string | null;
          ssm_state: Database['public']['Enums']['test_state'] | null;
          su_awaiting_test: Database['public']['Enums']['knowledge_test'] | null;
          su_due_on: string | null;
          su_hiring_trained_on: string | null;
          su_last_passed_on: string | null;
          su_state: Database['public']['Enums']['test_state'] | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_training_status: {
        Row: {
          client_id: string;
          employee_id: string;
          organization_id: string;
          ssm_due_on: string | null;
          ssm_has_hiring_training: boolean | null;
          ssm_interval_months: number | null;
          ssm_interval_source: string | null;
          ssm_last_periodic_on: string | null;
          ssm_state: Database['public']['Enums']['training_state'] | null;
          ssm_workplace_trained_on: string | null;
          su_due_on: string | null;
          su_has_hiring_training: boolean | null;
          su_interval_months: number | null;
          su_interval_source: string | null;
          su_last_periodic_on: string | null;
          su_state: Database['public']['Enums']['training_state'] | null;
          su_workplace_trained_on: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'employees_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'employees_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      evaluation_profile_list: {
        Row: {
          archived_at: string | null;
          client_count: number | null;
          created_at: string;
          exposure: string | null;
          factor_count: number | null;
          global_risk_level: number | null;
          id: string;
          in_use: boolean | null;
          means_of_production: string | null;
          name: string;
          organization_id: string;
          search_text: string | null;
          sheet_count: number | null;
          unacceptable_factor_count: number;
          updated_at: string;
          work_environment: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'evaluation_profiles_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'evaluation_profiles_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      instruction_module_list: {
        Row: {
          applied_count: number | null;
          archived_at: string | null;
          client_count: number | null;
          created_at: string;
          domain: Database['public']['Enums']['instruction_domain'];
          id: string;
          module_group: Database['public']['Enums']['instruction_module_group'];
          organization_id: string;
          position_count: number | null;
          search_text: string | null;
          title: string;
          updated_at: string;
          version_article_count: number;
          version_created_at: string;
          version_id: string;
          version_number: number;
          version_text_hash: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'instruction_modules_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'instruction_modules_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_list: {
        Row: {
          address_line: string | null;
          archived_at: string | null;
          caen_code: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          county_code: string | null;
          created_at: string;
          cui: string;
          current_employee_count: number | null;
          declared_employee_count: number | null;
          id: string;
          legal_name: string;
          legal_representative_name: string | null;
          locality: string | null;
          promoted_at: string | null;
          search_text: string | null;
          service_contract_return_expires_at: string | null;
          service_contract_state: Database['public']['Enums']['service_contract_state'] | null;
          service_contract_state_at: string | null;
          stage: Database['public']['Enums']['client_stage'];
          trade_register_number: string | null;
          updated_at: string;
          vat_payer: boolean;
        };
        ComputedFields: never;
        Relationships: [];
      };
      release_list: {
        Row: {
          features: NonNullable<Json>;
          fixes: string[];
          headline: string;
          improvements: string[];
          lead: string | null;
          published_at: string;
          tag: string;
          unread: boolean | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      signature_list: {
        Row: {
          client_id: string | null;
          client_name: string | null;
          day: string | null;
          domain: Database['public']['Enums']['training_domain'] | null;
          id: string | null;
          issued_at: string | null;
          kind: string | null;
          organization_id: string | null;
          phase: Database['public']['Enums']['training_phase'] | null;
          requests: Json | null;
          search_names: string | null;
          semester_half: number | null;
          semester_year: number | null;
          signature_count: number | null;
          signer_account_id: string | null;
          slots: string[] | null;
          subject: string | null;
          test: Database['public']['Enums']['knowledge_test'] | null;
          worker_count: number | null;
          workers: Json | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      training_list: {
        Row: {
          attendee_count: number | null;
          client_id: string;
          created_at: string;
          domain: Database['public']['Enums']['training_domain'];
          duration_minutes: number | null;
          has_signatures: boolean | null;
          held_on: string;
          id: string;
          material: string | null;
          notes: string | null;
          organization_id: string;
          pending_signer_count: number | null;
          pending_trainee_count: number | null;
          phase: Database['public']['Enums']['training_phase'];
          printed: boolean | null;
          search_names: string | null;
          signature_state: string | null;
          signed: boolean | null;
          source: Database['public']['Enums']['training_source'];
          supplementary_reason: Database['public']['Enums']['supplementary_training_reason'] | null;
          themes_revision_id: string | null;
          trainer_job_title: string | null;
          trainer_name: string | null;
          updated_at: string;
          verifier_job_title: string | null;
          verifier_name: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'client_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id'];
          },
          {
            foreignKeyName: 'trainings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'lead_list';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['id', 'organization_id'];
          },
          {
            foreignKeyName: 'trainings_client_in_organization';
            columns: ['client_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'clients_missing_basic_data';
            referencedColumns: ['client_id', 'organization_id'];
          },
          {
            foreignKeyName: 'trainings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'dashboard_summary';
            referencedColumns: ['organization_id'];
          },
          {
            foreignKeyName: 'trainings_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trainings_themes_revision_in_organization';
            columns: ['themes_revision_id', 'organization_id'];
            isOneToOne: false;
            referencedRelation: 'document_revisions';
            referencedColumns: ['id', 'organization_id'];
          },
        ];
      };
    };
    Functions: {
      abandon_import: { Args: { p_import_id: string }; Returns: undefined };
      accept_invitation_as: {
        Args: {
          accepted_terms_version: string;
          accepting_user_id: string;
          invitation_token_hash: string;
          new_full_name: string;
        };
        Returns: string;
      };
      accept_organization_invitation: {
        Args: {
          accepted_terms_version?: string;
          invitation_token_hash: string;
          new_full_name?: string;
        };
        Returns: string;
      };
      accept_participant_invitations: { Args: Record<PropertyKey, never>; Returns: number };
      access_at: {
        Args: { access_until: string };
        Returns: Database['public']['Enums']['access_level'];
      };
      acknowledge_releases: { Args: { through: string }; Returns: string };
      active_test_questions: {
        Args: {
          p_domain: Database['public']['Enums']['training_domain'];
          p_organization_id: string;
          p_test: Database['public']['Enums']['knowledge_test'];
        };
        Returns: {
          citation: string | null;
          created_at: string;
          created_by: string | null;
          domain: Database['public']['Enums']['training_domain'];
          explanation: string | null;
          id: string;
          options: NonNullable<Json>;
          organization_id: string | null;
          position: number;
          replaces_question_id: string | null;
          test: Database['public']['Enums']['knowledge_test'];
          text: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'test_questions';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      add_imported_profile_factor: {
        Args: {
          p_factor: Json;
          p_organization_id: string;
          p_profile_id: string;
          p_sort_order: number;
          p_user: string;
        };
        Returns: string;
      };
      add_work_accident_sending:
        | {
            Args: {
              p_case_id: string;
              p_client_id: string;
              p_evidence_file_ids: string[];
              p_expected_updated_at: string;
              p_sending: Json;
            };
            Returns: string;
          }
        | {
            Args: {
              p_case_id: string;
              p_client_id: string;
              p_document_revision_ids: string[];
              p_evidence_file_ids: string[];
              p_expected_updated_at: string;
              p_sending: Json;
            };
            Returns: string;
          };
      admin_accounts: {
        Args: { p_user_ids: string[] };
        Returns: {
          email: string;
          full_name: string;
          organization_id: string;
          organization_name: string;
          role: Database['public']['Enums']['organization_role'];
          user_id: string;
        }[];
      };
      admin_business_numbers: {
        Args: { p_include_tests?: boolean; p_now?: string };
        Returns: Json;
      };
      admin_link_legal_change: {
        Args: { p_change_id: string; p_template_version_id: string };
        Returns: {
          act_id: string;
          amended_units: Json | null;
          amending_act: string | null;
          amending_acts: Json | null;
          assessed_at: string | null;
          compared_with: string | null;
          consolidated_on: string;
          id: string;
          outcome: string | null;
          resolution: string;
          resolved_at: string | null;
          resolved_by_note: string | null;
          review: Json | null;
          seen_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'legal_changes';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      admin_list_imports: {
        Args: {
          p_has_copy?: boolean;
          p_kind?: Database['public']['Enums']['import_kind'];
          p_limit?: number;
          p_offset?: number;
          p_reported?: boolean;
          p_status?: string;
        };
        Returns: {
          copy_completed_at: string;
          copy_expires_at: string;
          copy_removed_at: string;
          copy_written_at: string;
          cost_usd: number;
          created_at: string;
          ended_at: string;
          import_id: string;
          incomplete_part_copies: number;
          kind: Database['public']['Enums']['import_kind'];
          organization_id: string;
          organization_name: string;
          part_copies: number;
          quality: Json;
          reading_flags: Json;
          reading_version: Json;
          reported_at: string;
          row_deleted: boolean;
          status: Database['public']['Enums']['import_status'];
          total: number;
        }[];
      };
      admin_list_members: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string };
        Returns: {
          email: string;
          full_name: string;
          has_mfa: boolean;
          last_sign_in_at: string;
          organization_id: string;
          organization_name: string;
          role: Database['public']['Enums']['organization_role'];
          subscription_plan: Database['public']['Enums']['subscription_plan'];
          subscription_status: Database['public']['Enums']['subscription_status'];
          total: number;
          user_id: string;
        }[];
      };
      admin_record_verified_form: {
        Args: { p_act_id: string; p_consolidated_on: string };
        Returns: {
          anchors_consolidated_on: string | null;
          anchors_read_at: string | null;
          article_anchors: Json | null;
          checked_by_hand_on: string | null;
          created_at: string;
          id: string;
          last_amending_act: string | null;
          last_checked_at: string | null;
          last_consolidated_on: string | null;
          name: string;
          portal_id: number | null;
          portal_status: string | null;
          updated_at: string;
          verified_consolidated_on: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'legal_acts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      admin_resolve_legal_change_no_impact: {
        Args: { p_change_id: string; p_note: string };
        Returns: {
          act_id: string;
          amended_units: Json | null;
          amending_act: string | null;
          amending_acts: Json | null;
          assessed_at: string | null;
          compared_with: string | null;
          consolidated_on: string;
          id: string;
          outcome: string | null;
          resolution: string;
          resolved_at: string | null;
          resolved_by_note: string | null;
          review: Json | null;
          seen_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'legal_changes';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      answer_test_attempt: {
        Args: { p_attempt_id: string; p_chosen: number[]; p_question_index: number };
        Returns: {
          client_address: unknown;
          client_id: string;
          created_at: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          finished_at: string | null;
          id: string;
          language: string;
          material_revision_id: string | null;
          organization_id: string;
          participant_id: string;
          passed: boolean | null;
          questions: NonNullable<Json>;
          score: number | null;
          started_at: string;
          test: Database['public']['Enums']['knowledge_test'];
          total: number;
          user_agent: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'test_attempts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      apply_client_import: {
        Args: { p_expected_version: number; p_import_id: string; p_payload: Json };
        Returns: Json;
      };
      apply_employee_import: {
        Args: { p_expected_version: number; p_import_id: string; p_payload: Json };
        Returns: Json;
      };
      apply_evaluation_profile: {
        Args: { p_evaluation_id: string; p_profile_id: string };
        Returns: number;
      };
      apply_instruction_import: {
        Args: {
          p_expected_version: number;
          p_import_id: string;
          p_part: Database['public']['Enums']['import_library_part'];
          p_payload: Json;
        };
        Returns: Json;
      };
      apply_risk_import: {
        Args: {
          p_expected_version: number;
          p_import_id: string;
          p_part: Database['public']['Enums']['import_library_part'];
          p_payload: Json;
        };
        Returns: Json;
      };
      auth_user_id_by_address: { Args: { p_address: string; p_channel: string }; Returns: string };
      built_in_document_types: {
        Args: Record<PropertyKey, never>;
        Returns: {
          applies_when: string;
          document_group: Database['public']['Enums']['document_group'];
          type_key: string;
        }[];
      };
      bump_client_document_job_item_attempt: {
        Args: { p_document_id: string; p_job_id: string };
        Returns: number;
      };
      can_access_document: { Args: { p_document_id: string }; Returns: boolean };
      can_file_work_accident_statement: {
        Args: { p_statement_id: string; p_user_id: string };
        Returns: boolean;
      };
      change_organization_member_role: {
        Args: {
          member_user_id: string;
          new_role: Database['public']['Enums']['organization_role'];
        };
        Returns: boolean;
      };
      charge_credits: {
        Args: {
          p_allowance: number;
          p_block_cents?: number;
          p_credits: number;
          p_import_file_id: string;
          p_import_id: string;
          p_import_part?: Database['public']['Enums']['import_library_part'];
          p_key: string;
          p_kind: Database['public']['Enums']['credit_entry_kind'];
          p_organization_id: string;
          p_page: number;
          p_period_end: string;
          p_period_start: string;
          p_previous_allowance: number;
          p_previous_end: string;
          p_previous_start: string;
          p_require: boolean;
        };
        Returns: {
          balance: number;
          charged: number;
          extra_blocks: number;
          gift_left: number;
          refused: boolean;
        }[];
      };
      charge_statement_id_read: {
        Args: {
          p_allowance: number;
          p_key: string;
          p_organization_id: string;
          p_period_end: string;
          p_period_start: string;
          p_previous_allowance: number;
          p_previous_end: string;
          p_previous_start: string;
          p_statement_id: string;
        };
        Returns: string;
      };
      check_participant_invitation: {
        Args: {
          p_address: string;
          p_client_id: string;
          p_employee_id: string;
          p_except_id: string;
        };
        Returns: undefined;
      };
      claim_client_document_job: {
        Args: { p_holder: string; p_job_id: string; p_lease_seconds?: number };
        Returns: {
          action: string;
          client_id: string;
          created_by: string;
          document_set: string;
          id: string;
          lease_until: string;
          organization_id: string;
          outcome: string;
          requested_by: string;
        }[];
      };
      claim_file_backup: {
        Args: { p_version_id: string };
        Returns: {
          claim_token: string;
          claim_until: string;
          manifest: Json;
          organization_id: string;
          status: string;
        }[];
      };
      claim_sms_send: {
        Args: {
          p_allowance: number;
          p_extra_cents: number;
          p_kind: Database['public']['Enums']['sms_kind'];
          p_organization_id: string;
          p_period_end: string;
          p_period_start: string;
        };
        Returns: {
          id: string;
          overage: boolean;
          refusal: string;
        }[];
      };
      claim_stripe_event: {
        Args: { p_id: string; p_lease_seconds?: number; p_type: string };
        Returns: string;
      };
      clear_mfa_recovery_codes: { Args: { p_user_id: string }; Returns: undefined };
      client_search_name: {
        Args: { '': Database['public']['Tables']['clients']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.client_search_name with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      client_search_text: {
        Args: { '': Database['public']['Tables']['clients']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.client_search_text with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      closed_at: {
        Args: { '': Database['public']['Tables']['imports']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.closed_at with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      complete_file_backup: {
        Args: { p_claim_token: string; p_version_id: string };
        Returns: boolean;
      };
      complete_import_copy: {
        Args: { p_import_id: string; p_part?: Database['public']['Enums']['import_library_part'] };
        Returns: string;
      };
      complete_organization_export_part: {
        Args: {
          p_attempt_id?: string;
          p_chunks: Json;
          p_entries: Json;
          p_omissions?: Json;
          p_part_id: string;
        };
        Returns: {
          export_id: string;
          recorded: boolean;
          start_join: boolean;
        }[];
      };
      consume_mfa_recovery_code: {
        Args: { p_code_hash: string; p_user_id: string };
        Returns: {
          remaining: number;
          retry_after_seconds: number;
          status: string;
        }[];
      };
      copy_risk_factors: {
        Args: { p_evaluation_id: string; p_from_evaluation_id: string };
        Returns: number;
      };
      create_client_with_registered_office: {
        Args: {
          p_address_line?: string;
          p_caen_code?: string;
          p_contact_email?: string;
          p_contact_name?: string;
          p_contact_phone?: string;
          p_county_code?: string;
          p_cui: string;
          p_declared_employee_count?: number;
          p_legal_name: string;
          p_legal_representative_name?: string;
          p_legal_representative_role?: string;
          p_locality?: string;
          p_trade_register_number?: string;
          p_vat_payer: boolean;
        };
        Returns: {
          address_line: string | null;
          administrative_training_interval_months: number | null;
          administrative_training_not_applicable: boolean;
          archived_at: string | null;
          caen_code: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          county_code: string | null;
          created_at: string;
          created_by: string | null;
          cui: string;
          declared_employee_count: number | null;
          id: string;
          legal_name: string;
          legal_representative_employee_id: string | null;
          legal_representative_name: string | null;
          legal_representative_role: string | null;
          locality: string | null;
          organization_id: string;
          periodic_training_minutes: number | null;
          promoted_at: string | null;
          promoted_by: string | null;
          risk_zones_state: Database['public']['Enums']['risk_zones_state'];
          sensitive_groups_state: Database['public']['Enums']['sensitive_groups_state'];
          stage: Database['public']['Enums']['client_stage'];
          trade_register_number: string | null;
          training_day_from: number | null;
          training_day_to: number | null;
          training_first_month: number | null;
          updated_at: string;
          vat_payer: boolean;
          worker_training_interval_months: number | null;
          worker_training_not_applicable: boolean;
        }[];
        SetofOptions: {
          from: '*';
          to: 'clients';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      create_employee_invitation_at_address: {
        Args: { p_address: string; p_channel: string; p_client_id: string; p_employee_id: string };
        Returns: {
          accepted_at: string | null;
          address: string;
          channel: string;
          client_id: string;
          created_at: string;
          employee_id: string | null;
          expires_at: string;
          full_name: string | null;
          id: string;
          invited_by: string | null;
          kind: Database['public']['Enums']['participant_kind'];
          last_sent_at: string;
          organization_id: string;
          participant_id: string | null;
          revoked_at: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'participant_invitations';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_instruction_module: {
        Args: {
          p_body: Json;
          p_domain: Database['public']['Enums']['instruction_domain'];
          p_group: Database['public']['Enums']['instruction_module_group'];
          p_text_hash: string;
          p_title: string;
        };
        Returns: string;
      };
      create_organization: {
        Args: {
          accepted_terms_version: string;
          accepts_special_clauses: boolean;
          organization_name: string;
          owner_full_name: string;
        };
        Returns: string;
      };
      create_organization_export: {
        Args: {
          p_include_archived: boolean;
          p_kinds: string[];
          p_organization_id: string;
          p_parts: Json;
          p_requested_by: string;
        };
        Returns: {
          export_id: string;
          part_ids: string[];
          requested_at: string;
        }[];
      };
      create_organization_invitation: {
        Args: {
          invitee_email: string;
          invitee_role?: Database['public']['Enums']['organization_role'];
        };
        Returns: {
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          role: Database['public']['Enums']['organization_role'];
          sent_at: string;
        }[];
      };
      create_participant_invitation: {
        Args: {
          p_address: string;
          p_channel: string;
          p_client_id: string;
          p_employee_id: string;
          p_full_name: string;
          p_kind: Database['public']['Enums']['participant_kind'];
        };
        Returns: {
          accepted_at: string | null;
          address: string;
          channel: string;
          client_id: string;
          created_at: string;
          employee_id: string | null;
          expires_at: string;
          full_name: string | null;
          id: string;
          invited_by: string | null;
          kind: Database['public']['Enums']['participant_kind'];
          last_sent_at: string;
          organization_id: string;
          participant_id: string | null;
          revoked_at: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'participant_invitations';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_signing_session: {
        Args: {
          p_account_id: string;
          p_address: string;
          p_channel: string;
          p_client_ip?: unknown;
          p_code_hash: string;
          p_id: string;
          p_interval_seconds: number;
          p_participant_id?: string;
          p_place: string;
          p_user_agent?: string;
          p_valid_minutes: number;
        };
        Returns: {
          code_sent_at: string;
          expires_at: string;
          retry_after_seconds: number;
        }[];
      };
      credit_balance: {
        Args: {
          p_allowance: number;
          p_organization_id: string;
          p_period_end: string;
          p_period_start: string;
          p_previous_allowance: number;
          p_previous_end: string;
          p_previous_start: string;
        };
        Returns: {
          balance: number;
          extra: number;
          extra_left: number;
          gift_left: number;
          granted: number;
          shortfall: number;
          used: number;
        }[];
      };
      credit_period_counts: {
        Args: { p_organization_id: string; p_period_end: string; p_period_start: string };
        Returns: {
          extra: number;
          extra_used: number;
          granted: number;
          used: number;
        }[];
      };
      current_employee_count: {
        Args: { '': Database['public']['Tables']['clients']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.current_employee_count with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      current_impersonation: {
        Args: Record<PropertyKey, never>;
        Returns: {
          admin_user_id: string;
          ended_at: string | null;
          expires_at: string;
          id: string;
          reason: string | null;
          started_at: string;
          target_user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'impersonations';
          isOneToOne: true;
          isSetofReturn: true;
        };
      };
      current_membership: {
        Args: Record<PropertyKey, never>;
        Returns: {
          access: Database['public']['Enums']['access_level'];
          organization_id: string;
          role: Database['public']['Enums']['organization_role'];
          user_id: string;
        }[];
      };
      current_organization_has_offers: { Args: Record<PropertyKey, never>; Returns: boolean };
      current_organization_id: { Args: Record<PropertyKey, never>; Returns: string };
      current_participations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          access: Database['public']['Enums']['access_level'];
          client_id: string;
          client_name: string;
          employee_id: string;
          full_name: string;
          kind: Database['public']['Enums']['participant_kind'];
          language: string;
          notice_version: string;
          organization_id: string;
          organization_name: string;
          participant_id: string;
        }[];
      };
      dashboard_employees_at_month_ends: {
        Args: { p_organization_id: string };
        Returns: {
          employees: number;
          month: string;
        }[];
      };
      delete_abandoned_imports: { Args: { p_import_ids: string[] }; Returns: string[] };
      delete_archived_client: {
        Args: { p_client_id: string; p_organization_id: string };
        Returns: {
          bucket: string;
          paths: string[];
        }[];
      };
      dismiss_risk_sheet_suggestion: {
        Args: { p_job_position_id: string; p_suggestion_id: string };
        Returns: undefined;
      };
      dispatch_file_backups: {
        Args: { p_limit: number };
        Returns: {
          version_id: string;
        }[];
      };
      document_has_revision: { Args: { p_document_id: string }; Returns: boolean };
      documents_behind_counts: {
        Args: { p_client_id?: string; p_organization_id: string };
        Returns: {
          fire_safety: number;
          occupational_safety: number;
        }[];
      };
      drop_import_proposals: { Args: Record<PropertyKey, never>; Returns: number };
      effective_user_id: { Args: Record<PropertyKey, never>; Returns: string };
      employee_client_search_name: {
        Args: { '': Database['public']['Tables']['employees']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.employee_client_search_name with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      employee_counts: {
        Args: {
          p_archived_at: string;
          p_client_id: string;
          p_status: Database['public']['Enums']['employee_status'];
        };
        Returns: boolean;
      };
      employee_limit_of: {
        Args: {
          p_employee_step: number;
          p_plan: Database['public']['Enums']['subscription_plan'];
          p_status: Database['public']['Enums']['subscription_status'];
          p_trial_ends_at: string;
        };
        Returns: number;
      };
      employee_search_name: {
        Args: { '': Database['public']['Tables']['employees']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.employee_search_name with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      employee_test_due: {
        Args: {
          p_domain: Database['public']['Enums']['training_domain'];
          p_employee_id: string;
          p_status: Database['public']['Enums']['employee_status'];
        };
        Returns: {
          awaiting_test: Database['public']['Enums']['knowledge_test'];
          due_on: string;
          hiring_trained_on: string;
          last_passed_on: string;
          state: Database['public']['Enums']['test_state'];
        }[];
      };
      employee_training_due: {
        Args: {
          p_domain: Database['public']['Enums']['training_domain'];
          p_employee_id: string;
          p_hired_at: string;
          p_interval_months: number;
          p_status: Database['public']['Enums']['employee_status'];
        };
        Returns: {
          due_on: string;
          has_hiring_training: boolean;
          last_periodic_on: string;
          state: Database['public']['Enums']['training_state'];
          workplace_trained_on: string;
        }[];
      };
      employees_over_step: {
        Args: { p_organization_id: string };
        Returns: {
          blocked: boolean;
          last_day: string;
          over_since: string;
        }[];
      };
      employees_over_step_blocks_at: { Args: { p_since: string }; Returns: string };
      employees_over_step_last_day: { Args: { p_since: string }; Returns: string };
      employees_over_step_limit: {
        Args: {
          s: Omit<
            Database['public']['Tables']['subscriptions']['Row'],
            Database['public']['Tables']['subscriptions']['ComputedFields']
          >;
        };
        Returns: number;
      };
      employees_over_step_notices_due: {
        Args: Record<PropertyKey, never>;
        Returns: {
          employee_limit: number;
          employees: number;
          kind: string;
          last_day: string;
          organization_id: string;
          over_since: string;
        }[];
      };
      expire_stale_client_document_jobs: { Args: Record<PropertyKey, never>; Returns: number };
      expired_import_ids: { Args: Record<PropertyKey, never>; Returns: string[] };
      extend_trial: {
        Args: {
          p_actor: string;
          p_owner_email: string;
          p_reason: string;
          p_tester: boolean;
          p_until: string;
        };
        Returns: {
          organization_id: string;
          organization_name: string;
          started: boolean;
          trial_ends_at: string;
        }[];
      };
      fail_organization_export: {
        Args: {
          p_expected_lease_holder?: string;
          p_export_id: string;
          p_max_last_progressed_at?: string;
          p_pending_part_id?: string;
        };
        Returns: boolean;
      };
      fail_stalled_imports: {
        Args: { p_left_reason: string; p_stalled_reason: string };
        Returns: string[];
      };
      fail_stalled_library_parts: {
        Args: { p_reason: string; p_risks_reason: string };
        Returns: {
          import_id: string;
          part: Database['public']['Enums']['import_library_part'];
        }[];
      };
      finalize_organization_export: {
        Args: {
          p_expires_at: string;
          p_export_id: string;
          p_lease_holder: string;
          p_ready_at: string;
          p_size_bytes: number;
          p_storage_path: string;
        };
        Returns: {
          expires_at: string;
          id: string;
          include_archived: boolean;
          kinds: string[];
          organization_id: string;
          ready_at: string;
          replaced_export_id: string;
          replaced_storage_path: string;
          requested_by: string;
          size_bytes: number;
        }[];
      };
      finalize_signature: {
        Args: {
          p_document_id: string;
          p_evidence: Json;
          p_noted_rows?: string[];
          p_path: string;
          p_request_id: string;
          p_row_id?: string;
          p_size_bytes: number;
          p_version: number;
        };
        Returns: {
          backup_version_id: string;
          committed: boolean;
        }[];
      };
      finish_test_attempt: {
        Args: { p_attempt_id: string; p_client_address?: unknown; p_user_agent?: string };
        Returns: {
          client_address: unknown;
          client_id: string;
          created_at: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          finished_at: string | null;
          id: string;
          language: string;
          material_revision_id: string | null;
          organization_id: string;
          participant_id: string;
          passed: boolean | null;
          questions: NonNullable<Json>;
          score: number | null;
          started_at: string;
          test: Database['public']['Enums']['knowledge_test'];
          total: number;
          user_agent: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'test_attempts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      give_back_import_credits: {
        Args: { p_credits: number; p_import_id: string; p_key: string };
        Returns: number;
      };
      grant_credits: {
        Args: {
          p_actor: string;
          p_allowance: number;
          p_credits: number;
          p_organization_id: string;
          p_period_end: string;
          p_period_start: string;
          p_previous_allowance: number;
          p_previous_end: string;
          p_previous_start: string;
          p_reason: string;
        };
        Returns: number;
      };
      grant_signing_codes: {
        Args: {
          p_actor: string;
          p_codes: number;
          p_organization_id: string;
          p_period_end: string;
          p_period_start: string;
          p_reason: string;
        };
        Returns: number;
      };
      grant_welcome_gift: {
        Args: { p_credits: number; p_organization_id: string };
        Returns: number;
      };
      import_add_key: {
        Args: { p_id: string; p_item: Json; p_keys: Json; p_what: string };
        Returns: Json;
      };
      import_folder_copies: {
        Args: { p_import_id: string };
        Returns: {
          client_file_id: string;
          source_path: string;
          target_path: string;
        }[];
      };
      import_library_part_domain: {
        Args: { p_part: Database['public']['Enums']['import_library_part'] };
        Returns: Database['public']['Enums']['instruction_domain'];
      };
      import_patch: {
        Args: { p_columns: string[]; p_current: Json; p_proposed: Json };
        Returns: Json;
      };
      import_payload_keys: {
        Args: { p_allowed: string[]; p_object: Json; p_what: string };
        Returns: undefined;
      };
      import_reference: { Args: { p_item: Json; p_keys: Json; p_name: string }; Returns: string };
      import_risk_text: { Args: { p_value: Json }; Returns: string };
      imported_risk_evaluation: {
        Args: {
          p_import: Omit<
            Database['public']['Tables']['imports']['Row'],
            Database['public']['Tables']['imports']['ComputedFields']
          >;
          p_item: Json;
          p_user: string;
        };
        Returns: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          exposed_persons: string | null;
          exposure: string;
          id: string;
          job_position_id: string | null;
          kind: Database['public']['Enums']['risk_evaluation_kind'];
          means_of_production: string | null;
          name: string | null;
          organization_id: string;
          updated_at: string;
          work_environment: string | null;
          work_task: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'risk_evaluations';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      instruction_article_count: { Args: { p_body: Json }; Returns: number };
      is_draft_document_path: { Args: { p_path: string }; Returns: boolean };
      is_instruction_body: { Args: { p_body: Json }; Returns: boolean };
      is_organization_owner: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_readable_client_file_path: { Args: { p_path: string }; Returns: boolean };
      is_readable_document_path: { Args: { p_path: string }; Returns: boolean };
      is_readable_import_path: { Args: { p_path: string }; Returns: boolean };
      is_signed_copy_path: { Args: { p_path: string }; Returns: boolean };
      is_uploadable_import_path: { Args: { p_path: string }; Returns: boolean };
      is_work_accident_commission_member: {
        Args: { p_case_id: string; p_user_id: string };
        Returns: boolean;
      };
      is_work_accident_statement_file: {
        Args: { p_kind: string; p_path: string; p_prefix: string };
        Returns: boolean;
      };
      is_writable_client_file_path: { Args: { p_path: string }; Returns: boolean };
      issue_client_document_revision: {
        Args: {
          p_check_expected?: boolean;
          p_docx_sha256: string;
          p_expected_docx_path?: string;
          p_expected_edited_at?: string;
          p_expected_generation_id?: string;
          p_issued_by: string;
          p_organization_id: string;
          p_pdf_path?: string;
          p_pdf_sha256?: string;
          p_revision_id: string;
        };
        Returns: undefined;
      };
      issue_document_revision: {
        Args: {
          p_docx_sha256: string;
          p_expected_docx_path?: string;
          p_pdf_path?: string;
          p_pdf_sha256?: string;
          p_revision_id: string;
        };
        Returns: undefined;
      };
      issue_signature_requests: {
        Args: { p_requests: Json };
        Returns: {
          ids: string[];
          signer_account_id: string;
          slot: Database['public']['Enums']['signer_slot'];
        }[];
      };
      issue_work_accident_dossier: {
        Args: { p_pdf_sha256: string; p_revision_id: string };
        Returns: undefined;
      };
      itm_report_signer_has_standing: {
        Args: {
          p_account_id: string;
          p_organization_id: string;
          p_slot: Database['public']['Enums']['signer_slot'];
        };
        Returns: boolean;
      };
      library_part_charge_key: {
        Args: {
          p_attempt: number;
          p_import_id: string;
          p_part: Database['public']['Enums']['import_library_part'];
        };
        Returns: string;
      };
      link_imported_instruction: {
        Args: {
          p_domain: Database['public']['Enums']['instruction_domain'];
          p_import: Omit<
            Database['public']['Tables']['imports']['Row'],
            Database['public']['Tables']['imports']['ComputedFields']
          >;
          p_item: Json;
          p_user: string;
        };
        Returns: number;
      };
      list_abandoned_imports: {
        Args: Record<PropertyKey, never>;
        Returns: {
          import_id: string;
          paths: string[];
        }[];
      };
      list_expired_import_copies: {
        Args: Record<PropertyKey, never>;
        Returns: {
          copy_id: string;
          folder: string;
          import_id: string;
          organization_id: string;
          part: Database['public']['Enums']['import_library_part'];
        }[];
      };
      list_import_objects_to_remove: {
        Args: Record<PropertyKey, never>;
        Returns: {
          import_id: string;
          paths: string[];
        }[];
      };
      lock_library_part: {
        Args: { p_import_id: string; p_part: Database['public']['Enums']['import_library_part'] };
        Returns: {
          attempt: number;
          cached_input_tokens: number;
          changes: Json | null;
          confirmed_at: string | null;
          confirmed_by: string | null;
          cost_usd: number;
          created_at: string;
          failed_at: string | null;
          failure_reason: string | null;
          import_id: string;
          input_tokens: number;
          organization_id: string;
          output_tokens: number;
          part: Database['public']['Enums']['import_library_part'];
          proposal: Json | null;
          proposal_dropped_at: string | null;
          quality: Json | null;
          read_at: string | null;
          reading_flags: Json | null;
          reading_version: Json | null;
          reported_at: string | null;
          reported_by: string | null;
          status: Database['public']['Enums']['import_library_part_status'];
          updated_at: string;
          version: number;
        };
        SetofOptions: {
          from: '*';
          to: 'import_library_parts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      lock_members_as_owner: { Args: Record<PropertyKey, never>; Returns: string };
      lock_visible_import: {
        Args: { p_import_id: string };
        Returns: {
          abandoned_at: string | null;
          cached_input_tokens: number;
          changes: Json | null;
          client_id: string | null;
          company_cui: string | null;
          company_name: string | null;
          confirmed_at: string | null;
          confirmed_by: string | null;
          cost_usd: number;
          created_at: string;
          created_by: string | null;
          expensive_alerted_at: string | null;
          failed_at: string | null;
          failure_reason: string | null;
          files_copied_at: string | null;
          id: string;
          input_tokens: number;
          into_existing_client: boolean;
          kind: Database['public']['Enums']['import_kind'];
          objects_removed_at: string | null;
          organization_id: string;
          output_tokens: number;
          proposal: Json | null;
          proposal_dropped_at: string | null;
          quality: Json | null;
          read_characters: number | null;
          reading_flags: Json | null;
          reading_version: Json | null;
          ready_at: string | null;
          reported_at: string | null;
          reported_by: string | null;
          source_import_id: string | null;
          started_at: string | null;
          status: Database['public']['Enums']['import_status'];
          updated_at: string;
          usage_by_step: NonNullable<Json>;
          version: number;
        };
        SetofOptions: {
          from: '*';
          to: 'imports';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mark_found_sheets_uploaded: {
        Args: { p_file_ids: string[]; p_import_id: string };
        Returns: undefined;
      };
      mark_import_copies_removed: { Args: { p_copy_ids: string[] }; Returns: string[] };
      mark_import_objects_removed: { Args: { p_import_ids: string[] }; Returns: string[] };
      mark_paper_signature: {
        Args: {
          p_record_id: string;
          p_signer_job_title?: string;
          p_signer_name: string;
          p_slot: Database['public']['Enums']['signer_slot'];
        };
        Returns: {
          address: string | null;
          certificate_serial: string | null;
          channel: string | null;
          client_id: string;
          client_ip: unknown;
          code_sent_at: string | null;
          code_verified_at: string | null;
          created_at: string;
          digest_after: string | null;
          digest_before: string | null;
          id: string;
          marked_by: string | null;
          method: string;
          organization_id: string;
          request_id: string;
          signed_at: string;
          signer_account_id: string | null;
          signer_job_title: string | null;
          signer_name: string;
          signing_session_id: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          training_record_id: string;
          user_agent: string | null;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'training_signatures';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mark_test_sheet_paper_signature: {
        Args: { p_slot: Database['public']['Enums']['signer_slot']; p_test_sheet_id: string };
        Returns: {
          address: string | null;
          certificate_serial: string | null;
          channel: string | null;
          client_id: string;
          client_ip: unknown;
          code_sent_at: string | null;
          code_verified_at: string | null;
          created_at: string;
          digest_after: string | null;
          digest_before: string | null;
          id: string;
          marked_by: string | null;
          method: string;
          organization_id: string;
          request_id: string;
          signed_at: string;
          signer_account_id: string | null;
          signer_job_title: string | null;
          signer_name: string;
          signing_session_id: string | null;
          slot: Database['public']['Enums']['signer_slot'];
          test_sheet_id: string;
          user_agent: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'test_sheet_signatures';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      member_mfa_satisfied: { Args: Record<PropertyKey, never>; Returns: boolean };
      mfa_recovery_status: {
        Args: { p_user_id: string };
        Returns: {
          generated_at: string;
          remaining: number;
        }[];
      };
      my_analytics_choices: {
        Args: { p_application: Database['public']['Enums']['analytics_application'] };
        Returns: {
          chosen_at: string;
          granted: boolean;
          notice_version: string;
          purpose: Database['public']['Enums']['analytics_purpose'];
        }[];
      };
      my_open_invitations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          expires_at: string;
          inviter_name: string;
          organization_name: string;
          role: Database['public']['Enums']['organization_role'];
        }[];
      };
      open_credit_period: {
        Args: {
          p_allowance: number;
          p_organization_id: string;
          p_period_end: string;
          p_period_start: string;
          p_shortfall: number;
        };
        Returns: undefined;
      };
      organization_employee_count: { Args: { p_organization_id: string }; Returns: number };
      organization_employee_states: {
        Args: { p_organization_id: string };
        Returns: {
          employee_id: string;
          ssm_test_state: Database['public']['Enums']['test_state'];
          ssm_training_due_on: string;
          ssm_training_state: Database['public']['Enums']['training_state'];
          su_test_state: Database['public']['Enums']['test_state'];
          su_training_due_on: string;
          su_training_state: Database['public']['Enums']['training_state'];
        }[];
      };
      organization_employees_blocked: { Args: { p_organization_id: string }; Returns: boolean };
      organization_employees_in_state: {
        Args: {
          p_domain?: Database['public']['Enums']['training_domain'];
          p_organization_id: string;
          p_test_state?: Database['public']['Enums']['test_state'];
          p_training_state?: Database['public']['Enums']['training_state'];
        };
        Returns: {
          archived_at: string | null;
          authorizations: string | null;
          birth_date: string | null;
          birth_place: string | null;
          blood_group: string | null;
          children_in_care: number | null;
          citizenship: string | null;
          client_id: string;
          cnp: string | null;
          commute_means: string[];
          commute_means_other: string | null;
          commute_minutes: number | null;
          commute_route: string | null;
          contract_number: string | null;
          cor_code: string | null;
          created_at: string;
          created_by: string | null;
          education: string | null;
          email: string | null;
          employee_number: string | null;
          first_employment_on: string | null;
          first_name: string;
          hired_at: string;
          home_address: string | null;
          id: string;
          job_position_id: string;
          job_title: string;
          last_name: string;
          marital_status: Database['public']['Enums']['worker_marital_status'] | null;
          minor_children_in_care: number | null;
          notes: string | null;
          occupation_started_on: string | null;
          organization_id: string;
          other_dependants: number | null;
          phone: string | null;
          qualification: string | null;
          residence_address: string | null;
          rh_factor: string | null;
          status: Database['public']['Enums']['employee_status'];
          terminated_at: string | null;
          updated_at: string;
          workplace_id: string | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'employees';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      organization_has_offers: { Args: { p_organization_id: string }; Returns: boolean };
      organization_invitation_by_token: {
        Args: { invitation_token_hash: string };
        Returns: {
          account_exists: boolean;
          email: string;
          expires_at: string;
          inviter_name: string;
          organization_name: string;
          role: Database['public']['Enums']['organization_role'];
          status: string;
        }[];
      };
      organization_member_activity: {
        Args: Record<PropertyKey, never>;
        Returns: {
          last_active_at: string;
          user_id: string;
        }[];
      };
      organization_member_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          full_name: string;
          joined_at: string;
          professional_title: string;
          role: Database['public']['Enums']['organization_role'];
          user_id: string;
        }[];
      };
      own_test_attempt_for_update: {
        Args: { p_attempt_id: string };
        Returns: {
          client_address: unknown;
          client_id: string;
          created_at: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          finished_at: string | null;
          id: string;
          language: string;
          material_revision_id: string | null;
          organization_id: string;
          participant_id: string;
          passed: boolean | null;
          questions: NonNullable<Json>;
          score: number | null;
          started_at: string;
          test: Database['public']['Enums']['knowledge_test'];
          total: number;
          user_agent: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'test_attempts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      portal_material: {
        Args: {
          p_domain: Database['public']['Enums']['training_domain'];
          p_participant_id: string;
        };
        Returns: {
          issued_at: string;
          pdf_path: string;
          revision_id: string;
          title: string;
        }[];
      };
      prepare_work_accident_delete: {
        Args: { p_case_id: string; p_client_id: string };
        Returns: {
          case_id: string;
          client_id: string;
          created_at: string;
          deleting_at: string | null;
          dossier_section: string | null;
          explanation: string;
          id: string;
          locked_at: string | null;
          mime_type: string;
          organization_id: string;
          original_file_name: string;
          purpose: string | null;
          ready_at: string | null;
          replaces_id: string | null;
          report_number: string | null;
          report_received_on: string | null;
          sha256: string;
          size_bytes: number;
          storage_path: string | null;
          uploaded_by: string | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'work_accident_evidence_files';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      prints_branding: {
        Args: {
          organization: Omit<
            Database['public']['Tables']['organizations']['Row'],
            Database['public']['Tables']['organizations']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      publish_signed_sheet: {
        Args: {
          p_digest: string;
          p_domain?: Database['public']['Enums']['training_domain'];
          p_employee_id?: string;
          p_form_version?: number;
          p_path: string;
          p_previous_digest?: string;
          p_row_capacity?: number;
          p_rows_used: number;
          p_sequence?: number;
          p_sheet_id: string;
          p_size_bytes: number;
          p_version: number;
        };
        Returns: {
          backup_version_id: string;
          committed: boolean;
          sheet: Database['public']['Tables']['signed_sheets']['Row'];
        }[];
      };
      publish_test_sheet: {
        Args: {
          p_digest: string;
          p_path: string;
          p_previous_digest?: string;
          p_sheet_id: string;
          p_size_bytes: number;
          p_test_result_id?: string;
          p_version: number;
        };
        Returns: {
          backup_version_id: string;
          committed: boolean;
          sheet: Database['public']['Tables']['test_sheets']['Row'];
        }[];
      };
      radar_results: {
        Args: {
          p_county_codes: string[];
          p_dismissed: boolean;
          p_kinds: string[];
          p_limit: number;
          p_max_km?: number;
          p_office_lat?: number;
          p_office_lon?: number;
          p_offset: number;
          p_organization_id: string;
          p_terms: string[];
        };
        Returns: Json;
      };
      record_admin_event: {
        Args: {
          p_action: string;
          p_details?: Json;
          p_organization_id: string;
          p_row_id: string;
          p_table_name: string;
        };
        Returns: number;
      };
      record_ai_reading_run: {
        Args: {
          p_claim_fallback_alert?: boolean;
          p_cost_usd?: number;
          p_fallback_day?: string;
          p_fallback_from?: string;
          p_fallback_reason?: string;
          p_http_status?: number;
          p_kind: string;
          p_model?: string;
          p_organization_id?: string;
          p_outcome: string;
          p_reading_key?: string;
          p_reason?: string;
        };
        Returns: {
          fallback_alert_claimed: boolean;
          run_id: string;
        }[];
      };
      record_auth_limit_event: {
        Args: { p_alert_at: number; p_kind: string };
        Returns: {
          alert_claimed: boolean;
          events: number;
          hour: string;
        }[];
      };
      record_client_document_job_item: {
        Args: {
          p_detail?: string;
          p_document_id: string;
          p_job_id: string;
          p_missing?: string[];
          p_reason?: string;
          p_status: string;
        };
        Returns: boolean;
      };
      record_import_copy: {
        Args: { p_import_id: string; p_part?: Database['public']['Enums']['import_library_part'] };
        Returns: string;
      };
      record_import_usage: {
        Args: {
          p_cached_input_tokens: number;
          p_cost_usd: number;
          p_import_file_id: string;
          p_import_id: string;
          p_input_tokens: number;
          p_output_tokens: number;
          p_step: string;
        };
        Returns: undefined;
      };
      record_library_part_usage: {
        Args: {
          p_cached_input_tokens: number;
          p_cost_usd: number;
          p_import_id: string;
          p_input_tokens: number;
          p_output_tokens: number;
          p_part: Database['public']['Enums']['import_library_part'];
        };
        Returns: undefined;
      };
      record_participant_notice: {
        Args: { p_participant_id: string; p_version: string };
        Returns: boolean;
      };
      record_regeneration_item: {
        Args: {
          p_client_id: string;
          p_detail: string;
          p_job_id: string;
          p_missing?: string[];
          p_status: string;
        };
        Returns: boolean;
      };
      refresh_all_employees_over_step: { Args: Record<PropertyKey, never>; Returns: number };
      refresh_employees_over_step: { Args: { p_organization_id: string }; Returns: string };
      refund_id_read_credits: { Args: { p_key: string }; Returns: number };
      refund_import_credits: { Args: { p_import_id: string }; Returns: number };
      refund_library_part_credits: {
        Args: {
          p_attempt: number;
          p_import_id: string;
          p_part: Database['public']['Enums']['import_library_part'];
        };
        Returns: number;
      };
      refund_safety_sheet_credits: { Args: { p_key: string }; Returns: number };
      refuse_archived_client: { Args: { p_client_id: string }; Returns: undefined };
      refuse_employees_over_step: { Args: { p_organization_id: string }; Returns: undefined };
      refuse_lead_without_offers: { Args: { p_client_id: string }; Returns: undefined };
      register_built_in_template_version: {
        Args: {
          p_kind: string;
          p_note: string;
          p_resolves?: Json;
          p_sha256: string;
          p_storage_path: string;
          p_title: string;
          p_type_key: string;
        };
        Returns: {
          created: boolean;
          template_version_id: string;
          version: number;
        }[];
      };
      release_auth_limit_alert: { Args: { p_hour: string; p_kind: string }; Returns: undefined };
      release_client_document_job: {
        Args: { p_holder: string; p_job_id: string };
        Returns: undefined;
      };
      remove_organization_member: { Args: { member_user_id: string }; Returns: boolean };
      reorder_risk_factors: {
        Args: { p_evaluation_id: string; p_factor_ids: string[] };
        Returns: boolean;
      };
      replace_mfa_recovery_codes: {
        Args: { p_code_hashes: string[]; p_user_id: string };
        Returns: {
          generated_at: string;
          remaining: number;
        }[];
      };
      replace_work_accident_commission: {
        Args: {
          p_case_id: string;
          p_client_id: string;
          p_expected_updated_at: string;
          p_members: Json;
        };
        Returns: undefined;
      };
      resend_participant_invitation: {
        Args: { p_invitation_id: string };
        Returns: {
          accepted_at: string | null;
          address: string;
          channel: string;
          client_id: string;
          created_at: string;
          employee_id: string | null;
          expires_at: string;
          full_name: string | null;
          id: string;
          invited_by: string | null;
          kind: Database['public']['Enums']['participant_kind'];
          last_sent_at: string;
          organization_id: string;
          participant_id: string | null;
          revoked_at: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'participant_invitations';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      resolve_participations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          access: Database['public']['Enums']['access_level'];
          client_id: string;
          client_name: string;
          employee_id: string;
          full_name: string;
          kind: Database['public']['Enums']['participant_kind'];
          language: string;
          notice_version: string;
          organization_id: string;
          organization_name: string;
          participant_id: string;
        }[];
      };
      restore_risk_sheet_suggestion: {
        Args: { p_job_position_id: string; p_suggestion_id: string };
        Returns: undefined;
      };
      retry_import_library_part: {
        Args: { p_import_id: string; p_part: Database['public']['Enums']['import_library_part'] };
        Returns: number;
      };
      revoke_client_participant: { Args: { p_participant_id: string }; Returns: boolean };
      revoke_organization_invitation: { Args: { invitation_id: string }; Returns: boolean };
      revoke_participant_invitation: { Args: { p_invitation_id: string }; Returns: boolean };
      risk_zone_names: {
        Args: { p_except_client_id?: string };
        Returns: {
          measures: string;
          name: string;
        }[];
      };
      save_evaluation_profile_factor: {
        Args: {
          p_actions?: string;
          p_component: Database['public']['Enums']['work_system_component'];
          p_deadline?: string;
          p_description: string;
          p_factor_group: string;
          p_factor_id?: string;
          p_gravity_class: number;
          p_measures: Json;
          p_observations?: string;
          p_probability_class: number;
          p_profile_id: string;
          p_responsible_person?: string;
        };
        Returns: string;
      };
      save_import_changes: {
        Args: { p_changes: Json; p_expected_version: number; p_import_id: string };
        Returns: number;
      };
      save_import_library_part_changes: {
        Args: {
          p_changes: Json;
          p_expected_version: number;
          p_import_id: string;
          p_part: Database['public']['Enums']['import_library_part'];
        };
        Returns: number;
      };
      save_risk_evaluation_as_profile: {
        Args: { p_evaluation_id: string; p_name: string };
        Returns: string;
      };
      save_risk_factor: {
        Args: {
          p_actions?: string;
          p_component: Database['public']['Enums']['work_system_component'];
          p_deadline?: string;
          p_description: string;
          p_evaluation_id: string;
          p_factor_group: string;
          p_factor_id?: string;
          p_gravity_class: number;
          p_measures: Json;
          p_observations?: string;
          p_probability_class: number;
          p_responsible_person?: string;
        };
        Returns: string;
      };
      save_risk_zone: {
        Args: {
          p_client_id: string;
          p_factor_ids: string[];
          p_location?: string;
          p_measures?: string;
          p_name: string;
          p_workplace_id?: string;
          p_zone_id?: string;
        };
        Returns: string;
      };
      save_training: {
        Args: {
          p_admitted_by_job_title?: string;
          p_admitted_by_name?: string;
          p_admitted_on?: string;
          p_attendees: Json;
          p_client_id: string;
          p_domain: Database['public']['Enums']['training_domain'];
          p_duration_minutes?: number;
          p_held_on: string;
          p_material?: string;
          p_notes?: string;
          p_phase: Database['public']['Enums']['training_phase'];
          p_source: Database['public']['Enums']['training_source'];
          p_supplementary_reason?: Database['public']['Enums']['supplementary_training_reason'];
          p_themes_revision_id?: string;
          p_trainer_job_title?: string;
          p_trainer_name?: string;
          p_training_id?: string;
          p_verifier_job_title?: string;
          p_verifier_name?: string;
        };
        Returns: string;
      };
      save_work_accident: {
        Args: {
          p_case_id: string;
          p_changes: Json;
          p_client_id: string;
          p_expected_updated_at: string;
          p_victims: Json;
        };
        Returns: string;
      };
      save_work_accident_dossier_sections: {
        Args: { p_case_id: string; p_expected_updated_at: string; p_sections: Json };
        Returns: undefined;
      };
      save_work_accident_fiam: {
        Args: {
          p_answers?: Json;
          p_case_answers?: Json;
          p_case_id: string;
          p_client_id: string;
          p_expected_updated_at: string;
          p_victim_id: string;
        };
        Returns: undefined;
      };
      save_work_accident_step: {
        Args: {
          p_case_id: string;
          p_client_id: string;
          p_completed_at: string;
          p_expected_updated_at: string;
          p_extended_due_on: string;
          p_note: string;
          p_step: Database['public']['Enums']['work_accident_step_key'];
          p_victim_id: string;
        };
        Returns: undefined;
      };
      search_records: {
        Args: { p_client_terms: string[]; p_employee_terms: string[] };
        Returns: Json;
      };
      session_is_active: { Args: Record<PropertyKey, never>; Returns: boolean };
      set_analytics_choice: {
        Args: {
          p_application: Database['public']['Enums']['analytics_application'];
          p_granted: boolean;
          p_notice_version: string;
          p_purpose: Database['public']['Enums']['analytics_purpose'];
        };
        Returns: {
          chosen_at: string;
          granted: boolean;
          notice_version: string;
          purpose: Database['public']['Enums']['analytics_purpose'];
        }[];
      };
      set_participant_language: {
        Args: { p_language: string; p_participant_id: string };
        Returns: boolean;
      };
      setup_progress: {
        Args: Record<PropertyKey, never>;
        Returns: {
          address_filled: boolean;
          authorizations_done: boolean;
          certificate_filled: boolean;
          client_done: boolean;
          company_done: boolean;
          cui_filled: boolean;
          employees_done: boolean;
          fire_safety_data_done: boolean;
          fire_safety_technician_filled: boolean;
          furthest_client_id: string;
          generate_sets_done: boolean;
          has_client: boolean;
          has_client_with_basic_data: boolean;
          has_client_with_employee: boolean;
          has_client_with_position: boolean;
          has_client_with_workplace_and_position: boolean;
          has_draft_revision: boolean;
          has_training_record: boolean;
          issue_document_done: boolean;
          legal_name_filled: boolean;
          organization_id: string;
          owner_count: number;
          owner_names: string[];
          portal_invitation_done: boolean;
          professional_title_done: boolean;
          representative_name_filled: boolean;
          representative_role_filled: boolean;
          responsible_persons_done: boolean;
          risk_evaluation_done: boolean;
          signature_done: boolean;
          training_done: boolean;
          workplaces_positions_done: boolean;
        }[];
      };
      signer_has_standing: {
        Args: {
          p_account_id: string;
          p_client_id: string;
          p_organization_id: string;
          p_record_id: string;
          p_slot: Database['public']['Enums']['signer_slot'];
        };
        Returns: boolean;
      };
      sms_period_usage: {
        Args: { p_organization_id: string; p_period_end: string; p_period_start: string };
        Returns: {
          granted: number;
          overage: number;
          used: number;
        }[];
      };
      split_import: { Args: { p_file_ids: string[]; p_import_id: string }; Returns: Json };
      start_client_document_job: {
        Args: {
          p_action: string;
          p_client_id: string;
          p_created_by: string;
          p_document_ids: string[];
          p_document_set: string;
          p_organization_id: string;
          p_requested_by: string;
          p_section_id?: string;
        };
        Returns: {
          action: string;
          client_id: string;
          created_by: string | null;
          document_set: string;
          done_count: number;
          failed_count: number;
          finished_at: string | null;
          id: string;
          lease_holder: string | null;
          lease_until: string | null;
          organization_id: string;
          requested_at: string;
          requested_by: string | null;
          section_id: string | null;
          skipped_count: number;
          total_count: number;
        };
        SetofOptions: {
          from: '*';
          to: 'client_document_jobs';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_impersonation: {
        Args: { p_reason: string; p_target_user_id: string };
        Returns: {
          admin_user_id: string;
          ended_at: string | null;
          expires_at: string;
          id: string;
          reason: string | null;
          started_at: string;
          target_user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'impersonations';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_itm_report_signing: {
        Args: {
          p_digest: string;
          p_frozen: Json;
          p_half: number;
          p_organization_id: string;
          p_requests: Json;
          p_signing_id: string;
          p_size_bytes: number;
          p_started_by: string;
          p_storage_path: string;
          p_updated_at: string;
          p_year: number;
        };
        Returns: {
          backup_version_id: string;
          committed: boolean;
        }[];
      };
      start_regeneration_job: {
        Args: {
          p_client_ids: string[];
          p_organization_id: string;
          p_requested_by: string;
          p_type_key: string;
        };
        Returns: {
          done_count: number;
          failed_count: number;
          finished_at: string | null;
          id: string;
          organization_id: string;
          requested_at: string;
          requested_by: string | null;
          skipped_count: number;
          total_count: number;
          type_key: string;
        };
        SetofOptions: {
          from: '*';
          to: 'regeneration_jobs';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_test_attempt: {
        Args: {
          p_client_address?: unknown;
          p_domain: Database['public']['Enums']['training_domain'];
          p_material_revision_id?: string;
          p_participant_id: string;
          p_test: Database['public']['Enums']['knowledge_test'];
          p_user_agent?: string;
        };
        Returns: {
          client_address: unknown;
          client_id: string;
          created_at: string;
          domain: Database['public']['Enums']['training_domain'];
          employee_id: string;
          finished_at: string | null;
          id: string;
          language: string;
          material_revision_id: string | null;
          organization_id: string;
          participant_id: string;
          passed: boolean | null;
          questions: NonNullable<Json>;
          score: number | null;
          started_at: string;
          test: Database['public']['Enums']['knowledge_test'];
          total: number;
          user_agent: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'test_attempts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      test_options_are_valid: { Args: { p_options: Json }; Returns: boolean };
      test_participant: {
        Args: { p_participant_id: string };
        Returns: {
          client_id: string;
          created_at: string;
          employee_id: string | null;
          full_name: string | null;
          id: string;
          kind: Database['public']['Enums']['participant_kind'];
          language: string | null;
          notice_shown_at: string | null;
          notice_version: string | null;
          organization_id: string;
          revoked_at: string | null;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'client_participants';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      test_sheet_signer_has_standing: {
        Args: {
          p_account_id: string;
          p_client_id: string;
          p_organization_id: string;
          p_slot: Database['public']['Enums']['signer_slot'];
          p_test_sheet_id: string;
        };
        Returns: boolean;
      };
      test_status: {
        Args: { '': Database['public']['Tables']['employees']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.test_status with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
        SetofOptions: {
          from: 'employees';
          to: 'employee_test_status';
          isOneToOne: true;
          isSetofReturn: true;
        };
      };
      test_study_card: {
        Args: {
          p_domain: Database['public']['Enums']['training_domain'];
          p_participant_id: string;
          p_test: Database['public']['Enums']['knowledge_test'];
        };
        Returns: {
          explanation: string;
        }[];
      };
      text_items_distinct: { Args: { p_items: string[] }; Returns: boolean };
      text_items_length_between: {
        Args: { p_items: string[]; p_max: number; p_min: number };
        Returns: boolean;
      };
      text_items_match: { Args: { p_items: string[]; p_pattern: string }; Returns: boolean };
      training_record_has_slot: {
        Args: { p_record_id: string; p_slot: Database['public']['Enums']['signer_slot'] };
        Returns: boolean;
      };
      training_record_is_printed: { Args: { p_record_id: string }; Returns: boolean };
      training_record_is_signed: { Args: { p_record_id: string }; Returns: boolean };
      training_status: {
        Args: { '': Database['public']['Tables']['employees']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.training_status with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
        SetofOptions: {
          from: 'employees';
          to: 'employee_training_status';
          isOneToOne: true;
          isSetofReturn: true;
        };
      };
      unaccent_immutable: { Args: { '': string }; Returns: string };
      void_requests_without_standing: {
        Args: { p_account_id: string; p_client_id: string; p_organization_id: string };
        Returns: undefined;
      };
      void_training_signatures: {
        Args: { p_reason: string; p_record_id: string };
        Returns: number;
      };
      void_work_accident_statement: {
        Args: {
          p_case_id: string;
          p_client_id: string;
          p_expected_state: Database['public']['Enums']['work_accident_statement_state'];
          p_reason: string;
          p_request_again: boolean;
          p_statement_id: string;
        };
        Returns: string;
      };
      work_accident_dossier_source_state: { Args: { p_case_id: string }; Returns: string };
      work_accident_id_photos_due: {
        Args: { p_now?: string };
        Returns: {
          id_photo_path: string;
          statement_id: string;
        }[];
      };
      work_accident_training_sheet_copies: {
        Args: { p_case_id: string };
        Returns: {
          employee_id: string;
          issued_at: string;
          sequence: number;
          storage_path: string;
          version: number;
        }[];
      };
    };
    Enums: {
      access_level: 'full' | 'read_only';
      analytics_application: 'app' | 'portal';
      analytics_purpose: 'analytics' | 'replay';
      billing_document_kind: 'invoice' | 'proforma';
      billing_interval: 'month' | 'year';
      client_stage: 'lead' | 'client';
      credit_entry_kind:
        | 'import_start'
        | 'import_pages'
        | 'scanned_page'
        | 'refund'
        | 'grant'
        | 'gift'
        | 'library_part'
        | 'library_part_refund'
        | 'safety_sheet'
        | 'safety_sheet_refund'
        | 'id_read'
        | 'id_read_refund';
      document_group: 'documentation_set' | 'other' | 'fire_safety_set';
      document_revision_status: 'draft' | 'issued' | 'superseded';
      documentation_state: 'none' | 'in_progress' | 'issued';
      employee_status: 'active' | 'terminated';
      equipment_allocation: 'personal_inventory' | 'section_inventory' | 'consumable';
      fire_building_classification: 'civil' | 'production' | 'storage' | 'mixed';
      fire_equipment_kind: 'extinguisher' | 'sand_box' | 'fire_post' | 'fire_blanket' | 'other';
      fire_extinguisher_norm:
        | 'administrative_300'
        | 'commercial_200'
        | 'residential_level'
        | 'mixed_300'
        | 'other_150'
        | 'none';
      fire_extinguishing_agent: 'powder' | 'co2' | 'foam' | 'water' | 'clean_agent';
      fire_installation_kind:
        | 'detection_alarm'
        | 'interior_hydrants'
        | 'exterior_hydrants'
        | 'sprinklers'
        | 'smoke_exhaust'
        | 'emergency_lighting'
        | 'lightning_protection'
        | 'gas_detection'
        | 'other';
      fire_smoking_policy: 'forbidden_everywhere' | 'designated_places';
      fire_substances_state: 'undecided' | 'none' | 'listed';
      import_file_state:
        | 'uploading'
        | 'uploaded'
        | 'prepared'
        | 'read'
        | 'set_aside'
        | 'for_employees'
        | 'other_company'
        | 'failed';
      import_kind: 'client' | 'employees';
      import_library_part: 'instructions_ssm' | 'instructions_su' | 'risk_evaluations';
      import_library_part_status: 'reading' | 'to_review' | 'nothing_new' | 'failed' | 'confirmed';
      import_status:
        | 'uploading'
        | 'preparing'
        | 'sorting'
        | 'reading'
        | 'checking'
        | 'ready'
        | 'confirmed'
        | 'abandoned'
        | 'failed';
      instruction_domain: 'ssm' | 'su';
      instruction_module_group:
        | 'work_activity'
        | 'work_equipment'
        | 'protective_equipment'
        | 'premises_activity'
        | 'installation_equipment'
        | 'hazardous_work';
      itm_report_format: 'standard' | 'timis' | 'bihor' | 'caras_severin' | 'brasov';
      knowledge_test: 'hiring' | 'annual';
      organization_export_part_state: 'pending' | 'done';
      organization_export_slice_kind: 'client' | 'library' | 'itm_reports' | 'invoices' | 'offers';
      organization_export_state: 'preparing' | 'ready' | 'failed' | 'expired';
      organization_role: 'owner' | 'specialist';
      participant_kind: 'employee' | 'client_administrator';
      prevention_measure_kind: 'technical' | 'organizational' | 'hygienic_sanitary' | 'other';
      responsible_person_role:
        | 'workplace_manager'
        | 'first_aid'
        | 'risk_evaluation_team'
        | 'imminent_danger'
        | 'workers_representative'
        | 'fire_safety_coordinator'
        | 'fire_intervention_leader';
      risk_evaluation_kind: 'job_position' | 'sensitive_groups' | 'other';
      risk_zones_state: 'undecided' | 'none' | 'listed';
      sensitive_groups_state: 'undecided' | 'none' | 'evaluated';
      service_contract_state: 'none' | 'draft' | 'issued' | 'sent' | 'received' | 'signed';
      signer_slot:
        | 'trainee'
        | 'trainer'
        | 'verifier'
        | 'admitter'
        | 'examiner'
        | 'legal_representative'
        | 'head_of_service';
      sms_kind: 'participant_invitation' | 'sign_in_code' | 'signing_code' | 'signature_request';
      staff_category: 'technical_administrative' | 'execution';
      subscription_plan: 'start' | 'profesional' | 'enterprise';
      subscription_status: 'trialing' | 'active' | 'past_due' | 'canceled';
      supplementary_training_reason:
        | 'absence_over_thirty_days'
        | 'rules_changed'
        | 'after_accident'
        | 'special_works'
        | 'new_equipment'
        | 'changed_procedure'
        | 'new_technology'
        | 'after_emergency';
      test_result_source: 'portal' | 'paper';
      test_state: 'none' | 'pending' | 'unverified' | 'passed' | 'annual_due';
      training_domain: 'ssm' | 'su';
      training_phase: 'introductory_general' | 'workplace' | 'periodic' | 'supplementary';
      training_source: 'app' | 'paper';
      training_state: 'untrained' | 'current' | 'due' | 'overdue';
      usage_extra_kind: 'sms' | 'credits';
      work_accident_commission_role: 'chair' | 'member';
      work_accident_consequence:
        | 'unknown'
        | 'minor'
        | 'temporary_incapacity'
        | 'obvious_invalidity'
        | 'confirmed_invalidity'
        | 'death';
      work_accident_ending: 'none' | 'registered' | 'not_work_accident' | 'declaration_archived';
      work_accident_id_document_type: 'ci' | 'passport' | 'residence_permit';
      work_accident_incapacity_outcome: 'return_to_work' | 'invalidity' | 'death';
      work_accident_kind: 'accident' | 'dangerous_incident' | 'commute' | 'road' | 'missing_person';
      work_accident_route: 'commission' | 'itm' | 'minor';
      work_accident_sending_answer: 'approved' | 'returned' | 'other';
      work_accident_sending_channel: 'email' | 'post' | 'in_person' | 'online_form';
      work_accident_start: 'event' | 'medical_certificate';
      work_accident_statement_role: 'victim' | 'witness' | 'other' | 'medical_declaration';
      work_accident_statement_state: 'requested' | 'signed' | 'in_dossier' | 'on_paper' | 'voided';
      work_accident_step_key:
        | 'medical_declaration'
        | 'communication'
        | 'commission_decision'
        | 'scene_note'
        | 'scene_changes'
        | 'statements'
        | 'evidence'
        | 'investigation'
        | 'dossier_to_itm'
        | 'dossier_rework'
        | 'itm_approval'
        | 'inspector_documents'
        | 'itm_report'
        | 'minor_report'
        | 'fiam'
        | 'fiam_annex'
        | 'registers';
      work_system_component: 'executant' | 'work_task' | 'means_of_production' | 'work_environment';
      worker_marital_status: 'married' | 'single' | 'divorced' | 'widowed';
      workplace_kind: 'fixed_space' | 'mobile_site';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      access_level: ['full', 'read_only'],
      analytics_application: ['app', 'portal'],
      analytics_purpose: ['analytics', 'replay'],
      billing_document_kind: ['invoice', 'proforma'],
      billing_interval: ['month', 'year'],
      client_stage: ['lead', 'client'],
      credit_entry_kind: [
        'import_start',
        'import_pages',
        'scanned_page',
        'refund',
        'grant',
        'gift',
        'library_part',
        'library_part_refund',
        'safety_sheet',
        'safety_sheet_refund',
        'id_read',
        'id_read_refund',
      ],
      document_group: ['documentation_set', 'other', 'fire_safety_set'],
      document_revision_status: ['draft', 'issued', 'superseded'],
      documentation_state: ['none', 'in_progress', 'issued'],
      employee_status: ['active', 'terminated'],
      equipment_allocation: ['personal_inventory', 'section_inventory', 'consumable'],
      fire_building_classification: ['civil', 'production', 'storage', 'mixed'],
      fire_equipment_kind: ['extinguisher', 'sand_box', 'fire_post', 'fire_blanket', 'other'],
      fire_extinguisher_norm: [
        'administrative_300',
        'commercial_200',
        'residential_level',
        'mixed_300',
        'other_150',
        'none',
      ],
      fire_extinguishing_agent: ['powder', 'co2', 'foam', 'water', 'clean_agent'],
      fire_installation_kind: [
        'detection_alarm',
        'interior_hydrants',
        'exterior_hydrants',
        'sprinklers',
        'smoke_exhaust',
        'emergency_lighting',
        'lightning_protection',
        'gas_detection',
        'other',
      ],
      fire_smoking_policy: ['forbidden_everywhere', 'designated_places'],
      fire_substances_state: ['undecided', 'none', 'listed'],
      import_file_state: [
        'uploading',
        'uploaded',
        'prepared',
        'read',
        'set_aside',
        'for_employees',
        'other_company',
        'failed',
      ],
      import_kind: ['client', 'employees'],
      import_library_part: ['instructions_ssm', 'instructions_su', 'risk_evaluations'],
      import_library_part_status: ['reading', 'to_review', 'nothing_new', 'failed', 'confirmed'],
      import_status: [
        'uploading',
        'preparing',
        'sorting',
        'reading',
        'checking',
        'ready',
        'confirmed',
        'abandoned',
        'failed',
      ],
      instruction_domain: ['ssm', 'su'],
      instruction_module_group: [
        'work_activity',
        'work_equipment',
        'protective_equipment',
        'premises_activity',
        'installation_equipment',
        'hazardous_work',
      ],
      itm_report_format: ['standard', 'timis', 'bihor', 'caras_severin', 'brasov'],
      knowledge_test: ['hiring', 'annual'],
      organization_export_part_state: ['pending', 'done'],
      organization_export_slice_kind: ['client', 'library', 'itm_reports', 'invoices', 'offers'],
      organization_export_state: ['preparing', 'ready', 'failed', 'expired'],
      organization_role: ['owner', 'specialist'],
      participant_kind: ['employee', 'client_administrator'],
      prevention_measure_kind: ['technical', 'organizational', 'hygienic_sanitary', 'other'],
      responsible_person_role: [
        'workplace_manager',
        'first_aid',
        'risk_evaluation_team',
        'imminent_danger',
        'workers_representative',
        'fire_safety_coordinator',
        'fire_intervention_leader',
      ],
      risk_evaluation_kind: ['job_position', 'sensitive_groups', 'other'],
      risk_zones_state: ['undecided', 'none', 'listed'],
      sensitive_groups_state: ['undecided', 'none', 'evaluated'],
      service_contract_state: ['none', 'draft', 'issued', 'sent', 'received', 'signed'],
      signer_slot: [
        'trainee',
        'trainer',
        'verifier',
        'admitter',
        'examiner',
        'legal_representative',
        'head_of_service',
      ],
      sms_kind: ['participant_invitation', 'sign_in_code', 'signing_code', 'signature_request'],
      staff_category: ['technical_administrative', 'execution'],
      subscription_plan: ['start', 'profesional', 'enterprise'],
      subscription_status: ['trialing', 'active', 'past_due', 'canceled'],
      supplementary_training_reason: [
        'absence_over_thirty_days',
        'rules_changed',
        'after_accident',
        'special_works',
        'new_equipment',
        'changed_procedure',
        'new_technology',
        'after_emergency',
      ],
      test_result_source: ['portal', 'paper'],
      test_state: ['none', 'pending', 'unverified', 'passed', 'annual_due'],
      training_domain: ['ssm', 'su'],
      training_phase: ['introductory_general', 'workplace', 'periodic', 'supplementary'],
      training_source: ['app', 'paper'],
      training_state: ['untrained', 'current', 'due', 'overdue'],
      usage_extra_kind: ['sms', 'credits'],
      work_accident_commission_role: ['chair', 'member'],
      work_accident_consequence: [
        'unknown',
        'minor',
        'temporary_incapacity',
        'obvious_invalidity',
        'confirmed_invalidity',
        'death',
      ],
      work_accident_ending: ['none', 'registered', 'not_work_accident', 'declaration_archived'],
      work_accident_id_document_type: ['ci', 'passport', 'residence_permit'],
      work_accident_incapacity_outcome: ['return_to_work', 'invalidity', 'death'],
      work_accident_kind: ['accident', 'dangerous_incident', 'commute', 'road', 'missing_person'],
      work_accident_route: ['commission', 'itm', 'minor'],
      work_accident_sending_answer: ['approved', 'returned', 'other'],
      work_accident_sending_channel: ['email', 'post', 'in_person', 'online_form'],
      work_accident_start: ['event', 'medical_certificate'],
      work_accident_statement_role: ['victim', 'witness', 'other', 'medical_declaration'],
      work_accident_statement_state: ['requested', 'signed', 'in_dossier', 'on_paper', 'voided'],
      work_accident_step_key: [
        'medical_declaration',
        'communication',
        'commission_decision',
        'scene_note',
        'scene_changes',
        'statements',
        'evidence',
        'investigation',
        'dossier_to_itm',
        'dossier_rework',
        'itm_approval',
        'inspector_documents',
        'itm_report',
        'minor_report',
        'fiam',
        'fiam_annex',
        'registers',
      ],
      work_system_component: ['executant', 'work_task', 'means_of_production', 'work_environment'],
      worker_marital_status: ['married', 'single', 'divorced', 'widowed'],
      workplace_kind: ['fixed_space', 'mobile_site'],
    },
  },
} as const;
