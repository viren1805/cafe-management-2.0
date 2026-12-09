import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import type { Database, TableSessionRow } from "@/lib/database.types";

export function getOrderServiceClient(): SupabaseClient<Database> | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function hashCustomerToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isOrderId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function getAuthorizedTableSession(
  client: SupabaseClient<Database>,
  sessionId: string,
  token: string,
): Promise<{ data: TableSessionRow | null; error: Error | null }> {
  const { data: access, error: accessError } = await client
    .from("table_session_access")
    .select("session_id")
    .eq("session_id", sessionId)
    .eq("token_hash", hashCustomerToken(token))
    .maybeSingle();

  if (accessError) return { data: null, error: accessError };
  if (!access) return { data: null, error: null };

  const { data, error } = await client
    .from("table_sessions")
    .select("id, created_at, table_number, bill_requested_at, paid_at, closed_at")
    .eq("id", sessionId)
    .maybeSingle();

  return { data, error };
}
