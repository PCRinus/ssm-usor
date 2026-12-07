import lists from './fiam-code-lists.json' with { type: 'json' };
import agents from './fiam-material-agents.json' with { type: 'json' };
import { foldText } from './fold-text';

export type FiamCodedOption = { readonly code: string; readonly label: string };
export type FiamUncodedOption = {
  readonly code: null;
  readonly key: string;
  readonly label: string;
};
export type FiamOption = FiamCodedOption | FiamUncodedOption;
export type FiamMaterialAgent = FiamCodedOption & {
  readonly rowId: string;
  readonly parentCode: string | null;
};

export type FiamCodeLists = {
  readonly [List in keyof typeof lists]: ReadonlyArray<(typeof lists)[List][number]>;
};

export const fiamCodeLists: FiamCodeLists = lists;
export const fiamMaterialAgents: readonly FiamMaterialAgent[] = agents;

export function fiamOptionKey(option: FiamOption | FiamMaterialAgent): string {
  if ('rowId' in option) return option.rowId;
  return option.code ?? option.key;
}

function codeCharacters(value: string) {
  return value.toUpperCase().replace(/[.\s]/g, '');
}

function matches(option: FiamOption, text: string, code: string) {
  if (code && option.code !== null && codeCharacters(option.code).startsWith(code)) return true;
  return text !== '' && foldText(option.label).includes(text);
}

export function searchFiamCodes<Option extends FiamOption>(
  options: readonly Option[],
  query: string
) {
  const text = foldText(query);
  const code = codeCharacters(query);
  if (!text && !code) return options;

  return options.filter((option) => matches(option, text, code));
}

export function searchFiamMaterialAgents(query: string) {
  return searchFiamCodes(fiamMaterialAgents, query);
}
