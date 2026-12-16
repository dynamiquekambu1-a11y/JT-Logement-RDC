# JT Property Rentals — Student Accommodation Marketplace (South Africa)

Landlords publish listings (R150 / 30 days). Students search for free and pay R50 once per property to unlock the exact address, phone and WhatsApp. Admins approve listings and manage users, payments and reports.

**Stack:** React + TypeScript + Vite + Tailwind · Supabase (Postgres, Auth, Storage, RLS, Edge Functions) · PayFast · Vercel or Render.

## 1. Supabase (already installed on project `bpoziffeyyznryzovlae`)
Migrations are in `supabase/migrations` (run in order 001 → 004):
`001_schema` tables, RLS and admin functions · `002_storage` photo bucket · `003_seed_demo` 8 demo listings (delete before launch: `delete from public.properties where is_demo;`) · `004_hardening`.

Edge functions in `supabase/functions`: `create-payment` (JWT required) and `payfast-itn` (webhook, **verify_jwt = false**).

### Edge function secrets (Supabase → Edge Functions → Secrets)
| Secret | Value |
|---|---|
| `PAYFAST_MODE` | `sandbox` (default) or `live` |
| `PAYFAST_MERCHANT_ID` / `PAYFAST_MERCHANT_KEY` | from your PayFast account (sandbox defaults used if empty) |
| `PAYFAST_PASSPHRASE` | the passphrase set in PayFast (recommended) |
| `SITE_URL` | your live site, e.g. `https://jtpropertyrentals.co.za` (comma-separated for several) |

### First admin
Register normally, then in the SQL editor: `update public.profiles set role='admin', status='active' where email='you@example.com';` (admins can never be self-assigned from the app.)

### Daily expiry (optional)
Enable the `pg_cron` extension, then: `select cron.schedule('expire-listings','0 2 * * *','select public.expire_listings()');` Admins can also run it from Admin → Settings.

## 2. Run locally
```bash
cp .env.example .env   # set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

## 3. Deploy
**Vercel:** import the repo, add the two `VITE_` variables, build `npm run build`, output `dist` (`vercel.json` handles routing).
**Render:** New → Blueprint (uses `render.yaml`), set the two `VITE_` variables.
Then add your site URL in Supabase → Authentication → URL Configuration (Site URL + Redirect URLs) and set the `SITE_URL` secret.

## Google Analytics
Set `VITE_GA_MEASUREMENT_ID` (e.g. `G-XXXXXXXXXX`) in Vercel → Settings → Environment Variables, then redeploy. Analytics only loads after the visitor accepts the cookie banner; page views follow route changes and a `purchase` event is sent after a confirmed payment.

## Security model
- Exact address / phone / WhatsApp live in `property_private`; RLS returns them only to the owner, admins, or a student with a verified `property_unlocks` row.
- Payments and unlocks are written only by the server (service role) after the PayFast ITN is signature-checked, confirmed with PayFast, and the amount matches. Returning to a success page unlocks nothing.
- Users cannot self-assign `admin`, change listing status to active, or edit counters (DB triggers).

## Before launch
Replace placeholder legal text (`src/pages/Static.tsx`), open a PayFast merchant account and switch to `live`, and check PPRA obligations for property-intermediary fees.
