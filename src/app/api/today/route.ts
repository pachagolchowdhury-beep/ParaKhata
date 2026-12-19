import { NextResponse } from "next/server";
import { fail } from "@/lib/http";
import { pendingDrafts, todayLists } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ ...todayLists(), storefront: pendingDrafts() });
  } catch (e) {
    return fail(e);
  }
}
