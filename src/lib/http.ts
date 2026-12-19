import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function fail(e: unknown, fallback = "Something went wrong.") {
  if (e instanceof ZodError) {
    return NextResponse.json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, { status: 400 });
  }
  const message = e instanceof Error ? e.message : fallback;
  console.error("[api]", message);
  return NextResponse.json({ error: message }, { status: 400 });
}
