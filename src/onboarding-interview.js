// TR-50: guided onboarding interview. The owner answers one question at a time, by typing or speaking, in their own
// language. Every answer is saved on the server as soon as it is given, so closing the browser loses nothing and the
// next visit continues at the first unanswered question. Answers can be corrected at any time; the last five earlier
// versions of each answer are kept. Nothing here changes the workspace: TR-52 turns the answers into a proposal that
// the owner must approve.
import { z } from 'zod';
import { buildQuestions } from './onboarding-questions.js';

// TR-51: the questions come from src/onboarding-questions.js, built from the business's country and industry. These
// four are always asked and required.
export const CORE_QUESTIONS = buildQuestions().questions.filter((q) => q.required);

const answerState = (answer) => answer?.state || (answer?.value ? 'answered' : null);
const iso = () => new Date().toISOString();
const safe = (s, f) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : f; } catch { return f; } };

const sensitiveCategories = new Set(['personal-data', 'health-data', 'financial-data', 'minors', 'regulated-work', 'other']);

function validSensitiveCategories(value) {
  const codes = value.toLowerCase().split(/[,،]/u).map(code => code.trim());
  return (codes.length === 1 && codes[0] === 'none') || codes.every(code => sensitiveCategories.has(code));
}

export function hasCredential(value) {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:sk|rk)_(?:live|test)_[\w-]{6,}|whsec_[\w-]{8,}|AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[\w]{20,}|AIza[A-Za-z0-9_-]{30,}|ya29\.[A-Za-z0-9_-]{15,}|xox[baprs]-[A-Za-z0-9-]{16,}/.test(value) ||
    /\b(?:password|passphrase|client[ _-]secret|api[ _-]key|access[ _-]token|secret)\s*(?:[:=]\s*(?:["'][^"'\r\n]{4,}["']|[^\s,،.;]{6,})|is\s+(?=[^\s,،.;]*[0-9])[^\s,،.;]{6,})/iu.test(value);
}

export function installOnboardingInterview(app, { db, requireSaasUser, requireSaasRole, saasAudit = () => {}, build = buildQuestions }) {
  db.exec(`CREATE TABLE IF NOT EXISTS onboarding_sessions(organisation_id TEXT PRIMARY KEY REFERENCES organisations(id),answers_json TEXT NOT NULL DEFAULT '{}',step INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','answered')),language TEXT,revision INTEGER NOT NULL DEFAULT 1,started_by TEXT,updated_by TEXT,started_at TEXT NOT NULL,updated_at TEXT NOT NULL);`);
  const manage = [requireSaasUser, requireSaasRole('owner', 'admin', 'manager', 'super_admin', 'director')];
  const load = (org) => db.prepare('SELECT * FROM onboarding_sessions WHERE organisation_id=?').get(org);
  // Country from the business record, industry from Business settings; both read fresh on every request so the
  // questions follow any change (and the first answer, while no industry is chosen).
  function context(req) {
    const org = req.saas.organisation_id;
    let o = {}; try { o = db.prepare('SELECT * FROM organisations WHERE id=?').get(org) || {}; } catch {}
    let industry = 'custom'; try { industry = db.prepare('SELECT industry_code FROM onboarding_profiles WHERE organisation_id=?').get(org)?.industry_code || 'custom'; } catch {}
    return build({ country: o.country || 'AU', industry, state: o.address_state || o.state || '', answers: safe(load(org)?.answers_json, {}) });
  }
  const qs = (req) => context(req).questions;
  // Every response carries the current questions: the list can change after the first answer.
  const payload = (req) => { const ctx = context(req); return { questions: ctx.questions, context: { country: ctx.country, industry: ctx.industry, family: ctx.family, industry_guessed: ctx.guessed, regulators: ctx.regulators }, session: view(load(req.saas.organisation_id), ctx.questions) }; };
  function ensure(req) {
    const org = req.saas.organisation_id, t = iso();
    db.prepare('INSERT OR IGNORE INTO onboarding_sessions(organisation_id,started_by,updated_by,started_at,updated_at) VALUES (?,?,?,?,?)').run(org, req.saas.user_id, req.saas.user_id, t, t);
    return load(org);
  }
  function view(row, list) {
    const answers = safe(row.answers_json, {});
    const firstOpen = list.findIndex((q) => !answerState(answers[q.key]));
    const missing = list.filter((q) => q.required && answerState(answers[q.key]) !== 'answered').map((q) => q.key);
    return {
      status: row.status, step: Math.min(row.step, list.length), revision: row.revision, language: row.language,
      answers: Object.fromEntries(Object.entries(answers).map(([k, a]) => [k, { value: a.value, state: answerState(a), source: a.source, language: a.language, updated_at: a.updated_at, corrections: (a.history || []).length }])),
      answered: list.filter((q) => answerState(answers[q.key]) === 'answered').length, reviewed: list.filter((q) => answerState(answers[q.key])).length, total: list.length, first_unanswered: firstOpen === -1 ? list.length : firstOpen,
      missing_required: missing, started_at: row.started_at, updated_at: row.updated_at
    };
  }

  app.get('/api/saas/onboarding/interview', ...manage, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    ensure(req);
    res.json({ ok: true, ...payload(req) });
  });

  const answerSchema = z.object({ value: z.string().max(4000), state: z.enum(['answered', 'unknown', 'skipped', 'conflicting']).optional(), source: z.enum(['text', 'voice']).default('text'), language: z.string().trim().max(35).nullable().default(null), revision: z.number().int().positive() }).strict();
  app.put('/api/saas/onboarding/interview/answers/:key', ...manage, (req, res) => {
    const list = qs(req), idx = list.findIndex((q) => q.key === req.params.key);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Unknown question.' });
    const p = answerSchema.safeParse(req.body ?? {});
    if (!p.success) return res.status(400).json({ ok: false, error: 'Check your answer and try again.' });
    const q = list[idx], value = p.data.value.trim();
    const state = p.data.state ?? (value ? 'answered' : 'skipped');
    if ((state === 'answered') !== Boolean(value) || (state === 'skipped' && q.required)) {
      return res.status(400).json({ ok: false, error: 'Choose an answer state and enter text only for an answered question.' });
    }
    if (hasCredential(value)) {
      return res.status(400).json({ ok: false, code: 'interview_credential', error: 'Remove credentials before saving this answer.' });
    }
    if (q.key === 'sensitive_requirements' && value && !validSensitiveCategories(value)) {
      return res.status(400).json({ ok: false, code: 'interview_categories', error: 'Use category codes only. Leave out personal records or case details.' });
    }
    if (value.length > q.max) return res.status(400).json({ ok: false, error: `Keep this answer under ${q.max} characters.` });
    if (q.required && state === 'answered' && value.length < 2) return res.status(400).json({ ok: false, error: 'This question needs an answer.' });
    const row = ensure(req), answers = safe(row.answers_json, {}), prev = answers[q.key];
    const history = prev && (prev.value !== value || answerState(prev) !== state) ? [...(prev.history || []), { value: prev.value, state: answerState(prev), updated_at: prev.updated_at, source: prev.source }].slice(-5) : prev?.history || [];
    answers[q.key] = { value, state, source: p.data.source, language: p.data.language, updated_at: iso(), updated_by: req.saas.user_id, history };
    // Move on to the next unanswered question after this one (a correction keeps the owner where they were).
    const correcting = idx < row.step;
    let next = correcting ? row.step : idx + 1;
    while (!correcting && next < list.length && answerState(answers[list[next].key])) next++;
    const r = db.prepare('UPDATE onboarding_sessions SET answers_json=?,step=?,language=COALESCE(?,language),status=CASE WHEN ? THEN \'in_progress\' ELSE status END,revision=revision+1,updated_by=?,updated_at=? WHERE organisation_id=? AND revision=?')
      .run(JSON.stringify(answers), next, p.data.language, q.required && state !== 'answered' ? 1 : 0, req.saas.user_id, iso(), req.saas.organisation_id, p.data.revision);
    if (!r.changes) return res.status(409).json({ ok: false, error: 'Someone else saved an answer at the same time. Reload to see the latest.', session: view(load(req.saas.organisation_id), list) });
    saasAudit(req, prev ? 'onboarding.answer_corrected' : 'onboarding.answer_saved', 'onboarding_session', req.saas.organisation_id, { question: q.key, state, source: p.data.source, language: p.data.language });
    res.json({ ok: true, ...payload(req) });
  });

  const stepSchema = z.object({ step: z.number().int().min(0), revision: z.number().int().positive() }).strict();
  app.put('/api/saas/onboarding/interview/step', ...manage, (req, res) => {
    const list = qs(req), p = stepSchema.safeParse(req.body ?? {});
    if (!p.success || p.data.step > list.length) return res.status(400).json({ ok: false, error: 'Choose a question.' });
    ensure(req);
    const r = db.prepare('UPDATE onboarding_sessions SET step=?,revision=revision+1,updated_by=?,updated_at=? WHERE organisation_id=? AND revision=?').run(p.data.step, req.saas.user_id, iso(), req.saas.organisation_id, p.data.revision);
    if (!r.changes) return res.status(409).json({ ok: false, error: 'This changed somewhere else. Reload to continue.', session: view(load(req.saas.organisation_id), list) });
    res.json({ ok: true, ...payload(req) });
  });

  app.post('/api/saas/onboarding/interview/finish', ...manage, (req, res) => {
    const list = qs(req), row = ensure(req), v = view(row, list);
    if (v.missing_required.length) return res.status(400).json({ ok: false, error: 'Answer the required questions first.', missing: v.missing_required });
    db.prepare("UPDATE onboarding_sessions SET status='answered',step=?,revision=revision+1,updated_by=?,updated_at=? WHERE organisation_id=?").run(list.length, req.saas.user_id, iso(), req.saas.organisation_id);
    saasAudit(req, 'onboarding.interview_finished', 'onboarding_session', req.saas.organisation_id, { answered: v.answered });
    res.json({ ok: true, ...payload(req) });
  });

  return { revision: (org) => load(org)?.revision ?? 0, answers: (org) => safe(load(org)?.answers_json, {}), status: (org) => load(org)?.status || null };
}
