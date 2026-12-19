import Link from "next/link";
import { inr } from "@/lib/dates";
import { listCustomers } from "@/lib/service";

export const dynamic = "force-dynamic";

export default function KhataList() {
  const customers = listCustomers();
  const totalDue = customers.reduce((s, c) => s + c.due, 0);
  return (
    <main className="mx-auto max-w-3xl p-4">
      <h1 className="font-serif text-2xl font-semibold">Customer khata</h1>
      <p className="mt-1 text-sm">
        Total outstanding <span className="num font-semibold text-due">{inr(totalDue)}</span> across {customers.length} customers.
      </p>
      <ul className="mt-4 divide-y divide-rule rounded border border-rule bg-white">
        {customers.map((c) => (
          <li key={c.id}>
            <Link href={`/khata/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-paper">
              <span>
                <span className="font-medium">{c.name}</span> <span className="text-sm text-ink/60">{c.id} · {c.phone}</span>
                <span className="block text-sm text-ink/70">{c.usual_note}</span>
              </span>
              <span className={`num text-right font-semibold ${c.due > 0 ? "text-due" : "text-paid"}`}>{c.due > 0 ? inr(c.due) : "Settled"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
