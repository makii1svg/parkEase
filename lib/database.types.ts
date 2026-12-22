export type UserRole = "admin" | "attendant" | "customer";

type TableShape<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: TableShape<
        {
          user_id: string;
          email: string;
          full_name: string;
          last_name: string | null;
          middle_name: string | null;
          first_name: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          email: string;
          full_name: string;
          last_name?: string | null;
          middle_name?: string | null;
          first_name?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        },
        {
          email?: string;
          full_name?: string;
          last_name?: string | null;
          middle_name?: string | null;
          first_name?: string | null;
          role?: UserRole;
          updated_at?: string;
        }
      >;
      locations: TableShape<
        {
          id: string;
          code: string;
          name: string;
          address: string;
          parking_type: string;
          operating_hours: string;
          operating_start_time: string | null;
          operating_end_time: string | null;
          status: "open" | "closed" | "maintenance";
          photo_path: string | null;
          hourly_rate_php: number;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          code: string;
          name: string;
          address: string;
          parking_type: string;
          operating_hours?: string;
          operating_start_time?: string | null;
          operating_end_time?: string | null;
          status?: "open" | "closed" | "maintenance";
          photo_path?: string | null;
          hourly_rate_php?: number;
          created_at?: string;
          updated_at?: string;
        },
        {
          code?: string;
          name?: string;
          address?: string;
          parking_type?: string;
          operating_hours?: string;
          operating_start_time?: string | null;
          operating_end_time?: string | null;
          status?: "open" | "closed" | "maintenance";
          photo_path?: string | null;
          hourly_rate_php?: number;
          updated_at?: string;
        }
      >;
      slots: TableShape<
        {
          id: string;
          location_id: string;
          code: string;
          slot_type: "regular" | "motorcycle" | "pwd";
          floor: string | null;
          status: "available" | "maintenance";
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          location_id: string;
          code: string;
          slot_type?: "regular" | "motorcycle" | "pwd";
          floor?: string | null;
          status?: "available" | "maintenance";
          created_at?: string;
          updated_at?: string;
        },
        {
          status?: "available" | "maintenance";
          slot_type?: "regular" | "motorcycle" | "pwd";
          floor?: string | null;
          updated_at?: string;
        }
      >;
      vehicles: TableShape<
        {
          id: string;
          owner_id: string;
          plate: string;
          make: string | null;
          model: string | null;
          vehicle_type: "car" | "motorcycle";
          qr_payload: string;
          qr_token_hash: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          owner_id: string;
          plate: string;
          make?: string | null;
          model?: string | null;
          vehicle_type: "car" | "motorcycle";
          qr_payload: string;
          qr_token_hash: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          plate?: string;
          make?: string | null;
          model?: string | null;
          vehicle_type?: "car" | "motorcycle";
          qr_payload?: string;
          qr_token_hash?: string;
          deleted_at?: string | null;
          updated_at?: string;
        }
      >;
      location_vehicle_rates: TableShape<
        {
          location_id: string;
          vehicle_type: "car" | "motorcycle";
          rate_php: number | null;
          created_at: string;
          updated_at: string;
        },
        {
          location_id: string;
          vehicle_type: "car" | "motorcycle";
          rate_php?: number | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          rate_php?: number | null;
          updated_at?: string;
        }
      >;
      parking_settings: TableShape<
        {
          id: boolean;
          reservation_grace_period_minutes: number;
          booking_window_days: number | null;
          early_arrival_allowance_minutes: number | null;
          cancellation_cutoff_minutes: number | null;
          slot_limit: number;
          created_at: string;
          updated_at: string;
        },
        {
          id?: boolean;
          reservation_grace_period_minutes?: number;
          booking_window_days?: number | null;
          early_arrival_allowance_minutes?: number | null;
          cancellation_cutoff_minutes?: number | null;
          slot_limit?: number;
          created_at?: string;
          updated_at?: string;
        },
        {
          reservation_grace_period_minutes?: number;
          booking_window_days?: number | null;
          early_arrival_allowance_minutes?: number | null;
          cancellation_cutoff_minutes?: number | null;
          slot_limit?: number;
          updated_at?: string;
        }
      >;
      reservations: TableShape<
        {
          id: string;
          customer_id: string;
          slot_id: string;
          vehicle_id: string | null;
          reservation_code: string;
          entry_token_hash: string;
          entry_token_used_at: string | null;
          status:
            | "reserved"
            | "occupied"
            | "awaiting_payment"
            | "completed"
            | "cancelled"
            | "expired";
          hourly_rate_php: number;
          fee_php: number | null;
          reserved_at: string;
          start_at: string | null;
          end_at: string | null;
          entry_at: string | null;
          exit_at: string | null;
          cancelled_at: string | null;
          cancellation_reason: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          customer_id: string;
          slot_id: string;
          vehicle_id?: string | null;
          reservation_code: string;
          entry_token_hash: string;
          entry_token_used_at?: string | null;
          status?:
            | "reserved"
            | "occupied"
            | "awaiting_payment"
            | "completed"
            | "cancelled"
            | "expired";
          hourly_rate_php: number;
          fee_php?: number | null;
          reserved_at?: string;
          start_at?: string | null;
          end_at?: string | null;
          entry_at?: string | null;
          exit_at?: string | null;
          cancelled_at?: string | null;
          cancellation_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          entry_token_used_at?: string | null;
          status?:
            | "reserved"
            | "occupied"
            | "awaiting_payment"
            | "completed"
            | "cancelled"
            | "expired";
          fee_php?: number | null;
          entry_at?: string | null;
          exit_at?: string | null;
          cancelled_at?: string | null;
          cancellation_reason?: string | null;
          updated_at?: string;
        }
      >;
      payments: TableShape<
        {
          id: string;
          reservation_id: string;
          attendant_id: string;
          amount_php: number;
          method: "cash" | "manual_card" | "other";
          reference: string | null;
          paid_at: string;
          voided_at: string | null;
          voided_by: string | null;
          void_reason: string | null;
          replacement_for_id: string | null;
          created_at: string;
        },
        {
          id?: string;
          reservation_id: string;
          attendant_id: string;
          amount_php: number;
          method: "cash" | "manual_card" | "other";
          reference?: string | null;
          paid_at?: string;
          voided_at?: string | null;
          voided_by?: string | null;
          void_reason?: string | null;
          replacement_for_id?: string | null;
          created_at?: string;
        },
        {
          reference?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          void_reason?: string | null;
          replacement_for_id?: string | null;
        }
      >;
      activity_logs: TableShape<
        {
          id: string;
          actor_id: string | null;
          actor_role: string | null;
          actor_name: string | null;
          action: string;
          action_type:
            | "payment"
            | "check-in"
            | "check-out"
            | "reservation"
            | "account"
            | "settings";
          entity_type: string;
          entity_id: string | null;
          details: Record<string, unknown>;
          related_records: Record<string, unknown>;
          old_values: Record<string, unknown>;
          new_values: Record<string, unknown>;
          created_at: string;
        },
        {
          id?: string;
          actor_id?: string | null;
          actor_role?: string | null;
          actor_name?: string | null;
          action: string;
          action_type:
            | "payment"
            | "check-in"
            | "check-out"
            | "reservation"
            | "account"
            | "settings";
          entity_type: string;
          entity_id?: string | null;
          details?: Record<string, unknown>;
          related_records?: Record<string, unknown>;
          old_values?: Record<string, unknown>;
          new_values?: Record<string, unknown>;
          created_at?: string;
        },
        {
          actor_id?: string | null;
          actor_role?: string | null;
          actor_name?: string | null;
          action?: string;
          action_type?: 
            | "payment"
            | "check-in"
            | "check-out"
            | "reservation"
            | "account"
            | "settings";
          entity_type?: string;
          entity_id?: string | null;
          details?: Record<string, unknown>;
          related_records?: Record<string, unknown>;
          old_values?: Record<string, unknown>;
          new_values?: Record<string, unknown>;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      current_profile_role: {
        Args: Record<string, never>;
        Returns: string;
      };
      create_customer_vehicle: {
        Args: {
          p_plate: string;
          p_make: string | null;
          p_model: string | null;
          p_vehicle_type: string;
        };
        Returns: string;
      };
      update_customer_vehicle: {
        Args: {
          p_vehicle_id: string;
          p_plate: string;
          p_make: string | null;
          p_model: string | null;
          p_vehicle_type: string;
        };
        Returns: boolean;
      };
      delete_customer_vehicle: {
        Args: { p_vehicle_id: string };
        Returns: boolean;
      };
      regenerate_customer_vehicle_qr: {
        Args: { p_vehicle_id: string };
        Returns: string;
      };
      set_location_vehicle_rate: {
        Args: {
          p_location_id: string;
          p_vehicle_type: "car" | "motorcycle";
          p_rate_php: number;
        };
        Returns: boolean;
      };
      update_parking_settings: {
        Args: {
          p_reservation_grace_period_minutes: number;
          p_booking_window_days: number | null;
          p_early_arrival_allowance_minutes: number | null;
          p_cancellation_cutoff_minutes: number | null;
          p_slot_limit: number;
        };
        Returns: boolean;
      };
      record_activity_log: {
        Args: {
          p_action: string;
          p_entity_type: string;
          p_entity_id: string | null;
          p_details: Record<string, unknown>;
        };
        Returns: string;
      };
      record_structured_activity: {
        Args: {
          p_action: string;
          p_action_type:
            | "payment"
            | "check-in"
            | "check-out"
            | "reservation"
            | "account"
            | "settings";
          p_entity_type: string;
          p_entity_id: string | null;
          p_related_records: Record<string, unknown>;
          p_old_values: Record<string, unknown>;
          p_new_values: Record<string, unknown>;
        };
        Returns: string;
      };
      cancel_reservation_by_admin: {
        Args: {
          p_reservation_id: string;
          p_reason: string;
        };
        Returns: boolean;
      };
      void_payment: {
        Args: {
          p_payment_id: string;
          p_reason: string;
        };
        Returns: boolean;
      };
      record_replacement_payment: {
        Args: {
          p_voided_payment_id: string;
          p_method: string;
          p_reference: string | null;
        };
        Returns: {
          created_payment_id: string;
          created_amount_php: number;
          created_method: string;
          created_paid_at: string;
        }[];
      };
      get_public_slot_status: {
        Args: Record<string, never>;
        Returns: {
          location_id: string;
          slot_id: string;
          slot_code: string;
          status: "available" | "reserved" | "occupied" | "maintenance";
        }[];
      };
      create_reservation: {
        Args: { p_slot_id: string; p_vehicle_id: string };
        Returns: {
          created_id: string;
          created_code: string;
          created_reserved_at: string;
          created_location_name: string;
          created_slot_code: string;
          created_hourly_rate_php: number;
        }[];
      };
      create_scheduled_reservation: {
        Args: {
          p_slot_id: string;
          p_vehicle_id: string;
          p_start_at: string;
          p_end_at: string;
        };
        Returns: {
          created_id: string;
          created_code: string;
          created_reserved_at: string;
          created_location_name: string;
          created_slot_code: string;
          created_hourly_rate_php: number;
          created_start_at: string;
          created_end_at: string;
        }[];
      };
      create_unified_reservation: {
        Args: {
          p_slot_id: string;
          p_vehicle_id: string;
          p_start_at: string | null;
          p_end_at: string;
          p_start_now: boolean;
        };
        Returns: {
          created_id: string;
          created_code: string;
          created_reserved_at: string;
          created_location_name: string;
          created_slot_code: string;
          created_hourly_rate_php: number;
          created_start_at: string;
          created_end_at: string;
        }[];
      };
      cancel_reservation: {
        Args: { p_reservation_id: string };
        Returns: boolean;
      };
      confirm_reservation_entry: {
        Args: {
          p_reservation_code: string;
          p_pwd_verified?: boolean;
        };
        Returns: {
          created_id: string;
          created_code: string;
          created_entry_at: string | null;
          created_location_name: string;
          created_slot_code: string;
          created_expired: boolean;
        }[];
      };
      check_in_walk_in: {
        Args: {
          p_vehicle_code: string;
          p_location_id: string;
          p_slot_id: string;
          p_pwd_verified: boolean;
        };
        Returns: {
          created_id: string;
          created_code: string;
          created_entry_at: string | null;
          created_location_name: string;
          created_slot_code: string;
          created_expired: boolean;
        }[];
      };
      complete_reservation_checkout: {
        Args: {
          p_reservation_code: string;
          p_method: string;
          p_reference: string | null;
        };
        Returns: {
          created_payment_id: string;
          created_code: string;
          created_amount_php: number;
          created_method: string;
          created_paid_at: string;
          created_location_name: string;
          created_slot_code: string;
          created_entry_at: string;
          created_exit_at: string;
          created_fee_php: number;
        }[];
      };
      confirm_reservation_exit: {
        Args: { p_reservation_code: string };
        Returns: {
          created_id: string;
          created_code: string;
          created_exit_at: string;
          created_fee_php: number;
          created_location_name: string;
          created_slot_code: string;
        }[];
      };
      record_manual_payment: {
        Args: {
          p_reservation_code: string;
          p_method: string;
          p_reference: string | null;
        };
        Returns: {
          created_payment_id: string;
          created_code: string;
          created_amount_php: number;
          created_method: string;
          created_paid_at: string;
          created_location_name: string;
          created_slot_code: string;
        }[];
      };
      lookup_attendant_parking: {
        Args: { p_lookup: string };
        Returns: {
          code_to_use: string;
          vehicle_code: string | null;
          reservation_code: string | null;
          reservation_status:
            | "reserved"
            | "occupied"
            | "awaiting_payment"
            | "completed"
            | "cancelled"
            | "expired"
            | null;
          plate: string | null;
          vehicle_type: "car" | "motorcycle" | null;
          customer_name: string | null;
          slot_code: string | null;
          slot_type: "regular" | "motorcycle" | "pwd" | null;
          location_name: string | null;
          reserved_at: string | null;
          start_at: string | null;
          end_at: string | null;
          entry_at: string | null;
          exit_at: string | null;
          hourly_rate_php: number | null;
          fee_php: number | null;
          fee_due_php: number | null;
          seconds_parked: number | null;
        }[];
      };
      get_attendant_today_payments: {
        Args: Record<PropertyKey, never>;
        Returns: {
          payment_id: string;
          plate: string | null;
          location_name: string;
          slot_code: string;
          amount_php: number;
          method: "cash" | "manual_card" | "other";
          paid_at: string;
        }[];
      };
      search_attendant_today_by_plate: {
        Args: { p_plate: string };
        Returns: {
          reservation_code: string;
          reservation_status:
            | "reserved"
            | "occupied"
            | "awaiting_payment"
            | "completed"
            | "cancelled"
            | "expired";
        }[];
      };
      get_attendant_reservation_vehicles: {
        Args: { p_reservation_code: string };
        Returns: {
            plate: string;
            vehicle_type: string;
        }[];
      };
      get_attendant_entry_block_reason: {
        Args: { p_reservation_code: string };
        Returns: string | null;
      };
      link_attendant_reservation_vehicle: {
        Args: {
            p_reservation_code: string;
            p_plate: string;
            p_vehicle_type: string;
            p_is_new_vehicle: boolean;
        };
        Returns: {
            created_reservation_id: string;
            created_plate: string;
            created_vehicle_type: string;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
