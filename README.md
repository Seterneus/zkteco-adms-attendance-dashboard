# ZIGTech Time Attendance

Multi-company attendance management with Arabic right-to-left screens, English API support, tenant-scoped data, and a Vercel + Turso deployment option.

## Current capabilities

- Platform administrator can create companies, manage company and main-branch details, change a company administrator password, and issue activation links.
- Company administrators activate accounts through a one-time link, set a password, and manage branches, employee records, shifts, device records, leave, and attendance.
- Import up to 500 employees in one batch. The company workspace provides a CSV template and accepts Arabic or English column names.
- Assign shifts by effective date; calculate daily attendance, lateness, early departure, overtime, leave, rest days, and missing shift assignment in the company timezone.
- Export daily CSV and Excel, print or save a branded daily PDF, and download a monthly Excel report.
- Device event ingestion accepts up to 250 normalized events per request, authenticates per-device keys, deduplicates punches, and rejects unknown employees.
- Data is tenant-scoped in database queries and uses foreign keys to keep company, branch, device, employee, shift, and event records aligned.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env.local` and set the Turso URL/token, platform admin credentials, and a random `SESSION_SECRET` of at least 32 characters.
3. Run:

   ```sh
   npm install
   npm run db:migrate
   npm run dev
   ```

4. Open `http://localhost:3000` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

The migration is safe to rerun and does not create sample companies or employees. For local SQLite testing, use a `TURSO_DATABASE_URL` such as `file:./local.db` and any non-empty local `TURSO_AUTH_TOKEN`.

## Company activation email

Set `RESEND_API_KEY` and a verified `EMAIL_FROM` sender to email activation links through Resend. Without these values, the admin dashboard shows the one-time link to copy and send manually. Activation links expire after seven days and can be used once. Never put provider keys in client code or commit `.env.local`.

## Device connectivity

Registering a terminal does not connect it automatically. A trusted gateway must read the device using a supported vendor protocol and send normalized events to `POST /api/device/events` with `Authorization: Bearer <device-key>`. The JSON endpoint is not a native ZKTeco ADMS or Hikvision ISUP listener.

Vercel hosts the web application and request APIs; it does not keep the persistent TCP listener needed by native ADMS/ISUP protocols. For branch LAN polling, a separately installed connector is required. ZKTeco and Hikvision connectors on other project branches are experimental and need model-specific validation on real terminals before use. Keep each device key only on its trusted gateway and revoke it if exposed.

## Deploy to Vercel

Connect this repository to Vercel, configure the environment variables for the intended environment, then deploy. Run `npm run db:migrate` against the target Turso database before using the app. Keep production data separate from test data. The platform admin email/password, database token, session secret, and optional email provider key must remain server-side environment variables.

## Direct cloud ADMS discovery experiment
The HTTPS application exposes GET /iclock/cdata?SN=... and GET /iclock/getrequest?SN=... for discovery only. The platform administrator can see unverified serials in the Direct cloud discovery panel. The endpoint intentionally returns 403 after recording an unverified connection; it does not acknowledge ATTLOG uploads or modify official device/attendance records. Use a separate test terminal supporting HTTPS on port 443. Do not change existing production terminal settings. Serial numbers are not credentials. Actual attendance ingestion requires a device-authentication method supported by the firmware and verified protocol behavior. HTTP-only devices may not work through Vercel's HTTPS redirects. The existing trusted gateway remains available.
