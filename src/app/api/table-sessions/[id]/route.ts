import { getAuthorizedTableSession, getOrderServiceClient, isOrderId } from "@/lib/order-service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = request.headers.get("x-table-session-token");
  if (!isOrderId(id) || !token) {
    return Response.json({ error: "This table visit could not be found." }, { status: 404 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json({ error: "Table visit details are temporarily unavailable." }, { status: 503 });
  }

  const { data: session, error: sessionError } = await getAuthorizedTableSession(client, id, token);
  if (sessionError) {
    console.error("Could not load table visit:", sessionError.message);
    return Response.json({ error: "Table visit details are temporarily unavailable." }, { status: 500 });
  }
  if (!session) return Response.json({ error: "This table visit could not be found." }, { status: 404 });

  const { data: orders, error: ordersError } = await client
    .from("orders")
    .select("id, created_at, table_number, session_id, items, total, special_instructions, status, bill_requested_at")
    .eq("session_id", id)
    .order("created_at", { ascending: true })
    .limit(100);

  if (ordersError) {
    console.error("Could not load table visit orders:", ordersError.message);
    return Response.json({ error: "Table visit details are temporarily unavailable." }, { status: 500 });
  }

  const visitTotal = (orders ?? [])
    .filter((order) => order.status !== "cancelled")
    .reduce((sum, order) => sum + order.total, 0);

  return Response.json({ ...session, orders: orders ?? [], total: visitTotal });
}
