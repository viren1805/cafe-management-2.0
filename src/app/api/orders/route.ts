import { menu } from "@/lib/menu";
import {
  getAuthorizedTableSession,
  getOrderServiceClient,
  isOrderId,
} from "@/lib/order-service";

type SubmittedItem = {
  id: string;
  quantity: number;
  notes: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseItems(value: unknown): SubmittedItem[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 30) return null;

  const items: SubmittedItem[] = [];
  for (const candidate of value) {
    if (!isRecord(candidate)) return null;
    if (
      typeof candidate.id !== "string" ||
      !menu.some((menuItem) => menuItem.id === candidate.id) ||
      typeof candidate.quantity !== "number" ||
      !Number.isInteger(candidate.quantity) ||
      candidate.quantity < 1 ||
      candidate.quantity > 20 ||
      typeof candidate.notes !== "string" ||
      candidate.notes.length > 200
    ) {
      return null;
    }
    items.push({
      id: candidate.id,
      quantity: candidate.quantity,
      notes: candidate.notes.trim(),
    });
  }
  return items;
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Please send a valid order." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return Response.json({ error: "Please send a valid order." }, { status: 400 });
  }

  const sessionId = payload.sessionId;
  const sessionToken = payload.sessionToken;
  const items = parseItems(payload.items);
  const specialInstructions = payload.specialInstructions;

  if (
    typeof sessionId !== "string" ||
    !isOrderId(sessionId) ||
    typeof sessionToken !== "string" ||
    sessionToken.length < 32 ||
    !items ||
    typeof specialInstructions !== "string" ||
    specialInstructions.length > 500
  ) {
    return Response.json({ error: "Check the table session and order details, then try again." }, { status: 400 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json(
      { error: "Ordering is not configured yet. Ask the cafe manager to finish the Supabase setup." },
      { status: 503 },
    );
  }

  const { data: session, error: sessionError } = await getAuthorizedTableSession(
    client,
    sessionId,
    sessionToken,
  );
  if (sessionError) {
    console.error("Could not verify the table session:", sessionError.message);
    return Response.json({ error: "Your table session could not be verified." }, { status: 500 });
  }
  if (!session) {
    return Response.json({ error: "This table session could not be found. Scan your table QR again." }, { status: 404 });
  }
  if (session.closed_at || session.bill_requested_at) {
    return Response.json(
      { error: "This table visit has ended. Please ask the manager if you need anything else." },
      { status: 409 },
    );
  }

  const orderItems = items.map((item) => {
    const menuItem = menu.find((entry) => entry.id === item.id)!;
    return {
      id: menuItem.id,
      name: menuItem.name,
      quantity: item.quantity,
      unitPrice: menuItem.price,
      notes: item.notes,
    };
  });
  const total = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const { data: id, error } = await client.rpc("create_table_session_order", {
    p_session_id: session.id,
    p_items: orderItems,
    p_total: total,
    p_special_instructions: specialInstructions.trim(),
  });

  if (error || !id) {
    if (error?.message.includes("Table visit has ended")) {
      return Response.json(
        { error: "This table visit has ended. Ask the manager if you need anything else." },
        { status: 409 },
      );
    }
    console.error("Could not save customer order:", error?.message ?? "No order ID returned.");
    return Response.json({ error: "Your order could not be sent. Please try again." }, { status: 500 });
  }

  return Response.json({ id }, { status: 201 });
}
