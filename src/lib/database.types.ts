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
  items: OrderItemSnapshot[];
  total: number;
  special_instructions: string;
  status: OrderStatus;
  bill_requested_at: string | null;
  customer_token_hash: string;
};

export type OrderInsert = Omit<OrderRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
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
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
