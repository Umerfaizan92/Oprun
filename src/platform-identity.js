// Platform staff never authenticate via business memberships or the legacy founder key.
import crypto from "node:crypto";
import { z } from "zod";
import QRCode from "qrcode";
import { createIntegrationRuntime } from "./integration-runtime.js";
export const PLATFORM_SECTIONS = [
  "overview",
  "subscribers",
  "billing",
  "support",
  "team",
  "marketing",
  "operations",
  "security",
  "founder",
];
export const PLATFORM_ACTIONS = [
  "read",
  "create",
  "edit",
  "approve",
  "send",
  "publish",
  "delete",
  "export",
];
export const PLATFORM_ROLES = {
  admin: [
    "overview",
    "subscribers",
    "billing",
    "support",
    "team",
    "marketing",
    "operations",
    "security",
  ],
  billing: ["overview", "subscribers", "billing"],
  support: ["overview", "support"],
  marketing: ["marketing"],
  maintenance: ["overview", "operations"],
};
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export function createPlatformIdentity({
  db,
  env,
  validTotp,
  readOperatorSharedState,
  founderAuthenticate,
  audit,
  onFounderLogout = () => {},
}) {
  const vault = createIntegrationRuntime({ env });
  // CENTRAL-269: staff sign-in codes are consumed atomically and accepted once.
  db.exec(`CREATE TABLE IF NOT EXISTS platform_totp_used(user_id TEXT NOT NULL,code_hash TEXT NOT NULL,used_at TEXT NOT NULL,PRIMARY KEY(user_id,code_hash));`);
  const consumeStaffCode = (u, code) => {
    if (!/^\d{6}$/.test(String(code || "")) || !validTotp(vault.decryptBundle(u.totp_secret).secret, String(code))) return false;
    db.prepare("DELETE FROM platform_totp_used WHERE used_at<?").run(new Date(Date.now() - 120000).toISOString());
    return db.prepare("INSERT OR IGNORE INTO platform_totp_used(user_id,code_hash,used_at) VALUES (?,?,?)").run(u.id, sha(u.id + ":" + code), new Date().toISOString()).changes === 1;
  };
  db.exec(`CREATE TABLE IF NOT EXISTS platform_users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT NULL,totp_secret TEXT NOT NULL,role TEXT NOT NULL,grants_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',revision INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS platform_notification_reads(user_id TEXT NOT NULL,event_id INTEGER NOT NULL,read_at TEXT NOT NULL,PRIMARY KEY(user_id,event_id));
 CREATE TABLE IF NOT EXISTS platform_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES platform_users(id),expires_at TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS platform_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,section TEXT NOT NULL,entity_id TEXT,created_at TEXT NOT NULL,previous_hash TEXT NOT NULL,hash TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS platform_audit_no_update BEFORE UPDATE ON platform_audit BEGIN SELECT RAISE(ABORT,'Append-only platform audit'); END;
 CREATE TRIGGER IF NOT EXISTS platform_audit_no_delete BEFORE DELETE ON platform_audit BEGIN SELECT RAISE(ABORT,'Append-only platform audit'); END;`);
  const hashPassword = (p, s) => crypto.scryptSync(p, s, 64).toString("hex");
  function log(actor, action, section, entity = "") {
    db.transaction(() => {
      const prev =
          db
            .prepare("SELECT hash FROM platform_audit ORDER BY id DESC LIMIT 1")
            .get()?.hash || "",
        at = new Date().toISOString(),
        h = sha(JSON.stringify([prev, actor, action, section, entity, at]));
      db.prepare(
        "INSERT INTO platform_audit(actor,action,section,entity_id,created_at,previous_hash,hash) VALUES (?,?,?,?,?,?,?)",
      ).run(actor, action, section, entity, at, prev, h);
    })();
    audit?.(actor, action, section, entity);
  }
  function readToken(req) {
    const h = req.get("x-platform-session");
    if (h) return h;
    const c = String(req.headers.cookie || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("sp_operator="));
    return c ? c.slice(12) : "";
  }
  function identity(req, res, next) {
    res.set("Cache-Control", "no-store");
    if (req.get("x-admin-key") && readToken(req)) {
      return res.status(403).json({
        ok: false,
        code: "PLATFORM_CREDENTIAL_CONFLICT",
        error: "Conflicting operator credentials. Sign in again.",
      });
    }
    if (req.get("x-admin-key"))
      return founderAuthenticate(req, res, () => {
        req.platform = {
          id: "founder",
          name: "Founder",
          role: "founder",
          grants: ["*"],
        };
        next();
      });
    const token = readToken(req),
      u =
        token &&
        db
          .prepare(
            `SELECT u.id,u.email,u.name,u.role,u.grants_json,u.revision FROM platform_sessions s JOIN platform_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.status='active'`,
          )
          .get(sha(token), new Date().toISOString());
    if (!u)
      return res
        .status(401)
        .json({
          ok: false,
          error: "Platform sign-in required.",
          code: token ? "PLATFORM_SESSION_INVALID" : "PLATFORM_SESSION_MISSING",
        });
    let grants = [];
    try {
      grants = JSON.parse(u.grants_json);
    } catch {}
    req.platform = { ...u, grants };
    next();
  }
  // Re-read an individual session at the receipt transaction boundary.
  // Founder fallback and tenant or machine sessions cannot mint this proof.
  function receiptPrincipal(req) {
    if (req.get("x-admin-key") || !req.platform?.id || req.platform.id === "founder") return null;
    const token = readToken(req);
    const row = token && db.prepare(`SELECT u.id,u.role,s.expires_at FROM platform_sessions s
      JOIN platform_users u ON u.id=s.user_id WHERE s.token_hash=? AND u.status='active'`)
      .get(sha(token));
    if (!row || row.id !== req.platform.id || (!Object.hasOwn(PLATFORM_ROLES, row.role) && row.role !== "custom")) return null;
    return { id: row.id, kind: "platform-individual", shared: false, expiresAt: Date.parse(row.expires_at) };
  }
  const can = (req, section, action = "read") =>
    req.platform?.role === "founder" ||
    (section !== "founder" &&
      req.platform?.grants?.includes(section + ".read") &&
      req.platform.grants.includes(section + "." + action));
  const permit =
    (section, action = "read") =>
    (req, res, next) => {
      if (!can(req, section, action)) {
        log(req.platform.id, "access.denied", section);
        return res
          .status(403)
          .json({
            ok: false,
            error: "This platform action has not been granted to you.",
          });
      }
      log(req.platform.id, "access." + action, section);
      next();
    };
  const founder = permit("founder");
  function install(app, { limiter }) {
    // Cookie-authenticated mutations require a same-origin browser request. Header credentials remain usable by API clients.
    app.use("/api/operator", (req, res, next) => {
      if (
        !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        readToken(req) &&
        !req.get("x-platform-session")
      ) {
        let same = false;
        try {
          same =
            new URL(req.get("origin")).origin ===
            new URL(
              env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`,
            ).origin;
        } catch {}
        if (!same)
          return res
            .status(403)
            .json({ ok: false, error: "Same-origin request required." });
      }
      next();
    });
    app.post("/api/operator/staff/login", limiter, (req, res) => {
      const p = z
        .object({
          email: z.email(),
          password: z.string().max(200),
          code: z.string().regex(/^\d{6}$/),
        })
        .strict()
        .safeParse(req.body);
      if (!p.success)
        return res
          .status(400)
          .json({
            ok: false,
            error: "Enter email, password and authenticator code.",
          });
      const u = db
          .prepare(
            "SELECT * FROM platform_users WHERE email=? AND status='active'",
          )
          .get(p.data.email.toLowerCase()),
        salt = u?.salt || "missing-user-placeholder",
        candidate = hashPassword(p.data.password, salt),
        expected = u?.password_hash || "0".repeat(128);
      if (
        !u ||
        !crypto.timingSafeEqual(
          Buffer.from(candidate),
          Buffer.from(expected),
        ) ||
        !consumeStaffCode(u, p.data.code)
      )
        return res
          .status(401)
          .json({
            ok: false,
            error: "Platform credentials could not be verified.",
          });
      const token = crypto.randomBytes(32).toString("base64url"),
        at = new Date().toISOString();
      db.prepare("DELETE FROM platform_sessions WHERE expires_at<=?").run(at);
      db.prepare("INSERT INTO platform_sessions VALUES (?,?,?,?)").run(
        sha(token),
        u.id,
        new Date(Date.now() + 8 * 3600000).toISOString(),
        at,
      );
      res.cookie("sp_operator", token, {
        httpOnly: true,
        secure: env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/api/operator",
        maxAge: 8 * 3600000,
      });
      log(u.id, "session.started", "security");
      res.json({ ok: true });
    });
    app.get("/api/operator/me", identity, (req, res) =>
      res.json({
        ok: true,
        user: {
          id: req.platform.id,
          name: req.platform.name,
          role: req.platform.role,
          grants: req.platform.grants,
        },
      }),
    );
    app.post("/api/operator/logout", identity, (req, res) => {
      db.prepare("DELETE FROM platform_sessions WHERE token_hash=?").run(
        sha(readToken(req)),
      );
      if (req.platform.role === "founder") onFounderLogout(req);
      res.clearCookie("sp_operator", { path: "/api/operator" });
      log(req.platform.id, "session.ended", "security");
      res.json({ ok: true });
    });
    app.get("/api/operator/staff", identity, founder, (req, res) =>
      res.json({
        ok: true,
        roles: PLATFORM_ROLES,
        sections: PLATFORM_SECTIONS,
        actions: PLATFORM_ACTIONS,
        users: db
          .prepare(
            "SELECT id,email,name,role,status,revision,grants_json,created_at FROM platform_users ORDER BY created_at DESC",
          )
          .all(),
      }),
    );
    const grantSchema = z
      .array(
        z
          .string()
          .refine((s) =>
            PLATFORM_SECTIONS.filter((x) => x !== "founder").some((x) =>
              PLATFORM_ACTIONS.some((a) => s === x + "." + a),
            ),
          ),
      )
      .max(64)
      .refine((g) =>
        g.every(
          (s) => s.endsWith(".read") || g.includes(s.split(".")[0] + ".read"),
        ),
      );
    app.post("/api/operator/staff", identity, founder, (req, res) => {
      const p = z
        .object({
          email: z.email(),
          name: z.string().trim().min(2).max(120),
          password: z.string().min(14).max(200),
          role: z.enum([
            "admin",
            "billing",
            "support",
            "marketing",
            "maintenance",
            "custom",
          ]),
          grants: grantSchema,
        })
        .strict()
        .safeParse(req.body);
      if (!p.success)
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Provide individual credentials and valid grants; every action needs view access.",
          });
      if (
        db
          .prepare("SELECT 1 FROM platform_users WHERE email=?")
          .get(p.data.email.toLowerCase())
      )
        return res
          .status(409)
          .json({
            ok: false,
            error: "A platform identity already uses this email.",
          });
      const id = crypto.randomUUID(),
        salt = crypto.randomBytes(16).toString("hex"),
        alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
        totpSecret = Array.from(
          crypto.randomBytes(32),
          (b) => alphabet[b % 32],
        ).join("");
      db.prepare(
        "INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        p.data.email.toLowerCase(),
        p.data.name,
        hashPassword(p.data.password, salt),
        salt,
        JSON.stringify(vault.encryptBundle({ secret: totpSecret })),
        p.data.role,
        JSON.stringify(p.data.grants),
        new Date().toISOString(),
      );
      log(req.platform.id, "staff.created", "founder", id);
      res
        .status(201)
        .json({
          ok: true,
          id,
          totp_secret: totpSecret,
          note: "Shown once. Transfer credentials privately and configure the staff authenticator before sign-in.",
        });
    });
    app.put("/api/operator/staff/:id", identity, founder, (req, res) => {
      const p = z
        .object({
          revision: z.number().int().positive(),
          grants: grantSchema,
          status: z.enum(["active", "suspended"]),
        })
        .strict()
        .safeParse(req.body);
      if (!p.success)
        return res
          .status(400)
          .json({
            ok: false,
            error: "Provide revision, status and valid grants.",
          });
      const r = db.transaction(() => {
        const r = db
          .prepare(
            "UPDATE platform_users SET grants_json=?,status=?,revision=revision+1 WHERE id=? AND revision=? AND role!='founder'", // the individual Founder account is managed only by its own enrolment and recovery
          )
          .run(
            JSON.stringify(p.data.grants),
            p.data.status,
            req.params.id,
            p.data.revision,
          );
        if (r.changes) {
          db.prepare("DELETE FROM platform_sessions WHERE user_id=?").run(
            req.params.id,
          );
          log(
            req.platform.id,
            "staff.access_changed",
            "founder",
            req.params.id,
          );
        }
        return r;
      })();
      if (!r.changes)
        return res
          .status(409)
          .json({ ok: false, error: "Staff access changed. Reload." });
      res.json({ ok: true });
    });
    app.get("/api/operator/notifications", identity, (req, res) => {
      const events = db
        .prepare(
          "SELECT a.id,a.action,a.section,a.created_at,r.read_at FROM platform_audit a LEFT JOIN platform_notification_reads r ON r.event_id=a.id AND r.user_id=? ORDER BY a.id DESC LIMIT 200",
        )
        .all(req.platform.id)
        .filter((e) => can(req, e.section))
        .slice(0, 50);
      res.json({ ok: true, events });
    });
    app.post("/api/operator/notifications/read", identity, (req, res) => {
      const p = z
        .object({ ids: z.array(z.number().int().positive()).max(50) })
        .strict()
        .safeParse(req.body);
      if (!p.success)
        return res
          .status(400)
          .json({ ok: false, error: "Choose valid notifications." });
      const put = db.prepare(
        "INSERT OR IGNORE INTO platform_notification_reads VALUES (?,?,?)",
      );
      db.transaction(() => {
        for (const id of p.data.ids) {
          const event = db
            .prepare("SELECT section FROM platform_audit WHERE id=?")
            .get(id);
          if (event && can(req, event.section))
            put.run(req.platform.id, id, new Date().toISOString());
        }
      })();
      res.json({ ok: true });
    });
    app.get("/api/operator/audit", identity, permit("security"), (req, res) =>
      res.json({
        ok: true,
        events: db
          .prepare("SELECT * FROM platform_audit ORDER BY id DESC LIMIT 200")
          .all(),
      }),
    );
  }
  // CENTRAL-263/264: individual Founder authentication and the safe retirement of shared-key human sign-in.
  // 1. While signed in the current way, the Founder enrols an individual account (email, password, own authenticator).
  // 2. The account becomes active only after a code from the new authenticator is confirmed; ten single-use recovery
  //    codes are shown once (stored as hashes).
  // 3. Signed in individually, the Founder may retire shared-key human sign-in (fresh authenticator code required,
  //    recovery codes must exist). Machine use of the key is unchanged. Reinstating it is possible from the individual
  //    account, and OPERATOR_SHARED_KEY_BREAK_GLASS=1 in the server settings reopens it if the Founder is ever locked out.
  db.exec(`CREATE TABLE IF NOT EXISTS platform_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_by TEXT,updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS platform_recovery_codes(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES platform_users(id),code_hash TEXT NOT NULL,used_at TEXT,created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_platform_recovery_user ON platform_recovery_codes(user_id,used_at);
    CREATE TABLE IF NOT EXISTS platform_mfa_resets(user_id TEXT PRIMARY KEY REFERENCES platform_users(id),secret_enc TEXT NOT NULL,expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS platform_totp_used(user_id TEXT NOT NULL,code_hash TEXT NOT NULL,used_at TEXT NOT NULL,PRIMARY KEY(user_id,code_hash));`);
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const newSecret = () => Array.from(crypto.randomBytes(32), (b) => B32[b % 32]).join("");
  const otpauth = (email, secret) => `otpauth://totp/${encodeURIComponent("OPRUN CENTRAL:" + email)}?secret=${secret}&issuer=${encodeURIComponent("OPRUN CENTRAL")}&period=30&digits=6`;
  const setting = (k) => db.prepare("SELECT value FROM platform_settings WHERE key=?").get(k)?.value || null;
  const setSetting = (k, v, by) => db.prepare("INSERT INTO platform_settings(key,value,updated_by,updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at").run(k, v, by, new Date().toISOString());
  // Invalidate pre-upgrade historical sessions on installations
  // with an existing shared-key retirement or reinstatement record.
  db.prepare(`
    INSERT OR IGNORE INTO platform_settings
      (key, value, updated_by, updated_at)
    SELECT ?, ?, ?, ?
    WHERE EXISTS (
      SELECT 1 FROM platform_settings
      WHERE key = 'shared_key_human_login'
    )
  `).run(
    "shared_key_session_generation",
    crypto.randomBytes(32).toString("hex"),
    "system-migration",
    new Date().toISOString()
  );
  // Rotate historical sessions whenever emergency access changes.
  db.transaction(() => {
    const mode = env.OPERATOR_SHARED_KEY_BREAK_GLASS === "1"
      ? "enabled"
      : "disabled";

    const previous = setting("shared_key_break_glass_mode");

    if (previous !== mode) {
      if (previous !== null || mode === "enabled") {
        setSetting(
          "shared_key_session_generation",
          crypto.randomBytes(32).toString("hex"),
          "system-break-glass"
        );
      }

      setSetting(
        "shared_key_break_glass_mode",
        mode,
        "system-break-glass"
      );
    }
  }).immediate();
  // A code is accepted once: replaying a seen code within its validity window is refused.
  function freshCode(userId, secret, code) {
    if (!/^\d{6}$/.test(String(code || "")) || !validTotp(secret, String(code))) return false;
    const h = sha(userId + ":" + code), cutoff = new Date(Date.now() - 120000).toISOString();
    db.prepare("DELETE FROM platform_totp_used WHERE used_at<?").run(cutoff);
    return db.prepare("INSERT OR IGNORE INTO platform_totp_used(user_id,code_hash,used_at) VALUES (?,?,?)").run(userId, h, new Date().toISOString()).changes === 1;
  }
  function issueRecoveryCodes(userId) {
    const codes = Array.from({ length: 10 }, () => Array.from(crypto.randomBytes(10), (b) => B32[b % 32]).join("").replace(/(.{5})(?=.)/g, "$1-"));
    const at = new Date().toISOString();
    db.transaction(() => {
      db.prepare("DELETE FROM platform_recovery_codes WHERE user_id=?").run(userId);
      for (const c of codes) db.prepare("INSERT INTO platform_recovery_codes(id,user_id,code_hash,created_at) VALUES (?,?,?,?)").run(crypto.randomUUID(), userId, sha("recovery:" + c.replace(/-/g, "")), at);
    })();
    return codes;
  }
  const recoveryLeft = (userId) => db.prepare("SELECT COUNT(*) n FROM platform_recovery_codes WHERE user_id=? AND used_at IS NULL").get(userId).n;
  const individualFounder = () => db.prepare("SELECT id,email,name,status FROM platform_users WHERE role='founder' ORDER BY created_at LIMIT 1").get();
  const sharedKeyStatus = () => {
    try {
      const state = readOperatorSharedState();

      return {
        shared_key_human_login: state.retired
          ? "retired"
          : "enabled",
        break_glass_active:
          env.OPERATOR_SHARED_KEY_BREAK_GLASS === "1"
      };
    } catch {
      return {
        shared_key_human_login: "unavailable",
        break_glass_active: false
      };
    }
  };

  const sharedKeyRetired = () =>
    sharedKeyStatus().shared_key_human_login !== "enabled";
  const isIndividualFounder = (req) => req.platform?.role === "founder" && req.platform.id !== "founder" && !req.get("x-admin-key");
  // Individual Founder plus a fresh authenticator code (each code accepted once). Used by Founder-only controls elsewhere.
  const founderStepUp = (req) => { if (!isIndividualFounder(req)) return null; const u = db.prepare("SELECT * FROM platform_users WHERE id=? AND role='founder' AND status='active'").get(req.platform.id); return u && freshCode(u.id, vault.decryptBundle(u.totp_secret).secret, req.body?.code) ? u : null; };
  const checkPassword = (u, password) => { const a = Buffer.from(hashPassword(String(password || ""), u?.salt || "missing-user-placeholder")), b = Buffer.from(u?.password_hash || "0".repeat(128)); return Boolean(u) && a.length === b.length && crypto.timingSafeEqual(a, b); };

  function installFounderIdentity(app, { limiter }) {
    app.get("/api/operator/founder-identity", identity, founder, (req, res) => {
      const f = individualFounder();
      res.json({ ok: true, individual_founder: f ? { email: f.email, name: f.name, status: f.status } : null, signed_in_individually: isIndividualFounder(req), recovery_codes_remaining: f ? recoveryLeft(f.id) : 0, ...sharedKeyStatus() });
    });
    app.post("/api/operator/founder-identity/enrol", limiter, identity, founder, async (req, res) => {
      const p = z.object({ email: z.email(), name: z.string().trim().min(2).max(120), password: z.string().min(14).max(200) }).strict().safeParse(req.body);
      if (!p.success) return res.status(400).json({ ok: false, error: "Enter your email, your full name and a password of at least 14 characters." });
      const existing = individualFounder();
      if (existing && existing.status === "active") return res.status(409).json({ ok: false, error: "An individual Founder account already exists. Use account recovery to replace its authenticator." });
      if (db.prepare("SELECT 1 FROM platform_users WHERE email=? AND role!='founder'").get(p.data.email.toLowerCase())) return res.status(409).json({ ok: false, error: "That email is used by a staff account." });
      const id = existing?.id || crypto.randomUUID(), salt = crypto.randomBytes(16).toString("hex"), secret = newSecret();
      if (existing) db.prepare("UPDATE platform_users SET email=?,name=?,password_hash=?,salt=?,totp_secret=?,status='pending_mfa',revision=revision+1 WHERE id=?").run(p.data.email.toLowerCase(), p.data.name, hashPassword(p.data.password, salt), salt, JSON.stringify(vault.encryptBundle({ secret })), id);
      else db.prepare("INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at) VALUES (?,?,?,?,?,?,'founder','[\"*\"]','pending_mfa',?)").run(id, p.data.email.toLowerCase(), p.data.name, hashPassword(p.data.password, salt), salt, JSON.stringify(vault.encryptBundle({ secret })), new Date().toISOString());
      log(req.platform.id, "founder_identity.enrolment_started", "founder", id);
      res.status(201).json({ ok: true, otpauth_uri: otpauth(p.data.email.toLowerCase(), secret), secret, qr_svg: await QRCode.toString(otpauth(p.data.email.toLowerCase(), secret), { type: "svg", errorCorrectionLevel: "M", margin: 1 }), note: "Add this to your authenticator app, then confirm a code. Shown once; the account stays inactive until confirmed." });
    });
    app.post("/api/operator/founder-identity/confirm", limiter, identity, founder, (req, res) => {
      const f = db.prepare("SELECT * FROM platform_users WHERE role='founder' AND status='pending_mfa'").get();
      if (!f) return res.status(409).json({ ok: false, error: "There is no Founder enrolment waiting for confirmation." });
      if (!freshCode(f.id, vault.decryptBundle(f.totp_secret).secret, req.body?.code)) return res.status(401).json({ ok: false, error: "That code is not right. Check the time on your phone and use the next code." });
      db.prepare("UPDATE platform_users SET status='active',revision=revision+1 WHERE id=?").run(f.id);
      const codes = issueRecoveryCodes(f.id);
      log(req.platform.id, "founder_identity.activated", "founder", f.id);
      res.json({ ok: true, recovery_codes: codes, note: "Store these recovery codes offline. Each works once. They are not shown again." });
    });
    // Any individual platform account can replace its recovery codes with a fresh authenticator code.
    app.post("/api/operator/me/recovery-codes", limiter, identity, (req, res) => {
      if (!req.platform?.id || req.platform.id === "founder" || req.get("x-admin-key")) return res.status(403).json({ ok: false, error: "Sign in with your individual account first." });
      const u = db.prepare("SELECT * FROM platform_users WHERE id=? AND status='active'").get(req.platform.id);
      if (!u || !freshCode(u.id, vault.decryptBundle(u.totp_secret).secret, req.body?.code)) return res.status(401).json({ ok: false, error: "That code is not right." });
      const codes = issueRecoveryCodes(u.id);
      log(u.id, "security.recovery_codes_issued", "security", u.id);
      res.json({ ok: true, recovery_codes: codes });
    });
    // Lost authenticator: password + one recovery code starts a reset; a code from the new authenticator finishes it.
    // Every session of that account ends when the reset completes.
    app.post("/api/operator/recover", limiter, (req, res) => {
      res.set("Cache-Control", "no-store");
      const p = z.object({ email: z.email(), password: z.string().max(200), recovery_code: z.string().trim().min(10).max(40) }).strict().safeParse(req.body);
      const fail = () => res.status(401).json({ ok: false, error: "Those recovery details could not be verified." });
      if (!p.success) return fail();
      const u = db.prepare("SELECT * FROM platform_users WHERE email=? AND status='active'").get(p.data.email.toLowerCase());
      if (!checkPassword(u, p.data.password)) return fail();
      const rc = db.prepare("SELECT id FROM platform_recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL").get(u.id, sha("recovery:" + p.data.recovery_code.toUpperCase().replace(/-/g, "")));
      if (!rc) { log(u.id, "security.recovery_failed", "security", u.id); return fail(); }
      db.prepare("UPDATE platform_recovery_codes SET used_at=? WHERE id=?").run(new Date().toISOString(), rc.id);
      const secret = newSecret();
      db.prepare("INSERT INTO platform_mfa_resets(user_id,secret_enc,expires_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET secret_enc=excluded.secret_enc,expires_at=excluded.expires_at").run(u.id, JSON.stringify(vault.encryptBundle({ secret })), new Date(Date.now() + 15 * 60000).toISOString());
      log(u.id, "security.recovery_started", "security", u.id);
      res.json({ ok: true, otpauth_uri: otpauth(u.email, secret), secret, recovery_codes_remaining: recoveryLeft(u.id), note: "Add this to your new authenticator and confirm a code within 15 minutes." });
    });
    app.post("/api/operator/recover/confirm", limiter, (req, res) => {
      res.set("Cache-Control", "no-store");
      const p = z.object({ email: z.email(), password: z.string().max(200), code: z.string().regex(/^\d{6}$/) }).strict().safeParse(req.body);
      const fail = () => res.status(401).json({ ok: false, error: "That could not be verified. Start recovery again if the 15 minutes have passed." });
      if (!p.success) return fail();
      const u = db.prepare("SELECT * FROM platform_users WHERE email=? AND status='active'").get(p.data.email.toLowerCase());
      if (!checkPassword(u, p.data.password)) return fail();
      const r = db.prepare("SELECT * FROM platform_mfa_resets WHERE user_id=? AND expires_at>?").get(u.id, new Date().toISOString());
      if (!r) return fail();
      const secret = vault.decryptBundle(r.secret_enc).secret;
      if (!freshCode(u.id, secret, p.data.code)) return fail();
      db.transaction(() => {
        db.prepare("UPDATE platform_users SET totp_secret=?,revision=revision+1 WHERE id=?").run(JSON.stringify(vault.encryptBundle({ secret })), u.id);
        db.prepare("DELETE FROM platform_mfa_resets WHERE user_id=?").run(u.id);
        db.prepare("DELETE FROM platform_sessions WHERE user_id=?").run(u.id);
      })();
      log(u.id, "security.authenticator_replaced", "security", u.id);
      res.json({ ok: true, note: "Your authenticator was replaced and every earlier session was signed out." });
    });
    const switchSharedKey = (value, action) => (req, res) => {
      if (!isIndividualFounder(req)) return res.status(403).json({ ok: false, error: "Sign in with your individual Founder account to change this." });
      const u = db.prepare("SELECT * FROM platform_users WHERE id=? AND role='founder' AND status='active'").get(req.platform.id);
      if (!u || !freshCode(u.id, vault.decryptBundle(u.totp_secret).secret, req.body?.code)) return res.status(401).json({ ok: false, error: "Enter a current code from your authenticator." });
      if (value === "retired" && recoveryLeft(u.id) < 1) return res.status(409).json({ ok: false, error: "Create recovery codes first, so you can never be locked out." });
          db.transaction(() => {
        setSetting("shared_key_human_login", value, u.id);
        setSetting(
          "shared_key_session_generation",
          crypto.randomBytes(32).toString("hex"),
          u.id
        );
      })();
      log(u.id, action, "founder", "shared_key_human_login");
      res.json({ ok: true, shared_key_human_login: value, machine_access: "unchanged" });
    };
    app.post("/api/operator/founder-identity/retire-shared-key", limiter, identity, founder, switchSharedKey("retired", "founder_identity.shared_key_retired"));
    app.post("/api/operator/founder-identity/reinstate-shared-key", limiter, identity, founder, switchSharedKey("enabled", "founder_identity.shared_key_reinstated"));
  }
  // ---- CENTRAL-269: individual staff identities, invitations, sessions and passkeys --------------------------------
  // Invitations replace Founder-set passwords: the invitee chooses their own password and enrols their own authenticator.
  // Passkeys use WebAuthn (ES256 or Ed25519), single-use challenges, origin and RP checks, user verification and counters.
  db.exec(`CREATE TABLE IF NOT EXISTS platform_staff_invites(id TEXT PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,email TEXT NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,grants_json TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL,expires_at TEXT NOT NULL,user_id TEXT,accepted_at TEXT,revoked_at TEXT);
    CREATE TABLE IF NOT EXISTS platform_passkeys(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES platform_users(id),public_key_jwk TEXT NOT NULL,alg INTEGER NOT NULL,sign_count INTEGER NOT NULL DEFAULT 0,name TEXT NOT NULL,created_at TEXT NOT NULL,last_used_at TEXT);
    CREATE TABLE IF NOT EXISTS platform_webauthn_challenges(challenge TEXT PRIMARY KEY,purpose TEXT NOT NULL,user_id TEXT,expires_at TEXT NOT NULL);`);
  const b64u = (b) => Buffer.from(b).toString("base64url");
  const STAFF_ROLES = ["admin", "billing", "support", "marketing", "maintenance", "custom"];
  const ACCESS_GRANTS = z.array(z.string().refine((s) => PLATFORM_SECTIONS.filter((x) => x !== "founder").some((x) => PLATFORM_ACTIONS.some((a) => s === x + "." + a)))).max(64)
    .refine((g) => g.every((s) => s.endsWith(".read") || g.includes(s.split(".")[0] + ".read")));
  const individual = (req) => req.platform && req.platform.id !== "founder" && !req.get("x-admin-key");
  function relyingParty(req) {
    const base = env.PUBLIC_BASE_URL || (env.NODE_ENV === "production" ? "" : `${req.protocol}://${req.get("host")}`);
    try { const u = new URL(base); return { origin: u.origin, id: u.hostname }; } catch { return null; }
  }
  function cbor(buf) {
    let i = 0;
    const rd = () => {
      const ib = buf[i++], mt = ib >> 5, ai = ib & 31; let n = ai;
      if (ai === 24) n = buf[i++]; else if (ai === 25) { n = buf.readUInt16BE(i); i += 2; } else if (ai === 26) { n = buf.readUInt32BE(i); i += 4; } else if (ai > 26) throw new Error("cbor");
      if (mt === 0) return n; if (mt === 1) return -1 - n;
      if (mt === 2) { const b = buf.subarray(i, i + n); i += n; return b; }
      if (mt === 3) { const s = buf.subarray(i, i + n).toString("utf8"); i += n; return s; }
      if (mt === 4) { const a = []; for (let k = 0; k < n; k++) a.push(rd()); return a; }
      if (mt === 5) { const m = new Map(); for (let k = 0; k < n; k++) { const key = rd(); m.set(key, rd()); } return m; }
      if (mt === 7 && ai === 20) return false; if (mt === 7 && ai === 21) return true; if (mt === 7 && ai === 22) return null;
      throw new Error("cbor");
    };
    const value = rd(); return { value, length: i };
  }
  function coseToJwk(m) {
    if (m.get(1) === 2 && m.get(3) === -7 && m.get(-1) === 1) return { alg: -7, jwk: { kty: "EC", crv: "P-256", x: b64u(m.get(-2)), y: b64u(m.get(-3)) } };
    if (m.get(1) === 1 && m.get(3) === -8 && m.get(-1) === 6) return { alg: -8, jwk: { kty: "OKP", crv: "Ed25519", x: b64u(m.get(-2)) } };
    throw new Error("Unsupported passkey algorithm.");
  }
  function newChallenge(purpose, userId) {
    const c = b64u(crypto.randomBytes(32)), at = Date.now();
    db.prepare("DELETE FROM platform_webauthn_challenges WHERE expires_at<?").run(new Date(at).toISOString());
    db.prepare("INSERT INTO platform_webauthn_challenges(challenge,purpose,user_id,expires_at) VALUES (?,?,?,?)").run(c, purpose, userId || null, new Date(at + 300000).toISOString());
    return c;
  }
  // Atomic single use: the challenge row is deleted as it is read.
  const takeChallenge = (c, purpose) => db.prepare("DELETE FROM platform_webauthn_challenges WHERE challenge=? AND purpose=? AND expires_at>? RETURNING user_id").get(String(c || ""), purpose, new Date().toISOString());
  function checkClient(req, clientDataJSON, type, purpose) {
    const rp = relyingParty(req); if (!rp) throw new Error("Passkeys need PUBLIC_BASE_URL.");
    const raw = Buffer.from(String(clientDataJSON || ""), "base64url"), cd = JSON.parse(raw.toString("utf8"));
    if (cd.type !== type || cd.origin !== rp.origin || cd.crossOrigin === true) throw new Error("Passkey response is not for this site.");
    const ch = takeChallenge(cd.challenge, purpose); if (!ch) throw new Error("Passkey request expired. Try again.");
    return { rp, raw, challengeUser: ch.user_id };
  }
  function parseAuthData(ad, rp) {
    if (ad.length < 37 || !ad.subarray(0, 32).equals(crypto.createHash("sha256").update(rp.id).digest())) throw new Error("Passkey is for another site.");
    const flags = ad[32]; if (!(flags & 0x01) || !(flags & 0x04)) throw new Error("The passkey must verify you (biometric or PIN).");
    return { flags, count: ad.readUInt32BE(33) };
  }
  function openSession(res, userId, how) {
    const token = crypto.randomBytes(32).toString("base64url"), at = new Date().toISOString();
    db.prepare("DELETE FROM platform_sessions WHERE expires_at<=?").run(at);
    db.prepare("INSERT INTO platform_sessions VALUES (?,?,?,?)").run(sha(token), userId, new Date(Date.now() + 8 * 3600000).toISOString(), at);
    res.cookie("sp_operator", token, { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "strict", path: "/api/operator", maxAge: 8 * 3600000 });
    log(userId, "session.started." + how, "security");
  }
  const stepUp = (req) => { const u = db.prepare("SELECT * FROM platform_users WHERE id=? AND status='active'").get(req.platform.id); return u && freshCode(u.id, vault.decryptBundle(u.totp_secret).secret, req.body?.code) ? u : null; };
  function inviteFor(token) {
    return db.prepare("SELECT * FROM platform_staff_invites WHERE token_hash=? AND revoked_at IS NULL AND accepted_at IS NULL AND expires_at>?").get(sha(String(token || "")), new Date().toISOString());
  }

  function installAccess(app, { limiter }) {
    app.post("/api/operator/staff/invitations", identity, founder, (req, res) => {
      const p = z.object({ email: z.email(), name: z.string().trim().min(2).max(120), role: z.enum(STAFF_ROLES), grants: ACCESS_GRANTS }).strict().safeParse(req.body);
      if (!p.success) return res.status(400).json({ ok: false, error: "Provide a name, email, role and valid access; every action needs view access." });
      const email = p.data.email.toLowerCase();
      if (db.prepare("SELECT 1 FROM platform_users WHERE email=?").get(email)) return res.status(409).json({ ok: false, error: "A platform identity already uses this email." });
      db.prepare("UPDATE platform_staff_invites SET revoked_at=? WHERE email=? AND accepted_at IS NULL AND revoked_at IS NULL").run(new Date().toISOString(), email);
      const token = crypto.randomBytes(32).toString("base64url"), id = crypto.randomUUID(), at = new Date(), expires = new Date(at.getTime() + 72 * 3600000).toISOString();
      db.prepare("INSERT INTO platform_staff_invites(id,token_hash,email,name,role,grants_json,created_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?)").run(id, sha(token), email, p.data.name, p.data.role, JSON.stringify(p.data.grants), req.platform.id, at.toISOString(), expires);
      log(req.platform.id, "staff.invited", "team", id);
      const rp = relyingParty(req);
      res.status(201).json({ ok: true, id, expires_at: expires, invite_url: `${rp ? rp.origin : ""}/office/staff-invite.html#token=${token}`, note: "Share this link privately. It works once and expires in 72 hours. No email was sent." });
    });
    app.get("/api/operator/staff/invitations", identity, founder, (req, res) => res.json({ ok: true, invitations: db.prepare("SELECT id,email,name,role,created_at,expires_at,accepted_at,revoked_at FROM platform_staff_invites ORDER BY created_at DESC LIMIT 100").all() }));
    app.post("/api/operator/staff/invitations/:id/revoke", identity, founder, (req, res) => {
      const r = db.prepare("UPDATE platform_staff_invites SET revoked_at=? WHERE id=? AND accepted_at IS NULL AND revoked_at IS NULL").run(new Date().toISOString(), req.params.id);
      if (!r.changes) return res.status(404).json({ ok: false, error: "No open invitation with that id." });
      log(req.platform.id, "staff.invitation_revoked", "team", req.params.id); res.json({ ok: true });
    });
    app.post("/api/operator/staff/invitations/accept", limiter, async (req, res) => {
      const p = z.object({ token: z.string().min(20).max(200), password: z.string().min(14).max(200) }).strict().safeParse(req.body);
      if (!p.success) return res.status(400).json({ ok: false, error: "Choose a password of at least 14 characters." });
      const inv = inviteFor(p.data.token); if (!inv) return res.status(400).json({ ok: false, error: "This invitation is invalid, expired or already used." });
      if (db.prepare("SELECT 1 FROM platform_users WHERE email=? AND status!='pending_mfa'").get(inv.email)) return res.status(409).json({ ok: false, error: "This invitation has already been used." });
      const secret = newSecret(), salt = crypto.randomBytes(16).toString("hex"), at = new Date().toISOString();
      db.transaction(() => {
        db.prepare("DELETE FROM platform_users WHERE email=? AND status='pending_mfa' AND role!='founder'").run(inv.email);
        const uid = crypto.randomUUID();
        db.prepare("INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at) VALUES (?,?,?,?,?,?,?,?,'pending_mfa',?)").run(uid, inv.email, inv.name, hashPassword(p.data.password, salt), salt, JSON.stringify(vault.encryptBundle({ secret })), inv.role, inv.grants_json, at);
        db.prepare("UPDATE platform_staff_invites SET user_id=? WHERE id=?").run(uid, inv.id);
      }).immediate();
      log(inv.email, "staff.invitation_opened", "team", inv.id);
      const uri = otpauth(inv.email, secret);
      res.json({ ok: true, otpauth: uri, secret, qr_svg: await QRCode.toString(uri, { type: "svg", errorCorrectionLevel: "M", margin: 1 }), note: "Add this to your authenticator app, then enter a code to finish." });
    });
    app.post("/api/operator/staff/invitations/confirm", limiter, (req, res) => {
      const inv = inviteFor(req.body?.token); if (!inv || !inv.user_id) return res.status(400).json({ ok: false, error: "This invitation is invalid, expired or already used." });
      const u = db.prepare("SELECT * FROM platform_users WHERE id=? AND status='pending_mfa'").get(inv.user_id);
      if (!u || !freshCode(u.id, vault.decryptBundle(u.totp_secret).secret, req.body?.code)) return res.status(401).json({ ok: false, error: "Enter a current code from your authenticator." });
      let codes;
      db.transaction(() => {
        db.prepare("UPDATE platform_users SET status='active',revision=revision+1 WHERE id=?").run(u.id);
        db.prepare("UPDATE platform_staff_invites SET accepted_at=? WHERE id=?").run(new Date().toISOString(), inv.id);
        codes = issueRecoveryCodes(u.id);
      }).immediate();
      log(u.id, "staff.enrolled", "team", u.id);
      res.json({ ok: true, recovery_codes: codes, note: "Store these recovery codes offline. Each works once." });
    });

    // Sessions: see and end your own; the Founder can end anyone's.
    app.get("/api/operator/me/sessions", identity, (req, res) => {
      if (!individual(req)) return res.status(403).json({ ok: false, error: "Sign in with your individual account." });
      const cur = sha(readToken(req));
      res.json({ ok: true, sessions: db.prepare("SELECT token_hash,created_at,expires_at FROM platform_sessions WHERE user_id=? AND expires_at>? ORDER BY created_at DESC").all(req.platform.id, new Date().toISOString()).map((s) => ({ id: s.token_hash.slice(0, 12), created_at: s.created_at, expires_at: s.expires_at, current: s.token_hash === cur })) });
    });
    app.post("/api/operator/me/sessions/revoke-others", identity, (req, res) => {
      if (!individual(req)) return res.status(403).json({ ok: false, error: "Sign in with your individual account." });
      const n = db.prepare("DELETE FROM platform_sessions WHERE user_id=? AND token_hash!=?").run(req.platform.id, sha(readToken(req))).changes;
      log(req.platform.id, "sessions.revoked_others", "security", String(n)); res.json({ ok: true, ended: n });
    });
    app.post("/api/operator/staff/:id/revoke-sessions", identity, founder, (req, res) => {
      const n = db.prepare("DELETE FROM platform_sessions WHERE user_id=?").run(req.params.id).changes;
      log(req.platform.id, "sessions.revoked_for_staff", "security", req.params.id); res.json({ ok: true, ended: n });
    });

    // Passkeys.
    app.post("/api/operator/passkeys/register/options", identity, (req, res) => {
      if (!individual(req)) return res.status(403).json({ ok: false, error: "Sign in with your individual account to add a passkey." });
      const rp = relyingParty(req); if (!rp) return res.status(503).json({ ok: false, error: "Passkeys need the public site address configured." });
      const existing = db.prepare("SELECT id FROM platform_passkeys WHERE user_id=?").all(req.platform.id);
      res.json({ ok: true, publicKey: { challenge: newChallenge("register", req.platform.id), rp: { id: rp.id, name: "OPRUN CENTRAL" }, user: { id: b64u(req.platform.id), name: req.platform.email, displayName: req.platform.name },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -8 }], timeout: 300000, attestation: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "required" }, excludeCredentials: existing.map((c) => ({ type: "public-key", id: c.id })) } });
    });
    app.post("/api/operator/passkeys/register", limiter, identity, (req, res) => {
      if (!individual(req)) return res.status(403).json({ ok: false, error: "Sign in with your individual account to add a passkey." });
      const u = stepUp(req); if (!u) return res.status(401).json({ ok: false, error: "Enter a current code from your authenticator to add a passkey." });
      try {
        const r = req.body?.credential?.response || {};
        const { rp, challengeUser } = checkClient(req, r.clientDataJSON, "webauthn.create", "register");
        if (challengeUser !== u.id) throw new Error("Passkey request expired. Try again.");
        const att = cbor(Buffer.from(String(r.attestationObject || ""), "base64url")).value, ad = att.get("authData");
        if (!Buffer.isBuffer(ad)) throw new Error("Passkey response is incomplete.");
        const { flags, count } = parseAuthData(ad, rp); if (!(flags & 0x40)) throw new Error("Passkey response is incomplete.");
        const idLen = ad.readUInt16BE(53), credId = ad.subarray(55, 55 + idLen), key = coseToJwk(cbor(ad.subarray(55 + idLen)).value);
        if (b64u(credId) !== String(req.body.credential.id || "")) throw new Error("Passkey response is inconsistent.");
        if (db.prepare("SELECT 1 FROM platform_passkeys WHERE id=?").get(b64u(credId))) throw new Error("This passkey is already registered.");
        const name = String(req.body.name || "Passkey").trim().slice(0, 60) || "Passkey";
        db.prepare("INSERT INTO platform_passkeys(id,user_id,public_key_jwk,alg,sign_count,name,created_at) VALUES (?,?,?,?,?,?,?)").run(b64u(credId), u.id, JSON.stringify(key.jwk), key.alg, count, name, new Date().toISOString());
        log(u.id, "passkey.added", "security", b64u(credId).slice(0, 16));
        res.status(201).json({ ok: true });
      } catch (e) { res.status(400).json({ ok: false, error: e.message.length < 120 ? e.message : "The passkey could not be verified." }); }
    });
    app.get("/api/operator/passkeys", identity, (req, res) => res.json({ ok: true, passkeys: individual(req) ? db.prepare("SELECT id,name,created_at,last_used_at FROM platform_passkeys WHERE user_id=? ORDER BY created_at").all(req.platform.id) : [] }));
    app.post("/api/operator/passkeys/:id/remove", limiter, identity, (req, res) => {
      if (!individual(req)) return res.status(403).json({ ok: false, error: "Sign in with your individual account." });
      const u = stepUp(req); if (!u) return res.status(401).json({ ok: false, error: "Enter a current code from your authenticator." });
      const n = db.prepare("DELETE FROM platform_passkeys WHERE id=? AND user_id=?").run(req.params.id, u.id).changes;
      if (!n) return res.status(404).json({ ok: false, error: "Passkey not found." });
      log(u.id, "passkey.removed", "security", req.params.id.slice(0, 16)); res.json({ ok: true });
    });
    app.post("/api/operator/passkeys/login/options", limiter, (req, res) => {
      const rp = relyingParty(req); if (!rp) return res.status(503).json({ ok: false, error: "Passkeys are not available on this address." });
      res.json({ ok: true, publicKey: { challenge: newChallenge("login", null), rpId: rp.id, timeout: 300000, userVerification: "required" } });
    });
    app.post("/api/operator/passkeys/login", limiter, (req, res) => {
      try {
        const c = req.body?.credential || {}, r = c.response || {};
        const { rp, raw } = checkClient(req, r.clientDataJSON, "webauthn.get", "login");
        const pk = db.prepare("SELECT p.*,u.status FROM platform_passkeys p JOIN platform_users u ON u.id=p.user_id WHERE p.id=?").get(String(c.id || ""));
        if (!pk || pk.status !== "active") throw new Error("Passkey not recognised.");
        if (r.userHandle && Buffer.from(String(r.userHandle), "base64url").toString("utf8") !== pk.user_id) throw new Error("Passkey not recognised.");
        const ad = Buffer.from(String(r.authenticatorData || ""), "base64url"), { count } = parseAuthData(ad, rp);
        const data = Buffer.concat([ad, crypto.createHash("sha256").update(raw).digest()]), sig = Buffer.from(String(r.signature || ""), "base64url");
        const key = crypto.createPublicKey({ key: JSON.parse(pk.public_key_jwk), format: "jwk" });
        const ok = pk.alg === -7 ? crypto.verify("sha256", data, { key, dsaEncoding: "der" }, sig) : crypto.verify(null, data, key, sig);
        if (!ok) throw new Error("Passkey not recognised.");
        if ((pk.sign_count > 0 || count > 0) && count <= pk.sign_count) { log(pk.user_id, "passkey.counter_regressed", "security", pk.id.slice(0, 16)); throw new Error("Passkey not recognised."); }
        db.prepare("UPDATE platform_passkeys SET sign_count=?,last_used_at=? WHERE id=?").run(count, new Date().toISOString(), pk.id);
        openSession(res, pk.user_id, "passkey");
        res.json({ ok: true });
      } catch { res.status(401).json({ ok: false, error: "Passkey sign-in could not be verified." }); }
    });
  }
  return { identity, receiptPrincipal, permit, can, log, install, installFounderIdentity, installAccess, sharedKeyRetired, founderStepUp, isIndividualFounder };
}
