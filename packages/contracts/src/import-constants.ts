export const importStatuses = [
  'uploading',
  'preparing',
  'sorting',
  'reading',
  'checking',
  'ready',
  'confirmed',
  'abandoned',
  'failed',
] as const;

export type ImportStatus = (typeof importStatuses)[number];

export const importKinds = ['client', 'employees'] as const;
export type ImportKind = (typeof importKinds)[number];

/** `reason` values on import errors, so the SPA can word them itself. */
export const importErrorReasons = {
  unavailable: 'import_unavailable',
  notUploading: 'import_not_uploading',
  tooLarge: 'import_too_large',
  empty: 'import_empty',
  duplicatePath: 'import_duplicate_path',
  typeMismatch: 'import_type_mismatch',
  systemFile: 'import_system_file',
  notReady: 'import_not_ready',
  changed: 'import_changed',
  ended: 'import_ended',
  incomplete: 'import_incomplete',
  refused: 'import_refused',
  otherCompany: 'import_other_company',
  clientExists: 'import_client_exists',
  alreadySplit: 'import_already_split',
  notOtherCompany: 'import_not_other_company',
  outdated: 'import_outdated',
  notSetAside: 'import_file_not_set_aside',
  tooMuchText: 'import_too_much_text',
  tooManyScans: 'import_too_many_scans',
  wrongKind: 'import_wrong_kind',
  photosOnly: 'import_photos_only',
  noFoundSheets: 'import_no_found_sheets',
  creditsInsufficient: 'credits_insufficient',
  clientUnconfirmed: 'import_client_unconfirmed',
  partNotReady: 'import_part_not_ready',
  partExpired: 'import_part_expired',
  partNotFailed: 'import_part_not_failed',
  titleTaken: 'instruction_title_taken',
  nameTaken: 'evaluation_profile_name_taken',
  reportImpersonated: 'import_report_impersonated',
} as const;
