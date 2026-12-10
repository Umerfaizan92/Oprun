// CENTRAL-298: SMS billing units. Providers bill per message part, and the part size depends on the encoding: text made
// only of GSM 03.38 characters is 7-bit (160 characters in one part, 153 per part when joined; a few characters take two
// positions), and any other character forces UCS-2 (70 in one part, 67 per part when joined).
export const MAX_SMS_PARTS = 3;
const GSM_BASIC = new Set([...'@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà']);
const GSM_EXTENDED = new Set([...'\f^{}\\[~]|€']);

export function smsParts(text) {
  const t = String(text ?? '');
  let septets = 0, gsm = true;
  for (const ch of t) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXTENDED.has(ch)) septets += 2;
    else { gsm = false; break; }
  }
  if (gsm) return { encoding: 'GSM-7', length: septets, parts: septets === 0 ? 0 : septets <= 160 ? 1 : Math.ceil(septets / 153) };
  const units = t.length; // UTF-16 code units, which is what UCS-2 segmentation counts
  return { encoding: 'UCS-2', length: units, parts: units <= 70 ? 1 : Math.ceil(units / 67) };
}
export const smsTooLong = (text) => smsParts(text).parts > MAX_SMS_PARTS;
