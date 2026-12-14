/**
 * E-mail templates. Table layout with inline styles, which is what Gmail,
 * Outlook and Apple Mail render reliably. Every value that comes from the
 * database goes through esc() before it is placed in HTML.
 */
import { config } from '../config.js';
import { formatLongDate } from '../lib/dates.js';
import { LOGO_CID } from './mailer.js';

export interface MailLicense {
  id: string;
  name: string;
  product: string;
  direction: 'incoming' | 'outgoing';
  amount: number | null;
  currency: string;
  billingCycle: 'monthly' | 'quarterly' | 'annual' | 'one_time' | null;
  notes: string | null;
  contactNumber: string | null;
  contact: { name: string; contactPerson: string | null; email: string | null; phone: string | null } | null;
}

export interface MailItem {
  license: MailLicense;
  due: string; // YYYY-MM-DD
  days: number; // negative = overdue
}

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

/* ---------- helpers ---------- */

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const escMultiline = (s: string) => esc(s).replace(/\r?\n/g, '<br>');
// Subjects are single-line headers: strip control characters outright.
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const C = {
  page: '#eef0f6',
  card: '#ffffff',
  border: '#e3e6ef',
  text: '#1d2130',
  muted: '#5f6578',
  subtle: '#8a90a2',
  header: '#0b0b19',
  brand1: '#0394fd',
  brand2: '#5572fc',
  brand3: '#9c64fc',
  incoming: '#0b7d99',
  outgoing: '#6941c6',
};
const TONES = {
  overdue: { fg: '#b42318', bg: '#fef3f2', border: '#fecdca' },
  soon: { fg: '#b54708', bg: '#fffaeb', border: '#fedf89' },
  upcoming: { fg: '#175cd3', bg: '#eff8ff', border: '#b2ddff' },
};
type Tone = keyof typeof TONES;

const toneOf = (days: number): Tone => (days < 0 ? 'overdue' : days <= 7 ? 'soon' : 'upcoming');

export function whenText(days: number): string {
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  if (days === -1) return '1 day overdue';
  if (days < 0) return `${-days} days overdue`;
  return `due in ${days} days`;
}

const CYCLE_TEXT = { monthly: 'per month', quarterly: 'per quarter', annual: 'per year', one_time: 'one-time' } as const;

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

function amountText(l: MailLicense): string {
  if (l.amount === null) return 'Amount not set';
  const m = money(l.amount, l.currency);
  return l.billingCycle ? `${m} ${CYCLE_TEXT[l.billingCycle]}` : m;
}

const directionText = (l: MailLicense) => (l.direction === 'incoming' ? 'Sold to client (client pays rAIone)' : 'Paid by rAIone');
const whoLabel = (l: MailLicense) => (l.direction === 'incoming' ? 'Client' : 'Account');

function contactLines(l: MailLicense): string[] {
  const c = l.contact;
  return [c?.contactPerson, c?.email, c?.phone ?? l.contactNumber].filter((v): v is string => !!v);
}

function actionText(l: MailLicense): string {
  return l.direction === 'incoming'
    ? 'Please invoice the client for the renewal and record the payment in the dashboard once it has been received.'
    : 'Please arrange the renewal payment and mark the license as renewed in the dashboard once it is complete.';
}

/* ---------- layout ---------- */

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;">
  <tr><td bgcolor="${C.brand2}" style="border-radius:10px;background:${C.brand2};">
    <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:12px 22px;font:600 14px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:10px;">${esc(label)} &rarr;</a>
  </td></tr></table>`;
}

function layout(o: { preheader: string; eyebrow: string; eyebrowColor: string; heading: string; body: string; footer: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(o.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
<tr><td align="center" style="padding:32px 12px 40px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
    <tr><td bgcolor="${C.header}" style="background:${C.header};border-radius:14px 14px 0 0;padding:20px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="middle"><img src="cid:${LOGO_CID}" width="144" height="53" alt="rAIone" style="display:block;border:0;outline:none;width:144px;height:53px;"></td>
        <td valign="middle" align="right" style="font:600 11px/1.4 ${FONT};letter-spacing:0.16em;text-transform:uppercase;color:#9aa3c7;">License Dashboard</td>
      </tr></table>
    </td></tr>
    <tr><td style="font-size:0;line-height:0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="34%" height="3" bgcolor="${C.brand1}" style="background:${C.brand1};height:3px;font-size:0;line-height:0;">&nbsp;</td>
        <td width="33%" height="3" bgcolor="${C.brand2}" style="background:${C.brand2};height:3px;font-size:0;line-height:0;">&nbsp;</td>
        <td width="33%" height="3" bgcolor="${C.brand3}" style="background:${C.brand3};height:3px;font-size:0;line-height:0;">&nbsp;</td>
      </tr></table>
    </td></tr>
    <tr><td bgcolor="${C.card}" style="background:${C.card};border-left:1px solid ${C.border};border-right:1px solid ${C.border};padding:34px 32px 30px;font:15px/1.6 ${FONT};color:${C.text};">
      <p style="margin:0 0 6px;font:700 11px/1.4 ${FONT};letter-spacing:0.14em;text-transform:uppercase;color:${o.eyebrowColor};">${esc(o.eyebrow)}</p>
      <h1 style="margin:0 0 22px;font:700 22px/1.3 ${FONT};color:${C.text};">${esc(o.heading)}</h1>
      ${o.body}
    </td></tr>
    <tr><td bgcolor="#f7f8fb" style="background:#f7f8fb;border:1px solid ${C.border};border-top:0;border-radius:0 0 14px 14px;padding:20px 32px;font:12px/1.6 ${FONT};color:${C.subtle};">
      ${o.footer}<br>
      rAIone &middot; <a href="https://raione.net" style="color:${C.subtle};">raione.net</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

const p = (html: string, extra = '') => `<p style="margin:0 0 16px;${extra}">${html}</p>`;

/** Label/value table. Values are HTML that the caller has already escaped. */
function detailTable(rows: [string, string | null][]): string {
  const body = rows
    .filter((r): r is [string, string] => r[1] !== null)
    .map(([label, valueHtml], i) => {
      const line = i === 0 ? '' : `border-top:1px solid ${C.border};`;
      return `<tr>
    <td valign="top" style="padding:11px 16px;${line}font:600 11px/1.9 ${FONT};color:${C.subtle};text-transform:uppercase;letter-spacing:0.07em;width:32%;">${esc(label)}</td>
    <td valign="top" style="padding:11px 16px;${line}font:15px/1.5 ${FONT};color:${C.text};">${valueHtml}</td>
  </tr>`;
    })
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.border};border-radius:10px;border-collapse:separate;background:#fcfcfe;">${body}</table>`;
}

function statusChip(days: number): string {
  const t = TONES[toneOf(days)];
  return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${t.bg};border:1px solid ${t.border};color:${t.fg};font:600 12px/1.5 ${FONT};white-space:nowrap;">${esc(whenText(days).replace(/^due /, 'Due '))}</span>`;
}

const footerAuto = `This is an automated reminder from the rAIone License Dashboard. Administrators can change who receives these messages, and when, under Settings &rsaquo; E-mail reminders.`;

/* ---------- one license ---------- */

export function renderLicenseReminder(item: MailItem, opts: { message?: string | null; senderName?: string | null }): RenderedMail {
  const { license: l, due, days } = item;
  const overdue = days < 0;
  const dueLong = formatLongDate(due);
  const subject = oneLine(
    `${overdue ? 'Overdue renewal' : days === 0 ? 'Renewal due today' : 'Renewal reminder'}: ${l.product} (${l.name}), ${overdue ? 'was due' : 'due'} ${dueLong}`,
  );

  const intro = overdue
    ? `This is a reminder that the license below was due for renewal on <strong>${esc(dueLong)}</strong> and is now <strong style="color:${TONES.overdue.fg};">${esc(whenText(days))}</strong>.`
    : days === 0
      ? `This is a reminder that the license below is <strong>due for renewal today, ${esc(dueLong)}</strong>.`
      : `This is a reminder that the license below is due for renewal on <strong>${esc(dueLong)}</strong>, ${esc(whenText(days).replace(/^due /, ''))}.`;

  const contacts = contactLines(l);
  const details = detailTable([
    ['License', `<strong>${esc(l.product)}</strong>`],
    [whoLabel(l), esc(l.name)],
    ['Type', `<span style="color:${l.direction === 'incoming' ? C.incoming : C.outgoing};font-weight:600;">${esc(directionText(l))}</span>`],
    ['Amount', esc(amountText(l))],
    ['Renewal date', `${esc(dueLong)}<br><span style="display:inline-block;margin-top:6px;">${statusChip(days)}</span>`],
    ['Contact', contacts.length ? contacts.map(esc).join('<br>') : null],
    ['Notes', l.notes ? escMultiline(l.notes) : null],
  ]);

  const note = opts.message
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;">
        <tr><td style="border-left:3px solid ${C.brand2};background:#f5f6ff;padding:14px 16px;border-radius:0 8px 8px 0;font:14px/1.6 ${FONT};color:${C.text};">
          <span style="display:block;font:600 12px/1.4 ${FONT};color:${C.muted};margin-bottom:4px;">Note${opts.senderName ? ` from ${esc(opts.senderName)}` : ''}</span>
          ${escMultiline(opts.message)}
        </td></tr></table>`
    : '';

  const body = `${p('Dear team,')}
    ${p(intro)}
    ${details}
    ${note}
    ${p(esc(actionText(l)), 'margin-top:22px;')}
    ${button(`${config.dashboardUrl}/renewals`, 'Open renewals')}
    <p style="margin:26px 0 0;color:${C.muted};">Kind regards,<br><strong style="color:${C.text};">rAIone License Dashboard</strong></p>`;

  const html = layout({
    preheader: `${l.product} for ${l.name}: ${whenText(days)} (${dueLong}).`,
    eyebrow: overdue ? 'Overdue renewal' : days === 0 ? 'Renewal due today' : 'Renewal reminder',
    eyebrowColor: TONES[toneOf(days)].fg,
    heading: `${l.product} · ${l.name}`,
    body,
    footer: opts.senderName
      ? `Sent by ${esc(opts.senderName)} from the rAIone License Dashboard.`
      : footerAuto,
  });

  const text = [
    'Dear team,',
    '',
    overdue
      ? `This is a reminder that the license below was due for renewal on ${dueLong} and is now ${whenText(days)}.`
      : `This is a reminder that the license below is ${whenText(days)} (${dueLong}).`,
    '',
    `License:      ${l.product}`,
    `${whoLabel(l).padEnd(13)} ${l.name}`,
    `Type:         ${directionText(l)}`,
    `Amount:       ${amountText(l)}`,
    `Renewal date: ${dueLong}`,
    ...(contacts.length ? [`Contact:      ${contacts.join(', ')}`] : []),
    ...(l.notes ? [`Notes:        ${l.notes}`] : []),
    ...(opts.message ? ['', `Note${opts.senderName ? ` from ${opts.senderName}` : ''}:`, opts.message] : []),
    '',
    actionText(l),
    '',
    `Open renewals: ${config.dashboardUrl}/renewals`,
    '',
    'Kind regards,',
    'rAIone License Dashboard',
  ].join('\n');

  return { subject, html, text };
}

/* ---------- daily summary ---------- */

function digestRow(item: MailItem): string {
  const { license: l, due, days } = item;
  const t = TONES[toneOf(days)];
  const d = new Date(`${due}T00:00:00Z`);
  const mon = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }).toUpperCase();
  const day = d.getUTCDate();
  const dirColor = l.direction === 'incoming' ? C.incoming : C.outgoing;
  const dirLabel = l.direction === 'incoming' ? 'Client pays us' : 'We pay';
  return `<tr><td style="padding:12px 0;border-top:1px solid ${C.border};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td width="52" valign="top" style="width:52px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:46px;border:1px solid ${t.border};background:${t.bg};border-radius:8px;"><tr><td align="center" style="padding:5px 0 6px;">
          <span style="display:block;font:700 10px/1.2 ${FONT};letter-spacing:0.08em;color:${t.fg};">${esc(mon)}</span>
          <span style="display:block;font:700 18px/1.1 ${FONT};color:${C.text};">${day}</span>
        </td></tr></table>
      </td>
      <td valign="top" style="padding-left:12px;font:14px/1.5 ${FONT};color:${C.text};">
        <strong>${esc(l.product)}</strong> &middot; ${esc(l.name)}<br>
        <span style="font-size:13px;color:${C.muted};"><span style="color:${dirColor};font-weight:600;">${dirLabel}</span> &middot; ${esc(amountText(l))}</span>
      </td>
      <td valign="top" align="right" style="padding-left:8px;font:600 13px/1.5 ${FONT};color:${t.fg};white-space:nowrap;">${esc(whenText(days).replace(/^due /, ''))}</td>
    </tr></table>
  </td></tr>`;
}

function digestSection(title: string, color: string, items: MailItem[]): string {
  if (!items.length) return '';
  return `<p style="margin:26px 0 4px;font:700 13px/1.4 ${FONT};color:${color};text-transform:uppercase;letter-spacing:0.08em;">${esc(title)} &middot; ${items.length}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items.map(digestRow).join('')}</table>`;
}

export function renderDigest(items: MailItem[], today: string): RenderedMail {
  const sorted = [...items].sort((a, b) => a.days - b.days);
  const overdue = sorted.filter((i) => i.days < 0);
  const soon = sorted.filter((i) => i.days >= 0 && i.days <= 7);
  const later = sorted.filter((i) => i.days > 7);
  const todayLong = formatLongDate(today);

  const parts = [
    overdue.length ? `${overdue.length} overdue` : '',
    soon.length ? `${soon.length} due within 7 days` : '',
    later.length ? `${later.length} coming up` : '',
  ].filter(Boolean);
  const subject = oneLine(`License renewals: ${parts.join(', ')} (${todayLong})`);

  const body = `${p('Dear team,')}
    ${p(`The following license${sorted.length === 1 ? ' requires' : 's require'} attention. ${overdue.length ? '<strong style="color:' + TONES.overdue.fg + ';">Overdue items should be handled first.</strong>' : ''}`)}
    ${digestSection('Overdue', TONES.overdue.fg, overdue)}
    ${digestSection('Due within 7 days', TONES.soon.fg, soon)}
    ${digestSection('Coming up', TONES.upcoming.fg, later)}
    ${p(`For licenses we pay for, please arrange payment and mark them as renewed. For licenses sold to clients, please issue the invoice and record the payment once received.`, 'margin-top:26px;')}
    ${button(`${config.dashboardUrl}/renewals`, 'Open renewals')}
    <p style="margin:26px 0 0;color:${C.muted};">Kind regards,<br><strong style="color:${C.text};">rAIone License Dashboard</strong></p>`;

  const html = layout({
    preheader: `${parts.join(' · ')}.`,
    eyebrow: 'Renewal summary',
    eyebrowColor: overdue.length ? TONES.overdue.fg : C.brand2,
    heading: `License renewals · ${todayLong}`,
    body,
    footer: footerAuto,
  });

  const line = (i: MailItem) =>
    `- ${i.license.product} (${i.license.name}): ${whenText(i.days)}, ${formatLongDate(i.due)}. ${i.license.direction === 'incoming' ? 'Client pays us' : 'We pay'}, ${amountText(i.license)}`;
  const section = (title: string, list: MailItem[]) => (list.length ? [`${title.toUpperCase()} (${list.length})`, ...list.map(line), ''] : []);
  const text = [
    'Dear team,',
    '',
    'The following licenses require attention.',
    '',
    ...section('Overdue', overdue),
    ...section('Due within 7 days', soon),
    ...section('Coming up', later),
    'For licenses we pay for, please arrange payment and mark them as renewed. For licenses sold to clients, please issue the invoice and record the payment once received.',
    '',
    `Open renewals: ${config.dashboardUrl}/renewals`,
    '',
    'Kind regards,',
    'rAIone License Dashboard',
  ].join('\n');

  return { subject, html, text };
}

/* ---------- test message ---------- */

export function renderTestEmail(o: { to: string[]; cc: string[]; senderName: string; schedule: string }): RenderedMail {
  const subject = 'Test message: rAIone license reminders are set up';
  const list = (xs: string[]) => (xs.length ? xs.map(esc).join(', ') : '<span style="color:#8a90a2;">none</span>');
  const body = `${p('Dear team,')}
    ${p('This is a test message confirming that e-mail reminders from the rAIone License Dashboard are configured correctly. No action is required.')}
    ${detailTable([
      ['To', list(o.to)],
      ['Cc', list(o.cc)],
      ['Schedule', esc(o.schedule)],
    ])}
    ${button(`${config.dashboardUrl}/settings`, 'Open settings')}
    <p style="margin:26px 0 0;color:${C.muted};">Kind regards,<br><strong style="color:${C.text};">rAIone License Dashboard</strong></p>`;
  const html = layout({
    preheader: 'E-mail reminders are configured correctly.',
    eyebrow: 'Test message',
    eyebrowColor: C.brand2,
    heading: 'Reminders are set up',
    body,
    footer: `Sent by ${esc(o.senderName)} from the rAIone License Dashboard.`,
  });
  const text = [
    'Dear team,',
    '',
    'This is a test message confirming that e-mail reminders from the rAIone License Dashboard are configured correctly. No action is required.',
    '',
    `To:       ${o.to.join(', ')}`,
    `Cc:       ${o.cc.join(', ') || 'none'}`,
    `Schedule: ${o.schedule}`,
    '',
    'Kind regards,',
    'rAIone License Dashboard',
  ].join('\n');
  return { subject, html, text };
}
