# INT-02 final frontend integration candidate

## Lineage and scope

The branch `codex/integrated-frontend-int02-20261203` starts at accepted FE-05R `7b0cf5dcbda252c8f7c777e6d3101b33c5a6aaab`. The remote branch was confirmed at that SHA, with tested FE-05R `ca01c01e9758e46630b8ddc96f680c6d34bd3a73` and accepted INT-01 `cd9e32665b4d47fb58551d6d338cf631131c818a` in its history. The WEB-04 remote publication `b90f1f6147a6c71061e8b9e6909d47fc99cc1348` includes WEB-03 `af7ed09486f498643f617cbebacc1b1ddaa1353a`. Shared WEB-02 is `4cfb9897f8b4e0872d08327dd749adf0973bb91e`.

Merge `589dde31807ff0a9f271965a832f7eb5e54d2616` records FE-05R and WEB-04 as its two parents. There were no textual conflicts. Programme memory kept the WEB-03/04 chronology and the checksum manifest was regenerated from the integrated tree after rebuilding the site and compressed assets. Source inspection found no differences in server, office or workspace runtime relative to FE-05R. The preserved Grok archive still hashes to `4cc4ad1c6e0f3fa026c1945cae64d32351459810e8aa36118251da3d5ce9ee44`.

The final executable is `95cd4f6e38861093ed35a5865642cec49092ce8c`. Final site UI and graphical checks ran on that executable. Earlier integrated receipts identify their source or executable-equivalent surfaces. Publication adds documentation, evidence and the generated manifest. The handover records the verified remote publication SHA.

## Bounded changes and checks

- Mobile story previews were absent on the FE-05R control at 360 and 768 px. The candidate displays compact inline examples at both widths. Desktop retains the existing device visual. Geometry checks found no page overflow. The story border and padding use logical properties.
- Reduced-motion Chromium rendered the existing orbital poster and kept the film paused. The original poster needed no change.
- Mobile menu toggle, first-link focus, Escape and focus return passed. Navigation is a disclosure, so no modal focus trap was added.
- Private Showroom now offers **Off / Manual**, with 10 seconds still the default. The tested manual mode holds the active preview and allows Next. Returning to a timed option restores its duration. Existing preview and full-dialog checks passed with simulated approvals.
- The two Light sign-in foreground colours were corrected in the scoped layout stylesheet. The candidate Light contrast check returned no axe findings. Authentication logic is untouched.
- Founder, AI workforce and Showroom remain gated and unpublished. The sitemap and server registration are unchanged. Synthetic review evidence is offline or request-intercepted.

## Qualification

Node 22.22.0, Playwright 1.62.1 and pinned Chromium 151.0.7922.34 revision 1234. Node 22.23.5 ran the focused showroom and public qualification contracts, **17/17**.

| Focused group | Result |
| --- | --- |
| Public routes, Founder/workforce/showroom gates, workspace contracts, locale and dock | 67/67 |
| Tenant isolation and ENG-09 trade workflow | 21/21 |
| Mandatory security and production AI profiles | 21/21 and 2/2 |
| Public site browser, private showroom, offline owner review | 16/16, 47/47, 16/16 |
| Quotation handoff | 1280 and 390 px passed |
| Adaptive onboarding | 24 checks passed |
| Phone and Team Chat | Four languages, permissions, retired responses, reflow and targeted axe passed |
| Oprun Central, AI receptionist, Studio and subscriber Website/SEO | Focused browser checks passed. Website/SEO 12/12. |
| Full integrated suite | Preflight blocked. 41,603,072 bytes available against 536,870,912 required. Full dual-runtime, hosted CI and device qualification remain open. |

All executions use synthetic fixtures and local test servers. Registration/sign-in captures and CTA links were exercised. This focused run does not claim every account lifecycle or provider workflow was exercised end to end.

## Performance

[Matched results and ranges](evidence/int02/performance.md) compare the FE-05R control with the candidate, with three observations in each view/width combination per tree. Mobile Finance median FCP was 160 → 148 ms and CLS 0.1692 → 0.0003 in this sample. Tablet Finance CLS stayed 0.0848 and desktop median FCP stayed 200 ms. Mobile dashboard FCP varied widely and CLS matched the control. The small samples and unchanged workspace runtime preclude attributing differences to a new workspace optimisation.

FE04-P01/P02 and INT-01 Finance first paint remain open. FE06-P01 remains open because the Central browser scope checked responsive access and visuals rather than a matched provider-heading timing series. The public reveal issue reproduced. The identified product guide heading now renders without depending on observer delivery. The final public browser suite passed, with separate repeat receipts retained. Keep the broader intermittent observation open until independently qualified.

## Review and open requirements

[Graphical review and screenshot provenance](evidence/int02/REVIEW.md) · [Individual screenshots](evidence/int02/screens/) · [Commands and results](evidence/int02/) · [Exact changed-file inventory](evidence/int02/changed-files.txt)

The [capability matrix](OPRUN-PRODUCT-CAPABILITY-MATRIX.md) and [outstanding requirements register](OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md) distinguish implemented engineering from public, commercial and production approval. Original GEM-04, GROK-06 and Master Owner Requirements artifacts were unavailable. Central findings and expected GROK-06 checksum remain recorded for preservation when originals are supplied. All prior security, identity, financial, provider, storage, backup and regulatory gates remain open, including D1, D2, P1, P1-C03-EXPORT, PRG08, O4, E19, ACT-LT, V-10 and V-11.
