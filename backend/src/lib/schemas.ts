import { z } from 'zod';

/**
 * Every request body and route parameter is parsed through one of these
 * schemas. `.strict()` rejects unknown keys, so clients cannot sneak extra
 * columns (e.g. createdBy, role) into an insert or update.
 */

// Optional free text: trims, turns '' into null, caps the length.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Not a real date')
  .refine((v) => v >= '2000-01-01' && v <= '2100-12-31', 'Date out of range');

export const UuidParam = z.object({ id: z.uuid() });

export const Directions = ['incoming', 'outgoing'] as const;
export const BillingCycles = ['monthly', 'quarterly', 'annual', 'one_time'] as const;
export const PricingStatuses = ['confirmed', 'trial', 'pending'] as const;
export const LicenseStatuses = ['active', 'paused', 'cancelled'] as const;
export const Roles = ['admin', 'editor', 'viewer'] as const;

export const LicenseInput = z
  .object({
    name: z.string().trim().min(1, 'Required').max(200),
    product: z.string().trim().min(1, 'Required').max(200),
    direction: z.enum(Directions),
    amount: z
      .number()
      .finite()
      .min(0)
      .max(9_999_999_999.99)
      .transform((v) => Math.round(v * 100) / 100)
      .nullable(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code')
      .default('USD'),
    billingCycle: z.enum(BillingCycles).nullable(),
    pricingStatus: z.enum(PricingStatuses),
    renewalDate: isoDate.nullable(),
    renewalDay: z.number().int().min(1).max(31).nullable(),
    status: z.enum(LicenseStatuses).default('active'),
    department: optionalText(120),
    company: optionalText(120),
    contactNumber: optionalText(40).refine(
      (v) => v === null || /^[0-9+()\-./\s]+$/.test(v),
      'Only digits, spaces and + ( ) - . / are allowed',
    ),
    notes: optionalText(2000),
  })
  .strict();
export type LicenseInput = z.infer<typeof LicenseInput>;

// Password rules: long enough to resist guessing; the upper cap stops
// multi-megabyte "passwords" being fed to the (deliberately slow) hasher.
export const Password = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(128, 'Use at most 128 characters');

export const Email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid e-mail'));

export const LoginInput = z
  .object({
    email: z.string().trim().toLowerCase().min(1).max(254),
    password: z.string().min(1).max(256),
  })
  .strict();

export const ChangePasswordInput = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: Password,
  })
  .strict();

export const CreateUserInput = z
  .object({
    email: Email,
    name: z.string().trim().min(1).max(120),
    role: z.enum(Roles),
    password: Password,
  })
  .strict();

export const UpdateUserInput = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    role: z.enum(Roles).optional(),
    isActive: z.boolean().optional(),
    password: Password.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const AuditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  before: z.coerce.number().int().positive().optional(),
});
