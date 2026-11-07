# Wkly Staging Supabase Setup

> [!IMPORTANT]
> **STAGING STATUS: ON HOLD**
> Staging environment provisioning is strictly **ON HOLD** pending completion and formal sign-off of Phase 0.1 database consolidation and Phase 0.2 test infrastructure restoration. Do NOT provision cloud projects or execute remote migrations until explicitly instructed.

Follow these exact steps to provision a real Supabase staging environment for testing Wkly, without hardcoding or committing any secrets to the repository.

## A. Create a New Supabase Project

1. Log into the [Supabase Dashboard](https://supabase.com/dashboard).
2. Click **New Project**.
3. Select your organization and name the project **Wkly Staging**.
4. Set a strong Database Password and note it securely (it will not be committed).
5. Choose a region and click **Create New Project**. Wait for the project to provision.

## B. Obtain Credentials

1. In the Dashboard, go to **Project Settings** (gear icon) -> **API**.
2. Locate the **Project URL** and the **anon** public key.

## C. Configure Auth Settings and Redirect URLs

1. Go to **Authentication** -> **URL Configuration**.
2. Set the **Site URL** to `http://localhost:5174` (this is the port Playwright E2E tests use).
3. Under **Redirect URLs**, add the following explicitly:
   - `http://localhost:5174/update-password`
   - `http://localhost:5173/update-password` (if you also test locally with standard Vite dev server)
   - `http://localhost:5174/planner`
   - `http://localhost:5173/planner`
4. Go to **Authentication** -> **Providers** -> **Email**.
5. Disable **Confirm email** (this is strictly required for the E2E test suite to generate valid test sessions without clicking email links).

## D. Apply Database Migrations

The repository's migrations (`supabase/migrations/`) are fully reproducible.

Apply migrations using the automated migration runner:
```bash
DATABASE_URL="postgres://postgres:[YOUR-PASSWORD]@db.<REF>.supabase.co:5432/postgres" npm run migrate
```

*(Note: `npm run migrate` is the canonical runner for migrations `001` through `005`. Supabase CLI skips 3-digit migration prefixes and will manage future timestamped migrations. Realtime replication and `REPLICA IDENTITY DEFAULT` for `tasks` are configured in migrations `004_realtime_publication.sql` and `005_subtasks_realtime_and_compatibility.sql`).*

## E. Deploy the Edge Function

The `delete-account` Edge Function safely orchestrates account deletion without exposing a Service Role key to the frontend.

1. Deploy the function to your staging project:
   ```bash
   npx supabase functions deploy delete-account
   ```
2. (Optional but Recommended) If you are testing across multiple origins, bind the allowed origin secret so the function accepts CORS correctly from your frontend:
   ```bash
   npx supabase secrets set ALLOWED_ORIGIN=http://localhost:5174
   ```

*(Note: `verify_jwt = true` is configured in `supabase/config.toml` natively, so the Edge Function rejects unauthenticated calls out of the box).*

## F. Configure Local Environment

1. Create a `.env.local` file (this is Git-ignored):
   ```bash
   touch .env.local
   ```
2. Add your staging Project URL and anon key:
   ```env
   VITE_SUPABASE_URL=https://<REF>.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGci...
   ```
*(Note: Never commit `.env.local` or put a `SUPABASE_SERVICE_ROLE_KEY` in it, the frontend does not need it).*

## G. Running the E2E Suite

Now that you have a real backend, you can run the full suite. 

```bash
npm run test:e2e
```
This automatically boots Vite on port `5174` and targets your Staging Supabase project. The skipped E2E tests will automatically run because the dummy key check will pass.

## H. Resetting Staging Test Data

> [!CAUTION]
> **Destructive Command Warning:**
> `npx supabase db reset` drops the entire `public` schema and wipes all data. Never execute `db reset` in a session linked to a production database or shared environment.

To reset test data on a dedicated local development or isolated staging database:
```bash
npx supabase db reset
```
This drops the public schema and reruns migrations from scratch.
