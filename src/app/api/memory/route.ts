import { NextResponse } from "next/server";
import { SHOP_ID } from "@/lib/db";
import { fail } from "@/lib/http";
import { contextFor } from "@/lib/memory";
import { getCustomer } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const customerId = new URL(req.url).searchParams.get("customerId");
    if (!customerId) return NextResponse.json({ error: "customerId is required." }, { status: 400 });
    const customer = getCustomer(customerId);
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    return NextResponse.json(await contextFor(SHOP_ID, { id: customer.id, name: customer.name }));
  } catch (e) {
    return fail(e);
  }
}
