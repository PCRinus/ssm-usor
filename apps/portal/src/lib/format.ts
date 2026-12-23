import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';

const intlLocales: Record<string, string> = { ro: 'ro-RO', en: 'en-GB' };

export const intlLocaleOf = (locale: string) => intlLocales[locale] ?? locale;

type DateStyle = 'long' | 'yearless';

function formatDate(isoDate: string, locale: string, style: DateStyle = 'long') {
  return new Intl.DateTimeFormat(intlLocaleOf(locale), {
    day: 'numeric',
    month: 'long',
    ...(style !== 'yearless' && { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

// The signed sheet dates a signature by the day in Romania; en-CA writes it as YYYY-MM-DD.
export const romanianDayOf = (instant: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(instant));

export function useFormatDate() {
  const { i18n } = useLingui();
  return (isoDate: string, style: DateStyle = 'long') => formatDate(isoDate, i18n.locale, style);
}

export function useFormatList() {
  const { i18n } = useLingui();
  return (items: string[]) =>
    new Intl.ListFormat(intlLocaleOf(i18n.locale), { style: 'short', type: 'unit' }).format(items);
}

export function useFormatConjunction() {
  const { i18n } = useLingui();
  return (items: string[]) =>
    new Intl.ListFormat(intlLocaleOf(i18n.locale), { type: 'conjunction' }).format(items);
}

const namesShown = 3;

export function useFormatNames() {
  const { t } = useLingui();
  const conjunction = useFormatConjunction();
  return (names: string[]) => {
    const more = names.length - namesShown;
    if (more <= 0) return conjunction(names);
    const others = t({
      message: plural(more, { one: 'încă unul', few: 'încă #', other: 'încă #' }),
    });
    // A narrow line would otherwise leave the number alone on the next one.
    return conjunction([...names.slice(0, namesShown), others.replaceAll(' ', '\u00a0')]);
  };
}

export function useFormatDuration() {
  const { t } = useLingui();
  return (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const hoursText = t({
      message: plural(hours, { one: '# oră', few: '# ore', other: '# de ore' }),
    });
    const minutesText = t({
      message: plural(rest, { one: '# minut', few: '# minute', other: '# de minute' }),
    });
    if (hours === 0) return minutesText;
    if (rest === 0) return hoursText;
    return t`${hoursText} și ${minutesText}`;
  };
}

export const spacedPhone = (phone: string) => phone.replace(/^(\+40)(\d{3})(\d{3})/, '$1 $2 $3 ');

// Supabase keeps a phone without its plus sign.
export function formatSignInAddress(user: { email?: string; phone?: string }) {
  if (user.email) return user.email;
  if (user.phone) return spacedPhone(user.phone.startsWith('+') ? user.phone : `+${user.phone}`);
  return '';
}

export const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export function initialsOf(fullName: string) {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toLocaleUpperCase())
    .join('');
}
