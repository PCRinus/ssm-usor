import {
  type BuiltInDocumentTypeKey,
  capitalized,
  type DatedDocumentTypeKey,
  fireSafetyDocumentTitles,
  type FireSafetyTypeKeyFromTenEmployees,
  fireSafetyTypeKeysFromTenEmployees,
  isDatedDocumentType,
  occupationalSafetyDocumentTitles,
  periodLabel,
  requiredWorkersRepresentatives,
  workersRepresentativesCount,
} from '@ssm-usor/contracts';

import type { ClientDocumentListResponse } from '@/api/generated/api';
import { employeeCountLabel } from '@/features/job-positions/job-position-schema';

export type ClientDocument = ClientDocumentListResponse['items'][number];

// The template titles, held to the manifests by a test.
export const notGeneratedTitles: Record<BuiltInDocumentTypeKey, string> = {
  ...occupationalSafetyDocumentTitles,
  ...fireSafetyDocumentTitles,
};

// A dated type's row is named for its half-year (ADR 020): "Raport de evaluare, semestrul II 2026".
const datedLabels: Record<DatedDocumentTypeKey, string> = {
  fire_annual_report: 'Raport de evaluare',
};

const datedNames: Record<DatedDocumentTypeKey, string> = {
  fire_annual_report: 'raportul de evaluare',
};

export function datedTitle(document: Pick<ClientDocument, 'typeKey' | 'title' | 'period'>) {
  const label = isDatedDocumentType(document.typeKey) ? datedLabels[document.typeKey] : null;
  return document.period === null
    ? (label ?? document.title)
    : `${label ?? document.title}, ${periodLabel(document.period)}`;
}

export function periodHint(typeKeys: readonly DatedDocumentTypeKey[]) {
  const names = typeKeys.map((typeKey) => datedNames[typeKey]);
  const listed =
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} și ${names.at(-1)}`;
  return `Semestrul pentru care se întocmește ${listed}; un alt semestru face un document nou.`;
}

/**
 * Mirrors the headcount rules of the API's `documentApplies`, which decides what a generation
 * makes; the annex on the electronic signature, which depends on participants, and the
 * installation register below ten employees, which depends on the installations, the app knows
 * only from the list's `notApplicable`.
 */
export function appliesAt(typeKey: string, currentEmployeeCount: number) {
  if (typeKey === 'decision_workers_representative') {
    return requiredWorkersRepresentatives(currentEmployeeCount) > 0;
  }
  if ((fireSafetyTypeKeysFromTenEmployees as readonly string[]).includes(typeKey)) {
    return currentEmployeeCount >= 10;
  }
  return true;
}

/** What the employee count means for decision 1.5, said where documents are generated. */
export function workersRepresentativesRule(currentEmployeeCount: number, generated: boolean) {
  const count = `${employeeCountLabel(currentEmployeeCount)} în lista clientului`;
  const needed = requiredWorkersRepresentatives(currentEmployeeCount);
  if (needed === 0) {
    return generated
      ? `${count}. Decizia privind reprezentanții lucrătorilor este deja generată și rămâne în documentație, deși este necesară doar de la 10 lucrători.`
      : `${count}, așa că decizia privind reprezentanții lucrătorilor nu se generează. Este necesară de la 10 lucrători.`;
  }
  const representatives = workersRepresentativesCount(needed);
  if (generated) {
    return `${count}, așa că este nevoie de cel puțin ${representatives} ${needed === 1 ? 'al' : 'ai'} lucrătorilor. Decizia privind reprezentanții lucrătorilor este deja generată.`;
  }
  return `${count}, așa că se generează și decizia privind reprezentanții lucrătorilor, cu cel puțin ${representatives}.`;
}

const fromTenEmployeesNames: Record<FireSafetyTypeKeyFromTenEmployees, string> = {
  fire_decision_seasons: 'decizia privind perioadele caniculare și sezonul rece',
  fire_decision_control: 'decizia privind controlul propriu',
  fire_installation_register: 'registrul de control pentru instalații',
  fire_site_sheet: 'fișa obiectivului',
};

function named(typeKeys: readonly FireSafetyTypeKeyFromTenEmployees[]) {
  const names = typeKeys.map((typeKey) => fromTenEmployeesNames[typeKey]);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} și ${names.at(-1)}`;
}

const installationsWithRegister =
  'instalații de detectare, semnalizare, stingere sau evacuare a fumului';

/**
 * What the employee count means for the fire-safety documents required from ten employees
 * (ADR 020), said where documents are generated. Below ten the installation register follows the
 * installations, which the app knows from the list's `notApplicable`.
 */
export function fireSafetyHeadcountRule(
  currentEmployeeCount: number,
  generatedTypeKeys: readonly string[],
  notApplicable: readonly string[]
) {
  const count = `${employeeCountLabel(currentEmployeeCount)} în lista clientului`;
  if (currentEmployeeCount >= 10) {
    const due = fireSafetyTypeKeysFromTenEmployees.filter(
      (typeKey) => !generatedTypeKeys.includes(typeKey)
    );
    return due.length > 0 ? `${count}, așa că se generează și ${named(due)}.` : `${count}.`;
  }
  // An existing register leaves `notApplicable` whatever the installations, so it goes unsaid.
  const byHeadcount = fireSafetyTypeKeysFromTenEmployees.filter(
    (typeKey) => typeKey !== 'fire_installation_register'
  );
  const generated = byHeadcount.filter((typeKey) => generatedTypeKeys.includes(typeKey));
  const lacking = byHeadcount.filter((typeKey) => !generatedTypeKeys.includes(typeKey));
  const one = (typeKeys: readonly string[], singular: string, plural: string) =>
    typeKeys.length === 1 ? singular : plural;
  const kept =
    generated.length > 0
      ? ` ${capitalized(named(generated))} există deja și ${one(generated, 'rămâne', 'rămân')} în documentație, deși ${one(generated, 'se cere', 'se cer')} doar de la 10 lucrători.`
      : '';
  const register = generatedTypeKeys.includes('fire_installation_register')
    ? ''
    : notApplicable.includes('fire_installation_register')
      ? ` Registrul de control pentru instalații nu se generează: la punctele de lucru din documentație clientul nu are ${installationsWithRegister}.`
      : ` Registrul de control pentru instalații se generează, fiindcă la punctele de lucru din documentație clientul are ${installationsWithRegister}.`;
  return lacking.length > 0
    ? `${count}, așa că ${named(lacking)} nu se generează. ${one(lacking, 'Se cere', 'Se cer')} de la 10 lucrători.${kept}${register}`
    : `${count}.${kept}${register}`;
}

export function fromFiftyWorkersGap(currentEmployeeCount: number) {
  if (currentEmployeeCount < 50) return null;
  if (currentEmployeeCount >= 250) {
    return 'De la 250 de lucrători, legea cere în plus un serviciu intern de prevenire și protecție și un comitet de securitate și sănătate în muncă (H.G. 1425/2006, art. 19 și 57). Aplicația nu generează încă aceste documente.';
  }
  return 'De la 50 de lucrători, legea cere în plus un lucrător desemnat sau un serviciu intern de prevenire și protecție și un comitet de securitate și sănătate în muncă (H.G. 1425/2006, art. 18 și 57). Aplicația nu generează încă aceste documente.';
}
