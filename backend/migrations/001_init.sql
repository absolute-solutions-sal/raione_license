-- rAIone license dashboard: initial schema

CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  name                text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  role                text NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  password_hash       text NOT NULL,
  is_active           boolean NOT NULL DEFAULT true,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  last_login_at       timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- Server-side sessions. Only a SHA-256 hash of the session token is stored,
-- so a copy of this table cannot be used to hijack a live session.
CREATE TABLE sessions (
  token_hash   bytea PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  ip           inet,
  user_agent   text
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- Failed-login tracking keyed by the e-mail typed, whether or not the account
-- exists, so lockouts never reveal which e-mails are real accounts.
CREATE TABLE login_throttle (
  email        text PRIMARY KEY,
  failures     integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE licenses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  product         text NOT NULL CHECK (char_length(product) BETWEEN 1 AND 200),
  direction       text NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
  amount          numeric(12, 2) CHECK (amount IS NULL OR amount >= 0),
  currency        char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  billing_cycle   text CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual', 'one_time')),
  pricing_status  text NOT NULL DEFAULT 'confirmed' CHECK (pricing_status IN ('confirmed', 'trial', 'pending')),
  renewal_date    date,
  renewal_day     smallint CHECK (renewal_day BETWEEN 1 AND 31),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  department      text CHECK (char_length(department) <= 120),
  company         text CHECK (char_length(company) <= 120),
  contact_number  text CHECK (char_length(contact_number) <= 40),
  notes           text CHECK (char_length(notes) <= 2000),
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX licenses_direction_idx ON licenses (direction);
CREATE INDEX licenses_product_idx ON licenses (lower(product));

-- Append-only audit trail of every sign-in and change. user_id deliberately has
-- no foreign key: the trail must survive account changes untouched, and
-- user_email keeps a snapshot of who acted.
CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  user_id     uuid,
  user_email  text,
  action      text NOT NULL,
  entity      text,
  entity_id   text,
  summary     text,
  changes     jsonb,
  ip          inet
);
CREATE INDEX audit_log_at_idx ON audit_log (at DESC);

CREATE FUNCTION audit_log_is_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$;

CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();
