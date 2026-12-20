import {
  knowledgeTestCodeOf,
  maritalStatusLabels,
  supplementaryTrainingReasonLabels,
  type TrainingDomain,
  trainingPhaseLabels,
  trainingSourceLabels,
} from '@ssm-usor/contracts';

import type { Database } from '../../../database.types';
import { everyRow, fromDatabaseError } from '../../../lib/db';
import { byRomanianName } from '../../../lib/romanian';
import type { CsvCellValue } from '../archive/csv';
import { sanitizeFolderName } from '../archive/names';
import type { OrganizationExportQueueDeps } from '../queue';
import type {
  ArchiveFileSource,
  SliceExport,
  SliceListing,
  SliceListingContext,
} from '../slice-source';
import {
  cellString,
  clientFilesBucketMaxBytes,
  csvFile,
  dateOf,
  documentsBucketMaxBytes,
  extensionFromFileName,
  folderWithSuffix,
  type PathRegistry,
  shouldSkipKey,
} from './paths';

type Tables = Database['public']['Tables'];

type EmployeeExportRow = Pick<
  Tables['employees']['Row'],
  | 'id'
  | 'last_name'
  | 'first_name'
  | 'cnp'
  | 'employee_number'
  | 'job_title'
  | 'contract_number'
  | 'hired_at'
  | 'status'
  | 'terminated_at'
  | 'email'
  | 'phone'
  | 'birth_date'
  | 'birth_place'
  | 'home_address'
  | 'residence_address'
  | 'education'
  | 'qualification'
  | 'authorizations'
  | 'blood_group'
  | 'rh_factor'
  | 'commute_route'
  | 'commute_minutes'
  | 'commute_means'
  | 'commute_means_other'
  | 'cor_code'
  | 'citizenship'
  | 'first_employment_on'
  | 'occupation_started_on'
  | 'marital_status'
  | 'children_in_care'
  | 'minor_children_in_care'
  | 'other_dependants'
  | 'notes'
  | 'updated_at'
> & {
  job_positions: { name: string } | null;
  client_workplaces: { name: string } | null;
};

type TrainingRecordExportRow = Pick<
  Tables['training_records']['Row'],
  | 'id'
  | 'employee_id'
  | 'occupation'
  | 'phase'
  | 'admitted_on'
  | 'admitted_by_name'
  | 'admitted_by_job_title'
> & {
  trainings: Pick<
    Tables['trainings']['Row'],
    | 'domain'
    | 'phase'
    | 'held_on'
    | 'duration_minutes'
    | 'material'
    | 'trainer_name'
    | 'trainer_job_title'
    | 'verifier_name'
    | 'verifier_job_title'
    | 'supplementary_reason'
    | 'source'
    | 'notes'
  >;
};

type TrainingSignatureRow = Tables['training_signatures']['Row'];
type SignedSheetRow = Pick<
  Tables['signed_sheets']['Row'],
  'id' | 'employee_id' | 'domain' | 'sequence' | 'storage_path' | 'updated_at'
>;
type TestResultRow = Pick<
  Tables['test_results']['Row'],
  'id' | 'employee_id' | 'domain' | 'test' | 'taken_on'
>;
type TestSheetRow = Pick<
  Tables['test_sheets']['Row'],
  'id' | 'employee_id' | 'test_result_id' | 'storage_path' | 'generated_at' | 'updated_at'
>;
type TestSheetSignatureRow = Tables['test_sheet_signatures']['Row'];
type AgreementRow = Pick<
  Tables['employee_signing_agreements']['Row'],
  | 'employee_id'
  | 'state'
  | 'storage_path'
  | 'client_file_id'
  | 'withdrawal_file_id'
  | 'signed_at'
  | 'updated_at'
>;
type AgreementSignatureRow = Tables['agreement_signatures']['Row'];
type DutyAcknowledgementRow = Pick<
  Tables['employee_duty_acknowledgements']['Row'],
  'id' | 'employee_id' | 'client_file_id' | 'recorded_at'
>;
type ClientFileScanRow = Pick<
  Tables['client_files']['Row'],
  'id' | 'original_file_name' | 'storage_path' | 'size_bytes' | 'updated_at'
>;

const employeeFolderMaxLength = 40;
const domainOrder: readonly TrainingDomain[] = ['ssm', 'su'];
const domainLabels: Record<TrainingDomain, string> = { ssm: 'SSM', su: 'SU' };

const employeeRegisterHeaders = [
  'Nume',
  'Prenume',
  'CNP',
  'Marcă',
  'Post de lucru',
  'Funcția din contract',
  'Punct de lucru',
  'Număr contract',
  'Data angajării',
  'Stare',
  'Data plecării',
  'E-mail',
  'Telefon',
  'Data nașterii',
  'Locul nașterii',
  'Domiciliu',
  'Reședință',
  'Studii',
  'Calificare',
  'Autorizări',
  'Grupă sanguină',
  'Factor Rh',
  'Traseu deplasare',
  'Durată deplasare (min)',
  'Mijloace deplasare',
  'Cod COR',
  'Cetățenie',
  'Data primei încadrări',
  'Data încadrării în ocupație',
  'Stare civilă',
  'Copii în întreținere',
  'Copii minori în întreținere',
  'Alte persoane în întreținere',
  'Observații',
] as const;

const trainingRegisterHeaders = [
  'Nume',
  'Prenume',
  'Post / Ocupație',
  'Domeniu',
  'Tip instruire',
  'Data instruirii',
  'Durată (min)',
  'Material predat',
  'Instructor',
  'Funcție instructor',
  'Verificator',
  'Funcție verificator',
  'Motiv instruire suplimentară',
  'Admis la lucru la',
  'Admis de',
  'Funcție admitere',
  'Sursă',
  'Observații',
] as const;

const trainingSignatureColumns = [
  'id',
  'organization_id',
  'client_id',
  'training_record_id',
  'request_id',
  'slot',
  'method',
  'signer_account_id',
  'signer_name',
  'signer_job_title',
  'channel',
  'address',
  'code_sent_at',
  'code_verified_at',
  'signed_at',
  'digest_before',
  'digest_after',
  'certificate_serial',
  'client_ip',
  'user_agent',
  'signing_session_id',
  'marked_by',
  'voided_at',
  'voided_by',
  'void_reason',
  'created_at',
] as const satisfies readonly (keyof TrainingSignatureRow)[];

const testSheetSignatureColumns = [
  'id',
  'organization_id',
  'client_id',
  'test_sheet_id',
  'request_id',
  'slot',
  'method',
  'signer_account_id',
  'signer_name',
  'signer_job_title',
  'channel',
  'address',
  'code_sent_at',
  'code_verified_at',
  'signed_at',
  'digest_before',
  'digest_after',
  'certificate_serial',
  'client_ip',
  'user_agent',
  'signing_session_id',
  'marked_by',
  'created_at',
] as const satisfies readonly (keyof TestSheetSignatureRow)[];

const agreementSignatureColumns = [
  'id',
  'organization_id',
  'client_id',
  'employee_id',
  'party',
  'text_version',
  'signer_account_id',
  'signer_name',
  'channel',
  'address',
  'code_sent_at',
  'code_verified_at',
  'signed_at',
  'digest_before',
  'digest_after',
  'certificate_serial',
  'client_ip',
  'user_agent',
  'signing_session_id',
  'storage_path',
  'created_at',
] as const satisfies readonly (keyof AgreementSignatureRow)[];

function employeeDisplayName(employee: Pick<EmployeeExportRow, 'last_name' | 'first_name'>) {
  return `${employee.last_name} ${employee.first_name}`.trim();
}

function planEmployeeFolders(
  paths: PathRegistry,
  employeesDir: string,
  employees: readonly EmployeeExportRow[],
  fixedFolders?: Readonly<Record<string, string>>
): Record<string, string> {
  const folders: Record<string, string> = {};
  if (fixedFolders) {
    for (const [employeeId, folderPath] of Object.entries(fixedFolders)) {
      folders[employeeId] = folderPath;
      paths.reserveFolder(folderPath);
    }
  }

  const baseCounts = new Map<string, number>();
  for (const employee of employees) {
    const base = sanitizeFolderName(employeeDisplayName(employee), {
      parentPath: employeesDir,
      maxLength: employeeFolderMaxLength,
    });
    const key = base.toLowerCase();
    baseCounts.set(key, (baseCounts.get(key) ?? 0) + 1);
  }

  for (const employee of employees) {
    if (folders[employee.id]) continue;
    const displayName = employeeDisplayName(employee);
    const base = sanitizeFolderName(displayName, {
      parentPath: employeesDir,
      maxLength: employeeFolderMaxLength,
    });
    const colliding = (baseCounts.get(base.toLowerCase()) ?? 0) > 1;
    const position = employee.job_positions?.name?.trim() || employee.job_title.trim();
    const rawFolder =
      colliding && position
        ? folderWithSuffix(displayName, position, employeeFolderMaxLength)
        : displayName;
    folders[employee.id] = paths.folder(employeesDir, rawFolder, employeeFolderMaxLength);
  }
  return folders;
}

async function loadScanFiles(
  deps: OrganizationExportQueueDeps,
  organizationId: string,
  clientId: string,
  fileIds: readonly string[]
): Promise<Map<string, ClientFileScanRow>> {
  const result = new Map<string, ClientFileScanRow>();
  const uniqueIds = [...new Set(fileIds)];
  for (let start = 0; start < uniqueIds.length; start += 100) {
    const batch = uniqueIds.slice(start, start + 100);
    const { data, error } = await deps.db
      .from('client_files')
      .select('id, original_file_name, storage_path, size_bytes, updated_at')
      .eq('organization_id', organizationId)
      .eq('client_id', clientId)
      .in('id', batch);
    if (error) throw fromDatabaseError(error, 'read employee scan files for export');
    for (const row of data) result.set(row.id, row);
  }
  return result;
}

function commuteMeansText(means: readonly string[], other: string | null) {
  const items = [...means];
  if (other?.trim()) items.push(other.trim());
  return items.join(', ');
}

export type EmployeesCollectResult = SliceListing & {
  claimedClientFileIds: Set<string>;
  employeeFolders: Record<string, string>;
};

export async function collectClientEmployees(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport,
  context?: SliceListingContext
): Promise<EmployeesCollectResult> {
  const organizationId = exportRow.organizationId;
  const afterKey = context?.afterKey;
  const employees = await everyRow((from, to) => {
    let query = deps.db
      .from('employees')
      .select(
        'id, last_name, first_name, cnp, employee_number, job_title, contract_number, hired_at, status, terminated_at, email, phone, birth_date, birth_place, home_address, residence_address, education, qualification, authorizations, blood_group, rh_factor, commute_route, commute_minutes, commute_means, commute_means_other, cor_code, citizenship, first_employment_on, occupation_started_on, marital_status, children_in_care, minor_children_in_care, other_dependants, notes, updated_at, job_positions(name), client_workplaces!employees_workplace_in_client(name)'
      )
      .eq('organization_id', organizationId)
      .eq('client_id', clientId)
      .is('archived_at', null);
    if (!exportRow.includeArchived) query = query.eq('status', 'active');
    return query.order('id').range(from, to).returns<EmployeeExportRow[]>();
  }, 'list employees for export');

  if (employees.length === 0) {
    return {
      files: [],
      omissions: [],
      claimedClientFileIds: new Set(),
      employeeFolders: context?.employeeFolders ? { ...context.employeeFolders } : {},
    };
  }

  employees.sort((a, b) =>
    byRomanianName(
      { id: a.id, name: employeeDisplayName(a) },
      { id: b.id, name: employeeDisplayName(b) }
    )
  );
  const employeeIndex = new Map(employees.map((employee, index) => [employee.id, index]));
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));

  const [
    trainingRecords,
    trainingSignatures,
    signedSheets,
    testResults,
    testSheets,
    testSheetSignatures,
    agreements,
    agreementSignatures,
    dutyAcknowledgements,
  ] = await Promise.all([
    everyRow(
      (from, to) =>
        deps.db
          .from('training_records')
          .select(
            'id, employee_id, occupation, phase, admitted_on, admitted_by_name, admitted_by_job_title, trainings!inner(domain, phase, held_on, duration_minutes, material, trainer_name, trainer_job_title, verifier_name, verifier_job_title, supplementary_reason, source, notes)'
          )
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('id')
          .range(from, to)
          .returns<TrainingRecordExportRow[]>(),
      'list training records for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('training_signatures')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('signed_at')
          .order('created_at')
          .order('id')
          .range(from, to)
          .returns<TrainingSignatureRow[]>(),
      'list training signatures for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('signed_sheets')
          .select('id, employee_id, domain, sequence, storage_path, updated_at')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('domain')
          .order('sequence')
          .order('id')
          .range(from, to)
          .returns<SignedSheetRow[]>(),
      'list signed sheets for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('test_results')
          .select('id, employee_id, domain, test, taken_on')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('taken_on')
          .order('domain')
          .order('test')
          .order('id')
          .range(from, to)
          .returns<TestResultRow[]>(),
      'list test results for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('test_sheets')
          .select('id, employee_id, test_result_id, storage_path, generated_at, updated_at')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('generated_at')
          .order('id')
          .range(from, to)
          .returns<TestSheetRow[]>(),
      'list test sheets for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('test_sheet_signatures')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('signed_at')
          .order('created_at')
          .order('id')
          .range(from, to)
          .returns<TestSheetSignatureRow[]>(),
      'list test sheet signatures for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('employee_signing_agreements')
          .select(
            'employee_id, state, storage_path, client_file_id, withdrawal_file_id, signed_at, updated_at'
          )
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('employee_id')
          .range(from, to)
          .returns<AgreementRow[]>(),
      'list signing agreements for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('agreement_signatures')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('signed_at')
          .order('created_at')
          .order('id')
          .range(from, to)
          .returns<AgreementSignatureRow[]>(),
      'list agreement signatures for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('employee_duty_acknowledgements')
          .select('id, employee_id, client_file_id, recorded_at')
          .eq('organization_id', organizationId)
          .eq('client_id', clientId)
          .order('recorded_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to)
          .returns<DutyAcknowledgementRow[]>(),
      'list duty acknowledgements for export'
    ),
  ]);

  const includedRecords = trainingRecords
    .filter((record) => employeeById.has(record.employee_id))
    .sort((a, b) => {
      const empDiff = employeeIndex.get(a.employee_id)! - employeeIndex.get(b.employee_id)!;
      if (empDiff !== 0) return empDiff;
      return (
        a.trainings.held_on.localeCompare(b.trainings.held_on) ||
        a.trainings.domain.localeCompare(b.trainings.domain) ||
        a.trainings.phase.localeCompare(b.trainings.phase) ||
        a.id.localeCompare(b.id)
      );
    });

  const recordMetaById = new Map(
    includedRecords.map((record) => [
      record.id,
      { employeeId: record.employee_id, domain: record.trainings.domain },
    ])
  );

  const signaturesByEmployeeDomain = new Map<string, TrainingSignatureRow[]>();
  for (const sig of trainingSignatures) {
    const meta = recordMetaById.get(sig.training_record_id);
    if (!meta) continue;
    const key = `${meta.employeeId}:${meta.domain}`;
    const list = signaturesByEmployeeDomain.get(key) ?? [];
    list.push(sig);
    signaturesByEmployeeDomain.set(key, list);
  }

  const sheetsByEmployeeDomain = new Map<string, SignedSheetRow[]>();
  for (const sheet of signedSheets) {
    if (!employeeById.has(sheet.employee_id)) continue;
    const key = `${sheet.employee_id}:${sheet.domain}`;
    const list = sheetsByEmployeeDomain.get(key) ?? [];
    list.push(sheet);
    sheetsByEmployeeDomain.set(key, list);
  }

  const resultById = new Map(testResults.map((result) => [result.id, result]));
  const testSheetsByEmployee = new Map<string, TestSheetRow[]>();
  for (const sheet of testSheets) {
    if (!employeeById.has(sheet.employee_id)) continue;
    const list = testSheetsByEmployee.get(sheet.employee_id) ?? [];
    list.push(sheet);
    testSheetsByEmployee.set(sheet.employee_id, list);
  }
  const testSignaturesBySheet = new Map<string, TestSheetSignatureRow[]>();
  for (const sig of testSheetSignatures) {
    const list = testSignaturesBySheet.get(sig.test_sheet_id) ?? [];
    list.push(sig);
    testSignaturesBySheet.set(sig.test_sheet_id, list);
  }

  const agreementByEmployee = new Map<string, AgreementRow>();
  for (const agreement of agreements) {
    if (employeeById.has(agreement.employee_id)) {
      agreementByEmployee.set(agreement.employee_id, agreement);
    }
  }
  const agreementSigsByEmployee = new Map<string, AgreementSignatureRow[]>();
  for (const sig of agreementSignatures) {
    if (!employeeById.has(sig.employee_id)) continue;
    const list = agreementSigsByEmployee.get(sig.employee_id) ?? [];
    list.push(sig);
    agreementSigsByEmployee.set(sig.employee_id, list);
  }

  const latestDutyByEmployee = new Map<string, DutyAcknowledgementRow>();
  for (const row of dutyAcknowledgements) {
    if (!employeeById.has(row.employee_id)) continue;
    if (!latestDutyByEmployee.has(row.employee_id)) {
      latestDutyByEmployee.set(row.employee_id, row);
    }
  }

  const scanFileIds: string[] = [];
  for (const agreement of agreementByEmployee.values()) {
    if (agreement.client_file_id) scanFileIds.push(agreement.client_file_id);
    if (agreement.withdrawal_file_id) scanFileIds.push(agreement.withdrawal_file_id);
  }
  for (const duty of latestDutyByEmployee.values()) {
    if (duty.client_file_id) scanFileIds.push(duty.client_file_id);
  }
  const scanFiles =
    scanFileIds.length > 0
      ? await loadScanFiles(deps, organizationId, clientId, scanFileIds)
      : new Map<string, ClientFileScanRow>();

  const files: ArchiveFileSource[] = [];
  const claimedClientFileIds = new Set<string>();
  const employeesDir = `${clientPrefix}/Lucrători`;

  const employeeRows: CsvCellValue[][] = employees.map((employee) => [
    employee.last_name,
    employee.first_name,
    employee.cnp,
    employee.employee_number,
    employee.job_positions?.name ?? null,
    employee.job_title,
    employee.client_workplaces?.name ?? null,
    employee.contract_number,
    employee.hired_at,
    employee.status === 'active' ? 'Activ' : 'Plecat',
    employee.terminated_at,
    employee.email,
    employee.phone,
    employee.birth_date,
    employee.birth_place,
    employee.home_address,
    employee.residence_address,
    employee.education,
    employee.qualification,
    employee.authorizations,
    employee.blood_group,
    employee.rh_factor,
    employee.commute_route,
    employee.commute_minutes,
    commuteMeansText(employee.commute_means, employee.commute_means_other),
    employee.cor_code,
    employee.citizenship,
    employee.first_employment_on,
    employee.occupation_started_on,
    employee.marital_status ? maritalStatusLabels[employee.marital_status] : null,
    employee.children_in_care,
    employee.minor_children_in_care,
    employee.other_dependants,
    employee.notes,
  ]);

  const registerKey = `employees:${clientId}:register`;
  if (!shouldSkipKey(registerKey, afterKey)) {
    files.push(
      csvFile(
        registerKey,
        paths.file(employeesDir, 'Registru lucrători.csv'),
        employeeRegisterHeaders,
        employeeRows,
        exportRow.requestedAt
      )
    );
  }

  const trainingRows: CsvCellValue[][] = includedRecords.map((record) => {
    const employee = employeeById.get(record.employee_id)!;
    const training = record.trainings;
    return [
      employee.last_name,
      employee.first_name,
      record.occupation,
      domainLabels[training.domain],
      trainingPhaseLabels[training.phase],
      training.held_on,
      training.duration_minutes,
      training.material,
      training.trainer_name,
      training.trainer_job_title,
      training.verifier_name,
      training.verifier_job_title,
      training.supplementary_reason
        ? supplementaryTrainingReasonLabels[training.supplementary_reason]
        : null,
      record.admitted_on,
      record.admitted_by_name,
      record.admitted_by_job_title,
      trainingSourceLabels[training.source],
      training.notes,
    ];
  });

  const trainingsKey = `employees:${clientId}:trainings`;
  if (!shouldSkipKey(trainingsKey, afterKey)) {
    files.push(
      csvFile(
        trainingsKey,
        paths.file(employeesDir, 'Registru instruiri.csv'),
        trainingRegisterHeaders,
        trainingRows,
        exportRow.requestedAt
      )
    );
  }

  const employeeFolders = planEmployeeFolders(
    paths,
    employeesDir,
    employees,
    context?.employeeFolders
  );

  for (const employee of employees) {
    const employeeDir = employeeFolders[employee.id]!;

    for (const domain of domainOrder) {
      const sheets = sheetsByEmployeeDomain.get(`${employee.id}:${domain}`) ?? [];
      if (sheets.length === 0) continue;

      const label = domainLabels[domain];
      for (const sheet of sheets) {
        const key = `signed_sheets:${sheet.id}:pdf`;
        if (shouldSkipKey(key, afterKey)) continue;
        const sheetName =
          sheets.length > 1
            ? `Fișa individuală ${label} - partea ${sheet.sequence}.pdf`
            : `Fișa individuală ${label}.pdf`;
        const storagePath = sheet.storage_path;
        files.push({
          key,
          path: paths.file(employeeDir, sheetName),
          size: null,
          maxBytes: documentsBucketMaxBytes,
          modifiedAt: dateOf(sheet.updated_at, exportRow.requestedAt),
          read: () => deps.files.readDocument(storagePath, documentsBucketMaxBytes),
        });
      }

      const sigsKey = `training_signatures:${employee.id}:${domain}:csv`;
      if (!shouldSkipKey(sigsKey, afterKey)) {
        const sigs = signaturesByEmployeeDomain.get(`${employee.id}:${domain}`) ?? [];
        const sigRows = sigs.map((sig) =>
          trainingSignatureColumns.map((column) => cellString(sig[column]))
        );
        files.push(
          csvFile(
            sigsKey,
            paths.file(employeeDir, `Dovezi semnături fișă ${label}.csv`),
            trainingSignatureColumns,
            sigRows,
            exportRow.requestedAt
          )
        );
      }
    }

    const empTestSheets = [...(testSheetsByEmployee.get(employee.id) ?? [])].sort((a, b) => {
      const resA = resultById.get(a.test_result_id);
      const resB = resultById.get(b.test_result_id);
      return (
        (resA?.taken_on ?? a.generated_at).localeCompare(resB?.taken_on ?? b.generated_at) ||
        (resA?.domain ?? '').localeCompare(resB?.domain ?? '') ||
        (resA?.test ?? '').localeCompare(resB?.test ?? '') ||
        a.id.localeCompare(b.id)
      );
    });

    for (const sheet of empTestSheets) {
      const result = resultById.get(sheet.test_result_id);
      const baseName = result
        ? `Fișă de test ${knowledgeTestCodeOf(result.domain, result.test)} - ${result.taken_on}`
        : `Fișă de test - ${sheet.generated_at.slice(0, 10)}`;
      const pdfKey = `test_sheets:${sheet.id}:pdf`;
      if (!shouldSkipKey(pdfKey, afterKey)) {
        const storagePath = sheet.storage_path;
        files.push({
          key: pdfKey,
          path: paths.file(employeeDir, `${baseName}.pdf`),
          size: null,
          maxBytes: documentsBucketMaxBytes,
          modifiedAt: dateOf(sheet.updated_at, exportRow.requestedAt),
          read: () => deps.files.readDocument(storagePath, documentsBucketMaxBytes),
        });
      }

      const sigs = testSignaturesBySheet.get(sheet.id) ?? [];
      const sigsKey = `test_sheet_signatures:${sheet.id}:csv`;
      if (sigs.some((sig) => sig.method === 'electronic') && !shouldSkipKey(sigsKey, afterKey)) {
        const sigRows = sigs.map((sig) =>
          testSheetSignatureColumns.map((column) => cellString(sig[column]))
        );
        files.push(
          csvFile(
            sigsKey,
            paths.file(employeeDir, `${baseName} - dovezi semnături.csv`),
            testSheetSignatureColumns,
            sigRows,
            exportRow.requestedAt
          )
        );
      }
    }

    const agreement = agreementByEmployee.get(employee.id);
    if (agreement) {
      const hasPaperScan =
        agreement.state === 'signed_on_paper' &&
        agreement.client_file_id !== null &&
        scanFiles.has(agreement.client_file_id);
      if (agreement.storage_path && !hasPaperScan) {
        const pdfKey = `employee_signing_agreements:${employee.id}:pdf`;
        if (!shouldSkipKey(pdfKey, afterKey)) {
          const storagePath = agreement.storage_path;
          files.push({
            key: pdfKey,
            path: paths.file(employeeDir, 'Act adițional semnare electronică.pdf'),
            size: null,
            maxBytes: documentsBucketMaxBytes,
            modifiedAt: dateOf(agreement.signed_at ?? agreement.updated_at, exportRow.requestedAt),
            read: () => deps.files.readDocument(storagePath, documentsBucketMaxBytes),
          });
        }
        const sigs = agreementSigsByEmployee.get(employee.id) ?? [];
        const sigsKey = `agreement_signatures:${employee.id}:csv`;
        if (sigs.length > 0 && !shouldSkipKey(sigsKey, afterKey)) {
          const sigRows = sigs.map((sig) =>
            agreementSignatureColumns.map((column) => cellString(sig[column]))
          );
          files.push(
            csvFile(
              sigsKey,
              paths.file(employeeDir, 'Act adițional semnare electronică - dovezi semnături.csv'),
              agreementSignatureColumns,
              sigRows,
              exportRow.requestedAt
            )
          );
        }
      } else if (agreement.client_file_id) {
        const scan = scanFiles.get(agreement.client_file_id);
        if (scan) {
          claimedClientFileIds.add(scan.id);
          const scanKey = `employee_signing_agreements:${employee.id}:paper:${scan.id}`;
          if (!shouldSkipKey(scanKey, afterKey)) {
            const ext = extensionFromFileName(scan.original_file_name);
            const storagePath = scan.storage_path;
            files.push({
              key: scanKey,
              path: paths.file(employeeDir, `Act adițional semnare electronică${ext}`),
              size: scan.size_bytes,
              maxBytes: clientFilesBucketMaxBytes,
              modifiedAt: dateOf(scan.updated_at, exportRow.requestedAt),
              read: () => deps.files.readClientFile(storagePath, clientFilesBucketMaxBytes),
            });
          }
        }
      }

      if (agreement.withdrawal_file_id) {
        const withdrawalScan = scanFiles.get(agreement.withdrawal_file_id);
        if (withdrawalScan) {
          claimedClientFileIds.add(withdrawalScan.id);
          const withdrawalKey = `employee_signing_agreements:${employee.id}:withdrawal:${withdrawalScan.id}`;
          if (!shouldSkipKey(withdrawalKey, afterKey)) {
            const ext = extensionFromFileName(withdrawalScan.original_file_name);
            const storagePath = withdrawalScan.storage_path;
            files.push({
              key: withdrawalKey,
              path: paths.file(employeeDir, `Retragere acord semnare electronică${ext}`),
              size: withdrawalScan.size_bytes,
              maxBytes: clientFilesBucketMaxBytes,
              modifiedAt: dateOf(withdrawalScan.updated_at, exportRow.requestedAt),
              read: () => deps.files.readClientFile(storagePath, clientFilesBucketMaxBytes),
            });
          }
        }
      }
    }

    const latestDuty = latestDutyByEmployee.get(employee.id);
    if (latestDuty?.client_file_id) {
      const scan = scanFiles.get(latestDuty.client_file_id);
      if (scan) {
        claimedClientFileIds.add(scan.id);
        const dutyKey = `employee_duty_acknowledgements:${employee.id}:scan:${scan.id}`;
        if (!shouldSkipKey(dutyKey, afterKey)) {
          const ext = extensionFromFileName(scan.original_file_name);
          const storagePath = scan.storage_path;
          files.push({
            key: dutyKey,
            path: paths.file(employeeDir, `Fișă atribuții SSM${ext}`),
            size: scan.size_bytes,
            maxBytes: clientFilesBucketMaxBytes,
            modifiedAt: dateOf(scan.updated_at, exportRow.requestedAt),
            read: () => deps.files.readClientFile(storagePath, clientFilesBucketMaxBytes),
          });
        }
      }
    }
  }

  return { files, omissions: [], claimedClientFileIds, employeeFolders };
}
