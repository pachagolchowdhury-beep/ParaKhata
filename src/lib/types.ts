export type Category = "Groceries" | "Household" | "Stationery" | "Allat";
export type BaseUnit = "kg" | "litre" | "packet" | "piece";
export type Status = "draft" | "confirmed" | "out_for_delivery" | "delivered" | "cancelled";

export interface CatalogItem {
  sku: string;
  name: string;
  category: Category;
  unit: BaseUnit;
  rate: number;
  aliases: string[];
}

export interface OrderLine {
  sku: string;
  name: string;
  qty: number;
  unit: BaseUnit;
  rate: number;
  line: number;
}

export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phone: string;
  language: string;
  usual_note: string;
  created_at: string;
}

export interface OrderRow {
  id: string;
  shop_id: string;
  customer_id: string;
  raw_message: string;
  items: OrderLine[];
  total: number;
  paid: number;
  due: number;
  status: Status;
  delivery_date: string;
  delivery_slot: string;
  created_at: string;
}

export interface MemoryResult {
  ok: boolean;
  /** Text to put inside <memory> tags. Never empty. */
  text: string;
  /** Lines about this customer that were recalled. */
  lines: string[];
  /** Present when memory could not be reached; the ledger still works. */
  error?: string;
}
