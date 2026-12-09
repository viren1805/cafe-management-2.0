import type { Json } from "@/lib/database.types";

export type OrderStatus = "new" | "preparing" | "ready" | "served" | "completed" | "cancelled";

export type OrderItemSnapshot = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  notes: string;
};

export type Order = {
  id: string;
  created_at: string;
  table_number: number;
  session_id: string | null;
  items: Json;
  total: number;
  special_instructions: string;
  status: OrderStatus;
  bill_requested_at: string | null;
};

export type TableSession = {
  id: string;
  created_at: string;
  table_number: number;
  bill_requested_at: string | null;
  paid_at: string | null;
  closed_at: string | null;
};

export type TableSessionAccess = {
  id: string;
  token: string;
  tableNumber: number;
};

export function readOrderItems(value: Json): OrderItemSnapshot[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (
      typeof item === "object" &&
      item !== null &&
      !Array.isArray(item) &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.quantity === "number" &&
      typeof item.unitPrice === "number" &&
      typeof item.notes === "string"
    ) {
      return [
        {
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          notes: item.notes,
        },
      ];
    }

    return [];
  });
}

export function formatOrderNumber(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

export function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}
