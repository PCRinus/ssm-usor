import { message, type Report } from './model';

export const products = {
  powder: 'Pulbere',
  water: 'Apă pulverizată',
  foam: 'Spumă',
  co2: 'Dioxid de carbon (CO₂)',
  clean: 'Agent curat',
  wet: 'Soluție chimică apoasă',
};

const romanianCalendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const monthFormat = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
const dayFormat = new Intl.DateTimeFormat('ro-RO', { timeZone: 'UTC', dateStyle: 'long' });

export function todayInRomania(now = new Date()) {
  return romanianCalendar.format(now);
}

export function addMonths(value: string, months: number) {
  const [year, month, day = 1] = value.split('-').map(Number);
  const end = new Date(Date.UTC(year, month + months, 0));
  end.setUTCDate(Math.min(day, end.getUTCDate()));
  return end.toISOString().slice(0, value.length);
}

const display = (value: string) =>
  (value.length === 10 ? dayFormat : monthFormat).format(new Date(value));

export function needsWeighing(agent: string) {
  return agent === 'co2' || agent === 'clean';
}

export function maintenance(data: FormData, today: string): Report {
  const get = (k: string) => String(data.get(k) ?? '');
  const agent = get('agent'),
    used = get('used');
  const name = Object.entries(products).find(([key]) => key === agent)?.[1];
  const weigh = needsWeighing(agent);
  const sources = ['O.M.A.I. 135/2023, art. 8–9, 12, 19, 22 și 23'];
  const replacement =
    'Când retragi stingătorul pentru service, înlocuiește-l imediat cu unul de același tip și cu performanțe cel puțin egale.';
  const stop = (title: string, summary: string, urgent = false) => ({
    ...message(title, summary, name || 'Date incomplete'),
    sources,
    notes: urgent ? [replacement] : [],
  });
  if (!name || !used)
    return stop(
      'Completează datele',
      'Alege agentul și spune dacă stingătorul a fost folosit de la ultima încărcare.'
    );
  if (used === 'yes')
    return stop(
      'Solicită reîncărcarea',
      'După orice utilizare, inclusiv parțială, contactează o persoană atestată. Nu aștepta termenul verificării periodice.',
      true
    );
  if (used === 'unknown')
    return stop(
      'Solicită verificarea acum',
      'Utilizarea anterioară este incertă. Contactează o persoană atestată înainte să te bazezi pe acest stingător.',
      true
    );
  const pressure = data.has('gauge') && data.has('pressure');
  const underweight = weigh && data.has('underweight');
  if (underweight || pressure || data.has('damage') || data.has('seal')) {
    const reason = [
      pressure && 'Presiune în afara intervalului normal',
      underweight && 'Masă sub toleranța admisă',
      data.has('damage') && 'Deteriorare sau coroziune',
      data.has('seal') && 'Sigiliu rupt sau lipsă',
    ]
      .filter(Boolean)
      .join('. ');
    return stop(
      underweight ? 'Solicită reîncărcarea' : 'Solicită verificarea acum',
      reason + '. Contactează imediat o persoană atestată.',
      true
    );
  }
  if (!data.has('clear'))
    return stop(
      'Verifică starea stingătorului',
      'Semnalează problemele constatate sau confirmă că nu ai observat probleme.'
    );
  const made = get('made'),
    warranty = get('warranty'),
    last = get('checked'),
    weighed = weigh ? get('weighed') : '';
  const verified = get('verified'),
    refilled = get('refilled'),
    valid = get('valid'),
    label = get('label'),
    life = get('life');
  const month = today.slice(0, 7);
  const dates = [made, warranty, last, weighed, verified, refilled, valid, label, life].filter(
    Boolean
  );
  if (
    [made, warranty, verified, refilled, valid, label, life].some((d) => d && d.length !== 7) ||
    [last, weighed].some((d) => d && d.length !== 10) ||
    dates.some(
      (d) =>
        !/^\d{4}-\d{2}(-\d{2})?$/.test(d) ||
        d < '1900-01' ||
        d > '9900-12' ||
        isNaN(Date.parse(d)) ||
        addMonths(d, 0) !== d ||
        (made && d < made)
    ) ||
    [made, verified, refilled].some((d) => d > month) ||
    last > today ||
    weighed > today
  ) {
    return stop(
      'Verifică datele',
      'Operațiunile nu pot fi în viitor sau înaintea fabricației. Verifică și termenele introduse.'
    );
  }
  const expiry = made ? addMonths(made, 240) : '';
  const retirement = [life, expiry].filter(Boolean).sort()[0];
  if (retirement && retirement <= month)
    return stop(
      'Verifică imediat scoaterea din uz',
      'Limita de viață indicată este în ' +
        display(retirement) +
        '. Confirmă data exactă și înlocuirea cu o persoană atestată.',
      true
    );
  const result = message(
    'Completează istoricul',
    'Introdu datele cunoscute. Un câmp gol nu dovedește că stingătorul este în termen.',
    name
  );
  result.sources = sources;
  const deadlines: { title: string; date: string; why: string }[] = [];
  function due(title: string, date: string, why: string) {
    deadlines.push({ title, date, why });
  }
  if (last) due('Control intern', addMonths(last, 1), 'Cel mult o lună de la ultimul control.');
  else
    result.notes.push('Confirmă data ultimului control intern. Intervalul maxim este de o lună.');
  if (weigh) {
    if (weighed) due('Cântărire', addMonths(weighed, 6), 'La cel mult șase luni.');
    else
      result.notes.push(
        'Cântărirea se face la cel mult șase luni. Lipsește data ultimei cântăriri.'
      );
  }
  const check = verified && warranty && verified >= warranty ? addMonths(verified, 12) : '';
  const refill = [valid, refilled && addMonths(refilled, 36)].filter(Boolean).sort()[0];
  const refillLabel = get('operation') === 'refill';
  function service(title: string, computed: string, printed: string, why: string) {
    if (printed && computed && printed !== computed)
      result.notes.push(
        title +
          ' · Eticheta indică ' +
          display(printed) +
          ', iar calculul indică ' +
          display(computed) +
          '. Confirmă cu firma atestată. Am păstrat luna mai apropiată.'
      );
    const date = [printed, computed].filter(Boolean).sort()[0];
    if (date) due(title, date, printed === date ? 'Conform etichetei de service.' : why);
  }
  service(
    'Verificare tehnică',
    check,
    refillLabel ? '' : label,
    'La 12 luni după verificarea efectuată după expirarea garanției.'
  );
  if (!check)
    result.notes.push(
      'După expirarea garanției produsului, verificările sunt anuale. Confirmă prima scadență cu firma atestată. Nu o deducem din garanție.'
    );
  service(
    'Reîncărcare',
    refill,
    refillLabel ? label : '',
    'La expirarea valabilității producătorului sau la cel mult trei ani de la ultima reîncărcare, oricare survine prima.'
  );
  if (!valid || !refilled)
    result.notes.push(
      'Verifică valabilitatea producătorului și istoricul reîncărcărilor. Se aplică termenul cel mai apropiat și reîncărcarea după fiecare utilizare.'
    );
  if (retirement)
    due(
      'Limita de viață',
      retirement,
      'Cel mult 20 de ani de la fabricație sau termenul mai scurt al producătorului.'
    );
  if (!made) result.notes.push('Lipsește luna fabricației. Nu putem calcula limita de 20 de ani.');
  result.details.push(
    name +
      ' · Confirmă ziua exactă pentru termenele exprimate în luni. Verificarea obligatorie la testarea hidraulică nu este calculată aici.'
  );
  const overdue = (date: string) => date < today.slice(0, date.length);
  deadlines.sort(
    (a, b) => Number(overdue(b.date)) - Number(overdue(a.date)) || a.date.localeCompare(b.date)
  );
  const first = deadlines[0];
  if (first) {
    result.label = first.title + (overdue(first.date) ? ' · termen depășit' : ' · termen estimat');
    result.title = display(first.date);
    result.summary = first.why;
    const partial = !made || !last || (weigh && !weighed) || !check || !valid || !refilled;
    result.warning = overdue(first.date) || partial;
    if (partial && !overdue(first.date)) {
      result.label = 'Date parțiale · ' + first.title;
      result.summary = first.why + ' Alte operațiuni pot fi necesare mai devreme.';
    }
    result.rows = [
      ['Operațiune', 'Termen'],
      ...deadlines.map(({ title, date }) => [
        title,
        display(date) + (overdue(date) ? ' · depășit' : ''),
      ]),
    ];
    if (overdue(first.date))
      result.notes.unshift(
        'Acționează acum pentru termenele depășite. Contactează o persoană atestată pentru verificare sau reîncărcare.'
      );
  }
  return result;
}
