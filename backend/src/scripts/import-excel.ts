/**
 * Imports licenses from an Excel sheet (first worksheet, header row first).
 * Rows that already exist (same name + license + payment direction) are skipped,
 * so the import can be re-run safely after adding rows to the sheet.
 *
 *   npm run import:excel -- /path/to/Licenses.xlsx --dry-run   (preview only)
 *   npm run import:excel -- /path/to/Licenses.xlsx
 */
import path from 'node:path';
import { pool, withTransaction } from '../db.js';
import { writeAudit } from '../lib/audit.js';
import { nextOccurrence, todayIn } from '../lib/dates.js';
import { findOrCreateProduct } from '../lib/products.js';
import { getReminderSettings } from '../reminders/settings.js';
import { LicenseInput } from '../lib/schemas.js';
import { excelSerialToIso, readFirstWorksheet, type Cell } from '../lib/xlsx.js';

const HEADERS: Record<string, string[]> = {
  name: ['name', 'holder', 'client', 'employee'],
  product: ['license', 'licence', 'product'],
  amount: ['amount', 'price', 'cost'],
  currency: ['currency symbol', 'currency'],
  billingCycle: ['billing cycle', 'cycle'],
  pricingStatus: ['pricing status'],
  renewalDate: ['renewal date'],
  renewalDay: ['renewal day'],
  department: ['department'],
  company: ['company'],
  contactNumber: ['contact number', 'contact', 'phone'],
  notes: ['notes', 'note'],
  direction: ['payment direction', 'direction'],
};

const CURRENCY_SYMBOLS: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', 'L.L': 'LBP', 'ل.ل': 'LBP', LL: 'LBP' };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const str = (v: Cell | undefined): string => (v === null || v === undefined ? '' : String(v).trim());
const pad = (n: number) => String(n).padStart(2, '0');

function parseCurrency(v: Cell | undefined): string {
  const s = str(v);
  if (!s) return 'USD';
  if (/^[A-Za-z]{3}$/.test(s)) return s.toUpperCase();
  return CURRENCY_SYMBOLS[s] ?? 'USD';
}

function parseCycle(v: Cell | undefined): LicenseInput['billingCycle'] {
  const s = str(v).toLowerCase().replace(/[\s_-]+/g, '');
  if (['monthly', 'month', 'mo'].includes(s)) return 'monthly';
  if (['quarterly', 'quarter'].includes(s)) return 'quarterly';
  if (['annual', 'annually', 'yearly', 'year'].includes(s)) return 'annual';
  if (['onetime', 'once', 'lifetime'].includes(s)) return 'one_time';
  return null;
}

function parsePricing(v: Cell | undefined, amount: number | null): LicenseInput['pricingStatus'] {
  const s = str(v).toLowerCase();
  if (s.includes('trial')) return 'trial';
  if (s.includes('pending') || s.includes('confirm')) return 'pending';
  if (s.includes('provided') || s.includes('confirmed') || s.includes('paid')) return 'confirmed';
  return amount === null ? 'pending' : 'confirmed';
}

function parseDirection(v: Cell | undefined): 'incoming' | 'outgoing' | null {
  const s = str(v).toLowerCase();
  if (/get paid|incoming|revenue|income|sale|sell|client/.test(s)) return 'incoming';
  if (/we pay|outgoing|expense|cost|purchase/.test(s)) return 'outgoing';
  return null;
}

function parseAmount(v: Cell | undefined): number | null {
  if (typeof v === 'number') return v;
  const s = str(v).replace(/[^\d.\-]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseDate(v: Cell | undefined, date1904: boolean): { iso: string | null; unparsed?: string } {
  if (typeof v === 'number') return { iso: excelSerialToIso(v, date1904) };
  const s = str(v);
  if (!s) return { iso: null };
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return { iso: `${m[1]}-${m[2]}-${m[3]}` };
  // "december 4 2026", "Dec 4, 2026", "4 December 2026", "4-Dec-26"
  m = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(s);
  const m2 = /^(\d{1,2})[\s-]+([a-z]+)\.?[\s-]+(\d{2,4})$/i.exec(s);
  let day: number | undefined, month: number | undefined, year: number | undefined;
  if (m) [day, month, year] = [Number(m[2]), MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()), Number(m[3])];
  else if (m2) [day, month, year] = [Number(m2[1]), MONTHS.indexOf(m2[2]!.slice(0, 3).toLowerCase()), Number(m2[3])];
  if (day !== undefined && month !== undefined && month >= 0 && year !== undefined) {
    if (year < 100) year += 2000;
    const d = new Date(Date.UTC(year, month, day));
    if (d.getUTCDate() === day) return { iso: `${year}-${pad(month + 1)}-${pad(day)}` };
  }
  return { iso: null, unparsed: s };
}

function parseDay(v: Cell | undefined): number | null {
  const n = typeof v === 'number' ? v : Number(str(v));
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

const argv = process.argv.slice(2);
const filePath = argv.find((a) => !a.startsWith('--'));
const dryRun = argv.includes('--dry-run');

try {
  if (!filePath) throw new Error('Usage: npm run import:excel -- <path/to/file.xlsx> [--dry-run]');
  const sheet = await readFirstWorksheet(filePath);
  const [header, ...body] = sheet.rows;
  if (!header) throw new Error('The first worksheet is empty');

  const normalized = header.map((h) => str(h).toLowerCase());
  const col: Record<string, number> = {};
  for (const [field, names] of Object.entries(HEADERS)) {
    const idx = normalized.findIndex((h) => names.includes(h));
    if (idx >= 0) col[field] = idx;
  }
  for (const required of ['name', 'product', 'direction']) {
    if (col[required] === undefined) throw new Error(`Missing required column for "${required}" (expected one of: ${HEADERS[required]!.join(', ')})`);
  }

  const get = (row: Cell[], field: string) => (col[field] === undefined ? null : (row[col[field]!] ?? null));
  const valid: LicenseInput[] = [];
  const problems: string[] = [];

  body.forEach((row, i) => {
    const line = i + 2;
    if (row.every((c) => str(c) === '')) return;
    const direction = parseDirection(get(row, 'direction'));
    if (!direction) {
      problems.push(`Row ${line}: unknown payment direction "${str(get(row, 'direction'))}" (skipped)`);
      return;
    }
    const amount = parseAmount(get(row, 'amount'));
    const date = parseDate(get(row, 'renewalDate'), sheet.date1904);
    let notes = str(get(row, 'notes')) || null;
    if (date.unparsed) {
      notes = [notes, `Original renewal date: ${date.unparsed}`].filter(Boolean).join('; ');
      problems.push(`Row ${line}: could not read renewal date "${date.unparsed}" (kept in notes)`);
    }
    const result = LicenseInput.safeParse({
      name: str(get(row, 'name')),
      product: str(get(row, 'product')),
      direction,
      amount,
      currency: parseCurrency(get(row, 'currency')),
      billingCycle: parseCycle(get(row, 'billingCycle')),
      pricingStatus: parsePricing(get(row, 'pricingStatus'), amount),
      renewalDate: date.iso,
      renewalDay: parseDay(get(row, 'renewalDay')),
      status: 'active',
      department: str(get(row, 'department')) || null,
      company: str(get(row, 'company')) || null,
      contactNumber: str(get(row, 'contactNumber')) || null,
      notes,
    });
    if (!result.success) {
      const why = result.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; ');
      problems.push(`Row ${line}: ${why} (skipped)`);
      return;
    }
    valid.push(result.data);
  });

  const outcome = await withTransaction(async (db) => {
    let inserted = 0;
    let skipped = 0;
    let newProducts = 0;
    const today = todayIn((await getReminderSettings(db)).timezone);
    for (const lic of valid) {
      const exists = await db.query(
        'SELECT 1 FROM licenses WHERE lower(name) = lower($1) AND lower(product) = lower($2) AND direction = $3',
        [lic.name, lic.product, lic.direction],
      );
      if (exists.rowCount) {
        skipped++;
        continue;
      }
      // The license is linked to its product in the product list (added if new).
      const product = await findOrCreateProduct(db, lic.product!, null);
      if (product.created) newProducts++;
      // A client we sell to becomes (or is matched to) a contact carrying the phone number.
      let contactId: string | null = null;
      let contactNumber = lic.contactNumber;
      if (lic.direction === 'incoming') {
        const c = await db.query<{ id: string; phone: string | null }>(
          `INSERT INTO contacts (name, phone) VALUES ($1, $2)
           ON CONFLICT ((lower(name))) DO UPDATE SET phone = COALESCE(contacts.phone, EXCLUDED.phone)
           RETURNING id, phone`,
          [lic.name, lic.contactNumber],
        );
        contactId = c.rows[0]!.id;
        if (contactNumber === c.rows[0]!.phone) contactNumber = null;
      }
      // Monthly licenses track a real next due date (see migration 002).
      const renewalDate =
        lic.renewalDate ?? (lic.billingCycle === 'monthly' && lic.renewalDay ? nextOccurrence(lic.renewalDay, today) : null);
      await db.query(
        `INSERT INTO licenses (name, product, direction, amount, currency, billing_cycle, pricing_status,
                               renewal_date, renewal_day, status, department, company, contact_number, notes, contact_id,
                               product_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          lic.name, product.name, lic.direction, lic.amount, lic.currency, lic.billingCycle, lic.pricingStatus,
          renewalDate, lic.renewalDay, lic.status, lic.department, lic.company, contactNumber, lic.notes, contactId,
          product.id,
        ],
      );
      inserted++;
    }
    if (dryRun) throw Object.assign(new Error('dry-run'), { outcome: { inserted, skipped, newProducts } });
    if (inserted > 0) {
      await writeAudit(
        {
          action: 'license.imported',
          entity: 'license',
          summary: `Imported ${inserted} license(s) from ${path.basename(filePath)}${newProducts ? `, adding ${newProducts} product(s)` : ''}`,
        },
        db,
      );
    }
    return { inserted, skipped, newProducts };
  }).catch((err) => {
    if (err?.message === 'dry-run') return err.outcome as { inserted: number; skipped: number; newProducts: number };
    throw err;
  });

  console.log(`Sheet "${sheet.name}": ${valid.length} valid row(s).`);
  for (const p of problems) console.log(`  ! ${p}`);
  console.log(
    dryRun
      ? `Dry run: would import ${outcome.inserted} (adding ${outcome.newProducts} new product(s)), skip ${outcome.skipped} already present. Nothing was saved.`
      : `Imported ${outcome.inserted} (added ${outcome.newProducts} new product(s)), skipped ${outcome.skipped} already present.`,
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
