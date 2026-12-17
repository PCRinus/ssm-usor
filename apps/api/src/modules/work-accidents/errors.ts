import { workAccidentErrorReasons, workAccidentStatementErrorReasons } from '@ssm-usor/contracts';

import { fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { workAccidentNotFound } from './cases';

export const workAccidentClosed = () =>
  ApiError.conflict(
    workAccidentErrorReasons.closed,
    'Reopen this accident case before changing it.'
  );
export const workAccidentChanged = () =>
  ApiError.conflict(
    workAccidentErrorReasons.changed,
    'The accident case changed during the request.'
  );
export const evidenceUnavailable = () =>
  ApiError.conflict(
    workAccidentErrorReasons.evidenceUnavailable,
    'The selected evidence is unavailable.'
  );
export const evidenceLocked = () =>
  ApiError.conflict(
    workAccidentErrorReasons.evidenceLocked,
    'Evidence included in a sending cannot be deleted.'
  );
export const documentRevisionUnavailable = () =>
  ApiError.conflict(
    'work_accident_revision_unavailable',
    'The selected issued revision is unavailable in this accident case.'
  );
export const invalidStep = () =>
  new ApiError(
    'validation_error',
    'This step does not apply to the case or victim.',
    undefined,
    workAccidentErrorReasons.invalidStep
  );
export const minorStatementsInUse = () =>
  ApiError.conflict(
    workAccidentErrorReasons.minorStatementsInUse,
    'Void the live statements before unticking statements taken.'
  );
export const statementFormOutdated = () =>
  ApiError.conflict(
    workAccidentStatementErrorReasons.formOutdated,
    'The statement was signed on the form of another route; void it and request a new one.'
  );

export function workAccidentDatabaseError(
  error: { code?: string | null; message?: string },
  context: string
) {
  switch (error.code) {
    case 'P0002':
      return workAccidentNotFound();
    case 'WAC01':
      return workAccidentClosed();
    case 'WAC02':
      return ApiError.conflict(
        workAccidentErrorReasons.communicated,
        'The communication has already been completed or recorded as sent.'
      );
    case 'WAC03':
      return evidenceLocked();
    case 'WAC04':
      return evidenceUnavailable();
    case 'WAC08':
      return documentRevisionUnavailable();
    case 'WAC09':
      return minorStatementsInUse();
    case 'WAS03':
      return ApiError.conflict(
        workAccidentStatementErrorReasons.notAwaiting,
        'The statement is not in a state that allows this.'
      );
    case 'SIG05':
      if (error.message === 'agreement_withdrawn') {
        return ApiError.conflict(
          'agreement_withdrawn',
          'This worker withdrew their agreement. Take the statement on paper.'
        );
      }
      break;
    case '23505':
      if (error.message?.includes('work_accident_statements_medical_declaration_key')) {
        return ApiError.conflict(
          workAccidentStatementErrorReasons.declarationRefused,
          'The case already holds a declaration.'
        );
      }
      if (error.message?.includes('work_accident_statements_open_employee_key')) {
        return ApiError.conflict(
          workAccidentStatementErrorReasons.alreadyRequested,
          'A statement is already asked of this worker in this case.'
        );
      }
      break;
    case 'WAS07':
      return ApiError.conflict(
        workAccidentStatementErrorReasons.declarationRefused,
        'Only a case started from a medical certificate asks for a declaration.'
      );
    case 'WAS08':
      return statementFormOutdated();
    case 'WAS05':
      return ApiError.conflict(
        workAccidentStatementErrorReasons.caseHasSigned,
        'The case holds signed statements, which are kept.'
      );
    case 'WAS02':
    case 'WAC05':
    case '40P01':
    case '55P03':
      return workAccidentChanged();
    case 'WAC06':
      return ApiError.conflict(
        workAccidentErrorReasons.victimInUse,
        'A victim with sendings, statements, or case documents cannot be removed.'
      );
    case '22023':
      return new ApiError('validation_error');
  }
  return fromDatabaseError(error, context);
}
