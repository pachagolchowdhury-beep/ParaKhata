import { listCustomers } from "./service";

export function customerWithDue(id: string) {
  return listCustomers().find((c) => c.id === id) ?? null;
}
