# Independent graphical review

Open the individual PNG files in [screens](screens/). The integrated local test browser used Chromium 151.0.7922.34 and Node 22.22.0. No review server was deployed.

| Capture group | Source and provenance |
| --- | --- |
| Home, feature, sign-in, registration | Final runtime 95cd4f6e38861093ed35a5865642cec49092ce8c. English. Filename records width and resolved System appearance. Reduced motion. |
| Compact story | Same final runtime, English, 360 px System Dark and 768 px System Light. Scroll position set to the first compact example. |
| Workspace Dashboard, Onboarding, Customers, Enquiries, Jobs, Products, Finance, Inbox, Growth, Studio, Website | Same final runtime. Synthetic owner, English, 1280 × 900, System Dark, reduced motion. Empty/default views where the capture fixture does not seed that surface. |
| Phone and Team Chat | Merged runtime 589dde31807ff0a9f271965a832f7eb5e54d2616. No workspace runtime changed after that merge. Filenames record locale and width. English 390 System Dark, Hindi 820 Light, Urdu 1440 Dark and Arabic 390 System Light, all 900 px high. |
| Oprun Central | Merged runtime, synthetic authorised operator and existing role fixtures. Browser receipts and viewport/theme metadata are in [observations.json](screens/central/observations.json). |
| Private Founder, AI workforce and showroom | Offline synthetic owner review generated from 96cfa4262075131a79122a39d85ea2a958680c99 with placeholder identities and simulated approvals. Sections did not change in the final runtime. Individual PNG names carry appearance and viewport class. [Offline check](private-review.txt) and its source give the exact viewport sizes. |
| Private showroom playback | Merged runtime, in-memory synthetic fixture, named desktop/tablet/mobile and theme PNGs. The actual application route stays absent. |

For visual review, start with mobile story panels, sign-in Light, Phone and Team Chat RTL, then compare the private approval placeholders. For security review, inspect the unchanged server and workspace paths against the FE-05R parent and rerun publication gates, tenant isolation and production AI profiles with synthetic fixtures. Reserve full, hosted, and native-device qualification for their separate gates.
