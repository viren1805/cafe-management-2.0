import type { OrderItemSnapshot, OrderStatus } from "@/lib/orders";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type OrderRow = {
  id: string;
  created_at: string;
  table_number: number;
  session_id: string | null;
  items: OrderItemSnapshot[];
  total: number;
  special_instructions: string;
  status: OrderStatus;
  bill_requested_at: string | null;
  customer_token_hash: string | null;
};

export type OrderInsert = Omit<OrderRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

export type TableSessionRow = {
  id: string;
  created_at: string;
  table_number: number;
  bill_requested_at: string | null;
  paid_at: string | null;
  closed_at: string | null;
};

export type TableSessionAccessRow = {
  session_id: string;
  token_hash: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      orders: {
        Row: OrderRow;
        Insert: OrderInsert;
        Update: Partial<OrderInsert>;
        Relationships: [];
      };
      table_sessions: {
        Row: TableSessionRow;
        Insert: Omit<TableSessionRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<TableSessionRow>;
        Relationships: [];
      };
      table_session_access: {
        Row: TableSessionAccessRow;
        Insert: Omit<TableSessionAccessRow, "created_at"> & { created_at?: string };
        Update: Partial<TableSessionAccessRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      join_or_create_table_session: {
        Args: { p_table_number: number; p_token_hash: string };
        Returns: string;
      };
      create_table_session_order: {
        Args: {
          p_session_id: string;
          p_items: OrderItemSnapshot[];
          p_total: number;
          p_special_instructions: string;
        };
        Returns: string;
      };
      close_table_session: {
        Args: { p_session_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
