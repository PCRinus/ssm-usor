import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { Check, Globe, Mail, MapPin, Phone, Plus, Search, TriangleAlert } from 'lucide-react';

import type { RadarListResponseItemsItem } from '@/api/generated/api';
import { replayMask } from '@/app/observability/replay-masking';
import { formatPhone } from '@/features/imports/phone-diff';
import { formatDate, formatDay } from '@/lib/dates';

import {
  mailHref,
  radarDisplayName,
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
  onLocate: (cui: string) => void;
  onAdd: (item: RadarRowItem) => void;
  onIgnore: (item: RadarRowItem) => void;
  onRestore: (item: RadarRowItem) => void;
}

function ContactLine({
  icon: Icon,
  label,
  value,
  href,
  testId,
  note,
}: {
  icon: typeof Phone;
  label: string;
  value: string;
  href: string;
  testId: string;
  note?: string;
}) {
  const external = href.startsWith('http');
  return (
    <a
      href={href}
      data-testid={testId}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="group/contact flex min-h-11 max-w-full items-center gap-2.5 @xl:min-h-9"
      {...replayMask}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary group-hover/contact:bg-section-tab-hover">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="sr-only">{label}: </span>
        <span
          className={cn(
            'block underline-offset-4 group-hover/contact:underline',
            external
              ? 'underline decoration-border'
              : 'text-base leading-[21px] font-semibold tabular-nums'
          )}
        >
          {value}
        </span>
        {note && (
          <span className="block text-[13px] leading-[18px] text-muted-foreground">{note}</span>
        )}
      </span>
    </a>
  );
}

function Contacts({ item }: { item: RadarRowItem }) {
  const { contacts } = item;
  const phone = contacts.phone && telHref(contacts.phone);
  const email = contacts.email && mailHref(contacts.email);
  const website = safeWebUrl(contacts.website);
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5" data-testid="radar-row-contacts">
      {!phone && !email && (
        <span className="text-muted-foreground">Nu am găsit telefon sau e-mail</span>
      )}
      {phone && contacts.phone && (
        <ContactLine
          icon={Phone}
          label="Telefon"
          value={formatPhone(contacts.phone)}
          href={phone}
          testId="radar-row-phone"
          note={contacts.phoneSource === 'anaf' ? 'Telefon declarat la ANAF' : undefined}
        />
      )}
      {phone && contacts.phoneShared && (
        <span className="flex items-start gap-1.5 text-[13px] leading-[18px] text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Mai multe firme folosesc numărul
        </span>
      )}
      {email && contacts.email && (
        <ContactLine
          icon={Mail}
          label="E-mail"
          value={contacts.email}
          href={email}
          testId="radar-row-email"
        />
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
  onAdd,
  onIgnore,
  onRestore,
}: Pick<RadarRowProps, 'item' | 'tab' | 'state' | 'onAdd' | 'onIgnore' | 'onRestore'>) {
  const button = 'h-11 w-full font-semibold @xl:h-9 @xl:w-auto';
  if (tab === 'ignored') {
    return (
      <div className="grid gap-2 @xl:flex @xl:flex-wrap @xl:justify-end">
        <Button
          variant="secondary"
          className={button}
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
          className="mb-2 inline-flex items-center gap-1.5 font-semibold text-success-foreground"
          data-testid="radar-row-existing"
        >
          <Check className="size-4" aria-hidden="true" />
          {existing.stage === 'lead' ? 'În Oferte' : 'Este clientul tău'}
        </p>
      )}
      <div className="grid gap-2 @xl:flex @xl:flex-wrap @xl:justify-end">
        {existing ? (
          <Button asChild variant="secondary" className={button}>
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
            className={button}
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
          className={button}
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

function Location({
  item,
  measured,
  selected,
  onLocate,
}: Pick<RadarRowProps, 'item' | 'measured' | 'selected' | 'onLocate'>) {
  const distance =
    !measured || (item.distanceKm === 0 && item.position?.precision === 'locality')
      ? null
      : item.distanceKm === null
        ? 'distanță necunoscută'
        : `${Math.round(item.distanceKm)} km`;
  const place = distance ? `${item.locality}, ${distance}` : item.locality;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 @xl:flex-col @xl:items-end @xl:gap-y-0.5 @xl:text-right">
      {item.position ? (
        <button
          type="button"
          data-testid="radar-row-locate"
          aria-label={`${place} — Arată pe hartă: ${item.name}`}
          className="inline-flex min-h-8 items-center gap-1.5 text-left font-semibold underline decoration-input underline-offset-3 hover:decoration-foreground @xl:min-h-6 @xl:text-right"
          onClick={() => onLocate(item.cui)}
        >
          <MapPin className="size-4 shrink-0" aria-hidden="true" />
          {place}
        </button>
      ) : (
        <span>{place}</span>
      )}
      {selected && <span className="text-[13px]">Pe hartă</span>}
      {item.position?.precision === 'locality' && (
        <span className="text-[13px] leading-[18px] text-muted-foreground">
          Poziție aproximativă
        </span>
      )}
      <a
        href={`https://www.google.com/search?q=${encodeURIComponent(`${item.name} ${item.cui} ${item.locality} contact`)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-8 items-center gap-1.5 underline decoration-input underline-offset-3 hover:decoration-foreground @xl:mt-1 @xl:min-h-7"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        Caută firma pe Google
      </a>
    </div>
  );
}

function Signal({ item, tab }: Pick<RadarRowProps, 'item' | 'tab'>) {
  const [signal, ...others] = item.signals;
  const sourceUrl = safeWebUrl(signal?.sourceUrl ?? null);
  const description = signal && radarSentence(signal);
  const registered = signal?.kind === 'firma_noua' ? signal.facts.registeredOn : null;
  const source = signal && radarSourceLabels[signal.source];
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h3
        className="text-[17px] leading-[23px] font-semibold tracking-tight text-pretty"
        data-testid="radar-row-name"
      >
        {radarDisplayName(item.name)}
      </h3>
      {description && (
        <p className="leading-[21px] text-pretty" data-testid="radar-row-sentence">
          {description}
        </p>
      )}
      <p className="text-muted-foreground">
        {registered ? 'Înregistrată pe ' : signal && `${radarKindLabels[signal.kind]} · `}
        {formatDate(registered ?? signal?.happenedOn ?? item.latestSignalOn)}
        {source && (registered ? ' la ' : ' · ')}
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-3"
          >
            {source}
          </a>
        ) : (
          source
        )}
      </p>
      {tab === 'seen' && item.isNew && (
        <p className="text-[13px] text-muted-foreground" data-testid="radar-row-new">
          Nou de la ultima vizită
        </p>
      )}
      {others.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          {others.length === 1 ? 'Încă un semnal: ' : 'Alte semnale: '}
          {others
            .map((other) => `${radarKindLabels[other.kind]}, ${formatDate(other.happenedOn)}`)
            .join('; ')}
        </p>
      )}
      {tab === 'ignored' && item.dismissedAt && (
        <p className="text-[13px] text-muted-foreground">
          Ignorată la {formatDay(item.dismissedAt)}
        </p>
      )}
    </div>
  );
}

export function RadarRow(props: RadarRowProps) {
  return (
    <div
      data-selected={props.selected || undefined}
      className={cn(
        '@container px-(--table-inset) py-5 text-sm whitespace-normal [overflow-wrap:anywhere]',
        props.selected && 'bg-muted/60 shadow-[inset_2px_0_0_var(--brand-forest)]'
      )}
    >
      <div className="grid gap-x-5 gap-y-2 @xl:grid-cols-[minmax(0,1fr)_minmax(11rem,32%)] @xl:items-start">
        <Signal item={props.item} tab={props.tab} />
        <Location {...props} />
      </div>
      <div className="mt-4 grid gap-4 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:items-center">
        <Contacts item={props.item} />
        <div className="min-w-0 @xl:max-w-72 @xl:text-right">
          <Actions {...props} />
        </div>
      </div>
    </div>
  );
}
