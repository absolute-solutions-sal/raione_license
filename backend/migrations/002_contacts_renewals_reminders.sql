-- Contacts (the clients licenses are sold to), renewal history, e-mail reminders.

CREATE TABLE contacts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  contact_person text CHECK (char_length(contact_person) <= 120),
  email          text CHECK (char_length(email) <= 254),
  phone          text CHECK (char_length(phone) <= 40),
  notes          text CHECK (char_length(notes) <= 2000),
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX contacts_name_lower_key ON contacts (lower(name));

-- A contact cannot be deleted while licenses still point at it.
ALTER TABLE licenses ADD COLUMN contact_id uuid REFERENCES contacts(id) ON DELETE RESTRICT;
CREATE INDEX licenses_contact_id_idx ON licenses (contact_id);

-- Every client a license is already sold to becomes a contact, keeping the
-- phone number that was typed on the license.
INSERT INTO contacts (name, phone)
SELECT DISTINCT ON (lower(name)) name, contact_number
  FROM licenses
 WHERE direction = 'incoming'
 ORDER BY lower(name), (contact_number IS NULL), created_at;

UPDATE licenses l
   SET contact_id = c.id,
       contact_number = CASE WHEN l.contact_number = c.phone THEN NULL ELSE l.contact_number END
  FROM contacts c
 WHERE l.direction = 'incoming' AND lower(c.name) = lower(l.name);

-- Monthly licenses get a real next-due date, so a month that is not marked
-- renewed shows as overdue (until now they silently rolled forward). Each one
-- starts at the next occurrence of its renewal day: what the dashboard showed.
-- One-off data fix, dated in the company's time zone.
WITH base AS (
  SELECT id,
         COALESCE(renewal_day, EXTRACT(day FROM renewal_date)::int) AS d,
         (now() AT TIME ZONE 'Asia/Beirut')::date AS today
    FROM licenses
   WHERE billing_cycle = 'monthly'
     AND (renewal_day IS NOT NULL OR renewal_date IS NOT NULL)
     AND (renewal_date IS NULL OR renewal_date < (now() AT TIME ZONE 'Asia/Beirut')::date)
), months AS (
  SELECT id, today, d, date_trunc('month', today)::date AS m0 FROM base
), candidates AS (
  SELECT id, today,
         m0 + (LEAST(d, EXTRACT(day FROM (m0 + interval '1 month - 1 day'))::int) - 1) AS this_month,
         (m0 + interval '1 month')::date + (LEAST(d, EXTRACT(day FROM (m0 + interval '2 months - 1 day'))::int) - 1) AS next_month
    FROM months
)
UPDATE licenses l
   SET renewal_date = CASE WHEN c.this_month >= c.today THEN c.this_month ELSE c.next_month END
  FROM candidates c
 WHERE l.id = c.id;

-- Every "renewed" click, with what was paid and the new due date.
CREATE TABLE license_renewals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id    uuid NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  renewed_on    date NOT NULL,
  due_date      date,
  next_due_date date,
  amount        numeric(12, 2) CHECK (amount IS NULL OR amount >= 0),
  currency      char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  note          text CHECK (char_length(note) <= 500),
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX license_renewals_license_idx ON license_renewals (license_id, renewed_on DESC, created_at DESC);
CREATE INDEX license_renewals_created_idx ON license_renewals (created_at DESC);

-- Small key/value store for settings edited in the dashboard (e-mail reminders).
CREATE TABLE app_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One row per (license, due date, stage) already e-mailed, so every automatic
-- reminder goes out exactly once even across restarts.
CREATE TABLE reminder_marks (
  license_id uuid NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  due_date   date NOT NULL,
  stage      text NOT NULL,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (license_id, due_date, stage)
);

-- Every e-mail the dashboard sent or tried to send.
CREATE TABLE email_log (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sent_at       timestamptz NOT NULL DEFAULT now(),
  kind          text NOT NULL CHECK (kind IN ('digest', 'license', 'test')),
  subject       text NOT NULL,
  recipients    jsonb NOT NULL,
  license_ids   uuid[] NOT NULL DEFAULT '{}',
  status        text NOT NULL CHECK (status IN ('sent', 'failed')),
  error         text,
  sent_by       uuid,
  sent_by_email text
);
CREATE INDEX email_log_sent_at_idx ON email_log (sent_at DESC);
