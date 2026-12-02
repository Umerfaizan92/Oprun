# FE-05R Communications and Media

## Provenance and scope

The isolated branch is `codex/premium-frontend-communications-media-05r`. The remote INT-01 branch returned `cd9e32665b4d47fb58551d6d338cf631131c818a`. Its ancestor `dfabcbeb82d19f06a49b8ee42b1fa0b8c078bf59` has identical subscriber and server executable trees. Neither Grok sibling object was available in the checked repository. No separate patch, handover or bundle was found in the available workspace artifacts. Work proceeded against the integrated application without altering the parallel website lineage.

## Capability disposition

| Existing capability | FE-05R disposition |
|---|---|
| Unified Inbox | Added in-place retry, a selection hint, current conversation state, and request ordering that prevents a slower conversation replacing a later choice. Outstanding responses are fenced and visible inbox state is cleared on workspace or access invalidation. Narrow and RTL styling uses logical edges and wrapping. |
| Phone, Email and Team chat | Added related destinations using the existing role and module-filtered workspace resolver. The existing mobile Call, Email and Team chat screens and their provider boundaries remain in place. |
| Receptionist and call handling | Added direct access to permitted Phone and Receptionist setup. Removed the blanket transcript promise. Existing mode and masked transfer-number controls passed synthetic verification. |
| Campaigns and consent | Related content plan, consent and connections destinations are permission-filtered. Approval is distinguished from sending. Existing consent-only audience, suppression and submit-for-approval flows were exercised. |
| Growth content and social channels | Added overview loading and retry, rejected late overview responses, and scoped connection navigation. Approved calendar content is explicitly unpublished. Existing Channel Operations tests covered owner assignments, channel drafts, campaign planning and worker restrictions. |
| Media Studio, video and reels | Added touch-size tabs, narrow-screen wrapping and scoped contrast treatments for Library, Editor, Reels and AI video. The existing upload, preview and tool boundaries remain in use. A rendered asset confers no publication status. |
| Subscriber website and SEO | Added loading status and retry to the existing website tabs. Website draft, approval, search setup, reporting and visibility passed isolated browser checks. Public showroom templates and publication gates were outside this change. |

Existing role checks and routes continue to govern access. No backend, database, provider configuration or credentials changed. Dispatch checks used loopback stand-ins. No live communications or provider activation were performed. Existing appearance and original logo assets remain in place. New recovery copy follows the existing English copy in these modules. Dedicated four-language coverage for the new strings and a broader redesign of the existing Phone and Team chat screens remain outstanding.

## Verification

Node 22.22.0, Playwright 1.62.1 and pinned Chromium revision 1234, Chrome Headless Shell 151.0.7922.34. The cached pinned browser launched successfully. The durable overlay had 42,614,784 bytes free against the 536,870,912-byte minimum. No alternate durable volume was identified. Focused fixture storage used tmpfs. Full integrated qualification remains open.

- Focused Node and API selection passed 70/70, including tenant and integration isolation and the current dock successor.
- Communications browser passed 10/10, including Founder newsletter isolation and phone and tablet reflow.
- Channel Operations passed at 390, 768 and 1440 px, including assigned-worker isolation.
- Website and SEO passed 12/12, including targeted axe checks.
- The new browser test passed at 390, 820 and 1440 px in System, Light and Dark respectively. It covered deliberate retry, safe error copy, navigation and reflow, and a delayed response after context retirement. The initial test interception allowed requests through too early and was corrected.
- Studio passed the original browser suite, including tool navigation, generated media preview, viewport checks and axe in both themes. Contrast failures moved between controls while tool panels replayed their entry fade on tab selection. A scoped removal of that fade stabilised the original suite. Initial failures and diagnostic runs are preserved.
- Exact commands, environment, historical failed outputs and synthetic screenshots are in [the evidence directory](evidence/fe05r/). [Mobile System](evidence/fe05r/screens/inbox-system-390.png), [tablet Light](evidence/fe05r/screens/inbox-light-820.png), [desktop Dark](evidence/fe05r/screens/inbox-dark-1440.png), [Studio mobile](evidence/fe05r/screens/studio-library-phone.png) and [website editor](evidence/fe05r/screens/builder-editor.png).

## Inventory and release boundaries

Runtime and derived changes are `saas/workspace-comms-platform.js`, `saas/workspace-comms-platform.css`, `saas/workspace-growth.js`, `saas/workspace-studio.css`, `saas/workspace-website.js`, `saas/workspace.html` and generated `saas/design-system.html`. Focused test is `scripts/test-fe05r-presentation.mjs`. Publication adds this report, the outstanding requirements register entry, evidence under `docs/programme/evidence/fe05r/` and `SHA256SUMS.txt`. The evidence inventory lists every path.

INT-01 full-suite preflight, the integrated pinned-browser gate, the intermittent public reveal check, FE04-P01/P02, FE06-P01 and INT-01 mobile Finance first paint stay tracked. This focused pinned-browser result does not complete integrated or native-device qualification. Live provider setup, communications consent and suppression controls, C05 activation, external publication and all existing release dependencies stay governed by their existing gates.

The final runtime is `b9f0a097f21ba5250c4b9ea61ae94badcaabace1`. Studio passed on this commit. The other focused results were collected incrementally and their scope is recorded in the evidence receipt. The report is part of the publication commit. The verified remote publication SHA is supplied in the handover.
