// The one authoritative commercial configuration (CENTRAL-263/264).
//
// Founder-approved and closed (CENTRAL-263, 9 Dec 2026): package names Starter, Professional and Premium; the 20%
// annual discount; weekly usage budgets under monthly cost ceilings; metering of every OPRUN-funded chargeable AI
// operation. NOT approved: the revised R2 prices, the weekly credit quantities, verified operating costs and any
// referral reward. Those are held here as inactive proposals, so nothing below changes what a subscriber pays.
//
// Internal plan identifiers never change: existing subscriptions, invoices and the database keep 'starter',
// 'operations' and 'scale'. Only the names people see follow the approved package names.

export const GST_RATE = 0.1;
export const ANNUAL_DISCOUNT = 0.2; // approved CENTRAL-263
export const TRIAL_DAYS = 14; // cardless, Professional-shaped allowance (historical requirement, already implemented)

export const PLAN_IDS = ['starter', 'operations', 'scale'];
export const PLAN_NAMES = { starter: 'Starter', operations: 'Professional', scale: 'Premium' }; // approved CENTRAL-263
// Names earlier releases stored in subscription_plans.name; only these defaults are renamed, never a hand-set name.
export const LEGACY_PLAN_NAMES = { operations: 'Operations', scale: 'Scale' };

// Monthly prices in force today, AUD cents excluding GST. Existing subscriber contracts are billed on these.
export const CURRENT_MONTHLY_CENTS = { starter: 4900, operations: 9900, scale: 14900 };

// R2 proposal recovered from the commercial reports. Not approved: never billed, shown or charged until the Founder
// records approval (CENTRAL-264 section 5).
export const PROPOSED_R2 = {
  status: 'pending_founder_approval',
  monthly_cents_ex_gst: { starter: 7300, operations: 8700, scale: 25200 },
};

// Annual billing is configured but switched off until a price set is approved for annual sale.
export const ANNUAL_BILLING_ENABLED = false;

// Historical rule: a week's AI budget is one fifth of the month's. Quantities derived from it are proposals.
export const WEEKLY_SHARE_OF_MONTHLY = 0.2;

// Referral reward model recovered from TAX-REFERRAL work: proportional parts of an eligible residual pool that is
// left only after the 90% operating margin is kept. Missing levels stay with OPRUN. Not approved; payouts disabled.
export const REFERRAL_MODEL = {
  status: 'pending_founder_legal_accounting_approval',
  parts: { 1: 25, 2: 12.5, 3: 7 },
  total_parts: 44.5,
  illustrative_monthly_pool_cents: { starter: 8, operations: 11, scale: 12 }, // historical modelling only
  rewards_enabled: false,
  payouts_enabled: false,
};

export const MINIMUM_OPERATING_MARGIN = 0.9;

const round = (n) => Math.round(n);
export const gstOf = (cents) => round(cents * GST_RATE);
export const withGst = (cents) => cents + gstOf(cents);
export const annualExGst = (monthlyCents) => round(monthlyCents * 12 * (1 - ANNUAL_DISCOUNT));
export const annualIncGst = (monthlyCents) => withGst(annualExGst(monthlyCents));

export function planName(id, stored) {
  if (!id) return stored || '';
  if (stored && stored !== LEGACY_PLAN_NAMES[id]) return stored; // a name the operator set by hand is kept
  return PLAN_NAMES[id] || stored || id;
}

// Price sheet for one price set ('current' is billable; 'proposed_r2' is for Founder review only).
export function priceSheet(set = 'current') {
  const monthly = set === 'proposed_r2' ? PROPOSED_R2.monthly_cents_ex_gst : CURRENT_MONTHLY_CENTS;
  return PLAN_IDS.map((id) => ({
    id,
    name: PLAN_NAMES[id],
    monthly_ex_gst_cents: monthly[id],
    monthly_gst_cents: gstOf(monthly[id]),
    monthly_inc_gst_cents: withGst(monthly[id]),
    annual_ex_gst_cents: annualExGst(monthly[id]),
    annual_inc_gst_cents: annualIncGst(monthly[id]),
    annual_saving_inc_gst_cents: withGst(monthly[id]) * 12 - annualIncGst(monthly[id]),
  }));
}

// Cost headroom at the required margin. Every cost input must be supplied with its verification state; the result
// never says the margin is achieved while any input is unverified.
export function marginCheck(monthlyExGstCents, costs = []) {
  const revenueValid = Number.isFinite(monthlyExGstCents) && monthlyExGstCents > 0;
  const ceiling = revenueValid ? round(monthlyExGstCents * (1 - MINIMUM_OPERATING_MARGIN)) : null;
  const inputs = Array.isArray(costs) ? costs : [];
  const validCost = (c) => c != null && Number.isFinite(c.cents) && c.cents >= 0;
  const complete = inputs.length > 0 && inputs.every(validCost);
  const total = complete ? inputs.reduce((s, c) => s + c.cents, 0) : null;
  const unverified = inputs.filter((c) => !validCost(c) || c.verified !== true).map((c) => c?.name || 'Unnamed cost');
  if (!inputs.length) unverified.push('No cost inputs supplied');
  if (!revenueValid) unverified.push('Invalid or missing revenue');
  const verified = revenueValid && complete && unverified.length === 0;
  return {
    revenue_ex_gst_cents: revenueValid ? monthlyExGstCents : null,
    cost_ceiling_cents: ceiling,
    attributable_cost_cents: total,
    headroom_cents: revenueValid && complete ? ceiling - total : null,
    margin: verified ? 1 - total / monthlyExGstCents : null,
    meets_minimum: verified ? total <= ceiling : null,
    verified,
    unverified_inputs: unverified,
    statement: !verified ? 'Not verified: cost or revenue evidence is missing or unverified.' : total <= ceiling ? 'Minimum margin met on verified supplied costs.' : 'Minimum margin NOT met.',
  };
}

// Card fee estimate from a published rate. The rate is an input, never assumed verified.
export const cardFeeCents = (incGstCents, { percent = 0.017, fixedCents = 30 } = {}) => round(incGstCents * percent + fixedCents);

export function commercialSummary() {
  return {
    gst_rate: GST_RATE,
    trial_days: TRIAL_DAYS,
    annual_discount: ANNUAL_DISCOUNT,
    annual_billing_enabled: ANNUAL_BILLING_ENABLED,
    plan_names: PLAN_NAMES,
    current: priceSheet('current'),
    proposed_r2: { status: PROPOSED_R2.status, plans: priceSheet('proposed_r2') },
    referral_model: REFERRAL_MODEL,
    minimum_operating_margin: MINIMUM_OPERATING_MARGIN,
  };
}
