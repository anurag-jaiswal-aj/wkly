-- ==============================================================================
-- Wkly Ephemeral Database: Minimal Supabase Compatibility Bootstrap
-- File: supabase/tests/bootstrap_compatibility.sql
--
-- PURPOSE:
-- Establishes the minimal required platform objects and security roles to allow
-- Wkly migrations (001_initial_schema.sql through 007_atomic_reorder_rpc.sql)
-- and their associated regression tests to execute deterministically against
-- an isolated, disposable PostgreSQL 16 cluster.
--
-- SCOPE & ARCHITECTURAL LIMITATIONS:
-- 1. Mocked Platform Objects:
--    - Supabase roles: anon, authenticated, service_role (created as NOLOGIN)
--    - Authentication schema: auth
--    - Minimal auth.users table for foreign key resolution (tasks.user_id -> auth.users.id)
--    - Session-claim-backed auth.uid() function for RLS policy evaluation
--    - Realtime replication publication: supabase_realtime (required by 004 & 006)
-- 2. NOT Mocked / Outside Scope:
--    - GoTrue HTTP authentication engine (sign-up, login, magic links, OAuth)
--    - PostgREST RESTful HTTP proxy server
--    - Supabase Realtime WebSocket broadcast engine / CDC subscriber
--    - Supabase Storage, Edge Functions, or Vault
--
-- SECURITY & IDEMPOTENCY:
-- - Idempotent: Can be safely re-run without dropping existing data.
-- - Least Privilege: Test roles receive only necessary schema usage and object rights.
-- - No Credentials: Contains zero external network calls, tokens, or hardcoded passwords.
-- ==============================================================================

-- 1. Create Supabase Platform Roles (NOLOGIN, unprivileged)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
    RAISE NOTICE 'Created role: anon';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
    RAISE NOTICE 'Created role: authenticated';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
    RAISE NOTICE 'Created role: service_role';
  END IF;
END $$;

-- 2. Create Realtime Replication Publication (required by 004 & 006)
-- In standard PostgreSQL, publications are not pre-created. Migration 004 executes
-- ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks without checking if the
-- publication exists. Pre-creating it ensures migration 004 applies cleanly.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
    RAISE NOTICE 'Created publication: supabase_realtime';
  END IF;
END $$;

-- 3. Create auth Schema and auth.users Mock Table
-- Required by Migration 001: tasks.user_id REFERENCES auth.users(id) ON DELETE CASCADE
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id UUID DEFAULT '00000000-0000-0000-0000-000000000000'::uuid,
  aud TEXT DEFAULT 'authenticated',
  role TEXT DEFAULT 'authenticated',
  email TEXT UNIQUE,
  encrypted_password TEXT DEFAULT '',
  email_confirmed_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  raw_app_meta_data JSONB DEFAULT '{"provider":"email","providers":["email"]}'::jsonb,
  raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
  is_super_admin BOOLEAN DEFAULT false
);

-- Index for lookup performance during test runs
CREATE INDEX IF NOT EXISTS users_email_idx ON auth.users(email);

-- 4. Create Session-Claim-Backed auth.uid() Helper Function
-- Required by:
-- - Migration 001: RLS policies (USING auth.uid() = user_id)
-- - Migration 005: SET DEFAULT auth.uid() on tasks.user_id and tags.user_id
-- - Migration 006: Composite tenant foreign key check and RLS policies
-- - Migration 007: public.reorder_tasks(jsonb) caller authentication check
--
-- Supports both standard PostgREST claim styles:
-- a. request.jwt.claim.sub (direct string scalar)
-- b. request.jwt.claims (JSON object containing "sub" property)
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid;
$$;

-- 5. Grant Schema and Object Permissions
-- Note on ALTER DEFAULT PRIVILEGES:
-- In PostgreSQL, ALTER DEFAULT PRIVILEGES only affects objects created by the role
-- executing the statement. Because the migration runner executes this bootstrap first,
-- any subsequently created tables, sequences, and functions created by migrations
-- 001-007 under the same role will automatically grant permissions to 'authenticated'.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

-- Allow authenticated callers to resolve foreign keys and select user profiles
GRANT SELECT ON auth.users TO authenticated, service_role;

-- Ensure default privileges apply to all future tables created by the migration runner
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;

-- Ensure existing tables (if re-running bootstrap) have permissions granted
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 6. Test Fixture Guidance
-- Fixture insertion (e.g., seeding auth.users or initial tasks for multiple tenants)
-- must be executed as the database owner/migration role BEFORE switching to
-- 'authenticated'. Once switched to 'authenticated', PostgreSQL RLS strictly confines
-- operations to rows matching auth.uid().
