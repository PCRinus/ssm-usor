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
    case 'WAS05':
      return ApiError.conflict(
        workAccidentStatementErrorReasons.caseHasSigned,
        'The case holds signed statements, which are kept.'
      );
    case 'WAS02':
    case 'WAC05':
    case '40P01':
      return workAccidentChanged();
    case 'WAC06':
      return ApiError.conflict(
        workAccidentErrorReasons.victimInUse,
        'A victim with sendings, statements, or case documents cannot be removed.'
      );
    case '22023':
      return new ApiError('validation_error');
    default:
      return fromDatabaseError(error, context);
  }
}
