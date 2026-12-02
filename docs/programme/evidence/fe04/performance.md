# FE-04 matched laboratory comparison

Five fresh Chromium contexts per route and width, using the accepted FE-03A harness and the archived matched control. Standard session-window CLS. Values are FE-03A → FE-04.

| Width | Screen | FCP (ms) | CLS | Worst CLS | Transfer (bytes) | Long tasks (ms) |
| ---: | --- | --- | --- | --- | --- | --- |
| 390 | dashboard | 348 → 300 | 0.017 → 0.017 | 0.017 → 0.017 | 433100 → 433524 | 139 → 136 |
| 390 | finance | 340 → 292 | 0.040 → 0.083 | 0.126 → 0.087 | 461391 → 462331 | 70 → 56 |
| 820 | dashboard | 296 → 348 | 0.018 → 0.018 | 0.018 → 0.018 | 433100 → 433525 | 212 → 70 |
| 820 | finance | 316 → 368 | 0.042 → 0.009 | 0.042 → 0.009 | 461392 → 462330 | 111 → 158 |
| 1440 | dashboard | 340 → 312 | 0.010 → 0.010 | 0.010 → 0.010 | 433100 → 433525 | 197 → 180 |
| 1440 | finance | 312 → 432 | 0.021 → 0.005 | 0.024 → 0.005 | 461392 → 462331 | 172 → 182 |

At 390px dashboard stayed below 0.05 and all five Finance samples met 0.10. Finance median CLS rose to 0.083, above the preferred 0.05, despite a lower worst case. Finance first paint improved on mobile but regressed on wider screens. Long-task variation and the remaining Finance shifts stay open. See the [FE-03A raw control](../fe03a/candidate.json) and [FE-04 raw traces](performance.json).
