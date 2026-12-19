import { NextResponse } from "next/server";
import { SHOP_ID, resetDemo, seedOrders } from "@/lib/db";
import { fail } from "@/lib/http";
import { memoryEnabled, rememberOrder } from "@/lib/memory";
import { getCustomer } from "@/lib/service";

export async function POST() {
  try {
    resetDemo();
    // Save the seeded orders to memory too. They carry fixed ids, so doing this
    // again updates the same notes rather than piling up duplicates.
    let error: string | undefined;
    for (const o of seedOrders()) {
      const c = getCustomer(o.customerId);
      if (!c) continue;
      const r = await rememberOrder(SHOP_ID, { id: c.id, name: c.name }, {
        id: o.id, items: o.items, total: o.total, paid: o.paid, due: o.due, deliveryDate: o.deliveryDate, date: o.createdAt.slice(0, 10),
      });
      if (!r.ok) error = r.error;
    }
    return NextResponse.json({ ok: true, memory: { enabled: memoryEnabled(), error } });
  } catch (e) {
    return fail(e);
  }
}
