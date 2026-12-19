import { db, newId, SHOP_ID } from "./db";
import { addDays, todayIST } from "./dates";
import type { Customer, OrderLine, OrderRow, Status } from "./types";

interface RawOrder extends Omit<OrderRow, "items"> {
  items_json: string;
}

function toOrder(r: RawOrder): OrderRow {
  const { items_json, ...rest } = r;
  return { ...rest, items: JSON.parse(items_json) as OrderLine[] };
}

export function getCustomer(id: string): Customer | undefined {
  return db().prepare("SELECT * FROM customers WHERE id = ? AND shop_id = ?").get(id, SHOP_ID) as Customer | undefined;
}

export function getOrder(id: string): OrderRow | undefined {
  const r = db().prepare("SELECT * FROM orders WHERE id = ? AND shop_id = ?").get(id, SHOP_ID) as RawOrder | undefined;
  return r ? toOrder(r) : undefined;
}

export function customerOrders(customerId: string): OrderRow[] {
  const rows = db()
    .prepare("SELECT * FROM orders WHERE customer_id = ? AND shop_id = ? ORDER BY created_at DESC")
    .all(customerId, SHOP_ID) as RawOrder[];
  return rows.map(toOrder);
}

/** Real orders only (not drafts or cancelled), newest first. Used to replay "same as last time". */
export function orderHistory(customerId: string): OrderRow[] {
  return customerOrders(customerId).filter((o) => o.status !== "draft" && o.status !== "cancelled");
}

export function customerPayments(customerId: string) {
  return db()
    .prepare("SELECT * FROM payments WHERE customer_id = ? AND shop_id = ? ORDER BY created_at DESC")
    .all(customerId, SHOP_ID) as Array<{ id: string; order_id: string | null; amount: number; method: string; note: string; created_at: string }>;
}

export function customerPromises(customerId: string) {
  return db()
    .prepare("SELECT * FROM promises WHERE customer_id = ? AND shop_id = ? ORDER BY due_date DESC")
    .all(customerId, SHOP_ID) as Array<{ id: string; kind: "delivery" | "payment"; due_date: string; note: string; status: string }>;
}

export interface CustomerWithDue extends Customer {
  due: number;
  /** Open dues per order, oldest first. */
  dueOrders: Array<{ id: string; due: number; date: string }>;
}

export function listCustomers(): CustomerWithDue[] {
  const customers = db().prepare("SELECT * FROM customers WHERE shop_id = ? ORDER BY id").all(SHOP_ID) as Customer[];
  return customers.map((c) => {
    const dueOrders = (
      db()
        .prepare(
          "SELECT id, due, created_at FROM orders WHERE customer_id = ? AND shop_id = ? AND due > 0 AND status NOT IN ('draft','cancelled') ORDER BY created_at",
        )
        .all(c.id, SHOP_ID) as Array<{ id: string; due: number; created_at: string }>
    ).map((o) => ({ id: o.id, due: o.due, date: o.created_at.slice(0, 10) }));
    return { ...c, due: dueOrders.reduce((s, o) => s + o.due, 0), dueOrders };
  });
}

export interface NewOrder {
  customerId: string;
  rawMessage: string;
  items: OrderLine[];
  paidNow: number;
  deliveryDate: string;
  deliverySlot: string;
  /** A storefront draft being confirmed. */
  draftId?: string;
}

export function createOrder(input: NewOrder): { order: OrderRow; payment: { id: string; amount: number } | null; promiseId: string | null } {
  const d = db();
  const total = input.items.reduce((s, l) => s + Math.round(l.qty * l.rate), 0);
  const paid = Math.max(0, Math.min(input.paidNow, total));
  const due = total - paid;
  const now = new Date().toISOString().slice(0, 19);
  const created = `${todayIST()}T${now.slice(11)}`;
  const items = input.items.map((l) => ({ ...l, line: Math.round(l.qty * l.rate) }));
  let orderId = input.draftId ?? newId("ORD");
  let payment: { id: string; amount: number } | null = null;
  let promiseId: string | null = null;

  d.transaction(() => {
    const existing = input.draftId
      ? (d.prepare("SELECT status FROM orders WHERE id = ? AND shop_id = ?").get(input.draftId, SHOP_ID) as { status: Status } | undefined)
      : undefined;
    if (existing && existing.status === "draft") {
      d.prepare(
        "UPDATE orders SET items_json=?, total=?, paid=?, due=?, status='confirmed', delivery_date=?, delivery_slot=? WHERE id=? AND shop_id=?",
      ).run(JSON.stringify(items), total, paid, due, input.deliveryDate, input.deliverySlot, input.draftId, SHOP_ID);
    } else {
      orderId = newId("ORD");
      d.prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(
        orderId, SHOP_ID, input.customerId, input.rawMessage, JSON.stringify(items), total, paid, due,
        "confirmed", input.deliveryDate, input.deliverySlot, created,
      );
    }
    if (paid > 0) {
      payment = { id: newId("PAY"), amount: paid };
      d.prepare("INSERT INTO payments VALUES (?,?,?,?,?,?,?,?)").run(
        payment.id, SHOP_ID, input.customerId, orderId, paid, "cash", "paid with order", created,
      );
    }
    if (due > 0) {
      promiseId = newId("PRM");
      d.prepare("INSERT INTO promises VALUES (?,?,?,?,?,?,?,?)").run(
        promiseId, SHOP_ID, input.customerId, "payment", input.deliveryDate, `Balance ₹${due} on ${orderId}`, "open", created,
      );
    }
  })();

  return { order: getOrder(orderId)!, payment, promiseId };
}

export function createStorefrontDraft(customerId: string, items: OrderLine[], note: string): OrderRow {
  const total = items.reduce((s, l) => s + Math.round(l.qty * l.rate), 0);
  const id = newId("ORD");
  const today = todayIST();
  db().prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(
    id, SHOP_ID, customerId, note || "(storefront order)", JSON.stringify(items), total, 0, total,
    "draft", today, "Evening (5–9)", `${today}T${new Date().toISOString().slice(11, 19)}`,
  );
  return getOrder(id)!;
}

export function findOrCreateCustomerByPhone(name: string, phone: string): Customer {
  const d = db();
  const digits = phone.replace(/\D/g, "").slice(-10);
  const all = d.prepare("SELECT * FROM customers WHERE shop_id = ?").all(SHOP_ID) as Customer[];
  const hit = all.find((c) => c.phone.replace(/\D/g, "").slice(-10) === digits);
  if (hit) return hit;
  const n = (d.prepare("SELECT COUNT(*) AS n FROM customers WHERE shop_id = ?").get(SHOP_ID) as { n: number }).n;
  const id = `CUST-${String(n + 1).padStart(3, "0")}`;
  d.prepare("INSERT INTO customers VALUES (?,?,?,?,?,?,?)").run(id, SHOP_ID, name, phone, "en", "", new Date().toISOString());
  return getCustomer(id)!;
}

export function pendingDrafts() {
  const rows = db()
    .prepare("SELECT o.*, c.name AS customer_name FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.shop_id = ? AND o.status = 'draft' ORDER BY o.created_at DESC")
    .all(SHOP_ID) as Array<RawOrder & { customer_name: string }>;
  return rows.map((r) => ({ ...toOrder(r), customer_name: r.customer_name }));
}

export interface PaymentResult {
  payment: { id: string; amount: number; method: string };
  order: OrderRow;
  dueBefore: number;
}

export function recordPaymentFor(customerId: string, orderId: string, amount: number, method: string): PaymentResult {
  const d = db();
  const order = getOrder(orderId);
  if (!order || order.customer_id !== customerId) throw new Error("Order not found for this customer.");
  if (order.status === "draft" || order.status === "cancelled") throw new Error("Confirm the order before recording a payment.");
  const dueBefore = order.due;
  const pay = Math.min(amount, dueBefore);
  if (pay <= 0) throw new Error("There is nothing due on this order.");
  const id = newId("PAY");
  const now = `${todayIST()}T${new Date().toISOString().slice(11, 19)}`;
  d.transaction(() => {
    d.prepare("INSERT INTO payments VALUES (?,?,?,?,?,?,?,?)").run(id, SHOP_ID, customerId, orderId, pay, method, "", now);
    d.prepare("UPDATE orders SET paid = paid + ?, due = due - ? WHERE id = ? AND shop_id = ?").run(pay, pay, orderId, SHOP_ID);
    const left = dueBefore - pay;
    if (left <= 0) {
      d.prepare("UPDATE promises SET status='done' WHERE shop_id=? AND customer_id=? AND kind='payment' AND note LIKE ?").run(
        SHOP_ID, customerId, `%${orderId}`,
      );
    } else {
      d.prepare("UPDATE promises SET note=? WHERE shop_id=? AND customer_id=? AND kind='payment' AND status='open' AND note LIKE ?").run(
        `Balance ₹${left} on ${orderId}`, SHOP_ID, customerId, `%${orderId}`,
      );
    }
  })();
  return { payment: { id, amount: pay, method }, order: getOrder(orderId)!, dueBefore };
}

export function todayLists() {
  const today = todayIST();
  const d = db();
  const deliveries = (
    d
      .prepare(
        "SELECT o.*, c.name AS customer_name FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.shop_id=? AND o.delivery_date=? AND o.status IN ('confirmed','out_for_delivery') ORDER BY o.delivery_slot",
      )
      .all(SHOP_ID, today) as Array<RawOrder & { customer_name: string }>
  ).map((r) => ({ id: r.id, customerId: r.customer_id, name: r.customer_name, slot: r.delivery_slot, total: r.total, due: r.due, status: r.status }));

  // Collections: anyone with an open payment promise due today or earlier.
  const collections = (
    d
      .prepare(
        `SELECT c.id AS customer_id, c.name, MIN(p.due_date) AS earliest, COUNT(*) AS promises
         FROM promises p JOIN customers c ON c.id = p.customer_id
         WHERE p.shop_id=? AND p.kind='payment' AND p.status='open' AND p.due_date <= ?
         GROUP BY c.id ORDER BY earliest`,
      )
      .all(SHOP_ID, today) as Array<{ customer_id: string; name: string; earliest: string; promises: number }>
  ).map((r) => {
    const due = (
      d
        .prepare("SELECT COALESCE(SUM(due),0) AS s FROM orders WHERE customer_id=? AND shop_id=? AND status NOT IN ('draft','cancelled')")
        .get(r.customer_id, SHOP_ID) as { s: number }
    ).s;
    return { customerId: r.customer_id, name: r.name, due, since: r.earliest, overdue: r.earliest < today };
  }).filter((c) => c.due > 0);

  return {
    date: today,
    deliveries,
    collections,
    deliveryTotal: deliveries.reduce((s, x) => s + x.total, 0),
    collectionTotal: collections.reduce((s, x) => s + x.due, 0),
  };
}

export { addDays };
