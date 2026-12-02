# INT-03 matched laboratory samples

- `3a7c5cfbbe95f25329d161b7034becd3f3742106`, v22.22.0, Chromium 151.0.7922.34, 12 samples.
- `1bc5cb43b3e6e8c611168370302429cf0d257377`, v22.22.0, Chromium 151.0.7922.34, 12 samples.

Two samples per surface and width on each tree. Each cell shows medians, control → candidate. Raw measurements are preserved beside this report.

| Surface | Width | FCP (ms) | CLS | Long-task time (ms) |
|---|---:|---:|---:|---:|
| dashboard | 390 | 310 → 342 | 0.07518 → 0.07518 | 29 → 25.5 |
| dashboard | 820 | 160 → 154 | 0.01756 → 0.01984 | 61 → 0 |
| dashboard | 1440 | 144 → 120 | 0.001215 → 0.004831 | 0 → 26 |
| finance | 390 | 146 → 122 | 0.0003316 → 0.0003316 | 62 → 0 |
| finance | 820 | 98 → 134 | 0.08378 → 0.08541 | 62 → 0 |
| finance | 1440 | 128 → 212 | 0.04462 → 0.04542 | 55.5 → 88 |

These local synthetic samples are too small to establish a release threshold or isolate environment variability. Existing Finance, Central and intermittent public reveal observations remain open.
