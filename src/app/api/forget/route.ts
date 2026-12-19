import { NextResponse } from "next/server";
import { z } from "zod";
import { SHOP_ID } from "@/lib/db";
import { fail } from "@/lib/http";
import { forgetShop } from "@/lib/memory";

const Body = z.object({ confirmation: z.string() });
const FORGET_PHRASE = `forget ${SHOP_ID}`;

export async function POST(req: Request) {
  try {
    const { confirmation } = Body.parse(await req.json());
    if (confirmation.trim() !== FORGET_PHRASE) {
      return NextResponse.json({ error: `Type "${FORGET_PHRASE}" exactly to confirm.` }, { status: 400 });
    }
    const r = await forgetShop(SHOP_ID);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
