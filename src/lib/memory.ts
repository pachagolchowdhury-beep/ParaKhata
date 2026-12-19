/**
 * The only module that talks to Geniffy. Server-side only: GENIFFY_API_KEY is
 * read here from the environment and never reaches the browser.
 *
 * What gets saved: what the customer said, what the owner confirmed, and what
 * was actually paid or delivered. Never a model's guess.
 */
import { Geniffy, GeniffyError } from "geniffy";
import { describeLines } from "./catalog";
import { inr, todayIST } from "./dates";
import type { MemoryResult, OrderLine } from "./types";

if (typeof window !== "undefined") {
  throw new Error("lib/memory.ts must only run on the server.");
}

export const NOTHING_KNOWN = "Nothing is known about this customer yet.";

export interface MemCustomer {
  id: string;
  name: string;
}
export interface MemOrder {
  id: string;
  items: OrderLine[];
  total: number;
  paid: number;
  due: number;
  deliveryDate: string;
  /** YYYY-MM-DD the customer said it. Defaults to today. */
  date?: string;
}
export interface MemPayment {
  id: string;
  orderId: string | null;
  amount: number;
  method: string;
  /** Amount still due on the order after this payment. */
  dueAfter: number;
  /** Amount that was due on the order before this payment. */
  dueBefore: number;
  orderTotal: number;
  orderPaid: number;
  date?: string;
}
export interface MemPromise {
  id: string;
  kind: "delivery" | "payment";
  dueDate: string;
  note: string;
}
export type Saved = { ok: true } | { ok: false; error: string };

const g = globalThis as unknown as { __geniffy?: Geniffy };

export function memoryEnabled(): boolean {
  return Boolean(process.env.GENIFFY_API_KEY);
}

/** One shared client per process. */
function client(): Geniffy {
  if (!g.__geniffy) g.__geniffy = new Geniffy();
  return g.__geniffy;
}

function spaceName(shopId: string): string {
  return shopId.startsWith("shop_") ? shopId : `shop_${shopId}`;
}

export function spaceFor(shopId: string) {
  return client().space(spaceName(shopId));
}

/** Run a Geniffy call; on failure log the request id and return a readable error. */
async function guard<T>(label: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  if (!memoryEnabled()) {
    return { ok: false, error: "GENIFFY_API_KEY is not set, so memory is switched off." };
  }
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (e instanceof GeniffyError) {
      console.error(`[geniffy] ${label} failed: ${e.message} (status ${e.status ?? "n/a"}, X-Request-ID ${e.requestId ?? "n/a"})`);
      const hint = e.status === 401 ? "The Geniffy key was rejected. Check GENIFFY_API_KEY." : e.message;
      return { ok: false, error: hint };
    }
    console.error(`[geniffy] ${label} failed:`, e);
    return { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

function nameTokens(c: MemCustomer): string[] {
  const out = [c.id.toLowerCase(), c.name.toLowerCase()];
  const first = c.name.split(/\s+/)[0]?.toLowerCase();
  if (first && first.length >= 4 && first !== c.name.toLowerCase()) out.push(first);
  return out;
}

function aboutCustomer(c: MemCustomer, line: string): boolean {
  const l = line.toLowerCase();
  return nameTokens(c).some((t) => l.includes(t));
}

/** Recall notes about one customer. Call this before drafting any order or reply. */
export async function recall(shopId: string, customer: MemCustomer, cue: string): Promise<MemoryResult> {
  const r = await guard("briefing", () =>
    spaceFor(shopId).briefing({ cue: `${customer.id} ${customer.name}: ${cue}` }),
  );
  if (!r.ok) return { ok: false, text: NOTHING_KNOWN, lines: [], error: r.error };
  const lines = r.value
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && aboutCustomer(customer, l));
  return { ok: true, text: lines.length ? lines.join("\n") : NOTHING_KNOWN, lines };
}

/** Everything remembered about a customer, for the "What do you remember?" panel. */
export async function contextFor(shopId: string, customer: MemCustomer): Promise<MemoryResult> {
  const r = await guard("context", () =>
    spaceFor(shopId).context(`What do we remember about ${customer.name} (${customer.id})? Orders, payments, dues and promises.`),
  );
  if (!r.ok) return { ok: false, text: NOTHING_KNOWN, lines: [], error: r.error };
  const lines = r.value.split("\n").map((l) => l.trim()).filter(Boolean);
  return { ok: true, text: r.value, lines };
}

export async function rememberOrder(shopId: string, customer: MemCustomer, order: MemOrder): Promise<Saved> {
  const date = order.date ?? todayIST();
  const text =
    `${customer.id} ${customer.name} ordered ${describeLines(order.items)} on ${date}. ` +
    `Total ${inr(order.total)}, paid ${inr(order.paid)}, due ${inr(order.due)}. ` +
    `Delivery ${order.deliveryDate}. Ref ${order.id}.`;
  const r = await guard("save order", () =>
    spaceFor(shopId).memories.add({ text, title: `Order ${order.id}`, saidAt: date, externalId: `order-${order.id}` }),
  );
  return r.ok ? { ok: true } : r;
}

/**
 * Save a dated payment note, then (best effort) correct the stale "due" note
 * for the same order. Learning takes a few seconds, so if the order note has
 * not been learned yet, the payment note alone carries the new due amount.
 */
export async function rememberPayment(shopId: string, customer: MemCustomer, p: MemPayment): Promise<Saved> {
  const date = p.date ?? todayIST();
  const text =
    `${customer.id} ${customer.name} paid ${inr(p.amount)} by ${p.method} on ${date}` +
    (p.orderId ? ` against ${p.orderId}. Order ${p.orderId} now has ${inr(p.dueAfter)} due.` : ".");
  const added = await guard("save payment", () =>
    spaceFor(shopId).memories.add({ text, title: `Payment ${p.id}`, saidAt: date, externalId: `payment-${p.id}` }),
  );
  if (!added.ok) return added;

  if (p.orderId) {
    const orderId = p.orderId;
    await guard("correct stale due", async () => {
      const mem = spaceFor(shopId);
      const found = await mem.search(`${customer.name} ${orderId} due`, { limit: 10 });
      // Only touch a note that names this exact order. Matching on an amount
      // could overwrite a different order's note.
      const stale = found.find(
        (m) =>
          m.text.includes(orderId) &&
          /\bdue\b/i.test(m.text) &&
          aboutCustomer(customer, m.text) &&
          !m.text.includes(`now has ${inr(p.dueAfter)} due`) &&
          !m.text.includes(`due ${inr(p.dueAfter)} as of`),
      );
      if (!stale) return null;
      return mem.memories.correct(
        stale.id,
        `${customer.id} ${customer.name}: order ${orderId} total ${inr(p.orderTotal)}, paid ${inr(p.orderPaid)}, due ${inr(p.dueAfter)} as of ${date}.`,
      );
    });
  }
  return { ok: true };
}

export async function rememberPromise(shopId: string, customer: MemCustomer, promise: MemPromise): Promise<Saved> {
  const date = todayIST();
  const what = promise.kind === "delivery" ? "Delivery promised" : "Payment promised";
  const text = `${customer.id} ${customer.name}: ${what} for ${promise.dueDate}. ${promise.note}`;
  const r = await guard("save promise", () =>
    spaceFor(shopId).memories.add({ text, title: `Promise ${promise.id}`, saidAt: date, externalId: `promise-${promise.id}` }),
  );
  return r.ok ? { ok: true } : r;
}

/** Erase everything remembered for the shop. The caller must have a typed confirmation. */
export async function forgetShop(shopId: string): Promise<Saved> {
  const r = await guard("forget space", () => client().forgetSpace(spaceName(shopId)));
  return r.ok ? { ok: true } : r;
}
