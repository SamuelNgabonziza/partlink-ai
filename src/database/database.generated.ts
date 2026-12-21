// Generated from the isolated PostgreSQL 17 schema. See docs/DATABASE_MIGRATION_GUIDE.md.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      catalogue_imports: {
        Row: {
          id: string
          owner_id: string
          manufacturer: string
          model: string
          part_number: string
          category: string
          attributes: Json
          price: string | null
          currency: string | null
          availability: string | null
          source_reference: string | null
          source_label: string
          rights: string
          original_row: Json
          created_at: string
        }
        Insert: {
          manufacturer: string
          model: string
          part_number: string
          category: string
          attributes: Json
          price?: string | null
          currency?: string | null
          availability?: string | null
          source_reference?: string | null
          source_label: string
          rights: string
          original_row: Json
        }
        Update: never
        Relationships: []
      }
      account_roles: {
        Row: {
          assigned_at: string
          role: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          role: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      catalogue_releases: {
        Row: {
          published_at: string
          retired_at: string | null
          revision_id: string
          snapshot: Json
        }
        Insert: {
          published_at?: string
          retired_at?: string | null
          revision_id: string
          snapshot: Json
        }
        Update: {
          published_at?: string
          retired_at?: string | null
          revision_id?: string
          snapshot?: Json
        }
        Relationships: []
      }
      compatibility_assessments: {
        Row: {
          catalogue_revision: string
          configuration: Json
          created_at: string
          decision_basis: string
          evaluated_on: string
          id: string
          identification_id: string
          job_id: string
          model_id: string | null
          owner_id: string
          part_id: string | null
          requested_model: string
          verdict: string
        }
        Insert: {
          catalogue_revision: string
          configuration: Json
          created_at?: string
          decision_basis: string
          evaluated_on: string
          id?: string
          identification_id: string
          job_id: string
          model_id?: string | null
          owner_id: string
          part_id?: string | null
          requested_model: string
          verdict: string
        }
        Update: {
          catalogue_revision?: string
          configuration?: Json
          created_at?: string
          decision_basis?: string
          evaluated_on?: string
          id?: string
          identification_id?: string
          job_id?: string
          model_id?: string | null
          owner_id?: string
          part_id?: string | null
          requested_model?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "compatibility_assessments_catalogue_revision_fkey"
            columns: ["catalogue_revision"]
            isOneToOne: false
            referencedRelation: "catalogue_releases"
            referencedColumns: ["revision_id"]
          },
          {
            foreignKeyName: "compatibility_assessments_owner_id_job_id_identification_i_fkey"
            columns: ["owner_id", "job_id", "identification_id"]
            isOneToOne: false
            referencedRelation: "device_identifications"
            referencedColumns: ["owner_id", "job_id", "id"]
          },
        ]
      }
      device_identifications: {
        Row: {
          catalogue_revision: string | null
          configuration: Json
          created_at: string
          id: string
          input_method: string
          job_id: string
          model_id: string | null
          owner_id: string
          updated_at: string
        }
        Insert: {
          catalogue_revision?: string | null
          configuration?: Json
          created_at?: string
          id?: string
          input_method: string
          job_id: string
          model_id?: string | null
          owner_id?: string
          updated_at?: string
        }
        Update: {
          catalogue_revision?: string | null
          configuration?: Json
          created_at?: string
          id?: string
          input_method?: string
          job_id?: string
          model_id?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_identifications_catalogue_revision_fkey"
            columns: ["catalogue_revision"]
            isOneToOne: false
            referencedRelation: "catalogue_releases"
            referencedColumns: ["revision_id"]
          },
          {
            foreignKeyName: "device_identifications_owner_id_job_id_fkey"
            columns: ["owner_id", "job_id"]
            isOneToOne: false
            referencedRelation: "repair_jobs"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      quotation_line_items: {
        Row: {
          created_at: string
          description: string
          id: string
          kind: string
          owner_id: string
          quantity: number
          quotation_id: string
          unit_charge_minor: number
          unit_cost_minor: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          kind: string
          owner_id?: string
          quantity: number
          quotation_id: string
          unit_charge_minor: number
          unit_cost_minor: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          kind?: string
          owner_id?: string
          quantity?: number
          quotation_id?: string
          unit_charge_minor?: number
          unit_cost_minor?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotation_line_items_owner_id_quotation_id_fkey"
            columns: ["owner_id", "quotation_id"]
            isOneToOne: false
            referencedRelation: "repair_quotations"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      repair_jobs: {
        Row: {
          closed_at: string | null
          created_at: string
          id: string
          owner_id: string
          saved: boolean
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          closed_at?: string | null
          created_at?: string
          id?: string
          owner_id?: string
          saved?: boolean
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          id?: string
          owner_id?: string
          saved?: boolean
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_jobs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      repair_quotations: {
        Row: {
          created_at: string
          currency: string
          id: string
          job_id: string
          owner_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          job_id: string
          owner_id?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          job_id?: string
          owner_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_quotations_owner_id_job_id_fkey"
            columns: ["owner_id", "job_id"]
            isOneToOne: false
            referencedRelation: "repair_jobs"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      saved_devices: {
        Row: {
          catalogue_revision: string
          configuration: Json
          created_at: string
          id: string
          label: string
          model_id: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          catalogue_revision: string
          configuration?: Json
          created_at?: string
          id?: string
          label: string
          model_id: string
          owner_id?: string
          updated_at?: string
        }
        Update: {
          catalogue_revision?: string
          configuration?: Json
          created_at?: string
          id?: string
          label?: string
          model_id?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_devices_catalogue_revision_fkey"
            columns: ["catalogue_revision"]
            isOneToOne: false
            referencedRelation: "catalogue_releases"
            referencedColumns: ["revision_id"]
          },
          {
            foreignKeyName: "saved_devices_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      sourcing_participants: {
        Row: {
          created_at: string
          owner_id: string
          request_id: string
          supplier_id: string
        }
        Insert: {
          created_at?: string
          owner_id?: string
          request_id: string
          supplier_id: string
        }
        Update: {
          created_at?: string
          owner_id?: string
          request_id?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_participants_owner_id_request_id_fkey"
            columns: ["owner_id", "request_id"]
            isOneToOne: false
            referencedRelation: "sourcing_requests"
            referencedColumns: ["owner_id", "id"]
          },
          {
            foreignKeyName: "sourcing_participants_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      sourcing_requests: {
        Row: {
          budget_minor: number | null
          collaboration: boolean
          component: string
          created_at: string
          device_model: string
          fulfillment_area: string | null
          id: string
          manufacturer: string | null
          market_category: string | null
          market_condition: string | null
          market_deadline: string | null
          market_fulfillment: string | null
          market_listing: string | null
          market_publication_at: string | null
          market_required_by: string | null
          market_seller: string | null
          market_state: string | null
          market_supplier_name: string | null
          market_version: number | null
          opened_at: string | null
          owner_id: string
          part_number: string | null
          quantity: number
          quote_currency: string
          scope: string
          specifications: Json
          status: string
          training: boolean
          updated_at: string
        }
        Insert: {
          budget_minor?: number | null
          collaboration?: boolean
          component: string
          created_at?: string
          device_model: string
          fulfillment_area?: string | null
          id?: string
          manufacturer?: string | null
          opened_at?: string | null
          owner_id?: string
          part_number?: string | null
          quantity?: number
          quote_currency?: string
          scope: string
          specifications?: Json
          status?: string
          training?: boolean
          updated_at?: string
        }
        Update: {
          budget_minor?: number | null
          collaboration?: boolean
          component?: string
          created_at?: string
          device_model?: string
          fulfillment_area?: string | null
          id?: string
          manufacturer?: string | null
          opened_at?: string | null
          owner_id?: string
          part_number?: string | null
          quantity?: number
          quote_currency?: string
          scope?: string
          specifications?: Json
          status?: string
          training?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_requests_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      supplier_offers: {
        Row: {
          availability: string
          condition: string
          created_at: string
          currency: string
          delivery_days: number | null
          evidence_note: string | null
          expires_at: string | null
          id: string
          manual_source: string | null
          observed_at: string
          offered_manufacturer: string | null
          offered_part: string | null
          offered_specifications: Json
          origin: string
          owner_id: string
          quantity: number
          request_id: string
          response: string
          simulated: boolean
          status: string
          supplier_id: string | null
          supplier_label: string | null
          transport_minor: number
          unit_price_minor: number
          updated_at: string
        }
        Insert: {
          availability?: string
          condition: string
          created_at?: string
          currency?: string
          delivery_days?: number | null
          evidence_note?: string | null
          expires_at?: string | null
          id?: string
          manual_source?: string | null
          observed_at?: string
          offered_manufacturer?: string | null
          offered_part?: string | null
          offered_specifications?: Json
          origin: string
          owner_id: string
          quantity: number
          request_id: string
          response?: string
          simulated?: boolean
          status?: string
          supplier_id?: string | null
          supplier_label?: string | null
          transport_minor?: number
          unit_price_minor: number
          updated_at?: string
        }
        Update: {
          availability?: string
          condition?: string
          created_at?: string
          currency?: string
          delivery_days?: number | null
          evidence_note?: string | null
          expires_at?: string | null
          id?: string
          manual_source?: string | null
          observed_at?: string
          offered_manufacturer?: string | null
          offered_part?: string | null
          offered_specifications?: Json
          origin?: string
          owner_id?: string
          quantity?: number
          request_id?: string
          response?: string
          simulated?: boolean
          status?: string
          supplier_id?: string | null
          supplier_label?: string | null
          transport_minor?: number
          unit_price_minor?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_offers_owner_id_request_id_fkey"
            columns: ["owner_id", "request_id"]
            isOneToOne: false
            referencedRelation: "sourcing_requests"
            referencedColumns: ["owner_id", "id"]
          },
          {
            foreignKeyName: "supplier_offers_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      supplier_inventory: {
        Row: { catalogue_id: string; listing_id: string; marketplace: Json | null }
        Insert: never
        Update: never
        Relationships: []
      }
      sourcing_quote_events: {
        Row: { request_id: string; version: number; operation_id: string; actor_side: string; action: string;
          occurred_at: string; note: string | null; terms: Json | null; proposal: Json | null }
        Insert: never
        Update: never
        Relationships: []
      }
      supplier_business_profiles: {
        Row: {
          accepts_marketplace_quotes: boolean
          business_email: string | null
          business_name: string
          business_phone: string | null
          country_code: string
          created_at: string
          device_categories: string[]
          locality: string
          part_categories: string[]
          service_areas: string[]
          updated_at: string
          user_id: string
          verification_status: string
          verified_at: string | null
        }
        Insert: {
          business_email?: string | null
          business_name: string
          business_phone?: string | null
          country_code: string
          created_at?: string
          device_categories: string[]
          locality: string
          part_categories: string[]
          service_areas: string[]
          updated_at?: string
          user_id?: string
          verification_status?: string
          verified_at?: string | null
        }
        Update: {
          business_email?: string | null
          business_name?: string
          business_phone?: string | null
          country_code?: string
          created_at?: string
          device_categories?: string[]
          locality?: string
          part_categories?: string[]
          service_areas?: string[]
          updated_at?: string
          user_id?: string
          verification_status?: string
          verified_at?: string | null
          accepts_marketplace_quotes?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "supplier_business_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      supplier_profiles: {
        Row: {
          created_at: string
          trading_name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          trading_name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          trading_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          created_at: string
          currency: string
          history_opt_in: boolean
          preferred_component: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          currency?: string
          history_opt_in?: boolean
          preferred_component?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          currency?: string
          history_opt_in?: boolean
          preferred_component?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      workspace_records: {
        Row: {
          kind: string
          last_operation: string
          owner_id: string
          payload: Json | null
          record_id: string
          revision: number
          updated_at: string
        }
        Insert: {
          kind: string
          last_operation: string
          owner_id?: string
          payload?: Json | null
          record_id: string
          revision: number
          updated_at?: string
        }
        Update: {
          kind?: string
          last_operation?: string
          owner_id?: string
          payload?: Json | null
          record_id?: string
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_records_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
    }
    Views: {
      supplier_inventory_rows: {
        Row: {
          id: string
          owner_id: string
          manufacturer: string
          model: string
          part_number: string
          category: string
          attributes: Json
          rights: string
          quantity: number | null
          condition: string | null
          availability: string | null
          currency: string | null
          price_minor: number | null
          revision: number
          updated_at: string
          published: boolean
        }
        Relationships: []
      }
    }
    Functions: {
      list_supplier_inventory: {
        Args: { p_search: string; p_filter: string; p_page: number }
        Returns: Json
      }
      place_market_order: { Args: { p_request: string; p_quote_version: number; p_operation: string; p_confirm: boolean }; Returns: string }
      advance_market_order: { Args: { p_order: string; p_version: number; p_operation: string; p_action: string; p_confirm: boolean; p_note?: string }; Returns: string }
      read_market_orders: { Args: { p_order?: string; p_request?: string }; Returns: Json }
      read_inventory_reservations: { Args: { p_stock: string[] }; Returns: Json }
      marketplace_quote_enabled: { Args: { p_listing: string }; Returns: boolean }
      manage_marketplace_quote: { Args: { command: Json }; Returns: string }
      read_marketplace_quotes: { Args: { p_request?: string }; Returns: Json }
      marketplace_photo_path: { Args: { p_listing: string; p_owned?: boolean }; Returns: string | null }
      marketplace_photo_ids: { Args: { p_listings: string[] }; Returns: string[] }
      find_marketplace_offers: { Args: { p_filters: Json }; Returns: Json }
      get_marketplace_offer: { Args: { p_listing: string }; Returns: Json }
      get_marketplace_supplier: { Args: { p_supplier: string }; Returns: Json }
      save_supplier_marketplace_inventory: {
        Args: { p_id: string; p_revision: number; p_part: Json; p_quantity: number; p_condition: string;
          p_availability: string; p_currency: string; p_price_minor: number; p_reviewed: boolean;
          p_publish: boolean; p_publish_authorized: boolean; p_name: string; p_supplier_declares_fit: boolean; p_publish_details: boolean }
        Returns: number
      }
      list_public_supplier_offers: {
        Args: { p_after?: string }
        Returns: { listing_id: string; manufacturer: string; model: string; part_number: string; category: string;
          condition: string; availability: string; currency: string; price_minor: number }[]
      }
      save_supplier_inventory: {
        Args: { p_id: string; p_revision: number; p_part: Json; p_quantity: number; p_condition: string;
          p_availability: string; p_currency: string; p_price_minor: number; p_reviewed: boolean;
          p_publish: boolean; p_publish_authorized: boolean }
        Returns: number
      }
      manage_sourcing: {
        Args: { command: Json }
        Returns: string
      }
      sync_workspace_record: {
        Args: {
          account: string
          base_revision: number
          operation_id: string
          record_key: string
          record_kind: string
          workspace_payload: Json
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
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
  public: {
    Enums: {},
  },
} as const
