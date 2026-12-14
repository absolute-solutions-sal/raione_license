import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';
import { pool, type Queryable } from '../db.js';

export const LOGO_CID = 'logo@raione-licenses';
const LOGO = readFileSync(fileURLToPath(new URL('../../assets/email-logo.png', import.meta.url)));

export class MailNotConfiguredError extends Error {
  constructor() {
    super('E-mail is not configured on the server (SMTP settings are missing)');
  }
}

let transport: Transporter | null = null;

function getTransport(): Transporter {
  if (transport) return transport;
  const smtp = config.mail.smtp;
  if (!smtp) throw new MailNotConfiguredError();
  transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    // 465: TLS from the first byte. Other ports: STARTTLS is mandatory, never plain text.
    secure: smtp.secure,
    requireTLS: !smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    tls: { minVersion: 'TLSv1.2', servername: smtp.host, rejectUnauthorized: true },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    // Message content can never make the mailer read local files or fetch URLs.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return transport;
}

export interface OutgoingMail {
  to: string[];
  cc: string[];
  subject: string;
  html: string;
  text: string;
  /** Automatic messages are marked so auto-responders do not reply to them. */
  automated?: boolean;
}

export const mailEnabled = () => config.mail.enabled;

/** Sends one message. Throws on failure; the caller decides how to log it. */
export async function sendMail(mail: OutgoingMail): Promise<void> {
  if (!config.mail.enabled || !config.mail.from) throw new MailNotConfiguredError();

  if (config.mail.previewDir) {
    // Development: write the message to disk instead of sending it.
    await mkdir(config.mail.previewDir, { recursive: true });
    const base = path.join(config.mail.previewDir, `${Date.now()}-${mail.subject.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}`);
    const html = mail.html.replaceAll(`cid:${LOGO_CID}`, `data:image/png;base64,${LOGO.toString('base64')}`);
    await writeFile(`${base}.html`, html);
    await writeFile(`${base}.txt`, `To: ${mail.to.join(', ')}\nCc: ${mail.cc.join(', ')}\nSubject: ${mail.subject}\n\n${mail.text}`);
    return;
  }

  await getTransport().sendMail({
    from: config.mail.from,
    to: mail.to,
    cc: mail.cc.length ? mail.cc : undefined,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    attachments: [{ filename: 'raione.png', content: LOGO, contentType: 'image/png', cid: LOGO_CID }],
    headers: mail.automated ? { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' } : undefined,
  });
}

export interface EmailLogEntry {
  kind: 'digest' | 'license' | 'test';
  subject: string;
  to: string[];
  cc: string[];
  licenseIds?: string[];
  status: 'sent' | 'failed';
  error?: string | null;
  sentBy?: string | null;
  sentByEmail?: string | null;
}

export async function logEmail(e: EmailLogEntry, db: Queryable = pool): Promise<void> {
  await db.query(
    `INSERT INTO email_log (kind, subject, recipients, license_ids, status, error, sent_by, sent_by_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      e.kind,
      e.subject.slice(0, 300),
      JSON.stringify({ to: e.to, cc: e.cc }),
      e.licenseIds ?? [],
      e.status,
      e.error ? e.error.slice(0, 500) : null,
      e.sentBy ?? null,
      e.sentByEmail ?? null,
    ],
  );
}

/** A short, safe description of a send failure for admins (never includes credentials). */
export function describeMailError(err: unknown): string {
  if (err instanceof MailNotConfiguredError) return err.message;
  const e = err as { code?: string; responseCode?: number; response?: string; message?: string };
  if (e.code === 'EAUTH') return 'The mail server rejected the username or password';
  if (e.code === 'ETIMEDOUT' || e.code === 'ECONNECTION' || e.code === 'ESOCKET') return 'Could not connect to the mail server';
  if (e.responseCode) return `Mail server said: ${String(e.response ?? e.responseCode).slice(0, 200)}`;
  return String(e.message ?? 'Unknown error').slice(0, 200);
}
