# ZIGTech release tracker
Status as of 2026-12-13. Implemented does not mean verified or released.

| Area | Status | Acceptance gate |
|---|---|---|
| Daily and monthly overnight attribution | Implemented in QA branch | Actual regression tests, changing shifts, holidays, overlapping schedules, DST and branch timezone |
| Missing and duplicate punches | Implemented in QA branch | Test report totals and correction workflow |
| Monthly branch filtering | Implemented in QA branch | Tenant and role access tests |
| Monthly XLSX | Implemented in QA branch | Open generated workbook, confirm Arabic/RTL, totals and print layout |
| Daily XLSX/PDF | Open | Native XLSX, stable print layout, company logo |
| Employee details and work hours | Open | Approved definition of worked hours, breaks, multiple punches |
| Device freshness | Implemented in QA branch | Validate 15-minute threshold against real heartbeat |
| DB client reuse | Implemented in QA branch | Load and lifecycle test |
| Direct ADMS | Separate experimental branch | Real WL30/MB10 TLS/auth, ATTLOG retry and dedup; no serial-only authentication |
| Device enrollment | Open | Verified ownership, assignment and revocation; shared endpoint without per-company DNS |
| Device user sync | Queue, review/import API and bilingual workspace UI implemented; device command transport pending | Supported commands and firmware tests; no biometric templates without separate privacy review |
| Hikvision | Open | Native ISUP integration and hardware test |
| Licensing | Open | Enforce expiry and limits across all routes |
| UI and branding | Open | Lime/charcoal, logo, Arabic/English, mobile and desktop visual tests |
| Tenant security | Partial | All roles, CSRF, rate limits, session revocation, cross-company access |
| 100 employee SQL baseline | Passed on separate QA branch | Repeat with current code |
| 100 concurrent sessions | Open | Isolated staging database, latency/error rate measurements |
| Backup and restore | Open | Restore drill and retention policy |
| Release | Blocked | Green tests, staging verification, merge reviewed changes, production smoke test |

No production devices or BioTime settings may be changed during testing. The direct ADMS branch requires a supported authentication method; Vercel HTTP reachability alone does not prove terminal compatibility. Do not use production credentials or data in QA.
