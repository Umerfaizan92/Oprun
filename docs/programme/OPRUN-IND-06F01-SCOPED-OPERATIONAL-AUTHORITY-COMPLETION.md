# IND-06F01 scoped operational authority

**Disposition.** Implementation is blocked at the mandatory environment preflight. This publication records the fresh transfer check and durable continuation checkpoint.

| Checkpoint | Value |
|---|---|
| Accepted programme checkpoint and preflight source | `b9bbb2f21881e022a59ba2e388a3b47d2839de64` |
| Accepted runtime publication | `5cc215b25daaafc118ff82a9a98939ece196ea0b` |
| Previously tested runtime | `74b78ab6ce713476f0756228c0f0f8dac5e497ea` |
| Publication branch | `codex/ind06f01-scoped-operational-authority-20261203` |

The fresh filesystem check measured 794,624 bytes of free durable scratch on both `/tmp` and `/workspace`. The 536,870,912-byte threshold therefore fails even before full checkout and dependency materialisation. This is the same restricted overlay recorded in IND-06R. Recovery stopped after the single check, with no volatile storage substitution or further recovery attempts.

GitHub returned the accepted IND-06R branch at the exact requested commit. The local checkout was clean. Both supplied runtime commits are ancestors of IND-06R. The runtime-publication-to-IND-06R diff contains only programme documents, two evidence receipts and their manifest changes. The new branch was unreserved in the inspected programme files and absent from the inspected remote heads before creation.

Both Node binaries returned versions 22.22.0 and 22.23.5. The existing revision 1234 browser cache was present. Component and lockfile verification from IND-06R remains available. Full checkout, harness execution, loopback application, independent databases and populated browser qualification were gated by the storage check. There is no newly tested runtime commit, grants implementation, scoped read coverage or browser evidence in this publication.

## Exact continuation

1. Resume from this branch on an authorised environment using the [accepted recovery handover](OPRUN-IND-06R-QUALIFICATION-RECOVERY-COMPLETION.md). Use the initial 5 GiB planning target and retain at least 512 MiB of free durable scratch after full setup.
2. Materialise the accepted programme tree and run the unchanged baseline qualification commands from IND-06R on both supported Node versions.
3. Implement F01 and F02 together. Start with owner-managed exact tenant member and site or physical pool grants, grant history, expiry and revocation. Integrate scoped reads behind existing role and job assignment checks. Retain owner-only writes, keep historical unattributed records in existing owner review, and qualify revoked replays before broadening any access.
4. Preserve F03 through F10, all existing release gates and the IND-06D pause.

The change set contains this blocked-status report, entries in the outstanding requirements register and capability matrix, and corresponding checksum updates. No runtime code was changed.
