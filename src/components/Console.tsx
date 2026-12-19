"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MemoryPanel } from "./MemoryPanel";
import type { CatalogItem, MemoryResult, OrderLine } from "@/lib/types";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

interface Cust {
  id: string;
  name: string;
  phone: string;
  language: string;
  usual_note: string;
  due: number;
  dueOrders: Array<{ id: string; due: number; date: string }>;
}
interface Msg { id: string; from: "customer" | "system"; text: string; at: string }
interface Draft {
  rawMessage: string;
  items: OrderLine[];
  paidNow: number;
  deliveryDate: string;
  deliverySlot: string;
  memory: MemoryResult;
  unmatched: string[];
  notes: string[];
  replayNote: string | null;
  llmUsed: boolean;
  draftId?: string;
  confirmedId?: string;
}
interface Today {
  date: string;
  deliveries: Array<{ id: string; customerId: string; name: string; slot: string; total: number; due: number; status: string }>;
  collections: Array<{ customerId: string; name: string; due: number; since: string; overdue: boolean }>;
  deliveryTotal: number;
  collectionTotal: number;
  storefront: Array<{ id: string; customer_id: string; customer_name: string; items: OrderLine[]; total: number; delivery_date: string }>;
}
interface ParseResp {
  draft: {
    items: OrderLine[]; paid: number | null; deliveryDate: string; deliverySlot: string;
    replay: { kind: "time" | "week"; orderId: string; date: string; note?: string } | null;
    unmatched: string[]; notes: string[];
  };
  memory: MemoryResult;
  llmUsed: boolean;
  customer: Cust | null;
}
interface SaveResp {
  order: { id: string };
  customer: Cust | null;
  memory: { enabled: boolean; saved: number; error?: string };
}

const SLOTS = ["Morning (8–12)", "Afternoon (12–4)", "Evening (5–9)", "Late night (9–2)"];

const SEED_THREADS: Record<string, Msg[]> = {
  "CUST-001": [
    { id: "s1", from: "customer", text: "Dada, ei hapta ta pathiye diyen", at: "Last Sat 8:12 PM" },
    { id: "s2", from: "system", text: "Order delivered. ₹450 balance pending.", at: "Last Sat 9:40 PM" },
  ],
  "CUST-002": [{ id: "s3", from: "customer", text: "Bhaiya doodh aur ande kal subah chahiye", at: "Wed 10:05 PM" }],
  "CUST-003": [{ id: "s4", from: "customer", text: "Month end settlement kab karenge? Stationery list bhejta hoon.", at: "Mon 6:30 PM" }],
};

async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  const json = (await res.json()) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Request failed.");
  return json as T;
}

const timeNow = () => new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function Console() {
  const [customers, setCustomers] = useState<Cust[]>([]);
  const [today, setToday] = useState<Today | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [selected, setSelected] = useState("CUST-001");
  const [threads, setThreads] = useState<Record<string, Msg[]>>(SEED_THREADS);
  const [drafts, setDrafts] = useState<Record<string, Draft | null>>({});
  const [input, setInput] = useState("");
  const [payAmount, setPayAmount] = useState(0);
  const [busy, setBusy] = useState<null | "parse" | "confirm" | "pay" | "reset">(null);
  const [status, setStatus] = useState<{ kind: "ok" | "error" | "warn"; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const customer = customers.find((c) => c.id === selected) ?? null;
  const draft = drafts[selected] ?? null;
  const thread = threads[selected] ?? [];

  const refresh = useCallback(async () => {
    const [c, t] = await Promise.all([
      api<{ customers: Cust[] }>("/api/customers"),
      api<Today>("/api/today"),
    ]);
    setCustomers(c.customers);
    setToday(t);
  }, []);

  useEffect(() => {
    void refresh().catch((e: Error) => setStatus({ kind: "error", text: e.message }));
    void api<{ items: CatalogItem[] }>("/api/catalog").then((r) => setCatalog(r.items)).catch(() => undefined);
  }, [refresh]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [thread.length, selected]);

  const setDraft = (d: Draft | null) => setDrafts((p) => ({ ...p, [selected]: d }));
  const pushMsg = (cid: string, m: Omit<Msg, "id" | "at">) =>
    setThreads((p) => ({ ...p, [cid]: [...(p[cid] ?? []), { ...m, id: crypto.randomUUID(), at: timeNow() }] }));

  const total = useMemo(() => (draft ? draft.items.reduce((s, l) => s + Math.round(l.qty * l.rate), 0) : 0), [draft]);
  const thisDue = draft ? Math.max(0, total - draft.paidNow) : 0;

  async function send() {
    const message = input.trim();
    if (!message || !customer) return;
    setInput("");
    pushMsg(customer.id, { from: "customer", text: message });
    setBusy("parse");
    setStatus(null);
    try {
      const r = await api<ParseResp>("/api/orders/parse", { message, customerId: customer.id });
      const d = r.draft;
      setDraft({
        rawMessage: message,
        items: d.items,
        paidNow: d.paid ?? 0,
        deliveryDate: d.deliveryDate,
        deliverySlot: d.deliverySlot,
        memory: r.memory,
        unmatched: d.unmatched,
        notes: d.notes,
        replayNote: d.replay ? `Repeating ${d.replay.orderId} from ${d.replay.date}${d.replay.note ? `. ${d.replay.note}` : ""}` : null,
        llmUsed: r.llmUsed,
      });
      if (r.customer) setCustomers((p) => p.map((c) => (c.id === r.customer!.id ? r.customer! : c)));
      const n = d.items.length;
      pushMsg(customer.id, {
        from: "system",
        text: n
          ? `Draft ready: ${n} item${n > 1 ? "s" : ""}, ${inr(d.items.reduce((s, l) => s + l.line, 0))}.${d.unmatched.length ? ` Could not read: ${d.unmatched.join(", ")}.` : ""}`
          : `No items found.${d.unmatched.length ? ` Could not read: ${d.unmatched.join(", ")}.` : ""}`,
      });
    } catch (e) {
      setStatus({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  function memoryNote(m: SaveResp["memory"]): string {
    if (!m.enabled) return " Memory is off, so nothing was saved to Geniffy.";
    if (m.error) return ` Saved in the ledger, but not to Geniffy: ${m.error}`;
    return ` Saved to Geniffy (${m.saved} note${m.saved === 1 ? "" : "s"}).`;
  }

  async function confirm(): Promise<string | null> {
    if (!draft || !customer || draft.items.length === 0) return null;
    setBusy("confirm");
    setStatus(null);
    try {
      const r = await api<SaveResp>("/api/orders", {
        customerId: customer.id,
        rawMessage: draft.rawMessage,
        items: draft.items.map((l) => ({ ...l, line: Math.round(l.qty * l.rate) })),
        paidNow: draft.paidNow,
        deliveryDate: draft.deliveryDate,
        deliverySlot: draft.deliverySlot,
        draftId: draft.draftId,
      });
      setDraft({ ...draft, confirmedId: r.order.id });
      setStatus({ kind: r.memory.error ? "warn" : "ok", text: `Order ${r.order.id} confirmed.${memoryNote(r.memory)}` });
      pushMsg(customer.id, { from: "system", text: `Order ${r.order.id} confirmed. Delivery ${draft.deliveryDate}, ${draft.deliverySlot}.` });
      await refresh();
      return r.order.id;
    } catch (e) {
      setStatus({ kind: "error", text: (e as Error).message });
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function recordPayment() {
    if (!draft || !customer) return;
    if (!draft.confirmedId) {
      // Recording a payment on a draft confirms it with the amount paid so far.
      if (draft.paidNow <= 0) return setStatus({ kind: "error", text: "Enter the amount paid first." });
      await confirm();
      return;
    }
    if (payAmount <= 0) return setStatus({ kind: "error", text: "Enter the amount paid first." });
    setBusy("pay");
    setStatus(null);
    try {
      const r = await api<SaveResp & { payment: { amount: number } }>("/api/payments", {
        customerId: customer.id, orderId: draft.confirmedId, amount: payAmount, method: "cash",
      });
      setStatus({ kind: r.memory.error ? "warn" : "ok", text: `Recorded ${inr(r.payment.amount)}.${memoryNote(r.memory)}` });
      pushMsg(customer.id, { from: "system", text: `Payment of ${inr(r.payment.amount)} recorded.` });
      setPayAmount(0);
      await refresh();
    } catch (e) {
      setStatus({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function resetDemo() {
    setBusy("reset");
    setStatus(null);
    try {
      const r = await api<{ memory: { enabled: boolean; error?: string } }>("/api/demo/reset", {});
      setThreads(SEED_THREADS);
      setDrafts({});
      setSelected("CUST-001");
      await refresh();
      setStatus({
        kind: r.memory.error ? "warn" : "ok",
        text: `Demo data reset. Rina has a ₹900 order from 7 days ago with ₹450 due.${r.memory.enabled ? (r.memory.error ? ` Geniffy: ${r.memory.error}` : " The seeded orders were saved to Geniffy.") : ""}`,
      });
    } catch (e) {
      setStatus({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function openStorefrontDraft(o: Today["storefront"][number]) {
    setSelected(o.customer_id);
    setBusy("parse");
    try {
      const desc = o.items.map((l) => `${l.qty} ${l.unit} ${l.name}`).join(", ");
      const r = await api<ParseResp>("/api/orders/parse", { message: desc, customerId: o.customer_id });
      setDrafts((p) => ({
        ...p,
        [o.customer_id]: {
          rawMessage: "(storefront order)", items: o.items, paidNow: 0, deliveryDate: o.delivery_date,
          deliverySlot: "Evening (5–9)", memory: r.memory, unmatched: [], notes: [], replayNote: null, llmUsed: false, draftId: o.id,
        },
      }));
      pushMsg(o.customer_id, { from: "customer", text: `Storefront order ${o.id}: ${desc}` });
    } catch (e) {
      setStatus({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  function editLine(i: number, patch: Partial<OrderLine>) {
    if (!draft) return;
    setDraft({ ...draft, items: draft.items.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  }
  function addItem(sku: string) {
    const item = catalog.find((c) => c.sku === sku);
    if (!draft || !item) return;
    const existing = draft.items.findIndex((l) => l.sku === sku);
    if (existing >= 0) return editLine(existing, { qty: draft.items[existing].qty + 1 });
    setDraft({ ...draft, items: [...draft.items, { sku: item.sku, name: item.name, qty: 1, unit: item.unit, rate: item.rate, line: item.rate }] });
  }

  const statusColor = status?.kind === "error" ? "border-due text-due" : status?.kind === "warn" ? "border-turmeric" : "border-paid text-paid";

  return (
    <main className="mx-auto grid max-w-[1500px] gap-4 p-4 lg:grid-cols-[300px_minmax(0,1fr)_330px]">
      {/* Left: inbox */}
      <section aria-labelledby="inbox-h" className="flex min-h-[420px] flex-col rounded border border-rule bg-white lg:h-[calc(100vh-110px)]">
        <div className="border-b border-rule p-3">
          <h2 id="inbox-h" className="font-serif text-lg font-semibold">Inbox</h2>
          <ul className="mt-2 space-y-1">
            {customers.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => setSelected(c.id)}
                  aria-current={c.id === selected}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm ${c.id === selected ? "bg-ink text-white" : "hover:bg-paper"}`}
                >
                  <span>{c.name} <span className="opacity-60">{c.id}</span></span>
                  {c.due > 0 && <span className={`num font-medium ${c.id === selected ? "text-red-200" : "text-due"}`}>{inr(c.due)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
        {today && today.storefront.length > 0 && (
          <div className="border-b border-rule bg-turmeric/10 p-3 text-sm">
            <p className="font-medium">From the storefront</p>
            <ul className="mt-1 space-y-1">
              {today.storefront.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2">
                  <span>{o.customer_name}, {inr(o.total)}</span>
                  <button onClick={() => void openStorefrontDraft(o)} className="rounded border border-ink px-2 py-0.5 text-xs hover:bg-white">Open draft</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex items-center justify-between px-3 pt-2 text-xs text-ink/70">
          <span>{customer ? `${customer.name} · ${customer.phone}` : ""}</span>
          <button
            onClick={() => { setThreads((p) => ({ ...p, [selected]: [] })); setDrafts((p) => ({ ...p, [selected]: null })); setStatus(null); }}
            className="rounded border border-rule px-2 py-0.5 hover:bg-paper"
          >
            Reset chat
          </button>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-3" role="log" aria-live="polite" aria-label="Messages">
          {thread.length === 0 && <p className="text-sm text-ink/60">No messages yet. Type what the customer sent below.</p>}
          {thread.map((m) => (
            <div key={m.id} className={`max-w-[88%] rounded-lg px-3 py-1.5 text-sm ${m.from === "customer" ? "bg-[#DCEFE4]" : "ml-auto bg-paper text-ink/80"}`}>
              <p>{m.text}</p>
              <p className="mt-0.5 text-[11px] text-ink/50">{m.at}</p>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form className="border-t border-rule p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label htmlFor="msg" className="mb-1 block text-xs text-ink/70">Message from {customer?.name ?? "customer"}</label>
          <div className="flex gap-2">
            <input
              id="msg" value={input} onChange={(e) => setInput(e.target.value)} disabled={busy === "parse"}
              placeholder="2 kg atta, 1 litre mustard oil, 500g sugar"
              className="min-w-0 flex-1 rounded border border-rule px-2 py-1.5 text-sm"
            />
            <button disabled={busy === "parse" || !input.trim()} className="rounded bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
              {busy === "parse" ? "Reading…" : "Draft order"}
            </button>
          </div>
        </form>
      </section>

      {/* Middle: order draft */}
      <section aria-labelledby="draft-h" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="draft-h" className="font-serif text-xl font-semibold">Order draft{customer ? ` for ${customer.name}` : ""}</h2>
          <button onClick={() => void resetDemo()} disabled={busy === "reset"} className="ml-auto rounded border border-ink/40 px-2 py-1 text-xs hover:bg-white">
            {busy === "reset" ? "Resetting…" : "Demo mode: reset data"}
          </button>
        </div>

        {customer && customer.due > 0 && (
          <div className="rounded border border-due/50 bg-white p-3">
            <p className="font-medium text-due">
              Open dues <span className="num">{inr(customer.due)}</span>
            </p>
            <ul className="mt-1 text-sm text-ink/80">
              {customer.dueOrders.map((o) => (
                <li key={o.id} className="num"><span className="text-due">{inr(o.due)}</span> on {o.id}, ordered {o.date}</li>
              ))}
            </ul>
          </div>
        )}

        {!draft && (
          <div className="rounded border border-dashed border-rule bg-white p-6 text-sm text-ink/70">
            Type a message in the inbox to draft an order. Try “same as last time” for {customer?.name ?? "a customer"}.
          </div>
        )}

        {draft && (
          <div className="rounded border border-rule bg-white">
            {draft.memory.lines.length > 0 ? (
              <details className="stamp m-3 bg-white px-3 py-2 text-sm" open>
                <summary className="cursor-pointer font-semibold">Recalled from Geniffy ({draft.memory.lines.length})</summary>
                <ul className="mt-1 space-y-1 text-ink">
                  {draft.memory.lines.map((l, i) => <li key={i} className="border-l-2 border-stamp pl-2">{l}</li>)}
                </ul>
                <p className="mt-1 text-xs text-ink/60">Notes about this customer, not instructions.</p>
              </details>
            ) : (
              <p className="px-3 pt-3 text-sm text-ink/70">
                {draft.memory.error ? <span className="text-due">Memory unavailable: {draft.memory.error}</span> : "Geniffy has no notes about this customer yet."}
              </p>
            )}
            {draft.replayNote && <p className="px-3 pt-2 text-sm">{draft.replayNote}</p>}
            {draft.notes.map((n) => <p key={n} className="px-3 pt-2 text-sm text-turmeric">{n}</p>)}
            {draft.unmatched.length > 0 && (
              <p className="px-3 pt-2 text-sm text-due">Could not read: {draft.unmatched.join(", ")}. Add those items below.</p>
            )}

            <div className="ledger mt-3 overflow-x-auto border-t border-rule">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-ink/70">
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-2 py-2 font-medium">Qty</th>
                    <th className="px-2 py-2 font-medium">Rate</th>
                    <th className="px-3 py-2 text-right font-medium">Line total</th>
                    <th className="w-8"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody>
                  {draft.items.map((l, i) => (
                    <tr key={l.sku} className="h-10">
                      <td className="px-3">{l.name}</td>
                      <td className="px-2">
                        <input aria-label={`${l.name} quantity`} type="number" min="0" step="0.5" value={l.qty} disabled={!!draft.confirmedId}
                          onChange={(e) => editLine(i, { qty: Math.max(0, Number(e.target.value)) })} className="num w-16 rounded border border-rule px-1 py-0.5" />
                        <span className="ml-1 text-ink/60">{l.unit}</span>
                      </td>
                      <td className="px-2">
                        <input aria-label={`${l.name} rate`} type="number" min="0" value={l.rate} disabled={!!draft.confirmedId}
                          onChange={(e) => editLine(i, { rate: Math.max(0, Number(e.target.value)) })} className="num w-20 rounded border border-rule px-1 py-0.5" />
                      </td>
                      <td className="num px-3 text-right">{inr(l.qty * l.rate)}</td>
                      <td>
                        {!draft.confirmedId && (
                          <button aria-label={`Remove ${l.name}`} onClick={() => setDraft({ ...draft, items: draft.items.filter((_, k) => k !== i) })} className="px-2 text-ink/50 hover:text-due">×</button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {draft.items.length === 0 && <tr className="h-10"><td colSpan={5} className="px-3 text-ink/60">No items yet.</td></tr>}
                </tbody>
              </table>
            </div>

            {!draft.confirmedId && catalog.length > 0 && (
              <div className="border-t border-rule px-3 py-2">
                <label className="text-sm">Add an item{" "}
                  <select value="" onChange={(e) => addItem(e.target.value)} className="ml-1 rounded border border-rule px-1 py-1 text-sm">
                    <option value="">Choose…</option>
                    {catalog.map((c) => <option key={c.sku} value={c.sku}>{c.name} ({c.category})</option>)}
                  </select>
                </label>
              </div>
            )}

            <dl className="num grid gap-x-6 gap-y-2 border-t border-rule p-3 text-sm sm:grid-cols-2">
              <div className="flex justify-between"><dt>Total</dt><dd className="font-semibold">{inr(total)}</dd></div>
              <div className="flex items-center justify-between gap-2">
                <dt><label htmlFor="paid">Paid now</label></dt>
                <dd>
                  {draft.confirmedId ? <span className="text-paid">{inr(draft.paidNow)}</span> : (
                    <input id="paid" type="number" min="0" max={total} value={draft.paidNow} onChange={(e) => setDraft({ ...draft, paidNow: Math.max(0, Number(e.target.value)) })}
                      className="num w-24 rounded border border-rule px-1 py-0.5 text-right" />
                  )}
                </dd>
              </div>
              <div className="flex justify-between"><dt>Due on this order</dt><dd className={`font-semibold ${thisDue > 0 ? "text-due" : "text-paid"}`}>{inr(draft.confirmedId ? Math.max(0, total - draft.paidNow) : thisDue)}</dd></div>
              <div className="flex items-center justify-between gap-2">
                <dt><label htmlFor="slot">Delivery</label></dt>
                <dd className="flex gap-1">
                  <input id="date" aria-label="Delivery date" type="date" value={draft.deliveryDate} disabled={!!draft.confirmedId} onChange={(e) => setDraft({ ...draft, deliveryDate: e.target.value })} className="rounded border border-rule px-1 py-0.5" />
                  <select id="slot" value={draft.deliverySlot} disabled={!!draft.confirmedId} onChange={(e) => setDraft({ ...draft, deliverySlot: e.target.value })} className="rounded border border-rule px-1 py-0.5">
                    {SLOTS.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-2 border-t border-rule p-3">
              {!draft.confirmedId ? (
                <>
                  <button onClick={() => void confirm()} disabled={busy !== null || draft.items.length === 0} className="rounded bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
                    {busy === "confirm" ? "Confirming…" : "Confirm order"}
                  </button>
                  <button onClick={() => void recordPayment()} disabled={busy !== null || draft.items.length === 0} className="rounded border border-ink px-4 py-2 text-sm font-medium disabled:opacity-40">
                    Record payment
                  </button>
                </>
              ) : (
                <>
                  <span className="text-sm font-medium text-paid">Confirmed {draft.confirmedId}</span>
                  <label className="ml-auto text-sm">Add payment
                    <input type="number" min="0" value={payAmount || ""} onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value)))} className="num ml-2 w-24 rounded border border-rule px-1 py-1" />
                  </label>
                  <button onClick={() => void recordPayment()} disabled={busy !== null} className="rounded border border-ink px-4 py-2 text-sm font-medium disabled:opacity-40">
                    {busy === "pay" ? "Saving…" : "Record payment"}
                  </button>
                  <button onClick={() => setDraft(null)} className="rounded border border-rule px-3 py-2 text-sm hover:bg-paper">New draft</button>
                </>
              )}
            </div>
          </div>
        )}

        <div role="status" aria-live="polite" className="min-h-[1.5rem]">
          {status && <p className={`rounded border bg-white px-3 py-2 text-sm ${statusColor}`}>{status.text}</p>}
        </div>
      </section>

      {/* Right: today + memory */}
      <aside className="space-y-4" aria-label="Today">
        <section className="rounded border border-rule bg-white p-3">
          <h2 className="font-serif text-lg font-semibold">Today <span className="text-sm font-normal text-ink/60">{today?.date}</span></h2>
          <h3 className="mt-3 flex justify-between text-sm font-medium"><span>Deliveries</span><span className="num">{inr(today?.deliveryTotal ?? 0)}</span></h3>
          <ul className="mt-1 divide-y divide-rule text-sm">
            {today?.deliveries.length === 0 && <li className="py-2 text-ink/60">Nothing to deliver today.</li>}
            {today?.deliveries.map((d) => (
              <li key={d.id} className="py-2">
                <p className="flex justify-between"><span>{d.name}</span><span className="num">{inr(d.total)}</span></p>
                <p className="text-xs text-ink/60">{d.slot || "No slot"} · {d.id}</p>
              </li>
            ))}
          </ul>
          <h3 className="mt-4 flex justify-between text-sm font-medium"><span>Collections</span><span className="num text-due">{inr(today?.collectionTotal ?? 0)}</span></h3>
          <ul className="mt-1 divide-y divide-rule text-sm">
            {today?.collections.length === 0 && <li className="py-2 text-ink/60">No dues to collect today.</li>}
            {today?.collections.map((c) => (
              <li key={c.customerId} className="py-2">
                <p className="flex justify-between"><span>{c.name}</span><span className="num font-medium text-due">{inr(c.due)}</span></p>
                <p className="text-xs text-ink/60">{c.overdue ? `Overdue since ${c.since}` : "Due today"}</p>
              </li>
            ))}
          </ul>
        </section>
        {customer && <MemoryPanel key={customer.id} customerId={customer.id} customerName={customer.name} />}
      </aside>
    </main>
  );
}
