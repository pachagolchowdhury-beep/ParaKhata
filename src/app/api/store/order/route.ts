import { NextResponse } from "next/server";
import { z } from "zod";
import { findItem, makeLine } from "@/lib/catalog";
import { fail } from "@/lib/http";
import { createStorefrontDraft, findOrCreateCustomerByPhone } from "@/lib/service";

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{8,16}$/, "Enter a valid phone number."),
  note: z.string().max(300).default(""),
  items: z.array(z.object({ sku: z.string(), qty: z.number().positive().max(100) })).min(1, "Pick at least one item."),
});

/** Public endpoint. It only creates a draft; the owner confirms it in the console. */
export async function POST(req: Request) {
  try {
    const body = Body.parse(await req.json());
    const lines = body.items.map((i) => {
      const item = findItem(i.sku);
      if (!item) throw new Error(`Unknown item: ${i.sku}`);
      return makeLine(item, i.qty);
    });
    const customer = findOrCreateCustomerByPhone(body.name, body.phone);
    const order = createStorefrontDraft(customer.id, lines, body.note);
    return NextResponse.json({ ok: true, orderId: order.id, total: order.total });
  } catch (e) {
    return fail(e);
  }
}
