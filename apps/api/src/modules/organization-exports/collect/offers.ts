import { serviceContractTypeKey } from '@ssm-usor/contracts';

import type { Database } from '../../../database.types';
import { everyRow, fromDatabaseError } from '../../../lib/db';
import { byRomanianName } from '../../../lib/romanian';
import { documentColumns, type DocumentRow } from '../../documents/rows';
import { formatExportDate, formatExportDateTime } from '../archive/dates';
import { sanitizeFolderName } from '../archive/names';
import type { OrganizationExportQueueDeps } from '../queue';
import type {
  ArchiveFileSource,
  SliceExport,
  SliceListing,
  SliceListingContext,
} from '../slice-source';
import {
  boundedReadLimit,
  clientFilesBucketMaxBytes,
  csvFile,
  dateOf,
  folderWithSuffix,
  type PathRegistry,
  shouldSkipKey,
} from './paths';
import { collectServiceContractFiles } from './service-contract';

type Tables = Database['public']['Tables'];

type OfferRow = Pick<
  Tables['clients']['Row'],
  | 'id'
  | 'legal_name'
  | 'cui'
  | 'vat_payer'
  | 'caen_code'
  | 'trade_register_number'
  | 'county_code'
  | 'locality'
  | 'address_line'
  | 'legal_representative_name'
  | 'legal_representative_role'
  | 'declared_employee_count'
  | 'contact_name'
  | 'contact_email'
  | 'contact_phone'
  | 'archived_at'
  | 'created_at'
  | 'updated_at'
>;

type OwnerNoteRow = Pick<Tables['client_owner_notes']['Row'], 'client_id' | 'body' | 'updated_at'>;

type OfferFileRow = Pick<
  Tables['client_files']['Row'],
  'id' | 'client_id' | 'original_file_name' | 'storage_path' | 'size_bytes' | 'updated_at'
>;

type OfferContractMetaRow = Pick<
  Tables['service_contracts']['Row'],
  | 'client_id'
  | 'contract_number'
  | 'contract_date'
  | 'start_date'
  | 'duration_months'
  | 'renews_automatically'
>;

const offerFolderMaxLength = 60;
const idBatchSize = 50;

const offerHeaders = [
  'Denumire',
  'CUI',
  'Plătitor TVA',
  'Cod CAEN',
  'Nr. Reg. Com.',
  'Județ',
  'Localitate',
  'Adresă',
  'Reprezentant legal',
  'Funcție reprezentant',
  'Număr estimat lucrători',
  'Persoană de contact',
  'E-mail contact',
  'Telefon contact',
  'Note',
  'Arhivată la',
  'Creată la',
  'Contract nr.',
  'Data contract',
  'Data început contract',
  'Durată (luni)',
  'Reînnoire automată',
] as const;

function planOfferFolders(
  paths: PathRegistry,
  offers: readonly OfferRow[],
  fixedFolders?: Readonly<Record<string, string>>
): Record<string, string> {
  const baseCounts = new Map<string, number>();
  for (const offer of offers) {
    const base = sanitizeFolderName(offer.legal_name, {
      parentPath: 'Oferte',
      maxLength: offerFolderMaxLength,
    });
    const key = base.toLowerCase();
    baseCounts.set(key, (baseCounts.get(key) ?? 0) + 1);
  }

  const folders: Record<string, string> = { ...fixedFolders };
  for (const offer of offers) {
    if (folders[offer.id]) continue;
    const base = sanitizeFolderName(offer.legal_name, {
      parentPath: 'Oferte',
      maxLength: offerFolderMaxLength,
    });
    const colliding = (baseCounts.get(base.toLowerCase()) ?? 0) > 1;
    const cui = offer.cui?.trim();
    const raw =
      colliding && cui
        ? folderWithSuffix(offer.legal_name, cui, offerFolderMaxLength, 20)
        : offer.legal_name;
    folders[offer.id] = paths.folder('Oferte', raw, offerFolderMaxLength);
  }
  return folders;
}

async function fetchInBatches<T>(
  ids: readonly string[],
  load: (batch: readonly string[]) => Promise<T[]>
): Promise<T[]> {
  const results: T[] = [];
  for (let start = 0; start < ids.length; start += idBatchSize) {
    results.push(...(await load(ids.slice(start, start + idBatchSize))));
  }
  return results;
}

export async function collectOffers(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  exportRow: SliceExport,
  context?: SliceListingContext
): Promise<SliceListing> {
  const organizationId = exportRow.organizationId;
  const afterKey = context?.afterKey;

  const offers = await everyRow((from, to) => {
    let query = deps.db
      .from('clients')
      .select(
        'id, legal_name, cui, vat_payer, caen_code, trade_register_number, county_code, locality, address_line, legal_representative_name, legal_representative_role, declared_employee_count, contact_name, contact_email, contact_phone, archived_at, created_at, updated_at'
      )
      .eq('organization_id', organizationId)
      .eq('stage', 'lead');
    if (!exportRow.includeArchived) query = query.is('archived_at', null);
    return query.order('id').range(from, to).returns<OfferRow[]>();
  }, 'list offers for export');

  if (offers.length === 0) return { files: [], omissions: [] };

  offers.sort((a, b) => {
    const aArchived = a.archived_at !== null ? 1 : 0;
    const bArchived = b.archived_at !== null ? 1 : 0;
    if (aArchived !== bArchived) return aArchived - bArchived;
    return byRomanianName({ id: a.id, name: a.legal_name }, { id: b.id, name: b.legal_name });
  });

  const leadIds = offers.map((offer) => offer.id);

  const [notes, offerFiles, contractMetas, contractDocs] = await Promise.all([
    fetchInBatches(leadIds, async (batch) => {
      const { data, error } = await deps.db
        .from('client_owner_notes')
        .select('client_id, body, updated_at')
        .eq('organization_id', organizationId)
        .in('client_id', [...batch])
        .returns<OwnerNoteRow[]>();
      if (error) throw fromDatabaseError(error, 'read offer notes for export');
      return data;
    }),
    fetchInBatches(leadIds, (batch) =>
      everyRow(
        (from, to) =>
          deps.db
            .from('client_files')
            .select('id, client_id, original_file_name, storage_path, size_bytes, updated_at')
            .eq('organization_id', organizationId)
            .in('client_id', [...batch])
            .order('created_at')
            .order('id')
            .range(from, to)
            .returns<OfferFileRow[]>(),
        'list offer files for export'
      )
    ),
    fetchInBatches(leadIds, async (batch) => {
      const { data, error } = await deps.db
        .from('service_contracts')
        .select(
          'client_id, contract_number, contract_date, start_date, duration_months, renews_automatically'
        )
        .eq('organization_id', organizationId)
        .in('client_id', [...batch])
        .returns<OfferContractMetaRow[]>();
      if (error) throw fromDatabaseError(error, 'read offer contracts for export');
      return data;
    }),
    fetchInBatches(leadIds, async (batch) => {
      const { data, error } = await deps.db
        .from('client_documents')
        .select(documentColumns)
        .eq('organization_id', organizationId)
        .in('client_id', [...batch])
        .is('work_accident_case_id', null)
        .eq('type_key', serviceContractTypeKey)
        .returns<DocumentRow[]>();
      if (error) throw fromDatabaseError(error, 'read offer contract documents for export');
      return data;
    }),
  ]);

  const noteByClient = new Map(notes.map((row) => [row.client_id, row]));
  const filesByClient = new Map<string, OfferFileRow[]>();
  for (const file of offerFiles) {
    const list = filesByClient.get(file.client_id) ?? [];
    list.push(file);
    filesByClient.set(file.client_id, list);
  }
  const contractMetaByClient = new Map(contractMetas.map((row) => [row.client_id, row]));
  const contractDocByClient = new Map(contractDocs.map((row) => [row.client_id, row]));

  const folders = planOfferFolders(paths, offers, context?.folders);
  const files: ArchiveFileSource[] = [];

  for (const offer of offers) {
    const offerDir = folders[offer.id]!;
    const note = noteByClient.get(offer.id);
    const contractMeta = contractMetaByClient.get(offer.id) ?? null;
    const contractDoc = contractDocByClient.get(offer.id) ?? null;

    const offerCsvKey = `offers:${offer.id}:csv`;
    if (!shouldSkipKey(offerCsvKey, afterKey)) {
      files.push(
        csvFile(
          offerCsvKey,
          paths.file(offerDir, 'Date ofertă.csv'),
          offerHeaders,
          [
            [
              offer.legal_name,
              offer.cui,
              offer.vat_payer ? 'Da' : 'Nu',
              offer.caen_code,
              offer.trade_register_number,
              offer.county_code,
              offer.locality,
              offer.address_line,
              offer.legal_representative_name,
              offer.legal_representative_role,
              offer.declared_employee_count,
              offer.contact_name,
              offer.contact_email,
              offer.contact_phone,
              note?.body ?? null,
              formatExportDateTime(offer.archived_at),
              formatExportDateTime(offer.created_at),
              contractMeta?.contract_number ?? null,
              formatExportDate(contractMeta?.contract_date),
              formatExportDate(contractMeta?.start_date),
              contractMeta?.duration_months ?? null,
              contractMeta ? (contractMeta.renews_automatically ? 'Da' : 'Nu') : null,
            ],
          ],
          dateOf(note?.updated_at ?? offer.updated_at, exportRow.requestedAt)
        )
      );
    }

    files.push(
      ...collectServiceContractFiles(
        deps,
        paths,
        offerDir,
        contractDoc,
        contractMeta,
        exportRow.requestedAt,
        afterKey
      )
    );

    const attachedFiles = filesByClient.get(offer.id) ?? [];
    if (attachedFiles.length > 0) {
      const filesDir = `${offerDir}/Fișiere`;
      for (const file of attachedFiles) {
        const key = `client_files:${file.id}`;
        if (shouldSkipKey(key, afterKey)) continue;
        const storagePath = file.storage_path;
        const readLimit = boundedReadLimit(file.size_bytes, clientFilesBucketMaxBytes);
        files.push({
          key,
          path: paths.file(filesDir, file.original_file_name),
          size: file.size_bytes,
          maxBytes: readLimit,
          modifiedAt: dateOf(file.updated_at, exportRow.requestedAt),
          read: () => deps.files.readClientFile(storagePath, readLimit),
        });
      }
    }
  }

  return { files, omissions: [], folders };
}
