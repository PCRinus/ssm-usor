const phoneCharacters = /^\+?[0-9\s.()/-]+$/u;

// A phone as its owner published it, tidied: two numbers or a note in the field leave it empty
// rather than half filled.
export function publishedPhone(raw: string | null | undefined) {
  const input = (raw ?? '').trim();
  if (!input || !phoneCharacters.test(input)) return null;
  const phone = input
    .replace(/[.()/-]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const digits = phone.replace(/\D/gu, '').length;
  return digits >= 9 && digits <= 13 && phone.length <= 20 ? phone : null;
}

const nationalDigits = (phone: string) => {
  const digits = phone.replace(/\D/gu, '');
  if (digits.startsWith('0040')) return `0${digits.slice(4)}`;
  if (digits.startsWith('40') && digits.length === 11) return `0${digits.slice(2)}`;
  return digits;
};

// ADR 049: a mobile found only in ANAF's register is likely the founder's own, so only a landline
// (02…, 03…) from ANAF is shown.
export function anafLandline(raw: string | null | undefined) {
  const phone = publishedPhone(raw);
  if (!phone) return null;
  const national = nationalDigits(phone);
  return national.length === 10 && /^0[23]/u.test(national) ? phone : null;
}
