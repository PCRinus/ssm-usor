import { foldText } from '@ssm-usor/contracts';

export const publicBody = 'institutie_publica';

// ADR 049: the name and address of a sole trader are its owner's personal data. ONRC's forms of
// natural persons, including the old family association.
const soleTraderForms = new Set(['PF', 'PFA', 'II', 'IF', 'AF']);

export const isSoleTraderForm = (form: string | null | undefined) =>
  soleTraderForms.has((form ?? '').trim().toUpperCase());

// A one-person professional office is named after its owner just the same.
const soleTraderWords =
  /\b(?:p ?f ?a|persoana fizica(?: autorizata)?|intreprindere (?:individuala|familiala)|asociatie familiala|cabinet medical individual|cmi|cabinet individual|cabinet (?:de )?avocat|birou (?:individual )?notarial(?: individual)?)\b|\b(?:i ?i|i ?f|a ?f)$/u;

export const isSoleTraderName = (name: string) => soleTraderWords.test(foldText(name));

const anafForms: [RegExp, string][] = [
  [/raspundere limitata/u, 'SRL'],
  [/pe actiuni/u, 'SA'],
  [/nume colectiv/u, 'SNC'],
  [/comandita simpla/u, 'SCS'],
  [/comandita pe actiuni/u, 'SCA'],
  [/regie autonoma/u, 'RA'],
  [/cooperativ/u, 'OC'],
  [/grup(?:ul)? de interes economic/u, 'GIE'],
  [/companie nationala|societate nationala/u, 'SA'],
];

const publicBodyWords =
  /^(?:uat |unitatea administrativ teritoriala )?(?:comuna|orasul|oras|municipiul|judetul|primaria|consiliul (?:judetean|local)|scoala|liceul|colegiul|gradinita|spitalul|universitatea|tribunalul|judecatoria|curtea de apel|parchetul|directia|inspectoratul|institutia prefectului|agentia|casa (?:judeteana|nationala)|serviciul public|centrul (?:scolar|judetean)|palatul copiilor|muzeul|biblioteca|teatrul|filarmonica|administratia|autoritatea|ministerul|politia|jandarmeria|academia|institutul national|camera de conturi)\b/u;

export const looksLikePublicBody = (name: string) => publicBodyWords.test(foldText(name));

export interface AnafStanding {
  formaJuridica: string;
  formaOrganizare: string;
  nrRegCom: string;
  stareInregistrare: string;
  inactive: boolean;
  struckOffOn: string;
}

export type Exclusion = 'sole_trader' | 'inactive' | 'struck_off';

export function anafExclusion(name: string, standing: AnafStanding): Exclusion | null {
  const form = foldText(`${standing.formaJuridica} ${standing.formaOrganizare}`);
  // ANAF leaves the form empty for a PFA or II; its trade register number starts with F.
  if (
    /^F/u.test(standing.nrRegCom.trim().toUpperCase()) ||
    isSoleTraderForm(standing.formaJuridica) ||
    isSoleTraderForm(standing.formaOrganizare) ||
    /persoana fizica|intreprindere (?:individuala|familiala)|asociatie familiala/u.test(form) ||
    isSoleTraderName(name)
  )
    return 'sole_trader';
  if (/^radiere/u.test(foldText(standing.stareInregistrare)) || standing.struckOffOn.trim())
    return 'struck_off';
  if (standing.inactive) return 'inactive';
  return null;
}

export function isRegisteredCompany(standing: AnafStanding) {
  return (
    /^[JC]\d/iu.test(standing.nrRegCom.trim()) &&
    foldText(standing.formaOrganizare) === 'persoana juridica'
  );
}

export function anafLegalForm(name: string, standing: AnafStanding) {
  const form = foldText(standing.formaJuridica);
  for (const [pattern, short] of anafForms) if (pattern.test(form)) return short;
  if (!standing.nrRegCom.trim() && looksLikePublicBody(name)) return publicBody;
  return standing.formaJuridica.trim() ? standing.formaJuridica.trim().slice(0, 60) : null;
}

export function onrcLegalForm(form: string) {
  const value = form.trim().toUpperCase();
  return value && value !== 'N/A' ? value : null;
}
