"use client";

import { useEffect, useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/types";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const unitLabel: Record<string, string> = { kg: "per kg", litre: "per litre", packet: "per packet", piece: "each" };

export default function Storefront() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [cat, setCat] = useState("Groceries");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/catalog").then((r) => r.json()).then((j: { categories: string[]; items: CatalogItem[] }) => {
      setItems(j.items);
      setCategories(j.categories);
    });
  }, []);

  const picked = useMemo(() => items.filter((i) => (qty[i.sku] ?? 0) > 0), [items, qty]);
  const total = picked.reduce((s, i) => s + i.rate * (qty[i.sku] ?? 0), 0);
  const step = (i: CatalogItem) => (i.unit === "kg" || i.unit === "litre" ? 0.5 : 1);

  async function place() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/store/order", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, note, items: picked.map((i) => ({ sku: i.sku, qty: qty[i.sku] })) }),
    });
    const j = (await res.json()) as { error?: string; orderId?: string };
    if (res.ok) {
      setMsg({ ok: true, text: `Order ${j.orderId} sent. The shop will confirm it on WhatsApp.` });
      setQty({});
    } else setMsg({ ok: false, text: j.error ?? "Could not place the order." });
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-5xl p-4">
      <h1 className="font-serif text-3xl font-semibold">ParaKhata Demo Store</h1>
      <p className="mt-1 text-lg">Open till 2 AM. Order now and it reaches the shop's late-night desk.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Categories">
        {categories.map((c) => (
          <button key={c} role="tab" aria-selected={c === cat} onClick={() => setCat(c)}
            className={`rounded-full border px-3 py-1 text-sm ${c === cat ? "border-ink bg-ink text-white" : "border-rule bg-white hover:bg-paper"}`}>{c}</button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.filter((i) => i.category === cat).map((i) => (
            <li key={i.sku} className="flex items-center justify-between gap-2 rounded border border-rule bg-white p-3">
              <span><span className="font-medium">{i.name}</span><span className="num block text-sm text-ink/70">{inr(i.rate)} {unitLabel[i.unit]}</span></span>
              <span className="flex items-center gap-1">
                <button aria-label={`Less ${i.name}`} onClick={() => setQty((q) => ({ ...q, [i.sku]: Math.max(0, (q[i.sku] ?? 0) - step(i)) }))} className="h-8 w-8 rounded border border-rule">−</button>
                <span className="num w-8 text-center">{qty[i.sku] ?? 0}</span>
                <button aria-label={`More ${i.name}`} onClick={() => setQty((q) => ({ ...q, [i.sku]: (q[i.sku] ?? 0) + step(i) }))} className="h-8 w-8 rounded border border-rule">+</button>
              </span>
            </li>
          ))}
        </ul>

        <form className="h-fit space-y-2 rounded border border-rule bg-white p-4" onSubmit={(e) => { e.preventDefault(); void place(); }}>
          <h2 className="font-serif text-lg font-semibold">Your order</h2>
          {picked.length === 0 ? <p className="text-sm text-ink/60">Pick items to start.</p> : (
            <ul className="text-sm">{picked.map((i) => <li key={i.sku} className="num flex justify-between"><span>{qty[i.sku]} × {i.name}</span><span>{inr(i.rate * (qty[i.sku] ?? 0))}</span></li>)}</ul>
          )}
          <p className="num flex justify-between border-t border-rule pt-2 font-semibold"><span>Total</span><span>{inr(total)}</span></p>
          <label className="block text-sm">Name<input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded border border-rule px-2 py-1" /></label>
          <label className="block text-sm">Phone<input required inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded border border-rule px-2 py-1" /></label>
          <label className="block text-sm">Note (optional)<input value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded border border-rule px-2 py-1" /></label>
          <button disabled={busy || picked.length === 0} className="w-full rounded bg-ink px-3 py-2 text-sm font-medium text-white disabled:opacity-40">{busy ? "Sending…" : "Place order"}</button>
          {msg && <p role="status" className={`text-sm ${msg.ok ? "text-paid" : "text-due"}`}>{msg.text}</p>}
        </form>
      </div>
    </main>
  );
}
