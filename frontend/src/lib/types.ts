export type Role = 'admin' | 'editor' | 'viewer';
export type Direction = 'incoming' | 'outgoing';
export type BillingCycle = 'monthly' | 'quarterly' | 'annual' | 'one_time';
export type PricingStatus = 'confirmed' | 'trial' | 'pending';
export type LicenseStatus = 'active' | 'paused' | 'cancelled';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface ManagedUser extends User {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface License {
  id: string;
  name: string;
  product: string;
  productId: string;
  direction: Direction;
  amount: number | null;
  currency: string;
  billingCycle: BillingCycle | null;
  pricingStatus: PricingStatus;
  renewalDate: string | null; // YYYY-MM-DD
  renewalDay: number | null;
  status: LicenseStatus;
  department: string | null;
  company: string | null;
  contactNumber: string | null;
  notes: string | null;
  contactId: string | null;
  contact: ContactRef | null;
  lastRenewedOn: string | null; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

export type LicenseInput = Omit<License, 'id' | 'productId' | 'contact' | 'lastRenewedOn' | 'createdAt' | 'updatedAt'> & {
  productId: string | null;
};

export interface ContactRef {
  id: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
}

export interface Contact extends ContactRef {
  notes: string | null;
  licenseCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ContactInput = Pick<Contact, 'name' | 'contactPerson' | 'email' | 'phone' | 'notes'>;

export interface Product {
  id: string;
  name: string;
  notes: string | null;
  licenseCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ProductInput = Pick<Product, 'name' | 'notes'>;

export interface RenewalRecord {
  id: string;
  licenseId: string;
  renewedOn: string;
  dueDate: string | null;
  nextDueDate: string | null;
  amount: number | null;
  currency: string;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
  // present in the recent-renewals feed
  licenseName?: string;
  product?: string;
  direction?: Direction;
}

export interface ReminderSettings {
  enabled: boolean;
  to: string[];
  cc: string[];
  daysBefore: number[];
  onDueDay: boolean;
  overdueEveryDays: number;
  sendHour: number;
  timezone: string;
  directions: Direction[];
}

export interface ReminderSettingsResponse {
  settings: ReminderSettings;
  mail: { configured: boolean; from: string | null };
  lastRunDate: string | null;
}

export interface EmailLogEntry {
  id: number;
  sentAt: string;
  kind: 'digest' | 'license' | 'test';
  subject: string;
  recipients: { to: string[]; cc: string[] };
  status: 'sent' | 'failed';
  error: string | null;
  sentByEmail: string | null;
  licenseCount: number;
}

export interface AuditEntry {
  id: number;
  at: string;
  userEmail: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  summary: string | null;
  changes: unknown;
  ip: string | null;
}

export const DIRECTION_LABEL: Record<Direction, string> = {
  incoming: 'We get paid',
  outgoing: 'We pay',
};
export const CYCLE_LABEL: Record<BillingCycle, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  annual: 'Annual',
  one_time: 'One-time',
};
export const PRICING_LABEL: Record<PricingStatus, string> = {
  confirmed: 'Confirmed',
  trial: 'Trial',
  pending: 'Pending',
};
export const STATUS_LABEL: Record<LicenseStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  cancelled: 'Cancelled',
};
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};
