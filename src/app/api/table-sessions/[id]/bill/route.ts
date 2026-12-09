import { getAuthorizedTableSession, getOrderServiceClient, isOrderId } from "@/lib/order-service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = request.headers.get("x-table-session-token");
  if (!isOrderId(id) || !token) {
    return Response.json({ error: "This table visit could not be found." }, { status: 404 });
  }

  const client = getOrderServiceClient();
  if (!client) {
    return Response.json({ error: "Bill requests are temporarily unavailable." }, { status: 503 });
  }

  const { data: session, error: sessionError } = await getAuthorizedTableSession(client, id, token);
  if (sessionError) {
    console.error("Could not verify table bill request:", sessionError.message);
    return Response.json({ error: "Your bill request could not be sent." }, { status: 500 });
  }
  if (!session) return Response.json({ error: "This table visit could not be found." }, { status: 404 });
  if (session.closed_at) {
    return Response.json({ error: "This table visit has already been closed." }, { status: 409 });
  }
  if (session.bill_requested_at) {
    return Response.json({ billRequestedAt: session.bill_requested_at });
  }

  const { count, error: countError } = await client
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("session_id", id)
    .neq("status", "cancelled");

  if (countError) {
    console.error("Could not check table visit orders:", countError.message);
    return Response.json({ error: "Your bill request could not be sent." }, { status: 500 });
  }
  if (!count) {
    return Response.json({ error: "Place an order before requesting the bill." }, { status: 409 });
  }

  const requestedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await client
    .from("table_sessions")
    .update({ bill_requested_at: requestedAt })
    .eq("id", id)
    .is("bill_requested_at", null)
    .is("closed_at", null)
    .select("bill_requested_at")
    .maybeSingle();

  if (updateError) {
    console.error("Could not send table bill request:", updateError.message);
    return Response.json({ error: "Your bill request could not be sent. Please try again." }, { status: 500 });
  }
  if (updated?.bill_requested_at) {
    return Response.json({ billRequestedAt: updated.bill_requested_at });
  }

  const { data: latest, error: latestError } = await client
    .from("table_sessions")
    .select("bill_requested_at, closed_at")
    .eq("id", id)
    .maybeSingle();

  if (latestError) {
    console.error("Could not confirm table bill request:", latestError.message);
    return Response.json({ error: "Your bill request could not be confirmed." }, { status: 500 });
  }
  if (latest?.bill_requested_at) {
    return Response.json({ billRequestedAt: latest.bill_requested_at });
  }
  return Response.json({ error: "This table visit has already been closed." }, { status: 409 });
}
