import { formatCui, importLimits, importStartCredits } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useNavigate } from '@tanstack/react-router';
import {
  ChevronDown,
  FileArchive,
  FileText,
  FileUp,
  Folder,
  Images,
  Search,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { keepOpener } from '@/app/opener';
import { Masked } from '@/components/replay';
import { useEmployeesBlocked } from '@/features/subscription/employees-over-step';
import { EmployeesOverStepNotice } from '@/features/subscription/employees-over-step-notice';
import { normalizeSearch } from '@/lib/normalize-search';

import { filesLabel, formatFileSize, photosLabel } from './import-format';
import { UploadPage } from './upload-page';
import { LocalThumb, SetAsideList, UploadDropZone } from './upload-parts';
import {
  emptySelection,
  isPhoto,
  removeFiles,
  removeGroup,
  removeLoosePhotos,
  type SelectedFile,
  type Selection,
  selectionRows,
  selectionTotals,
} from './upload-selection';
import { useUploadForm } from './use-upload-form';

type ImportClient = { id: string; legalName: string; cui: string; vatPayer: boolean };

const formats = ['PDF', 'DOC', 'DOCX', 'JPG', 'PNG', 'HEIC'];

export function ImportUploadPage({ client }: { client?: ImportClient }) {
  const navigate = useNavigate();
  const employeesBlocked = useEmployeesBlocked();
  const form = useUploadForm({
    kind: 'client',
    clientId: client?.id,
    onStarted: (importId) =>
      void navigate({
        to: '/clienti/import/$importId',
        params: { importId },
        replace: true,
        state: keepOpener,
      }),
    leaveWhileBusy: 'Fișierele încă se încarcă. Dacă pleci acum, renunți la import. Pleci?',
    creditsNeeded: (selection) =>
      importStartCredits('client', { photos: selection.files.filter(isPhoto).length, pdfPages: 0 }),
  });
  const { selection, totals, over, opening, choosing } = form;
  const photos = selection.files.filter(isPhoto).length;

  const zipNotices = [
    ...selection.archives.map((name) => ({
      field: 'archives' as const,
      name,
      testId: 'import-archive-refused',
      text: 'nu se poate deschide aici. Dezarhivează-l și trage folderul aici.',
    })),
    ...selection.brokenZips.map((name) => ({
      field: 'brokenZips' as const,
      name,
      testId: 'import-zip-broken',
      text: 'nu s-a putut deschide. Dezarhivează-l și trage folderul aici.',
    })),
    ...selection.largeZips.map((name) => ({
      field: 'largeZips' as const,
      name,
      testId: 'import-zip-large',
      text: `e prea mare pentru un singur import, care ia cel mult ${importLimits.client.files} de fișiere și 100 MB. Dezarhivează-l și împarte documentele în mai multe importuri.`,
    })),
  ];

  return (
    <UploadPage
      kind="client"
      clientId={client?.id}
      title={client ? 'Importă cu AI' : 'Client nou din documente'}
      subtitle={
        <span data-testid="import-upload-one-client">
          {client ? (
            <Masked>
              Documentele trebuie să fie ale firmei {client.legalName} (CUI{' '}
              {formatCui(client.cui, client.vatPayer)}).
            </Masked>
          ) : (
            'Documentația SSM și SU a unei singure firme'
          )}
        </span>
      }
      form={form}
      reading={{
        photos,
        pdfPages: 0,
        pdfs: selection.files.filter((file) => file.mimeType === 'application/pdf').length,
      }}
      note={
        <Notice variant="info" title="Vei verifica propunerea AI.">
          {client ? 'Completăm datele clientului' : 'Clientul se creează'} doar după ce confirmi.
        </Notice>
      }
    >
      {employeesBlocked && <EmployeesOverStepNotice context="clientImport" />}
      {choosing && (
        <UploadDropZone
          drop={form.drop}
          selected={totals.count > 0}
          opening={opening}
          icon={<FileUp className="size-6 text-muted-foreground" aria-hidden="true" />}
          prompt="Trage aici documentele firmei"
          openingText="Deschidem fișierele…"
          chooseFilesLabel="Alege fișiere"
          formats={formats}
          limit={`${importLimits.client.files} de fișiere · 100 MB`}
          testIds={{
            zone: 'import-upload-drop',
            filesInput: 'import-files-input',
            folderInput: 'import-folder-input',
            chooseFiles: 'import-choose-files',
            chooseFolder: 'import-choose-folder',
          }}
          onPicked={(picked) => void form.add(picked)}
        />
      )}
      {form.unreadable && (
        <Notice variant="warning" data-testid="import-unreadable">
          Nu am putut deschide fișierele alese. Încearcă din nou sau alege-le cu „Alege fișiere” ori
          „Alege un folder”.
        </Notice>
      )}
      {zipNotices.map((notice) => (
        <Notice
          key={`${notice.testId}:${notice.name}`}
          variant="warning"
          data-testid={notice.testId}
          action={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Închide mesajul"
              onClick={() =>
                form.setChosen((current) => ({
                  ...current,
                  [notice.field]: current[notice.field].filter((name) => name !== notice.name),
                }))
              }
            >
              <X aria-hidden="true" />
            </Button>
          }
        >
          <strong className="font-semibold">
            <Masked>{notice.name}</Masked>
          </strong>{' '}
          {notice.text}
        </Notice>
      ))}
      {over && (
        <Notice variant="destructive" data-testid="import-upload-over">
          Un import ia cel mult {importLimits.client.files} de fișiere și 100 MB. Ai ales{' '}
          {filesLabel(totals.count)}, {formatFileSize(totals.bytes)}. Scoate câteva și încarcă
          restul într-un import separat.
        </Notice>
      )}
      {totals.count > 0 && (
        <ChosenList
          selection={selection}
          removable={choosing}
          change={(update) => {
            form.forgetShort();
            form.setChosen(update);
          }}
        />
      )}
      <SetAsideList setAside={selection.setAside} systemFiles={selection.systemFiles} />
    </UploadPage>
  );
}

function ChosenList({
  selection,
  removable,
  change,
}: {
  selection: Selection;
  removable: boolean;
  change: (update: (current: Selection) => Selection) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const totals = selectionTotals(selection);
  const rows = selectionRows(selection.files);
  const search = normalizeSearch(query.trim());
  const matches = (file: SelectedFile) => normalizeSearch(file.path).includes(search);
  const singleFolder = rows.length === 1 && rows[0]?.kind === 'folder' ? rows[0] : null;
  const compact = !!singleFolder && !expanded && !search;
  const searchBox = (
    <label className="relative block min-w-0 @4xl:w-56">
      <Search
        aria-hidden="true"
        className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        className="bg-card pl-8"
        aria-label="Caută un fișier"
        placeholder="Caută un fișier"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
    </label>
  );
  const renderFile = (file: SelectedFile, prefix = '') => {
    const path = file.path.startsWith(prefix) ? file.path.slice(prefix.length) : file.path;
    return (
      <li
        key={file.key}
        data-testid="import-chosen-row"
        className="flex items-center gap-2.5 px-3 py-1.5 @4xl:px-4"
      >
        {isPhoto(file) ? (
          <LocalThumb file={file} className="size-8" />
        ) : (
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <Masked className="min-w-0 flex-1 truncate">
          <span title={path}>{path}</span>
        </Masked>
        {removable && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label={`Scoate ${file.name}`}
            onClick={() => change((current) => removeFiles(current, [file.key]))}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </li>
    );
  };
  return (
    <section
      aria-labelledby="import-chosen-heading"
      data-testid="import-chosen"
      className="grid min-w-0 gap-3 text-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="import-chosen-heading" className="text-lg font-semibold @4xl:sr-only">
          {totals.count === 1 ? 'Un fișier ales' : `${filesLabel(totals.count)} alese`}
        </h2>
        <span className="hidden tabular-nums @4xl:inline">
          {totals.count} din {importLimits.client.files} de fișiere · {formatFileSize(totals.bytes)}{' '}
          din 100 MB
        </span>
        {removable && (
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 underline underline-offset-2"
            onClick={() => change(() => emptySelection)}
          >
            Scoate toate
          </Button>
        )}
      </div>
      <div className="min-w-0 overflow-clip rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 p-3 @4xl:px-4">
          {singleFolder && (
            <>
              {singleFolder.zip ? (
                <FileArchive className="size-5 shrink-0" aria-hidden="true" />
              ) : (
                <Folder className="size-5 shrink-0" aria-hidden="true" />
              )}
              <Masked className="min-w-0 flex-1 truncate font-medium">{singleFolder.group}</Masked>
              {singleFolder.zip && (
                <span className="text-xs text-muted-foreground">
                  Deschisă: {filesLabel(singleFolder.files.length)}
                </span>
              )}
              <Button
                type="button"
                className="@4xl:hidden"
                variant="ghost"
                size="icon-sm"
                aria-label={compact ? 'Vezi fișierele' : 'Ascunde fișierele'}
                aria-expanded={!compact}
                onClick={() => {
                  setExpanded(compact);
                  setQuery('');
                }}
              >
                <ChevronDown className={compact ? '' : 'rotate-180'} aria-hidden="true" />
              </Button>
            </>
          )}
          <div className={compact ? 'hidden @4xl:block' : 'ml-auto w-full @4xl:w-auto'}>
            {searchBox}
          </div>
        </div>
        <ul
          className={cn(
            'max-h-[28rem] divide-y overflow-y-auto border-t',
            compact && 'hidden @4xl:block'
          )}
        >
          {rows.map((row) => {
            if (row.kind === 'file') return matches(row.file) ? renderFile(row.file) : null;
            const folder = row.kind === 'folder';
            const name = folder ? row.group : photosLabel(row.files.length);
            const files = row.files.filter(matches);
            if (singleFolder)
              return files.map((file) => renderFile(file, `${singleFolder.group}/`));
            if (!files.length) return null;
            const Icon = folder ? (row.zip ? FileArchive : Folder) : Images;
            return (
              <li key={folder ? row.group : 'photos'}>
                <div className="flex items-center gap-3 bg-muted/40 px-3 py-3 @4xl:px-4">
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                  <Masked className="min-w-0 flex-1 truncate font-medium">{name}</Masked>
                  {folder && row.zip && (
                    <span className="text-xs text-muted-foreground">
                      Deschisă: {filesLabel(row.files.length)}
                    </span>
                  )}
                  {removable && !search && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Scoate ${name}`}
                      onClick={() =>
                        change(
                          folder ? (current) => removeGroup(current, row.group) : removeLoosePhotos
                        )
                      }
                    >
                      <X aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <ul className="divide-y border-t">
                  {files.map((file) => renderFile(file, folder ? `${row.group}/` : ''))}
                </ul>
              </li>
            );
          })}
        </ul>
        {search && !selection.files.some(matches) && (
          <p role="status" className="p-4">
            Nu am găsit niciun fișier.
          </p>
        )}
        <div className="flex flex-wrap justify-between gap-1 border-t p-3 text-[13px] text-muted-foreground tabular-nums @4xl:hidden">
          <span>
            {totals.count} din {importLimits.client.files} de fișiere
          </span>
          <span>{formatFileSize(totals.bytes)} din 100 MB</span>
        </div>
      </div>
    </section>
  );
}
