# INT-04 before and after

The paired tests use an authorised synthetic owner with a mixed Arabic and English organisation name. Jobs is populated through the customer, enquiry, Finance quote, acceptance and booking APIs. Phone is unconfigured. The browser does not place a call. Chat receipt states and send failure are injected in the local browser fixture.

| Surface | Accepted baseline | Candidate | Conditions |
| --- | --- | --- | --- |
| Phone and conventional digit order | [Before](before/phone-ar.png) | [After](after/phone-ar.png) | Arabic RTL, 390 × 900, reduced motion, existing system appearance |
| Populated Jobs and ready mobile dock | [Before](before/jobs.png) | [After](after/jobs.png) | Same viewport; capture after all five navigation destinations render |
| Dynamic Chat receipts | [Before](before/chat-ar.png) | [After](after/chat-ar.png) | Same viewport; candidate also demonstrates the localised send-failure state |

Before runtime derives from accepted INT-03 preservation commit `3b4b2ec30a7fde0d3c01ece10760757d65b71657`. After runtime derives from `6185a750b0f4dd6265c8a6baa05f0091f9f6593d`. The final tested tree `04fb6f72b59be215d1b1ce501ea135ff4283cfa9` adds expanded test cases only. Before and after receipts identify pinned Chromium and the measured digit positions.
