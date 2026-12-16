export interface Company {
  id: string;
  name: string;
  address_line1: string;
  postcode: string;
  city: string;
  country: string;
  kvk: string;
  vat_number: string;
  iban: string;
  email: string;
  phone: string;
  logo_path: string | null;
  currency: string;
  default_hourly_rate: number;
  default_vat_rate: number;
  payment_term_days: number;
  invoice_number_prefix: string;
  invoice_number_padding: number;
  invoice_footer: string;
}

export interface Client {
  id: string;
  company_id: string;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  address_line1: string;
  postcode: string;
  city: string;
  country: string;
  vat_number: string;
  hourly_rate: number | null;
  payment_term_days: number | null;
  vat_rate: number | null;
  reference: string;
  notes: string;
  archived_at: string | null;
}

export interface Project {
  id: string;
  company_id: string;
  client_id: string;
  name: string;
  hourly_rate: number | null;
  hour_budget: number | null;
  archived_at: string | null;
}

export interface TimeEntry {
  id: string;
  company_id: string;
  client_id: string;
  project_id: string | null;
  user_id: string;
  date: string; // YYYY-MM-DD
  hours: number;
  description: string;
  billable: boolean;
  invoice_id: string | null;
}

export type InvoiceStatus = 'open' | 'sent' | 'paid';
export type InvoiceKind = 'invoice' | 'credit_note';

export interface Invoice {
  id: string;
  company_id: string;
  client_id: string;
  kind: InvoiceKind;
  credits_invoice_id: string | null;
  number: string;
  issue_date: string;
  due_date: string;
  period_from: string | null;
  period_to: string | null;
  status: InvoiceStatus;
  currency: string;
  subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total: number;
  notes: string;
  pdf_path: string | null;
  sent_at: string | null;
  paid_at: string | null;
  company_snapshot: Omit<Company, 'logo_path'>;
  client_snapshot: Omit<Client, 'notes' | 'archived_at'>;
}

export interface InvoiceLine {
  id: string;
  invoice_id: string;
  position: number;
  description: string;
  quantity: number;
  unit: 'hour' | 'item';
  unit_price: number;
  amount: number;
}

export interface FreeLine {
  description: string;
  quantity: number;
  unit: 'hour' | 'item';
  unit_price: number;
}
