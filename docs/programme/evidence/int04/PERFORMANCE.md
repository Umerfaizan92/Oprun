# INT-04 matched laboratory samples

- `3b4b2ec30a7fde0d3c01ece10760757d65b71657`, v22.22.0, Chromium 151.0.7922.34, 12 samples.
- `04fb6f72b59be215d1b1ce501ea135ff4283cfa9`, v22.22.0, Chromium 151.0.7922.34, 12 samples.

Two observations per combination on each tree. Each cell shows median [min–max], control → candidate.

| Surface | Width | First paint (ms) | CLS | Long-task time (ms) |
|---|---:|---:|---:|---:|
| dashboard | 390 | 418 [180–656] → 324 [164–484] | 0.07518 [0.07518–0.07518] → 0.01677 [0.01677–0.01677] | 99 [63–135] → 0 [0–0] |
| dashboard | 820 | 186 [136–236] → 136 [124–148] | 0.01984 [0.01984–0.01984] → 0.01984 [0.01984–0.01984] | 34 [0–68] → 86 [0–172] |
| dashboard | 1440 | 184 [128–240] → 170 [156–184] | 0.004831 [0.004831–0.004831] → 0.008311 [0.004831–0.01179] | 38.5 [0–77] → 56.5 [56–57] |
| finance | 390 | 144 [120–168] → 136 [132–140] | 0.0003316 [0.0003316–0.0003316] → 0.0003316 [0.0003316–0.0003316] | 0 [0–0] → 53 [0–106] |
| finance | 820 | 132 [120–144] → 154 [132–176] | 0.08541 [0.08537–0.08545] → 0.08545 [0.08545–0.08545] | 26 [0–52] → 0 [0–0] |
| finance | 1440 | 166 [128–204] → 210 [200–220] | 0.04542 [0.04542–0.04542] → 0.04542 [0.04542–0.04542] | 115.5 [64–167] → 51.5 [50–53] |

Control and candidate ran serially using the same fixture and existing sample harness. The final tested tree adds only a test expansion if its commit differs from the measured executable. Small samples and host variability limit causal inference. No performance-specific production code or thresholds changed.
