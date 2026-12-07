import type { Migration } from "@thalifit/shared";

export const AUTH_SCHEMA = "auth";

export const migrations: Migration[] = [
  {
    id: "001_init",
    sql: `
      CREATE TABLE auth.users (
        id uuid PRIMARY KEY,
        email text UNIQUE,
        email_verified_at timestamptz,
        phone text UNIQUE,
        phone_verified_at timestamptz,
        password_hash text,
        google_sub text UNIQUE,
        name text NOT NULL DEFAULT '',
        locale text NOT NULL DEFAULT 'en',
        status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        failed_login_count int NOT NULL DEFAULT 0,
        locked_until timestamptz,
        terms_version text,
        terms_accepted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        last_login_at timestamptz,
        CONSTRAINT users_identity CHECK (email IS NOT NULL OR phone IS NOT NULL),
        CONSTRAINT users_email_lower CHECK (email IS NULL OR email = lower(email))
      );

      CREATE TABLE auth.sessions (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        refresh_hash text NOT NULL,
        previous_hash text,
        rotated_at timestamptz,
        user_agent text,
        ip text,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        revoke_reason text
      );
      CREATE INDEX sessions_user_idx ON auth.sessions(user_id) WHERE revoked_at IS NULL;

      CREATE TABLE auth.verification_tokens (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        purpose text NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
        token_hash text NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        used_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE auth.otp_codes (
        id uuid PRIMARY KEY,
        phone text NOT NULL,
        code_hash text NOT NULL,
        attempts int NOT NULL DEFAULT 0,
        expires_at timestamptz NOT NULL,
        consumed_at timestamptz,
        ip text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX otp_phone_idx ON auth.otp_codes(phone, created_at DESC);

      CREATE TABLE auth.profiles (
        user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
        sex text NOT NULL,
        date_of_birth date NOT NULL,
        height_cm numeric(5,1) NOT NULL,
        weight_kg numeric(5,1) NOT NULL,
        target_weight_kg numeric(5,1),
        activity text NOT NULL,
        goal text NOT NULL,
        pace text NOT NULL,
        preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
        target_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
        timezone text NOT NULL DEFAULT 'Asia/Kolkata',
        health_consent_at timestamptz,
        onboarded_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE auth.audit_log (
        id bigserial PRIMARY KEY,
        user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
        event text NOT NULL,
        ip text,
        user_agent text,
        meta jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_user_idx ON auth.audit_log(user_id, created_at DESC);
    `,
  },
];
