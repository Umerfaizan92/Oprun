// Platform staff never authenticate via business memberships or the legacy founder key.
import crypto from "node:crypto";
import { z } from "zod";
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
  founderAuthenticate,
  audit,
  onFounderLogout = () => {},
}) {
  const vault = createIntegrationRuntime({ env });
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
        .json({ ok: false, error: "Platform sign-in required." });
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
        !validTotp(vault.decryptBundle(u.totp_secret).secret, p.data.code)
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
  const sharedKeyRetired = () => setting("shared_key_human_login") === "retired" && env.OPERATOR_SHARED_KEY_BREAK_GLASS !== "1";
  const isIndividualFounder = (req) => req.platform?.role === "founder" && req.platform.id !== "founder" && !req.get("x-admin-key");
  const checkPassword = (u, password) => { const a = Buffer.from(hashPassword(String(password || ""), u?.salt || "missing-user-placeholder")), b = Buffer.from(u?.password_hash || "0".repeat(128)); return Boolean(u) && a.length === b.length && crypto.timingSafeEqual(a, b); };

  function installFounderIdentity(app, { limiter }) {
    app.get("/api/operator/founder-identity", identity, founder, (req, res) => {
      const f = individualFounder();
      res.json({ ok: true, individual_founder: f ? { email: f.email, name: f.name, status: f.status } : null, signed_in_individually: isIndividualFounder(req), recovery_codes_remaining: f ? recoveryLeft(f.id) : 0, shared_key_human_login: sharedKeyRetired() ? "retired" : "enabled", break_glass_active: env.OPERATOR_SHARED_KEY_BREAK_GLASS === "1" });
    });
    app.post("/api/operator/founder-identity/enrol", limiter, identity, founder, (req, res) => {
      const p = z.object({ email: z.email(), name: z.string().trim().min(2).max(120), password: z.string().min(14).max(200) }).strict().safeParse(req.body);
      if (!p.success) return res.status(400).json({ ok: false, error: "Enter your email, your full name and a password of at least 14 characters." });
      const existing = individualFounder();
      if (existing && existing.status === "active") return res.status(409).json({ ok: false, error: "An individual Founder account already exists. Use account recovery to replace its authenticator." });
      if (db.prepare("SELECT 1 FROM platform_users WHERE email=? AND role!='founder'").get(p.data.email.toLowerCase())) return res.status(409).json({ ok: false, error: "That email is used by a staff account." });
      const id = existing?.id || crypto.randomUUID(), salt = crypto.randomBytes(16).toString("hex"), secret = newSecret();
      if (existing) db.prepare("UPDATE platform_users SET email=?,name=?,password_hash=?,salt=?,totp_secret=?,status='pending_mfa',revision=revision+1 WHERE id=?").run(p.data.email.toLowerCase(), p.data.name, hashPassword(p.data.password, salt), salt, JSON.stringify(vault.encryptBundle({ secret })), id);
      else db.prepare("INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at) VALUES (?,?,?,?,?,?,'founder','[\"*\"]','pending_mfa',?)").run(id, p.data.email.toLowerCase(), p.data.name, hashPassword(p.data.password, salt), salt, JSON.stringify(vault.encryptBundle({ secret })), new Date().toISOString());
      log(req.platform.id, "founder_identity.enrolment_started", "founder", id);
      res.status(201).json({ ok: true, otpauth_uri: otpauth(p.data.email.toLowerCase(), secret), secret, note: "Add this to your authenticator app, then confirm a code. Shown once; the account stays inactive until confirmed." });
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
      setSetting("shared_key_human_login", value, u.id);
      log(u.id, action, "founder", "shared_key_human_login");
      res.json({ ok: true, shared_key_human_login: value, machine_access: "unchanged" });
    };
    app.post("/api/operator/founder-identity/retire-shared-key", limiter, identity, founder, switchSharedKey("retired", "founder_identity.shared_key_retired"));
    app.post("/api/operator/founder-identity/reinstate-shared-key", limiter, identity, founder, switchSharedKey("enabled", "founder_identity.shared_key_reinstated"));
  }
  return { identity, receiptPrincipal, permit, can, log, install, installFounderIdentity, sharedKeyRetired };
}
