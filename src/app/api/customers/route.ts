import { NextResponse } from "next/server";
import { fail } from "@/lib/http";
import { memoryEnabled } from "@/lib/memory";
import { listCustomers } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ customers: listCustomers(), memoryEnabled: memoryEnabled() });
  } catch (e) {
    return fail(e);
  }
}
