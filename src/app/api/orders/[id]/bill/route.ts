import { getOrderServiceClient, hashCustomerToken, isOrderId } from "@/lib/order-service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = request.headers.get("x-order-token");
  if (!isOrderId(id) || !token) {
    return Response.json({ error: "This order could not be found." }, { status: 404 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json({ error: "Bill requests are temporarily unavailable." }, { status: 503 });
  }

  const tokenHash = hashCustomerToken(token);
  const { data: order, error: findError } = await client
    .from("orders")
    .select("id, bill_requested_at")
    .eq("id", id)
    .eq("customer_token_hash", tokenHash)
    .maybeSingle();

  if (findError) {
    console.error("Could not verify bill request:", findError.message);
    return Response.json({ error: "Your request could not be sent. Please try again." }, { status: 500 });
  }
  if (!order) return Response.json({ error: "This order could not be found." }, { status: 404 });
  if (order.bill_requested_at) return Response.json({ billRequestedAt: order.bill_requested_at });

  const requestedAt = new Date().toISOString();
  const { error } = await client
    .from("orders")
    .update({ bill_requested_at: requestedAt })
    .eq("id", id)
    .eq("customer_token_hash", tokenHash)
    .is("bill_requested_at", null);

  if (error) {
    console.error("Could not send bill request:", error.message);
    return Response.json({ error: "Your request could not be sent. Please try again." }, { status: 500 });
  }

  return Response.json({ billRequestedAt: requestedAt });
}
