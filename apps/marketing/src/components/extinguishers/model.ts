export interface Report {
  label: string;
  title: string;
  summary: string;
  warning: boolean;
  details: string[];
  notes: string[];
  agents: { badge: string; risk: string; description: string }[];
  rows: string[][];
  sources: string[];
}

export function message(title: string, summary: string, label = 'Mai avem nevoie de date'): Report {
  return {
    label,
    title,
    summary,
    warning: true,
    details: [],
    notes: [],
    agents: [],
    rows: [],
    sources: [],
  };
}

export const products = {
  powder: 'Pulbere',
  water: 'Apă pulverizată',
  foam: 'Spumă',
  co2: 'Dioxid de carbon (CO₂)',
  clean: 'Agent curat',
  wet: 'Soluție chimică apoasă',
};

export const hazards = {
  cooking: 'Uleiuri sau grăsimi în friteuze',
  liquid: 'Lichide inflamabile (solvenți, diluanți)',
  gas: 'Gaze inflamabile (GPL, propan)',
  metal: 'Metale combustibile (magneziu)',
  batteries: 'Depozitare sau încărcare în masă de baterii litiu-ion',
  unknownRisk: 'Alt risc sau risc neidentificat',
};

const compatible = {
  cooking: {
    badge: 'Soluție F',
    risk: 'Clasa F · Uleiuri și grăsimi de gătit',
    description:
      'Caută o soluție chimică apoasă cu marcaj F. Pulberea ABC și CO₂ nu acoperă clasa F.',
  },
  solid: {
    badge: 'Pulbere ABC',
    risk: 'Clasa A · Hârtie, carton, lemn și textile',
    description: 'Pulberea ABC poate acoperi și riscul electric. CO₂ nu acoperă clasa A.',
  },
  liquid: {
    badge: 'Spumă',
    risk: 'Clasa B · Lichide inflamabile',
    description:
      'Confirmă compatibilitatea cu lichidul și cu fișa de securitate. Nu folosi spumă pe instalații sub tensiune.',
  },
  gas: {
    badge: 'Pulbere BC',
    risk: 'Clasa C · Gaze inflamabile',
    description:
      'Pulberea ABC poate fi și ea compatibilă. Cere evaluarea instalației de către un specialist.',
  },
  metal: {
    badge: 'Pulbere D',
    risk: 'Clasa D · Metale combustibile',
    description: 'Pulberea specială trebuie aleasă pentru metalul prezent.',
  },
  electric: {
    badge: 'CO₂',
    risk: 'Instalații sub tensiune până la 1.000 V',
    description:
      'Verifică marcajul și distanța de siguranță de pe etichetă. CO₂ nu asigură performanța 21A. Și pulberea ABC, pulberea BC sau agentul curat pot fi compatibile.',
  },
};

export function unitCriteria(shop: boolean) {
  return (
    'Pulbere de minimum 6 kg sau apă pulverizată ori spumă de minimum 6 l. Sunt posibile echivalențe în condițiile normelor.' +
    (shop ? ' Pentru CO₂ la magazin, minimum 2,5 kg.' : '') +
    ' Pentru comparație numără doar unitățile confirmate pentru spațiu. Unde se aplică P 118/1-2025, art. 3.1.7.1, verifică și performanța de minimum 21A și 113B. CO₂ singur nu o asigură.'
  );
}

type Space = { name: string; area: number; existing: number | null };

function minimum(spaces: Space[], shop: boolean): Report {
  const compared = spaces.every((s) => s.existing !== null);
  const known = spaces.every((s) => s.area < 200);
  const missing = spaces.map((s) => Math.max(0, 2 - (s.existing ?? 0)));
  const shortage = missing.reduce((a, b) => a + b, 0);
  const total = spaces.length * 2;
  const existing = spaces.reduce((n, s) => n + (s.existing ?? 0), 0);
  const where = spaces[missing.findIndex((n) => n > 0)]?.name;
  const label = shop ? 'Magazin' : 'Birouri';
  const area = spaces
    .reduce((n, s) => n + s.area, 0)
    .toLocaleString('ro-RO', { maximumFractionDigits: 2 });
  const result = message(
    'Verifică documentația tehnică',
    'De la 200 m², regula pentru spații mici nu mai dă un răspuns. Cere proiectul sau scenariul de securitate la incendiu. Nu putem estima un total.',
    label + ' · ' + area + ' m²'
  );
  result.rows = [
    ['Spațiu', 'Minim', 'Existente', 'Lipsă'],
    ...spaces.map((s, i) => [
      s.name + ' · ' + s.area.toLocaleString('ro-RO') + ' m²',
      s.area < 200 ? '2' : 'De verificat',
      s.existing === null ? '—' : String(s.existing),
      s.area < 200 && s.existing !== null ? String(missing[i]) : '—',
    ]),
  ];
  if (known) {
    result.warning = false;
    result.title = 'Cel puțin ' + total + ' stingătoare';
    result.summary = shop
      ? 'Minimul pentru un singur magazin sub 200 m², pe un nivel.'
      : 'Câte două pentru fiecare spațiu de birouri independent sub 200 m² pe nivel.';
    if (compared) {
      result.label = 'Minim estimat · ' + total + ' stingătoare';
      result.title =
        shortage === 1
          ? 'Lipsește un stingător' + (where === 'Parter' ? ' la parter' : '')
          : shortage
            ? 'Lipsesc ' + shortage + ' stingătoare'
            : 'Minimul numeric este acoperit';
      result.summary =
        'Ai declarat ' +
        existing +
        (existing === 1 ? ' stingător' : ' stingătoare') +
        '. Verifică separat tipul, starea și amplasarea fiecăruia.';
    }
    if (spaces.length > 1)
      result.rows.push([
        'Total',
        String(total),
        compared ? String(existing) : '—',
        compared ? String(shortage) : '—',
      ]);
  }
  result.details.push(unitCriteria(shop));
  result.notes.push(
    'Documentația tehnică poate impune o dotare suplimentară. Confirmă estimarea cu un specialist.',
    'Amplasare recomandată la cel mult 20 m de principalele focare de clasa A și 15 m de cele de clasa B, la maximum 1,4 m de pardoseală.'
  );
  return result;
}

export function estimate(data: FormData): Report {
  const get = (k: string) => String(data.get(k) ?? '');
  const kind = get('kind'),
    shop = kind === 'shop';
  const sources = [
    shop ? 'O.M.A.I. 187/2010, art. 2–3 și 120–124' : 'O.M.A.I. 262/2010, art. 2, 130 și 134–137',
  ];
  const notes: string[] = [];
  if (!kind)
    return message('Alege tipul spațiului', 'Poți estima necesarul pentru birouri și magazine.');
  if (kind === 'other')
    return {
      ...message(
        'Cere o evaluare pentru acest spațiu',
        'Calculatorul acoperă doar birouri și magazine. Verifică reglementările specifice și documentația tehnică.',
        'Alt spațiu'
      ),
      sources: ['O.M.A.I. 163/2007, art. 130–131'],
    };
  const activity = get('activity');
  if (shop && activity === 'retail' && get('building') === 'embedded')
    notes.push(
      'Proprietarul clădirii asigură dotarea magazinului integrat în clădire. Verifică împreună cu el ce este prevăzut.'
    );
  if (!shop)
    notes.push(
      'Într-un birou închiriat, obligațiile privind dotarea revin locatarului, dacă actul încheiat între părți nu prevede altfel.'
    );
  const stop = (title: string, summary: string) => ({
    ...message(title, summary, 'Necesar de verificat'),
    notes,
    sources,
  });
  if (get('project') === 'unknown')
    return stop(
      'Verifică dacă există documentație',
      'Întreabă administratorul clădirii despre proiect sau scenariu înainte de a folosi o estimare.'
    );
  if (get('project') === 'yes')
    return stop(
      'Consultă proiectul',
      'Verifică numărul, tipul și amplasarea în documentația tehnică. Dacă spațiul s-a schimbat sau datele lipsesc, consultă un specialist.'
    );
  if (!get('project') || !get('building') || (shop && !activity))
    return stop(
      'Completează datele spațiului',
      'Indică activitatea, amplasarea și dacă ai documentația tehnică.'
    );
  if (shop && activity === 'service')
    return stop(
      'Se aplică alte reguli',
      'Prestările de servicii sunt excluse din regula pentru magazine. Verifică documentația tehnică.'
    );
  if (shop && get('levels') !== 'one')
    return stop(
      'Verifică dotarea pe niveluri',
      'Estimarea pentru magazine este limitată la un singur nivel. Confirmă numărul de niveluri și cerințele pentru fiecare cu un specialist.'
    );
  if (!data.has('confirmed') || !get('storage') || get('storage') === 'unknown')
    return stop(
      'Confirmă suprafața totală',
      'Verifică dacă sunt incluse depozitul și spațiile administrative aferente, fără să numeri aceeași zonă de două ori. Apoi confirmă suprafața.'
    );
  const areas = data.getAll('area').map(Number);
  const counts = data.getAll('count').map(String);
  const levels = data.getAll('floor').map(String);
  const inventory = get('inventory');
  if (
    !inventory ||
    !areas.length ||
    areas.some(
      (n) =>
        !Number.isFinite(n) ||
        n <= 0 ||
        n > 1000000 ||
        Math.abs(n * 100 - Math.round(n * 100)) > 0.000001
    )
  )
    return stop(
      'Verifică suprafețele și dotarea',
      'Completează fiecare arie în m², cu maximum două zecimale, și spune dacă ai deja stingătoare.'
    );
  if (
    inventory === 'yes' &&
    (counts.length !== areas.length ||
      counts.some((n) => !/^\d{1,5}$/.test(n)) ||
      !data.has('qualified'))
  )
    return stop(
      'Confirmă stingătoarele existente',
      unitCriteria(shop) + ' Dacă nu le poți verifica, alege „Nu știu” pentru a vedea doar minimul.'
    );
  const spaces = areas.map((area, i) => ({
    area,
    name: shop ? 'Magazin' : levels[i] || 'Spațiul ' + (i + 1),
    existing: inventory === 'unknown' ? null : inventory === 'no' ? 0 : Number(counts[i]),
  }));
  const special = get('special'),
    voltage = get('voltage');
  const risks = Object.keys(hazards).filter((k) => special === 'yes' && data.has(k));
  const electric = data.has('electric');
  if (!special)
    return stop('Verifică riscurile', 'Spune dacă există alte activități sau riscuri speciale.');
  if (special === 'unknown' || risks.includes('unknownRisk') || (electric && voltage !== 'low')) {
    return stop(
      'Identifică riscul înainte de calcul',
      electric && voltage !== 'low'
        ? voltage === 'high'
          ? 'Instalațiile peste 1.000 V nu sunt acoperite de calculator. Cere o evaluare de specialitate.'
          : 'Confirmă tensiunea instalațiilor înainte de a alege stingătoarele.'
        : 'Cere specialistului să verifice materialele, activitatea și cantitățile depozitate. Nu putem stabili tipul sau numărul.'
    );
  }
  if (special === 'yes' && !risks.length)
    return stop('Selectează riscurile', 'Indică ce riscuri ai identificat sau alege „Alt risc”.');
  const food = shop && activity === 'food';
  const caution = food || risks.length > 0;
  const result = caution
    ? stop(
        'Este nevoie de o evaluare',
        food
          ? 'Alimentația publică este exclusă din regula pentru magazine. Cere verificarea separată a bucătăriei și a zonei de vânzare.'
          : 'Suprafața nu este suficientă pentru riscurile selectate. Cere unui specialist să stabilească numărul și amplasarea.'
      )
    : minimum(spaces, shop);
  if (!caution) result.notes.push(...notes);
  else {
    result.details.push(
      spaces.map((s) => s.name + ' · ' + s.area.toLocaleString('ro-RO') + ' m²').join(', ')
    );
    if (risks.length)
      result.details.push(
        'Riscuri declarate — ' +
          risks.map((k) => hazards[k as keyof typeof hazards]).join(', ') +
          '.'
      );
  }
  result.sources = [
    ...sources,
    'O.M.A.I. 135/2023, art. 6 și anexa 1',
    'P 118/1-2025, art. 3.1.7.1 și anexa 10',
  ];
  if (risks.includes('batteries'))
    result.notes.push(
      'Depozitarea sau încărcarea bateriilor litiu-ion necesită evaluare separată. Exemplele nu acoperă acest risc.'
    );
  if (risks.includes('cooking'))
    result.notes.push(
      'Verifică împreună cu specialistul dacă bucătăriei i se aplică și art. 3.1.3.6 alin. (5) din P 118/1-2025.'
    );
  if (data.has('sensitive'))
    result.notes.push(
      'Confirmă cu specialistul compatibilitatea agentului cu echipamentele sensibile.'
    );
  for (const key of Object.keys(compatible) as (keyof typeof compatible)[]) {
    if (key === 'solid' ? data.has(key) : key === 'electric' ? electric : risks.includes(key))
      result.agents.push(compatible[key]);
  }
  if (result.agents.length)
    result.details.push(
      'Exemplele indică doar compatibilitatea. Un model poate acoperi mai multe riscuri. Verifică eticheta înainte de alegere.'
    );
  return result;
}
