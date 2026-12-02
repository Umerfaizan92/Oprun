# Matched laboratory observations

All five runs per cell contribute. Values in each median column are FE-03 control → FE-03A. Times are milliseconds and transfer is bytes.

| Width | Route | CLS | FCP | Transfer | Long tasks |
| ---: | --- | --- | --- | --- | --- |
| 390 | dashboard | 0.728 → 0.017 | 288 → 348 | 433231 → 433100 | 140 → 139 |
| 390 | finance | 0.04 → 0.04 | 288 → 340 | 461518 → 461391 | 120 → 70 |
| 820 | dashboard | 0.57 → 0.018 | 316 → 296 | 433231 → 433100 | 102 → 212 |
| 820 | finance | 0.041 → 0.042 | 300 → 316 | 461518 → 461392 | 103 → 111 |
| 1440 | dashboard | 0.272 → 0.01 | 324 → 340 | 433231 → 433100 | 117 → 197 |
| 1440 | finance | 0.022 → 0.021 | 280 → 312 | 461518 → 461392 | 99 → 172 |

## Individual 390px observations

| Route | Run | FE-03 FCP | FE-03 CLS | FE-03A FCP | FE-03A CLS |
| --- | ---: | ---: | ---: | ---: | ---: |
| dashboard | 1 | 868 | 0.728 | 916 | 0.017 |
| dashboard | 2 | 284 | 0.728 | 284 | 0.017 |
| dashboard | 3 | 304 | 0.728 | 408 | 0.017 |
| dashboard | 4 | 288 | 0.728 | 320 | 0.017 |
| dashboard | 5 | 244 | 0.728 | 348 | 0.017 |
| finance | 1 | 288 | 0.110 | 260 | 0.126 |
| finance | 2 | 236 | 0.040 | 268 | 0.040 |
| finance | 3 | 308 | 0.110 | 408 | 0.040 |
| finance | 4 | 232 | 0.040 | 340 | 0.110 |
| finance | 5 | 352 | 0.040 | 348 | 0.040 |

At 390px all five dashboard samples met both CLS limits. The remaining 0.017 event coincides with settlement of real dashboard content, after the transient pre-route event was removed. Finance median CLS was 0.040 on both revisions. Individual Finance samples still reached 0.126 with document panels as sources. At 390px Dashboard FCP median moved from 288 ms to 348 ms and Finance from 288 ms to 340 ms in this matched run. These are 28 and 24 ms slower than the originally published FE-03 medians of 320 and 316 ms. Tablet and desktop CLS improved on Dashboard. Median long-task time increased at wider widths on this shared runner despite slightly lower transfer. The comparison establishes the geometry correction and leaves startup cost for integrated profiling.

[Control raw traces](control.json) · [Candidate raw traces](candidate.json) · [Initial early-mount pilot](pilot-early-board.json)
