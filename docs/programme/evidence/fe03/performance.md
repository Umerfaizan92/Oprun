# Repeatable FE-03 laboratory performance

Three fresh browser contexts per screen and viewport on each revision. This matches the accepted FE-02 strategy. FE-03 also captures individual sources of layout shift and transfer from local font files. These sequential revision comparisons are laboratory data on shared compute, with environmental variation.

Median values are FE-01B → FE-02 → FE-03. Timing is milliseconds and transfer is bytes.

| Screen | Width | Load | FCP | Transfer | CLS | Long tasks | Drawer handoff |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| dashboard | 1440 | 519 → 496 → 564 | 496 → 336 → 364 | 408826 → 411842 → 414925 | 0.000 → 0.000 → 0.000 | 119 → 60 → 202 | — |
| finance | 1440 | 397 → 485 → 579 | 268 → 300 → 324 | 452508 → 455592 → 458671 | 0.019 → 0.020 → 0.020 | 123 → 135 → 298 | — |
| dashboard | 820 | 469 → 389 → 527 | 292 → 272 → 324 | 408827 → 411842 → 414923 | 0.001 → 0.001 → 0.001 | 119 → 107 → 129 | — |
| finance | 820 | 399 → 411 → 461 | 296 → 232 → 296 | 452508 → 455591 → 458670 | 0.036 → 0.037 → 0.041 | 94 → 133 → 197 | — |
| dashboard | 390 | 422 → 511 → 483 | 292 → 388 → 320 | 408827 → 421906 → 416652 | 0.000 → 0.077 → 0.711 | 127 → 266 → 152 | 43 → 65 → 68 |
| finance | 390 | 422 → 518 → 464 | 292 → 372 → 316 | 452508 → 455592 → 458670 | 0.040 → 0.106 → 0.106 | 144 → 72 → 125 | — |

Raw observations and controls are preserved. The CSS correction reserves stable bottom space and constrains the contextual scroller to the viewport. Dashboard startup avoids loading the AI history until it is needed. No font file changed. The source traces distinguish dock sizing from asynchronous rendering of the dashboard sections and Finance content.

## FE-03 mobile samples

| Screen | Trial | FCP | CLS | Dock px | Font bytes | Shift source IDs |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| dashboard | 1 | 288 | 0.711 | 115 | 25136 | dashboard-view-section-0, sp-askbar |
| finance | 1 | 316 | 0.106 | 115 | 25136 | DIV, P, finsales-view-content-documents-1, finsales-view-content-new-invoice-or-deposit-invoice-0 |
| dashboard | 2 | 392 | 0.000 | 115 | 25136 | — |
| finance | 2 | 324 | 0.040 | 115 | 25136 | DIV, finsales-view-content-documents-1 |
| dashboard | 3 | 320 | 0.711 | 115 | 25136 | dashboard-view-section-0, sp-askbar |
| finance | 3 | 288 | 0.110 | 115 | 25136 | DIV, P, finsales-view-content-documents-1, finsales-view-content-new-invoice-or-deposit-invoice-0 |

Mobile median first paint improved from FE-02 in both sampled screens, while remaining slower than the FE-01B reference. Dashboard shift recurred in two of three final samples. Its trace names the overview section and Ask Oprun bar during an asynchronous layout change. Finance median shift remained at the FE-02 level. The visible contextual control correction is verified separately. These observations do not establish sole causality or real-user improvement. Keep FE02-O2/O3 open for integrated qualification and repeated mobile startup profiling.

[FE-01B control](../fe02/performance-fe01b-control.json) · [FE-02 control](../fe02/performance-fe02.json) · [FE-03 raw samples](performance-fe03.json)
