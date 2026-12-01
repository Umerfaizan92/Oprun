# CP091A mutation coverage

Source review extends CP087A §7 and C-5 in CP090A. The synthetic test executes a selected subset of SQL statements against minimal copies. It does not execute application handlers.

| Domain | Preserved writer and intended boundary | Experimental coverage |
| --- | --- | --- |
| Workers | Registration and paid/unpaid workforce modelling through `src/server.js:2673,3942,3994,4281,4327`, team link and inactive status through `src/team-accounts.js:63,103`, role label and offshore creation through `src/saas-platform.js:860` and `src/business-ops.js:36`. Roster freshness changes only for identity-relevant fields. | Team inactive update exercised verbatim. Other writer paths were inventory-only. |
| Documents | `src/server.js:4000,4104,4236,4314` document setup, review and uploads. `src/saas-platform.js:257` erasure. Use opaque review version, leaving paths outside candidate records. | Self-upload update executed verbatim with synthetic fields. |
| Compliance requirements | `src/server.js:3889,4047,4284–4287` requirement creation, review and reset/reseed. | Review update, reset delete, reseed insert and acknowledgement update executed against synthetic table copies. |
| Memberships | Registration at `src/server.js:2673` and role, removal and acceptance at `src/team-accounts.js:51,62,102`. Material changes must end prior authority. | Verbatim role update for projection. Separate authority fixture uses synthetic removal and readmission. |
| Accounts | Registration, reset, login/MFA, deletion and verification at `src/server.js:2673,2734–2749,2802,3169–3179` and `src/team-accounts.js:87,101,106`. Account-wide material losses fan out. Authentication metadata alone differs from a membership or account authority change. | Synthetic inactive update and a three-tenant fan-out. Existing account statements were not executed. |
| C03 evidence | Identity creation and revision at `src/c03-evidence.js:131,138`. Relevant opaque revision invalidates the captured evidence input. | Both insert statements executed verbatim for instrumentation only. |
| Privacy and retention | `src/saas-platform.js:218–264` and `src/db.js:2009`. Legal hold is read in privacy processing. No existing worker legal-hold writer was found. | Neither actual erasure nor retention executed. Remains P1. |

The missing-trigger fixture lets the ordinary write succeed and refuses identity readiness through an explicit trigger-presence check. It does not prove semantic coverage or detect arbitrary altered trigger bodies.
