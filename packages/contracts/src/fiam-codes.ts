// Ordinul 3/2007 annex 3 classifications:
// - https://legislatie.just.ro/Public/DetaliiDocument/79176
// - https://www.inspectiamuncii.ro/documents/656708/1337746/FIAM_2007.pdf/8b2bbeaf-5e83-4cd2-86e5-6f9b76565ebc
// - https://www.pensii-botosani.ro/img/uploads/file/Legislatie/Ordin_3_2007.pdf
import lists from './fiam-code-lists.json' with { type: 'json' };
import agents from './fiam-material-agents.json' with { type: 'json' };
import { foldText } from './fold-text';

export type FiamCodedOption = { readonly code: string; readonly label: string };
export type FiamUncodedOption = {
  readonly code: null;
  readonly key: string;
  readonly label: string;
};
export type FiamCountyOption = FiamCodedOption & {
  readonly regionCode: string;
  readonly geographicCode: string;
};
export type FiamOption = FiamCodedOption | FiamUncodedOption;
export type FiamMaterialAgent = FiamCodedOption & {
  readonly rowId: string;
};

type UncodedList =
  | 'accidentScope'
  | 'accidentType'
  | 'activityFrequency'
  | 'activityParticipation'
  | 'activityTraining'
  | 'employerType'
  | 'maritalStatus'
  | 'ownership'
  | 'rescue'
  | 'safetyOrganization'
  | 'shiftLength';

export type FiamCodeLists = {
  readonly [List in keyof typeof lists]: List extends 'county'
    ? readonly FiamCountyOption[]
    : List extends UncodedList
      ? readonly FiamUncodedOption[]
      : readonly FiamCodedOption[];
};

function hydrateOption(
  list: string,
  row: readonly (string | null)[]
): FiamOption | FiamCountyOption {
  if (list === 'county') {
    const [code, label, regionCode] = row as readonly [string, string, string];
    return { code, label, regionCode, geographicCode: regionCode + code };
  }
  if (row[0] === null) {
    const [, key, label] = row as readonly [null, string, string];
    return { code: null, key, label };
  }
  const [code, label] = row as readonly [string, string];
  return { code, label };
}

export const fiamCodeLists = Object.fromEntries(
  Object.entries(lists).map(([name, rows]) => [name, rows.map((row) => hydrateOption(name, row))])
) as unknown as FiamCodeLists;

const seenAgents = new Map<string, number>();
export const fiamMaterialAgents: readonly FiamMaterialAgent[] = agents.map(
  ([code = '', label = '']) => {
    const count = (seenAgents.get(code) ?? 0) + 1;
    seenAgents.set(code, count);
    return { rowId: count === 1 ? code : `${code}:${count}`, code, label };
  }
);

export function fiamOptionKey(option: FiamOption | FiamMaterialAgent): string {
  if ('rowId' in option) return option.rowId;
  return option.code ?? option.key;
}

function codeCharacters(value: string) {
  return value.toUpperCase().replace(/[.\s]/g, '');
}

function matches(option: FiamOption, words: readonly string[], code: string) {
  if (code && option.code !== null && codeCharacters(option.code).startsWith(code)) return true;
  const label = foldText(option.label);
  return words.length > 0 && words.every((word) => label.includes(word));
}

export function searchFiamCodes<Option extends FiamOption>(
  options: readonly Option[],
  query: string
) {
  const words = foldText(query).split(' ').filter(Boolean);
  const code = codeCharacters(query);
  if (words.length === 0 && !code) return options;

  return options.filter((option) => matches(option, words, code));
}

export function searchFiamMaterialAgents(query: string) {
  return searchFiamCodes(fiamMaterialAgents, query);
}
