import { countOf, printedDate } from '@ssm-usor/contracts';

import type { ClientOverviewResponseOverview as ClientOverview } from '@/api/generated/api';
import { riskZonesSection } from '@/features/risk-evaluations/risk-evaluation-schema';
import { overviewState } from '@/features/work-accidents/work-accident-format';

import { contractStateLabels } from './lead-contract-states';

export type TodoTone = 'late' | 'todo' | 'plain';

export type TodoTarget =
  | { kind: 'import'; importId: string }
  | { kind: 'fireSafetyMeans' }
  | { kind: 'workers'; attention: 'toTrain' | 'trainingDue' }
  | { kind: 'documents'; focus?: 'missing-data' }
  | { kind: 'fireSafetyDocuments'; focus?: 'missing-data' }
  | { kind: 'positions'; hash?: string }
  | { kind: 'portal' }
  | { kind: 'contract' };

// A sentence with its one emphasised part: `before`, `strong` in the tone's colour, `after`.
export type TodoRow = {
  key: string;
  tone: TodoTone;
  before?: string;
  strong: string;
  after?: string;
  action: string;
  target: TodoTarget;
};

export type RowStateTone = 'done' | 'todo' | 'late' | 'fact' | 'blank';

export type RowState = { tone: RowStateTone; text: string };

const toneOrder: Record<TodoTone, number> = { late: 0, todo: 1, plain: 2 };

const dataToFill = (count: number) => `${countOf(count, 'dată', 'date')} de completat`;

const hasData = (overview: ClientOverview) =>
  overview.currentEmployeeCount > 0 ||
  overview.documentation.occupationalSafety.state !== 'none' ||
  overview.documentation.fireSafety.state !== 'none' ||
  overview.lastTrainingHeldOn !== null ||
  overview.workAccidents !== null ||
  overview.fileCount > 0 ||
  overview.fireChecks.nextOn !== null ||
  overview.fireChecks.overdue !== null;

// Nothing filled in yet and nothing to do but fill it in: the data a new client misses is all
// it has to do. The overview has no count of workplaces or positions, so a client with only
// those is still shown its first steps, which start with them.
export const isNewClient = (overview: ClientOverview) =>
  !hasData(overview) &&
  todoRows(overview, (iso) => iso).every((row) => row.key.startsWith('missing-'));

export function todoRows(overview: ClientOverview, expiresOn: (iso: string) => string) {
  const rows: TodoRow[] = [];
  let importRow: TodoRow | null = null;
  const waiting = overview.import;
  if (waiting) {
    const until = expiresOn(waiting.expiresAt);
    importRow =
      waiting.status === 'confirmed' && waiting.openPartCount > 0
        ? {
            key: 'import',
            tone: 'todo',
            before: 'Importul din documentația veche are ',
            strong: `${countOf(waiting.openPartCount, 'parte', 'părți')} de verificat`,
            after: ` până pe ${until}`,
            action: 'Verifică importul',
            target: { kind: 'import', importId: waiting.id },
          }
        : {
            key: 'import',
            tone: 'todo',
            before: 'Importul din documentația veche e ',
            strong: 'gata de verificat',
            after: ` până pe ${until}`,
            action: 'Verifică importul',
            target: { kind: 'import', importId: waiting.id },
          };
  }

  const overdue = overview.fireChecks.overdue;
  if (overdue) {
    const parts = [
      overdue.equipmentCount > 0 && countOf(overdue.equipmentCount, 'stingător', 'stingătoare'),
      overdue.installationCount > 0 &&
        countOf(overdue.installationCount, 'instalație', 'instalații'),
    ].filter((part): part is string => Boolean(part));
    rows.push({
      key: 'fire-checks',
      tone: 'late',
      strong: parts.join(' și '),
      after: ` cu termenul de verificare depășit la ${overdue.workplaceName}, din ${printedDate(overdue.since)}`,
      action: 'Vezi mijloacele de apărare',
      target: { kind: 'fireSafetyMeans' },
    });
  }

  const training = overview.training;
  if (training.attentionCount > 0) {
    rows.push(
      training.overdueCount > 0
        ? {
            key: 'to-train',
            tone: 'late',
            strong: `${countOf(training.attentionCount, 'lucrător', 'lucrători')} de instruit`,
            after:
              training.overdueCount === training.attentionCount
                ? ', cu termenul instruirii depășit'
                : `, dintre care ${countOf(training.overdueCount, 'lucrător', 'lucrători')} cu termenul instruirii depășit`,
            action: 'Vezi lucrătorii de instruit',
            target: { kind: 'workers', attention: 'toTrain' },
          }
        : {
            key: 'to-train',
            tone: 'todo',
            strong: countOf(
              training.attentionCount,
              'lucrător neinstruit',
              'lucrători neinstruiți'
            ),
            after: ' încă',
            action: 'Vezi lucrătorii de instruit',
            target: { kind: 'workers', attention: 'toTrain' },
          }
    );
  }
  if (training.dueCount > 0) {
    rows.push({
      key: 'training-due',
      tone: 'todo',
      strong: countOf(training.dueCount, 'lucrător', 'lucrători'),
      after: ' cu instruirea scadentă în următoarele 30 de zile',
      action: 'Vezi instruirile scadente',
      target: { kind: 'workers', attention: 'trainingDue' },
    });
  }

  const sets = [
    { key: 'ssm', name: 'SSM', set: overview.documentation.occupationalSafety },
    { key: 'su', name: 'SU', set: overview.documentation.fireSafety },
  ] as const;
  for (const { key, name, set } of sets) {
    const target =
      key === 'ssm'
        ? { kind: 'documents' as const, focus: 'missing-data' as const }
        : { kind: 'fireSafetyDocuments' as const, focus: 'missing-data' as const };
    if (set.missingDataCount > 0 && set.waitingDataCount > 0) {
      rows.push({
        key: `missing-${key}`,
        tone: 'todo',
        strong: countOf(set.missingDataCount, 'dată lipsă', 'date lipsă'),
        after: ` pentru Documentația ${name} și ${countOf(set.waitingDataCount, 'dată', 'date')} pentru documentele în așteptare`,
        action: 'Completează datele',
        target,
      });
    } else if (set.missingDataCount > 0) {
      rows.push({
        key: `missing-${key}`,
        tone: 'todo',
        strong: countOf(set.missingDataCount, 'dată lipsă', 'date lipsă'),
        after: ` pentru Documentația ${name}`,
        action: 'Completează datele',
        target,
      });
    } else if (set.waitingDataCount > 0) {
      rows.push({
        key: `missing-${key}`,
        tone: 'todo',
        strong: countOf(set.waitingDataCount, 'dată lipsă', 'date lipsă'),
        after: ` pentru documentele ${name} în așteptare`,
        action: 'Completează datele',
        target,
      });
    }
  }
  for (const { key, name, set } of sets) {
    const target =
      key === 'ssm' ? { kind: 'documents' as const } : { kind: 'fireSafetyDocuments' as const };
    if (set.behindCount > 0) {
      rows.push({
        key: `behind-${key}`,
        tone: 'todo',
        strong: countOf(set.behindCount, `document ${name}`, `documente ${name}`),
        after: ' de actualizat',
        action: 'Deschide documentele',
        target,
      });
    }
  }

  if (overview.riskZoneSuggestionCount > 0) {
    rows.push({
      key: 'risk-zones',
      tone: 'todo',
      strong: countOf(
        overview.riskZoneSuggestionCount,
        'zonă de risc sugerată',
        'zone de risc sugerate'
      ),
      after: ' de verificat',
      action: 'Vezi zonele sugerate',
      target: { kind: 'positions', hash: riskZonesSection },
    });
  }

  if (overview.contract?.endingWithin60Days) {
    rows.push({
      key: 'contract-ending',
      tone: 'todo',
      before: 'Contractul de servicii ',
      strong: 'se încheie în următoarele 60 de zile',
      action: 'Deschide contractul',
      target: { kind: 'contract' },
    });
  }

  if (overview.pendingSignatureCount > 0) {
    rows.push({
      key: 'signatures',
      tone: 'plain',
      strong: countOf(overview.pendingSignatureCount, 'semnătură', 'semnături'),
      after: ' în așteptare în portal',
      action: 'Vezi semnăturile',
      target: { kind: 'portal' },
    });
  }

  // Array sort is stable, so rows of one tone keep the order above. The waiting import leads
  // whatever its tone: the app drops it at its deadline.
  rows.sort((a, b) => toneOrder[a.tone] - toneOrder[b.tone]);
  return importRow ? [importRow, ...rows] : rows;
}

const complete: RowState = { tone: 'done', text: 'Complet' };

function documentationState(set: ClientOverview['documentation']['occupationalSafety']): RowState {
  // The counts of these two are in "Ce e de făcut".
  if (set.missingDataCount > 0 || set.waitingDataCount > 0) {
    return { tone: 'todo', text: 'date lipsă' };
  }
  if (set.behindCount > 0) return { tone: 'todo', text: 'de actualizat' };
  if (set.state === 'none') return { tone: 'todo', text: 'negenerată' };
  if (set.state === 'in_progress') {
    return { tone: 'todo', text: `${set.issuedCount} din ${set.totalCount} emise` };
  }
  return { tone: 'done', text: 'Emisă' };
}

// Each fact once: a row whose fact has a sentence in "Ce e de făcut" says only its short state.
export function rowStates(overview: ClientOverview): Record<string, RowState> {
  const { training, documentation } = overview;
  const missing = (place: keyof ClientOverview['missingData']) => overview.missingData[place] ?? 0;
  const states: Record<string, RowState> = {};

  states.workers =
    training.overdueCount > 0
      ? { tone: 'late', text: 'instruire depășită' }
      : training.attentionCount > 0
        ? { tone: 'todo', text: 'de instruit' }
        : training.dueCount > 0
          ? { tone: 'todo', text: 'instruire scadentă' }
          : {
              tone: 'fact',
              text:
                overview.currentEmployeeCount === 0
                  ? 'niciun lucrător'
                  : countOf(overview.currentEmployeeCount, 'lucrător', 'lucrători'),
            };

  states.training =
    missing('training') > 0 ? { tone: 'todo', text: dataToFill(missing('training')) } : complete;

  states.trainings = {
    tone: 'fact',
    text: overview.lastTrainingHeldOn
      ? `ultima pe ${printedDate(overview.lastTrainingHeldOn)}`
      : 'nicio instruire încă',
  };

  states.portal =
    overview.pendingSignatureCount > 0
      ? { tone: 'fact', text: 'semnături în așteptare' }
      : { tone: 'fact', text: 'nicio semnătură în așteptare' };

  states.workAccidents = overviewState(overview.workAccidents);

  states.documents = documentationState(documentation.occupationalSafety);
  states.fireSafetyDocuments = documentationState(documentation.fireSafety);

  if (overview.contract) {
    const { state, endingWithin60Days } = overview.contract;
    states.contract = endingWithin60Days
      ? { tone: 'todo', text: 'se încheie curând' }
      : state === 'signed'
        ? { tone: 'done', text: 'Semnat' }
        : { tone: 'fact', text: contractStateLabels[state].toLocaleLowerCase('ro') };
  }

  states.files = {
    tone: 'fact',
    text:
      overview.fileCount === 0 ? 'niciun fișier' : countOf(overview.fileCount, 'fișier', 'fișiere'),
  };

  states.company =
    missing('company') > 0 ? { tone: 'todo', text: dataToFill(missing('company')) } : complete;
  states.workplaces =
    missing('workplaces') > 0
      ? { tone: 'todo', text: dataToFill(missing('workplaces')) }
      : complete;

  const nextCheck = overview.fireChecks.nextOn;
  states.fireSafetyMeans = overview.fireChecks.overdue
    ? { tone: 'late', text: 'termen depășit' }
    : missing('fireSafetyMeans') > 0
      ? { tone: 'todo', text: dataToFill(missing('fireSafetyMeans')) }
      : nextCheck
        ? { tone: 'fact', text: `următoarea verificare pe ${printedDate(nextCheck)}` }
        : complete;

  const positionsMissing = missing('jobPositions') + missing('riskEvaluations');
  states.positions =
    overview.riskZoneSuggestionCount > 0
      ? { tone: 'todo', text: 'zone de verificat' }
      : positionsMissing > 0
        ? { tone: 'todo', text: dataToFill(positionsMissing) }
        : complete;

  return states;
}

// A new client has nothing to warn about yet: what is still empty reads as grey, not amber.
export function newClientRowStates(overview: ClientOverview): Record<string, RowState> {
  const states = rowStates(overview);
  const blank: RowState = { tone: 'blank', text: 'de completat' };
  return Object.fromEntries(
    Object.entries(states).map(([key, state]) => [
      key,
      state.tone === 'todo' || state.tone === 'late' ? blank : state,
    ])
  );
}
