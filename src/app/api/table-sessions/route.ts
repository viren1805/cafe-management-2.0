import { randomBytes } from "node:crypto";
import { getOrderServiceClient, hashCustomerToken } from "@/lib/order-service";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Please scan a valid table QR code." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return Response.json({ error: "Please scan a valid table QR code." }, { status: 400 });
  }

  const tableNumber = payload.tableNumber;
  if (
    typeof tableNumber !== "number" ||
    !Number.isInteger(tableNumber) ||
    tableNumber < 1 ||
    tableNumber > 50
  ) {
    return Response.json({ error: "This table QR code is not valid." }, { status: 400 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json(
      { error: "Table ordering is not configured yet. Ask the cafe manager to finish the Supabase setup." },
      { status: 503 },
    );
  }

  const token = randomBytes(32).toString("base64url");
  const { data: id, error } = await client.rpc("join_or_create_table_session", {
    p_table_number: tableNumber,
    p_token_hash: hashCustomerToken(token),
  });

  if (error || !id) {
    console.error("Could not start table session:", error?.message ?? "No session ID returned.");
    return Response.json(
      { error: "Could not start this table visit. Please try scanning the QR again." },
      { status: 500 },
    );
  }

  return Response.json({ id, token, tableNumber }, { status: 201 });
}
