import type { CatalogItem, OrderLine } from "./types";

/**
 * Demo catalog. Rates are tuned so the scripted basket
 * (2 kg atta + 1 L mustard oil + 500 g sugar) totals exactly ₹900.
 * The owner can edit any rate in the order draft.
 */
export const CATALOG: CatalogItem[] = [
  // Groceries
  { sku: "atta", name: "Atta", category: "Groceries", unit: "kg", rate: 170, aliases: ["atta", "aata", "wheat flour", "chakki atta"] },
  { sku: "rice", name: "Rice", category: "Groceries", unit: "kg", rate: 62, aliases: ["rice", "chal", "chawal", "chaal"] },
  { sku: "dal", name: "Toor dal", category: "Groceries", unit: "kg", rate: 150, aliases: ["toor dal", "arhar dal", "dal", "daal"] },
  { sku: "mustard-oil", name: "Mustard oil", category: "Groceries", unit: "litre", rate: 520, aliases: ["mustard oil", "sarso tel", "sorsher tel", "sarson ka tel", "tel", "oil"] },
  { sku: "soyabean-oil", name: "Soyabean oil", category: "Groceries", unit: "litre", rate: 160, aliases: ["soyabean oil", "soybean oil", "soyabean", "soybean"] },
  { sku: "milk", name: "Milk", category: "Groceries", unit: "litre", rate: 56, aliases: ["milk", "doodh", "dudh"] },
  { sku: "egg", name: "Eggs", category: "Groceries", unit: "piece", rate: 8, aliases: ["eggs", "egg", "dim", "anda", "ande"] },
  { sku: "sugar", name: "Sugar", category: "Groceries", unit: "kg", rate: 80, aliases: ["sugar", "cheeni", "chini", "chinni"] },
  { sku: "chai", name: "Chai patti", category: "Groceries", unit: "packet", rate: 130, aliases: ["chai patti", "chai", "tea"] },
  { sku: "salt", name: "Salt", category: "Groceries", unit: "kg", rate: 28, aliases: ["salt", "namak", "nun"] },
  { sku: "haldi", name: "Haldi powder", category: "Groceries", unit: "packet", rate: 45, aliases: ["haldi", "turmeric", "holud"] },
  { sku: "noodles", name: "Instant noodles", category: "Groceries", unit: "packet", rate: 14, aliases: ["noodles", "maggi"] },
  // Household
  { sku: "sabun", name: "Bath soap", category: "Household", unit: "piece", rate: 38, aliases: ["bath soap", "sabun", "soap"] },
  { sku: "surf", name: "Detergent powder", category: "Household", unit: "packet", rate: 120, aliases: ["detergent powder", "detergent", "surf"] },
  { sku: "toothpaste", name: "Toothpaste", category: "Household", unit: "piece", rate: 95, aliases: ["toothpaste", "paste", "colgate"] },
  { sku: "phenyl", name: "Phenyl", category: "Household", unit: "piece", rate: 95, aliases: ["phenyl", "floor cleaner"] },
  { sku: "tissue", name: "Tissue roll", category: "Household", unit: "packet", rate: 40, aliases: ["tissue", "tissue roll", "tissues"] },
  { sku: "dishbar", name: "Dishwash bar", category: "Household", unit: "piece", rate: 20, aliases: ["dishwash bar", "vim", "dishwash"] },
  { sku: "agarbatti", name: "Agarbatti", category: "Household", unit: "packet", rate: 25, aliases: ["agarbatti", "incense", "dhoop"] },
  // Stationery
  { sku: "notebook", name: "Notebook", category: "Stationery", unit: "piece", rate: 45, aliases: ["notebook", "copy", "exercise book"] },
  { sku: "khata", name: "Khata (ledger book)", category: "Stationery", unit: "piece", rate: 60, aliases: ["khata", "ledger book", "ledger"] },
  { sku: "pen", name: "Pen", category: "Stationery", unit: "piece", rate: 10, aliases: ["pen", "ball pen", "kalam"] },
  { sku: "pencil", name: "Pencil", category: "Stationery", unit: "piece", rate: 5, aliases: ["pencil"] },
  { sku: "geometry", name: "Geometry box", category: "Stationery", unit: "piece", rate: 120, aliases: ["geometry box", "geometry", "compass box"] },
  { sku: "eraser", name: "Eraser", category: "Stationery", unit: "piece", rate: 5, aliases: ["eraser", "rubber"] },
  { sku: "gum", name: "Gum bottle", category: "Stationery", unit: "piece", rate: 25, aliases: ["gum", "glue", "gum bottle"] },
  { sku: "chartpaper", name: "Chart paper", category: "Stationery", unit: "piece", rate: 12, aliases: ["chart paper", "chart"] },
  // Allat
  { sku: "matchbox", name: "Matchbox", category: "Allat", unit: "piece", rate: 3, aliases: ["matchbox", "match box", "maachis", "machis", "diasalai"] },
  { sku: "candle", name: "Candle", category: "Allat", unit: "packet", rate: 30, aliases: ["candle", "candles", "mombati", "mom"] },
  { sku: "coil", name: "Mosquito coil", category: "Allat", unit: "packet", rate: 55, aliases: ["mosquito coil", "coil", "macchar coil"] },
  { sku: "battery", name: "AA batteries", category: "Allat", unit: "packet", rate: 40, aliases: ["battery", "batteries", "cell"] },
  { sku: "torch", name: "Torch", category: "Allat", unit: "piece", rate: 180, aliases: ["torch", "flashlight"] },
  { sku: "rubberband", name: "Rubber bands", category: "Allat", unit: "packet", rate: 20, aliases: ["rubber band", "rubber bands"] },
  { sku: "lighter", name: "Lighter", category: "Allat", unit: "piece", rate: 20, aliases: ["lighter"] },
  { sku: "rope", name: "Plastic rope", category: "Allat", unit: "piece", rate: 30, aliases: ["rope", "plastic rope", "doree"] },
  { sku: "pins", name: "Safety pins", category: "Allat", unit: "packet", rate: 15, aliases: ["safety pin", "safety pins", "pins"] },
  { sku: "bulb", name: "LED bulb 9W", category: "Allat", unit: "piece", rate: 90, aliases: ["led bulb", "bulb"] },
];

export const CATEGORIES = ["Groceries", "Household", "Stationery", "Allat"] as const;

export function findItem(sku: string): CatalogItem | undefined {
  return CATALOG.find((c) => c.sku === sku);
}

export function makeLine(item: CatalogItem, qty: number, rate = item.rate): OrderLine {
  return {
    sku: item.sku,
    name: item.name,
    qty,
    unit: item.unit,
    rate,
    line: Math.round(qty * rate),
  };
}

/** "2kg", "500g", "1L", "250ml", "6 pc", "2 pkt" */
export function formatQty(qty: number, unit: string): string {
  const n = (x: number) => String(Math.round(x * 1000) / 1000);
  if (unit === "kg") return qty < 1 ? `${n(qty * 1000)}g` : `${n(qty)}kg`;
  if (unit === "litre") return qty < 1 ? `${n(qty * 1000)}ml` : `${n(qty)}L`;
  if (unit === "packet") return `${n(qty)} pkt`;
  return `${n(qty)} pc`;
}

/** "2kg atta, 1L mustard oil, 500g sugar" */
export function describeLines(lines: OrderLine[]): string {
  return lines.map((l) => `${formatQty(l.qty, l.unit)} ${l.name.toLowerCase()}`).join(", ");
}
