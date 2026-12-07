# CENTRAL-150/151: private, commercially permitted remote access to the synthetic demo

Supersedes the CENTRAL-149 public quick tunnel and the CENTRAL-150 Tailscale proposal. Production remains HOLD.

## What was withdrawn
- CENTRAL-149 Cloudflare quick tunnel: stopped (the address now returns HTTP 530). The demo directory holding the
  disclosed access code, business password and admin key was deleted, so those values no longer work anywhere.
- Tailscale: never signed in, stopped and deleted. Its Personal plan is not for commercial use, so it cannot carry
  OPRUN business use without a paid plan.

## Licensing reconciliation (checked 2026-12-07)
| Option | Cost | Commercial use | Outcome |
|---|---|---|---|
| Tailscale Personal | free | not permitted (personal use only) | excluded |
| Cloudflare Zero Trust Free | free, up to 50 users | permitted | needs a domain on Cloudflare and payment details on file: owner decision |
| Microsoft Dev Tunnels | free (5 GB/user/month, 10 tunnels) | EULA licenses use to develop and test your applications, and 1(d) expressly includes demonstrating them | chosen |

Dev Tunnels residuals the owner should know: the service is a public preview with no SLA and Microsoft describes it
as for ad hoc testing and development, not production workloads; EULA 1(a) ties the licence to use with Visual
Studio and successor Microsoft products and services; 5(f) forbids offering it as a stand-alone service or combining it
with an application for others to use. Use here is limited to the owner demonstrating a synthetic profile to
themselves and Central, which is the demonstration use in 1(d). It is not to be used for customers or production.

## Security design
- The tunnel is private (no anonymous access). Microsoft lets only the tunnel creator through, after Microsoft or
  GitHub sign-in on each device.
- Only the access gate port (38150) is forwarded; the OPRUN server stays on 127.0.0.1:38149.
- Relay mode in `scripts/demo/gate.mjs` refuses every request whose first `X-Forwarded-Host` is not the tunnel host,
  so nothing on the laptop network can use the gate directly. The access code is not used in this mode.
- Fresh demo credentials are generated at each launch and shown only at `https://<tunnel>/__demo/card`, behind the
  Microsoft sign-in, with `Cache-Control: no-store`. They are never written to chat, the repository or memory.
- The 15 screenshots are served at `https://<tunnel>/__demo/screenshots` and are on the laptop under
  `~/oprun-engineering/durable-tmp/central149-demo/screenshots` (Windows: `\\wsl$\<distro>\home\...`).
- The outbound fence, isolated preview mode and synthetic workflows from CENTRAL-149 are unchanged.
- Disk guard: the launcher refuses to start with less than 2.5 GiB free on Windows C: (threshold 2 GiB).

## Procedure
1. Owner, once: sign in to the Dev Tunnels CLI on the laptop with the device code the engineer provides
   (https://login.microsoft.com/device). Use the owner's own Microsoft account.
2. Engineer: `devtunnel create --expiration 7d`, `devtunnel port create -p 38150`, `devtunnel access list`
   (must show no anonymous entry), `devtunnel host`, then
   `node scripts/demo/launch.mjs --relay-url https://<id>-38150.<region>.devtunnels.ms --screenshots <dir> --erase`.
3. Owner's phone (any network, including mobile data): open the tunnel address, sign in with the same Microsoft
   account, accept the Microsoft warning page once, then open `/__demo/card` for that launch's credentials and
   `/__demo/screenshots` for the screenshots. Sign in to the business app at `/saas/sign-in.html` and to the synthetic
   Founder Console through the Operator link.
4. Stop: Ctrl+C the launcher (or stop its PID) and `devtunnel delete <id>`; the credentials die with the launch.
