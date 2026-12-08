import { randomBytes } from "node:crypto";
import { menu } from "@/lib/menu";
import { getOrderServiceClient, hashCustomerToken } from "@/lib/order-service";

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

  const tableNumber = payload.tableNumber;
  const items = parseItems(payload.items);
  const specialInstructions = payload.specialInstructions;

  if (
    typeof tableNumber !== "number" ||
    !Number.isInteger(tableNumber) ||
    tableNumber < 1 ||
    tableNumber > 50 ||
    !items ||
    typeof specialInstructions !== "string" ||
    specialInstructions.length > 500
  ) {
    return Response.json({ error: "Check the table number and order details, then try again." }, { status: 400 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json(
      { error: "Ordering is not configured yet. Ask the cafe manager to finish the Supabase setup." },
      { status: 503 },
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
  const customerToken = randomBytes(32).toString("base64url");
  const { data, error } = await client
    .from("orders")
    .insert({
      table_number: tableNumber,
      items: orderItems,
      total,
      special_instructions: specialInstructions.trim(),
      status: "new",
      bill_requested_at: null,
      customer_token_hash: hashCustomerToken(customerToken),
    })
    .select("id")
    .single();

  if (error) {
    console.error("Could not save customer order:", error.message);
    return Response.json({ error: "Your order could not be sent. Please try again." }, { status: 500 });
  }

  return Response.json({ id: data.id, token: customerToken }, { status: 201 });
}
