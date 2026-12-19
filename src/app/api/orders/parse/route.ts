import { NextResponse } from "next/server";
import { z } from "zod";
import { SHOP_ID } from "@/lib/db";
import { hourIST, todayIST } from "@/lib/dates";
import { fail } from "@/lib/http";
import { readWithLlm } from "@/lib/llm";
import { recall } from "@/lib/memory";
import { parseOrderMessage } from "@/lib/parse-order";
import { customerWithDue } from "@/lib/queries";
import { getCustomer, orderHistory } from "@/lib/service";

const Body = z.object({ message: z.string().min(1).max(1000), customerId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const { message, customerId } = Body.parse(await req.json());
    const customer = getCustomer(customerId);
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });

    // Recall BEFORE drafting anything.
    const memory = await recall(SHOP_ID, { id: customer.id, name: customer.name }, message);

    const history = orderHistory(customer.id).map((o) => ({ id: o.id, created_at: o.created_at, items: o.items }));
    const draft = parseOrderMessage(message, { today: todayIST(), hour: hourIST(), history });

    let llmUsed = false;
    if (draft.unmatched.length) {
      const extra = await readWithLlm(draft.unmatched, memory.text);
      if (extra) {
        for (const l of extra) {
          const ex = draft.items.find((x) => x.sku === l.sku);
          if (ex) {
            ex.qty += l.qty;
            ex.line = Math.round(ex.qty * ex.rate);
          } else draft.items.push(l);
        }
        draft.unmatched = [];
        draft.total = draft.items.reduce((s, l) => s + l.line, 0);
        llmUsed = true;
      }
    }

    return NextResponse.json({ draft, memory, llmUsed, customer: customerWithDue(customer.id) });
  } catch (e) {
    return fail(e);
  }
}
