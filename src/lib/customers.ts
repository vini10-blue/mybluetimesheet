import { safeGetItem, safeSetItem } from './safeStorage';

/** Clients hours can be booked against. The name is what lands in Excel. */
export const CUSTOMERS: readonly string[] = ['Vattenfall'];

const LAST_CUSTOMER_KEY = 'timesheet:last-customer';

export function lastCustomer(): string {
  const stored = safeGetItem(LAST_CUSTOMER_KEY);
  return stored && CUSTOMERS.includes(stored) ? stored : CUSTOMERS[0];
}

export function rememberCustomer(name: string): void {
  safeSetItem(LAST_CUSTOMER_KEY, name);
}
