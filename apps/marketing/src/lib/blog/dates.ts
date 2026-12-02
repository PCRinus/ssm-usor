// Post dates are calendar days stored as UTC midnight; any other zone could show the day before.
const romanianDate = new Intl.DateTimeFormat('ro-RO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatDate(date: Date): string {
  return romanianDate.format(date);
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function postDates(data: { published: Date; updated?: Date }) {
  const modified = data.updated ?? data.published;
  return {
    published: `Publicat pe ${formatDate(data.published)}`,
    updated:
      isoDay(modified) === isoDay(data.published)
        ? undefined
        : `Actualizat pe ${formatDate(modified)}`,
    modified,
  };
}
