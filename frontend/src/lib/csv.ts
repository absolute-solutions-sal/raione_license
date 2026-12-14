import { CYCLE_LABEL, DIRECTION_LABEL, PRICING_LABEL, STATUS_LABEL, type License } from './types';
import { contactDetails, monthlyValue, nextRenewal, toIsoDate } from './licenses';

/**
 * Neutralises spreadsheet formula injection: a cell starting with = + - @ (or a
 * tab/CR) would be executed as a formula by Excel. Prefixing ' makes it text.
 */
function cell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function licensesToCsv(list: License[]): string {
  const header = [
    'Name', 'License', 'Payment direction', 'Amount', 'Currency', 'Billing cycle', 'Monthly equivalent',
    'Pricing status', 'Status', 'Renewal date', 'Renewal day', 'Next renewal', 'Last renewed', 'Department', 'Company',
    'Contact person', 'Contact e-mail', 'Contact number', 'Notes',
  ];
  const rows = list.map((l) => {
    const next = nextRenewal(l);
    const c = contactDetails(l);
    return [
      l.name,
      l.product,
      DIRECTION_LABEL[l.direction],
      l.amount ?? '',
      l.currency,
      l.billingCycle ? CYCLE_LABEL[l.billingCycle] : '',
      l.amount !== null && l.billingCycle ? monthlyValue(l).toFixed(2) : '',
      PRICING_LABEL[l.pricingStatus],
      STATUS_LABEL[l.status],
      l.renewalDate ?? '',
      l.renewalDay ?? '',
      next ? toIsoDate(next.date) : '',
      l.lastRenewedOn ?? '',
      l.department,
      l.company,
      c.person,
      c.email,
      c.phone,
      l.notes,
    ];
  });
  // BOM so Excel opens UTF-8 correctly
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
