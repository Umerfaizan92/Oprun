# CENTRAL-149: synthetic demonstration profile with gated mobile access

> **Superseded access method.** The public quick tunnel described below was withdrawn in CENTRAL-150/151; see
> `docs/programme/central-151/README.md` for the private, commercially permitted access procedure.


Base: candidate `4122c5af7e701331b2a35846c928f84993cb2386` (tree `a91dc6e5f442aa44c02aff9f1d02d2bc2af3746c`), branch
`claude/central149-demo-profile`. Production remains HOLD. Nothing here deploys, pushes, spends money or connects a real
provider.

## What it is

A separate, functional, synthetic OPRUN instance that runs on the laptop and that the owner can open from a phone
browser on any network (including mobile data), behind an access code.

```
phone browser ──HTTPS──> Cloudflare quick tunnel (random *.trycloudflare.com, no account, no cost)
                            │  (only the gate port is exposed)
                            ▼
                 access gate 127.0.0.1:38150   scripts/demo/gate.mjs
                   · per-launch demo access code (100-bit), signed HttpOnly Secure cookie, 12 h
                   · 8 wrong codes per client / 200 in total per 15 min, then locked out
                   · refuses inbound provider webhooks; labels every page "SYNTHETIC DEMO"
                            ▼
                 OPRUN server 127.0.0.1:38149  (never reachable directly from outside)
                   · isolated preview mode (src/preview-preflight.js, src/preview-seed.js)
                   · clean environment: no .env, no shell variables, new random secrets each launch
                   · outbound fence preloaded (src/demo-fence.js): fetch, TCP/TLS/HTTP(S)/HTTP2, UDP, DNS,
                     child processes and workers are refused and counted; listen is pinned to 127.0.0.1
                   · data in a new private /tmp/oprun-demo-<id>/ directory (0700), erased with --erase or on reboot
```

The strict CENTRAL-144 `application-v1` isolation (`src/application-isolation.js`) is unchanged and separate: it remains
the loopback-only, read-mostly qualification mode. The demo profile does not set `OPRUN_ISOLATION_MODE`.

## What works in the demo

| Area | How |
|---|---|
| Business workflow | Two synthetic workspaces (Preview Alpha Services, Preview Beta Services). The launcher drives 10 jobs through the real routes: enquiry → quote → approval → acceptance → booking → completion → invoice → approval → issue → payment. |
| Simulated payments | Recorded through the normal `/api/saas/payments/record` route (method card terminal / bank transfer, note "SIMULATED"); receipts are numbered (R-2026-000n). Card/PayPal requests are refused ("Connect Stripe first") and the fence blocks any provider call. |
| Roles | Alpha owner (full), Alpha employee (no Money/finance), Beta owner (separate tenant). |
| Founder Console | `/office/` via the preserved Operator sign-in link and a per-launch synthetic admin key. |

## Owner instructions (phone)

1. On the laptop, in the worktree, start the demo (it keeps running until stopped):
   `node scripts/demo/launch.mjs` (add `--erase` to delete the synthetic data when it stops).
2. Open the private access card it names: `/tmp/oprun-demo-<id>/ACCESS.txt` (mode 0600). It holds the https address, the
   demo access code, the business password and the synthetic admin key for this launch only.
3. On the phone (Wi-Fi or mobile data) open the https address, type the demo access code (spaces and lower case are
   fine), then sign in as `owner.alpha@preview.invalid`, `employee.alpha@preview.invalid` or
   `owner.beta@preview.invalid` with the business password. First sign-in asks to accept the terms.
4. Founder Console: on the sign-in page tap **Operator sign-in**, paste the synthetic admin key.
5. Stop: Ctrl+C in the launcher window, or `kill <launcher pid>` (in `access.json`). The address, code, passwords and key
   all stop working; a new launch issues new ones.

The laptop must stay on and awake (WSL running) for the address to work.

## Verification

* `scripts/demo-profile.test.mjs` (part of `npm test`): fence refuses to load outside the profile; every outbound path
  blocked and listen pinned to loopback; gate code/cookie/expiry/tamper/rate-limit/webhook/label/cookie stripping; a
  complete launch with provider-looking variables in the launching shell (they never reach the server), then all live
  checks below, then `--erase` removes the data.
* `scripts/demo/verify.mjs <demo-root>`: 24 live checks through the gate (gate, authentication, workflow, simulated
  payments, cross-tenant refusal by id and by `X-Organisation-Id`, employee 403 on payments and finance, Founder Console
  sign-in and platform views, operator routes refusing business sessions, fence active with counts).
* `scripts/demo/screenshots.mjs <demo-root> <dir>`: phone (iPhone 13 emulation) and laptop screenshots through the
  public tunnel and gate.

## Limits and residual risks (owner decisions)

* The quick tunnel gives a public address. Access depends on the 100-bit access code plus the business password or
  admin key; the address itself is random but not secret. For a private-network alternative (no public address), the
  owner can install Tailscale on the laptop and phone and sign in; that needs the owner's own account and devices.
* Quick tunnels carry no uptime guarantee and end when the launcher stops or the laptop sleeps.
* Operator MFA is not configured for the synthetic admin key (the gate code is the extra factor).
* Synthetic data only; no backups by design.
