import { CATALOG, makeLine } from "./catalog";
import { addDays, diffDays } from "./dates";
import type { CatalogItem, OrderLine } from "./types";

export interface PastOrder {
  id: string;
  created_at: string;
  items: OrderLine[];
}

export interface ParseContext {
  /** YYYY-MM-DD in the shop's timezone. */
  today: string;
  /** Hour 0-23 in the shop's timezone, used for the default delivery slot. */
  hour?: number;
  /** The customer's past orders, newest first, excluding drafts and cancelled. */
  history: PastOrder[];
}

export interface ParsedDraft {
  items: OrderLine[];
  total: number;
  /** Amount the customer said they paid, or null. */
  paid: number | null;
  deliveryDate: string;
  deliverySlot: string;
  replay: null | { kind: "time" | "week"; orderId: string; date: string; note?: string };
  /** Pieces of the message the rules could not read. */
  unmatched: string[];
  notes: string[];
}

const NUMBER_WORDS: Record<string, number> = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5, chhe: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8,
  nau: 9, nine: 9, das: 10, ten: 10, aadha: 0.5, adha: 0.5, half: 0.5, dedh: 1.5,
};

const UNIT_ALIASES: Record<string, "kg" | "g" | "litre" | "ml" | "packet" | "piece" | "dozen"> = {
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg",
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g",
  l: "litre", lt: "litre", ltr: "litre", litre: "litre", liter: "litre", litres: "litre", liters: "litre",
  ml: "ml",
  packet: "packet", packets: "packet", pkt: "packet", pkts: "packet", pack: "packet",
  piece: "piece", pieces: "piece", pc: "piece", pcs: "piece", nos: "piece",
  dozen: "dozen", doz: "dozen",
};

const SLOT_BY_WORD: Array<[RegExp, string]> = [
  [/\b(subah|subha|morning|sokal)\b/, "Morning (8–12)"],
  [/\b(dopahar|dupur|afternoon|noon)\b/, "Afternoon (12–4)"],
  [/\b(shaam|sham|evening|bikel)\b/, "Evening (5–9)"],
  [/\b(raat|rat|night|tonight|raate)\b/, "Late night (9–2)"],
];

// Longest alias first, so "mustard oil" beats "oil".
const ALIAS_INDEX: Array<{ alias: string; item: CatalogItem; re: RegExp }> = CATALOG.flatMap((item) =>
  item.aliases.map((alias) => ({
    alias,
    item,
    re: new RegExp(`(^|[^a-z])${alias.replace(/\s+/g, "\\s+")}([^a-z]|$)`),
  })),
).sort((a, b) => b.alias.length - a.alias.length);

export function matchItem(text: string): CatalogItem | null {
  const t = text.toLowerCase();
  for (const e of ALIAS_INDEX) if (e.re.test(t)) return e.item;
  return null;
}

/** Convert a spoken quantity into the catalog item's base unit. */
export function toBaseQty(qty: number, unit: string | undefined, item: CatalogItem): number {
  const u = unit ? UNIT_ALIASES[unit] : undefined;
  switch (u) {
    case "g":
      return item.unit === "kg" ? qty / 1000 : qty;
    case "ml":
      return item.unit === "litre" ? qty / 1000 : qty;
    case "dozen":
      return item.unit === "piece" ? qty * 12 : qty;
    case "kg":
      return item.unit === "kg" ? qty : qty;
    default:
      return qty;
  }
}

const UNIT_RE = Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length).join("|");
const NUM_WORD_RE = Object.keys(NUMBER_WORDS).join("|");
const QTY_RE = new RegExp(
  `(\\d+(?:\\.\\d+)?|\\b(?:${NUM_WORD_RE})\\b)\\s*(${UNIT_RE})?(?![a-z])`,
);

function parseQtyToken(tok: string): number {
  return NUMBER_WORDS[tok] ?? Number(tok);
}

function parseDelivery(text: string, ctx: ParseContext): { date: string | null; slot: string | null; rest: string } {
  let rest = text;
  let date: string | null = null;
  const dayRe =
    /\b(day after tomorrow|parso|parsu|tomorrow|kal|kaal|aaj|aj|today|tonight)\b(?:\s+(subah|subha|morning|dopahar|afternoon|shaam|sham|evening|raat|night|sokal|bikel))?(?:\s+tak)?/;
  const m = rest.match(dayRe);
  let slot: string | null = null;
  if (m) {
    const word = m[1];
    if (word === "day after tomorrow" || word === "parso" || word === "parsu") date = addDays(ctx.today, 2);
    else if (word === "tomorrow" || word === "kal" || word === "kaal") date = addDays(ctx.today, 1);
    else date = ctx.today;
    const slotWord = m[2] ?? (word === "tonight" ? "night" : "");
    if (slotWord) for (const [re, label] of SLOT_BY_WORD) if (re.test(slotWord)) slot = label;
    rest = rest.replace(m[0], " ");
  }
  return { date, slot, rest };
}

function defaultSlot(ctx: ParseContext): string {
  const h = ctx.hour ?? 12;
  if (h >= 21 || h < 2) return "Late night (9–2)";
  if (h >= 17) return "Evening (5–9)";
  return "Evening (5–9)";
}

function mergeLine(lines: OrderLine[], add: OrderLine): void {
  const existing = lines.find((l) => l.sku === add.sku);
  if (existing) {
    existing.qty = Math.round((existing.qty + add.qty) * 1000) / 1000;
    existing.line = Math.round(existing.qty * existing.rate);
  } else {
    lines.push(add);
  }
}

/** Pure, deterministic parser. Never throws. */
export function parseOrderMessage(message: string, ctx: ParseContext): ParsedDraft {
  let text = ` ${message.toLowerCase().replace(/₹/g, " rs ").replace(/\s+/g, " ")} `;
  const notes: string[] = [];
  const unmatched: string[] = [];

  // 1. Payment phrases.
  let paid: number | null = null;
  let halfPayment = false;
  let fullPayment = false;
  const halfRe = /\b(half|adha|aadha|aadhi)\s+(payment|advance|paid|pay)\b|\bpaid\s+half\b/;
  const fullRe = /\b(full|poora|pura)\s+(payment|paid|pay)\b|\bpaid\s+(in\s+)?full\b/;
  if (halfRe.test(text)) {
    halfPayment = true;
    text = text.replace(halfRe, " ");
  } else if (fullRe.test(text)) {
    fullPayment = true;
    text = text.replace(fullRe, " ");
  } else {
    const a = text.match(/\b(?:paid|advance|payment|diya|de\s+diya|pay)\s*(?:of\s*)?(?:rs\.?\s*)?(\d+(?:\.\d+)?)/);
    const b = text.match(/(?:rs\.?\s*)?(\d+(?:\.\d+)?)\s*(?:rs\.?\s*)?(?:paid|advance|diya|de\s+diya)\b/);
    const hit = a ?? b;
    if (hit) {
      paid = Number(hit[1]);
      text = text.replace(hit[0], " ");
    }
  }

  // 2. Delivery phrases.
  const del = parseDelivery(text, ctx);
  text = del.rest;
  const deliveryDate = del.date ?? ctx.today;
  const deliverySlot = del.slot ?? defaultSlot(ctx);

  // 3. Replay phrases.
  const weekRe = /\bsame\s+(?:as|like)\s+last\s+week\b|\bpichh?le\s+hafte\s+jaisa\b/;
  const timeRe = /\bsame\s+(?:as|like)\s+(?:last\s+time|before|previous|usual)\b|\bsame\s+again\b|\bpichh?li\s+baar\s+jaisa\b|\bpehle\s+jaisa\b/;
  let replay: ParsedDraft["replay"] = null;
  const items: OrderLine[] = [];

  const wantsWeek = weekRe.test(text);
  const wantsTime = !wantsWeek && timeRe.test(text);
  if (wantsWeek || wantsTime) {
    text = text.replace(weekRe, " ").replace(timeRe, " ");
    let base: PastOrder | undefined;
    let note: string | undefined;
    if (wantsWeek) {
      base = ctx.history.find((o) => {
        const age = diffDays(o.created_at.slice(0, 10), ctx.today);
        return age >= 5 && age <= 14;
      });
      if (!base && ctx.history[0]) {
        base = ctx.history[0];
        note = "No order found 5–14 days ago, so the most recent order was used.";
        notes.push(note);
      }
    } else {
      base = ctx.history[0];
    }
    if (base) {
      for (const l of base.items) {
        const cat = CATALOG.find((c) => c.sku === l.sku);
        items.push(cat ? makeLine(cat, l.qty) : { ...l });
      }
      replay = { kind: wantsWeek ? "week" : "time", orderId: base.id, date: base.created_at.slice(0, 10), note };
    } else {
      notes.push("There is no earlier order for this customer to repeat.");
    }
  }

  // 4. Item segments.
  const segments = text
    .split(/[,;\n+]|\bplus\b|\baur\b|\band\b|\bwith\b|\bsaath\b/)
    .map((s) => s.replace(/\b(please|pls|plz|bhaiya|dada|didi|bhai|send|bhej|dena|do|chahiye|chai?ye|lagbe|order|want|need|i|me|mujhe|amake|tak)\b/g, (w) => (w === "do" ? w : " ")).trim())
    .filter(Boolean);

  for (const seg of segments) {
    const cleaned = seg.replace(/\b(of|ka|ki|ke)\b/g, " ").replace(/\s+/g, " ").trim();
    if (!cleaned || /^(rs|ok|okay|thanks|thank you|hi|hello|hey|namaste|nomoshkar)$/.test(cleaned)) continue;
    const item = matchItem(cleaned);
    if (!item) {
      if (/[a-z0-9]/.test(cleaned)) unmatched.push(seg.trim());
      continue;
    }
    // Remove the alias text so its own letters do not look like a unit/number.
    const q = cleaned.match(QTY_RE);
    let qty = 1;
    if (q) {
      const n = parseQtyToken(q[1]);
      qty = toBaseQty(n, q[2], item);
      // "half kg", "aadha kilo": a bare fraction word with a unit.
    }
    mergeLine(items, makeLine(item, Math.round(qty * 1000) / 1000));
  }

  if (items.length === 0 && unmatched.length === 0 && !replay) {
    notes.push("No items found in this message.");
  }

  const total = items.reduce((s, l) => s + l.line, 0);
  if (halfPayment) paid = Math.round(total / 2);
  if (fullPayment) paid = total;
  if (paid !== null) paid = Math.min(paid, total || paid);

  return { items, total, paid, deliveryDate, deliverySlot, replay, unmatched, notes };
}
