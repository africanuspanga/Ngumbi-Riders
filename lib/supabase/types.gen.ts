export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      announcement_recipients: {
        Row: {
          announcement_id: string
          created_at: string
          id: string
          notification_id: string | null
          rider_id: string
        }
        Insert: {
          announcement_id: string
          created_at?: string
          id?: string
          notification_id?: string | null
          rider_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string
          id?: string
          notification_id?: string | null
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_recipients_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_recipients_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_recipients_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          body: string
          created_at: string
          created_by: string | null
          id: string
          title: string
        }
        Insert: {
          audience?: string
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          title: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          brand_primary_color: string
          business_name: string
          currency: string
          daily_summary_time: string
          default_installment_amount: number
          id: boolean
          payment_deadline_time: string
          phone_loan_interest_bps: number
          phone_loan_max_amount: number
          phone_loan_max_months: number
          reminder_config: Json
          staff_otp_required: boolean
          timezone: string
          updated_at: string
        }
        Insert: {
          brand_primary_color?: string
          business_name?: string
          currency?: string
          daily_summary_time?: string
          default_installment_amount?: number
          id?: boolean
          payment_deadline_time?: string
          phone_loan_interest_bps?: number
          phone_loan_max_amount?: number
          phone_loan_max_months?: number
          reminder_config?: Json
          staff_otp_required?: boolean
          timezone?: string
          updated_at?: string
        }
        Update: {
          brand_primary_color?: string
          business_name?: string
          currency?: string
          daily_summary_time?: string
          default_installment_amount?: number
          id?: boolean
          payment_deadline_time?: string
          phone_loan_interest_bps?: number
          phone_loan_max_amount?: number
          phone_loan_max_months?: number
          reminder_config?: Json
          staff_otp_required?: boolean
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      application_documents: {
        Row: {
          application_id: string
          created_at: string
          doc_type: string
          id: string
          storage_path: string
        }
        Insert: {
          application_id: string
          created_at?: string
          doc_type: string
          id?: string
          storage_path: string
        }
        Update: {
          application_id?: string
          created_at?: string
          doc_type?: string
          id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_documents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "rider_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip: string | null
          metadata: Json
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_role?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: string | null
          metadata?: Json
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: string | null
          metadata?: Json
        }
        Relationships: []
      }
      cash_payment_requests: {
        Row: {
          amount: number
          contract_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string | null
          obligation_ids: string[]
          payment_date: string
          payment_id: string | null
          received_by: string
          requested_by: string
          rider_id: string
          status: Database["public"]["Enums"]["cash_request_status"]
          updated_at: string
        }
        Insert: {
          amount: number
          contract_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          obligation_ids: string[]
          payment_date: string
          payment_id?: string | null
          received_by: string
          requested_by: string
          rider_id: string
          status?: Database["public"]["Enums"]["cash_request_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          contract_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          obligation_ids?: string[]
          payment_date?: string
          payment_id?: string | null
          received_by?: string
          requested_by?: string
          rider_id?: string
          status?: Database["public"]["Enums"]["cash_request_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_payment_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_payment_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_payment_requests_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_payment_requests_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_payment_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_payment_requests_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      cashbook_entries: {
        Row: {
          account: string
          amount: number
          category: string
          contract_id: string | null
          created_at: string
          created_by: string | null
          description: string
          direction: string
          entry_date: string
          fund_id: string | null
          id: string
          motorcycle_id: string | null
          payee: string | null
          reference: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          account: string
          amount: number
          category: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          direction: string
          entry_date: string
          fund_id?: string | null
          id?: string
          motorcycle_id?: string | null
          payee?: string | null
          reference?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          account?: string
          amount?: number
          category?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          direction?: string
          entry_date?: string
          fund_id?: string | null
          id?: string
          motorcycle_id?: string | null
          payee?: string | null
          reference?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cashbook_entries_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashbook_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashbook_entries_fund_id_fkey"
            columns: ["fund_id"]
            isOneToOne: false
            referencedRelation: "funds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashbook_entries_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashbook_entries_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      category_budgets: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          id: string
          month: string
          note: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          id?: string
          month: string
          note?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          month?: string
          note?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "category_budgets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_budgets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_certificates: {
        Row: {
          certificate_number: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string
          issued_by: string | null
          motorcycle_id: string
          request_id: string
          rider_id: string
          sha256_hash: string | null
          snapshot: Json
          storage_path: string
          version: number
        }
        Insert: {
          certificate_number: string
          contract_id: string
          created_at?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          motorcycle_id: string
          request_id: string
          rider_id: string
          sha256_hash?: string | null
          snapshot?: Json
          storage_path: string
          version?: number
        }
        Update: {
          certificate_number?: string
          contract_id?: string
          created_at?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          motorcycle_id?: string
          request_id?: string
          rider_id?: string
          sha256_hash?: string | null
          snapshot?: Json
          storage_path?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_certificates_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_certificates_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_certificates_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_certificates_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "contract_completion_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_certificates_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_completion_events: {
        Row: {
          actor_id: string | null
          actor_role: string | null
          created_at: string
          from_status:
            | Database["public"]["Enums"]["contract_completion_status"]
            | null
          id: string
          note: string | null
          request_id: string
          to_status: Database["public"]["Enums"]["contract_completion_status"]
        }
        Insert: {
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["contract_completion_status"]
            | null
          id?: string
          note?: string | null
          request_id: string
          to_status: Database["public"]["Enums"]["contract_completion_status"]
        }
        Update: {
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["contract_completion_status"]
            | null
          id?: string
          note?: string | null
          request_id?: string
          to_status?: Database["public"]["Enums"]["contract_completion_status"]
        }
        Relationships: [
          {
            foreignKeyName: "contract_completion_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "contract_completion_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_completion_requests: {
        Row: {
          contract_id: string
          created_at: string
          director_decided_at: string | null
          director_decided_by: string | null
          director_note: string | null
          finance_cleared: boolean | null
          finance_note: string | null
          finance_outstanding_snapshot: number | null
          finance_reviewed_at: string | null
          finance_reviewed_by: string | null
          id: string
          motorcycle_id: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          request_number: string
          requested_at: string
          requested_by: string
          rider_id: string
          rider_note: string | null
          signed_off_at: string | null
          signed_off_by: string | null
          signoff_note: string | null
          status: Database["public"]["Enums"]["contract_completion_status"]
          transfer_handled_by: string | null
          transfer_note: string | null
          transfer_started_at: string | null
          updated_at: string
        }
        Insert: {
          contract_id: string
          created_at?: string
          director_decided_at?: string | null
          director_decided_by?: string | null
          director_note?: string | null
          finance_cleared?: boolean | null
          finance_note?: string | null
          finance_outstanding_snapshot?: number | null
          finance_reviewed_at?: string | null
          finance_reviewed_by?: string | null
          id?: string
          motorcycle_id: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          request_number: string
          requested_at?: string
          requested_by: string
          rider_id: string
          rider_note?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          signoff_note?: string | null
          status?: Database["public"]["Enums"]["contract_completion_status"]
          transfer_handled_by?: string | null
          transfer_note?: string | null
          transfer_started_at?: string | null
          updated_at?: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          director_decided_at?: string | null
          director_decided_by?: string | null
          director_note?: string | null
          finance_cleared?: boolean | null
          finance_note?: string | null
          finance_outstanding_snapshot?: number | null
          finance_reviewed_at?: string | null
          finance_reviewed_by?: string | null
          id?: string
          motorcycle_id?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          request_number?: string
          requested_at?: string
          requested_by?: string
          rider_id?: string
          rider_note?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          signoff_note?: string | null
          status?: Database["public"]["Enums"]["contract_completion_status"]
          transfer_handled_by?: string | null
          transfer_note?: string | null
          transfer_started_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_completion_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_director_decided_by_fkey"
            columns: ["director_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_finance_reviewed_by_fkey"
            columns: ["finance_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_rejected_by_fkey"
            columns: ["rejected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_signed_off_by_fkey"
            columns: ["signed_off_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_completion_requests_transfer_handled_by_fkey"
            columns: ["transfer_handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_documents: {
        Row: {
          contract_id: string
          created_at: string
          doc_type: string
          id: string
          is_signed: boolean
          sha256_hash: string | null
          storage_path: string
          version: number
        }
        Insert: {
          contract_id: string
          created_at?: string
          doc_type?: string
          id?: string
          is_signed?: boolean
          sha256_hash?: string | null
          storage_path: string
          version?: number
        }
        Update: {
          contract_id?: string
          created_at?: string
          doc_type?: string
          id?: string
          is_signed?: boolean
          sha256_hash?: string | null
          storage_path?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_events: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          event_type: string
          financial_impact: Json
          id: string
          reason: string | null
        }
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          effective_date: string
          event_type: string
          financial_impact?: Json
          id?: string
          reason?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          effective_date?: string
          event_type?: string
          financial_impact?: Json
          id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_events_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_signatures: {
        Row: {
          contract_id: string
          id: string
          ip: string | null
          method: string | null
          signature_image_path: string | null
          signed_at: string
          signer_name: string | null
          signer_role: string
          user_agent: string | null
        }
        Insert: {
          contract_id: string
          id?: string
          ip?: string | null
          method?: string | null
          signature_image_path?: string | null
          signed_at?: string
          signer_name?: string | null
          signer_role: string
          user_agent?: string | null
        }
        Update: {
          contract_id?: string
          id?: string
          ip?: string | null
          method?: string | null
          signature_image_path?: string | null
          signed_at?: string
          signer_name?: string | null
          signer_role?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_signatures_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          name: string
          version: number
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          name: string
          version: number
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          name?: string
          version?: number
        }
        Relationships: []
      }
      contract_versions: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          snapshot: Json
          version: number
        }
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          snapshot: Json
          version: number
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          snapshot?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_versions_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          agreement_details: Json | null
          assignment_id: string | null
          completion_request_id: string | null
          contract_number: string
          contract_type: string
          created_at: string
          currency: string
          current_version: number
          daily_rate: number | null
          due_day_of_month: number | null
          duration_days: number
          duration_months: number | null
          duration_weeks: number
          duration_years: number
          end_date: string | null
          end_date_source: string
          id: string
          installment_amount: number
          last_edited_at: string | null
          last_edited_by: string | null
          lease_paused_at: string | null
          lease_paused_for_loan_id: string | null
          lease_start_date: string | null
          lock_reason: string | null
          locked_at: string | null
          locked_by: string | null
          motorcycle_id: string
          ownership_transfer_notes: string | null
          ownership_transfers: boolean
          paused_from: string | null
          payment_days_target: number | null
          payment_deadline_time: string
          payment_frequency: string | null
          payment_plan: Json | null
          payment_plan_generated_at: string | null
          phone_loan_id: string | null
          rider_id: string
          schedule_type: Database["public"]["Enums"]["schedule_type"]
          selected_weekdays: number[]
          special_terms: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["contract_status"]
          template_version: number | null
          terminated_on: string | null
          updated_at: string
        }
        Insert: {
          agreement_details?: Json | null
          assignment_id?: string | null
          completion_request_id?: string | null
          contract_number: string
          contract_type?: string
          created_at?: string
          currency?: string
          current_version?: number
          daily_rate?: number | null
          due_day_of_month?: number | null
          duration_days?: number
          duration_months?: number | null
          duration_weeks?: number
          duration_years?: number
          end_date?: string | null
          end_date_source?: string
          id?: string
          installment_amount?: number
          last_edited_at?: string | null
          last_edited_by?: string | null
          lease_paused_at?: string | null
          lease_paused_for_loan_id?: string | null
          lease_start_date?: string | null
          lock_reason?: string | null
          locked_at?: string | null
          locked_by?: string | null
          motorcycle_id: string
          ownership_transfer_notes?: string | null
          ownership_transfers?: boolean
          paused_from?: string | null
          payment_days_target?: number | null
          payment_deadline_time?: string
          payment_frequency?: string | null
          payment_plan?: Json | null
          payment_plan_generated_at?: string | null
          phone_loan_id?: string | null
          rider_id: string
          schedule_type?: Database["public"]["Enums"]["schedule_type"]
          selected_weekdays?: number[]
          special_terms?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["contract_status"]
          template_version?: number | null
          terminated_on?: string | null
          updated_at?: string
        }
        Update: {
          agreement_details?: Json | null
          assignment_id?: string | null
          completion_request_id?: string | null
          contract_number?: string
          contract_type?: string
          created_at?: string
          currency?: string
          current_version?: number
          daily_rate?: number | null
          due_day_of_month?: number | null
          duration_days?: number
          duration_months?: number | null
          duration_weeks?: number
          duration_years?: number
          end_date?: string | null
          end_date_source?: string
          id?: string
          installment_amount?: number
          last_edited_at?: string | null
          last_edited_by?: string | null
          lease_paused_at?: string | null
          lease_paused_for_loan_id?: string | null
          lease_start_date?: string | null
          lock_reason?: string | null
          locked_at?: string | null
          locked_by?: string | null
          motorcycle_id?: string
          ownership_transfer_notes?: string | null
          ownership_transfers?: boolean
          paused_from?: string | null
          payment_days_target?: number | null
          payment_deadline_time?: string
          payment_frequency?: string | null
          payment_plan?: Json | null
          payment_plan_generated_at?: string | null
          phone_loan_id?: string | null
          rider_id?: string
          schedule_type?: Database["public"]["Enums"]["schedule_type"]
          selected_weekdays?: number[]
          special_terms?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["contract_status"]
          template_version?: number | null
          terminated_on?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "motorcycle_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_completion_request_id_fkey"
            columns: ["completion_request_id"]
            isOneToOne: false
            referencedRelation: "contract_completion_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_lease_paused_for_loan_id_fkey"
            columns: ["lease_paused_for_loan_id"]
            isOneToOne: false
            referencedRelation: "phone_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_locked_by_fkey"
            columns: ["locked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_phone_loan_id_fkey"
            columns: ["phone_loan_id"]
            isOneToOne: false
            referencedRelation: "phone_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_summaries: {
        Row: {
          created_at: string
          email_sent_at: string | null
          id: string
          idempotency_key: string
          metrics: Json
          summary_date: string
        }
        Insert: {
          created_at?: string
          email_sent_at?: string | null
          id?: string
          idempotency_key: string
          metrics?: Json
          summary_date: string
        }
        Update: {
          created_at?: string
          email_sent_at?: string | null
          id?: string
          idempotency_key?: string
          metrics?: Json
          summary_date?: string
        }
        Relationships: []
      }
      department_budgets: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          department_id: string
          fiscal_year: number
          id: string
          label: string
          note: string | null
          period_end: string
          period_start: string
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          department_id: string
          fiscal_year: number
          id?: string
          label: string
          note?: string | null
          period_end: string
          period_start: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          department_id?: string
          fiscal_year?: number
          id?: string
          label?: string
          note?: string | null
          period_end?: string
          period_start?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_budgets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_budgets_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      department_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          department_id: string
          description: string
          expense_date: string
          id: string
          reference: string | null
          requisition_id: string | null
          supplier: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          department_id: string
          description: string
          expense_date: string
          id?: string
          reference?: string | null
          requisition_id?: string | null
          supplier?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          department_id?: string
          description?: string
          expense_date?: string
          id?: string
          reference?: string | null
          requisition_id?: string | null
          supplier?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_expenses_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_expenses_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exemption_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          obligation_id: string
          postponed_to_date: string | null
          reason: string
          rider_id: string
          status: Database["public"]["Enums"]["exemption_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          obligation_id: string
          postponed_to_date?: string | null
          reason: string
          rider_id: string
          status?: Database["public"]["Enums"]["exemption_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          obligation_id?: string
          postponed_to_date?: string | null
          reason?: string
          rider_id?: string
          status?: Database["public"]["Enums"]["exemption_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exemption_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exemption_requests_obligation_id_fkey"
            columns: ["obligation_id"]
            isOneToOne: false
            referencedRelation: "payment_obligations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exemption_requests_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_notes: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      funds: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          source_type: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          source_type: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          source_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funds_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      guarantor_documents: {
        Row: {
          created_at: string
          doc_type: string
          guarantor_id: string
          id: string
          storage_path: string
        }
        Insert: {
          created_at?: string
          doc_type: string
          guarantor_id: string
          id?: string
          storage_path: string
        }
        Update: {
          created_at?: string
          doc_type?: string
          guarantor_id?: string
          id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "guarantor_documents_guarantor_id_fkey"
            columns: ["guarantor_id"]
            isOneToOne: false
            referencedRelation: "guarantors"
            referencedColumns: ["id"]
          },
        ]
      }
      guarantors: {
        Row: {
          application_id: string | null
          created_at: string
          employer: string | null
          full_name: string
          id: string
          nida_number_encrypted: string | null
          occupation: string | null
          phone: string
          relationship: string | null
          residential_address: string | null
          rider_id: string | null
          updated_at: string
        }
        Insert: {
          application_id?: string | null
          created_at?: string
          employer?: string | null
          full_name: string
          id?: string
          nida_number_encrypted?: string | null
          occupation?: string | null
          phone: string
          relationship?: string | null
          residential_address?: string | null
          rider_id?: string | null
          updated_at?: string
        }
        Update: {
          application_id?: string | null
          created_at?: string
          employer?: string | null
          full_name?: string
          id?: string
          nida_number_encrypted?: string | null
          occupation?: string | null
          phone?: string
          relationship?: string | null
          residential_address?: string | null
          rider_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guarantors_application_fk"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "rider_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guarantors_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      import_batches: {
        Row: {
          created_at: string
          created_by: string | null
          file_path: string | null
          id: string
          import_type: string
          status: string
          summary: Json
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          import_type: string
          status?: string
          summary?: Json
        }
        Update: {
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          import_type?: string
          status?: string
          summary?: Json
        }
        Relationships: [
          {
            foreignKeyName: "import_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      import_rows: {
        Row: {
          batch_id: string
          created_at: string
          errors: Json
          id: string
          raw: Json
          row_number: number
          status: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          errors?: Json
          id?: string
          raw: Json
          row_number: number
          status?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          errors?: Json
          id?: string
          raw?: Json
          row_number?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      incident_reports: {
        Row: {
          category: Database["public"]["Enums"]["incident_category"]
          created_at: string
          description: string
          id: string
          location_text: string | null
          occurred_at: string
          rider_id: string
          status: string
          updated_at: string
        }
        Insert: {
          category: Database["public"]["Enums"]["incident_category"]
          created_at?: string
          description: string
          id?: string
          location_text?: string | null
          occurred_at: string
          rider_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["incident_category"]
          created_at?: string
          description?: string
          id?: string
          location_text?: string | null
          occurred_at?: string
          rider_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incident_reports_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          created_at: string
          id: string
          ip: string
          outcome: Database["public"]["Enums"]["login_outcome"]
          phone: string | null
          user_agent: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          ip: string
          outcome: Database["public"]["Enums"]["login_outcome"]
          phone?: string | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          ip?: string
          outcome?: Database["public"]["Enums"]["login_outcome"]
          phone?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      message_outbox: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          id: string
          last_error: string | null
          payload: Json
          recipient: string
          status: string
          subject: string | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          id?: string
          last_error?: string | null
          payload?: Json
          recipient: string
          status?: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          id?: string
          last_error?: string | null
          payload?: Json
          recipient?: string
          status?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      month_closes: {
        Row: {
          action_due: string | null
          action_owner: string | null
          bank_balance: number | null
          cash_on_hand: number | null
          created_at: string
          id: string
          month: string
          next_action: string | null
          notes: string | null
          prepared_at: string | null
          prepared_by: string | null
          signed_closing_cash: number | null
          signed_off_at: string | null
          signed_off_by: string | null
          updated_at: string
          wallet_balance: number | null
        }
        Insert: {
          action_due?: string | null
          action_owner?: string | null
          bank_balance?: number | null
          cash_on_hand?: number | null
          created_at?: string
          id?: string
          month: string
          next_action?: string | null
          notes?: string | null
          prepared_at?: string | null
          prepared_by?: string | null
          signed_closing_cash?: number | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          updated_at?: string
          wallet_balance?: number | null
        }
        Update: {
          action_due?: string | null
          action_owner?: string | null
          bank_balance?: number | null
          cash_on_hand?: number | null
          created_at?: string
          id?: string
          month?: string
          next_action?: string | null
          notes?: string | null
          prepared_at?: string | null
          prepared_by?: string | null
          signed_closing_cash?: number | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          updated_at?: string
          wallet_balance?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "month_closes_prepared_by_fkey"
            columns: ["prepared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "month_closes_signed_off_by_fkey"
            columns: ["signed_off_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      motorcycle_assignments: {
        Row: {
          created_at: string
          end_date: string | null
          id: string
          is_active: boolean
          motorcycle_id: string
          rider_id: string
          start_date: string
          transfer_reason: string | null
        }
        Insert: {
          created_at?: string
          end_date?: string | null
          id?: string
          is_active?: boolean
          motorcycle_id: string
          rider_id: string
          start_date: string
          transfer_reason?: string | null
        }
        Update: {
          created_at?: string
          end_date?: string | null
          id?: string
          is_active?: boolean
          motorcycle_id?: string
          rider_id?: string
          start_date?: string
          transfer_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "motorcycle_assignments_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "motorcycle_assignments_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      motorcycle_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          department_id: string | null
          expense_date: string
          id: string
          motorcycle_id: string
          note: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          expense_date: string
          id?: string
          motorcycle_id: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          expense_date?: string
          id?: string
          motorcycle_id?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "motorcycle_expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "motorcycle_expenses_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "motorcycle_expenses_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
        ]
      }
      motorcycles: {
        Row: {
          chassis_number: string | null
          colour: string | null
          created_at: string
          district: string | null
          engine_number: string | null
          id: string
          locked_at: string | null
          locked_by: string | null
          make: string | null
          model: string | null
          motorcycle_number: string
          purchase_cost: number | null
          purchase_date: string | null
          purchase_fund_id: string | null
          region: string | null
          registration_number: string | null
          status: Database["public"]["Enums"]["motorcycle_status"]
          transferred_at: string | null
          transferred_to_rider_id: string | null
          updated_at: string
        }
        Insert: {
          chassis_number?: string | null
          colour?: string | null
          created_at?: string
          district?: string | null
          engine_number?: string | null
          id?: string
          locked_at?: string | null
          locked_by?: string | null
          make?: string | null
          model?: string | null
          motorcycle_number: string
          purchase_cost?: number | null
          purchase_date?: string | null
          purchase_fund_id?: string | null
          region?: string | null
          registration_number?: string | null
          status?: Database["public"]["Enums"]["motorcycle_status"]
          transferred_at?: string | null
          transferred_to_rider_id?: string | null
          updated_at?: string
        }
        Update: {
          chassis_number?: string | null
          colour?: string | null
          created_at?: string
          district?: string | null
          engine_number?: string | null
          id?: string
          locked_at?: string | null
          locked_by?: string | null
          make?: string | null
          model?: string | null
          motorcycle_number?: string
          purchase_cost?: number | null
          purchase_date?: string | null
          purchase_fund_id?: string | null
          region?: string | null
          registration_number?: string | null
          status?: Database["public"]["Enums"]["motorcycle_status"]
          transferred_at?: string | null
          transferred_to_rider_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "motorcycles_locked_by_fkey"
            columns: ["locked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "motorcycles_purchase_fund_id_fkey"
            columns: ["purchase_fund_id"]
            isOneToOne: false
            referencedRelation: "funds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "motorcycles_transferred_to_rider_id_fkey"
            columns: ["transferred_to_rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dedupe_key: string | null
          deep_link: string | null
          id: string
          read_at: string | null
          recipient_profile_id: string
          title: string
          type: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          deep_link?: string | null
          id?: string
          read_at?: string | null
          recipient_profile_id: string
          title: string
          type: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          deep_link?: string | null
          id?: string
          read_at?: string | null
          recipient_profile_id?: string
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ownership_transfer_documents: {
        Row: {
          contract_id: string
          created_at: string
          doc_type: string
          file_name: string
          id: string
          mime_type: string
          motorcycle_id: string
          note: string | null
          request_id: string
          rider_id: string
          sha256_hash: string
          size_bytes: number
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          contract_id: string
          created_at?: string
          doc_type?: string
          file_name: string
          id?: string
          mime_type: string
          motorcycle_id: string
          note?: string | null
          request_id: string
          rider_id: string
          sha256_hash: string
          size_bytes: number
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          doc_type?: string
          file_name?: string
          id?: string
          mime_type?: string
          motorcycle_id?: string
          note?: string | null
          request_id?: string
          rider_id?: string
          sha256_hash?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ownership_transfer_documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ownership_transfer_documents_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ownership_transfer_documents_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "contract_completion_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ownership_transfer_documents_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ownership_transfer_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_allocations: {
        Row: {
          amount: number
          created_at: string
          id: string
          obligation_id: string
          payment_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          obligation_id: string
          payment_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          obligation_id?: string
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_obligation_id_fkey"
            columns: ["obligation_id"]
            isOneToOne: false
            referencedRelation: "payment_obligations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          event_type: string
          id: string
          payload_hash: string | null
          payment_id: string | null
          provider_event_id: string | null
          raw_payload: Json
          received_at: string
        }
        Insert: {
          event_type: string
          id?: string
          payload_hash?: string | null
          payment_id?: string | null
          provider_event_id?: string | null
          raw_payload?: Json
          received_at?: string
        }
        Update: {
          event_type?: string
          id?: string
          payload_hash?: string | null
          payment_id?: string | null
          provider_event_id?: string | null
          raw_payload?: Json
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_obligations: {
        Row: {
          amount_due: number
          contract_id: string
          contract_version: number
          created_at: string
          due_at: string
          due_date: string
          exemption_id: string | null
          id: string
          kind: Database["public"]["Enums"]["obligation_kind"]
          local_due_time: string
          motorcycle_id: string
          paid_in_advance_at: string | null
          phone_loan_id: string | null
          postponed_for_loan_id: string | null
          rider_id: string
          settled_at: string | null
          status: Database["public"]["Enums"]["obligation_status"]
          updated_at: string
        }
        Insert: {
          amount_due: number
          contract_id: string
          contract_version?: number
          created_at?: string
          due_at: string
          due_date: string
          exemption_id?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["obligation_kind"]
          local_due_time: string
          motorcycle_id: string
          paid_in_advance_at?: string | null
          phone_loan_id?: string | null
          postponed_for_loan_id?: string | null
          rider_id: string
          settled_at?: string | null
          status?: Database["public"]["Enums"]["obligation_status"]
          updated_at?: string
        }
        Update: {
          amount_due?: number
          contract_id?: string
          contract_version?: number
          created_at?: string
          due_at?: string
          due_date?: string
          exemption_id?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["obligation_kind"]
          local_due_time?: string
          motorcycle_id?: string
          paid_in_advance_at?: string | null
          phone_loan_id?: string | null
          postponed_for_loan_id?: string | null
          rider_id?: string
          settled_at?: string | null
          status?: Database["public"]["Enums"]["obligation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "obligations_exemption_fk"
            columns: ["exemption_id"]
            isOneToOne: false
            referencedRelation: "exemption_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_obligations_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_obligations_motorcycle_id_fkey"
            columns: ["motorcycle_id"]
            isOneToOne: false
            referencedRelation: "motorcycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_obligations_phone_loan_id_fkey"
            columns: ["phone_loan_id"]
            isOneToOne: false
            referencedRelation: "phone_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_obligations_postponed_for_loan_id_fkey"
            columns: ["postponed_for_loan_id"]
            isOneToOne: false
            referencedRelation: "phone_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_obligations_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_reservations: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          is_active: boolean
          obligation_id: string
          payment_id: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          is_active?: boolean
          obligation_id: string
          payment_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          is_active?: boolean
          obligation_id?: string
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_reservations_obligation_id_fkey"
            columns: ["obligation_id"]
            isOneToOne: false
            referencedRelation: "payment_obligations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_reservations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          completed_at: string | null
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          idempotency_key: string
          method: Database["public"]["Enums"]["payment_method"]
          note: string | null
          payer_phone: string | null
          provider_payment_id: string | null
          received_by: string | null
          rider_id: string
          snippe_reference: string | null
          status: Database["public"]["Enums"]["payment_status"]
          updated_at: string
        }
        Insert: {
          amount: number
          completed_at?: string | null
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key: string
          method: Database["public"]["Enums"]["payment_method"]
          note?: string | null
          payer_phone?: string | null
          provider_payment_id?: string | null
          received_by?: string | null
          rider_id: string
          snippe_reference?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          completed_at?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string
          method?: Database["public"]["Enums"]["payment_method"]
          note?: string | null
          payer_phone?: string | null
          provider_payment_id?: string | null
          received_by?: string | null
          rider_id?: string
          snippe_reference?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_loan_requests: {
        Row: {
          contract_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          device_description: string | null
          id: string
          interest_amount: number
          interest_bps: number
          phone_loan_id: string | null
          principal: number
          reason: string | null
          requisition_id: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string
          status: Database["public"]["Enums"]["phone_loan_request_status"]
          term_months: number
          total_amount: number
          updated_at: string
        }
        Insert: {
          contract_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          device_description?: string | null
          id?: string
          interest_amount: number
          interest_bps: number
          phone_loan_id?: string | null
          principal: number
          reason?: string | null
          requisition_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id: string
          status?: Database["public"]["Enums"]["phone_loan_request_status"]
          term_months: number
          total_amount: number
          updated_at?: string
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          device_description?: string | null
          id?: string
          interest_amount?: number
          interest_bps?: number
          phone_loan_id?: string | null
          principal?: number
          reason?: string | null
          requisition_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string
          status?: Database["public"]["Enums"]["phone_loan_request_status"]
          term_months?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "phone_loan_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loan_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loan_requests_phone_loan_id_fkey"
            columns: ["phone_loan_id"]
            isOneToOne: false
            referencedRelation: "phone_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loan_requests_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loan_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loan_requests_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_loans: {
        Row: {
          activated_at: string | null
          completed_at: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          device_description: string | null
          id: string
          interest_amount: number
          interest_bps: number
          principal: number
          request_id: string | null
          rider_id: string
          source: string
          status: Database["public"]["Enums"]["phone_loan_status"]
          term_months: number
          total_amount: number
          updated_at: string
        }
        Insert: {
          activated_at?: string | null
          completed_at?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          device_description?: string | null
          id?: string
          interest_amount: number
          interest_bps?: number
          principal: number
          request_id?: string | null
          rider_id: string
          source?: string
          status?: Database["public"]["Enums"]["phone_loan_status"]
          term_months: number
          total_amount: number
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          completed_at?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          device_description?: string | null
          id?: string
          interest_amount?: number
          interest_bps?: number
          principal?: number
          request_id?: string | null
          rider_id?: string
          source?: string
          status?: Database["public"]["Enums"]["phone_loan_status"]
          term_months?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "phone_loans_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loans_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "phone_loan_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_loans_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          created_by: string | null
          deactivated_at: string | null
          email: string | null
          full_name: string | null
          id: string
          is_active: boolean
          must_change_pin: boolean
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          is_active?: boolean
          must_change_pin?: boolean
          role: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          is_active?: boolean
          must_change_pin?: boolean
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_requisitions: {
        Row: {
          approver_id: string | null
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          department: string
          department_id: string | null
          description: string | null
          fiscal_year: number
          id: string
          payment_information: string | null
          payment_marked_at: string | null
          payment_marked_by: string | null
          payment_note: string | null
          payment_status: Database["public"]["Enums"]["requisition_payment_status"]
          phone_loan_request_id: string | null
          request_date: string
          requested_by: string
          requisition_number: string
          requisition_type: string
          retired_amount: number | null
          retired_at: string | null
          retired_by: string | null
          retirement_note: string | null
          retirement_status: Database["public"]["Enums"]["requisition_retirement_status"]
          status: Database["public"]["Enums"]["requisition_status"]
          submitted_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          approver_id?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          department: string
          department_id?: string | null
          description?: string | null
          fiscal_year: number
          id?: string
          payment_information?: string | null
          payment_marked_at?: string | null
          payment_marked_by?: string | null
          payment_note?: string | null
          payment_status?: Database["public"]["Enums"]["requisition_payment_status"]
          phone_loan_request_id?: string | null
          request_date: string
          requested_by: string
          requisition_number: string
          requisition_type?: string
          retired_amount?: number | null
          retired_at?: string | null
          retired_by?: string | null
          retirement_note?: string | null
          retirement_status?: Database["public"]["Enums"]["requisition_retirement_status"]
          status?: Database["public"]["Enums"]["requisition_status"]
          submitted_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          approver_id?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          department?: string
          department_id?: string | null
          description?: string | null
          fiscal_year?: number
          id?: string
          payment_information?: string | null
          payment_marked_at?: string | null
          payment_marked_by?: string | null
          payment_note?: string | null
          payment_status?: Database["public"]["Enums"]["requisition_payment_status"]
          phone_loan_request_id?: string | null
          request_date?: string
          requested_by?: string
          requisition_number?: string
          requisition_type?: string
          retired_amount?: number | null
          retired_at?: string | null
          retired_by?: string | null
          retirement_note?: string | null
          retirement_status?: Database["public"]["Enums"]["requisition_retirement_status"]
          status?: Database["public"]["Enums"]["requisition_status"]
          submitted_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_requisitions_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_payment_marked_by_fkey"
            columns: ["payment_marked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_phone_loan_request_id_fkey"
            columns: ["phone_loan_request_id"]
            isOneToOne: false
            referencedRelation: "phone_loan_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_retired_by_fkey"
            columns: ["retired_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          profile_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          profile_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_events: {
        Row: {
          action: string
          created_at: string
          id: string
          subject: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          subject: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          subject?: string
        }
        Relationships: []
      }
      receipts: {
        Row: {
          created_at: string
          id: string
          payment_id: string
          receipt_number: string
          storage_path: string | null
          verification_code: string
        }
        Insert: {
          created_at?: string
          id?: string
          payment_id: string
          receipt_number: string
          storage_path?: string | null
          verification_code: string
        }
        Update: {
          created_at?: string
          id?: string
          payment_id?: string
          receipt_number?: string
          storage_path?: string | null
          verification_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      requisition_documents: {
        Row: {
          created_at: string
          doc_type: string
          file_name: string
          id: string
          mime_type: string
          requisition_id: string
          retirement_id: string | null
          sha256_hash: string
          size_bytes: number
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          doc_type?: string
          file_name: string
          id?: string
          mime_type: string
          requisition_id: string
          retirement_id?: string | null
          sha256_hash: string
          size_bytes: number
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          doc_type?: string
          file_name?: string
          id?: string
          mime_type?: string
          requisition_id?: string
          retirement_id?: string | null
          sha256_hash?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requisition_documents_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_documents_retirement_id_fkey"
            columns: ["retirement_id"]
            isOneToOne: false
            referencedRelation: "requisition_retirements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      requisition_items: {
        Row: {
          budget_cover: string
          category: string
          created_at: string
          description: string
          id: string
          position: number
          quantity: number
          requisition_id: string
          unit: string
          unit_price: number
        }
        Insert: {
          budget_cover: string
          category: string
          created_at?: string
          description: string
          id?: string
          position: number
          quantity: number
          requisition_id: string
          unit: string
          unit_price: number
        }
        Update: {
          budget_cover?: string
          category?: string
          created_at?: string
          description?: string
          id?: string
          position?: number
          quantity?: number
          requisition_id?: string
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "requisition_items_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      requisition_retirements: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          department_id: string | null
          description: string
          expense_id: string | null
          id: string
          requisition_id: string
          returned_amount: number
          spent_amount: number
          spent_on: string
          status: Database["public"]["Enums"]["requisition_retirement_entry_status"]
          submitted_at: string
          submitted_by: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          department_id?: string | null
          description: string
          expense_id?: string | null
          id?: string
          requisition_id: string
          returned_amount?: number
          spent_amount: number
          spent_on: string
          status?: Database["public"]["Enums"]["requisition_retirement_entry_status"]
          submitted_at?: string
          submitted_by: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          department_id?: string | null
          description?: string
          expense_id?: string | null
          id?: string
          requisition_id?: string
          returned_amount?: number
          spent_amount?: number
          spent_on?: string
          status?: Database["public"]["Enums"]["requisition_retirement_entry_status"]
          submitted_at?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "requisition_retirements_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_retirements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_retirements_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "department_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_retirements_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_retirements_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_applications: {
        Row: {
          alternative_phone: string | null
          converted_rider_id: string | null
          created_at: string
          date_of_birth: string | null
          district: string | null
          driving_licence_encrypted: string | null
          duplicate_flags: Json
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          emergency_contact_relationship: string | null
          first_name: string
          full_address: string | null
          gender: string | null
          id: string
          identity_type: Database["public"]["Enums"]["identity_type"] | null
          last_name: string
          middle_name: string | null
          nida_number_encrypted: string | null
          phone_loan_amount: number | null
          previous_experience: string | null
          primary_phone: string
          reference: string
          region: string | null
          resume_token_hash: string | null
          status: Database["public"]["Enums"]["application_status"]
          street: string | null
          submitted_at: string | null
          updated_at: string
          voter_id_encrypted: string | null
          wants_phone_loan: boolean
          ward: string | null
        }
        Insert: {
          alternative_phone?: string | null
          converted_rider_id?: string | null
          created_at?: string
          date_of_birth?: string | null
          district?: string | null
          driving_licence_encrypted?: string | null
          duplicate_flags?: Json
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relationship?: string | null
          first_name: string
          full_address?: string | null
          gender?: string | null
          id?: string
          identity_type?: Database["public"]["Enums"]["identity_type"] | null
          last_name: string
          middle_name?: string | null
          nida_number_encrypted?: string | null
          phone_loan_amount?: number | null
          previous_experience?: string | null
          primary_phone: string
          reference: string
          region?: string | null
          resume_token_hash?: string | null
          status?: Database["public"]["Enums"]["application_status"]
          street?: string | null
          submitted_at?: string | null
          updated_at?: string
          voter_id_encrypted?: string | null
          wants_phone_loan?: boolean
          ward?: string | null
        }
        Update: {
          alternative_phone?: string | null
          converted_rider_id?: string | null
          created_at?: string
          date_of_birth?: string | null
          district?: string | null
          driving_licence_encrypted?: string | null
          duplicate_flags?: Json
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relationship?: string | null
          first_name?: string
          full_address?: string | null
          gender?: string | null
          id?: string
          identity_type?: Database["public"]["Enums"]["identity_type"] | null
          last_name?: string
          middle_name?: string | null
          nida_number_encrypted?: string | null
          phone_loan_amount?: number | null
          previous_experience?: string | null
          primary_phone?: string
          reference?: string
          region?: string | null
          resume_token_hash?: string | null
          status?: Database["public"]["Enums"]["application_status"]
          street?: string | null
          submitted_at?: string | null
          updated_at?: string
          voter_id_encrypted?: string | null
          wants_phone_loan?: boolean
          ward?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rider_applications_converted_rider_id_fkey"
            columns: ["converted_rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_documents: {
        Row: {
          created_at: string
          doc_type: string
          id: string
          rider_id: string
          rider_viewable: boolean
          storage_path: string
        }
        Insert: {
          created_at?: string
          doc_type: string
          id?: string
          rider_id: string
          rider_viewable?: boolean
          storage_path: string
        }
        Update: {
          created_at?: string
          doc_type?: string
          id?: string
          rider_id?: string
          rider_viewable?: boolean
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "rider_documents_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_private_data: {
        Row: {
          driving_licence_encrypted: string | null
          encryption_key_version: number
          identity_type: Database["public"]["Enums"]["identity_type"] | null
          nida_number_encrypted: string | null
          owner_notes: string | null
          rider_id: string
          updated_at: string
          voter_id_encrypted: string | null
        }
        Insert: {
          driving_licence_encrypted?: string | null
          encryption_key_version?: number
          identity_type?: Database["public"]["Enums"]["identity_type"] | null
          nida_number_encrypted?: string | null
          owner_notes?: string | null
          rider_id: string
          updated_at?: string
          voter_id_encrypted?: string | null
        }
        Update: {
          driving_licence_encrypted?: string | null
          encryption_key_version?: number
          identity_type?: Database["public"]["Enums"]["identity_type"] | null
          nida_number_encrypted?: string | null
          owner_notes?: string | null
          rider_id?: string
          updated_at?: string
          voter_id_encrypted?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rider_private_data_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: true
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      riders: {
        Row: {
          created_at: string
          date_of_birth: string | null
          district: string | null
          email: string | null
          first_name: string
          full_address: string | null
          gender: string | null
          id: string
          last_name: string
          location_source: string
          middle_name: string | null
          phone: string
          photo_path: string | null
          profile_id: string
          region: string | null
          rider_number: string
          risk_level: Database["public"]["Enums"]["risk_level"]
          risk_reasons: Json
          status: Database["public"]["Enums"]["rider_status"]
          street: string | null
          updated_at: string
          ward: string | null
        }
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          district?: string | null
          email?: string | null
          first_name: string
          full_address?: string | null
          gender?: string | null
          id?: string
          last_name: string
          location_source?: string
          middle_name?: string | null
          phone: string
          photo_path?: string | null
          profile_id: string
          region?: string | null
          rider_number: string
          risk_level?: Database["public"]["Enums"]["risk_level"]
          risk_reasons?: Json
          status?: Database["public"]["Enums"]["rider_status"]
          street?: string | null
          updated_at?: string
          ward?: string | null
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          district?: string | null
          email?: string | null
          first_name?: string
          full_address?: string | null
          gender?: string | null
          id?: string
          last_name?: string
          location_source?: string
          middle_name?: string | null
          phone?: string
          photo_path?: string | null
          profile_id?: string
          region?: string | null
          rider_number?: string
          risk_level?: Database["public"]["Enums"]["risk_level"]
          risk_reasons?: Json
          status?: Database["public"]["Enums"]["rider_status"]
          street?: string | null
          updated_at?: string
          ward?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "riders_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_snapshots: {
        Row: {
          computed_at: string
          id: string
          level: Database["public"]["Enums"]["risk_level"]
          reasons: Json
          rider_id: string
        }
        Insert: {
          computed_at?: string
          id?: string
          level: Database["public"]["Enums"]["risk_level"]
          reasons?: Json
          rider_id: string
        }
        Update: {
          computed_at?: string
          id?: string
          level?: Database["public"]["Enums"]["risk_level"]
          reasons?: Json
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_snapshots_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_certificates: {
        Row: {
          created_at: string
          file_name: string
          id: string
          issued_on: string | null
          issuer: string | null
          kind: string
          mime_type: string
          sha256_hash: string
          size_bytes: number
          staff_profile_id: string
          storage_path: string
          title: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          issued_on?: string | null
          issuer?: string | null
          kind?: string
          mime_type: string
          sha256_hash: string
          size_bytes: number
          staff_profile_id: string
          storage_path: string
          title: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          issued_on?: string | null
          issuer?: string | null
          kind?: string
          mime_type?: string
          sha256_hash?: string
          size_bytes?: number
          staff_profile_id?: string
          storage_path?: string
          title?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_certificates_staff_profile_id_fkey"
            columns: ["staff_profile_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_certificates_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_login_challenges: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          ip: string | null
          last_sent_at: string
          phone: string
          sent_count: number
          user_id: string
        }
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          ip?: string | null
          last_sent_at?: string
          phone: string
          sent_count?: number
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          ip?: string | null
          last_sent_at?: string
          phone?: string
          sent_count?: number
          user_id?: string
        }
        Relationships: []
      }
      staff_otp_phones: {
        Row: {
          phone: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          phone: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          phone?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      staff_profiles: {
        Row: {
          created_at: string
          education: string | null
          employment_status: Database["public"]["Enums"]["employment_status"]
          end_date: string | null
          id: string
          job_title: string | null
          notes: string | null
          phone: string | null
          profile_id: string
          review_note: string | null
          review_status: Database["public"]["Enums"]["staff_profile_review_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          start_date: string | null
          submitted_at: string | null
          updated_at: string
          work_experience: string | null
        }
        Insert: {
          created_at?: string
          education?: string | null
          employment_status?: Database["public"]["Enums"]["employment_status"]
          end_date?: string | null
          id?: string
          job_title?: string | null
          notes?: string | null
          phone?: string | null
          profile_id: string
          review_note?: string | null
          review_status?: Database["public"]["Enums"]["staff_profile_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date?: string | null
          submitted_at?: string | null
          updated_at?: string
          work_experience?: string | null
        }
        Update: {
          created_at?: string
          education?: string | null
          employment_status?: Database["public"]["Enums"]["employment_status"]
          end_date?: string | null
          id?: string
          job_title?: string | null
          notes?: string | null
          phone?: string | null
          profile_id?: string
          review_note?: string | null
          review_status?: Database["public"]["Enums"]["staff_profile_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date?: string | null
          submitted_at?: string | null
          updated_at?: string
          work_experience?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_profiles_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_verified_sessions: {
        Row: {
          challenge_id: string | null
          session_id: string
          user_id: string
          verified_at: string
        }
        Insert: {
          challenge_id?: string | null
          session_id: string
          user_id: string
          verified_at?: string
        }
        Update: {
          challenge_id?: string | null
          session_id?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_verified_sessions_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "staff_login_challenges"
            referencedColumns: ["id"]
          },
        ]
      }
      system_job_runs: {
        Row: {
          completed_at: string | null
          counts: Json
          error_summary: string | null
          id: string
          job_name: string
          started_at: string
          status: string
        }
        Insert: {
          completed_at?: string | null
          counts?: Json
          error_summary?: string | null
          id?: string
          job_name: string
          started_at?: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          counts?: Json
          error_summary?: string | null
          id?: string
          job_name?: string
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      website_leads: {
        Row: {
          contacted_at: string | null
          contacted_by: string | null
          created_at: string
          full_name: string
          id: string
          ip: string | null
          kind: string
          message: string | null
          phone: string
          status: string
        }
        Insert: {
          contacted_at?: string | null
          contacted_by?: string | null
          created_at?: string
          full_name: string
          id?: string
          ip?: string | null
          kind: string
          message?: string | null
          phone: string
          status?: string
        }
        Update: {
          contacted_at?: string | null
          contacted_by?: string | null
          created_at?: string
          full_name?: string
          id?: string
          ip?: string | null
          kind?: string
          message?: string | null
          phone?: string
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_contract_and_generate_obligations: {
        Args: { p_contract_id: string; p_obligations: Json }
        Returns: number
      }
      activate_phone_loan: {
        Args: {
          p_instalments: Json
          p_loan_id: string
          p_pause_lease?: boolean
        }
        Returns: number
      }
      apply_exemption_waiver: {
        Args: { p_exemption_id: string }
        Returns: undefined
      }
      apply_postponement: {
        Args: {
          p_due_at: string
          p_exemption_id: string
          p_local_due_time: string
          p_new_date: string
        }
        Returns: string
      }
      complete_phone_loan: { Args: { p_loan_id: string }; Returns: boolean }
      current_rider_id: { Args: never; Returns: string }
      is_accountant: { Args: never; Returns: boolean }
      is_owner: { Args: never; Returns: boolean }
      is_staff: { Args: never; Returns: boolean }
      postpone_day_for_contract_pause: {
        Args: {
          p_due_at: string
          p_local_due_time: string
          p_new_date: string
          p_obligation_id: string
        }
        Returns: string
      }
      postpone_lease_day_for_loan: {
        Args: {
          p_due_at: string
          p_loan_id: string
          p_local_due_time: string
          p_new_date: string
          p_obligation_id: string
        }
        Returns: string
      }
      record_completed_payment: {
        Args: {
          p_completed_at: string
          p_obligation_ids: string[]
          p_payment_id: string
          p_receipt_number: string
        }
        Returns: undefined
      }
      reschedule_contract_obligations: {
        Args: {
          p_actor: string
          p_cancel_ids: string[]
          p_contract_id: string
          p_daily_rate: number
          p_due_day_of_month: number
          p_end_date: string
          p_first_date?: string
          p_include_arrears?: boolean
          p_inserts: Json
          p_installment_amount: number
          p_schedule_type: Database["public"]["Enums"]["schedule_type"]
          p_selected_weekdays: number[]
          p_updates: Json
        }
        Returns: Json
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      staff_session_ok: { Args: never; Returns: boolean }
      terminate_contract_as_of: {
        Args: { p_contract_id: string; p_effective: string }
        Returns: Json
      }
      unlock_contract_for_amendment: {
        Args: { p_contract_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      application_status:
        | "draft"
        | "submitted"
        | "under_review"
        | "interview"
        | "verification"
        | "approved"
        | "rejected"
        | "waitlisted"
        | "withdrawn"
        | "converted_to_rider"
      cash_request_status: "pending" | "approved" | "rejected" | "cancelled"
      contract_completion_status:
        | "requested"
        | "finance_review"
        | "finance_cleared"
        | "director_review"
        | "director_approved"
        | "certificate_issued"
        | "transfer_in_progress"
        | "transfer_uploaded"
        | "final_review"
        | "completed"
        | "rejected"
        | "returned"
      contract_status:
        | "draft"
        | "awaiting_signatures"
        | "scheduled"
        | "active"
        | "paused"
        | "completed"
        | "completed_early"
        | "terminated"
        | "cancelled"
      employment_status: "probation" | "permanent" | "inactive" | "terminated"
      exemption_status:
        | "submitted"
        | "under_review"
        | "approved_waived"
        | "approved_postponed"
        | "rejected"
        | "cancelled"
      identity_type: "nida" | "driving_licence" | "voter_id"
      incident_category:
        | "breakdown"
        | "accident"
        | "theft"
        | "police_issue"
        | "maintenance_request"
        | "personal_emergency"
      login_outcome:
        | "success"
        | "invalid_credentials"
        | "weak_pin"
        | "locked"
        | "rate_limited"
        | "unknown_phone"
      motorcycle_status: "available" | "assigned" | "inactive"
      obligation_kind: "lease" | "phone_loan"
      obligation_status:
        | "scheduled"
        | "due"
        | "overdue"
        | "paid"
        | "paid_in_advance"
        | "exempted"
        | "postponed"
        | "cancelled"
      payment_method: "mobile_money" | "cash"
      payment_status:
        | "created"
        | "pending"
        | "completed"
        | "failed"
        | "expired"
        | "cancelled"
        | "reversed"
      phone_loan_request_status:
        | "submitted"
        | "under_review"
        | "requisition_raised"
        | "requisition_approved"
        | "purchased"
        | "active"
        | "completed"
        | "rejected"
        | "cancelled"
      phone_loan_status: "pending" | "active" | "completed" | "cancelled"
      requisition_payment_status: "unpaid" | "processing" | "paid"
      requisition_retirement_entry_status: "submitted" | "approved" | "rejected"
      requisition_retirement_status: "not_started" | "pending" | "completed"
      requisition_status:
        | "draft"
        | "submitted"
        | "approved"
        | "rejected"
        | "cancelled"
        | "under_review"
      rider_status:
        | "onboarding"
        | "active"
        | "suspended"
        | "terminated"
        | "inactive"
      risk_level: "low" | "medium" | "high" | "critical"
      schedule_type: "daily" | "selected_weekdays" | "weekly" | "monthly"
      staff_profile_review_status:
        | "draft"
        | "submitted"
        | "approved"
        | "returned"
      user_role: "owner" | "rider" | "accountant"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  storage: {
    Tables: {
      bucket_lifecycle_states: {
        Row: {
          bucket_id: string
          claim_id: string | null
          claim_until: string | null
          continuation: Json | null
          failure_count: number
          generation: string | null
          last_completed_at: string | null
          last_error: Json | null
          last_result: Json | null
          last_started_at: string | null
          last_success_at: string | null
          next_run_at: string | null
          updated_at: string
        }
        Insert: {
          bucket_id: string
          claim_id?: string | null
          claim_until?: string | null
          continuation?: Json | null
          failure_count?: number
          generation?: string | null
          last_completed_at?: string | null
          last_error?: Json | null
          last_result?: Json | null
          last_started_at?: string | null
          last_success_at?: string | null
          next_run_at?: string | null
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          claim_id?: string | null
          claim_until?: string | null
          continuation?: Json | null
          failure_count?: number
          generation?: string | null
          last_completed_at?: string | null
          last_error?: Json | null
          last_result?: Json | null
          last_started_at?: string | null
          last_success_at?: string | null
          next_run_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bucket_lifecycle_states_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: true
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      buckets: {
        Row: {
          allowed_mime_types: string[] | null
          avif_autodetection: boolean | null
          created_at: string | null
          file_size_limit: number | null
          id: string
          lifecycle_configuration: Json | null
          lifecycle_configuration_generation: string | null
          name: string
          owner: string | null
          owner_id: string | null
          public: boolean | null
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string | null
          versioning_status: string
        }
        Insert: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id: string
          lifecycle_configuration?: Json | null
          lifecycle_configuration_generation?: string | null
          name: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
          versioning_status?: string
        }
        Update: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id?: string
          lifecycle_configuration?: Json | null
          lifecycle_configuration_generation?: string | null
          name?: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
          versioning_status?: string
        }
        Relationships: []
      }
      buckets_analytics: {
        Row: {
          created_at: string
          deleted_at: string | null
          format: string
          id: string
          name: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      buckets_vectors: {
        Row: {
          created_at: string
          id: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      lifecycle_abandoned_artifacts: {
        Row: {
          attempted_at: string
          bucket_id: string
          key: string
          name: string
          version: string | null
        }
        Insert: {
          attempted_at?: string
          bucket_id: string
          key: string
          name: string
          version?: string | null
        }
        Update: {
          attempted_at?: string
          bucket_id?: string
          key?: string
          name?: string
          version?: string | null
        }
        Relationships: []
      }
      migrations: {
        Row: {
          executed_at: string | null
          hash: string
          id: number
          name: string
        }
        Insert: {
          executed_at?: string | null
          hash: string
          id: number
          name: string
        }
        Update: {
          executed_at?: string | null
          hash?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      objects: {
        Row: {
          archived_at: string | null
          bucket_id: string | null
          created_at: string | null
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string | null
          metadata: Json | null
          name: string | null
          owner: string | null
          owner_id: string | null
          path_tokens: string[] | null
          updated_at: string | null
          user_metadata: Json | null
          version: string | null
        }
        Insert: {
          archived_at?: string | null
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          is_delete_marker?: boolean
          is_versioned?: boolean
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Update: {
          archived_at?: string | null
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          is_delete_marker?: boolean
          is_versioned?: boolean
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "objects_bucketId_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          in_progress_size: number
          key: string
          metadata: Json | null
          owner_id: string | null
          upload_signature: string
          user_metadata: Json | null
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          id: string
          in_progress_size?: number
          key: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature: string
          user_metadata?: Json | null
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          in_progress_size?: number
          key?: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature?: string
          user_metadata?: Json | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string
          created_at: string
          etag: string
          id: string
          key: string
          owner_id: string | null
          part_number: number
          size: number
          upload_id: string
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          etag: string
          id?: string
          key: string
          owner_id?: string | null
          part_number: number
          size?: number
          upload_id: string
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          etag?: string
          id?: string
          key?: string
          owner_id?: string | null
          part_number?: number
          size?: number
          upload_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "s3_multipart_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          bucket_id: string
          created_at: string
          data_type: string
          dimension: number
          distance_metric: string
          id: string
          metadata_configuration: Json | null
          name: string
          updated_at: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          data_type: string
          dimension: number
          distance_metric: string
          id?: string
          metadata_configuration?: Json | null
          name: string
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          data_type?: string
          dimension?: number
          distance_metric?: string
          id?: string
          metadata_configuration?: Json | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets_vectors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] }
        Returns: boolean
      }
      allow_only_operation: {
        Args: { expected_operation: string }
        Returns: boolean
      }
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string }
        Returns: undefined
      }
      delete_lifecycle_objects: {
        Args: { object_ids: string[] }
        Returns: {
          id: string
          is_delete_marker: boolean
          metadata: Json
        }[]
      }
      extension: { Args: { name: string }; Returns: string }
      filename: { Args: { name: string }; Returns: string }
      foldername: { Args: { name: string }; Returns: string[] }
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string }
        Returns: string
      }
      get_size_by_bucket: {
        Args: { delete_markers?: string; noncurrent_versions?: string }
        Returns: {
          bucket_id: string
          size: number
        }[]
      }
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_key_token?: string
          next_upload_token?: string
          prefix_param: string
          raw_prefix_param?: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
        }[]
      }
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string
          delete_markers?: string
          delimiter_param: string
          max_keys?: number
          next_token?: string
          next_token_archived_at?: string
          next_token_version?: string
          noncurrent_versions?: string
          prefix_param: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
      operation: { Args: never; Returns: string }
      reconcile_lifecycle_state: {
        Args: { policy_changed: boolean; target_bucket_id: string }
        Returns: undefined
      }
      search: {
        Args: {
          bucketname: string
          delete_markers?: string
          levels?: number
          limits?: number
          noncurrent_versions?: string
          offsets?: number
          prefix: string
          search?: string
          sortcolumn?: string
          sortorder?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
      search_by_timestamp: {
        Args: {
          delete_markers?: string
          noncurrent_versions?: string
          p_bucket_id: string
          p_level: number
          p_limit: number
          p_prefix: string
          p_sort_column: string
          p_sort_column_after: string
          p_sort_order: string
          p_start_after: string
          p_start_after_version?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
      search_v2: {
        Args: {
          bucket_name: string
          delete_markers?: string
          levels?: number
          limits?: number
          noncurrent_versions?: string
          prefix: string
          sort_column?: string
          sort_column_after?: string
          sort_order?: string
          start_after?: string
          start_after_archived_at?: string
          start_after_is_continuation?: boolean
          start_after_version?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
    }
    Enums: {
      buckettype: "STANDARD" | "ANALYTICS" | "VECTOR"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      application_status: [
        "draft",
        "submitted",
        "under_review",
        "interview",
        "verification",
        "approved",
        "rejected",
        "waitlisted",
        "withdrawn",
        "converted_to_rider",
      ],
      cash_request_status: ["pending", "approved", "rejected", "cancelled"],
      contract_completion_status: [
        "requested",
        "finance_review",
        "finance_cleared",
        "director_review",
        "director_approved",
        "certificate_issued",
        "transfer_in_progress",
        "transfer_uploaded",
        "final_review",
        "completed",
        "rejected",
        "returned",
      ],
      contract_status: [
        "draft",
        "awaiting_signatures",
        "scheduled",
        "active",
        "paused",
        "completed",
        "completed_early",
        "terminated",
        "cancelled",
      ],
      employment_status: ["probation", "permanent", "inactive", "terminated"],
      exemption_status: [
        "submitted",
        "under_review",
        "approved_waived",
        "approved_postponed",
        "rejected",
        "cancelled",
      ],
      identity_type: ["nida", "driving_licence", "voter_id"],
      incident_category: [
        "breakdown",
        "accident",
        "theft",
        "police_issue",
        "maintenance_request",
        "personal_emergency",
      ],
      login_outcome: [
        "success",
        "invalid_credentials",
        "weak_pin",
        "locked",
        "rate_limited",
        "unknown_phone",
      ],
      motorcycle_status: ["available", "assigned", "inactive"],
      obligation_kind: ["lease", "phone_loan"],
      obligation_status: [
        "scheduled",
        "due",
        "overdue",
        "paid",
        "paid_in_advance",
        "exempted",
        "postponed",
        "cancelled",
      ],
      payment_method: ["mobile_money", "cash"],
      payment_status: [
        "created",
        "pending",
        "completed",
        "failed",
        "expired",
        "cancelled",
        "reversed",
      ],
      phone_loan_request_status: [
        "submitted",
        "under_review",
        "requisition_raised",
        "requisition_approved",
        "purchased",
        "active",
        "completed",
        "rejected",
        "cancelled",
      ],
      phone_loan_status: ["pending", "active", "completed", "cancelled"],
      requisition_payment_status: ["unpaid", "processing", "paid"],
      requisition_retirement_entry_status: [
        "submitted",
        "approved",
        "rejected",
      ],
      requisition_retirement_status: ["not_started", "pending", "completed"],
      requisition_status: [
        "draft",
        "submitted",
        "approved",
        "rejected",
        "cancelled",
        "under_review",
      ],
      rider_status: [
        "onboarding",
        "active",
        "suspended",
        "terminated",
        "inactive",
      ],
      risk_level: ["low", "medium", "high", "critical"],
      schedule_type: ["daily", "selected_weekdays", "weekly", "monthly"],
      staff_profile_review_status: [
        "draft",
        "submitted",
        "approved",
        "returned",
      ],
      user_role: ["owner", "rider", "accountant"],
    },
  },
  storage: {
    Enums: {
      buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
    },
  },
} as const
