# PARKWISE

PARKWISE is a Davao City parking management app built with Next.js and Supabase.
The initial migration creates the three editable sample locations, 20 initial
slots per location (`S01`–`S20`), role-aware Row Level Security, and the public
`parking-lots` Storage bucket. It creates no reservation or payment records.

## Requirements

- Node.js supported by the installed Next.js version
- Docker
- Supabase CLI

## Local Supabase setup

1. Copy `.env.example` to `.env.local`.
2. Start the local Supabase stack:

   ```sh
   npx supabase start
   ```

3. If this is an existing local stack, apply migrations with:

   ```sh
   npx supabase db reset
   ```

4. Copy the local API URL, anon key, and service-role key printed by
   `npx supabase status` into `.env.local`. Keep `SUPABASE_SERVICE_ROLE_KEY`
   server-side; never expose it through a `NEXT_PUBLIC_` variable or browser
   code. Set `PARKWISE_SITE_URL=http://localhost:3000` for email-confirmation
   links.
5. Set distinct admin and attendant emails and passwords in `.env.local`.
   Passwords must be at least 12 characters.
6. Create the local test staff accounts:

   ```sh
   npm run seed:staff:local
   ```

   The seed script refuses non-local Supabase URLs. Signup profiles always
   start with the `customer` role; the local service-role seed script assigns
   the two staff roles.

## Authentication

The app uses Supabase Auth with `@supabase/ssr`. Set `PARKWISE_SITE_URL` to the
site's canonical origin in each deployment so signup confirmation links return
to the correct app. Enable the matching `/auth/callback` URL in Supabase Auth's
redirect URL allow list. Role-specific routes verify the user's profile role on
the server; signup accepts a name, email, and password but never accepts a role.

## Database phase 1

The initial migration enables RLS on every application table. Reservation and
payment changes will use server-authorized database functions. Direct profile
writes are not granted, so customers cannot set or change their role. Location
and slot reads are public; location changes, slot status changes, and photo
storage writes are restricted to admins by RLS. Location addresses must identify
Davao City.

The initial migration creates 20 slots for each location. Apply the Phase 1
slot-model migration below to allow a location to have up to 20 slots while
retaining all existing slots. New slots have a type (`regular`, `motorcycle`,
or `pwd`) and optional floor; slot codes and location assignments remain
immutable. The editable sample addresses and operating hours should be updated
for the actual parking sites before opening them for reservations. Sample rates
start at PHP 0.00 and locations start closed, so no unconfigured sample rate is
charged.

## Phase 1: slot model and cap

After the existing schema, reservation, and attendant migrations are applied,
run `supabase/migrations/20261214194000_phase1_slot_model_and_cap.sql` in the
hosted project's Supabase SQL Editor. It replaces the exact-20 constraint with
a concurrency-safe maximum of 20, adds slot type and optional floor, and leaves
existing slots, reservations, and payments intact. This phase does not yet add
slot-management controls or vehicle rates.

## Phase 2: vehicles, rates, and settings

After Phase 1, run
`supabase/migrations/20261214213000_phase2_vehicles_rates_settings.sql` in the
hosted project's Supabase SQL Editor. It creates customer-owned vehicles with
permanent QR payloads and soft deletion, location-specific Car and Motorcycle
rates, and admin-only parking settings. Existing location rates are copied to
Car; Motorcycle rates remain unconfigured until an admin sets them. PWD spaces
use the Car rate. The default reservation grace period is 30 minutes, and the
slot limit defaults to 20. Existing slots are never removed when the limit is
lowered.

The app's current immediate reservation flow remains available during this
phase and continues using the Car rate. Scheduled reservations, vehicle-to-slot
matching, and operating-hours validation are added in Phase 3. Booking-window,
early-arrival, and cancellation-cutoff settings remain unconfigured until an
admin chooses values; scheduled booking must not be enabled before location
hours and these settings are configured.

## Phase 3: scheduled reservations

After Phase 2, run
`supabase/migrations/20261215000000_phase3_scheduled_reservations.sql` in the
hosted project's Supabase SQL Editor. It adds nullable operating-hours fields
for locations, scheduled reservation start/end timestamps, and vehicle
ownership. It preserves existing reservations and their immediate-booking
behavior.

The migration creates database overlap protection for scheduled reservations
and a one-active-reservation-per-vehicle index. Cars may use Regular or PWD
slots; motorcycles use Motorcycle slots. PWD eligibility remains an attendant
verification at check-in. Scheduled booking is only shown when the Admin has
configured opening and closing times. Booking-window and cancellation-cutoff
settings remain unconfigured until Admin chooses values.

The existing immediate reservation function remains available for active
reservations and legacy customers. It does not use a vehicle or scheduled
time. Scheduled reservations use the location's configured vehicle rate and
the selected vehicle's type.

## Phase 5: admin management and activity logs

After Phase 4, run
`supabase/migrations/20261215110000_phase5_admin_management.sql` in the
hosted project's Supabase SQL Editor. It adds admin cancellation reasons,
auditable payment void/replacement support, admin vehicle reads, and an
admin-only activity-log table.

Payment voiding keeps the original row and removes it from active revenue.
The migration creates a partial unique index that permits one active payment
per reservation while preserving voided rows. An admin can record a replacement
payment against a voided one. Activity logs are server-role checked and are
created for management actions such as location/rate/settings updates,
reservation cancellation, payment void/replacement, and attendant creation.

## Phase 4: attendant check-in, checkout, and receipts

After Phase 3, run
`supabase/migrations/20261215020000_phase4_attendant_operations.sql` in the
hosted project's Supabase SQL Editor. It adds attendant-only entry validation
for reservation or permanent vehicle QR codes, PWD eligibility verification,
registered-vehicle walk-in check-in, and database-side checkout/payment support.

The entry function preserves existing immediate reservations and checks
scheduled start times against the configured early-arrival allowance. PWD
slots require attendant verification. Walk-in check-in assigns an available
slot and uses the selected vehicle's rate. The attendant UI confirms exit into
`awaiting_payment`, shows the fee calculated from the saved hourly rate, and
then records payment separately. The slot remains occupied until payment
completes the reservation. The attendant workspace downloads a PDF receipt
from the server-confirmed payment values.

## Earlier location, slot, and photo migration

The initial migration creates the `parking-lots` bucket. Run the new
`supabase/migrations/20261214050000_public_slot_status.sql` file in the hosted
project's Supabase SQL Editor to expose only non-sensitive slot status to
customers. Do not rerun or edit the already-applied initial migration.

Admins can add and edit locations, change a slot between available and
maintenance when it has no active reservation, and upload JPEG, PNG, or WebP
photos up to 5 MB. Customer pages show only open Davao City locations.

## Earlier reservation migration

After applying the Phase 3 slot-status migration, run
`supabase/migrations/20261214060000_reservations.sql` in the hosted project's SQL
Editor. It adds transactional, role-checked reservation and cancellation
functions plus a database guard against marking an actively reserved slot for
maintenance. The reservation code is random and is also the one-time QR
payload; only its hash is stored for entry verification.

## Earlier attendant migration

After applying the Phase 4 migration, run
`supabase/migrations/20261214100000_attendant_operations.sql` in the hosted
project's Supabase SQL Editor. Do not edit the initial migration. This adds
attendant-only database functions that consume an entry QR once, allow exit
only after entry, and record one manual payment atomically with reservation
completion.

The exit fee uses database timestamps and the reservation's saved hourly rate:
`max(1, ceil(seconds parked / 3600)) * hourly rate`. There is no grace period.
The attendant workspace offers camera QR scanning and manual code entry for
arrival, plus reservation-code forms for exit and payment. Payment amount is
always taken from the database-calculated fee.
Reservations not entered within 30 minutes are marked expired using database
time when slot status is read, a new reservation is attempted, or entry is
confirmed. This frees the slot and prevents an expired QR from being accepted.

After applying the required migrations, run
`supabase/migrations/20261214110000_postgrest_schema_cache_reload.sql` in the
hosted project's SQL Editor to notify PostgREST to refresh its schema cache.

## Phase 6: analytics

The admin control room shows total, available, and occupied slots, today's
active revenue, a 30-day revenue chart, live occupancy cards, and recent
activity. The reports page accepts Asia/Manila date filters and reports daily
and monthly revenue, current occupancy, peak entry hours, vehicle types, slot
utilization, and revenue by location. Voided payments are excluded from revenue
totals. PDF and Excel exports contain the same report data. This phase adds no
database migration.

## Run the Next.js app

```sh
npm run dev
```

## Phase 7: production and Vercel deployment

PARKWISE is a full-stack Next.js application, so deploy it as a Node.js
application on Vercel. It cannot be deployed as a static export because its
authentication, server actions, role checks, database reads, and proxy depend
on server runtime support.

1. Apply all Supabase migrations in the Supabase SQL Editor, in this order:
   `20261214050000_public_slot_status.sql`,
   `20261214060000_reservations.sql`,
   `20261214100000_attendant_operations.sql`, and
   `20261214110000_postgrest_schema_cache_reload.sql`, then
   `20261214194000_phase1_slot_model_and_cap.sql` and
   `20261214213000_phase2_vehicles_rates_settings.sql`, then
   `20261215000000_phase3_scheduled_reservations.sql` and
   `20261215020000_phase4_attendant_operations.sql`, then
   `20261215110000_phase5_admin_management.sql`, then
   `20261215130000_reload_schema_cache.sql`, then
   `20261216000000_activity_log_structure.sql`, then
   `20261216010000_reload_schema_cache.sql`, then
   `20261217000000_attendant_lookup.sql`. Do not rerun the initial
   migration. Run the reload migration after the Phase 5 migration so
   PostgREST can see `public.activity_logs`. The attendant lookup migration
   adds role-checked vehicle lookup, today's plate-search results and daily
   payment listing functions. It also retains database-side entry checks with
   specific error reasons and disables the unused combined checkout/payment
   RPC. It does not change table structure or parking data.
2. Import the repository into Vercel and keep the project root set to this
   Next.js app directory.
3. Configure these environment variables in Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `PARKWISE_SITE_URL`
4. Set `PARKWISE_SITE_URL` to the exact production origin, for example
   `https://parkwise.example.com`. If using a temporary `*.vercel.app` domain,
   use that exact origin until the custom domain is assigned.
5. In Supabase Auth URL Configuration, add the production callback URL
   `<PARKWISE_SITE_URL>/auth/callback` to the redirect allow list.
6. Deploy, then test signup confirmation, login, role redirects, customer
   reservations, attendant operations, admin management, reports, PDF/Excel
   exports, and responsive desktop/mobile navigation against the hosted
   Supabase project.
7. After the custom domain is connected, update `PARKWISE_SITE_URL` and the
   Supabase Auth redirect allow list to the canonical domain.

Never add `SUPABASE_SERVICE_ROLE_KEY` or staff seed passwords to
`NEXT_PUBLIC_*` variables. The service-role key must exist only in the
server-side environment.

The shared interface uses the off-white PARKWISE background, navy sidebar,
role accents, one Geist font, 12px card radii, visible focus states, and
reduced-motion support. Run `npx tsc --noEmit`, `npm run lint`, and
`npm run build` before deployment.
