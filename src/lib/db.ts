import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { CATALOG, makeLine, findItem } from "./catalog";
import { addDays, todayIST } from "./dates";
import type { OrderLine } from "./types";

// TODO(auth): the demo runs as one seeded shop with no sign-in.
// Before real use, derive the shop id from an authenticated session
// and check that every customer/order belongs to it.
export const SHOP_ID = "shop_demo";

const DB_PATH =
  process.env.PARAKHATA_DB ??
  (process.env.VERCEL ? "/tmp/parakhata.db" : path.join(process.cwd(), "data", "parakhata.db"));


const SCHEMA = `
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
  open_time TEXT NOT NULL, close_time TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en', usual_note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL, raw_message TEXT NOT NULL,
  items_json TEXT NOT NULL, total REAL NOT NULL, paid REAL NOT NULL DEFAULT 0, due REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','confirmed','out_for_delivery','delivered','cancelled')),
  delivery_date TEXT NOT NULL, delivery_slot TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL, order_id TEXT,
  amount REAL NOT NULL, method TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS promises (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('delivery','payment')), due_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_promises_due ON promises(shop_id, status, due_date);
`;

const g = globalThis as unknown as { __parakhataDb?: Database.Database };

export function db(): Database.Database {
  if (g.__parakhataDb) return g.__parakhataDb;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const d = new Database(DB_PATH);
  d.pragma("journal_mode = WAL");
  d.exec(SCHEMA);
  const has = d.prepare("SELECT COUNT(*) AS n FROM shops").get() as { n: number };
  if (has.n === 0) seed(d);
  g.__parakhataDb = d;
  return d;
}

export function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export interface SeedOrder {
  id: string;
  customerId: string;
  items: OrderLine[];
  total: number;
  paid: number;
  due: number;
  createdAt: string;
  deliveryDate: string;
}

/** The orders written by seed(), so reset can also save them to memory. */
export function seedOrders(): SeedOrder[] {
  const today = todayIST();
  const lines = (pairs: Array<[string, number]>) =>
    pairs.map(([sku, qty]) => makeLine(findItem(sku)!, qty));
  const mk = (id: string, customerId: string, items: OrderLine[], paid: number, daysAgo: number): SeedOrder => {
    const total = items.reduce((s, l) => s + l.line, 0);
    const date = addDays(today, -daysAgo);
    return { id, customerId, items, total, paid, due: total - paid, createdAt: `${date}T10:30:00`, deliveryDate: date };
  };
  return [
    // Rina: ₹900 order, ₹450 paid, ₹450 due, 7 days ago.
    mk("ORD-SEED1", "CUST-001", lines([["atta", 2], ["mustard-oil", 1], ["sugar", 0.5]]), 450, 7),
    mk("ORD-SEED2", "CUST-002", lines([["milk", 2], ["egg", 12], ["chai", 1]]), 338, 3),
    mk("ORD-SEED3", "CUST-003", lines([["notebook", 10], ["pen", 20], ["geometry", 2], ["candle", 5]]), 500, 10),
  ];
}

function seed(d: Database.Database): void {
  const today = todayIST();
  const now = `${today}T${new Date().toISOString().slice(11, 19)}`;
  d.prepare("INSERT INTO shops VALUES (?,?,?,?,?)").run(
    SHOP_ID, "ParaKhata Demo Store", "+91 98300 00000", "07:00", "02:00",
  );
  const addCust = d.prepare("INSERT INTO customers VALUES (?,?,?,?,?,?,?)");
  addCust.run("CUST-001", SHOP_ID, "Rina Das", "+91 98300 11111", "bn", "Likes evening delivery. Pays in two parts.", now);
  addCust.run("CUST-002", SHOP_ID, "Asha Mondal", "+91 98300 22222", "hi", "Milk and eggs every few days.", now);
  addCust.run("CUST-003", SHOP_ID, "SK Traders", "+91 98300 33333", "en", "Stationery in bulk. Settles at month end.", now);

  const addOrder = d.prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
  const addPay = d.prepare("INSERT INTO payments VALUES (?,?,?,?,?,?,?,?)");
  const addPromise = d.prepare("INSERT INTO promises VALUES (?,?,?,?,?,?,?,?)");
  for (const o of seedOrders()) {
    addOrder.run(o.id, SHOP_ID, o.customerId, "(seeded demo order)", JSON.stringify(o.items), o.total, o.paid, o.due,
      "delivered", o.deliveryDate, "Evening (5–9)", o.createdAt);
    if (o.paid > 0) addPay.run(newId("PAY"), SHOP_ID, o.customerId, o.id, o.paid, "cash", "seeded", o.createdAt);
    if (o.due > 0) {
      const dueDate = o.customerId === "CUST-003" ? today : addDays(o.deliveryDate, 2);
      addPromise.run(newId("PRM"), SHOP_ID, o.customerId, "payment", dueDate, `Balance ₹${o.due} on ${o.id}`, "open", o.createdAt);
    }
  }
}

/** Demo mode: wipe the ledger and seed it again. */
export function resetDemo(): void {
  const d = db();
  d.exec("DELETE FROM promises; DELETE FROM payments; DELETE FROM orders; DELETE FROM customers; DELETE FROM shops;");
  seed(d);
}

export { CATALOG };
