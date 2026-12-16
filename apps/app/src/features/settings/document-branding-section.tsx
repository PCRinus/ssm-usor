import { brandingNotInPlanReason, type DocumentBranding } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Switch } from '@ssm-usor/ui/components/switch';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';

import {
  getGetDocumentBrandingQueryKey,
  useGetDocumentBranding,
  useUpdateDocumentBranding,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { openedHere } from '@/app/opener';
import { LoadFailed } from '@/components/load-failed';
import { SectionCard } from '@/components/section-card';
import { useMe } from '@/features/account/use-me';
import { upgradeSearch } from '@/features/subscription/member-seats';
import { commonFailure } from '@/lib/api-errors';

export function DocumentBrandingSection() {
  const { request, key } = useApi();
  const branding = useGetDocumentBranding({
    request,
    query: { queryKey: key(getGetDocumentBrandingQueryKey()) },
  });

  return (
    <SectionCard
      data-testid="settings-branding"
      title="Marca SSM Ușor"
      help="organizatie.marca-documente"
      className="overflow-hidden py-0 *:data-[slot=card-content]:gap-0 *:data-[slot=card-content]:px-0"
    >
      {branding.isPending ? (
        <Skeleton className="m-5 h-40" />
      ) : branding.isError ? (
        <div className="p-5">
          <LoadFailed
            error={branding.error}
            busy={branding.isFetching}
            onRetry={() => void branding.refetch()}
          >
            Nu am putut încărca setarea.
          </LoadFailed>
        </div>
      ) : (
        <BrandingChoice saved={branding.data} />
      )}
    </SectionCard>
  );
}

function BrandingChoice({ saved }: { saved: DocumentBranding }) {
  const { request, queryClient, key } = useApi();
  const me = useMe().data;
  const owner = me?.membership?.role === 'owner';
  const readOnly = me?.subscription?.access === 'read_only';
  const id = useId();
  const queryKey = key(getGetDocumentBrandingQueryKey());
  const update = useUpdateDocumentBranding({
    request,
    mutation: {
      // A refetch already in flight would land after the change and undo it on screen.
      onMutate: () => queryClient.cancelQueries({ queryKey }),
      onSuccess: (branding) => queryClient.setQueryData(queryKey, branding),
      onError: () => void queryClient.invalidateQueries({ queryKey }),
    },
  });
  const shows = update.isPending ? update.variables.data.showsBranding : saved.showsBranding;

  return (
    <>
      <div className="flex items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-6 sm:py-5">
        <div className="grid gap-1 text-sm">
          <span id={`${id}-label`} className="font-medium">
            Afișează rândul SSM Ușor în subsolul documentelor
          </span>
          <p id={`${id}-about`} className="max-w-xl text-muted-foreground">
            Valabil pentru toată organizația, la documentele generate de acum înainte. Cele deja
            generate rămân cum sunt.
          </p>
          {!owner ? (
            <p
              id={`${id}-why`}
              data-testid="settings-branding-owner-only"
              className="text-muted-foreground"
            >
              Doar adminul organizației poate schimba setarea.
            </p>
          ) : readOnly ? (
            <p
              id={`${id}-why`}
              data-testid="settings-branding-read-only"
              className="text-muted-foreground"
            >
              Setarea nu se poate schimba cât contul e doar pentru citire.
            </p>
          ) : (
            !saved.canHideBranding && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span id={`${id}-why`} data-testid="settings-branding-plan" className="font-medium">
                  Disponibil pe Profesional
                </span>
                <Button asChild variant="secondary" size="sm">
                  <Link to="/organizatie/abonament/alege" search={upgradeSearch} state={openedHere}>
                    Vezi planurile
                  </Link>
                </Button>
              </div>
            )
          )}
          {update.isError && saved.canHideBranding && (
            <p role="alert" className="text-destructive">
              {apiErrorReason(update.error) === brandingNotInPlanReason
                ? 'Rândul se poate scoate doar pe planul Profesional.'
                : (commonFailure(update.error) ??
                  'Nu am putut salva setarea. Verifică conexiunea și încearcă din nou.')}
            </p>
          )}
        </div>
        {owner ? (
          <Switch
            data-testid="settings-branding-switch"
            className="max-sm:self-start"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-about ${id}-why`}
            checked={shows}
            disabled={readOnly || !saved.canHideBranding}
            onCheckedChange={(showsBranding) =>
              !update.isPending && update.mutate({ data: { showsBranding } })
            }
          />
        ) : (
          <span
            data-testid="settings-branding-value"
            className="shrink-0 text-sm font-medium max-sm:self-start"
          >
            {shows ? 'Se afișează' : 'Nu se afișează'}
          </span>
        )}
      </div>
      <FooterPreview shows={shows} />
    </>
  );
}

function FooterPreview({ shows }: { shows: boolean }) {
  return (
    <div
      role="img"
      aria-label={
        shows
          ? 'Exemplu de document cu rândul SSM Ușor în subsol'
          : 'Exemplu de document fără rândul SSM Ușor în subsol'
      }
      data-testid="settings-branding-preview"
      className="border-t bg-secondary px-3 pb-6 sm:px-6"
    >
      {/* Arial, as the documents print it. */}
      <div className="mx-auto max-w-[35rem] border border-t-0 bg-white px-4 pt-4 pb-3 font-[Arial,sans-serif] text-[11px] text-black shadow-xs sm:px-11">
        <p>Prezenta decizie intră în vigoare la data semnării.</p>
        <div className="mt-2 flex justify-between gap-4">
          <p>
            Administrator,
            <br />
            Ionescu Marian
          </p>
          <p>Data: 12.01.2027</p>
        </div>
        <p className={cn('mt-8 text-center text-[9.5px] text-neutral-500', !shows && 'invisible')}>
          Document generat cu SSM Ușor · ssmusor.ro
        </p>
      </div>
    </div>
  );
}
