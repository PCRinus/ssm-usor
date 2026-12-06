import {
  type CountyCode,
  countyCodeSchema,
  countyNames,
  type RadarSettings,
  type RadarSignalKind,
  radarSignalKinds,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { X } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { getListRadarQueryKey, useSaveRadarSettings } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { HelpLink } from '@/components/help-link';
import { CountyCombobox } from '@/features/clients/county-combobox';
import { commonFailure } from '@/lib/api-errors';

import { radarKindLabels } from './radar-signal';

export function RadarZoneDialog({
  open,
  settings,
  onClose,
}: {
  open: boolean;
  settings: RadarSettings;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <ZoneForm settings={settings} onClose={onClose} />}
    </FormDialog>
  );
}

function ZoneForm({ settings, onClose }: { settings: RadarSettings; onClose: () => void }) {
  const { request, queryClient } = useApi();
  const save = useSaveRadarSettings({ request });
  const [counties, setCounties] = useState<CountyCode[]>(settings.countyCodes);
  const [disabled, setDisabled] = useState<RadarSignalKind[]>(settings.disabledKinds);
  const [adding, setAdding] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useHoldOpen(save.isPending);

  const addCounty = (code: string) => {
    setAdding('');
    const parsed = countyCodeSchema.safeParse(code);
    if (parsed.success && !counties.includes(parsed.data)) {
      setCounties([...counties, parsed.data]);
      setProblem(null);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (counties.length === 0) {
      setProblem('Alege cel puțin un județ.');
      return;
    }
    if (disabled.length === radarSignalKinds.length) {
      setProblem('Lasă pornit cel puțin un tip de semnal.');
      return;
    }
    try {
      await save.mutateAsync({
        // The office is not edited here; sending it back keeps it.
        data: { countyCodes: counties, office: settings.office, disabledKinds: disabled },
      });
      await queryClient.invalidateQueries({ queryKey: getListRadarQueryKey() });
      onClose();
    } catch (cause) {
      setProblem(commonFailure(cause) ?? 'Nu am putut salva zona. Încearcă din nou.');
    }
  };

  return (
    <DialogContent
      showCloseButton={!save.isPending}
      data-testid="radar-zone-dialog"
      className="sm:max-w-xl"
      aria-describedby={undefined}
    >
      <form onSubmit={(event) => void submit(event)} aria-busy={save.isPending} noValidate>
        <DialogHeader>
          <DialogTitle>Zona și sursele</DialogTitle>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-6">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">
              Județele în care cauți clienți{' '}
              <HelpLink topic="radar.zona" label="Cum alegi zona în Radar" />
            </legend>
            {counties.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Județele alese">
                {counties.map((code) => (
                  <li
                    key={code}
                    className="inline-flex h-8 items-center rounded-lg border border-border bg-background pl-2.5 text-sm font-medium"
                  >
                    {countyNames[code]}
                    <button
                      type="button"
                      aria-label={`Scoate județul ${countyNames[code]}`}
                      data-testid={`radar-zone-remove-${code}`}
                      className="ml-2 grid h-full w-8 place-items-center rounded-r-lg border-l text-muted-foreground hover:text-foreground"
                      onClick={() => setCounties(counties.filter((each) => each !== code))}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Label htmlFor="radar-zone-county" className="sr-only">
              Adaugă un județ
            </Label>
            <CountyCombobox
              id="radar-zone-county"
              testId="radar-zone-county"
              value={adding}
              onChange={addCounty}
            />
            <p className="text-sm text-muted-foreground">
              {settings.office
                ? 'Distanțele se măsoară în linie dreaptă de la biroul tău, pus pe hartă în centrul localității din datele organizației.'
                : 'Radar nu cunoaște încă poziția biroului tău, așa că nu arată distanțe.'}
            </p>
          </fieldset>
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-semibold">Semnalele pe care le vezi</legend>
            {radarSignalKinds.map((kind) => {
              const id = `radar-zone-kind-${kind}`;
              return (
                <label
                  key={kind}
                  htmlFor={id}
                  className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm"
                >
                  <Checkbox
                    id={id}
                    data-testid={id}
                    checked={!disabled.includes(kind)}
                    onCheckedChange={(checked) => {
                      setProblem(null);
                      setDisabled(
                        checked === true
                          ? disabled.filter((each) => each !== kind)
                          : [...disabled, kind]
                      );
                    }}
                  />
                  {radarKindLabels[kind]}
                </label>
              );
            })}
          </fieldset>
        </DialogBody>
        {problem && (
          <Notice variant="destructive" data-testid="radar-zone-error" className="mt-4">
            {problem}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={save.isPending} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="radar-zone-save" disabled={save.isPending}>
            {save.isPending ? 'Se salvează…' : 'Salvează zona și sursele'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
