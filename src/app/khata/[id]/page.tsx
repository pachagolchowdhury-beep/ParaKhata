import Link from "next/link";
import { notFound } from "next/navigation";
import { ForgetShop } from "@/components/ForgetShop";
import { MemoryPanel } from "@/components/MemoryPanel";
import { formatQty } from "@/lib/catalog";
import { inr } from "@/lib/dates";
import { SHOP_ID } from "@/lib/db";
import { customerOrders, customerPayments, customerPromises, getCustomer, listCustomers } from "@/lib/service";

export const dynamic = "force-dynamic";

export default async function CustomerKhata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customer = getCustomer(id);
  if (!customer) notFound();
  const due = listCustomers().find((c) => c.id === id)?.due ?? 0;
  const orders = customerOrders(id);
  const payments = customerPayments(id);
  const promises = customerPromises(id);

  return (
    <main className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <div>
          <Link href="/khata" className="text-sm text-stamp hover:underline">All customers</Link>
          <h1 className="font-serif text-2xl font-semibold">{customer.name} <span className="text-base font-normal text-ink/60">{customer.id}</span></h1>
          <p className="text-sm text-ink/70">{customer.phone} · {customer.usual_note}</p>
          <p className="mt-2 text-lg">Outstanding <span className={`num font-semibold ${due > 0 ? "text-due" : "text-paid"}`}>{due > 0 ? inr(due) : "nothing"}</span></p>
        </div>

        <section className="rounded border border-rule bg-white">
          <h2 className="border-b border-rule px-4 py-2 font-serif text-lg font-semibold">Orders</h2>
          <ul className="divide-y divide-rule text-sm">
            {orders.length === 0 && <li className="px-4 py-3 text-ink/60">No orders yet.</li>}
            {orders.map((o) => (
              <li key={o.id} className="px-4 py-3">
                <p className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{o.id} <span className="font-normal text-ink/60">{o.created_at.slice(0, 10)} · {o.status.replace(/_/g, " ")}</span></span>
                  <span className="num">{inr(o.total)} · paid {inr(o.paid)} · <span className={o.due > 0 ? "font-medium text-due" : "text-paid"}>due {inr(o.due)}</span></span>
                </p>
                <p className="mt-0.5 text-ink/75">{o.items.map((l) => `${formatQty(l.qty, l.unit)} ${l.name.toLowerCase()}`).join(", ")}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded border border-rule bg-white">
            <h2 className="border-b border-rule px-4 py-2 font-serif text-lg font-semibold">Payments</h2>
            <ul className="divide-y divide-rule text-sm">
              {payments.length === 0 && <li className="px-4 py-3 text-ink/60">No payments yet.</li>}
              {payments.map((p) => (
                <li key={p.id} className="num flex justify-between px-4 py-2">
                  <span>{p.created_at.slice(0, 10)} · {p.method}{p.order_id ? ` · ${p.order_id}` : ""}</span>
                  <span className="text-paid">{inr(p.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded border border-rule bg-white">
            <h2 className="border-b border-rule px-4 py-2 font-serif text-lg font-semibold">Promises</h2>
            <ul className="divide-y divide-rule text-sm">
              {promises.length === 0 && <li className="px-4 py-3 text-ink/60">No promises.</li>}
              {promises.map((p) => (
                <li key={p.id} className="px-4 py-2">
                  <p className="flex justify-between"><span>{p.kind === "payment" ? "Payment" : "Delivery"} by {p.due_date}</span><span className={p.status === "done" ? "text-paid" : "text-due"}>{p.status}</span></p>
                  <p className="text-ink/70">{p.note}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <aside className="space-y-4">
        <MemoryPanel customerId={customer.id} customerName={customer.name} />
        <ForgetShop phrase={`forget ${SHOP_ID}`} />
      </aside>
    </main>
  );
}
