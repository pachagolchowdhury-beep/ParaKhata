import { NextResponse } from "next/server";
import { z } from "zod";
import { SHOP_ID } from "@/lib/db";
import { fail } from "@/lib/http";
import { memoryEnabled, rememberPayment } from "@/lib/memory";
import { customerWithDue } from "@/lib/queries";
import { getCustomer, recordPaymentFor } from "@/lib/service";

const Body = z.object({
  customerId: z.string().min(1),
  orderId: z.string().min(1),
  amount: z.number().positive().max(10_000_000),
  method: z.enum(["cash", "upi", "card", "other"]).default("cash"),
});

export async function POST(req: Request) {
  try {
    const body = Body.parse(await req.json());
    const customer = getCustomer(body.customerId);
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });

    const { payment, order, dueBefore } = recordPaymentFor(body.customerId, body.orderId, body.amount, body.method);
    const saved = await rememberPayment(SHOP_ID, { id: customer.id, name: customer.name }, {
      id: payment.id, orderId: order.id, amount: payment.amount, method: payment.method,
      dueBefore, dueAfter: order.due, orderTotal: order.total, orderPaid: order.paid,
    });
    return NextResponse.json({
      payment, order, customer: customerWithDue(customer.id),
      memory: { enabled: memoryEnabled(), saved: saved.ok ? 1 : 0, error: saved.ok ? undefined : saved.error },
    });
  } catch (e) {
    return fail(e);
  }
}
