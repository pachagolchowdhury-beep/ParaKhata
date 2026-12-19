import { NextResponse } from "next/server";
import { CATALOG, CATEGORIES } from "@/lib/catalog";

export async function GET() {
  return NextResponse.json({ categories: CATEGORIES, items: CATALOG.map(({ aliases: _a, ...rest }) => rest) });
}
