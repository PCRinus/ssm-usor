import { normalizePhone } from '@ssm-usor/contracts';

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

export function anafPhone(raw: string, registeredCompany: boolean) {
  const phone = normalizePhone(raw.replace(/(\d)\s*\/\s*(?=\d)/u, '$1 '));
  if (!phone) return null;
  if (/^\+40[23]\d{8}$/u.test(phone)) return phone;
  return registeredCompany && /^\+407\d{8}$/u.test(phone) ? phone : null;
}
