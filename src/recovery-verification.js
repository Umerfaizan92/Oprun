import crypto from 'node:crypto';

// SECURITY-2375: low-entropy local verification codes need a server-held key.
// Use existing deployment secrets, not a database value or a public salt.
// A domain and length-unambiguous tuple separate channels and challenges.
function verificationKey(env) {
  for (const value of [env?.SAAS_SESSION_SECRET, env?.SESSION_SECRET]) {
    if (typeof value !== 'string') continue;
    const key = value.trim();
    if (Buffer.byteLength(key) < 32 || /^(?:your[_ -]|change[_ -]?me|replace[_ -]?me|placeholder|example|todo)/i.test(key) || /^(.)(?:\1)+$/u.test(key)) continue;
    return key;
  }
  return null;
}
export const verificationCodeKeyAvailable = env => Boolean(verificationKey(env));
export function verificationCodeDigest(env,purpose,id,code) {
  const key = verificationKey(env);
  if (!key) throw Object.assign(new Error('Verification codes are temporarily unavailable.'), {statusCode:503});
  return 'v1:' + crypto.createHmac('sha256',key)
    .update(JSON.stringify(['oprun-verification-code/v1',String(purpose),String(id),String(code)]))
    .digest('hex');
}
export function equalVerificationDigest(expected,stored) {
  // Historical unkeyed hashes are deliberately not accepted. Reissue the code.
  if (typeof expected !== 'string' || typeof stored !== 'string' ||
      expected.length !== 67 || stored.length !== 67 ||
      !/^v1:[a-f0-9]{64}$/.test(expected) || !/^v1:[a-f0-9]{64}$/.test(stored)) return false;
  return crypto.timingSafeEqual(Buffer.from(expected,'ascii'),Buffer.from(stored,'ascii'));
}

// Recovery remembers the provider that issued the code; deployment changes never switch verification methods.
export const normalizeRecoveryCode=value=>String(value??'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c<='٩'?0x660:0x6f0))).replace(/[\s-]/g,'');
export async function verifyRecoveryChallenge(row,code,{verifySms,hash}){
 if(row.verification_provider==='telnyx_verify')return Boolean((await verifySms(row.destination,code)).ok);
 if(row.verification_provider!=='local'||!/^\d{6}$/.test(code))return false;
 return equalVerificationDigest(hash(row.id,code),row.code_hash);
}
