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
  createdAt: string;
  updatedAt: string;
}

export type LicenseInput = Omit<License, 'id' | 'createdAt' | 'updatedAt'>;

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
