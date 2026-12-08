import { getOrderServiceClient, hashCustomerToken, isOrderId } from "@/lib/order-service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = request.headers.get("x-order-token");
  if (!isOrderId(id) || !token) {
    return Response.json({ error: "This order could not be found." }, { status: 404 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json({ error: "Order status is temporarily unavailable." }, { status: 503 });
  }

  const { data, error } = await client
    .from("orders")
    .select("id, table_number, status, bill_requested_at, created_at, items, total")
    .eq("id", id)
    .eq("customer_token_hash", hashCustomerToken(token))
    .maybeSingle();

  if (error) {
    console.error("Could not load customer order:", error.message);
    return Response.json({ error: "Order status is temporarily unavailable." }, { status: 500 });
  }
  if (!data) return Response.json({ error: "This order could not be found." }, { status: 404 });

  return Response.json(data);
}
