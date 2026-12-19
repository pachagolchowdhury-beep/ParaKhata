import { NextResponse } from "next/server";
import { z } from "zod";
import { SHOP_ID } from "@/lib/db";
import { fail } from "@/lib/http";
import { memoryEnabled, rememberOrder, rememberPayment, rememberPromise } from "@/lib/memory";
import { customerWithDue } from "@/lib/queries";
import { createOrder, getCustomer } from "@/lib/service";

const Line = z.object({
  sku: z.string(),
  name: z.string(),
  qty: z.number().positive().max(10000),
  unit: z.enum(["kg", "litre", "packet", "piece"]),
  rate: z.number().min(0).max(1_000_000),
  line: z.number(),
});
const Body = z.object({
  customerId: z.string().min(1),
  rawMessage: z.string().max(1000).default(""),
  items: z.array(Line).min(1, "Add at least one item."),
  paidNow: z.number().min(0).default(0),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deliverySlot: z.string().max(40).default(""),
  draftId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = Body.parse(await req.json());
    const customer = getCustomer(body.customerId);
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });

    const { order, payment, promiseId } = createOrder({ ...body, items: body.items });
    const who = { id: customer.id, name: customer.name };

    // The owner confirmed this order: now it is a fact worth remembering.
    const saves = [
      await rememberOrder(SHOP_ID, who, {
        id: order.id, items: order.items, total: order.total, paid: order.paid, due: order.due, deliveryDate: order.delivery_date,
      }),
    ];
    if (payment) {
      saves.push(
        await rememberPayment(SHOP_ID, who, {
          id: payment.id, orderId: order.id, amount: payment.amount, method: "cash",
          dueBefore: order.total, dueAfter: order.due, orderTotal: order.total, orderPaid: order.paid,
        }),
      );
    }
    if (promiseId) {
      saves.push(
        await rememberPromise(SHOP_ID, who, {
          id: promiseId, kind: "payment", dueDate: order.delivery_date, note: `Balance ₹${order.due} on ${order.id}.`,
        }),
      );
    }
    const failed = saves.find((s) => !s.ok);
    return NextResponse.json({
      order,
      customer: customerWithDue(customer.id),
      memory: { enabled: memoryEnabled(), saved: saves.filter((s) => s.ok).length, error: failed && !failed.ok ? failed.error : undefined },
    });
  } catch (e) {
    return fail(e);
  }
}
