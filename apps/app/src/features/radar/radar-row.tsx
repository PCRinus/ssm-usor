import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { Check, Globe, Mail, MapPin, Phone, Plus, Radar, Search } from 'lucide-react';
import type { ReactNode } from 'react';

import type { RadarListResponseItemsItem } from '@/api/generated/api';
import { replayMask } from '@/app/observability/replay-masking';
import { formatPhone } from '@/features/imports/phone-diff';
import { formatDate, formatDay } from '@/lib/dates';

import {
  mailHref,
  radarKindIcons,
  radarKindLabels,
  radarSentence,
  radarSourceLabels,
  safeWebUrl,
  telHref,
  websiteLabel,
} from './radar-signal';

export type RadarRowItem = RadarListResponseItemsItem;

// What the row's own actions have done during this visit, before the list is read again.
export type RadarRowState =
  | { kind: 'idle' }
  | { kind: 'adding' }
  | { kind: 'addFailed'; message: string }
  | { kind: 'added'; existing: NonNullable<RadarRowItem['existing']> }
  | { kind: 'ignoring' }
  | { kind: 'restoring' };

export interface RadarRowProps {
  item: RadarRowItem;
  tab: 'seen' | 'ignored';
  measured: boolean;
  selected: boolean;
  state: RadarRowState;
  phone: boolean;
  onLocate: (cui: string) => void;
  onAdd: (item: RadarRowItem) => void;
  onIgnore: (item: RadarRowItem) => void;
  onRestore: (item: RadarRowItem) => void;
}

const dot = <span aria-hidden="true">&nbsp;· </span>;

function Separated({ parts }: { parts: ReactNode[] }) {
  const shown = parts.filter(Boolean);
  return shown.map((part, index) => (
    <span key={index}>
      {index > 0 && dot}
      {part}
    </span>
  ));
}

function ContactLine({
  icon: Icon,
  label,
  value,
  href,
  testId,
}: {
  icon: typeof Phone;
  label: string;
  value: string | null;
  href: string | null;
  testId: string;
}) {
  if (!value || !href) {
    return (
      <span className="inline-flex items-center gap-1.5" data-testid={`${testId}-missing`}>
        <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        {label} <span className="text-muted-foreground">—</span>
      </span>
    );
  }
  const external = href.startsWith('http');
  return (
    <a
      href={href}
      data-testid={testId}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 underline decoration-border underline-offset-4 hover:decoration-foreground"
      {...replayMask}
    >
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{label}: </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
    </a>
  );
}

function Contacts({ item }: { item: RadarRowItem }) {
  const { contacts } = item;
  const website = safeWebUrl(contacts.website);
  const fromAnaf = contacts.phone && contacts.phoneSource === 'anaf';
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1" data-testid="radar-row-contacts">
      {!contacts.phone && !contacts.email ? (
        <>
          <span className="text-muted-foreground">Nu am găsit un telefon sau un e-mail</span>
          <a
            href={`https://www.google.com/search?q=${encodeURIComponent(`${item.name} ${item.cui} ${item.locality} contact`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2"
          >
            <Search className="size-3.5" aria-hidden="true" />
            Caută firma pe Google
          </a>
        </>
      ) : (
        <>
          <ContactLine
            icon={Phone}
            label="Telefon"
            value={contacts.phone && formatPhone(contacts.phone)}
            href={contacts.phone && telHref(contacts.phone)}
            testId="radar-row-phone"
          />
          <ContactLine
            icon={Mail}
            label="E-mail"
            value={contacts.email}
            href={contacts.email && mailHref(contacts.email)}
            testId="radar-row-email"
          />
        </>
      )}
      {website && (
        <ContactLine
          icon={Globe}
          label="Site"
          value={websiteLabel(website)}
          href={website}
          testId="radar-row-website"
        />
      )}
      {(fromAnaf || contacts.phoneShared) && (
        <span className="basis-full text-[13px] text-muted-foreground">
          <Separated
            parts={[
              fromAnaf && 'Telefon declarat la ANAF',
              contacts.phoneShared && 'Acest număr apare la mai multe organizații.',
            ]}
          />
        </span>
      )}
    </div>
  );
}

function existingOf(item: RadarRowItem, state: RadarRowState) {
  return state.kind === 'added' ? state.existing : item.existing;
}

function Actions({
  item,
  tab,
  state,
  phone,
  onAdd,
  onIgnore,
  onRestore,
}: Pick<RadarRowProps, 'item' | 'tab' | 'state' | 'phone' | 'onAdd' | 'onIgnore' | 'onRestore'>) {
  const wide = phone ? 'h-11 w-full' : undefined;
  if (tab === 'ignored') {
    return (
      <div className={cn('mt-3 flex flex-wrap gap-2', phone && 'grid')}>
        <Button
          variant="secondary"
          className={wide}
          disabled={state.kind === 'restoring'}
          data-testid="radar-row-restore"
          onClick={() => onRestore(item)}
        >
          {state.kind === 'restoring' ? 'Se readuce…' : 'Readu în Radar'}
        </Button>
      </div>
    );
  }
  const existing = existingOf(item, state);
  const busy = state.kind === 'adding' || state.kind === 'ignoring';
  return (
    <>
      {existing && (
        <p
          className="mt-3 inline-flex items-center gap-1.5 font-medium text-success-foreground"
          data-testid="radar-row-existing"
        >
          <Check className="size-4" aria-hidden="true" />
          {existing.stage === 'lead' ? 'În Oferte' : 'Este clientul tău'}
        </p>
      )}
      <div className={cn('mt-3 flex flex-wrap gap-2', phone && 'grid')}>
        {existing ? (
          <Button asChild variant="secondary" className={wide}>
            {existing.stage === 'lead' ? (
              <Link
                to="/oferte/$leadId"
                params={{ leadId: existing.clientId }}
                data-testid="radar-row-open"
              >
                Deschide oferta
              </Link>
            ) : (
              <Link
                to="/clienti/$clientId"
                params={{ clientId: existing.clientId }}
                data-testid="radar-row-open"
              >
                Deschide clientul
              </Link>
            )}
          </Button>
        ) : (
          <Button
            variant="secondary"
            className={wide}
            disabled={busy}
            data-testid="radar-row-add"
            onClick={() => onAdd(item)}
          >
            <Plus aria-hidden="true" />
            {state.kind === 'adding' ? 'Se adaugă…' : 'Adaugă la Oferte'}
          </Button>
        )}
        <Button
          variant="bordered"
          className={wide}
          disabled={busy}
          data-testid="radar-row-ignore"
          onClick={() => onIgnore(item)}
        >
          {state.kind === 'ignoring' ? 'Se ignoră…' : 'Ignoră'}
        </Button>
      </div>
      {state.kind === 'addFailed' && (
        <p className="mt-2 text-sm text-destructive-foreground" role="alert">
          {state.message}
        </p>
      )}
    </>
  );
}

export function RadarRow(props: RadarRowProps) {
  const { item, tab, measured, selected, onLocate } = props;
  const [signal, ...others] = item.signals;
  const Icon = signal ? radarKindIcons[signal.kind] : Radar;
  const sourceUrl = safeWebUrl(signal?.sourceUrl ?? null);
  const distance = !measured
    ? null
    : item.distanceKm === null
      ? 'Distanță necunoscută'
      : `${Math.round(item.distanceKm)} km`;
  return (
    <div
      data-selected={selected || undefined}
      className={cn(
        'grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-3 px-(--table-inset) py-4 text-sm whitespace-normal',
        selected && 'bg-muted/60 shadow-[inset_2px_0_0_var(--brand-forest)]'
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-[10px] bg-secondary text-foreground"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="leading-5 font-semibold" data-testid="radar-row-name">
          {item.name}
        </p>
        {signal && (
          <p className="mt-1 leading-5" data-testid="radar-row-sentence">
            {radarSentence(signal)}
          </p>
        )}
        <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
          <Separated
            parts={[
              tab === 'seen' && item.isNew && (
                <span className="whitespace-nowrap" data-testid="radar-row-new">
                  Nou de la ultima vizită
                </span>
              ),
              signal && radarKindLabels[signal.kind],
              <span className="whitespace-nowrap">
                {formatDate(signal?.happenedOn ?? item.latestSignalOn)}
              </span>,
              <span className="whitespace-nowrap">{item.locality}</span>,
              distance && <span className="whitespace-nowrap">{distance}</span>,
              item.position?.precision === 'locality' && (
                <span className="whitespace-nowrap">Poziție aproximativă</span>
              ),
              item.position &&
                (selected ? (
                  <span className="inline-flex items-center gap-0.5 font-medium whitespace-nowrap text-foreground">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    Pe hartă
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid="radar-row-locate"
                    aria-label={`Arată pe hartă: ${item.name}`}
                    className="font-medium whitespace-nowrap text-foreground underline underline-offset-2"
                    onClick={() => onLocate(item.cui)}
                  >
                    Arată pe hartă
                  </button>
                )),
              signal && (
                <span>
                  Sursa:{' '}
                  {sourceUrl ? (
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      {radarSourceLabels[signal.source]}
                    </a>
                  ) : (
                    radarSourceLabels[signal.source]
                  )}
                </span>
              ),
            ]}
          />
        </p>
        {others.length > 0 && (
          <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
            {others.length === 1 ? 'Încă un semnal: ' : 'Alte semnale: '}
            {others
              .map((other) => `${radarKindLabels[other.kind]}, ${formatDate(other.happenedOn)}`)
              .join('; ')}
          </p>
        )}
        {tab === 'ignored' && item.dismissedAt && (
          <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
            Ignorată la {formatDay(item.dismissedAt)}
          </p>
        )}
        <Contacts item={item} />
        <Actions {...props} />
      </div>
    </div>
  );
}
