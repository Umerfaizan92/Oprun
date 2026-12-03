# BE-06 data portability and export volume

Accepted remote BE-05 base `20d0734fa5ea0f4eed275a11c34ed99d9267d40a`. Isolated branch `codex/be06-data-portability-scalability-20261203`. No conflicting BE-06 reservation appeared in checked refs and coordination records. Tested commit `e6dbd3fce4697091c5c94fa32ca8d5e638bb3850`. The publication commit containing this report adds programme documentation, receipts and checksums. The remote handover supplies the verified SHA.

## Scope and disposition

The ordinary owner route materialises rows with SQLite all(), maps fields and serialises its full JavaScript structures or CSV string. This scales with the response size. Its existing partial manifest and owner and C03 boundaries remain in effect. No runtime routes or schemas changed. The materialised comparison below models the memory shape with the same two synthetic projections, a different wire format and no HTTP layer. It is not a measurement of the production route.

The isolated exporter opens a synthetic WAL database read-only, then uses a single snapshot with deterministic tenant-qualified keyset ordering, capped at 256 rows per page. The fixture's composite customer/job relationships preserve export identity through overlapping ID values across tenants. The output is capped at 24 MiB with a five-second deadline checked at page boundaries and before publication. SQLite lock wait is bounded. A WAL reader can pin checkpoints until its snapshot ends. Sustained contention, large fields and WAL growth on production files require further qualification.

Authorisation is rechecked before every page and publication. The staged file has private permissions and is renamed only after counts, omissions and SHA-256 of record bytes are written into a final manifest. Complete selected projection and whole-tenant completeness have separate flags. Interruption, revocation, cancellation and storage-limit failures remove partial output and close the snapshot. The caller must dispose of a completed fixture. Abrupt process failure can leave an orphan staging directory and requires a separately approved janitor and global quota before any production integration. The fixture uses no application import, routes or service worker.

## Measured volume and memory

Values are single synthetic runs using isolated shared-memory storage, not durable qualification or a production forecast. Duration is elapsed export time excluding dataset seeding. RSS is the process high-water mark, including Node/SQLite overhead. Temporary bytes are staged artifact bytes and exclude the database and WAL footprint. Writer timing is one insert on another SQLite connection during the snapshot, not measured responsiveness under production contention.

| Synthetic records | Paged ms on 22.22.0 / 22.23.5 | Paged peak RSS KiB | Materialised peak RSS KiB | Paged output and temporary bytes | Writer ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 4.10 / 4.39 | 58,992 / 59,004 | 57,832 / 58,100 | 7,295 | 0.130 / 0.329 |
| 1,000 | 6.96 / 7.87 | 59,216 / 59,580 | 55,348 / 58,980 | 71,902 | 0.268 / 0.366 |
| 10,000 | 38.00 / 33.56 | 62,480 / 63,196 | 64,756 / 65,316 | 735,909 | 0.221 / 0.139 |
| 100,000 | 298.75 / 257.13 | 76,508 / 75,412 | 120,920 / 121,848 | 7,555,916 | 0.209 / 0.191 |

Both profiles produced the expected counts. The materialised profile used no staged file and produced 5,005,600 JSON bytes at 100,000 records. The paged profile excluded the additional writer record from its snapshot while the writer retained it. The scope is one exporter and one concurrent writer event each run.

## Verification, evidence and remaining gates

Focused selection passed 7/7 on each supported Node version. Existing tests covered owner versus staff access, expired and revoked sessions, foreign selection, C03 and protected historical payloads, and CSV formula neutralisation. Fixture tests covered tenant exclusion, private field omission, record checksum, cancellation and cleanup, writer overlap and revocation during export. The mid-export permission change uses an injected fixture authority, not a real streaming HTTP request. Actual platform export exclusions still require a full field classification and independent integrated acceptance.

```bash
TMPDIR=/dev/shm node --test scripts/{be06-export,be05-export,be01-command-integrity,saas-platform}.test.mjs
TMPDIR=/dev/shm node scripts/be06-export-volume.mjs
```

Available durable space was 9,371,648 bytes against the 536,870,912-byte minimum. No full durable preflight bypass or hosted CI run. Existing BE-05 retention fixture and BE-02–04 constraints remain intact. An export does not release legal holds, alter retained financial records, establish that account closure erased replicated data or substitute for independently qualified backup and restoration policies. No statutory periods or destructive policy changes were made.

Engineering files are scripts/fixtures/be06-export.mjs, scripts/be06-export.test.mjs and scripts/be06-export-volume.mjs. Publication adds this report, the classification register and the four Node and volume receipts, updates both programme registers and regenerates SHA256SUMS.txt. Existing P1, P1-C03-EXPORT, D1, D2, PRG08, O4, ACT-LT, V-10, V-11, financial recovery, content and release gates remain open. Founder, AI Workforce and Showroom stay unpublished.

Recommended next bounded assignment is D1 human authentication and trusted-writer implementation planning. Stage individual Founder and operator identity, phishing-resistant MFA and passkeys, account and device recovery, individual revocation, machine credential separation, writer inventory and verified human approval attribution. Production portability integration needs independent classification, durable volume and WAL qualification, orphan cleanup and an authorised rollout.

[Field classification and omission register](OPRUN-BE-06-EXPORT-CLASSIFICATION.md) · [Verification receipts](evidence/be06/)
