"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  Clock3,
  Coffee,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { categories, formatPrice, menu, type MenuCategory, type MenuItem } from "@/lib/menu";
import { formatOrderNumber, formatTime, type OrderItemSnapshot, type OrderStatus } from "@/lib/orders";

type CartLine = {
  item: MenuItem;
  quantity: number;
  notes: string;
};

type TableSessionAccess = {
  id: string;
  token: string;
  tableNumber: number;
};

type SessionOrder = {
  id: string;
  created_at: string;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  total: number;
};

type TableSessionSnapshot = {
  id: string;
  created_at: string;
  table_number: number;
  bill_requested_at: string | null;
  paid_at: string | null;
  closed_at: string | null;
  orders: SessionOrder[];
  total: number;
};

async function openTableSession(tableNumber: number): Promise<TableSessionAccess> {
  const response = await fetch("/api/table-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tableNumber }),
  });
  const result = (await response.json()) as TableSessionAccess & { error?: string };
  if (!response.ok || !result.id || !result.token) {
    throw new Error(result.error || "Could not start this table visit. Please scan the QR again.");
  }
  return result;
}

const statusLabels: Record<OrderStatus, string> = {
  new: "Sent to the kitchen",
  preparing: "Being prepared",
  ready: "Ready to enjoy",
  served: "Served at your table",
  completed: "Order complete",
  cancelled: "Order cancelled",
};

export default function CustomerOrdering() {
  const [tableNumber, setTableNumber] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<(typeof categories)[number]>("Everything");
  const [search, setSearch] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [error, setError] = useState("");
  const [tableSession, setTableSession] = useState<TableSessionAccess | null>(null);
  const [tableSessionLoading, setTableSessionLoading] = useState(false);
  const [tableSessionError, setTableSessionError] = useState("");
  const [sessionDetails, setSessionDetails] = useState<TableSessionSnapshot | null>(null);
  const [showVisitSummary, setShowVisitSummary] = useState(false);
  const [printAfterSummary, setPrintAfterSummary] = useState(false);
  const [billSending, setBillSending] = useState(false);
  const [billMessage, setBillMessage] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const fromQr = new URLSearchParams(window.location.search).get("table");
      const parsedTable = Number(fromQr);
      if (fromQr && Number.isInteger(parsedTable) && parsedTable >= 1 && parsedTable <= 50) {
        setTableNumber(String(parsedTable));
        setTableSessionLoading(true);
        setTableSessionError("");
        void openTableSession(parsedTable)
          .then(setTableSession)
          .catch((caught) => {
            setTableSessionError(caught instanceof Error ? caught.message : "Could not start this table visit.");
          })
          .finally(() => setTableSessionLoading(false));
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const filteredMenu = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return menu.filter((item) => {
      const matchesCategory =
        selectedCategory === "Everything" || item.category === (selectedCategory as MenuCategory);
      const matchesSearch =
        !normalizedSearch ||
        item.name.toLowerCase().includes(normalizedSearch) ||
        item.description.toLowerCase().includes(normalizedSearch);
      return matchesCategory && matchesSearch;
    });
  }, [search, selectedCategory]);

  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const total = cart.reduce((sum, line) => sum + line.quantity * line.item.price, 0);
  const visitEnded = Boolean(sessionDetails?.bill_requested_at || sessionDetails?.closed_at);
  const canPlaceOrder = Boolean(tableSession && sessionDetails && !visitEnded);

  const loadTableSession = useCallback(async (session: TableSessionAccess, signal?: AbortSignal) => {
    const response = await fetch(`/api/table-sessions/${session.id}`, {
      headers: { "x-table-session-token": session.token },
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw new Error("Table visit details could not be refreshed.");
    const snapshot = (await response.json()) as TableSessionSnapshot;
    setError("");
    setTableSessionError("");
    setSessionDetails(snapshot);
    if (snapshot.bill_requested_at || snapshot.closed_at) setShowVisitSummary(true);
    return snapshot;
  }, []);

  useEffect(() => {
    if (!tableSession) return;
    const controller = new AbortController();
    let active = true;
    const refresh = async () => {
      try {
        if (active) await loadTableSession(tableSession, controller.signal);
      } catch (caught) {
        if (active && !(caught instanceof DOMException && caught.name === "AbortError")) {
          setTableSessionError(caught instanceof Error ? caught.message : "Table visit details could not be refreshed.");
        }
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 10_000);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadTableSession, tableSession]);

  useEffect(() => {
    if (!printAfterSummary || !showVisitSummary) return;
    const printTimer = window.setTimeout(() => window.print(), 80);
    const resetPrintRequest = () => setPrintAfterSummary(false);
    window.addEventListener("afterprint", resetPrintRequest);
    return () => {
      window.clearTimeout(printTimer);
      window.removeEventListener("afterprint", resetPrintRequest);
    };
  }, [printAfterSummary, showVisitSummary]);

  function addToCart(item: MenuItem) {
    setCart((current) => {
      const existing = current.find((line) => line.item.id === item.id);
      if (existing) {
        return current.map((line) =>
          line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { item, quantity: 1, notes: "" }];
    });
  }

  function changeQuantity(id: string, change: number) {
    setCart((current) =>
      current
        .map((line) => (line.item.id === id ? { ...line, quantity: line.quantity + change } : line))
        .filter((line) => line.quantity > 0),
    );
  }

  function updateItemNote(id: string, notes: string) {
    setCart((current) =>
      current.map((line) => (line.item.id === id ? { ...line, notes } : line)),
    );
  }

  async function submitOrder() {
    setError("");
    if (!tableSession) {
      setError("Scan the QR code on your table first. Your table number comes from the QR code.");
      return;
    }
    if (!sessionDetails) {
      setError("Your table visit is still loading. Please try again in a moment.");
      return;
    }
    if (visitEnded) {
      setError("This visit has ended. Ask the manager if you need anything else.");
      return;
    }
    if (!cart.length) {
      setError("Add at least one item to your order.");
      return;
    }

    setPlacingOrder(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: tableSession.id,
          sessionToken: tableSession.token,
          specialInstructions: "",
          items: cart.map((line) => ({
            id: line.item.id,
            quantity: line.quantity,
            notes: line.notes,
          })),
        }),
      });
      const result = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !result.id) {
        throw new Error(result.error || "Your order could not be sent. Please try again.");
      }
      setCart([]);
      setCartOpen(false);
      setShowVisitSummary(true);
      await loadTableSession(tableSession);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your order could not be sent. Please try again.");
    } finally {
      setPlacingOrder(false);
    }
  }

  async function requestBill() {
    if (!tableSession || !sessionDetails?.orders.length || visitEnded || billSending) return;
    setBillSending(true);
    setBillMessage("");
    try {
      const response = await fetch(`/api/table-sessions/${tableSession.id}/bill`, {
        method: "POST",
        headers: { "x-table-session-token": tableSession.token },
      });
      const result = (await response.json()) as { billRequestedAt?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Bill request could not be sent.");
      setBillMessage("The manager has your combined bill and will close the visit after payment.");
      setSessionDetails((current) =>
        current
          ? { ...current, bill_requested_at: result.billRequestedAt ?? new Date().toISOString() }
          : current,
      );
      setShowVisitSummary(true);
    } catch (caught) {
      setBillMessage(caught instanceof Error ? caught.message : "Bill request could not be sent.");
    } finally {
      setBillSending(false);
    }
  }

  function startAnotherOrder() {
    setShowVisitSummary(false);
    setBillMessage("");
    setError("");
  }

  async function startNewVisit() {
    const table = Number(tableNumber);
    if (!Number.isInteger(table) || table < 1 || table > 50) return;

    setTableSessionLoading(true);
    setTableSessionError("");
    try {
      const nextSession = await openTableSession(table);
      setTableSession(nextSession);
      setSessionDetails(null);
      setCart([]);
      setShowVisitSummary(false);
      setBillMessage("");
    } catch (caught) {
      setTableSessionError(caught instanceof Error ? caught.message : "Could not start a new table visit.");
    } finally {
      setTableSessionLoading(false);
    }
  }

  if (showVisitSummary && tableSession) {
    return (
      <main className="customer-page order-status-page">
        <header className="customer-topbar">
          <Link className="brand-lockup" href="/">
            <span className="brand-mark"><Coffee size={20} /></span>
            <span>the little table <small>YOUR NEIGHBOURHOOD CAFE</small></span>
          </Link>
          <span className="topbar-note"><span className="live-dot" /> Table {tableSession.tableNumber}</span>
        </header>
        <section className="status-card">
          <span className="eyebrow"><Check size={14} /> TABLE VISIT</span>
          <h1>{sessionDetails?.closed_at ? "All settled." : sessionDetails?.bill_requested_at ? "Bill requested." : "We’ve got it."}</h1>
          <p className="status-subtitle">
            {sessionDetails?.closed_at
              ? "This table visit has been paid and closed. Thanks for spending time with us."
              : sessionDetails?.bill_requested_at
                ? "The manager has your combined bill. You can’t add more items while it’s being settled."
                : "Your orders for this table are together below. Add another order or end your visit when you’re ready."}
          </p>
          {tableSessionError && <p className="dashboard-error" role="alert">{tableSessionError}</p>}
          {error && <p className="dashboard-error" role="alert">{error}</p>}
          <div className="order-reference">
            <span>TABLE</span><strong>{sessionDetails?.table_number ?? tableSession.tableNumber}</strong>
            <span className="reference-divider" />
            <span>ORDERS</span><strong>{sessionDetails?.orders.length ?? "…"}</strong>
          </div>
          <div className="print-bill-heading customer-print-heading">
            <span>THE LITTLE TABLE</span>
            <strong>TABLE BILL</strong>
          </div>
          <div className="invoice-reference">BILL #{formatOrderNumber(tableSession.id)}</div>
          {tableSessionError ? null : sessionDetails ? (
            <div className="visit-orders">
              {sessionDetails.orders.map((order) => (
                <article className="visit-order" key={order.id}>
                  <div className="visit-order-heading">
                    <span>ORDER #{formatOrderNumber(order.id)}</span>
                    <span>{formatTime(order.created_at)}</span>
                    <strong className={`status-pill status-${order.status}`}>{statusLabels[order.status]}</strong>
                  </div>
                  {order.items.map((item, index) => (
                    <div className="status-line" key={`${order.id}-${item.id}-${index}`}>
                      <span>{item.quantity} × {item.name}</span>
                      <strong>{formatPrice(item.quantity * item.unitPrice)}</strong>
                      <small className="bill-unit-price">{formatPrice(item.unitPrice)} each</small>
                      {item.notes && <small className="item-note">Note: {item.notes}</small>}
                    </div>
                  ))}
                  {order.status === "cancelled" && <p className="cancelled-note">This order was cancelled and is not included in the bill.</p>}
                </article>
              ))}
              <div className="status-total">
                <span>{sessionDetails.closed_at ? "Total paid" : "Total due"}</span>
                <strong>{formatPrice(sessionDetails.total)}</strong>
              </div>
              <p className="invoice-price-note">Item prices and totals are based on the cafe menu.</p>
              <button
                type="button"
                className="button button-outline customer-print-button"
                onClick={() => window.print()}
                disabled={!sessionDetails.orders.length}
              >
                <Printer size={15} /> Print complete bill
              </button>
            </div>
          ) : (
            <div className="orders-empty"><Clock3 size={20} /><strong>Loading your table visit…</strong></div>
          )}
          {sessionDetails?.closed_at ? (
            <div className="bill-request">
              <p>This bill has been marked paid and the table is closed.</p>
              <button className="button button-dark" onClick={startNewVisit} disabled={tableSessionLoading}>
                {tableSessionLoading ? "Starting…" : "Start a new visit"}
              </button>
            </div>
          ) : sessionDetails?.bill_requested_at ? (
            <div className="bill-request">
              <div>
                <strong>Bill sent to the manager</strong>
                <span>They’ll close the visit after payment.</span>
              </div>
              {billMessage && <p className="inline-message">{billMessage}</p>}
            </div>
          ) : sessionDetails?.orders.length ? (
            <div className="bill-request">
              <div>
                <strong>Ready to wrap up?</strong>
                <span>This ends the visit and sends one combined bill to the manager.</span>
              </div>
              <button className="button button-dark" onClick={requestBill} disabled={billSending}>
                {billSending ? "Sending…" : "End visit & request bill"}
              </button>
              {billMessage && <p className="inline-message">{billMessage}</p>}
              <button className="text-button" onClick={startAnotherOrder}>Add another order</button>
            </div>
          ) : (
            <div className="bill-request">
              <p>Place an order before ending your table visit.</p>
              <button className="button button-dark" onClick={startAnotherOrder}>Back to the menu</button>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="customer-page">
      <header className="customer-topbar">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark"><Coffee size={20} /></span>
          <span>the little table <small>YOUR NEIGHBOURHOOD CAFE</small></span>
        </Link>
        <div className="topbar-right">
          {sessionDetails?.orders.length ? (
            <button
              type="button"
              className="visit-summary-link"
              title="Print the complete bill for this table visit"
              onClick={() => {
                setPrintAfterSummary(true);
                setShowVisitSummary(true);
              }}
            >
              <Printer size={12} /> Print bill
            </button>
          ) : null}
          <div className={`table-badge ${tableNumber ? "" : "table-badge-missing"}`}>
            <span><UtensilsCrossed size={13} /> {tableNumber ? "YOUR TABLE" : "TABLE QR REQUIRED"}</span>
            <strong>
              {tableNumber
                ? tableSessionLoading
                  ? "Starting table visit…"
                  : tableSession
                    ? `Table ${tableSession.tableNumber}`
                    : "Table visit unavailable"
                : "Scan to start an order"}
            </strong>
          </div>
          <Link className="staff-link" href="/staff">Staff</Link>
        </div>
      </header>
      {tableSessionError && <p className="dashboard-error" role="alert">{tableSessionError}</p>}

      <section className="welcome-banner">
        <div className="welcome-copy">
          <span className="eyebrow"><Sparkles size={14} /> GOOD FOOD, RIGHT THIS WAY</span>
          <h1>A little something<br /><em>made for you.</em></h1>
          <p>Settle in, take a look around, and order whenever you’re ready.</p>
          <a href="#menu" className="welcome-link">Take a look at the menu <ArrowDown size={15} /></a>
        </div>
        <div className="welcome-illustration" aria-hidden="true">
          <div className="illustration-sun" />
          <span className="illustration-emoji">☕</span>
          <span className="illustration-sparkle sparkle-one">✳</span>
          <span className="illustration-sparkle sparkle-two">✦</span>
          <span className="illustration-note">BREWED WITH CARE</span>
        </div>
        <div className="welcome-footer"><span>GOOD THINGS TAKE A LITTLE TIME</span><span>NO. 01 — THE EVERYDAY MENU</span></div>
      </section>

      <div className="menu-layout" id="menu">
        <section className="menu-main">
          <div className="section-heading">
            <div>
              <span className="eyebrow">TAKE YOUR TIME</span>
              <h2>Today’s menu<span className="heading-period">.</span></h2>
            </div>
            <span className="menu-count">{filteredMenu.length} lovely things</span>
          </div>
          <div className="menu-tools">
            <div className="category-list" role="tablist" aria-label="Menu categories">
              {categories.map((category) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === category}
                  className={`category-chip ${selectedCategory === category ? "is-selected" : ""}`}
                  key={category}
                  onClick={() => setSelectedCategory(category)}
                >
                  {category}
                </button>
              ))}
            </div>
            <label className="search-box">
              <Search size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find something…" aria-label="Search menu" />
            </label>
          </div>
          {filteredMenu.length ? (
            <div className="menu-grid">
              {filteredMenu.map((item) => {
                const inCart = cart.find((line) => line.item.id === item.id)?.quantity ?? 0;
                return (
                  <article className="menu-card" key={item.id}>
                    <div className={`dish-art dish-${item.id}`}><span>{item.emoji}</span><small>{item.label}</small></div>
                    <div className="dish-content">
                      <span className="dish-category">{item.category}</span>
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <div className="dish-bottom">
                        <strong>{formatPrice(item.price)}</strong>
                        <button
                          type="button"
                          className={`add-button ${inCart ? "has-item" : ""}`}
                          onClick={() => addToCart(item)}
                          aria-label={`Add ${item.name} to your order`}
                          disabled={visitEnded}
                        >
                          {inCart ? <><Check size={15} /> Added · {inCart}</> : <><Plus size={16} /> Add</>}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="empty-menu"><Search size={20} /><strong>Nothing on the menu just yet.</strong><span>Try a different search or category.</span></div>
          )}
          <div className="menu-footnote"><UtensilsCrossed size={14} /> Everything is made fresh when you order. Please let us know about allergies.</div>
        </section>

        <aside className={`cart-panel ${cartOpen ? "cart-panel-open" : ""}`}>
          <div className="cart-heading">
            <div>
              <span className="eyebrow">A GOOD CHOICE</span>
              <h2>Your order <span>{itemCount || ""}</span></h2>
            </div>
            <ShoppingBag size={19} />
            <button type="button" className="cart-close" onClick={() => setCartOpen(false)} aria-label="Close your order">×</button>
          </div>
          {cart.length ? (
            <>
              <div className="cart-lines">
                {cart.map((line) => (
                  <div className="cart-line" key={line.item.id}>
                    <div className="cart-line-top">
                      <div><strong>{line.item.name}</strong><span>{formatPrice(line.item.price)} each</span></div>
                      <div className="quantity-control">
                        <button type="button" onClick={() => changeQuantity(line.item.id, -1)} aria-label={`Remove one ${line.item.name}`}><Minus size={13} /></button>
                        <span>{line.quantity}</span>
                        <button type="button" onClick={() => changeQuantity(line.item.id, 1)} aria-label={`Add one ${line.item.name}`}><Plus size={13} /></button>
                      </div>
                    </div>
                    <div className="cart-line-bottom">
                      <input
                        maxLength={200}
                        value={line.notes}
                        onChange={(event) => updateItemNote(line.item.id, event.target.value)}
                        placeholder="Anything to change? (e.g. no onion)"
                        aria-label={`Special request for ${line.item.name}`}
                      />
                      <strong>{formatPrice(line.item.price * line.quantity)}</strong>
                    </div>
                  </div>
                ))}
              </div>
              <div className="cart-total"><span>Subtotal <small>Taxes included</small></span><strong>{formatPrice(total)}</strong></div>
              <div className={`cart-table ${canPlaceOrder ? "" : "cart-table-missing"}`}>
                <span><UtensilsCrossed size={15} /> {canPlaceOrder ? "Ordering for" : "Table visit status"}</span>
                <strong>
                  {!tableNumber
                    ? "Scan the QR code on your table"
                    : tableSessionLoading
                      ? "Starting your table visit…"
                      : !tableSession || !sessionDetails
                        ? "Table visit is unavailable"
                        : sessionDetails.closed_at
                          ? "This visit is closed"
                          : sessionDetails.bill_requested_at
                            ? "Bill requested — no more orders"
                            : `Table ${tableSession.tableNumber}`}
                </strong>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="button button-order" type="button" onClick={submitOrder} disabled={placingOrder || !canPlaceOrder}>
                {placingOrder
                  ? "Sending your order…"
                  : canPlaceOrder
                    ? <>Send to the kitchen <ArrowDown className="arrow-sideways" size={16} /></>
                    : !tableNumber
                      ? "Scan QR to place your order"
                      : visitEnded
                        ? "Visit ended"
                        : "Connecting to your table…"}
              </button>
              <p className="cart-reassurance"><Check size={13} /> You can call for the bill when you’re ready.</p>
            </>
          ) : (
            <div className="cart-empty">
              <span className="empty-bag"><ShoppingBag size={21} /></span>
              <strong>Your table is waiting.</strong>
              <p>Add something you fancy and it’ll show up here.</p>
              {sessionDetails?.orders.length ? (
                <button type="button" className="text-button" onClick={() => setShowVisitSummary(true)}>
                  Review table visit <ArrowDown size={14} />
                </button>
              ) : null}
              <button type="button" className="text-button" onClick={() => document.getElementById("menu")?.scrollIntoView({ behavior: "smooth" })}>
                Explore the menu <ArrowDown size={14} />
              </button>
            </div>
          )}
        </aside>
      </div>
      <footer className="customer-footer">
        <span><Coffee size={15} /> THE LITTLE TABLE</span>
        <span>TAKE A BREATH. TAKE A BITE.</span>
        <Link href="/staff">Staff sign in <ArrowLeft size={13} /></Link>
      </footer>

      {itemCount > 0 && (
        <button type="button" className="mobile-cart-button" onClick={() => setCartOpen(true)}>
          <span><ShoppingBag size={17} /> Your order · {itemCount}</span><strong>{formatPrice(total)} <ArrowDown size={15} /></strong>
        </button>
      )}
    </main>
  );
}
