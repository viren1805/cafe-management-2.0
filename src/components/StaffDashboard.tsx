"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import {
  Check,
  ChefHat,
  Clock3,
  Coffee,
  LogOut,
  Printer,
  ReceiptText,
  RefreshCw,
  UtensilsCrossed,
} from "lucide-react";
import StaffLogin from "@/components/StaffLogin";
import { formatPrice } from "@/lib/menu";
import {
  formatOrderNumber,
  formatTime,
  readOrderItems,
  type Order,
  type OrderStatus,
  type TableSession,
} from "@/lib/orders";
import { supabase } from "@/lib/supabase";

type DashboardMode = "manager" | "kitchen";

const statusNames: Record<OrderStatus, string> = {
  new: "New",
  preparing: "Preparing",
  ready: "Ready",
  served: "Served",
  completed: "Completed",
  cancelled: "Cancelled",
};

const nextKitchenStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  new: "preparing",
  preparing: "ready",
};

function prettyDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(date);
}

export default function StaffDashboard({ mode }: { mode: DashboardMode }) {
  const [checkingSession, setCheckingSession] = useState(Boolean(supabase));
  const [signedIn, setSignedIn] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tableSessions, setTableSessions] = useState<TableSession[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [activeFilter, setActiveFilter] = useState<"active" | "all">("active");
  const [busyOrderId, setBusyOrderId] = useState("");
  const [origin, setOrigin] = useState("");
  const [printingSessionId, setPrintingSessionId] = useState("");
  const title = mode === "manager" ? "The floor" : "The kitchen";

  const loadOrders = useCallback(async () => {
    if (!supabase) return;
    setLoadingOrders(true);
    const [ordersResult, sessionsResult] = await Promise.all([
      supabase
        .from("orders")
        .select("id, created_at, table_number, session_id, items, total, special_instructions, status, bill_requested_at")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("table_sessions")
        .select("id, created_at, table_number, bill_requested_at, paid_at, closed_at")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    setLoadingOrders(false);
    if (ordersResult.error) {
      console.error("Could not load staff orders:", ordersResult.error.message);
      setLoadError("Orders couldn’t be loaded. Check your connection and Supabase policies.");
      return;
    }
    setOrders(ordersResult.data ?? []);
    if (sessionsResult.error) {
      console.error("Could not load table visits:", sessionsResult.error.message);
      setLoadError("Table visits couldn’t be loaded. Run the table-session migration in Supabase.");
      return;
    }
    setLoadError("");
    setTableSessions(sessionsResult.data ?? []);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setOrigin(window.location.origin), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!printingSessionId) return;
    const printTimer = window.setTimeout(() => window.print(), 80);
    const resetPrintTarget = () => setPrintingSessionId("");
    window.addEventListener("afterprint", resetPrintTarget);
    return () => {
      window.clearTimeout(printTimer);
      window.removeEventListener("afterprint", resetPrintTarget);
    };
  }, [printingSessionId]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let mounted = true;
    void client.auth.getSession().then(({ data, error }) => {
      if (error) console.error("Could not check staff session:", error.message);
      if (mounted) {
        setSignedIn(Boolean(data.session));
        setCheckingSession(false);
      }
    });
    const { data: authListener } = client.auth.onAuthStateChange((_event, session) => {
      if (mounted) setSignedIn(Boolean(session));
    });
    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!signedIn || !supabase) return;
    const client = supabase;
    const refreshTimer = window.setTimeout(() => void loadOrders(), 0);
    const channel = client
      .channel(`orders-${mode}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void loadOrders();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "table_sessions" }, () => {
        void loadOrders();
      })
      .subscribe((status, error) => {
        if (error) {
          console.error("Order updates could not connect:", error.message);
          setLoadError("Live updates are disconnected. Refresh to check for new orders.");
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setLoadError("Live updates are disconnected. Refresh to check for new orders.");
        }
      });
    return () => {
      window.clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [loadOrders, mode, signedIn]);

  const activeOrders = useMemo(() => {
    if (mode === "kitchen") return orders.filter((order) => ["new", "preparing"].includes(order.status));
    return orders.filter((order) => !["completed", "cancelled"].includes(order.status));
  }, [mode, orders]);
  const visibleOrders = activeFilter === "active" ? activeOrders : orders;
  const todayCount = orders.filter((order) => new Date(order.created_at).toDateString() === new Date().toDateString()).length;
  const activeCount = activeOrders.length;
  const billCount = tableSessions.filter((session) => session.bill_requested_at && !session.closed_at).length;
  const pendingBillSessions = tableSessions.filter((session) => session.bill_requested_at && !session.closed_at);
  const settledBillCount = tableSessions.filter((session) => session.bill_requested_at && session.closed_at).length;
  const billSessions = tableSessions
    .filter((session) => session.bill_requested_at || orders.some((order) => order.session_id === session.id))
    .slice(0, 30);

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Could not sign out staff member:", error.message);
      setLoadError("You couldn’t be signed out. Please try again.");
    }
  }

  async function updateOrder(id: string, updates: { status?: OrderStatus; bill_requested_at?: null }) {
    if (!supabase) return;
    setBusyOrderId(id);
    const { error } = await supabase.from("orders").update(updates).eq("id", id);
    setBusyOrderId("");
    if (error) {
      console.error("Could not update order:", error.message);
      setLoadError("That change couldn’t be saved. Check your connection and try again.");
      return;
    }
    await loadOrders();
  }

  async function closeTableSession(sessionId: string) {
    if (!supabase) return;
    setBusyOrderId(sessionId);
    const { error } = await supabase.rpc("close_table_session", { p_session_id: sessionId });
    setBusyOrderId("");
    if (error) {
      console.error("Could not close table visit:", error.message);
      setLoadError(
        error.message.includes("All orders must be served")
          ? "Mark every order served or cancelled before closing this bill."
          : "This table bill couldn’t be closed. Refresh and try again.",
      );
      return;
    }
    await loadOrders();
  }

  if (checkingSession) {
    return <main className="staff-loading"><span className="brand-mark"><Coffee size={20} /></span><p>Opening staff space…</p></main>;
  }
  if (!signedIn) return <StaffLogin onSignedIn={() => setSignedIn(true)} />;

  return (
    <main className={`staff-page ${mode === "kitchen" ? "kitchen-page" : ""} ${printingSessionId ? "bill-print-mode" : ""}`}>
      <header className="staff-topbar">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark"><Coffee size={20} /></span>
          <span>the little table <small>{mode === "manager" ? "MANAGER SPACE" : "KITCHEN DISPLAY"}</small></span>
        </Link>
        <div className="staff-top-actions">
          <Link className="staff-nav-link" href="/manager">Manager</Link>
          <Link className="staff-nav-link" href="/kitchen">Kitchen</Link>
          <button className="staff-signout" onClick={signOut}><LogOut size={15} /> Sign out</button>
        </div>
      </header>

      <section className="staff-heading">
        <div>
          <span className="eyebrow">{prettyDate(new Date())} <span className="eyebrow-dot">·</span> {mode === "manager" ? "SERVICE OVERVIEW" : "LIVE ORDER QUEUE"}</span>
          <h1>{title}<span>.</span></h1>
          <p>{mode === "manager" ? "A calm little overview of everything happening at your cafe." : "New orders arrive here automatically. Let’s get cooking."}</p>
        </div>
        <div className="staff-heading-actions">
          {mode === "manager" && (
            <button className="button button-outline" onClick={() => window.print()}><Printer size={15} /> Print table QR codes</button>
          )}
          <button className="button button-outline" onClick={() => void loadOrders()} disabled={loadingOrders}>
            <RefreshCw className={loadingOrders ? "spin" : ""} size={15} /> Refresh
          </button>
        </div>
      </section>

      {mode === "manager" ? (
        <section className="manager-stats">
          <div className="stat-card"><span>ORDERS TODAY</span><strong>{todayCount}</strong><small>Since the start of service</small></div>
          <div className="stat-card"><span>IN PROGRESS</span><strong>{activeCount}</strong><small>Orders still at the cafe</small></div>
          <div className={`stat-card ${billCount ? "stat-highlight" : ""}`}><span>BILL REQUESTS</span><strong>{billCount}</strong><small>{billCount ? "Table visits ready to settle" : "No one waiting for a bill"}</small></div>
          <div className="stat-card stat-note"><span><Coffee size={16} /> A NOTE FOR TODAY</span><strong>Good service starts with a warm hello.</strong><small>Keep an eye on new orders and table bills.</small></div>
        </section>
      ) : (
        <section className="kitchen-summary"><ChefHat size={18} /><span><strong>{activeCount}</strong> {activeCount === 1 ? "order" : "orders"} in the kitchen queue</span><span className="live-badge"><span className="live-dot" /> LIVE</span></section>
      )}

      {mode === "manager" && (
        <section className="qr-section">
          <div className="qr-section-heading">
            <div><span className="eyebrow">READY FOR THE TABLE</span><h2>Table QR codes<span>.</span></h2></div>
            <p>Print these and place one on each table. Scanning opens the menu for that table and starts its visit.</p>
          </div>
          {origin ? (
            <div className="qr-grid">
              {Array.from({ length: 20 }, (_, index) => index + 1).map((table) => (
                <div className="qr-card" key={table}>
                  <QRCodeSVG value={`${origin}/?table=${table}`} size={86} level="M" />
                  <span>TABLE</span><strong>{String(table).padStart(2, "0")}</strong>
                </div>
              ))}
            </div>
          ) : null}
          <p className="qr-print-note">Tip: print this page and cut out each QR card. Print styles hide the order dashboard.</p>
        </section>
      )}

      {mode === "manager" && (
        <section className="bill-sessions-section">
          <div className="orders-section-heading">
            <div>
              <span className="eyebrow">OPEN & RECENTLY SETTLED VISITS</span>
              <h2>Table bills<span>.</span></h2>
            </div>
            <span className="menu-count">{pendingBillSessions.length} waiting · {settledBillCount} settled</span>
          </div>
          {billSessions.length ? (
            <div className="bill-session-grid">
              {billSessions.map((session) => {
                const sessionOrders = orders.filter((order) => order.session_id === session.id);
                const billableOrders = sessionOrders.filter((order) => order.status !== "cancelled");
                const canClose = sessionOrders.every((order) =>
                  ["served", "completed", "cancelled"].includes(order.status),
                );
                const sessionTotal = billableOrders.reduce((sum, order) => sum + order.total, 0);
                return (
                  <article
                    className={`bill-session-card ${printingSessionId === session.id ? "is-print-target" : ""}`}
                    key={session.id}
                  >
                    <div className="print-bill-heading">
                      <span>THE LITTLE TABLE</span>
                      <strong>TABLE BILL</strong>
                      <small>Bill #{formatOrderNumber(session.id)}</small>
                    </div>
                    <div className="bill-session-header">
                      <div>
                        <span className="eyebrow">TABLE {session.table_number}</span>
                        <h3>Visit started {formatTime(session.created_at)}</h3>
                      </div>
                      <span className={`bill-requested-pill ${session.closed_at ? "bill-paid-pill" : !session.bill_requested_at ? "bill-open-pill" : ""}`}>
                        <span className="live-dot" />
                        {session.closed_at ? "PAID · CLOSED" : session.bill_requested_at ? "BILL REQUESTED" : "OPEN VISIT"}
                      </span>
                    </div>
                    <div className="bill-session-meta">
                      {billableOrders.length} {billableOrders.length === 1 ? "order" : "orders"} included
                      {session.bill_requested_at ? ` · requested ${formatTime(session.bill_requested_at)}` : ""}
                      {!session.bill_requested_at && !session.closed_at ? " · visit still open" : ""}
                    </div>
                    <div className="bill-session-items">
                      {billableOrders.map((order) => (
                        <div className="bill-session-order" key={order.id}>
                          <span className="bill-order-reference">#{formatOrderNumber(order.id)}</span>
                          <div>
                            {readOrderItems(order.items).map((item, index) => (
                              <p key={`${order.id}-${item.id}-${index}`}>
                                <span>{item.quantity} × {item.name}</span>
                                <strong>{formatPrice(item.quantity * item.unitPrice)}</strong>
                                <small className="bill-item-unit-price">{formatPrice(item.unitPrice)} each</small>
                                {item.notes && <small className="bill-item-note">Note: {item.notes}</small>}
                              </p>
                            ))}
                          </div>
                        </div>
                      ))}
                      {sessionOrders.filter((order) => order.status === "cancelled").map((order) => (
                        <p className="bill-cancelled-order" key={order.id}>
                          Order #{formatOrderNumber(order.id)} was cancelled and is excluded.
                        </p>
                      ))}
                    </div>
                    <div className="bill-session-total">
                      <span>{session.closed_at ? "Total paid" : "Total due"}</span><strong>{formatPrice(sessionTotal)}</strong>
                    </div>
                    <p className="bill-invoice-note">Amounts use the cafe menu prices; no extra charges are added.</p>
                    <div className="bill-session-actions">
                      <button
                        className="button button-outline bill-print-button"
                        onClick={() => setPrintingSessionId(session.id)}
                      >
                        <Printer size={15} /> Print bill
                      </button>
                      {session.bill_requested_at && !canClose && !session.closed_at && (
                        <p className="bill-session-hint">Mark every order served or cancelled before closing the bill.</p>
                      )}
                      {session.bill_requested_at && !session.closed_at && (
                        <button
                          className="button button-dark bill-session-close"
                          disabled={!canClose || busyOrderId === session.id}
                          onClick={() => void closeTableSession(session.id)}
                        >
                          {busyOrderId === session.id ? "Closing…" : <><Check size={15} /> Mark paid & close table</>}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bill-sessions-empty">
              <ReceiptText size={22} />
              <strong>No table visits yet.</strong>
              <span>Table visits with orders will appear here, ready to print or settle.</span>
            </div>
          )}
        </section>
      )}

      <section className="orders-section">
        <div className="orders-section-heading">
          <div><span className="eyebrow">{mode === "manager" ? "ON THE FLOOR" : "UP NEXT"}</span><h2>{mode === "manager" ? "Recent orders" : "Kitchen queue"}<span>.</span></h2></div>
          <div className="order-filters">
            <button className={activeFilter === "active" ? "filter-active" : ""} onClick={() => setActiveFilter("active")}>Active <span>{activeOrders.length}</span></button>
            <button className={activeFilter === "all" ? "filter-active" : ""} onClick={() => setActiveFilter("all")}>All orders <span>{orders.length}</span></button>
          </div>
        </div>
        {loadError && <p className="dashboard-error" role="alert">{loadError}</p>}
        {visibleOrders.length ? (
          <div className={`orders-grid ${mode === "kitchen" ? "kitchen-orders-grid" : ""}`}>
            {visibleOrders.map((order) => {
              const items = readOrderItems(order.items);
              const kitchenNext = nextKitchenStatus[order.status];
              return (
                <article className={`order-card ${order.bill_requested_at ? "order-bill-alert" : ""}`} key={order.id}>
                  <div className="order-card-top">
                    <div><span className="order-id">#{formatOrderNumber(order.id)}</span><span className="order-time"><Clock3 size={13} /> {formatTime(order.created_at)}</span></div>
                    <span className={`status-pill status-${order.status}`}>{statusNames[order.status]}</span>
                  </div>
                  <div className="order-tableline">
                    <strong>Table {order.table_number}</strong>
                    <span>{items.reduce((sum, item) => sum + item.quantity, 0)} items · {formatPrice(order.total)}</span>
                  </div>
                  {order.bill_requested_at && (
                    <div className="bill-alert"><ReceiptText size={16} /><span><strong>Bill requested</strong><small>{formatTime(order.bill_requested_at)}</small></span><span className="live-dot" /></div>
                  )}
                  <div className="order-items">
                    {items.map((item, index) => (
                      <div className="order-item" key={`${item.id}-${index}`}>
                        <span className="order-item-qty">{item.quantity}×</span>
                        <div><strong>{item.name}</strong>{item.notes && <small className="order-modification">↳ {item.notes}</small>}</div>
                      </div>
                    ))}
                  </div>
                  {order.special_instructions && <div className="order-special-note"><span>NOTE TO THE TEAM</span><p>{order.special_instructions}</p></div>}
                  <div className="order-card-actions">
                    {mode === "kitchen" && kitchenNext && (
                      <button
                        className="button button-dark"
                        disabled={busyOrderId === order.id}
                        onClick={() => void updateOrder(order.id, { status: kitchenNext })}
                      >
                        {busyOrderId === order.id ? "Saving…" : kitchenNext === "preparing" ? <><ChefHat size={15} /> Start preparing</> : <><Check size={15} /> Mark ready</>}
                      </button>
                    )}
                    {mode === "manager" && !["completed", "cancelled"].includes(order.status) && (
                      <select
                        className="status-select"
                        value={order.status}
                        aria-label={`Update status for order ${formatOrderNumber(order.id)}`}
                        disabled={busyOrderId === order.id}
                        onChange={(event) => void updateOrder(order.id, { status: event.target.value as OrderStatus })}
                      >
                        {(["new", "preparing", "ready", "served", "completed", "cancelled"] as OrderStatus[]).map((status) => <option value={status} key={status}>{statusNames[status]}</option>)}
                      </select>
                    )}
                    {mode === "manager" && order.bill_requested_at && (
                      <button className="button button-bill-done" disabled={busyOrderId === order.id} onClick={() => void updateOrder(order.id, { bill_requested_at: null })}>
                        <Check size={14} /> Clear bill call
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="orders-empty">
            {mode === "kitchen" ? <ChefHat size={24} /> : <UtensilsCrossed size={24} />}
            <strong>{activeFilter === "all" ? "No orders yet." : mode === "kitchen" ? "All caught up." : "A quiet moment."}</strong>
            <span>{activeFilter === "all" ? "Orders placed by your guests will appear here." : "New orders will show up here as soon as guests send them."}</span>
          </div>
        )}
      </section>
      <footer className="staff-footer"><span>THE LITTLE TABLE · {mode === "manager" ? "MANAGER SPACE" : "KITCHEN DISPLAY"}</span><span><span className="live-dot" /> Connected to live orders</span></footer>
    </main>
  );
}
