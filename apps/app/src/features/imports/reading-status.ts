import { countOf } from '@ssm-usor/contracts';

import type { ImportDetail } from '@/api/generated/api';

export type ReadingStatus = {
  label: string;
  title: string;
  explanation: string;
  percent?: number;
};

function preparationStatus({ prepared, files }: ImportDetail['progress']): ReadingStatus {
  return {
    label: 'Pregătim fișierele',
    title: files ? `${prepared} din ${files}` : 'Verificăm fișierele',
    explanation: 'Verificăm ce fișiere putem deschide și pregătim paginile pentru citire.',
    percent: files ? (prepared / files) * 100 : undefined,
  };
}

export function clientReadingStatus(
  detail: ImportDetail,
  documents: number,
  scans: ImportDetail['files']
): ReadingStatus {
  switch (detail.status) {
    case 'preparing':
      return preparationStatus(detail.progress);
    case 'sorting':
      return {
        label: 'Sortăm documentele',
        title: countOf(detail.files.length, 'fișier', 'fișiere'),
        explanation: 'Identificăm firma și tipul fiecărui document.',
      };
    case 'checking':
      return {
        label: 'Verificăm datele',
        title: 'Verificăm sursele',
        explanation: 'Verificăm CUI-ul, CNP-urile, datele de la ANAF și sursa fiecărei valori.',
      };
    default: {
      const read = scans.filter((file) => file.state === 'read').length;
      if (read < scans.length) {
        return {
          label: 'Scanări citite',
          title: `${read} din ${scans.length}`,
          percent: (read / scans.length) * 100,
          explanation: documents
            ? 'După scanări, căutăm datele firmei în documentele selectate.'
            : 'Citim fotografiile și paginile scanate din fișiere.',
        };
      }
      const total = documents + scans.length;
      return {
        label: 'Citim documentația',
        title: total ? countOf(total, 'document', 'documente') : 'Pregătim propunerea',
        explanation: total
          ? 'Căutăm datele firmei în documentele selectate la sortare.'
          : 'Verificăm ce informații putem prelua din dosar.',
      };
    }
  }
}

export const sheetFileState = (file: ImportDetail['files'][number]) =>
  file.state === 'read'
    ? 'read'
    : file.state === 'failed' || file.state === 'set_aside'
      ? 'failed'
      : 'waiting';

export const sheetFileLabel = (file: ImportDetail['files'][number], photos: boolean) => {
  const state = sheetFileState(file);
  return state === 'read'
    ? photos
      ? 'Citită'
      : 'Citit'
    : state === 'failed'
      ? (file.reason ?? 'Nu se poate citi')
      : 'Urmează';
};

export function sheetReadingStatus(
  detail: ImportDetail,
  photos: boolean,
  read: number
): ReadingStatus {
  const { scans, scansRead } = detail.progress;
  switch (detail.status) {
    case 'preparing':
      return preparationStatus(detail.progress);
    case 'sorting':
      return {
        label: 'Pregătim fișele',
        title: 'Verificăm paginile',
        explanation: 'Numărăm fotografiile și paginile din PDF-uri înainte de citire.',
      };
    case 'checking':
      return {
        label: countOf(
          read,
          photos ? 'fotografie citită' : 'fișier citit',
          photos ? 'fotografii citite' : 'fișiere citite'
        ),
        title: 'Grupăm fișele pe persoane',
        explanation: 'Verificăm numele și CNP-urile și căutăm lucrătorii deja înregistrați.',
      };
    default: {
      const failedScan = detail.files.some(
        (file) => file.isScan && sheetFileState(file) === 'failed'
      );
      return {
        label: failedScan ? 'Fișiere procesate' : photos ? 'Fotografii citite' : 'Fișiere citite',
        title: scans ? `${scansRead} din ${scans}` : 'Citim fișele',
        explanation: photos
          ? 'Citim fotografiile. Apoi grupăm paginile pe persoane.'
          : 'Citim fiecare pagină. Apoi grupăm paginile pe persoane.',
        percent: scans ? (scansRead / scans) * 100 : undefined,
      };
    }
  }
}
