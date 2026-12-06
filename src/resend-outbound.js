import { createHash } from 'node:crypto';

export const platformResendReceiptEndpoint = 'https://api.resend.com/emails';

export function receiptLoopbackEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && Boolean(url.port) &&
      !url.username && !url.password && url.pathname === '/emails' && !url.search && !url.hash &&
      url.href === value;
  } catch { return false; }
}

// Dedicated, explicitly enabled platform account only. Keep the existing
// shared outbound fallback in resendOutboundKey for legacy mail callers.
export function managedResendReceiptConfig(env, endpoint) {
  if (env.PLATFORM_RECEIPT_RESEND_ENABLED !== '1' ||
      (endpoint !== platformResendReceiptEndpoint && !(env.NODE_ENV === 'test' && receiptLoopbackEndpoint(endpoint)))) return null;
  const key = env.PLATFORM_RECEIPT_RESEND_API_KEY;
  const accountId = env.PLATFORM_RECEIPT_RESEND_ACCOUNT_ID;
  const version = env.PLATFORM_RECEIPT_RESEND_CREDENTIAL_VERSION;
  const address = env.PLATFORM_RECEIPT_FROM;
  const validId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
  if (!validId(accountId) || !validId(version) || typeof key !== 'string' || !/^re_[A-Za-z0-9_-]{16,}$/.test(key) ||
      typeof address !== 'string' || address.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) return null;
  const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  return {
    key, endpoint,
    sender: { scope: 'platform', active: true, provider: 'resend', accountId,
      credentialVersion: fingerprint([accountId, version, key]), address,
      senderVersion: fingerprint([accountId, address]), replyTo: null },
  };
}

export function resendOutboundKey(env) {
  return String(env.RESEND_OUTBOUND_API_KEY || '').trim() || env.RESEND_API_KEY;
}
