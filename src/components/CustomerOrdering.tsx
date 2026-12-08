"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock3,
  Coffee,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { categories, formatPrice, menu, type MenuCategory, type MenuItem } from "@/lib/menu";
import { formatOrderNumber, type OrderStatus } from "@/lib/orders";

type CartLine = {
  item: MenuItem;
  quantity: number;
  notes: string;
};

type ActiveOrder = {
  id: string;
  token: string;
};

type OrderSnapshot = {
  id: string;
  table_number: number;
  status: OrderStatus;
  bill_requested_at: string | null;
  created_at: string;
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number; notes: string }>;
  total: number;
};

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
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(null);
  const [orderDetails, setOrderDetails] = useState<OrderSnapshot | null>(null);
  const [billSending, setBillSending] = useState(false);
  const [billMessage, setBillMessage] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const fromQr = new URLSearchParams(window.location.search).get("table");
      const parsedTable = Number(fromQr);
      if (fromQr && Number.isInteger(parsedTable) && parsedTable >= 1 && parsedTable <= 50) {
        setTableNumber(String(parsedTable));
      }

      const savedOrder = sessionStorage.getItem("cafe-active-order");
      if (savedOrder) {
        try {
          const parsed = JSON.parse(savedOrder) as ActiveOrder;
          if (typeof parsed.id === "string" && typeof parsed.token === "string") {
            setActiveOrder(parsed);
          }
        } catch {
          sessionStorage.removeItem("cafe-active-order");
        }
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

  const loadOrder = useCallback(async (order: ActiveOrder, signal?: AbortSignal) => {
    const response = await fetch(`/api/orders/${order.id}`, {
      headers: { "x-order-token": order.token },
      cache: "no-store",
      signal,
    });
    if (response.status === 404) {
      sessionStorage.removeItem("cafe-active-order");
      setActiveOrder(null);
      return;
    }
    if (!response.ok) throw new Error("Order status could not be refreshed.");
    setError("");
    setOrderDetails((await response.json()) as OrderSnapshot);
  }, []);

  useEffect(() => {
    if (!activeOrder) return;
    const controller = new AbortController();
    let active = true;
    const refresh = async () => {
      try {
        if (active) await loadOrder(activeOrder, controller.signal);
      } catch (caught) {
        if (active && !(caught instanceof DOMException && caught.name === "AbortError")) {
          setError(caught instanceof Error ? caught.message : "Order status could not be refreshed.");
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
  }, [activeOrder, loadOrder]);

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
    const table = Number(tableNumber);
    if (!Number.isInteger(table) || table < 1 || table > 50) {
      setError("Choose your table number (1–50) before placing an order.");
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
          tableNumber: table,
          specialInstructions: "",
          items: cart.map((line) => ({
            id: line.item.id,
            quantity: line.quantity,
            notes: line.notes,
          })),
        }),
      });
      const result = (await response.json()) as { id?: string; token?: string; error?: string };
      if (!response.ok || !result.id || !result.token) {
        throw new Error(result.error || "Your order could not be sent. Please try again.");
      }
      const saved = { id: result.id, token: result.token };
      sessionStorage.setItem("cafe-active-order", JSON.stringify(saved));
      setActiveOrder(saved);
      setOrderDetails(null);
      setCart([]);
      setCartOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your order could not be sent. Please try again.");
    } finally {
      setPlacingOrder(false);
    }
  }

  async function requestBill() {
    if (!activeOrder || billSending) return;
    setBillSending(true);
    setBillMessage("");
    try {
      const response = await fetch(`/api/orders/${activeOrder.id}/bill`, {
        method: "POST",
        headers: { "x-order-token": activeOrder.token },
      });
      const result = (await response.json()) as { billRequestedAt?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Bill request could not be sent.");
      setBillMessage("The team has been notified. They’ll be with you shortly.");
      setOrderDetails((current) =>
        current ? { ...current, bill_requested_at: result.billRequestedAt ?? new Date().toISOString() } : current,
      );
    } catch (caught) {
      setBillMessage(caught instanceof Error ? caught.message : "Bill request could not be sent.");
    } finally {
      setBillSending(false);
    }
  }

  function startAnotherOrder() {
    sessionStorage.removeItem("cafe-active-order");
    setActiveOrder(null);
    setOrderDetails(null);
    setBillMessage("");
    setError("");
  }

  if (activeOrder) {
    return (
      <main className="customer-page order-status-page">
        <header className="customer-topbar">
          <Link className="brand-lockup" href="/">
            <span className="brand-mark"><Coffee size={20} /></span>
            <span>the little table <small>YOUR NEIGHBOURHOOD CAFE</small></span>
          </Link>
          <span className="topbar-note"><span className="live-dot" /> Order updates are live</span>
        </header>
        <section className="status-card">
          <span className="eyebrow"><Check size={14} /> ORDER SENT</span>
          <h1>We’ve got it.</h1>
          <p className="status-subtitle">The kitchen has your order. We’ll bring everything over to your table.</p>
          {error && <p className="dashboard-error" role="alert">{error}</p>}
          <div className="order-reference">
            <span>ORDER</span><strong>#{formatOrderNumber(activeOrder.id)}</strong>
            <span className="reference-divider" />
            <span>TABLE</span><strong>{orderDetails?.table_number ?? (tableNumber || "—")}</strong>
          </div>
          <div className="status-progress">
            {(["new", "preparing", "ready", "served"] as OrderStatus[]).map((status, index) => {
              const statusIndex = ["new", "preparing", "ready", "served", "completed"].indexOf(
                orderDetails?.status ?? "new",
              );
              const isComplete = statusIndex >= index;
              return (
                <div className={`progress-step ${isComplete ? "is-complete" : ""}`} key={status}>
                  <span className="progress-dot">{isComplete ? <Check size={13} /> : index + 1}</span>
                  <span>{statusLabels[status]}</span>
                </div>
              );
            })}
          </div>
          {orderDetails && (
            <div className="status-order-list">
              <div className="status-current">
                <span className="live-dot" />
                <strong>{statusLabels[orderDetails.status]}</strong>
                <span className="refresh-hint"><Clock3 size={13} /> Updates every few seconds</span>
              </div>
              {orderDetails.items.map((item, index) => (
                <div className="status-line" key={`${item.id}-${index}`}>
                  <span>{item.quantity} × {item.name}</span>
                  <strong>{formatPrice(item.quantity * item.unitPrice)}</strong>
                  {item.notes && <small className="item-note">Note: {item.notes}</small>}
                </div>
              ))}
              <div className="status-total"><span>Order total</span><strong>{formatPrice(orderDetails.total)}</strong></div>
            </div>
          )}
          {orderDetails?.status !== "completed" && orderDetails?.status !== "cancelled" ? (
            <div className="bill-request">
              <div>
                <strong>Ready to wrap up?</strong>
                <span>Call the team over when you’re ready for the bill.</span>
              </div>
              <button
                className={`button button-dark ${orderDetails?.bill_requested_at ? "button-requested" : ""}`}
                onClick={requestBill}
                disabled={billSending || Boolean(orderDetails?.bill_requested_at)}
              >
                {orderDetails?.bill_requested_at ? <><Check size={16} /> Bill requested</> : billSending ? "Calling…" : "Call for bill"}
              </button>
              {billMessage && <p className="inline-message">{billMessage}</p>}
            </div>
          ) : (
            <div className="bill-request">
              <p>Your visit is all wrapped up. Thanks for spending time with us!</p>
              <button className="button button-dark" onClick={startAnotherOrder}>Start another order</button>
            </div>
          )}
          <button className="text-button" onClick={startAnotherOrder}><ArrowLeft size={15} /> Back to the menu</button>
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
          <label className="table-select">
            <span>YOUR TABLE</span>
            <select value={tableNumber} onChange={(event) => setTableNumber(event.target.value)} aria-label="Choose your table number">
              <option value="">Choose table</option>
              {Array.from({ length: 20 }, (_, index) => index + 1).map((table) => (
                <option key={table} value={table}>Table {table}</option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <Link className="staff-link" href="/staff">Staff</Link>
        </div>
      </header>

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
              <div className="cart-table">
                <span><UtensilsCrossed size={15} /> Serving at</span>
                <select value={tableNumber} onChange={(event) => setTableNumber(event.target.value)} aria-label="Choose a table for your order">
                  <option value="">Choose your table</option>
                  {Array.from({ length: 20 }, (_, index) => index + 1).map((table) => (
                    <option key={table} value={table}>Table {table}</option>
                  ))}
                </select>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="button button-order" type="button" onClick={submitOrder} disabled={placingOrder}>
                {placingOrder ? "Sending your order…" : <>Send to the kitchen <ArrowDown className="arrow-sideways" size={16} /></>}
              </button>
              <p className="cart-reassurance"><Check size={13} /> You can call for the bill when you’re ready.</p>
            </>
          ) : (
            <div className="cart-empty">
              <span className="empty-bag"><ShoppingBag size={21} /></span>
              <strong>Your table is waiting.</strong>
              <p>Add something you fancy and it’ll show up here.</p>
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
